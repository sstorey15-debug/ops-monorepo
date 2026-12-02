import { readFileSync, writeFileSync, lstatSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import Retell from 'retell-sdk';
import { loadConfig } from './retell-webhook.mjs';
import { webhookUrl } from './webhook-probe.mjs';
import { events } from './webhook-store.mjs';

export async function connectWebhook({client,config,agentId,proof,backup}) {
  const url = webhookUrl(proof.url);
  if (config.agents[agentId]?.internalTest !== true || proof.agentId !== agentId || proof.databaseVerified !== true ||
      !Number.isSafeInteger(proof.verifiedAt) || Date.now()-proof.verifiedAt > 15*60*1000 || proof.verifiedAt > Date.now()) throw new Error('A recent verified public test-agent probe is required');
  const before = await client.agent.retrieve(agentId);
  if (before.agent_id !== agentId || before.is_published !== false || before.version !== proof.agentVersion || !/^Bellview CE TEST\b/.test(before.agent_name ?? '')) throw new Error('Only the verified unpublished Bellview test version may be connected');
  const previous = {agentId,version:before.version,url:before.webhook_url??null,events:before.webhook_events??null,timeout:before.webhook_timeout_ms??null};
  backup(previous); // private durable recovery evidence BEFORE the vendor mutation
  await client.agent.update(agentId,{version:before.version,webhook_url:url,webhook_events:events,webhook_timeout_ms:10000});
  const after = await client.agent.retrieve(agentId,{version:before.version});
  if (after.webhook_url !== url || after.is_published !== false || after.version !== before.version ||
      after.webhook_timeout_ms !== 10000 || events.some(event => !after.webhook_events?.includes(event))) throw new Error('Webhook update requires reconciliation');
  return {agentId,version:after.version,webhookUrl:url,published:false};
}
async function main() {
  const config = loadConfig(process.env.BELLVIEW_WEBHOOK_CONFIG);
  const [agentId,proofPath,backupPath] = process.argv.slice(2);
  if (!backupPath) throw new Error('Provide agent ID, private probe evidence and unused private backup path');
  const info = lstatSync(proofPath);
  if (!info.isFile() || (info.mode & 0o077)) throw new Error('Probe evidence must be private');
  const client = new Retell({apiKey:process.env.RETELL_API_KEY,maxRetries:0,timeout:20000});
  const result = await connectWebhook({client,config,agentId,proof:JSON.parse(readFileSync(proofPath,'utf8')),
    backup:previous => writeFileSync(backupPath,JSON.stringify(previous,null,2)+'\n',{mode:0o600,flag:'wx'})});
  console.log(JSON.stringify(result));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(() => { console.error('Webhook connection failed. Preserve the private backup and reconcile Retell settings before retrying.'); process.exitCode=1; });
