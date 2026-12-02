// Support is now fixed native text. Inspect it without invoking any model.
import {fileURLToPath} from 'node:url';
import {build} from './build.mjs';
export function checkSupport() {
 return ['A','B','C'].flatMap(variant=>{
  const bundle=build(variant);
  return ['support','support_email'].map(id=>{
   const node=bundle.flow.nodes.find(n=>n.id===`finish_${id}`);
   if(node.instruction.type!=='static_text')throw new Error('Support ending must be static');
   return {variant,id,artifactSha256:bundle.manifest.artifactSha256,mode:'compiled-static-text',routeSelectionTested:false,retellRequests:0,modelRequests:0,reply:node.instruction.text};
  });
 });
}
if(process.argv[1]===fileURLToPath(import.meta.url)){if(process.argv.length!==2)throw new Error('Usage: local-support.mjs');console.log(JSON.stringify(checkSupport(),null,2));}
