'use strict';
/* Supplier data (reference menu): the supplier companies in the system and their two accounts (Maker = Issue, Approver = Approve).
   WEBPARK Issue / Approve can add a supplier; Check reads only. Added suppliers are kept in db.addedSuppliers and joined into the
   built-in `suppliers` / `users` lists on load, so every page (RFQ invitations, parts, M07 vendor code, login) sees them at once. */
const SUPPLIER_DIR_ROUTE='suppliers';
const supplierDirState={query:''};
const canAddSupplier=()=>portal==='roki'&&['Issue','Approve'].includes(user?.role);
function joinAddedSuppliers(){
  for(const a of db.addedSuppliers||[]){
    if(!suppliers.some(s=>s.id===a.supplier.id))suppliers.push({...a.supplier});
    for(const u of a.users)if(!users.some(x=>x.id===u.id))users.push({...u});
  }
}
joinAddedSuppliers();

function accounts(){
  if(portal!=='roki')return rfqDenied();
  const q=supplierDirState.query.trim().toLowerCase();
  const rows=suppliers.filter(s=>!q||[s.name,s.code,...users.filter(u=>u.supplier===s.id).flatMap(u=>[u.name,u.email])].some(v=>String(v).toLowerCase().includes(q)));
  const added=new Set((db.addedSuppliers||[]).map(a=>a.supplier.id));
  const person=u=>u?`<strong>${esc(u.name)}</strong><small class="desk-secondary">${esc(u.email)}</small>`:'—';
  return heading(wfText('Reference information','ข้อมูลอ้างอิง'),wfText('Supplier data','ข้อมูล Supplier'),wfText('Supplier companies in the system. Each company has a Maker account (prepares quotations) and an Approver account (checks and sends to WEBPARK).','รายชื่อบริษัท Supplier ในระบบ แต่ละบริษัทมีบัญชีผู้จัดทำ (Maker) และผู้อนุมัติ (Approver) ที่ตรวจแล้วส่งให้ WEBPARK'),canAddSupplier()?`<button type="button" class="button primary" data-supplier-add>${icon('plus')}${wfText('Add supplier','เพิ่ม Supplier')}</button>`:'')+
  `<section class="panel"><div class="panel-title"><div><h2>${wfText('Suppliers','รายชื่อ Supplier')}</h2><small>${suppliers.length} ${wfText('companies','บริษัท')}</small></div><label class="desk-search">${icon('search')}<input data-supplier-query value="${esc(supplierDirState.query)}" aria-label="${wfText('Search supplier, vendor code or user','ค้นหา Supplier รหัสผู้ขาย หรือผู้ใช้')}" placeholder="${wfText('Search supplier, vendor code or user','ค้นหา Supplier รหัสผู้ขาย หรือผู้ใช้')}"></label></div>
  <div class="table-wrap"><table class="data-table" data-supplier-table><thead><tr><th>${wfText('Vendor code','รหัสผู้ขาย (SAP)')}</th><th>${wfText('Company','บริษัท')}</th><th>${wfText('Type','ประเภท')}</th><th class="num">${wfText('Parts','ชิ้นส่วน')}</th><th>${wfText('Maker (Issue)','ผู้จัดทำ (Issue)')}</th><th>${wfText('Approver','ผู้อนุมัติ (Approve)')}</th></tr></thead><tbody>${rows.map(s=>`<tr ${detailRowAttrs('supplier/'+s.id)} data-supplier-row="${s.id}"><td>${esc(s.code)}</td><td>${detailRecordLink('supplier/'+s.id,s.name)}${added.has(s.id)?` <span class="badge blue">${wfText('Added','เพิ่มใหม่')}</span>`:''}</td><td>${s.candidate?statusPill(wfText('RFQ candidate','ผู้เสนอราคา RFQ'),'amber'):statusPill(wfText('Supplier','Supplier ปัจจุบัน'),'green')}</td><td class="num">${db.items.filter(i=>i.supplier===s.id).length}</td><td>${person(users.find(u=>u.supplier===s.id&&u.role==='Issue'))}</td><td>${person(users.find(u=>u.supplier===s.id&&u.role==='Approve'))}</td></tr>`).join('')||`<tr><td colspan="6"><div class="empty">${wfText('No supplier matches the search.','ไม่พบ Supplier ที่ค้นหา')}</div></td></tr>`}</tbody></table></div></section>
  <p class="footer-note">${wfText('Demo: supplier accounts are created without passwords and are kept in this browser. In production the Maker and Approver receive an e-mail to set their own password.','เดโม: บัญชี Supplier สร้างโดยไม่มีรหัสผ่าน และเก็บในเบราว์เซอร์นี้ ระบบจริงจะส่งอีเมลให้ผู้จัดทำและผู้อนุมัติตั้งรหัสผ่านเอง')}</p>`;
}

