/** Read-only authenticated suppression synchronization. No dialing API or adapter. */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { openSync, readFileSync, writeSync, fsyncSync, closeSync, constants } from 'node:fs';

export const SUPPRESSION_ENDPOINT='https://bellview-ce-operations.sstorey15.chatgpt.site/api/suppressions/snapshot';
export const SUPPRESSION_SOURCE='appgprj_6b105c9b6fc481918b98c224462ac75c';
const REQUEST_PREFIX='bellview-suppression-request-v1\nGET\n/api/suppressions/snapshot\n';
const RESPONSE_PREFIX='bellview-suppression-response-v1\n';
const MAX_BYTES=400_000;
const fail=message=>{throw new Error(message);};
const hmac=(key,text)=>createHmac('sha256',key).update(text).digest('hex');

export function validateSuppressionConfig(config) {
 if(!config||typeof config!=='object'||Array.isArray(config)||config.required!==true)fail('suppression_sync must explicitly require synchronization');
 if(config.endpoint!==SUPPRESSION_ENDPOINT||config.source_id!==SUPPRESSION_SOURCE)fail('suppression endpoint or source is not the reviewed Bellview service');
 if(config.key_env!=='BELLVIEW_SUPPRESSION_SYNC_SECRET')fail('use the dedicated suppression sync secret environment variable');
 return config;
}

export function verifySuppressionSnapshot(envelope,{key,nonce,now,sourceId=SUPPRESSION_SOURCE}) {
 if(!envelope||typeof envelope!=='object'||Array.isArray(envelope)||!/^[a-f0-9]{64}$/.test(envelope.signature??''))fail('invalid suppression snapshot envelope');
 const p=envelope.payload;
 if(!p||typeof p!=='object'||Array.isArray(p))fail('invalid suppression snapshot payload');
 const expected=Buffer.from(hmac(key,RESPONSE_PREFIX+JSON.stringify(p)),'hex');
 if(!timingSafeEqual(expected,Buffer.from(envelope.signature,'hex')))fail('suppression snapshot signature rejected');
 if(p.schema!=='bellview-suppression-v1'||p.sourceId!==sourceId||p.scope!=='production'||p.complete!==true||p.nonce!==nonce)fail('suppression snapshot identity or completeness rejected');
 if(!Number.isSafeInteger(p.issuedAt)||!Number.isSafeInteger(p.expiresAt)||p.issuedAt>now+5000||p.expiresAt<=now||p.expiresAt<=p.issuedAt||p.expiresAt-p.issuedAt>30000||now-p.issuedAt>30000)fail('suppression snapshot expired or clock invalid');
 if(p.ready!==true)fail('suppression source is not ready: production binding or unresolved opt-out requires review');
 if(!Array.isArray(p.phones)||p.phones.length>10000||p.phones.some(x=>typeof x!=='string'||!/^\+[1-9]\d{7,14}$/.test(x))||new Set(p.phones).size!==p.phones.length)fail('suppression phone list rejected');
 return p;
}

async function responseText(response) {
 if(Number(response.headers.get('content-length'))>MAX_BYTES)fail('suppression response too large');
 const reader=response.body?.getReader();if(!reader)fail('suppression response body missing');
 let size=0,text='';const decoder=new TextDecoder('utf-8',{fatal:true});
 try {while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>MAX_BYTES){await reader.cancel();fail('suppression response too large');}text+=decoder.decode(part.value,{stream:true});}return text+decoder.decode();}
 finally {reader.releaseLock();}
}

export function appendSuppressions(path,phones) {
 // Never replace the owner's list or advance its external-list sync date.
 // Opening read+append requires an existing file, so a mistaken path cannot
 // silently create a different list from the one the owner dialer uses.
 const fd=openSync(path,constants.O_RDWR|constants.O_APPEND|constants.O_NOFOLLOW);
 try {
  const text=readFileSync(fd,'utf8');const known=new Set(text.split(/\r?\n/).map(s=>s.trim()));
  const added=phones.filter(n=>!known.has(n));
  if(added.length){const bytes=Buffer.from((text.length&&!text.endsWith('\n')?'\n':'')+added.join('\n')+'\n');let offset=0;while(offset<bytes.length)offset+=writeSync(fd,bytes,offset,bytes.length-offset,null);fsyncSync(fd);}
  return added.length;
 }finally{closeSync(fd);}
}

export async function syncSuppression({config,dncPath,env=process.env,clock=()=>Date.now(),fetcher=fetch,nonce=randomBytes(32).toString('hex')}) {
 validateSuppressionConfig(config);
 const key=env[config.key_env];if(typeof key!=='string'||key.length<32||key.length>256)fail('dedicated suppression sync secret is missing or invalid');
 if(!/^[a-f0-9]{64}$/.test(nonce))fail('invalid suppression request nonce');
 const timestamp=clock();if(!Number.isSafeInteger(timestamp))fail('invalid suppression clock');
 const url=new URL(config.endpoint);url.searchParams.set('nonce',nonce);url.searchParams.set('timestamp',String(timestamp));
 const controller=new AbortController();let timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('suppression synchronization timed out'));},5000);});
 try {
  const work=(async()=>{
   const response=await fetcher(url.href,{method:'GET',redirect:'error',signal:controller.signal,headers:{Accept:'application/json','X-Bellview-Suppression-Signature':hmac(key,REQUEST_PREFIX+nonce+'\n'+timestamp)}});
   if(response.status!==200)fail('suppression service refused or is unavailable');
   if(!/^application\/json\b/i.test(response.headers.get('content-type')??''))fail('suppression response is not JSON');
   const envelope=JSON.parse(await responseText(response));
   const payload=verifySuppressionSnapshot(envelope,{key,nonce,now:clock(),sourceId:config.source_id});
   if(controller.signal.aborted)fail('suppression synchronization timed out');
   const added=appendSuppressions(dncPath,payload.phones);
   return {added,total:payload.phones.length,checkedAt:payload.issuedAt,expiresAt:payload.expiresAt};
  })();
  return await Promise.race([work,deadline]);
 }catch{throw new Error('Suppression synchronization failed; nothing may be dispatched until it succeeds.');}
 finally{clearTimeout(timer);controller.abort();}
}
