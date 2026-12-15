const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('C:/Users/ADMIN/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  await page.setContent(`<button id="notificationToggle" aria-expanded="false"></button><section id="notificationPanel" hidden></section><span id="notificationBadge" hidden></span><div id="notificationItems"></div><button id="notificationClear"></button><button id="notificationRefresh"></button><div id="notificationToastStack"></div>`);
  await page.evaluate(()=>{
   window.escapeHtml=value=>String(value??'');
   window.stockSnapshotState='latest';window.STOCK={items:[]};window.palletDataReady=false;window.palletRemoteRows=new Map();
   window.PKReorder={getRows:()=>[]};window.PKEvents={getDue:()=>[]};window.qaPendingCount=0;
   window.qaIncomingChange=null;window.qaPollCallback=null;window.qaRefreshCalls=0;
   const nativeSetInterval=window.setInterval.bind(window);
   window.setInterval=(callback,milliseconds,...args)=>{if(milliseconds===60_000){window.qaPollCallback=callback;return 1;}return nativeSetInterval(callback,milliseconds,...args);};
   window.supabaseClient={
    channel(name){return {on(type,filter,callback){if(filter.table==='incoming_pallets')window.qaIncomingChange=callback;return this;},subscribe(callback){callback?.('SUBSCRIBED');return this;}};},
    from(table){assertTable(table);return {select(){return this;},eq(){return this;},order(){return this;},limit(){window.qaRefreshCalls++;return Promise.resolve({count:window.qaPendingCount,data:window.qaPendingCount?[{product_code:'QA-PK'}]:[],error:null});}};}
   };
   function assertTable(table){if(table!=='incoming_pallets')throw new Error('unexpected table '+table);}
  });
  await page.addScriptTag({path:path.join(root,'notifications.js')});
  await page.waitForFunction(()=>window.qaIncomingChange&&window.qaRefreshCalls>0);
  await page.evaluate(()=>{window.qaPendingCount=7;window.qaIncomingChange({eventType:'INSERT'});});
  await page.waitForFunction(()=>document.getElementById('notificationItems').textContent.includes('7 พาเลตรอจัดเก็บ'));
  assert.equal(await page.locator('#notificationBadge').textContent(),'1','badge reflects the refreshed pending action');
  const callsBefore=await page.evaluate(()=>window.qaRefreshCalls);
  await page.evaluate(()=>{window.qaPendingCount=8;window.dispatchEvent(new Event('online'));});
  await page.waitForFunction(n=>window.qaRefreshCalls>n,callsBefore);
  await page.waitForFunction(()=>document.getElementById('notificationItems').textContent.includes('8 พาเลตรอจัดเก็บ'));
  assert.equal(await page.locator('#notificationBadge').isVisible(),true);
  await page.evaluate(()=>{window.qaPendingCount=9;window.qaPollCallback();});
  await page.waitForFunction(()=>document.getElementById('notificationItems').textContent.includes('9 พาเลตรอจัดเก็บ'));
  console.log('PASS incoming pallet realtime, reconnect, and polling refresh update notification badge/list');
  await page.close();
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
