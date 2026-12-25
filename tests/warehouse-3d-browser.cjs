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
      if (width === 1440) {
        const tvGlow = page.locator('#warehouse3dTvGlow');
        const monitorGlow = page.locator('#warehouse3dMonitorGlow');
        assert.equal(await tvGlow.isVisible(), true, 'TV screen is visible in the building passage');
        assert.equal(await monitorGlow.isVisible(), true, 'Computer monitor is visible beside the TV');
        assert.equal(await tvGlow.evaluate(element => getComputedStyle(element).animationName), 'none',
          'Reduced motion stops the screen animation');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.waitForFunction(() =>
          getComputedStyle(document.getElementById('warehouse3dTvGlow')).animationName !== 'none');
        assert.notEqual(await tvGlow.evaluate(element => getComputedStyle(element).animationName), 'none',
          'Screen animation runs when motion is allowed');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        for (let i = 0; i < 3; i++) await pane.getByRole('button', { name: 'ซูมเข้า' }).click();
        await pane.screenshot({ path: path.join(outDir, `workstation-${width}.png`), style: screenshotStyle });
        await pane.getByRole('button', { name: 'รีเซ็ต' }).click();
        assert.equal(await image(), overview, 'Reset restores the overview after zooming to the workstation');
      }
      await pane.getByRole('button', { name: 'หมุนขวา' }).click();
      assert.ok(await image() !== overview, 'Rotation changes the rendered scene');
      await pane.getByRole('button', { name: 'รีเซ็ต' }).click();
      assert.ok(await image() === overview, 'Reset restores the initial camera');
      if (width === 1440) {
        await canvas.hover();
        await page.mouse.wheel(0, -240);
        const zoomed = await image();
        assert.notEqual(zoomed, overview, 'Wheel up zooms the 3D scene');
        await page.mouse.wheel(0, 240);
        assert.equal(await image(), overview, 'Wheel down reverses the zoom');
      } else if (engine === 'edge') {
        const session = await page.context().newCDPSession(page);
        const rect = await canvas.boundingBox();
        const x = Math.round(rect.x + rect.width / 2);
        const y = Math.round(rect.y + rect.height / 2);
        const touch = (type, distance) => session.send('Input.dispatchTouchEvent', {
          type, touchPoints: distance ? [{ x: x - distance, y, id: 1 }, { x: x + distance, y, id: 2 }] : [],
        });
        await touch('touchStart', 30);
        await touch('touchMove', 75);
        assert.notEqual(await image(), overview, 'Spreading two fingers zooms the 3D scene');
        await touch('touchMove', 30);
        await touch('touchEnd', 0);
        assert.equal(await image(), overview, 'Pinching restores the original zoom');
        assert.equal(await slot.inputValue(), '', 'Pinching does not select a pallet');
        await session.detach();
      }
      await pane.screenshot({ path: path.join(outDir, `overview-${width}.png`), style: screenshotStyle });
      if (width === 1440) {
        const labelsFor = async targetZone => {
          await page.evaluate(() => {
            window.__threeDLabels = [];
            const original = CanvasRenderingContext2D.prototype.fillText;
            CanvasRenderingContext2D.prototype.fillText = function (label, ...args) {
              window.__threeDLabels.push(String(label));
              return original.call(this, label, ...args);
            };
          });
          await zone.selectOption(targetZone);
          await image();
          return page.evaluate(() => window.__threeDLabels);
        };
        for (const targetZone of ['B', 'C-1']) {
          const drawn = await labelsFor(targetZone);
          await canvas.screenshot({ path: path.join(outDir, `labels-${targetZone}-${width}.png`) });
          const expected = await slot.locator('option').evaluateAll(options =>
            options.map(option => option.value).filter(Boolean));
          assert.deepEqual(new Set(drawn.filter(label => expected.includes(label))), new Set(expected),
            `Every pallet number in ${targetZone} is drawn`);
        }
      }
      await zone.selectOption('T-1');
      await page.waitForFunction(() => /^24 ตำแหน่ง/.test(document.getElementById('warehouse3dStatus').textContent));
      assert.deepEqual(await slot.locator('option').evaluateAll(options => options.map(option => option.value).filter(Boolean)),
        Array.from({ length: 24 }, (_, i) => `T1-${String(i + 1).padStart(2, '0')}`));
      await slot.selectOption('T1-24');
      await page.waitForFunction(() => /เลือก T1-24/.test(document.getElementById('warehouse3dStatus').textContent));
      await zone.selectOption('T');
      await page.waitForFunction(() => /^19 ตำแหน่ง/.test(document.getElementById('warehouse3dStatus').textContent));
      await image();
      await pane.screenshot({ path: path.join(outDir, `rack-T-${width}.png`), style: screenshotStyle });
      await page.evaluate(() => {
        SLOT_ITEMS.T = { 'T-01': [{ code: 'T-RACK', name: 'สินค้าในแร็ค', remainingQty: 5, unit: 'ชิ้น' }] };
        const age = slotAgeStatus;
        slotAgeStatus = (zoneCode, code) => zoneCode === 'T' && code === 'T-01' ? 'red' : age(zoneCode, code);
        renderOverviewSlotStatus();
      });
      await page.waitForFunction(() => /ใช้งาน 1/.test(document.getElementById('warehouse3dStatus').textContent));
      await image();
      await pane.screenshot({ path: path.join(outDir, `rack-T-occupied-${width}.png`), style: screenshotStyle });
      if (width === 1440) {
        await page.locator('#themeToggle').click();
        await image();
        await pane.screenshot({ path: path.join(outDir, `rack-T-other-theme-${width}.png`), style: screenshotStyle });
        await page.locator('#themeToggle').click();
        await image();
      }
      const rackPoint = await canvas.evaluate(element => {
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
        if (!pixels) throw new Error('Expected a visible occupied T rack bay');
        return { x: xTotal / pixels * element.clientWidth / width, y: yTotal / pixels * element.clientHeight / height };
      });
      if (width === 390) await canvas.tap({ position: rackPoint });
      else await canvas.click({ position: rackPoint });
      await page.waitForFunction(() => /เลือก T-01/.test(document.getElementById('warehouse3dStatus').textContent));
      assert.match(await pane.getByRole('region', { name: 'ตำแหน่ง T-01' }).innerText(), /T-RACK/);
      if (width === 1440) {
        await zone.selectOption('U');
        await image();
        await pane.screenshot({ path: path.join(outDir, `room-U-${width}.png`), style: screenshotStyle });
        await page.locator('#themeToggle').click();
        await image();
        await pane.screenshot({ path: path.join(outDir, `room-U-other-theme-${width}.png`), style: screenshotStyle });
        await page.locator('#themeToggle').click();
        await slot.selectOption('U-01');
        await page.waitForFunction(() => /เลือก U-01/.test(document.getElementById('warehouse3dStatus').textContent));
        assert.equal(await pane.locator('#floorplanSlotEdit').isVisible(), true,
          'The U room retains the shared pallet editor');
      } else {
        await zone.selectOption('U');
        await image();
        await pane.screenshot({ path: path.join(outDir, `room-U-${width}.png`), style: screenshotStyle });
      }
      await zone.selectOption('U-1');
      await page.waitForFunction(() => /^15 ตำแหน่ง/.test(document.getElementById('warehouse3dStatus').textContent));
      assert.deepEqual(await slot.locator('option').evaluateAll(options => options.map(option => option.value).filter(Boolean)),
        Array.from({ length: 15 }, (_, i) => `U1-${String(i + 1).padStart(2, '0')}`));
      await page.evaluate(() => {
        SLOT_ITEMS['U-1'] = { 'U1-12': [
          { code: 'SKU-01', name: 'ขวดบรรจุภัณฑ์สำหรับทดสอบชื่อสินค้าที่ยาวบนหน้าจอมือถือ <ตัวอย่าง>', lotNo: 'LOT-A', qty: 2000, remainingQty: 1234.5, unit: 'ชิ้น' },
          { code: 'SKU-01', lotNo: 'LOT-B', remainingQty: 0, unit: 'ชิ้น' },
          { code: 'SKU-02' },
        ] };
        const age = slotAgeStatus;
        slotAgeStatus = (zoneCode, code) => (zoneCode === 'U-1' && code === 'U1-12') ? 'red' : age(zoneCode, code);
        renderOverviewSlotStatus();
      });
      await page.waitForFunction(() => /ใช้งาน 1/.test(document.getElementById('warehouse3dStatus').textContent));
      if (width === 1440) {
        const setCategory = async category => {
          await page.evaluate(value => {
            STOCK.items = [{ code: 'SKU-01', cat: value }, { code: 'SKU-02', cat: value }];
            renderOverviewSlotStatus();
          }, category);
          return image();
        };
        const bottleScene = await setCategory('ขวด');
        const cartonScene = await setCategory('กล่องลูกฟูก');
        assert.equal(bottleScene, cartonScene, 'Packaging category icons are absent from pallet tops');
        await setCategory('ขวด');
        await pane.screenshot({ path: path.join(outDir, `pallet-without-icon-${width}.png`), style: screenshotStyle });
      }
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
      const details = pane.getByRole('region', { name: 'ตำแหน่ง U1-12' });
      assert.deepEqual(await details.locator('dd').allTextContents(),
        ['SKU-01', 'ขวดบรรจุภัณฑ์สำหรับทดสอบชื่อสินค้าที่ยาวบนหน้าจอมือถือ <ตัวอย่าง>', 'LOT-A', '1,234.5', 'ชิ้น', 'SKU-01', 'ไม่ระบุ', 'LOT-B', '0', 'ชิ้น', 'SKU-02', 'ไม่ระบุ', 'ไม่ระบุ', 'ไม่ทราบ', 'ไม่ระบุ']);
      const editor = pane.locator('#floorplanSlotEdit');
      await editor.waitFor({ state: 'visible' });
      assert.equal(await page.locator('#floorplanZoomModal').isVisible(), false);
      assert.match(await editor.innerText(), /STOCK CARD/);
      assert.match(await editor.innerText(), /SKU-01/);
      await page.evaluate(() => { supabaseClient = {}; }); // Local fixture only; no persistence requests.
      await editor.locator('.fse-item-withdraw-btn').first().click();
      await editor.locator('.fse-withdraw-form').waitFor({ state: 'visible' });
      assert.equal(await pane.isVisible(), true, 'Operations remain in 3D');
      await editor.locator('#fseMoveToggle').click();
      await editor.locator('#fseMoveForm').waitFor({ state: 'visible' });
      await editor.locator('#fseMoveCancel').click();
      await editor.locator('#fseCloseBtn').click();
      await slot.selectOption('U1-01');
      await slot.selectOption('U1-12');
      await editor.waitFor({ state: 'visible' });
      await page.evaluate(() => {
        SLOT_ITEMS['U-1']['U1-12'][0].remainingQty = 999.75;
        renderOverviewSlotStatus();
      });
      await details.getByText('999.75', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false);
      await pane.screenshot({ path: path.join(outDir, `rack-details-${width}.png`), style: screenshotStyle });
      await slot.selectOption('');
      await editor.waitFor({ state: 'hidden' });
      await slot.selectOption('U1-01');
      await pane.getByRole('region', { name: 'ตำแหน่ง U1-01' }).getByText('ไม่มีรายการสินค้าที่ตำแหน่งนี้').waitFor();
      await slot.selectOption('U1-12');
      await pane.getByRole('button', { name: 'เปิดตำแหน่งในผัง 2D' }).click();
      assert.equal(await page.locator('#warehouse3dEditor #floorplanSlotEdit').count(), 0);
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
