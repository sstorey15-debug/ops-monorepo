import './offline-network-guard.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import dns from 'node:dns';
import {build} from './build.mjs';
import {replay,regressionRoutes} from './offline-routes.mjs';
for(const route of regressionRoutes) test(`offline selected route: ${route.name}`,()=>{
 const result=replay(route);assert.equal(result.variables.bv_disposition,route.outcome);
 for(const id of route.visits??[]) assert.ok(result.trace.includes(id));
 assert.equal(result.trace.filter(id=>/^reask_[12]$/.test(id)).length<=2,true);
 if(route.name.includes('retains supplied consent')) assert.equal(result.trace.filter(id=>id==='opening').length,1);
});
for(const n of build().flow.nodes.filter(n=>n.type==='conversation')) test(`forced DNC destination from ${n.id} records DNC and ends verbatim`,()=>{
 const r=replay({start:n.id,choices:[{global:'dnc'}]});
 assert.deepEqual(r.trace,[n.id,'dnc','finish_dnc']);assert.equal(r.variables.bv_disposition,'DNC');
 assert.deepEqual(r.closing,{type:'static_text',text:'Understood. I will end the call now. Goodbye.'});
});
test('native consent equations exclude commercial FAQ and post-consent identity route',()=>{
 for(const global of ['product_question','identity_question']) assert.throws(()=>replay({start:'opening',choices:[{global}]}),/Consent equation/);
 assert.throws(()=>replay({start:'offer',variables:{processing_consent:'true'},choices:[{global:'identity_before_consent'}]}),/Consent equation/);
});
test('route regressions detect deleted exits, wrong disposition and continued conversation',()=>{
 const goodbye=regressionRoutes.find(r=>r.name==='product_question goodbye preserves CHECKOUT_STARTED');
 const b=build();b.flow.nodes.find(n=>n.id==='product_question').edges=b.flow.nodes.find(n=>n.id==='product_question').edges.filter(e=>e.destination_node_id!=='checkout_incomplete');
 assert.throws(()=>replay(goodbye,b),/Missing or ambiguous edge/);
 const dnc=build();dnc.flow.nodes.find(n=>n.id==='dnc').variables[0].choices=['INTERESTED'];
 assert.notEqual(replay({start:'offer',choices:[{global:'dnc'}]},dnc).variables.bv_disposition,'DNC');
 assert.throws(()=>replay({start:'offer',choices:[{global:'dnc'},{to:'website'}]}),/continued after end/);
});
test('every ordinary path has at most two reasks and no recovery restart',()=>{
 const by=new Map(build().flow.nodes.map(n=>[n.id,n]));
 const max=(id,stack=new Set())=>{assert.ok(!stack.has(id),'cycle');const next=new Set(stack).add(id),n=by.get(id);return Number(/^reask_[12]$/.test(id))+Math.max(0,...[...(n.edges??[]),...(n.else_edge?[n.else_edge]:[])].map(e=>max(e.destination_node_id,next)));};
 assert.equal(max('reset_consent'),2);
 assert.ok(by.get('checkout_error_retry').edges.every(e=>!['website','website_retry','private_payment','private_payment_retry'].includes(e.destination_node_id)));
 assert.ok(by.get('checkout_total_retry').edges.every(e=>!['bundle','bundle_retry'].includes(e.destination_node_id)));
});
test('offline tripwire rejects fetch, HTTP, sockets and DNS before transmission',async()=>{
 await assert.rejects(()=>fetch('https://offline.invalid'),{code:'BELLVIEW_OFFLINE'});
 assert.throws(()=>http.get('http://offline.invalid'),{code:'BELLVIEW_OFFLINE'});
 assert.throws(()=>net.connect(443,'offline.invalid'),{code:'BELLVIEW_OFFLINE'});
 await assert.rejects(()=>dns.promises.lookup('offline.invalid'),{code:'BELLVIEW_OFFLINE'});
 assert.equal(process.env.RETELL_API_KEY,undefined);
});
