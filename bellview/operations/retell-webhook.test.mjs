import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { once } from 'node:events';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:net';
import { openStore, importSnapshot } from './store.mjs';
import { createWebhookServer, loadConfig, runtimeKey } from './retell-webhook.mjs';
import { initializeWebhookStore, prepareEvent, acceptEvent, drainEvents, flushSuppressions, webhookStatus, exportReviewQueue } from './webhook-store.mjs';
import { signBody, probeWebhook, webhookUrl } from './webhook-probe.mjs';
import { connectWebhook } from './webhook-connect.mjs';

const key = 'synthetic-local-webhook-test-key';
const agentId = 'agent_bellview_test';
const config = {source:'actual',agents:{[agentId]:{internalTest:true},agent_bellview_production:{internalTest:false}}};
const makeEvent = (event='call_analyzed',change={}) => ({event,call:{call_id:'call_synthetic',agent_id:agentId,agent_version:0,call_type:'phone_call',direction:'outbound',start_timestamp:1000,end_timestamp:2000,duration_ms:1000,...change}});
function memory() { const db=openStore(':memory:','actual'); initializeWebhookStore(db); return db; }
async function fixture(t, options={}) {
  const dir=mkdtempSync(join(tmpdir(),'bellview-webhook-'));
  const path=join(dir,'operations.sqlite');
  const dncPath=join(dir,'dnc.txt');
  writeFileSync(dncPath,'# synced: 2026-12-01\n+12125550199\n',{mode:0o600});
  const db=openStore(path,'actual');
  const bound={...config,dncPath,...options.config};
  const server=createWebhookServer({db,config:bound,key,maxBytes:options.maxBytes});
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();rmSync(dir,{recursive:true,force:true});});
  const post=async(value,extra={})=>{
    const raw=typeof value==='string'?value:JSON.stringify(value);
    return fetch(`${base}/webhooks/retell`,{method:'POST',headers:{'Content-Type':'application/json','X-Retell-Signature':signBody(raw,key),...extra},body:raw});
  };
  return {db,post,base,path,dncPath,dir,bound};
}

test('official signature verification uses exact UTF-8 bytes, then strips private fields',async t=>{
  const f=await fixture(t);
  const body=makeEvent('call_analyzed',{transcript:'PRIVATE récit',recording_url:'https://private.example/audio',metadata:{name:'PRIVATE_PERSON',contact_id:'contact_synthetic'},call_analysis:{custom_analysis_data:{disposition:'INTERESTED',target_agent_reached:true,callback_request:'PRIVATE_TIME',current_provider:'PRIVATE_PROVIDER',objections:'PRICE'}}});
  const raw=JSON.stringify(body,null,2);
  assert.equal((await f.post(raw)).status,202);
  drainEvents(f.db);
  assert.equal(webhookStatus(f.db).calls,1);
  const saved=JSON.stringify(f.db.prepare('SELECT payload FROM retell_webhook_events').all());
  assert.doesNotMatch(saved,/PRIVATE|recording_url|transcript/);
  assert.match(saved,/contact_synthetic/);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM records').get().n,0);
});

test('rejects missing, forged, tampered, expired, and future signatures before persistence',async t=>{
  const f=await fixture(t); const raw=JSON.stringify(makeEvent());
  for(const signature of ['',signBody(raw,'wrong-key'),signBody(raw+' ',key),signBody(raw,key,Date.now()-600000),signBody(raw,key,Date.now()+600000),'v=1,d=garbage']) {
    assert.equal((await f.post(raw,{'X-Retell-Signature':signature})).status,401);
  }
  assert.deepEqual(webhookStatus(f.db).events,{});
});

