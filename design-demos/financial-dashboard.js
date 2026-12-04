'use strict';
/* Plan-value analytics. Approved price intervals are integrated over calendar months;
   yearly / two-year quantities are spread across 12 / 24 months. No purchase actuals are implied. */
const FinanceDash=(()=>{
 const states=new Map(),DAY=86400000;
 /* five cost groups for the charts and filters; each keeps the cost-form sections it is made of, shown as sub-lines */
 const categories=[
  ['materials','Materials & parts','วัตถุดิบและชิ้นส่วน','#3278d6',['material','components']],
  ['manufacturing','Manufacturing','ค่าการผลิต','#20a29a',['process']],
  ['tooling','Tooling & spares','แม่พิมพ์และอะไหล่','#7558c6',['tooling','spare']],
  ['logistics','Packing & transport','บรรจุและขนส่ง','#eda43b',['packing','transport']],
  ['overhead','Profit & overhead','กำไรและค่าบริหาร','#c17cb3',['profit','adjustment']],
  ['other','Other','อื่น ๆ','#a9b6c8',['unallocated']]
 ];
 const lines={material:['Raw material','วัตถุดิบ'],components:['Components','ชิ้นส่วนย่อย'],process:['Process','กระบวนการผลิต'],tooling:['Mould / equipment','แม่พิมพ์ / อุปกรณ์'],spare:['Spare parts','ค่าอะไหล่'],packing:['Packaging','บรรจุภัณฑ์'],transport:['Transport','ค่าขนส่ง'],profit:['Profit & admin','กำไรและค่าบริหาร'],adjustment:['Formula adjustment','ส่วนปรับยอดตามสูตร'],unallocated:['Not broken down','ยังแยกหมวดไม่ได้']};
 const groupOf=k=>categories.find(c=>c[4].includes(k))?.[0]||'other';
 const lineLabel=k=>lines[k]?wfText(lines[k][0],lines[k][1]):k.replace(/^custom:/,'');
 const text=(en,th)=>wfText(en,th),iso=d=>d.toISOString().slice(0,10);
 const valid=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&iso(new Date(s+'T00:00:00Z'))===s;
 const day=s=>Date.parse(s+'T00:00:00Z'),shift=(s,n)=>iso(new Date(day(s)+n*DAY));
 const month=s=>s.slice(0,7)+'-01';
 const moveMonth=(s,n)=>{const d=new Date(day(month(s)));d.setUTCMonth(d.getUTCMonth()+n);return iso(d)};
 const monthEnd=s=>shift(moveMonth(s,1),-1),days=(a,b)=>Math.round((day(b)-day(a))/DAY)+1;
 const yearBack=s=>{const y=Number(s.slice(0,4))-1,m=s.slice(5,7),last=Number(monthEnd(`${y}-${m}-01`).slice(8));return `${y}-${m}-${String(Math.min(Number(s.slice(8)),last)).padStart(2,'0')}`};
 const defaults=()=>({from:TODAY.slice(0,4)+'-01-01',to:TODAY.slice(0,4)+'-12-31',group:'month',compare:'previous',supplier:'',format:'',stage:'mass',category:'',type:'',query:'',detail:'parts',focus:'',custom:false,page:1});
 function state(){const key=portal+':'+user.id;if(!states.has(key))states.set(key,defaults());return states.get(key)}
 function validate(s){if(!valid(s.from)||!valid(s.to))return text('Choose a valid start and end date.','เลือกวันที่เริ่มต้นและสิ้นสุดให้ถูกต้อง');if(s.from>s.to)return text('The start date must not be after the end date.','วันที่เริ่มต้นต้องไม่เกินวันที่สิ้นสุด');if((Number(s.to.slice(0,4))-Number(s.from.slice(0,4)))*12+Number(s.to.slice(5,7))-Number(s.from.slice(5,7))>=120)return text('Choose a range of up to 10 years.','เลือกช่วงข้อมูลไม่เกิน 10 ปี');return ''}
 function previousRange(s){
  if(s.compare==='none')return null;
  if(s.compare==='year')return {from:yearBack(s.from),to:yearBack(s.to)};
  const n=(Number(s.to.slice(0,4))-Number(s.from.slice(0,4)))*12+Number(s.to.slice(5,7))-Number(s.from.slice(5,7))+1;
  return s.from===month(s.from)&&s.to===monthEnd(s.to)?{from:moveMonth(s.from,-n),to:shift(s.from,-1)}:{from:shift(s.from,-days(s.from,s.to)),to:shift(s.from,-1)};
 }
 const category=(key)=>{const c=categories.find(c=>c[0]===key);return c?{key,label:text(c[1],c[2]),color:c[3]}:{key,label:lineLabel(key),color:'#7f91aa'}};
 const money=n=>(n<0?'-':'')+'฿'+cash(Math.abs(n)),signed=n=>(n>0?'+':'')+money(n),pct=(n,d)=>d?100*n/d:null;
 /* display unit from the average size of what one chart draws (all its bars, not only the largest), so a small cost group shows
    as 349 thousand THB rather than 0.35 million THB. Every chart uses the same rule; the exact baht amount stays in the tooltip. */
 const UNITS=[[1e6,'million THB','ล้านบาท'],[1e3,'thousand THB','พันบาท'],[1,'THB','บาท']];
 function unitFor(values){
  const list=values.map(v=>Math.abs(Number(v))).filter(v=>Number.isFinite(v)&&v>0),average=list.length?list.reduce((a,b)=>a+b,0)/list.length:0;
  const [size,en,th]=UNITS.find(([u])=>average>=u)||UNITS[2],scaledAverage=average/size;
  return {size,average,label:text(en,th),digits:scaledAverage>=100?0:scaledAverage>=10?1:2};
 }
 /* chart amounts carry their unit as a suffix: k = thousand THB, M = million THB */
 const suffix=u=>u.size===1e6?'M':u.size===1e3?'k':'';
 const inUnit=(v,u,digits=u.digits)=>(v/u.size).toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})+suffix(u);
 const unitNote=u=>`<span class="fd-unit" data-fd-unit="${u.size}">${text('Unit','หน่วย')}: <strong>${u.label}</strong></span>`;
 const short=n=>{const a=Math.abs(n);return (n<0?'-':'')+(a>=1e9?(a/1e9).toFixed(1)+'B':a>=1e6?(a/1e6).toFixed(1)+'M':a>=1000?(a/1000).toFixed(a<10000?1:0)+'k':a.toFixed(0))};
 function costBreakdown(q,cache){
  if(cache.has(q))return cache.get(q);
  const result={values:{},lines:{},missing:false},fine=result.lines;
  try{
   if(!q.costs)throw new Error('No cost form');
   const t=totals(q.costs);for(const s of sectionsOf(q.costs)){const key=['equipment','investment'].includes(s.key)?'tooling':lines[s.key]?s.key:'custom:'+s.key;fine[key]=(fine[key]||0)+Number(t.sections[s.key]?.value||0)}
   fine.profit=Number(t.profit||0);fine.spare=Number(t.spare||0);
   const gap=Number(q.total)-Object.values(fine).reduce((a,b)=>a+b,0);if(Math.abs(gap)>1e-8)fine.adjustment=gap;
   if(Object.values(fine).some(v=>!Number.isFinite(v)))throw new Error('Invalid cost breakdown');
  }catch{result.lines={unallocated:Number(q.total)};result.missing=true}
  for(const [k,v] of Object.entries(result.lines))result.values[groupOf(k)]=(result.values[groupOf(k)]||0)+v;
  cache.set(q,result);return result;
 }
 function eligible(s){
  const query=s.query.trim().toLowerCase();
  return currentItems().filter(i=>itemStage(i)!=='rfq'&&(!s.stage||itemStage(i)===s.stage)&&(!s.supplier||i.supplier===s.supplier)&&(!s.format||i.format===s.format)&&(!s.type||partTypeOf(i)?.id===s.type)&&(!query||[i.code,i.name].some(v=>String(v||'').toLowerCase().includes(query))));
 }
 function aggregate(s,items,quotes,cache){
  const result={total:0,quantity:0,categories:{},lines:{},periods:[],parts:[],segments:[],savings:0,increases:0,baselineValue:0,comparedValue:0,issues:{noPrice:new Set(),noPlan:new Set(),fallbackPlan:new Set(),inferredPeriod:new Set(),noBreakdown:new Set()}};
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
     for(const [k,v] of Object.entries(breakdown.lines))if(!s.category||groupOf(k)===s.category)result.lines[k]=(result.lines[k]||0)+v*volume;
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
 function groupParts(parts,key,label){const map=new Map();for(const p of parts){const id=key(p);if(!map.has(id))map.set(id,{id,label:label(id),total:0,impact:0,count:0,categories:{}});const row=map.get(id);row.total+=p.total;row.impact+=p.impact;row.count++;for(const [k,v] of Object.entries(p.categories))row.categories[k]=(row.categories[k]||0)+v}return [...map.values()].sort((a,b)=>b.total-a.total)}
 function calculate(s=state()){
  const error=validate(s);if(error)return {error};
  const items=eligible(s),quotes=visibleQuotes().filter(q=>q.status==='Approved'&&valid(q.effective)&&Number.isFinite(Number(q.total))&&Number(q.total)>=0),cache=new Map(),current=aggregate(s,items,quotes,cache),range=previousRange(s),previous=range?aggregate({...s,...range},items,quotes,cache):null;
  /* like for like: the % compares only part–supplier pairs that have a plan value in both periods, so parts that entered
     or left the plan do not read as a price or volume change. Those are counted apart (added / ended). */
  let like=null;
  if(previous){
   const before=new Map(previous.parts.map(p=>[p.item.id,p.total])),now=new Map(current.parts.map(p=>[p.item.id,p.total]));
   const same=[...now.keys()].filter(id=>before.has(id)),sum=(m,ids)=>ids.reduce((a,id)=>a+m.get(id),0);
   const added=[...now.keys()].filter(id=>!before.has(id)),ended=[...before.keys()].filter(id=>!now.has(id));
   like={pairs:same.length,current:sum(now,same),previous:sum(before,same),added:added.length,addedValue:sum(now,added),ended:ended.length,endedValue:sum(before,ended)};
  }
  /* like for like per period: the pairs priced in both periods, and the value of pairs new (current) or ended (comparison) */
  if(previous){
   const keyOf=d=>s.group==='quarter'?d.slice(0,4)+'-Q'+(Math.floor((Number(d.slice(5,7))-1)/3)+1):d.slice(0,7);
   const byPeriod=agg=>{const m=new Map();for(const g of agg.segments){const k=keyOf(g.from);if(!m.has(k))m.set(k,new Map());const x=m.get(k);x.set(g.item,(x.get(g.item)||0)+g.amount)}return m};
   const now=byPeriod(current),before=byPeriod(previous);
   current.periods.forEach((p,i)=>{
    const a=now.get(p.key)||new Map(),b=before.get(previous.periods[i]?.key)||new Map(),both=[...a.keys()].filter(id=>b.has(id)),sum=(m,ids)=>ids.reduce((t,id)=>t+m.get(id),0);
    p.like={current:sum(a,both),previous:sum(b,both),added:sum(a,[...a.keys()].filter(id=>!b.has(id))),ended:sum(b,[...b.keys()].filter(id=>!a.has(id))),pairs:both.length};
   });
   /* the range figure adds up the period-by-period comparison, so a pair that started part-way through the comparison
      range is compared only over the periods it had a price in both */
   const total=k=>current.periods.reduce((t,p)=>t+p.like[k],0);
   Object.assign(like,{current:total('current'),previous:total('previous'),addedValue:total('added'),endedValue:total('ended')});
  }
  return {error:'',state:s,current,previous,range,like,change:like?.previous?pct(like.current-like.previous,like.previous):null};
 }
 /* the date range a preset button stands for; the button whose range is in use shows as pressed */
 function presetRange(key){const y=TODAY.slice(0,4),q=Math.floor((Number(TODAY.slice(5,7))-1)/3)*3+1;
  if(key==='month')return {from:month(TODAY),to:monthEnd(TODAY)};
  if(key==='quarter'){const from=y+'-'+String(q).padStart(2,'0')+'-01';return {from,to:shift(moveMonth(from,3),-1)}}
  if(key==='12months')return {from:moveMonth(TODAY,-11),to:monthEnd(TODAY)};
  return {from:y+'-01-01',to:y+'-12-31'};
 }
 /* The date range as a period: a type (month / quarter / year), then which one (month or quarter, and the year),
    with ‹ › to step one period. A range typed in the From / To fields that is not one whole period shows as "custom". */
 const MONTHS_EN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],MONTHS_TH=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
 function periodOf(s){
  if(s.custom){const m=Number(s.from.slice(5,7));return {type:'custom',year:Number(s.from.slice(0,4)),month:m,quarter:Math.ceil(m/3)}}
  const year=Number(s.from.slice(0,4)),m=Number(s.from.slice(5,7)),first=s.from.slice(8)==='01';
  if(first&&s.to===monthEnd(s.from))return {type:'month',year,month:m,quarter:Math.ceil(m/3)};
  if(first&&m%3===1&&s.to===shift(moveMonth(s.from,3),-1))return {type:'quarter',year,month:m,quarter:(m+2)/3};
  if(s.from===year+'-01-01'&&s.to===year+'-12-31')return {type:'year',year,month:1,quarter:1};
  return {type:'custom',year,month:m,quarter:Math.ceil(m/3)};
 }
 function periodRange(p){
  const y=String(p.year);
  if(p.type==='month'){const from=y+'-'+String(p.month).padStart(2,'0')+'-01';return {from,to:monthEnd(from)}}
  if(p.type==='quarter'){const from=y+'-'+String((p.quarter-1)*3+1).padStart(2,'0')+'-01';return {from,to:shift(moveMonth(from,3),-1)}}
  return {from:y+'-01-01',to:y+'-12-31'};
 }
 function stepPeriod(p,n){
  if(p.type==='year')return {...p,year:p.year+n};
  if(p.type==='quarter'){const q=p.quarter-1+n;return {...p,year:p.year+Math.floor(q/4),quarter:((q%4)+4)%4+1}}
  const m=p.month-1+n;return {...p,year:p.year+Math.floor(m/12),month:((m%12)+12)%12+1};
 }
 /* switching type keeps the moment in view: today when it lies in the range, otherwise the range's first day */
 function periodFrom(type,s){
  const at=TODAY>=s.from&&TODAY<=s.to?TODAY:s.from,m=Number(at.slice(5,7));
  return {type,year:Number(at.slice(0,4)),month:m,quarter:Math.ceil(m/3)};
 }
 function setPeriod(p){Object.assign(state(),periodRange(p),{custom:false,page:1})}
 function periodYears(p){
  const first=Math.min(2023,...visibleQuotes().map(q=>Number(String(q.effective||'').slice(0,4))).filter(Number.isFinite).filter(y=>y>2000)),last=Number(TODAY.slice(0,4))+1;
  const years=[];for(let y=Math.min(first,p.year);y<=Math.max(last,p.year);y++)years.push(y);return years;
 }
 function periodPicker(s){
  const p=periodOf(s),types=[['month','Month','เดือน'],['quarter','Quarter','ไตรมาส'],['year','Year','ปี'],['custom','Custom','กำหนดเอง']];
  const now=p.type!=='custom'&&(()=>{const r=periodRange(periodFrom(p.type,{from:TODAY,to:TODAY}));return r.from===s.from&&r.to===s.to})();
  const sel=(key,options,value,label)=>`<select data-fd-pick="${key}" aria-label="${esc(label)}">${options.map(([v,l])=>`<option value="${v}" ${v===value?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
  const which=p.type==='month'?sel('month',MONTHS_TH.map((th,i)=>[i+1,text(MONTHS_EN[i],th)]),p.month,text('Month','เดือน')):p.type==='quarter'?sel('quarter',[1,2,3,4].map(q=>[q,text('Q'+q,'ไตรมาส '+q)]),p.quarter,text('Quarter','ไตรมาส')):'';
  const pick=p.type==='custom'?`<div class="fd-period-dates"><label><span>${text('From','ตั้งแต่')}</span><input type="date" data-fd-filter="from" value="${esc(s.from)}"></label><i>–</i><label><span>${text('To','ถึง')}</span><input type="date" data-fd-filter="to" value="${esc(s.to)}"></label></div>`:`<div class="fd-period-pick"><button type="button" data-fd-step="-1" aria-label="${text('Previous period','งวดก่อนหน้า')}">‹</button>${which}${sel('year',periodYears(p).map(y=>[y,text(String(y),String(y))]),p.year,text('Year','ปี'))}<button type="button" data-fd-step="1" aria-label="${text('Next period','งวดถัดไป')}">›</button></div>`;
  return `<div class="fd-presets fd-period" data-fd-period-type="${p.type}"><span>${icon('clock')}${text('Period','ช่วงข้อมูล')}</span><div class="fd-period-types" role="group">${types.map(([k,en,th])=>`<button type="button" data-fd-ptype="${k}" aria-pressed="${p.type===k}">${text(en,th)}</button>`).join('')}</div>${pick}${p.type!=='custom'?`<span class="fd-period-range">${esc(date(s.from))} – ${esc(date(s.to))}</span>`:''}${p.type!=='custom'&&!now?`<button type="button" class="fd-period-now" data-fd-now>${text('Back to current','กลับมาช่วงปัจจุบัน')}</button>`:''}<button type="button" data-fd-reset class="fd-reset">${text('Reset filters','ล้างตัวกรอง')}</button></div>`;
 }
 const option=(value,label,chosen)=>`<option value="${esc(value)}" ${value===chosen?'selected':''}>${esc(label)}</option>`;
 const field=(key,label,content)=>`<label class="fd-field"><span>${label}</span>${content}</label>`;
 function controls(s){
  const select=(key,options)=>`<select data-fd-filter="${key}">${options.map(([v,l])=>option(v,l,s[key])).join('')}</select>`;
  const supplierOptions=[['',text('All suppliers','Supplier ทั้งหมด')],...suppliers.filter(x=>portal==='roki'||x.id===user.supplier).map(x=>[x.id,x.name])];
  const custom=state().category&&!categories.some(c=>c[0]===state().category)?[[state().category,category(state().category).label]]:[];
  const presets=periodPicker(s);
  /* a Supplier sees only the date range: the other filters are WEBPARK's analysis */
  if(portal!=='roki')return `<section class="fd-filters fd-filters-lite">${presets}</section>`;
  return `<section class="fd-filters">${presets}
  <div class="fd-filter-grid fd-main-grid">${field('group',text('Group by','แสดงผล'),select('group',[['month',text('Monthly','รายเดือน')],['quarter',text('Quarterly','รายไตรมาส')]]))}${field('compare',text('Compare with','เทียบกับ'),select('compare',[['previous',text('Previous period','งวดก่อนหน้า')],['year',text('Same period last year','ช่วงเดียวกันปีก่อน')],['none',text('No comparison','ไม่เปรียบเทียบ')]]))}${portal==='roki'?field('supplier','Supplier',select('supplier',supplierOptions)):''}</div>
  <details class="fd-more" ${s.format||s.category||s.type||s.query||s.stage!=='mass'?'open':''}><summary>${icon('filter')}${text('More filters','ตัวกรองเพิ่มเติม')} ${s.format||s.category||s.type||s.query||s.stage!=='mass'?`<b>${text('Applied','ใช้อยู่')}</b>`:''}</summary><div class="fd-filter-grid fd-extra-grid">${field('format',text('Form','ประเภทฟอร์ม'),select('format',[['',text('All formats','ทุกประเภท')],['Single Part',text('Single Part','ชิ้นส่วน')],['Assembly',text('Assembly','ชุดประกอบ')]]))}${field('stage',text('Part stage','สถานะชิ้นส่วน'),select('stage',[['mass','Mass Production'],['newpart','New Part'],['',text('All except RFQ','ทั้งหมด ยกเว้น RFQ')]]))}${field('category',text('Cost group','กลุ่มค่าใช้จ่าย'),select('category',[['',text('All cost groups','ทุกกลุ่มค่าใช้จ่าย')],...categories.map(c=>[c[0],text(c[1],c[2])]),...custom]))}${field('type',text('Work type','ประเภทงาน'),select('type',[['',text('All work types','ทุกประเภทงาน')],...PART_TYPES.map(t=>[t.id,partTypeName(t,true)])]))}${field('query',text('Part search','ค้นหาชิ้นส่วน'),`<input type="search" data-fd-query value="${esc(s.query)}" placeholder="${text('Code or name','รหัสหรือชื่อชิ้นส่วน')}">`)}</div></details></section>`;
 }
 /* what the like-for-like % is based on, and what entered or left the plan, so the figure cannot be read as a price rise */
 function likeNote(result,compareText){
  const l=result.like;if(!l)return compareText;
  const parts=[`${text('Same parts, period by period','ชิ้นส่วนเดิม เทียบงวดต่องวด')}: ${money(l.previous)} → ${money(l.current)}`,compareText];
  if(l.addedValue>0.005)parts.push(`<span class="fd-like-added" data-fd-like-added="${l.added}">+${money(l.addedValue)} ${text('from new pairs','จากคู่ใหม่')}${l.added?` (${l.added})`:''}</span>`);
  if(l.endedValue>0.005)parts.push(`<span class="fd-like-ended" data-fd-like-ended="${l.ended}">−${money(l.endedValue)} ${text('ended','หมดราคา')}${l.ended?` (${l.ended})`:''}</span>`);
  return parts.join(' · ');
 }
 function metric(label,value,sub,tone='',ico='chart'){const numeric=Number(value.replace(/[฿,+]/g,'')),compact=value.includes('฿')&&Number.isFinite(numeric)?(numeric<0?'-':'')+'฿'+short(Math.abs(numeric)):value;return `<article class="fd-metric ${tone}"><span class="fd-metric-icon">${icon(ico)}</span><small>${label}</small><strong aria-label="${esc(value)}" title="${esc(value)}"><span class="fd-number-full" aria-hidden="true">${value}</span><span class="fd-number-short" aria-hidden="true">${compact}</span></strong><p>${sub}</p></article>`}
 function panel(title,sub,body,cls='',extra=''){return `<section class="fd-panel ${cls}"><header><div><h2>${title}</h2><p>${sub}</p></div>${extra}</header>${body}</section>`}
 function periodLabel(p,withYear=false){
  const year=p.key.slice(0,4);
  if(p.key.includes('-Q'))return text('Q'+p.key.slice(-1),'ไตรมาส '+p.key.slice(-1))+(withYear?' '+year:'');
  const en=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],th=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'],i=Number(p.key.slice(5,7))-1;
  return text(en[i],th[i])+(withYear?' '+year.slice(-2):'');
 }
 /* Value over time: one bar per period in the selected range, nothing else. One month = one bar.
    The tooltip carries the exact amount and its cost-group split. */
 function trend(r,s,result={}){
  const rows=r.periods;
  const width=Math.max(690,rows.length*52+72),height=330,L=48,R=24,T=35,B=39;
  const max=Math.max(0,...rows.map(p=>p.total)),min=Math.min(0,...rows.map(p=>p.total));
  const raw=(max-min||4)/4,power=10**Math.floor(Math.log10(raw)),tick=[1,2,2.5,3,5,10].find(n=>n*power>=raw)*power,high=Math.ceil((max||tick)/tick)*tick,low=Math.floor(min/tick)*tick;
  const u=unitFor(rows.map(p=>p.total));
  const number=(v,digits=u.digits)=>inUnit(v,u,digits),y=v=>T+(high-v)/(high-low)*(height-T-B),step=(width-L-R)/rows.length,bw=Math.min(rows.length<=2?72:rows.length<=6?52:36,step*.58),manyYears=new Set(rows.map(p=>p.key.slice(0,4))).size>1;
  const grids=Array.from({length:Math.round((high-low)/tick)+1},(_,i)=>{const v=low+i*tick;return `<g><line x1="${L}" x2="${width-R}" y1="${y(v)}" y2="${y(v)}" stroke="${v===0?'#d5e1ee':'#e8eef5'}" ${v===0?'':'stroke-dasharray="3 5"'}/><text x="${L-12}" y="${y(v)+4}" text-anchor="end">${number(v,2).replace(/\.00(?=[kM]?$)/,'').replace(/(\.\d)0(?=[kM]?$)/,'$1')}</text></g>`}).join('');
  const split=p=>Object.entries(p.categories||{}).filter(([,v])=>Math.abs(v)>1e-8).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${category(k).label} ${(pct(v,p.total)||0).toFixed(0)}%`).join(' · ');
  const bars=rows.map((p,i)=>{
   const center=L+step*(i+.5),x=center-bw/2,label=periodLabel(p,manyYears||rows.length===1);
   const full=`${periodLabel(p,true)} · ${money(p.total)}${split(p)?` · ${split(p)}`:''}`;
   return `<g data-fd-period="${p.from}/${p.to}" data-fd-tip="${esc(full)}" tabindex="0" role="button" aria-label="${esc(full)}"><rect x="${center-step/2}" y="${T-20}" width="${step}" height="${height-T-B+38}" fill="transparent"/><rect data-fd-total-bar x="${x}" y="${Math.min(y(0),y(p.total))}" width="${bw}" height="${Math.abs(y(0)-y(p.total))}" rx="4" fill="${p.total<0?'#d08a65':'#4b8bd2'}"/><text class="fd-bar-value" data-fd-value="${p.total}" x="${center}" y="${p.total<0?Math.min(height-B+16,y(p.total)+16):y(p.total)-10}" text-anchor="middle">${number(p.total)}</text><text class="fd-bar-month" x="${center}" y="${height-11}" text-anchor="middle">${esc(label)}</text></g>`;
  }).join('');
  const peak=rows.reduce((a,b)=>b.total>a.total?b:a,rows[0]),average=r.total/rows.length;
  const summary=`<span>${text(rows.length>1?'Highest period':'Selected period',rows.length>1?'งวดสูงสุด':'งวดที่เลือก')}<strong>${esc(periodLabel(peak,true))} · ${money(peak.total)}</strong></span>${rows.length>1?`<span>${text('Average per period','เฉลี่ยต่องวด')}<strong>${money(average)}</strong></span>`:''}`;
  return `<div class="fd-trend-meta"><span class="fd-unit" data-fd-unit="${u.size}">${text('Unit','หน่วย')}: <strong>${u.label}</strong></span><span>${manyYears?rows[0].key.slice(0,4)+' – '+rows.at(-1).key.slice(0,4):rows[0].key.slice(0,4)}</span>${rows.length>12?`<small class="fd-scroll-hint">${text('Scroll sideways to see all periods →','เลื่อนแนวนอนเพื่อดูครบทุกงวด →')}</small>`:''}</div><div class="fd-trend-wrap"><div class="fd-chart-scroll"><svg class="fd-trend ${rows.length<=12?'fd-trend-fit ':''}${rows.length<=4?'fd-trend-short':''}" viewBox="0 0 ${width} ${height}" style="min-width:${width}px" role="group" aria-label="${text('Estimated value over time','มูลค่าประมาณการตามเวลา')}">${grids}${bars}</svg></div><div class="fd-trend-tooltip" role="tooltip" hidden></div></div><div class="fd-trend-summary">${summary}</div>`;
 }

 /* every filter in use, as removable chips above the table: what the numbers below are based on */
 /* Cost mix: a donut of the cost groups (≤ 6 parts) with a legend that carries name, value and share.
    Slices and legend rows filter the dashboard; the tooltip lists the quotation lines behind each group. */
 function categoryView(r,s){
  const rows=Object.entries(r.categories).filter(([,v])=>Math.abs(v)>1e-8).sort((a,b)=>b[1]-a[1]),u=unitFor(rows.map(([,v])=>v));
  if(!rows.length)return `<p class="fd-empty">${text('No cost value in this date range and filters.','ไม่มีมูลค่าค่าใช้จ่ายในช่วงวันที่และตัวกรองนี้')}</p>`;
  const linesOf=k=>Object.entries(r.lines).filter(([line,value])=>groupOf(line)===k&&Math.abs(value)>1e-8).sort((a,b)=>b[1]-a[1]);
  const tip=(k,v)=>`${category(k).label} · ${money(v)} · ${(pct(v,r.total)||0).toFixed(1)}%${linesOf(k).length?' — '+linesOf(k).map(([line,value])=>`${lineLabel(line)} ${money(value)}`).join(' · '):''}`;
  const positive=rows.filter(([,v])=>v>0),sum=positive.reduce((a,[,v])=>a+v,0)||1,R=74,C=2*Math.PI*R,gap=positive.length>1?2.5:0;let at=0;
  const slices=positive.map(([k,v])=>{const len=v/sum*C,dash=Math.max(.5,len-gap),seg=`<circle data-fd-category="${esc(k)}" data-fd-tip="${esc(tip(k,v))}" tabindex="-1" class="fd-donut-slice${s.category===k?' is-on':''}" r="${R}" cx="100" cy="100" fill="none" stroke="${category(k).color}" stroke-width="28" stroke-dasharray="${dash} ${C-dash}" stroke-dashoffset="${-at}" transform="rotate(-90 100 100)"/>`;at+=len;return seg}).join('');
  const totalLabel=text(s.category?'Selected cost group':'Total estimated value',s.category?'เฉพาะหมวดที่เลือก':'มูลค่าประมาณการรวม');
  return `<div class="fd-cost-mix" data-fd-cost-mix><div class="fd-trend-wrap fd-donut-wrap"><svg class="fd-donut" viewBox="0 0 200 200" role="img" aria-label="${esc(text('Cost mix','สัดส่วนค่าใช้จ่าย'))}"><circle r="${R}" cx="100" cy="100" fill="none" stroke="#eef3f8" stroke-width="28"/>${slices}</svg><div class="fd-mix-total"><span>${totalLabel}</span><strong title="${esc(money(r.total))}">฿${short(r.total)}</strong><small>${esc(date(s.from))} – ${esc(date(s.to))}</small></div><div class="fd-trend-tooltip" role="tooltip" hidden></div></div><div class="fd-mix-columns"><span>${text('Cost group','หมวดค่าใช้จ่าย')}</span>${unitNote(u)}</div><div class="fd-category-list">${rows.map(([k,v])=>{
   const share=pct(v,r.total)||0,parts=linesOf(k);
   return `<button type="button" data-fd-category="${esc(k)}" data-fd-tip="${esc(tip(k,v))}" aria-pressed="${s.category===k}" aria-label="${esc(category(k).label+' · '+money(v)+' · '+share.toFixed(1)+'% · '+text('Click to filter','คลิกเพื่อกรอง'))}"><span class="fd-category-heading"><span class="fd-category-name"><i style="background:${category(k).color}"></i><b>${esc(category(k).label)}</b></span><em>${share.toFixed(1)}%</em><strong data-fd-value="${v}">${inUnit(v,u)}</strong></span><span class="fd-category-meter"><span class="fd-category-track"><i style="width:${Math.min(100,Math.abs(share))}%;background:${category(k).color}"></i></span></span><span class="fd-category-lines" hidden>${parts.map(([line,value])=>`<span><span>${esc(lineLabel(line))}</span><b>${inUnit(value,u)}</b></span>`).join('')}</span></button>`;
  }).join('')}</div><p class="fd-mix-basis">${text('Approved costs × planned volume · not actual payments · click a group to filter','ต้นทุนที่อนุมัติ × ปริมาณแผน · ไม่ใช่ยอดจ่ายจริง · คลิกหมวดเพื่อกรอง')}</p></div>`;
 }
 /* Concentration: a horizontal bar chart of the top suppliers / work types, plus how much the top 3 hold */
 function ranking(r,s){
  const rows=s.detail==='types'?r.types:r.suppliers,total=r.total,top=rows.slice(0,6),rest=rows.slice(6).reduce((a,b)=>a+b.total,0),u=unitFor(top.map(v=>v.total)),max=Math.max(1e-9,...top.map(v=>v.total));
  if(!top.length)return `<p class="fd-empty">${text('No value in this range.','ไม่มีมูลค่าในช่วงนี้')}</p>`;
  const top3=pct(rows.slice(0,3).reduce((a,b)=>a+b.total,0),total)||0;
  const bar=(v,i)=>`<button type="button" class="fd-hbar" data-fd-drill="${s.detail==='types'?'type':'supplier'}" data-value="${esc(v.id)}" data-fd-tip="${esc(`${v.label} · ${money(v.total)} · ${(pct(v.total,total)||0).toFixed(1)}% · ${v.count} ${text('part–supplier pairs','คู่ชิ้นส่วน–Supplier')}`)}"><span class="fd-hbar-label">${esc(v.label)}</span><span class="fd-hbar-track"><i style="width:${Math.max(1.5,v.total/max*100)}%;opacity:${i<3?1:.55}"></i></span><em data-fd-value="${v.total}">${inUnit(v.total,u)}<small>${(pct(v.total,total)||0).toFixed(0)}%</small></em></button>`;
  return `<div class="fd-top3" data-fd-top3="${top3.toFixed(1)}"><span>${text('Top 3 hold','3 อันดับแรกถือ')}</span><span class="fd-top3-meter"><i style="width:${Math.min(100,top3)}%"></i></span><strong>${top3.toFixed(1)}%</strong></div><div class="fd-chart-unit">${unitNote(u)}</div><div class="fd-trend-wrap"><div class="fd-hbars">${top.map(bar).join('')}${rest>0?`<div class="fd-hbar is-rest"><span class="fd-hbar-label">${text('Others','อื่น ๆ')} (${rows.length-6})</span><span class="fd-hbar-track"><i style="width:${Math.max(1.5,rest/max*100)}%"></i></span><em>${inUnit(rest,u)}</em></div>`:''}</div><div class="fd-trend-tooltip" role="tooltip" hidden></div></div>`;
 }
 /* Savings from price changes, in plain words: what the new approved prices save (or cost extra) against paying the
    previous approved price for the same plan volume. No minus signs: "saved" and "paid extra" say the direction. */
 function impacts(r){
  const net=r.savings-r.increases,saved=r.parts.filter(p=>p.hasBaseline&&p.impact<-0.005).sort((a,b)=>a.impact-b.impact),extra=r.parts.filter(p=>p.hasBaseline&&p.impact>0.005).sort((a,b)=>b.impact-a.impact);
  if(!saved.length&&!extra.length)return `<p class="fd-empty">${text('No price change against a previous approved price in this range.','ไม่มีการเปลี่ยนราคาเทียบกับราคาที่อนุมัติก่อนหน้าในช่วงนี้')}</p>`;
  const topSaved=saved.slice(0,5),topExtra=extra.slice(0,2),u=unitFor([r.savings,r.increases,...topSaved.map(p=>-p.impact),...topExtra.map(p=>p.impact)]),whole=r.savings+r.increases||1,max=Math.max(1e-9,...[...topSaved,...topExtra].map(p=>Math.abs(p.impact)));
  const row=(p,kind)=>`<button type="button" class="fd-hbar fd-save-row ${kind}" data-fd-drill="query" data-value="${esc(p.item.code)}" data-fd-tip="${esc(`${p.item.code} · ${p.item.name} · ${supplierName(p.item.supplier)} · ${kind==='saved'?text('saved','ประหยัด'):text('paid extra','จ่ายเพิ่ม')} ${money(Math.abs(p.impact))}`)}"><span class="fd-hbar-label">${esc(p.item.code)}</span><span class="fd-hbar-track"><i style="width:${Math.max(1.5,Math.abs(p.impact)/max*100)}%"></i></span><em data-fd-value="${Math.abs(p.impact)}">${inUnit(Math.abs(p.impact),u)}</em></button>`;
  const good=net>=0;
  return `<div class="fd-impact-head"><div><span>${text(good?'Net saving':'Net extra cost',good?'ประหยัดได้สุทธิ':'จ่ายเพิ่มสุทธิ')}</span><strong data-fd-value="${Math.abs(net)}" class="${good?'fd-down':'fd-up'}">${inUnit(Math.abs(net),u)}</strong><small>${text('vs. paying the previous prices','เทียบกับถ้ายังจ่ายราคาเดิม')}</small></div>${unitNote(u)}</div><div class="fd-split" role="img" aria-label="${esc(text('Saved','ประหยัด')+' '+money(r.savings)+' · '+text('Paid extra','จ่ายเพิ่ม')+' '+money(r.increases))}"><i class="down" style="width:${r.savings/whole*100}%"></i><i class="up" style="width:${r.increases/whole*100}%"></i></div><div class="fd-split-legend"><span class="fd-down"><b></b>${text('Saved','ประหยัด')} <strong data-fd-value="${r.savings}">${inUnit(r.savings,u)}</strong> <small>(${saved.length} ${text('parts','รายการ')})</small></span><span class="fd-up"><b></b>${text('Paid extra','จ่ายเพิ่ม')} <strong data-fd-value="${r.increases}">${inUnit(r.increases,u)}</strong> <small>(${extra.length} ${text('parts','รายการ')})</small></span></div><div class="fd-trend-wrap fd-save-list">${topSaved.length?`<h3 class="fd-save-title fd-down">${text('Biggest savings','ประหยัดได้มากที่สุด')}</h3>${topSaved.map(p=>row(p,'saved')).join('')}`:''}${topExtra.length?`<h3 class="fd-save-title fd-up">${text('Paid extra','จ่ายเพิ่ม')}</h3>${topExtra.map(p=>row(p,'extra')).join('')}`:''}<div class="fd-trend-tooltip" role="tooltip" hidden></div></div><p class="fd-footnote">${text('Same plan volume at the previous vs. the new approved price · click a part to see only that part','คิดจากปริมาณแผนเท่ากัน ราคาเดิมเทียบราคาใหม่ · คลิกชิ้นส่วนเพื่อดูเฉพาะชิ้นนั้น')}</p>`;
 }
 function appliedFilters(s){
  const d=defaults(),chips=[];
  const chip=(key,label,value)=>chips.push(`<span class="fd-chip">${label}: <b>${esc(value)}</b>${key?`<button type="button" data-fd-clear="${key}" aria-label="${esc(text('Remove filter','ล้างตัวกรอง')+' '+label)}">×</button>`:''}</span>`);
  chip(s.from!==d.from||s.to!==d.to?'dates':'',text('Dates','ช่วงวันที่'),`${date(s.from)} – ${date(s.to)}`);
  if(s.supplier)chip('supplier','Supplier',supplierName(s.supplier));
  chip(s.stage!==d.stage?'stage':'',text('Part stage','สถานะชิ้นส่วน'),s.stage==='newpart'?'New Part':s.stage==='mass'?'Mass Production':text('All except RFQ','ทั้งหมด ยกเว้น RFQ'));
  if(s.format)chip('format',text('Form','ประเภทฟอร์ม'),s.format==='Assembly'?text('Assembly','ชุดประกอบ'):text('Single Part','ชิ้นส่วน'));
  if(s.category)chip('category',text('Cost group','กลุ่มค่าใช้จ่าย'),category(s.category).label);
  if(s.type)chip('type',text('Work type','ประเภทงาน'),partTypeName(PART_TYPES.find(t=>t.id===s.type),true));
  if(s.query)chip('query',text('Search','ค้นหา'),s.query);
  return `<div class="fd-applied" data-fd-applied><span>${icon('filter')}${text('Showing','แสดงตาม')}</span>${chips.join('')}</div>`;
 }
 function detailsTable(r,s){
  const rows=s.detail==='suppliers'?r.suppliers:s.detail==='types'?r.types:r.parts,value=p=>p.total,whole=r.total;
  const count=rows.length,pages=Math.max(1,Math.ceil(count/12)),page=Math.min(Math.max(1,s.page),pages),shown=rows.slice((page-1)*12,page*12);
  const tabs=[['parts','Parts','ชิ้นส่วน'],['suppliers','Suppliers','Supplier'],['types','Work types','ประเภทงาน']].map(([k,en,th])=>`<button type="button" data-fd-detail="${k}" aria-pressed="${s.detail===k}">${text(en,th)}</button>`).join('');
  const unitHead=s.category?text('Category cost / piece','ต้นทุนหมวด / ชิ้น'):text('Approved price / piece','ราคาที่อนุมัติ / ชิ้น');
  const unitCell=p=>`${money(p.low)}${Math.abs(p.high-p.low)>.005?' – '+money(p.high):''}`;
  return `${appliedFilters(s)}<div class="fd-detail-toolbar"><div class="fd-segmented">${tabs}</div><span>${count} ${text('rows','รายการ')} · ${text('Highest value first','เรียงมูลค่าสูงสุดก่อน')}</span></div><div class="table-wrap"><table class="data-table fd-detail-table" data-no-sort data-fd-detail-rows="${count}"><thead><tr><th>${s.detail==='parts'?text('Part / Supplier','ชิ้นส่วน / Supplier'):s.detail==='types'?text('Work type','ประเภทงาน'):'Supplier'}</th>${s.detail==='parts'?`<th class="num">${text('Plan quantity in range','ปริมาณแผนในช่วง')}</th><th class="num">${unitHead}</th>`:`<th class="num">${text('Part–supplier pairs','คู่ชิ้นส่วน–Supplier')}</th>`}<th class="num">${text('Estimated value','มูลค่าประมาณการ')}</th><th class="num">${text('Share','สัดส่วน')}</th><th class="num">${text('Price effect','ผลจากราคา')}</th></tr></thead><tbody>${shown.map(p=>`<tr data-fd-row-supplier="${esc(s.detail==='parts'?p.item.supplier:s.detail==='suppliers'?p.id:'')}"><td>${s.detail==='parts'?`<a href="#part/${esc(p.item.id)}">${esc(p.item.code)}</a><small>${esc(p.item.name)} · ${esc(supplierName(p.item.supplier))}</small>`:`<button class="link-button" data-fd-drill="${s.detail==='types'?'type':'supplier'}" data-value="${esc(p.id)}">${esc(p.label)}</button>`}</td>${s.detail==='parts'?`<td class="num">${cash(p.quantity)}</td><td class="num">${unitCell(p)}<small>${p.quotes.size} ${text('price versions','เวอร์ชันราคา')}</small></td>`:`<td class="num">${p.count}</td>`}<td class="num"><strong data-fd-row-value="${value(p)}">${money(value(p))}</strong></td><td class="num">${(pct(value(p),whole)||0).toFixed(1)}%</td><td class="num ${p.impact>0?'fd-up':p.impact<0?'fd-down':''}">${s.detail==='parts'&&!p.hasBaseline?'—':signed(p.impact)}</td></tr>`).join('')||`<tr><td colspan="6" class="fd-empty">${text('No approved plan value matches these filters. Try another range or clear the filters.','ไม่มีมูลค่าแผนที่อนุมัติตามตัวกรองนี้ ลองเปลี่ยนช่วงวันที่หรือล้างตัวกรอง')}</td></tr>`}</tbody></table></div><div class="fd-pagination"><span>${page} / ${pages}</span><button type="button" data-fd-page="${page-1}" ${page<=1?'disabled':''}>${text('Previous','ก่อนหน้า')}</button><button type="button" data-fd-page="${page+1}" ${page>=pages?'disabled':''}>${text('Next','ถัดไป')}</button></div>`;
 }
 function methodology(r){const i=r?.issues;return `<details class="fd-method"><summary>${icon('help')}${text('How these values are calculated & data coverage','วิธีคำนวณและความครอบคลุมข้อมูล')}</summary><div><p>${text('Estimated value = approved unit price × planned quantity allocated to the selected dates. This is an estimate excluding VAT, based on approved quotations, not purchase orders or invoices.','มูลค่าประมาณการ = ราคาต่อหน่วยที่อนุมัติ × ปริมาณผลิตตามแผนที่จัดสรรให้ช่วงวันที่เลือก เป็นประมาณการไม่รวม VAT อ้างอิงใบเสนอราคาที่อนุมัติ ไม่ใช่ยอดซื้อจริงจาก PO หรือใบแจ้งหนี้')}</p><p>${text('Monthly plans are allocated to that month; annual / two-year plans are divided by 12 / 24. Partial months are prorated by calendar days. Each part–supplier pair uses one effective approved price at a time, respects ending dates and excludes RFQ.','แผนรายเดือนใช้ปริมาณของเดือนนั้น แผนรายปี / 2 ปีหาร 12 / 24 และเฉลี่ยตามวันปฏิทินเมื่อเลือกไม่เต็มเดือน แต่ละคู่ชิ้นส่วน–Supplier ใช้ราคาที่อนุมัติและมีผลเพียงใบเดียวในแต่ละช่วง เคารพวันสิ้นสุดราคาและไม่รวม RFQ')}</p><p>${text('Quantities belong to each part–supplier pair, preferring the quotation plan and falling back to the part master. If one production plan is shared by multiple suppliers, allocate each supplier’s share in the source data first.','ปริมาณแผนคิดแยกต่อคู่ชิ้นส่วน–Supplier โดยใช้ปริมาณในใบเสนอราคาก่อน แล้วจึงใช้ข้อมูลชิ้นส่วน ถ้าแผนผลิตเดียวกันแบ่งซื้อหลาย Supplier ต้องระบุปริมาณส่วนแบ่งของแต่ละรายในข้อมูลต้นทางก่อน')}</p><p>${text('Previous period uses the preceding matching number of full months, or the same number of days for a custom partial-month range. Price effect compares each used quotation with its preceding approved price at the current plan volume.','งวดก่อนหน้าใช้จำนวนเดือนเต็มที่เท่ากัน หรือจำนวนวันเท่ากันสำหรับช่วงกำหนดเองที่ไม่เต็มเดือน ผลจากราคาเทียบแต่ละใบกับราคาที่อนุมัติก่อนหน้า โดยตรึงปริมาณแผนของงวดปัจจุบัน')}</p>${i?`<ul><li>${i.noPrice.size} ${text('pairs have dates without an effective approved price; those dates are excluded.','คู่มีบางวันที่ไม่มีราคาที่อนุมัติและมีผล จึงไม่รวมวันเหล่านั้น')}</li><li>${i.noPlan.size} ${text('pairs have missing / invalid plan quantity and are excluded.','คู่มีปริมาณแผนไม่ครบหรือใช้ไม่ได้ จึงไม่รวมช่วงนั้น')}</li><li>${i.fallbackPlan.size} ${text('pairs use plan quantity from the part master.','คู่ใช้ปริมาณแผนจากข้อมูลชิ้นส่วน')}</li><li>${i.inferredPeriod.size} ${text('pairs use the form’s default quantity period.','คู่ใช้รอบปริมาณเริ่มต้นตามประเภทฟอร์ม')}</li><li>${i.noBreakdown.size} ${text('pairs have a price but no usable breakdown, shown as unallocated cost.','คู่มีราคาแต่แยกต้นทุนไม่ได้ แสดงเป็นหมวดต้นทุนที่ยังแยกไม่ได้')}</li></ul>`:''}</div></details>`}
 function view(opts={}){
  const s=state(),result=calculate(s),r=result.current;
  const exportButton=`<button type="button" class="button primary" data-fd-export ${result.error||!r?.parts.length?'disabled':''}>${icon('download')}${text('Export Excel','ส่งออก Excel')}</button>`;
  const head=opts.section?(portal==='roki'?opts.section(text('Spend & cost analytics','วิเคราะห์มูลค่าและต้นทุน'),text('Estimated from approved prices × planned volume · THB excluding VAT · not purchase actuals','ประมาณการจากราคาที่อนุมัติ × ปริมาณตามแผนผลิต · บาท ไม่รวม VAT · ไม่ใช่ยอดซื้อจริง'),exportButton):opts.section(text('Planned value','มูลค่าตามแผน'),text('Your approved prices × WEBPARK plan volume · THB excluding VAT · an estimate, not orders','ราคาที่อนุมัติของคุณ × ปริมาณตามแผนของ WEBPARK · บาท ไม่รวม VAT · เป็นประมาณการ ไม่ใช่ยอดสั่งซื้อ'),exportButton)):`<div class="fd-heading"><div><p>${text('PROCUREMENT ANALYTICS','วิเคราะห์มูลค่าจัดซื้อ')}</p><h1>${text('Plan value & cost insights','มูลค่าและโครงสร้างต้นทุน')}</h1><span>${text('See where the value goes, what changed, and which suppliers and parts drive it.','ดูเงินอยู่ที่หมวดไหน เปลี่ยนจากเดิมเท่าไร และ Supplier หรือชิ้นส่วนใดมีผลสูง')}</span></div><button type="button" class="button primary" data-fd-export ${result.error||!r?.parts.length?'disabled':''}>${icon('download')}${text('Export Excel','ส่งออก Excel')}</button></div>`;
  const badge=opts.section?'':`<div class="fd-basis">${icon('chart')}<strong>${text('Plan estimate','มูลค่าประมาณการ')}</strong><span>${text('Approved price × planned volume · THB · excluding VAT','ราคาที่อนุมัติ × ปริมาณผลิตตามแผน · บาท · ไม่รวม VAT')}</span></div>`;
  if(result.error)return `<div class="fd-dashboard">${head}${badge}${controls(s)}<div class="fd-error" role="alert">${result.error}</div>${methodology()}</div>`;
  const change=result.change,net=r.increases-r.savings,compareText=result.previous?`${date(result.range.from)} – ${date(result.range.to)}`:text('Comparison disabled','ไม่ได้เปิดเปรียบเทียบ'),hasBaseline=r.parts.some(p=>p.hasBaseline);
  const cards=metric(s.category?category(s.category).label:text('Estimated purchase value','มูลค่าจัดซื้อประมาณการ'),money(r.total),`${date(s.from)} – ${date(s.to)}`,'fd-featured')+metric(text('Change vs comparison period · same parts','เปลี่ยนแปลงจากงวดเปรียบเทียบ · ชิ้นส่วนเดิม'),change==null?'—':(change>0?'+':'')+change.toFixed(1)+'%',likeNote(result,compareText),change>0?'fd-up':change<0?'fd-down':'','compare')+metric(net>0?text('Paid extra from price changes','จ่ายเพิ่มจากการปรับราคา'):text('Saved from price changes','ประหยัดได้จากการปรับราคา'),hasBaseline?money(Math.abs(net)):'—',hasBaseline?text('vs. paying the previous prices · same plan volume','เทียบกับถ้ายังจ่ายราคาเดิม · ปริมาณแผนเท่ากัน'):text('No previous approved price to compare','ไม่มีราคาเดิมที่ใช้เทียบได้'),net>0?'fd-up':net<0?'fd-down':'','chart')+metric(text('Suppliers / parts covered','Supplier / ชิ้นส่วนที่นำมาคิด'),r.suppliers.length+' / '+r.parts.length,text('Part–supplier pairs with approved price and plan volume','คู่ชิ้นส่วน–Supplier ที่มีราคาอนุมัติและปริมาณแผน'),'','box');
  const inScope=new Set(eligible(s).map(i=>i.id)),approvals=visibleQuotes().filter(q=>q.status==='Approved'&&inScope.has(q.item)&&valid(q.effective)&&q.effective>=s.from&&q.effective<=s.to);
  const moves=typeof opts.moves==='function'?opts.moves(approvals):opts.moves;
  const rankTabs=`<div class="fd-segmented"><button type="button" data-fd-detail="suppliers" aria-pressed="${s.detail!=='types'}">Supplier</button><button type="button" data-fd-detail="types" aria-pressed="${s.detail==='types'}">${text('Work type','ประเภทงาน')}</button></div>`;
  /* Supplier portal: only what a supplier needs — its planned value with WEBPARK, how it runs over time and its latest
     approved prices. WEBPARK's own analysis (cost mix, concentration, savings, detail table) stays on the WEBPARK side. */
  if(portal!=='roki'){
   const liteCards=metric(text('Planned value with WEBPARK','มูลค่าตามแผนกับ WEBPARK'),money(r.total),`${date(s.from)} – ${date(s.to)}`,'fd-featured')+metric(text('Parts with an approved price','ชิ้นส่วนที่มีราคาอนุมัติ'),String(r.parts.length),text('Approved price × WEBPARK plan volume','ราคาที่อนุมัติ × ปริมาณตามแผนของ WEBPARK'),'','box');
   return `<div class="fd-dashboard fd-lite" data-financial-dashboard>${head}${badge}${controls(s)}<div class="fd-metrics fd-metrics-lite">${liteCards}</div><div class="fd-grid">${panel(text('Value over time','แนวโน้มมูลค่าตามเวลา'),text('Hover for the exact amount · click a bar to see that period','ชี้แท่งเพื่อดูยอดเต็ม · คลิกเพื่อดูเฉพาะงวดนั้น'),trend(r,s,result),'fd-wide')}${moves!=null?panel(text('Latest price approvals','ราคาที่อนุมัติล่าสุด'),text('Each approval against the price before it','เทียบกับราคาก่อนหน้า'),`<div class="fd-moves">${moves}</div>`,'fd-narrow fd-lite-moves'):''}</div></div>`;
  }
  return `<div class="fd-dashboard" data-financial-dashboard>${head}${badge}${controls(s)}<div class="fd-metrics">${cards}</div><div class="fd-grid">${panel(text('Value over time','แนวโน้มมูลค่าตามเวลา'),text('Hover for the exact amount · click a bar to explore that period','ชี้แท่งเพื่อดูยอดเต็ม · คลิกเพื่อดูรายละเอียดของงวดนั้น'),trend(r,s,result),'fd-wide','')}${panel(text('Cost mix','สัดส่วนค่าใช้จ่าย'),text('See each cost group’s value, share and quotation breakdown','ดูมูลค่า สัดส่วน และรายการย่อยของแต่ละหมวด'),categoryView(r,s),'fd-narrow')}${panel(text('Where the value is concentrated','มูลค่ากระจุกตัวอยู่ที่ไหน'),text('Highest value first · click to drill down','เรียงมูลค่าสูงสุด · คลิกเพื่อดูเฉพาะกลุ่ม'),ranking(r,s),moves!=null?'fd-third':'fd-half',rankTabs)}${panel(text('Savings from price changes','เงินที่ประหยัดได้จากการปรับราคา'),text('What the new approved prices save against the previous ones','ราคาใหม่ที่อนุมัติช่วยประหยัดได้เท่าไรเมื่อเทียบกับราคาเดิม'),impacts(r),moves!=null?'fd-third':'fd-half')}${moves!=null?panel(text('Latest price approvals','ราคาที่อนุมัติล่าสุด'),text('Each approval against the price before it · prices effective in the selected range and filters','เทียบกับราคาก่อนหน้า · ราคาที่มีผลในช่วงและตัวกรองที่เลือก'),`<div class="fd-moves">${moves}</div>`,'fd-third'):''}</div>${panel(text('Explore the numbers','เจาะรายละเอียดตัวเลข'),text('Filters apply to every chart, summary and exported row','ตัวกรองใช้กับทุกกราฟ ยอดสรุป และทุกรายการในไฟล์ส่งออก'),detailsTable(r,s),'fd-details')}${methodology(r)}</div>`;
 }
 function exportExcel(){
  const result=calculate();if(result.error||!result.current.parts.length)return;const {current:r,state:s,previous,range}=result;
  const rows=[[text('Estimated procurement value','มูลค่าจัดซื้อประมาณการ')],[text('From','ตั้งแต่'),s.from,text('To','ถึง'),s.to],[text('Basis','ฐานคำนวณ'),text('Approved price x allocated plan volume; THB excluding VAT; not purchase actuals.','ราคาที่อนุมัติ x ปริมาณแผนที่จัดสรร; บาท ไม่รวม VAT; ไม่ใช่ยอดซื้อจริง')],['Supplier',s.supplier?supplierName(s.supplier):portal==='supplier'?supplierName(user.supplier):text('All','ทั้งหมด')],[text('Filters','ตัวกรอง'),s.format||'All',s.stage||'All except RFQ',s.category?category(s.category).label:'All categories',s.type||'All types',s.query],[],[text('Estimated value','มูลค่าประมาณการ'),r.total],[text('Comparison value','มูลค่างวดเปรียบเทียบ'),previous?.total??'',range?.from||'',range?.to||''],[text('Savings','ส่วนประหยัด'),r.savings],[text('Price increase','ต้นทุนเพิ่มจากราคา'),r.increases],[],[text('Period','งวด'),text('From','ตั้งแต่'),text('To','ถึง'),text('Estimated value','มูลค่าประมาณการ'),...Object.keys(r.categories).map(k=>category(k).label)],...r.periods.map(p=>[p.key,p.from,p.to,p.total,...Object.keys(r.categories).map(k=>p.categories[k]||0)]),[],[text('Cost group','กลุ่มค่าใช้จ่าย'),text('Estimated value','มูลค่าประมาณการ')],...Object.entries(r.categories).flatMap(([k,v])=>[[category(k).label,v],...Object.entries(r.lines).filter(([f])=>groupOf(f)===k).map(([f,fv])=>['   '+lineLabel(f),fv])]),[],['Supplier',text('Estimated value','มูลค่าประมาณการ'),text('Part–supplier pairs','คู่ชิ้นส่วน–Supplier')],...r.suppliers.map(p=>[p.label,p.total,p.count]),[],[text('Work type','ประเภทงาน'),text('Estimated value','มูลค่าประมาณการ')],...r.types.map(p=>[p.label,p.total]),[],[text('Part','ชิ้นส่วน'),'Supplier',text('Plan quantity','ปริมาณแผน'),text('Low unit price','ราคาต่อหน่วยต่ำสุด'),text('High unit price','ราคาต่อหน่วยสูงสุด'),text('Estimated value','มูลค่าประมาณการ'),text('Price effect','ผลจากราคา')],...r.parts.map(p=>[p.item.code,supplierName(p.item.supplier),p.quantity,p.low,p.high,p.total,p.hasBaseline?p.impact:'']),[],[text('Source quotation','ใบเสนอราคาต้นทาง'),text('Part','ชิ้นส่วน'),text('From','ตั้งแต่'),text('To','ถึง'),text('Allocated plan quantity','ปริมาณแผนที่จัดสรร'),text('Unit cost','ต้นทุนต่อหน่วย'),text('Estimated value','มูลค่าประมาณการ')],...r.segments.map(p=>[p.quote,db.items.find(i=>i.id===p.item)?.code||p.item,p.from,p.to,p.quantity,p.unit,p.amount])];
  const blob=xlsxTable('Plan value',rows,{bold:[0,11],widths:[28,45,22,22,25,24,25]}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`webpark-plan-value-${s.from}-${s.to}.xlsx`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 document.addEventListener('change',e=>{if(!e.target.dataset?.fdPick)return;const box=e.target.closest('.fd-period'),p=periodOf(state()),get=k=>box.querySelector(`[data-fd-pick="${k}"]`)?.value;setPeriod({...p,year:Number(get('year')||p.year),month:Number(get('month')||p.month),quarter:Number(get('quarter')||p.quarter)});render()});
 document.addEventListener('change',e=>{const key=e.target.dataset?.fdFilter;if(!key)return;const s=state();if(key==='supplier'&&portal!=='roki')return;s[key]=e.target.value;s.page=1;render()});
 document.addEventListener('input',e=>{if(!e.target.matches?.('[data-fd-query]'))return;const pos=e.target.selectionStart;state().query=e.target.value;state().page=1;render();const replacement=document.querySelector('[data-fd-query]');replacement?.focus();try{replacement?.setSelectionRange(pos,pos)}catch{}});
 function action(b){
  const s=state();if(b.hasAttribute('data-fd-export'))return exportExcel();
  if(b.hasAttribute('data-fd-reset'))Object.assign(s,defaults());
  else if(b.dataset.fdPtype==='custom')Object.assign(s,{custom:true,page:1});
  else if(b.dataset.fdPtype)setPeriod(periodFrom(b.dataset.fdPtype,s));
  else if(b.dataset.fdStep){const p=periodOf(s);if(p.type!=='custom')setPeriod(stepPeriod(p,Number(b.dataset.fdStep)))}
  else if(b.hasAttribute('data-fd-now')){const p=periodOf(s);setPeriod(periodFrom(p.type,{from:TODAY,to:TODAY}))}
  else if(b.dataset.fdPeriod){const [from,to]=b.dataset.fdPeriod.split('/');Object.assign(s,{from,to,custom:false,page:1})}
  else if(b.dataset.fdCategory){s.category=s.category===b.dataset.fdCategory?'':b.dataset.fdCategory;s.page=1}
  else if(b.dataset.fdDrill){if(b.dataset.fdDrill==='supplier'&&portal!=='roki')return;s[b.dataset.fdDrill]=b.dataset.value;s.page=1}
  else if(b.dataset.fdDetail){s.detail=b.dataset.fdDetail;s.page=1}
  else if(b.dataset.fdPage)s.page=Number(b.dataset.fdPage);
  else if(b.dataset.fdClear){const d=defaults(),k=b.dataset.fdClear;if(k==='dates')Object.assign(s,{from:d.from,to:d.to,custom:false});else s[k]=d[k];s.page=1}
  render();
 }
 const actions='[data-fd-clear],[data-fd-ptype],[data-fd-step],[data-fd-now],[data-fd-reset],[data-fd-export],[data-fd-period],[data-fd-category],[data-fd-drill],[data-fd-detail],[data-fd-page]';
 document.addEventListener('click',e=>{const b=e.target.closest?.(actions);if(b){e.preventDefault();action(b)}});
 document.addEventListener('keydown',e=>{const b=e.target.closest?.('[data-fd-period]');if(b&&['Enter',' '].includes(e.key)){e.preventDefault();action(b)}});
 function trendTip(e){
  const b=e.target.closest?.('[data-fd-tip]'),wrap=b?.closest('.fd-trend-wrap'),tip=wrap?.querySelector('.fd-trend-tooltip');document.querySelectorAll('.fd-trend-tooltip').forEach(t=>{if(t!==tip)t.hidden=true});
  if(!b||!tip)return;
  const box=wrap.getBoundingClientRect(),at=b.getBoundingClientRect(),segment=e.target.closest?.('[data-fd-segment]');
  tip.textContent=b.dataset.fdTip+(segment?' · '+segment.dataset.fdSegment:'');tip.hidden=false;
  tip.style.left=Math.max(8,Math.min(box.width-tip.offsetWidth-8,(e.clientX??at.x+at.width/2)-box.x-tip.offsetWidth/2))+'px';
  tip.style.top=Math.max(0,(e.clientY??at.y)-box.y-tip.offsetHeight-10)+'px';
 }
 document.addEventListener('pointermove',trendTip);document.addEventListener('focusin',trendTip);
 document.addEventListener('focusout',e=>{if(e.target.closest?.('[data-fd-tip]'))document.querySelectorAll('.fd-trend-tooltip').forEach(t=>t.hidden=true)});
 document.addEventListener('pointerout',e=>{const wrap=e.target.closest?.('.fd-trend-wrap');if(wrap&&!wrap.contains(e.relatedTarget)){const tip=wrap.querySelector('.fd-trend-tooltip');if(tip)tip.hidden=true}});
 return {view,state,calculate,previousRange,defaults,unitFor,categories:()=>categories.map(c=>({key:c[0],label:text(c[1],c[2]),color:c[3]}))};
})();
