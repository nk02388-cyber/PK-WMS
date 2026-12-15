const fs=require('fs'),path=require('path');
const {chromium,webkit}=require('C:/Users/ADMIN/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await (process.env.PK_AUDIT_BROWSER==='webkit'?webkit.launch({headless:true}):chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'}));
 const results=[];
 try {
  for(const viewport of [{width:1440,height:1000},{width:390,height:844},{width:768,height:1024}]){
   const page=await browser.newPage({viewport,hasTouch:viewport.width<=800,isMobile:viewport.width<=800});const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',route=>{
    const u=new URL(route.request().url());if(u.hostname!=='localhost')return route.abort();
    const file=path.join(root,u.pathname==='/'?'index.html':u.pathname);
    if(!fs.existsSync(file))return route.abort();let body=fs.readFileSync(file);
    if(file.endsWith('index.html'))body=body.toString().replace(/const (SUPABASE_URL|STOCK_SUPABASE_URL) = '[^']*';/g,"const $1 = '';").replace(/<script src="account-status.js[^>]*><\/script>/,`<script>document.body.classList.remove('auth-pending','department-choosing');document.body.classList.add('auth-ready');document.querySelectorAll('[data-admin-only]').forEach(el=>el.hidden=false);window.getWmsIsAdmin=()=>true;window.getWmsCanAccess=()=>true;window.getWmsActorName=()=> 'QA';supabaseClient={rpc:async()=>({data:[]})};</script>`);
    route.fulfill({body,contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':file.endsWith('.png')?'image/png':file.endsWith('.webp')?'image/webp':'image/jpeg'});
   });
   await page.goto('http://localhost/');

   await page.evaluate(()=>{document.documentElement.dataset.theme='dark';activateTab(document.getElementById('tab-floorplan'));openZoomModal('M-1');palletDataReady=true;palletCanEdit=true;SLOT_ITEMS['M-1'] ||= {};SLOT_ITEMS['M-1']['M1-04']=[{code:'313-2-0702-612345-EXT',name:'ถุงมือทดสอบโหมดมืด',qty:5000,unit:'คู่',receiveDate:'2026-09-11',withdrawals:[{date:'2026-10-08',qty:2000,unit:'คู่',by:'QA'}]}];openSlotEdit('M-1','M1-04');});
   const row=page.locator('.fse-item-row').first();
   assert.equal(await page.locator('.fse-items-header span').nth(2).textContent(),'RECEIVING NO.','item list uses receiving number label');
   assert.equal(await page.locator('label:has(#fseAddLotNo) > span').textContent(),'เลขที่ PO','receiving form labels the PO field');
   assert.equal(await page.locator('#fseAddLotNo').getAttribute('placeholder'),'เลขที่ PO');
   const codeCell=await row.locator('.fse-item-code').evaluate(el=>({text:el.textContent,whiteSpace:getComputedStyle(el).whiteSpace,overflowWrap:getComputedStyle(el).overflowWrap,textOverflow:getComputedStyle(el).textOverflow,clientWidth:el.clientWidth,scrollWidth:el.scrollWidth}));
   assert.equal(codeCell.text,'313-2-0702-612345-EXT','long product code stays complete');
   assert.equal(codeCell.whiteSpace,'nowrap','product codes stay on one line');
   assert.ok(codeCell.scrollWidth<=codeCell.clientWidth+1,'long product code does not overflow its cell');
   assert.equal(await row.locator('.fse-item-manage-toggle').textContent(),'จัดการ','item actions start collapsed');
   assert.equal(await row.locator('.fse-item-quick-actions .fse-item-withdraw-btn').isVisible(),true,'withdraw remains visible while management menu is collapsed');
   assert.equal(await row.locator('.fse-item-quick-actions .fse-item-return-btn').isVisible(),true,'return remains visible while management menu is collapsed');
   await page.mouse.move(10,10);
   assert.equal(await row.locator('.fse-item-action-menu').evaluate(el=>getComputedStyle(el).opacity),'0','actions are hidden before expanding management');
   const collapsedActionSize=await row.locator('.fse-item-actions').evaluate(el=>({width:el.getBoundingClientRect().width,quick:el.querySelector('.fse-item-quick-actions').getBoundingClientRect().width,toggle:el.querySelector('.fse-item-manage-toggle').getBoundingClientRect().width}));
   assert.ok(collapsedActionSize.width<=collapsedActionSize.quick+collapsedActionSize.toggle+8,'collapsed management has no wide empty bordered area');
   if(viewport.width>900){
    await row.locator('.fse-item-actions').hover();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.fse-item-action-menu')).opacity==='1');
    assert.equal(await row.locator('.fse-item-manage-toggle').isVisible(),true,'manage trigger stays visible while actions slide out');
    await page.mouse.move(10,10);
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.fse-item-action-menu')).opacity==='0');
   } else {
    await row.locator('.fse-item-manage-toggle').click();
    assert.equal(await row.locator('.fse-item-manage-toggle').getAttribute('aria-expanded'),'true');
    assert.equal(await row.locator('.fse-item-action-menu').evaluate(el=>getComputedStyle(el).opacity),'1','touch users can reveal management actions');
    assert.equal(await row.locator('.fse-item-manage-toggle').textContent(),'ซ่อน','expanded management can be collapsed again');
    await row.locator('.fse-item-manage-toggle').click();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.fse-item-action-menu')).opacity==='0');
   }
   await row.screenshot({path:`work/stock-card-actions-hidden-${viewport.width}.png`});
   await row.locator('.fse-item-manage-toggle').click();
   await row.screenshot({path:`work/stock-card-actions-framed-${viewport.width}.png`});
   const actionFrames=await row.locator('.fse-item-action-menu button').evaluateAll(buttons=>buttons.map(button=>({label:button.textContent.trim(),border:getComputedStyle(button).borderTopWidth,borderColor:getComputedStyle(button).borderTopColor})));
   assert.ok(actionFrames.length>=2&&actionFrames.every(button=>button.border!=='0px'&&button.borderColor!=='rgba(0, 0, 0, 0)'), 'each management action has a visible frame');
   const actionLayout=await row.evaluate(el=>{
    const unit=el.querySelector('.fse-item-unit-cell').getBoundingClientRect();
    const actions=el.querySelector('.fse-item-actions').getBoundingClientRect();
    const rowRect=el.getBoundingClientRect();
    return {unitRight:unit.right,actionsLeft:actions.left,actionsRight:actions.right,rowLeft:rowRect.left,rowRight:rowRect.right,viewportWidth:innerWidth,buttons:[...el.querySelectorAll('.fse-item-actions button')].map(button=>{const r=button.getBoundingClientRect();return {left:r.left,right:r.right}})};
   });
   if(viewport.width>900){
    assert.ok(actionLayout.actionsLeft-actionLayout.unitRight>=10,'unit and actions stay visually separated');
    assert.ok(actionLayout.actionsRight<=actionLayout.rowRight-4,'action group remains inside its row');
   } else {
    assert.ok(actionLayout.actionsLeft>=actionLayout.rowLeft+8,'tablet/mobile actions start inside the item card');
    assert.ok(actionLayout.actionsRight<=actionLayout.rowRight-8,'tablet/mobile actions stay inside the item card');
   }
   for(const button of actionLayout.buttons)assert.ok(button.left>=actionLayout.actionsLeft&&button.right<=actionLayout.actionsRight,'action buttons do not overflow their group');
   function luminance(rgb){const c=rgb.match(/[\d.]+/g).slice(0,3).map(n=>Number(n)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;}
   const contrast=(a,b)=>{const l=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (l[0]+.05)/(l[1]+.05);};
   for(const state of ['withdrawing','returning','removing']){
    await row.evaluate((el,state)=>{el.classList.remove('withdrawing','returning','removing');el.classList.add(state);},state);
    await page.waitForTimeout(180);
    const colors=await row.evaluate(el=>{const styles=getComputedStyle(el);return {bg:styles.backgroundColor,text:[...el.querySelectorAll('.fse-item-code,.fse-item-name,.fse-item-lotno,.fse-item-remaining-cell,.fse-item-unit-cell')].map(n=>getComputedStyle(n).color)};});
    for(const color of colors.text)assert.ok(contrast(color,colors.bg)>=4.5,state+' contrast '+color+' on '+colors.bg);
   }
   await row.evaluate(el=>el.classList.remove('removing'));
   await row.locator('.fse-item-withdraw-btn').click();await page.waitForTimeout(200);
   assert.equal(await row.locator('.fse-item-code').evaluate(el=>getComputedStyle(el).color),'rgb(237, 244, 247)');
   const history=await row.locator('.stock-movement').evaluate(el=>[...el.querySelectorAll('td')].filter(n=>n.textContent.trim()).map(n=>({color:getComputedStyle(n).color,bg:getComputedStyle(n).backgroundColor})));
   for(const cell of history)assert.ok(contrast(cell.color,cell.bg==='rgba(0, 0, 0, 0)'?'rgb(30, 48, 56)':cell.bg)>=4.5,'history contrast');
   await page.screenshot({path:'work/stock-card-dark-'+viewport.width+'.png'});
   assert.deepEqual(errors.filter(e=>!e.includes('supabase')),[]);console.log('PASS dark STOCK CARD '+viewport.width);await page.close();
  }
 }finally{await browser.close()}
})();