test('HTTP boundary rejects invalid JSON, unrelated agents, compression and methods',async t=>{
  const f=await fixture(t);
  assert.equal((await f.post('{')).status,400);
  assert.equal((await f.post(makeEvent('call_analyzed',{agent_id:'agent_unrelated'}))).status,403);
  assert.equal((await f.post(makeEvent(),{'Content-Encoding':'gzip'})).status,415);
  assert.equal((await f.post(makeEvent(),{'Content-Type':'text/plain'})).status,415);
  assert.equal((await fetch(`${f.base}/webhooks/retell`)).status,405);
  assert.equal((await fetch(`${f.base}/api/agents`)).status,404);
  assert.equal((await f.post(makeEvent('transcript_updated'))).status,204);
  assert.deepEqual(webhookStatus(f.db).events,{});
});

test('the supplied Sites path and original alias share signature verification and deduplication',async t=>{
  const f=await fixture(t);
  const raw=JSON.stringify(makeEvent());
  for(const path of ['/api/webhooks/retell','/webhooks/retell']) {
    assert.equal((await fetch(f.base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:raw})).status,401);
    assert.equal((await fetch(f.base+path,{method:'POST',headers:{'Content-Type':'application/json','X-Retell-Signature':signBody(raw,key)},body:raw})).status,202);
  }
  drainEvents(f.db);
  assert.equal(webhookStatus(f.db).events.processed,1);
  assert.equal(webhookUrl('https://bellview-ce-operations.sstorey15.chatgpt.site/api/webhooks/retell'),'https://bellview-ce-operations.sstorey15.chatgpt.site/api/webhooks/retell');
  assert.equal((await fetch(`${f.base}/api/agents`)).status,404);
});

test('a login-gated endpoint cannot produce successful connection probe evidence',async()=>{
  await assert.rejects(()=>probeWebhook({
    url:'https://bellview-ce-operations.sstorey15.chatgpt.site/api/webhooks/retell',key,agentId,
    fetcher:async()=>({status:401}),
  }),/Signed probe rejected/);
});

test('oversized fixed-length and chunked requests are rejected without persistence',async t=>{
  const f=await fixture(t,{maxBytes:512});
  assert.equal((await f.post('x'.repeat(1024))).status,413);
  const code=await new Promise((resolve,reject)=>{
    const req=request(`${f.base}/webhooks/retell`,{method:'POST',headers:{'Content-Type':'application/json','X-Retell-Signature':'v=1,d=0','Transfer-Encoding':'chunked'}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});
    req.on('error',reject);req.write('x'.repeat(400));req.end('x'.repeat(400));
  });
  assert.equal(code,413);
  assert.deepEqual(webhookStatus(f.db).events,{});
});

test('equivalent redeliveries deduplicate even when JSON formatting and unretained fields differ',()=>{
  const db=memory();
  try {
    const body=makeEvent();
    assert.equal(acceptEvent(db,prepareEvent(body,config)).duplicate,false);
    assert.equal(acceptEvent(db,prepareEvent({...body,call:{...body.call,transcript:'discarded'}},config)).duplicate,true);
    drainEvents(db);
    assert.equal(webhookStatus(db).events.processed,1);
  } finally {db.close();}
});

test('all six lifecycle arrival orders preserve the analyzed disposition and never import unreviewed calls',()=>{
  for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]) {
    const db=memory();
    try {
      const items=[makeEvent('call_started'),makeEvent('call_ended'),makeEvent('call_analyzed',{call_analysis:{custom_analysis_data:{disposition:'WEBSITE_DIRECTED',target_agent_reached:true}}})];
      for(const index of order) { acceptEvent(db,prepareEvent(items[index],config));drainEvents(db); }
      const out=exportReviewQueue(db);
      assert.equal(out.retell[0].review.disposition,'WEBSITE_DIRECTED');
      assert.equal(out.retell[0].review.internalTest,true);
      assert.throws(()=>importSnapshot(db,out,{approvedVersions:{},approvedPaymentLinks:[]}),/Review webhook outcomes/);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM records').get().n,0);
    } finally {db.close();}
  }
});

