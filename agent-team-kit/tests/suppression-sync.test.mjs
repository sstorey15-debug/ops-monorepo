// Synthetic only: every HTTP response and calling adapter is injected. No Retell API.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {syncSuppression,verifySuppressionSnapshot,SUPPRESSION_ENDPOINT,SUPPRESSION_SOURCE} from '../owner/suppression-sync.mjs';
import {dispatch,preflight} from '../owner/dispatch-batch.mjs';
import {makeProject,ownerEnv,NOW} from './helpers/project.mjs';
const key='synthetic-suppression-secret-32-characters';
const nonce='a'.repeat(64),now=NOW.getTime();
const config={required:true,endpoint:SUPPRESSION_ENDPOINT,source_id:SUPPRESSION_SOURCE,key_env:'BELLVIEW_SUPPRESSION_SYNC_SECRET'};
const sign=p=>({payload:p,signature:createHmac('sha256',key).update('bellview-suppression-response-v1\n'+JSON.stringify(p)).digest('hex')});
const payload=(overrides={})=>({schema:'bellview-suppression-v1',sourceId:SUPPRESSION_SOURCE,scope:'production',complete:true,nonce,issuedAt:now,expiresAt:now+30000,ready:true,phones:[],...overrides});
const response=(p)=>new Response(JSON.stringify(sign(p)),{headers:{'Content-Type':'application/json'}});
function server(getPayload=()=>({})) {return async (url,options)=>{
 const u=new URL(url),n=u.searchParams.get('nonce'),timestamp=u.searchParams.get('timestamp');
 assert.equal(u.origin+u.pathname,SUPPRESSION_ENDPOINT);assert.equal(options.redirect,'error');assert.equal(options.method,'GET');
 assert.match(n,/^[a-f0-9]{64}$/);
 const expected=createHmac('sha256',key).update('bellview-suppression-request-v1\nGET\n/api/suppressions/snapshot\n'+n+'\n'+timestamp).digest('hex');
 assert.equal(options.headers['X-Bellview-Suppression-Signature'],expected);
 assert.ok(!JSON.stringify(options.headers).includes(key));
 return response(payload({nonce:n,...getPayload()}));
};}
const file=()=>{const p=join(mkdtempSync(join(tmpdir(),'suppression-sync-')),'dnc.txt');writeFileSync(p,'# synced: 2026-11-30\n+15125550177\n');return p;};
const sync=(p,extra={})=>syncSuppression({config,dncPath:p,env:{BELLVIEW_SUPPRESSION_SYNC_SECRET:key},clock:()=>now,nonce,fetcher:server(),...extra});

test('signed live snapshot appends durably without replacing entries or external sync date',async()=>{
 const p=file(),fetcher=server(()=>({phones:['+15125550102','+15125550177']}));
 const result=await sync(p,{fetcher});assert.equal(result.added,1);
 assert.equal(readFileSync(p,'utf8'),'# synced: 2026-11-30\n+15125550177\n+15125550102\n');
 assert.equal((await sync(p,{fetcher})).added,0);
});

test('tampering, stale snapshots, scope, nonce, partial lists and source-not-ready fail closed before file writes',async()=>{
 const p=file(),before=readFileSync(p,'utf8');
 const bad=[{nonce:'b'.repeat(64)},{sourceId:'other-site'},{scope:'test'},{complete:false},{ready:false},{issuedAt:now-31000,expiresAt:now+1},{issuedAt:now+5001},{expiresAt:now},{expiresAt:now+30001},{phones:['+15125550102','+15125550102']},{phones:['not-a-number']}];
 for(const patch of bad){await assert.rejects(sync(p,{fetcher:async()=>response(payload(patch))}),/Suppression synchronization failed/);assert.equal(readFileSync(p,'utf8'),before);}
 const envelope=sign(payload());envelope.payload.phones.push('+15125550102');
 assert.throws(()=>verifySuppressionSnapshot(envelope,{key,nonce,now}),/signature rejected/);
});

test('network/auth/config failures never mutate the local list or create a mistaken path',async()=>{
 const p=file(),before=readFileSync(p,'utf8');
 for(const extra of [{env:{}},{config:{...config,required:false}},{config:{...config,endpoint:'https://other.example/api/suppressions/snapshot'}},{fetcher:async()=>{throw Error('network');}},{fetcher:async()=>new Response('{}',{status:503})},{fetcher:async()=>new Response('x'.repeat(400001),{headers:{'Content-Type':'application/json'}})}]){
  await assert.rejects(sync(p,extra));assert.equal(readFileSync(p,'utf8'),before);
 }
 const missing=p+'.missing';await assert.rejects(sync(missing));assert.equal(existsSync(missing),false);
});