function supplierAddDialog(){
  if(!canAddSupplier())return toast(wfText('Only WEBPARK Issue or Approve can add suppliers.','เฉพาะ WEBPARK Issue หรือ Approve เพิ่ม Supplier ได้'));
  const f=(id,label,attrs='',hint='')=>`<div class="field"><label for="${id}">${label}</label><input id="${id}" ${attrs}>${hint?`<small>${hint}</small>`:''}</div>`;
  dialog(wfText('Add supplier','เพิ่ม Supplier'),`<p>${wfText('The company and its two accounts are created together. The vendor code is the SAP vendor code used in the M07 upload file.','สร้างบริษัทพร้อมบัญชี 2 บัญชีในครั้งเดียว รหัสผู้ขายคือรหัส Vendor ใน SAP ที่ใช้ในไฟล์ M07')}</p>
  <div class="form-grid dialog-grid">
   ${f('sd-name',wfText('Company name *','ชื่อบริษัท *'),'maxlength="120" placeholder="e.g. Chonburi Plastic Co., Ltd."')}
   ${f('sd-code',wfText('Vendor code (SAP) *','รหัสผู้ขาย (SAP) *'),'maxlength="10" inputmode="numeric" placeholder="40110099"',wfText('8–10 digits, unique','ตัวเลข 8–10 หลัก ห้ามซ้ำ'))}
   <div class="field"><label for="sd-type">${wfText('Type *','ประเภท *')}</label><select id="sd-type"><option value="candidate">${wfText('RFQ candidate (new supplier)','ผู้เสนอราคา RFQ (Supplier ใหม่)')}</option><option value="supplier">${wfText('Current supplier (mass production)','Supplier ปัจจุบัน (Mass Production)')}</option></select></div>
   <div class="field"></div>
   ${f('sd-issue-name',wfText('Maker name *','ชื่อผู้จัดทำ (Maker) *'),'maxlength="80"')}
   ${f('sd-issue-email',wfText('Maker e-mail *','อีเมลผู้จัดทำ *'),'type="email" maxlength="120"')}
   ${f('sd-approve-name',wfText('Approver name *','ชื่อผู้อนุมัติ (Approver) *'),'maxlength="80"')}
   ${f('sd-approve-email',wfText('Approver e-mail *','อีเมลผู้อนุมัติ *'),'type="email" maxlength="120"')}
  </div><p class="error" id="sd-error" hidden></p>`,`<button type="button" class="button primary" data-supplier-save>${wfText('Add supplier','เพิ่ม Supplier')}</button>`);
  document.getElementById('sd-name')?.focus();
}
function supplierAddSave(){
  if(!canAddSupplier())return;
  const v=id=>document.getElementById(id).value.trim(),err=msg=>{const e=document.getElementById('sd-error');e.hidden=false;e.textContent=msg};
  const name=v('sd-name'),code=v('sd-code'),candidate=v('sd-type')==='candidate',issue={name:v('sd-issue-name'),email:v('sd-issue-email').toLowerCase()},approve={name:v('sd-approve-name'),email:v('sd-approve-email').toLowerCase()};
  if(![name,code,issue.name,issue.email,approve.name,approve.email].every(Boolean))return err(wfText('Fill in every field marked *.','กรอกทุกช่องที่มีเครื่องหมาย *'));
  if(!/^\d{8,10}$/.test(code))return err(wfText('The vendor code must be 8–10 digits.','รหัสผู้ขายต้องเป็นตัวเลข 8–10 หลัก'));
  if(suppliers.some(s=>s.code===code))return err(wfText('This vendor code is already in the system.','รหัสผู้ขายนี้มีในระบบแล้ว'));
  if(suppliers.some(s=>s.name.trim().toLowerCase()===name.toLowerCase()))return err(wfText('A supplier with this name is already in the system.','มี Supplier ชื่อนี้ในระบบแล้ว'));
  const mail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if(!mail.test(issue.email)||!mail.test(approve.email))return err(wfText('Check the e-mail addresses.','ตรวจสอบรูปแบบอีเมล'));
  if(issue.email===approve.email)return err(wfText('Maker and Approver need different e-mails: they are two people.','ผู้จัดทำและผู้อนุมัติต้องใช้อีเมลต่างกัน (คนละคน)'));
  if(users.some(u=>[issue.email,approve.email].includes(u.email.toLowerCase())))return err(wfText('An e-mail is already used by another account.','มีอีเมลนี้ในบัญชีอื่นแล้ว'));
  let n=suppliers.length+1;while(suppliers.some(s=>s.id==='s'+n))n++;
  const id='s'+n,supplier={id,name,code,...(candidate?{candidate:true}:{})};
  const accts=[{id:id+'-issue',role:'Issue',...issue},{id:id+'-approve',role:'Approve',...approve}].map(u=>({...u,portal:'supplier',supplier:id}));
  (db.addedSuppliers=db.addedSuppliers||[]).push({supplier,users:accts,by:user.name,at:timestamp()});
  joinAddedSuppliers();
  audit('Supplier added · '+code+' '+name,`${issue.email}, ${approve.email}`);
  closeDialog();
  if(persistOrWarn()){render();toast(wfText('Supplier added with two accounts.','เพิ่ม Supplier พร้อม 2 บัญชีแล้ว'))}
}
document.addEventListener('click',e=>{
  if(route().split('/')[0]!==SUPPLIER_DIR_ROUTE&&!e.target.closest('[data-supplier-save]'))return;
  if(e.target.closest('[data-supplier-add]'))return supplierAddDialog();
  if(e.target.closest('[data-supplier-save]'))return supplierAddSave();
});
document.addEventListener('input',e=>{
  if(!e.target.matches('[data-supplier-query]'))return;
  supplierDirState.query=e.target.value;const pos=e.target.selectionStart;render();
  const el=document.querySelector('[data-supplier-query]');if(el){el.focus();el.setSelectionRange(pos,pos)}
});
/* the signed-in account was looked up before added suppliers were joined; look again so an added Supplier account stays signed in */
if(!user)user=users.find(u=>u.id===sessionStorage.getItem('roki-session-'+portal)&&u.portal===portal);
window.addEventListener('storage',e=>{if(e.key===STORE&&e.newValue)joinAddedSuppliers()});
