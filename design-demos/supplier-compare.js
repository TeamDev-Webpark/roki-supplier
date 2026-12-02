'use strict';
/* "เปรียบเทียบ Supplier": the cost structure of one part quoted by 2–4 suppliers, as grouped bars in four main categories,
   with the figures in a table underneath and a CSV export for Excel. WEBPARK only — suppliers never see each other. */
const SC_ROUTE='supplier-compare';
/* categorical slots of the validated reference palette, fixed per supplier (colour follows the entity, not the rank) */
const SC_COLORS=['#2a78d6','#eb6834','#1baf7a','#eda100','#e87ba4'];
const SC_GROUPS=[['material','Material','วัตถุดิบ',k=>k==='material'],['components','Component parts','ชิ้นส่วนย่อย',k=>k==='components'],['process','Process','กระบวนการผลิต',k=>k==='process'],['other','Packing, transport & tooling','บรรจุ · ขนส่ง · แม่พิมพ์',k=>!['material','components','process'].includes(k)]];
const scState={family:'',off:new Set(),quote:{}};
const scColor=supplier=>SC_COLORS[Math.max(0,suppliers.findIndex(s=>s.id===supplier))%SC_COLORS.length];

/* quotations WEBPARK may see, newest approved first */
function scQuotes(item){
  return visibleQuotes().filter(q=>q.item===item.id&&!['Draft','Supplier approval','Rejected'].includes(q.status))
    .sort((a,b)=>(b.status==='Approved')-(a.status==='Approved')||String(b.effective).localeCompare(String(a.effective))||b.id.localeCompare(a.id,undefined,{numeric:true}));
}
/* parts that at least two suppliers have quoted */
function scFamilies(){
  const map=new Map();
  for(const item of db.items){
    if(itemStage(item)!=='mass')continue;   /* RFQ offers are compared on their own RFQ page */
    const quotes=scQuotes(item);if(!quotes.length)continue;
    const key=familyKey(item);if(!map.has(key))map.set(key,{key,name:item.name,rows:[]});
    const family=map.get(key);if(!family.rows.some(r=>r.item.supplier===item.supplier))family.rows.push({item,quotes});
  }
  return [...map.values()].filter(f=>f.rows.length>1).sort((a,b)=>b.rows.length-a.rows.length||a.key.localeCompare(b.key));
}
function scColumn(row){
  const q=row.quotes.find(q=>q.id===scState.quote[row.item.id])||row.quotes[0],t=totals(q.costs),cfg=cfgOf(q.costs);
  const groups=SC_GROUPS.map(([, , ,match])=>r2(cfg.sections.filter(s=>match(s.key)).reduce((n,s)=>n+(t[s.letter]||0),0)));
  return {item:row.item,q,quotes:row.quotes,supplier:row.item.supplier,name:supplierName(row.item.supplier),color:scColor(row.item.supplier),groups,profit:r2((t.profit||0)+(t.spare||0)),total:t.total};
}
function scData(){
  const families=scFamilies(),family=families.find(f=>f.key===scState.family)||families[0];
  if(!family)return {families,family:null,columns:[],shown:[]};
  scState.family=family.key;
  const columns=family.rows.slice().sort((a,b)=>a.item.supplier.localeCompare(b.item.supplier)).map(scColumn);
  let shown=columns.filter(c=>!scState.off.has(c.supplier));if(shown.length<2)shown=columns;
  return {families,family,columns,shown:shown.slice(0,4)};
}

