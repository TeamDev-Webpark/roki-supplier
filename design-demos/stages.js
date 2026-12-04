'use strict';
/* Three categories of purchase quotation (meeting 3):
     RFQ            — new / candidate suppliers quote the same part; kept as a price-comparison base, never sent to SAP.
     New Part       — the RFQ winner enters the official approval (WEBPARK Issue → Check → Approve) and keeps the RFQ reference.
     Mass Production — parts bought for a long time, reviewed on their schedule and exported to SAP (the existing flow).
   A part row carries lifecycle 'sourcing' | 'rfq' | 'newpart'; no lifecycle means Mass Production. db.rfqs holds the sourcing rounds.
   'sourcing' is a part added to Parts & assemblies without a supplier yet: an RFQ is created from it, and the winner's row replaces it. */
const itemStage=i=>i?.lifecycle==='sourcing'?'sourcing':i?.lifecycle==='rfq'?'rfq':i?.lifecycle==='newpart'?'newpart':'mass';
const STAGE_META={sourcing:['No supplier yet','ยังไม่มี Supplier','amber'],rfq:['RFQ','RFQ','blue'],newpart:['New Part','New Part','green'],mass:['Mass Production','Mass Production','gray']};
const stageBadge=i=>{const m=STAGE_META[itemStage(i)];return `<span class="badge ${m[2]} stage-badge" data-stage="${itemStage(i)}">${wfText(m[0],m[1])}</span>`};
const rfqEvents=()=>db.rfqs||(db.rfqs=[]);
const rfqEvent=id=>rfqEvents().find(e=>e.id===id);
const rfqClosedItem=i=>!!i?.rfqClosed;
const openRfqFor=code=>rfqEvents().find(e=>e.status==='open'&&e.code===code)||null;
/* parts an RFQ can be created for: one entry per part code in Parts & assemblies, not already in an open round */
function rfqPickableParts(){
  const byCode=new Map();
  for(const i of db.items){
    if(['rfq','newpart'].includes(itemStage(i))||i.rfqClosed||openRfqFor(i.code))continue;
    const seen=byCode.get(i.code);if(!seen||itemStage(i)==='sourcing'&&itemStage(seen)!=='sourcing')byCode.set(i.code,i);
  }
  return [...byCode.values()];
}
/* suppliers that already hold a live row for this code are not invited again */
const rfqHolders=code=>new Set(db.items.filter(i=>i.code===code&&i.supplier&&!i.rfqClosed).map(i=>i.supplier));
const nextRfqCode=()=>{const n=Math.max(0,...rfqEvents().map(e=>Number(e.id.split('-').at(-1))||0))+1;return 'SRC-'+TODAY.slice(0,4)+'-'+String(n).padStart(3,'0')};
const rfqItems=e=>db.items.filter(i=>i.rfq===e.id);
const rfqQuoteOf=item=>db.quotes.filter(q=>q.item===item.id).at(-1)||null;
/* where each invited supplier stands. An offer reaches WEBPARK only after the Supplier's own approver sends it
   (Draft → Supplier approval → RFQ Offer); until then WEBPARK sees only "to quote". Each state has a one-line hint
   that says what happens next, worded for the portal that reads it. */
const rfqSentOffer=q=>!!q&&!['Draft','Supplier approval','Reverted'].includes(q.status)&&!q.rfqUnsent;
function rfqOfferState(e,item){
  const q=rfqQuoteOf(item),sup=portal==='supplier',sent=rfqSentOffer(q);
  const S=(key,color,[en,th],[hen,hth])=>({key,label:wfText(en,th),color,hint:wfText(hen,hth),q});
  const closed=()=>S('closed','red',['Closed · no reply','หมดเวลาเสนอราคา'],sup?['No price was sent before the deadline','ไม่ได้ส่งราคาทันกำหนด']:['The supplier did not send a price','Supplier ไม่ได้ส่งราคาในรอบนี้']);
  if(e.winner===item.supplier)return S('winner','green',['Selected','ได้รับเลือก'],sup?['Your price now goes through WEBPARK’s official approval','ราคาของคุณเข้าสู่การอนุมัติราคาทางการของ WEBPARK']:['Continues as a New Part','ดำเนินการต่อเป็น New Part']);
  if(e.status==='awarded')return sent?S('lost','gray',['Not selected','ไม่ได้รับเลือก'],sup?['WEBPARK chose another supplier this round','WEBPARK เลือกผู้ขายรายอื่นในรอบนี้']:['Another supplier was selected','เลือกผู้ขายรายอื่น']):closed();
  if(sent)return S('offer','blue',['Sent · awaiting WEBPARK selection','ส่งแล้ว · รอ WEBPARK คัดเลือก'],sup?['WEBPARK is comparing the offers','WEBPARK กำลังเปรียบเทียบราคา']:['Ready to compare','พร้อมเปรียบเทียบ']);
  if(q?.status==='Supplier approval'&&sup)return S('approval','amber',['Awaiting your approval','รออนุมัติภายใน'],['Waiting for your company’s approver','รอผู้อนุมัติของบริษัทคุณ']);
  if(e.due<TODAY&&q?.status!=='Supplier approval')return closed();
  return S('toquote','gray',['To quote','รอเสนอราคา'],!sup?['The supplier has not sent a price yet','Supplier ยังไม่ได้ส่งราคา']:q?.status==='Reverted'?['Sent back by your approver · correct and resubmit','ผู้อนุมัติส่งกลับ · แก้ไขแล้วส่งใหม่']:q?['Draft saved · finish and submit for approval','บันทึกร่างแล้ว · กรอกให้ครบแล้วส่งอนุมัติ']:['Enter costs, then submit to your approver','กรอกต้นทุน แล้วส่งให้ผู้อนุมัติของบริษัทคุณ']);
}
const rfqStatusCell=s=>`<div class="rfq-status">${statusPill(s.label,s.color)}<small class="desk-secondary" data-rfq-hint>${esc(s.hint)}</small></div>`;
const rfqOffers=e=>rfqItems(e).map(i=>rfqOfferState(e,i)).filter(s=>['offer','winner','lost'].includes(s.key)&&rfqSentOffer(s.q));

