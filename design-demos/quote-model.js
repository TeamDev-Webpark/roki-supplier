'use strict';
/* Quotation cost model.
   The formulas are DATA, not code: a versioned "formula set" (see defaultFormulaStore) says, per quotation format,
   which cost sections and columns exist, how each row is calculated, which % adjustments apply, how profit & admin
   and spare part cost are based, how amounts are rounded, and how the total is built. ROKI edits it on the
   "Calculation formulas" page; every save is a new version with a reason. A quotation keeps the version it was
   issued under (costs.fv), so approved prices never change when formulas change.
   Defaults mirror ROKI's own sheets: Single Part → docs/sample -QT.xls, Assembly → docs/QT-ASSY.pdf. */

const num=v=>Number(v)||0;
const LOCAL_IMPORT=['Local','Import'],ORIGIN3=['Local','Import','Supply'];

/* ---------- safe formula engine (no eval) ----------
   numbers, column names, + - * / ^ ( ), comparisons, min max round abs sqrt if(cond,a,b) */
function parseFormula(src){
  const text=String(src||'');
  if(!text.trim())throw new Error('Formula is empty.');
  const toks=[],re=/\s*(?:(\d+(?:\.\d+)?|\.\d+)|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|==|!=|[-+*/^(),<>]))/y;
  let pos=0;
  while(pos<text.length){
    re.lastIndex=pos;const m=re.exec(text);
    if(!m){if(/^\s*$/.test(text.slice(pos)))break;throw new Error('Formula has an unexpected symbol.')}
    toks.push(m[1]!==undefined?{k:'n',n:Number(m[1])}:m[2]!==undefined?{k:'id',v:m[2]}:{k:'op',v:m[3]});pos=re.lastIndex;
  }
  let i=0;const vars=new Set(),isOp=(t,...ops)=>t&&t.k==='op'&&ops.includes(t.v),peek=()=>toks[i],take=()=>toks[i++];
  const expect=op=>{if(!isOp(peek(),op))throw new Error('Check the brackets in the formula.');take()};
  const bin=(op,a,b)=>({'+':e=>a(e)+b(e),'-':e=>a(e)-b(e),'*':e=>a(e)*b(e),'/':e=>a(e)/b(e),'<':e=>+(a(e)<b(e)),'>':e=>+(a(e)>b(e)),'<=':e=>+(a(e)<=b(e)),'>=':e=>+(a(e)>=b(e)),'==':e=>+(a(e)===b(e)),'!=':e=>+(a(e)!==b(e))}[op]);
  const FN={min:(...a)=>Math.min(...a),max:(...a)=>Math.max(...a),round:(x,n=0)=>{const f=10**n;return Math.round(x*f)/f},abs:Math.abs,sqrt:Math.sqrt};
  function cmp(){let l=add();while(isOp(peek(),'<','>','<=','>=','==','!=')){const op=take().v;l=bin(op,l,add())}return l}
  function add(){let l=mul();while(isOp(peek(),'+','-')){const op=take().v;l=bin(op,l,mul())}return l}
  function mul(){let l=unary();while(isOp(peek(),'*','/')){const op=take().v;l=bin(op,l,unary())}return l}
  function unary(){if(isOp(peek(),'-')){take();const e=unary();return env=>-e(env)}if(isOp(peek(),'+')){take();return unary()}return pow()}
  function pow(){const b=primary();if(isOp(peek(),'^')){take();const e=unary();return env=>Math.pow(b(env),e(env))}return b}
  function primary(){
    const t=take();if(!t)throw new Error('Formula is incomplete.');
    if(t.k==='n')return()=>t.n;
    if(t.k==='id'){
      if(isOp(peek(),'(')){
        take();const args=[];if(!isOp(peek(),')')){args.push(cmp());while(isOp(peek(),',')){take();args.push(cmp())}}expect(')');
        if(t.v==='if'){if(args.length!==3)throw new Error('Formula uses an unknown function.');return env=>args[0](env)?args[1](env):args[2](env)}
        const f=FN[t.v];if(!f||!args.length)throw new Error('Formula uses an unknown function.');
        return env=>f(...args.map(a=>a(env)));
      }
      vars.add(t.v);return env=>num(env[t.v]);
    }
    if(isOp(t,'(')){const e=cmp();expect(')');return e}
    throw new Error('Formula has an unexpected symbol.');
  }
  const fn=cmp();if(i<toks.length)throw new Error('Check the brackets in the formula.');
  return {fn,vars};
}
const EXPR_CACHE=new Map();
function compileExpr(src){
  const key=String(src||'');if(EXPR_CACHE.has(key))return EXPR_CACHE.get(key);
  let r;try{r={...parseFormula(key),error:null}}catch(e){r={fn:()=>NaN,vars:new Set(),error:e.message}}
  EXPR_CACHE.set(key,r);return r;
}

/* ---------- rounding ---------- */
function roundBy(v,mode,d){
  if(mode==='none')return v;                       /* keep full precision (Excel sheets show 2 decimals but do not round) */
  const f=10**d;
  if(mode==='truncate')return Math.floor(v*f+1e-7)/f;
  if(mode==='ceil')return Math.ceil(v*f-1e-7)/f;
  return Math.round(v*f)/f;
}
const r2=v=>Math.round(v*100)/100;

/* ---------- default formula set ----------
   field = [key, label, type('text'|'number'|'origin'), options, {positive, def, req}] */
const fld=(key,label,type,options,flags)=>[key,label,type,options||null,flags||{}];
function defaultFormats(){
  const fmt=(qtyLabel,sections)=>({qtyLabel,sections,profit:{percent:15,base:'process',bases:['process','subtotal'],lock:true},spare:{percent:0,base:'process',lock:true},rounding:{decimals:2,section:'round',profit:'truncate',spare:'truncate',total:'round'},total:'subtotal+profit+spare'});
  const adj=(key,label,percent,extra)=>({key,label,percent,of:'self',lock:true,...extra});
  return {
    'Single Part':fmt('Quantity / year',[
      {key:'material',letter:'A',label:'Material',expr:'(weight+scrap)*rate',
        fields:[fld('code','Material code / spec','text'),fld('name','Material name','text',null,{req:true}),fld('origin','Imp / Loc','origin',LOCAL_IMPORT),fld('weight','Part wt · kg','number'),fld('scrap','Scrap wt · kg','number'),fld('rate','Cost · THB/kg','number')],
        adj:[adj('materialLoss','Material loss',3)]},
      {key:'components',letter:'B',label:'Component parts',expr:'qty*rate',
        fields:[fld('partNo','Part no.','text',null,{req:true}),fld('name','Part name','text',null,{req:true}),fld('origin','Import / Local / Supply','origin',ORIGIN3),fld('qty','Qty','number',null,{def:1}),fld('rate','Price · THB','number')],
        adj:[adj('componentLoss','Component loss',0)]},
      {key:'process',letter:'C',label:'Process',expr:'rate*time/cavity',
        fields:[fld('name','Process','text',null,{req:true}),fld('machine','M/C','text'),fld('cavity','Cavity','number',null,{positive:true,def:1}),fld('time','Time · sec','number'),fld('rate','Charge · THB/sec','number')],adj:[]},
      {key:'packing',letter:'D',label:'Packing & transport',expr:'amount/qty',
        fields:[fld('name','Type','text',null,{req:true}),fld('amount','Cost · THB','number'),fld('qty','Qty · pcs','number',null,{positive:true,def:1})],adj:[]},
      {key:'equipment',letter:'E',label:'Equipment',expr:'amount/volume',
        fields:[fld('name','Dies & jig','text',null,{req:true}),fld('origin','Imp / Loc','origin',LOCAL_IMPORT),fld('cavity','Cavity','number',null,{positive:true,def:1}),fld('amount','Dies & jig cost · THB','number'),fld('volume','Volume · pcs','number',null,{positive:true,def:1})],
        adj:[adj('pm','PM / interest',5,{ofKey:'pmBasis',of:'process',choices:[{value:'process',label:'Process cost (C)',of:'process'},{value:'equipment',label:'Dies & jig total',of:'self'}]})]}
    ]),
    'Assembly':fmt('Monthly quantity',[
      {key:'components',letter:'A',label:'Component parts',expr:'rate*qty',
        fields:[fld('partNo','Part no.','text',null,{req:true}),fld('name','Part name','text',null,{req:true}),fld('origin','Imp / Loc','origin',LOCAL_IMPORT),fld('rate','Unit cost · THB','number'),fld('qty','Qty','number',null,{def:1})],
        adj:[adj('management','Management',0.5)]},
      {key:'material',letter:'B',label:'Material',expr:'(weight+runner)*rate',
        fields:[fld('name','Material','text',null,{req:true}),fld('origin','Imp / Loc','origin',LOCAL_IMPORT),fld('weight','Part wt · kg','number'),fld('runner','Runner wt · kg','number'),fld('rate','THB / kg','number')],
        adj:[adj('loss','Material loss',3)]},
      {key:'process',letter:'C',label:'Process',expr:'rate*time/cavity',
        fields:[fld('name','Process','text',null,{req:true}),fld('machine','M/C','text'),fld('cavity','Cavity','number',null,{positive:true,def:1}),fld('time','CT · sec','number'),fld('rate','Cost/CT · THB/sec','number')],adj:[]},
      {key:'investment',letter:'D',label:'Investment',expr:'amount/volume',
        fields:[fld('name','Mold / die / jig','text',null,{req:true}),fld('origin','Imp / Loc','origin',LOCAL_IMPORT),fld('amount','Total investment · THB','number'),fld('volume','Volume · pcs','number',null,{positive:true,def:1})],adj:[]},
      {key:'packing',letter:'E',label:'Packing & transport',expr:'amount/qty',
        fields:[fld('name','Type','text',null,{req:true}),fld('amount','Cost · THB','number'),fld('qty','Qty · pcs','number',null,{positive:true,def:1})],adj:[]}
    ])
  };
}
/* Customer formula sets. A quotation FORMAT (Single Part / Assembly) can follow different customer sheets, each its own formula set:
   Injection, Rubber and Steel are the three Single Part sheets of docs/sample -QT.xls (Excel never rounds between steps);
   the standard set keeps the older paper form (rounded lines, profit on subtotal); “Assembly · QT-ASSY” follows docs/QT-ASSY.pdf
   (every line rounded to 2 decimals, Common / New investment, repayment, per-line maintenance). */
