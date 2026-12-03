'use strict';
const {run,login,assert}=require('./_env.cjs');
/* Every quotation sheet is one A4 page like the customer's QUOTATION forms: laid out on screen at paper size, zoomed down to fit
   (A4 portrait for every format, Original beside Revise). Checked on the four presentation examples, in Thai and English. */
run('quotation sheets fit one A4 page',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1400,height:1000});await login(p,base,'roki','r-issue','overview');
 const ids=await p.evaluate(()=>db.quotes.filter(q=>/^EX[1-4]-/.test(itemOf(q)?.code||'')).map(q=>q.id));
 assert(ids.length>=8,'Original and revised rounds of EX1–EX4');
 for(const lang of ['th','en']){
  await p.evaluate(l=>I18N.set(l),lang);
  for(const id of ids){
   await p.goto(base+'roki.html#print/'+id);await p.locator('.qs-paper').waitFor();await p.waitForFunction(()=>document.querySelector('[data-qs-fit]')?.textContent);
   const info=await p.evaluate(()=>({multi:!!document.querySelector('.qs-multi'),zoom:Number(getComputedStyle(document.querySelector('.qs-paper')).getPropertyValue('--qs-zoom')||1),page:document.getElementById('qs-page-style').textContent}));
   assert.equal(info.multi,false,id+' fits one page');assert(info.zoom>=0.55,id+' stays readable');assert.match(info.page,/margin:0/,'No browser header or footer');assert.match(info.page,/A4 portrait/,id+' prints A4 portrait');
   await p.emulateMedia({media:'print'});
   const pdf=(await p.pdf({preferCSSPageSize:true,printBackground:true})).toString('latin1');
   await p.emulateMedia({media:'screen'});
   assert.equal((pdf.match(/\/Type\s*\/Page[^s]/g)||[]).length,1,`${id} (${lang}) prints on one A4 page`);
  }
 }
});
