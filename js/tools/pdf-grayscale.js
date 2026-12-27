/**
 * pdf-grayscale.js — Pro PDF Grayscale & B&W Document Scanner Mode
 * Fixed local PDF.js worker!
 */
(function () {
  let pdfBytes = null, currentFile = null;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <label class="form-label">Conversion Mode</label>
      <select class="form-select" id="grayMode">
        <option value="gray">Smooth Grayscale (Best for photos &amp; print)</option>
        <option value="scan">Crisp B&amp;W Document Scan (Saves maximum ink)</option>
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Contrast Boost <span id="cVal">115%</span></label>
      <input type="range" class="form-range" id="grayContrast" min="80" max="180" value="115">
    </div>
    <div class="form-group">
      <label class="form-label">Output Quality <span id="qVal">78%</span></label>
      <input type="range" class="form-range" id="grayQ" min="40" max="95" value="78">
    </div>`;

  document.getElementById('grayContrast').addEventListener('input', (e) => { document.getElementById('cVal').textContent = e.target.value + '%'; });
  document.getElementById('grayQ').addEventListener('input', (e) => { document.getElementById('qVal').textContent = e.target.value + '%'; });

  processBtn.textContent = '⚫ Convert to Grayscale PDF';

  async function loadFile(file) {
    currentFile = file;
    pdfBytes = new Uint8Array(await file.arrayBuffer());
    sizeInfo.textContent = ProCore.formatBytes(file.size);
    previewBody.innerHTML = `<div class="status-msg status-msg--info">ℹ️ Ready to convert <strong>${ProCore.escapeHtml(file.name)}</strong></div>`;
    workspace.style.display = '';
    downloadArea.style.display = 'none';
  }

  processBtn.addEventListener('click', async () => {
    if (!pdfBytes) return;
    processBtn.disabled = true;
    processBtn.innerHTML = '<span class="spinner"></span> Converting…';
    try {
      const mode = document.getElementById('grayMode').value;
      const contrast = parseInt(document.getElementById('grayContrast').value, 10) / 100;
      const q = parseInt(document.getElementById('grayQ').value, 10) / 100;
      const { PDFDocument } = await ProCore.loadPDFLib();
      const pdfJsDoc = await ProCore.openPDFJS(pdfBytes);
      const outDoc = await PDFDocument.create();

      for (let i = 1; i <= pdfJsDoc.numPages; i++) {
        ProCore.setProgress(previewBody, (i / pdfJsDoc.numPages) * 100, `Converting page ${i} / ${pdfJsDoc.numPages}…`);
        const page = await pdfJsDoc.getPage(i);
        const vp1 = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: 1.75 });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, vp.width, vp.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;

        const imgData = ctx.getImageData(0, 0, vp.width, vp.height);
        const d = imgData.data;
        for (let p = 0; p < d.length; p += 4) {
          let lum = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
          lum = Math.max(0, Math.min(255, (lum - 128) * contrast + 128));
          if (mode === 'scan') lum = lum > 175 ? 255 : lum < 95 ? 0 : lum;
          d[p] = lum; d[p + 1] = lum; d[p + 2] = lum;
        }
        ctx.putImageData(imgData, 0, 0);

        const jpgBytes = await (await ProCore.canvasToBlob(canvas, 'image/jpeg', q)).arrayBuffer();
        const img = await outDoc.embedJpg(jpgBytes);
        const outP = outDoc.addPage([vp1.width, vp1.height]);
        outP.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
      }

      const outBytes = await outDoc.save();
      const blob = new Blob([outBytes], { type: 'application/pdf' });
      window._grayPdf = blob;
      previewBody.innerHTML = `<div class="status-msg status-msg--success">✅ Converted ${pdfJsDoc.numPages} pages to ${mode === 'scan' ? 'crisp B&W scan' : 'grayscale'}! Size: ${ProCore.formatBytes(blob.size)}</div>`;
      sizeInfo.textContent = ProCore.formatBytes(blob.size);
      downloadArea.style.display = '';
      ProCore.toast('Grayscale PDF ready!', 'success');
    } catch (err) {
      previewBody.innerHTML = `<div class="status-msg status-msg--error">❌ ${ProCore.escapeHtml(err.message)}</div>`;
    } finally {
      processBtn.disabled = false;
      processBtn.textContent = '⚫ Convert to Grayscale PDF';
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._grayPdf) ProCore.downloadBlob(window._grayPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-grayscale.pdf`);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();
