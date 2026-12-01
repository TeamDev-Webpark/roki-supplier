'use strict';
const {run,login,switchTo,assert}=require('./_env.cjs');
const fs=require('node:fs');
/* Meeting 3: bar chart of the four main cost categories for 2-4 suppliers of one part, with an Excel (CSV) export; WEBPARK only. */
run('supplier comparison chart, table and export',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'roki','r-issue','supplier-compare');
 await p.locator('[data-sc-panel]').waitFor();
 assert.equal(await p.locator('.side-nav [href="#supplier-compare"]').count(),1);
 const data=await p.evaluate(()=>{const {shown}=scData();return shown.map(c=>({s:c.supplier,groups:c.groups,profit:c.profit,total:c.total}))});
 assert.equal(data.length,3,'Three suppliers on the demo part');
 for(const c of data){assert.equal(c.groups.length,4);assert(Math.abs(c.groups.reduce((a,b)=>a+b,0)+c.profit-c.total)<0.02,'Categories + profit add up to the unit price: '+c.s)}
 assert.equal(await p.locator('[data-sc-bar]').count(),12,'4 categories x 3 suppliers');
 assert.equal(await p.locator('.sc-table tbody tr').count(),6);
 /* heights follow the values, one axis */
 const h=await p.locator('[data-sc-bar]').evaluateAll(e=>e.map(x=>({k:x.dataset.scBar,h:x.getBBox().height})));
 const mat=data.map(c=>c.groups[2]),bars=data.map(c=>h.find(x=>x.k===c.s+':process').h);assert(Math.abs(bars[0]/bars[1]-mat[0]/mat[1])<0.02,'Bar height is proportional');
 await p.locator('.sc-mark').first().focus();assert.equal(await p.locator('.sc-tooltip').isVisible(),true,'Tooltip');
 /* pick suppliers: never fewer than two, colour stays with the supplier */
 const colour=await p.locator('[data-sc-bar="s3:material"]').getAttribute('fill');
 await p.locator('[data-sc-supplier="s1"]').uncheck();assert.equal(await p.locator('[data-sc-bar]').count(),8);
 assert.equal(await p.locator('[data-sc-bar="s3:material"]').getAttribute('fill'),colour);
 await p.locator('[data-sc-supplier="s2"]').click();assert.equal(await p.locator('[data-sc-bar]').count(),8,'At least two stay selected');
 await p.locator('[data-sc-supplier="s1"]').check();
 const [dl]=await Promise.all([p.waitForEvent('download'),p.locator('[data-sc-export]').click()]);
 const csv=fs.readFileSync(await dl.path(),'utf8');assert(csv.includes('Unit price')&&csv.includes(data[0].total.toFixed(2))&&csv.charCodeAt(0)===0xFEFF,'Excel-ready CSV');
 await p.locator('[data-sc-family]').selectOption({index:1});assert(await p.locator('[data-sc-bar]').count()>=8);
 await p.setViewportSize({width:390,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'Mobile');
 await p.setViewportSize({width:1500,height:1100});
 await switchTo(p,base,'supplier','s1-issue','supplier-compare');assert.equal(await p.locator('[data-sc-panel], .side-nav [href="#supplier-compare"]').count(),0,'Suppliers cannot compare each other');
});
