'use strict';
/* Plan-value analytics. Approved price intervals are integrated over calendar months;
   yearly / two-year quantities are spread across 12 / 24 months. No purchase actuals are implied. */
const FinanceDash=(()=>{
 const states=new Map(),DAY=86400000;
 const categories=[
  ['material','Material','วัตถุดิบ','#3278d6'],['components','Components','ชิ้นส่วนย่อย','#7558c6'],
  ['process','Process','กระบวนการผลิต','#20a29a'],['packing','Packaging','บรรจุภัณฑ์','#eda43b'],
  ['transport','Transport','ค่าขนส่ง','#e37454'],['tooling','Tooling / equipment','แม่พิมพ์ / อุปกรณ์','#548ba1'],
  ['profit','Profit & admin','กำไรและค่าบริหาร','#c17cb3'],['spare','Spare parts','ค่าอะไหล่','#91a65c'],
  ['adjustment','Formula adjustment','ส่วนปรับยอดตามสูตร','#94a3b8'],['unallocated','Unallocated cost','ต้นทุนที่ยังแยกหมวดไม่ได้','#a9b6c8']
 ];
 const text=(en,th)=>wfText(en,th),iso=d=>d.toISOString().slice(0,10);
 const valid=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&iso(new Date(s+'T00:00:00Z'))===s;
 const day=s=>Date.parse(s+'T00:00:00Z'),shift=(s,n)=>iso(new Date(day(s)+n*DAY));
 const month=s=>s.slice(0,7)+'-01';
 const moveMonth=(s,n)=>{const d=new Date(day(month(s)));d.setUTCMonth(d.getUTCMonth()+n);return iso(d)};
 const monthEnd=s=>shift(moveMonth(s,1),-1),days=(a,b)=>Math.round((day(b)-day(a))/DAY)+1;
 const yearBack=s=>{const y=Number(s.slice(0,4))-1,m=s.slice(5,7),last=Number(monthEnd(`${y}-${m}-01`).slice(8));return `${y}-${m}-${String(Math.min(Number(s.slice(8)),last)).padStart(2,'0')}`};
 const defaults=()=>({from:TODAY.slice(0,4)+'-01-01',to:TODAY.slice(0,4)+'-12-31',group:'month',chart:'total',compare:'previous',supplier:'',format:'',stage:'mass',category:'',type:'',query:'',detail:'parts',page:1});
 function state(){const key=portal+':'+user.id;if(!states.has(key))states.set(key,defaults());return states.get(key)}
 function validate(s){if(!valid(s.from)||!valid(s.to))return text('Choose a valid start and end date.','เลือกวันที่เริ่มต้นและสิ้นสุดให้ถูกต้อง');if(s.from>s.to)return text('The start date must not be after the end date.','วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด');if((Number(s.to.slice(0,4))-Number(s.from.slice(0,4)))*12+Number(s.to.slice(5,7))-Number(s.from.slice(5,7))>=120)return text('Choose a range of up to 10 years.','เลือกช่วงข้อมูลไม่เกิน 10 ปี');return ''}
 function previousRange(s){
  if(s.compare==='none')return null;
  if(s.compare==='year')return {from:yearBack(s.from),to:yearBack(s.to)};
  const n=(Number(s.to.slice(0,4))-Number(s.from.slice(0,4)))*12+Number(s.to.slice(5,7))-Number(s.from.slice(5,7))+1;
  return s.from===month(s.from)&&s.to===monthEnd(s.to)?{from:moveMonth(s.from,-n),to:shift(s.from,-1)}:{from:shift(s.from,-days(s.from,s.to)),to:shift(s.from,-1)};
 }
 const category=(key)=>{const c=categories.find(c=>c[0]===key);return c?{key,label:text(c[1],c[2]),color:c[3]}:{key,label:key.replace(/^custom:/,''),color:'#7f91aa'}};
 const money=n=>(n<0?'-':'')+'฿'+cash(Math.abs(n)),signed=n=>(n>0?'+':'')+money(n),pct=(n,d)=>d?100*n/d:null;
 const short=n=>{const a=Math.abs(n);return (n<0?'-':'')+(a>=1e9?(a/1e9).toFixed(1)+'B':a>=1e6?(a/1e6).toFixed(1)+'M':a>=1000?(a/1000).toFixed(a<10000?1:0)+'k':a.toFixed(0))};
 function costBreakdown(q,cache){
  if(cache.has(q))return cache.get(q);
  const result={values:{},missing:false};
  try{
   if(!q.costs)throw new Error('No cost form');
   const t=totals(q.costs);for(const s of sectionsOf(q.costs)){const key=['equipment','investment'].includes(s.key)?'tooling':categories.some(c=>c[0]===s.key)?s.key:'custom:'+s.key;result.values[key]=(result.values[key]||0)+Number(t.sections[s.key]?.value||0)}
   result.values.profit=Number(t.profit||0);result.values.spare=Number(t.spare||0);
   const gap=Number(q.total)-Object.values(result.values).reduce((a,b)=>a+b,0);if(Math.abs(gap)>1e-8)result.values.adjustment=gap;
   if(Object.values(result.values).some(v=>!Number.isFinite(v)))throw new Error('Invalid cost breakdown');
  }catch{result.values={unallocated:Number(q.total)};result.missing=true}
  cache.set(q,result);return result;
 }
 function eligible(s){
  const query=s.query.trim().toLowerCase();
  return currentItems().filter(i=>itemStage(i)!=='rfq'&&(!s.stage||itemStage(i)===s.stage)&&(!s.supplier||i.supplier===s.supplier)&&(!s.format||i.format===s.format)&&(!s.type||partTypeOf(i)?.id===s.type)&&(!query||[i.code,i.name].some(v=>String(v||'').toLowerCase().includes(query))));
 }
 function aggregate(s,items,quotes,cache){
  const result={total:0,quantity:0,categories:{},periods:[],parts:[],segments:[],savings:0,increases:0,baselineValue:0,comparedValue:0,issues:{noPrice:new Set(),noPlan:new Set(),fallbackPlan:new Set(),inferredPeriod:new Set(),noBreakdown:new Set()}};
  const periods=new Map(),parts=new Map();
  for(let m=month(s.from);m<=s.to;m=moveMonth(m,1)){
   const key=s.group==='quarter'?m.slice(0,4)+'-Q'+(Math.floor((Number(m.slice(5,7))-1)/3)+1):m.slice(0,7);
   if(!periods.has(key)){const first=s.group==='quarter'?m.slice(0,4)+'-'+String(Math.floor((Number(m.slice(5,7))-1)/3)*3+1).padStart(2,'0')+'-01':m;periods.set(key,{key,from:first<s.from?s.from:first,to:(s.group==='quarter'?shift(moveMonth(first,3),-1):monthEnd(first))>s.to?s.to:(s.group==='quarter'?shift(moveMonth(first,3),-1):monthEnd(first)),total:0,categories:{}})}
  }
  for(const item of items){
   const list=quotes.filter(q=>q.item===item.id).sort(approvedOrder);
   for(let m=month(s.from);m<=s.to;m=moveMonth(m,1)){
    const from=m<s.from?s.from:m,to=monthEnd(m)>s.to?s.to:monthEnd(m),end=shift(to,1);
    const points=[...new Set([from,end,...list.flatMap(q=>[q.effective,valid(q.ending)?shift(q.ending,1):null]).filter(d=>d&&d>from&&d<end)])].sort();
    for(let n=0;n<points.length-1;n++){
     const start=points[n],stop=shift(points[n+1],-1),at=list.findLastIndex(q=>q.effective<=start),q=list[at];
     if(!q||(valid(q.ending)&&q.ending<start)){result.issues.noPrice.add(item.id);continue}
     const quantity=q.quantity??item.qty,period=q.qtyPeriod||item.qtyPeriod||defaultQtyPeriod({...item,...q.itemSnapshot});
     if(!Number.isFinite(Number(quantity))||!(Number(quantity)>0)||!['month','year','2years'].includes(period)){result.issues.noPlan.add(item.id);continue}
     if(q.quantity==null)result.issues.fallbackPlan.add(item.id);if(!q.qtyPeriod&&!item.qtyPeriod)result.issues.inferredPeriod.add(item.id);
     const volume=Number(quantity)/(period==='year'?12:period==='2years'?24:1)*days(start,stop)/days(m,monthEnd(m));
     const breakdown=costBreakdown(q,cache);if(breakdown.missing)result.issues.noBreakdown.add(item.id);
     const unit=s.category?(breakdown.values[s.category]||0):Number(q.total),amount=unit*volume;
     if(s.category&&Math.abs(unit)<1e-12)continue;
     const prior=list[at-1]||q.baseline&&{...q.baseline,total:q.baseline.total};
     const priorCosts=prior&&s.category?costBreakdown(prior,cache):null;
     const baseValue=prior?(s.category?(priorCosts.missing?null:priorCosts.values[s.category]||0):Number(prior.total)):!s.category&&q.previous!=null?Number(q.previous):null;
     const baseline=baseValue!=null&&Number.isFinite(baseValue)?baseValue:null;
     const impact=baseline==null?null:(unit-baseline)*volume;
     const key=s.group==='quarter'?m.slice(0,4)+'-Q'+(Math.floor((Number(m.slice(5,7))-1)/3)+1):m.slice(0,7),bucket=periods.get(key);
     if(!parts.has(item.id))parts.set(item.id,{item,total:0,quantity:0,impact:0,compared:0,hasBaseline:false,low:unit,high:unit,quotes:new Set(),categories:{}});
     const part=parts.get(item.id);part.total+=amount;part.quantity+=volume;part.low=Math.min(part.low,unit);part.high=Math.max(part.high,unit);part.quotes.add(q.id);bucket.total+=amount;result.total+=amount;result.quantity+=volume;
     const values=s.category?{[s.category]:unit}:breakdown.values;
     for(const [key,value] of Object.entries(values)){const v=value*volume;result.categories[key]=(result.categories[key]||0)+v;bucket.categories[key]=(bucket.categories[key]||0)+v;part.categories[key]=(part.categories[key]||0)+v}
     if(impact!=null){part.hasBaseline=true;part.impact+=impact;part.compared+=amount;result.baselineValue+=baseline*volume;result.comparedValue+=amount;result.savings+=Math.max(0,-impact);result.increases+=Math.max(0,impact)}
     result.segments.push({item:item.id,quote:q.id,from:start,to:stop,quantity:volume,unit,amount,impact});
    }
   }
  }
  result.parts=[...parts.values()].sort((a,b)=>b.total-a.total);result.periods=[...periods.values()];
  result.suppliers=groupParts(result.parts,p=>p.item.supplier,id=>supplierName(id));result.types=groupParts(result.parts,p=>partTypeOf(p.item)?.id||'other',id=>partTypeName(PART_TYPES.find(t=>t.id===id),true));
  return result;
 }
 function groupParts(parts,key,label){const map=new Map();for(const p of parts){const id=key(p);if(!map.has(id))map.set(id,{id,label:label(id),total:0,impact:0,count:0});const row=map.get(id);row.total+=p.total;row.impact+=p.impact;row.count++}return [...map.values()].sort((a,b)=>b.total-a.total)}
 function calculate(s=state()){
  const error=validate(s);if(error)return {error};
  const items=eligible(s),quotes=visibleQuotes().filter(q=>q.status==='Approved'&&valid(q.effective)&&Number.isFinite(Number(q.total))&&Number(q.total)>=0),cache=new Map(),current=aggregate(s,items,quotes,cache),range=previousRange(s),previous=range?aggregate({...s,...range},items,quotes,cache):null;
  return {error:'',state:s,current,previous,range,change:previous?.total?pct(current.total-previous.total,previous.total):null};
 }
 function preset(key){const s=state(),y=TODAY.slice(0,4),q=Math.floor((Number(TODAY.slice(5,7))-1)/3)*3+1;let from,to;
  if(key==='month'){from=month(TODAY);to=monthEnd(TODAY)}else if(key==='quarter'){from=y+'-'+String(q).padStart(2,'0')+'-01';to=shift(moveMonth(from,3),-1)}else if(key==='ytd'){from=y+'-01-01';to=TODAY}else if(key==='12months'){from=moveMonth(TODAY,-11);to=monthEnd(TODAY)}else{from=y+'-01-01';to=y+'-12-31'}Object.assign(s,{from,to,page:1});
 }
 const option=(value,label,chosen)=>`<option value="${esc(value)}" ${value===chosen?'selected':''}>${esc(label)}</option>`;
 const field=(key,label,content)=>`<label class="fd-field"><span>${label}</span>${content}</label>`;
 function controls(s){
  const select=(key,options)=>`<select data-fd-filter="${key}">${options.map(([v,l])=>option(v,l,s[key])).join('')}</select>`;
  const supplierOptions=[['',text('All suppliers','Supplier ทั้งหมด')],...suppliers.filter(x=>portal==='roki'||x.id===user.supplier).map(x=>[x.id,x.name])];
  const custom=state().category&&!categories.some(c=>c[0]===state().category)?[[state().category,category(state().category).label]]:[];
  return `<section class="fd-filters"><div class="fd-presets"><span>${icon('clock')}${text('Date range','ช่วงข้อมูล')}</span>${[['month','This month','เดือนนี้'],['quarter','This quarter','ไตรมาสนี้'],['year','This year','ปีนี้'],['ytd','Year to date','สะสมถึงวันนี้'],['12months','12 months','12 เดือน']].map(([k,en,th])=>`<button type="button" data-fd-preset="${k}">${text(en,th)}</button>`).join('')}<button type="button" data-fd-reset class="fd-reset">${text('Reset filters','ล้างตัวกรอง')}</button></div>
  <div class="fd-filter-grid">${field('from',text('From','ตั้งแต่'),`<input type="date" data-fd-filter="from" value="${esc(s.from)}">`)}${field('to',text('To','ถึงวันที่'),`<input type="date" data-fd-filter="to" value="${esc(s.to)}">`)}${field('group',text('Group by','แสดงผล'),select('group',[['month',text('Monthly','รายเดือน')],['quarter',text('Quarterly','รายไตรมาส')]]))}${field('compare',text('Compare with','เทียบกับ'),select('compare',[['previous',text('Previous period','งวดก่อนหน้า')],['year',text('Same period last year','ช่วงเดียวกันปีก่อน')],['none',text('No comparison','ไม่เปรียบเทียบ')]]))}${portal==='roki'?field('supplier','Supplier',select('supplier',supplierOptions)):''}</div>
  <details class="fd-more" ${s.format||s.category||s.type||s.query||s.stage!=='mass'?'open':''}><summary>${icon('filter')}${text('More filters','ตัวกรองเพิ่มเติม')} ${s.format||s.category||s.type||s.query||s.stage!=='mass'?`<b>${text('Applied','ใช้อยู่')}</b>`:''}</summary><div class="fd-filter-grid fd-extra-grid">${field('format',text('Form','ประเภทฟอร์ม'),select('format',[['',text('All formats','ทุกประเภท')],['Single Part',text('Single Part','ชิ้นส่วน')],['Assembly',text('Assembly','ชุดประกอบ')]]))}${field('stage',text('Part stage','สถานะชิ้นส่วน'),select('stage',[['mass','Mass Production'],['newpart','New Part'],['',text('All except RFQ','ทั้งหมด ยกเว้น RFQ')]]))}${field('category',text('Cost category','หมวดค่าใช้จ่าย'),select('category',[['',text('All categories','ทุกหมวดค่าใช้จ่าย')],...categories.map(c=>[c[0],text(c[1],c[2])]),...custom]))}${field('type',text('Work type','ประเภทงาน'),select('type',[['',text('All work types','ทุกประเภทงาน')],...PART_TYPES.map(t=>[t.id,partTypeName(t,true)])]))}${field('query',text('Part search','ค้นหาชิ้นส่วน'),`<input type="search" data-fd-query value="${esc(s.query)}" placeholder="${text('Code or name','รหัสหรือชื่อชิ้นส่วน')}">`)}</div></details></section>`;
 }
 function metric(label,value,sub,tone='',ico='chart'){const numeric=Number(value.replace(/[฿,+]/g,'')),compact=value.includes('฿')&&Number.isFinite(numeric)?(numeric<0?'-':'')+'฿'+short(Math.abs(numeric)):value;return `<article class="fd-metric ${tone}"><span class="fd-metric-icon">${icon(ico)}</span><small>${label}</small><strong aria-label="${esc(value)}" title="${esc(value)}"><span class="fd-number-full" aria-hidden="true">${value}</span><span class="fd-number-short" aria-hidden="true">${compact}</span></strong><p>${sub}</p></article>`}
 function panel(title,sub,body,cls='',extra=''){return `<section class="fd-panel ${cls}"><header><div><h2>${title}</h2><p>${sub}</p></div>${extra}</header>${body}</section>`}
 function periodLabel(p,withYear=false){
  const year=p.key.slice(0,4);
  if(p.key.includes('-Q'))return text('Q'+p.key.slice(-1),'ไตรมาส '+p.key.slice(-1))+(withYear?' '+year:'');
  const en=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],th=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'],i=Number(p.key.slice(5,7))-1;
  return text(en[i],th[i])+(withYear?' '+year.slice(-2):'');
 }
 function trend(r,s){
  const rows=r.periods,stacked=s.chart==='breakdown',keys=Object.keys(r.categories).filter(k=>Math.abs(r.categories[k])>1e-8),width=Math.max(700,rows.length*62+72),height=275,L=48,R=24,T=35,B=39;
  const max=Math.max(0,...rows.map(p=>stacked?Object.values(p.categories).reduce((n,v)=>n+Math.max(0,v),0):p.total)),min=Math.min(0,...rows.map(p=>stacked?Object.values(p.categories).reduce((n,v)=>n+Math.min(0,v),0):p.total));
  const raw=(max-min||4)/4,power=10**Math.floor(Math.log10(raw)),tick=[1,2,2.5,3,5,10].find(n=>n*power>=raw)*power,high=Math.ceil((max||tick)/tick)*tick,low=Math.floor(min/tick)*tick;
  const unit=Math.max(max,Math.abs(min))>=1e6?1e6:Math.max(max,Math.abs(min))>=1000?1000:1,unitLabel=unit===1e6?text('million THB','ล้านบาท'):unit===1000?text('thousand THB','พันบาท'):text('THB','บาท');
  const number=(v,digits=2)=>(v/unit).toLocaleString('en-US',{maximumFractionDigits:digits,minimumFractionDigits:digits}),y=v=>T+(high-v)/(high-low)*(height-T-B),step=(width-L-R)/rows.length,bw=Math.min(36,step*.58),manyYears=new Set(rows.map(p=>p.key.slice(0,4))).size>1;
  const grids=Array.from({length:Math.round((high-low)/tick)+1},(_,i)=>{const v=low+i*tick;return `<g><line x1="${L}" x2="${width-R}" y1="${y(v)}" y2="${y(v)}" stroke="${v===0?'#d5e1ee':'#e8eef5'}" ${v===0?'':'stroke-dasharray="3 5"'}/><text x="${L-12}" y="${y(v)+4}" text-anchor="end">${number(v,2).replace(/\.00$/,'').replace(/(\.\d)0$/,'$1')}</text></g>`}).join('');
  const bars=rows.map((p,i)=>{
   let up=0,down=0;const x=L+step*(i+.5)-bw/2,label=periodLabel(p,manyYears),full=periodLabel(p,true)+' · '+money(p.total);
   const shapes=stacked?keys.map(k=>{const v=p.categories[k]||0,base=v>=0?up:down;if(v>=0)up+=v;else down+=v;return `<rect x="${x}" y="${Math.min(y(base),y(base+v))}" width="${bw}" height="${Math.abs(y(base)-y(base+v))}" rx="2" fill="${category(k).color}" data-fd-segment="${esc(category(k).label+' · '+money(v))}"/>`}).join(''):`<rect data-fd-total-bar x="${x}" y="${Math.min(y(0),y(p.total))}" width="${bw}" height="${Math.abs(y(0)-y(p.total))}" rx="4" fill="${p.total<0?'#d08a65':'#4b8bd2'}"/>`;
   const valueY=p.total<0?Math.min(height-B+16,y(stacked?down:p.total)+16):y(stacked?up:p.total)-10;
   return `<g data-fd-period="${p.from}/${p.to}" data-fd-tip="${esc(full)}" tabindex="0" role="button" aria-label="${esc(full)}"><rect x="${x-8}" y="${T-20}" width="${bw+16}" height="${height-T-B+38}" fill="transparent"/>${shapes}<text class="fd-bar-value" x="${x+bw/2}" y="${valueY}" text-anchor="middle">${number(p.total)}</text><text class="fd-bar-month" x="${x+bw/2}" y="${height-11}" text-anchor="middle">${esc(label)}</text></g>`;
  }).join('');
  const peak=rows.reduce((a,b)=>b.total>a.total?b:a,rows[0]),average=r.total/rows.length;
  return `<div class="fd-trend-meta"><span>${text('Unit','หน่วย')}: <strong>${unitLabel}</strong></span><span>${manyYears?rows[0].key.slice(0,4)+' – '+rows.at(-1).key.slice(0,4):rows[0].key.slice(0,4)}</span>${rows.length>4?`<small class="fd-scroll-hint">${text('Scroll sideways to see all periods →','เลื่อนแนวนอนเพื่อดูครบทุกงวด →')}</small>`:''}</div><div class="fd-trend-wrap"><div class="fd-chart-scroll"><svg class="fd-trend ${rows.length<=4?'fd-trend-short':''}" viewBox="0 0 ${width} ${height}" style="min-width:${width}px" role="group" aria-label="${text('Estimated value over time','มูลค่าประมาณการตามเวลา')}">${grids}${bars}</svg></div><div class="fd-trend-tooltip" role="tooltip" hidden></div></div>${stacked?`<div class="fd-legend">${keys.map(k=>`<button type="button" data-fd-category="${esc(k)}"><i style="background:${category(k).color}"></i>${esc(category(k).label)}</button>`).join('')}</div>`:''}<div class="fd-trend-summary"><span>${text('Highest period','งวดสูงสุด')}<strong>${esc(periodLabel(peak,true))} · ${money(peak.total)}</strong></span><span>${text('Average per period','เฉลี่ยต่องวด')}<strong>${money(average)}</strong></span></div>`;
 }
 function categoryView(r){const rows=Object.entries(r.categories).filter(([,v])=>Math.abs(v)>1e-8).sort((a,b)=>b[1]-a[1]),max=Math.max(1,...rows.map(([,v])=>Math.abs(v)));return `<div class="fd-category-list">${rows.map(([k,v])=>`<button type="button" data-fd-category="${esc(k)}"><span><i style="background:${category(k).color}"></i>${esc(category(k).label)}<em>${pct(v,r.total)?.toFixed(1)||'0.0'}%</em></span><div class="fd-category-track"><i style="width:${Math.abs(v)/max*100}%;background:${category(k).color}"></i></div><strong>${money(v)}</strong></button>`).join('')}</div>`}
 function ranking(r,s){const rows=s.detail==='types'?r.types:r.suppliers,total=r.total;return `<div class="fd-ranks">${rows.slice(0,6).map((v,i)=>`<button type="button" data-fd-drill="${s.detail==='types'?'type':'supplier'}" data-value="${esc(v.id)}"><b>${String(i+1).padStart(2,'0')}</b><span><strong>${esc(v.label)}</strong><small>${v.count} ${text('part–supplier pairs','คู่ชิ้นส่วน–Supplier')}</small><i style="width:${rows[0]?.total>0?Math.max(0,v.total/rows[0].total*100):0}%"></i></span><em>${money(v.total)}<small>${pct(v.total,total)?.toFixed(1)||'0.0'}%</small></em></button>`).join('')}</div><div class="fd-concentration">${text('Top 3 share of estimated value','สัดส่วนมูลค่าของ 3 อันดับแรก')} <strong>${(pct(rows.slice(0,3).reduce((a,b)=>a+b.total,0),total)||0).toFixed(1)}%</strong></div>`}
 function impacts(r){const net=r.increases-r.savings,max=Math.max(1,r.savings,r.increases);return `<div class="fd-impact-total"><span>${text('Net price effect','ผลสุทธิจากการเปลี่ยนราคา')}</span><strong class="${net>0?'fd-up':net<0?'fd-down':''}">${signed(net)}</strong></div><div class="fd-impact-row"><span>${text('Savings from lower prices','ประหยัดจากราคาที่ลดลง')}</span><strong class="fd-down">−${money(r.savings)}</strong><i style="width:${r.savings/max*100}%;background:#2f9e78"></i></div><div class="fd-impact-row"><span>${text('Increase from higher prices','ต้นทุนเพิ่มจากราคาที่สูงขึ้น')}</span><strong class="fd-up">+${money(r.increases)}</strong><i style="width:${r.increases/max*100}%;background:#dc8460"></i></div><p class="fd-footnote">${text('Uses the selected period’s plan quantity for both prices. Items without a previous price are excluded from this effect.','ใช้ปริมาณแผนของงวดที่เลือกคูณทั้งราคาเดิมและใหม่ รายการที่ไม่มีราคาเดิมจะไม่รวมในผลส่วนนี้')}</p>`}
 function detailsTable(r,s){
  const rows=s.detail==='suppliers'?r.suppliers:s.detail==='types'?r.types:r.parts,count=rows.length,pages=Math.max(1,Math.ceil(count/12)),page=Math.min(Math.max(1,s.page),pages),shown=rows.slice((page-1)*12,page*12);
  const tabs=[['parts','Parts','ชิ้นส่วน'],['suppliers','Suppliers','Supplier'],['types','Work types','ประเภทงาน']].map(([k,en,th])=>`<button type="button" data-fd-detail="${k}" aria-pressed="${s.detail===k}">${text(en,th)}</button>`).join('');
  return `<div class="fd-detail-toolbar"><div class="fd-segmented">${tabs}</div><span>${count} ${text('rows','รายการ')} · ${text('Highest value first','เรียงมูลค่าสูงสุดก่อน')}</span></div><div class="table-wrap"><table class="data-table fd-detail-table" data-no-sort><thead><tr><th>${s.detail==='parts'?text('Part / Supplier','ชิ้นส่วน / Supplier'):s.detail==='types'?text('Work type','ประเภทงาน'):'Supplier'}</th>${s.detail==='parts'?`<th class="num">${text('Plan quantity in range','ปริมาณแผนในช่วง')}</th><th class="num">${s.category?text('Category cost / piece','ต้นทุนหมวด / ชิ้น'):text('Approved price / piece','ราคาที่อนุมัติ / ชิ้น')}</th>`:`<th class="num">${text('Part–supplier pairs','คู่ชิ้นส่วน–Supplier')}</th>`}<th class="num">${text('Estimated value','มูลค่าประมาณการ')}</th><th class="num">${text('Share','สัดส่วน')}</th><th class="num">${text('Price effect','ผลจากราคา')}</th></tr></thead><tbody>${shown.map(p=>`<tr><td>${s.detail==='parts'?`<a href="#part/${esc(p.item.id)}">${esc(p.item.code)}</a><small>${esc(p.item.name)} · ${esc(supplierName(p.item.supplier))}</small>`:`<button class="link-button" data-fd-drill="${s.detail==='types'?'type':'supplier'}" data-value="${esc(p.id)}">${esc(p.label)}</button>`}</td>${s.detail==='parts'?`<td class="num">${cash(p.quantity)}</td><td class="num">${money(p.low)}${Math.abs(p.high-p.low)>.005?' – '+money(p.high):''}<small>${p.quotes.size} ${text('price versions','เวอร์ชันราคา')}</small></td>`:`<td class="num">${p.count}</td>`}<td class="num"><strong>${money(p.total)}</strong></td><td class="num">${(pct(p.total,r.total)||0).toFixed(1)}%</td><td class="num ${p.impact>0?'fd-up':p.impact<0?'fd-down':''}">${s.detail==='parts'&&!p.hasBaseline?'—':signed(p.impact)}</td></tr>`).join('')||`<tr><td colspan="6" class="fd-empty">${text('No approved plan value in this range. Try another range or clear the filters.','ไม่มีมูลค่าแผนที่อนุมัติในช่วงนี้ ลองเปลี่ยนช่วงวันที่หรือล้างตัวกรอง')}</td></tr>`}</tbody></table></div><div class="fd-pagination"><span>${page} / ${pages}</span><button type="button" data-fd-page="${page-1}" ${page<=1?'disabled':''}>${text('Previous','ก่อนหน้า')}</button><button type="button" data-fd-page="${page+1}" ${page>=pages?'disabled':''}>${text('Next','ถัดไป')}</button></div>`;
 }
 function methodology(r){const i=r?.issues;return `<details class="fd-method"><summary>${icon('help')}${text('How these values are calculated & data coverage','วิธีคำนวณและความครอบคลุมข้อมูล')}</summary><div><p>${text('Estimated value = approved unit price × planned quantity allocated to the selected dates. This is an estimate excluding VAT, based on approved quotations, not purchase orders or invoices.','มูลค่าประมาณการ = ราคาต่อหน่วยที่อนุมัติ × ปริมาณผลิตตามแผนที่จัดสรรให้ช่วงวันที่เลือก เป็นประมาณการไม่รวม VAT อ้างอิงใบเสนอราคาที่อนุมัติ ไม่ใช่ยอดซื้อจริงจาก PO หรือใบแจ้งหนี้')}</p><p>${text('Monthly plans are allocated to that month; annual / two-year plans are divided by 12 / 24. Partial months are prorated by calendar days. Each part–supplier pair uses one effective approved price at a time, respects ending dates and excludes RFQ.','แผนรายเดือนใช้ปริมาณของเดือนนั้น แผนรายปี / 2 ปีหาร 12 / 24 และเฉลี่ยตามวันปฏิทินเมื่อเลือกไม่เต็มเดือน แต่ละคู่ชิ้นส่วน–Supplier ใช้ราคาที่อนุมัติและมีผลเพียงใบเดียวในแต่ละช่วง เคารพวันสิ้นสุดราคาและไม่รวม RFQ')}</p><p>${text('Quantities belong to each part–supplier pair, preferring the quotation plan and falling back to the part master. If one production plan is shared by multiple suppliers, allocate each supplier’s share in the source data first.','ปริมาณแผนคิดแยกต่อคู่ชิ้นส่วน–Supplier โดยใช้ปริมาณในใบเสนอราคาก่อน แล้วจึงใช้ข้อมูลชิ้นส่วน ถ้าแผนผลิตเดียวกันแบ่งซื้อหลาย Supplier ต้องระบุปริมาณส่วนแบ่งของแต่ละรายในข้อมูลต้นทางก่อน')}</p><p>${text('Previous period uses the preceding matching number of full months, or the same number of days for a custom partial-month range. Price effect compares each used quotation with its preceding approved price at the current plan volume.','งวดก่อนหน้าใช้จำนวนเดือนเต็มที่เท่ากัน หรือจำนวนวันเท่ากันสำหรับช่วงกำหนดเองที่ไม่เต็มเดือน ผลจากราคาเทียบแต่ละใบกับราคาที่อนุมัติก่อนหน้า โดยตรึงปริมาณแผนของงวดปัจจุบัน')}</p>${i?`<ul><li>${i.noPrice.size} ${text('pairs have dates without an effective approved price; those dates are excluded.','คู่มีบางวันที่ไม่มีราคาที่อนุมัติและมีผล จึงไม่รวมวันเหล่านั้น')}</li><li>${i.noPlan.size} ${text('pairs have missing / invalid plan quantity and are excluded.','คู่มีปริมาณแผนไม่ครบหรือใช้ไม่ได้ จึงไม่รวมช่วงนั้น')}</li><li>${i.fallbackPlan.size} ${text('pairs use plan quantity from the part master.','คู่ใช้ปริมาณแผนจากข้อมูลชิ้นส่วน')}</li><li>${i.inferredPeriod.size} ${text('pairs use the form’s default quantity period.','คู่ใช้รอบปริมาณเริ่มต้นตามประเภทฟอร์ม')}</li><li>${i.noBreakdown.size} ${text('pairs have a price but no usable breakdown, shown as unallocated cost.','คู่มีราคาแต่แยกต้นทุนไม่ได้ แสดงเป็นหมวดต้นทุนที่ยังแยกไม่ได้')}</li></ul>`:''}</div></details>`}
 function view(){
  const s=state(),result=calculate(s),r=result.current;
  const head=`<div class="fd-heading"><div><p>${text('PROCUREMENT ANALYTICS','วิเคราะห์มูลค่าจัดซื้อ')}</p><h1>${text('Plan value & cost insights','มูลค่าและโครงสร้างต้นทุน')}</h1><span>${text('See where the value goes, what changed, and which suppliers and parts drive it.','ดูเงินอยู่ที่หมวดไหน เปลี่ยนจากเดิมเท่าไร และ Supplier หรือชิ้นส่วนใดมีผลสูง')}</span></div><button type="button" class="button primary" data-fd-export ${result.error||!r?.parts.length?'disabled':''}>${icon('download')}${text('Export Excel','ส่งออก Excel')}</button></div>`;
  const badge=`<div class="fd-basis">${icon('chart')}<strong>${text('Plan estimate','มูลค่าประมาณการ')}</strong><span>${text('Approved price × planned volume · THB · excluding VAT','ราคาที่อนุมัติ × ปริมาณผลิตตามแผน · บาท · ไม่รวม VAT')}</span></div>`;
  if(result.error)return `<div class="fd-dashboard">${head}${badge}${controls(s)}<div class="fd-error" role="alert">${result.error}</div>${methodology()}</div>`;
  const change=result.change,net=r.increases-r.savings,compareText=result.previous?`${date(result.range.from)} – ${date(result.range.to)}`:text('Comparison disabled','ไม่ได้เปิดเปรียบเทียบ'),hasBaseline=r.parts.some(p=>p.hasBaseline);
  const cards=metric(s.category?category(s.category).label:text('Estimated purchase value','มูลค่าจัดซื้อประมาณการ'),money(r.total),`${date(s.from)} – ${date(s.to)}`,'fd-featured')+metric(text('Change vs comparison period','เปลี่ยนแปลงจากงวดเปรียบเทียบ'),change==null?'—':(change>0?'+':'')+change.toFixed(1)+'%',result.previous?money(result.previous.total)+' · '+compareText+' · '+result.previous.parts.length+' '+text('part–supplier pairs','คู่ชิ้นส่วน–Supplier'):compareText,change>0?'fd-up':change<0?'fd-down':'','compare')+metric(text('Net effect from price changes','ผลสุทธิจากการเปลี่ยนราคา'),hasBaseline?signed(net):'—',hasBaseline?text('Same plan volume · increase minus savings','ตรึงปริมาณแผน · ต้นทุนเพิ่มหักส่วนประหยัด'):text('No previous approved price to compare','ไม่มีราคาเดิมที่ใช้เทียบได้'),net>0?'fd-up':net<0?'fd-down':'','chart')+metric(text('Suppliers / parts covered','Supplier / ชิ้นส่วนที่นำมาคิด'),r.suppliers.length+' / '+r.parts.length,text('Part–supplier pairs with approved price and plan volume','คู่ชิ้นส่วน–Supplier ที่มีราคาอนุมัติและปริมาณแผน'),'','box');
  const rankTabs=`<div class="fd-segmented"><button type="button" data-fd-detail="suppliers" aria-pressed="${s.detail!=='types'}">Supplier</button><button type="button" data-fd-detail="types" aria-pressed="${s.detail==='types'}">${text('Work type','ประเภทงาน')}</button></div>`;
  return `<div class="fd-dashboard" data-financial-dashboard>${head}${badge}${controls(s)}<div class="fd-metrics">${cards}</div><div class="fd-grid">${panel(text('Value over time','แนวโน้มมูลค่าตามเวลา'),text('Hover for the exact amount · click a bar to explore that period','ชี้แท่งเพื่อดูยอดเต็ม · คลิกเพื่อดูรายละเอียดของงวดนั้น'),trend(r,s),'fd-wide',`<div class="fd-segmented fd-chart-switch" role="group" aria-label="${text('Chart view','รูปแบบกราฟ')}"><button type="button" data-fd-chart="total" aria-pressed="${s.chart!=='breakdown'}">${text('Total value','ยอดรวม')}</button><button type="button" data-fd-chart="breakdown" aria-pressed="${s.chart==='breakdown'}">${text('By category','แยกหมวด')}</button></div>`)}${panel(text('Cost mix','สัดส่วนค่าใช้จ่าย'),text('All categories reconcile to approved price','รวมทุกหมวดตรงกับราคาที่อนุมัติ'),categoryView(r),'fd-narrow')}${panel(text('Where the value is concentrated','มูลค่ากระจุกตัวอยู่ที่ไหน'),text('Highest value first · click to drill down','เรียงมูลค่าสูงสุด · คลิกเพื่อดูเฉพาะกลุ่ม'),ranking(r,s),'fd-half',rankTabs)}${panel(text('Price increases & savings','ราคาที่เพิ่มขึ้นและส่วนประหยัด'),text('Price effect at the selected plan volume','ผลจากราคาบนปริมาณแผนที่เลือก'),impacts(r),'fd-half')}</div>${panel(text('Explore the numbers','เจาะรายละเอียดตัวเลข'),text('Filters apply to every chart, summary and exported row','ตัวกรองใช้กับทุกกราฟ ยอดสรุป และทุกรายการในไฟล์ส่งออก'),detailsTable(r,s),'fd-details')}${methodology(r)}</div>`;
 }
 function exportExcel(){
  const result=calculate();if(result.error||!result.current.parts.length)return;const {current:r,state:s,previous,range}=result;
  const rows=[[text('Estimated procurement value','มูลค่าจัดซื้อประมาณการ')],[text('From','ตั้งแต่'),s.from,text('To','ถึง'),s.to],[text('Basis','ฐานคำนวณ'),text('Approved price x allocated plan volume; THB excluding VAT; not purchase actuals.','ราคาที่อนุมัติ x ปริมาณแผนที่จัดสรร; บาท ไม่รวม VAT; ไม่ใช่ยอดซื้อจริง')],['Supplier',s.supplier?supplierName(s.supplier):portal==='supplier'?supplierName(user.supplier):text('All','ทั้งหมด')],[text('Filters','ตัวกรอง'),s.format||'All',s.stage||'All except RFQ',s.category?category(s.category).label:'All categories',s.type||'All types',s.query],[],[text('Estimated value','มูลค่าประมาณการ'),r.total],[text('Comparison value','มูลค่างวดเปรียบเทียบ'),previous?.total??'',range?.from||'',range?.to||''],[text('Savings','ส่วนประหยัด'),r.savings],[text('Price increase','ต้นทุนเพิ่มจากราคา'),r.increases],[],[text('Period','งวด'),text('From','ตั้งแต่'),text('To','ถึง'),text('Estimated value','มูลค่าประมาณการ'),...Object.keys(r.categories).map(k=>category(k).label)],...r.periods.map(p=>[p.key,p.from,p.to,p.total,...Object.keys(r.categories).map(k=>p.categories[k]||0)]),[],[text('Cost category','หมวดค่าใช้จ่าย'),text('Estimated value','มูลค่าประมาณการ')],...Object.entries(r.categories).map(([k,v])=>[category(k).label,v]),[],['Supplier',text('Estimated value','มูลค่าประมาณการ'),text('Part–supplier pairs','คู่ชิ้นส่วน–Supplier')],...r.suppliers.map(p=>[p.label,p.total,p.count]),[],[text('Work type','ประเภทงาน'),text('Estimated value','มูลค่าประมาณการ')],...r.types.map(p=>[p.label,p.total]),[],[text('Part','ชิ้นส่วน'),'Supplier',text('Plan quantity','ปริมาณแผน'),text('Low unit price','ราคาต่อหน่วยต่ำสุด'),text('High unit price','ราคาต่อหน่วยสูงสุด'),text('Estimated value','มูลค่าประมาณการ'),text('Price effect','ผลจากราคา')],...r.parts.map(p=>[p.item.code,supplierName(p.item.supplier),p.quantity,p.low,p.high,p.total,p.hasBaseline?p.impact:'']),[],[text('Source quotation','ใบเสนอราคาต้นทาง'),text('Part','ชิ้นส่วน'),text('From','ตั้งแต่'),text('To','ถึง'),text('Allocated plan quantity','ปริมาณแผนที่จัดสรร'),text('Unit cost','ต้นทุนต่อหน่วย'),text('Estimated value','มูลค่าประมาณการ')],...r.segments.map(p=>[p.quote,db.items.find(i=>i.id===p.item)?.code||p.item,p.from,p.to,p.quantity,p.unit,p.amount])];
  const blob=xlsxTable('Plan value',rows,{bold:[0,11],widths:[28,45,22,22,25,24,25]}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`webpark-plan-value-${s.from}-${s.to}.xlsx`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 document.addEventListener('change',e=>{const key=e.target.dataset?.fdFilter;if(!key)return;const s=state();if(key==='supplier'&&portal!=='roki')return;s[key]=e.target.value;s.page=1;render()});
 document.addEventListener('input',e=>{if(!e.target.matches?.('[data-fd-query]'))return;const pos=e.target.selectionStart;state().query=e.target.value;state().page=1;render();const replacement=document.querySelector('[data-fd-query]');replacement?.focus();try{replacement?.setSelectionRange(pos,pos)}catch{}});
 function action(b){
  const s=state();if(b.hasAttribute('data-fd-export'))return exportExcel();
  if(b.hasAttribute('data-fd-reset'))Object.assign(s,defaults());
  else if(b.dataset.fdPreset)preset(b.dataset.fdPreset);
  else if(b.dataset.fdPeriod){const [from,to]=b.dataset.fdPeriod.split('/');Object.assign(s,{from,to,page:1})}
  else if(b.dataset.fdCategory){s.category=s.category===b.dataset.fdCategory?'':b.dataset.fdCategory;s.page=1}
  else if(b.dataset.fdDrill){if(b.dataset.fdDrill==='supplier'&&portal!=='roki')return;s[b.dataset.fdDrill]=b.dataset.value;s.page=1}
  else if(b.dataset.fdDetail){s.detail=b.dataset.fdDetail;s.page=1}
  else if(['total','breakdown'].includes(b.dataset.fdChart))s.chart=b.dataset.fdChart;
  else if(b.dataset.fdPage)s.page=Number(b.dataset.fdPage);
  render();
 }
 const actions='[data-fd-preset],[data-fd-reset],[data-fd-export],[data-fd-period],[data-fd-category],[data-fd-drill],[data-fd-detail],[data-fd-chart],[data-fd-page]';
 document.addEventListener('click',e=>{const b=e.target.closest?.(actions);if(b){e.preventDefault();action(b)}});
 document.addEventListener('keydown',e=>{const b=e.target.closest?.('[data-fd-period]');if(b&&['Enter',' '].includes(e.key)){e.preventDefault();action(b)}});
 function trendTip(e){
  const b=e.target.closest?.('[data-fd-tip]'),tip=document.querySelector('.fd-trend-tooltip');if(!tip)return;
  if(!b){tip.hidden=true;return}
  const wrap=b.closest('.fd-trend-wrap'),box=wrap.getBoundingClientRect(),at=b.getBoundingClientRect(),segment=e.target.closest?.('[data-fd-segment]');
  tip.textContent=b.dataset.fdTip+(segment?' · '+segment.dataset.fdSegment:'');tip.hidden=false;
  tip.style.left=Math.max(8,Math.min(box.width-tip.offsetWidth-8,(e.clientX??at.x+at.width/2)-box.x-tip.offsetWidth/2))+'px';
  tip.style.top=Math.max(0,(e.clientY??at.y)-box.y-tip.offsetHeight-10)+'px';
 }
 document.addEventListener('pointermove',trendTip);document.addEventListener('focusin',trendTip);
 document.addEventListener('focusout',e=>{if(e.target.closest?.('[data-fd-tip]')){const tip=document.querySelector('.fd-trend-tooltip');if(tip)tip.hidden=true}});
 document.addEventListener('pointerout',e=>{const wrap=e.target.closest?.('.fd-trend-wrap');if(wrap&&!wrap.contains(e.relatedTarget)){const tip=wrap.querySelector('.fd-trend-tooltip');if(tip)tip.hidden=true}});
 return {view,state,calculate,previousRange,defaults};
})();