/* ---------- actions ---------- */
function rfqInvite(e,supplier,form){
  const id='i'+(Math.max(0,...db.items.map(i=>Number(i.id.slice(1))||0))+1),type=PART_TYPES.find(t=>t.id===e.partType);
  const item={id,code:e.code,name:e.name,supplier,format:e.format,formulaSet:type.set,partType:e.partType,family:e.code,rtp:e.rtp,drawing:e.drawing,qty:e.qty,cadence:3,next:null,price:null,last:null,children:structuredClone(e.children||[]),lifecycle:'rfq',rfq:e.id};
  db.items.push(item);
  const version=formulaSetCurrent(item),spec={formulaVersion:version,quantity:e.qty,drawing:e.drawing,effective:e.effective,qtyPeriod:'year'};
  const costs=form?structuredClone(form):blankRequestCosts(item,spec);
  const n={id:uid('N'),supplier,items:[id],forms:{[id]:{...spec,costs,itemSnapshot:partIdentity(item)}},flowVersion:2,due:e.due,message:e.note,created:timestamp(),createdISO:new Date().toISOString(),by:user?.name||'WEBPARK',read:false,priceRequestId:null,referencePrices:{},rfq:e.id};
  db.notifications.push(n);
  email(usersOf('supplier',null,supplier),`[WEBPARK] ${e.id} · ${wfText('Request for quotation','ขอใบเสนอราคา')} ${e.code}`,`${e.name}. ${e.note} ${wfText('Reply by','ตอบกลับภายใน')} ${date(e.due)}.`);
  return {item,n};
}
function rfqCreate(data){
  const e={id:nextRfqCode(),status:'open',winner:null,newPartItem:null,created:timestamp(),by:user?.name||'WEBPARK',history:[],...data,invited:[...data.invited]};
  rfqEvents().push(e);
  for(const supplier of e.invited)rfqInvite(e,supplier);
  e.history.push({action:'RFQ sent to '+e.invited.length+' suppliers',user:e.by,at:timestamp()});
  return e;
}
/* Promote the winner: its offer enters the official price approval, the others get a reply and the round closes. */
function rfqAward(e,supplier,winnerNote,otherNote){
  const items=rfqItems(e),won=items.find(i=>i.supplier===supplier),q=won&&rfqQuoteOf(won);
  if(!won||!q||q.status!=='RFQ Offer'||e.status!=='open')return false;
  e.status='awarded';e.winner=supplier;e.newPartItem=won.id;e.awardedAt=timestamp();e.awardNote=winnerNote;
  won.lifecycle='newpart';
  q.status='ROKI Issue';q.trail.push({action:'Selected as the RFQ winner · '+e.id,user:user.name,at:timestamp(),reason:winnerNote});
  e.history.push({action:'Winner: '+supplierName(supplier),user:user.name,at:timestamp(),reason:winnerNote});
  email(usersOf('supplier',null,supplier),`[WEBPARK] ${e.id} · ${wfText('You have been selected','ผลการคัดเลือก: ได้รับเลือก')} (${e.code})`,`${winnerNote} ${wfText('Your offer now goes through WEBPARK’s official price approval.','ราคาของคุณเข้าสู่ขั้นตอนอนุมัติราคาทางการของ WEBPARK')}`,q.id);
  db.items=db.items.filter(i=>!(i.code===e.code&&itemStage(i)==='sourcing'));   /* the winner's row now stands for the part */
  for(const item of items.filter(i=>i!==won)){
    item.rfqClosed=true;
    const other=rfqQuoteOf(item);if(other&&other.status!=='Approved'){if(!rfqSentOffer(other))other.rfqUnsent=true;other.status='RFQ Closed';other.trail.push({action:'RFQ closed · not selected',user:user.name,at:timestamp(),reason:otherNote})}
    email(usersOf('supplier',null,item.supplier),`[WEBPARK] ${e.id} · ${wfText('Result: not selected this time','ผลการคัดเลือก: ไม่ได้รับเลือกในรอบนี้')} (${e.code})`,otherNote,other?.id);
  }
  audit('RFQ awarded · '+e.id,supplierName(supplier));
  return true;
}
function newPartToMass(itemId){
  const item=db.items.find(i=>i.id===itemId),q=item&&db.quotes.filter(q=>q.item===item.id&&q.status==='Approved').at(-1);
  if(!item||itemStage(item)!=='newpart'||!q)return false;
  delete item.lifecycle;item.massSince=TODAY;item.next=addMonths(q.effective>TODAY?q.effective:TODAY,item.cadence||3);
  const e=rfqEvent(item.rfq);e?.history.push({action:'Moved to Mass Production',user:user.name,at:timestamp()});
  email(usersOf('supplier',null,item.supplier),`[WEBPARK] ${item.code} · Mass Production`,wfText(`The part is now in mass production. Price reviews follow every ${item.cadence||3} months.`,`ชิ้นส่วนเข้าสู่ Mass Production แล้ว ทบทวนราคาทุก ${item.cadence||3} เดือน`),q.id);
  audit('Moved to Mass Production · '+item.code,supplierName(item.supplier));
  return true;
}

