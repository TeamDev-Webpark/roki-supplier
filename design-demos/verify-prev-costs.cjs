'use strict';
const {run,login,store,assert}=require('./_env.cjs');
/* "Fill with a previous price": the Supplier's cost form lists every approved quotation of the part (the request's reference
   first) and copies the chosen one's lines and figures into the current formula. What the Supplier fills comes back the
   same; parameters WEBPARK fixed in this request stay as the request set them. Replacing figures already entered asks first. */
run('fill with a previous price',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1400,height:1000});await login(p,base,'supplier','s2-issue','overview');
 const t=await p.evaluate(()=>{const q=db.quotes.find(q=>q.supplier==='s2'&&q.status==='Draft'&&db.quotes.filter(x=>x.item===q.item&&x.supplier==='s2'&&x.status==='Approved').length>1);
  return {qid:q.id,approved:db.quotes.filter(x=>x.item===q.item&&x.supplier==='s2'&&x.status==='Approved').map(x=>x.id),ref:q.baseline?.quote}});
 await p.goto(base+'supplier.html#edit/'+t.qid);await p.locator('[data-prev-fill]').waitFor();
 const options=await p.locator('[data-prev-fill-from] option').evaluateAll(o=>o.map(x=>x.value));
 assert.deepEqual([...options].sort(),[...t.approved].sort(),'Every approved quotation of the part is offered');
 if(t.ref&&t.approved.includes(t.ref))assert.equal(options[0],t.ref,'The request reference is offered first');
 const older=options.find(id=>id!==options[0]);
 await p.locator('[data-prev-fill-from]').selectOption(older);
 await p.locator('[data-prev-fill]').click();
 await p.locator('[data-prev-fill-confirm]').waitFor();                    /* the draft already has figures: ask first */
 await p.locator('[data-action="close"]').first().click();
 await p.locator('[data-prev-fill]').click();await p.locator('[data-prev-fill-confirm]').click();
 const cmp=await p.evaluate(id=>{const q=db.quotes.find(x=>x.id===id),a=totals(q.costs).sections,b=totals(window.formCosts).sections;return Object.keys(a).map(k=>[k,a[k].value,b[k]?.value])},older);
 for(const [k,was,now] of cmp)assert(Math.abs(was-now)<0.005,`${k}: ${now} = ${was} from ${older}`);
 assert.match(await p.locator('#toast').innerText(),new RegExp(older));
 assert.equal(await p.locator('[data-prev-fill-from]').inputValue(),older,'The chosen quotation stays selected');
 /* WEBPARK-fixed columns keep the request's values */
 const fixedOk=await p.evaluate(id=>{const q=db.quotes.find(q=>q.id===id),form=db.notifications.find(n=>n.id===q.requestedBy)?.forms?.[q.item]?.costs;if(!form)return true;
  return sectionsOf(window.formCosts).every(s=>(window.formCosts[s.key]||[]).every((r,i)=>s.fields.filter(f=>isFixedField(s,f)).every(f=>!form[s.key]?.[i]||!(f[0] in form[s.key][i])||r[f[0]]===form[s.key][i][f[0]])))},t.qid);
 assert(fixedOk,'Fixed columns stay as the request set them');
 await p.locator('[data-action="save-draft"]').click();
 assert.equal((await store(p)).quotes.find(q=>q.id===t.qid).status,'Draft','The filled costs can be saved');
});
