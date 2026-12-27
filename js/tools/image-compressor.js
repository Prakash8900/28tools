/**
 * image-compressor.js — Pro Batch Image Compressor
 * Supports Quality slider, Target KB binary-search compression (20KB/50KB/100KB/200KB!),
 * Max Width resize, WebP/JPG/PNG conversion, live comparison & ZIP batch export.
 */
(function () {
  const fileInput = document.getElementById('fileInput');
  const workspace = document.getElementById('workspace');
  const qualityRange = document.getElementById('qualityRange');
  const qualityVal = document.getElementById('qualityVal');
  const outputFormat = document.getElementById('outputFormat');
  const maxWidthInput = document.getElementById('maxWidthInput');
  const compressBtn = document.getElementById('compressBtn');
  const fileListArea = document.getElementById('fileListArea');
  const sizeInfo = document.getElementById('sizeInfo');
  const previewBody = document.getElementById('previewBody');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');

  // Inject Target KB control dynamically for exam/job form uploads
  const targetWrap = document.createElement('div');
  targetWrap.className = 'form-group';
  targetWrap.innerHTML = `
    <label class="form-label" for="targetKb">Target Max Size (KB) <span>(optional)</span></label>
    <input type="number" class="form-input" id="targetKb" placeholder="e.g. 50 or 100 KB" min="5" max="10000">
    <div class="pro-preset-group">
      <button type="button" class="pro-preset-btn" data-kb="">Auto</button>
      <button type="button" class="pro-preset-btn" data-kb="20">20 KB</button>
      <button type="button" class="pro-preset-btn" data-kb="50">50 KB</button>
      <button type="button" class="pro-preset-btn" data-kb="100">100 KB</button>
      <button type="button" class="pro-preset-btn" data-kb="200">200 KB</button>
      <button type="button" class="pro-preset-btn" data-kb="500">500 KB</button>
    </div>`;
  compressBtn.parentNode.insertBefore(targetWrap, compressBtn);

  const targetKbInput = document.getElementById('targetKb');
  targetWrap.querySelectorAll('[data-kb]').forEach((b) => {
    b.addEventListener('click', () => {
      targetWrap.querySelectorAll('[data-kb]').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      targetKbInput.value = b.dataset.kb;
    });
  });

  qualityRange.addEventListener('input', () => {
    qualityVal.textContent = qualityRange.value + '%';
  });

  let files = [];
  let results = []; // { name, origSize, blob, url }

  function renderFileList() {
    fileListArea.innerHTML = files
      .map(
        (f, i) => `
      <div class="file-item">
        <span class="file-item__icon">🖼️</span>
        <span class="file-item__name">${ProCore.escapeHtml(f.name)}</span>
        <span class="file-item__size">${ProCore.formatBytes(f.size)}</span>
        <button type="button" class="file-item__remove" data-i="${i}">✕</button>
      </div>`
      )
      .join('');
    fileListArea.querySelectorAll('[data-i]').forEach((b) => {
      b.addEventListener('click', () => {
        files.splice(parseInt(b.dataset.i, 10), 1);
        results = [];
        downloadArea.style.display = 'none';
        renderFileList();
      });
    });
  }

  async function compressOne(file, q, fmt, maxW, targetKb) {
    const img = await ProCore.readImageFile(file);
    let w = img.width, h = img.height;
    if (maxW && maxW > 0 && w > maxW) {
      h = Math.round((h * maxW) / w);
      w = maxW;
    }
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const mime = fmt === 'same' ? (file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg') : fmt;
    if (mime === 'image/jpeg') { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(img, 0, 0, w, h);

    if (targetKb && targetKb > 0) {
      const targetBytes = targetKb * 1024;
      const encMime = mime === 'image/png' ? 'image/jpeg' : mime;
      let lo = 0.05, hi = 0.95, best = null;
      for (let step = 0; step < 8; step++) {
        const mid = (lo + hi) / 2;
        const b = await ProCore.canvasToBlob(c, encMime, mid);
        if (b.size <= targetBytes) { best = b; lo = mid; }
        else hi = mid;
      }
      if (!best) {
        // Also downscale progressively until under targetKB
        let scale = 0.85;
        let lastBlob = await ProCore.canvasToBlob(c, encMime, 0.5);
        while (lastBlob.size > targetBytes && scale > 0.2) {
          const tc = document.createElement('canvas');
          tc.width = Math.max(32, Math.round(w * scale));
          tc.height = Math.max(32, Math.round(h * scale));
          const tctx = tc.getContext('2d');
          if (encMime === 'image/jpeg') { tctx.fillStyle = '#fff'; tctx.fillRect(0, 0, tc.width, tc.height); }
          tctx.drawImage(img, 0, 0, tc.width, tc.height);
          lastBlob = await ProCore.canvasToBlob(tc, encMime, 0.65);
          scale -= 0.15;
        }
        best = lastBlob;
      }
      return { blob: best, ext: ProCore.extForMime(encMime) };
    }

    const blob = await ProCore.canvasToBlob(c, mime, q);
    return { blob, ext: ProCore.extForMime(mime) };
  }

  compressBtn.addEventListener('click', async () => {
    if (!files.length) return ProCore.toast('Upload at least one image first', 'warning');
    compressBtn.disabled = true;
    compressBtn.innerHTML = '<span class="spinner"></span> Compressing…';
    results = [];
    const q = parseInt(qualityRange.value, 10) / 100;
    const fmt = outputFormat.value;
    const maxW = parseInt(maxWidthInput.value, 10) || 0;
    const targetKb = parseInt(targetKbInput.value, 10) || 0;
    let totalOrig = 0, totalNew = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        ProCore.setProgress(previewBody, ((i + 1) / files.length) * 100, `Compressing ${files[i].name}…`);
        const f = files[i];
        totalOrig += f.size;
        const { blob, ext } = await compressOne(f, q, fmt, maxW, targetKb);
        totalNew += blob.size;
        results.push({
          name: `${ProCore.stripExt(f.name)}-compressed.${ext}`,
          origSize: f.size,
          blob,
          url: URL.createObjectURL(blob),
        });
      }

      const saved = totalOrig - totalNew;
      const pct = totalOrig ? Math.round((saved / totalOrig) * 100) : 0;
      sizeInfo.textContent = `${ProCore.formatBytes(totalNew)} (${pct > 0 ? '-' + pct + '%' : 'optimal'})`;

      previewBody.innerHTML = `
        <div class="pro-stat-grid">
          <div class="pro-stat-box"><div class="pro-stat-box__val">${ProCore.formatBytes(totalOrig)}</div><div class="pro-stat-box__lbl">Original</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val" style="color:#10b981;">${ProCore.formatBytes(totalNew)}</div><div class="pro-stat-box__lbl">Compressed</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val" style="color:#10b981;">${pct > 0 ? '-' + pct + '%' : '0%'}</div><div class="pro-stat-box__lbl">Saved</div></div>
        </div>
        <div class="pdf-thumb-grid">${results
          .map(
            (r) => `
          <div class="pdf-thumb-card" style="cursor:default;">
            <div class="pdf-thumb-stage"><img class="pdf-thumb-img" src="${r.url}" alt=""></div>
            <div class="pdf-thumb-label">${ProCore.escapeHtml(r.name)}</div>
            <div style="font-size:.72rem;color:#10b981;font-weight:700;">${ProCore.formatBytes(r.origSize)} → ${ProCore.formatBytes(r.blob.size)}</div>
            <a href="${r.url}" download="${ProCore.escapeHtml(r.name)}" class="btn btn--ghost btn--sm" style="width:100%;height:28px;font-size:.74rem;">⬇ Save</a>
          </div>`
          )
          .join('')}</div>`;
      downloadBtn.textContent = results.length > 1 ? `⬇️ Download All (${results.length}) as ZIP` : '⬇️ Download Compressed Image';
      downloadBtn.className = 'btn btn--success w-full';
      downloadArea.style.display = '';
      ProCore.toast(pct > 0 ? `Saved ${pct}% total!` : 'Compressed!', 'success');
    } catch (err) {
      previewBody.innerHTML = `<div class="status-msg status-msg--error">❌ Compression failed: ${ProCore.escapeHtml(err.message)}</div>`;
      ProCore.toast(err.message, 'error');
    } finally {
      compressBtn.disabled = false;
      compressBtn.textContent = '🗜️ Compress Images';
    }
  });

  downloadBtn.addEventListener('click', async () => {
    if (!results.length) return;
    if (results.length === 1) {
      ProCore.downloadBlob(results[0].blob, results[0].name);
      return;
    }
    const JSZip = await ProCore.loadJSZip();
    const zip = new JSZip();
    results.forEach((r) => zip.file(r.name, r.blob));
    ProCore.downloadBlob(await zip.generateAsync({ type: 'blob' }), 'compressed-images.zip');
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (list) => {
    files = [...files, ...list.filter((f) => f.type.startsWith('image/'))];
    if (files.length) {
      results = [];
      downloadArea.style.display = 'none';
      workspace.style.display = '';
      renderFileList();
      sizeInfo.textContent = `${files.length} image(s) queued`;
    }
  });
})();