/* grouped bars: one y axis from zero, 4px rounded data ends, a 2px surface gap between neighbours, values above each bar */
function scChart(shown){
  const W=920,H=380,L=44,R=12,T=30,B=44,plotW=W-L-R,plotH=H-T-B;
  const max=Math.max(1,...shown.flatMap(c=>c.groups)),step=[1,2,5,10,20,25,50,100,200,500,1000].find(s=>max/s<=5)||Math.ceil(max/5),top=Math.ceil(max*1.08/step)*step;
  const y=v=>T+plotH-v/top*plotH,band=plotW/SC_GROUPS.length,bar=Math.min(46,(band-44)/shown.length-3);
  const defs=`<defs>${shown.map(c=>`<linearGradient id="scg-${c.supplier}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.color}" stop-opacity=".78"/><stop offset="1" stop-color="${c.color}"/></linearGradient>`).join('')}</defs>`;
  const bands=SC_GROUPS.map((g,i)=>i%2?'':`<rect x="${L+i*band}" y="${T-12}" width="${band}" height="${plotH+12}" class="sc-band"/>`).join('');
  const grid=Array.from({length:Math.round(top/step)+1},(_,i)=>i*step).map(v=>`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" class="${v?'sc-grid':'sc-axis'}"/><text x="${L-8}" y="${y(v)+4}" text-anchor="end" class="sc-tick">${v}</text>`).join('');
  const bars=SC_GROUPS.map(([key,en,th],g)=>{
    const width=shown.length*(bar+3)-3,start=L+g*band+(band-width)/2,low=Math.min(...shown.map(c=>c.groups[g])),spread=shown.some(c=>c.groups[g]!==low);
    return `<g class="sc-group">`+shown.map((c,i)=>{
      const v=c.groups[g],x=start+i*(bar+3),h=Math.max(0,v/top*plotH),r=Math.min(7,h,bar/2),base=T+plotH,tip=base-h;
      const label=`${c.name} · ${wfText(en,th)} · ${cash(v)} ${wfText('THB / pc','บาท/ชิ้น')}`,best=spread&&v===low;
      return `<g class="sc-mark" tabindex="0" data-sc-tip="${esc(label)}" aria-label="${esc(label)}">${h?`<path d="M${x} ${base}V${tip+r}Q${x} ${tip} ${x+r} ${tip}H${x+bar-r}Q${x+bar} ${tip} ${x+bar} ${tip+r}V${base}Z" fill="url(#scg-${c.supplier})" data-sc-bar="${c.supplier}:${key}"/>`:''}<rect x="${x-1}" y="${T}" width="${bar+2}" height="${plotH}" fill="transparent"/><text x="${x+bar/2}" y="${tip-7}" text-anchor="middle" class="sc-value${best?' sc-best':''}">${cash(v)}</text></g>`;
    }).join('')+`</g><text x="${L+g*band+band/2}" y="${H-16}" text-anchor="middle" class="sc-cat">${esc(wfText(en,th))}</text>`;
  }).join('');
  return `<div class="sc-chart-wrap"><svg class="sc-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${wfText('Cost per piece by category for each supplier','ต้นทุนต่อชิ้นแยกหมวดของแต่ละ Supplier')}">${defs}${bands}${grid}${bars}</svg><div class="sc-tooltip" hidden></div></div>`;
}

