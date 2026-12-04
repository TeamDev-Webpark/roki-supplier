'use strict';
/* PM Mold by shot count (meeting 3).
   A die WEBPARK paid for is charged PM (maintenance) only once it has produced the shot count the Supplier quoted
   ("PM starts after · shots"). WEBPARK records production per die here; shots = pieces ÷ cavity. The quotation carries the
   shots to date (a WEBPARK-fixed column), and the formula leaves PM at 0 until they reach the count.
   When a die reaches its count while the approved price still has no PM, the system marks the part's review as due today,
   so the automatic review (auto-requests.js) sends the Supplier a price request with the new shot count: the next
   quotation then includes PM. */
const PM_TOOL_KEYS=['equipment','investment'];
const pmKey=(itemId,die)=>itemId+'|'+die;
const pmCounter=(itemId,die)=>(db.moldShots||{})[pmKey(itemId,die)]||{shots:0,log:[]};
const canLogProduction=()=>portal==='roki'&&['Issue','Approve'].includes(user?.role);

/* the WEBPARK-paid dies with a shot count, from the price in force (or the latest approved quotation) */
function pmDies(itemId){
  const q=activeQuote(itemId)||db.quotes.filter(q=>q.item===itemId&&q.status==='Approved').at(-1);if(!q)return [];
  const s=sectionsOf(q.costs).find(s=>PM_TOOL_KEYS.includes(s.key));if(!s||!s.fields.some(f=>f[0]==='pmAfter'))return [];
  return (q.costs[s.key]||[]).filter(r=>r.investor==='WEBPARK'&&num(r.pmAfter)>0).map(r=>{
    const c=pmCounter(itemId,r.name),pmAfter=num(r.pmAfter),quoted=num(r.shots);
    return {name:r.name,cavity:num(r.cavity)>0?num(r.cavity):1,pmAfter,quoted,shots:c.shots,log:c.log,reached:c.shots>=pmAfter,priced:quoted>=pmAfter,quote:q};
  });
}
/* a die that reached its count while the price in force has no PM yet: the review is due now */
function pmCheckThresholds(){
  if(!db?.items)return 0;let marked=0;
  for(const i of db.items){
    const due=pmDies(i.id).filter(d=>d.reached&&!d.priced);if(!due.length)continue;
    const quote=due[0].quote.id;if(i.pmReview?.quote===quote)continue;
    i.pmReview={quote,at:TODAY,dies:due.map(d=>d.name)};
    if(!i.next||i.next>TODAY)i.next=TODAY;
    audit('PM Mold due · '+i.code,due.map(d=>`${d.name}: ${d.shots.toLocaleString()} / ${d.pmAfter.toLocaleString()} shots`).join(', '));
    marked++;
  }
  return marked;
}
/* every new request form starts with the shots counted so far */
const pmPlainRequestCosts=blankRequestCosts;
blankRequestCosts=function(i,spec){
  const c=pmPlainRequestCosts(i,spec);
  for(const key of PM_TOOL_KEYS)for(const r of c[key]||[])if('shots' in r)r.shots=pmCounter(i.id,r.name).shots;
  return c;
};

