'use strict';
/* Additive, versioned presentation fixtures. Never reset browser records or reinsert
 * examples after the user has completed/deleted them. IDs and links use the real model. */
/* Version 3 (re-run safe: parts are added by code): one first-quotation part for every formula set in the system, so each sheet can be tried from the
   “Create request for new items” list (Injection, Rubber, Steel, QT-ASSY, the standard set and the assembly model). */
const FIRST_QUOTATION_DEMO=[
  {set:'injection',supplier:'s1',format:'Single Part',code:'WP-NEW-INJ-001',name:'COVER, AIR/C — injection (first quotation)',rtp:'S001571-101-01',drawing:'M206-F-26',qty:25000,cadence:3,children:[]},
  {set:'rubber',supplier:'s2',format:'Single Part',code:'WP-NEW-RUB-001',name:'TUBE, AIR CONN — rubber (first quotation)',rtp:'PRC0006-101-E20',drawing:'M206-F-26',qty:25000,cadence:3,children:[]},
  {set:'steel',supplier:'s3',format:'Single Part',code:'WP-NEW-STL-001',name:'GUARD ASSY — steel with sub-parts (first quotation)',rtp:'LOU0002-101-J21',drawing:'M-19-F0461',qty:178474,cadence:3,children:[{code:'17211-KZL-9300-21',qty:1},{code:'17211-K16-9022',qty:1}]},
  {set:'assembly-qt',supplier:'s1',format:'Assembly',code:'WP-NEW-ASY-001',name:'CASE ASSY, AIR/C — QT-ASSY (first quotation)',rtp:'FG03811-101-00',drawing:'04',qty:2492,cadence:1,children:[{code:'LOU0045-034-J21',qty:1},{code:'THS0058-067-J21',qty:5},{code:'GCT0144-020-D20',qty:1}]},
  {set:'unit-part-paper',supplier:'s3',format:'Single Part',code:'WP-NEW-PPR-001',name:'GUARD ELEMENT — paper Unit Part form (first quotation)',rtp:'LOU0055-034-J21',drawing:'M-19-F0461',qty:178474,cadence:3,children:[{code:'17211-KZL-9300-21',qty:1},{code:'17211-K16-9022',qty:1}]},
  {set:'standard',supplier:'s2',format:'Single Part',code:'WP-NEW-STD-001',name:'HOLDER — standard paper form (first quotation)',rtp:'S005109-101-01',drawing:'—',qty:12000,cadence:3,children:[]},
  {set:'standard',supplier:'s3',format:'Assembly',code:'WP-NEW-STD-002',name:'MODULE ASSY — standard formula (first quotation)',rtp:'LOU0002-102-J21',drawing:'05',qty:3000,cadence:1,children:[{code:'17211-KZL-9300-21',qty:2}]},
  {set:'assembly',supplier:'s2',format:'Assembly',code:'WP-NEW-ASM-001',name:'DUCT ASSY — assembly pricing model (first quotation)',rtp:'PRC0006-102-E20',drawing:'02',qty:4000,cadence:1,children:[]}
];
function addFirstQuotationDemoParts(data){
  const templates=seed();
  for(const f of FIRST_QUOTATION_DEMO){
    if(data.items.some(i=>i.code===f.code))continue;
    const base=templates.items.find(i=>i.supplier===f.supplier)||templates.items[0],id='i'+(Math.max(0,...data.items.map(i=>Number(i.id.slice(1))||0))+1);
    const item={...structuredClone(base),id,formulaSet:f.set,code:f.code,name:f.name,supplier:f.supplier,format:f.format,rtp:f.rtp,drawing:f.drawing,qty:f.qty,cadence:f.cadence,next:null,children:structuredClone(f.children),demoScenario:'first-'+f.set};
    delete item.price;delete item.last;delete item.family;
    data.items.push(item);
  }
  data.demoDataVersion=3;
  return data;
}
/* five-step flow: quotations the Supplier approved wait for WEBPARK Issue before Check. Move a few seeded ones back to that step. */
function addIssueQueueDemo(data){
  const waiting=data.quotes.filter(q=>q.status==='ROKI Check'&&q.trail.at(-1)?.stage==='S-Approve');
  for(const q of waiting.slice(-3)){q.status='ROKI Issue';q.trail.push({action:'Waiting for WEBPARK Issue',user:'System',at:timestamp()})}
  data.demoDataVersion=4;return data;
}
/* Version 5: every work queue keeps enough sample work to demonstrate the five-step flow. Runs once per browser
   record and only fills what is short, so a store that still has work is left as it is. */
