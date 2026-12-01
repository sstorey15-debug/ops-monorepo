import {build,validate} from './build.mjs';
const bundle=build(process.argv[2]??'A');
console.log(JSON.stringify({name:bundle.agent.agent_name,...validate(bundle),sha256:bundle.manifest.artifactSha256,scope:bundle.manifest.scope,sourceFiles:bundle.manifest.sources.map(s=>s.file),blockers:bundle.manifest.productionBlockers},null,2));