const FORMULA_FORMATS=['Single Part','Assembly'];
const CH=(key,label,options,def,flags)=>fld(key,label,'choice',options,{def,...flags});
const LOSS_OPTS=['Not included','Included'],REPAID_OPTS=['Not repaid','Repaid'],INV_OPTS=['New investment','Common tool'];
/* v2: the three Excel sheets + the QT-ASSY paper form. Excel does not round between steps; QT-ASSY rounds every line. */
function customerSheetFormats(){
  const adj=(key,label,percent,extra)=>({key,label,percent,of:'self',lock:true,...extra});
  const noRound={decimals:2,row:'none',section:'none',profit:'none',spare:'none',total:'round'};
  const sheet=kind=>{
    const lossDef=kind==='Steel'?0:3,perLinePM=kind!=='Injection';
    const equip=[fld('name','Dies & jig','text',null,{req:true}),fld('origin','Imp / Loc','origin',LOCAL_IMPORT),CH('invType','Investment type',INV_OPTS,INV_OPTS[0]),fld('cavity','Cavity','number',null,{positive:true,def:1}),fld('amount','Dies & jig cost · THB','number'),fld('volume','Volume · pcs','number',null,{positive:true,def:1}),CH('repaid','Tool repayment',REPAID_OPTS,REPAID_OPTS[0])];
    if(perLinePM)equip.push(fld('pm','Maintenance / interest %','number',null,{def:5}));
    return {qtyLabel:'Quantity / year',sections:[
      {key:'material',letter:'A',label:'Material',expr:'(weight+scrap)*rate*(1+loss/100)',
        fields:[fld('code','Material code / spec','text'),fld('name','Material name','text',null,{req:true}),fld('origin','Imp / Loc','origin',LOCAL_IMPORT),fld('weight','Part wt · kg','number'),fld('scrap','Scrap wt · kg','number'),fld('rate','Cost · THB/kg','number'),fld('loss','Loss %','number',null,{def:lossDef,fromAdj:'materialLoss'})],adj:[]},
      {key:'components',letter:'B',label:'Component parts',expr:'qty*rate*(1+loss/100)',
        fields:[fld('partNo','Part no.','text',null,{req:true}),fld('name','Part name','text',null,{req:true}),fld('origin','Import / Local / Supply','origin',ORIGIN3),fld('qty','Qty','number',null,{def:1}),fld('rate','Price · THB','number'),fld('loss','Loss %','number',null,{def:lossDef,fromAdj:'componentLoss'})],adj:[]},
      {key:'process',letter:'C',label:'Process',expr:'rate*time/cavity',
        fields:[fld('name','Process','text',null,{req:true}),fld('machine','M/C','text'),fld('cavity','Cavity','number',null,{positive:true,def:1}),fld('time','Time · sec','number'),fld('rate','Charge · THB/sec','number')],adj:[]},
      {key:'packing',letter:'D',label:'Packing & transport',expr:'amount*perPiece/qty*(1+pm/100)',
        fields:[fld('name','Type','text',null,{req:true}),fld('amount','Cost · THB','number'),fld('perPiece','Used per piece','number',null,{def:1}),fld('qty','Shared over qty · pcs','number',null,{positive:true,def:1}),fld('pm','Maintenance %','number',null,{def:0})],adj:[]},
      {key:'equipment',letter:'E',label:'Equipment',expr:perLinePM?'amount/volume*((1-repaid)+pm/100)':'amount/volume*(1-repaid)',
        fields:equip,adj:perLinePM?[]:[adj('pm','PM / interest',5,{of:'process'})]}
    ],profit:{percent:15,base:'process',bases:['process','subtotal'],lock:true},spare:{percent:15,base:'process',lock:true},rounding:{...noRound},total:'subtotal+profit+spare'};
  };
  const asm={qtyLabel:'Monthly quantity',sections:[
    {key:'components',letter:'A',label:'Component parts',expr:'rate*qty',
      fields:[fld('partNo','Part no.','text',null,{req:true}),fld('name','Part name','text',null,{req:true}),fld('origin','Imp / Loc','origin',LOCAL_IMPORT),fld('rate','Unit cost · THB','number'),fld('qty','Qty','number',null,{def:1})],adj:[adj('management','Management',0.5)]},
    {key:'material',letter:'B',label:'Material',expr:'(weight+runner)*rate',
      fields:[fld('name','Material','text',null,{req:true}),fld('origin','Imp / Loc','origin',LOCAL_IMPORT),fld('weight','Part wt · kg','number'),fld('runner','Runner wt · kg','number'),fld('rate','THB / kg','number'),CH('lossApplies','Loss',LOSS_OPTS,LOSS_OPTS[1])],adj:[adj('loss','Material loss',3,{of:'rows:lossApplies'})]},
    {key:'process',letter:'C',label:'Process',expr:'rate*time/cavity',
      fields:[fld('name','Process','text',null,{req:true}),fld('machine','M/C','text'),fld('cavity','Cavity','number',null,{positive:true,def:1}),fld('time','CT · sec','number'),fld('rate','Cost/CT · THB/sec','number')],adj:[]},
    {key:'investment',letter:'D',label:'Investment',expr:'(common+newInv)/volume*(1-repaid)+pm/100*if(pmBase>0,pmBase,(common+newInv)/volume)',
      fields:[fld('name','Mold / die / jig','text',null,{req:true}),fld('origin','Imp / Loc / Supply','origin',ORIGIN3),fld('common','Common investment · THB','number'),fld('newInv','New investment · THB','number',null,{alias:['amount']}),fld('volume','Volume · pcs','number',null,{positive:true,def:1}),CH('repaid','Tool repayment',REPAID_OPTS,REPAID_OPTS[0]),fld('pm','Maintenance %','number',null,{def:0}),fld('pmBase','Maintenance base · THB/pc','number',null,{def:0})],adj:[]},
    {key:'packing',letter:'E',label:'Packing & transport',expr:'amount*perPiece/qty*(1+pm/100)',
      fields:[fld('name','Type','text',null,{req:true}),fld('amount','Cost · THB','number'),fld('perPiece','Used per piece','number',null,{def:1}),fld('qty','Qty · pcs','number',null,{positive:true,def:1}),fld('pm','Maintenance %','number',null,{def:0})],adj:[]}
  ],profit:{percent:15,base:'process',bases:['process','subtotal'],lock:true},spare:{percent:0,base:'process',lock:true},rounding:{decimals:2,row:'round',section:'round',profit:'truncate',spare:'truncate',total:'round'},total:'subtotal+profit+spare'};
  return {injection:sheet('Injection'),rubber:sheet('Rubber'),steel:sheet('Steel'),'assembly-qt':asm};
}
/* Sets: the two built-in ones (as before) plus one per customer sheet. Every version carries both formats so editors never meet a gap. */
/* ---------- form template: what the printed / filled quotation form looks like ----------
   Per format of a formula version: title, form code, header fields, cost titles, section headings and printed columns,
   blank grid lines, notes and signature boxes. Without a template the form is drawn the way it always was. */
const HEADER_FIELDS=[['date','Date'],['partNo','Part No.'],['rev','Rev. No.'],['qty','Qty'],['rtp','RTP Code'],['partName','Part Name'],['supplierRef','Quotation No.'],['ending','Ending']];
const SIGN_STAGES=[['S-Issue','Supplier · Issue'],['S-Approve','Supplier · Approve'],['R-Issue','ROKI · Issue'],['R-Check','ROKI · Check'],['R-Approve','ROKI · Approve'],['','Blank line (no stage)']];
function defaultTemplate(format){
  return {title:format==='Assembly'?'QUOTATION ( Assembly )':'QUOTATION ( Unit Part )',formCode:'',
    costTitle:{original:'Cost Original',revise:'Cost Revise {ordinal}'},
    header:HEADER_FIELDS.map(([key,label])=>({key,label,show:!['supplierRef','ending'].includes(key)})),
    notes:[],blankRows:0,
    sign:{supplier:[{label:'Approved by',stage:'S-Approve'},{label:'Issued by',stage:'S-Issue'}],roki:[{label:'Approved by',stage:'R-Approve'},{label:'Checked by',stage:'R-Check'},{label:'Issued by',stage:'R-Issue'}]}};
}
const templateOf=(cfg,format)=>{const d=defaultTemplate(format),t=cfg.template||{};return {...d,...t,costTitle:{...d.costTitle,...(t.costTitle||{})},header:t.header||d.header,sign:t.sign||d.sign,notes:t.notes||d.notes}};
const sectionHeading=s=>s.title||`${s.label} breakdown (${s.letter})`;
const sectionPrintCols=s=>s.printCols&&s.printCols.length?s.printCols:[...s.fields.map(f=>[f[0],f[1].replace(/ · .*/,'')]),['amount','Amount']];
const ordinalOf=n=>n===1?'1st':n===2?'2nd':n===3?'3rd':n+'th';
const costTitleOf=(tpl,revision)=>revision?String(tpl.costTitle.revise).replace('{ordinal}',ordinalOf(revision)).replace('{n}',revision):tpl.costTitle.original;

