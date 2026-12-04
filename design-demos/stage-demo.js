'use strict';
/* Sample data for meeting 3, added once per browser store:
     · four presentation examples (injection cycle time / rubber direct process price / ASSY management % / special transport)
     · RFQ rounds: one collecting offers from five suppliers, one just awarded (New Part in WEBPARK Issue),
       one awarded and fully approved (ready to start mass production). */
function stageCosts(item,spec,v){
  const c=blankRequestCosts(item,{formulaVersion:formulaSetCurrent(item),...spec}),cfg=cfgOf(c);
  const rows=(key,list)=>{const s=cfg.sections.find(s=>s.key===key);if(!s||!list)return;c[key]=list.map(values=>{const row=blankRow(s);for(const [k,value] of Object.entries(values))if(k in row||k==='special')row[k]=value;return row})};
  rows('material',v.material);rows('components',v.components);rows('process',v.process);rows('packing',v.packing);rows('transport',v.transport);
  rows('equipment',v.tool);rows('investment',v.tool&&v.tool.map(t=>({...t,newInv:t.amount,common:0})));
  c.profit=v.profit??8;c.basis=v.basis??'process';
  for(const [key,value] of Object.entries(v.adj||{}))if(key in c)c[key]=value;
  return c;
}
const STAGE_BASE={
  injection:k=>({material:[{code:'MAT-PP-GF30',name:'PP-GF30',origin:'Local',weight:0.128,scrap:0.011,rate:Math.round(68*k*100)/100,loss:2}],process:[{name:'Injection',machine:'250T',cavity:2,time:Math.round(62*k),rate:0.18},{name:'Inspection',machine:'Station',cavity:1,time:12,rate:0.05}],packing:[{name:'Carton box',amount:38,qty:60}],transport:[{name:'Truck round trip',trip:2600,qty:Math.round(2400/k)}],tool:[{name:'Injection mould',amount:Math.round(620000*k),volume:200000,cavity:2}]}),
  rubber:k=>({material:[{code:'EPDM-60',name:'EPDM 60 Shore A',origin:'Local',weight:0.094,scrap:0.009,rate:Math.round(112*k*100)/100,loss:3}],process:[{name:'Compression moulding',fixed:Math.round(6.8*k*100)/100},{name:'Trimming',fixed:1.2}],packing:[{name:'Plastic bag',amount:12,qty:100}],transport:[{name:'Truck round trip',trip:2800,qty:1000}],tool:[{name:'Rubber mould',amount:Math.round(180000*k),volume:90000,cavity:8}]}),
  assembly:k=>({components:[{partNo:'CASE-2201',name:'Case, air cleaner',origin:'Local',qty:1,rate:Math.round(34*k*100)/100},{partNo:'ELEM-2202',name:'Element comp.',origin:'Import',qty:1,rate:Math.round(27.5*k*100)/100}],material:[{name:'PP resin',origin:'Local',weight:0.21,runner:0.02,rate:Math.round(52*k*100)/100}],process:[{name:'Assembly line',machine:'Line 02',cavity:1,time:75,rate:Math.round(0.16*k*1000)/1000}],packing:[{name:'Returnable box',amount:45,qty:24}],transport:[{name:'Truck round trip',trip:3200,qty:600}],tool:[{name:'Assembly jig',amount:Math.round(150000*k),volume:60000}]})
};
function stageItem(code,name,supplier,partType,extra){
  const type=PART_TYPES.find(t=>t.id===partType),id='i'+(Math.max(0,...db.items.map(i=>Number(i.id.slice(1))||0))+1);
  const item={id,code,name,supplier,format:type.format,formulaSet:type.set,partType,family:code,rtp:extra?.rtp||code,drawing:'A01',qty:extra?.qty||24000,cadence:3,next:addMonths(TODAY,4),price:null,last:null,children:[]};
  db.items.push(item);return item;
}
function stageExamples(){
  const ctx=demoContext(db,seed());
  const cases=[
    {code:'EX1-INJ-COVER',name:'COVER, AIR/C — injection (cycle time)',supplier:'s1',type:'sp-injection',rtp:'MSP0101-001-A01',kind:'injection',next:k=>STAGE_BASE.injection(k)},
    {code:'EX2-RUB-TUBE',name:'TUBE, AIR CONN — rubber (direct process price)',supplier:'s2',type:'sp-rubber',rtp:'MSP0102-002-A01',kind:'rubber',next:k=>STAGE_BASE.rubber(k)},
    {code:'EX3-ASSY-CLEANER',name:'AIR CLEANER ASSY — management % and loss %',supplier:'s3',type:'assy-large',rtp:'FGA0103-003-A01',kind:'assembly',qty:2400,next:k=>({...STAGE_BASE.assembly(k),adj:{management:k>1?4:3,loss:2,componentLoss:k>1?1.5:1}})},
    {code:'EX4-ASSY-DUCT',name:'DUCT ASSY — special transport (volatile price)',supplier:'s1',type:'assy-variable',rtp:'FGA0104-004-A01',kind:'assembly',qty:1800,next:k=>{const v=STAGE_BASE.assembly(k);if(k>1){v.transport=[...v.transport,{name:'ส่วนต่างค่าเที่ยว (พิเศษ)',trip:0,qty:600,extra:400,special:true}];v.adj={transportFee:7}}return v}}
  ];
  for(const x of cases){
    /* assemblies are planned per month (2,400 / 1,800 sets), single parts per year; the current prices started in March */
    const item=stageItem(x.code,x.name,x.supplier,x.type,{rtp:x.rtp,qty:x.qty});
    const spec={quantity:item.qty,drawing:item.drawing,effective:'2026-03-01'};
    const before=ctx.quoteFor(item,'Approved','2026-02-16',null,stageCosts(item,spec,x.next(1)));
    const current=ctx.quoteFor(item,'ROKI Check','2026-11-20',null,stageCosts(item,spec,x.next(1.06)));
    current.baseline=snapshotOf(before);current.previous=before.total;current.revision=1;current.effective='2027-01-01';
    current.remark='Price revision: material and handling rates changed; see the red figures.';
  }
}
function stageOffer(item,notice,costs,status,iso){
  const who=role=>users.find(u=>u.supplier===item.supplier&&u.role===role).name,at=h=>`${date(iso)}, ${h}:15 ICT`;
  const q={id:nextQuoteId(),item:item.id,supplier:item.supplier,format:item.format,revision:0,status,previous:null,costs,total:totals(costs).total,quantity:item.qty,drawing:item.drawing,effective:notice.forms[item.id].effective,quoteDate:iso,remark:'First offer for this new part.',attachments:[],versions:[],requestedBy:notice.id,baseline:null,itemSnapshot:partIdentity(item),trail:[{stage:'S-Issue',action:STAGES[0][1],user:who('Issue'),at:at('09')},{stage:'S-Approve',action:'Supplier approved and sent the RFQ offer',user:who('Approve'),at:at('10')}]};
  db.quotes.push(q);return q;
}
function stageRfqs(){
  const round=(data,offers,iso)=>{
    const e=rfqCreate({...data,format:PART_TYPES.find(t=>t.id===data.partType).format,invited:data.invited});
    e.by='Somchai K.';
    for(const item of rfqItems(e)){
      const factor=offers[item.supplier];if(!factor)continue;
      const notice=db.notifications.find(n=>n.rfq===e.id&&n.items.includes(item.id));
      const base=STAGE_BASE[data.kind](factor);
      stageOffer(item,notice,stageCosts(item,{quantity:e.qty,drawing:e.drawing,effective:e.effective},base),'RFQ Offer',iso);
    }
    return e;
  };
  const common={drawing:'A00',effective:addMonths(TODAY,2),note:'Please quote this new part with a full cost breakdown.'};
  round({...common,code:'NP-CLIP-2601',name:'CLIP, AIR DUCT (new model)',partType:'sp-injection',rtp:'MSP0201-001-A00',qty:48000,due:addDays(TODAY,12),invited:['s1','s2','s3','s4','s5'],kind:'injection'},{s1:1.04,s3:0.98,s4:0.95,s5:1.09},addDays(TODAY,-4));
  const rubber=round({...common,code:'NP-SEAL-2602',name:'SEAL, FILTER HOUSING (new model)',partType:'sp-rubber',rtp:'MSP0202-002-A00',qty:30000,due:addDays(TODAY,-6),invited:['s2','s3','s4'],kind:'rubber'},{s2:1.03,s3:1.1,s4:0.96},addDays(TODAY,-12));
  const duct=round({...common,code:'NP-DUCT-2603',name:'DUCT ASSY, INTAKE (new model)',partType:'assy-large',rtp:'FGA0203-003-A00',qty:18000,due:addDays(TODAY,-30),invited:['s1','s3','s5'],kind:'assembly'},{s1:0.97,s3:1.05,s5:1.02},addDays(TODAY,-40));
  for(const [e,winner] of [[rubber,'s4'],[duct,'s1']]){
    const won=rfqItems(e).find(i=>i.supplier===winner),q=rfqQuoteOf(won);
    e.status='awarded';e.winner=winner;e.newPartItem=won.id;e.awardedAt=timestamp();e.awardNote='Lowest total cost with complete breakdown.';won.lifecycle='newpart';
    q.status='ROKI Issue';q.trail.push({action:'Selected as the RFQ winner · '+e.id,user:'Somchai K.',at:timestamp(),reason:e.awardNote});
    e.history.push({action:'Winner: '+supplierName(winner),user:'Somchai K.',at:timestamp(),reason:e.awardNote});
    for(const item of rfqItems(e).filter(i=>i!==won)){item.rfqClosed=true;const other=rfqQuoteOf(item);if(other){other.status='RFQ Closed'}email(usersOf('supplier',null,item.supplier),`[WEBPARK] ${e.id} · ผลการคัดเลือก: ไม่ได้รับเลือกในรอบนี้ (${e.code})`,'ขอบคุณสำหรับใบเสนอราคา รอบนี้บริษัทได้คัดเลือกผู้ขายรายอื่น',other?.id)}
    email(usersOf('supplier',null,winner),`[WEBPARK] ${e.id} · ผลการคัดเลือก: ได้รับเลือก (${e.code})`,'ขอบคุณครับ ใบเสนอราคาของท่านได้รับการคัดเลือกสำหรับชิ้นงานใหม่นี้',q.id);
  }
  /* the third round already passed the official approval and waits to start mass production */
  const won=rfqItems(duct).find(i=>i.supplier==='s1'),q=rfqQuoteOf(won);
  for(const [stage,action] of STAGES.slice(2))q.trail.push({stage,action,user:users.find(u=>u.portal==='roki'&&u.role===stage.split('-')[1]).name,at:timestamp()});
  q.status='Approved';q.effective=addMonths(TODAY,1);won.price=q.total;won.last=TODAY;db.history.push({item:won.id,effective:q.effective,price:q.total,quote:q.id,reason:q.remark});
}
/* parts added to Parts & assemblies with no supplier yet: the open round's part, and two waiting for an RFQ */
function stageSourcing(){
  const add=(code,name,partType,rtp,qty)=>{
    if(db.items.some(i=>i.code===code&&(!i.supplier||i.lifecycle!=='rfq')))return;
    const t=PART_TYPES.find(x=>x.id===partType);
    db.items.push({id:nextItemId(),code,name,supplier:null,lifecycle:'sourcing',format:t.format,formulaSet:t.set,partType,family:code,rtp,drawing:'A00',qty,cadence:3,next:null,price:null,last:null,children:[]});
  };
  if(rfqEvents().some(e=>e.code==='NP-CLIP-2601'&&e.status==='open'))add('NP-CLIP-2601','CLIP, AIR DUCT (new model)','sp-injection','MSP0201-001-A00',48000);
  add('NP-COVER-2604','COVER, RESONATOR (new model)','sp-injection','MSP0204-004-A00',24000);
  add('NP-GROMMET-2605','GROMMET, SNORKEL (new model)','sp-rubber','MSP0205-005-A00',36000);
}
function prepareStageData(){
  if(db.stageDemo>=2)return false;
  if(!db.stageDemo){stageExamples();stageRfqs()}
  stageSourcing();
  db.stageDemo=2;persist();return true;
}
prepareStageData();
