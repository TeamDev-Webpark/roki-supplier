'use strict';
const {run,login,store,assert}=require('./_env.cjs');
/* Process cost: rows can be added, cavity / time / charge are optional, and a price can be typed directly. */
run('process lines: add rows, optional figures, direct price',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'supplier','s1-issue','approvals');
 const sets=await p.evaluate(()=>FORMULAS.sets.flatMap(set=>{const v=formulaVersion(set.current);return set.formats.map(f=>{const s=v.formats[f].sections.find(s=>s.key==='process');const base={name:'x',cavity:2,time:100,rate:0.5,fixed:0};
  return {set:set.id,direct:expenseOf(s,{...base,fixed:7.5}),formula:expenseOf(s,base),noCavity:expenseOf(s,{...base,cavity:null}),empty:expenseOf(s,{name:'x',cavity:null,time:null,rate:null,fixed:12})}})}));
 for(const r of sets){assert.equal(r.direct,7.5,r.set+' direct price replaces the formula');assert.equal(r.formula,25,r.set+' formula unchanged');assert.equal(r.noCavity,50,r.set+' empty cavity counts as one');assert.equal(r.empty,12,r.set+' direct price alone is enough')}
 /* through the supplier form */
 const t=await p.evaluate(()=>{const i=db.items.find(i=>i.demoScenario==='first-injection'),v=formulaSetCurrent(i),spec={formulaVersion:v,quantity:i.qty,drawing:i.drawing,effective:addMonths(TODAY,1)},n={id:uid('N'),supplier:'s1',items:[i.id],forms:{[i.id]:{...spec,costs:blankRequestCosts(i,spec),itemSnapshot:partIdentity(i)}},flowVersion:2,due:addDays(TODAY,14),message:'',created:timestamp(),createdISO:new Date().toISOString(),by:'x',read:false,referencePrices:{}};db.notifications.push(n);persist();return {n:n.id,id:i.id}});
 await p.evaluate(t=>newQuote(t.id,t.n),t);await p.locator('#quote-form').waitFor();
 await p.locator('[data-demo-fill="quote"]').click();
 await p.locator('[data-tab="process"]').click();
 const rows=await p.locator('#cost-rows tbody tr').count();
 await p.locator('[data-action="add-cost"]').click();assert.equal(await p.locator('#cost-rows tbody tr').count(),rows+1,'A process line is added');
 const last=p.locator('#cost-rows tbody tr').last();
 await last.locator('input[data-field="name"]').fill('Outsourced coating');
 for(const f of ['cavity','time','rate']){const el=last.locator(`input[data-field="${f}"]`);assert.equal(await el.getAttribute('required'),null,f+' is optional');await el.fill('')}
 await last.locator('input[data-field="fixed"]').fill('3.25');
 assert.equal(await last.locator('[data-expense]').innerText(),'3.25');
 assert.equal(await p.evaluate(()=>validateCosts(window.formCosts)),'','No error for empty cavity / time / charge');
 assert.equal(await p.locator('[data-process-hint]').count(),1);
 await p.locator('#quote-form button[type="submit"]').click();
 const q=(await store(p)).quotes.find(q=>q.item===t.id&&q.requestedBy===t.n);assert.equal(q?.status,'Supplier approval','Issued with a direct-price line');
 assert.equal(q.costs.process.at(-1).fixed,3.25);
});
