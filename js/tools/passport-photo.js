/**
 * passport-photo.js — Pro Passport & ID Photo Maker + Printable Sheet Generator
 * Standard India/US/UK/EU/Visa/Stamp dimensions, interactive zoom/pan sliders + drag,
 * optional face oval guide, border, background color, target KB size, and 4x6 / A4 print sheets!
 */
(function () {
  let img = null, fileName = 'passport-photo', panX = 0, panY = 0, lastBlob = null;
  let dragging = false, startPt = null;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  const SIZES = {
    india: { label: 'India / EU / UK (35×45 mm)', w: 413, h: 531, mmW: 35, mmH: 45 },
    us: { label: 'US Passport / Visa (2×2 in)', w: 600, h: 600, mmW: 51, mmH: 51 },
    pan: { label: 'India PAN Card (25×35 mm)', w: 295, h: 413, mmW: 25, mmH: 35 },
    stamp: { label: 'Stamp Size (20×25 mm)', w: 236, h: 295, mmW: 20, mmH: 25 },
    china: { label: 'China / Schengen (33×48 mm)', w: 390, h: 567, mmW: 33, mmH: 48 },
    custom: { label: 'Custom 3:4 Portrait (450×600)', w: 450, h: 600, mmW: 38, mmH: 51 },
  };

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <label class="form-label" for="ppSize">Photo Standard (300 DPI)</label>
      <select id="ppSize" class="form-select">
        ${Object.entries(SIZES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}
      </select>
    </div>
    <div class="form-group">
      <label class="form-label" for="ppSheet">Output Layout</label>
      <select id="ppSheet" class="form-select">
        <option value="single">Single Photo (for online form upload)</option>
        <option value="4x6-6">Printable 4×6" Sheet (6 Photos + Cut Lines)</option>
        <option value="a4-8">Printable A4 Sheet (8 Photos + Cut Lines)</option>
        <option value="a4-12">Printable A4 Sheet (12 Photos + Cut Lines)</option>
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Zoom <span id="ppZoomVal">100%</span></label>
      <input type="range" class="form-range" id="ppZoom" min="100" max="260" value="100">
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-group"><label class="form-label">Move X</label><input type="range" class="form-range" id="ppX" min="-100" max="100" value="0"></div>
      <div class="form-group"><label class="form-label">Move Y</label><input type="range" class="form-range" id="ppY" min="-100" max="100" value="0"></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-group"><label class="form-label">Background</label><input type="color" id="ppBg" value="#ffffff" style="width:100%;height:36px;border:none;border-radius:8px;"></div>
      <div class="form-group"><label class="form-label">Max KB (optional)</label><input type="number" id="ppMaxKb" class="form-input" placeholder="e.g. 50"></div>
    </div>
    <div class="form-group">
      <label class="toggle-switch" style="margin-bottom:6px;"><input type="checkbox" id="ppGuide" checked><div class="toggle-track"></div><span class="toggle-label">Show Face Alignment Guide</span></label>
      <label class="toggle-switch"><input type="checkbox" id="ppBorder" checked><div class="toggle-track"></div><span class="toggle-label">Thin Print Border</span></label>
    </div>`;

  const previewCanvas = document.createElement('canvas');
  previewCanvas.style.cssText = 'max-width:100%;max-height:480px;border-radius:6px;box-shadow:var(--shadow-md);cursor:move;touch-action:none;';

  function renderSinglePhoto(showGuide) {
    const spec = SIZES[document.getElementById('ppSize').value] || SIZES.india;
    const zoom = parseInt(document.getElementById('ppZoom').value, 10) / 100;
    const bg = document.getElementById('ppBg').value;
    const border = document.getElementById('ppBorder').checked;
    document.getElementById('ppZoomVal').textContent = Math.round(zoom * 100) + '%';

    const c = document.createElement('canvas');
    c.width = spec.w; c.height = spec.h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);

    const coverScale = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight) * zoom;
    const dw = img.naturalWidth * coverScale;
    const dh = img.naturalHeight * coverScale;
    const dx = (c.width - dw) / 2 + (panX / 100) * (c.width * 0.5);
    const dy = (c.height - dh) / 2 + (panY / 100) * (c.height * 0.5);
    ctx.drawImage(img, dx, dy, dw, dh);

    if (border) {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, c.width - 2, c.height - 2);
    }

    if (showGuide) {
      ctx.save();
      ctx.strokeStyle = 'rgba(79,70,229,0.75)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.ellipse(c.width / 2, c.height * 0.43, c.width * 0.28, c.height * 0.30, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, c.height * 0.37); ctx.lineTo(c.width, c.height * 0.37);
      ctx.strokeStyle = 'rgba(16,185,129,0.5)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    return { canvas: c, spec };
  }

  function buildOutputCanvas(showGuide) {
    const layout = document.getElementById('ppSheet').value;
    const { canvas: single, spec } = renderSinglePhoto(layout === 'single' && showGuide);
    if (layout === 'single') return { canvas: single, label: `${spec.w}×${spec.h}px (300 DPI)` };

    const cfg = layout === '4x6-6'
      ? { W: 1800, H: 1200, cols: 3, rows: 2, name: '4×6" (6 photos)' }
      : layout === 'a4-8'
        ? { W: 2480, H: 3508, cols: 4, rows: 2, name: 'A4 (8 photos)' }
        : { W: 2480, H: 3508, cols: 4, rows: 3, name: 'A4 (12 photos)' };

    const sheet = document.createElement('canvas');
    sheet.width = cfg.W; sheet.height = cfg.H;
    const ctx = sheet.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cfg.W, cfg.H);

    const gap = 36;
    const maxW = (cfg.W - gap * (cfg.cols + 1)) / cfg.cols;
    const maxH = (cfg.H - gap * (cfg.rows + 1)) / cfg.rows;
    const ratio = Math.min(maxW / single.width, maxH / single.height, 1.0);
    const pw = single.width * ratio;
    const ph = single.height * ratio;
    const startX = (cfg.W - (pw * cfg.cols + gap * (cfg.cols - 1))) / 2;
    const startY = (cfg.H - (ph * cfg.rows + gap * (cfg.rows - 1))) / 2;

    for (let r = 0; r < cfg.rows; r++) {
      for (let c = 0; c < cfg.cols; c++) {
        const x = startX + c * (pw + gap);
        const y = startY + r * (ph + gap);
        ctx.drawImage(single, x, y, pw, ph);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 6]);
        ctx.strokeRect(x - 2, y - 2, pw + 4, ph + 4);
      }
    }
    return { canvas: sheet, label: `${cfg.name} · ${cfg.W}×${cfg.H}px` };
  }

  function updatePreview() {
    if (!img) return;
    const guide = document.getElementById('ppGuide').checked;
    const { canvas, label } = buildOutputCanvas(guide);
    previewCanvas.width = canvas.width;
    previewCanvas.height = canvas.height;
    previewCanvas.getContext('2d').drawImage(canvas, 0, 0);
    sizeInfo.textContent = label;
  }

  previewCanvas.addEventListener('mousedown', (e) => { dragging = true; startPt = { x: e.clientX, y: e.clientY, px: panX, py: panY }; });
  window.addEventListener('mousemove', (e) => {
    if (!dragging || !startPt) return;
    panX = Math.max(-100, Math.min(100, Math.round(startPt.px + (e.clientX - startPt.x) * 0.6)));
    panY = Math.max(-100, Math.min(100, Math.round(startPt.py + (e.clientY - startPt.y) * 0.6)));
    document.getElementById('ppX').value = panX;
    document.getElementById('ppY').value = panY;
    updatePreview();
  });
  window.addEventListener('mouseup', () => { dragging = false; });

  ['ppSize', 'ppSheet', 'ppZoom', 'ppBg', 'ppGuide', 'ppBorder'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updatePreview);
  });
  document.getElementById('ppX').addEventListener('input', (e) => { panX = parseInt(e.target.value, 10); updatePreview(); });
  document.getElementById('ppY').addEventListener('input', (e) => { panY = parseInt(e.target.value, 10); updatePreview(); });

  processBtn.textContent = '📸 Generate Ready Photo';
  processBtn.addEventListener('click', async () => {
    if (!img) return;
    const { canvas, label } = buildOutputCanvas(false);
    const maxKb = parseInt(document.getElementById('ppMaxKb').value, 10) || 0;
    let blob;
    if (maxKb > 0) {
      let lo = 0.2, hi = 0.96, best = null;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        const b = await ProCore.canvasToBlob(canvas, 'image/jpeg', mid);
        if (b.size <= maxKb * 1024) { best = b; lo = mid; }
        else hi = mid;
      }
      blob = best || (await ProCore.canvasToBlob(canvas, 'image/jpeg', 0.45));
    } else {
      blob = await ProCore.canvasToBlob(canvas, 'image/jpeg', 0.95);
    }
    lastBlob = blob;
    sizeInfo.textContent = `${label} · ${ProCore.formatBytes(blob.size)}`;
    downloadArea.style.display = '';
    ProCore.toast(`Ready! ${ProCore.formatBytes(blob.size)}`, 'success');
  });

  downloadBtn.addEventListener('click', () => {
    if (!lastBlob) { processBtn.click(); return; }
    const suffix = document.getElementById('ppSheet').value === 'single' ? 'passport' : 'print-sheet';
    ProCore.downloadBlob(lastBlob, `${fileName}-${suffix}.jpg`);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      fileName = ProCore.stripExt(files[0].name);
      img = await ProCore.readImageFile(files[0]);
      panX = 0; panY = 0;
      previewBody.innerHTML = '';
      previewBody.appendChild(previewCanvas);
      workspace.style.display = '';
      downloadArea.style.display = 'none';
      updatePreview();
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });
})();
