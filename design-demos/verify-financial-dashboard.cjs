'use strict';
const fs=require('node:fs'),{execFileSync}=require('node:child_process');
const {run,login,switchTo,assert}=require('./_env.cjs');
const near=(actual,expected,message)=>assert(Math.abs(actual-expected)<1e-6,`${message}: ${actual} != ${expected}`);
run('plan value dashboard: date allocation, price intervals, filters, export and Supplier isolation',async({base,context,shot})=>{
 const p=await context.newPage();await p.setViewportSize({width:1700,height:1150});await login(p,base,'roki','r-issue','overview');
 assert(await p.locator('.dash-hero').isVisible(),'Operational dashboard remains available');
 await p.locator('[data-financial-dashboard]').waitFor();assert.equal(await p.locator('[data-dashboard-view]').count(),0,'One page: no tab switch');
 assert.equal(await p.locator('[data-ov-section]').count(),2,'Work and value sections on the same page');
 assert(await p.locator('[data-ov-section="work"] .dash-pipeline').isVisible()&&await p.locator('[data-ov-section="value"] .fd-moves').isVisible(),'Pipeline in section 1, latest price approvals in section 2');
 await p.locator('[data-ov-jump="value"]').click();await p.waitForFunction(()=>Math.abs(document.getElementById('ov-value').getBoundingClientRect().top)<200);
 const seeded=await p.evaluate(()=>{const r=FinanceDash.calculate().current;return {total:r.total,parts:r.parts.length}});assert(seeded.parts>12);
 // A cost mix is a share of the filtered total, with source cost-form lines explaining each group.
 const mix=await p.evaluate(()=>{const r=FinanceDash.calculate().current;return {total:document.querySelector('.fd-mix-total strong').textContent,rows:[...document.querySelectorAll('.fd-category-list [data-fd-category]')].map(el=>{const k=el.dataset.fdCategory;return {key:k,amount:Number(el.querySelector('[data-fd-value]').dataset.fdValue),share:r.categories[k]/r.total*100,width:parseFloat(el.querySelector('.fd-category-track i').style.width),lines:el.querySelectorAll('.fd-category-lines>span').length,label:el.getAttribute('aria-label')}})}});
 near(mix.rows.reduce((sum,row)=>sum+row.amount,0),seeded.total,'Cost mix reconciles to the estimated total');
 for(const row of mix.rows){assert(Math.abs(row.width-Math.min(100,Math.abs(row.share)))<0.0001,'Each cost bar represents its share of the total within CSS serialization precision');assert(row.lines>0,'Each cost group exposes source cost-form lines');assert(row.label.includes('%'),'Cost values and percentages are keyboard/screen-reader accessible')}
 assert(mix.total.includes('฿'),'Cost mix total explicitly states the currency');
 const charts=await p.evaluate(()=>{const r=FinanceDash.calculate().current,top3=r.suppliers.slice(0,3).reduce((a,b)=>a+b.total,0)/r.total*100;return {slices:document.querySelectorAll('.fd-donut-slice').length,groups:Object.values(r.categories).filter(v=>v>1e-8).length,top3:Number(document.querySelector('[data-fd-top3]').dataset.fdTop3),expected:top3,bars:document.querySelectorAll('.fd-hbars [data-fd-drill="supplier"]').length,div:document.querySelectorAll('.fd-save-list [data-fd-drill="query"]').length,moves:document.querySelectorAll('.fd-moves .fd-div-row').length}});
 assert.equal(charts.slices,charts.groups,'Cost mix donut: one slice per cost group');assert(Math.abs(charts.top3-charts.expected)<0.06,'Top-3 share matches the supplier totals');
 assert(charts.bars>0&&charts.bars<=6,'Concentration is a bar chart of the top suppliers');assert(charts.div>0,'Savings panel lists the parts behind the saving');assert(charts.moves>0,'Latest approvals are diverging % bars');
 const aligned=await p.evaluate(()=>{const a=document.querySelector('.fd-wide').getBoundingClientRect(),b=document.querySelector('.fd-narrow').getBoundingClientRect();return Math.abs(a.top-b.top)<1&&Math.abs(a.bottom-b.bottom)<1});assert(aligned,'The trend and cost breakdown share the same top and bottom on desktop');
 assert.equal(await p.locator('[data-fd-total-bar]').count(),12,'The initial chart shows a single total per month');assert.equal(await p.locator('.fd-wide .fd-legend').count(),0,'No category legend is needed for the total view');
 // Unit auto-scaling: each chart takes its unit from the average of the values it draws, so labels are neither tiny nor huge.
 const units=await p.evaluate(()=>[[],[50],[500,1500],[250000,349000],[2e6,9e6]].map(v=>FinanceDash.unitFor(v).size));
 assert.deepEqual(units,[1,1,1000,1000,1e6],'Unit follows the average: baht, thousand, million');
 const chartUnits=async()=>p.evaluate(()=>[...document.querySelectorAll('[data-financial-dashboard] [data-fd-unit]')].map(el=>{const box=el.closest('.fd-panel'),values=[...box.querySelectorAll('[data-fd-value]')].map(v=>Number(v.dataset.fdValue)).filter(v=>Math.abs(v)>0);const shown=[...box.querySelectorAll('[data-fd-value]')].map(v=>Math.abs(Number(v.firstChild.textContent.replace(/[^0-9.]/g,''))));return {unit:Number(el.dataset.fdUnit),expected:FinanceDash.unitFor(values).size,mean:shown.reduce((a,b)=>a+b,0)/shown.length}}));
 for(const c of await chartUnits()){assert.equal(c.unit,c.expected,'Every chart states the unit chosen from its own average');assert(c.mean>=1&&c.mean<1000,'Shown values average between 1 and 999 in the chosen unit: '+c.mean)}
 assert.equal((await chartUnits()).length,4,'Trend, cost mix, concentration and price effects each show a unit');
 const setCategory=v=>p.evaluate(v=>{const el=document.querySelector('[data-fd-filter="category"]');el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))},v);await setCategory('logistics');
 const logistics=await chartUnits();assert.equal(logistics[0].unit,1000,'A small cost group switches the trend to thousand THB');assert(logistics[0].mean>=10,'Small-group bars read as whole numbers, not 0.0x');
 const follows=await p.evaluate(()=>{const r=FinanceDash.calculate().current,cells=[...document.querySelectorAll('.fd-detail-table [data-fd-row-value]')].map(el=>Number(el.dataset.fdRowValue));return cells.length>0&&r.parts.every(p=>Object.keys(p.categories||{}).every(k=>k==='logistics'))});
 assert(follows,'With a cost group filter, the table shows only that group');
 await p.locator('[data-fd-applied] [data-fd-clear="category"]').click();assert.equal(await p.evaluate(()=>FinanceDash.state().category),'','The chip clears the cost group');
 const months=await p.evaluate(()=>FinanceDash.calculate().current.periods.map(p=>p.total));assert(Math.min(...months)/Math.max(...months)>0.5,'Plan value runs through the whole year: '+months.map(v=>Math.round(v/1000)).join(','));
 await p.locator('[data-fd-filter="compare"]').selectOption('year');
 const card=await p.evaluate(()=>{const r=FinanceDash.calculate();return {pairs:r.like.pairs,added:r.like.added,parts:r.current.parts.length,sum:r.like.current+r.like.addedValue,total:r.current.total,shown:document.querySelector('.fd-metrics .fd-metric:nth-child(2)').innerText}});
 assert.equal(card.pairs+card.added,card.parts,'Every current pair is either compared or counted as new');near(card.sum,card.total,'Same-parts value plus new pairs equals the total');
 assert(/new pairs/.test(card.shown),'The card names the value from new pairs: '+card.shown);
 // one chart view: the bars are exactly the selected periods (one month = one bar)
 assert.equal(await p.locator('[data-fd-chart]').count(),0,'Only one chart view, no view switch');
 await p.locator('[data-fd-ptype="month"]').click();
 const single=await p.evaluate(()=>({context:document.querySelectorAll('[data-fd-context-bar]').length,selected:document.querySelectorAll('[data-fd-total-bar]').length,labels:[...document.querySelectorAll('.fd-wide [data-fd-value]')].length,fits:[...document.querySelectorAll('.fd-wide .fd-chart-scroll')].every(el=>el.scrollWidth<=el.clientWidth+1)}));
 assert.equal(single.selected,1,'One month selected: one bar');assert.equal(single.context,0,'No other months are drawn');assert.equal(single.labels,1,'The single bar is labelled');assert(single.fits,'The chart fits without scrolling');
 assert.equal(await p.locator('.fd-wide [data-fd-period]').count(),1,'Only the selected period is a bar');
  await p.locator('[data-fd-ptype="year"]').click();
 // Filters reach every part of the section: the detail table, its tabs and the latest approvals
 assert.equal(await p.locator('[data-fd-preset]').count(),0,'No overlapping presets (this year / 12 months): one period picker');
 // pick any quarter of any year: Q2 2023, then step forward; the chart follows (one bar per month)
 await p.locator('[data-fd-ptype="quarter"]').click();await p.locator('[data-fd-pick="year"]').selectOption('2023');await p.locator('[data-fd-pick="quarter"]').selectOption('2');
 assert.deepEqual(await p.evaluate(()=>{const s=FinanceDash.state();return [s.from,s.to,document.querySelectorAll('[data-fd-total-bar]').length]}),['2023-04-01','2023-06-30',3],'Q2 2023 selected, three monthly bars');
 await p.locator('[data-fd-step="1"]').click();assert.equal(await p.evaluate(()=>FinanceDash.state().from),'2023-07-01','› steps to the next quarter');
 await p.locator('[data-fd-ptype="month"]').click();await p.locator('[data-fd-step="-1"]').click();assert.deepEqual(await p.evaluate(()=>{const s=FinanceDash.state();return [s.from,s.to,document.querySelectorAll('[data-fd-total-bar]').length]}),['2023-06-01','2023-06-30',1],'Month view steps back one month and shows one bar');
 await p.locator('[data-fd-now]').click();await p.locator('[data-fd-ptype="year"]').click();
 assert.equal(await p.locator('[data-fd-ptype="year"]').getAttribute('aria-pressed'),'true','The period type in use shows as pressed');
 const tableFollows=async supplier=>p.evaluate(supplier=>{const rows=[...document.querySelectorAll('.fd-detail-table tbody tr[data-fd-row-supplier]')];return rows.length>0&&rows.every(r=>r.dataset.fdRowSupplier===supplier)},supplier);
 await p.locator('[data-fd-filter="supplier"]').selectOption('s3');
 assert(await tableFollows('s3'),'Parts table shows only the chosen supplier');
 assert.equal(Number(await p.locator('.fd-detail-table').getAttribute('data-fd-detail-rows')),await p.evaluate(()=>FinanceDash.calculate().current.parts.length),'Row count equals the filtered parts');
 await p.locator('.fd-details [data-fd-detail="suppliers"]').click();assert(await tableFollows('s3'),'Supplier tab follows the filter');
 await p.locator('.fd-details [data-fd-detail="parts"]').click();
 assert(await p.locator('[data-fd-applied]').getByText('Louis Engineering').isVisible(),'Applied filters are listed above the table');
 assert(await p.evaluate(()=>[...document.querySelectorAll('.fd-moves .dash-move')].every(el=>el.dataset.supplier==='s3'&&el.dataset.fdTip.includes('Louis Engineering'))),'Latest approvals follow the supplier filter');
 await p.locator('[data-fd-applied] [data-fd-clear="supplier"]').click();assert.equal(await p.evaluate(()=>FinanceDash.state().supplier),'','A chip removes its filter');
 await p.locator('[data-fd-period]').first().focus();assert(await p.locator('.fd-wide .fd-trend-tooltip').isVisible(),'Keyboard focus exposes the exact amount');
 assert(/%/.test(await p.locator('.fd-wide .fd-trend-tooltip').innerText()),'The tooltip splits the amount by cost group');near(await p.evaluate(()=>FinanceDash.calculate().current.total),seeded.total,'Interacting with the chart does not change the financial result');
 assert.equal(await p.locator('.fd-bar-value').count(),12,'Each period has a visible value label');
 const [download]=await Promise.all([p.waitForEvent('download'),p.locator('[data-fd-export]').click()]);
 assert.match(download.suggestedFilename(),/^webpark-plan-value-.*\.xlsx$/);
 const file=await download.path();assert.equal(fs.readFileSync(file).subarray(0,2).toString(),'PK');
 const workbook=JSON.parse(execFileSync('python',['-c',`import openpyxl,json,sys
ws=openpyxl.load_workbook(open(sys.argv[1],'rb'),data_only=True).active
rows=list(ws.values)
head=next(i for i,r in enumerate(rows) if r[0]=='Part' and r[1]=='Supplier')
parts=[]
for r in rows[head+1:]:
 if r[0] is None: break
 parts.append(r)
print(json.dumps({'total':rows[6][1],'count':len(parts),'sum':sum(r[5] for r in parts),'numeric':all(isinstance(r[5],(int,float)) for r in parts)}))`,file],{encoding:'utf8',env:{...process.env,PYTHONUTF8:'1'}}));
 near(workbook.total,seeded.total,'Workbook summary');near(workbook.sum,seeded.total,'Workbook detail reconciles');assert.equal(workbook.count,seeded.parts,'Export includes every filtered row, not just the page');assert(workbook.numeric);
 await p.evaluate(()=>I18N.set('th'));await shot(p,'financial-dashboard-desktop-th.png',{fullPage:false});
 await p.locator('.fd-grid').screenshot({style:'.ov-nav{visibility:hidden!important}',path:require('node:path').join(__dirname,'previews','financial-dashboard-balanced-th.png')});
 await p.locator('.fd-narrow').screenshot({style:'.ov-nav{visibility:hidden!important}',path:require('node:path').join(__dirname,'previews','financial-cost-mix-desktop-th.png')});
 for(const width of [1024,768,390]){await p.setViewportSize({width,height:1000});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'No page overflow at '+width);assert(await p.locator('.fd-period').isVisible())}
 await shot(p,'financial-dashboard-mobile-th.png',{fullPage:false});
 await p.locator('.fd-narrow').screenshot({style:'.ov-nav{visibility:hidden!important}',path:require('node:path').join(__dirname,'previews','financial-cost-mix-mobile-th.png')});
 assert.equal(await p.locator('[data-fd-filter="from"]').count(),0,'Dates appear once: no From/To fields unless Custom is chosen');await p.locator('[data-fd-ptype="custom"]').click();await p.locator('[data-fd-filter="from"]').fill('2026-12-31');await p.locator('[data-fd-filter="to"]').fill('2026-01-01');assert(await p.locator('.fd-error').isVisible());assert(await p.locator('[data-fd-export]').isDisabled());
 await p.locator('[data-fd-reset]').click();await p.locator('[data-fd-filter="group"]').selectOption('quarter');assert.equal(await p.evaluate(()=>FinanceDash.calculate().current.periods.length),4);
 const first=p.locator('[data-fd-period]').first(),range=(await first.getAttribute('data-fd-period')).split('/');await first.focus();await first.press('Enter');assert.deepEqual(await p.evaluate(()=>[FinanceDash.state().from,FinanceDash.state().to]),range);assert.equal(await p.locator('[data-fd-ptype="quarter"]').getAttribute('aria-pressed'),'true','A quarter bar selects that quarter in the picker');
 await p.locator('[data-fd-reset]').click();await p.locator('.fd-category-list [data-fd-category="materials"]').click();assert.equal(await p.evaluate(()=>FinanceDash.state().category),'materials');assert(await p.evaluate(()=>Object.keys(FinanceDash.calculate().current.categories).every(k=>k==='materials')));
 await p.locator('[data-fd-reset]').click();await p.locator('[data-fd-drill="supplier"]').first().click();assert(await p.evaluate(()=>{const s=FinanceDash.state();return s.supplier&&FinanceDash.calculate().current.parts.every(p=>p.item.supplier===s.supplier)}));
 await p.locator('[data-fd-reset]').click();await p.locator('[data-fd-detail="types"]').first().click();assert.equal(await p.evaluate(()=>FinanceDash.state().detail),'types');
 await p.evaluate(()=>{
  const version=FORMULAS.sets.find(s=>s.id==='standard').current;
  const costs=price=>{const c=blankCosts('Single Part',version);for(const s of sectionsOf(c)){c[s.key]=[];for(const a of s.adj||[])c[a.key]=0}c.process=[{name:'Process',cavity:1,time:1,rate:price,fixed:price}];c.profit=0;c.spare=0;return c};
  const item=(id,supplier,extra={})=>({id,code:id,name:id,supplier,format:'Single Part',formulaSet:'standard',qty:1200,qtyPeriod:'year',...extra});
  const quote=(id,item,supplier,effective,total,quantity=1200,qtyPeriod='year',extra={})=>({id,item,supplier,effective,total,quantity,qtyPeriod,status:'Approved',revision:0,costs:costs(total),...extra});
  db.items=[item('FD-A','s1'),item('FD-B','s2'),item('FD-C','s1',{lifecycle:'newpart'}),item('FD-D','s3',{lifecycle:'rfq'}),item('FD-E','s1'),item('FD-F','s2'),item('FD-G','s1')];
  db.quotes=[quote('A0','FD-A','s1','2025-01-01',10),quote('A1','FD-A','s1','2026-01-01',100),quote('A2','FD-A','s1','2026-01-16',200,1200,'year',{ending:'2026-01-31'}),quote('A-DRAFT','FD-A','s1','2026-01-05',9999,1200,'year',{status:'Draft'}),quote('B1','FD-B','s2','2026-01-01',40,50,'month'),quote('C1','FD-C','s1','2026-01-01',30,2400,'2years'),quote('D1','FD-D','s3','2026-01-01',999,100,'month'),quote('E1','FD-E','s1','2026-01-01',100,0),quote('F1','FD-F','s2','2026-01-01',20,31,'month',{ending:'2026-01-10'}),quote('G0','FD-G','s1','2025-01-01',10,31,'month'),quote('G1','FD-G','s1','2026-01-01',0,31,'month')];
  Object.assign(FinanceDash.state(),FinanceDash.defaults(),{from:'2026-01-01',to:'2026-01-31'});render();
 });
 const calculate=extra=>p.evaluate(extra=>{const r=FinanceDash.calculate({...FinanceDash.state(),...extra});return {error:r.error,total:r.current?.total,quantity:r.current?.quantity,periods:r.current?.periods,parts:r.current?.parts.map(p=>({id:p.item.id,quantity:p.quantity,total:p.total,impact:p.impact,hasBaseline:p.hasBaseline,quotes:[...p.quotes]})),categories:r.current?.categories,lines:r.current?.lines,savings:r.current?.savings,increases:r.current?.increases,previous:r.previous?.total,range:r.range,issues:r.current?Object.fromEntries(Object.entries(r.current.issues).map(([k,v])=>[k,[...v]])):null}},extra||{});
 let r=await calculate();const a=100*(15/31*100+16/31*200),expected=a+2000+200;
 near(r.total,expected,'January value uses each effective price once');near(r.quantity,100+50+10+31,'Allocated volume includes a valid zero-price part');near(r.categories.manufacturing,expected,'Category amounts reconcile');near(r.lines.process,expected,'Cost-form lines reconcile with their group');assert(Object.keys((await p.evaluate(()=>FinanceDash.calculate().current.categories))).length<=6,'At most six cost groups');near(r.previous,1310,'Previous full calendar month');assert.deepEqual(r.range,{from:'2025-12-01',to:'2025-12-31'});assert(!r.parts.some(p=>['FD-C','FD-D','FD-E'].includes(p.id)));assert(r.issues.noPlan.includes('FD-E'));assert(r.parts.find(p=>p.id==='FD-G').hasBaseline,'Zero-price savings retain a baseline');near(r.parts.find(p=>p.id==='FD-G').impact,-310,'Zero-price savings');
 near((await calculate({from:'2026-01-16',to:'2026-01-31'})).total,(200*100+40*50)*16/31,'Partial-month allocation');
 r=await calculate({from:'2026-01-01',to:'2026-03-31',group:'quarter'});near(r.total,a+6000+200,'Quarterly rollup respects expiration');assert.equal(r.periods.length,1);
 r=await calculate({from:'2026-02-01',to:'2026-02-28'});near(r.total,2000,'Expired latest price never falls back to an old price');
 r=await calculate({stage:'newpart'});near(r.total,3000,'Two-year quantity is allocated over 24 months');near(r.quantity,100,'Two-year monthly quantity');
 r=await calculate({stage:''});near(r.total,expected+3000,'All eligible stages still exclude RFQ');
 r=await calculate({supplier:'s1'});near(r.total,a,'Supplier filter');assert(r.parts.every(p=>['FD-A','FD-G'].includes(p.id)));
 r=await calculate({category:'logistics'});near(r.total,0,'Zero-category filter');
 r=await calculate({query:'no-match'});assert.equal(r.parts.length,0);near(r.total,0,'Empty search');
 assert((await calculate({from:'2026-02-30'})).error,'Reject impossible dates');assert((await calculate({from:'2026-02-01',to:'2026-01-01'})).error,'Reject reversed dates');assert((await calculate({from:'2020-01-01',to:'2040-01-01'})).error,'Bound very long ranges');
 r=await calculate({compare:'year'});assert.deepEqual(r.range,{from:'2025-01-01',to:'2025-01-31'});
 // like for like: the % only compares pairs priced in both periods; parts new to the plan are counted apart
 const like=await p.evaluate(()=>{const r=FinanceDash.calculate({...FinanceDash.state(),from:'2026-01-01',to:'2026-03-31',compare:'year'});
  const per=r.current.periods.map(x=>x.like),sum=k=>per.reduce((a,x)=>a+x[k],0);
  return {like:r.like,change:r.change,per,cur:sum('current'),prev:sum('previous'),added:sum('added'),total:r.current.total,prevTotal:r.previous.total,ended:sum('ended')}});
 near(like.like.current,like.cur,'Range figure adds up the period-by-period comparison');near(like.like.previous,like.prev,'Comparison side too');
 near(like.cur+like.added,like.total,'Same parts plus new pairs equal the selected total');near(like.prev+like.ended,like.prevTotal,'Same parts plus ended pairs equal the comparison total');
 assert(like.added>0,'Fixture has a pair new this year');near(like.change,(like.cur/like.prev-1)*100,'Change % is like-for-like');
 await p.evaluate(()=>{const q=db.quotes.find(q=>q.id==='B1');q.costs.process[0].fixed=30;q.costs.process[0].rate=30});
 r=await calculate({supplier:'s2'});near(r.lines.adjustment,500,'Preserve approved total if the cost breakdown differs');near(Object.values(r.categories).reduce((a,b)=>a+b,0),r.total,'Adjustment reconciles approved total');
 await p.evaluate(()=>{const q=db.quotes.find(q=>q.id==='A1');db.quotes.push({...q,id:'A1-REVISED',revision:1,total:110,costs:{...q.costs,process:[{name:'p',cavity:1,time:1,rate:110,fixed:110}]}})});
 r=await calculate({supplier:'s1'});near(r.total,100*(15/31*110+16/31*200),'Same-day revisions choose one latest document');
 await p.evaluate(()=>{const q=db.quotes.find(q=>q.id==='B1');q.quantity=290;q.qtyPeriod='month';q.effective='2024-02-01';q.total=2;q.costs.process[0].fixed=2});
 r=await calculate({supplier:'s2',from:'2024-02-10',to:'2024-02-20'});near(r.total,220,'Leap-year February prorates over 29 days');
 await p.evaluate(()=>I18N.set('en'));assert(await p.locator('.dash-hero').isVisible());
 // A fresh Supplier page uses the same source database but never aggregates another company.
 await switchTo(p,base,'supplier','s2-approve','overview');await p.locator('[data-financial-dashboard]').waitFor();assert.equal(await p.locator('[data-fd-filter="supplier"]').count(),0);assert(await p.evaluate(()=>FinanceDash.calculate().current.parts.every(p=>p.item.supplier===user.supplier)));
 assert(await p.evaluate(()=>FinanceDash.calculate({...FinanceDash.state(),supplier:'s1'}).current.parts.length===0),'A forged supplier filter reveals no foreign data');
 const slim=await p.evaluate(()=>({panels:document.querySelectorAll('[data-financial-dashboard] .fd-panel').length,filters:document.querySelectorAll('[data-financial-dashboard] [data-fd-filter]').length,cards:document.querySelectorAll('[data-financial-dashboard] .fd-metric').length,table:document.querySelectorAll('.fd-detail-table').length,bars:document.querySelectorAll('[data-fd-total-bar]').length}));
 assert.deepEqual(slim,{panels:2,filters:0,cards:2,table:0,bars:12},'Supplier sees only plan value, the trend and latest approvals');
 console.log('Calendar proration, effective/ending dates, zero prices, duplicate revisions, 2-year plans, category reconciliation, Excel totals, filters and Supplier scope passed.');
}).catch(error=>{console.error(error);process.exitCode=1});
