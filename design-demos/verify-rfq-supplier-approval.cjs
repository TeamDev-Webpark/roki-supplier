'use strict';
const {run,login,switchTo,store,issueQuote,assert}=require('./_env.cjs');
/* An RFQ offer passes the Supplier's own approval before WEBPARK sees it:
   Supplier Issue quotes → Supplier Approve approves (or sends back with a comment) → WEBPARK compares and selects.
   Each state shows a short status, a one-line hint and the matching action on both portals. */
run('RFQ offers go through the Supplier approval before WEBPARK sees them',async({base,context})=>{
 const p=await context.newPage();
 await login(p,base,'supplier','s2-issue','rfq');
 const e=await p.evaluate(()=>{const e=rfqEvents().find(e=>e.code==='NP-CLIP-2601'&&e.status==='open');return {id:e.id,item:db.items.find(i=>i.rfq===e.id&&i.supplier==='s2').id}});
 const row=()=>p.locator('[data-rfq-list] tr',{hasText:e.id});
 const state=async()=>(await row().locator('[data-rfq-state]').getAttribute('data-rfq-state'));
 /* 1 · to quote: short status, a hint, and the Quote button */
 assert.equal(await state(),'toquote');
 assert.match(await row().innerText(),/To quote|รอเสนอราคา/);assert.equal(await row().locator('[data-rfq-hint]').count(),1,'One-line hint under the status');
 await row().locator('[data-rfq-start]').click();await p.locator('#quote-form').waitFor();
 await p.locator('[data-demo-fill="quote"]').click();assert(await issueQuote(p),'Quotation issued');
 let q=(await store(p)).quotes.filter(x=>x.item===e.item).at(-1);assert.equal(q.status,'Supplier approval','Goes to the Supplier approver first');
 await p.goto(base+'supplier.html#rfq');
 assert.equal(await state(),'approval');assert.match(await row().innerText(),/Awaiting your approval|รออนุมัติภายใน/);
 assert.equal(await row().locator('[data-rfq-review]').count(),0,'Issue cannot approve');assert.match(await row().locator('.button').innerText(),/View offer|ดูราคาที่เสนอ/);
 /* 2 · WEBPARK does not see it yet */
 const hidden=async()=>{
  await switchTo(p,base,'roki','r-issue','rfq/'+e.id);await p.locator('[data-rfq-supplier="s2"]').waitFor();
  assert.equal(await p.locator('[data-rfq-supplier="s2"] [data-rfq-state]').getAttribute('data-rfq-state'),'toquote','WEBPARK sees only "to quote"');
  assert.equal(await p.locator('[data-rfq-supplier="s2"] .rfq-quote-link').count(),0,'No quotation link');
  assert.equal(await p.locator('input[name="rfq-winner"][value="s2"]').count(),0,'Not selectable');
  assert.equal(await p.evaluate(([id,eid])=>visibleQuotes().some(q=>q.id===id)||rfqOffers(rfqEvent(eid)).some(s=>s.q.id===id),[q.id,e.id]),false,'Not in WEBPARK comparison or quotation lists');
 };
 await hidden();
 /* 3 · the Supplier approver finds it in the task queue and sends it back with a comment */
 await switchTo(p,base,'supplier','s2-approve','approvals');
 assert.match(await p.locator('.side-nav a[href="#rfq"]').innerText(),/\d/,'RFQ menu shows a count for the approver');
 assert.equal(await p.locator('.content').getByText(q.id,{exact:false}).count()>0,true,'RFQ approval is in the task queue');
 assert.equal(await p.evaluate(id=>visibleQuotes().filter(workflowQueue).some(q=>q.id===id),q.id),true);
 await p.goto(base+'supplier.html#rfq');assert.match(await row().locator('[data-rfq-review]').innerText(),/Review and approve|ตรวจและอนุมัติ/);
 await row().locator('[data-rfq-review]').click();await p.locator('[data-transition="revert"]').click();
 await p.locator('#action-reason').fill('Please re-check the material weight.');await p.locator('[data-action="confirm-transition"]').click();await p.locator('.dialog').waitFor({state:'detached'});
 let db=await store(p);q=db.quotes.find(x=>x.id===q.id);assert.equal(q.status,'Reverted');
 assert(db.emails.some(m=>m.body.includes('re-check the material weight')&&m.to.includes('s2-issue')),'Issue gets the comment');
 await hidden();
 /* 4 · Issue corrects and resubmits; Approve approves and the offer reaches WEBPARK */
 await switchTo(p,base,'supplier','s2-issue','rfq');assert.equal(await state(),'toquote');assert.match(await row().locator('[data-rfq-hint]').innerText(),/Sent back|ส่งกลับ/);
 await row().locator(`[data-edit="${q.id}"]`).click();await p.locator('#quote-form').waitFor();assert(await issueQuote(p),'Re-issued');
 assert.equal((await store(p)).quotes.find(x=>x.id===q.id).status,'Supplier approval');
 await switchTo(p,base,'supplier','s2-approve','rfq');await row().locator('[data-rfq-review]').click();
 await p.locator('[data-transition="advance"]').click();assert.match(await p.locator('.dialog').innerText(),/compares it|เปรียบเทียบ/);
 await p.locator('#confirm-action').check();await p.locator('[data-action="confirm-transition"]').click();await p.locator('.dialog').waitFor({state:'detached'});
 assert.equal((await store(p)).quotes.find(x=>x.id===q.id).status,'RFQ Offer');
 await p.goto(base+'supplier.html#rfq');assert.equal(await state(),'offer');assert.match(await row().innerText(),/Sent · awaiting WEBPARK selection|ส่งแล้ว · รอ WEBPARK คัดเลือก/);
 await switchTo(p,base,'roki','r-issue','rfq/'+e.id);await p.locator('[data-rfq-supplier="s2"]').waitFor();
 assert.equal(await p.locator('[data-rfq-supplier="s2"] [data-rfq-state]').getAttribute('data-rfq-state'),'offer');
 assert.equal(await p.locator('input[name="rfq-winner"][value="s2"]').count(),1,'Selectable once approved');
 /* 5 · after the award: selected / not selected, and the invited supplier that never sent a price is closed */
 await p.locator('input[name="rfq-winner"][value="s2"]').check();await p.locator('#rfq-award-confirm').check();await p.locator('[data-rfq-award-go]').click();
 assert.equal((await store(p)).rfqs.find(x=>x.id===e.id).winner,'s2');
 await switchTo(p,base,'supplier','s2-issue','rfq');assert.equal(await state(),'winner');assert.match(await row().innerText(),/Selected|ได้รับเลือก/);
 const others=await p.evaluate(eid=>{const e=rfqEvent(eid);return rfqItems(e).map(i=>rfqOfferState(e,i).key)},e.id);
 assert(others.includes('lost'),'Others with an offer are not selected');
});
