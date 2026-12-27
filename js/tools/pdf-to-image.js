/**
 * pdf-to-image.js — Pro PDF to Image Converter (PNG/JPG/WebP + DPI + ZIP)
 */
(function () {
  let pdfBytes = null, pdfJsDoc = null, currentFile = null;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <label class="form-label" for="imgFmt">Image Format</label>
      <select class="form-select" id="imgFmt">
        <option value="image/png">PNG (Lossless Crisp Text)</option>
        <option value="image/jpeg">JPG (Smaller Photos)</option>
        <option value="image/webp">WebP (Smallest Modern)</option>
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Resolution / DPI</label>
      <div class="pro-preset-group" id="dpiGroup">
        <button type="button" class="pro-preset-btn" data-s="1">72 DPI</button>
        <button type="button" class="pro-preset-btn active" data-s="2">150 DPI</button>
        <button type="button" class="pro-preset-btn" data-s="2.8">200 DPI</button>
        <button type="button" class="pro-preset-btn" data-s="4">300 DPI</button>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Quality (JPG/WebP) <span id="qVal">92%</span></label>
      <input type="range" class="form-range" id="imgQ" min="40" max="100" value="92">
    </div>
    <div class="form-group">
      <label class="form-label" for="pRange">Pages <span>(blank = all)</span></label>
      <input type="text" class="form-input" id="pRange" placeholder="e.g. 1-3, 5, odd">
    </div>`;

  let scale = 2;
  document.getElementById('dpiGroup').addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    document.querySelectorAll('#dpiGroup .pro-preset-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    scale = parseFloat(b.dataset.s);
  });
  document.getElementById('imgQ').addEventListener('input', (e) => {
    document.getElementById('qVal').textContent = e.target.value + '%';
  });

  processBtn.textContent = '🖼️ Convert PDF to Images';

  async function loadFile(file) {
    try {
      currentFile = file;
      window._pdfImagesZip = null;
      pdfBytes = new Uint8Array(await file.arrayBuffer());
      pdfJsDoc = await ProCore.openPDFJS(pdfBytes);
      sizeInfo.textContent = `${pdfJsDoc.numPages} pages · ${ProCore.formatBytes(file.size)}`;
      previewBody.innerHTML = `<div class="status-msg status-msg--info">${pdfJsDoc.numPages} page(s) ready. Choose format &amp; DPI and click Convert.</div>`;
      workspace.style.display = '';
      downloadArea.style.display = 'none';
    } catch (err) {
      workspace.style.display = '';
      const msg = err?.name === 'PasswordException'
        ? 'This PDF is password-protected. Please unlock it first using Unlock PDF.'
        : 'Could not load PDF: ' + (err?.message || 'Unknown error');
      previewBody.innerHTML = `<div class="status-msg status-msg--error">${ProCore.escapeHtml(msg)}</div>`;
      ProCore.toast(msg, 'error');
    }
  }

  processBtn.addEventListener('click', async () => {
    if (!pdfJsDoc) return;
    processBtn.disabled = true;
    processBtn.innerHTML = '<span class="spinner"></span> Rendering…';
    try {
      const mime = document.getElementById('imgFmt').value;
      const ext = ProCore.extForMime(mime);
      const q = parseInt(document.getElementById('imgQ').value, 10) / 100;
      const indices = ProCore.parsePageRanges(document.getElementById('pRange').value, pdfJsDoc.numPages);
      if (!indices.length) return ProCore.toast('No valid pages selected', 'warning');

      const base = ProCore.stripExt(currentFile?.name || 'page');
      const JSZip = await ProCore.loadJSZip();
      const zip = new JSZip();
      const cards = [];

      for (let i = 0; i < indices.length; i++) {
        const pn = indices[i] + 1;
        ProCore.setProgress(previewBody, ((i + 1) / indices.length) * 100, `Rendering page ${pn} (${i + 1}/${indices.length})…`);
        const page = await pdfJsDoc.getPage(pn);
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const blob = await ProCore.canvasToBlob(canvas, mime, q);
        const fname = `${base}-page-${pn}.${ext}`;
        zip.file(fname, blob);
        const url = URL.createObjectURL(blob);
        cards.push(`<div class="pdf-thumb-card" style="cursor:default;">
          <div class="pdf-thumb-stage"><span class="pdf-thumb-badge">p.${pn}</span><img class="pdf-thumb-img" src="${url}" alt=""></div>
          <div class="pdf-thumb-label">${ProCore.formatBytes(blob.size)}</div>
          <a href="${url}" download="${fname}" class="btn btn--ghost btn--sm" style="width:100%;height:28px;font-size:.74rem;">⬇ Save</a>
        </div>`);
      }

      previewBody.innerHTML = `<div class="pdf-thumb-grid">${cards.join('')}</div>`;
      window._pdfImagesZip = await zip.generateAsync({ type: 'blob' });
      downloadBtn.textContent = `⬇️ Download All (${indices.length}) as ZIP`;
      downloadArea.style.display = '';
      ProCore.toast(`Converted ${indices.length} page(s) to ${ext.toUpperCase()}!`, 'success');
    } catch (err) {
      previewBody.innerHTML = `<div class="status-msg status-msg--error">Conversion failed: ${ProCore.escapeHtml(err.message)}</div>`;
      ProCore.toast('Conversion failed: ' + err.message, 'error');
    } finally {
      processBtn.disabled = false;
      processBtn.textContent = 'Convert PDF to Images';
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._pdfImagesZip) {
      ProCore.downloadBlob(window._pdfImagesZip, `${ProCore.stripExt(currentFile?.name || 'pdf')}-images.zip`);
    }
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();