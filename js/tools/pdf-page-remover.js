/**
 * pdf-page-remover.js — Visual PDF Page Remover with click-to-delete thumbnails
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
      <label class="form-label" for="remRange">Remove Pages by Range</label>
      <div style="display:flex;gap:6px;">
        <input type="text" class="form-input" id="remRange" placeholder="e.g. 2, 4-6">
        <button type="button" class="btn btn--ghost btn--sm" id="applyRemRange">Mark</button>
      </div>
    </div>
    <div class="pro-preset-group" style="margin-bottom:12px;">
      <button type="button" class="pro-preset-btn" id="remOdd">Delete Odd</button>
      <button type="button" class="pro-preset-btn" id="remEven">Delete Even</button>
      <button type="button" class="pro-preset-btn" id="remClear">Restore All</button>
    </div>
    <div id="remStats"></div>`;

  function render() {
    const removedCount = pages.filter((p) => p.remove).length;
    document.getElementById('remStats').innerHTML = `
      <div class="pro-stat-grid">
        <div class="pro-stat-box"><div class="pro-stat-box__val">${pages.length - removedCount}</div><div class="pro-stat-box__lbl">Keeping</div></div>
        <div class="pro-stat-box"><div class="pro-stat-box__val" style="color:#dc2626;">${removedCount}</div><div class="pro-stat-box__lbl">Deleting</div></div>
      </div>`;
    previewBody.innerHTML = `<div class="pdf-thumb-grid">${pages
      .map(
        (p, i) => `
      <div class="pdf-thumb-card ${p.remove ? 'removed' : ''}" data-i="${i}" style="cursor:pointer;">
        <div class="pdf-thumb-stage">
          <span class="pdf-thumb-badge">${i + 1}</span>
          ${p.remove ? `<div class="pdf-thumb-mark">✕</div>` : ''}
          <img class="pdf-thumb-img" src="${p.thumb}" alt="">
        </div>
        <div class="pdf-thumb-label">${p.remove ? 'Will Delete' : 'Keep'}</div>
      </div>`
      )
      .join('')}</div>`;
  }

  previewBody.addEventListener('click', (e) => {
    const card = e.target.closest('.pdf-thumb-card');
    if (!card) return;
    const i = parseInt(card.dataset.i, 10);
    pages[i].remove = !pages[i].remove;
    render();
  });

  document.getElementById('applyRemRange').addEventListener('click', () => {
    const idxs = ProCore.parsePageRanges(document.getElementById('remRange').value, pages.length);
    idxs.forEach((i) => { pages[i].remove = true; });
    render();
  });
  document.getElementById('remOdd').addEventListener('click', () => { pages.forEach((p, i) => { if (i % 2 === 0) p.remove = true; }); render(); });
  document.getElementById('remEven').addEventListener('click', () => { pages.forEach((p, i) => { if (i % 2 === 1) p.remove = true; }); render(); });
  document.getElementById('remClear').addEventListener('click', () => { pages.forEach((p) => { p.remove = false; }); render(); });

  processBtn.textContent = '🗑️ Remove Selected & Save';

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
        pages.push({ thumb: t.dataUrl, remove: false });
      }
      sizeInfo.textContent = `${pages.length} pages`;
      render();
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });

  processBtn.addEventListener('click', async () => {
    const keep = pages.map((p, i) => (p.remove ? -1 : i)).filter((i) => i >= 0);
    if (!keep.length) return ProCore.toast('You must keep at least 1 page!', 'warning');
    processBtn.disabled = true;
    try {
      const { PDFDocument } = await ProCore.loadPDFLib();
      const src = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, keep);
      copied.forEach((p) => out.addPage(p));
      const bytes = await out.save();
      window._trimmedPdf = new Blob([bytes], { type: 'application/pdf' });
      downloadArea.style.display = '';
      ProCore.toast(`Saved ${keep.length} page(s)!`, 'success');
    } finally {
      processBtn.disabled = false;
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._trimmedPdf) ProCore.downloadBlob(window._trimmedPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-trimmed.pdf`);
  });
})();