/* the mass-production suppliers; RFQ candidates get their own sample rounds (stage-demo.js) */
/* the three original mass-production suppliers; the wider network (s6–s8) gets its own sample set in version 9 */
const coreSuppliers=()=>suppliers.filter(s=>['s1','s2','s3'].includes(s.id));
/* when the first approved price of a sample part was quoted: spread over the past two years, so the plan value runs through
   the whole year instead of starting in one month. Deterministic per part id. */
const DEMO_STARTS=['2025-02-17','2025-04-21','2025-06-16','2025-08-18','2025-09-15','2025-11-17','2025-12-15','2026-03-16'];
const demoStart=item=>DEMO_STARTS[(Number(String(item.id).slice(1))||0)%DEMO_STARTS.length];
function topUpQueueDemo(data){
  for(const key of ['priceRequests','notifications','quotes','items','history','emails','audit'])data[key]||=[];
  const ctx=demoContext(data,seed()),{day,request,dispatch,newItem,quoteFor}=ctx;
  let n=60;
  const make=(supplier,status,offset)=>{
    let code;do{n++;code=`${supplier==='s1'?'17230':supplier==='s2'?'17253':'17211'}-WP${String(n).padStart(2,'0')}-9000`}while(data.items.some(i=>i.code===code));
    const item=newItem(supplier,n,'queue-'+status);item.code=code;item.next=day(TODAY,60+n);
    const approved=quoteFor(item,'Approved',demoStart(item),null);
    if(status==='Waiting'){
      const r=request([item.id],'Approved',day(TODAY,-9),`${new Date(TODAY+'T12:00:00Z').toLocaleString('en-GB',{month:'long',timeZone:'UTC'})} review - ${item.code}`,'queue-waiting-request');
      r.due=day(TODAY,10+offset);dispatch(r,supplier,[item.id],day(TODAY,-5));
    }else quoteFor(item,status,day(TODAY,-(3+offset)),approved);
  };
  const count=(status,supplier)=>data.quotes.filter(q=>q.status===status&&(!supplier||q.supplier===supplier)).length;
  const waiting=supplier=>data.notifications.filter(x=>x.supplier===supplier&&x.items.some(id=>!data.quotes.some(q=>q.item===id&&q.requestedBy===x.priceRequestId))).length;
  for(const s of coreSuppliers().map(x=>x.id)){
    for(let k=waiting(s);k<2;k++)make(s,'Waiting',k*4);
    for(let k=count('Reverted',s);k<1;k++)make(s,'Reverted',1);
    for(let k=count('Draft',s);k<1;k++)make(s,'Draft',0);
    for(let k=count('Supplier approval',s);k<2;k++)make(s,'Supplier approval',k);
  }
  for(const status of ['ROKI Issue','ROKI Check','ROKI Approve'])
    for(let k=count(status);k<3;k++)make(coreSuppliers()[k%3].id,status,k);
  data.demoDataVersion=5;return data;
}
/* Version 6: the reject action no longer exists, so no quotation may stay dropped. A rejected one goes back to Supplier Issue
   for correction, unless a newer open quotation for the same part already replaced it (then it stays as history). */
