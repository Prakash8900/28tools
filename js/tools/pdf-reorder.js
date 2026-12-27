/**
 * pdf-reorder.js — Visual Drag-and-Drop PDF Page Reorder
 */
(function () {
  let pdfBytes = null, currentFile = null, items = [], dragIdx = null;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <p class="text-muted" style="font-size:.85rem;margin-bottom:10px;">Drag page thumbnails to reorder your PDF visually.</p>
    <div class="pro-preset-group">
      <button type="button" class="pro-preset-btn" id="revOrd">⇄ Reverse Order</button>
      <button type="button" class="pro-preset-btn" id="oddEvenOrd">Odd → Even</button>
      <button type="button" class="pro-preset-btn" id="resetOrd">↺ Reset</button>
    </div>`;

  function render() {
    previewBody.innerHTML = `<div class="pdf-thumb-grid">${items
      .map(
        (it, i) => `
      <div class="pdf-thumb-card" draggable="true" data-idx="${i}">
        <div class="pdf-thumb-stage">
          <span class="pdf-thumb-badge">#${i + 1}</span>
          <img class="pdf-thumb-img" src="${it.thumb}" alt="">
        </div>
        <div class="pdf-thumb-label">Original p.${it.orig + 1}</div>
        <div class="pdf-thumb-actions">
          <button type="button" class="pdf-thumb-btn" data-mv="-1" data-idx="${i}" ${i === 0 ? 'disabled' : ''}>←</button>
          <button type="button" class="pdf-thumb-btn" data-mv="1" data-idx="${i}" ${i === items.length - 1 ? 'disabled' : ''}>→</button>
        </div>
      </div>`
      )
      .join('')}</div>`;

    previewBody.querySelectorAll('.pdf-thumb-card').forEach((card) => {
      const idx = parseInt(card.dataset.idx, 10);
      card.addEventListener('dragstart', () => { dragIdx = idx; card.classList.add('dragging'); });
      card.addEventListener('dragend', () => { card.classList.remove('dragging'); previewBody.querySelectorAll('.drag-target').forEach((e) => e.classList.remove('drag-target')); });
      card.addEventListener('dragover', (e) => { e.preventDefault(); if (dragIdx !== idx) card.classList.add('drag-target'); });
      card.addEventListener('dragleave', () => card.classList.remove('drag-target'));
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-target');
        if (dragIdx === null || dragIdx === idx) return;
        const [moved] = items.splice(dragIdx, 1);
        items.splice(idx, 0, moved);
        dragIdx = null;
        render();
      });
    });
  }

  previewBody.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mv]');
    if (!b) return;
    const i = parseInt(b.dataset.idx, 10);
    const d = parseInt(b.dataset.mv, 10);
    const target = i + d;
    if (target < 0 || target >= items.length) return;
    [items[i], items[target]] = [items[target], items[i]];
    render();
  });

  document.getElementById('revOrd').addEventListener('click', () => { items.reverse(); render(); });
  document.getElementById('oddEvenOrd').addEventListener('click', () => {
    const odd = items.filter((_, i) => i % 2 === 0);
    const even = items.filter((_, i) => i % 2 === 1);
    items = [...odd, ...even];
    render();
  });
  document.getElementById('resetOrd').addEventListener('click', () => { items.sort((a, b) => a.orig - b.orig); render(); });

  processBtn.textContent = '🔀 Save Reordered PDF';

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      currentFile = files[0];
      pdfBytes = new Uint8Array(await currentFile.arrayBuffer());
      workspace.style.display = '';
      downloadArea.style.display = 'none';
      const jsDoc = await ProCore.openPDFJS(pdfBytes);
      items = [];
      for (let i = 1; i <= jsDoc.numPages; i++) {
        ProCore.setProgress(previewBody, (i / jsDoc.numPages) * 100, `Rendering page ${i}/${jsDoc.numPages}…`);
        const t = await ProCore.renderPageThumb(jsDoc, i, 140);
        items.push({ orig: i - 1, thumb: t.dataUrl });
      }
      sizeInfo.textContent = `${items.length} pages`;
      render();
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });

  processBtn.addEventListener('click', async () => {
    if (!pdfBytes) return;
    processBtn.disabled = true;
    try {
      const { PDFDocument } = await ProCore.loadPDFLib();
      const src = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const out = await PDFDocument.create();
      const copied = await out.copyPages(src, items.map((it) => it.orig));
      copied.forEach((p) => out.addPage(p));
      const bytes = await out.save();
      window._reorderedPdf = new Blob([bytes], { type: 'application/pdf' });
      downloadArea.style.display = '';
      ProCore.toast('Reordered PDF saved!', 'success');
    } finally {
      processBtn.disabled = false;
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._reorderedPdf) ProCore.downloadBlob(window._reorderedPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-reordered.pdf`);
  });
})();