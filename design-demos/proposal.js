'use strict';
/* Commercial Proposal for the executive presentation (meeting 3): on-premise development budget, warranty and the
   "Zero Supplier License Fee" position. The page starts with sample figures (marked "sample" on screen and in print) so the
   document can be shown; Sales confirms them and WEBPARK Approve saves the real ones, which removes the mark. Any empty
   figure turns the page back into a draft. Printable as A4. */
const PROPOSAL_SAMPLE={prices:{p1:180000,p2:650000,p3:280000,p4:120000,p5:150000,p6:60000,p7:90000},warrantyMonths:12,maAnnual:180000,payment:{m1:30,m2:60,m3:10},durationWeeks:16};
const PROPOSAL_DEFAULT=()=>({
  title:'Supplier Price Workspace — on-premise',to:'',date:TODAY,validDays:30,
  items:[
    {id:'p1',name:'Analysis and design',nameTh:'วิเคราะห์และออกแบบระบบ',detail:'Cost forms and formulas per part type, approval roles',detailTh:'ฟอร์มต้นทุนและสูตรตามประเภทงาน บทบาทการอนุมัติ',qty:1,price:PROPOSAL_SAMPLE.prices.p1},
    {id:'p2',name:'Supplier and WEBPARK workspaces',nameTh:'พื้นที่ทำงาน Supplier และ WEBPARK',detail:'Quotation entry, 5-step approval, review schedule, price comparison, reports',detailTh:'กรอกใบเสนอราคา อนุมัติ 5 ขั้น กำหนดรอบทบทวน เปรียบเทียบราคา รายงาน',qty:1,price:PROPOSAL_SAMPLE.prices.p2},
    {id:'p3',name:'RFQ, New Part and Mass Production',nameTh:'RFQ, New Part และ Mass Production',detail:'Supplier selection, official approval, price review cycle',detailTh:'คัดเลือก Supplier อนุมัติราคาทางการ ทบทวนราคาตามรอบ',qty:1,price:PROPOSAL_SAMPLE.prices.p3},
    {id:'p4',name:'SAP Master Price export (Template M07)',nameTh:'ส่งออก SAP Master Price (Template M07)',detail:'Approved Mass Production prices as an upload file',detailTh:'ราคา Mass Production ที่อนุมัติแล้วเป็นไฟล์อัปโหลด',qty:1,price:PROPOSAL_SAMPLE.prices.p4},
    {id:'p5',name:'On-premise installation and security',nameTh:'ติดตั้ง On-premise และความปลอดภัย',detail:'Server setup, data isolation between suppliers, backup',detailTh:'ติดตั้งเซิร์ฟเวอร์ แยกข้อมูลระหว่าง Supplier สำรองข้อมูล',qty:1,price:PROPOSAL_SAMPLE.prices.p5},
    {id:'p6',name:'Training and documentation',nameTh:'อบรมและคู่มือ',detail:'Purchasing team, suppliers, administrators',detailTh:'ทีมจัดซื้อ Supplier ผู้ดูแลระบบ',qty:1,price:PROPOSAL_SAMPLE.prices.p6},
    {id:'p7',name:'User acceptance test and go-live support',nameTh:'ทดสอบยอมรับระบบและดูแลช่วงขึ้นระบบจริง',detail:'',detailTh:'',qty:1,price:PROPOSAL_SAMPLE.prices.p7}
  ],
  vatPercent:7,
  warrantyMonths:PROPOSAL_SAMPLE.warrantyMonths,warrantyNote:'',maAnnual:PROPOSAL_SAMPLE.maAnnual,sample:true,
  payment:[{id:'m1',label:'On contract signing',labelTh:'เมื่อลงนามสัญญา',percent:PROPOSAL_SAMPLE.payment.m1},{id:'m2',label:'On user acceptance',labelTh:'เมื่อส่งมอบและตรวจรับ',percent:PROPOSAL_SAMPLE.payment.m2},{id:'m3',label:'After warranty starts',labelTh:'เมื่อเริ่มระยะรับประกัน',percent:PROPOSAL_SAMPLE.payment.m3}],
  durationWeeks:PROPOSAL_SAMPLE.durationWeeks,
  assumptions:['The customer provides the on-premise servers and network access.','SAP upload format follows the customer’s Template M07.','Prices exclude travel outside Bangkok and third-party software.']
});
const proposalState={edit:false};
/* a proposal saved before the sample figures existed: fill only its empty figures, never overwrite a saved one */
function proposalData(){
  if(!db.proposal)return db.proposal=PROPOSAL_DEFAULT();
  const p=db.proposal;
  if(p.sample===undefined){
    let filled=false;const S=PROPOSAL_SAMPLE;
    p.items.forEach(i=>{if(i.price==null&&S.prices[i.id]!=null){i.price=S.prices[i.id];filled=true}});
    p.payment.forEach(m=>{if(m.percent==null&&S.payment[m.id]!=null){m.percent=S.payment[m.id];filled=true}});
    for(const k of ['warrantyMonths','maAnnual','durationWeeks'])if(p[k]==null){p[k]=S[k];filled=true}
    p.sample=filled;
  }
  return p;
}
const propMoney=v=>v==null||v===''?null:Number(v);
const propLine=i=>propMoney(i.price)==null?null:(Number(i.qty)||1)*propMoney(i.price);
function proposalTotals(p){
  const lines=p.items.map(propLine),filled=lines.filter(v=>v!=null),sub=filled.reduce((a,b)=>a+b,0),vat=Math.round(sub*(Number(p.vatPercent)||0))/100;
  return {sub,vat,total:sub+vat,missing:lines.filter(v=>v==null).length,payments:p.payment.reduce((a,m)=>a+(Number(m.percent)||0),0),paymentMissing:p.payment.some(m=>m.percent==null)};
}
const propIncomplete=p=>{const t=proposalTotals(p);return t.missing>0||p.warrantyMonths==null||p.durationWeeks==null||t.paymentMissing};
function proposalView(){
  if(portal!=='roki')return rfqDenied();
  const p=proposalData(),t=proposalTotals(p),edit=proposalState.edit&&user.role==='Approve',draft=propIncomplete(p);
  const txt=(key,value,attrs='')=>edit?`<input data-prop="${key}" value="${esc(value??'')}" ${attrs}>`:esc(value??'')||'—';
  const num=(key,value,attrs='')=>edit?`<input data-prop="${key}" type="number" min="0" step="any" value="${value==null?'':value}" ${attrs}>`:value==null||value===''?`<span class="prop-blank">${wfText('to be set by Sales','รอฝ่ายขายระบุ')}</span>`:esc(value);
  const money=v=>v==null?`<span class="prop-blank">—</span>`:cash(v);
  return `<div class="no-print">${heading(wfText('Executive presentation','พรีเซนต์ผู้บริหาร'),wfText('Commercial Proposal','ใบเสนอโครงการ'),wfText('On-premise development budget, warranty and the Zero Supplier License Fee position.','งบพัฒนา On-premise เงื่อนไขการรับประกัน และจุดยืน Zero Supplier License Fee'),`${user.role==='Approve'?(edit?`<button type="button" class="button primary" data-prop-save>${wfText('Save','บันทึก')}</button><button type="button" class="button" data-prop-cancel>${wfText('Cancel','ยกเลิก')}</button>`:`<button type="button" class="button" data-prop-edit>${wfText('Edit prices and terms','แก้ไขราคาและเงื่อนไข')}</button>`):''}<button type="button" class="button primary" data-action="print">${icon('download')}${wfText('Print / save PDF','พิมพ์ / บันทึก PDF')}</button>`)}${p.sample?`<div class="highlight-note" data-prop-sample>${wfText('Sample figures: prices, warranty, payment terms and timeline are examples for the presentation. Sales confirms them and WEBPARK Approve saves the real figures, which removes this mark.','ตัวเลขตัวอย่าง: ราคา การรับประกัน งวดชำระ และระยะเวลาเป็นตัวอย่างสำหรับการพรีเซนต์ ฝ่ายขายยืนยันแล้ว WEBPARK Approve บันทึกตัวเลขจริง เครื่องหมายนี้จะหายไป')}</div>`:''}${draft?`<div class="highlight-note" data-prop-draft>${wfText('Draft: prices and terms are supplied by Sales. Empty fields are shown as “to be set”. Only WEBPARK Approve can fill them in.','ร่าง: ราคาและเงื่อนไขมาจากฝ่ายขาย ช่องที่ว่างแสดงเป็น "รอฝ่ายขายระบุ" เฉพาะ WEBPARK Approve เป็นผู้กรอก')}</div>`:''}</div>
  <style>@page {size:A4 portrait; margin:12mm}</style>
  <article class="qt-form prop-doc" data-proposal>
    <header class="qt-letterhead">${logo()}<div class="qs-company"><strong>${esc(CompanyBrand.name)}</strong><span>${wfText('Purchasing','ฝ่ายจัดซื้อ')}</span></div><div class="qt-title">${wfText('COMMERCIAL PROPOSAL','ใบเสนอโครงการ')}<small>${edit?txt('date',p.date,'type="date"'):date(p.date)}${draft?` · ${wfText('DRAFT','ร่าง')}`:''}${p.sample?` · <span data-prop-sample-mark>${wfText('SAMPLE FIGURES','ตัวเลขตัวอย่าง')}</span>`:''}</small></div></header>
    <p class="prop-title">${edit?txt('title',p.title):esc(p.title)}</p>
    <p class="muted-note">${wfText('Prepared for','เสนอ')}: ${edit?txt('to',p.to,'placeholder="—"'):esc(p.to||'—')} · ${wfText('Valid for','ราคามีผล')} ${edit?num('validDays',p.validDays):esc(p.validDays)} ${wfText('days','วัน')}</p>
    <section class="prop-license" data-license><strong>Zero Supplier License Fee</strong><p>${wfText('No annual license fee for suppliers, whatever the number of supplier companies or users.','ไม่มีค่าไลเซนส์รายปีสำหรับคู่ค้า (Supplier) ไม่ว่าจะมีกี่บริษัทหรือกี่ผู้ใช้')}</p></section>
    <h2>1. ${wfText('Scope','ขอบเขตงาน')}</h2>
    <ul class="prop-list"><li>${wfText('Supplier quotation entry with a cost form and formula for each part type (injection, rubber, steel, assembly).','Supplier กรอกใบเสนอราคาด้วยฟอร์มและสูตรตามประเภทงาน (ฉีด ยาง เหล็ก ASSY)')}</li><li>${wfText('Five-step price approval: Supplier Issue → Supplier Approve → WEBPARK Issue → Check → Approve, with changed figures in red.','อนุมัติราคา 5 ขั้นตอน และไฮไลต์ตัวเลขที่เปลี่ยนเป็นสีแดง')}</li><li>${wfText('RFQ, New Part and Mass Production, with a supplier comparison chart.','RFQ, New Part และ Mass Production พร้อมกราฟเปรียบเทียบ Supplier')}</li><li>${wfText('Automatic price review requests and SAP Master Price export (Template M07).','ส่งคำขอทบทวนราคาอัตโนมัติ และส่งออก SAP Master Price (Template M07)')}</li></ul>
    <h2>2. ${wfText('Development budget (on-premise)','งบประมาณการพัฒนา (On-premise)')}</h2>
    <div class="table-wrap"><table class="data-table prop-table" data-no-sort><thead><tr><th>#</th><th>${wfText('Item','รายการ')}</th><th class="num">${wfText('Qty','จำนวน')}</th><th class="num">${wfText('Unit price · THB','ราคาต่อหน่วย · บาท')}</th><th class="num">${wfText('Amount · THB','จำนวนเงิน · บาท')}</th></tr></thead><tbody>${p.items.map((i,n)=>`<tr data-prop-item="${i.id}"><td>${n+1}</td><td><strong>${esc(wfText(i.name,i.nameTh))}</strong><small class="desk-secondary">${esc(wfText(i.detail,i.detailTh))}</small></td><td class="num">${edit?`<input data-prop-qty="${i.id}" type="number" min="1" step="1" value="${i.qty??''}" placeholder="1">`:esc(i.qty??1)}</td><td class="num">${edit?`<input data-prop-price="${i.id}" type="number" min="0" step="any" value="${i.price??''}">`:money(propMoney(i.price))}</td><td class="num">${money(propLine(i))}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="4">${wfText('Subtotal','รวมก่อนภาษี')}</td><td class="num">${t.missing===p.items.length?money(null):cash(t.sub)}</td></tr><tr><td colspan="4">VAT ${edit?num('vatPercent',p.vatPercent,'style="width:70px"'):esc(p.vatPercent)}%</td><td class="num">${t.missing===p.items.length?money(null):cash(t.vat)}</td></tr><tr class="prop-grand"><td colspan="4">${wfText('Total','รวมทั้งสิ้น')}${t.missing&&t.missing<p.items.length?` <small>(${wfText(t.missing+' item(s) not priced',t.missing+' รายการยังไม่ระบุราคา')})</small>`:''}</td><td class="num">${t.missing===p.items.length?money(null):cash(t.total)}</td></tr></tfoot></table></div>
    <h2>3. ${wfText('Warranty and support','การรับประกันและบริการหลังการขาย')}</h2>
    <p>${wfText('Defect warranty','รับประกันข้อบกพร่อง')}: <strong>${edit?num('warrantyMonths',p.warrantyMonths):(p.warrantyMonths==null?`<span class="prop-blank">${wfText('to be set by Sales','รอฝ่ายขายระบุ')}</span>`:esc(p.warrantyMonths))} ${wfText('months after acceptance','เดือนหลังตรวจรับ')}</strong></p>
    <p>${wfText('Annual maintenance (MA), optional after the warranty','ค่าบำรุงรักษารายปี (MA) ทางเลือกหลังหมดรับประกัน')}: ${edit?num('maAnnual',p.maAnnual):(p.maAnnual==null?`<span class="prop-blank">${wfText('to be set by Sales','รอฝ่ายขายระบุ')}</span>`:cash(p.maAnnual)+' '+wfText('THB / year','บาท/ปี'))}. ${wfText('MA covers user-management support (password reset, changing supplier users) so purchasing and IT are not burdened.','MA ครอบคลุมการดูแลผู้ใช้ (รีเซ็ตรหัสผ่าน เปลี่ยนผู้ใช้ฝั่ง Supplier) เพื่อไม่ให้เป็นภาระของจัดซื้อและไอที')}</p>
    ${edit?`<div class="field"><label>${wfText('Warranty notes','หมายเหตุการรับประกัน')}</label><textarea data-prop="warrantyNote" maxlength="500">${esc(p.warrantyNote||'')}</textarea></div>`:p.warrantyNote?`<p data-i18n-skip>${esc(p.warrantyNote)}</p>`:''}
    <h2>4. ${wfText('Payment terms','เงื่อนไขการชำระเงิน')}</h2>
    <table class="data-table prop-table" data-no-sort><tbody>${p.payment.map(m=>`<tr><td>${esc(wfText(m.label,m.labelTh))}</td><td class="num">${edit?`<input data-prop-pay="${m.id}" type="number" min="0" max="100" step="any" value="${m.percent??''}">`:m.percent==null?`<span class="prop-blank">${wfText('to be set','รอระบุ')}</span>`:esc(m.percent)+' %'}</td></tr>`).join('')}</tbody></table>
    <p class="muted-note">${t.paymentMissing?'':t.payments===100?'':`<span class="prop-warn" data-pay-warn>${wfText('The instalments add up to '+t.payments+' %, not 100 %.','งวดชำระรวมกันได้ '+t.payments+' % ไม่ครบ 100 %')}</span>`}</p>
    <h2>5. ${wfText('Timeline','ระยะเวลาดำเนินการ')}</h2>
    <p>${wfText('Delivery within','ส่งมอบภายใน')} <strong>${edit?num('durationWeeks',p.durationWeeks):(p.durationWeeks==null?`<span class="prop-blank">${wfText('to be set','รอระบุ')}</span>`:esc(p.durationWeeks))}</strong> ${wfText('weeks from the contract date','สัปดาห์นับจากวันลงนาม')}</p>
    <h2>6. ${wfText('Assumptions','ข้อสมมติ')}</h2>
    <ul class="prop-list">${p.assumptions.map(a=>`<li data-i18n-skip>${esc(a)}</li>`).join('')}</ul>
  </article>`;
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-prop-edit],[data-prop-save],[data-prop-cancel]');if(!b||route()!=='proposal')return;
  if(b.hasAttribute('data-prop-edit')){proposalState.edit=true;return render()}
  if(b.hasAttribute('data-prop-cancel')){proposalState.edit=false;return render()}
  if(user.role!=='Approve')return;
  const p=proposalData(),val=el=>el.value.trim()===''?null:Number(el.value);
  document.querySelectorAll('[data-prop]').forEach(el=>{const k=el.dataset.prop;p[k]=el.type==='number'?val(el):el.value.trim()});
  document.querySelectorAll('[data-prop-qty]').forEach(el=>{p.items.find(i=>i.id===el.dataset.propQty).qty=val(el)});
  document.querySelectorAll('[data-prop-price]').forEach(el=>{p.items.find(i=>i.id===el.dataset.propPrice).price=val(el)});
  document.querySelectorAll('[data-prop-pay]').forEach(el=>{p.payment.find(m=>m.id===el.dataset.propPay).percent=val(el)});
  if(p.items.some(i=>i.price!=null&&i.price<0)||p.payment.some(m=>m.percent!=null&&(m.percent<0||m.percent>100)))return toast(wfText('Check the prices and percentages.','ตรวจสอบราคาและเปอร์เซ็นต์'));
  p.sample=false;proposalState.edit=false;audit('Commercial proposal updated');if(persistOrWarn()){render();toast(wfText('Saved.','บันทึกแล้ว'))}
});