function reopenRejectedDemo(data){
  for(const q of data.quotes){
    if(q.status!=='Rejected'||data.quotes.some(o=>o!==q&&o.item===q.item&&!['Approved','Rejected'].includes(o.status)))continue;
    q.status='Reverted';q.trail.push({action:'Returned to supplier issuer for correction',user:'System',at:timestamp(),reason:'Returned for correction: documents are no longer rejected.'});
  }
  data.demoDataVersion=6;return data;
}
/* Version 7: a few parts carry an older approved round, so a quotation can be compared with the one used two rounds ago. */
function addEarlierRoundsDemo(data){
  const ctx=demoContext(data,seed());
  for(const s of coreSuppliers().map(x=>x.id)){
    const picks=data.items.filter(i=>i.supplier===s&&data.quotes.filter(q=>q.item===i.id).length===2&&data.quotes.some(q=>q.item===i.id&&q.status==='Approved')&&data.quotes.some(q=>q.item===i.id&&q.status!=='Approved')).slice(0,2);
    for(const item of picks){
      const approved=data.quotes.find(q=>q.item===item.id&&q.status==='Approved'),open=data.quotes.find(q=>q.item===item.id&&q!==approved),price=item.price,last=item.last;
      const costs=structuredClone(approved.costs);
      for(const row of costs.material||[])if(row.rate)row.rate=r2(row.rate*.95);
      for(const row of costs.process||[])if(row.time)row.time=r2(row.time*1.04);
      /* one contract year before the current approved price */
      const older=ctx.quoteFor(item,'Approved',`${Number(approved.quoteDate.slice(0,4))-1}${approved.quoteDate.slice(4)}`,null,costs);
      older.remark='Previous contract year: resin price and cycle time before line balancing.';
      item.price=price;item.last=last;
      approved.revision=1;approved.baseline=snapshotOf(older);approved.previous=older.total;if(open)open.revision=2;
    }
  }
  data.demoDataVersion=7;return data;
}
/* Version 8: two parts are quoted by all three suppliers, so the supplier comparison chart has real figures to show. */
function addMultiSupplierDemo(data){
  const ctx=demoContext(data,seed());
  for(const code of ['17230-KWN-9000','17253-KWN-9000']){
    const base=data.items.find(i=>i.code===code&&data.quotes.some(q=>q.item===i.id&&q.status==='Approved'));if(!base)continue;
    const source=data.quotes.filter(q=>q.item===base.id&&q.status==='Approved').at(-1);
    coreSuppliers().forEach((s,index)=>{
      if(data.items.some(i=>i.supplier===s.id&&i.code===code))return;
      const id='i'+(Math.max(0,...data.items.map(i=>Number(i.id.slice(1))||0))+1);
      const item={...structuredClone(base),id,supplier:s.id,family:familyKey(base),next:addMonths(TODAY,4+index),demoScenario:'multi-supplier'};
      delete item.price;delete item.last;data.items.push(item);
      const costs=structuredClone(source.costs),shift=index===1?{material:.93,process:1.07,pack:1.15}:{material:1.06,process:.91,pack:.9};
      for(const row of costs.material||[])if(row.rate)row.rate=r2(row.rate*shift.material);
      for(const row of costs.process||[])if(row.time)row.time=r2(row.time*shift.process);
      for(const row of costs.packing||[])if(row.amount)row.amount=r2(row.amount*shift.pack);
      ctx.quoteFor(item,'Approved','2026-07-24',null,costs);
    });
  }
  data.demoDataVersion=8;return data;
}
/* Version 9: the wider supplier network. Three more mass-production suppliers, each with parts at different stages of the
   five-step flow (awaiting cost entry, draft, Supplier approval, WEBPARK Issue / Check / Approve, returned, approved, an
   approved revision this year), so every status appears and the dashboard has a believable spread. RFQ rounds and
   New Parts for these suppliers (and the two RFQ-only candidates s9, s10) are added by network-demo.js. */
