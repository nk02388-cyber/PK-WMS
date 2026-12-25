const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, webkit } = require('C:/Users/ADMIN/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '..');

(async () => {
  const browser = await (process.env.PK_FIFO_BROWSER === 'webkit'
    ? webkit.launch({ headless: true })
    : chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' }));
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname !== 'localhost') return route.abort();
        const file = path.join(root, url.pathname === '/' ? 'index.html' : url.pathname);
        if (!fs.existsSync(file)) return route.abort();
        let body = fs.readFileSync(file);
        if (file.endsWith('index.html')) body = body.toString()
          .replace(/const (SUPABASE_URL|STOCK_SUPABASE_URL) = '[^']*';/g, "const $1 = '';")
          .replace(/<script src="account-status.js[^>]*><\/script>/,
            `<script>document.body.classList.remove('auth-pending','department-choosing');document.body.classList.add('auth-ready');window.getWmsIsAdmin=()=>true;window.getWmsCanAccess=()=>true;supabaseClient={rpc:async()=>({data:[]})};</script>`);
        route.fulfill({ body, contentType: file.endsWith('.html') ? 'text/html'
          : file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'image/jpeg' });
      });
      await page.goto('http://localhost/');
      await page.evaluate(() => {
        palletDataReady = true;
        for (const zone of Object.keys(SLOT_ITEMS)) delete SLOT_ITEMS[zone];
        SLOT_ITEMS.H = { 'H-19': [
          { code: 'QA-DUP', name: 'สินค้าทดสอบ', lotNo: 'NEW', receiveDate: '2026-12-10', qty: 16800, remainingQty: 16800, unit: 'ใบ' },
          { code: 'QA-DUP', name: 'สินค้าทดสอบ', lotNo: 'OLD', receiveDate: '2026-11-18', qty: 16800, remainingQty: 1067, unit: 'ใบ' },
        ] };
        rebuildItemToSlots();
        activateTab(document.getElementById('tab-floorplan'));
      });
      await page.locator('#floorplanSearchInput').fill('QA-DUP');
      await page.locator('#floorplanSearchBtn').click();
      const results = page.locator('#floorplanSearchMsg .fs-jump');
      assert.equal(await results.count(), 2);
      assert.deepEqual(await results.evaluateAll(rows => rows.map(row => row.dataset.itemIndex)), ['1', '0']);
      await results.first().click();
      await page.waitForFunction(() => document.querySelector('#fseItemsList .search-target')?.dataset.itemIndex === '1');
      const older = await page.evaluate(() => {
        const panel = document.getElementById('floorplanSlotEdit');
        const row = panel.querySelector('.search-target');
        return { scrollTop: panel.scrollTop, lot: row.querySelector('.fse-item-lotno').textContent,
          rowTop: row.getBoundingClientRect().top, headerBottom: panel.querySelector('.fse-head').getBoundingClientRect().bottom };
      });
      assert.equal(older.lot, 'OLD');
      assert.ok(older.scrollTop > 0, 'selected later row should scroll into view');
      assert.ok(older.rowTop >= older.headerBottom - 2 && older.rowTop < older.headerBottom + 35,
        'selected row should sit just below the sticky panel header');
      await page.locator('#fseCloseBtn').click();
      await page.locator('#floorplanZoomClose').click();
      await results.last().click();
      await page.waitForFunction(() => document.querySelector('#fseItemsList .search-target')?.dataset.itemIndex === '0');
      assert.equal(await page.locator('#fseItemsList .search-target .fse-item-lotno').textContent(), 'NEW');
      const newest = await page.locator('#floorplanSlotEdit').evaluate(panel => ({
        rowTop: panel.querySelector('.search-target').getBoundingClientRect().top,
        headerBottom: panel.querySelector('.fse-head').getBoundingClientRect().bottom,
      }));
      assert.ok(newest.rowTop >= newest.headerBottom - 2 && newest.rowTop < newest.headerBottom + 40);
      assert.deepEqual(errors.filter(error => !error.includes('supabase')), []);
      console.log(`PASS floorplan FIFO result scroll ${width}`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
