import {test} from 'node:test';
import assert from 'node:assert/strict';
import {weekly,pilot,reconcile,capitalBalance,marginGate} from './reporting.mjs';
const policy={minimumAttempts:400,thresholdBasisPoints:100,regulatoryMetric:'violations'};
const w={firstPass:80,recovery:20,eligibleAttempts:100,paidSales:1,refundedSales:0,complaints:0,violations:0,optOuts:1,suppressedWithinHour:1,grossCents:1000,refundCents:0,stateFeeCents:100,voiceCents:200,processingCents:30,smsCents:0,numberCents:0,engineeringCents:0,leadCents:0,otherCents:0,reportTimelyVerified:true};
const weeks=()=>[7,14,21,28].map(d=>({...w,weekStart:'2026-12-'+String(d).padStart(2,'0')}));
test('contribution and minimum sales',()=>{assert.equal(weekly(w,policy).contributionCents,670);assert.equal(weekly(w,policy).minimumSales,1)});
test('four weeks, refunds and violations',()=>{const a=weeks();assert.equal(pilot(a,policy).preliminaryGate,true);a[0].refundedSales=1;assert.equal(pilot(a,policy).preliminaryGate,false);a[0].refundedSales=0;a[0].violations=1;assert.equal(pilot(a,policy).preliminaryGate,false)});
test('unknown values and duplicate weeks fail',()=>{assert.throws(()=>weekly({...w,voiceCents:null},policy));const a=weeks();a[1].weekStart=a[0].weekStart;assert.throws(()=>pilot(a,policy))});
test('bank and principal separated',()=>{assert.equal(reconcile({openingCents:0,settledReceiptsCents:100,fundingCents:1000,otherInflowsCents:0,outflowsCents:20,distributionsCents:0,actualClosingCents:1080}).reconciled,true);assert.equal(capitalBalance(1000,200),800)});
test('daily margin requires evidence',()=>{const a=Array.from({length:30},(_,i)=>({date:new Date(Date.UTC(2026,10,1+i)).toISOString().slice(0,10),netSales:1,contributionCents:10,reconciled:true}));assert.equal(marginGate(a),true);a[0].netSales=0;assert.equal(marginGate(a),false)});

import {report} from './report-cli.mjs';
test('operator report marks missing evidence unknown',()=>{const a=report({weeks:weeks().slice(0,1),policy});assert.equal(a.pilot,null);assert.equal(a.bank,null);assert.equal(a.requiresHumanVerification,true);assert.throws(()=>report({weeks:[],policy}));});
