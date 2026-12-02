import './offline-network-guard.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkSupport} from './local-support.mjs';
test('support inspection reports exact native text without a model or a routing-pass claim',()=>{
 const reports=checkSupport();assert.equal(reports.length,6);
 for(const r of reports){assert.equal(r.mode,'compiled-static-text');assert.equal(r.routeSelectionTested,false);assert.equal(r.modelRequests,0);assert.doesNotMatch(r.reply,/\?/);if(r.id==='support_email')assert.match(r.reply,/stephen@bellviewce\.com/);else assert.doesNotMatch(r.reply,/@/);}
});
