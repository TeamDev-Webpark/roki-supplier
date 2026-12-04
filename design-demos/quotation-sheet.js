'use strict';
/* Printable quotation sheet, laid out like the customer's QT workbook (docs/sample -QT.xls):
   letterhead → supplier / part header → cost columns A–E (original beside revised) → (A+…+E), profit, spare, total
   → remark and beginning date → Supplier and WEBPARK signature boxes.
   Everything that the formula library lets WEBPARK configure still comes from the template: title, header fields,
   section titles, printed columns, blank rows, signature boxes, notes and form code.
   Shared by the quotation page, blank-form preview, reference-quotation dialog and formula-library live preview.
   This module owns formColumn / printView; workspace startup waits for all page modules. */

const qsLetterless=s=>sectionHeading(s).replace(/\s*\(\s*[A-Z]\s*\)\s*$/,'');
const qsIsNumber=(s,key)=>key==='amount'||s.fields.find(f=>f[0]===key)?.[2]==='number';
function qsColumnWidth(columns,key,index,result){
  const weight=(k,i)=>i===result?1.1:['name','partNo','code','machine'].includes(k)?1.65:1;
  return weight(key,index)*100/columns.reduce((sum,[k],i)=>sum+weight(k,i),0);
}
const qsMoney=(v,blank)=>blank||v==null||!Number.isFinite(Number(v))?'—':cash(v);
function qsBlank(costs){return totals(costs).total===0}

/* ---------- what changed against a reference quotation ---------- */
/* a category's earlier total, found by what it is (key): a category that did not exist then counts as 0 */
const qsWas=(totalsThen,key)=>totalsThen?.sections[key]?.value??0;
const qsKeyOf=r=>['partNo','code','name'].map(k=>String(r?.[k]??'').trim()).find(Boolean)||'';
const qsSame=(a,b)=>{const empty=v=>v==null||v==='';if(empty(a)||empty(b))return empty(a)&&empty(b);return typeof a==='number'||typeof b==='number'?Math.abs(Number(a)-Number(b))<1e-9:String(a).trim()===String(b).trim()};
const qsShow=v=>v==null||v===''?'—':typeof v==='number'?v.toLocaleString('en-US',{maximumFractionDigits:6}):String(plain(v));
/* Pairs every line of the checked quotation with the same line (part no. / code / name, else position) of the reference. */
function qsPairRows(rows,refRows){
  const free=new Set((refRows||[]).map((_,i)=>i)),pairs=rows.map(()=>null);
  rows.forEach((r,i)=>{const k=qsKeyOf(r);if(!k)return;const at=[...free].find(j=>qsKeyOf(refRows[j])===k);if(at!==undefined){pairs[i]=refRows[at];free.delete(at)}});
  rows.forEach((r,i)=>{if(!pairs[i]&&free.has(i)){pairs[i]=refRows[i];free.delete(i)}});
  return {pairs,removed:[...free].map(j=>refRows[j])};
}
/* Every changed figure, in reading order — drives the red marks and the change list. */
function qsDiff(ref,costs){
  const cfg=cfgOf(costs),refCfg=cfgOf(ref),t=totals(costs,cfg),tr=totals(ref,refCfg),list=[];
  const add=(section,line,field,from,to)=>list.push({section,line,field,from,to});
  for(const s of cfg.sections){
    const rs=refCfg.sections.find(x=>x.key===s.key),{pairs,removed}=qsPairRows(costs[s.key]||[],ref[s.key]||[]),where=s.letter+' · '+qsLetterless(s);
    (costs[s.key]||[]).forEach((r,i)=>{
      const old=pairs[i],line=qsKeyOf(r)||'#'+(i+1);
      if(!old){add(where,line,wfText('New line','รายการใหม่'),null,rowAmount(cfg,s,r));return}
      for(const f of s.fields){if(!(f[0] in old)&&(r[f[0]]==null||r[f[0]]===0||r[f[0]]===''))continue;if(!qsSame(old[f[0]],r[f[0]]))add(where,line,f[1],old[f[0]],r[f[0]])}
      const a=rs?rowAmount(refCfg,rs,old):null,b=rowAmount(cfg,s,r);if(a!=null&&Math.abs(a-b)>=0.005)add(where,line,wfText('Amount','จำนวนเงิน'),a,b);
    });
    for(const old of removed)add(where,qsKeyOf(old)||'—',wfText('Removed line','ตัดรายการออก'),rs?rowAmount(refCfg,rs,old):null,null);
    for(const a of s.adj||[])if(!qsSame(ref[a.key]??0,costs[a.key]??0))add(where,a.label,'%',ref[a.key]??0,costs[a.key]??0);
    if(Math.abs(qsWas(tr,s.key)-(t[s.letter]??0))>=0.005)add(where,wfText('Section total','รวมหมวด'),s.letter,qsWas(tr,s.key),t[s.letter]??0);
  }
  const money=(label,from,to)=>{if(Math.abs((from||0)-(to||0))>=0.005)add(wfText('Summary','สรุปราคา'),label,'THB',from||0,to||0)};
  if(!qsSame(ref.profit,costs.profit))add(wfText('Summary','สรุปราคา'),wfText('Profit & admin cost','กำไรและค่าบริหาร'),'%',ref.profit,costs.profit);
  money('(A…)',tr.subtotal,t.subtotal);money(wfText('Profit & admin cost','กำไรและค่าบริหาร'),tr.profit,t.profit);money(wfText('Spare part cost','ค่าอะไหล่'),tr.spare,t.spare);money(wfText('Unit price','ราคาต่อหน่วย'),tr.total,t.total);
  return list;
}

