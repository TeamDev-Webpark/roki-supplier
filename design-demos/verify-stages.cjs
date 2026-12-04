'use strict';
const {run,login,switchTo,store,issueQuote,assert}=require('./_env.cjs');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
/* Meeting 3: RFQ (compare, select, reply) → New Part (official approval, keeps RFQ reference) → Mass Production → SAP M07. */
run('RFQ to New Part to Mass Production, part types and SAP M07 export',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'roki','r-issue','parts');
 /* a new part goes into Parts & assemblies first, with no supplier yet */
 await p.locator('[data-action="add-part"]').click();
 await p.locator('#pf-code').fill('NP-TEST-9001');await p.locator('#pf-name').fill('TEST BRACKET');await p.locator('#pf-type').selectOption('sp-injection');
 await p.locator('#pf-formula-set').selectOption({index:1});await p.locator('#pf-rtp').fill('MSP9001-001-A00');await p.locator('#pf-drawing').fill('A00');await p.locator('#pf-qty').fill('12000');
 await p.locator('[data-action="save-part"]').click();await p.locator('.dialog').waitFor({state:'detached'});
 let master=(await store(p)).items.find(i=>i.code==='NP-TEST-9001');assert.equal(master.supplier,null);assert.equal(master.lifecycle,'sourcing');
 assert.equal(await p.evaluate(id=>deskNewParts().some(i=>i.id===id),master.id),false,'No first price request without a supplier');
 await p.goto(base+'roki.html#rfq-new');await p.locator('[data-rfq-form]').waitFor();
 assert.equal(await p.locator('#rfqx-code, #rfqx-name, #rfqx-type').count(),0,'Part details are not typed again');
 await p.locator('[data-rfq-create]').click();assert.match(await p.locator('#toast').innerText(),/Choose a part/);
 await p.locator('#rfqx-part').selectOption(master.id);
 assert.match(await p.locator('[data-rfq-part-facts]').innerText(),/MSP9001-001-A00/);assert.equal(await p.locator('#rfqx-qty').inputValue(),'12000','Quantity comes from the part');
 /* a part that already has a supplier: that supplier is not invited again */
 const held=await p.evaluate(()=>{const i=db.items.find(i=>itemStage(i)==='mass'&&i.supplier);return {id:i.id,supplier:i.supplier,code:i.code}});
 await p.locator('#rfqx-part').selectOption(held.id);assert.equal(await p.locator(`[data-rfq-invite="${held.supplier}"]`).count(),0);
 await p.locator('#rfqx-part').selectOption(master.id);
 await p.locator('[data-rfq-invite="s4"]').check();await p.locator('[data-rfq-create]').click();
 assert.equal((await store(p)).rfqs.some(e=>e.code==='NP-TEST-9001'),false,'At least two suppliers');
 await p.locator('[data-rfq-invite="s1"]').check();await p.locator('[data-rfq-create]').click();await p.locator('[data-rfq-supplier="s1"]').waitFor();
 const e=(await store(p)).rfqs.find(e=>e.code==='NP-TEST-9001');assert(e&&e.invited.length===2);
 assert.equal(await p.locator('[data-rfq-award]').count(),0,'Nothing to select before offers arrive');
 /* both suppliers quote and their own approver sends the offer */
 for(const s of ['s4','s1']){
  await switchTo(p,base,'supplier',s+'-issue','rfq');await p.locator('[data-rfq-start]').first().click();await p.locator('#quote-form').waitFor();
  await p.locator('[data-demo-fill="quote"]').click();await issueQuote(p);
  const q=(await store(p)).quotes.at(-1);assert.equal(q.status,'Supplier approval');
  await switchTo(p,base,'supplier',s+'-approve','quote/'+q.id);await p.locator('[data-transition="advance"]').click();await p.locator('#confirm-action').check();await p.locator('[data-action="confirm-transition"]').click();await p.locator('.dialog').waitFor({state:'detached'});
  assert.equal((await store(p)).quotes.find(x=>x.id===q.id).status,'RFQ Offer','RFQ offers stop after the Supplier approval');
 }
 await switchTo(p,base,'roki','r-issue','rfq/'+e.id);await p.locator('[data-sc-panel]').waitFor();
 assert.equal(await p.locator('[data-sc-bar]').count()>=6,true,'Comparison chart');
 assert.equal(await p.evaluate(()=>visibleQuotes().filter(pendingForRole).some(q=>q.status==='RFQ Offer')),false,'Offers are not in the approval queue');
 await p.locator('[data-rfq-award-go]').click();assert.equal((await store(p)).rfqs.find(x=>x.id===e.id).status,'open','Winner and confirmation required');
 await p.locator('input[name="rfq-winner"][value="s4"]').check();await p.locator('#rfq-win-note').fill('Selected: best total cost.');await p.locator('#rfq-lose-note').fill('Thank you, not selected this round.');await p.locator('#rfq-award-confirm').check();await p.locator('[data-rfq-award-go]').click();
 let db=await store(p);const awarded=db.rfqs.find(x=>x.id===e.id),item=db.items.find(i=>i.id===awarded.newPartItem),won=db.quotes.filter(q=>q.item===item.id).at(-1);
 assert.equal(awarded.winner,'s4');assert.equal(item.lifecycle,'newpart');assert.equal(item.rfq,e.id,'New Part keeps its RFQ reference');assert.equal(won.status,'ROKI Issue','Official approval starts');
 assert.equal(db.items.some(i=>i.code==='NP-TEST-9001'&&i.lifecycle==='sourcing'),false,'The winner row replaces the part with no supplier');
 assert(db.emails.some(m=>m.body.includes('Selected: best total cost.')&&m.to.includes('s4-issue'))&&db.emails.some(m=>m.body.includes('not selected this round')&&m.to.includes('s1-issue')),'Both suppliers get a reply');
 await switchTo(p,base,'supplier','s1-issue','rfq');assert.match(await p.locator('[data-rfq-list]').innerText(),/not selected this round/);
 /* official approval, then mass production */
 for(const account of ['r-issue','r-check','r-approve']){await switchTo(p,base,'roki',account,'quote/'+won.id);await p.locator('[data-transition="advance"]').click();await p.locator('#confirm-action').check();await p.locator('[data-action="confirm-transition"]').click();await p.locator('.dialog').waitFor({state:'detached'})}
 db=await store(p);assert.equal(db.quotes.find(q=>q.id===won.id).status,'Approved');assert.equal(db.items.find(i=>i.id===item.id).next,null,'No review cycle before mass production');
 assert.equal(await p.evaluate(id=>m07Rows().some(r=>r.item.id===id),item.id),false,'New Part is not sent to SAP yet');
 await switchTo(p,base,'roki','r-issue','new-parts');await p.locator(`[data-newpart="${item.id}"] [data-to-mass]`).click();
 db=await store(p);const mass=db.items.find(i=>i.id===item.id);assert.equal(mass.lifecycle,undefined);assert(mass.next,'Review cycle starts');
 await p.goto(base+'roki.html#schedule-active');assert.equal(await p.locator(`[data-plan-item="${item.id}"]`).count()+await p.evaluate(id=>regFilter(currentItems(),deskState('schedule-active')).filter(i=>i.id===id).length,item.id)>0,true);
 /* the four presentation examples are typed */
 const types=await p.evaluate(()=>db.items.filter(i=>/^EX[1-4]-/.test(i.code)).map(i=>partTypeOf(i).id));
 assert.deepEqual(types,['sp-injection','sp-rubber','assy-large','assy-variable']);
 /* SAP M07 */
 await p.goto(base+'roki.html#sap-m07');await p.locator('.m07-table').waitFor();
 assert.equal(await p.evaluate(()=>m07Rows().some(r=>itemStage(r.item)!=='mass')),false);
 const expected=await p.evaluate(id=>{const r=m07Rows().find(r=>r.item.id===id);return {material:r.material,vendor:r.supplier.code,price:r.price,count:m07Selection(m07Rows()).length}},item.id);
 const [dl]=await Promise.all([p.waitForEvent('download'),p.locator('[data-m07-export]').click()]);
 assert.match(dl.suggestedFilename(),/^M07_\d{8}\.xlsx$/);
 const file=path.join(os.tmpdir(),'m07-verify.xlsx');await dl.saveAs(file);
 const out=execFileSync('python',['-c',`
import openpyxl,json,sys,datetime
a=openpyxl.load_workbook(sys.argv[1])['M07'];t=openpyxl.load_workbook(sys.argv[2])['M07']
same=all((a.cell(r,c).value or '')==(str(t.cell(r,c).value) if t.cell(r,c).value is not None else '') for r in (1,2,3) for c in range(1,t.max_column+1))
rows=[{k:a[k+str(i)].value for k in ['A','B','C','D','E','G','Z','AP','BD','BI','BJ','BK','BO','CF']} for i in range(4,a.max_row+1)]
print(json.dumps({'same':same,'rows':rows},default=str))`,file,path.join(__dirname,'..','docs','M07.xlsx')],{encoding:'utf8',env:{...process.env,PYTHONUTF8:'1'}});
 const book=JSON.parse(out);fs.unlinkSync(file);
 assert(book.same,'Header rows match docs/M07.xlsx');assert.equal(book.rows.length,expected.count);
 const line=book.rows.find(r=>r.C===expected.material);assert(line,'New mass part exported');
 assert.equal(line.B,expected.vendor);assert.equal(line.BI,Math.round(expected.price*100*100)/100);assert.equal(line.BK,'100');assert.equal(line.D,'K400');assert.equal(line.G,'X');assert.match(String(line.CF),/^\d{4}-\d{2}-\d{2}/);
 assert((await store(p)).quotes.find(q=>q.id===won.id).sapExportedAt,'Marked as exported');
});
