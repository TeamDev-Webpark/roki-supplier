'use strict';
/* Part types of the customer presentation (meeting 3): each type has its own calculation formula and quotation form.
   The type is chosen once on the part and drives the formula set; it is shown on the quotation, the form and the lists. */
const PART_TYPES=[
  {id:'sp-injection',format:'Single Part',set:'injection',en:'Single Part · plastic injection (cycle time)',th:'Single Part · ฉีดพลาสติก (Cycle Time)',short:'ฉีดพลาสติก',shortEn:'Injection'},
  {id:'sp-rubber',format:'Single Part',set:'rubber',en:'Single Part · rubber (direct process price)',th:'Single Part · ยาง (กรอกค่า Process ตรง)',short:'ยาง',shortEn:'Rubber'},
  {id:'assy-large',format:'Assembly',set:'assembly-qt',en:'ASSY · large assembly (Management % apart from Loss %)',th:'ASSY · ประกอบชุดใหญ่ (Management % แยก Loss %)',short:'ASSY ชุดใหญ่',shortEn:'ASSY'},
  {id:'assy-variable',format:'Assembly',set:'assembly',en:'ASSY · volatile price (Special Transport)',th:'ASSY · ราคาผันผวน (Special Transport)',short:'ASSY ราคาผันผวน',shortEn:'ASSY variable'},
  {id:'sp-steel',format:'Single Part',set:'steel',en:'Single Part · steel press',th:'Single Part · เหล็ก (ปั๊มขึ้นรูป)',short:'เหล็ก',shortEn:'Steel'},
  {id:'sp-paper',format:'Single Part',set:'unit-part-paper',en:'Single Part · unit part (paper form)',th:'Single Part · Unit Part (ฟอร์มกระดาษ)',short:'Unit Part',shortEn:'Unit Part'},
  {id:'sp-standard',format:'Single Part',set:'standard',en:'Single Part · standard',th:'Single Part · มาตรฐาน',short:'มาตรฐาน',shortEn:'Standard'}
];
function partTypeOf(item){
  if(!item)return null;
  return PART_TYPES.find(t=>t.id===item.partType)||PART_TYPES.find(t=>t.set===item.formulaSet&&t.format===item.format)||PART_TYPES.find(t=>t.format===item.format&&t.set===(item.format==='Assembly'?'assembly-qt':'standard'))||null;
}
const partTypeName=(t,short)=>!t?'—':short?wfText(t.shortEn,t.short):wfText(t.en,t.th);
const partTypeBadge=item=>{const t=partTypeOf(item);return t?`<span class="badge part-type" data-part-type="${t.id}" title="${esc(partTypeName(t))}">${esc(partTypeName(t,true))}</span>`:''};
const partTypeOptions=(selected,empty)=>(empty?`<option value="">${empty}</option>`:'')+PART_TYPES.map(t=>`<option value="${t.id}" ${t.id===selected?'selected':''}>${esc(partTypeName(t))}</option>`).join('');
/* the part form: choosing a type sets the form category and its formula set */
document.addEventListener('change',e=>{
  if(e.target.id!=='pf-type')return;const t=PART_TYPES.find(x=>x.id===e.target.value);if(!t)return;
  const format=document.getElementById('pf-format');if(format&&!format.disabled){format.value=t.format;format.dispatchEvent(new Event('change',{bubbles:true}))}
  const set=document.getElementById('pf-formula-set');if(set){set.innerHTML=partFormulaOptions(t.format,t.set);set.value=t.set}
});
