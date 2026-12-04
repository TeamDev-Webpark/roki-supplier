'use strict';
/* Sample RFQ rounds for the wider supplier network (s6–s10), added once per browser store.
   Together with the rounds in stage-demo.js they show every state an invited supplier can be in:
     · to quote (invited, nothing sent)        · awaiting internal approval (Supplier approval)
     · sent (RFQ Offer)                        · selected → New Part in WEBPARK Check / Approve
     · not selected (RFQ Closed)               · closed without a reply (deadline passed / awarded first)
   An offer counts as sent only once the Supplier's approver moved it to RFQ Offer.
   Like pm-mold.js this never calls persist(): the rounds are rebuilt identically (fixed ids and dates)
   until the next save, so a reset in another tab is never overwritten. */
function networkRound(spec){
  const stamp=(iso,h)=>`${date(iso)}, ${String(h).padStart(2,'0')}:15 ICT`,sent=addDays(TODAY,spec.sentDays);
  const type=PART_TYPES.find(t=>t.id===spec.partType);
  const e={id:nextRfqCode(),status:'open',winner:null,newPartItem:null,created:stamp(sent,9),by:'Somchai K.',history:[],code:spec.code,name:spec.name,partType:spec.partType,format:type.format,rtp:spec.rtp,qty:spec.qty,drawing:'A00',effective:addMonths(TODAY,2),due:addDays(TODAY,spec.dueDays),note:'Please quote this new part with a full cost breakdown.',invited:Object.keys(spec.offers),demoScenario:'network-rfq'};
  rfqEvents().push(e);
  for(const supplier of e.invited){
    const {item,n}=rfqInvite(e,supplier);
    n.id=`N-${e.id}-${supplier}`;n.created=stamp(sent,10);n.createdISO=sent+'T03:15:00.000Z';
    const offer=spec.offers[supplier];if(!offer)continue;
    const [factor,status]=offer,iso=addDays(sent,3);
    const costs=stageCosts(item,{quantity:e.qty,drawing:e.drawing,effective:e.effective},STAGE_BASE[spec.kind](factor));
    const q=stageOffer(item,n,costs,status==='Supplier approval'?'Supplier approval':'RFQ Offer',iso);
    if(status==='Supplier approval')q.trail.pop();
  }
  e.history.push({action:'RFQ sent to '+e.invited.length+' suppliers',user:e.by,at:e.created});
  return e;
}
/* the winner's offer enters WEBPARK's official approval; the other rows close with or without an offer */
function networkAward(e,winner,steps,iso){
  const at=`${date(iso)}, 14:30 ICT`,note='Lowest total cost with a complete breakdown and capacity confirmed.';
  const won=rfqItems(e).find(i=>i.supplier===winner),q=rfqQuoteOf(won);
  e.status='awarded';e.winner=winner;e.newPartItem=won.id;e.awardedAt=at;e.awardNote=note;won.lifecycle='newpart';
  q.status='ROKI Issue';q.trail.push({action:'Selected as the RFQ winner · '+e.id,user:'Somchai K.',at,reason:note});
  e.history.push({action:'Winner: '+supplierName(winner),user:'Somchai K.',at,reason:note});
  for(const [k,[stage,action]] of STAGES.slice(2,2+steps).entries()){q.trail.push({stage,action,user:users.find(u=>u.portal==='roki'&&u.role===stage.split('-')[1]).name,at:`${date(addDays(iso,k+1))}, 10:00 ICT`})}
  q.status=['ROKI Issue','ROKI Check','ROKI Approve'][steps];
  for(const item of rfqItems(e).filter(i=>i!==won)){
    item.rfqClosed=true;const other=rfqQuoteOf(item);
    if(other){if(!rfqSentOffer(other))other.rfqUnsent=true;other.status='RFQ Closed';other.trail.push({action:'RFQ closed · not selected',user:'Somchai K.',at,reason:'Another supplier was selected in this round.'})}
  }
}
function prepareNetworkDemo(){
  if(db.networkDemo>=2||typeof stageOffer!=='function'||!suppliers.some(s=>s.id==='s10'))return;
  if(!(db.networkDemo>=1)){
  /* open round: two offers sent, one waiting for the Supplier's own approver, one supplier has not started */
  networkRound({code:'NP-BRACKET-2606',name:'BRACKET, INTAKE DUCT (new model)',partType:'sp-injection',rtp:'MSP0206-006-A00',qty:42000,kind:'injection',sentDays:-6,dueDays:9,
    offers:{s7:[1.02,'RFQ Offer'],s9:[0.97,'RFQ Offer'],s10:[1.05,'Supplier approval'],s6:null}});
  /* awarded to Rayong Plastic: its New Part offer is at WEBPARK Check; one offer lost, one supplier never replied */
  const cover=networkRound({code:'NP-COVER-2607',name:'COVER, SUB TANK (new model)',partType:'sp-injection',rtp:'MSP0207-007-A00',qty:36000,kind:'injection',sentDays:-34,dueDays:-20,
    offers:{s7:[0.96,'RFQ Offer'],s9:[1.04,'RFQ Offer'],s10:null}});
  networkAward(cover,'s7',1,addDays(TODAY,-16));
  /* awarded to Ayutthaya Assembly: waiting for WEBPARK's final approval; the candidate's draft was never sent */
  const caseAssy=networkRound({code:'NP-CASE-2608',name:'CASE ASSY, RESONATOR (new model)',partType:'assy-large',rtp:'FGA0208-008-A00',qty:15000,kind:'assembly',sentDays:-40,dueDays:-25,
    offers:{s8:[0.98,'RFQ Offer'],s1:[1.06,'RFQ Offer'],s10:[1.01,'Supplier approval']}});
  networkAward(caseAssy,'s8',2,addDays(TODAY,-21));
  db.networkDemo=1;
  }
  /* v2 · every Supplier account has an RFQ waiting for its price, so any login can show the quoting flow:
     two open rounds sent this week, nobody has started yet */
  networkRound({code:'NP-DUCT-2609',name:'DUCT, AIR INLET (new model)',partType:'sp-injection',rtp:'MSP0209-009-A00',qty:30000,kind:'injection',sentDays:-2,dueDays:12,
    offers:{s1:null,s2:null,s3:null,s5:null,s9:null}});
  networkRound({code:'NP-CASE-2610',name:'CASE ASSY, AIR FILTER (new model)',partType:'assy-large',rtp:'FGA0210-010-A00',qty:24000,kind:'assembly',sentDays:-1,dueDays:14,
    offers:{s4:null,s6:null,s7:null,s8:null,s10:null}});
  db.networkDemo=2;
}
prepareNetworkDemo();
window.addEventListener('storage',e=>{
  if(e.key!==STORE||!e.newValue||!db)return;
  const before=db.networkDemo;prepareNetworkDemo();
  if(db.networkDemo!==before&&user&&document.readyState!=='loading'&&!document.querySelector('.dialog'))render();
});
