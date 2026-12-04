'use strict';
const {run,login,switchTo,store,assert}=require('./_env.cjs');
/* PM Mold by shot count: a WEBPARK-paid mould is charged PM only once it has produced the quoted shot count. WEBPARK records
   production on the part page (shots = pieces ÷ cavity); reaching the count sends the Supplier a price review automatically,
   and the new request form carries the shots so the next quotation includes PM. Check and Suppliers read only. */
run('PM Mold shot counter',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1400,height:1000});await login(p,base,'roki','r-issue','overview');
 const id=await p.evaluate(()=>db.items.find(i=>i.code==='EX5-INJ-PMMOLD').id);
 const calc=await p.evaluate(id=>{const q=activeQuote(id),c=structuredClone(q.costs),before=totals(c).sections.equipment.adjustments.pm;c.equipment[0].shots=200000;return {before,after:totals(c).sections.equipment.adjustments.pm}},id);
 assert.equal(calc.before,0,'No PM before the shot count');assert(calc.after>0,'PM once the count is reached');
 await p.goto(base+'roki.html#part/'+id);await p.locator('[data-pm-table]').waitFor();
 assert.equal((await p.locator('[data-pm-shots]').innerText()).replace(/\D/g,''),'187000','Demo production so far');
 assert.equal(await p.locator('[data-pm-due]').count(),0);
 await p.fill('#pm-pcs','0');assert.equal(await p.locator('#pm-pcs').evaluate(e=>e.validity.valid),false,'Pieces must be above 0');
 await p.fill('#pm-pcs','30000');await p.fill('#pm-note','December production');await p.locator('[data-pm-form] button[type=submit]').click();
 await p.locator('[data-pm-due]').waitFor();
 assert.equal((await p.locator('[data-pm-shots]').innerText()).replace(/\D/g,''),'202000','30,000 pcs ÷ cavity 2 = 15,000 shots');
 const d=await store(p),item=d.items.find(i=>i.id===id),log=d.moldShots[id+'|Injection mould (WEBPARK)'].log.at(-1);
 assert.equal(log.shots,15000);assert.equal(log.total,202000);assert.equal(log.note,'December production');
 assert.equal(item.pmReview.quote,(await p.evaluate(id=>activeQuote(id).id,id)),'Review recorded against the price in force');
 const req=d.priceRequests.filter(r=>r.auto&&r.items.includes(id)).at(-1);assert(req,'Price review sent automatically');
 const form=d.notifications.filter(n=>n.items.includes(id)).at(-1).forms[id];
 assert.equal(form.costs.equipment[0].shots,202000,'The request form carries the shots to date');
 assert.equal(await p.evaluate(c=>pmNotDue(sectionsOf(c).find(s=>s.key==='equipment'),c.equipment),form.costs),false,'PM is open for the next quotation');
 await p.reload();await p.locator('[data-pm-table]').waitFor();
 assert.equal(d.priceRequests.filter(r=>r.auto&&r.items.includes(id)).length,(await store(p)).priceRequests.filter(r=>r.auto&&r.items.includes(id)).length,'Sent once only');
 await switchTo(p,base,'roki','r-check','part/'+id);await p.locator('[data-pm-table]').waitFor();
 assert.equal(await p.locator('[data-pm-form]').count(),0,'Check reads only');
 await switchTo(p,base,'supplier','s1-issue','part/'+id);await p.locator('[data-pm-table]').waitFor();
 assert.equal(await p.locator('[data-pm-form]').count(),0,'The Supplier sees the counter but cannot record');
 await switchTo(p,base,'roki','r-issue','part/'+(await p.evaluate(()=>db.items.find(i=>i.code==='EX1-INJ-COVER').id)));
 await p.locator('[data-pm-none]').waitFor();
});
