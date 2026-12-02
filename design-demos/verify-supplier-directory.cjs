'use strict';
const {run,login,switchTo,store,assert}=require('./_env.cjs');
/* Supplier data (reference menu): list of supplier companies; WEBPARK Issue / Approve add a supplier with Maker + Approver accounts,
   which then appear everywhere (RFQ invitations, login) and survive a reload; Check reads only; Suppliers never see the page. */
run('supplier data menu and add supplier',async({base,context})=>{
 const p=await context.newPage();await login(p,base,'roki','r-issue','overview');
 await p.locator('.sidebar > .side-nav a[href="#suppliers"]').click();await p.locator('[data-supplier-table]').waitFor();
 assert.equal(await p.locator('.sidebar a[aria-current="page"]').getAttribute('href'),'#suppliers','Menu entry is active');
 const before=await p.locator('[data-supplier-row]').count();assert(before>=5,'Built-in suppliers listed');
 await p.locator('[data-supplier-add]').click();
 await p.locator('[data-supplier-save]').click();assert(await p.locator('#sd-error').isVisible(),'Required fields');
 await p.fill('#sd-name','Chonburi Plastic Co., Ltd.');await p.fill('#sd-code','40110020');
 await p.fill('#sd-issue-name','Kittipong A.');await p.fill('#sd-issue-email','maker@chonburi-plastic.example');
 await p.fill('#sd-approve-name','Suda W.');await p.fill('#sd-approve-email','maker@chonburi-plastic.example');
 await p.locator('[data-supplier-save]').click();assert.match(await p.locator('#sd-error').innerText(),/already|มีในระบบ/,'Vendor code must be unique');
 await p.fill('#sd-code','40110099');await p.locator('[data-supplier-save]').click();assert.match(await p.locator('#sd-error').innerText(),/different|ต่างกัน/,'Two different people');
 await p.fill('#sd-approve-email','approver@chonburi-plastic.example');await p.locator('[data-supplier-save]').click();
 await p.locator('.dialog').waitFor({state:'detached'});
 assert.equal(await p.locator('[data-supplier-row]').count(),before+1);
 const d=await store(p),added=d.addedSuppliers.at(-1);
 assert.equal(added.supplier.code,'40110099');assert.equal(added.supplier.candidate,true,'New suppliers start as RFQ candidates');
 assert.deepEqual(added.users.map(u=>u.role),['Issue','Approve']);
 assert(d.audit.some(a=>/Supplier added/.test(a.action)),'Audited');
 await p.fill('[data-supplier-query]','40110099');await p.waitForFunction(()=>document.querySelectorAll('[data-supplier-row]').length===1);
 /* survives a reload and is usable elsewhere */
 await p.reload();await p.locator('[data-supplier-table]').waitFor();
 assert(await p.evaluate(code=>suppliers.some(s=>s.code===code),'40110099'),'Joined after reload');
 await p.goto(base+'roki.html#rfq-new');await p.locator('.rfq-invite').waitFor();
 assert.match(await p.locator('.rfq-invite').innerText(),/Chonburi Plastic/,'Can be invited to an RFQ');
 /* the new Maker account can sign in to the Supplier portal and stays signed in after a reload */
 await switchTo(p,base,'supplier',added.users[0].id,'overview');await p.reload();await p.locator('.sidebar').waitFor();
 assert.equal(await p.evaluate(()=>user?.supplier),added.supplier.id,'New Supplier account signed in');
 assert.equal(await p.locator('.sidebar a[href="#suppliers"]').count(),0,'Suppliers have no Supplier data menu');
 await switchTo(p,base,'roki','r-check','suppliers');await p.locator('[data-supplier-table]').waitFor();
 assert.equal(await p.locator('[data-supplier-add]').count(),0,'Check reads only');
});
