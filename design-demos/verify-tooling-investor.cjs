'use strict';
const {run,login,switchTo,store,assert}=require('./_env.cjs');
/* Meeting 3, tooling: who paid for the die decides interest vs PM Mold; PM can start after a shot count. */
run('die investor rule',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'supplier','s2-issue','approvals');
 const sets=await p.evaluate(()=>FORMULAS.sets.flatMap(set=>{const v=formulaVersion(set.current);return set.formats.flatMap(f=>{const s=v.formats[f].sections.find(x=>['equipment','investment'].includes(x.key));if(!s.fields.some(x=>x[0]==='investor')||!(s.fields.some(x=>x[0]==='interest')||s.fields.some(x=>x[0]==='pmRate')))return [];
  const pm=s.fields.some(x=>x[0]==='pmRate')?'pmRate':'pm',interest=s.fields.some(x=>x[0]==='pmRate')?'pm':'interest',tool=s.fields.some(x=>x[0]==='common')?{common:0,newInv:100000,volume:50000}:{amount:100000,volume:50000};
  const row=o=>expenseOf(s,{name:'d',cavity:1,...tool,repaid:'Not repaid',...o});
  return [{set:set.id,supplier:row({investor:'Supplier',[interest]:5,[pm]:0}),owner:row({investor:'WEBPARK',[interest]:5,[pm]:3}),ownerNoPm:row({investor:'WEBPARK',[interest]:5,[pm]:0}),errors:validateFormatConfig(v.formats[f])}]})}));
 assert(sets.length>=4,'Per-line tooling sets carry the investor rule: '+sets.map(s=>s.set));
 for(const r of sets){assert(Math.abs(r.supplier-2.1)<1e-6,r.set+' Supplier-invested: amortisation + 5% interest = '+r.supplier);assert(Math.abs(r.owner-0.06)<1e-6,r.set+' WEBPARK-invested: PM 3% of 2.00 only = '+r.owner);assert.equal(r.ownerNoPm,0,r.set);assert.deepEqual(r.errors,[])}
 const t=await p.evaluate(()=>{const i=db.items.find(i=>i.demoScenario==='first-rubber'),v=formulaSetCurrent(i),spec={formulaVersion:v,quantity:i.qty,drawing:i.drawing,effective:addMonths(TODAY,1)},n={id:uid('N'),supplier:'s2',items:[i.id],forms:{[i.id]:{...spec,costs:blankRequestCosts(i,spec),itemSnapshot:partIdentity(i)}},flowVersion:2,due:addDays(TODAY,14),message:'',created:timestamp(),createdISO:new Date().toISOString(),by:'x',read:false,referencePrices:{}};db.notifications.push(n);persist();return {n:n.id,id:i.id}});
 await p.evaluate(t=>newQuote(t.id,t.n),t);await p.locator('#quote-form').waitFor();await p.locator('[data-demo-fill="quote"]').click();await p.locator('[data-tab="equipment"]').click();
 const row=p.locator('#cost-rows tbody tr').first();
 assert.equal(await row.locator('[data-field="pmAfter"]').isDisabled(),true,'Shot count only for WEBPARK-paid dies');
 const before=await p.evaluate(()=>totals(window.formCosts).E);
 await row.locator('[data-field="investor"]').selectOption('WEBPARK');
 const after=await p.evaluate(()=>totals(window.formCosts).E);assert(after<before,'No amortisation when WEBPARK paid the die');
 assert.equal(await row.locator('input.cost-input[data-field="pm"]').isDisabled(),true,'Interest is off for a WEBPARK-paid die');
 assert.equal(await row.locator('input.cost-input[data-field="pmRate"]').isDisabled(),false,'PM Mold stays available');
 assert.equal(await row.locator('[data-field="pmAfter"]').isDisabled(),false);
 await p.locator('#quote-form button[type="submit"]').click();assert.equal((await store(p)).quotes.some(q=>q.item===t.id&&q.requestedBy===t.n),false,'Shot count required for PM Mold');
 await row.locator('[data-field="pmAfter"]').fill('35000');await p.locator('#quote-form button[type="submit"]').click();
 const q=(await store(p)).quotes.find(q=>q.item===t.id&&q.requestedBy===t.n);assert.equal(q?.status,'Supplier approval');assert.equal(q.costs.equipment[0].investor,'WEBPARK');assert.equal(q.costs.equipment[0].pmAfter,35000);

 /* percentage-based sets (injection, standard, paper): same facts per die, interest base excludes paid-off / WEBPARK dies */
 const pct=await p.evaluate(()=>['injection','standard','unit-part-paper'].map(id=>{const set=FORMULAS.sets.find(x=>x.id===id),v=formulaVersion(set.current),cfg=v.formats['Single Part'],s=cfg.sections.find(x=>x.key==='equipment');
  const row=o=>expenseOf(s,{name:'d',cavity:1,amount:100000,volume:50000,...o});
  return {id,supplier:row({}),owner:row({investor:'WEBPARK'}),repaid:row({repaid:'Repaid'}),errors:validateFormatConfig(cfg),cols:s.fields.map(f=>f[0])}}));
 for(const r of pct){assert(Math.abs(r.supplier-2)<1e-9,r.id+' normal die');assert.equal(r.owner,0,r.id+' WEBPARK-paid die is not amortised');assert.equal(r.repaid,0,r.id+' repaid die is not amortised');assert.deepEqual(r.errors,[]);assert(['investor','repaid','pmAfter'].every(c=>r.cols.includes(c)),r.id)}
 await switchTo(p,base,'supplier','s1-issue','approvals');
 const t2=await p.evaluate(()=>{const i=db.items.find(i=>i.demoScenario==='first-injection'),v=formulaSetCurrent(i),spec={formulaVersion:v,quantity:i.qty,drawing:i.drawing,effective:addMonths(TODAY,1)},n={id:uid('N'),supplier:'s1',items:[i.id],forms:{[i.id]:{...spec,costs:blankRequestCosts(i,spec),itemSnapshot:partIdentity(i)}},flowVersion:2,due:addDays(TODAY,14),message:'',created:timestamp(),createdISO:new Date().toISOString(),by:'x',read:false,referencePrices:{}};db.notifications.push(n);persist();return {n:n.id,id:i.id}});
 await p.evaluate(t=>newQuote(t.id,t.n),t2);await p.locator('#quote-form').waitFor();await p.locator('[data-demo-fill="quote"]').click();await p.locator('[data-tab="equipment"]').click();
 await p.evaluate(()=>{window.formCosts.pm=0;window.formCosts.pmOn=false;render()});await p.locator('[data-tab="equipment"]').click();
 const row2=p.locator('#cost-rows tbody tr').first();
 await row2.locator('[data-field="repaid"]').selectOption('Repaid');
 assert.equal(await p.locator('[data-charge-adj="pm"]').isChecked(),true,'Repaid die: PM Mold switches on automatically');
 assert.equal(await p.evaluate(()=>window.formCosts.pm),5);
 await row2.locator('[data-field="repaid"]').selectOption('Not repaid');await row2.locator('[data-field="investor"]').selectOption('WEBPARK');
 assert.equal(await row2.locator('[data-field="pmAfter"]').isDisabled(),false);
 await p.locator('#quote-form button[type="submit"]').click();assert.equal((await store(p)).quotes.some(q=>q.item===t2.id&&q.requestedBy===t2.n),false,'Shot count required when PM applies to a WEBPARK die');
 await row2.locator('[data-field="pmAfter"]').fill('40000');await p.locator('#remark').fill('Die paid by WEBPARK.');await p.locator('#quote-form button[type="submit"]').click();
 assert.equal((await store(p)).quotes.find(q=>q.item===t2.id&&q.requestedBy===t2.n)?.status,'Supplier approval');
 /* per-line sets: paid off means interest stops and PM Mold starts by itself */
 await switchTo(p,base,'supplier','s2-issue','approvals');
 const t3=await p.evaluate(()=>{const i=db.items.find(i=>i.demoScenario==='first-rubber'),v=formulaSetCurrent(i),spec={formulaVersion:v,quantity:i.qty,drawing:i.drawing,effective:addMonths(TODAY,1)},n={id:uid('N'),supplier:'s2',items:[i.id],forms:{[i.id]:{...spec,costs:blankRequestCosts(i,spec),itemSnapshot:partIdentity(i)}},flowVersion:2,due:addDays(TODAY,14),message:'',created:timestamp(),createdISO:new Date().toISOString(),by:'x',read:false,referencePrices:{}};db.notifications.push(n);persist();return {n:n.id,id:i.id}});
 await p.evaluate(t=>newQuote(t.id,t.n),t3);await p.locator('#quote-form').waitFor();await p.locator('[data-demo-fill="quote"]').click();await p.locator('[data-tab="equipment"]').click();
 const row3=p.locator('#cost-rows tbody tr').first();await row3.locator('[data-field="repaid"]').selectOption('Repaid');
 assert.equal(await row3.locator('input.cost-input[data-field="pm"]').inputValue(),'0','Interest stops when repaid');
 assert.notEqual(await row3.locator('input.cost-input[data-field="pmRate"]').inputValue(),'0','PM Mold takes over');
});