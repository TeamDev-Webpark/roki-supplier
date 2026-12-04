'use strict';
/* Supplier details: the assigned-parts and related-quotation lists each have a search box and 10-row pages;
   the count, the pager and the rows follow the search, and a Supplier sees the same on its own page. */
const {run,login,switchTo,assert}=require('./_env.cjs');
run('supplier details: search and pagination of parts and quotations',async({base,context,shot})=>{
 const p=await context.newPage();await p.setViewportSize({width:1400,height:1000});await login(p,base,'roki','r-issue','supplier/s3');
 const panel=n=>p.locator('.record-panel').nth(n),quotes=panel(2),parts=panel(1);
 await quotes.locator('[data-desk-query]').waitFor();
 const data=await p.evaluate(()=>({items:currentItems().filter(i=>i.supplier==='s3').length,quotes:visibleQuotes().filter(q=>q.supplier==='s3').length}));
 assert(data.quotes>10,'Fixture has more than one page of quotations: '+data.quotes);
 const rows=async box=>box.locator('tbody tr').count();
 assert.equal(await rows(quotes),10,'Quotations: 10 rows a page');
 assert(await quotes.locator('.desk-table-footer').getByText(`1–10 / ${data.quotes}`).isVisible(),'Footer shows the range and total');
 await quotes.locator('[data-desk-page="2"]').click();
 assert.equal(await rows(panel(2)),Math.min(10,data.quotes-10),'Page 2 shows the next rows');
 assert.equal(await rows(parts),Math.min(10,data.items),'Parts list is paged on its own');
 // search narrows the quotation list and resets to page 1
 const q=await p.evaluate(()=>{const q=visibleQuotes().find(q=>q.supplier==='s3');return {code:itemOf(q).code,n:visibleQuotes().filter(x=>x.supplier==='s3'&&(itemOf(x).code.toLowerCase().includes(itemOf(q).code.toLowerCase())||x.id.toLowerCase().includes(itemOf(q).code.toLowerCase()))).length}});
 await panel(2).locator('[data-desk-query]').fill(q.code);
 assert.equal(await p.evaluate(()=>deskState('sd-quotes:s3').page),1,'A new search starts at page 1');
 assert(await panel(2).locator('tbody tr').count()>=1&&await panel(2).locator('tbody tr').count()<=Math.min(10,q.n),'Only matching quotations remain');
 assert(await p.evaluate(code=>[...document.querySelectorAll('.record-panel:nth-of-type(3) .desk-quotes-table tbody tr, .record-panel .desk-quotes-table tbody tr')].every(tr=>tr.textContent.includes(code)),q.code),'Every row matches the search');
 assert.equal(await panel(2).locator('[data-desk-query]').evaluate(el=>document.activeElement===el),true,'Typing keeps focus in the search box');
 await panel(2).locator('[data-desk-query]').fill('no such quotation xyz');
 assert(await panel(2).locator('.desk-empty').isVisible(),'No match shows an empty message');
 await panel(2).locator('[data-desk-query]').fill('');
 // status and type filters: options carry counts, rows follow, both combine with search, Clear resets
 const statusSel=panel(2).locator('[data-desk-filter="qstatus"]'),typeSel=panel(2).locator('[data-desk-filter="qtype"]');
 const opts=await statusSel.locator('option').evaluateAll(o=>o.slice(1).map(x=>({v:x.value,n:Number(x.textContent.match(/\((\d+)\)$/)[1])})));
 assert(opts.length>1,'Several statuses to choose from');assert.equal(opts.reduce((a,o)=>a+o.n,0),data.quotes,'Status counts add up to all quotations');
 const pick=opts.find(o=>o.n<=10)||opts[0];await statusSel.selectOption(pick.v);
 assert.equal(await panel(2).locator('.desk-quotes-table tbody tr').count(),Math.min(10,pick.n),'Rows follow the status');
 assert(await p.evaluate(v=>[...document.querySelectorAll('.desk-quotes-table tbody tr .desk-stage .badge')].every(b=>b.textContent.trim()===v),pick.v),'Every row shows the chosen status');
 await statusSel.selectOption('');await typeSel.selectOption('mass');
 assert(await p.evaluate(()=>[...document.querySelectorAll('.desk-quotes-table tbody tr .stage-badge')].every(b=>b.dataset.stage==='mass')),'Type filter keeps Mass Production quotations only');
 await panel(2).locator('[data-sd-clear]').click();assert.deepEqual(await p.evaluate(()=>{const s=deskState('sd-quotes:s3');return [s.query,s.qstatus,s.qtype]}),['','',''],'Clear resets search and filters');
 // parts search
 const part=await p.evaluate(()=>currentItems().find(i=>i.supplier==='s3').name);
 await panel(1).locator('[data-desk-query]').fill(part.slice(0,6));
 assert(await p.evaluate(t=>[...document.querySelectorAll('[data-sd-table="parts"] tbody tr')].every(tr=>tr.textContent.toLowerCase().includes(t.toLowerCase())),part.slice(0,6)),'Parts search matches code or name');
 await p.evaluate(()=>I18N.set('th'));await shot(p,'webpark-supplier-detail-lists-th.png',{fullPage:false});await p.evaluate(()=>I18N.set('en'));
 // the Supplier's own page works the same and stays isolated
 await switchTo(p,base,'supplier','s2-approve','supplier/s2');await p.locator('.record-panel [data-desk-query]').first().waitFor();
 assert(await p.evaluate(()=>[...document.querySelectorAll('.record-panel')].length>=3&&visibleQuotes().every(q=>q.supplier==='s2')),'Supplier sees its own lists');
}).catch(error=>{console.error(error);process.exitCode=1});
