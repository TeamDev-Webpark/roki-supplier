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
});
