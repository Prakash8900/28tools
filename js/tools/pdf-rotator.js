/**
 * pdf-rotator.js — Visual PDF Page Rotator (per-page & batch ±90°/180°)
 */
(function () {
  let pdfBytes = null, currentFile = null, pages = [];
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <label class="form-label">Batch Rotate</label>
      <div class="pro-preset-group">
        <button type="button" class="pro-preset-btn" id="allL">↺ All -90°</button>
        <button type="button" class="pro-preset-btn" id="allR">↻ All +90°</button>
        <button type="button" class="pro-preset-btn" id="all180">⟳ All 180°</button>
        <button type="button" class="pro-preset-btn" id="oddR">Odd +90°</button>
        <button type="button" class="pro-preset-btn" id="evenR">Even +90°</button>
        <button type="button" class="pro-preset-btn" id="rotReset">Reset</button>
      </div>
    </div>
    <p class="text-muted" style="font-size:.82rem;">Or use the buttons under each page thumbnail to rotate individual pages.</p>`;

  const render = () => {
    previewBody.innerHTML = `<div class="pdf-thumb-grid">${pages
      .map(
        (p, i) => `
      <div class="pdf-thumb-card" style="cursor:default;">
        <div class="pdf-thumb-stage">
          <span class="pdf-thumb-badge">${i + 1}${p.rot ? ` · ${p.rot}°` : ''}</span>
          <img class="pdf-thumb-img" src="${p.thumb}" alt="" style="transform:rotate(${p.rot}deg);">
        </div>
        <div class="pdf-thumb-actions">
          <button type="button" class="pdf-thumb-btn" data-op="L" data-i="${i}">↺</button>
          <button type="button" class="pdf-thumb-btn" data-op="R" data-i="${i}">↻</button>
          <button type="button" class="pdf-thumb-btn" data-op="180" data-i="${i}">⟳</button>
        </div>
      </div>`
      )
      .join('')}</div>`;
  };

  previewBody.addEventListener('click', (e) => {
    const b = e.target.closest('[data-op]');
    if (!b) return;
    const i = parseInt(b.dataset.i, 10);
    const delta = b.dataset.op === 'L' ? -90 : b.dataset.op === '180' ? 180 : 90;
    pages[i].rot = (pages[i].rot + delta + 360) % 360;
    render();
  });

  document.getElementById('allL').addEventListener('click', () => { pages.forEach((p) => { p.rot = (p.rot + 270) % 360; }); render(); });
  document.getElementById('allR').addEventListener('click', () => { pages.forEach((p) => { p.rot = (p.rot + 90) % 360; }); render(); });
  document.getElementById('all180').addEventListener('click', () => { pages.forEach((p) => { p.rot = (p.rot + 180) % 360; }); render(); });
  document.getElementById('oddR').addEventListener('click', () => { pages.forEach((p, i) => { if (i % 2 === 0) p.rot = (p.rot + 90) % 360; }); render(); });
  document.getElementById('evenR').addEventListener('click', () => { pages.forEach((p, i) => { if (i % 2 === 1) p.rot = (p.rot + 90) % 360; }); render(); });
  document.getElementById('rotReset').addEventListener('click', () => { pages.forEach((p) => { p.rot = 0; }); render(); });

  processBtn.textContent = '🔄 Save Rotated PDF';

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      currentFile = files[0];
      pdfBytes = new Uint8Array(await currentFile.arrayBuffer());
      workspace.style.display = '';
      downloadArea.style.display = 'none';
      const jsDoc = await ProCore.openPDFJS(pdfBytes);
      pages = [];
      for (let i = 1; i <= jsDoc.numPages; i++) {
        ProCore.setProgress(previewBody, (i / jsDoc.numPages) * 100, `Loading page ${i}/${jsDoc.numPages}…`);
        const t = await ProCore.renderPageThumb(jsDoc, i, 140);
        pages.push({ thumb: t.dataUrl, rot: 0 });
      }
      sizeInfo.textContent = `${pages.length} pages`;
      render();
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });

  processBtn.addEventListener('click', async () => {
    if (!pdfBytes) return;
    processBtn.disabled = true;
    try {
      const { PDFDocument, degrees } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      doc.getPages().forEach((page, i) => {
        if (pages[i]?.rot) page.setRotation(degrees(((page.getRotation().angle || 0) + pages[i].rot) % 360));
      });
      const bytes = await doc.save();
      window._rotatedPdf = new Blob([bytes], { type: 'application/pdf' });
      downloadArea.style.display = '';
      ProCore.toast('Rotated PDF ready!', 'success');
    } finally {
      processBtn.disabled = false;
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._rotatedPdf) ProCore.downloadBlob(window._rotatedPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-rotated.pdf`);
  });
})();