'use strict';
/* Reason for the price: the Supplier ticks one of the reasons on ROKI's "APPROVED BY PUR." stamp instead of writing free text.
   It is asked in a dialog when the Supplier submits, after the costs have passed every check, next to the old and new price.
   When the price is the same as before, "Price unchanged" is offered first, so no stamp reason has to be invented; a stamp
   reason (e.g. Mold move with no price effect) can still be ticked. The tick is kept in reasonType; remark keeps the detail
   (required for "Other"). Quotations made before the choices existed get a reason inferred from their text, in memory only. */
const QUOTE_REASONS=[
  {key:'newpart',en:'New part',th:'ชิ้นงานใหม่ (New part)'},
  {key:'moldmove',en:'Mold move',th:'ย้ายแม่พิมพ์ (Mold move)'},
  {key:'drawing',en:'Drawing change',th:'เปลี่ยนแบบ (Drawing change)'},
  {key:'temporary',en:'Temporary price',th:'ราคาชั่วคราว (Temporary price)'},
  {key:'material',en:'Material price change for period',th:'ราคาวัตถุดิบเปลี่ยนตามรอบ (Material price change for period)'},
  {key:'other',en:'Other',th:'อื่นๆ (Other)'}
];
/* not on the stamp: the price stays as it was (a review with no change) */
const QUOTE_REASON_SAME={key:'nochange',en:'Price unchanged',th:'ยืนยันราคาเดิม (Price unchanged)'};
const quoteReason=key=>key===QUOTE_REASON_SAME.key?QUOTE_REASON_SAME:QUOTE_REASONS.find(r=>r.key===key);
const quoteReasonLabel=key=>{const r=quoteReason(key);return r?wfText(r.en,r.th):''};
const shortLabel=r=>wfText(r.en,r.th.replace(/ \(.*\)$/,''));
/* one line for tables and history: the ticked reason, then the detail */
function quoteReasonText(x){
  if(!x)return '';
  const label=quoteReasonLabel(x.reasonType),detail=String(x.remark||'').trim();
  return label&&detail?label+' · '+detail:label||detail;
}
/* the stamp's check boxes, for the quotation sheet; an unchanged price shows its own single box */
function quoteReasonChecks(x){
  const box=(r,on)=>`<span class="qs-reason ${on?'on':''}"><i aria-hidden="true">${on?'✓':''}</i>${esc(shortLabel(r))}</span>`;
  const list=x?.reasonType===QUOTE_REASON_SAME.key?[QUOTE_REASON_SAME]:QUOTE_REASONS;
  return `<span class="qs-reasons" data-reason-checks="${esc(x?.reasonType||'')}">${list.map(r=>box(r,x?.reasonType===r.key)).join('')}</span>`;
}
/* in the cost form: the reason last given (kept in hidden fields), asked again when submitting */
function quoteReasonHidden(q){
  return `<input type="hidden" id="reason-type" value="${esc(q?.reasonType||'')}"><input type="hidden" id="remark" value="${esc(q?.remark||'')}">
   <p class="reason-note" data-reason-current>${icon('file')}<span>${q?.reasonType||q?.remark?`<b>${wfText('Reason','เหตุผลการปรับราคา')}:</b> ${esc(quoteReasonText(q))} · `:''}${wfText('The reason for the price is asked when you submit for approval.','ระบบจะถามเหตุผลการปรับราคาตอนกด "เสนอเพื่อขออนุมัติ"')}</span></p>`;
}
function reasonError(type,detail){
  if(!quoteReason(type))return wfText('Tick the reason for the price.','เลือกเหตุผลการปรับราคา');
  if(type==='other'&&!detail)return wfText('Specify the reason for "Other".','ระบุเหตุผลของ "อื่นๆ"');
  return '';
}
const reasonDetailLabel=key=>key==='other'?`${wfText('Specify the reason','ระบุเหตุผล')} <span class="req">*</span>`:wfText('Details (optional)','รายละเอียดเพิ่มเติม (ถ้ามี)');

