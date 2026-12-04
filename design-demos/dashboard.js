'use strict';
/* Overview dashboards for WEBPARK and Supplier: what needs me now, where every request is, what is late,
   what is coming up, and how recent approvals moved prices. All numbers come from the same records as the lists. */
const dashDays=iso=>Math.round((Date.parse(iso+'T00:00:00Z')-Date.parse(TODAY+'T00:00:00Z'))/864e5);
const dashPct=(a,b)=>b?((a-b)/b)*100:null;
const dashSigned=v=>v===null?'—':(v>0?'+':'')+v.toFixed(2)+'%';
function dashKpi({label,value,sub,tone='blue',href='',ico='grid'}){
  const inner=`<span class="dash-kpi-ico">${icon(ico)}</span><div><small>${label}</small><strong>${value}</strong><em>${sub||''}</em></div>`;
  return href?`<a class="dash-kpi tone-${tone}" href="#${href}">${inner}</a>`:`<div class="dash-kpi tone-${tone}">${inner}</div>`;
}
function dashPanel(title,sub,body,extra='',cls=''){return `<section class="dash-panel${cls}"><header><div><h2>${title}</h2>${sub?`<p>${sub}</p>`:''}</div>${extra}</header>${body}</section>`}
function dashStageOf(row){
  const k=row.phase.key,g=row.phase.group;
  if(k==='waiting')return 0;if(['entry','correction','supplier-approve'].includes(k))return 1;
  if(portal==='supplier')return ['issue','check','approve'].includes(g)?2:-1;
  return ({issue:2,check:3,approve:4})[g]??-1;
}
const DASH_STAGES=()=>[
  {label:wfText('Awaiting cost entry','รอกรอกต้นทุน'),owner:'Supplier Issue',jump:'supplier',tone:'amber'},
  {label:wfText('Supplier preparing / approving','Supplier จัดทำ / อนุมัติ'),owner:'Supplier',jump:'supplier',tone:'amber'},
  /* a Supplier sees WEBPARK's three steps as one */
  ...(portal==='supplier'?[{label:wfText('Awaiting WEBPARK review','รอ WEBPARK ตรวจสอบ'),owner:'WEBPARK',jump:'webpark',tone:'blue'}]:[
  {label:wfText('WEBPARK Issue','WEBPARK Issue'),owner:'WEBPARK',jump:'issue',tone:'blue'},
  {label:wfText('WEBPARK Check','WEBPARK Check'),owner:'WEBPARK',jump:'check',tone:'blue'},
  {label:wfText('WEBPARK Approve','WEBPARK Approve'),owner:'WEBPARK',jump:'approve',tone:'blue'}])
];
function dashPipeline(rows,linkRoute){
  const counts=DASH_STAGES().map(()=>0);for(const r of rows){const s=dashStageOf(r);if(s>=0)counts[s]++}
  const total=counts.reduce((a,b)=>a+b,0),max=Math.max(1,...counts);
  return `<div class="dash-pipeline">${DASH_STAGES().map((s,i)=>`<a class="dash-stage tone-${s.tone}" href="#${linkRoute}" data-desk-jump="${s.jump}"><span class="dash-step">${i+1}</span><strong>${counts[i]}</strong><small>${s.label}</small><i style="--w:${Math.round(counts[i]/max*100)}%"></i></a>`).join('')}</div><p class="dash-foot">${total} ${wfText('part–Supplier pairs in the current cycle','คู่ชิ้นส่วน–Supplier ในรอบปัจจุบัน')}</p>`;
}
function dashPriceMoves(quotes){
  const moves=quotes.filter(q=>q.status==='Approved'&&q.previous!=null&&q.total!=null&&Math.abs(q.total-q.previous)>=0.005).slice().sort((a,b)=>String(b.approvedAtISO||b.effective).localeCompare(String(a.approvedAtISO||a.effective))).slice(0,7).map(q=>({q,pct:dashPct(q.total,q.previous)}));
  if(!moves.length)return `<div class="dash-empty">${wfText('No approved price change matches these filters.','ไม่มีราคาที่อนุมัติแล้วเปลี่ยนแปลงตามตัวกรองนี้')}</div>`;
  const max=Math.max(1,...moves.map(m=>Math.abs(m.pct)));
  const avg=moves.reduce((a,m)=>a+m.pct,0)/moves.length;
  const label=v=>(v>0?'+':v<0?'−':'')+Math.abs(v).toFixed(2)+'%';
  return `<div class="fd-trend-wrap"><div class="fd-div-chart dash-moves">${moves.map(({q,pct})=>`<a href="#quote/${q.id}" class="fd-div-row dash-move" data-supplier="${esc(q.supplier)}" data-fd-tip="${esc(`${itemOf(q)?.code||q.item} · ${supplierName(q.supplier)} · ฿${cash(q.previous)} → ฿${cash(q.total)} · ${label(pct)}`)}"><span class="fd-hbar-label">${esc(itemOf(q)?.code||q.item)}</span><span class="fd-div-track"><i class="${pct>0?'up':'down'}" style="${pct>0?'left:50%':'right:50%'};width:${Math.max(1,Math.abs(pct)/max*50)}%"></i></span><em class="${pct>0?'fd-up':'fd-down'}">${label(pct)}</em></a>`).join('')}</div><div class="fd-trend-tooltip" role="tooltip" hidden></div></div><p class="dash-foot">${wfText('Average change of these approvals','เฉลี่ยการเปลี่ยนแปลงของรายการเหล่านี้')}: <strong class="${avg>0?'up':'down'}">${dashSigned(avg)}</strong> · ${wfText('hover a bar for supplier and prices','ชี้แท่งเพื่อดู Supplier และราคา')}</p>`;
}
function dashUpcoming(items,limitDays=45){
  const list=items.filter(i=>i.next&&dashDays(i.next)>=0&&dashDays(i.next)<=limitDays&&!deskFirstTime(i)&&!deskPendingPair(i.id)).sort((a,b)=>a.next.localeCompare(b.next)).slice(0,7);
  if(!list.length)return `<div class="dash-empty">${wfText('No reviews due in the next '+limitDays+' days.','ไม่มีรอบทบทวนใน '+limitDays+' วันข้างหน้า')}</div>`;
  return `<ul class="dash-upcoming">${list.map(i=>{const d=dashDays(i.next);return `<li><a href="#part/${i.id}"><span class="dash-when ${d<=7?'soon':''}"><b>${d===0?wfText('Today','วันนี้'):d}</b><small>${d===0?'':wfText('days','วัน')}</small></span><span><strong>${esc(i.code)}</strong><small>${esc(i.name)} · ${esc(supplierName(i.supplier))}</small></span><em>${date(i.next)}</em></a></li>`}).join('')}</ul>`;
}
function dashAttention(rows){
  const late=rows.filter(r=>r.phase.late).sort((a,b)=>(a.n.due||'').localeCompare(b.n.due||'')).slice(0,6);
  if(!late.length)return `<div class="dash-empty good">${icon('check')}${wfText('Nothing is overdue.','ไม่มีรายการเกินกำหนด')}</div>`;
  return `<ul class="dash-late">${late.map(r=>`<li><a href="#request-detail/${r.n.id}/${r.i.id}"><span class="dash-late-days">${Math.abs(dashDays(r.n.due))}<small>${wfText('days late','วันเกิน')}</small></span><span><strong>${esc(r.i.code)}</strong><small>${esc(supplierName(r.n.supplier))} · ${esc(r.phase.label)}</small></span><em>${date(r.n.due)}</em></a></li>`).join('')}</ul>`;
}
/* Workload by Supplier: every supplier, where its open work sits (with the Supplier, sent back to it, with WEBPARK, or in
   RFQ / New Part), how much is overdue and by how long. Built from the same rows and records as the lists it links to. */
