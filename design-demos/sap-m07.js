'use strict';
/* SAP export "Template M07": approved Mass Production purchase prices written into a real .xlsx with the same three header rows
   and column positions as docs/M07.xlsx (m07-template.js), so the file can be uploaded to SAP Master Price without re-typing.
   RFQ offers and New Parts are never exported — only Mass Production prices that WEBPARK has approved. */
const M07_DEFAULTS={purchOrg:'K400',plant:'P400',purchGroup:'4AA',unit:'PC',taxCode:'V7',currency:'THB',priceUnit:100};
const m07State={picked:null,settings:{...M07_DEFAULTS},onlyNew:true};

/* the price in force (or already approved for a later date) of every Mass Production part */
function m07Rows(){
  return db.items.filter(i=>itemStage(i)==='mass').map(item=>{
    const approved=db.quotes.filter(q=>q.item===item.id&&q.status==='Approved').sort((a,b)=>String(a.effective).localeCompare(String(b.effective))||a.id.localeCompare(b.id,undefined,{numeric:true}));
    const q=approved.at(-1);if(!q)return null;
    const supplier=suppliers.find(s=>s.id===item.supplier);
    return {item,q,supplier,mode:approved.length>1?'2':'1',material:String(item.rtp||item.code).trim(),price:q.total,exported:q.sapExportedAt||''};
  }).filter(Boolean).sort((a,b)=>a.supplier.code.localeCompare(b.supplier.code)||a.material.localeCompare(b.material));
}
/* one M07 line as {column letter: value}; positions follow the customer template */
function m07Line(r,s){
  const date=v=>v?{date:v}:'';
  return {A:r.mode,B:r.supplier.code,C:r.material,D:s.purchOrg,E:s.plant,G:'X',Z:s.unit,AO:{number:0},AP:s.purchGroup,AX:'X',AY:'X',BD:s.taxCode,
    BI:{money:Math.round(r.price*s.priceUnit*100)/100},BJ:s.currency,BK:String(s.priceUnit),BO:'2',CF:date(r.q.effective),CG:date(r.q.ending)};
}

