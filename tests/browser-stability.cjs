const fs=require('fs'),path=require('path');
const {chromium,webkit}=require('C:/Users/ADMIN/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await (process.env.PK_AUDIT_BROWSER==='webkit'?webkit.launch({headless:true}):chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'}));
 const results=[];
 try {
  for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:768,height:1024}]){
   const page=await browser.newPage({viewport});const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
    const u=new URL(route.request().url());if(u.hostname!=='localhost')return route.abort();
    const file=path.join(root,u.pathname==='/'?'index.html':u.pathname);
    if(!fs.existsSync(file))return route.abort();let body=fs.readFileSync(file);
    if(file.endsWith('index.html'))body=body.toString().replace(/const (SUPABASE_URL|STOCK_SUPABASE_URL) = '[^']*';/g,"const $1 = '';").replace(/<script src="account-status.js[^>]*><\/script>/,`<script>document.body.classList.remove('auth-pending','department-choosing');document.body.classList.add('auth-ready');document.querySelectorAll('[data-admin-only]').forEach(el=>el.hidden=false);document.getElementById('tab-warehouse-3d').hidden=false;window.getWmsIsAdmin=()=>true;window.getWmsCanAccess=()=>true;window.getWmsActorName=()=> 'QA';supabaseClient={rpc:async()=>({data:[]})};</script>`);
    route.fulfill({body,contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':file.endsWith('.png')?'image/png':file.endsWith('.webp')?'image/webp':'image/jpeg'});
   });
   await page.goto('http://localhost/');
   const tabs=await page.locator('.tab-btn').evaluateAll(nodes=>nodes.map(n=>({id:n.id,tab:n.dataset.tab})));
   const checks=[];
   for(const tab of tabs){
    if(tab.tab==='warehouse-operations'||tab.id.includes('warehouse-ops'))continue;
    const result=await page.evaluate(async id=>{
     const button=document.getElementById(id);const s=performance.now();button.click();await new Promise(resolve=>setTimeout(resolve,80));
     return {id,ms:Math.round(performance.now()-s),active:button.classList.contains('active'),overflow:document.documentElement.scrollWidth>innerWidth+2};
    },tab.id);
    checks.push(result);
   }
   await page.evaluate(()=>activateTab(document.getElementById('tab-floorplan')));
   await page.evaluate(()=>openZoomModal('M-1'));
   await page.waitForTimeout(150);
   const zoom=await page.evaluate(()=>({active:document.querySelectorAll('.zoom-slot').length,context:document.querySelectorAll('.zoom-context-slot').length,viewport:document.querySelector('.floorplan-zoom-box').getBoundingClientRect().toJSON()}));
   const m1=await page.evaluate(()=>Array.from(document.querySelectorAll('.zoom-slot'),el=>({code:el.dataset.slot,x:Number(el.dataset.leftPct),y:Number(el.dataset.topPct),rect:el.getBoundingClientRect().toJSON()})));
   assert.equal(m1.length,24);
   assert.ok(!m1.some(s=>['M1-20','M1-22'].includes(s.code)));
   for(const code of ['M1-23','M1-24','M1-25','M1-26']){
    const slot=m1.find(s=>s.code===code);assert.ok(slot&&slot.rect.width>0&&slot.rect.height>0);
   }
   await page.screenshot({path:`work/m1-layout-${viewport.width}.png`});
   await page.evaluate(()=>openZoomModal('U-1'));await page.waitForTimeout(150);
   assert.deepEqual(await page.locator('.zoom-slot').evaluateAll(nodes=>nodes.map(node=>node.dataset.slot)),Array.from({length:15},(_,i)=>`U1-${String(i+1).padStart(2,'0')}`));
   await page.screenshot({path:`work/u1-layout-${viewport.width}.png`});
   await page.locator('.zoom-slot[data-slot="U1-15"]').click();
   assert.match(await page.locator('#floorplanSlotEdit').innerText(),/ตำแหน่ง U1-15/);
   if(viewport.width===1440){
    await page.evaluate(()=>{window.getWmsUsername=()=> 'QA Login';const original=buildSlotMovePlan;buildSlotMovePlan=(...args)=>{window.moveActor=args[4];return original(...args);};palletDataReady=true;SLOT_ITEMS['U-1']={'U1-01':[{code:'DRAG-QA',name:'Drag fixture',qty:10,remainingQty:10,unit:'ใบ',receiveDate:'2026-09-01'}]};openZoomModal('U-1');});
    const source=await page.locator('.zoom-slot[data-slot="U1-01"]').boundingBox();
    const target=await page.locator('.zoom-slot[data-slot="U1-15"]').boundingBox();
    await page.mouse.move(source.x+source.width/2,source.y+source.height/2);
    await page.mouse.down();
    await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:15});
    await page.mouse.up();
    assert.equal(await page.locator('#fseMoveForm').isVisible(),true);
    assert.equal(await page.locator('#fseMoveSlot').inputValue(),'U1-15');
    assert.equal(await page.locator('.fse-move-check:checked').count(),1);
    assert.equal(await page.locator('#fseMoveBy').count(),0,'mover name is supplied by Login');
    assert.equal(await page.evaluate(()=>window.moveActor),'QA Login');
    await page.evaluate(()=>{window.getWmsUsername=()=> 'Second Login';});
    await page.locator('#fseMoveReference').fill('QA-MOVE');
    assert.equal(await page.evaluate(()=>window.moveActor),'Second Login','validation resolves the current Login');
    assert.equal(await page.evaluate(()=>SLOT_ITEMS['U-1']['U1-01'][0].remainingQty),10,'dropping only prepares the transfer');
    await page.locator('#fseMoveCancel').click();
    await page.locator('#fseCloseBtn').click();
    const start=await page.locator('.zoom-slot[data-slot="U1-01"]').boundingBox();
    await page.mouse.move(start.x+start.width/2,start.y+start.height/2);
    await page.mouse.down();
    await page.mouse.move(110,180,{steps:10});
    await page.mouse.up();
    assert.equal(await page.locator('#fseMoveForm').isVisible(),false,'dropping outside a pallet cancels');
    await page.locator('.zoom-slot[data-slot="U1-01"]').click();
    assert.match(await page.locator('#floorplanSlotEdit').innerText(),/ตำแหน่ง U1-01/,'simple click still opens details');
   }
   await page.evaluate(()=>openZoomModal('T-1'));await page.waitForTimeout(150);assert.equal(await page.locator('.zoom-slot').count(),24);await page.screenshot({path:`work/t1-layout-${viewport.width}.png`});
   await page.locator('.zoom-slot[data-slot="T1-24"]').click();
   assert.match(await page.locator('#floorplanSlotEdit').innerText(),/ตำแหน่ง T1-24/);
   await page.screenshot({path:`work/qa-${viewport.width}.png`});
   await page.evaluate(()=>{palletDataReady=true;SLOT_ITEMS['M-1'] ||= {};SLOT_ITEMS['M-1']['M1-04']=[{code:'QA-PK',name:'QA packaging',qty:10,unit:'ใบ',receiveDate:'2026-09-01',withdrawals:[{date:'2026-09-02',qty:2,unit:'ใบ',by:'QA'}]}];openSlotEdit('M-1','M1-04');});
   const forms=[];
   for(const [button,form,field] of [['.fse-item-withdraw-btn','.fse-withdraw-form','.fw-qty'],['.fse-item-return-btn','.fse-return-form','.fr-qty'],['.fse-item-edit-btn','.fse-edit-form','.fe-code']]){
    await page.evaluate(()=>openSlotEdit('M-1','M1-04'));
    await page.locator('.fse-item-manage-toggle').click();
    await page.locator(button).first().click();await page.waitForTimeout(120);
    if(form==='.fse-withdraw-form'){
     assert.equal(await page.getByRole('combobox',{name:'หน่วยงานที่เบิก',exact:true}).isVisible(),true);
     assert.equal(await page.getByRole('combobox',{name:'เลขเอกสารเบิก/เลขที่ใบสั่งผลิต *',exact:true}).isVisible(),true);
     const hint=page.locator(viewport.width<=640?'.fw-mobile-hint':'.fw-table thead .fw-hint');
     assert.equal(await hint.isVisible(),true);
     assert.match(await hint.innerText(),/เบิกได้ไม่เกิน 10 ใบ/);
     await page.screenshot({path:`work/withdraw-final-${viewport.width}.png`});
    }
    forms.push(await page.evaluate(({form,field})=>({form,visible:!!document.querySelector(form),focused:document.activeElement?.matches(field),overflow:document.documentElement.scrollWidth>innerWidth+2}),{form,field}));
   }
   await page.screenshot({path:`work/qa-form-${viewport.width}.png`});
   await page.keyboard.press('Escape');
   results.push({width:viewport.width,checks,zoom,forms,errors:errors.filter(e=>!e.includes('supabase'))});
   await page.close();
  }
  fs.writeFileSync('work/browser-audit.json',JSON.stringify(results,null,2));
  for(const r of results){assert.deepEqual(r.errors,[]);assert.equal(r.checks.length,17);assert.ok(r.checks.every(c=>c.active&&!c.overflow));assert.equal(r.zoom.active,24);assert.ok(r.zoom.context>=20);assert.ok(r.forms.every(f=>f.visible&&f.focused&&!f.overflow));}
  fs.writeFileSync('work/browser-audit.json',JSON.stringify(results,null,2));
  console.log(JSON.stringify(results,null,2));
 }finally{await browser.close()}
})();
