'use strict';
const {run,login,store,assert}=require('./_env.cjs');
/* Dies / investment: PM and interest are separate, ticked, with their own %. Profit: any %, on the ticked categories. */
run('PM / interest ticks and open profit with category ticks',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'supplier','s1-issue','approvals');
 const sets=await p.evaluate(()=>FORMULAS.sets.flatMap(set=>{const v=formulaVersion(set.current);return set.formats.map(f=>{const cfg=v.formats[f],s=cfg.sections.find(s=>['equipment','investment'].includes(s.key));
  const cols=s.fields.map(x=>x[0]),adj=(s.adj||[]).map(a=>a.key);
  return {set:set.id,split:(cols.includes('pm')&&(cols.includes('interest')||cols.includes('pmRate')))||(adj.includes('pm')&&adj.includes('interest')),open:!cfg.profit.lock,errors:validateFormatConfig(cfg)}})}));
 for(const r of sets){assert(r.split,r.set+' has separate PM and interest');assert(r.open,r.set+' profit is open');assert.deepEqual(r.errors,[],r.set)}
 const t=await p.evaluate(()=>{const i=db.items.find(i=>i.demoScenario==='first-injection'),v=formulaSetCurrent(i),spec={formulaVersion:v,quantity:i.qty,drawing:i.drawing,effective:addMonths(TODAY,1)},n={id:uid('N'),supplier:'s1',items:[i.id],forms:{[i.id]:{...spec,costs:blankRequestCosts(i,spec),itemSnapshot:partIdentity(i)}},flowVersion:2,due:addDays(TODAY,14),message:'',created:timestamp(),createdISO:new Date().toISOString(),by:'x',read:false,referencePrices:{}};db.notifications.push(n);persist();return {n:n.id,id:i.id}});
 await p.evaluate(t=>newQuote(t.id,t.n),t);await p.locator('#quote-form').waitFor();await p.locator('[data-demo-fill="quote"]').click();
 const sum=()=>p.evaluate(()=>{const c=window.formCosts,t=totals(c);return {profit:t.profit,basis:c.basis,A:t.A,B:t.B,C:t.C,subtotal:t.subtotal,E:t.E}});
 const close=(a,b)=>assert(Math.abs(a-b)<0.02,a+' ≈ '+b);
 assert.equal(await p.locator('#profit').getAttribute('readonly'),null,'Profit % is entered by the Supplier');
 await p.locator('#profit').fill('7');let r=await sum();close(r.profit,r.C*.07);
 await p.locator('[data-profit-base="material"]').check();r=await sum();assert.equal(r.basis,'material+process');close(r.profit,(r.A+r.C)*.07);
 await p.locator('[data-profit-base="subtotal"]').check();r=await sum();assert.equal(r.basis,'subtotal');close(r.profit,r.subtotal*.07);
 await p.locator('[data-profit-base="process"]').uncheck();await p.locator('[data-profit-base="material"]').uncheck();r=await sum();assert.equal(r.basis,'components');close(r.profit,r.B*.07);
 await p.locator('[data-profit-base="components"]').click();assert.equal((await sum()).basis,'components','At least one category stays ticked');
 /* equipment: tick PM or interest, then enter its % */
 await p.locator('[data-tab="equipment"]').click();
 for(const k of ['pm','interest'])if(await p.locator(`[data-charge-adj="${k}"]`).isChecked())await p.locator(`[data-charge-adj="${k}"]`).uncheck();
 const before=(await sum()).E;assert.equal(await p.locator('[data-adj="interest"]').isDisabled(),true,'Unticked rate cannot be entered');
 await p.locator('[data-charge-adj="interest"]').check();await p.locator('[data-adj="interest"]').fill('3');assert((await sum()).E>before,'Interest is added');
 assert.equal(await p.locator('[data-adj="pm"]').isDisabled(),true,'PM stays off');
 await p.locator('#quote-form button[type="submit"]').click();
 const q=(await store(p)).quotes.find(q=>q.item===t.id&&q.requestedBy===t.n);assert.equal(q?.status,'Supplier approval');
 assert.equal(q.costs.profit,7);assert.equal(q.costs.basis,'components');assert.equal(q.costs.interest,3);assert.equal(q.costs.pm,0);
 await p.goto(base+'supplier.html#print/'+q.id);await p.locator('.qt-form').waitFor();assert.match(await p.locator('.qt-sum').first().innerText(),/7%[^\n]*B/);
});