function pmStatus(d){
  if(d.priced)return statusPill(wfText('PM in the current price','คิด PM ในราคาปัจจุบันแล้ว'),'green');
  if(d.reached)return statusPill(wfText('Count reached · price review sent','ถึงเกณฑ์แล้ว · ส่งคำขอปรับราคา'),'amber');
  return statusPill(wfText(`${(d.pmAfter-d.shots).toLocaleString()} shots to go`,`อีก ${(d.pmAfter-d.shots).toLocaleString()} ช็อต`),'gray');
}
function pmMoldPanel(itemId){
  const dies=pmDies(itemId),item=db.items.find(i=>i.id===itemId);
  const title=wfText('PM Mold · shot counter','PM แม่พิมพ์ · ตัวนับช็อต');
  if(!dies.length)return detailPanel(title,`<p class="muted-note" data-pm-none>${wfText('No WEBPARK-paid die with a PM shot count in the approved price of this part.','ราคาที่อนุมัติของชิ้นส่วนนี้ไม่มีแม่พิมพ์ที่ WEBPARK ลงทุนและกำหนดเกณฑ์ PM ตามช็อต')}</p>`);
  const pct=d=>Math.min(100,Math.round(d.shots/d.pmAfter*1000)/10);
  const table=`<div class="table-wrap"><table class="data-table pm-table" data-pm-table><thead><tr><th>${wfText('Die','แม่พิมพ์')}</th><th class="num">Cavity</th><th class="num">${wfText('Shots to date','ช็อตสะสม')}</th><th class="num">${wfText('PM starts after','เริ่มคิด PM ที่')}</th><th>${wfText('Progress','ความคืบหน้า')}</th><th>${wfText('Status','สถานะ')}</th></tr></thead><tbody>${dies.map(d=>`<tr data-pm-die="${esc(d.name)}"><td><strong>${esc(d.name)}</strong></td><td class="num">${d.cavity}</td><td class="num" data-pm-shots>${d.shots.toLocaleString()}</td><td class="num">${d.pmAfter.toLocaleString()}</td><td><div class="pm-progress ${d.reached?'done':''}"><span style="width:${pct(d)}%"></span></div><small>${pct(d)}%</small></td><td data-pm-status>${pmStatus(d)}</td></tr>`).join('')}</tbody></table></div>`;
  const log=dies.flatMap(d=>d.log.map(e=>({...e,die:d.name}))).sort((a,b)=>(b.day+b.at).localeCompare(a.day+a.at)).slice(0,10);
  const form=canLogProduction()?`<form class="pm-form" data-pm-form="${esc(itemId)}"><div class="field"><label for="pm-die">${wfText('Die','แม่พิมพ์')}</label><select id="pm-die">${dies.map(d=>`<option value="${esc(d.name)}" data-cavity="${d.cavity}">${esc(d.name)} (cavity ${d.cavity})</option>`).join('')}</select></div><div class="field"><label for="pm-pcs">${wfText('Pieces produced','ยอดผลิต (ชิ้น)')}</label><input id="pm-pcs" type="number" min="1" step="1" inputmode="numeric" required><small data-pm-hint>${wfText('Shots = pieces ÷ cavity','ช็อต = ยอดผลิต ÷ cavity')}</small></div><div class="field"><label for="pm-day">${wfText('Production date','วันที่ผลิต')}</label><input id="pm-day" type="date" value="${TODAY}" max="${TODAY}" required></div><div class="field"><label for="pm-note">${wfText('Note','หมายเหตุ')}</label><input id="pm-note" maxlength="120" placeholder="${wfText('e.g. November production','เช่น ยอดผลิตเดือนพฤศจิกายน')}"></div><button type="submit" class="button primary">${icon('plus')}${wfText('Record production','บันทึกยอดผลิต')}</button><p class="error" id="pm-error" hidden></p></form>`:'';
  const history=log.length?`<h3 class="pm-subhead">${wfText('Production records','ประวัติการบันทึกยอดผลิต')}</h3><div class="table-wrap"><table class="data-table" data-pm-log><thead><tr><th>${wfText('Date','วันที่ผลิต')}</th><th>${wfText('Die','แม่พิมพ์')}</th><th class="num">${wfText('Pieces','ชิ้น')}</th><th class="num">${wfText('Shots','ช็อต')}</th><th class="num">${wfText('Shots to date','ช็อตสะสม')}</th><th>${wfText('Recorded by','ผู้บันทึก')}</th><th>${wfText('Note','หมายเหตุ')}</th></tr></thead><tbody>${log.map(e=>`<tr><td>${date(e.day)}</td><td>${esc(e.die)}</td><td class="num">${e.pcs.toLocaleString()}</td><td class="num">${e.shots.toLocaleString()}</td><td class="num">${e.total.toLocaleString()}</td><td>${esc(e.by)}</td><td>${esc(e.note||'—')}</td></tr>`).join('')}</tbody></table></div>`:'';
  const due=item?.pmReview&&dies.some(d=>d.reached&&!d.priced)?`<div class="highlight-note" data-pm-due>${wfText(`The shot count was reached on ${date(item.pmReview.at)}. The system sent the Supplier a price review so the next quotation includes PM.`,`ถึงเกณฑ์ช็อตเมื่อ ${date(item.pmReview.at)} ระบบส่งคำขอปรับราคาให้ Supplier แล้ว ใบเสนอราคาถัดไปจะรวมค่า PM`)}</div>`:'';
  return detailPanel(title,`<p class="muted-note">${wfText('Dies WEBPARK paid for are charged PM only after they have produced the shot count in the quotation. Record production here; when a die reaches its count the system sends the Supplier a price review automatically.','แม่พิมพ์ที่ WEBPARK ลงทุนจะเริ่มคิดค่า PM เมื่อผลิตครบจำนวนช็อตที่ระบุในใบเสนอราคา บันทึกยอดผลิตที่นี่ เมื่อแม่พิมพ์ถึงเกณฑ์ ระบบจะส่งคำขอปรับราคาให้ Supplier อัตโนมัติ')}</p>${due}${table}${form}${history}`);
}
/* the part record shows the counter under its master data */
const pmPlainPartDetail=partRecordDetail;
partRecordDetail=function(id,reference){
  const html=pmPlainPartDetail(id,reference);
  return currentItems().some(i=>i.id===id)?html+pmMoldPanel(id):html;
};

