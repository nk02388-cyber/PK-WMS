const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('C:/Users/ADMIN/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),requests=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.hostname!=='localhost')return route.abort();
   const name=path.basename(url.pathname);
   if(['supplier-options-data.js','latest-suppliers.js','reorder-points-data.js','motion-14.1.1.js'].includes(name))requests.push(name);
   const file=path.join(root,url.pathname==='/'?'index.html':url.pathname);
   if(!fs.existsSync(file))return route.abort();let body=fs.readFileSync(file);
   if(file.endsWith('index.html'))body=body.toString()
    .replace(/const (SUPABASE_URL|STOCK_SUPABASE_URL) = '[^']*';/g,"const $1 = '';")
    .replace(/<script src="account-status.js[^>]*><\/script>/,`<script>document.body.classList.remove('auth-pending','department-choosing');document.body.classList.add('auth-ready');window.getWmsIsAdmin=()=>true;window.getWmsCanAccess=()=>true;window.getWmsActorName=()=> 'QA';supabaseClient={rpc:async()=>({data:[]})};</script>`);
   route.fulfill({body,contentType:file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':file.endsWith('.png')?'image/png':'application/octet-stream'});
  });
  await page.goto('http://localhost/');
  await page.waitForFunction(()=>document.body.classList.contains('auth-ready'));
  assert.deepEqual(requests,[],'large snapshot files and Motion must not load on initial page view');
  assert.deepEqual(await page.evaluate(()=>({rop:window.PK_ROP_DATA.length,latest:Object.keys(window.PK_LATEST_SUPPLIERS).length,suppliers:Object.keys(window.PK_SUPPLIER_OPTIONS).length})),{rop:0,latest:0,suppliers:0});
  await page.locator('#tab-incoming').click();
  await page.waitForFunction(()=>PKWmsLazyData.isLoaded('supplierOptions'));
  assert.equal(await page.evaluate(()=>Object.keys(window.PK_SUPPLIER_OPTIONS).length),560);
  assert.equal(requests.filter(name=>name==='supplier-options-data.js').length,1);
  await page.locator('#tab-product-history').click();
  await page.waitForFunction(()=>PKWmsLazyData.isLoaded('latestSuppliers'));
  assert.ok(await page.evaluate(()=>Object.keys(window.PK_LATEST_SUPPLIERS).length>0));
  assert.equal(requests.filter(name=>name==='latest-suppliers.js').length,1);
  await page.locator('#tab-reorder').click();
  await page.waitForFunction(()=>PKWmsLazyData.isLoaded('reorderPoints'));
  assert.equal(await page.evaluate(()=>window.PK_ROP_DATA.length),978);
  assert.equal(requests.filter(name=>name==='reorder-points-data.js').length,1);
  await page.locator('#tab-stock').click();await page.locator('#tab-reorder').click();
  assert.equal(requests.filter(name=>name==='reorder-points-data.js').length,1,'reopening the menu must reuse its loaded data');
  assert.ok(!requests.includes('motion-14.1.1.js'),'Motion vendor is no longer requested');
  assert.deepEqual(errors.filter(error=>!error.includes('supabase')),[]);
  console.log('PASS lazy data: no initial snapshots, per-menu one-time loads, and no Motion vendor');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