test('same-stage contradictory revisions are retained and flagged instead of trusting arrival order',()=>{
  const db=memory();
  try {
    for(const disposition of ['INTERESTED','NOT_INTERESTED']) {
      acceptEvent(db,prepareEvent(makeEvent('call_analyzed',{call_analysis:{custom_analysis_data:{disposition}}}),config));drainEvents(db);
    }
    assert.equal(webhookStatus(db).conflicts,1);
    assert.equal(webhookStatus(db).events.processed,2);
    assert.equal(exportReviewQueue(db).retell[0].review.disposition,'INTERESTED');
  } finally {db.close();}
});

test('DNC wins across phases and invalid objection tags, and fsyncs append-only owner suppression',async t=>{
  const f=await fixture(t);
  const base={agent_id:'agent_bellview_production',to_number:'+12125550101'};
  const dnc=makeEvent('call_ended',{...base,call_analysis:{custom_analysis_data:{do_not_call:true,objections:'PRICE,NEW_UNKNOWN_TAG'}}});
  assert.equal((await f.post(dnc)).status,202);
  assert.equal((await f.post(dnc)).status,202);
  assert.equal((await f.post(makeEvent('call_analyzed',{...base,call_analysis:{custom_analysis_data:{disposition:'INTERESTED'}}}))).status,202);
  drainEvents(f.db);
  assert.equal(exportReviewQueue(f.db).retell[0].review.disposition,'DNC');
  assert.equal(readFileSync(f.dncPath,'utf8'),'# synced: 2026-12-01\n+12125550199\n+12125550101\n');
  assert.equal(webhookStatus(f.db).pendingSuppressions,0);
});

test('a late earlier-phase DNC overrides a processed analysis',()=>{
  const db=memory();try {
    for(const body of [makeEvent('call_analyzed',{call_analysis:{custom_analysis_data:{disposition:'INTERESTED'}}}),makeEvent('call_ended',{collected_dynamic_variables:{bv_disposition:'DNC'}})]) {
      acceptEvent(db,prepareEvent(body,config));drainEvents(db);
    }
    assert.equal(exportReviewQueue(db).retell[0].review.disposition,'DNC');
  } finally {db.close();}
});

test('durable DNC entries are restored append-only if an older DNC file is restored',async t=>{
  const f=await fixture(t);
  const body=makeEvent('call_ended',{agent_id:'agent_bellview_production',to_number:'+12125550103',collected_dynamic_variables:{bv_disposition:'DNC'}});
  assert.equal((await f.post(body)).status,202);
  writeFileSync(f.dncPath,'# synced: 2026-11-30\n+12125550199\n');
  assert.equal(flushSuppressions(f.db,f.dncPath),1);
  assert.equal(readFileSync(f.dncPath,'utf8'),'# synced: 2026-11-30\n+12125550199\n+12125550103\n');
  assert.equal(flushSuppressions(f.db,f.dncPath),0);
});

test('test calls cannot write production DNC even when incoming metadata claims otherwise',async t=>{
  const f=await fixture(t);
  for(const change of [{agent_id:agentId,call_type:'phone_call'},{agent_id:'agent_bellview_production',call_type:'web_call'}]) {
    assert.equal((await f.post(makeEvent('call_analyzed',{...change,to_number:'+12125550101',metadata:{internalTest:false},collected_dynamic_variables:{bv_disposition:'DNC'}}))).status,202);
  }
  assert.equal(readFileSync(f.dncPath,'utf8'),'# synced: 2026-12-01\n+12125550199\n');
});

