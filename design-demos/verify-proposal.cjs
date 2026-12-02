'use strict';
const {run,login,switchTo,store,assert}=require('./_env.cjs');
/* Commercial proposal: starts with marked sample figures, only WEBPARK Approve edits (which removes the mark), an empty figure makes it a draft, printable. */
run('commercial proposal',async({base,context})=>{
 const p=await context.newPage();await p.setViewportSize({width:1500,height:1100});await login(p,base,'roki','r-issue','proposal');
 await p.locator('[data-proposal]').waitFor();
 assert.equal(await p.locator('[data-license]').innerText().then(t=>/Zero Supplier License Fee/.test(t)),true,'Licence position is on the page');
 assert.equal(await p.locator('[data-prop-sample]').count(),1,'Sample figures are marked on screen');
 assert.equal(await p.locator('[data-prop-sample-mark]').count(),1,'and on the printed header');
 assert.equal(await p.locator('[data-prop-draft]').count(),0,'Every figure is filled, so not a draft');
 assert.equal(await p.locator('[data-prop-edit]').count(),0,'Issue cannot edit');
 assert.match(await p.locator('.prop-table tfoot .prop-grand').innerText(),/1,637,100\.00/,'1,530,000 + 7 % VAT');
 assert.equal(await p.locator('[data-pay-warn]').count(),0,'Sample instalments add up to 100 %');
 await switchTo(p,base,'roki','r-approve','proposal');await p.locator('[data-prop-edit]').click();
 const items=await p.locator('[data-prop-price]').count();assert.equal(items,7);
 await p.locator('[data-prop-price="p1"]').fill('100000');await p.locator('[data-prop-qty="p2"]').fill('2');await p.locator('[data-prop-price="p2"]').fill('250000');await p.locator('[data-prop-price="p3"]').fill('');
 await p.locator('[data-prop="warrantyMonths"]').fill('12');await p.locator('[data-prop="durationWeeks"]').fill('16');
 const pays=await p.locator('[data-prop-pay]').count();for(let i=0;i<pays;i++)await p.locator('[data-prop-pay]').nth(i).fill(['40','40','10'][i]);
 await p.locator('[data-prop-save]').click();
 const d=(await store(p)).proposal;assert.equal(d.items[0].price,100000);assert.equal(d.warrantyMonths,12);assert.equal(d.sample,false,'Saving removes the sample mark');
 assert.equal(await p.locator('[data-prop-sample]').count(),0);
 const sums=await p.evaluate(()=>proposalTotals(proposalData()));assert.equal(sums.sub,1020000);assert.equal(sums.vat,71400);assert.equal(sums.total,1091400);
 assert.equal(await p.locator('[data-pay-warn]').count(),1,'Instalments must add up to 100 %');
 assert.match(await p.locator('.prop-table tfoot .prop-grand').innerText(),/1,091,400\.00/);
 assert.equal(await p.locator('[data-prop-draft]').count(),1,'Draft again while one item is unpriced');
 await switchTo(p,base,'supplier','s1-issue','proposal');assert.equal(await p.locator('[data-proposal]').count(),0,'Suppliers do not see the proposal');
 await switchTo(p,base,'roki','r-approve','proposal');await p.emulateMedia({media:'print'});
 const pdf=await p.pdf({preferCSSPageSize:true,printBackground:true});assert((pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)||[]).length<=2,'Prints on at most two pages');
});
