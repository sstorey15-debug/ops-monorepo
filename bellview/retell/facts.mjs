// Product and checkout Markdown jointly control prices. Conflicting edits fail
// closed instead of leaving an old amount in a curated instruction.
export function approvedPricing(sources) {
 const rows=sources['product-knowledge.md'].split('\n').filter(l=>/^\| Texas (P&C Producer|Life & Health Producer|Adjuster) \| \$/.test(l));
 const prices=rows.map(row=>[...row.matchAll(/\$(\d+\.\d{2})/g)].map(m=>Math.round(Number(m[1])*100)));
 if(prices.length!==3||prices.some(p=>p.length!==3||p[0]+p[1]!==p[2]||p.join()!==prices[0].join())) throw new Error('Product price table is missing, inconsistent or needs bundle-specific flow review.');
 const checkout=sources['checkout-process.md'];
 const amounts=['CE bundle','Reporting fee','Standard total'].map(label=>{
  const row=checkout.split('\n').find(l=>l.startsWith(`| ${label} |`));
  return row?Math.round(Number(row.match(/\$([\d.]+)/)?.[1])*100):NaN;
 });
 if(amounts.join()!==prices[0].join()) throw new Error('Product and checkout price sources conflict; resolve Markdown before building.');
 const dollars=cents=>`$${(cents/100).toFixed(2)}`;
 return {tuitionCents:prices[0][0],reportingCents:prices[0][1],totalCents:prices[0][2],render:text=>text.replace(/\$110\.20/g,dollars(prices[0][2])).replace(/\$31\.20/g,dollars(prices[0][1])).replace(/\$79(?:\.00)?(?![\d.])/g,dollars(prices[0][0]))};
}
