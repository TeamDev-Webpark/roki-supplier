'use strict';
const {run,login,switchTo,store,assert}=require('./_env.cjs');
/* No reviewer can reject or edit: they confirm, or send the document back to Supplier Issue (step 1). */
run('no reject action; reviewers review only and send back to step 1',async({base,context})=>{
 const p=await context.newPage();await login(p,base,'roki','r-check','approvals');
 assert.equal((await store(p)).quotes.filter(q=>q.status==='Rejected').length,0,'No dropped documents in the sample data');
 for(const [portal,account,status] of [['supplier','s1-approve','Supplier approval'],['roki','r-issue','ROKI Issue'],['roki','r-check','ROKI Check'],['roki','r-approve','ROKI Approve']]){
  await switchTo(p,base,portal,account,'approvals');
  const id=await p.evaluate(()=>visibleQuotes().find(pendingForRole)?.id);assert(id,account+' has work');
  await p.goto(base+portal+'.html#quote/'+id);await p.locator('[data-transition="advance"]').waitFor();
  assert.equal(await p.locator('[data-transition="reject"]').count(),0,account+' has no reject button');
  assert.equal(await p.locator('[data-edit]').count(),0,account+' cannot edit');
  assert.equal(await p.locator('.review-only-note').count(),1);
  assert.equal(await p.evaluate(id=>{const q=db.quotes.find(q=>q.id===id);return canEdit(q)||transitionAllowed(q,'reject')},id),false);
  await p.goto(base+portal+'.html#edit/'+id);assert.equal(await p.locator('#quote-form').count(),0,account+' cannot open the cost form');
  await p.goto(base+portal+'.html#quote/'+id);await p.locator('[data-transition="revert"]').click();
  await p.locator('#action-reason').fill('Please correct the cycle time and resubmit.');await p.locator('[data-action="confirm-transition"]').click();await p.locator('.dialog').waitFor({state:'detached'});
  const q=(await store(p)).quotes.find(q=>q.id===id);assert.equal(q.status,'Reverted',account+' sends back to Supplier Issue');
  await switchTo(p,base,'supplier',q.supplier+'-issue','approvals');assert(await p.evaluate(id=>canEdit(db.quotes.find(q=>q.id===id)),id),'Supplier Issue can correct it');
 }
 /* Reject exists only as a hidden, two-step archive (never deleted) that can be restored */
 await switchTo(p,base,'roki','r-check','approvals');
 const id=await p.evaluate(()=>visibleQuotes().find(pendingForRole).id),status=await p.evaluate(id=>db.quotes.find(q=>q.id===id).status,id);
 await p.goto(base+'roki.html#quote/'+id);await p.locator('[data-transition="advance"]').waitFor();
 assert.equal(await p.locator('[data-archive-start]').isVisible(),false,'Reject is hidden in the more-options menu');
 assert.equal(await p.locator('[data-transition="revert"]').isVisible(),true,'Send back stays the main secondary action');
 await p.locator('[data-more-actions] summary').click();await p.locator('[data-archive-start]').click();
 await p.locator('[data-archive-next]').click();assert(await p.locator('#archive-error').isVisible(),'Reason required');
 await p.locator('#archive-reason').fill('Price is outside the agreed terms.');await p.locator('[data-archive-next]').click();
 assert.equal(await p.locator('[data-archive-go]').isDisabled(),true,'Second step needs the quotation number');
 await p.locator('#archive-confirm').fill('wrong');assert.equal(await p.locator('[data-archive-go]').isDisabled(),true);
 await p.locator('#archive-confirm').fill(id);await p.locator('[data-archive-go]').click();await p.locator('.dialog').waitFor({state:'detached'});
 let q=(await store(p)).quotes.find(x=>x.id===id);assert.equal(q.status,'Rejected');assert.equal(q.archived.from,status,'Remembers where it came from');assert(q.trail.length>0,'History kept');
 assert((await store(p)).emails.some(m=>m.quote===id&&m.body.includes('outside the agreed terms')),'Supplier is told');
 assert.equal(await p.locator('[data-archived]').count(),1);assert.equal(await p.locator('[data-restore-quote]').count(),0,'Check cannot restore');
 assert.equal(await p.evaluate(id=>visibleQuotes().filter(pendingForRole).some(q=>q.id===id),id),false,'Out of the approval queue');
 await switchTo(p,base,'roki','r-issue','quote/'+id);await p.locator('[data-restore-quote]').click();
 q=(await store(p)).quotes.find(x=>x.id===id);assert.equal(q.status,status,'Restored to the same step');assert(!q.archived);
 await switchTo(p,base,'supplier',q.supplier+'-approve','quote/'+id);assert.equal(await p.locator('[data-archive-start]').count(),0,'Suppliers cannot reject');
});