function supplierCompareView(){
  if(portal!=='roki')return rfqDenied();
  const {families,family,columns,shown}=scData();
  const head=heading(wfText('Requests and purchase prices','คำขอและราคาซื้อ'),wfText('Compare suppliers','เปรียบเทียบ Supplier'),wfText('Cost structure of the same part quoted by 2–4 suppliers, in four main categories. Used for analysis and negotiation; suppliers never see each other’s figures.','โครงสร้างต้นทุนของชิ้นส่วนเดียวกันจาก Supplier 2–4 เจ้า แยก 4 หมวดหลัก ใช้วิเคราะห์และต่อรองราคา โดย Supplier ไม่เห็นข้อมูลของกันและกัน'),family?`<button type="button" class="button" data-action="print">${icon('download')}${wfText('Print / save PDF','พิมพ์ / บันทึก PDF')}</button><button type="button" class="button primary" data-sc-export>${icon('download')}${wfText('Export to Excel','ส่งออกเข้า Excel')}</button>`:'');
  if(!family)return head+`<div class="empty">${wfText('No part has quotations from two suppliers yet.','ยังไม่มีชิ้นส่วนที่มีใบเสนอราคาจาก Supplier 2 เจ้าขึ้นไป')}</div>`;
  const lowest=Math.min(...shown.map(c=>c.total));
  const filters=`<section class="panel sc-filters"><label class="reg-field"><span>${wfText('Part','ชิ้นส่วน')}</span><select data-sc-family>${families.map(f=>`<option value="${esc(f.key)}" ${f.key===family.key?'selected':''}>${esc(f.key+' · '+f.name+' — '+f.rows.length+' '+wfText('suppliers','Supplier'))}</option>`).join('')}</select></label><div class="sc-picks" role="group" aria-label="Suppliers">${columns.map(c=>`<label class="sc-pick"><input type="checkbox" data-sc-supplier="${c.supplier}" ${shown.includes(c)?'checked':''} ${columns.length<=2?'disabled':''}><i style="background:${c.color}"></i><span>${esc(c.name)}</span></label>`).join('')}</div></section>`;
  const tiles=`<div class="sc-tiles">${shown.map(c=>{const diff=r2(c.total-lowest);return `<div class="panel sc-tile"><span class="sc-name"><i style="background:${c.color}"></i>${esc(c.name)}</span><strong>฿${cash(c.total)}</strong><small class="${diff?'':'sc-best'}">${diff?`+${cash(diff)} (${(diff/lowest*100).toFixed(1)}%) ${wfText('above lowest','แพงกว่าราคาต่ำสุด')}`:`✓ ${wfText('Lowest unit price','ราคาต่อหน่วยต่ำสุด')}`}</small><select data-sc-quote="${c.item.id}" aria-label="${wfText('Quotation used','ใบเสนอราคาที่ใช้เทียบ')}">${c.quotes.map(q=>`<option value="${q.id}" ${q.id===c.q.id?'selected':''}>${esc(q.id+' · '+date(q.effective)+' · '+wfQuoteLabel(q.status,stageLabels[q.status]?.[0]||q.status))}</option>`).join('')}</select><a class="link-button" href="#quote/${c.q.id}">${wfText('Open quotation','เปิดใบเสนอราคา')}</a></div>`}).join('')}</div>`;
  const row=(label,values,strong)=>{const min=Math.min(...values);return `<tr class="${strong?'sc-strong':''}"><th scope="row">${label}</th>${values.map(v=>`<td class="num ${v===min&&values.some(x=>x!==min)?'sc-low':''}">${cash(v)}</td>`).join('')}<td class="num">${cash(r2(Math.max(...values)-min))}</td></tr>`};
  const table=`<section class="panel"><div class="panel-title"><h2>${wfText('Figures (THB per piece)','ตัวเลข (บาทต่อชิ้น)')}</h2><small>${wfText('Green = lowest in the row','สีเขียว = ต่ำสุดในแถว')}</small></div><div class="table-wrap"><table class="data-table sc-table" data-no-sort><thead><tr><th>${wfText('Cost category','หมวดต้นทุน')}</th>${shown.map(c=>`<th class="num"><i style="background:${c.color}"></i>${esc(c.name)}</th>`).join('')}<th class="num">${wfText('Spread','ส่วนต่างสูง-ต่ำ')}</th></tr></thead><tbody>${SC_GROUPS.map(([,en,th],g)=>row(wfText(en,th),shown.map(c=>c.groups[g]))).join('')}${row(wfText('Profit & spare part','กำไรและค่าอะไหล่'),shown.map(c=>c.profit))}${row(wfText('Unit price','ราคาต่อหน่วย'),shown.map(c=>c.total),true)}</tbody></table></div></section>`;
  return head+filters+tiles+`<section class="panel sc-panel" data-sc-panel><div class="panel-title"><div><h2>${wfText('Cost structure','โครงสร้างต้นทุน')} · ${esc(family.key)}</h2><small>${wfText('THB per piece','บาทต่อชิ้น')}</small></div><div class="sc-legend">${shown.map(c=>`<span><i style="background:${c.color}"></i>${esc(c.name)}</span>`).join('')}</div></div>${scChart(shown)}</section>`+table;
}
function scExport(){
  const {family,shown}=scData();if(!family)return;
  const n=v=>Math.round(v*100)/100;
  const rows=[['Part',family.key,family.name],[],['Cost category (THB / pc)',...shown.map(c=>c.name)],['Quotation',...shown.map(c=>c.q.id)],['Effective',...shown.map(c=>c.q.effective)],...SC_GROUPS.map(([,en],g)=>[en,...shown.map(c=>n(c.groups[g]))]),['Profit & spare part',...shown.map(c=>n(c.profit))],['Unit price',...shown.map(c=>n(c.total))]];
  const blob=xlsxTable('Supplier comparison',rows,{bold:[0,2,rows.length-1],widths:[30,...shown.map(()=>22)]}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='webpark-supplier-comparison-'+family.key.replace(/[^\w-]+/g,'_')+'-'+TODAY+'.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
}
document.addEventListener('change',e=>{
  const el=e.target;if(route().split('/')[0]!==SC_ROUTE)return;
  if(el.matches('[data-sc-family]')){scState.family=el.value;scState.off.clear();return render()}
  if(el.matches('[data-sc-quote]')){scState.quote[el.dataset.scQuote]=el.value;return render()}
  if(el.matches('[data-sc-supplier]')){
    const left=[...document.querySelectorAll('[data-sc-supplier]:checked')].length;
    if(left<2){el.checked=true;return toast(wfText('Compare at least two suppliers.','ต้องเปรียบเทียบอย่างน้อย 2 Supplier'))}
    el.checked?scState.off.delete(el.dataset.scSupplier):scState.off.add(el.dataset.scSupplier);return render();
  }
});
document.addEventListener('click',e=>{if(e.target.closest?.('[data-sc-export]'))scExport()});
function scTip(e){
  const mark=e.target.closest?.('[data-sc-tip]'),wrap=e.target.closest?.('.sc-chart-wrap'),tip=document.querySelector('.sc-tooltip');
  if(!tip)return;if(!mark||!wrap){tip.hidden=true;return}
  const box=wrap.getBoundingClientRect(),at=mark.getBoundingClientRect();
  tip.textContent=mark.dataset.scTip;tip.hidden=false;
  tip.style.left=Math.max(0,Math.min(box.width-tip.offsetWidth,(e.clientX??at.x+at.width/2)-box.x-tip.offsetWidth/2))+'px';
  tip.style.top=Math.max(0,(e.clientY??at.y)-box.y-tip.offsetHeight-12)+'px';
}
document.addEventListener('pointermove',scTip);document.addEventListener('focusin',scTip);
