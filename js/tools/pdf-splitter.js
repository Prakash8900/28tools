/**
 * pdf-splitter.js — Pro PDF Splitter with visual page selection,
 * range extraction, fixed-size chunks, every-page split, and ZIP export.
 */
(function () {
  let currentFile = null;
  let pdfBytes = null;
  let totalPages = 0;
  let selected = new Set();
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <label class="form-label">Split Mode</label>
      <div class="pro-preset-group" id="splitModeGroup">
        <button type="button" class="pro-preset-btn active" data-mode="range">Extract Range</button>
        <button type="button" class="pro-preset-btn" data-mode="every">Every N Pages</button>
        <button type="button" class="pro-preset-btn" data-mode="each">All Separate</button>
      </div>
    </div>
    <div class="form-group" id="rangeWrap">
      <label class="form-label" for="pageRange">Page Range <span>(or click thumbnails)</span></label>
      <input type="text" class="form-input" id="pageRange" placeholder="e.g. 1-3, 5, odd, even">
      <div class="pro-preset-group">
        <button type="button" class="pro-preset-btn" id="selOddBtn">Odd</button>
        <button type="button" class="pro-preset-btn" id="selEvenBtn">Even</button>
        <button type="button" class="pro-preset-btn" id="selAllBtn">All</button>
        <button type="button" class="pro-preset-btn" id="selClearBtn">Clear</button>
      </div>
    </div>
    <div class="form-group" id="everyWrap" style="display:none;">
      <label class="form-label" for="chunkSize">Pages per Split PDF</label>
      <input type="number" class="form-input" id="chunkSize" min="1" value="2">
    </div>`;

  let splitMode = 'range';
  document.getElementById('splitModeGroup').addEventListener('click', (e) => {
    const b = e.target.closest('.pro-preset-btn');
    if (!b) return;
    document.querySelectorAll('#splitModeGroup .pro-preset-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    splitMode = b.dataset.mode;
    document.getElementById('rangeWrap').style.display = splitMode === 'range' ? '' : 'none';
    document.getElementById('everyWrap').style.display = splitMode === 'every' ? '' : 'none';
  });

  function syncInputFromSelection() {
    const sorted = Array.from(selected).sort((a, b) => a - b).map((i) => i + 1);
    document.getElementById('pageRange').value = sorted.join(', ');
    previewBody.querySelectorAll('.pdf-thumb-card').forEach((card) => {
      const idx = parseInt(card.dataset.idx, 10);
      card.classList.toggle('selected', selected.has(idx));
    });
  }

  document.getElementById('selOddBtn').addEventListener('click', () => { selected = new Set(ProCore.parsePageRanges('odd', totalPages)); syncInputFromSelection(); });
  document.getElementById('selEvenBtn').addEventListener('click', () => { selected = new Set(ProCore.parsePageRanges('even', totalPages)); syncInputFromSelection(); });
  document.getElementById('selAllBtn').addEventListener('click', () => { selected = new Set(Array.from({ length: totalPages }, (_, i) => i)); syncInputFromSelection(); });
  document.getElementById('selClearBtn').addEventListener('click', () => { selected.clear(); syncInputFromSelection(); });
  document.getElementById('pageRange').addEventListener('input', (e) => {
    selected = new Set(ProCore.parsePageRanges(e.target.value, totalPages));
    previewBody.querySelectorAll('.pdf-thumb-card').forEach((card) => {
      card.classList.toggle('selected', selected.has(parseInt(card.dataset.idx, 10)));
    });
  });

  processBtn.textContent = '✂️ Split PDF';

  async function loadFile(file) {
    try {
      currentFile = file;
      window._splitResult = null;
      pdfBytes = new Uint8Array(await file.arrayBuffer());
      workspace.style.display = '';
      downloadArea.style.display = 'none';
      const pdfJsDoc = await ProCore.openPDFJS(pdfBytes);
      totalPages = pdfJsDoc.numPages;
      selected = new Set();
      sizeInfo.textContent = `${totalPages} pages · ${ProCore.formatBytes(file.size)}`;

      let cards = '';
      for (let i = 1; i <= totalPages; i++) {
        ProCore.setProgress(previewBody, (i / totalPages) * 100, `Rendering page thumbnails (${i}/${totalPages})…`);
        const thumb = await ProCore.renderPageThumb(pdfJsDoc, i, 140);
        cards += `<div class="pdf-thumb-card" data-idx="${i - 1}" style="cursor:pointer;">
          <div class="pdf-thumb-stage"><span class="pdf-thumb-badge">${i}</span><img class="pdf-thumb-img" src="${thumb.dataUrl}" alt="Page ${i}"></div>
          <div class="pdf-thumb-label">Page ${i}</div>
        </div>`;
      }
      previewBody.innerHTML = `<div class="pdf-thumb-grid">${cards}</div>`;
      previewBody.querySelectorAll('.pdf-thumb-card').forEach((card) => {
        card.addEventListener('click', () => {
          const idx = parseInt(card.dataset.idx, 10);
          if (selected.has(idx)) selected.delete(idx);
          else selected.add(idx);
          syncInputFromSelection();
        });
      });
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
    if (!pdfBytes) return;
    processBtn.disabled = true;
    processBtn.innerHTML = '<span class="spinner"></span> Splitting…';
    try {
      const { PDFDocument } = await ProCore.loadPDFLib();
      const src = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const base = ProCore.stripExt(currentFile?.name || 'split');

      if (splitMode === 'range') {
        const indices = ProCore.parsePageRanges(document.getElementById('pageRange').value, totalPages, { preserveOrder: true });
        if (!indices.length) {
          ProCore.toast('Select pages or enter a valid range', 'warning');
          return;
        }
        const out = await PDFDocument.create();
        const copied = await out.copyPages(src, indices);
        copied.forEach((p) => out.addPage(p));
        const bytes = await out.save();
        window._splitResult = { blob: new Blob([bytes], { type: 'application/pdf' }), name: `${base}-extracted.pdf` };
        ProCore.toast(`Extracted ${indices.length} page(s)!`, 'success');
      } else {
        const JSZip = await ProCore.loadJSZip();
        const zip = new JSZip();
        const chunk = splitMode === 'each' ? 1 : Math.max(1, parseInt(document.getElementById('chunkSize').value, 10) || 1);
        let part = 1;
        for (let i = 0; i < totalPages; i += chunk) {
          const idxs = [];
          for (let j = i; j < Math.min(totalPages, i + chunk); j++) idxs.push(j);
          const out = await PDFDocument.create();
          const copied = await out.copyPages(src, idxs);
          copied.forEach((p) => out.addPage(p));
          const bytes = await out.save();
          zip.file(`${base}-part-${part}.pdf`, bytes);
          part++;
        }
        const blob = await zip.generateAsync({ type: 'blob' });
        window._splitResult = { blob, name: `${base}-split.zip` };
        ProCore.toast(`Created ${part - 1} PDF files in ZIP!`, 'success');
      }
      downloadBtn.textContent = window._splitResult.name.endsWith('.zip') ? '⬇️ Download ZIP Archive' : '⬇️ Download Split PDF';
      downloadArea.style.display = '';
    } catch (err) {
      previewBody.innerHTML = `<div class="status-msg status-msg--error">Split failed: ${ProCore.escapeHtml(err.message)}</div>`;
      ProCore.toast('Split failed: ' + err.message, 'error');
    } finally {
      processBtn.disabled = false;
      processBtn.textContent = 'Split PDF';
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._splitResult) ProCore.downloadBlob(window._splitResult.blob, window._splitResult.name);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();