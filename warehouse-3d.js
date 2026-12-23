(() => {
  const byId = id => document.getElementById(id);
  const pane = byId('pane-warehouse-3d');
  const canvas = byId('warehouse3dCanvas');
  const context = canvas.getContext('2d');
  const tvGlow = byId('warehouse3dTvGlow');
  const monitorGlow = byId('warehouse3dMonitorGlow');
  const zonePicker = byId('warehouse3dZone');
  const slotPicker = byId('warehouse3dSlot');
  const openButton = byId('warehouse3dOpen');
  const status = byId('warehouse3dStatus');
  const details = byId('warehouse3dDetails');
  const detailsTitle = byId('warehouse3dDetailsTitle');
  const detailsItems = byId('warehouse3dItems');
  const editorHome = document.createComment('Shared pallet editor home');
  slotEditPanel.before(editorHome);
  const editorHost = document.createElement('div');
  editorHost.id = 'warehouse3dEditor';
  pane.querySelector('.warehouse-3d-scene').after(editorHost);

  function mountEditor(in3D) {
    if (in3D) editorHost.append(slotEditPanel);
    else editorHome.after(slotEditPanel);
  }

  const formatQuantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 20 });
  let categorySource = null;
  let categoryByCode = new Map();

  function stockCategoryFor(code) {
    if (categorySource !== STOCK?.items) {
      categorySource = STOCK?.items;
      categoryByCode = new Map((categorySource || []).filter(item => item.code && item.cat)
        .map(item => [String(item.code).trim().toUpperCase(), String(item.cat)]));
    }
    return categoryByCode.get(code);
  }

  function packageTypeFor(item) {
    const category = String(item.cat || item.category ||
      stockCategoryFor(String(item.code || '').trim().toUpperCase()) || '').toLowerCase();
    const name = String(item.name || '').trim().toLowerCase();
    const value = category || name;
    if (/ฟิล์ม|shrink|pvc|pof|ม้วน|เทป/.test(value)) return 'roll';
    if (/สติกเกอร์|ฉลาก|label|ป้าย|แผ่นพับ/.test(value)) return 'label';
    if (/ฝา|ปั๊ม|หัวสเปรย์|cap|pump/.test(value)) return 'cap';
    if (/หลอด|tube/.test(value)) return 'tube';
    if (/ถุง|ซอง|pouch|bag/.test(value)) return 'pouch';
    if (/กระปุก|jar/.test(value)) return 'jar';
    if (/ขวด|แกลลอน|bottle/.test(value)) return 'bottle';
    if (/ถาด|tray/.test(value)) return 'tray';
    return 'carton';
  }

  function slotPackageType(zone, code) {
    const items = slotItemsFor(zone, code).filter(item => {
      const quantity = getRemainingQty(item);
      return quantity == null || Number(quantity) > 0;
    });
    const types = new Set(items.map(packageTypeFor));
    return types.size > 1 ? 'mixed' : types.values().next().value || 'carton';
  }

  function drawPackageIcon(type, x, y, radius) {
    context.save();
    context.translate(x, y);
    context.fillStyle = 'rgba(255,255,255,.94)';
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.fill();
    context.scale(radius / 9, radius / 9);
    context.strokeStyle = '#243443';
    context.lineWidth = 1.45;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    if (type === 'bottle') {
      context.moveTo(-2, -6); context.lineTo(2, -6); context.lineTo(2, -3);
      context.lineTo(4, -1); context.lineTo(4, 6); context.lineTo(-4, 6);
      context.lineTo(-4, -1); context.lineTo(-2, -3); context.closePath();
    } else if (type === 'cap') {
      context.ellipse(0, -3, 5, 2, 0, 0, Math.PI * 2);
      context.moveTo(-5, -3); context.lineTo(-5, 4); context.quadraticCurveTo(0, 7, 5, 4);
      context.lineTo(5, -3);
    } else if (type === 'roll') {
      context.ellipse(-1, 0, 5, 6, 0, 0, Math.PI * 2);
      context.moveTo(4, -6); context.lineTo(6, -5); context.lineTo(6, 5);
      context.lineTo(4, 6); context.moveTo(-1, -2); context.arc(-1, 0, 2, -Math.PI / 2, Math.PI * 1.5);
    } else if (type === 'pouch') {
      context.moveTo(-5, -6); context.lineTo(5, -6); context.lineTo(4, 6);
      context.lineTo(-4, 6); context.closePath();
      context.moveTo(-4, -3); context.lineTo(4, -3);
    } else if (type === 'tube') {
      context.moveTo(-5, -6); context.lineTo(5, -6); context.lineTo(3, 3);
      context.lineTo(-3, 3); context.closePath();
      context.moveTo(-3, 4); context.lineTo(3, 4); context.lineTo(3, 6);
      context.lineTo(-3, 6); context.closePath();
    } else if (type === 'label') {
      context.rect(-5, -6, 10, 12); context.moveTo(-2, -2); context.lineTo(3, -2);
      context.moveTo(-2, 1); context.lineTo(3, 1);
    } else if (type === 'jar') {
      context.rect(-5, -5, 10, 2); context.rect(-4, -3, 8, 9);
    } else if (type === 'tray') {
      context.moveTo(-6, -2); context.lineTo(6, -2); context.lineTo(4, 5);
      context.lineTo(-4, 5); context.closePath();
    } else if (type === 'mixed') {
      context.rect(-5, -5, 4, 4); context.rect(1, -5, 4, 4);
      context.rect(-5, 1, 4, 4); context.rect(1, 1, 4, 4);
    } else {
      context.rect(-5, -4, 10, 9); context.moveTo(-5, -4);
      context.lineTo(0, -6); context.lineTo(5, -4);
      context.moveTo(0, -6); context.lineTo(0, 5);
    }
    context.stroke();
    context.restore();
  }
  const rowScale = 1700 / 2200; // Height/width of floorplan-overview.jpg.
  const zones = Object.keys(ZONE_SLOTS).filter(zone => ZONE_SLOTS[zone].length)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const positions = zones.flatMap(zone => ZONE_SLOTS[zone].map(slot => ({
    zone,
    code: slot.code,
    x: slot.leftPct,
    y: slot.topPct * rowScale,
    halfWidth: 0.32 * palletRowScale(zone),
    halfDepth: palletSlotHeight(zone, slot.code) * rowScale / 2,
  })));
  const zonePositions = new Map(zones.map(zone => [zone, positions.filter(position => position.zone === zone)]));

  let angle, zoom, panX, panY;
  const zoomLimits = { min: 0.6, max: 5 };
  let frame = 0;
  let hitFaces = [];
  let previousDetails = '';
  zones.forEach(zone => zonePicker.add(new Option(zone, zone)));

  function refresh() {
    if (!pane.hidden && !frame) frame = requestAnimationFrame(draw);
  }

  function resetCamera() {
    gestures.clear();
    angle = Math.PI / 6;
    zoom = 1;
    panX = 0;
    panY = 0;
    refresh();
  }

  function chooseZone(zone, code = '') {
    if (editorHost.contains(slotEditPanel)) closeSlotEdit();
    previousDetails = '';
    zonePicker.value = zone;
    slotPicker.replaceChildren(new Option(zone ? 'เลือกตำแหน่ง' : 'เลือกโซนก่อน', ''));
    for (const position of zonePositions.get(zone) || []) {
      slotPicker.add(new Option(position.code, position.code));
    }
    slotPicker.disabled = !zone;
    slotPicker.value = code;
    openButton.disabled = !slotPicker.value;
    resetCamera();
  }

  function boundsFor(rows, padding) {
    const minX = Math.min(...rows.map(row => row.x - row.halfWidth)) - padding;
    const maxX = Math.max(...rows.map(row => row.x + row.halfWidth)) + padding;
    const minY = Math.min(...rows.map(row => row.y - row.halfDepth)) - padding;
    const maxY = Math.max(...rows.map(row => row.y + row.halfDepth)) + padding;
    return { minX, maxX, minY, maxY };
  }

  function polygon(points, fill, stroke, width = 1) {
    context.beginPath();
    points.forEach(([x, y], i) => i ? context.lineTo(x, y) : context.moveTo(x, y));
    context.closePath();
    if (fill) {
      context.fillStyle = fill;
      context.fill();
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = width;
      context.stroke();
    }
  }

  function shade(hex, factor) {
    const channels = hex.slice(1).match(/../g).map(channel => Math.round(parseInt(channel, 16) * factor));
    return `rgb(${channels.join(',')})`;
  }

  function renderDetails(zone, code, ready) {
    details.hidden = !code;
    if (!code || !ready || !window.getWmsCanAccess?.('floorplan')) {
      if (editorHost.contains(slotEditPanel)) closeSlotEdit();
      previousDetails = '';
      if (!code) return;
    }
    const items = ready ? slotItemsFor(zone, code).map(item => [
      String(item.code || '').trim() || 'ไม่ระบุ',
      String(item.name || '').trim() || 'ไม่ระบุ',
      String(item.lotNo || '').trim() || 'ไม่ระบุ',
      movementNumber(getRemainingQty(item)),
      String(item.unit || '').trim() || 'ไม่ระบุ',
    ]) : [];
    const key = JSON.stringify([zone, code, ready, items]);
    if (key === previousDetails) return;
    previousDetails = key;
    if (ready && window.getWmsCanAccess?.('floorplan') && !palletWriteBusy) {
      mountEditor(true);
      if (editingSlot?.zone !== zone || editingSlot?.slot !== code) openSlotEdit(zone, code);
      else renderSlotEdit();
    }
    detailsTitle.textContent = `ตำแหน่ง ${code}`;
    if (!items.length) {
      const message = document.createElement('p');
      message.textContent = ready ? 'ไม่มีรายการสินค้าที่ตำแหน่งนี้' : 'ยังไม่พร้อมแสดงข้อมูลสินค้า';
      detailsItems.replaceChildren(message);
      return;
    }
    const fieldNames = ['รหัสสินค้า', 'ชื่อสินค้า', 'Lot', 'คงเหลือ', 'หน่วยนับ'];
    const cards = items.map(([product, name, lot, quantity, unit]) => {
      const card = document.createElement('div');
      card.className = 'warehouse-3d-item';
      const fields = document.createElement('dl');
      const values = [product, name, lot, quantity == null ? 'ไม่ทราบ' : formatQuantity.format(quantity), unit];
      for (const [i, field] of fieldNames.entries()) {
        const label = document.createElement('dt');
        const value = document.createElement('dd');
        label.textContent = field;
        value.textContent = values[i];
        if (field === 'ชื่อสินค้า') {
          label.className = 'warehouse-3d-item-name';
          value.className = 'warehouse-3d-item-name';
        }
        fields.append(label, value);
      }
      card.append(fields);
      return card;
    });
    detailsItems.replaceChildren(...cards);
  }

  function draw() {
    frame = 0;
    if (pane.hidden) return;
    const selectedZone = zonePicker.value;
    const selectedSlot = slotPicker.value;
    const ready = palletDataReady;
    renderDetails(selectedZone, selectedSlot, ready);
    if (!context) {
      status.textContent = 'เบราว์เซอร์เปิดภาพ 3D ไม่ได้ · เลือกตำแหน่งจากรายการด้านล่าง';
      return;
    }
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const pixels = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * pixels), pixelHeight = Math.round(height * pixels);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(pixels, 0, 0, pixels, 0, 0);
    context.clearRect(0, 0, width, height);

    const rows = zonePositions.get(selectedZone) || positions;
    const styles = getComputedStyle(canvas);
    const base = styles.getPropertyValue('--warehouse-ground').trim();
    const grid = styles.getPropertyValue('--warehouse-grid').trim();
    const palette = Object.fromEntries(['empty', 'unknown', 'green', 'yellow', 'red', 'wood',
      'divider-floor', 'divider-rail', 'divider-post', 'passage']
      .map(key => [key, styles.getPropertyValue('--warehouse-' + key).trim()]));
    const { minX, maxX, minY, maxY } = boundsFor(rows, selectedZone ? 1.2 : 2);
    const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
    const corners = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const depth = (x, y) => (x - centerX) * sin + (y - centerY) * cos;
    const projectX = (x, y) => (x - centerX) * cos - (y - centerY) * sin;
    const tilt = 0.58, elevation = 0.82;
    const extentX = Math.max(...corners.map(([x, y]) => Math.abs(projectX(x, y))));
    const extentY = Math.max(...corners.map(([x, y]) => Math.abs(depth(x, y) * tilt))) + 1;
    const scale = Math.min((width - 32) / (2 * extentX), (height - 32) / (2 * extentY), 108) * zoom;
    const project = (x, y, z = 0) => [
      width / 2 + panX + projectX(x, y) * scale,
      height / 2 + panY + (depth(x, y) * tilt - z * elevation) * scale,
    ];

    function box(x, y, halfWidth, halfDepth, baseZ, topZ, color, outline) {
      const footprint = [[x - halfWidth, y - halfDepth], [x + halfWidth, y - halfDepth],
        [x + halfWidth, y + halfDepth], [x - halfWidth, y + halfDepth]];
      const bottom = footprint.map(([cx, cy]) => project(cx, cy, baseZ));
      const top = footprint.map(([cx, cy]) => project(cx, cy, topZ));
      const faces = [];
      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        const [ax, ay] = footprint[i], [bx, by] = footprint[next];
        if (depth((ax + bx) / 2, (ay + by) / 2) <= depth(x, y)) continue;
        const face = [top[i], top[next], bottom[next], bottom[i]];
        polygon(face, shade(color, i % 2 ? 0.7 : 0.84));
        faces.push(face);
      }
      polygon(top, color, outline || shade(color, 0.74), outline ? 2.5 : 0.65);
      return [...faces, top];
    }

    function screen(x, y, halfWidth, bottomZ, topZ, glow) {
      const panel = [[x - halfWidth, topZ], [x + halfWidth, topZ],
        [x + halfWidth, bottomZ], [x - halfWidth, bottomZ]];
      polygon(panel.map(([px, z]) => project(px, y, z)), '#1a2c39', '#698a9a', 1.5);
      const inner = [[x - halfWidth * 0.85, topZ - 0.07],
        [x + halfWidth * 0.85, topZ - 0.07],
        [x + halfWidth * 0.85, bottomZ + 0.07],
        [x - halfWidth * 0.85, bottomZ + 0.07]]
        .map(([px, z]) => project(px, y + 0.02, z));
      polygon(inner, '#123d58');
      const xs = inner.map(point => point[0]), ys = inner.map(point => point[1]);
      const left = Math.min(...xs), top = Math.min(...ys);
      const glowWidth = Math.max(...xs) - left, glowHeight = Math.max(...ys) - top;
      glow.hidden = glowWidth < 2 || glowHeight < 2;
      if (!glow.hidden) {
        glow.style.left = `${left + canvas.clientLeft}px`;
        glow.style.top = `${top + canvas.clientTop}px`;
        glow.style.width = `${glowWidth}px`;
        glow.style.height = `${glowHeight}px`;
        glow.style.clipPath = `polygon(${inner.map(([px, py]) =>
          `${(px - left) / glowWidth * 100}% ${(py - top) / glowHeight * 100}%`).join(',')})`;
      }
    }

    polygon(corners.map(([x, y]) => project(x, y)), base, grid, 2);
    const gridStep = selectedZone ? 1 : 5;
    function line(from, to) {
      context.beginPath();
      context.moveTo(...from);
      context.lineTo(...to);
      context.strokeStyle = grid;
      context.lineWidth = 1;
      context.stroke();
    }
    for (let x = Math.ceil(minX / gridStep) * gridStep; x < maxX; x += gridStep) {
      line(project(x, minY), project(x, maxY));
    }
    for (let y = Math.ceil(minY / gridStep) * gridStep; y < maxY; y += gridStep) {
      line(project(minX, y), project(maxX, y));
    }

    if (!selectedZone) {
      // Aisles follow the open gaps between pallet rows in the floorplan.
      // Draw them below the pallets so stock and click targets stay unobstructed.
      const aisleBands = [
        ...[[33.25, 34.05], [36.95, 37.65], [40.35, 41.05],
          [44.1, 44.8], [47.3, 48]].map(([near, far]) =>
          [23.6, 50.6, near, far]),
        [50.2, 51, 33.25, 48],
        ...[[52.1, 52.9], [55.4, 56.1], [59.2, 59.9],
          [62.7, 63.4], [66.1, 66.8]].map(([near, far]) =>
          [67.5, 76.9, near, far]),
        [76.1, 77.15, 48.1, 68],
        ...[[32.7, 33.5], [36.5, 37.3], [39.8, 40.6],
          [43.6, 44.4], [47, 47.6], [49.3, 50], [52.35, 53.15],
          [55.5, 56.2], [59.3, 60.1], [62.75, 63.55],
          [66.15, 66.9]].map(([near, far]) =>
          [83.3, 92, near, far]),
        [81.95, 82.8, 32.7, 67],
        [78.3, 83.3, 33.1, 33.9],
      ];
      context.save();
      context.globalAlpha = 0.62;
      for (const [left, right, near, far] of aisleBands) {
        box((left + right) / 2, (near + far) * rowScale / 2,
          (right - left) / 2, (far - near) * rowScale / 2,
          0.018, 0.045, palette.passage);
      }
      context.restore();
      // The floorplan leaves a long gap between the old building (left) and
      // new building (right). Two cross-building walkways pass through its rails.
      const left = 60.8, right = 65.8;
      const near = 22 * rowScale, far = 70 * rowScale;
      const passages = [
        { start: 49.1, end: 78.4, near: 33.1 * rowScale, far: 34.9 * rowScale },
        { start: 58.9, end: 69.3, near: 46.2 * rowScale, far: 48 * rowScale },
      ];
      polygon([[left, near], [right, near], [right, far], [left, far]]
        .map(([x, y]) => project(x, y, 0.015)), palette['divider-floor'], palette['divider-rail'], 1.5);
      for (const passage of passages) {
        box((passage.start + passage.end) / 2, (passage.near + passage.far) / 2,
          (passage.end - passage.start) / 2, (passage.far - passage.near) / 2,
          0.02, 0.12, palette.passage);
      }
      const railSections = [
        [near, passages[0].near],
        [passages[0].far, passages[1].near],
        [passages[1].far, far],
      ];
      for (const edge of [left, right]) {
        for (const [start, end] of railSections) {
          box(edge, (start + end) / 2, 0.11, (end - start) / 2,
            0.02, 0.42, palette['divider-rail']);
          for (let y = start; y < end; y += 6 * rowScale) {
            box(edge, y, 0.17, 0.17, 0.02, 0.58, palette['divider-post']);
          }
          box(edge, end, 0.17, 0.17, 0.02, 0.58, palette['divider-post']);
        }
      }

      // Control station in the marked open bay beside the cross-building passage.
      const deskX = 66.85, deskY = 43.75 * rowScale;
      for (const dx of [-0.72, 0.72]) {
        for (const dy of [-0.85, 0.85]) {
          box(deskX + dx, deskY + dy * rowScale, 0.07, 0.07, 0.02, 0.55,
            palette['divider-post']);
        }
      }
      box(deskX, deskY, 0.9, 1.24 * rowScale, 0.55, 0.65, palette.wood);
      box(66.38, 44.17 * rowScale, 0.34, 0.14 * rowScale, 0.65, 0.68, '#a8bac2');
      box(66.36, 43.35 * rowScale, 0.055, 0.055, 0.65, 0.78,
        palette['divider-post']);
      screen(66.36, 43.3 * rowScale, 0.39, 0.79, 1.2, monitorGlow);
      box(66.88, 41.8 * rowScale, 0.07, 0.07, 0.02, 0.85,
        palette['divider-post']);
      box(66.88, 41.8 * rowScale, 0.55, 0.11, 0.02, 0.09,
        palette['divider-post']);
      screen(66.88, 41.8 * rowScale, 1, 0.84, 1.68, tvGlow);
    } else {
      tvGlow.hidden = true;
      monitorGlow.hidden = true;
    }

    let occupiedCount = 0;
    hitFaces = [];
    const labels = [];
    const ordered = [...rows].sort((a, b) => depth(a.x, a.y) - depth(b.x, b.y));
    for (const position of ordered) {
      const { zone, code, x, y, halfWidth, halfDepth } = position;
      const occupied = ready && isCapacityUsed(zone, code);
      const age = ready ? slotAgeStatus(zone, code) : 'none';
      if (occupied) occupiedCount++;
      const color = age === 'none' ? (occupied ? palette.unknown : palette.empty) : palette[age];
      const selected = zone === selectedZone && code === selectedSlot;
      const detailed = scale >= 25;
      const palletTop = detailed ? 0.22 : 0.13;
      const high = occupied ? palletTop + 0.47 : palletTop;
      let faces = [];
      if (detailed) {
        // A low wooden pallet: three runners support a deck of separated boards.
        for (const dy of [-0.68, 0, 0.68]) {
          faces.push(...box(x, y + dy * halfDepth, halfWidth * 0.88,
            halfDepth * 0.13, 0.02, 0.1, palette.wood));
        }
        faces.push(...box(x, y, halfWidth * 0.96, halfDepth * 0.96,
          0.1, 0.16, palette.wood));
        for (const dx of [-0.68, 0, 0.68]) {
          faces.push(...box(x + dx * halfWidth, y, halfWidth * 0.27,
            halfDepth * 0.94, 0.16, palletTop, palette.wood));
        }
      } else {
        faces.push(...box(x, y, halfWidth, halfDepth, 0.04, palletTop, palette.wood));
      }
      if (occupied) {
        faces.push(...box(x, y, halfWidth * 0.83, halfDepth * 0.83,
          palletTop, high, color, selected ? '#fff' : null));
        if (detailed) {
          const band = halfWidth * 0.08, edge = halfDepth * 0.83;
          polygon([[x - band, y - edge], [x + band, y - edge], [x + band, y + edge], [x - band, y + edge]]
            .map(([cx, cy]) => project(cx, cy, high)), shade(color, 0.79));
        }
        if (detailed && scale >= 37) {
          const [iconX, iconY] = project(x, y, high + 0.015);
          drawPackageIcon(slotPackageType(zone, code), iconX, iconY, Math.min(9, scale * 0.12));
        }
      } else if (selected) {
        faces.push(...box(x, y, halfWidth * 0.91, halfDepth * 0.91,
          palletTop, palletTop + 0.015, palette.empty, '#fff'));
      }
      hitFaces.push({ position, faces });
      if (selected || (selectedZone && width >= 550)) {
        const label = [code, project(x, y, high + 0.28)];
        if (selected) labels.unshift(label);
        else labels.push(label);
      }
    }
    if (!selectedZone && width > 550) {
      for (const [zone, slots] of zonePositions) {
        const rect = boundsFor(slots, 0);
        labels.push([zone, project((rect.minX + rect.maxX) / 2, (rect.minY + rect.maxY) / 2, 1)]);
      }
    }
    context.font = 'bold 11px Tahoma, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    const labelRects = [];
    for (const [label, [x, y]] of labels) {
      const labelWidth = context.measureText(label).width + 8;
      // Stagger dense rows instead of dropping pallet numbers when labels overlap.
      const labelHeight = 14;
      let labelY = y;
      if (selectedZone && width >= 550) {
        for (let tier = 0; tier < 8; tier++) {
          const candidateY = y - tier * (labelHeight + 2);
          const overlaps = labelRects.some(rect =>
            Math.abs(candidateY - rect.y) < labelHeight + 2
            && x - labelWidth / 2 < rect.right + 2
            && x + labelWidth / 2 > rect.left - 2);
          if (!overlaps) {
            labelY = candidateY;
            break;
          }
        }
      } else if (labelRects.some(rect =>
        Math.abs(y - rect.y) < labelHeight + 2
        && x - labelWidth / 2 < rect.right + 2
        && x + labelWidth / 2 > rect.left - 2)) {
        continue;
      }
      const left = x - labelWidth / 2, right = x + labelWidth / 2;
      labelRects.push({ left, right, y: labelY });
      if (labelY !== y) {
        context.strokeStyle = '#162635';
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(x, y);
        context.lineTo(x, labelY + labelHeight / 2);
        context.stroke();
      }
      context.fillStyle = '#162635';
      context.fillRect(left, labelY - labelHeight / 2, labelWidth, labelHeight);
      context.fillStyle = '#fff';
      context.fillText(label, x, labelY);
    }
    const summary = ready
      ? `${rows.length.toLocaleString('en-US')} ตำแหน่ง · ใช้งาน ${occupiedCount.toLocaleString('en-US')}`
      : `${rows.length.toLocaleString('en-US')} ตำแหน่ง · ยังไม่พร้อมแสดงสถานะสต็อก`;
    const selectedStatus = ready && selectedSlot
      ? (isCapacityUsed(selectedZone, selectedSlot) ? 'ใช้งาน' : 'ว่าง')
      : '';
    const description = selectedSlot
      ? `${summary} · เลือก ${selectedSlot}${selectedStatus ? ' (' + selectedStatus + ')' : ''}`
      : summary;
    if (status.textContent !== description) status.textContent = description;
  }

  function contains(polygonPoints, x, y) {
    let inside = false;
    for (let i = 0, prev = polygonPoints.length - 1; i < polygonPoints.length; prev = i++) {
      const [ax, ay] = polygonPoints[i], [bx, by] = polygonPoints[prev];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  }

  function setView(scale, x, y) {
    zoom = scale;
    panX = x;
    panY = y;
    refresh();
  }

  function updateZoom(multiplier, x = 0, y = 0) {
    const next = Math.min(zoomLimits.max, Math.max(zoomLimits.min, zoom * multiplier));
    if (next === zoom) return;
    const ratio = next / zoom;
    setView(next, x - (x - panX) * ratio, y - (y - panY) * ratio);
  }

  zonePicker.addEventListener('change', () => chooseZone(zonePicker.value));
  slotPicker.addEventListener('change', () => {
    previousDetails = '';
    openButton.disabled = !slotPicker.value;
    refresh();
  });
  byId('warehouse3dBack').addEventListener('click', () => activateTab(byId('tab-floorplan'), true));
  byId('floorplanZoom3D').addEventListener('click', async () => {
    if (!window.getWmsCanAccess?.('warehouse-3d') || !zonePositions.has(currentZoomZone)) return;
    const zone = currentZoomZone, code = editingSlot?.slot || '';
    closeZoomModal();
    chooseZone(zone, code);
    await activateTab(byId('tab-warehouse-3d'), true);
  });
  openButton.addEventListener('click', async () => {
    if (!window.getWmsCanAccess?.('floorplan')) return;
    const zone = zonePicker.value, code = slotPicker.value;
    if (!zonePositions.get(zone)?.some(position => position.code === code)) return;
    await activateTab(byId('tab-floorplan'), true);
    jumpToSlot(zone, code);
    openSlotEdit(zone, code);
    byId('floorplanZoomClose').focus();
  });
  byId('warehouse3dLeft').addEventListener('click', () => { angle -= Math.PI / 12; refresh(); });
  byId('warehouse3dRight').addEventListener('click', () => { angle += Math.PI / 12; refresh(); });
  byId('warehouse3dPlus').addEventListener('click', () => updateZoom(1.25));
  byId('warehouse3dMinus').addEventListener('click', () => updateZoom(0.8));
  byId('warehouse3dReset').addEventListener('click', resetCamera);

  canvas.addEventListener('wheel', event => {
    if (!event.deltaY) return;
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const deltaUnit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
    const exponent = Math.max(-1, Math.min(1, -event.deltaY * deltaUnit * 0.002));
    updateZoom(Math.exp(exponent),
      event.clientX - rect.left - rect.width / 2,
      event.clientY - rect.top - rect.height / 2);
  }, { passive: false });
  // Safari also emits gesture events for pinch, which must stay inside the map.
  for (const type of ['gesturestart', 'gesturechange']) {
    canvas.addEventListener(type, event => event.preventDefault(), { passive: false });
  }

  function selectPalletAt(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left - canvas.clientLeft;
    const y = event.clientY - rect.top - canvas.clientTop;
    const hit = hitFaces.findLast(({ faces }) => faces.some(face => contains(face, x, y)));
    if (!hit) return;
    previousDetails = '';
    const { zone, code } = hit.position;
    if (zone !== zonePicker.value) chooseZone(zone, code);
    else {
      slotPicker.value = code;
      openButton.disabled = false;
      refresh();
    }
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => details.scrollIntoView({ block: 'nearest' }));
    }
  }

  const gestures = bindMapGestures(canvas, {
    read: () => ({ scale: zoom, panX, panY }),
    write: setView,
    limits: () => zoomLimits,
    centered: true,
    target: '#warehouse3dCanvas',
    dragClass: 'warehouse-3d-dragging',
    tap: (_, event) => selectPalletAt(event),
  });
  new ResizeObserver(refresh).observe(canvas);
  new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  resetCamera();
  new MutationObserver(() => {
    if (pane.hidden) gestures.clear();
    if (pane.hidden && editorHost.contains(slotEditPanel)) {
      closeSlotEdit();
      mountEditor(false);
      previousDetails = '';
    }
    refresh();
  }).observe(pane, { attributes: true, attributeFilter: ['hidden'] });
  window.PKWarehouse3D = { refresh, mountEditor };
})();