function formColumn(title,costs,meta,item,q,cfgOverride,ref){
  const cfg=cfgOverride||cfgOf(costs),t=totals(costs,cfg),secs=cfg.sections,tpl=templateOf(cfg,costs.format),empty=t.total===0;
  /* red marks: only on the quotation being checked (ref = the quotation it is compared with) */
  const refCfg=ref?cfgOf(ref):null,tr=ref?totals(ref,refCfg):null,compare=!!ref&&!empty;
  const mark=(changed,was)=>changed?` qs-changed" title="${esc(wfText('Was','เดิม')+' '+qsShow(was))}`:'';
  const diffNum=(a,b)=>compare&&Math.abs((a||0)-(b||0))>=0.005;
  const value=(s,r,key,isResult,old)=>{
    const isNew=compare&&!old;
    if(isResult){const a=rowAmount(cfg,s,r),rs=refCfg?.sections.find(x=>x.key===s.key),was=old&&rs?rowAmount(refCfg,rs,old):null;return `<td class="num qs-amount${mark(isNew||(old&&was!=null&&diffNum(was,a)),was)}">${empty&&!a?'—':qsMoney(a)}</td>`}
    const f=s.fields.find(x=>x[0]===key);if(!f)return '<td></td>';
    const changed=isNew||(compare&&old&&!((!(key in old))&&(r[key]==null||r[key]===0||r[key]===''))&&!qsSame(old[key],r[key]));
    if(f[2]==='number')return `<td class="num${mark(changed,old?.[key])}">${r[key]==null||r[key]===''?'':Number(r[key]).toLocaleString('en-US',{maximumFractionDigits:6})}</td>`;
    return `<td class="${mark(changed,old?.[key]).trim()}">${esc(plain(r[key]))}</td>`;
  };
  const section=s=>{
    const rows=costs[s.key]||[],x=t.sections[s.key],cols=s.printCols?.length?sectionPrintCols(s):[...s.fields.map(f=>[f[0],f[1]]),['amount','Amount']],blank=Math.max(0,(tpl.blankRows||0)-rows.length),paired=compare?qsPairRows(rows,ref[s.key]||[]):{pairs:[],removed:[]};
    const resultIndex=cols.findLastIndex(([key])=>key==='amount');
    const adj=(s.adj||[]).filter(a=>costs[a.key]||(compare&&ref[a.key])).map(a=>`<tr class="qs-adj${compare&&!qsSame(ref[a.key]??0,costs[a.key]??0)?' qs-changed-row':''}"><td colspan="${cols.length-1}">${esc(a.label)} ${costs[a.key]}%${a.choices?` × ${adjChoice(costs,a).of==='self'?s.letter:(secs.find(y=>y.key===adjChoice(costs,a).of)||s).letter}`:''}</td><td class="num">${qsMoney(x.adjustments[a.key],empty)}</td></tr>`).join('');
    return `<section class="qs-sec" data-qs-section="${esc(s.letter)}"><header class="qs-sec-head"><span class="qs-letter">${esc(s.letter)}</span><strong>${esc(qsLetterless(s))}</strong><span class="qs-sec-total${mark(diffNum(tr?qsWas(tr,s.key):undefined,t[s.letter]),tr?qsWas(tr,s.key):undefined)}">${qsMoney(t[s.letter],empty)}</span></header>
      <table class="qt-table qs-table"><colgroup>${cols.map(([key],index)=>`<col style="width:${qsColumnWidth(cols,key,index,resultIndex)}%">`).join('')}</colgroup><thead><tr>${cols.map(c=>`<th class="${qsIsNumber(s,c[0])?'num':''}">${esc(c[1])}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r,ri)=>`<tr>${cols.map((c,i)=>value(s,r,c[0],i===resultIndex,paired.pairs[ri])).join('')}</tr>`).join('')}${paired.removed.map(r=>`<tr class="qs-removed"><td colspan="${cols.length}">${wfText('Removed','ตัดออก')}: ${esc(qsKeyOf(r)||'—')}</td></tr>`).join('')}${!rows.length&&!blank?`<tr><td colspan="${cols.length}" class="blank">${wfText('No lines','ไม่มีรายการ')}</td></tr>`:''}${Array.from({length:blank},()=>`<tr class="qt-blank-row">${cols.map(()=>'<td>&nbsp;</td>').join('')}</tr>`).join('')}${adj}</tbody>
      <tfoot><tr class="qt-total"><td colspan="${cols.length-1}">${wfText('Total','รวม')} ${esc(s.letter)}</td><td class="num${mark(diffNum(tr?qsWas(tr,s.key):undefined,t[s.letter]),tr?qsWas(tr,s.key):undefined)}">${qsMoney(t[s.letter],empty)}</td></tr></tfoot></table></section>`;
  };
  const head=tpl.header.filter(h=>h.show||(h.key==='supplierRef'&&meta.supplierRef)).map(h=>`<div><dt>${esc(h.key==='qty'&&meta.qtyPeriod?qtyLabelOf(meta.qtyPeriod,item.format):h.label)}</dt><dd>${esc(printHeaderValue(h.key,meta,item))}</dd></div>`).join('');
  const letters=secs.map(s=>s.letter).join('+');
  return `<div class="qt-col"><div class="qt-col-title">${esc(title)}</div><dl class="qt-head">${head}</dl>${secs.map(section).join('')}
    <table class="qt-table qt-sum"><colgroup><col style="width:64%"><col style="width:12%"><col style="width:24%"></colgroup><tbody>
      <tr><td>(${letters})</td><td class="qs-code">${esc(secs.at(-1)?.letter||'')}</td><td class="num${mark(diffNum(tr?.subtotal,t.subtotal),tr?.subtotal)}">${qsMoney(t.subtotal,empty)}</td></tr>
      <tr><td>${wfText('Profit & admin cost','กำไรและค่าบริหาร')} · ${costs.profit}% ${wfText('of','ของ')} ${esc(profitBase(costs,cfg).short)}</td><td class="qs-code">F</td><td class="num${mark(diffNum(tr?.profit,t.profit),tr?.profit)}">${qsMoney(t.profit,empty)}</td></tr>
      ${costs.spare?`<tr><td>${wfText('Spare part cost','ค่าอะไหล่ (Spare part)')} · ${costs.spare}% ${wfText('of','ของ')} ${esc(spareBase(costs,cfg).short)}</td><td class="qs-code"></td><td class="num${mark(diffNum(tr?.spare,t.spare),tr?.spare)}">${qsMoney(t.spare,empty)}</td></tr>`:''}
      <tr class="qt-grand"><td>${wfText('Unit price','ราคาต่อหน่วย')} · THB / pc</td><td class="qs-code">${esc(secs.at(-1)?.letter||'')}+F</td><td class="num${mark(diffNum(tr?.total,t.total),tr?.total)}">${qsMoney(t.total,empty)}</td></tr>
    </tbody></table>
    <div class="qt-remark"><b>${wfText('Reason','เหตุผลการปรับราคา')}:</b> ${quoteReasonChecks(meta)}${meta.remark?`<span class="qs-reason-detail" data-i18n-skip>${esc(meta.remark)}</span>`:''}<div class="qt-begin">${wfText('Beginning','เริ่มใช้')}: <b>${meta.effective?date(meta.effective):'____/____/______'}</b>${meta.ending&&!tpl.header.some(h=>h.key==='ending'&&h.show)?` · ${wfText('Ending','สิ้นสุด')}: <b>${date(meta.ending)}</b>`:''}</div></div></div>`;
}

/* The comparison a reader looks for first: original vs revised per cost category, and the change. */
function qsSummary(q,b,blank){
  const cfg=cfgOf(q.costs),tq=totals(q.costs),tb=b?totals(b.costs,cfgOf(b.costs)):null;
  const row=(label,key,cur,old,strong)=>{const d=old==null||blank?null:cur-old;return `<tr class="${strong?'qs-strong':''}"><td><span class="qs-key">${esc(key)}</span>${esc(label)}</td>${b?`<td class="num">${qsMoney(old)}</td>`:''}<td class="num${b&&d&&Math.abs(d)>=0.005?' qs-changed':''}">${qsMoney(cur,blank)}</td>${b?`<td class="num qs-delta ${d>0?'up':d<0?'down':''}">${d==null?'—':(d>0?'+':'')+cash(d)}</td>`:`<td class="num">${blank||!tq.total?'—':(cur/tq.total*100).toFixed(1)+'%'}</td>`}</tr>`};
  const rows=cfg.sections.map(s=>row(qsLetterless(s),s.letter,tq[s.letter],tb?qsWas(tb,s.key):null)).join('')
    +row(wfText('Profit & admin cost','กำไรและค่าบริหาร'),'F',tq.profit,tb?.profit)
    +(q.costs.spare||b?.costs.spare?row(wfText('Spare part cost','ค่าอะไหล่'),'',tq.spare,tb?.spare):'')
    +row(wfText('Unit price','ราคาต่อหน่วย'),'',tq.total,tb?.total,true);
  const diff=b&&!blank?tq.total-tb.total:null;
  const kpi=b?`<div class="qs-kpi"><div><small>${wfText('Original price','ราคาเดิม')} · Rev. ${esc(b.revision)}</small><strong>฿${cash(tb.total)}</strong></div><span class="qs-arrow">→</span><div class="qs-kpi-main"><small>${wfText('Proposed price','ราคาที่เสนอ')}</small><strong>${blank?'—':'฿'+cash(tq.total)}</strong></div><div class="qs-kpi-change ${diff>0?'up':diff<0?'down':''}"><small>${wfText('Change','เปลี่ยนแปลง')}</small><strong>${diff==null?'—':(diff>0?'+':'')+cash(diff)}</strong><span>${diff==null?'':signedPct(tq.total,tb.total)}</span></div></div>`
    :`<div class="qs-kpi"><div class="qs-kpi-main"><small>${wfText('Unit price','ราคาต่อหน่วย')} · THB / pc</small><strong>${blank?'—':'฿'+cash(tq.total)}</strong></div><div><small>${wfText('Previous approved price','ราคาอนุมัติครั้งก่อน')}</small><strong>${q.previous==null?wfText('First quotation','เสนอราคาครั้งแรก'):'฿'+cash(q.previous)}</strong></div></div>`;
  return `<section class="qs-summary">${kpi}<table class="qt-table qs-sum-table"><thead><tr><th>${wfText('Cost category','หมวดต้นทุน')}</th>${b?`<th class="num">${wfText('Original','เดิม')}</th>`:''}<th class="num">${b?wfText('Revised','ที่เสนอ'):wfText('THB / pc','บาท / ชิ้น')}</th><th class="num">${b?wfText('Change','เปลี่ยนแปลง'):wfText('Share','สัดส่วน')}</th></tr></thead><tbody>${rows}</tbody></table></section>`;
}

function printView(id){
  const q=visibleQuotes().find(q=>q.id===id)||previewQuote(id);
  if(!q)return `<div class="empty">${wfText('Quotation unavailable for this account.','บัญชีนี้ไม่มีสิทธิ์ดูใบเสนอราคานี้')} <a href="#quotes" class="link-button">${wfText('Return to quotations','กลับรายการใบเสนอราคา')}</a></div>`;
  qsScheduleFit();
  const orientation='portrait'; /* every customer form (PART STEEL, QT-COMPONENT, QT-ASSY) is A4 portrait */
  const item=quotationIdentity(q),sup=suppliers.find(s=>s.id===q.supplier),b=q.baseline,sig=signatures(q),tpl=templateOf(cfgOf(q.costs),q.costs.format),blank=!!q.preview||qsBlank(q.costs);
  const signed=(document,template,version)=>{
    const evidence=version==='current'?sig:signatures(document);
    const box=(def,webpark)=>{
      const entry=evidence[def.stage];
      const pending=version==='current'&&def.stage&&!['Approved','Rejected','Reverted'].includes(q.status);
      return `<div class="qt-sign"><small>${esc(def.label)}</small><div class="qt-signed ${entry&&webpark?'esign':entry?'':'pending'}">${entry?`${esc(entry.user)}<em>${esc(entry.at)}</em><span class="qs-confirmation-method">${webpark?wfText('e-signed','ลงนามอิเล็กทรอนิกส์'):wfText('confirmed in system','ยืนยันในระบบ')}</span>`:pending?wfText('Pending','รอดำเนินการ'):'—'}</div></div>`;
    };
    return `<div class="qs-sign-document" data-signature-version="${version}"><div class="qs-sign-caption">${wfText('Approval record','บันทึกการลงนาม')} · ${esc(document.id||document.quote||'—')}</div><div class="qt-signs"><div><h3>Supplier</h3><div class="qt-sign-row">${template.sign.supplier.map(d=>box(d,false)).join('')}</div></div><div><h3>WEBPARK</h3><div class="qt-sign-row">${template.sign.roki.map(d=>box(d,true)).join('')}</div></div></div></div>`;
  };
  const back=q.preview?`<a href="#request-detail/${q.preview.nid}/${q.item}" class="button">${wfText('Back to request','กลับหน้าคำขอ')}</a>`:`<a href="#quote/${q.id}" class="button">${wfText('Back to quotation','กลับใบเสนอราคา')}</a>`;
  const note=q.preview?`<div class="highlight-note blue">${wfText('Preview of the blank quotation sheet issued by WEBPARK. Amounts, the revision reason and signatures are filled in as the Supplier and WEBPARK complete each step.','พรีวิวใบเสนอราคาที่ WEBPARK ส่งให้ ยังไม่มีข้อมูล ตัวเลข เหตุผล และลายเซ็นจะเติมเมื่อ Supplier และ WEBPARK ดำเนินการแต่ละขั้น')}</div>`
    :q.status!=='Approved'?`<div class="highlight-note">${wfText('Status','สถานะ')}: ${esc(wfQuoteLabel(q.status,stageLabels[q.status]?.[0]||q.status))}. ${wfText('Signature boxes fill in as each step is completed.','ช่องลายเซ็นจะเติมเมื่อแต่ละขั้นดำเนินการเสร็จ')}</div>`:'';
  const metaOf=x=>({date:x.quoteDate||x.date,drawing:x.drawing,qty:x.quantity,remark:x.remark,reasonType:x.reasonType,effective:x.effective,ending:x.ending,qtyPeriod:x.qtyPeriod,supplierRef:x.supplierRef});
  const baselineTemplate=b?templateOf(cfgOf(b.costs),b.costs.format):null;
  const facts=[[wfText('Supplier code','รหัสซัพพลายเออร์'),sup.code],[wfText('Supplier','ซัพพลายเออร์'),sup.name],[wfText('Part no.','เลขชิ้นส่วน'),item.code],[wfText('Part name','ชื่อชิ้นส่วน'),item.name],[wfText('Form','ประเภทฟอร์ม'),typeof quotationFormLabel==='function'?quotationFormLabel(q.costs.format):q.costs.format],[wfText('Part type','ประเภทงาน'),partTypeName(partTypeOf(itemOf(q)))],[wfText('Formula','สูตรคำนวณ'),formulaLabel(q.costs.fv)],[wfText('Beginning','เริ่มใช้'),q.effective?date(q.effective):'—'],[wfText('Ending','สิ้นสุด'),q.ending?date(q.ending):'—']];
  return `<div class="no-print">${heading(q.preview?wfText('Quotation form preview','พรีวิวใบเสนอราคา'):wfText('Quotation form','ใบเสนอราคา')+' · '+q.id,item.name,wfText('Printable layout of the quotation sheet. Use Print / save PDF to file or share it.','รูปแบบเอกสารสำหรับพิมพ์ กดพิมพ์ / บันทึก PDF เพื่อเก็บหรือส่งต่อ'),`${back}${q.preview?'':`<a class="button" href="#compare/${q.id}">${wfText('Compare rounds','เปรียบเทียบรอบ')}</a>`}<button type="button" class="button primary" data-action="print">${icon('download')}${wfText('Print / save PDF','พิมพ์ / บันทึก PDF')}</button>`)}${note}${qsSummary(q,b,blank)}<p class="qs-fit-note" data-qs-fit></p></div>
  <style id="qs-page-style">@page {size:A4 ${orientation}; margin:0}</style>
  <article class="qt-form qs qs-paper qs-a4-${orientation} ${b?'qs-compare':''}" data-quotation-sheet="${esc(q.id)}"><div class="qs-page">
    <header class="qt-letterhead">${logo()}<div class="qs-company"><strong>${esc(CompanyBrand.name)}</strong><span>${wfText('Purchasing','ฝ่ายจัดซื้อ')}</span></div>
      <div class="qt-title">${esc(tpl.title)}<small>${esc(q.id)}${q.revision?' · Rev. '+esc(q.revision):''}</small><span class="qs-status">${q.preview?`<span class="badge gray">${wfText('Blank form','ฟอร์มเปล่า')}</span>`:statusBadge(q.status)}</span></div></header>
    <dl class="qs-facts">${facts.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v||'—')}</dd></div>`).join('')}</dl>
    ${b&&(b.quantity==null||!b.drawing)?`<p class="muted-note">${wfText('Some original header data was not recorded; unknown values are shown as —.','ข้อมูลหัวใบต้นฉบับบางส่วนไม่ได้บันทึกไว้ จะแสดง — แทนค่าที่ไม่ทราบ')}</p>`:''}
    <div class="qt-cols ${b?'two':''}">${b?formColumn(costTitleOf(baselineTemplate,b.revision),b.costs,metaOf({...b,quoteDate:b.date}),b.itemSnapshot||item,q):''}${formColumn(costTitleOf(tpl,q.revision),q.costs,metaOf(q),item,q,null,b?.costs)}</div>
    ${b&&!blank?`<p class="qs-legend"><span class="qs-changed">${wfText('Red','สีแดง')}</span> = ${wfText('changed from the original / previous round (hover to see the earlier figure)','ตัวเลขที่เปลี่ยนจากต้นฉบับ / รอบก่อน (ชี้เมาส์เพื่อดูค่าเดิม)')}</p>`:''}
    <footer class="qs-signatures ${b?'qs-two':''}">${b?signed(b,baselineTemplate,'original'):''}${signed(q,tpl,'current')}</footer>
    ${tpl.notes.length?`<div class="qt-notes">${tpl.notes.map(n=>`<p>${esc(n)}</p>`).join('')}</div>`:''}
    <p class="qt-foot">${(q.terms?termsLines(q.terms):[wfText('This unit price excludes VAT','ราคาต่อหน่วยนี้ไม่รวมภาษีมูลค่าเพิ่ม')]).map(esc).join(' · ')} · ${wfText('Approval records from the demo system','สร้างโดยระบบราคาซัพพลายเออร์ WEBPARK · ลายเซ็นอิเล็กทรอนิกส์เป็นการจำลอง')}${tpl.formCode?` · <span class="qt-formcode">${esc(tpl.formCode)}</span>`:''}</p>
  </div></article>`;
}

