/**
 * image-cropper.js — Pro Interactive Image Cropper
 * Fixes CSS coordinate scaling bug, adds draggable crop box + numeric sync,
 * rotate ±90°, flip H/V, aspect presets, format/quality export, and touch support.
 */
(function () {
  let img = null, origFile = null, ratio = 'free', rotation = 0, flipH = false;
  let sourceCanvas = document.createElement('canvas');
  let isDragging = false, dragMode = 'new', startX = 0, startY = 0, origRect = null;
  let cropRect = { x: 0, y: 0, w: 0, h: 0 };
  let scaleX = 1, scaleY = 1, resultBlob = null, resultUrl = '';

  const canvas = document.getElementById('imgCanvas');
  const overlay = document.getElementById('overlayCanvas');
  const ctx = canvas.getContext('2d');
  const oc = overlay.getContext('2d');
  const workspace = document.getElementById('workspace');
  const cropXi = document.getElementById('cropX');
  const cropYi = document.getElementById('cropY');
  const cropWi = document.getElementById('cropW');
  const cropHi = document.getElementById('cropH');
  const cropBtn = document.getElementById('cropBtn');
  const resetBtn = document.getElementById('resetBtn');
  const resultArea = document.getElementById('resultArea');
  const cropPreview = document.getElementById('cropPreview');
  const cropInfo = document.getElementById('cropInfo');
  const downloadBtn = document.getElementById('downloadBtn');

  // Inject rotate/flip & format controls neatly before Crop button
  const extra = document.createElement('div');
  extra.style.marginBottom = '12px';
  extra.innerHTML = `
    <div class="pro-preset-group" style="margin-bottom:10px;">
      <button type="button" class="pro-preset-btn" id="cropRotL">↺ -90°</button>
      <button type="button" class="pro-preset-btn" id="cropRotR">↻ +90°</button>
      <button type="button" class="pro-preset-btn" id="cropFlipH">⇄ Flip</button>
      <button type="button" class="pro-preset-btn" id="cropCenter">⊕ Center</button>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <select class="form-select" id="cropFormat" style="height:38px;font-size:.85rem;">
        <option value="image/png">PNG (Lossless)</option>
        <option value="image/jpeg">JPG (Compact)</option>
        <option value="image/webp">WebP (Modern)</option>
      </select>
      <input type="number" class="form-input" id="cropQuality" value="92" min="30" max="100" title="Quality %" style="height:38px;font-size:.85rem;">
    </div>`;
  cropBtn.parentNode.insertBefore(extra, cropBtn);

  function rebuildSource() {
    if (!img) return;
    const isRot = rotation === 90 || rotation === 270;
    const sw = isRot ? img.naturalHeight : img.naturalWidth;
    const sh = isRot ? img.naturalWidth : img.naturalHeight;
    sourceCanvas.width = sw;
    sourceCanvas.height = sh;
    const sctx = sourceCanvas.getContext('2d');
    sctx.save();
    sctx.translate(sw / 2, sh / 2);
    sctx.rotate((rotation * Math.PI) / 180);
    if (flipH) sctx.scale(-1, 1);
    sctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    sctx.restore();

    const maxW = Math.min(sw, 820);
    const ch = Math.round((sh * maxW) / sw);
    canvas.width = maxW;
    canvas.height = ch;
    overlay.width = maxW;
    overlay.height = ch;
    canvas.style.cssText = 'display:block;max-width:100%;height:auto;';
    overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;cursor:crosshair;touch-action:none;';
    scaleX = sw / maxW;
    scaleY = sh / ch;
    ctx.drawImage(sourceCanvas, 0, 0, maxW, ch);
    cropRect = { x: maxW * 0.1, y: ch * 0.1, w: maxW * 0.8, h: ch * 0.8 };
    enforceRatio();
    updateInputs();
    drawOverlay();
  }

  function getAR() {
    if (ratio === 'free') return null;
    const [a, b] = ratio.split(':').map(Number);
    return a && b ? a / b : null;
  }

  function enforceRatio() {
    const ar = getAR();
    if (!ar) return;
    let w = cropRect.w, h = cropRect.h;
    if (w / h > ar) w = h * ar;
    else h = w / ar;
    cropRect.w = Math.max(10, Math.min(canvas.width, w));
    cropRect.h = Math.max(10, Math.min(canvas.height, h));
    cropRect.x = Math.max(0, Math.min(cropRect.x, canvas.width - cropRect.w));
    cropRect.y = Math.max(0, Math.min(cropRect.y, canvas.height - cropRect.h));
  }

  function updateInputs() {
    cropXi.value = Math.round(cropRect.x * scaleX);
    cropYi.value = Math.round(cropRect.y * scaleY);
    cropWi.value = Math.max(1, Math.round(cropRect.w * scaleX));
    cropHi.value = Math.max(1, Math.round(cropRect.h * scaleY));
  }

  function drawOverlay() {
    oc.clearRect(0, 0, overlay.width, overlay.height);
    oc.fillStyle = 'rgba(0,0,0,0.52)';
    oc.fillRect(0, 0, overlay.width, overlay.height);
    oc.clearRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
    oc.strokeStyle = '#ffffff';
    oc.lineWidth = 2;
    oc.strokeRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
    // Rule-of-thirds grid
    oc.strokeStyle = 'rgba(255,255,255,0.42)';
    oc.lineWidth = 1;
    [1 / 3, 2 / 3].forEach((f) => {
      oc.beginPath();
      oc.moveTo(cropRect.x + cropRect.w * f, cropRect.y);
      oc.lineTo(cropRect.x + cropRect.w * f, cropRect.y + cropRect.h);
      oc.stroke();
      oc.beginPath();
      oc.moveTo(cropRect.x, cropRect.y + cropRect.h * f);
      oc.lineTo(cropRect.x + cropRect.w, cropRect.y + cropRect.h * f);
      oc.stroke();
    });
    // Corner handles
    const hs = 10;
    oc.fillStyle = '#4f46e5';
    [
      [cropRect.x, cropRect.y],
      [cropRect.x + cropRect.w, cropRect.y],
      [cropRect.x, cropRect.y + cropRect.h],
      [cropRect.x + cropRect.w, cropRect.y + cropRect.h],
    ].forEach(([cx, cy]) => oc.fillRect(cx - hs / 2, cy - hs / 2, hs, hs));
  }

  function pointerPos(e) {
    const r = overlay.getBoundingClientRect();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: Math.max(0, Math.min(overlay.width, ((cx - r.left) / r.width) * overlay.width)),
      y: Math.max(0, Math.min(overlay.height, ((cy - r.top) / r.height) * overlay.height)),
    };
  }

  const onDown = (e) => {
    if (!img) return;
    e.preventDefault();
    const p = pointerPos(e);
    startX = p.x; startY = p.y;
    isDragging = true;
    const inside = p.x >= cropRect.x && p.x <= cropRect.x + cropRect.w && p.y >= cropRect.y && p.y <= cropRect.y + cropRect.h;
    dragMode = inside ? 'move' : 'new';
    origRect = { ...cropRect };
  };

  const onMove = (e) => {
    if (!isDragging) return;
    e.preventDefault();
    const p = pointerPos(e);
    if (dragMode === 'move') {
      cropRect.x = Math.max(0, Math.min(canvas.width - origRect.w, origRect.x + (p.x - startX)));
      cropRect.y = Math.max(0, Math.min(canvas.height - origRect.h, origRect.y + (p.y - startY)));
    } else {
      let w = p.x - startX, h = p.y - startY;
      const ar = getAR();
      if (ar && Math.abs(h) > 1) {
        if (Math.abs(w / h) > ar) w = Math.sign(w || 1) * Math.abs(h) * ar;
        else h = Math.sign(h || 1) * (Math.abs(w) / ar);
      }
      cropRect = {
        x: Math.max(0, Math.min(startX, startX + w)),
        y: Math.max(0, Math.min(startY, startY + h)),
        w: Math.min(canvas.width, Math.abs(w)),
        h: Math.min(canvas.height, Math.abs(h)),
      };
    }
    updateInputs();
    drawOverlay();
  };

  const onUp = () => { isDragging = false; };
  overlay.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  overlay.addEventListener('touchstart', onDown, { passive: false });
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('touchend', onUp);

  document.querySelectorAll('[data-ratio]').forEach((b) => {
    b.addEventListener('click', () => {
      ratio = b.dataset.ratio;
      document.querySelectorAll('[data-ratio]').forEach((x) => x.classList.remove('btn--primary'));
      b.classList.add('btn--primary');
      if (img) { enforceRatio(); updateInputs(); drawOverlay(); }
    });
  });

  [cropXi, cropYi, cropWi, cropHi].forEach((inp) => {
    inp.addEventListener('input', () => {
      if (!img) return;
      cropRect = {
        x: Math.max(0, (parseFloat(cropXi.value) || 0) / scaleX),
        y: Math.max(0, (parseFloat(cropYi.value) || 0) / scaleY),
        w: Math.max(10 / scaleX, (parseFloat(cropWi.value) || 10) / scaleX),
        h: Math.max(10 / scaleY, (parseFloat(cropHi.value) || 10) / scaleY),
      };
      cropRect.w = Math.min(cropRect.w, canvas.width - cropRect.x);
      cropRect.h = Math.min(cropRect.h, canvas.height - cropRect.y);
      drawOverlay();
    });
  });

  document.getElementById('cropRotL').addEventListener('click', () => { rotation = (rotation + 270) % 360; rebuildSource(); });
  document.getElementById('cropRotR').addEventListener('click', () => { rotation = (rotation + 90) % 360; rebuildSource(); });
  document.getElementById('cropFlipH').addEventListener('click', () => { flipH = !flipH; rebuildSource(); });
  document.getElementById('cropCenter').addEventListener('click', () => {
    if (!img) return;
    cropRect.x = (canvas.width - cropRect.w) / 2;
    cropRect.y = (canvas.height - cropRect.h) / 2;
    updateInputs(); drawOverlay();
  });

  resetBtn.addEventListener('click', () => {
    rotation = 0; flipH = false;
    rebuildSource();
    resultArea.style.display = 'none';
  });

  cropBtn.addEventListener('click', async () => {
    if (!img) return;
    const sx = Math.max(0, Math.round(cropRect.x * scaleX));
    const sy = Math.max(0, Math.round(cropRect.y * scaleY));
    const sw = Math.max(1, Math.min(sourceCanvas.width - sx, Math.round(cropRect.w * scaleX)));
    const sh = Math.max(1, Math.min(sourceCanvas.height - sy, Math.round(cropRect.h * scaleY)));
    const mime = document.getElementById('cropFormat').value;
    const q = Math.max(0.3, Math.min(1, (parseInt(document.getElementById('cropQuality').value, 10) || 92) / 100));

    const out = document.createElement('canvas');
    out.width = sw; out.height = sh;
    const octx = out.getContext('2d');
    if (mime === 'image/jpeg') { octx.fillStyle = '#fff'; octx.fillRect(0, 0, sw, sh); }
    octx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    try {
      const blob = await ProCore.canvasToBlob(out, mime, q);
      if (resultUrl) URL.revokeObjectURL(resultUrl);
      resultBlob = blob;
      resultUrl = URL.createObjectURL(blob);
      cropPreview.innerHTML = `<img src="${resultUrl}" class="preview-img" alt="Cropped" style="margin:0 auto;border-radius:8px;box-shadow:var(--shadow-md);">`;
      cropInfo.textContent = `${sw} × ${sh}px · ${ProCore.formatBytes(blob.size)}`;
      resultArea.style.display = '';
      ProCore.toast(`Cropped to ${sw}×${sh}px`, 'success');
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (!resultBlob) return;
    ProCore.downloadBlob(resultBlob, `${ProCore.stripExt(origFile?.name || 'image')}-cropped.${ProCore.extForMime(resultBlob.type)}`);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      origFile = files[0];
      img = await ProCore.readImageFile(origFile);
      rotation = 0; flipH = false;
      workspace.style.display = '';
      resultArea.style.display = 'none';
      rebuildSource();
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });
})();