const DASH_LOAD=()=>[
  ['supplier',wfText('With Supplier','อยู่ที่ Supplier'),wfText('awaiting cost entry, draft or the Supplier’s own approval','รอกรอกต้นทุน ร่าง หรือรออนุมัติภายใน Supplier')],
  ['returned',wfText('Returned','ส่งกลับแก้ไข'),wfText('sent back to the Supplier for correction','WEBPARK ส่งกลับให้ Supplier แก้ไข')],
  ['webpark',wfText('With WEBPARK','อยู่ที่ WEBPARK'),wfText('WEBPARK Issue, Check or Approve','WEBPARK Issue, Check หรือ Approve')],
  ['sourcing',wfText('RFQ / New Part','RFQ / New Part'),wfText('open RFQ invitations and New Parts in approval','RFQ ที่ยังเปิดรับราคา และ New Part ที่รออนุมัติ')]
];
function dashSupplierLoad(rows){
  const by=new Map(suppliers.map(s=>[s.id,{id:s.id,supplier:0,returned:0,webpark:0,sourcing:0,rfq:0,newpart:0,late:0,lateDays:0,parts:0}]));
  for(const r of rows){
    const x=by.get(r.n?.supplier||r.i.supplier);if(!x)continue;
    const k=r.phase.key,g=r.phase.group;
    if(k==='correction')x.returned++;else if(g==='supplier')x.supplier++;else if(['issue','check','approve'].includes(g))x.webpark++;else continue;
    if(r.phase.late){x.late++;x.lateDays=Math.max(x.lateDays,-dashDays(r.n.due))}
  }
  for(const e of rfqEvents().filter(e=>e.status==='open'))for(const i of rfqItems(e)){const x=by.get(i.supplier),k=rfqOfferState(e,i).key;if(x&&['toquote','approval','offer'].includes(k)){x.rfq++;x.sourcing++}}
  for(const i of db.items.filter(i=>itemStage(i)==='newpart')){const x=by.get(i.supplier),q=rfqQuoteOf(i);if(x&&['ROKI Issue','ROKI Check','ROKI Approve'].includes(q?.status)){x.newpart++;x.sourcing++}}
  for(const i of db.items)if(itemStage(i)==='mass'&&i.price!=null&&by.has(i.supplier))by.get(i.supplier).parts++;
  return [...by.values()].map(x=>({...x,open:x.supplier+x.returned+x.webpark+x.sourcing})).sort((a,b)=>b.open-a.open||b.late-a.late||supplierName(a.id).localeCompare(supplierName(b.id)));
}
function dashSuppliers(rows){
  const list=dashSupplierLoad(rows),max=Math.max(1,...list.map(x=>x.open)),sum=k=>list.reduce((a,x)=>a+x[k],0),seg=DASH_LOAD();
  const late=sum('late'),busiest=list[0];
  const stat=([k,label,hint])=>`<div class="dash-load-stat" data-load="${k}" title="${esc(hint)}"><i></i><span>${label}</span><b>${sum(k)}</b></div>`;
  const row=x=>{
    const s=suppliers.find(s=>s.id===x.id),mass=x.supplier+x.returned+x.webpark;
    const meta=[s?.candidate?`<span class="dash-load-tag">${wfText('RFQ candidate','ผู้ท้าชิง RFQ')}</span>`:`${x.parts} ${wfText('parts in production','ชิ้นส่วนที่ผลิตอยู่')}`,x.rfq?`RFQ ${x.rfq}`:'',x.newpart?`New Part ${x.newpart}`:''].filter(Boolean).join(' · ');
    const bar=seg.map(([k,label])=>x[k]?`<i data-load="${k}" style="--w:${x[k]/max*100}%" title="${esc(label+': '+x[k])}"></i>`:'').join('');
    const due=x.late?`<em class="dash-load-late" title="${esc(wfText('Oldest overdue request','คำขอที่เกินกำหนดนานที่สุด')+': '+x.lateDays+' '+wfText('days','วัน'))}">${x.late} ${wfText('late','เกิน')} · ${x.lateDays} ${wfText('d','วัน')}</em>`:x.open?`<em class="dash-load-ok">${wfText('On time','ตามกำหนด')}</em>`:`<em class="dash-load-idle">${wfText('No open work','ไม่มีงานค้าง')}</em>`;
    const target=mass?'schedule':x.sourcing?(x.rfq?'rfq':'newpart'):'schedule';
    return `<a class="dash-sup" href="#${target}" data-dash-supplier="${mass?x.id:''}"><span class="dash-sup-name"><strong>${esc(supplierName(x.id))}</strong><small>${meta}</small></span><span class="dash-stack" role="img" aria-label="${esc(seg.map(([k,label])=>label+' '+x[k]).join(', '))}">${bar}</span><b>${x.open}</b>${due}</a>`;
  };
  return `<div class="dash-load"><div class="dash-load-stats">${seg.map(stat).join('')}<div class="dash-load-stat${late?' is-late':''}" data-load="late"><i></i><span>${wfText('Overdue','เกินกำหนด')}</span><b>${late}</b></div></div>
   <div class="dash-suppliers">${list.map(row).join('')}</div>
   <p class="dash-foot">${busiest?.open?`${wfText('Most open work','งานค้างมากที่สุด')}: <strong>${esc(supplierName(busiest.id))}</strong> · ${busiest.open} ${wfText('items','รายการ')} · `:''}${list.length} ${wfText('suppliers','Supplier')} · ${wfText('click a supplier to open its requests','คลิกเพื่อเปิดคำขอของ Supplier นั้น')}</p></div>`;
}
function dashTasks(){
  const mine=visibleQuotes().filter(q=>pendingForRole(q)||canEdit(q)).slice(0,5);
  if(!mine.length)return `<div class="dash-empty good">${icon('check')}${wfText('You are all caught up.','ไม่มีงานค้างของคุณ')}</div>`;
  return `<ul class="dash-tasks">${mine.map(q=>`<li><a href="#quote/${q.id}"><span><strong>${esc(itemOf(q)?.code||q.item)}</strong><small>${esc(supplierName(q.supplier))} · ${esc(q.id)}</small></span>${statusBadge(q.status)}<b>฿${cash(q.total)}</b></a></li>`).join('')}</ul>`;
}
function dashHero(taskCount,route){
  const hour=new Date().getHours(),hi=hour<12?wfText('Good morning','สวัสดีตอนเช้า'):hour<17?wfText('Good afternoon','สวัสดีตอนบ่าย'):wfText('Good evening','สวัสดีตอนเย็น');
  return `<section class="dash-hero"><div><p>${hi}, ${esc(user.name.split(' ')[0])}</p><h1>${taskCount?`${taskCount} ${wfText(taskCount===1?'task is waiting for you':'tasks are waiting for you','งานรอคุณดำเนินการ')}`:wfText('Nothing is waiting for you','ไม่มีงานค้างของคุณ')}</h1><span>${esc(user.role)} · ${portal==='roki'?'WEBPARK':esc(supplierName(user.supplier))} · ${date(TODAY)}</span></div><a class="dash-hero-btn" href="#${route}">${taskCount?wfText('Open my tasks','เปิดงานของฉัน'):wfText('View all work','ดูงานทั้งหมด')}${icon('arrow')}</a></section>`;
}
/* one overview page: section 1 is the work (what needs me, where every request is), section 2 the plan value and costs */
/* section heading: icon tile, title, what the numbers are based on, and a tag saying what applies to this section */
function dashSection(ico,title,sub,extra=''){return `<header class="ov-head"><span class="ov-ico">${icon(ico)}</span><div><h2>${title}</h2><span>${sub}</span></div><div class="ov-head-side">${extra}</div></header>`}
function rokiWork(rows,quotes){
  const late=rows.filter(r=>r.phase.late).length,soon=db.items.filter(i=>i.next&&dashDays(i.next)>=0&&dashDays(i.next)<=14&&!deskFirstTime(i)&&!deskPendingPair(i.id)).length,inUse=quotes.filter(q=>q.status==='Approved'&&priceValidity(q)==='active').length;
  const awaiting=quotes.filter(q=>['ROKI Issue','ROKI Check','ROKI Approve'].includes(q.status)).length;
  return `<div class="dash-kpis">${[
    {label:wfText('Open requests','คำขอที่เปิดอยู่'),value:rows.length,sub:wfText('in the current cycle','ในรอบปัจจุบัน'),ico:'file',href:'schedule'},
    {label:wfText('Overdue at Supplier','เกินกำหนดที่ Supplier'),value:late,sub:late?wfText('needs a reminder','ควรติดตาม'):wfText('on schedule','เป็นไปตามกำหนด'),tone:late?'red':'green',ico:'clock',href:'schedule'},
    {label:wfText('Awaiting WEBPARK','รอ WEBPARK ดำเนินการ'),value:awaiting,sub:wfText('three internal steps','3 ขั้นภายใน'),tone:'blue',ico:'check',href:'sent'},
    {label:wfText('Reviews in 14 days','ครบรอบใน 14 วัน'),value:soon,sub:wfText('sent automatically','ระบบส่งเอง'),tone:'purple',ico:'clock',href:'schedule'},
    {label:wfText('Prices in use','ราคาที่ใช้อยู่'),value:inUse,sub:wfText('approved quotations','ใบเสนอราคาที่อนุมัติ'),tone:'green',ico:'chart',href:'quotes'}
  ].map(dashKpi).join('')}</div>`+
  `<div class="dash-grid">`+
   dashPanel(wfText('Where every request is','คำขอทั้งหมดอยู่ที่ขั้นไหน'),wfText('Five-step flow · click a step to see its items','โฟล 5 ขั้น · คลิกที่ขั้นเพื่อดูรายการ'),dashPipeline(rows,'schedule'))+
   dashPanel(wfText('My tasks','งานของฉัน'),wfText('Waiting for your role','ที่ถึงคิวบทบาทของคุณ'),dashTasks(),`<a class="dash-link" href="#approvals">${wfText('All','ทั้งหมด')} ${icon('arrow')}</a>`)+
   dashPanel(wfText('Needs attention','ต้องติดตาม'),wfText('Requests past the Supplier deadline','คำขอที่เกินกำหนดตอบของ Supplier'),dashAttention(rows))+
   dashPanel(wfText('Coming up','รอบทบทวนที่กำลังมา'),wfText('The system sends these requests on the due date','ระบบจะส่งคำขอให้เองเมื่อถึงวัน'),dashUpcoming(db.items),`<a class="dash-link" href="#schedule">${wfText('Schedule','กำหนดรอบ')} ${icon('arrow')}</a>`)+
   dashPanel(wfText('Workload by Supplier','ภาระงานแยกตาม Supplier'),wfText('Open work per Supplier · where it sits and what is overdue','งานที่ยังเปิดอยู่ของแต่ละ Supplier · อยู่ที่ใคร และเกินกำหนดเท่าไร'),dashSuppliers(rows),'',' dash-panel-load')+
  `</div>`;
}
function supplierWork(rows,quotes){
  const own=db.items.filter(i=>i.supplier===user.supplier),late=rows.filter(r=>r.phase.late).length;
  const waiting=rows.filter(r=>r.phase.key==='waiting').length,sent=quotes.filter(q=>['ROKI Issue','ROKI Check','ROKI Approve'].includes(q.status)).length,inUse=quotes.filter(q=>q.status==='Approved'&&priceValidity(q)==='active').length;
  return `<div class="dash-kpis">${[
    {label:wfText('Awaiting your costs','รอกรอกต้นทุน'),value:waiting,sub:wfText('requests from WEBPARK','คำขอจาก WEBPARK'),tone:waiting?'amber':'green',ico:'bell',href:'approvals'},
    {label:wfText('Overdue','เกินกำหนด'),value:late,sub:late?wfText('answer as soon as possible','ควรตอบโดยเร็ว'):wfText('on schedule','เป็นไปตามกำหนด'),tone:late?'red':'green',ico:'clock',href:'approvals'},
    {label:wfText('With WEBPARK','อยู่ที่ WEBPARK'),value:sent,sub:wfText('approved by you, being reviewed','คุณอนุมัติแล้ว รอ WEBPARK'),tone:'blue',ico:'check',href:'sent'},
    {label:wfText('Prices in use','ราคาที่ใช้อยู่'),value:inUse,sub:wfText('approved quotations','ใบเสนอราคาที่อนุมัติ'),tone:'green',ico:'chart',href:'quotes'},
    {label:wfText('Your parts','ชิ้นส่วนของคุณ'),value:own.length,sub:wfText('assigned to your company','ที่ผูกกับบริษัทคุณ'),tone:'purple',ico:'box',href:'parts'}
  ].map(dashKpi).join('')}</div>`+
  `<div class="dash-grid">`+
   dashPanel(wfText('Where your requests are','คำขอของคุณอยู่ที่ขั้นไหน'),wfText('Your two steps, then WEBPARK review','2 ขั้นของคุณ แล้วรอ WEBPARK ตรวจสอบ'),dashPipeline(rows,'requests'))+
   dashPanel(wfText('My tasks','งานของฉัน'),wfText('Waiting for your role','ที่ถึงคิวบทบาทของคุณ'),dashTasks(),`<a class="dash-link" href="#approvals">${wfText('All','ทั้งหมด')} ${icon('arrow')}</a>`)+
   dashPanel(wfText('Needs attention','ต้องติดตาม'),wfText('Requests past their deadline','คำขอที่เกินกำหนดตอบ'),dashAttention(rows))+
   dashPanel(wfText('Coming up','รอบทบทวนที่กำลังมา'),wfText('WEBPARK will send these requests on the due date','WEBPARK จะส่งคำขอให้เมื่อถึงวัน'),dashUpcoming(own))+
  `</div>`;
}
function workflowOverview(){
  const rows=deskRows().filter(r=>!r.phase.historical&&r.phase.group!=='completed'),quotes=visibleQuotes();
  const mine=portal==='roki'?quotes.filter(pendingForRole).length:quotes.filter(q=>pendingForRole(q)||canEdit(q)).length+(user.role==='Issue'?rows.filter(r=>r.phase.key==='waiting').length:0);
  const late=rows.filter(r=>r.phase.late).length,value=FinanceDash.calculate(),total=value.error?null:value.current.total;
  const chip=(key,ico,label,stat)=>`<button type="button" data-ov-jump="${key}">${icon(ico)}<span>${label}</span><b>${stat}</b></button>`;
  const nav=`<nav class="ov-nav" aria-label="${wfText('Sections of this page','ส่วนต่าง ๆ ของหน้านี้')}">${chip('work','grid',wfText('Operations overview','ภาพรวมการดำเนินงาน'),`${rows.length} ${wfText('open','เปิดอยู่')}${late?` · <em>${late} ${wfText('late','เกินกำหนด')}</em>`:''}`)}${chip('value','chart',portal==='roki'?wfText('Spend & cost analytics','วิเคราะห์มูลค่าและต้นทุน'):wfText('Planned value','มูลค่าตามแผน'),total==null?'—':`<small>${wfText('plan estimate','ประมาณการตามแผน')}</small> ฿${cash(Math.round(total))}`)}</nav>`;
  return `<div class="ov-page" data-overview>${dashHero(mine,'approvals')}${nav}
   <section class="ov-section ov-work" id="ov-work" data-ov-section="work">${dashSection('grid',wfText('Operations overview','ภาพรวมการดำเนินงาน'),wfText('Request status, tasks waiting for each role and upcoming reviews · click a figure to open its list','สถานะคำขอ งานที่รอแต่ละบทบาท และรอบทบทวนที่กำลังมา · คลิกตัวเลขเพื่อเปิดรายการ'),`<span class="ov-scope live"><i></i>${wfText('Live','ข้อมูลล่าสุด')} · ${date(TODAY)}</span>`)}${portal==='roki'?rokiWork(rows,quotes):supplierWork(rows,quotes)}</section>
   <section class="ov-section ov-value" id="ov-value" data-ov-section="value">${FinanceDash.view({section:(title,sub,extra)=>dashSection('chart',title,sub,`<span class="ov-scope filtered">${icon('filter')}${wfText('Filters below apply to this section','ตัวกรองด้านล่างมีผลเฉพาะส่วนนี้')}</span>${extra}`),moves:list=>dashPriceMoves(list)})}</section></div>`;
}
/* a supplier row opens request follow-up filtered to that supplier */
document.addEventListener('click',e=>{const a=e.target.closest?.('[data-dash-supplier]');if(!a?.dataset.dashSupplier)return;const s=deskState('request-register');Object.assign(s,{supplier:a.dataset.dashSupplier,stage:'active',page:1})});
document.addEventListener('click',e=>{const b=e.target.closest?.('[data-ov-jump]');if(!b)return;document.getElementById('ov-'+b.dataset.ovJump)?.scrollIntoView({behavior:'smooth',block:'start'})});
