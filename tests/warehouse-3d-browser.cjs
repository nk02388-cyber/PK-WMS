const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require('C:/Users/ADMIN/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');

const root = path.resolve(__dirname, '..');
const engine = process.env.PK_COPY_BROWSER || 'edge';
const outDir = path.join(root, 'work/warehouse-3d', engine);
const screenshotStyle = '#notificationToastStack { visibility: hidden; }';
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };

async function serveFixture(route) {
  const url = new URL(route.request().url());
  if (url.origin !== 'http://localhost') return route.abort();
  const file = path.resolve(root, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
  const relative = path.relative(root, file);
  if (relative.startsWith('..') || path.isAbsolute(relative) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return route.abort();
  }
  let body = fs.readFileSync(file);
  if (relative === 'index.html') {
    body = body.toString().replace(/const (SUPABASE_URL|STOCK_SUPABASE_URL) = '[^']*';/g, "const $1 = '';")
      .replace(/<script src="account-status.js[^>]*><\/script>/, `<script>
        document.body.classList.remove('auth-pending','department-choosing');
        document.body.classList.add('auth-ready');
        window.getWmsCanAccess = () => true;
        window.getWmsIsAdmin = () => true;
        document.getElementById('tab-warehouse-3d').hidden = false;
      </script>`);
  }
  return route.fulfill({ body, contentType: types[path.extname(file)] || 'application/octet-stream' });
}

(async () => {
  const browser = await (engine === 'webkit' ? webkit.launch({ headless: true }) :
    chromium.launch({ headless: true, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' }));
  fs.mkdirSync(outDir, { recursive: true });
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 950 }, hasTouch: width === 390, reducedMotion: 'reduce' });
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', serveFixture);
      await page.goto('http://localhost/');
      const tab = page.getByRole('tab', { name: 'คลังสินค้า 3D' });
      const pane = page.locator('#pane-warehouse-3d');
      const canvas = page.locator('#warehouse3dCanvas');
      const status = page.locator('#warehouse3dStatus');
      const zone = pane.getByLabel('โซน', { exact: true });
      const slot = pane.getByLabel('ตำแหน่ง', { exact: true });
      const image = () => canvas.evaluate(element => new Promise(resolve => requestAnimationFrame(() =>
        requestAnimationFrame(() => resolve(element.toDataURL())))));

      if (width < 1024) await page.locator('#sidebarToggle').click();
      await tab.click();
      await page.waitForFunction(() => /ยังไม่พร้อม/.test(document.getElementById('warehouse3dStatus').textContent));
      await page.evaluate(() => {
        palletDataReady = true;
        renderOverviewSlotStatus();
      });
      await page.waitForFunction(() => /ใช้งาน/.test(document.getElementById('warehouse3dStatus').textContent));
      const overview = await image();
      await pane.getByRole('button', { name: 'หมุนขวา' }).click();
      assert.ok(await image() !== overview, 'Rotation changes the rendered scene');
      await pane.getByRole('button', { name: 'รีเซ็ต' }).click();
      assert.ok(await image() === overview, 'Reset restores the initial camera');
      await pane.screenshot({ path: path.join(outDir, `overview-${width}.png`), style: screenshotStyle });
      await zone.selectOption('U-1');
      await page.waitForFunction(() => /^12 ตำแหน่ง/.test(document.getElementById('warehouse3dStatus').textContent));
      assert.deepEqual(await slot.locator('option').evaluateAll(options => options.map(option => option.value).filter(Boolean)),
        Array.from({ length: 12 }, (_, i) => `U1-${String(i + 1).padStart(2, '0')}`));
      await page.evaluate(() => {
        const occupied = isOccupied;
        const age = slotAgeStatus;
        isOccupied = (zoneCode, code) => (zoneCode === 'U-1' && code === 'U1-12') || occupied(zoneCode, code);
        slotAgeStatus = (zoneCode, code) => (zoneCode === 'U-1' && code === 'U1-12') ? 'red' : age(zoneCode, code);
        renderOverviewSlotStatus();
      });
      await page.waitForFunction(() => /ใช้งาน 1/.test(document.getElementById('warehouse3dStatus').textContent));
      const point = await canvas.evaluate(element => {
        const { width, height } = element;
        const { data } = element.getContext('2d').getImageData(0, 0, width, height);
        let xTotal = 0, yTotal = 0, pixels = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] !== 219 || data[i + 1] !== 100 || data[i + 2] !== 98) continue;
          const pixel = i / 4;
          xTotal += pixel % width;
          yTotal += Math.floor(pixel / width);
          pixels++;
        }
        if (!pixels) throw new Error('Expected visible red pallet face');
        return { x: xTotal / pixels * element.clientWidth / width, y: yTotal / pixels * element.clientHeight / height };
      });
      if (width === 390) await canvas.tap({ position: point });
      else await canvas.click({ position: point });
      await page.waitForFunction(() => /เลือก U1-12/.test(document.getElementById('warehouse3dStatus').textContent));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false);
      await pane.screenshot({ path: path.join(outDir, `u1-${width}.png`), style: screenshotStyle });
      await pane.getByRole('button', { name: 'เปิดรายละเอียดตำแหน่ง' }).click();
      assert.match(await page.locator('#floorplanZoomTitle').innerText(), /U-1/);
      assert.equal(await page.evaluate(() => editingSlot.slot), 'U1-12');
      await page.getByRole('button', { name: 'ดูโซนนี้ในคลัง 3D' }).click();
      assert.equal(await zone.inputValue(), 'U-1');
      assert.equal(await slot.inputValue(), 'U1-12');
      assert.deepEqual(errors, []);
      console.log(`PASS ${engine} ${width}px: camera, U-1 slots, shared occupancy and round-trip navigation`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
