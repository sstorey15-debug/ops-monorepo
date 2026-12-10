// Pure, offline aggregate reporting. No credentials, network or customer data.
const integer=(n)=>Number.isSafeInteger(n)&&n>=0;
const required=(obj,keys)=>keys.every(k=>integer(obj[k]));
export function weekly(w, policy) {
  const counts=['firstPass','recovery','eligibleAttempts','paidSales','refundedSales','complaints','violations','optOuts','suppressedWithinHour'];
  const money=['grossCents','refundCents','stateFeeCents','voiceCents','processingCents','smsCents','numberCents','engineeringCents','leadCents','otherCents'];
  if(!required(w,[...counts,...money]) || w.eligibleAttempts>w.firstPass+w.recovery || w.refundedSales>w.paidSales || w.suppressedWithinHour>w.optOuts || w.refundCents>w.grossCents) throw Error('Missing or inconsistent aggregates');
  if(!integer(policy.minimumAttempts)||!integer(policy.thresholdBasisPoints)||policy.thresholdBasisPoints>10000||!['complaints','violations'].includes(policy.regulatoryMetric)) throw Error('Explicit policy required');
  const netSales=w.paidSales-w.refundedSales;
  const minimumSales=Math.ceil(w.eligibleAttempts*policy.thresholdBasisPoints/10000);
  const contributionCents=w.grossCents-w.refundCents-money.slice(2).reduce((s,k)=>s+w[k],0);
  return {attempts:w.firstPass+w.recovery,eligibleAttempts:w.eligibleAttempts,netSales,minimumSales,conversion:w.eligibleAttempts?netSales/w.eligibleAttempts:null,contributionCents,regulatoryClear:w[policy.regulatoryMetric]===0,suppressionComplete:w.optOuts===w.suppressedWithinHour,thresholdMet:w.eligibleAttempts>=policy.minimumAttempts&&w.eligibleAttempts>0&&netSales>=minimumSales};
}
export function pilot(weeks,policy) {
  if(weeks.length!==4) throw Error('Four distinct weekly records required');
  const dates=weeks.map(w=>w.weekStart);
  if(dates.some((d,i)=>typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d||new Date(d).getUTCDay()!==1||(i>0&&Date.parse(d)-Date.parse(dates[i-1])!==604800000))) throw Error('Consecutive Monday week starts required');
  const rows=weeks.map(w=>weekly(w,policy));
  const attempts=rows.reduce((s,w)=>s+w.eligibleAttempts,0), sales=rows.reduce((s,w)=>s+w.netSales,0);
  const minimumSales=Math.ceil(attempts*policy.thresholdBasisPoints/10000);
  return {attempts,sales,minimumSales,conversion:attempts?sales/attempts:null,preliminaryGate:attempts>=policy.minimumAttempts&&attempts>0&&sales>=minimumSales&&rows.every((w,i)=>w.regulatoryClear&&w.suppressionComplete&&weeks[i].reportTimelyVerified===true),requiresHumanVerification:true};
}
export function reconcile(x) {
  const keys=['openingCents','settledReceiptsCents','fundingCents','otherInflowsCents','outflowsCents','distributionsCents','actualClosingCents'];
  if(!required(x,keys)) throw Error('All bank aggregates required');
  const expected=x.openingCents+x.settledReceiptsCents+x.fundingCents+x.otherInflowsCents-x.outflowsCents-x.distributionsCents;
  return {expectedClosingCents:expected,varianceCents:x.actualClosingCents-expected,reconciled:x.actualClosingCents===expected};
}
export function capitalBalance(fundedCents,returnedCents) {
  if(!integer(fundedCents)||!integer(returnedCents)||returnedCents>fundedCents) throw Error('Invalid capital ledger');
  return fundedCents-returnedCents;
}
export function marginGate(days) {
  if(days.length!==30)return false;
  return days.every((d,i)=>typeof d.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d.date)&&Number.isFinite(Date.parse(d.date))&&new Date(d.date).toISOString().slice(0,10)===d.date&&(i===0||Date.parse(d.date)-Date.parse(days[i-1].date)===86400000)&&integer(d.netSales)&&d.netSales>0&&Number.isSafeInteger(d.contributionCents)&&d.contributionCents>0&&d.reconciled===true);
}