/* The customer's own layouts. Section titles and column headers follow the sample documents. */
const CUSTOMER_LAYOUTS={
  sheet:{
    template:{title:'QUOTATION ( Unit Part )',formCode:'',notes:['Remark : ( If you have revised quotation please cause fill down only. )'],blankRows:6,
      sign:{supplier:[{label:'Approved by',stage:'S-Approve'},{label:'Checked by',stage:''},{label:'Issued by',stage:'S-Issue'}],roki:[{label:'Approved by',stage:'R-Approve'},{label:'Checked by',stage:'R-Check'},{label:'Issued by',stage:'R-Issue'}]}},
    sections:{
      material:{title:'Zone Material Breakdown (A)',printCols:[['code','Material Code'],['name','Material Name'],['weight','Part Weight (kg)'],['scrap','Scrap Weight (kg)'],['rate','Cost/kg'],['origin','Imp / Loc'],['loss','Loss %'],['amount','COST']]},
      components:{title:'Component Part Breakdown (B)',printCols:[['partNo','Part No'],['name','Part Name'],['origin','Import / Local / Supply'],['qty','Qty'],['rate','Price'],['loss','Loss %'],['amount','Amount']]},
      process:{title:'Process Cost Breakdown ( C )',printCols:[['name','Process'],['machine','M/C'],['cavity','Cavity'],['time','Time (Sec)'],['rate','Charge (THB/Sec)'],['amount','Cost']]},
      packing:{title:'Packing & Transport Cost Breakdown ( D )',printCols:[['name','Type'],['amount','Cost'],['perPiece','Used per piece'],['qty','Qty'],['pm','Maintenance %'],['amount','Baht']]},
      equipment:{title:'Equipment Cost Breakdown ( E )',printCols:[['name','Dies & Jig'],['origin','Imp / Loc'],['invType','Investment'],['cavity','Cavity'],['amount','Dies & Jig Cost'],['volume','Vol.'],['repaid','Repayment'],['pm','Interest %'],['amount','Cost/Pcs']]}
    }},
  assy:{
    template:{title:'QUOTATION ( Unit Part )',formCode:'',costTitle:{original:'Cost Original',revise:'Cost Rev.{n}'},blankRows:2,
      header:HEADER_FIELDS.map(([key,label])=>({key,label:key==='supplierRef'?'No.':key==='qty'?'Qty/M':label,show:!['ending'].includes(key)||true})),
      notes:['1. Management 0.5 % (ค่าบริหารจัดการเพิ่มเติมกับ Component Part)','2. ระยะเวลาการคำนวณค่าเสื่อมราคาของ Investment Cost ที่เป็นเครื่องจักรแม่พิมพ์ ใช้ฐานคำนวณระยะเวลา 10 ปี','3. Investment Cost เป็น ราคาที่ Roki ซื้อให้ แต่ถ้า Supplier หาได้ถูกกว่า ให้ Supplier หาเอง','4. Payment Term : Credit 60 Days','5. MN Cost Rack 5% เริ่มคิดตั้งแต่ปีที่ 2'],
      sign:{supplier:[{label:'Approved by',stage:'S-Approve'},{label:'Issued by',stage:'S-Issue'}],roki:[{label:'Approved by',stage:'R-Approve'},{label:'Checked by',stage:'R-Check'},{label:'Issued by',stage:'R-Issue'}]}},
    sections:{
      components:{title:'Component Part Breakdown (A)',printCols:[['partNo','Part Number'],['name','Part Name'],['origin','Imp / Loc'],['rate','@/Pcs'],['qty','Qty'],['amount','Price']]},
      material:{title:'Material Breakdown (B)  (Material weight refer BOM ROKI)',printCols:[['name','Material'],['origin','Imp / Loc'],['weight','Input weight (kg)'],['runner','Runner wt (kg)'],['rate','@/Kg (THB/Kg)'],['lossApplies','Loss'],['amount','Expense']]},
      process:{title:'Process Breakdown © + Charge Cost',printCols:[['name','Process'],['machine','M/C'],['cavity','CAV.'],['rate','Cost / CT'],['time','CT (Sec/Pcs)'],['amount','Expense']]},
      investment:{title:'Investment Cost Breakdown (D)',printCols:[['name','Mold • Dies • Jig'],['origin','Imp / Loc / Supply'],['common','Common'],['newInv','New Inv'],['volume','Pro.Volume'],['repaid','Repayment'],['pm','Maintenance %'],['pmBase','Base / Pc'],['amount','Expense']]},
      packing:{title:'Packing & Transport Cost Breakdown (E)',printCols:[['name','Type'],['amount','Cost'],['perPiece','Used per piece'],['qty','Qty'],['pm','MN %'],['amount','Expense']]}
    }},
  paper:{
    template:{title:'QUOTATION ( Unit Part )',formCode:'APQ1.0.2 Rev.No:6 Date 1/04/2014 · Retention : N/A',notes:['Remark : ( If you have revised quotation please cause fill down only. )'],blankRows:8,
      sign:{supplier:[{label:'Approved by',stage:'S-Approve'},{label:'Issued by',stage:'S-Issue'}],roki:[{label:'Approved by',stage:'R-Approve'},{label:'Checked by',stage:'R-Check'},{label:'Issued by',stage:'R-Issue'}]}},
    sections:{
      material:{title:'Zone Material Breakdown (A)',printCols:[['name','Material Type'],['origin','Imp / Loc'],['weight','Weight'],['wunit','Unit'],['scrap','Scrap Weight'],['rate','Material Cost'],['amount','Amount']]},
      components:{title:'Component Part Breakdown (B)',printCols:[['name','Part Name'],['partNo','Part No.'],['origin','Import / Local / Supply'],['qty','Qty'],['amount','Price']]},
      process:{title:'Process Cost Breakdown ( C )',printCols:[['name','Process'],['machine','M/C'],['cavity','Cavity'],['time','Time'],['rate','Charge'],['fixed','Direct cost'],['amount','Cost']]},
      packing:{title:'Packing & Transport Cost Breakdown ( D )',printCols:[['name','Type'],['amount','Cost'],['qty','Qty'],['amount','Baht']]},
      equipment:{title:'Equipment Cost Breakdown ( E )',printCols:[['name','Dies & Jig'],['origin','Imp / Loc'],['amount','Die or Mold'],['cavity','Cavity'],['volume','Vol.'],['amount','Repayment']]}
    }}
};
function applyLayout(cfg,kind){
  const L=CUSTOMER_LAYOUTS[kind];if(!L)return cfg;
  cfg.template=JSON.parse(JSON.stringify(L.template));
  for(const s of cfg.sections){const sec=L.sections[s.key];if(sec){s.title=sec.title;s.printCols=JSON.parse(JSON.stringify(sec.printCols))}}
  return cfg;
}
/* the paper Unit Part form (QT-COMPONENT.pdf, PART STEEL.pdf): weight in g or kg per line (PART STEEL enters kg under a "g" heading),
   process lines that carry only a cost, repayment, profit on the subtotal */
