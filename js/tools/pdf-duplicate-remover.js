/**
 * pdf-duplicate-remover.js — Smart Duplicate Page Detector & Remover
 * Uses fast perceptual grayscale signature + adjustable similarity threshold.
 * Fixed local PDF.js worker!
 */
(function () {
  let pdfBytes = null, currentFile = null, pageData = [];
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <label class="form-label">Similarity Threshold <span id="simVal">97%</span></label>
      <input type="range" class="form-range" id="simThresh" min="80" max="100" value="97">
      <small class="text-muted" style="font-size:.76rem;">Higher = stricter (exact duplicates only). Lower = detects near-identical scans.</small>
    </div>
    <div id="dupSummary"></div>`;

  document.getElementById('simThresh').addEventListener('input', (e) => {
    document.getElementById('simVal').textContent = e.target.value + '%';
    if (pageData.length) detectDuplicates();
  });

  function fingerprint(canvas) {
    const tmp = document.createElement('canvas');
    tmp.width = 16; tmp.height = 16;
    const ctx = tmp.getContext('2d');
    ctx.drawImage(canvas, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data;
    const vec = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      vec[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    }
    return vec;
  }

  function similarity(a, b) {
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff += Math.abs(a[i] - b[i]);
    return 100 - (diff / (a.length * 255)) * 100;
  }

  function detectDuplicates() {
    const thresh = parseInt(document.getElementById('simThresh').value, 10);
    const kept = [];
    pageData.forEach((p) => { p.isDup = false; p.dupOf = null; });
    for (const p of pageData) {
      const match = kept.find((k) => similarity(k.fp, p.fp) >= thresh);
      if (match) { p.isDup = true; p.dupOf = match.pageNum; }
      else kept.push(p);
    }
    renderGrid();
  }

  function renderGrid() {
    const dups = pageData.filter((p) => p.isDup).length;
    document.getElementById('dupSummary').innerHTML = `
      <div class="pro-stat-grid">
        <div class="pro-stat-box"><div class="pro-stat-box__val">${pageData.length}</div><div class="pro-stat-box__lbl">Total</div></div>
        <div class="pro-stat-box"><div class="pro-stat-box__val" style="color:${dups ? '#dc2626' : '#10b981'};">${dups}</div><div class="pro-stat-box__lbl">Duplicates</div></div>
      </div>`;
    previewBody.innerHTML = `<div class="pdf-thumb-grid">${pageData
      .map(
        (p, idx) => `
      <div class="pdf-thumb-card ${p.isDup ? 'removed' : ''}" data-idx="${idx}" style="cursor:pointer;">
        <div class="pdf-thumb-stage">
          <span class="pdf-thumb-badge">${p.pageNum}</span>
          ${p.isDup ? `<div class="pdf-thumb-mark">DUP</div>` : ''}
          <img class="pdf-thumb-img" src="${p.thumb}" alt="">
        </div>
        <div class="pdf-thumb-label">${p.isDup ? `Matches p.${p.dupOf}` : 'Keep'}</div>
      </div>`
      )
      .join('')}</div>`;
    previewBody.querySelectorAll('.pdf-thumb-card').forEach((card) => {
      card.addEventListener('click', () => {
        const i = parseInt(card.dataset.idx, 10);
        pageData[i].isDup = !pageData[i].isDup;
        renderGrid();
      });
    });
  }

  processBtn.textContent = '🧹 Remove Duplicates & Save';

  async function loadFile(file) {
    try {
      currentFile = file;
      pdfBytes = new Uint8Array(await file.arrayBuffer());
      workspace.style.display = '';
      downloadArea.style.display = 'none';
      const pdfJsDoc = await ProCore.openPDFJS(pdfBytes);
      pageData = [];
      for (let i = 1; i <= pdfJsDoc.numPages; i++) {
        ProCore.setProgress(previewBody, (i / pdfJsDoc.numPages) * 100, `Scanning page ${i}/${pdfJsDoc.numPages} for duplicates…`);
        const t = await ProCore.renderPageThumb(pdfJsDoc, i, 150);
        pageData.push({ pageNum: i, thumb: t.dataUrl, fp: fingerprint(t.canvas), isDup: false, dupOf: null });
      }
      sizeInfo.textContent = `${pdfJsDoc.numPages} pages scanned`;
      detectDuplicates();
    } catch (err) {
      ProCore.toast('Scan failed: ' + err.message, 'error');
    }
  }

  processBtn.addEventListener('click', async () => {
    if (!pdfBytes || !pageData.length) return;
    processBtn.disabled = true;
    try {
      const keepIndices = pageData.filter((p) => !p.isDup).map((p) => p.pageNum - 1);
      if (!keepIndices.length) return ProCore.toast('Cannot remove every page!', 'warning');
      const { PDFDocument } = await ProCore.loadPDFLib();
      const src = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, keepIndices);
      copied.forEach((p) => out.addPage(p));
      const bytes = await out.save();
      window._dedupPdf = new Blob([bytes], { type: 'application/pdf' });
      downloadArea.style.display = '';
      ProCore.toast(`Removed ${pageData.length - keepIndices.length} duplicate page(s)!`, 'success');
    } finally {
      processBtn.disabled = false;
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._dedupPdf) ProCore.downloadBlob(window._dedupPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-unique.pdf`);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();