/* ---------- views ---------- */
const rfqStatusBadge=e=>e.status==='awarded'?statusPill(wfText('Awarded → New Part','คัดเลือกแล้ว → New Part'),'green'):statusPill(wfText('Collecting offers','กำลังรับราคา'),'blue');
function rfqListView(){
  if(portal!=='roki')return rfqSupplierView();
  const events=rfqEvents().slice().reverse(),open=events.filter(e=>e.status==='open');
  return heading('RFQ',wfText('RFQ · supplier selection','RFQ · คัดเลือก Supplier'),wfText('Ask new or candidate suppliers to quote the same part, compare their offers and select a winner. RFQ prices are kept for comparison only and are never sent to SAP.','ขอราคาชิ้นส่วนเดียวกันจาก Supplier รายใหม่หรือผู้ท้าชิง เปรียบเทียบแล้วคัดเลือกผู้ชนะ ราคา RFQ เก็บไว้เปรียบเทียบเท่านั้น ไม่ส่งเข้า SAP'),user.role==='Issue'?wfLink('rfq-new','Create RFQ','สร้าง RFQ ใหม่',true):'')
  +`<div class="desk-totals"><span><strong>${open.length}</strong>${wfText('rounds collecting offers','รอบที่กำลังรับราคา')}</span><span><strong>${events.filter(e=>e.status==='awarded').length}</strong>${wfText('awarded','คัดเลือกแล้ว')}</span></div>
  <section class="panel"><div class="table-wrap"><table class="data-table" data-rfq-list><thead><tr><th>RFQ</th><th>${wfText('Part','ชิ้นส่วน')}</th><th>${wfText('Part type','ประเภทงาน')}</th><th>${wfText('Offers received','ราคาที่ได้รับ')}</th><th class="num">${wfText('Lowest offer','ราคาต่ำสุด')}</th><th>${wfText('Reply by','ตอบกลับภายใน')}</th><th>${wfText('Status','สถานะ')}</th><th>${wfText('Action','ดำเนินการ')}</th></tr></thead><tbody>${events.map(e=>{const offers=rfqOffers(e);return `<tr data-detail-route="rfq/${e.id}" tabindex="0"><td><a href="#rfq/${e.id}" class="desk-record">${e.id}</a></td><td><strong data-i18n-skip>${esc(e.code)}</strong><small class="desk-secondary">${esc(e.name)}</small></td><td>${partTypeBadge({partType:e.partType})}</td><td>${offers.length} / ${e.invited.length}</td><td class="num">${offers.length?cash(Math.min(...offers.map(s=>s.q.total))):'—'}</td><td>${date(e.due)}</td><td>${rfqStatusBadge(e)}</td><td><a class="button" href="#rfq/${e.id}">${wfText('Compare','เปรียบเทียบ')}</a></td></tr>`}).join('')}</tbody></table></div>${events.length?'':`<div class="empty">${wfText('No RFQ yet.','ยังไม่มีรายการ RFQ')}</div>`}</section>`;
}
/* the Supplier's side: its own invitations and the answers WEBPARK gave */
function rfqSupplierView(){
  const mine=db.items.filter(i=>i.rfq&&i.supplier===user.supplier).slice().reverse();
  return heading('RFQ',wfText('RFQ invitations','RFQ ที่ได้รับเชิญ'),wfText('Quotation requests for new business, and WEBPARK’s answer after selection.','คำขอใบเสนอราคางานใหม่ และผลการคัดเลือกจาก WEBPARK'),'')+
  `<section class="panel"><div class="table-wrap"><table class="data-table" data-rfq-list><thead><tr><th>RFQ</th><th>${wfText('Part','ชิ้นส่วน')}</th><th>${wfText('Reply by','ตอบกลับภายใน')}</th><th>${wfText('Status','สถานะ')}</th><th>${wfText('Message from WEBPARK','ข้อความจาก WEBPARK')}</th><th>${wfText('Action','ดำเนินการ')}</th></tr></thead><tbody>${mine.map(item=>{const e=rfqEvent(item.rfq);if(!e)return '';const st=rfqOfferState(e,item),n=db.notifications.find(n=>n.rfq===e.id&&n.items.includes(item.id)),mail=db.emails.find(m=>m.subject.includes(e.id)&&m.to.includes(user.id)&&e.status==='awarded');
    const issue=user.role==='Issue',open=e.status==='open',view=st.q?`<a class="button" href="#quote/${st.q.id}">${wfText('View offer','ดูราคาที่เสนอ')}</a>`:'—';
    const action=st.key==='toquote'?(!st.q?`<button class="button primary" data-rfq-start="${item.id}" data-notice="${n?.id}" ${issue&&open?'':'disabled'}>${wfText('Quote','เสนอราคา')}</button>`:issue&&open&&canEdit(st.q)?`<button class="button primary" data-edit="${st.q.id}">${wfText('Quote','เสนอราคา')}</button>`:view)
      :st.key==='approval'&&pendingForRole(st.q)?`<a class="button primary" href="#quote/${st.q.id}" data-rfq-review="${st.q.id}">${wfText('Review and approve','ตรวจและอนุมัติ')}</a>`:view;
    return `<tr><td>${e.id}</td><td><strong data-i18n-skip>${esc(e.code)}</strong><small class="desk-secondary">${esc(e.name)}</small></td><td>${date(e.due)}</td><td data-rfq-state="${st.key}">${rfqStatusCell(st)}</td><td data-i18n-skip>${esc(mail?mail.body:e.note)}</td><td>${action}</td></tr>`}).join('')}</tbody></table></div>${mine.length?'':`<div class="empty">${wfText('No RFQ invitation.','ยังไม่มีคำเชิญ RFQ')}</div>`}</section>`;
}
/* the part comes from Parts & assemblies; only what belongs to this round is typed here */
function rfqPartFacts(item){
  if(!item)return `<p class="muted-note">${wfText('Choose a part to see its details.','เลือกชิ้นส่วนเพื่อดูรายละเอียด')}</p>`;
  const t=partTypeOf(item);
  return `<dl class="rfq-facts rfq-part-facts"><div><dt>${wfText('Part name','ชื่อชิ้นส่วน')}</dt><dd data-i18n-skip>${esc(item.name)}</dd></div><div><dt>${wfText('Part type','ประเภทงาน')}</dt><dd>${t?partTypeBadge(item):'—'}</dd></div><div><dt>${wfText('SAP material code','รหัสวัสดุ SAP')}</dt><dd data-i18n-skip>${esc(item.rtp||'—')}</dd></div><div><dt>${wfText('Drawing / revision','แบบ / Revision')}</dt><dd data-i18n-skip>${esc(item.drawing||'—')}</dd></div></dl>${t?'':`<div class="highlight-note">${wfText('This part has no part type. Set it in Parts & assemblies first.','ชิ้นส่วนนี้ยังไม่กำหนดประเภทงาน กรุณากำหนดที่หน้าชิ้นส่วนและชุดประกอบก่อน')}</div>`}`;
}
function rfqInviteList(item){
  const held=item?rfqHolders(item.code):new Set(),list=suppliers.filter(s=>!held.has(s.id));
  return `<legend>${wfText('Invite suppliers *','เชิญ Supplier *')}</legend>${held.size?`<small class="muted-note">${wfText('Suppliers that already supply this part are not listed.','ไม่แสดง Supplier ที่ส่งชิ้นส่วนนี้อยู่แล้ว')}</small>`:''}${list.map(s=>`<label class="sc-pick"><input type="checkbox" data-rfq-invite="${s.id}"> ${esc(s.name)} ${s.candidate?`<span class="badge amber">${wfText('New vendor','รายใหม่')}</span>`:''}</label>`).join('')}`;
}
function rfqNewView(){
  if(portal!=='roki'||user.role!=='Issue')return rfqDenied();
  const field=(id,label,value,attrs='')=>`<div class="field"><label for="${id}">${label}</label><input id="${id}" value="${esc(value)}" ${attrs}></div>`;
  const parts=rfqPickableParts(),option=i=>`<option value="${i.id}">${esc(i.code)} · ${esc(i.name)}</option>`;
  const fresh=parts.filter(i=>itemStage(i)==='sourcing'),supplied=parts.filter(i=>itemStage(i)!=='sourcing');
  const picker=parts.length?`<select id="rfqx-part" data-rfq-part><option value="">${wfText('Choose a part from Parts & assemblies','เลือกชิ้นส่วนจากรายการชิ้นส่วนและชุดประกอบ')}</option>${fresh.length?`<optgroup label="${wfText('No supplier yet','ยังไม่มี Supplier')}">${fresh.map(option).join('')}</optgroup>`:''}${supplied.length?`<optgroup label="${wfText('Already supplied · find another supplier','มี Supplier แล้ว · หาผู้ขายรายอื่น')}">${supplied.map(option).join('')}</optgroup>`:''}</select>`:`<select id="rfqx-part" disabled><option value="">${wfText('No part available','ไม่มีชิ้นส่วนให้เลือก')}</option></select>`;
  return heading('RFQ',wfText('Create RFQ','สร้าง RFQ ใหม่'),wfText('Choose a part from Parts & assemblies and invite 2–5 suppliers. Each receives a blank form for the part type.','เลือกชิ้นส่วนจากรายการชิ้นส่วนและชุดประกอบ แล้วเชิญ Supplier 2–5 ราย แต่ละรายได้รับฟอร์มเปล่าตามประเภทงาน'),wfLink('rfq','Back to RFQ list','กลับรายการ RFQ'))
  +`<section class="panel body-pad" data-rfq-form><div class="field"><label for="rfqx-part">${wfText('Part *','ชิ้นส่วน *')}</label>${picker}<small>${wfText('Add a new part in Parts & assemblies first; leave its supplier empty until the RFQ picks one.','ชิ้นส่วนใหม่ให้เพิ่มที่หน้าชิ้นส่วนและชุดประกอบก่อน โดยเว้นช่อง Supplier ไว้จนกว่า RFQ จะได้ผู้ชนะ')} <a class="link-button" href="#parts">${wfText('Open Parts & assemblies','ไปหน้าชิ้นส่วนและชุดประกอบ')}</a></small></div>
  <div data-rfq-part-facts>${rfqPartFacts(null)}</div>
  <div class="form-grid">${field('rfqx-qty',wfText('Quantity per year *','ปริมาณต่อปี *'),'','type="number" min="1" step="1"')}${field('rfqx-effective',wfText('Price needed from *','ต้องการใช้ราคาตั้งแต่ *'),addMonths(TODAY,2),`type="date" min="${TODAY}"`)}${field('rfqx-due',wfText('Reply deadline *','กำหนดตอบกลับ *'),addDays(TODAY,14),`type="date" min="${TODAY}"`)}</div>
  <div class="field"><label for="rfqx-note">${wfText('Message to suppliers *','ข้อความถึง Supplier *')}</label><textarea id="rfqx-note" maxlength="1000">${esc(wfText('Please quote this new part with a full cost breakdown.','กรุณาเสนอราคาชิ้นงานใหม่นี้ พร้อมแจกแจงต้นทุน'))}</textarea></div>
  <fieldset class="rfq-invite" data-rfq-invites>${rfqInviteList(null)}</fieldset>
  <div class="rfq-form-actions"><a class="button" href="#rfq">${wfText('Cancel','ยกเลิก')}</a><button type="button" class="button primary" data-rfq-create>${wfText('Send RFQ','ส่ง RFQ')}</button></div></section>`;
}
document.addEventListener('change',ev=>{
  if(!ev.target.matches?.('[data-rfq-part]'))return;
  const item=db.items.find(i=>i.id===ev.target.value)||null,qty=document.getElementById('rfqx-qty');
  document.querySelector('[data-rfq-part-facts]').innerHTML=rfqPartFacts(item);
  document.querySelector('[data-rfq-invites]').innerHTML=rfqInviteList(item);
  if(item&&Number(item.qty)>0)qty.value=item.qty;
});
function rfqDetailView(id){
  if(portal!=='roki')return rfqDenied();
  const e=rfqEvent(id);if(!e)return rfqDenied();
  const items=rfqItems(e),states=items.map(i=>({i,s:rfqOfferState(e,i)}));
  const columns=states.filter(x=>['offer','winner','lost'].includes(x.s.key)&&rfqSentOffer(x.s.q)).map(x=>{
    const t=totals(x.s.q.costs),cfg=cfgOf(x.s.q.costs);
    return {supplier:x.i.supplier,name:supplierName(x.i.supplier),color:SC_COLORS[items.indexOf(x.i)%SC_COLORS.length],groups:SC_GROUPS.map(([, , ,match])=>r2(cfg.sections.filter(s=>match(s.key)).reduce((n,s)=>n+(t[s.letter]||0),0))),profit:r2(t.profit+t.spare),total:t.total,q:x.s.q}});
  const shown=columns.slice(0,5),low=shown.length?Math.min(...shown.map(c=>c.total)):null;
  const canAward=user.role==='Issue'&&e.status==='open'&&states.some(x=>x.s.key==='offer');
  const offerRows=states.map(({i,s},index)=>{
    const supplier=suppliers.find(x=>x.id===i.supplier),received=['offer','winner','lost'].includes(s.key)&&rfqSentOffer(s.q);
    return `<tr data-rfq-supplier="${i.supplier}" class="${s.key==='winner'?'rfq-selected-row':''}"><td><div class="rfq-vendor"><span class="rfq-vendor-icon" aria-hidden="true" style="--vendor-color:${SC_COLORS[index%SC_COLORS.length]}">${icon('users')}</span><div><strong>${esc(supplierName(i.supplier))}</strong><div class="rfq-vendor-meta"><span>${esc(supplier?.code||'')}</span>${supplier?.candidate?`<span class="badge amber">${wfText('New vendor','รายใหม่')}</span>`:''}</div></div></div></td><td data-rfq-state="${s.key}">${rfqStatusCell(s)}</td><td class="num rfq-offer-price" data-label="${wfText('Unit price','ราคาต่อชิ้น')}">${received?`<strong>${cash(s.q.total)}</strong><small>${wfText('THB / piece','บาท / ชิ้น')}</small>`:'—'}</td><td class="num rfq-offer-diff" data-label="${wfText('Against lowest','เทียบต่ำสุด')}">${received&&low!=null?(s.q.total===low?`<span class="sc-best">✓ ${wfText('Lowest','ต่ำสุด')}</span>`:`<span class="rfq-above-low">+${cash(r2(s.q.total-low))}</span>`):'—'}</td><td>${received?`<a class="rfq-quote-link" href="#print/${s.q.id}">${icon('file')}<span>${s.q.id}</span>${icon('chevron')}</a>`:'—'}</td></tr>`;
  }).join('');
  const table=shown.length?`<section class="panel"><div class="panel-title"><h2>${wfText('Figures by category (THB per piece)','ตัวเลขแยกหมวด (บาทต่อชิ้น)')}</h2></div><div class="table-wrap"><table class="data-table sc-table" data-no-sort><thead><tr><th>${wfText('Cost category','หมวดต้นทุน')}</th>${shown.map(c=>`<th class="num"><i style="background:${c.color}"></i>${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${[...SC_GROUPS.map(([,en,th],g)=>[wfText(en,th),shown.map(c=>c.groups[g])]),[wfText('Profit & spare part','กำไรและค่าอะไหล่'),shown.map(c=>c.profit)],[wfText('Unit price','ราคาต่อหน่วย'),shown.map(c=>c.total)]].map(([label,values])=>`<tr><th scope="row">${label}</th>${values.map(v=>`<td class="num ${v===Math.min(...values)&&new Set(values).size>1?'sc-low':''}">${cash(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`:'';
  const award=canAward?`<section class="panel body-pad rfq-award" data-rfq-award><h2>${wfText('Select the winner → New Part','คัดเลือกผู้ชนะ → เลื่อนเป็น New Part')}</h2><p class="muted-note">${wfText('The winning offer enters the official approval (WEBPARK Issue → Check → Approve). Every invited supplier receives your reply.','ราคาผู้ชนะจะเข้าสู่การอนุมัติทางการ (WEBPARK Issue → Check → Approve) และ Supplier ทุกรายได้รับข้อความตอบกลับ')}</p><div class="rfq-winners">${states.filter(x=>x.s.key==='offer').map(x=>`<label class="sc-pick"><input type="radio" name="rfq-winner" value="${x.i.supplier}"> ${esc(supplierName(x.i.supplier))} · ฿${cash(x.s.q.total)}</label>`).join('')}</div><div class="form-grid"><div class="field"><label for="rfq-win-note">${wfText('Reply to the winner *','ข้อความถึงผู้ได้รับเลือก *')}</label><textarea id="rfq-win-note" maxlength="1000">${esc(wfText('Thank you. Your offer has been selected for this new part.','ขอบคุณครับ ใบเสนอราคาของท่านได้รับการคัดเลือกสำหรับชิ้นงานใหม่นี้'))}</textarea></div><div class="field"><label for="rfq-lose-note">${wfText('Reply to the others *','ข้อความถึงผู้ที่ไม่ได้รับเลือก *')}</label><textarea id="rfq-lose-note" maxlength="1000">${esc(wfText('Thank you for your offer. We have selected another supplier this time.','ขอบคุณสำหรับใบเสนอราคา รอบนี้บริษัทได้คัดเลือกผู้ขายรายอื่น'))}</textarea></div></div><label class="check"><input type="checkbox" id="rfq-award-confirm"> ${wfText('I confirm this selection and sending the replies.','ยืนยันผลการคัดเลือกและส่งข้อความตอบกลับ')}</label><div class="rfq-form-actions"><button type="button" class="button primary" data-rfq-award-go="${e.id}">${wfText('Select winner and create New Part','ยืนยันผู้ชนะ สร้าง New Part')}</button></div></section>`:'';
  const item=e.newPartItem&&db.items.find(i=>i.id===e.newPartItem);
  const winner=states.find(x=>x.i.supplier===e.winner)?.s.q;
  return `<div class="rfq-detail"><div class="rfq-detail-heading">${heading('RFQ · '+e.id,e.code,e.name,wfLink('rfq','Back to RFQ list','กลับรายการ RFQ'))}</div>`
  +`<section class="panel rfq-overview"><div class="rfq-section-heading"><h2>${icon('file')}${wfText('RFQ details','รายละเอียด RFQ')}</h2>${rfqStatusBadge(e)}</div>
  <dl class="rfq-facts"><div><dt>${wfText('Part type','ประเภทงาน')}</dt><dd>${partTypeBadge({partType:e.partType})}</dd></div><div><dt>${wfText('Quantity / year','ปริมาณ / ปี')}</dt><dd>${Number(e.qty).toLocaleString()}</dd></div><div><dt>${wfText('Drawing','แบบ')}</dt><dd data-i18n-skip>${esc(e.drawing)}</dd></div><div><dt>${wfText('Reply by','ตอบกลับภายใน')}</dt><dd>${date(e.due)}</dd></div></dl>
  ${e.note?`<div class="rfq-request-note"><span>${wfText('Message to suppliers','ข้อความถึง Supplier')}</span><p data-i18n-skip>${esc(e.note)}</p></div>`:''}
  ${item?`<div class="rfq-result"><span class="rfq-result-icon" aria-hidden="true">${icon('check')}</span><div class="rfq-result-copy"><span>${wfText('Winner','ผู้ชนะ')}</span><strong>${esc(supplierName(e.winner))}</strong>${e.awardNote?`<p data-i18n-skip>${esc(e.awardNote)}</p>`:''}</div>${winner?`<div class="rfq-result-price"><span>${wfText('Selected price','ราคาที่ได้รับเลือก')}</span><strong>฿${cash(winner.total)}</strong></div>`:''}<a class="button" href="#new-parts">${wfText('Follow the New Part','ติดตาม New Part')}${icon('arrow')}</a></div>`:''}</section>
  <section class="panel rfq-offers"><div class="panel-title"><h2>${wfText('Suppliers invited','Supplier ที่เชิญ')} <span class="rfq-count">${items.length}</span></h2><span class="rfq-response-count">${wfText('Offers received','ราคาที่ได้รับ')} <strong>${columns.length} / ${items.length}</strong></span></div><div class="table-wrap"><table class="data-table rfq-offer-table" data-no-sort><thead><tr><th>Supplier</th><th>${wfText('Status','สถานะ')}</th><th class="num">${wfText('Unit price','ราคาต่อชิ้น')}</th><th class="num">${wfText('Against lowest','เทียบต่ำสุด')}</th><th>${wfText('Quotation','ใบเสนอราคา')}</th></tr></thead><tbody>${offerRows}</tbody></table></div></section>
  ${shown.length>1?`<section class="panel sc-panel" data-sc-panel><div class="panel-title"><div><h2>${wfText('Offer comparison','กราฟเปรียบเทียบการเสนอราคา')}</h2><small>${wfText('THB per piece, four main categories','บาทต่อชิ้น แยก 4 หมวดหลัก')}</small></div><div class="sc-legend">${shown.map(c=>`<span><i style="background:${c.color}"></i>${esc(c.name)}</span>`).join('')}</div></div>${scChart(shown)}</section>${table}`:`<section class="panel body-pad"><p class="muted-note">${wfText('The comparison chart appears when two offers have arrived.','กราฟเปรียบเทียบจะแสดงเมื่อได้รับราคาอย่างน้อย 2 ราย')}</p></section>`}
  ${award}<section class="panel body-pad rfq-detail-history"><h2>${wfText('History','ประวัติ')}</h2>${e.history.map(h=>`<div class="audit-entry"><strong data-i18n-skip>${esc(h.action)}</strong><small>${esc(h.user)} · ${esc(h.at)}</small>${h.reason?`<p data-i18n-skip>${esc(h.reason)}</p>`:''}</div>`).join('')}</section></div>`;
}
function newPartView(){
  const items=db.items.filter(i=>i.rfq&&(itemStage(i)==='newpart'||i.massSince)&&(portal==='roki'||i.supplier===user.supplier)).slice().reverse();
  return heading('New Part',wfText('New Part · from RFQ to mass production','New Part · จาก RFQ สู่ Mass Production'),wfText('Parts won through an RFQ. Each keeps its RFQ reference; after the official price approval it can start mass production.','ชิ้นงานใหม่ที่ชนะการคัดเลือกจาก RFQ ทุกรายการอ้างอิงกลับ RFQ ได้ เมื่ออนุมัติราคาทางการแล้วจึงเข้าสู่ Mass Production'),'')
  +`<section class="panel"><div class="table-wrap"><table class="data-table" data-newpart-list><thead><tr><th>${wfText('Part','ชิ้นส่วน')}</th><th>Supplier</th><th>${wfText('RFQ reference','อ้างอิง RFQ')}</th><th>${wfText('Offers compared','เปรียบเทียบ')}</th><th class="num">${wfText('Price','ราคา')}</th><th>${wfText('Official approval','การอนุมัติทางการ')}</th><th>${wfText('Action','ดำเนินการ')}</th></tr></thead><tbody>${items.map(item=>{
    const e=rfqEvent(item.rfq),q=db.quotes.filter(q=>q.item===item.id).at(-1),mass=itemStage(item)==='mass',visible=q&&visibleQuotes().includes(q);
    const action=mass?statusPill('Mass Production','gray'):q?.status==='Approved'&&portal==='roki'&&user.role==='Issue'?`<button class="button primary" data-to-mass="${item.id}">${wfText('Start mass production','เข้าสู่ Mass Production')}</button>`:q&&pendingForRole(q)?`<a class="button primary" href="#quote/${q.id}">${wfText('Review','ตรวจสอบ')}</a>`:visible?`<a class="button" href="#quote/${q.id}">${wfText('Details','รายละเอียด')}</a>`:'—';
    return `<tr data-newpart="${item.id}"><td><a class="desk-record" href="#part/${item.id}" data-i18n-skip>${esc(item.code)}</a><span class="desk-secondary">${esc(item.name)}</span>${partTypeBadge(item)}</td><td>${esc(supplierName(item.supplier))}</td><td>${e?(portal==='roki'?`<a class="link-button" href="#rfq/${e.id}">${e.id}</a>`:e.id):'—'}</td><td>${portal==='roki'&&e?rfqOffers(e).length+' / '+e.invited.length:'—'}</td><td class="num">${visible?cash(q.total):'—'}</td><td>${q?statusBadge(q.status):'—'}</td><td>${action}</td></tr>`}).join('')}</tbody></table></div>${items.length?'':`<div class="empty">${wfText('No New Part yet.','ยังไม่มี New Part')}</div>`}</section>`;
}

/* ---------- events ---------- */
document.addEventListener('click',ev=>{
  const b=ev.target.closest('[data-rfq-create],[data-rfq-award-go],[data-to-mass],[data-rfq-start]');if(!b)return;ev.preventDefault();
  if(b.dataset.rfqStart)return newQuote(b.dataset.rfqStart,b.dataset.notice);
  if(portal!=='roki'||user.role!=='Issue')return;
  if(b.dataset.toMass){if(newPartToMass(b.dataset.toMass)&&persistOrWarn()){render();toast(wfText('Moved to Mass Production.','เข้าสู่ Mass Production แล้ว'))}return}
  if(b.dataset.rfqAwardGo){
    const winner=document.querySelector('input[name="rfq-winner"]:checked')?.value,win=document.getElementById('rfq-win-note').value.trim(),lose=document.getElementById('rfq-lose-note').value.trim();
    if(!winner)return toast(wfText('Select the winning supplier.','เลือก Supplier ที่ชนะ'));
    if(!win||!lose)return toast(wfText('Write both replies.','กรอกข้อความตอบกลับให้ครบ'));
    if(!document.getElementById('rfq-award-confirm').checked)return toast(wfText('Tick the confirmation first.','ติ๊กยืนยันก่อน'));
    const e=rfqEvent(b.dataset.rfqAwardGo);
    if(e&&rfqAward(e,winner,win,lose)&&persistOrWarn()){render();toast(wfText('Winner selected. The New Part is waiting for WEBPARK Issue.','เลือกผู้ชนะแล้ว New Part รอ WEBPARK Issue'))}return;
  }
  const v=id=>document.getElementById(id).value.trim(),invited=[...document.querySelectorAll('[data-rfq-invite]:checked')].map(x=>x.dataset.rfqInvite);
  const part=rfqPickableParts().find(i=>i.id===v('rfqx-part'));
  if(!part)return toast(wfText('Choose a part from Parts & assemblies.','เลือกชิ้นส่วนจากรายการชิ้นส่วนและชุดประกอบ'));
  const type=partTypeOf(part);if(!type)return toast(wfText('Set the part type in Parts & assemblies first.','กำหนดประเภทงานของชิ้นส่วนนี้ที่หน้าชิ้นส่วนและชุดประกอบก่อน'));
  const data={part:part.id,code:part.code,name:part.name,partType:type.id,format:type.format,rtp:part.rtp||part.code,drawing:part.drawing||'',children:structuredClone(part.children||[]),qty:Number(v('rfqx-qty')),effective:v('rfqx-effective'),due:v('rfqx-due'),note:v('rfqx-note'),invited};
  if(!(data.qty>0)||!data.effective||!data.due||!data.note)return toast(wfText('Fill in every required field.','กรอกช่องที่มี * ให้ครบ'));
  if(invited.length<2||invited.length>5)return toast(wfText('Invite 2–5 suppliers.','เชิญ Supplier 2–5 ราย'));
  const held=rfqHolders(part.code);if(invited.some(x=>held.has(x)))return toast(wfText('A selected supplier already supplies this part.','Supplier ที่เลือกส่งชิ้นส่วนนี้อยู่แล้ว'));
  const e=rfqCreate(data);if(persistOrWarn()){go('rfq/'+e.id);toast(wfText('RFQ sent to '+invited.length+' suppliers.','ส่ง RFQ ให้ Supplier '+invited.length+' รายแล้ว'))}
});
