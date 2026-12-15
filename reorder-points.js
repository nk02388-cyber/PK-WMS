(function (root) {
  'use strict';

  const excludedWarehouses = new Set(['800','900','401']);
  const codeKey = value => String(value ?? '').trim().toUpperCase();
  const unitKey = value => String(value ?? '').trim();
  const finiteQuantity = value => value != null && String(value).trim() !== '' && Number.isFinite(Number(value));

  function evaluate(points, stockItems) {
    const stock = new Map();
    for (const item of stockItems || []) {
      if (excludedWarehouses.has(String(item.wh ?? '').trim())) continue;
      const code = codeKey(item.code), unit = unitKey(item.unit);
      if (!code || !unit) continue;
      const key = JSON.stringify([code,unit]);
      if (!stock.has(key)) stock.set(key,{qty:0,known:true});
      const group = stock.get(key);
      if (!finiteQuantity(item.qty)) group.known = false;
      else group.qty += Number(item.qty);
    }
    return (points || []).map(point => {
      const code = codeKey(point.code), unit = unitKey(point.unit);
      const group = stock.get(JSON.stringify([code,unit]));
      const rop = Number(point.rop);
      const eligible = (point.pattern === 'สม่ำเสมอ' || point.pattern === 'เป็นช่วง') && Number(point.historyWeeks) >= 8;
      const known = !!group?.known;
      const available = known ? group.qty : null;
      const gap = known && Number.isFinite(rop) ? Math.max(0,rop - available) : null;
      const status = !known ? 'unmatched' : !(Number.isFinite(rop) && rop > 0) ? 'unmatched'
        : available <= rop ? eligible ? 'alert' : 'review' : 'normal';
      return {...point,code,unit,available,gap,eligible,status};
    });
  }

  const counts = rows => rows.reduce((result,row) => (result[row.status]++,result),{alert:0,review:0,normal:0,unmatched:0});
  const searchRows = (rows, query, status) => {
    const terms = String(query ?? '').normalize('NFKC').trim().toLocaleLowerCase('th-TH').split(/\s+/).filter(Boolean);
    return (rows || []).filter(row => (!status || status === 'all' || row.status === status)
      && terms.every(term => `${row.code} ${row.name} ${row.supplier}`.normalize('NFKC').toLocaleLowerCase('th-TH').includes(term)));
  };

  const api = {evaluate,counts,searchRows};
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.PKReorder = api;

  const panel = document.getElementById('pane-reorder');
  if (!panel) return;
  const query = document.getElementById('reorderSearch');
  const filter = document.getElementById('reorderFilter');
  const summary = document.getElementById('reorderSummary');
  const body = document.getElementById('reorderRows');
  const countLabel = document.getElementById('reorderCount');
  const notice = document.getElementById('reorderNotice');
  const badge = document.getElementById('tabBadgeReorder');
  const escape = value => escapeHtml(String(value ?? ''));
  const numberFormat = new Intl.NumberFormat('th-TH',{maximumFractionDigits:2});
  const fmt = value => numberFormat.format(Number(value));
  let rows = [];
  let cachedItems, cachedRules, cachedTrusted, cachedRows, tableHtml='', searchTimer;
  function getRows() {
    const trusted = stockSnapshotState === 'latest';
    const items = trusted ? STOCK.items : null;
    const rules = root.PK_ROP_DATA || [];
    if (!cachedRows || cachedItems !== items || cachedRules !== rules || cachedTrusted !== trusted) {
      cachedRows = evaluate(rules,items || []);
      cachedItems=items;cachedRules=rules;cachedTrusted=trusted;
    }
    return cachedRows;
  }
  api.getRows=getRows;

  function render() {
    const dataReady = root.PKWmsLazyData?.isLoaded('reorderPoints') ?? true;
    const dataStatus = root.PKWmsLazyData?.status('reorderPoints');
    if (!dataReady) {
      const loading = dataStatus !== 'error';
      badge.textContent = loading ? 'กำลังโหลด' : 'โหลดไม่สำเร็จ';
      notice.textContent = loading ? 'กำลังโหลดรายการจุดสั่งซื้อเมื่อเปิดเมนูนี้' : 'โหลดรายการจุดสั่งซื้อไม่สำเร็จ · ลองเปิดเมนูอีกครั้ง';
      summary.innerHTML = `<div><strong>—</strong><span>ถึงจุดสั่งซื้อ</span></div><div><strong>—</strong><span>ควรทบทวนเกณฑ์</span></div><div><strong>—</strong><span>จับคู่สต็อกไม่ได้</span></div><div><strong>—</strong><span>รหัสในไฟล์</span></div>`;
      if (!panel.hidden) {
        countLabel.textContent = loading ? 'กำลังโหลดรายการจุดสั่งซื้อ…' : 'โหลดรายการไม่สำเร็จ · เลือกเมนูอื่นแล้วลองใหม่';
        const nextHtml = `<tr><td colspan="7" class="reorder-empty">${loading ? 'กำลังโหลดข้อมูลจุดสั่งซื้อ…' : 'โหลดข้อมูลไม่สำเร็จ · ลองเปิดเมนูจุดสั่งซื้ออีกครั้ง'}</td></tr>`;
        if (nextHtml !== tableHtml) { body.innerHTML = nextHtml; tableHtml = nextHtml; }
      }
      return;
    }
    const trusted = stockSnapshotState === 'latest';
    rows = getRows();
    const totals = counts(rows);
    badge.textContent = trusted ? `${fmt(totals.alert)} ถึงจุด` : 'รอสต็อก';
    notice.textContent = trusted
      ? `เทียบสต็อกล่าสุด ${WmsDates.date(STOCK.report_date)} · จุดสั่งซื้อจากไฟล์วิเคราะห์ถึง 24/09/2026 · ยังไม่รวมใบสั่งซื้อค้างรับ`
      : 'กำลังรอสต็อกล่าสุดจากระบบ จะแสดงผลเปรียบเทียบเมื่อโหลดสำเร็จ';
    summary.innerHTML = `<div><strong>${trusted ? fmt(totals.alert) : '—'}</strong><span>ถึงจุดสั่งซื้อ</span></div><div><strong>${trusted ? fmt(totals.review) : '—'}</strong><span>ควรทบทวนเกณฑ์</span></div><div><strong>${trusted ? fmt(totals.unmatched) : '—'}</strong><span>จับคู่สต็อกไม่ได้</span></div><div><strong>${fmt(rows.length)}</strong><span>รหัสในไฟล์</span></div>`;
    // Keep summary/badge fresh without rebuilding an invisible 200-row table.
    if (panel.hidden) return;
    root.PKReorderUsage?.refresh();
    const matching = searchRows(rows,query.value,filter.value);
    countLabel.textContent = `แสดง ${fmt(matching.length)} จาก ${fmt(rows.length)} รหัส`;
    const nextHtml = matching.length ? matching.slice(0,200).map(row => {
      const label = trusted ? {alert:'ถึงจุดสั่งซื้อ',review:'ทบทวนเกณฑ์',normal:'ปกติ',unmatched:'จับคู่ไม่ได้'}[row.status] : 'รอสต็อกล่าสุด';
      return `<tr><td><button type="button" class="reorder-code" data-code="${escape(row.code)}">${escape(row.code)}</button><small>${escape(row.name)}</small><button type="button" class="reorder-usage-open" data-usage-code="${escape(row.code)}" data-usage-unit="${escape(row.unit)}" aria-label="วิเคราะห์การใช้ ${escape(row.code)}">วิเคราะห์การใช้</button></td><td>${escape(row.supplier || '—')}</td><td class="num">${row.available == null ? '—' : fmt(row.available)}</td><td class="num">${fmt(row.rop)}</td><td class="num">${row.gap == null ? '—' : fmt(row.gap)}</td><td>${escape(row.unit)}</td><td><span class="reorder-status" data-status="${row.status}">${label}</span><small>${escape(row.pattern)}${row.historyWeeks != null ? ` · ${fmt(row.historyWeeks)} สัปดาห์` : ''}</small></td></tr>`;
    }).join('') : '<tr><td colspan="7" class="reorder-empty">ไม่พบรายการตามเงื่อนไข</td></tr>';
    if(nextHtml!==tableHtml){body.innerHTML=nextHtml;tableHtml=nextHtml;}
    if (matching.length > 200) countLabel.textContent += ' · ตารางแสดง 200 รายการแรก โปรดค้นหาเพื่อเจาะจง';
  }

  query.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(render,120);});
  filter.addEventListener('change',()=>{clearTimeout(searchTimer);render();});
  new MutationObserver(()=>{if(!panel.hidden){clearTimeout(searchTimer);render();}}).observe(panel,{attributes:true,attributeFilter:['hidden']});
  body.addEventListener('click',event => {
    const usage = event.target.closest('[data-usage-code]');
    if (usage) { root.PKReorderUsage?.open(usage.dataset.usageCode,usage.dataset.usageUnit); return; }
    const code = event.target.closest('[data-code]')?.dataset.code;
    if (!code) return;
    document.getElementById('tab-product-history')?.click();
    root.PKProductHistory?.open(code);
  });
  api.refresh = () => {cachedRows=null;render();root.PKReorderUsage?.refresh();};
  api.open = code => { document.getElementById('tab-reorder')?.click(); query.value=code || ''; filter.value='all'; render(); };
  render();
})(typeof window !== 'undefined' ? window : globalThis);
