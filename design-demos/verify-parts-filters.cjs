'use strict';
const {run,login,switchTo,assert}=require('./_env.cjs');
/* Part list: every filter (type incl. rubber / steel, formula set, category, price, review) narrows exactly as the data says. */
run('part list filters',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1000});await login(p,base,'roki','r-issue','parts');
 const shown=async()=>Number((await p.locator('.parts-count span').innerText()).match(/\d+/)[0]);
 const total=await p.evaluate(()=>currentItems().length);assert.equal(await shown(),total);
 for(const key of ['type','set','stage','price','schedule','cadence']){
  const values=await p.locator(`[data-parts-filter="${key}"] option`).evaluateAll(o=>o.map(x=>x.value).filter(Boolean));assert(values.length,key+' has options');
  for(const v of values){await p.locator(`[data-parts-filter="${key}"]`).selectOption(v);
   const expected=await p.evaluate(([key,v])=>currentItems().filter(i=>PARTS_TESTS[key](i,v)).length,[key,v]);assert(expected>0);assert.equal(await shown(),expected,key+'='+v)}
  await p.locator(`[data-parts-filter="${key}"]`).selectOption('');
 }
 const types=await p.locator('[data-parts-filter="type"] option').evaluateAll(o=>o.map(x=>x.value));
 for(const t of ['sp-injection','sp-rubber','sp-steel','assy-large','assy-variable'])assert(types.includes(t),'Filter offers '+t);
 await p.locator('[data-parts-filter="type"]').selectOption('sp-rubber');await p.locator('[data-parts-filter="stage"]').selectOption('mass');
 assert.equal(await shown(),await p.evaluate(()=>currentItems().filter(i=>partTypeOf(i)?.id==='sp-rubber'&&itemStage(i)==='mass').length),'Filters combine');
 await p.locator('[data-parts-clear]').click();assert.equal(await shown(),total,'Clear all');
 await p.setViewportSize({width:390,height:844});assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'Mobile');
 await p.setViewportSize({width:1500,height:1000});await switchTo(p,base,'supplier','s2-issue','parts');
 assert.equal(await shown(),await p.evaluate(()=>currentItems().length),'Supplier sees only its own parts');assert(await p.locator('[data-parts-filter="type"]').count());
});
