'use strict';
const {run,login,store,assert}=require('./_env.cjs');
/* Meeting 3: unfilled added lines block saving, profit is 0.00-15.00, special transport is its own removable line. */
run('unfilled lines, profit range and special transport line',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'supplier','s1-issue','approvals');
 const t=await p.evaluate(()=>{const i=db.items.find(i=>i.demoScenario==='first-injection'),v=formulaSetCurrent(i),spec={formulaVersion:v,quantity:i.qty,drawing:i.drawing,effective:addMonths(TODAY,1)},n={id:uid('N'),supplier:'s1',items:[i.id],forms:{[i.id]:{...spec,costs:blankRequestCosts(i,spec),itemSnapshot:partIdentity(i)}},flowVersion:2,due:addDays(TODAY,14),message:'',created:timestamp(),createdISO:new Date().toISOString(),by:'x',read:false,referencePrices:{}};db.notifications.push(n);persist();return {n:n.id,id:i.id}});
 await p.evaluate(t=>newQuote(t.id,t.n),t);await p.locator('#quote-form').waitFor();await p.locator('[data-demo-fill="quote"]').click();
 const saved=async()=>(await store(p)).quotes.find(q=>q.item===t.id&&q.requestedBy===t.n);
 /* added but not filled: neither draft nor issue */
 await p.locator('[data-tab="process"]').click();await p.locator('[data-action="add-cost"]').click();
 await p.locator('[data-action="save-draft"]').click();assert.equal(await saved(),undefined,'Draft blocked');
 assert.equal(await p.locator('#cost-rows tr.row-error').count(),1,'The empty line is highlighted');
 await p.locator('#cost-rows tbody tr').last().locator('input[data-field="name"]').fill('Only a name');
 await p.locator('#quote-form button[type="submit"]').click();assert.equal(await saved(),undefined,'Issue blocked');
 await p.locator('#cost-rows [data-remove]').last().click();
 /* profit range */
 for(const bad of ['15.5','6.125']){await p.locator('#profit').fill(bad);await p.locator('[data-action="save-draft"]').click();assert.equal(await saved(),undefined,'Profit '+bad+' refused')}
 await p.locator('#profit').fill('6.25');
 /* special transport line */
 await p.locator('[data-tab="transport"]').click();
 assert.notEqual(await p.locator('#cost-rows input[data-field="extra"]').first().getAttribute('readonly'),null,'Normal fare line takes no special cost');
 await p.evaluate(()=>{window.formCosts.transportFee=0;refreshTotals()});   /* the sample fill picks a random manage fee */
 const before=await p.evaluate(()=>totals(window.formCosts).D2);
 await p.locator('[data-add-special]').click();const special=p.locator('#cost-rows tr.special-line');assert.equal(await special.count(),1);
 await special.locator('input[data-field="qty"]').fill('100');await special.locator('input[data-field="extra"]').fill('400');
 assert(Math.abs(await p.evaluate(()=>totals(window.formCosts).D2)-before-4)<0.011,'400 over 100 pieces adds 4.00');
 await special.locator('[data-remove]').click();assert(Math.abs(await p.evaluate(()=>totals(window.formCosts).D2)-before)<0.011,'Removed when back to normal');
 await p.locator('[data-add-special]').click();await p.locator('[data-action="save-draft"]').click();assert.equal(await saved(),undefined,'An empty special line blocks saving');
 await p.locator('#cost-rows tr.special-line input[data-field="extra"]').fill('200');
 await p.locator('#quote-form button[type="submit"]').click();
 const q=await saved();assert.equal(q?.status,'Supplier approval');assert.equal(q.costs.profit,6.25);assert.equal(q.costs.transport.filter(r=>r.special).length,1);
});
