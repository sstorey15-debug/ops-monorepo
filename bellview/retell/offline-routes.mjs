// Execute ONLY explicitly selected routes in the compiled graph. No language
// model or natural-language condition evaluator is used here. The fixtures
// supply choices; a passing trace does not prove Retell will make those choices.
import {build} from './build.mjs';
import {equationMatches} from './local-model.mjs';
export function replay({start='reset_recipient',choices=[],variables={},extractions={}},bundle=build()) {
 const by=new Map(bundle.flow.nodes.map(n=>[n.id,n]));
 let id=start,index=0;const state={...bundle.flow.default_dynamic_variables,...variables},trace=[];
 for(let count=0;count<100;count++) {
  const n=by.get(id);if(!n) throw new Error(`Missing node ${id}`);trace.push(id);
  if(n.type==='end') {
   if(index!==choices.length) throw new Error('Route continued after end');
   return {trace,variables:state,end:id,closing:n.instruction};
  }
  if(n.type==='extract_dynamic_variables') {
   // Note captures do not decide routes. Tests must supply semantic evidence
   // explicitly; an absent capture stays empty/unknown, never inferred locally.
   for(const v of n.variables) {const value=v.choices?.length===1?v.choices[0]:extractions[n.id]?.[v.name]??(v.name.startsWith('bv_')?bundle.flow.default_dynamic_variables[v.name]:undefined);if(v.type==='string'?typeof value!=='string':!v.choices?.includes(value))throw new Error('Ambiguous control value');state[v.name]=value;}
   id=n.else_edge.destination_node_id;continue;
  }
  if(n.type==='branch'){id=n.edges.find(e=>equationMatches(e.transition_condition,state))?.destination_node_id??n.else_edge.destination_node_id;continue;}
  if(n.skip_response_edge&&!choices[index]?.global){id=n.skip_response_edge.destination_node_id;continue;}
  const choice=choices[index++];if(!choice) throw new Error(`No explicit choice for ${id}`);
  if(choice.global) {
   const target=by.get(choice.global),setting=target?.global_node_setting;
   if(!setting) throw new Error('Missing global destination');
   const condition=setting.condition;
   if(typeof condition==='object') {
    if(condition.type!=='equation_prompt'||condition.operator!=='&&') throw new Error('Unsupported native equation');
    for(const e of condition.equations) {
     if(e.operator!=='==') throw new Error('Unsupported native operator');
     const name=e.left.match(/^\{\{(\w+)\}\}$/)?.[1];
     if(!name||state[name]!==e.right) throw new Error('Recipient equation blocks global');
    }
   }
   id=choice.global;
  } else if(choice.fallback) {
   if(!n.else_edge) throw new Error('Missing native fallback');
   id=n.else_edge.destination_node_id;
  } else {
   const matches=n.edges.filter(e=>e.destination_node_id===choice.to&&(!choice.edgeId||e.id===choice.edgeId));
   if(matches.length!==1) throw new Error(`Missing or ambiguous edge ${id} -> ${choice.to}`);
   id=choice.to;
  }
 }
 throw new Error('Route did not terminate');
}
const to=(...ids)=>ids.map(to=>({to}));
export const regressionRoutes=[
 {name:'disclosure immediately enters discovery and completed CE',choices:to('completed'),outcome:'CE_COMPLETED'},
 {name:'unsolicited recording refusal',choices:[{global:'declined'}],outcome:'NOT_INTERESTED'},
 {name:'staff transfer repeats disclosure',choices:[{global:'receptionist'},...to('transfer_reset_recipient'),{global:'completed'}],outcome:'CE_COMPLETED',visits:['transfer_opening']},
 {name:'second staff recipient ends',choices:[{global:'receptionist'},...to('transfer_reset_recipient'),{global:'staff_end'}],outcome:'RECEPTIONIST'},
 {name:'identity question then completed CE',choices:[{global:'identity_question'},{global:'completed'}],outcome:'CE_COMPLETED',visits:['identity_question']},
 {name:'identity question does not turn staff into prospect',choices:[{global:'identity_question'},{global:'receptionist'},...to('staff_end')],outcome:'RECEPTIONIST'},
 {name:'identity question then goodbye',choices:[{global:'identity_question'},...to('neutral_end')],outcome:'UNKNOWN'},
 {name:'unresolved partial or multiple license need',start:'qualification',choices:to('support'),outcome:'UNKNOWN'},
 {name:'unfamiliar bundle stops',start:'bundle',choices:to('support'),outcome:'UNKNOWN'},
 {name:'checkout mismatch stops',start:'checkout_total',choices:to('support'),outcome:'UNKNOWN'},
 {name:'one recovery then support',start:'website',choices:[...to('checkout_error','website_retry','checkout_error_retry'),{to:'support',edgeId:'checkout_error_retry__2__support'}],outcome:'UNKNOWN'},
 {name:'repeated payment error stops',start:'private_payment_retry',choices:[...to('checkout_error_retry'),{to:'support',edgeId:'checkout_error_retry__2__support'}],outcome:'UNKNOWN'},
 {name:'reported payment never becomes sale',start:'private_payment',choices:to('payment_pending','access','checkout_incomplete'),outcome:'CHECKOUT_STARTED'},
 {name:'DNC overrides reported payment',start:'payment_pending',choices:[{global:'dnc'}],outcome:'DNC'},
 {name:'resolved price concern advances to reask',start:'price_1',choices:to('reask_1','website','website_directed'),outcome:'WEBSITE_DIRECTED'},
 {name:'two objection loops exhaust without third ask',start:'offer',choices:[...to('objection_1','price_1','reask_1','objection_2','time_2','reask_2'),{to:'interested',edgeId:'reask_2__1__interested'}],outcome:'INTERESTED'},
 {name:'refusal after reask overrides sales objective',start:'reask_2',choices:[{global:'declined'}],outcome:'NOT_INTERESTED'},
 {name:'actual secret exposure ends assistance',start:'payment_privacy',choices:to('security_stop'),outcome:'UNKNOWN'},
 {name:'driving stops with no browsing instruction',start:'offer',choices:[{global:'driving_stop'}],outcome:'UNKNOWN'},
 {name:'emergency stops',start:'discovery',choices:[{global:'emergency_stop'}],outcome:'UNKNOWN'},
 ...['price','time','authority','fit','trust','current_provider'].flatMap(c=>[1,2].map(r=>({name:`${c} round ${r} accepts live guidance`,start:`${c}_${r}`,choices:to('website','website_directed'),outcome:'WEBSITE_DIRECTED'}))),
 ...['identity_question','product_question','payment_privacy'].flatMap(start=>Object.entries({neutral_end:'UNKNOWN',interested:'INTERESTED',website_directed:'WEBSITE_DIRECTED',checkout_incomplete:'CHECKOUT_STARTED'}).map(([end,outcome])=>({name:`${start} goodbye preserves ${outcome}`,start,choices:to(end),outcome}))),
];
