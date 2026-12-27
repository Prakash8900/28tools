/**
 * image-resizer.js — Pro Image Resizer
 * High-quality multi-step scaling, px/%/preset modes, quick social & passport chips,
 * lock aspect ratio, JPG white-bg fill, quality slider, and live size readout.
 */
(function () {
  let origImg = null, origW = 0, origH = 0, resultBlob = null, currentFile = null, resultUrl = '';
  const workspace = document.getElementById('workspace');
  const statusArea = document.getElementById('statusArea');
  const newWidth = document.getElementById('newWidth');
  const newHeight = document.getElementById('newHeight');
  const lockAR = document.getElementById('lockAR');
  const resizeMode = document.getElementById('resizeMode');
  const percentVal = document.getElementById('percentVal');
  const pctLabel = document.getElementById('pctLabel');
  const presetSelect = document.getElementById('presetSelect');
  const origSize = document.getElementById('origSize');
  const outputFormat = document.getElementById('outputFormat');
  const resizeBtn = document.getElementById('resizeBtn');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadBtn = document.getElementById('downloadBtn');
  const downloadArea = document.getElementById('downloadArea');

  // Inject Quality + Quick Presets + Fit Mode cleanly
  const extra = document.createElement('div');
  extra.innerHTML = `
    <div class="form-group">
      <label class="form-label">Quick Presets</label>
      <div class="pro-preset-group" id="quickResizePresets">
        <button type="button" class="pro-preset-btn" data-w="1080" data-h="1080">IG 1:1</button>
        <button type="button" class="pro-preset-btn" data-w="1080" data-h="1350">IG 4:5</button>
        <button type="button" class="pro-preset-btn" data-w="1280" data-h="720">YT Thumb</button>
        <button type="button" class="pro-preset-btn" data-w="1920" data-h="1080">Full HD</button>
        <button type="button" class="pro-preset-btn" data-w="413" data-h="531">Passport</button>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label" for="fitMode">Fit Behavior (when aspect differs)</label>
      <select class="form-select" id="fitMode">
        <option value="cover">Fill &amp; Crop Center (Recommended)</option>
        <option value="contain">Fit Inside (Keep Full Image + White BG)</option>
        <option value="stretch">Stretch to Exact Dimensions</option>
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Output Quality <span id="rqVal">92%</span></label>
      <input type="range" class="form-range" id="resizeQuality" min="30" max="100" value="92">
    </div>`;
  resizeBtn.parentNode.insertBefore(extra, resizeBtn);

  const fitMode = document.getElementById('fitMode');
  const qSlider = document.getElementById('resizeQuality');
  qSlider.addEventListener('input', () => { document.getElementById('rqVal').textContent = qSlider.value + '%'; });

  document.getElementById('quickResizePresets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-w]');
    if (!b) return;
    document.querySelectorAll('#quickResizePresets .pro-preset-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    resizeMode.value = 'pixels';
    resizeMode.dispatchEvent(new Event('change'));
    newWidth.value = b.dataset.w;
    newHeight.value = b.dataset.h;
    if (origImg) doResize();
  });

  resizeMode.addEventListener('change', () => {
    document.getElementById('pixelMode').style.display = resizeMode.value === 'pixels' ? '' : 'none';
    document.getElementById('percentMode').style.display = resizeMode.value === 'percent' ? '' : 'none';
    document.getElementById('presetMode').style.display = resizeMode.value === 'preset' ? '' : 'none';
  });
  percentVal.addEventListener('input', () => { pctLabel.textContent = percentVal.value + '%'; });

  newWidth.addEventListener('input', () => {
    if (lockAR.checked && origW && parseInt(newWidth.value, 10) > 0) {
      newHeight.value = Math.max(1, Math.round((parseInt(newWidth.value, 10) * origH) / origW));
    }
  });
  newHeight.addEventListener('input', () => {
    if (lockAR.checked && origH && parseInt(newHeight.value, 10) > 0) {
      newWidth.value = Math.max(1, Math.round((parseInt(newHeight.value, 10) * origW) / origH));
    }
  });

  function drawHighQuality(src, tw, th, fit, isJpeg) {
    const canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (isJpeg || fit === 'contain') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, tw, th);
    }

    if (fit === 'stretch') {
      ctx.drawImage(src, 0, 0, tw, th);
    } else if (fit === 'contain') {
      const s = Math.min(tw / src.naturalWidth, th / src.naturalHeight);
      const dw = src.naturalWidth * s;
      const dh = src.naturalHeight * s;
      ctx.drawImage(src, (tw - dw) / 2, (th - dh) / 2, dw, dh);
    } else {
      const s = Math.max(tw / src.naturalWidth, th / src.naturalHeight);
      const sw = tw / s;
      const sh = th / s;
      const sx = (src.naturalWidth - sw) / 2;
      const sy = (src.naturalHeight - sh) / 2;
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, tw, th);
    }
    return canvas;
  }

  async function doResize() {
    if (!origImg) return;
    let tw, th;
    if (resizeMode.value === 'pixels') {
      tw = Math.max(1, Math.min(8000, parseInt(newWidth.value, 10) || origW));
      th = Math.max(1, Math.min(8000, parseInt(newHeight.value, 10) || origH));
    } else if (resizeMode.value === 'percent') {
      const p = Math.max(1, parseInt(percentVal.value, 10) || 100) / 100;
      tw = Math.max(1, Math.round(origW * p));
      th = Math.max(1, Math.round(origH * p));
    } else {
      const parts = presetSelect.value.split(',');
      tw = parseInt(parts[0], 10);
      th = parseInt(parts[1], 10);
    }

    const fmt = outputFormat.value === 'same'
      ? (['image/jpeg', 'image/png', 'image/webp'].includes(currentFile.type) ? currentFile.type : 'image/jpeg')
      : outputFormat.value;
    const q = parseInt(qSlider.value, 10) / 100;
    const canvas = drawHighQuality(origImg, tw, th, fitMode.value, fmt === 'image/jpeg');
    try {
      const blob = await ProCore.canvasToBlob(canvas, fmt, q);
      if (resultUrl) URL.revokeObjectURL(resultUrl);
      resultBlob = blob;
      resultUrl = URL.createObjectURL(blob);
      previewBody.innerHTML = `
        <div class="pro-stat-grid">
          <div class="pro-stat-box"><div class="pro-stat-box__val">${origW}×${origH}</div><div class="pro-stat-box__lbl">Original</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val" style="color:#4f46e5;">${tw}×${th}</div><div class="pro-stat-box__lbl">New Size</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val">${ProCore.formatBytes(blob.size)}</div><div class="pro-stat-box__lbl">Output File</div></div>
        </div>
        <img src="${resultUrl}" class="preview-img" alt="Resized preview" style="margin:0 auto;max-height:480px;border-radius:8px;box-shadow:var(--shadow-md);">`;
      sizeInfo.textContent = `${tw} × ${th}px · ${ProCore.formatBytes(blob.size)}`;
      downloadArea.style.display = '';
      ProCore.toast(`Resized to ${tw}×${th}px`, 'success');
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  }

  async function loadFile(file) {
    if (!file.type.startsWith('image/')) {
      statusArea.innerHTML = '<div class="status-msg status-msg--error">❌ Please upload a valid JPG, PNG, or WebP image.</div>';
      return;
    }
    statusArea.innerHTML = '';
    currentFile = file;
    try {
      origImg = await ProCore.readImageFile(file);
      origW = origImg.naturalWidth;
      origH = origImg.naturalHeight;
      origSize.textContent = `${origW}×${origH}px`;
      newWidth.value = origW;
      newHeight.value = origH;
      const url = URL.createObjectURL(file);
      previewBody.innerHTML = `<img src="${url}" class="preview-img" alt="Original" style="margin:0 auto;max-height:480px;border-radius:8px;">`;
      sizeInfo.textContent = `${origW} × ${origH}px · ${ProCore.formatBytes(file.size)}`;
      workspace.style.display = '';
      downloadArea.style.display = 'none';
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  }

  resizeBtn.addEventListener('click', doResize);
  downloadBtn.addEventListener('click', () => {
    if (!resultBlob) return;
    const ext = ProCore.extForMime(resultBlob.type);
    ProCore.downloadBlob(resultBlob, `${ProCore.stripExt(currentFile.name)}-${newWidth.value}x${newHeight.value}.${ext}`);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();