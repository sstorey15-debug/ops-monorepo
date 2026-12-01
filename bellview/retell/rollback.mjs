import Retell from 'retell-sdk';
import {fileURLToPath} from 'node:url';
import {deploy,readState,sdkClient} from './deploy.mjs';
export async function rollback({client,statePath,artifactSha256,approvedSha256}) {
 const state=readState(statePath);
 const entry=state?.history?.find(h=>h.artifactSha256===artifactSha256);
 if(!entry) throw new Error('No retained, successfully deployed snapshot matches that fingerprint.');
 return deploy({client,statePath,bundle:entry.bundle,approvedSha256});
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 try {
  const [variant,sha,flag,approval,...extra]=process.argv.slice(2);
  if(!['A','B','C'].includes(variant)||flag!=='--approve'||extra.length) throw new Error('Usage: npm run retell:rollback -- A PRIOR_SHA --approve PRIOR_SHA');
  const r=await rollback({client:sdkClient(),statePath:fileURLToPath(new URL(`../../voice/operations/retell/test-${variant}.json`,import.meta.url)),artifactSha256:sha,approvedSha256:approval});
  console.log(JSON.stringify({status:r.status,agentId:r.agentId,flowId:r.flowId,restored:r.artifactSha256}));
 } catch(e) {console.error(e instanceof Retell.APIError?`Retell rollback failed (${e.status??'network'}); reconcile private state before retrying.`:e.message);process.exitCode=1;}
}