/* ---------- minimal .xlsx writer (stored ZIP, inline strings) ---------- */
const colName=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
const xml=v=>String(v).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])).replace(/[^\t\n\r\x20-퟿-�]/g,'');
const excelDate=iso=>Math.round((Date.parse(iso+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000);
function m07Sheet(lines){
  const cell=(ref,v,style)=>{
    if(v===''||v==null)return '';
    if(typeof v==='object'){
      if('date'in v)return `<c r="${ref}" s="3"><v>${excelDate(v.date)}</v></c>`;
      if('money'in v)return `<c r="${ref}" s="2"><v>${v.money}</v></c>`;
      return `<c r="${ref}"><v>${v.number}</v></c>`;
    }
    return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  const header=M07_HEADER.map((row,r)=>`<row r="${r+1}">${row.map((v,c)=>cell(colName(c)+(r+1),v==null?'':String(v),r<2?4:5)).join('')}</row>`);
  const data=lines.map((line,i)=>{const r=i+4;return `<row r="${r}">${M07_HEADER[0].map((_,c)=>{const name=colName(c);return name in line?cell(name+r,line[name],1):''}).join('')}</row>`});
  const cols=M07_WIDTHS.map((w,i)=>w?`<col min="${i+1}" max="${i+1}" width="${Math.max(w,4)}" customWidth="1"/>`:'').join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${header.join('')}${data.join('')}</sheetData></worksheet>`;
}
const M07_STYLES=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="ddmmyyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDDEBF7"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf/><xf numFmtId="49" applyNumberFormat="1"/><xf numFmtId="2" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="2" applyFont="1" applyFill="1" applyNumberFormat="1"/><xf numFmtId="49" applyNumberFormat="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs></styleSheet>`;
function crc32(bytes){let c,crc=-1;for(let i=0;i<bytes.length;i++){c=(crc^bytes[i])&255;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crc=(crc>>>8)^c}return (crc^-1)>>>0}
function zipStore(files){
  const enc=new TextEncoder(),parts=[],central=[];let offset=0;
  const u16=v=>[v&255,v>>8&255],u32=v=>[v&255,v>>8&255,v>>16&255,v>>>24&255];
  for(const [name,text] of files){
    const n=enc.encode(name),data=enc.encode(text),crc=crc32(data);
    const local=new Uint8Array([...u32(0x04034b50),...u16(20),...u16(0x0800),...u16(0),...u32(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(n.length),...u16(0)]);
    parts.push(local,n,data);
    central.push(new Uint8Array([...u32(0x02014b50),...u16(20),...u16(20),...u16(0x0800),...u16(0),...u32(0),...u32(crc),...u32(data.length),...u32(data.length),...u16(n.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(offset)]),n);
    offset+=local.length+n.length+data.length;
  }
  const size=central.reduce((t,p)=>t+p.length,0),end=new Uint8Array([...u32(0x06054b50),...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(size),...u32(offset),...u16(0)]);
  return new Blob([...parts,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
/* a one-sheet .xlsx package around worksheet XML (shared by M07 and other Excel exports) */
function xlsxPackage(sheetName,sheetXml){
  const ns='http://schemas.openxmlformats.org';
  return zipStore([
    ['[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="${xml(sheetName).slice(0,31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${ns}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml',M07_STYLES],
    ['xl/worksheets/sheet1.xml',sheetXml]
  ]);
}
const m07Workbook=lines=>xlsxPackage('M07',m07Sheet(lines));
/* a plain table as .xlsx: numbers stay numbers (0.00), text is text; rows listed in `bold` get the header style */
function xlsxTable(sheetName,rows,{bold=[],widths=[]}={}){
  const body=rows.map((row,r)=>`<row r="${r+1}">${row.map((v,c)=>{
    const ref=colName(c)+(r+1);if(v===''||v==null)return '';
    if(typeof v==='number'&&isFinite(v))return `<c r="${ref}" s="2"><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr" s="${bold.includes(r)?4:1}"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const cols=widths.length?`<cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols>`:'';
  return xlsxPackage(sheetName,`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${body}</sheetData></worksheet>`);
}

function m07Selection(rows){
  if(!m07State.picked)m07State.picked=new Set(rows.filter(r=>!r.exported).map(r=>r.q.id));
  return rows.filter(r=>m07State.picked.has(r.q.id));
}
function sapM07View(){
  if(portal!=='roki')return rfqDenied();
  const rows=m07Rows(),shown=m07State.onlyNew?rows.filter(r=>!r.exported):rows,picked=m07Selection(rows).filter(r=>shown.includes(r)),s=m07State.settings,can=user.role==='Issue';
  /* SAP keeps one price per vendor + material: two lines with the same pair would overwrite each other */
  const keys=picked.map(r=>r.supplier.code+' / '+r.material),dup=[...new Set(keys.filter((k,i)=>keys.indexOf(k)!==i))];
  const field=(key,label,max)=>`<label class="reg-field"><span>${label}</span><input data-m07="${key}" value="${esc(s[key])}" maxlength="${max}"></label>`;
  return heading(wfText('Mass Production','Mass Production'),wfText('Export to SAP · Template M07','ส่งออก SAP · Template M07'),wfText('Approved Mass Production prices only, in the same columns as the M07 upload file. RFQ offers and New Parts are not sent to SAP.','เฉพาะราคา Mass Production ที่อนุมัติแล้ว จัดคอลัมน์ตามไฟล์อัปโหลด M07 · ราคา RFQ และ New Part ไม่ส่งเข้า SAP'),can?`<button type="button" class="button primary" data-m07-export ${picked.length?'':'disabled'}>${icon('download')}${wfText('Create M07 file','สร้างไฟล์ M07')} (${picked.length})</button>`:'')
  +`<section class="panel sc-filters">${field('purchOrg',wfText('Purchasing organization','Purchasing Org.'),4)}${field('plant','Plant',4)}${field('purchGroup',wfText('Purchasing group','Purchasing Group'),3)}${field('unit',wfText('Order unit','หน่วยสั่งซื้อ'),3)}<label class="reg-field"><span>${wfText('Tax code','Tax code')}</span><select data-m07="taxCode"><option value="V7" ${s.taxCode==='V7'?'selected':''}>V7 · Local</option><option value="VX" ${s.taxCode==='VX'?'selected':''}>VX · Import</option></select></label><label class="sc-pick"><input type="checkbox" data-m07-new ${m07State.onlyNew?'checked':''}> ${wfText('Only prices not yet exported','เฉพาะราคาที่ยังไม่เคยส่งออก')}</label></section>`
  +(dup.length?`<div class="highlight-note m07-dup">${wfText('Same vendor and material code on more than one line — check the material codes before uploading:','รหัส Vendor + Material ซ้ำกันหลายบรรทัด ตรวจรหัสวัสดุก่อนอัปโหลด:')} <strong data-i18n-skip>${esc(dup.join(', '))}</strong></div>`:'')
  +`<section class="panel"><div class="panel-title"><div><h2>${wfText('Lines to upload','รายการที่จะอัปโหลด')} <span class="count">${shown.length}</span></h2><small>${wfText('Order price = unit price × price unit 100, as SAP expects.','Order price = ราคาต่อชิ้น × Price unit 100 ตามรูปแบบ SAP')}</small></div></div><div class="table-wrap"><table class="data-table m07-table"><thead><tr><th><input type="checkbox" data-m07-all aria-label="${wfText('Select all','เลือกทั้งหมด')}" ${shown.length&&picked.length===shown.length?'checked':''}></th><th>Mode</th><th>Vendor Code</th><th>Material Code</th><th>${wfText('Part','ชิ้นส่วน')}</th><th class="num">${wfText('Unit price','ราคา/ชิ้น')}</th><th class="num">Order price</th><th>Price unit</th><th>${wfText('Valid from','เริ่มใช้')}</th><th>${wfText('Quotation','ใบเสนอราคา')}</th><th>${wfText('Exported','ส่งออกแล้ว')}</th></tr></thead><tbody>${shown.map(r=>`<tr class="${dup.includes(r.supplier.code+' / '+r.material)?'m07-dup-row':''}"><td><input type="checkbox" data-m07-pick="${r.q.id}" ${m07State.picked.has(r.q.id)?'checked':''}></td><td>${r.mode==='1'?wfText('1 · Create','1 · สร้างใหม่'):wfText('2 · Change price','2 · เปลี่ยนราคา')}</td><td>${esc(r.supplier.code)}</td><td data-i18n-skip>${esc(r.material)}</td><td data-i18n-skip>${esc(r.item.code)}</td><td class="num">${cash(r.price)}</td><td class="num">${(r.price*s.priceUnit).toFixed(2)}</td><td>${s.priceUnit} ${s.currency}</td><td>${date(r.q.effective)}</td><td><a class="link-button" href="#quote/${r.q.id}">${r.q.id}</a></td><td>${r.exported?esc(r.exported):'—'}</td></tr>`).join('')}</tbody></table></div>${shown.length?'':`<div class="empty">${wfText('Every approved price has been exported.','ราคาที่อนุมัติส่งออกครบแล้ว')}</div>`}</section>`;
}
function m07Export(){
  if(portal!=='roki'||user.role!=='Issue')return;
  const rows=m07Rows(),picked=m07Selection(rows).filter(r=>!m07State.onlyNew||!r.exported);
  if(!picked.length)return toast(wfText('Select at least one line.','เลือกอย่างน้อย 1 รายการ'));
  const s=m07State.settings,missing=['purchOrg','plant','purchGroup','unit'].find(k=>!String(s[k]).trim());
  if(missing)return toast(wfText('Fill in every SAP setting first.','กรอกค่าตั้ง SAP ให้ครบก่อน'));
  const blob=m07Workbook(picked.map(r=>m07Line(r,s))),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='M07_'+TODAY.replace(/-/g,'')+'.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
  for(const r of picked)r.q.sapExportedAt=timestamp();
  audit('Exported SAP M07 file',picked.length+' prices');m07State.picked=null;render();
  toast(wfText('M07 file created: '+picked.length+' lines.','สร้างไฟล์ M07 แล้ว '+picked.length+' รายการ'));
}
document.addEventListener('change',e=>{
  const el=e.target;if(route()!=='sap-m07')return;
  if(el.dataset.m07){m07State.settings[el.dataset.m07]=el.value.trim().toUpperCase();return render()}
  if(el.hasAttribute('data-m07-new')){m07State.onlyNew=el.checked;m07State.picked=null;return render()}
  if(el.dataset.m07Pick){el.checked?m07State.picked.add(el.dataset.m07Pick):m07State.picked.delete(el.dataset.m07Pick);return render()}
  if(el.hasAttribute('data-m07-all')){const rows=m07Rows().filter(r=>!m07State.onlyNew||!r.exported);m07State.picked=new Set(el.checked?rows.map(r=>r.q.id):[]);return render()}
});
document.addEventListener('click',e=>{if(e.target.closest?.('[data-m07-export]'))m07Export()});
