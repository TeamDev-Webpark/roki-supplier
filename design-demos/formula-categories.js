'use strict';
const formulaCategorySelections=new Map();
function quotationFormLabel(format){return format==='Assembly'?wfText('Assembly — QT-ASSY','ชุดประกอบ — QT-ASSY'):wfText('Single Part — QT-COMPONENT / PART STEEL','ชิ้นส่วน — QT-COMPONENT / PART STEEL')}
function categoryFormulaSets(format=fmFormat){return FORMULAS.sets.filter(s=>s.formats.includes(format))}
function ensureFormulaCategory(){
 if(!FORMULA_FORMATS.includes(fmFormat))fmFormat='Single Part';
 const sets=categoryFormulaSets();if(!sets.some(s=>s.id===fmSetId)){fmSetId=sets.find(s=>s.id===formulaCategorySelections.get(fmFormat))?.id||sets.find(s=>s.formats.length===1)?.id||sets[0]?.id;fmDraft=null;fmSample=''}
}
function switchFormulaCategory(format){
 if(!FORMULA_FORMATS.includes(format)||format===fmFormat)return;
 if(fmDraft&&fmDirty())return toast(wfText('Save or discard your formula changes before switching category.','บันทึกหรือยกเลิกการแก้ไขสูตรก่อนเปลี่ยนประเภท'));
 formulaCategorySelections.set(fmFormat,fmSetId);fmFormat=format;fmSetId=formulaCategorySelections.get(format)||categoryFormulaSets(format).find(s=>s.formats.length===1)?.id||categoryFormulaSets(format)[0]?.id;fmDraft=null;fmSample='';render();
}
function formulaCategoryPicker(){return `<section class="panel formula-category-picker"><div class="panel-title"><div><h2>${wfText('Quotation form category','ประเภทฟอร์มใบเสนอราคา')}</h2><p class="muted-note">${wfText('Set the category on the part master. Choose a compatible formula and version when creating its request.','กำหนดประเภทตั้งแต่เพิ่มชิ้นส่วน แล้วเลือกสูตรและเวอร์ชันที่รองรับตอนสร้างคำขอ')}</p></div></div><div class="formula-category-options" role="group" aria-label="${wfText('Main form categories','ประเภทฟอร์มหลัก')}">${FORMULA_FORMATS.map(format=>`<button type="button" data-fm-tab="${format}" aria-pressed="${fmFormat===format}" class="formula-category-option ${fmFormat===format?'active':''}"><span class="formula-category-name">${format==='Assembly'?wfText('Assemblies','ชุดประกอบ'):wfText('Single parts','ชิ้นส่วน')}</span><strong>${format==='Assembly'?'QT-ASSY':'QT-COMPONENT / PART STEEL'}</strong><span>${format==='Assembly'?wfText('Assembly components, materials, processes, investment and packing.','ชิ้นส่วนประกอบ วัสดุ กระบวนการ Investment และบรรจุภัณฑ์'):wfText('Injection, rubber and steel work; multiple formula sets can be created.','งานฉีดพลาสติก งานยาง และงานเหล็ก สร้างแยกได้หลายชุดสูตร')}</span><small>${categoryFormulaSets(format).length} ${wfText('available formula sets','ชุดสูตรที่รองรับ')}</small></button>`).join('')}</div></section>`}
function formulaLibrary(){
 const s=selectedFormulaSet();return formulaCategoryPicker()+`<section class="panel formula-library">
 <div class="formula-library-header"><div><h2>${wfText('Formula sets in this category','ชุดสูตรในประเภทนี้')}</h2><p>${esc(quotationFormLabel(fmFormat))}</p></div>${canEditFormulas()?`<button class="button primary" data-create-formula>${icon('plus')}${wfText('Create formula for this category','สร้างสูตรสำหรับประเภทนี้')}</button>`:''}</div>
 <div class="formula-library-body"><div class="formula-set-controls"><div class="formula-set-field"><label for="formula-set">${wfText('Formula set','ชุดสูตร')}</label><select id="formula-set" aria-describedby="formula-set-help">${categoryFormulaSets().map(x=>`<option value="${x.id}" ${x.id===s.id?'selected':''}>${esc(x.name)}</option>`).join('')}</select></div>${canEditFormulas()?`<button class="button" data-rename-formula>${wfText('Rename formula set','เปลี่ยนชื่อชุดสูตร')}</button>`:''}</div>
 <p id="formula-set-help" class="muted-note">${wfText('Use separate sets for different calculation rules within the same category. Sent requests keep their original formula version.','แยกหลายชุดสูตรภายในประเภทเดียวกันได้ตามวิธีคิดต้นทุน คำขอที่ส่งแล้วคงเวอร์ชันสูตรเดิม')}</p>
 ${s.formats.length>1?`<p class="formula-shared-note">${icon('help')}<span>${wfText('This existing set supports both categories. You are editing only the category selected above; the other category is retained in each version.','ชุดสูตรเดิมนี้รองรับทั้งสองประเภท คุณกำลังแก้ฟอร์มประเภทที่เลือกด้านบน โดยเก็บฟอร์มอีกประเภทไว้ในแต่ละเวอร์ชันด้วย')}</span></p>`:''}</div>
 </section>`;
}
