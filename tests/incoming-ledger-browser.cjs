const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium,webkit}=require('C:/Users/ADMIN/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await(process.env.PK_LEDGER_BROWSER==='webkit'?webkit.launch():chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true}));
 try{for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:1000}});
  await page.route('**/*',route=>{
   const u=new URL(route.request().url());if(u.hostname!=='localhost')return route.abort();
   const file=path.join(root,u.pathname==='/'?'index.html':u.pathname);if(!fs.existsSync(file))return route.abort();
   let body=fs.readFileSync(file);
   if(file.endsWith('index.html'))body=body.toString().replace(/const (SUPABASE_URL|STOCK_SUPABASE_URL) = '[^']*';/g,"const $1 = '';").replace(/<script src="account-status.js[^>]*><\/script>/,`<script>document.body.classList.remove('auth-pending','department-choosing');document.body.classList.add('auth-ready');window.getWmsUsername=()=> 'QA';window.getWmsCanAccess=()=>true;supabaseClient=null;</script>`);
   route.fulfill({body,contentType:file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'image/jpeg'});
  });
  await page.goto('http://localhost/');
  await page.evaluate(()=>{
   activateTab(document.getElementById('tab-incoming'));
   window.ledgerCalls=[];window.ledgerFail=false;
   const rows=Array.from({length:1001},(_,i)=>({id:String(i),batch_id:'batch-'+Math.floor(i/2),batch_index:i%2+1,batch_total:2,receiving_no:'PK-'+i,product_code:'SKU-'+i,product_name:i===0?'<b>สินค้า</b>':'สินค้า',supplier_name:'ผู้ขาย',lot_no:'PO-'+i,quantity:1.25,unit:'กก.',received_on:i===0?'2026-12-25':'2026-12-24',received_time:'08:30:00',received_by:'QA',status:i%2?'stored':'pending',zone:'U-1',slot_code:'U1-01'}));
   supabaseClient={from:()=>{const q={select(){return q;},order(){return q;},range:async(from,to)=>{ledgerCalls.push([from,to]);return ledgerFail?{error:{message:'fixture failure'}}:{data:rows.slice(from,to+1),count:rows.length};}};return q;}};
  });
  assert.deepEqual(await page.locator('#incomingWorkflowTabs button').evaluateAll(nodes=>nodes.map(n=>n.dataset.incomingView)),['receive','putaway','history','ledger']);
  await page.locator('[data-incoming-view="ledger"]').click();
  await page.waitForFunction(()=>document.getElementById('incomingLedgerRows').children.length===1001);
  assert.equal(await page.locator('#incomingLedgerRows tr').count(),1001);
  assert.deepEqual(await page.evaluate(()=>ledgerCalls),[[0,499],[500,999],[1000,1499]]);
  assert.equal(await page.locator('#incomingLedgerRows b').count(),0,'source text is escaped');
  await page.evaluate(()=>{const cell=document.querySelector('#incomingLedgerRows tr td:nth-child(5)');cell.textContent='316-4-2801-51-123456789';});
  const codeCell=page.locator('#incomingLedgerRows tr').first().locator('td').nth(4);
  assert.equal(await codeCell.evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap');
  assert.equal(await codeCell.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'full code is visible in the cell');
  const lines=await codeCell.evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);return range.getClientRects().length;});
  assert.equal(lines,1,'SKU stays on one line');
  await page.locator('#incomingLedgerQuery').fill('PO-1000');
  assert.equal(await page.locator('#incomingLedgerRows tr').count(),1);
  assert.match(await page.locator('#incomingLedgerRows').innerText(),/1.25/);
  await page.locator('#incomingLedgerQuery').fill('');
  await page.locator('#incomingLedgerFrom').fill('2026-12-25');
  assert.equal(await page.locator('#incomingLedgerRows tr').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
  await page.evaluate(()=>{window.ledgerFail=true;});
  await page.locator('#incomingLedgerRefresh').click();
  await page.getByText('โหลดสมุดบันทึกไม่ได้: fixture failure',{exact:true}).waitFor();
  assert.equal(await page.locator('#incomingLedgerRows tr').count(),0,'failed loads never show partial results');
  await page.evaluate(()=>window.dispatchEvent(new Event('wms:account-changed')));
  assert.equal(await page.locator('#incomingLedgerRows tr').count(),0);
  await page.evaluate(()=>{
   document.getElementById('incomingList').innerHTML='<button data-dispatch-tag="tag-qa">บันทึกจ่ายแล้ว</button>';
   window.dispatchCalls=[];
   supabaseClient={from:table=>{const q={select(){return q;},eq(){return q;},single:async()=>({data:{id:'tag-qa',quantity:100,issued_quantity:20,status:'pending',receiving_no:'QA',product_code:'SKU',product_name:'Fixture',unit:'ชิ้น',received_on:'2026-01-01'}}),order:async()=>({data:[]})};return q;},rpc:async(name,args)=>name==='incoming_issue_candidates'?{data:[{key:'existing',date:'2026-01-02',zone:'A',slot:'A-01',department:'L5',reference:'OLD',available:8}]}:(dispatchCalls.push(args),{error:{message:'fixture retry'}})};
  });
  await page.evaluate(()=>document.querySelector('[data-dispatch-tag]').click());
  await page.locator('#dispatchForm').waitFor();
  await page.locator('#dispatchQuantity').fill('20');await page.locator('#dispatchDepartment').fill('L1');await page.locator('#dispatchReference').fill('DIRECT');
  await page.locator('#dispatchSave').click();await page.getByText('บันทึกไม่ได้: fixture retry',{exact:true}).waitFor();
  await page.locator('#dispatchSave').click();await page.getByText('บันทึกไม่ได้: fixture retry',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>dispatchCalls[0].p_request_id===dispatchCalls[1].p_request_id),true,'retries reuse the request id');
  await page.locator('#dispatchMode').selectOption('link');await page.locator('#dispatchLink').selectOption('existing');
  assert.equal(await page.locator('#dispatchDepartment').inputValue(),'L5');
  assert.equal(await page.locator('#dispatchReference').inputValue(),'OLD');
  await page.locator('#dispatchQuantity').fill('7');await page.locator('#dispatchSave').click();await page.getByText('บันทึกไม่ได้: fixture retry',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>dispatchCalls.at(-1).p_link_key),'existing');
  assert.equal(await page.evaluate(()=>Object.hasOwn(dispatchCalls.at(-1),'p_actor')),false,'server derives actor from Login');
  await page.evaluate(()=>window.dispatchEvent(new Event('wms:account-changed')));
  assert.equal(await page.locator('#incomingDispatchDialog').isVisible(),false);
  console.log('PASS incoming ledger fourth tab, complete pagination, PO/date filters, escaped text and failure/account reset '+width);
  await page.close();
 }}finally{await browser.close();}
})();