/* ---------- fit the sheet to one A4 page ----------
   The customer's forms are one A4 page per part (A4 portrait for every format, ASSY included). The paper is laid out at print size,
   measured, and zoomed down until it fits; the width is widened by the same factor so long lines wrap less. Below
   QS_MIN_ZOOM the text would be unreadable, so the sheet keeps that size and continues on a second page instead. */
const QS_MIN_ZOOM=0.55;
function qsFitPaper(){
  const paper=document.querySelector('.qs-paper'),page=paper?.querySelector('.qs-page');if(!page)return;
  const land=paper.classList.contains('qs-a4-landscape'),mm=v=>v*96/25.4,room=mm(land?196:283)-mm(1);
  const set=z=>{paper.style.setProperty('--qs-zoom',z);return page.getBoundingClientRect().height};
  paper.classList.remove('qs-multi');
  /* the largest zoom that still fits: a wider page wraps less, so height does not shrink in step with the zoom */
  let z=1,h=set(1);
  if(h>room){
    let lo=QS_MIN_ZOOM,hi=1;
    if(set(lo)>room)z=lo;
    else{for(let i=0;i<9;i++){const mid=(lo+hi)/2;if(set(mid)<=room)lo=mid;else hi=mid}z=Math.floor(lo*1000)/1000}
    h=set(z);
  }
  const multi=h>room;
  paper.classList.toggle('qs-multi',multi);
  const style=document.getElementById('qs-page-style');
  if(style)style.textContent=`@page {size:A4 ${land?'landscape':'portrait'}; margin:${multi?'7mm':'0'}}`;
  const note=document.querySelector('[data-qs-fit]');
  if(note){note.classList.toggle('multi',multi);note.innerHTML=`${icon('file')}<span>A4 ${land?wfText('landscape','แนวนอน'):wfText('portrait','แนวตั้ง')} · ${multi?`<b>${wfText('continues on another page','ข้อมูลเกิน 1 หน้า พิมพ์ต่อหน้าถัดไป')}</b> (${Math.round(z*100)}%)`:z<1?`<b>${wfText('scaled to '+Math.round(z*100)+'% to fit one page','ย่อเหลือ '+Math.round(z*100)+'% ให้พอดี 1 หน้า')}</b>`:`<b>${wfText('fits one page','พอดี 1 หน้า')}</b>`}</span>`}
}
const qsScheduleFit=()=>requestAnimationFrame(()=>{qsFitPaper();document.fonts?.ready.then(qsFitPaper)});
window.addEventListener('beforeprint',qsFitPaper);
window.addEventListener('resize',()=>{if(document.querySelector('.qs-paper'))qsScheduleFit()});

