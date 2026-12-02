import { createHmac, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import Retell from 'retell-sdk';
import { loadConfig, runtimeKey, webhookPaths } from './retell-webhook.mjs';
import { openStore } from './store.mjs';
import { initializeWebhookStore, drainEvents } from './webhook-store.mjs';

export function webhookUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !webhookPaths.includes(url.pathname)) throw new Error('Use the public HTTPS /api/webhooks/retell URL (or the /webhooks/retell alias)');
  if (url.port && url.port !== '443') throw new Error('Use standard public HTTPS');
  if (!/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(url.hostname) || !url.hostname.includes('.') || /(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/.test(url.hostname) || /^\d+(?:\.\d+){3}$/.test(url.hostname)) throw new Error('Use a public DNS hostname');
  return url.href;
}

export function signBody(raw,key,timestamp=Date.now()) {
  return `v=${timestamp},d=${createHmac('sha256',key).update(raw+timestamp).digest('hex')}`;
}

export async function probeWebhook({url,key,agentId,agentVersion=0,fetcher=fetch}) {
  url = webhookUrl(url);
  const now = Date.now();
  const callId = `probe_${randomUUID().replaceAll('-','')}`;
  const call = { call_id:callId,agent_id:agentId,agent_version:agentVersion,call_type:'web_call',start_timestamp:now,end_timestamp:now,duration_ms:0 };
  const post = (raw,signature) => fetcher(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json','X-Retell-Signature':signature},body:raw});
  const raw = JSON.stringify({event:'call_analyzed',call});
  if ((await post(raw,signBody(raw,key,now-600001))).status !== 401) throw new Error('Expired signature accepted');
  if ((await post(raw+' ',signBody(raw,key))).status !== 401) throw new Error('Altered body accepted');
  // Intentional disorder, replay and all three event types, without a Retell call.
  for (const event of ['call_analyzed','call_started','call_ended','call_analyzed']) {
    const payload = JSON.stringify({event,call});
    if ((await post(payload,signBody(payload,key))).status !== 202) throw new Error('Signed probe rejected');
  }
  return {url,agentId,agentVersion,callId,verifiedAt:Date.now()};
}

async function main() {
  const config = loadConfig(process.env.BELLVIEW_WEBHOOK_CONFIG);
  const agentId = process.argv[3];
  if (config.agents[agentId]?.internalTest !== true) throw new Error('Probe requires an explicitly configured test agent');
  const key = runtimeKey();
  const client = new Retell({apiKey:process.env.RETELL_API_KEY,maxRetries:0,timeout:20000});
  const agent = await client.agent.retrieve(agentId);
  if (agent.is_published !== false || !/^Bellview CE TEST\b/.test(agent.agent_name ?? '')) throw new Error('Probe requires the unpublished Bellview test agent');
  const proof = await probeWebhook({url:process.argv[2],key,agentId,agentVersion:agent.version});
  const db = openStore(config.databasePath,config.source);
  try {
    initializeWebhookStore(db);
    while (drainEvents(db)) { /* drain the bounded durable queue */ }
    const call = db.prepare('SELECT * FROM retell_webhook_calls WHERE call_id=?').get(proof.callId);
    const count = db.prepare('SELECT COUNT(*) AS n FROM retell_webhook_events WHERE call_id=?').get(proof.callId).n;
    if (!call || call.stage !== 2 || count !== 3 || JSON.parse(call.review_json).internalTest !== true) throw new Error('Probe did not reach this database or deduplication failed');
    proof.databaseVerified = true;
    const file = process.argv[4];
    if (!file) throw new Error('Provide a private proof output path');
    writeFileSync(file,JSON.stringify(proof,null,2)+'\n',{mode:0o600,flag:'wx'});
    console.log('Public HTTPS signature, replay, ordering and durable-store probe passed. No Retell calls placed.');
  } finally { db.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(() => { console.error('Webhook probe failed; endpoint is not verified.'); process.exitCode=1; });
