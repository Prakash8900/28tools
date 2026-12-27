/**
 * pdf-compressor.js — iLovePDF-style PDF Compressor Pro
 * Presets: Extreme / Recommended / Less Compression, Custom DPI & Quality,
 * Grayscale toggle, real progress bar, and smart size comparison.
 */
(function () {
  let currentFile = null;
  let pdfBytes = null;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <label class="form-label">Compression Level (iLovePDF Presets)</label>
      <div class="pro-preset-group" id="compPresets">
        <button type="button" class="pro-preset-btn" data-q="35" data-s="1.0">🔥 Extreme (Smallest)</button>
        <button type="button" class="pro-preset-btn active" data-q="60" data-s="1.35">⭐ Recommended</button>
        <button type="button" class="pro-preset-btn" data-q="82" data-s="1.75">✨ High Quality</button>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Image Quality <span id="qVal">60%</span></label>
      <input type="range" class="form-range" id="pdfQuality" min="15" max="95" value="60">
    </div>
    <div class="form-group">
      <label class="form-label">Resolution Scale <span id="sVal">1.35×</span></label>
      <input type="range" class="form-range" id="pdfScale" min="0.6" max="2.5" step="0.05" value="1.35">
    </div>
    <div class="form-group">
      <label class="toggle-switch"><input type="checkbox" id="pdfGray"><div class="toggle-track"></div><span class="toggle-label">Convert to Grayscale (Extra 30–50% smaller)</span></label>
    </div>`;

  const qInput = document.getElementById('pdfQuality');
  const sInput = document.getElementById('pdfScale');
  qInput.addEventListener('input', () => { document.getElementById('qVal').textContent = qInput.value + '%'; });
  sInput.addEventListener('input', () => { document.getElementById('sVal').textContent = parseFloat(sInput.value).toFixed(2) + '×'; });

  document.getElementById('compPresets').addEventListener('click', (e) => {
    const b = e.target.closest('.pro-preset-btn');
    if (!b) return;
    document.querySelectorAll('#compPresets .pro-preset-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    qInput.value = b.dataset.q;
    sInput.value = b.dataset.s;
    document.getElementById('qVal').textContent = qInput.value + '%';
    document.getElementById('sVal').textContent = parseFloat(sInput.value).toFixed(2) + '×';
  });

  processBtn.textContent = '🗜️ Compress PDF';

  async function loadFile(file) {
    currentFile = file;
    pdfBytes = new Uint8Array(await file.arrayBuffer());
    sizeInfo.textContent = ProCore.formatBytes(file.size);
    previewBody.innerHTML = `<div class="status-msg status-msg--info">ℹ️ Ready to compress <strong>${ProCore.escapeHtml(file.name)}</strong> (${ProCore.formatBytes(file.size)}). Pick a preset and click Compress.</div>`;
    workspace.style.display = '';
    downloadArea.style.display = 'none';
  }

  processBtn.addEventListener('click', async () => {
    if (!pdfBytes) return;
    processBtn.disabled = true;
    processBtn.innerHTML = '<span class="spinner"></span> Compressing…';
    try {
      const quality = parseInt(qInput.value, 10) / 100;
      const scale = parseFloat(sInput.value);
      const grayscale = document.getElementById('pdfGray').checked;

      const { PDFDocument } = await ProCore.loadPDFLib();
      const pdfJsDoc = await ProCore.openPDFJS(pdfBytes);
      const newDoc = await PDFDocument.create();

      for (let i = 1; i <= pdfJsDoc.numPages; i++) {
        ProCore.setProgress(previewBody, (i / pdfJsDoc.numPages) * 100, `Compressing page ${i} / ${pdfJsDoc.numPages}…`);
        const page = await pdfJsDoc.getPage(i);
        const vp1 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        const ctx = canvas.getContext('2d', { willReadFrequently: grayscale });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;

        if (grayscale) {
          const idata = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const d = idata.data;
          for (let p = 0; p < d.length; p += 4) {
            const g = Math.round(0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]);
            d[p] = g; d[p + 1] = g; d[p + 2] = g;
          }
          ctx.putImageData(idata, 0, 0);
        }

        const imgBytes = await (await ProCore.canvasToBlob(canvas, 'image/jpeg', quality)).arrayBuffer();
        const img = await newDoc.embedJpg(imgBytes);
        const outPage = newDoc.addPage([vp1.width, vp1.height]);
        outPage.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
      }

      const outBytes = await newDoc.save({ useObjectStreams: true });
      const blob = new Blob([outBytes], { type: 'application/pdf' });
      const origSize = currentFile.size;
      const saved = origSize - blob.size;
      const pct = Math.round((saved / origSize) * 100);

      // Smart guard: keep original if recompression didn't reduce size
      const useOrig = saved <= 0;
      window._compressedPdf = useOrig ? new Blob([pdfBytes], { type: 'application/pdf' }) : blob;

      previewBody.innerHTML = `
        <div class="pro-stat-grid">
          <div class="pro-stat-box"><div class="pro-stat-box__val">${ProCore.formatBytes(origSize)}</div><div class="pro-stat-box__lbl">Original</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val" style="color:#10b981;">${ProCore.formatBytes(window._compressedPdf.size)}</div><div class="pro-stat-box__lbl">Compressed</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val" style="color:${pct > 0 ? '#10b981' : '#f59e0b'};">${pct > 0 ? '-' + pct + '%' : '0%'}</div><div class="pro-stat-box__lbl">Saved</div></div>
        </div>
        <div class="status-msg status-msg--${useOrig ? 'info' : 'success'}">
          ${useOrig ? 'ℹ️ This PDF is already very compact! Original kept to prevent bloating. Try Extreme preset or Grayscale.' : `✅ Compressed ${pdfJsDoc.numPages} page(s)! Saved ${ProCore.formatBytes(saved)} (${pct}% smaller).`}
        </div>`;
      sizeInfo.textContent = `${ProCore.formatBytes(window._compressedPdf.size)} (${pct > 0 ? pct + '% smaller' : 'optimal'})`;
      downloadArea.style.display = '';
      ProCore.toast(pct > 0 ? `Saved ${pct}%!` : 'Already optimal!', 'success');
    } catch (err) {
      previewBody.innerHTML = `<div class="status-msg status-msg--error">❌ Compression failed: ${ProCore.escapeHtml(err.message)}</div>`;
      ProCore.toast('Compression failed', 'error');
    } finally {
      processBtn.disabled = false;
      processBtn.textContent = '🗜️ Compress PDF';
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._compressedPdf) {
      ProCore.downloadBlob(window._compressedPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-compressed.pdf`);
    }
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();