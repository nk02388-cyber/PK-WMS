(() => {
  const byId = id => document.getElementById(id);
  const pane = byId('pane-warehouse-3d');
  const canvas = byId('warehouse3dCanvas');
  const context = canvas.getContext('2d');
  const zonePicker = byId('warehouse3dZone');
  const slotPicker = byId('warehouse3dSlot');
  const openButton = byId('warehouse3dOpen');
  const status = byId('warehouse3dStatus');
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

  let angle, zoom, panX, panY, drag;
  let frame = 0;
  let hitFaces = [];
  zones.forEach(zone => zonePicker.add(new Option(zone, zone)));

  function refresh() {
    if (!pane.hidden && !frame) frame = requestAnimationFrame(draw);
  }

  function resetCamera() {
    angle = Math.PI / 6;
    zoom = 1;
    panX = 0;
    panY = 0;
    refresh();
  }

  function chooseZone(zone, code = '') {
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

  function draw() {
    frame = 0;
    if (pane.hidden) return;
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

    const selectedZone = zonePicker.value;
    const selectedSlot = slotPicker.value;
    const rows = zonePositions.get(selectedZone) || positions;
    const ready = palletDataReady;
    const styles = getComputedStyle(canvas);
    const base = styles.getPropertyValue('--warehouse-ground').trim();
    const grid = styles.getPropertyValue('--warehouse-grid').trim();
    const palette = Object.fromEntries(['empty', 'unknown', 'green', 'yellow', 'red']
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

    let occupiedCount = 0;
    hitFaces = [];
    const labels = [];
    const ordered = [...rows].sort((a, b) => depth(a.x, a.y) - depth(b.x, b.y));
    for (const position of ordered) {
      const { zone, code, x, y, halfWidth, halfDepth } = position;
      const occupied = ready && isOccupied(zone, code);
      const age = ready ? slotAgeStatus(zone, code) : 'none';
      if (occupied) occupiedCount++;
      const color = age === 'none' ? (occupied ? palette.unknown : palette.empty) : palette[age];
      const selected = zone === selectedZone && code === selectedSlot;
      const high = occupied ? 0.54 : 0.12;
      const footprint = [[x - halfWidth, y - halfDepth], [x + halfWidth, y - halfDepth],
        [x + halfWidth, y + halfDepth], [x - halfWidth, y + halfDepth]];
      const bottom = footprint.map(([cx, cy]) => project(cx, cy));
      const top = footprint.map(([cx, cy]) => project(cx, cy, high));
      const faces = [];
      for (let i = 0; i < 4; i++) {
        const next = (i + 1) % 4;
        const [ax, ay] = footprint[i], [bx, by] = footprint[next];
        if (depth((ax + bx) / 2, (ay + by) / 2) <= depth(x, y)) continue;
        const face = [top[i], top[next], bottom[next], bottom[i]];
        polygon(face, shade(color, i % 2 ? 0.72 : 0.84));
        faces.push(face);
      }
      polygon(top, color, selected ? '#fff' : shade(color, 0.65), selected ? 2.5 : 0.7);
      hitFaces.push({ position, faces: [...faces, top] });
      if (selected || (selectedZone && width >= 550 && scale > 48)) {
        labels.push([code, project(x, y, high + 0.34)]);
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
    for (const [label, [x, y]] of labels) {
      const labelWidth = context.measureText(label).width + 8;
      context.fillStyle = '#162635';
      context.fillRect(x - labelWidth / 2, y - 7, labelWidth, 14);
      context.fillStyle = '#fff';
      context.fillText(label, x, y);
    }
    const summary = ready
      ? `${rows.length.toLocaleString('en-US')} ตำแหน่ง · ใช้งาน ${occupiedCount.toLocaleString('en-US')}`
      : `${rows.length.toLocaleString('en-US')} ตำแหน่ง · ยังไม่พร้อมแสดงสถานะสต็อก`;
    const selectedStatus = ready && selectedSlot
      ? (isOccupied(selectedZone, selectedSlot) ? 'ใช้งาน' : 'ว่าง')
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

  function updateZoom(multiplier) {
    zoom = Math.min(5, Math.max(0.6, zoom * multiplier));
    refresh();
  }

  zonePicker.addEventListener('change', () => chooseZone(zonePicker.value));
  slotPicker.addEventListener('change', () => {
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

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, panX, panY, moved: false };
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag || !event.isPrimary) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    panX = drag.panX + dx;
    panY = drag.panY + dy;
    refresh();
  });
  canvas.addEventListener('pointerup', event => {
    if (!drag || !event.isPrimary) return;
    const wasDrag = drag.moved;
    drag = null;
    if (wasDrag) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left - canvas.clientLeft;
    const y = event.clientY - rect.top - canvas.clientTop;
    const hit = hitFaces.findLast(({ faces }) => faces.some(face => contains(face, x, y)));
    if (!hit) return;
    const { zone, code } = hit.position;
    if (zone !== zonePicker.value) chooseZone(zone, code);
    else {
      slotPicker.value = code;
      openButton.disabled = false;
      refresh();
    }
  });
  canvas.addEventListener('lostpointercapture', () => { drag = null; });
  new ResizeObserver(refresh).observe(canvas);
  new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  resetCamera();
  window.PKWarehouse3D = { refresh };
})();