test('suppression filesystem failures return 503 but preserve events for restart and retry',async t=>{
  const f=await fixture(t);
  rmSync(f.dncPath);
  const body=makeEvent('call_ended',{agent_id:'agent_bellview_production',to_number:'+12125550102',collected_dynamic_variables:{bv_disposition:'DNC'}});
  assert.equal((await f.post(body)).status,503);
  assert.equal(webhookStatus(f.db).pendingSuppressions,1);
  assert.equal((await fetch(`${f.base}/healthz`)).status,503);
  writeFileSync(f.dncPath,'# synced: 2026-12-01\n',{mode:0o600});
  assert.equal((await f.post(body)).status,202);
  assert.match(readFileSync(f.dncPath,'utf8'),/\+12125550102/);
  assert.equal(webhookStatus(f.db).pendingSuppressions,0);
});

test('missing production opt-out number remains visible as an unresolved suppression',async t=>{
  const f=await fixture(t);
  assert.equal((await f.post(makeEvent('call_ended',{agent_id:'agent_bellview_production',collected_dynamic_variables:{bv_disposition:'DNC'}}))).status,202);
  assert.equal(webhookStatus(f.db).pendingSuppressions,1);
  assert.equal((await fetch(`${f.base}/healthz`)).status,503);
});

test('durable acceptance survives database reopening before processing',()=>{
  const dir=mkdtempSync(join(tmpdir(),'webhook-restart-'));const path=join(dir,'ops.sqlite');
  let db=openStore(path,'actual');
  try {
    initializeWebhookStore(db);acceptEvent(db,prepareEvent(makeEvent(),config));db.close();
    db=openStore(path,'actual');initializeWebhookStore(db);drainEvents(db);
    assert.equal(webhookStatus(db).events.processed,1);
    assert.equal(webhookStatus(db).calls,1);
  } finally {db.close();rmSync(dir,{recursive:true,force:true});}
});

test('poison events roll back, become dead letters after bounded retries, and can be recovered',()=>{
  const db=memory();try {
    acceptEvent(db,prepareEvent(makeEvent(),config));
    db.exec("CREATE TRIGGER test_failure BEFORE INSERT ON retell_webhook_calls BEGIN SELECT RAISE(ABORT,'synthetic failure'); END;");
    for(let i=0;i<8;i++) drainEvents(db);
    assert.equal(webhookStatus(db).events.dead_letter,1);
    assert.equal(webhookStatus(db).calls,0);
    assert.equal(db.prepare('SELECT attempts FROM retell_webhook_events').get().attempts,5);
    db.exec("DROP TRIGGER test_failure; UPDATE retell_webhook_events SET status='pending',attempts=0;");
    drainEvents(db);assert.equal(webhookStatus(db).events.processed,1);
  } finally {db.close();}
});

test('reported purchases remain CHECKOUT_STARTED and pending verification',()=>{
  const event=prepareEvent(makeEvent('call_analyzed',{call_analysis:{custom_analysis_data:{disposition:'SALE',target_agent_reached:true}}}),config);
  assert.equal(event.review.disposition,'CHECKOUT_STARTED');
  assert.equal(event.review.context.checkout_status,'pending_verification');
});

