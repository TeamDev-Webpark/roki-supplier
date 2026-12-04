'use strict';
/* The wider supplier network and the "Workload by Supplier" panel:
   · the sample data covers every case: Mass Production suppliers, RFQ-only candidates, New Parts, every quotation status
     and every RFQ state, and each new supplier has an Issue and an Approve account
   · the panel lists every supplier, its counts reconcile with the request rows and RFQ records, it fills its card,
     and a row opens request follow-up filtered to that supplier. */
const {run,login,switchTo,assert}=require('./_env.cjs');
run('supplier network sample data and the workload-by-supplier panel',async({base,context,shot})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'roki','r-issue','overview');
 await p.locator('.dash-panel-load').waitFor();
 const data=await p.evaluate(()=>{
  const statuses=new Set(db.quotes.map(q=>q.status)),rfqStates=new Set(),byStage={};
  for(const e of db.rfqs)for(const i of rfqItems(e))rfqStates.add(rfqOfferState(e,i).key);
  for(const s of suppliers)byStage[s.id]=[...new Set(db.items.filter(i=>i.supplier===s.id).map(itemStage))];
  const roles=['s6','s7','s8','s9','s10'].map(id=>users.filter(u=>u.supplier===id).map(u=>u.role).sort().join(','));
  /* an offer counts as sent only once it reached RFQ Offer: every round's "offer"/"winner"/"lost" row has a sent quotation */
  const offersSent=db.rfqs.every(e=>rfqItems(e).every(i=>{const s=rfqOfferState(e,i);return !['offer','lost'].includes(s.key)||rfqSentOffer(s.q)}));
  const datesAgree=db.quotes.filter(q=>q.status==='Approved'&&/^Q-\d{4}-0[2-9]\d\d$/.test(q.id)).every(q=>q.id.slice(2,6)===q.quoteDate.slice(0,4)&&q.effective>q.quoteDate&&db.history.some(h=>h.quote===q.id&&h.effective===q.effective));
  return {statuses:[...statuses],rfqStates:[...rfqStates],byStage,roles,offersSent,datesAgree,count:suppliers.length};
 });
 assert.equal(data.count,10,'Ten suppliers: five original, five added');
 for(const s of ['Draft','Supplier approval','ROKI Issue','ROKI Check','ROKI Approve','Approved','Reverted','RFQ Offer','RFQ Closed'])assert(data.statuses.includes(s),'Quotation status present: '+s);
 for(const s of ['toquote','offer','winner','lost','closed'])assert(data.rfqStates.includes(s),'RFQ state present: '+s);
 assert(data.roles.every(r=>r==='Approve,Issue'),'Each new supplier has an Issue and an Approve account');
 for(const id of ['s6','s7','s8'])assert(data.byStage[id].includes('mass'),id+' has Mass Production parts');
 for(const id of ['s7','s8'])assert(data.byStage[id].includes('newpart'),id+' won an RFQ and has a New Part');
 for(const id of ['s9','s10'])assert.deepEqual(data.byStage[id],['rfq'],id+' only takes part in RFQ');
 assert(data.offersSent,'An offer counts as sent only once it reached RFQ Offer');
 assert(await p.evaluate(()=>suppliers.every(s=>db.rfqs.some(e=>e.status==='open'&&rfqItems(e).some(i=>i.supplier===s.id&&rfqOfferState(e,i).key==='toquote')))),'Every Supplier account has an open RFQ waiting for its price');
 assert(data.datesAgree,'Generated approved quotations: id year, quote date, effective date and price history agree');

 // the panel: one row per supplier, numbers reconcile with the rows the request lists use
 const panel=await p.evaluate(()=>{
  const rows=deskRows().filter(r=>!r.phase.historical&&r.phase.group!=='completed'),load=dashSupplierLoad(rows);
  const shown=[...document.querySelectorAll('.dash-panel-load .dash-sup')].map(a=>({name:a.querySelector('.dash-sup-name strong').textContent,open:Number(a.querySelector('b').textContent)}));
  const stats=Object.fromEntries([...document.querySelectorAll('.dash-load-stat')].map(el=>[el.dataset.load,Number(el.querySelector('b').textContent)]));
  const card=document.querySelector('.dash-panel-load').getBoundingClientRect(),list=document.querySelector('.dash-panel-load .dash-suppliers').getBoundingClientRect(),twin=document.querySelector('.dash-panel-load').previousElementSibling.getBoundingClientRect();
  const s6=load.find(x=>x.id==='s6'),s6rows=rows.filter(r=>(r.n?.supplier||r.i.supplier)==='s6');
  return {shown,stats,load,late:rows.filter(r=>r.phase.late).length,mass:rows.filter(r=>['supplier','issue','check','approve'].includes(r.phase.group)).length,s6,s6rows:s6rows.length,
   fill:(list.bottom-card.top)/card.height,sameHeight:Math.abs(card.height-twin.height)<2,
   sourcing:db.rfqs.filter(e=>e.status==='open').reduce((n,e)=>n+rfqItems(e).filter(i=>['toquote','approval','offer'].includes(rfqOfferState(e,i).key)).length,0)+db.items.filter(i=>itemStage(i)==='newpart'&&['ROKI Issue','ROKI Check','ROKI Approve'].includes(rfqQuoteOf(i)?.status)).length};
 });
 assert.equal(panel.shown.length,10,'Every supplier has a row, including RFQ-only candidates');
 assert.deepEqual(panel.shown.map(x=>x.open),panel.load.map(x=>x.open),'Row totals come from the same records');
 assert(panel.shown.every((x,i,a)=>!i||a[i-1].open>=x.open),'Busiest supplier first');
 assert.equal(panel.stats.late,panel.late,'Overdue summary equals the overdue requests');
 assert.equal(panel.stats.supplier+panel.stats.returned+panel.stats.webpark,panel.mass,'Mass Production work splits into Supplier / returned / WEBPARK');
 assert.equal(panel.stats.sourcing,panel.sourcing,'RFQ / New Part count matches open invitations and New Parts in approval');
 assert.equal(panel.s6.supplier+panel.s6.returned+panel.s6.webpark,panel.s6rows,'One supplier reconciles with its own rows');
 assert(panel.sameHeight&&panel.fill>0.8,'The list fills the card next to it: '+panel.fill.toFixed(2));
 await p.evaluate(()=>I18N.set('th'));await p.locator('.dash-panel-load').screenshot({path:require('node:path').join(__dirname,'previews','webpark-workload-by-supplier-th.png')}).catch(()=>{});
 assert(await p.locator('.dash-panel-load').getByText('เกินกำหนด').first().isVisible(),'Thai labels');
 await p.evaluate(()=>I18N.set('en'));

 // a row opens request follow-up for that supplier only
 await p.locator('.dash-panel-load .dash-sup[data-dash-supplier="s6"]').click();
 await p.waitForFunction(()=>location.hash==='#schedule');
 assert(await p.evaluate(()=>{const s=deskState('request-register');return s.supplier==='s6'&&deskFiltered(deskRows(),s).every(r=>(r.n?.supplier||r.i.supplier)==='s6')}),'Filtered to the clicked supplier');

 // a new supplier account signs in and sees only its own work
 await switchTo(p,base,'supplier','s6-issue','overview');await p.locator('.dash-hero').waitFor();
 assert(await p.evaluate(()=>user.supplier==='s6'&&visibleQuotes().length>0&&visibleQuotes().every(q=>q.supplier==='s6')),'New supplier account works and is isolated');
 await switchTo(p,base,'supplier','s10-approve','rfq-inbox');
 assert(await p.evaluate(()=>user.supplier==='s10'&&db.items.some(i=>i.supplier==='s10'&&i.lifecycle==='rfq')),'RFQ-only candidate account works');
}).catch(error=>{console.error(error);process.exitCode=1});
