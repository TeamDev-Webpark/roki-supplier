'use strict';
const {run,login,switchTo,assert}=require('./_env.cjs');
/* Changed figures are red on a revision and between any two rounds; Loss and Management cost are the Supplier's own figures. */
run('red change marks, comparison of any two rounds, editable loss and management cost',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'roki','r-check','approvals');
 const t=await p.evaluate(()=>{const m={};for(const q of db.quotes)(m[q.item]=m[q.item]||[]).push(q);const set=Object.values(m).find(a=>a.length>=3&&a.some(q=>q.status!=='Approved'));
  const rounds=set.slice().sort((a,b)=>a.effective.localeCompare(b.effective));return {first:rounds[0].id,mid:rounds[1].id,last:rounds[2].id,rev:db.quotes.find(q=>q.baseline&&q.total!==q.baseline.total&&['ROKI Check','ROKI Approve'].includes(q.status)).id}});
 await p.goto(base+'roki.html#print/'+t.rev);await p.locator('.qt-form').waitFor();
 assert(await p.locator('.qt-cols .qt-col').nth(1).locator('td.qs-changed').count()>0,'Revised column marks changes');
 assert.equal(await p.locator('.qt-cols .qt-col').first().locator('td.qs-changed').count(),0,'Original column is not marked');
 assert(await p.locator('.qt-grand td.qs-changed').count()>=1,'Changed total is red');
 assert.equal(await p.locator('td.qs-changed').first().evaluate(e=>getComputedStyle(e).color),'rgb(193, 18, 31)');
 await p.goto(base+'roki.html#quote/'+t.last);await p.locator('[data-compare-link]').click();await p.locator('[data-compare]').waitFor();
 await p.locator('#compare-ref').selectOption(t.first);await p.locator(`[data-compare="${t.first}:${t.last}"]`).waitFor();
 const diff=await p.evaluate(t=>qsDiff(db.quotes.find(q=>q.id===t.first).costs,db.quotes.find(q=>q.id===t.last).costs).length,t);
 assert(diff>0);assert.equal(await p.locator('.qs-changes tbody tr').count(),diff,'Every changed figure is listed');
 assert(await p.locator('.qt-cols .qt-col').nth(1).locator('td.qs-changed').count()>0);
 assert.equal(await p.evaluate(t=>qsDiff(db.quotes.find(q=>q.id===t.last).costs,db.quotes.find(q=>q.id===t.last).costs).length,t),0,'Identical documents show no change');
 /* another supplier cannot compare this part */
 const supplier=await p.evaluate(t=>db.quotes.find(q=>q.id===t.last).supplier,t),other=supplier==='s1'?'s2':'s1';
 await switchTo(p,base,'supplier',other+'-issue','approvals');await p.goto(base+'supplier.html#compare/'+t.last);await p.waitForTimeout(300);assert.equal(await p.locator('[data-compare]').count(),0);
 /* loss and management cost: separate columns / rates, filled by the Supplier, in every built-in set */
 const rates=await p.evaluate(()=>FORMULAS.sets.flatMap(set=>{const v=formulaVersion(set.current);return set.formats.flatMap(f=>v.formats[f].sections.filter(s=>['material','components'].includes(s.key)).map(s=>{const col=k=>s.fields.find(x=>x[0]===k);const adj=re=>(s.adj||[]).find(a=>re.test(a.key+' '+a.label));
  return col('loss')?{set:set.id,ok:!!col('mgmt')&&!isFixedField(s,col('loss'))&&!isFixedField(s,col('mgmt'))}:{set:set.id,ok:!!adj(/loss/i)&&!!adj(/management|mgmt/i)&&!adj(/loss/i).lock&&!adj(/management|mgmt/i).lock}}))}));
 assert.deepEqual(rates.filter(r=>!r.ok),[],'Loss and Management cost editable everywhere');
 const amounts=await p.evaluate(()=>{const v=formulaVersion(FORMULAS.sets.find(s=>s.id==='injection').current),s=v.formats['Single Part'].sections[0],row={weight:1,scrap:0,rate:100,loss:0,mgmt:0};return [expenseOf(s,row),expenseOf(s,{...row,loss:2}),expenseOf(s,{...row,loss:2,mgmt:3})].map(n=>Math.round(n*100)/100)});
 assert.deepEqual(amounts,[100,102,105]);
});