function paperUnitPartFormat(){
  const cfg=JSON.parse(JSON.stringify(defaultFormats()['Single Part']));
  const mat=cfg.sections.find(s=>s.key==='material'),proc=cfg.sections.find(s=>s.key==='process');
  mat.fields.splice(3,0,CH('wunit','Weight unit',['kg','g'],'kg'));
  mat.expr='(weight+scrap)*if(wunit>0,0.001,1)*rate';
  for(const a of mat.adj)a.percent=0;
  proc.fields.push(fld('fixed','Direct cost · THB','number',null,{def:0}));
  proc.expr='if(fixed>0,fixed,rate*time/cavity)';
  cfg.profit={percent:15,base:'subtotal',bases:['process','subtotal'],lock:true};cfg.spare={percent:0,base:'process',lock:true};
  cfg.rounding={decimals:2,row:'none',section:'round',profit:'truncate',spare:'truncate',total:'round'};
  return applyLayout(cfg,'paper');
}
const CUSTOMER_SETS=[
  {id:'injection',name:'Single Part · ฉีดพลาสติก (Cycle Time)',format:'Single Part',layout:'sheet',note:'Sheet “single part -Inj”: PM 5% of the process cost (C), loss 3% per line, no rounding between steps.'},
  {id:'rubber',name:'Single Part · ยาง (กรอกค่า Process ตรง)',format:'Single Part',layout:'sheet',note:'Sheet “single part -rubber”: interest 5% of each die’s cost per piece, loss 3% per line.'},
  {id:'steel',name:'Single Part · เหล็ก (ปั๊มขึ้นรูป)',format:'Single Part',layout:'sheet',note:'Sheets “steel-com / sub part”: interest on each die, sub-part prices linked into the parent, repaid tools keep their interest.'},
  {id:'assembly-qt',name:'ASSY · ประกอบชุดใหญ่ (Management % แยก Loss %)',format:'Assembly',layout:'assy',note:'QT-ASSY.pdf: lines rounded to 2 decimals, Common / New investment, repayment, maintenance per line.'},
  {id:'unit-part-paper',name:'Single Part · Unit Part (ฟอร์มกระดาษ)',format:'Single Part',layout:'paper',note:'QT-COMPONENT.pdf and PART STEEL.pdf: weight in g or kg, process lines with a direct cost, repayment, profit on the subtotal.'}
];
const customerFormat=c=>c.layout==='paper'?paperUnitPartFormat():applyLayout(customerSheetFormats()[c.id],c.layout);
/* Sets: the two built-in ones (as before) plus one per customer sheet. Every version carries both formats so editors never meet a gap. */
function defaultFormulaStore(){
  const base=defaultFormats(),clone=o=>JSON.parse(JSON.stringify(o));
  const assembly=clone(base);assembly.Assembly.profit.percent=8;
  const versions=[
    {version:1,setId:'standard',effective:'2026-01-01',by:'System',at:'01 Jan 2026',reason:'Initial formulas taken from ROKI’s quotation sheets.',changes:[],formats:base},
    {version:2,setId:'assembly',effective:'2026-01-01',by:'WEBPARK',at:'01 Jan 2026',reason:'Separate assembly pricing model',changes:[],formats:assembly}
  ];
  const sets=[{id:'standard',name:'สูตรมาตรฐาน (ทั่วไป)',formats:['Single Part','Assembly'],current:1},{id:'assembly',name:'ASSY · ราคาผันผวน (Special Transport)',formats:['Assembly'],current:2}];
  const store={current:1,sets,versions};
  ensureCustomerSets(store);
  return store;
}
/* add the customer sets a stored library does not have yet (also used on data saved before they existed) */
function ensureCustomerSets(store){
  const clone=o=>JSON.parse(JSON.stringify(o));
  /* names follow the customer's presentation types; only a set still carrying its old default name is renamed */
  const OLD={standard:['สูตรมาตรฐานชิ้นส่วน','สูตรมาตรฐาน (ทั่วไป)'],assembly:['สูตรชุดประกอบ']},NEW={standard:'สูตรมาตรฐาน (ทั่วไป)',assembly:'ASSY · ราคาผันผวน (Special Transport)'};
  for(const [id,olds] of Object.entries(OLD)){const x=store.sets.find(s=>s.id===id);if(x&&olds.includes(x.name))x.name=NEW[id]}
  for(const c of CUSTOMER_SETS){
    const have=store.sets.find(s=>s.id===c.id);
    if(have){if(/ตัวอย่าง QT|QT-COMPONENT|QT-ASSY \(/.test(have.name)||['Injection','Rubber','Steel','Unit Part','Assembly · ชุดประกอบ'].includes(have.name))have.name=c.name;continue}
    const version=Math.max(0,...store.versions.map(v=>v.version))+1,base=store.versions[0]?clone(store.versions[0].formats):defaultFormats();
    base[c.format]=customerFormat(c);
    store.versions.push({version,setId:c.id,effective:'2026-01-01',by:'System',at:'01 Jan 2026',reason:c.note,changes:[],formats:base});
    store.sets.push({id:c.id,name:c.name,formats:[c.format],current:version});
  }
  return store;
}
/* Material and component sections carry two separate, Supplier-editable rates side by side: Loss and Management cost
   (moulding / recycling handling). A sheet that works line by line gets a column; a sheet with a section percentage gets two
   adjustments. Management starts at 0 so no existing total changes. Added once, as a new formula version of each built-in set,
   so quotations already issued keep the formula they were made with. */
function addLossColumns(cfg){
  let changed=false;
  for(const s of cfg.sections.filter(s=>['material','components'].includes(s.key))){
    const loss=s.fields.find(f=>f[0]==='loss');
    if(loss){
      if(s.fields.some(f=>f[0]==='mgmt'))continue;
      s.fields.splice(s.fields.indexOf(loss)+1,0,['mgmt','Management cost %','number',null,{def:0,by:'supplier'}]);
      s.expr=s.expr.replace('(1+loss/100)','(1+(loss+mgmt)/100)');
      if(s.printCols){const at=s.printCols.findIndex(c=>c[0]==='loss');s.printCols.splice(at<0?s.printCols.length-1:at+1,0,['mgmt','Mgmt %'])}
      changed=true;continue;
    }
    s.adj=s.adj||[];
    const isLoss=a=>/loss/i.test(a.key+' '+a.label),isMgmt=a=>/management|mgmt/i.test(a.key+' '+a.label);
    const name=s.key==='material'?'material':'component';
    if(!s.adj.some(isLoss)){s.adj.unshift({key:name+'Loss',label:'Loss',percent:0,of:'self',lock:false});changed=true}
    if(!s.adj.some(isMgmt)){s.adj.push({key:name+'Mgmt',label:'Management cost',percent:0,of:'self',lock:false});changed=true}
    for(const a of s.adj)if((isLoss(a)||isMgmt(a))&&a.lock){a.lock=false;changed=true}
  }
  return changed;
}
/* Adds a new formula version to each built-in set the transform changes, once per stored library (flag). */
function upgradeBuiltInSets(store,flag,transform,reason){
  if(store[flag])return store;
  const built=['standard','assembly',...CUSTOMER_SETS.map(c=>c.id)];
  for(const set of store.sets.filter(s=>built.includes(s.id))){
    const old=store.versions.find(v=>v.version===set.current);if(!old)continue;
    const formats=JSON.parse(JSON.stringify(old.formats));let changed=false;
    for(const cfg of Object.values(formats))if(transform(cfg,set.id))changed=true;
    if(!changed)continue;
    const version=Math.max(0,...store.versions.map(v=>v.version))+1,today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Bangkok'});
    store.versions.push({version,setId:set.id,effective:today<old.effective?old.effective:today,by:'System',at:today,reason,changes:[],formats});
    if(store.current===set.current)store.current=version;
    set.current=version;
  }
  store[flag]=true;return store;
}
const ensureLossColumns=store=>upgradeBuiltInSets(store,'lossColumns',addLossColumns,'Loss % and Management cost are entered by the Supplier on material and component lines.');
/* Process lines also take a direct price: when it is filled it replaces the formula, for Suppliers who cannot break it down. */
function addProcessDirect(cfg){
  const s=cfg.sections.find(s=>s.key==='process');
  if(!s||s.fields.some(f=>f[0]==='fixed'))return false;
  s.fields.push(['fixed','Direct price · THB/pc','number',null,{def:0,by:'supplier'}]);
  s.expr='if(fixed>0,fixed,'+s.expr+')';
  if(s.printCols){const at=s.printCols.findIndex(c=>c[0]==='amount');s.printCols.splice(at<0?s.printCols.length:at,0,['fixed','Direct price'])}
  return true;
}
const ensureProcessDirect=store=>upgradeBuiltInSets(store,'processDirect',addProcessDirect,'Process lines accept a direct price instead of the formula; cavity, time and charge are optional.');
/* Packaging and transport are two categories, in the paper form's order (before dies / investment):
   D1 Packaging = price per box or bag ÷ pieces it holds; D2 Transport = cost per trip ÷ pieces per trip, with the special cost
   (extra trips) and handling / management % in their own columns so they are not mixed into the normal fare; then E. */
function splitPackingTransport(cfg){
  const packing=cfg.sections.find(s=>s.key==='packing');
  if(!packing||cfg.sections.some(s=>s.key==='transport'))return false;
  const relabel={amount:['Price per unit · THB','Price / unit'],qty:['Pieces per unit · pcs','Pcs / unit']};
  for(const f of packing.fields)if(relabel[f[0]])f[1]=relabel[f[0]][0];
  if(packing.printCols)for(const c of packing.printCols)if(relabel[c[0]])c[1]=relabel[c[0]][1];
  packing.label='Packaging';packing.letter='D1';
  if(packing.title)packing.title='Packaging Cost Breakdown (D1)';
  const transport={key:'transport',letter:'D2',label:'Transport',expr:'(trip+extra)/qty*(1+mgmt/100)',adj:[],fields:[
    ['name','Trip / route','text',null,{req:true}],['trip','Cost per trip · THB','number',null,{}],['qty','Pieces per trip','number',null,{positive:true,def:1}],
    ['extra','Special cost per trip · THB','number',null,{def:0,by:'supplier'}],['mgmt','Management %','number',null,{def:0,by:'supplier'}]]};
  if(packing.title)transport.title='Transport Cost Breakdown (D2)';
  if(packing.printCols)transport.printCols=[['name','Trip / route'],['trip','Cost / trip'],['qty','Pcs / trip'],['extra','Special cost'],['mgmt','Mgmt %'],['amount','Amount']];
  const tool=cfg.sections.find(s=>['equipment','investment'].includes(s.key));
  const rest=cfg.sections.filter(s=>s!==packing&&s!==tool);
  if(tool){tool.letter='E';if(tool.title)tool.title=tool.title.replace(/\(\s*[A-Z]\s*\)/,'(E)')}
  cfg.sections=[...rest,packing,transport,...(tool?[tool]:[])];
  return true;
}
/* Manage fee: a percentage of the whole transport base (normal trips + special cost), on its own line instead of inside every row. */
function transportFeeLine(cfg){
  const s=cfg.sections.find(s=>s.key==='transport');
  if(!s||!s.fields.some(f=>f[0]==='mgmt'))return false;
  s.fields=s.fields.filter(f=>f[0]!=='mgmt');s.expr='(trip+extra)/qty';
  if(s.printCols)s.printCols=s.printCols.filter(c=>c[0]!=='mgmt');
  s.adj=[...(s.adj||[]),{key:'transportFee',label:'Manage fee',percent:0,of:'self',lock:false}];
  return true;
}
const ensureTransportFee=store=>upgradeBuiltInSets(store,'transportFee',transportFeeLine,'Manage fee is one percentage on the whole transport base.');
/* Tooling: who paid for the die. Supplier-invested keeps the sheet's rules (interest while paying off, PM after repayment).
   WEBPARK-invested: nothing is amortised and no interest is charged; only PM Mold applies, once production passes the stated shot count. */
function toolingInvestor(cfg){
  const s=cfg.sections.find(s=>['equipment','investment'].includes(s.key));
  if(!s||s.fields.some(f=>f[0]==='investor'))return false;
  const rate=s.fields.some(f=>f[0]==='pmRate')?'pmRate':s.fields.some(f=>f[0]==='pm')&&s.fields.some(f=>f[0]==='interest')?'pm':null;
  if(!rate)return false;                 /* sheets that charge PM as one percentage of a whole category keep that rule */
  const base=s.fields.some(f=>f[0]==='common')?(s.fields.some(f=>f[0]==='pmBase')?'if(pmBase>0,pmBase,(common+newInv)/volume)':'(common+newInv)/volume'):'amount/volume';
  const at=s.fields.findIndex(f=>f[0]===rate);
  s.fields.splice(at,0,['investor','Die investor','choice',['Supplier','WEBPARK'],{def:'Supplier',by:'supplier'}],['pmAfter','PM starts after · shots','number',null,{def:0,by:'supplier'}]);
  s.expr='if(investor>0,'+base+'*'+rate+'/100,'+s.expr+')';
  if(s.printCols){const i=s.printCols.findIndex(c=>c[0]===rate);s.printCols.splice(i<0?s.printCols.length-1:i,0,['investor','Investor'],['pmAfter','PM after shots'])}
  return true;
}
/* Sets that charge PM / interest as one percentage of a whole category (standard, injection, paper) get the same two facts per die:
   who paid for it and whether it is repaid. A WEBPARK-paid or repaid die is no longer amortised, so it drops out of the interest base;
   PM stays a percentage of its own base (e.g. 5 % of process cost) and starts after the stated shot count. */
function toolingInvestorSection(cfg){
  const s=cfg.sections.find(s=>['equipment','investment'].includes(s.key));
  if(!s||s.fields.some(f=>f[0]==='investor')||!(s.adj||[]).some(a=>a.key==='pm')||!(s.adj||[]).some(a=>a.key==='interest'))return false;
  const at=s.fields.length;
  s.fields.splice(at,0,['investor','Die investor','choice',['Supplier','WEBPARK'],{def:'Supplier',by:'supplier'}],...(s.fields.some(f=>f[0]==='repaid')?[]:[['repaid','Tool repayment','choice',REPAID_OPTS,{def:REPAID_OPTS[0],by:'supplier'}]]),['pmAfter','PM starts after · shots','number',null,{def:0,by:'supplier'}]);
  s.expr='if(investor>0,0,('+s.expr+')'+(s.expr.includes('repaid')?'':'*(1-repaid)')+')';
  if(s.printCols){const i=s.printCols.findIndex(c=>c[0]==='amount');s.printCols.splice(i<0?s.printCols.length:i,0,['investor','Investor'],['pmAfter','PM after shots'])}
  return true;
}
const ensureToolingInvestorSection=store=>upgradeBuiltInSets(store,'toolingInvestorSection',toolingInvestorSection,'Percentage-based sets also record who paid for the die, repayment and the PM shot count.');
const ensureToolingInvestor=store=>upgradeBuiltInSets(store,'toolingInvestor',toolingInvestor,'The die investor decides whether interest or PM Mold applies; PM can start after a shot count.');
const interestKeyOf=s=>s.fields.some(f=>f[0]==='pmRate')?'pm':'interest',pmKeyOf=s=>s.fields.some(f=>f[0]==='pmRate')?'pmRate':'pm';
const ensureTransportSection=store=>upgradeBuiltInSets(store,'transportSplit',splitPackingTransport,'Packaging and transport are separate categories (D1, D2), placed before dies / investment (E).');
const isTransportLine=row=>/transport|ขนส่ง|delivery|freight|truck|trip/i.test(String(row?.name||''))&&!Number(row?.pm)&&(row?.perPiece==null||Number(row.perPiece)===1);
/* Maintenance (PM) and interest are two separate rates. Sheets that charged one combined rate keep its value under the name the
   customer sheet gives it (interest for Rubber / Steel, PM elsewhere); the other rate starts at 0, so no total changes. */
function splitPmInterest(cfg,setId){
  const s=cfg.sections.find(s=>['equipment','investment'].includes(s.key));if(!s)return false;
  const col=s.fields.find(f=>f[0]==='pm'),interestSheet=['rubber','steel'].includes(setId);
  if(col){
    if(s.fields.some(f=>['interest','pmRate'].includes(f[0])))return false;
    const other=[interestSheet?'pmRate':'interest',interestSheet?'PM %':'Interest %','number',null,{def:0,by:'supplier'}];
    col[1]=interestSheet?'Interest %':'PM %';
    s.fields.splice(s.fields.indexOf(col)+(interestSheet?0:1),0,other);
    s.expr=s.expr.replace('pm/100','(pm+'+other[0]+')/100');
    if(s.printCols){const at=s.printCols.findIndex(c=>c[0]==='pm');if(at>=0){s.printCols[at][1]=col[1];s.printCols.splice(interestSheet?at:at+1,0,[other[0],other[1]])}else s.printCols.splice(s.printCols.length-1,0,['pm',col[1]],[other[0],other[1]])}
    return true;
  }
  const adj=(s.adj||[]).find(a=>a.key==='pm');
  if(!adj){   /* a sheet that charged neither gets both rates per line, starting at 0 */
    if(s.fields.some(f=>f[0]==='interest'))return false;
    s.fields.push(['pm','PM %','number',null,{def:0,by:'supplier'}],['interest','Interest %','number',null,{def:0,by:'supplier'}]);
    s.expr='('+s.expr+')*(1+(pm+interest)/100)';
    if(s.printCols){const at=s.printCols.findIndex(c=>c[0]==='amount');s.printCols.splice(at<0?s.printCols.length:at,0,['pm','PM %'],['interest','Interest %'])}
    return true;
  }
  if(s.adj.some(a=>a.key==='interest'))return false;
  adj.label='PM';adj.lock=false;
  s.adj.push({...JSON.parse(JSON.stringify(adj)),key:'interest',label:'Interest',percent:0,...(adj.ofKey?{ofKey:'interestBasis'}:{})});
  return true;
}
/* Profit is the Supplier's own competitive figure: the percentage is open and the categories it is charged on are ticked. */
function openProfit(cfg){
  const keys=PROFIT_CATEGORIES.filter(k=>cfg.sections.some(s=>s.key===k)),bases=[...new Set([...cfg.profit.bases,...keys,'subtotal'])];
  if(!cfg.profit.lock&&bases.length===cfg.profit.bases.length)return false;
  cfg.profit.lock=false;cfg.profit.bases=bases;return true;
}
/* PM Mold by shot count: every die row carries the shots produced so far, set by WEBPARK from the production counter
   (pm-mold.js). A WEBPARK-paid die is charged PM only once those shots reach its "PM starts after" count; below it the line
   costs nothing. Sets that charge PM as a percentage of a whole category stop that percentage too while every die is
   WEBPARK-paid and still below its count (see pmNotDue in totals). */
function pmShotGate(cfg){
  const s=cfg.sections.find(s=>['equipment','investment'].includes(s.key));
  if(!s||!s.fields.some(f=>f[0]==='pmAfter')||s.fields.some(f=>f[0]==='shots'))return false;
  s.fields.splice(s.fields.findIndex(f=>f[0]==='pmAfter')+1,0,['shots','Shots to date','number',null,{def:0,by:'roki'}]);
  s.expr='if(investor>0,if(shots>=pmAfter,1,0),1)*('+s.expr+')';
  if(s.printCols){const i=s.printCols.findIndex(c=>c[0]==='pmAfter');s.printCols.splice(i<0?s.printCols.length-1:i+1,0,['shots','Shots to date'])}
  return true;
}
const ensurePmShotGate=store=>upgradeBuiltInSets(store,'pmShotGate',pmShotGate,'PM Mold on a WEBPARK-paid die starts once the shots produced reach the stated count.');
/* true while PM on this tooling category is not yet due: every die is WEBPARK-paid with a shot count it has not reached */
function pmNotDue(s,rows){
  if(!s.fields.some(f=>f[0]==='shots')||!rows||!rows.length)return false;
  return rows.every(r=>r.investor==='WEBPARK'&&num(r.pmAfter)>0&&num(r.shots)<num(r.pmAfter));
}
const ensurePmInterest=store=>upgradeBuiltInSets(store,'pmInterest',splitPmInterest,'PM and interest are separate rates the Supplier selects and enters.');
const ensureOpenProfit=store=>upgradeBuiltInSets(store,'openProfit',openProfit,'The Supplier sets the profit percentage and the categories it applies to.');
/* On process lines no figure is compulsory: a Supplier may leave cavity, time or charge empty. */
const isOptionalCost=(section,f)=>!!section&&section.key==='process'&&f[2]==='number';
let FORMULAS=defaultFormulaStore();
const setFormulaStore=s=>{FORMULAS=s&&s.versions&&s.versions.length?s:defaultFormulaStore()};
const currentFormulas=()=>FORMULAS.versions.find(v=>v.version===FORMULAS.current)||FORMULAS.versions.at(-1);
const formulaVersion=n=>FORMULAS.versions.find(v=>v.version===n)||FORMULAS.versions[0];
const cfgIn=(version,format)=>version.formats[format||'Single Part'];
const fmtCfg=format=>cfgIn(currentFormulas(),format);
const cfgOf=c=>cfgIn(formulaVersion(c.fv||1),c.format);
const sectionsOf=c=>cfgOf(c).sections;
const isPositive=f=>!!(f[4]&&f[4].positive),isRequired=f=>!!(f[4]&&f[4].req);
/* Who fills a column: the Supplier (prices and details) or WEBPARK (fixed in the request form; the Supplier cannot change it).
   An explicit setting in the formula library wins; otherwise the formula parameters and BOM lines are WEBPARK's. */
const WEBPARK_FIXED_KEYS=/^(loss|pm|pmBase|perPiece)$/;
/* Loss and Management cost on material / component lines are the Supplier's own figures (0 %, 2 %…), never fixed. */
const isLossColumn=(section,f)=>!!section&&['material','components'].includes(section.key)&&['loss','mgmt'].includes(f[0]);
/* PM and interest on dies / investment: the Supplier ticks which applies and enters its percentage. */
const isChargeColumn=(section,f)=>!!section&&['equipment','investment'].includes(section.key)&&['pm','pmRate','interest','investor','pmAfter'].includes(f[0]);
function filledBy(section,f){
  const by=f[4]&&f[4].by;if(by==='roki'||by==='supplier')return by;
  if(isLossColumn(section,f)||isChargeColumn(section,f))return 'supplier';
  if(WEBPARK_FIXED_KEYS.test(f[0]))return 'roki';
  if(section&&section.key==='components'&&/^(partNo|name|qty)$/.test(f[0]))return 'roki';
  return 'supplier';
}
const isFixedField=(section,f)=>filledBy(section,f)==='roki';
/* put WEBPARK-fixed columns back to the values in the request form, whatever was typed */
function enforceFixedFields(costs,form){
  if(!costs||!form)return costs;
  for(const s of cfgOf(costs).sections){
    const rows=costs[s.key],src=form[s.key];if(!Array.isArray(rows)||!Array.isArray(src))continue;
    rows.forEach((r,idx)=>{const o=src[idx];if(!o)return;for(const f of s.fields)if(isFixedField(s,f)&&f[0] in o)r[f[0]]=o[f[0]]});
    if(s.key==='components'&&src.length&&rows.length!==src.length){costs[s.key]=src.map((o,idx)=>({...(rows[idx]||o),...Object.fromEntries(s.fields.filter(f=>isFixedField(s,f)&&f[0] in o).map(f=>[f[0],o[f[0]]]))}))}
  }
  return costs;
}

/* one row → amount, using the section's formula. Choice columns count as 0 / 1 / 2… (their position in the options). */
function expenseOf(s,r){
  const env={};
  for(const f of s.fields){
    if(f[2]==='number')env[f[0]]=s.key==='process'&&f[0]==='cavity'&&!(num(r[f[0]])>0)?1:num(r[f[0]]);   /* an empty cavity counts as one */
    else if(f[2]==='choice'||f[2]==='origin')env[f[0]]=Math.max(0,(f[3]||[]).indexOf(r[f[0]]));
  }
  return compileExpr(s.expr).fn(env);
}
/* the amount of a row as it is added up: rounded line by line when the formula set says so (QT-ASSY paper form) */
const rowAmount=(cfg,s,r)=>roundBy(expenseOf(s,r),cfg.rounding.row||'none',cfg.rounding.decimals);
const amountOf=(c,s,r)=>rowAmount(cfgOf(c),s,r);
const rowExpenseOf=(c,key,r)=>{const s=sectionsOf(c).find(s=>s.key===key);return s?amountOf(c,s,r):0};
function blankRow(s){
  const row={};
  for(const f of s.fields){
    const flags=f[4]||{};
    row[f[0]]=f[2]==='number'?(flags.def||0):(f[2]==='origin'||f[2]==='choice')?(flags.def!==undefined?flags.def:f[3][0]):'';
  }
  return row;
}
const sectionLabel=s=>`${s.label} (${s.letter})`;
const adjChoice=(c,a)=>a.choices?(a.choices.find(x=>x.value===c[a.ofKey])||a.choices[0]):null;
const lcFirst=s=>s.charAt(0).toLowerCase()+s.slice(1);
/* Profit can be calculated on any combination of categories: basis is 'subtotal' (all) or keys joined with '+'. */
function profitBase(c,cfg=cfgOf(c)){
  const secs=c.basis==='subtotal'?[]:String(c.basis||'').split('+').map(k=>cfg.sections.find(s=>s.key===k)).filter(Boolean);
  if(!secs.length)return {key:'subtotal',keys:[],label:'Subtotal',short:'subtotal'};
  return {key:secs.map(s=>s.key).join('+'),keys:secs.map(s=>s.key),label:secs.map(sectionLabel).join(' + '),short:secs.map(s=>s.letter).join('+')};
}
const basisOk=(cfg,basis)=>String(basis||'').split('+').every(k=>cfg.profit.bases.includes(k));
const PROFIT_CATEGORIES=['material','components','process'];
function spareBase(c,cfg=cfgOf(c)){const sec=cfg.sections.find(s=>s.key===cfg.spare.base)||cfg.sections.find(s=>s.key==='process')||cfg.sections[0];return {key:sec.key,label:sectionLabel(sec),short:sec.letter}}
const priceBaseOptions=c=>{const cfg=cfgOf(c);return cfg.profit.bases.map(k=>k==='subtotal'?{value:'subtotal',label:'Subtotal'}:{value:k,label:sectionLabel(cfg.sections.find(s=>s.key===k)||{label:k,letter:'?'})})};

/* new empty costs for a quotation format, bound to a formula version (a version object or number; default: the current one) */
const versionOf=v=>!v?currentFormulas():typeof v==='object'?v:formulaVersion(Number(v));
function blankCosts(format,version){
  format=format==='Assembly'?'Assembly':'Single Part';
  const ver=versionOf(version),cfg=cfgIn(ver,format),c={format,fv:ver.version,profit:cfg.profit.percent,basis:cfg.profit.base,spare:cfg.spare.percent};
  for(const s of cfg.sections){
    c[s.key]=(s.letter==='A'||s.key==='process')?[blankRow(s)]:[];
    for(const a of s.adj||[]){c[a.key]=a.percent;if(a.ofKey)c[a.ofKey]=a.of}
  }
  return c;
}
/* costs entered under an older formula version or another formula set, carried over to the given version:
   rows keep the values of columns that still exist (or their old names), a new per-line % takes the old section-level %,
   locked percentages follow the formula set. Links to sub-part quotations are kept. */
function adaptCosts(old,format,version){
  const out=blankCosts(format,version),cfg=cfgIn(versionOf(version),out.format);
  for(const s of cfg.sections){
    if(Array.isArray(old[s.key]))out[s.key]=old[s.key].map(r=>{
      const n=blankRow(s);
      for(const f of s.fields){
        const flags=f[4]||{},names=[f[0],...(flags.alias||[])],at=names.find(k=>r[k]!==undefined&&r[k]!==null);
        if(at)n[f[0]]=r[at];
        else if(flags.fromAdj&&old[flags.fromAdj]!==undefined)n[f[0]]=old[flags.fromAdj];
      }
      if(r.link){n.link=r.link;if(r.linkQuote)n.linkQuote=r.linkQuote}
      return n;
    });
    for(const a of s.adj||[]){
      if(!a.lock&&old[a.key]!==undefined)out[a.key]=old[a.key];
      if(a.ofKey&&old[a.ofKey]!==undefined&&a.choices.some(x=>x.value===old[a.ofKey]))out[a.ofKey]=old[a.ofKey];
    }
  }
  if(!cfg.profit.lock){if(old.profit!==undefined)out.profit=old.profit;if(old.basis!==undefined&&basisOk(cfg,old.basis))out.basis=old.basis}
  if(!cfg.spare.lock&&old.spare!==undefined)out.spare=old.spare;
  return out;
}
/* kept for older callers */
const seedCosts=format=>blankCosts(format);

function totals(c,cfgOverride){
  const cfg=cfgOverride||cfgOf(c),secs=cfg.sections,rd=cfg.rounding,d=rd.decimals,base={},out={sections:{}};
  const amt=(s,r)=>roundBy(expenseOf(s,r),rd.row||'none',d);
  for(const s of secs)base[s.key]=(c[s.key]||[]).reduce((t,r)=>t+amt(s,r),0);
  for(const s of secs){
    let extra=0;const adjustments={};
    for(const a of s.adj||[]){
      const target=a.choices?adjChoice(c,a).of:a.of;
      let of;
      if(target==='self')of=base[s.key];
      else if(String(target).startsWith('rows:')){       /* only rows whose Yes/No column says “Included” */
        const key=target.slice(5),f=s.fields.find(x=>x[0]===key);
        of=(c[s.key]||[]).reduce((t,r)=>t+(f&&(f[3]||[]).indexOf(r[key])===1?amt(s,r):0),0);
      }else of=base[target]??0;
      adjustments[a.key]=a.key==='pm'&&pmNotDue(s,c[s.key])?0:of*num(c[a.key])/100;
      extra+=adjustments[a.key];
    }
    const value=roundBy(base[s.key]+extra,rd.section,d);
    out.sections[s.key]={base:base[s.key],extra,value,adjustments};out[s.letter]=value;
  }
  out.subtotal=roundBy(secs.reduce((t,s)=>t+out[s.letter],0),rd.section,d);
  const pb=profitBase(c,cfg),valueOf=key=>key==='subtotal'?out.subtotal:out.sections[key].value;
  const profitOn=pb.keys.length?pb.keys.reduce((n,k)=>n+valueOf(k),0):out.subtotal;
  out.profit=roundBy(profitOn*num(c.profit)/100,rd.profit,d);
  out.spare=roundBy(valueOf(spareBase(c,cfg).key)*num(c.spare)/100,rd.spare,d);
  const env={subtotal:out.subtotal,profit:out.profit,spare:out.spare};
  for(const s of secs){env[s.letter]=out[s.letter];env[s.key]=out[s.letter]}
  out.totalRaw=compileExpr(cfg.total).fn(env);          /* before the final rounding: what a linked parent quotation uses, as in the Excel sheets */
  out.total=roundBy(out.totalRaw,rd.total,d);
  return out;
}

const pctOk=v=>Number.isFinite(v)&&v>=0&&v<=100;
/* Profit & admin is quoted between 0.00 and 15.00 %, two decimals. */
const PROFIT_MAX=15;
const profitOk=v=>Number.isFinite(v)&&v>=0&&v<=PROFIT_MAX&&Math.abs(v*100-Math.round(v*100))<1e-7;
/* A line the Supplier added but did not fill (or a process line that costs nothing when the quotation is issued) must be deleted
   or completed. Returns the first such line: {key, index, section}. */
function unfilledLine(c,issue){
  for(const s of sectionsOf(c))for(const [index,row] of (c[s.key]||[]).entries()){
    if(s.key==='process'&&(issue||row.added)&&!(rowAmount(cfgOf(c),s,row)>0))return {key:s.key,index,section:s};
    if(s.key==='transport'&&row.special&&!(Number(row.extra)>0))return {key:s.key,index,section:s};
  }
  return null;
}
function validateCosts(c){
  for(const s of sectionsOf(c))for(const row of c[s.key]||[]){
    for(const f of s.fields){
      if(f[0]==='pmAfter'&&row.investor==='WEBPARK'&&(Number(row[pmKeyOf(s)])>0||(s.adj||[]).some(a=>a.key==='pm')&&Number(c.pm)>0)&&!(Number(row.pmAfter)>0))return 'Enter after how many shots PM Mold starts ('+s.letter+' · '+s.label+').';
      if(isOptionalCost(s,f)){const v=row[f[0]];if(v==null||v===''||Number.isNaN(v))continue;if(typeof v!=='number'||!Number.isFinite(v)||v<0)return 'Costs must be valid non-negative numbers ('+s.letter+' · '+s.label+').';continue}
      if(f[2]==='number'){const v=row[f[0]];if(typeof v!=='number'||!Number.isFinite(v)||v<0||(isPositive(f)&&v===0))return 'Enter valid costs and positive quantities, cavity counts and volumes ('+s.letter+' · '+s.label+').'}
      else if(isRequired(f)&&!String(row[f[0]]??'').trim())return 'Complete the name or part number in each '+s.label.toLowerCase()+' row.';
    }
    if(!Number.isFinite(expenseOf(s,row)))return 'A formula result is not a valid number. Check the values in '+s.label.toLowerCase()+'.';
  }
  const cfg=cfgOf(c);
  for(const s of cfg.sections)for(const a of s.adj||[])if(!pctOk(c[a.key]))return 'Percentage rates must be between 0 and 100.';
  if(!pctOk(c.spare))return 'Percentage rates must be between 0 and 100.';
  if(!profitOk(c.profit))return 'Profit & admin must be between 0.00 and 15.00 % (two decimals).';
  const t=totals(c);if(!Number.isFinite(t.total)||t.total<=0)return 'The calculated unit price must be greater than zero.';
  return '';
}

/* ---------- checking a formula set before it is saved ---------- */
function validateFormatConfig(cfg){
  const errors=[],keys=new Set(),adjKeys=new Set();
  const rd=cfg.rounding;
  if(!Number.isInteger(rd.decimals)||rd.decimals<0||rd.decimals>4)errors.push('Decimals must be between 0 and 4.');
  for(const k of ['row','section','profit','spare','total'])if(!(k==='row'&&rd[k]===undefined)&&!['none','round','truncate','ceil'].includes(rd[k]))errors.push('Choose a rounding rule for every amount.');
  for(const s of cfg.sections){
    const label=s.letter+' · '+(s.label||'?');
    if(!String(s.label||'').trim())errors.push('Each section needs a label.');
    if(keys.has(s.key))errors.push(label+': section keys must be unique.');keys.add(s.key);
    const fkeys=new Set(),numeric=new Set(),usable=new Set(),choices=new Set();
    for(const f of s.fields){
      if(!/^[a-z][A-Za-z0-9]*$/.test(f[0]))errors.push(label+': column keys must start with a lowercase letter and use only letters and digits.');
      if(fkeys.has(f[0]))errors.push(label+': column keys must be unique.');fkeys.add(f[0]);
      if(!String(f[1]||'').trim())errors.push(label+': each column needs a label.');
      if(f[2]==='number'){numeric.add(f[0]);usable.add(f[0])}
      if(f[2]==='choice'||f[2]==='origin'){usable.add(f[0]);if(f[2]==='choice')choices.add(f[0])}
    }
    if(!numeric.size)errors.push(label+': add at least one number column.');
    const ex=compileExpr(s.expr);
    if(ex.error)errors.push(label+': '+ex.error);
    else{
      for(const v of ex.vars)if(!usable.has(v))errors.push(label+': the formula uses “'+v+'”, which is not one of its number columns.');
      const env={};usable.forEach(k=>{env[k]=1});
      if(!Number.isFinite(ex.fn(env)))errors.push(label+': the formula gives an invalid result with sample values.');
    }
    for(const a of s.adj||[]){
      if(!String(a.label||'').trim())errors.push(label+': each adjustment needs a label.');
      if(adjKeys.has(a.key)||fkeys.has(a.key))errors.push(label+': adjustment keys must be unique.');adjKeys.add(a.key);
      if(!pctOk(Number(a.percent)))errors.push('Percentages must be between 0 and 100.');
      if(!a.choices&&String(a.of).startsWith('rows:')&&!choices.has(String(a.of).slice(5)))errors.push(label+': an adjustment refers to a Yes / No column that does not exist.');
    }
  }
  /* form template */
  if(cfg.template){
    const t=cfg.template;
    if(t.blankRows!==undefined&&(!Number.isInteger(t.blankRows)||t.blankRows<0||t.blankRows>30))errors.push('Blank lines per section must be between 0 and 30.');
    for(const h of t.header||[])if(h.show&&!String(h.label||'').trim())errors.push('Every shown header field needs a label.');
    for(const who of ['supplier','roki'])for(const d of (t.sign&&t.sign[who])||[])if(!String(d.label||'').trim())errors.push('Every signature box needs a label.');
  }
  for(const s of cfg.sections){
    const keys=new Set(s.fields.map(f=>f[0]).concat(['amount'],(s.adj||[]).map(x=>x.key)));
    for(const c of s.printCols||[]){
      if(!keys.has(c[0]))errors.push(s.letter+' · '+s.label+': a printed column refers to “'+c[0]+'”, which is not a column of this section.');
      else if(!String(c[1]||'').trim())errors.push(s.letter+' · '+s.label+': every printed column needs a header.');
    }
  }
  const secKeys=cfg.sections.map(s=>s.key);
  if(!pctOk(Number(cfg.profit.percent))||!pctOk(Number(cfg.spare.percent)))errors.push('Percentages must be between 0 and 100.');
  if(!cfg.profit.bases.length||!cfg.profit.bases.includes(cfg.profit.base)||cfg.profit.bases.some(b=>b!=='subtotal'&&!secKeys.includes(b)))errors.push('Choose what profit & admin is based on.');
  if(!secKeys.includes(cfg.spare.base))errors.push('Choose what spare part cost is based on.');
  const tx=compileExpr(cfg.total);
  if(tx.error)errors.push('Total formula: '+tx.error);
  else{
    const allowed=new Set(['subtotal','profit','spare',...cfg.sections.map(s=>s.letter),...secKeys]);
    for(const v of tx.vars)if(!allowed.has(v))errors.push('Total formula: “'+v+'” is not available. Use subtotal, profit, spare or a section letter.');
    const env={};allowed.forEach(k=>{env[k]=1});if(!Number.isFinite(tx.fn(env)))errors.push('Total formula: the formula gives an invalid result with sample values.');
  }
  return [...new Set(errors)];
}
/* the same costs, calculated as a new quotation would be under another formula set (used for the live check) */
function costsUnder(c,cfg){
  const out={...c};
  for(const s of cfg.sections){
    if(!out[s.key])out[s.key]=[];
    for(const a of s.adj||[]){
      if(a.lock||out[a.key]===undefined)out[a.key]=a.percent;
      if(a.ofKey&&(a.lock||out[a.ofKey]===undefined||!a.choices.some(x=>x.value===out[a.ofKey])))out[a.ofKey]=a.of;
    }
  }
  if(cfg.profit.lock)out.profit=cfg.profit.percent;
  if(cfg.profit.lock||!basisOk(cfg,out.basis))out.basis=cfg.profit.base;
  if(cfg.spare.lock)out.spare=cfg.spare.percent;
  return out;
}
/* what changed between two versions of one format, for the history list */
function diffFormat(format,a,b){
  const out=[],j=JSON.stringify;
  for(const s of b.sections){
    const o=a.sections.find(x=>x.key===s.key),where=s.letter+' · '+s.label;
    if(!o){out.push([format,where,'Section added']);continue}
    if(o.label!==s.label)out.push([format,where,'Label changed']);
    if(o.expr!==s.expr)out.push([format,where,'Formula changed']);
    if(j(o.fields)!==j(s.fields))out.push([format,where,'Columns changed']);
    if(j(o.adj)!==j(s.adj))out.push([format,where,'Adjustments changed']);
  }
  if(j(a.profit)!==j(b.profit))out.push([format,'Profit & admin','Settings changed']);
  if(j(a.spare)!==j(b.spare))out.push([format,'Spare part cost','Settings changed']);
  if(j(a.rounding)!==j(b.rounding))out.push([format,'Rounding','Settings changed']);
  if(a.total!==b.total)out.push([format,'Total formula','Formula changed']);
  return out;
}

/* Workflow stages, used for the approval trail and the signature boxes of the printed form. */
const STAGES=[['S-Issue','Supplier issued for approval','Issued by'],['S-Approve','Supplier approved and submitted to ROKI','Approved by'],['R-Issue','ROKI Issue completed · e-sign','Issued by'],['R-Check','ROKI Check completed · e-sign','Checked by'],['R-Approve','ROKI Approve completed · e-sign','Approved by']];
function signatures(q){
  const trail=q.trail||[];let start=-1;
  trail.forEach((t,i)=>{if(t.stage==='S-Issue')start=i});
  const sig={};
  trail.slice(Math.max(start,0)).forEach(t=>{if(t.stage)sig[t.stage]=t;if(t.stage==='S-Issue')for(const k of Object.keys(sig))if(k!=='S-Issue')delete sig[k]});
  return sig;
}
const snapshotOf=q=>q?{quote:q.id,revision:q.revision,total:q.total,ending:q.ending||null,qtyPeriod:q.qtyPeriod||null,supplierRef:q.supplierRef||null,costs:structuredClone(q.costs),effective:q.effective,date:q.quoteDate||q.effective,remark:q.remark,reasonType:q.reasonType||"",quantity:q.quantity,drawing:q.drawing,itemSnapshot:q.itemSnapshot?structuredClone(q.itemSnapshot):null,attachments:structuredClone(q.attachments||[]),trail:structuredClone(q.trail||[])}:null;

/* ---------- Demo data, transcribed from the sample Excel / PDF quotations in docs/ ---------- */
function seed(){
  const SP=o=>Object.assign(blankCosts('Single Part',formulaVersion(1)),{material:[],components:[],process:[],packing:[],equipment:[],materialLoss:0,componentLoss:0,pm:0,spare:0},o);
  const AS=o=>Object.assign(blankCosts('Assembly',formulaVersion(1)),o);
  const items=[
    {id:'i1',formulaSet:'injection',code:'17230-KWN-9000',name:'IJ COVER, AIR/C',supplier:'s1',format:'Single Part',rtp:'S001571-004-01',drawing:'M206-F-26',qty:25000,next:'2026-11-01',cadence:3},
    {id:'i2',formulaSet:'rubber',code:'17253-KWN-9000',name:'TUBE, AIR CONN',supplier:'s2',format:'Single Part',rtp:'PRC0006-046-E20',drawing:'M206-F-26',qty:25000,next:'2026-11-18',cadence:3},
    {id:'i3',formulaSet:'steel',code:'17211-K16-9000-H1',name:'GUARD ELEMENT',supplier:'s3',format:'Single Part',rtp:'LOU0002-034-J21',drawing:'M206-F-26',qty:178474,next:'2026-12-01',cadence:3},
    {id:'i4',formulaSet:'rubber',code:'17253-KWN-9000',name:'TUBE, AIR CONN',supplier:'s1',format:'Single Part',rtp:'S001571-011-02',drawing:'M206-F-26',qty:25000,next:'2026-11-15',cadence:3},
    {id:'i5',formulaSet:'assembly-qt',code:'17221-K1Z-J100',name:'CASE ASSY, AIR/C',supplier:'s1',format:'Assembly',rtp:'S001571-020-01',drawing:'04',qty:2400,next:'2026-11-18',cadence:1},
    {id:'i6',formulaSet:'injection',code:'13280-0226',name:'HOLDER',supplier:'s1',format:'Single Part',rtp:'S005109-004-01',drawing:'—',qty:12000,next:'2027-01-01',cadence:3},
    {id:'i7',formulaSet:'steel',code:'17211-KZL-9300-21',name:'PLATE',supplier:'s3',format:'Single Part',rtp:'LOU0002-035-J21',drawing:'M206-F-26',qty:250000,next:'2026-11-10',cadence:3},
    {id:'i8',formulaSet:'steel',code:'17211-K16-9022',name:'MESH',supplier:'s3',format:'Single Part',rtp:'LOU0002-036-J21',drawing:'M206-F-26',qty:250000,next:'2027-02-01',cadence:3},
    /* a second source with no quotation yet and not on the schedule: shows how a new pair is added */
    {id:'i9',formulaSet:'steel',code:'17211-K16-9022',name:'MESH',supplier:'s1',format:'Single Part',rtp:'S001571-036-04',drawing:'M206-F-26',qty:250000,next:null,cadence:3}
  ];
  /* sub-parts: GUARD ELEMENT is made of PLATE and MESH, which are managed parts; CASE ASSY uses purchased components */
  items.find(i=>i.id==='i3').children=[{code:'17211-KZL-9300-21',qty:1},{code:'17211-K16-9022',qty:1}];
  items.find(i=>i.id==='i5').children=[{code:'17222-K1Z-J000',qty:1},{code:'17210-K1Z-J010',qty:1}];
  items.forEach(i=>{i.children=i.children||[]});
  const item=id=>items.find(i=>i.id===id);
  const injection=(rate,time=350)=>[{name:'Injection',machine:'450T',cavity:2,time,rate},{name:'Inspection',machine:'',cavity:1,time:10,rate:.01},{name:'Checking',machine:'',cavity:1,time:10,rate:.015},{name:'Finishing',machine:'',cavity:1,time:15,rate:.015}];
  const ijCover=rate=>SP({material:[{code:'EKC0006-016-D10',name:'TTR-50',origin:'Local',weight:.135,scrap:.013,rate}],materialLoss:3,
    components:[{partNo:'17213-KWN-9001',name:'SEAL, DUCT COVER',origin:'Local',qty:1,rate:2.1}],componentLoss:3,
    process:[...injection(.194),{name:'Assy',machine:'',cavity:1,time:10,rate:.01}],
    packing:[{name:'Rack',amount:100000,qty:250000},{name:'Foam sheet',amount:.5,qty:1}],
    equipment:[{name:'Injection mold',origin:'Local',cavity:4,amount:1000000,volume:250000}],pm:5,pmBasis:'process',spare:15});
  const tube=(rate,time,code='1725Z-GHA-6301')=>SP({material:[{code,name:'NBR/PVC HS70±8',origin:'Local',weight:.135,scrap:.013,rate}],materialLoss:3,
    process:injection(.194,time),
    packing:[{name:'Rack',amount:100000,qty:250000},{name:'Foam sheet',amount:.5,qty:1},{name:'Transport',amount:1.5,qty:1}],
    equipment:[{name:'Injection mold',origin:'Local',cavity:4,amount:1000000,volume:250000}],pm:5,pmBasis:'equipment',spare:15});
  const guard=(plate,mesh,time,pack)=>SP({components:[{partNo:'17211-KZL-9300-21',name:'PLATE',origin:'Local',qty:1,rate:plate},{partNo:'17211-K16-9022',name:'MESH',origin:'Local',qty:1,rate:mesh}],
    process:[{name:'Spot welding & assy',machine:'SPOT 35 KVA',cavity:1,time,rate:.1}],packing:[pack],basis:'subtotal'});
  const holder=rate=>SP({material:[{code:'TTR-50',name:'TTR-50',origin:'Local',weight:.01105,scrap:0,rate}],materialLoss:.5,
    process:[{name:'Injection',machine:'100 TON',cavity:1,time:22.5,rate:.081},{name:'Finish',machine:'',cavity:1,time:10,rate:.01},{name:'Check',machine:'',cavity:1,time:10,rate:.01}],
    packing:[{name:'Plastic box (ROKI)',amount:0,qty:1},{name:'Partition',amount:.12,qty:1},{name:'Transport',amount:.07,qty:1}],pm:5,pmBasis:'process'});
  const plate=rate=>SP({material:[{code:'SGCC',name:'SGCC 0.4 × 120 × 180',origin:'Local',weight:.068,scrap:0,rate}],
    process:[{name:'Progressive',machine:'110 TONS',cavity:1,time:5,rate:.12}],packing:[{name:'Box',amount:8000,qty:100000}],
    equipment:[{name:'Die progressive',origin:'Local',cavity:1,amount:32500,volume:250000}]});
  const mesh=()=>SP({material:[{code:'MESH-16',name:'16 MESH wire dia 0.35, 80 × 152',origin:'Import',weight:.0066,scrap:0,rate:320}],
    process:[{name:'Blank',machine:'60 TONS',cavity:1,time:8,rate:.15}],packing:[{name:'Box',amount:8000,qty:100000}],
    equipment:[{name:'Die blank',origin:'Local',cavity:1,amount:132500,volume:250000}]});
  const caseAssy=(housing,element,resin)=>AS({components:[{partNo:'17222-K1Z-J000',name:'CASE, AIR/C',origin:'Local',rate:housing,qty:1},{partNo:'17210-K1Z-J010',name:'ELEMENT COMP, AIR/C',origin:'Import',rate:element,qty:1}],
    material:[{name:'PP resin',origin:'Local',weight:.2,runner:.02,rate:resin}],process:[{name:'Assembly',machine:'Line 01',cavity:1,time:40,rate:.2}],
    investment:[{name:'Assembly jig',origin:'Local',amount:12000,volume:12000}],packing:[{name:'Returnable tray',amount:10,qty:20}]});

  const su=s=>users.filter(u=>u.supplier===s),ru=r=>users.find(u=>u.portal==='roki'&&u.role===r);
  const at=(day,i)=>`${date(day)}, ${String(9+i).padStart(2,'0')}:${['10','40','05','30','15'][i]} ICT`;
  const trail=(supplier,day,n)=>{const s=su(supplier),who=[s.find(u=>u.role==='Issue'),s.find(u=>u.role==='Approve'),ru('Issue'),ru('Check'),ru('Approve')];return STAGES.slice(0,n).map(([stage,action],i)=>({stage,action,user:who[i].name,at:at(day,i)}))};
  const quotes=[];
  const add=(id,itemId,costs,o)=>{const it=item(itemId),t=totals(costs),baseline=o.baseline?snapshotOf(quotes.find(q=>q.id===o.baseline)):null;
    const q={id,item:itemId,supplier:it.supplier,format:it.format,revision:o.revision||0,status:o.status||'Approved',previous:baseline?baseline.total:t.total,costs,total:t.total,quantity:it.qty,drawing:it.drawing,effective:o.effective,quoteDate:o.date,remark:o.remark,attachments:[],
      trail:o.trail||trail(it.supplier,o.date,5),versions:[],requestedBy:null,baseline};
    quotes.push(q);return q};

  add('Q-2026-0011','i1',ijCover(56),{date:'2026-01-15',effective:'2026-02-01',remark:'Original quotation for model M206-F-26.'});
  add('Q-2026-0101','i1',ijCover(60),{revision:1,status:'ROKI Check',baseline:'Q-2026-0011',date:'2026-11-10',effective:'2027-01-01',remark:'Material TTR-50 price increased from 56 to 60 THB/kg (resin supplier notice). All other costs unchanged.',trail:trail('s1','2026-11-10',3)});
  add('Q-2026-0012','i2',tube(56,350),{date:'2026-01-15',effective:'2026-02-01',remark:'Original quotation for model M206-F-26.'});
  add('Q-2026-0102','i2',tube(58,330),{revision:1,status:'Supplier approval',baseline:'Q-2026-0012',date:'2026-11-17',effective:'2027-01-01',remark:'Compound NBR/PVC up 56 → 58 THB/kg. Injection cycle improved from 350 to 330 sec, partly offsetting the material increase.',trail:trail('s2','2026-11-17',1)});
  add('Q-2023-0003','i3',guard(4.33,4.20,25,{name:'Box + transport',amount:1,qty:1}),{date:'2023-09-16',effective:'2023-10-01',remark:'Original quotation.'});
  add('Q-2025-0041','i3',guard(4.03,4.10,15.5,{name:'Returnable rack',amount:2000,qty:100000}),{revision:1,baseline:'Q-2023-0003',date:'2025-04-28',effective:'2025-05-01',remark:'PLATE and MESH component prices reduced; spot welding time improved from 25 to 15.5 sec; packing changed to returnable rack.'});
  add('Q-2026-0014','i4',tube(54,350,'1725Z-GHA-6302'),{date:'2026-02-10',effective:'2026-03-01',remark:'Second source for TUBE, AIR CONN.'});
  add('Q-2026-0104','i4',tube(57,350,'1725Z-GHA-6302'),{revision:1,status:'ROKI Approve',baseline:'Q-2026-0014',date:'2026-11-12',effective:'2027-01-01',remark:'Rubber compound price up 54 → 57 THB/kg (quarterly review).',trail:trail('s1','2026-11-12',4)});
  add('Q-2026-0015','i5',caseAssy(17.5,11.8,48),{date:'2026-08-01',effective:'2026-08-18',remark:'Original assembly quotation.'});
  const ret=add('Q-2026-0105','i5',caseAssy(18,12,50),{revision:1,status:'Reverted',baseline:'Q-2026-0015',date:'2026-11-14',effective:'2026-12-18',remark:'Case and element component costs increased; PP resin up to 50 THB/kg.',trail:trail('s1','2026-11-14',3)});
  ret.trail.push({action:'Returned to supplier issuer for correction',user:ru('Check').name,at:at('2026-11-18',0),reason:'Please attach the element supplier price notice and confirm the annual production volume before resubmitting.'});
  add('Q-2026-0016','i6',holder(41.54),{date:'2026-04-08',effective:'2026-04-01',remark:'Update material cost for period Apr–Jun 2026. Material scrap included.'});
  add('Q-2026-0046','i6',holder(55.93),{revision:1,baseline:'Q-2026-0016',date:'2026-05-15',effective:'2026-05-01',remark:'Material grade changed from AC440U to TTR-50; material cost updated for May 2026; RTC code changed.'});
  add('Q-2025-0017','i7',plate(46),{date:'2025-04-10',effective:'2025-05-01',remark:'Sub-part quotation for GUARD ELEMENT.'});
  add('Q-2026-0107','i7',plate(49),{revision:1,status:'ROKI Issue',baseline:'Q-2025-0017',date:'2026-11-16',effective:'2027-01-01',remark:'SGCC steel sheet price up 46 → 49 THB/kg.',trail:trail('s3','2026-11-16',2)});
  add('Q-2025-0018','i8',mesh(),{date:'2025-04-10',effective:'2025-05-01',remark:'Sub-part quotation for GUARD ELEMENT.'});

  /* price history: approved quotations, plus earlier records imported from the paper/Excel files */
  const history=[];
  for(const it of items){
    const approved=quotes.filter(q=>q.item===it.id&&q.status==='Approved').sort((a,b)=>a.effective.localeCompare(b.effective));
    const first=approved[0];
    if(!first)continue;
    const y=Number(first.effective.slice(0,4));
    history.push({item:it.id,effective:`${y-1}${first.effective.slice(4)}`,price:r2(first.total*.96),quote:null,reason:'Imported from Excel price record'});
    history.push({item:it.id,effective:`${y-1}-${first.effective.slice(5,7)>'06'?'12':'08'}-01`,price:r2(first.total*.98),quote:null,reason:'Imported from Excel price record'});
    for(const q of approved)history.push({item:it.id,effective:q.effective,price:q.total,quote:q.id,reason:q.remark});
    const last=approved.at(-1);it.price=last.total;it.last=last.quoteDate;
  }
  const emails=[];
  return {version:4,formulas:defaultFormulaStore(),items,quotes,history,emails,
    notifications:[{id:'N-DEMO-001',supplier:'s1',items:['i6'],created:'17 Nov 2026, 08:30 ICT',by:ru('Issue').name,due:'2026-12-01',message:'Please review your current price and submit an updated quotation with a reason for any change.',read:false}],
    audit:[{action:'Demo workspace initialized from ROKI sample quotations',user:'Demo data',at:'18 Nov 2026, 08:00 ICT'}]};
}