/* submitting: saveQuote asks here once the costs are valid, then runs again with the reason confirmed */
let quoteReasonConfirmed=false;
function quoteReasonDialog(costs,old,notice,item){
  const now=totals(costs).total;
  const ref=old?.baseline||snapshotOf(db.quotes.find(q=>q.id===notice?.referencePrices?.[item?.id]?.referenceQuote)||latestApproved(item?.id));
  const prev=Number.isFinite(ref?.total)?ref.total:null,same=prev!=null&&Math.abs(prev-now)<0.005;
  const kept=document.getElementById('reason-type')?.value||'',detail=document.getElementById('remark')?.value||'';
  /* what is ticked first: what was given before, else "unchanged" for an equal price, else "new part" with no earlier price */
  const start=kept&&(kept!==QUOTE_REASON_SAME.key||same)?kept:same?QUOTE_REASON_SAME.key:prev==null?'newpart':'';
  const diff=prev?Math.round((now/prev-1)*10000)/100:null;
  const price=prev==null?`<div class="reason-price"><span>${wfText('First price for this part','ราคาแรกของชิ้นส่วนนี้')}</span><strong>${cash(now)}</strong></div>`
    :same?`<div class="reason-price same" data-reason-same><span>${wfText('Same as the current price','ราคาเท่าเดิม')}</span><strong>${cash(now)}</strong></div>`
    :`<div class="reason-price ${now>prev?'up':'down'}"><span>${wfText('Current price','ราคาเดิม')} ${cash(prev)} →</span><strong>${cash(now)}</strong><em>${diff>0?'+':''}${diff.toFixed(2)}%</em></div>`;
  const option=r=>`<label class="reason-option ${r===QUOTE_REASON_SAME?'same':''}"><input type="radio" name="reason-type" value="${r.key}" ${start===r.key?'checked':''}><span>${esc(wfText(r.en,r.th))}</span></label>`;
  dialog(wfText('Reason for the price','เหตุผลการปรับราคา'),`${price}
   <fieldset class="reason-picker" data-reason-dialog><legend>${same?wfText('The price has not changed. Confirm the same price, or tick what changed without affecting it.','ราคาไม่เปลี่ยน ยืนยันราคาเดิม หรือเลือกเหตุผลถ้ามีการเปลี่ยนแปลงที่ไม่กระทบราคา'):wfText('Tick the reason, as on the purchasing stamp','เลือกเหตุผลตามตรายาง APPROVED BY PUR.')} <span class="req">*</span></legend>
   ${same?`<div class="reason-options single">${option(QUOTE_REASON_SAME)}</div><p class="reason-or">${wfText('or','หรือ')}</p>`:''}
   <div class="reason-options">${QUOTE_REASONS.map(option).join('')}</div></fieldset>
   <div class="field"><label for="reason-detail" data-remark-label>${reasonDetailLabel(start)}</label><textarea id="reason-detail" maxlength="2000" rows="3" placeholder="${wfText('What changed, in a few words','สิ่งที่เปลี่ยน โดยย่อ')}">${esc(detail)}</textarea></div>
   <p class="error" id="reason-error" hidden></p>`,
   `<button type="button" class="button primary" data-reason-confirm>${wfText('Submit for approval','เสนอเพื่อขออนุมัติ')} →</button>`,'reason-dialog');
  document.querySelector('[data-reason-dialog] input:checked')?.focus()||document.querySelector('[data-reason-dialog] input')?.focus();
}
document.addEventListener('change',e=>{
  if(!e.target.matches?.('[data-reason-dialog] input[name="reason-type"]'))return;
  const label=document.querySelector('[data-remark-label]');if(label)label.innerHTML=reasonDetailLabel(e.target.value);
  if(e.target.value==='other')document.getElementById('reason-detail')?.focus();
});
document.addEventListener('click',e=>{
  if(!e.target.closest?.('[data-reason-confirm]'))return;
  const type=document.querySelector('[data-reason-dialog] input[name="reason-type"]:checked')?.value||'',detail=document.getElementById('reason-detail').value.trim();
  const problem=reasonError(type,detail);
  if(problem){const box=document.getElementById('reason-error');box.hidden=false;box.textContent=problem;return}
  document.getElementById('reason-type').value=type;document.getElementById('remark').value=detail;
  closeDialog();quoteReasonConfirmed=true;
  try{saveQuote(true)}finally{quoteReasonConfirmed=false}
});

/* demo quotations written before the choices: infer the tick from their text */
function inferQuoteReason(text){
  const t=String(text||'').toLowerCase();
  if(/same price|unchanged|retained|no change|ราคาเดิม/.test(t))return 'nochange';
  if(/new part|first offer|first quotation|initial|ชิ้นงานใหม่/.test(t))return 'newpart';
  if(/mou?ld (move|transfer)|ย้ายแม่พิมพ์/.test(t))return 'moldmove';
  if(/drawing|เปลี่ยนแบบ/.test(t))return 'drawing';
  if(/temporary|ชั่วคราว/.test(t))return 'temporary';
  if(/material|resin|steel|rubber|price revision|วัตถุดิบ/.test(t))return 'material';
  return t.trim()?'other':'';
}
function inferQuoteReasons(){
  if(!db?.quotes)return;
  for(const q of db.quotes){
    if(!q.reasonType&&q.remark)q.reasonType=inferQuoteReason(q.remark);
    for(const v of [...(q.versions||[]),q.baseline].filter(Boolean))if(!v.reasonType&&v.remark)v.reasonType=inferQuoteReason(v.remark);
  }
}
inferQuoteReasons();
window.addEventListener('storage',e=>{if(e.key===STORE&&e.newValue)inferQuoteReasons()});
