'use strict';
const {run,login,store,assert}=require('./_env.cjs');
/* Packaging (D1) and Transport (D2) are separate, come before E, and transport keeps special cost / management % apart. */
run('packaging and transport categories',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'supplier','s1-issue','approvals');
 const sets=await p.evaluate(()=>FORMULAS.sets.flatMap(set=>{const v=formulaVersion(set.current);return set.formats.map(f=>{const cfg=v.formats[f],t=cfg.sections.find(s=>s.key==='transport'),k=cfg.sections.find(s=>s.key==='packing');
  return {set:set.id,letters:cfg.sections.map(s=>s.letter).join(),pack:expenseOf(k,{name:'box',amount:20,qty:40,perPiece:1,pm:0}),trip:expenseOf(t,{name:'t',trip:3000,qty:1000,extra:500}),plain:expenseOf(t,{name:'t',trip:3000,qty:1000,extra:0}),fee:(()=>{const c=blankCosts(f,v.version);c.transport=[{name:'t',trip:3000,qty:1000,extra:500}];c.transportFee=7;return totals(c).D2})(),feeLine:(t.adj||[]).some(a=>a.key==='transportFee'&&!a.lock),errors:validateFormatConfig(cfg)}})}));
 for(const r of sets){assert.equal(r.letters,'A,B,C,D1,D2,E',r.set);assert.equal(r.pack,0.5,r.set+' box price over pieces');assert.equal(r.plain,3,r.set+' trip cost over pieces');assert(Math.abs(r.trip-3.5)<1e-9,r.set+' special cost over pieces');assert(Math.abs(r.fee-3.745)<0.006,r.set+' manage fee 7% on the whole transport base');assert(r.feeLine,r.set+' manage fee is its own line');assert.deepEqual(r.errors,[],r.set+' valid formula set')}
 const t=await p.evaluate(()=>{const i=db.items.find(i=>i.demoScenario==='first-injection'),v=formulaSetCurrent(i),spec={formulaVersion:v,quantity:i.qty,drawing:i.drawing,effective:addMonths(TODAY,1)},n={id:uid('N'),supplier:'s1',items:[i.id],forms:{[i.id]:{...spec,costs:blankRequestCosts(i,spec),itemSnapshot:partIdentity(i)}},flowVersion:2,due:addDays(TODAY,14),message:'',created:timestamp(),createdISO:new Date().toISOString(),by:'x',read:false,referencePrices:{}};db.notifications.push(n);persist();return {n:n.id,id:i.id}});
 await p.evaluate(t=>newQuote(t.id,t.n),t);await p.locator('#quote-form').waitFor();
 await p.locator('[data-demo-fill="quote"]').click();
 const tabs=await p.locator('.cost-tabs button').allInnerTexts();assert(tabs.findIndex(x=>x.startsWith('D1'))<tabs.findIndex(x=>x.startsWith('D2'))&&tabs.at(-1).startsWith('E'),tabs.join(' / '));
 await p.locator('[data-tab="transport"]').click();
 for(const f of ['trip','qty'])assert.equal(await p.locator(`#cost-rows input[data-field="${f}"]`).first().getAttribute('readonly'),null,f+' entered by the Supplier');
 await p.locator('[data-add-special]').click();const special=p.locator('#cost-rows tr.special-line');
 assert.equal(await special.locator('input[data-field="extra"]').getAttribute('readonly'),null,'Special cost has its own line');await special.locator('input[data-field="extra"]').fill('300');
 await p.locator('#quote-form button[type="submit"]').click();
 const q=(await store(p)).quotes.find(q=>q.item===t.id&&q.requestedBy===t.n);assert.equal(q?.status,'Supplier approval');
 await p.goto(base+'supplier.html#print/'+q.id);await p.locator('.qt-form').waitFor();
 assert.deepEqual(await p.locator('[data-qs-section]').evaluateAll(e=>e.map(x=>x.dataset.qsSection)),['A','B','C','D1','D2','E']);
});