const NETWORK_DEMO={
  s6:{template:'i7',prefix:'CMS',parts:[
    ['17215-K2A-9000','BRACKET, AIR CLEANER',180000,1.12,'2025-03-17','ROKI Check'],
    ['17216-K2A-9010','STAY, INLET DUCT',150000,0.94,'2025-09-15','Waiting',-6],
    ['17218-K2A-9020','PLATE, SEAL',220000,1.03,'2025-11-17','Draft'],
    ['17219-K2A-9030','RETAINER, ELEMENT',200000,0.88,'2026-03-16','Reverted'],
    ['17220-K2A-9040','BAND, CONNECTING TUBE',260000,0.76,'2025-06-16','Approved']]},
  s7:{template:'i1',prefix:'RPI',parts:[
    ['17231-K3B-9000','COVER, RESONATOR',18000,0.92,'2025-05-19','Supplier approval'],
    ['17232-K3B-9010','DUCT, AIR INLET',24000,1.05,'2025-10-20','ROKI Issue'],
    ['17233-K3B-9020','CAP, DRAIN',30000,0.71,'2026-02-16','Waiting',5],
    ['17234-K3B-9030','HOUSING, SENSOR',15000,1.18,'2025-08-18','Revised'],
    ['17235-K3B-9040','GUIDE, HOSE',28000,0.83,'2026-06-15','Approved']]},
  s8:{template:'i5',prefix:'AAW',parts:[
    ['17221-K4C-A000','CASE ASSY, AIR CLEANER',2600,1.04,'2025-04-21','ROKI Approve'],
    ['17224-K4C-A010','ELEMENT ASSY, AIR/C',3200,0.86,'2025-12-15','Waiting',-11],
    ['17226-K4C-A020','DUCT ASSY, OUTLET',2200,0.95,'2026-04-20','Supplier approval'],
    ['17227-K4C-A030','SILENCER ASSY, INTAKE',1800,1.09,'2025-07-21','Approved']]}
};
function addSupplierNetworkDemo(data){
  for(const key of ['priceRequests','notifications','quotes','items','history','emails','audit'])data[key]||=[];
  if(!suppliers.some(s=>s.id==='s8')){data.demoDataVersion=9;return data}
  const templates=seed(),ctx=demoContext(data,templates),{day,request,dispatch,quoteFor}=ctx;
  const monthAfter=iso=>{const d=new Date(iso.slice(0,8)+'01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);return d.toISOString().slice(0,10)};
  const scaled=(costs,k)=>{const c=structuredClone(costs);for(const row of c.material||[])if(row.rate)row.rate=r2(row.rate*k);for(const row of c.components||[])if(row.rate)row.rate=r2(row.rate*k);for(const row of c.process||[])if(row.time)row.time=r2(row.time*k);return c};
  let offset=0;
  for(const [supplier,set] of Object.entries(NETWORK_DEMO)){
    const base=templates.items.find(i=>i.id===set.template),source=templates.quotes.find(q=>q.item===set.template&&q.status==='Approved');
    set.parts.forEach(([code,name,qty,k,start,status,due],index)=>{
      if(data.items.some(i=>i.code===code&&i.supplier===supplier))return;
      offset++;
      const id='i'+(Math.max(0,...data.items.map(i=>Number(i.id.slice(1))||0))+1);
      const item={...structuredClone(base),id,code,name,supplier,qty,rtp:`${set.prefix}-${code.slice(0,5)}-${String(index+1).padStart(3,'0')}`,drawing:'B01',next:day(TODAY,20+offset*6),cadence:base.cadence,children:[],demoScenario:'network-'+supplier};
      delete item.price;delete item.last;delete item.family;data.items.push(item);
      const costs=scaled(source.costs,k),approved=quoteFor(item,'Approved',start,null,costs);
      approved.remark='Initial approved unit price for the current production plan.';
      if(status==='Waiting'){
        const r=request([item.id],'Approved',day(TODAY,-16),`Quarterly review - ${item.code}`,'network-waiting');
        r.due=day(TODAY,due);dispatch(r,supplier,[item.id],day(TODAY,-12));
      }else if(status==='Revised'){
        /* an approved revision this year: the plan value steps up from its effective month */
        const iso='2026-08-14',rev=quoteFor(item,'Approved',iso,approved,costs);   /* quoteFor applies the +3.5 % material / −2 % cycle time of a review */
        rev.effective=monthAfter(day(iso,5));rev.remark='Annual review: resin price up 3.5%; cycle time improved 2% after line balancing.';
        const history=data.history.find(h=>h.quote===rev.id);if(history)history.effective=rev.effective;
      }else if(status!=='Approved')quoteFor(item,status,day(TODAY,-(8+offset%6)),approved,costs);
    });
  }
  data.demoDataVersion=9;return data;
}
function populateDemoData(original){
  const base=original.demoDataVersion>=1?original:populateBaseDemoData(original);
  if(base.demoDataVersion>=9)return base;
  let data=base===original?structuredClone(original):base;
  if(!(data.demoDataVersion>=3))data=addFirstQuotationDemoParts(data);
  if(!(data.demoDataVersion>=4))data=addIssueQueueDemo(data);
  if(!(data.demoDataVersion>=5))data=topUpQueueDemo(data);
  if(!(data.demoDataVersion>=6))data=reopenRejectedDemo(data);
  if(!(data.demoDataVersion>=7))data=addEarlierRoundsDemo(data);
  if(!(data.demoDataVersion>=8))data=addMultiSupplierDemo(data);
  return addSupplierNetworkDemo(data);
}
function demoContext(data,templates){
  const clone=v=>structuredClone(v);
  const day=(iso,offset)=>{const d=new Date(iso+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)};
  const monthAfter=iso=>{const d=new Date(iso.slice(0,8)+'01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);return d.toISOString().slice(0,10)};   /* first day of the next month */
  const stamp=(iso,h=9)=>`${date(iso)}, ${String(h).padStart(2,'0')}:15 ICT`;
  const actor=(role,supplier)=>users.find(u=>supplier?u.supplier===supplier&&u.role===role:u.portal==='roki'&&u.role===role);
  const next=(records,prefix)=>prefix+String(Math.max(199,...records.map(r=>r.id.startsWith(prefix)?Number(r.id.slice(prefix.length))||0:0))+1).padStart(4,'0');
  const event=(action,role,iso,reason='')=>({action,role,user:actor(role).name,at:stamp(iso),reason,revision:1});
  // A real, readable one-page PDF attachment, generated locally without external URLs.
  const pdf=lines=>{
    const safe=s=>String(s).replace(/[^\x20-\x7e]/g,' ').replace(/[\\()]/g,'\\$&');
    const stream='BT /F1 11 Tf 50 790 Td '+lines.map((s,i)=>(i?'0 -22 Td ':'')+'('+safe(s)+') Tj').join('\n')+' ET';
    const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];
    let out='%PDF-1.4\n';const offsets=[0];objects.forEach((o,i)=>{offsets.push(out.length);out+=`${i+1} 0 obj\n${o}\nendobj\n`});
    const xref=out.length;out+=`xref\n0 6\n0000000000 65535 f \n`+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return 'data:application/pdf;base64,'+btoa(out);
  };
  const attachment=(q,it)=>({name:`${it.code}-cost-review.pdf`,kind:'drawing',type:'application/pdf',data:pdf(['WEBPARK - SAMPLE SUPPORTING DOCUMENT',`Quotation: ${q.id}`,`Part: ${it.code} / ${it.name}`,`Supplier: ${suppliers.find(s=>s.id===it.supplier).name}`,`Drawing revision: ${it.drawing}`,`Annual volume: ${it.qty} pieces`,`Proposed price: THB ${cash(q.total)} per piece`,`Effective from: ${q.effective}`,q.remark,'Cost items are detailed in the linked quotation.','Illustrative document for the interactive demo.'])});
  const mail=(id,to,subject,body,at,by,quote=null)=>{if(!data.emails.some(m=>m.id===id))data.emails.push({id,to:to.map(u=>u.id),subject,body,at,by,quote})};
  function request(items,status,iso,title,scenario){
    const count={'Draft':0,'Pending Check':1,'Pending Approve':2,Approved:3,Returned:1,Rejected:2,Cancelled:0}[status];
    const trail=[event('save','Issue',iso)];
    if(count>=1)trail.push(event('submit','Issue',day(iso,1)));
    if(count>=2)trail.push(event('advance','Check',day(iso,2),'Part scope, supplier assignment and response deadline verified.'));
    if(count>=3)trail.push(event('advance','Approve',day(iso,3),'Approved to request updated cost breakdowns. Supplier prices require separate approval.'));
    if(status==='Returned')trail.push(event('return','Check',day(iso,2),'Please confirm the annual volume against the latest production plan before resubmitting.'));
    if(status==='Rejected')trail.push(event('reject','Approve',day(iso,3),'Duplicate sourcing review; continue under the current approved contract.'));
    if(status==='Cancelled')trail.push(event('cancel','Issue',day(iso,1),'Production planning withdrew this review scope. No supplier notification was sent.'));
    const r={id:next(data.priceRequests,'RFQ-2026-'),title,purpose:'Quarterly sourcing review: verify material rates, production volume and process improvements against the current approved price.',message:'Please submit your itemized quotation, material price notice and confirmed production volume. Explain all changes against the approved baseline.',items:[...items],status,approvalStatus:status,deliveryStatus:'NotSent',due:day(TODAY,21),createdBy:actor('Issue').id,createdAt:stamp(iso),updatedAt:trail.at(-1).at,revision:1,versions:[],trail,notifications:[],demoScenario:scenario};
    if(status==='Approved'){r.approvedAt=trail.at(-1).at;r.approvedBy=actor('Approve').id}
    data.priceRequests.push(r);
    if(['Pending Check','Pending Approve','Returned','Rejected'].includes(status)){
      const role=status==='Pending Check'?'Check':status==='Pending Approve'?'Approve':'Issue';
      mail('M-DEMO-'+r.id,[actor(role)],`${r.id} - ${status}`,`${title}. ${trail.at(-1).reason||'Please review the request assigned to your role.'}`,r.updatedAt,trail.at(-1).user);
    }
    return r;
  }
  function dispatch(r,supplier,items,iso,existing){
    const n=existing||{id:next(data.notifications,'N-2026-'),supplier,items:[...items],created:stamp(iso,14),by:actor('Issue').name,due:r.due,message:r.message,read:false};
    n.priceRequestId=r.id;
    if(!existing)data.notifications.push(n);
    r.status='Sent';r.approvalStatus='Approved';r.deliveryStatus='Sent';r.sentAt=n.created;r.sentBy=actor('Issue').id;r.updatedAt=n.created;r.notifications.push(n.id);
    r.trail.push({...event('send','Issue',iso),at:n.created,reason:'Sent to the assigned supplier after completing internal approval.'});
    mail('M-DEMO-'+n.id,users.filter(u=>u.supplier===supplier),`${r.id} - quotation requested`,`${r.message} Parts: ${items.map(id=>data.items.find(i=>i.id===id).code).join(', ')}. Response due ${n.due}.`,n.created,n.by);
    return n;
  }
  function linkQuote(q){
    const it=data.items.find(i=>i.id===q.item);if(!it)return;
    if(!q.requestedBy){
      const start=day(q.quoteDate||TODAY,-8),r=request([it.id],'Approved',start,`Price review - ${it.code}`,`origin-${q.id}`);
      r.due=day(q.quoteDate||TODAY,7);
      q.requestedBy=dispatch(r,it.supplier,[it.id],day(start,4)).id;
    }
    if(!q.attachments.length)q.attachments.push(attachment(q,it));
    const nextRole={'Supplier approval':'Approve','ROKI Issue':'Issue','ROKI Check':'Check','ROKI Approve':'Approve',Reverted:'Issue',Rejected:'Issue',Approved:'Issue'}[q.status];
    if(nextRole){
      const recipients=['Supplier approval','Reverted','Rejected','Approved'].includes(q.status)?users.filter(u=>u.supplier===q.supplier&&(q.status==='Approved'||u.role===nextRole)):[actor(nextRole)];
      mail('M-DEMO-'+q.id,recipients,`${q.id} - ${q.status}`,`${it.code} ${it.name}: THB ${cash(q.total)} per piece. ${q.remark}`,q.trail.at(-1)?.at||stamp(q.quoteDate),q.trail.at(-1)?.user||actor('Issue',q.supplier).name,q.id);
    }
  }
  const source=supplier=>templates.quotes.find(q=>q.supplier===supplier&&q.status==='Approved');
  function newItem(supplier,index,scenario){
    const base=templates.items.find(i=>i.id===source(supplier).item),id='i'+(Math.max(0,...data.items.map(i=>Number(i.id.slice(1))||0))+1);
    const item={...clone(base),id,code:`${supplier==='s1'?'17230':supplier==='s2'?'17253':'17211'}-WP${String(index).padStart(2,'0')}-9000`,rtp:`WP-${supplier.toUpperCase()}-${String(index).padStart(3,'0')}`,drawing:'B02',qty:supplier==='s3'?180000:24000,next:day(TODAY,index%3===0?-4:14),cadence:3,children:[],demoScenario:scenario};
    delete item.price;delete item.last;data.items.push(item);return item;
  }
  function quoteFor(item,status,iso,baseline,costTemplate){
    const costs=clone(costTemplate||source(item.supplier).costs);
    if(baseline){for(const row of costs.material||[])if(row.rate)row.rate=r2(row.rate*1.035);for(const row of costs.process||[])if(row.time)row.time=r2(row.time*.98)}
    const q={id:next(data.quotes,'Q-'+iso.slice(0,4)+'-'),item:item.id,supplier:item.supplier,format:item.format,revision:baseline?1:0,status,previous:baseline?.total??totals(costs).total,costs,total:totals(costs).total,quantity:item.qty,drawing:item.drawing,effective:baseline?'2027-01-01':monthAfter(day(iso,5)),quoteDate:iso,remark:baseline?'Quarterly review: material rate increased 3.5%; cycle time improved 2% after line balancing. Packing and tooling rates are unchanged.':'Initial approved unit price following drawing B02 and the annual production plan.',attachments:[],versions:[],requestedBy:null,baseline:baseline?snapshotOf(baseline):null,trail:[],demoScenario:item.demoScenario};
    const completed={Draft:0,'Supplier approval':1,'ROKI Issue':2,'ROKI Check':3,'ROKI Approve':4,Approved:5,Reverted:3,Rejected:4}[status];
    for(let i=0;i<completed;i++){
      const [stage,action]=STAGES[i],role=stage.split('-')[1],who=actor(role,stage.startsWith('S-')?item.supplier:null);
      q.trail.push({stage,action,user:who.name,at:stamp(day(iso,i),9+i),reason:i>=2?'Cost breakdown, annual volume and supporting document reviewed.':''});
    }
    if(status==='Draft')q.trail.push({action:'Supplier saved draft',user:actor('Issue',item.supplier).name,at:stamp(iso)});
    if(status==='Reverted'||status==='Rejected')q.trail.push({action:status==='Reverted'?'Returned to supplier issuer for correction':'ROKI rejected quotation',user:actor(status==='Reverted'?'Check':'Approve').name,at:stamp(day(iso,4)),reason:status==='Reverted'?'Confirm the revised cycle time and attach the signed material price notice before resubmission.':'The proposed increase is outside the agreed review terms; prepare a new quotation using the contracted material basis.'});
    if(status==='Reverted')q.versions.push({revision:0,status:'Reverted',total:q.total,remark:'Previous proposal: production volume required correction.',costs:clone(costs),attachments:[],effective:q.effective,quantity:18000,drawing:'B01',previous:q.previous,at:stamp(day(iso,-1))});
    data.quotes.push(q);linkQuote(q);
    if(status==='Approved'){data.history.push({item:item.id,effective:q.effective,price:q.total,quote:q.id,reason:q.remark});item.price=q.total;item.last=day(iso,4)}
    return q;
  }
  return {clone,day,stamp,actor,next,event,request,dispatch,linkQuote,source,newItem,quoteFor};
}
function populateBaseDemoData(original){
  if(original.demoDataVersion>=1)return original;
  const data=structuredClone(original),templates=seed();
  for(const key of ['priceRequests','notifications','quotes','items','history','emails','audit'])data[key]||=[];
  const {clone,day,stamp,actor,next,request,dispatch,linkQuote,source,newItem,quoteFor}=demoContext(data,templates);
  // Complete the provenance of the supplied sample quotations, without changing their prices/statuses.
  for(const template of templates.quotes){const q=data.quotes.find(q=>q.id===template.id);if(q)linkQuote(q)}
  for(const n of [...data.notifications])if(n.id==='N-DEMO-001'&&!n.priceRequestId){
    const r=request(n.items,'Approved','2026-11-10','Quarterly HOLDER material review','holder-waiting');r.due=n.due;dispatch(r,n.supplier,n.items,'2026-11-17',n);
  }
  // Each supplier has usable work at every quotation stage, plus a valid approved baseline.
  for(const supplier of coreSuppliers()){
    for(const [index,status] of ['Draft','Supplier approval','ROKI Issue','ROKI Check','ROKI Approve','Reverted','Rejected','Approved'].entries()){
      const item=newItem(supplier.id,index+1,`${supplier.id}-${status}`);
      const approved=quoteFor(item,'Approved',demoStart(item),null);
      if(status!=='Approved')quoteFor(item,status,'2026-11-10',approved);
    }
    // An unstarted request provides a working 'Prepare quotation' action for each supplier.
    const item=newItem(supplier.id,20,`${supplier.id}-waiting`);quoteFor(item,'Approved',demoStart(item),null);
    const r=request([item.id],'Approved','2026-11-01',`November review - ${item.code}`,`${supplier.id}-waiting-request`);
    r.due=supplier.id==='s2'?'2026-11-16':'2026-12-09';dispatch(r,supplier.id,[item.id],'2026-11-05');
  }
  // The previously blank second source for MESH now has an approved qualification quotation.
  const secondSource=data.items.find(i=>i.id==='i9'&&i.code==='17211-K16-9022');
  if(secondSource&&!data.quotes.some(q=>q.item===secondSource.id)){
    secondSource.demoScenario='mesh-second-source';secondSource.next='2026-12-15';
    const meshCosts=clone(templates.quotes.find(q=>q.item==='i8'&&q.status==='Approved').costs);
    meshCosts.material.forEach(row=>{row.rate=r2(row.rate*1.02)});
    quoteFor(secondSource,'Approved','2026-07-20',null,meshCosts);
  }
  for(const [index,status] of ['Draft','Returned','Pending Check','Pending Approve','Approved','Rejected','Cancelled'].entries()){
    const item=newItem(coreSuppliers()[index%3].id,30+index,`internal-${status}`);quoteFor(item,'Approved',demoStart(item),null);
    const r=request([item.id],status,'2026-11-10',`${status==='Returned'?'Production volume confirmation':'Quarterly sourcing review'} - ${item.code}`,`internal-${status}`);
    if(status==='Returned'){
      r.revision=2;r.versions=[{revision:1,title:r.title,purpose:r.purpose,due:r.due,message:r.message,items:[item.id],status:'Pending Check',at:stamp('2026-11-11')}];
    }
  }
  data.audit.push({action:'Sample sourcing cycles available',user:'Demo data',at:stamp(TODAY),reason:'Linked requests, supplier responses, approvals, price history and simulated notifications for presentation.'});
  data.demoDataVersion=1;
  return data;
}