function pmRecordProduction(form){
  if(!canLogProduction())return;
  const itemId=form.dataset.pmForm,item=db.items.find(i=>i.id===itemId),err=m=>{const e=document.getElementById('pm-error');e.hidden=false;e.textContent=m};
  const die=document.getElementById('pm-die').value,pcs=Number(document.getElementById('pm-pcs').value),day=document.getElementById('pm-day').value,note=document.getElementById('pm-note').value.trim();
  const d=pmDies(itemId).find(x=>x.name===die);if(!item||!d)return;
  if(!(Number.isInteger(pcs)&&pcs>0))return err(wfText('Enter the pieces produced as a whole number above 0.','กรอกยอดผลิตเป็นจำนวนเต็มมากกว่า 0'));
  if(!day||day>TODAY)return err(wfText('The production date cannot be in the future.','วันที่ผลิตต้องไม่เกินวันนี้'));
  const shots=Math.ceil(pcs/d.cavity),c=pmCounter(itemId,die),total=c.shots+shots;
  (db.moldShots=db.moldShots||{})[pmKey(itemId,die)]={shots:total,log:[...c.log,{day,at:timestamp(),by:user.name,pcs,shots,total,note}]};
  audit('Production recorded · '+item.code,`${die}: +${shots.toLocaleString()} shots (${pcs.toLocaleString()} pcs) = ${total.toLocaleString()} / ${d.pmAfter.toLocaleString()}`);
  const reached=pmCheckThresholds()>0;
  if(persistOrWarn()){render();toast(reached?wfText('Shot count reached: the price review for PM was sent to the Supplier.','ถึงเกณฑ์ช็อตแล้ว ระบบส่งคำขอปรับราคารวม PM ให้ Supplier'):wfText(`Recorded ${shots.toLocaleString()} shots.`,`บันทึกแล้ว ${shots.toLocaleString()} ช็อต`))}
}
document.addEventListener('submit',e=>{
  const form=e.target.closest?.('[data-pm-form]');if(!form)return;
  e.preventDefault();pmRecordProduction(form);
});
document.addEventListener('input',e=>{
  if(!['pm-pcs','pm-die'].includes(e.target.id))return;
  const pcs=Number(document.getElementById('pm-pcs')?.value),cav=Number(document.getElementById('pm-die')?.selectedOptions[0]?.dataset.cavity)||1,hint=document.querySelector('[data-pm-hint]');
  if(hint)hint.textContent=pcs>0?wfText(`= ${Math.ceil(pcs/cav).toLocaleString()} shots (cavity ${cav})`,`= ${Math.ceil(pcs/cav).toLocaleString()} ช็อต (cavity ${cav})`):wfText('Shots = pieces ÷ cavity','ช็อต = ยอดผลิต ÷ cavity');
});

/* sample: an injection part on a WEBPARK-paid mould that is close to its PM count (added once per browser store) */
function preparePmMoldDemo(){
  if(db.pmMoldDemo>=1||typeof stageItem!=='function')return;
  const ctx=demoContext(db,seed()),item=stageItem('EX5-INJ-PMMOLD','HOUSING, AIR/C — WEBPARK mould with PM by shots','s1','sp-injection',{rtp:'MSP0105-005-A01'});
  const v=STAGE_BASE.injection(1);v.tool=[{name:'Injection mould (WEBPARK)',amount:850000,volume:200000,cavity:2,investor:'WEBPARK',repaid:'Not repaid',pmAfter:200000,shots:0}];v.adj={pm:5,interest:0};
  const q=ctx.quoteFor(item,'Approved','2026-07-20',null,stageCosts(item,{quantity:item.qty,drawing:item.drawing,effective:'2026-08-01'},v));
  q.remark='Mould paid by WEBPARK: PM 5 % starts after 200,000 shots.';
  const log=[['2026-09-30',120000,'September production'],['2026-10-31',130000,'October production'],['2026-11-30',124000,'November production']];let total=0;
  db.moldShots=db.moldShots||{};
  db.moldShots[pmKey(item.id,'Injection mould (WEBPARK)')]={shots:0,log:log.map(([day,pcs,note])=>{const shots=pcs/2;total+=shots;return {day,at:date(day)+', 17:00 ICT',by:'Somchai K.',pcs,shots,total,note}})};
  db.moldShots[pmKey(item.id,'Injection mould (WEBPARK)')].shots=total;
  db.pmMoldDemo=1;   /* no persist here: the demo is rebuilt identically until the next save, so it never races the reset of another tab */
}
preparePmMoldDemo();
if(pmCheckThresholds())persist();
/* another tab replaced the data (a reset or a save there): add the sample again if that copy has none, and re-check the counts */
window.addEventListener('storage',e=>{
  if(e.key!==STORE||!e.newValue||!db)return;
  const before=db.pmMoldDemo;preparePmMoldDemo();
  if((db.pmMoldDemo!==before||pmCheckThresholds())&&user&&document.readyState!=='loading'&&!document.querySelector('.dialog'))render();
});
