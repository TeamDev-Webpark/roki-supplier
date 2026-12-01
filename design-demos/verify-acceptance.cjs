'use strict';
const {run,login,switchTo,store,assert}=require('./_env.cjs');
/* Customer change list 1-8, checked on the seeded demo tasks themselves (what a presenter actually clicks). */
run('every demo task has the new form; review page marks changes in red',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'supplier','s1-issue','approvals');
 let opened=0;const problems=[];
 for(const s of ['s1','s2','s3']){
  await switchTo(p,base,'supplier',s+'-issue','approvals');
  const tasks=await p.evaluate(()=>{const r=[];for(const n of db.notifications.filter(n=>n.supplier===user.supplier))for(const id of n.items){if(deskLatestNotice(id)?.id===n.id&&!db.quotes.some(q=>q.item===id&&q.requestedBy===n.id)&&requestItemState(n,id).state==='open')r.push({n:n.id,id})}for(const q of db.quotes.filter(q=>q.supplier===user.supplier&&['Draft','Reverted'].includes(q.status)))r.push({q:q.id});return r});
  for(const t of tasks){
   const f=await p.evaluate(t=>{window.formCosts=null;if(t.q)editQuote(t.q);else newQuote(t.id,t.n);const c=window.formCosts;if(!c)return null;const cfg=cfgOf(c),sec=k=>cfg.sections.find(s=>s.key===k),has=(k,re)=>sec(k).fields.some(x=>re.test(x[0]))||(sec(k).adj||[]).some(a=>re.test(a.key));
    const tool=cfg.sections.find(s=>['equipment','investment'].includes(s.key));
    return {letters:cfg.sections.map(s=>s.letter).join(),loss:has('material',/loss/i),mgmt:has('material',/mgmt|management/i),direct:has('process',/^fixed$/),transport:!!sec('transport'),interest:tool.fields.some(x=>x[0]==='interest')||(tool.adj||[]).some(a=>a.key==='interest'),profit:!cfg.profit.lock}},t);
   opened++;if(!f||f.letters!=='A,B,C,D1,D2,E'||!(f.loss&&f.mgmt&&f.direct&&f.transport&&f.interest&&f.profit))problems.push({t,f});
   if(t.q){const same=await p.evaluate(id=>{const q=db.quotes.find(q=>q.id===id);return Math.abs(totals(q.costs).total-q.total)<0.005},t.q);assert(same,t.q+' keeps its price after the form upgrade')}
  }
 }
 assert(opened>=10,'demo tasks '+opened);assert.deepEqual(problems,[],'Tasks still on the old form');
 /* review page: a changed figure is red there too, and categories that only moved letter are not flagged */
 await switchTo(p,base,'roki','r-check','approvals');
 const id=await p.evaluate(()=>db.quotes.find(q=>q.baseline&&q.total!==q.baseline.total&&q.status==='ROKI Check').id);
 await p.goto(base+'roki.html#quote/'+id);await p.locator('.compare-table').waitFor();
 const red=sel=>p.locator(sel).first().evaluate(e=>getComputedStyle(e).color);
 for(const sel of ['.detail-prices strong.qs-diff','.compare-table .total-row td.qs-diff','.line-compare td.changed'])assert.equal(await red(sel),'rgb(193, 18, 31)',sel);
 const moved=await p.evaluate(()=>{const q=db.quotes.find(q=>q.baseline&&sectionsOf(q.costs).some(s=>s.key==='equipment')),v=FORMULAS.sets.find(s=>s.id==='standard').current,now=adaptCosts(q.costs,q.format,v);for(const k of ['profit','basis','spare'])now[k]=q.costs[k];
  for(const s of cfgOf(now).sections)for(const a of s.adj||[])if(q.costs[a.key]!==undefined)now[a.key]=q.costs[a.key];for(const s of cfgOf(now).sections)if(!(q.costs[s.key]||[]).length)now[s.key]=[];
  return qsDiff(q.costs,now).filter(c=>c.field==='D1'||c.field==='D2'||c.field==='E')});
 assert.deepEqual(moved,[],'Same figures under the new letters are not shown as changes');
 assert.equal((await store(p)).quotes.filter(q=>q.status==='Rejected').length,0);
});