function project(name){return makeProject('suppression-'+name,{mutate:c=>{c.config.suppression_sync=config;}});}
const run=(p,{fetcher=server(),onDial=()=>{},clock=()=>NOW}={})=>{
 const calls=[];let loads=0;
 return dispatch({paths:p.paths,root:p.root,env:ownerEnv(p.state,{BELLVIEW_SUPPRESSION_SYNC_SECRET:key}),live:true,clock,confirm:async()=>true,log:()=>{},suppressionFetcher:fetcher,loadAdapter:async()=>{loads++;return{KEY_ENV:'RETELL_DIAL_KEY',dial:async row=>{calls.push(row);onDial(row,calls.length);return{status:'stub-only'};}};}}).then(out=>({out,calls,loads}));
};

test('required synchronization failures and pre-existing DNC stop before adapter loading',async()=>{
 for(const [name,fetcher] of [['unready',server(()=>({ready:false}))],['unavailable',async()=>new Response('',{status:503})],['suppressed',server(()=>({phones:['+15125550101']}))]]){
  const p=project(name),{out,calls,loads}=await run(p,{fetcher});assert.ok(out.refused.length>0);assert.equal(calls.length,0);assert.equal(loads,0);
 }
 const p=project('preflight');assert.match(preflight({paths:p.paths,root:p.root,env:ownerEnv(p.state),now:NOW}).refuse.join(' '),/synchronization has not been verified/);
});

test('each row refreshes: a new opt-out prevents the queued callback without deleting its row',async()=>{
 const p=project('midrun');let requests=0;
 const fetcher=server(()=>({phones:++requests>=3?['+15125550102']:[]}));
 const before=readFileSync(p.paths.batch,'utf8');
 const {out,calls}=await run(p,{fetcher});
 assert.deepEqual(calls.map(x=>x.contact_id),['C-001','C-003']);assert.equal(requests,4);
 assert.ok(out.skipped.some(x=>x.contact_id==='C-002'));
 assert.equal(readFileSync(p.paths.batch,'utf8'),before,'suppression blocks dispatch; it does not cancel a scheduler row');
 assert.match(readFileSync(p.paths.dnc,'utf8'),/\+15125550102/);
});

test('a later sync failure stops subsequent rows even if config is removed mid-run',async()=>{
 const p=project('failure');let requests=0;const good=server();
 const {out,calls}=await run(p,{fetcher:(...args)=>++requests>=3?Promise.reject(Error('unavailable')):good(...args),onDial:()=>{const c=JSON.parse(readFileSync(p.paths.config));delete c.suppression_sync;writeFileSync(p.paths.config,JSON.stringify(c));}});
 assert.equal(calls.length,1);assert.ok(out.skipped.some(x=>/synchronization failed/.test(x.why)));
});

test('kill switch arriving during a network check blocks that row',async()=>{
 const p=project('kill');let requests=0;const good=server();
 const {out,calls}=await run(p,{fetcher:async(...args)=>{requests++;if(requests===2)writeFileSync(join(p.root,'voice/KILL'),'stop');return good(...args);}});
 assert.equal(calls.length,0);assert.ok(out.skipped.some(x=>/kill switch/.test(x.why)));
});

test('freshness expiring during post-sync validation prevents dispatch',async()=>{
 const p=project('expired-validation');let requests=0,afterSecond=0;const good=server();
 const fetcher=async(...args)=>{requests++;return good(...args);};
 // The first second-request clock reads validate the snapshot and refresh row
 // time; the later read models slow synchronous file validation reaching expiry.
 const clock=()=>new Date(requests>=2&&++afterSecond>=3?now+30000:now);
 const {out,calls}=await run(p,{fetcher,clock});
 assert.equal(calls.length,0);assert.ok(out.skipped.some(x=>/expired during validation/.test(x.why)));
});

test('enabling required suppression mid-run stops before the next adapter invocation',async()=>{
 const p=makeProject('suppression-enabled-midrun');
 const {out,calls}=await run(p,{onDial:()=>{
  const c=JSON.parse(readFileSync(p.paths.config,'utf8'));
  c.suppression_sync=config;writeFileSync(p.paths.config,JSON.stringify(c));
 }});
 assert.deepEqual(calls.map(row=>row.contact_id),['C-001']);
 assert.ok(out.skipped.some(row=>/enabled mid-run; restart required/.test(row.why)));
});

test('snapshot expiry after reservation prevents calling and preserves the attempt reservation',async()=>{
 const p=project('expired-reservation');let requests=0;const good=server();
 const fetcher=async(...args)=>{requests++;return good(...args);};
 const clock=()=>new Date(requests>=2&&existsSync(join(p.state,'dispatch-log.jsonl'))?now+30000:now);
 const {out,calls}=await run(p,{fetcher,clock});
 assert.equal(calls.length,0);
 assert.ok(out.skipped.some(row=>/expired after reservation/.test(row.why)));
 assert.match(readFileSync(p.paths.attempts,'utf8'),/\+15125550101,.*dispatched/);
 assert.equal(readFileSync(join(p.state,'dispatch-log.jsonl'),'utf8').trim().split('\n').length,1);
});