/* ---------- compare any two quotations of the same part (route #compare/<checked>/<reference>) ---------- */
const qsRoundDate=q=>q.effective||q.quoteDate||'';
function qsRounds(q){
  return visibleQuotes().filter(x=>x.item===q.item).slice().sort((a,b)=>qsRoundDate(a).localeCompare(qsRoundDate(b))||(a.quoteDate||'').localeCompare(b.quoteDate||'')||a.id.localeCompare(b.id,undefined,{numeric:true}));
}
function compareView(){
  const [,checkedId,refId]=route().split('/');let checked=visibleQuotes().find(q=>q.id===checkedId);
  if(!checked)return `<div class="empty">${wfText('Choose a quotation to compare from its page.','เปิดใบเสนอราคาที่ต้องการแล้วกดเปรียบเทียบ')} <a href="#quotes" class="link-button">${wfText('Quotations','ใบเสนอราคา')}</a></div>`;
  const rounds=qsRounds(checked);
  /* opened from the oldest round: look forward instead, so the reference is always the older document */
  if(!refId&&rounds.length>1&&rounds[0].id===checked.id)checked=rounds[1];
  const at=rounds.findIndex(q=>q.id===checked.id),earlier=rounds.slice(0,at).filter(q=>q.status==='Approved').reverse();
  const reference=rounds.find(q=>q.id===refId&&q.id!==checked.id)||earlier[0]||rounds.filter(q=>q.id!==checked.id).at(-1)||null;
  const item=quotationIdentity(checked);
  const label=q=>`${q.id} · ${date(qsRoundDate(q))}`;
  const select=(id,value,exclude)=>`<select id="${id}" data-compare-select>${rounds.filter(q=>q.id!==exclude).map(q=>`<option value="${q.id}" ${q.id===value?'selected':''}>${esc(label(q))}</option>`).join('')}</select>`;
  const head=heading(wfText('Quotation comparison','เปรียบเทียบใบเสนอราคา'),item.code,item.name+' · '+supplierName(checked.supplier),`<a href="#quote/${checked.id}" class="button">${wfText('Back to quotation','กลับใบเสนอราคา')}</a>${reference?`<button type="button" class="button primary" data-action="print">${icon('download')}${wfText('Print / save PDF','พิมพ์ / บันทึก PDF')}</button>`:''}`);
  if(!reference)return `<div class="qs-compare-heading">${head}</div>`+`<div class="empty">${wfText('This part has only one quotation, so there is nothing to compare yet.','ชิ้นส่วนนี้มีใบเสนอราคาใบเดียว ยังไม่มีใบให้เปรียบเทียบ')}</div>`;
  const quick=earlier.slice(0,3).map((q,i)=>`<a class="chip ${q.id===reference.id?'active':''}" href="#compare/${checked.id}/${q.id}">${i===0?wfText('Previous round','รอบก่อนหน้า'):wfText((i+1)+' rounds ago',(i+1)+' รอบก่อน')}</a>`).join('');
  const changes=qsDiff(reference.costs,checked.costs),meta=q=>({date:q.quoteDate,drawing:q.drawing,qty:q.quantity,remark:q.remark,effective:q.effective,ending:q.ending,qtyPeriod:q.qtyPeriod,supplierRef:q.supplierRef});
  const column=(q,title,ref)=>formColumn(title+' · '+q.id,q.costs,meta(q),quotationIdentity(q),q,null,ref);
  const diff=checked.total-reference.total;
  const direction=Math.abs(diff)<0.005?'same':diff>0?'up':'down';
  const card=(q,id,title,current)=>`<div class="qs-round ${current?'qs-round-current':''}">
    <div class="qs-round-heading"><label for="${id}">${icon('file')}<span>${title}</span></label>${statusBadge(q.status)}</div>
    ${select(id,q.id,current?reference.id:checked.id)}
    <div class="qs-round-price"><strong>฿${cash(q.total)}</strong><span>${wfText('Unit price · THB','ราคาต่อหน่วย · บาท')}</span></div>
  </div>`;
  return `<div class="no-print"><div class="qs-compare-heading">${head}</div><section class="panel qs-picker" aria-label="${wfText('Quotation comparison','เปรียบเทียบใบเสนอราคา')}">
    <div class="qs-picker-rounds">${card(reference,'compare-ref',wfText('Reference (older round)','เอกสารอ้างอิง (รอบเก่า)'),false)}<span class="qs-picker-arrow" aria-hidden="true">${icon('arrow')}</span>${card(checked,'compare-new',wfText('Quotation being checked','ใบที่ตรวจสอบ'),true)}</div>
    <div class="qs-picker-footer">${quick?`<div class="reg-presets"><span class="qs-presets-label">${wfText('Reference','อ้างอิง')}</span>${quick}</div>`:''}<div class="qs-price-change ${direction}"><span>${wfText('Price change','ส่วนต่างราคา')}</span><strong>${direction==='same'?'':direction==='up'?'↗':'↘'} ${diff>0?'+':''}${cash(diff)} ${wfText('THB','บาท')}</strong><span class="qs-change-percent">${signedPct(checked.total,reference.total)}</span></div></div>
  </section></div>
  <style>@page {size:A4 landscape; margin:8mm}</style>
  <article class="qt-form qs qs-compare qs-a4-landscape" data-compare="${esc(reference.id)}:${esc(checked.id)}">
    <header class="qt-letterhead">${logo()}<div class="qs-company"><strong>${esc(CompanyBrand.name)}</strong><span>${wfText('Quotation comparison','ใบเปรียบเทียบราคา')}</span></div><div class="qt-title">${esc(item.code)}<small>${esc(item.name)}</small></div></header>
    <p class="qs-count"><strong>${changes.length}</strong> ${wfText('changed figures','จุดที่เปลี่ยน')} · ${wfText('Unit price','ราคาต่อหน่วย')} ฿${cash(reference.total)} → <span class="${Math.abs(diff)>=0.005?'qs-changed':''}">฿${cash(checked.total)} (${diff>0?'+':''}${cash(diff)} · ${signedPct(checked.total,reference.total)})</span></p>
    ${qsSummary(checked,{costs:reference.costs,revision:reference.revision},false)}
    ${changes.length?`<section class="qs-changes"><h3>${wfText('Changes','รายการที่เปลี่ยน')}</h3><table class="qt-table"><thead><tr><th>${wfText('Section','หมวด')}</th><th>${wfText('Line','รายการ')}</th><th>${wfText('Field','ช่อง')}</th><th class="num">${wfText('Before','เดิม')}</th><th class="num">${wfText('After','ใหม่')}</th></tr></thead><tbody>${changes.map(c=>`<tr><td>${esc(c.section)}</td><td data-i18n-skip>${esc(c.line)}</td><td>${esc(c.field)}</td><td class="num">${esc(qsShow(c.from))}</td><td class="num qs-changed">${esc(qsShow(c.to))}</td></tr>`).join('')}</tbody></table></section>`:`<p class="muted-note">${wfText('No figure differs between these two quotations.','สองใบนี้ไม่มีตัวเลขที่ต่างกัน')}</p>`}
    <div class="qt-cols two">${column(reference,wfText('Reference','อ้างอิง'))}${column(checked,wfText('Checked','ที่ตรวจ'),reference.costs)}</div>
    <p class="qs-legend"><span class="qs-changed">${wfText('Red','สีแดง')}</span> = ${wfText('differs from the reference quotation','ตัวเลขที่ต่างจากใบอ้างอิง')}</p>
  </article>`;
}
document.addEventListener('change',e=>{if(!e.target.matches?.('[data-compare-select]'))return;go('compare/'+document.getElementById('compare-new').value+'/'+document.getElementById('compare-ref').value)});