test('configuration fails closed for unknown agent modes, nonprivate DNC and proxy-only signing material',()=>{
  const dir=mkdtempSync(join(tmpdir(),'webhook-config-'));const file=join(dir,'config.json');const dncPath=join(dir,'dnc.txt');
  try {
    assert.throws(()=>runtimeKey({RETELL_API_KEY:'proxy-placeholder-secret'}));
    assert.equal(runtimeKey({RETELL_WEBHOOK_API_KEY:key,RETELL_API_KEY:'proxy-placeholder'}),key);
    writeFileSync(dncPath,'',{mode:0o644});
    chmodSync(dncPath,0o644);
    writeFileSync(file,JSON.stringify({...config,databasePath:join(dir,'ops.sqlite'),dncPath}));
    assert.throws(()=>loadConfig(file),/0600/);
    chmodSync(dncPath,0o600);assert.equal(loadConfig(file).port,3100);
    writeFileSync(file,JSON.stringify({...config,databasePath:join(dir,'ops.sqlite'),agents:{agent_missing:{}}}));
    assert.throws(()=>loadConfig(file),/internalTest/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('public probe executes negative signatures, three lifecycle types and a replay without vendor calls',async()=>{
  const seen=[];
  const proof=await probeWebhook({url:'https://hooks.bellviewce.com/webhooks/retell',key,agentId,fetcher:async(url,options)=>{
    seen.push(options);return {status:seen.length<=2?401:202};
  }});
  assert.equal(seen.length,6);assert.equal(proof.agentId,agentId);
  assert.ok(seen.every(row=>JSON.parse(row.body).call.call_type==='web_call'));
  for(const url of ['http://hooks.bellviewce.com/webhooks/retell','https://127.0.0.1/webhooks/retell','https://hooks.bellviewce.com/other','https://user:pass@hooks.bellviewce.com/webhooks/retell']) assert.throws(()=>webhookUrl(url));
});

test('Retell connection is a narrow draft-only update backed up before mutation',async()=>{
  const before={agent_id:agentId,agent_name:'Bellview CE TEST A',version:0,is_published:false};
  const proof={url:'https://hooks.bellviewce.com/webhooks/retell',agentId,agentVersion:0,verifiedAt:Date.now(),databaseVerified:true};
  const actions=[];let patch;
  const client={agent:{retrieve:async()=>patch?{...before,...patch}:before,update:async(id,body)=>{actions.push('update');assert.equal(id,agentId);patch=body;}}};
  const result=await connectWebhook({client,config,agentId,proof,backup:()=>actions.push('backup')});
  assert.deepEqual(actions,['backup','update']);
  assert.deepEqual(Object.keys(patch).sort(),['version','webhook_events','webhook_timeout_ms','webhook_url']);
  assert.equal(result.published,false);
  before.is_published=true;patch=null;
  await assert.rejects(()=>connectWebhook({client,config,agentId,proof,backup:()=>{throw new Error('must not reach');}}),/unpublished/);
  await assert.rejects(()=>connectWebhook({client,config,agentId,proof:{...proof,verifiedAt:1},backup:()=>{}}),/recent/);
});

test('real CLI starts, accepts an event, stops cleanly, and exports private review data after restart',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'webhook-cli-'));
  const listener=createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');
  const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
  const path=join(dir,'config.json');
  writeFileSync(path,JSON.stringify({source:'actual',databasePath:join(dir,'operations.sqlite'),port,agents:{[agentId]:{internalTest:true}}}),{mode:0o600});
  const env={...process.env,BELLVIEW_WEBHOOK_CONFIG:path,RETELL_API_KEY:key,RETELL_WEBHOOK_API_KEY:key};
  const entry=new URL('./retell-webhook.mjs',import.meta.url).pathname;
  const child=spawn(process.execPath,[entry,'serve'],{env,stdio:['ignore','pipe','pipe']});
  try {
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(new Error('CLI failed to start')),5000);
      child.stdout.on('data',data=>{if(data.toString().includes('listening')){clearTimeout(timeout);resolve();}});
      child.once('exit',code=>{clearTimeout(timeout);reject(new Error(`CLI exited ${code}`));});
    });
    const raw=JSON.stringify(makeEvent());
    const response=await fetch(`http://127.0.0.1:${port}/webhooks/retell`,{method:'POST',headers:{'Content-Type':'application/json','X-Retell-Signature':signBody(raw,key)},body:raw});
    assert.equal(response.status,202);
    const exited=once(child,'exit');child.kill('SIGTERM');await exited;
    const result=JSON.parse(execFileSync(process.execPath,[entry,'retry'],{env,encoding:'utf8'}));
    assert.equal(result.calls,1);
    const out=join(dir,'review.json');
    execFileSync(process.execPath,[entry,'export',out],{env});
    assert.equal(JSON.parse(readFileSync(out,'utf8')).retell[0].review.reviewRequired,true);
  } finally {if(child.exitCode===null)child.kill('SIGKILL');rmSync(dir,{recursive:true,force:true});}
});
