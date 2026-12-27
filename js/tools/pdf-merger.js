/**
 * pdf-merger.js — Pro PDF Merger with page counts, per-file range,
 * drag-and-drop reorder, thumbnails, sort A-Z / reverse, and local pdf-lib.
 */
(function () {
  let files = []; // { file, bytes, pageCount, thumb, range }
  let dragIdx = null;
  const fileInput = document.getElementById('fileInput');
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  fileInput.setAttribute('multiple', '');
  document.getElementById('toolControls').innerHTML = `
    <div class="pro-toolbar">
      <button type="button" class="btn btn--ghost btn--sm" id="addMoreMerge">➕ Add PDFs</button>
      <button type="button" class="btn btn--ghost btn--sm" id="sortAZ">A→Z</button>
      <button type="button" class="btn btn--ghost btn--sm" id="reverseMerge">⇄ Reverse</button>
      <button type="button" class="btn btn--ghost btn--sm" id="clearMerge">🗑 Clear</button>
    </div>
    <p class="text-muted" style="font-size:.82rem;margin-bottom:8px;">Drag to reorder files. Optional page range per file (e.g. <code>1-3, 5, odd</code>).</p>
    <div id="fileListArea" class="file-list"></div>`;

  function clearMergedOutput() {
    window._mergedPdf = null;
    downloadArea.style.display = 'none';
  }

  document.getElementById('addMoreMerge').addEventListener('click', () => fileInput.click());
  document.getElementById('sortAZ').addEventListener('click', () => { files.sort((a, b) => a.file.name.localeCompare(b.file.name)); clearMergedOutput(); renderList(); });
  document.getElementById('reverseMerge').addEventListener('click', () => { files.reverse(); clearMergedOutput(); renderList(); });
  document.getElementById('clearMerge').addEventListener('click', () => { files = []; clearMergedOutput(); renderList(); });

  async function loadFiles(fileList) {
    const pdfs = fileList.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (!pdfs.length) {
      ProCore.toast('Please select valid PDF files', 'warning');
      return;
    }
    workspace.style.display = '';
    let PDFDocument;
    try {
      ({ PDFDocument } = await ProCore.loadPDFLib());
    } catch (err) {
      previewBody.innerHTML = `<div class="status-msg status-msg--error">Could not initialize PDF engine: ${ProCore.escapeHtml(err.message)}</div>`;
      ProCore.toast('PDF engine failed to load', 'error');
      return;
    }
    for (const file of pdfs) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        let thumb = '';
        try {
          const jsDoc = await ProCore.openPDFJS(bytes);
          thumb = (await ProCore.renderPageThumb(jsDoc, 1, 90)).dataUrl;
        } catch {}
        files.push({ file, bytes, pageCount: doc.getPageCount(), thumb, range: '' });
      } catch (err) {
        ProCore.toast(`Skipped ${file.name}: ${err.message}`, 'error');
      }
    }
    clearMergedOutput();
    renderList();
  }

  function renderList() {
    const totalPages = files.reduce((s, f) => s + f.pageCount, 0);
    sizeInfo.textContent = `${files.length} PDF(s) · ${totalPages} pages`;
    const area = document.getElementById('fileListArea');
    area.innerHTML = files
      .map(
        (item, i) => `
      <div class="file-item" draggable="true" data-idx="${i}" style="flex-wrap:wrap;gap:8px;">
        <span class="drag-handle" title="Drag to reorder">⠿</span>
        ${item.thumb ? `<img src="${item.thumb}" alt="" style="width:32px;height:42px;object-fit:cover;border-radius:4px;border:1px solid var(--clr-border);">` : `<span class="file-item__icon">📄</span>`}
        <div style="flex:1;min-width:120px;">
          <div class="file-item__name">${ProCore.escapeHtml(item.file.name)}</div>
          <div style="font-size:.74rem;color:var(--clr-text-muted);">${item.pageCount} pages · ${ProCore.formatBytes(item.file.size)}</div>
        </div>
        <input type="text" class="form-input" data-range="${i}" value="${ProCore.escapeHtml(item.range)}" placeholder="All pages" title="Optional page range e.g. 1-3, 5" style="width:105px;height:32px;font-size:.78rem;padding:4px 8px;">
        <button type="button" class="file-item__remove" data-del="${i}">✕</button>
      </div>`
      )
      .join('');

    previewBody.innerHTML = files.length
      ? `${files.length === 1 ? `<div class="status-msg status-msg--info" style="margin-bottom:10px;">ℹ️ 1 PDF added. Add at least 1 more PDF, then click <strong>Merge PDFs</strong> to get the Download button.</div>` : ''}<div class="pdf-thumb-grid">${files
          .map(
            (item, i) => `
          <div class="pdf-thumb-card" style="cursor:default;">
            <div class="pdf-thumb-stage">
              <span class="pdf-thumb-badge">#${i + 1}</span>
              ${item.thumb ? `<img class="pdf-thumb-img" src="${item.thumb}" alt="">` : '📄'}
            </div>
            <div class="pdf-thumb-label">${ProCore.escapeHtml(item.file.name)}</div>
            <div style="font-size:.7rem;color:var(--clr-text-muted);">${item.pageCount} pages</div>
          </div>`
          )
          .join('')}</div>`
      : `<div class="status-msg status-msg--info">ℹ️ Add 2 or more PDF files to merge.</div>`;

    area.querySelectorAll('[data-range]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        files[parseInt(e.target.dataset.range, 10)].range = e.target.value;
        clearMergedOutput();
      });
    });
    area.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        files.splice(parseInt(e.currentTarget.dataset.del, 10), 1);
        clearMergedOutput();
        renderList();
      });
    });
    area.querySelectorAll('.file-item[draggable]').forEach((el) => {
      const idx = parseInt(el.dataset.idx, 10);
      el.addEventListener('dragstart', () => { dragIdx = idx; el.style.opacity = '.45'; });
      el.addEventListener('dragend', () => { el.style.opacity = ''; });
      el.addEventListener('dragover', (e) => e.preventDefault());
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        if (dragIdx === null || dragIdx === idx) return;
        const [moved] = files.splice(dragIdx, 1);
        files.splice(idx, 0, moved);
        dragIdx = null;
        renderList();
      });
    });
  }

  processBtn.textContent = '🔗 Merge PDFs';
  processBtn.addEventListener('click', async () => {
    if (files.length < 2) {
      previewBody.innerHTML = `<div class="status-msg status-msg--warning">⚠️ Add at least 2 PDF files to merge. Tap <strong>Add PDFs</strong> to select another PDF.</div>`;
      ProCore.toast('Add at least 2 PDF files to merge', 'warning');
      return;
    }
    processBtn.disabled = true;
    processBtn.innerHTML = '<span class="spinner"></span> Merging…';
    clearMergedOutput();
    try {
      const { PDFDocument } = await ProCore.loadPDFLib();
      const merged = await PDFDocument.create();
      for (let i = 0; i < files.length; i++) {
        ProCore.setProgress(previewBody, ((i + 1) / files.length) * 100, `Merging ${files[i].file.name}…`);
        const src = await PDFDocument.load(files[i].bytes, { ignoreEncryption: true });
        const indices = ProCore.parsePageRanges(files[i].range, src.getPageCount(), { preserveOrder: true });
        if (!indices.length) {
          throw new Error(`No valid pages matched range "${files[i].range}" in ${files[i].file.name}`);
        }
        const copied = await merged.copyPages(src, indices);
        copied.forEach((p) => merged.addPage(p));
      }
      const outBytes = await merged.save();
      const blob = new Blob([outBytes], { type: 'application/pdf' });
      window._mergedPdf = blob;
      const total = merged.getPageCount();
      previewBody.innerHTML = `
        <div class="pro-stat-grid">
          <div class="pro-stat-box"><div class="pro-stat-box__val">${files.length}</div><div class="pro-stat-box__lbl">Files Merged</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val">${total}</div><div class="pro-stat-box__lbl">Total Pages</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val">${ProCore.formatBytes(blob.size)}</div><div class="pro-stat-box__lbl">Output Size</div></div>
        </div>
        <div class="status-msg status-msg--success">✅ Merged ${files.length} PDFs into 1 clean document (${total} pages). Click <strong>Download Merged PDF</strong> below.</div>`;
      sizeInfo.textContent = `Merged · ${total} pages · ${ProCore.formatBytes(blob.size)}`;
      downloadBtn.textContent = '⬇️ Download Merged PDF';
      downloadBtn.className = 'btn btn--success w-full';
      downloadArea.style.display = '';
      ProCore.toast(`Merged ${total} pages! Ready to download.`, 'success');
    } catch (err) {
      previewBody.innerHTML = `<div class="status-msg status-msg--error">❌ Merge failed: ${ProCore.escapeHtml(err.message)}</div>`;
    } finally {
      processBtn.disabled = false;
      processBtn.textContent = '🔗 Merge PDFs';
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._mergedPdf) ProCore.downloadBlob(window._mergedPdf, 'merged.pdf');
  });

  ProCore.bindUpload('uploadZone', 'fileInput', loadFiles);
})();