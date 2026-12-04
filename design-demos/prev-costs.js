'use strict';
/* "Fill with a previous price": the Supplier's cost form can start from the costs of any approved quotation of this part,
   not only the last round. The request's reference quotation is offered first. Lines and figures are carried over into the
   current formula; columns WEBPARK fixed in this request keep the request's values. When nothing changed, submitting then
   offers "Price unchanged" in the reason dialog. */
(function(){
  let refId=null;
  /* approved quotations of this part for this Supplier, newest first; the request's reference first of all */
  function prevQuotes(){
    if(portal!=='supplier'||typeof editorItem==='undefined'||!editorItem)return [];
    const old=db.quotes.find(q=>q.id===editing),n=db.notifications.find(n=>n.id===editorRequest);
    refId=old?.baseline?.quote||n?.referencePrices?.[editorItem]?.referenceQuote||null;
    const list=db.quotes.filter(q=>q.item===editorItem&&q.supplier===user.supplier&&q.status==='Approved'&&q.costs&&q.id!==editing)
      .sort((a,b)=>String(b.effective||'').localeCompare(String(a.effective||''))||b.revision-a.revision);
    const ref=list.find(q=>q.id===refId);
    return ref?[ref,...list.filter(q=>q!==ref)]:list;
  }
  const inForce=q=>activeQuote(q.item)?.id===q.id;
  const optionLabel=q=>`${q.id} · Rev. ${q.revision} · ${cash(q.total)} ${wfText('THB','บาท')} · ${wfText('effective','มีผล')} ${date(q.effective)}${inForce(q)?' · '+wfText('price in force','ราคาปัจจุบัน'):''}${q.id===refId?' · '+wfText('reference of this request','อ้างอิงของคำขอนี้'):''}`;
  const hasEntries=c=>sectionsOf(c).some(s=>(c[s.key]||[]).some(r=>s.fields.some(f=>f[2]==='number'&&!isFixedField(s,f)&&/rate|amount|price|fixed|trip|newInv|common/i.test(f[0])&&Number(r[f[0]])>0)));
  function fillFrom(id){
    const q=prevQuotes().find(x=>x.id===id),c=window.formCosts;if(!q||!c)return;
    const next=adaptCosts(q.costs,c.format,c.fv);
    for(const s of sectionsOf(next))if(!(q.costs[s.key]||[]).length&&!(c[s.key]||[]).length)next[s.key]=[];
    enforceFixedFields(next,c);                 /* WEBPARK's columns stay as this request set them */
    for(const k of ['format','fv'])next[k]=c[k];
    window.formCosts=next;window.prevFillFrom=q.id;render();
    const now=totals(next).total;
    toast(Math.abs(now-q.total)<0.005?wfText(`Costs filled from ${q.id}: ${cash(now)} THB, the same as that price. Change only what changed.`,`กรอกต้นทุนตาม ${q.id} แล้ว ได้ ${cash(now)} บาท เท่าราคานั้น แก้เฉพาะส่วนที่เปลี่ยน`)
      :wfText(`Costs filled from ${q.id}. Under this request's formula the price is ${cash(now)} THB (${q.id} was ${cash(q.total)}); parameters WEBPARK fixed in this request may differ.`,`กรอกต้นทุนตาม ${q.id} แล้ว ภายใต้สูตรของคำขอนี้ได้ ${cash(now)} บาท (${q.id} เดิม ${cash(q.total)}) ค่าที่ WEBPARK กำหนดในคำขอนี้อาจต่างจากเดิม`));
  }
  function bar(list){
    const pick=list.some(q=>q.id===window.prevFillFrom)?window.prevFillFrom:list[0].id;
    const hint=wfText(`${list.length} approved quotation${list.length>1?'s':''} of this part. Copies its lines and figures; then change only what changed.`,`ใบเสนอราคาที่อนุมัติของชิ้นส่วนนี้ ${list.length} ฉบับ คัดลอกรายการและตัวเลขมา แล้วแก้เฉพาะส่วนที่เปลี่ยน`);
    return `<div class="prev-fill-bar" data-prev-fill-bar><label for="prev-fill-from" title="${esc(hint)}">${icon('file')}<span>${wfText('Use previous costs','ใช้ต้นทุนเดิม')}</span></label>
     <select id="prev-fill-from" data-prev-fill-from aria-describedby="prev-fill-help">${list.map(q=>`<option value="${esc(q.id)}" ${q.id===pick?'selected':''}>${esc(optionLabel(q))}</option>`).join('')}</select>
     <button type="button" class="button" data-prev-fill title="${esc(hint)}">${wfText('Apply costs','นำมาใช้')}${icon('arrow')}</button>
     <small id="prev-fill-help">${hint}</small></div>`;
  }
  function scan(){
    const tabs=document.querySelector('#quote-form [data-tab]')?.parentElement;if(!tabs||tabs.parentNode.querySelector('[data-prev-fill-bar]'))return;
    const list=prevQuotes();if(list.length)tabs.insertAdjacentHTML('beforebegin',bar(list));
  }
  document.addEventListener('click',e=>{
    const ok=e.target.closest?.('[data-prev-fill-confirm]');if(ok){closeDialog();return fillFrom(ok.dataset.prevFillConfirm)}
    if(!e.target.closest?.('[data-prev-fill]'))return;
    const id=document.getElementById('prev-fill-from')?.value;if(!id)return;
    if(!hasEntries(window.formCosts))return fillFrom(id);
    dialog(wfText('Replace the costs entered?','แทนที่ต้นทุนที่กรอกไว้?'),`<p>${wfText(`The cost lines and figures entered so far are replaced by those of ${id}.`,`รายการและตัวเลขต้นทุนที่กรอกไว้ตอนนี้จะถูกแทนที่ด้วยต้นทุนของ ${id}`)}</p>`,`<button type="button" class="button primary" data-prev-fill-confirm="${esc(id)}">${wfText('Replace','แทนที่')}</button>`);
  });
  let queued=false;
  const observer=new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;observer.disconnect();try{scan()}finally{observer.observe(document.body,{childList:true,subtree:true})}})});
  function start(){scan();observer.observe(document.body,{childList:true,subtree:true})}
  document.readyState==='loading'?document.addEventListener('DOMContentLoaded',start):start();
})();
