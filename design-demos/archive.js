'use strict';
/* Reject = archive. The main action of a reviewer is "send back for correction"; Reject is tucked in a "more" menu and needs
   two separate confirmations. Nothing is deleted: the quotation moves to the archive (status Rejected), keeps its history, the
   Supplier is told, and WEBPARK Issue / Approve can restore it to the step it came from. */
const archiveState={reason:''};
const canArchive=q=>portal==='roki'&&!!q&&pendingForRole(q)&&['ROKI Issue','ROKI Check','ROKI Approve'].includes(q.status);
const canRestore=q=>portal==='roki'&&!!q&&q.status==='Rejected'&&!!q.archived&&['Issue','Approve'].includes(user.role);
function archiveMenu(q){
  if(!canArchive(q))return '';
  return `<details class="more-actions" data-more-actions><summary>${wfText('More options','ตัวเลือกอื่น')} ⋯</summary><p class="muted-note">${wfText('Use only when this quotation must leave the price process. It is archived, not deleted.','ใช้เมื่อใบเสนอราคานี้ต้องออกจากกระบวนการราคาเท่านั้น ระบบเก็บเข้ากรุ ไม่ได้ลบทิ้ง')}</p><button type="button" class="button danger" data-archive-start="${q.id}">${wfText('Reject and archive…','ปฏิเสธและเก็บเข้ากรุ…')}</button></details>`;
}
function archivedNote(q){
  if(q.status!=='Rejected')return '';
  const a=q.archived;
  return `<div class="highlight-note archived-note" data-archived><strong>${wfText('Archived · rejected','เก็บเข้ากรุแล้ว · ปฏิเสธ')}</strong><p data-i18n-skip>${esc(a?.reason||'')}</p><small>${esc(a?.by||'')} · ${esc(a?.at||'')}</small>${canRestore(q)?`<button type="button" class="button" style="margin-top:10px" data-restore-quote="${q.id}">${wfText('Restore to the previous step','กู้คืนกลับขั้นตอนก่อนหน้า')}</button>`:''}</div>`;
}
function archiveStep1(id){
  const q=visibleQuotes().find(x=>x.id===id);if(!canArchive(q))return toast(wfText('This action is not assigned to your account.','รายการนี้ไม่ได้อยู่ในคิวของบัญชีคุณ'));
  dialog(wfText('Reject quotation · step 1 of 2','ปฏิเสธใบเสนอราคา · ขั้นที่ 1 จาก 2'),`<p><strong>${esc(q.id)}</strong> · ${esc(itemOf(q)?.name||'')} · ฿${cash(q.total)}</p><div class="highlight-note">${wfText('The quotation leaves the price process and the Supplier is told. It is kept in the archive and can be restored. If the figures only need correcting, close this window and use “Send back for correction” instead.','ใบเสนอราคาจะออกจากกระบวนการราคาและแจ้ง Supplier เก็บไว้ในกรุและกู้คืนได้ หากแค่ต้องแก้ตัวเลข ให้ปิดหน้าต่างนี้แล้วใช้ \"ส่งกลับไปแก้ไข\"')}</div><div class="field"><label for="archive-reason">${wfText('Reason *','เหตุผล *')}</label><textarea id="archive-reason" maxlength="1000">${esc(archiveState.reason)}</textarea></div><p class="error" id="archive-error" hidden></p>`,`<button type="button" class="button" data-action="close">${wfText('Cancel','ยกเลิก')}</button><button type="button" class="button danger" data-archive-next="${q.id}">${wfText('Continue','ต่อไป')}</button>`);
}
function archiveStep2(id){
  const q=visibleQuotes().find(x=>x.id===id),reason=document.getElementById('archive-reason')?.value.trim();
  if(!canArchive(q))return;
  if(!reason){const e=document.getElementById('archive-error');e.hidden=false;e.textContent=wfText('Enter a reason before continuing.','กรอกเหตุผลก่อนดำเนินการต่อ');return}
  archiveState.reason=reason;
  dialog(wfText('Reject quotation · step 2 of 2','ปฏิเสธใบเสนอราคา · ขั้นที่ 2 จาก 2'),`<p>${wfText('Final confirmation. Type the quotation number to archive it:','ยืนยันครั้งสุดท้าย พิมพ์เลขใบเสนอราคาเพื่อเก็บเข้ากรุ:')} <strong>${esc(q.id)}</strong></p><div class="field"><input id="archive-confirm" autocomplete="off" aria-label="${wfText('Quotation number','เลขใบเสนอราคา')}" placeholder="${esc(q.id)}"></div><p class="muted-note" data-i18n-skip>${esc(reason)}</p>`,`<button type="button" class="button" data-archive-back="${q.id}">${wfText('Back','ย้อนกลับ')}</button><button type="button" class="button danger" data-archive-go="${q.id}" disabled>${wfText('Move to archive','เก็บเข้ากรุ')}</button>`);
}
function archiveQuote(id,typed){
  const q=db.quotes.find(x=>x.id===id);
  if(!canArchive(q)||typed!==q.id||!archiveState.reason)return toast(wfText('Confirmation does not match.','ข้อความยืนยันไม่ตรง'));
  const item=db.items.find(i=>i.id===q.item),previous=q.status;
  q.archived={from:previous,by:user.name,role:user.role,at:timestamp(),reason:archiveState.reason};
  q.status='Rejected';q.trail.push({action:'Rejected · moved to the archive',user:user.name,at:timestamp(),reason:archiveState.reason});
  email(usersOf('supplier',null,q.supplier),`[WEBPARK] ${q.id} · ${item?.code||''} ${wfText('rejected','ไม่ผ่านการพิจารณา')}`,`${user.name}: ${archiveState.reason}`,q.id);
  audit('Quotation archived (rejected) · '+q.id,archiveState.reason);
  archiveState.reason='';closeDialog();if(persistOrWarn()){render();toast(wfText('Moved to the archive. It can be restored.','เก็บเข้ากรุแล้ว กู้คืนได้'))}
}
function restoreQuote(id){
  const q=db.quotes.find(x=>x.id===id);if(!canRestore(q))return;
  const from=q.archived.from;q.status=from;q.trail.push({action:'Restored from the archive to '+from,user:user.name,at:timestamp()});delete q.archived;
  email(usersOf('supplier',null,q.supplier),`[WEBPARK] ${q.id} · ${wfText('back in the price process','กลับเข้าสู่กระบวนการราคา')}`,wfText('The quotation was restored and is being reviewed again.','ใบเสนอราคาถูกกู้คืนและกลับมาพิจารณาอีกครั้ง'),q.id);
  audit('Quotation restored · '+q.id);if(persistOrWarn()){render();toast(wfText('Restored.','กู้คืนแล้ว'))}
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-archive-start],[data-archive-next],[data-archive-back],[data-archive-go],[data-restore-quote]');if(!b)return;
  if(b.dataset.archiveStart)return archiveStep1(b.dataset.archiveStart);
  if(b.dataset.archiveNext)return archiveStep2(b.dataset.archiveNext);
  if(b.dataset.archiveBack)return archiveStep1(b.dataset.archiveBack);
  if(b.dataset.archiveGo)return archiveQuote(b.dataset.archiveGo,document.getElementById('archive-confirm')?.value.trim());
  if(b.dataset.restoreQuote)return restoreQuote(b.dataset.restoreQuote);
});
document.addEventListener('input',e=>{if(e.target.id!=='archive-confirm')return;const go=document.querySelector('[data-archive-go]');if(go)go.disabled=e.target.value.trim()!==go.dataset.archiveGo});
