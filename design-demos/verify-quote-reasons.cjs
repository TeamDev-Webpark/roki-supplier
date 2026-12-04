'use strict';
const {run,login,store,assert}=require('./_env.cjs');
/* Reason for the price: when the Supplier submits, a dialog shows the old and new price and asks for one of the reasons on
   ROKI's "APPROVED BY PUR." stamp. "Other" needs the reason written out. When the price is the same as before, "Price unchanged"
   is ticked first. The tick prints as the stamp's check boxes on the quotation sheet and reads as text elsewhere. */
run('price change reason dialog',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1400,height:1000});await login(p,base,'supplier','s1-issue','overview');
 const qid=await p.evaluate(()=>db.quotes.find(q=>q.supplier==='s1'&&q.status==='Draft').id);
 const fill=()=>p.evaluate(()=>{const c=window.formCosts;for(const s of sectionsOf(c))for(const r of c[s.key])for(const f of s.fields){if(f[2]==='number'&&r[f[0]]==null)r[f[0]]=f[0]==='rate'?20:100;if(f[2]!=='number'&&isRequired(f)&&!r[f[0]])r[f[0]]='Verified '+f[0]}render()});
 await p.goto(base+'supplier.html#edit/'+qid);await p.locator('#quote-form').waitFor();
 assert.equal(await p.locator('#quote-form input[name="reason-type"]').count(),0,'No reason choices in the form itself');
 assert.equal(await p.locator('[data-reason-current]').count(),1,'The form says the reason is asked on submit');
 await fill();
 /* the price differs from the reference: six stamp reasons, no "unchanged" */
 await p.evaluate(()=>{document.getElementById('reason-type').value=''});
 await p.locator('#quote-form button[type="submit"]').click();await p.locator('[data-reason-dialog]').waitFor();
 assert.equal(await p.locator('[data-reason-dialog] input[name="reason-type"]').count(),6,'All six stamp reasons');
 assert.equal(await p.locator('[data-reason-same]').count(),0);
 assert.match(await p.locator('.reason-price').innerText(),/→/,'Old and new price shown');
 await p.locator('[data-reason-confirm]').click();assert(await p.locator('#reason-error').isVisible(),'A tick is required');
 await p.locator('[data-reason-dialog] [value="other"]').check();await p.locator('#reason-detail').fill('');await p.locator('[data-reason-confirm]').click();
 assert.match(await p.locator('#reason-error').innerText(),/Specify|ระบุเหตุผล/,'"Other" needs the reason');
 assert.equal((await store(p)).quotes.find(q=>q.id===qid).status,'Draft','Nothing is submitted from an incomplete dialog');
 await p.locator('[data-action="close"]').first().click();
 assert.equal((await store(p)).quotes.find(q=>q.id===qid).status,'Draft','Cancel keeps the draft');
 await p.locator('#quote-form button[type="submit"]').click();await p.locator('[data-reason-dialog]').waitFor();
 await p.locator('[data-reason-dialog] [value="other"]').check();await p.locator('#reason-detail').fill('Packing supplier changed by the customer.');
 await p.locator('[data-reason-confirm]').click();
 await p.waitForFunction(id=>db.quotes.find(q=>q.id===id).status==='Supplier approval',qid);
 const q=(await store(p)).quotes.find(q=>q.id===qid);
 assert.equal(q.reasonType,'other');assert.equal(q.remark,'Packing supplier changed by the customer.');
 await p.goto(base+'supplier.html#quote/'+qid);await p.locator('[data-quote-reason]').waitFor();
 assert.match(await p.locator('[data-quote-reason]').innerText(),/(Other|อื่นๆ).*Packing supplier changed/);
 await p.goto(base+'supplier.html#print/'+qid);await p.locator('.qs-paper').waitFor();
 const box=p.locator('[data-reason-checks]').last();
 assert.equal(await box.getAttribute('data-reason-checks'),'other','The stamp box is ticked on the sheet');
 assert.equal(await box.locator('.qs-reason').count(),6);assert.equal(await box.locator('.qs-reason.on').count(),1);
 /* the same price as the reference: "Price unchanged" is offered and ticked first */
 const same=await p.evaluate(()=>db.quotes.find(q=>q.supplier==='s1'&&q.status==='Reverted'&&q.baseline).id);
 await p.goto(base+'supplier.html#edit/'+same);await p.locator('#quote-form').waitFor();await fill();
 /* the dialog compares with the quotation's reference price: make the reference equal to the entered price */
 await p.evaluate(()=>{const q=db.quotes.find(q=>q.id===location.hash.split('/')[1]);q.baseline.total=totals(window.formCosts).total;document.getElementById('reason-type').value=''});
 await p.locator('#quote-form button[type="submit"]').click();await p.locator('[data-reason-dialog]').waitFor();
 await p.locator('[data-reason-same]').waitFor();
 assert.equal(await p.locator('[data-reason-dialog] [value="nochange"]').isChecked(),true,'"Price unchanged" is ticked first');
 assert.equal(await p.locator('[data-reason-dialog] input[name="reason-type"]').count(),7,'Stamp reasons stay available');
 await p.locator('[data-reason-confirm]').click();
 await p.waitForFunction(id=>db.quotes.find(q=>q.id===id).status==='Supplier approval',same);
 assert.equal((await store(p)).quotes.find(q=>q.id===same).reasonType,'nochange');
 await p.goto(base+'supplier.html#print/'+same);await p.locator('.qs-paper').waitFor();
 assert.equal(await p.locator('[data-reason-checks]').last().locator('.qs-reason').count(),1,'One "unchanged" box on the sheet');
 /* older quotations get a tick inferred from their text */
 assert.equal(await p.evaluate(()=>db.quotes.find(q=>itemOf(q)?.code==='EX1-INJ-COVER'&&q.status==='Approved').reasonType),'newpart');
});
