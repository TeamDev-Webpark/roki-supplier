'use strict';
const fs=require('node:fs'),{execFileSync}=require('node:child_process');
const {run,login,switchTo,assert}=require('./_env.cjs');
const near=(actual,expected,message)=>assert(Math.abs(actual-expected)<1e-6,`${message}: ${actual} != ${expected}`);
run('plan value dashboard: date allocation, price intervals, filters, export and Supplier isolation',async({base,context,shot})=>{
 const p=await context.newPage();await p.setViewportSize({width:1700,height:1150});await login(p,base,'roki','r-issue','overview');
 assert(await p.locator('.dash-hero').isVisible(),'Operational dashboard remains available');
 await p.locator('[data-dashboard-view="finance"]').click();await p.locator('[data-financial-dashboard]').waitFor();
 const seeded=await p.evaluate(()=>{const r=FinanceDash.calculate().current;return {total:r.total,parts:r.parts.length}});assert(seeded.parts>12);
 assert.equal(await p.locator('[data-fd-total-bar]').count(),12,'The initial chart shows a single total per month');assert.equal(await p.locator('.fd-wide .fd-legend').count(),0,'No category legend is needed for the total view');
 await p.locator('[data-fd-period]').first().focus();assert(await p.locator('.fd-trend-tooltip').isVisible(),'Keyboard focus exposes the exact amount');
 await p.locator('[data-fd-chart="breakdown"]').click();assert(await p.locator('.fd-wide .fd-legend').isVisible());near(await p.evaluate(()=>FinanceDash.calculate().current.total),seeded.total,'Chart view does not change the financial result');
 await p.locator('[data-fd-chart="total"]').click();assert.equal(await p.locator('.fd-bar-value').count(),12,'Each period has a visible value label');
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
 for(const width of [1024,768,390]){await p.setViewportSize({width,height:1000});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'No page overflow at '+width);assert(await p.locator('[data-fd-filter="from"]').isVisible())}
 await shot(p,'financial-dashboard-mobile-th.png',{fullPage:false});
 await p.locator('[data-fd-filter="from"]').fill('2026-12-31');await p.locator('[data-fd-filter="to"]').fill('2026-01-01');assert(await p.locator('.fd-error').isVisible());assert(await p.locator('[data-fd-export]').isDisabled());
 await p.locator('[data-fd-reset]').click();await p.locator('[data-fd-filter="group"]').selectOption('quarter');assert.equal(await p.evaluate(()=>FinanceDash.calculate().current.periods.length),4);
 const first=p.locator('[data-fd-period]').first(),range=(await first.getAttribute('data-fd-period')).split('/');await first.focus();await first.press('Enter');assert.equal(await p.locator('[data-fd-filter="from"]').inputValue(),range[0]);assert.equal(await p.locator('[data-fd-filter="to"]').inputValue(),range[1]);
 await p.locator('[data-fd-reset]').click();await p.locator('[data-fd-category="material"]').first().click();assert.equal(await p.evaluate(()=>FinanceDash.state().category),'material');assert(await p.evaluate(()=>Object.keys(FinanceDash.calculate().current.categories).every(k=>k==='material')));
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
 const calculate=extra=>p.evaluate(extra=>{const r=FinanceDash.calculate({...FinanceDash.state(),...extra});return {error:r.error,total:r.current?.total,quantity:r.current?.quantity,periods:r.current?.periods,parts:r.current?.parts.map(p=>({id:p.item.id,quantity:p.quantity,total:p.total,impact:p.impact,hasBaseline:p.hasBaseline,quotes:[...p.quotes]})),categories:r.current?.categories,savings:r.current?.savings,increases:r.current?.increases,previous:r.previous?.total,range:r.range,issues:r.current?Object.fromEntries(Object.entries(r.current.issues).map(([k,v])=>[k,[...v]])):null}},extra||{});
 let r=await calculate();const a=100*(15/31*100+16/31*200),expected=a+2000+200;
 near(r.total,expected,'January value uses each effective price once');near(r.quantity,100+50+10+31,'Allocated volume includes a valid zero-price part');near(r.categories.process,expected,'Category amounts reconcile');near(r.previous,1310,'Previous full calendar month');assert.deepEqual(r.range,{from:'2025-12-01',to:'2025-12-31'});assert(!r.parts.some(p=>['FD-C','FD-D','FD-E'].includes(p.id)));assert(r.issues.noPlan.includes('FD-E'));assert(r.parts.find(p=>p.id==='FD-G').hasBaseline,'Zero-price savings retain a baseline');near(r.parts.find(p=>p.id==='FD-G').impact,-310,'Zero-price savings');
 near((await calculate({from:'2026-01-16',to:'2026-01-31'})).total,(200*100+40*50)*16/31,'Partial-month allocation');
 r=await calculate({from:'2026-01-01',to:'2026-03-31',group:'quarter'});near(r.total,a+6000+200,'Quarterly rollup respects expiration');assert.equal(r.periods.length,1);
 r=await calculate({from:'2026-02-01',to:'2026-02-28'});near(r.total,2000,'Expired latest price never falls back to an old price');
 r=await calculate({stage:'newpart'});near(r.total,3000,'Two-year quantity is allocated over 24 months');near(r.quantity,100,'Two-year monthly quantity');
 r=await calculate({stage:''});near(r.total,expected+3000,'All eligible stages still exclude RFQ');
 r=await calculate({supplier:'s1'});near(r.total,a,'Supplier filter');assert(r.parts.every(p=>['FD-A','FD-G'].includes(p.id)));
 r=await calculate({category:'transport'});near(r.total,0,'Zero-category filter');
 r=await calculate({query:'no-match'});assert.equal(r.parts.length,0);near(r.total,0,'Empty search');
 assert((await calculate({from:'2026-02-30'})).error,'Reject impossible dates');assert((await calculate({from:'2026-02-01',to:'2026-01-01'})).error,'Reject reversed dates');assert((await calculate({from:'2020-01-01',to:'2040-01-01'})).error,'Bound very long ranges');
 r=await calculate({compare:'year'});assert.deepEqual(r.range,{from:'2025-01-01',to:'2025-01-31'});
 await p.evaluate(()=>{const q=db.quotes.find(q=>q.id==='B1');q.costs.process[0].fixed=30;q.costs.process[0].rate=30});
 r=await calculate({supplier:'s2'});near(r.categories.adjustment,500,'Preserve approved total if the cost breakdown differs');near(Object.values(r.categories).reduce((a,b)=>a+b,0),r.total,'Adjustment reconciles approved total');
 await p.evaluate(()=>{const q=db.quotes.find(q=>q.id==='A1');db.quotes.push({...q,id:'A1-REVISED',revision:1,total:110,costs:{...q.costs,process:[{name:'p',cavity:1,time:1,rate:110,fixed:110}]}})});
 r=await calculate({supplier:'s1'});near(r.total,100*(15/31*110+16/31*200),'Same-day revisions choose one latest document');
 await p.evaluate(()=>{const q=db.quotes.find(q=>q.id==='B1');q.quantity=290;q.qtyPeriod='month';q.effective='2024-02-01';q.total=2;q.costs.process[0].fixed=2});
 r=await calculate({supplier:'s2',from:'2024-02-10',to:'2024-02-20'});near(r.total,220,'Leap-year February prorates over 29 days');
 await p.evaluate(()=>I18N.set('en'));await p.locator('[data-dashboard-view="operations"]').click();assert(await p.locator('.dash-hero').isVisible());
 // A fresh Supplier page uses the same source database but never aggregates another company.
 await switchTo(p,base,'supplier','s2-approve','overview');await p.locator('[data-dashboard-view="finance"]').click();assert.equal(await p.locator('[data-fd-filter="supplier"]').count(),0);assert(await p.evaluate(()=>FinanceDash.calculate().current.parts.every(p=>p.item.supplier===user.supplier)));
 assert(await p.evaluate(()=>FinanceDash.calculate({...FinanceDash.state(),supplier:'s1'}).current.parts.length===0),'A forged supplier filter reveals no foreign data');
 console.log('Calendar proration, effective/ending dates, zero prices, duplicate revisions, 2-year plans, category reconciliation, Excel totals, filters and Supplier scope passed.');
}).catch(error=>{console.error(error);process.exitCode=1});
