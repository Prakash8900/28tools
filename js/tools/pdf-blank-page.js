/**
 * pdf-blank-page.js — Insert Blank / Lined / Grid Pages into PDF (local pdf-lib)
 */
(function () {
  let pdfBytes = null, currentFile = null, pageCount = 0;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group"><label class="form-label">Insert Mode</label>
      <select id="bpMode" class="form-select">
        <option value="after-all">Blank page after every page (Notes mode)</option>
        <option value="positions">At specific positions (e.g. 0, 2, 5)</option>
        <option value="start">At the very beginning</option>
        <option value="end">At the very end</option>
      </select>
    </div>
    <div class="form-group" id="bpPosWrap" style="display:none;"><label class="form-label">Positions (0 = before page 1)</label><input type="text" class="form-input" id="insertPositions" placeholder="e.g. 0, 2, 5"></div>
    <div class="form-group"><label class="form-label">Page Style</label>
      <select id="bpStyle" class="form-select">
        <option value="blank">Plain White</option>
        <option value="lined">Lined Notes Paper</option>
        <option value="grid">Graph / Grid Paper</option>
        <option value="cream">Warm Cream Paper</option>
      </select>
    </div>`;

  document.getElementById('bpMode').addEventListener('change', (e) => {
    document.getElementById('bpPosWrap').style.display = e.target.value === 'positions' ? '' : 'none';
  });

  function decoratePage(page, style, rgb) {
    const { width, height } = page.getSize();
    if (style === 'cream') {
      page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.99, 0.97, 0.92) });
    } else if (style === 'lined') {
      for (let y = 50; y < height - 40; y += 24) {
        page.drawLine({ start: { x: 40, y }, end: { x: width - 40, y }, thickness: 0.5, color: rgb(0.78, 0.84, 0.94) });
      }
      page.drawLine({ start: { x: 64, y: 40 }, end: { x: 64, y: height - 40 }, thickness: 0.7, color: rgb(0.92, 0.55, 0.55) });
    } else if (style === 'grid') {
      for (let x = 24; x < width - 20; x += 22) {
        page.drawLine({ start: { x, y: 24 }, end: { x, y: height - 24 }, thickness: 0.4, color: rgb(0.84, 0.88, 0.94) });
      }
      for (let y = 24; y < height - 20; y += 22) {
        page.drawLine({ start: { x: 24, y }, end: { x: width - 24, y }, thickness: 0.4, color: rgb(0.84, 0.88, 0.94) });
      }
    }
  }

  processBtn.textContent = '➕ Insert Blank Pages';

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      currentFile = files[0];
      pdfBytes = new Uint8Array(await currentFile.arrayBuffer());
      const { PDFDocument } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      pageCount = doc.getPageCount();
      sizeInfo.textContent = `${pageCount} pages · ${ProCore.formatBytes(currentFile.size)}`;
      previewBody.innerHTML = `<div class="status-msg status-msg--info">ℹ️ Loaded ${pageCount} pages. Choose where to insert blank/note pages.</div>`;
      workspace.style.display = '';
      downloadArea.style.display = 'none';
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });

  processBtn.addEventListener('click', async () => {
    if (!pdfBytes) return;
    processBtn.disabled = true;
    try {
      const { PDFDocument, rgb } = await ProCore.loadPDFLib();
      const src = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const out = await PDFDocument.create();
      const mode = document.getElementById('bpMode').value;
      const style = document.getElementById('bpStyle').value;
      const refSize = src.getPage(0).getSize();
      const addBlank = (size) => decoratePage(out.addPage([size.width, size.height]), style, rgb);

      const posSet = new Set(
        (document.getElementById('insertPositions').value || '')
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !Number.isNaN(n) && n >= 0)
      );

      if (mode === 'start' || (mode === 'positions' && posSet.has(0))) addBlank(refSize);
      for (let i = 0; i < src.getPageCount(); i++) {
        const [copied] = await out.copyPages(src, [i]);
        out.addPage(copied);
        if (mode === 'after-all' || (mode === 'positions' && posSet.has(i + 1))) {
          addBlank(copied.getSize());
        }
      }
      if (mode === 'end') addBlank(refSize);

      const bytes = await out.save();
      window._bpPdf = new Blob([bytes], { type: 'application/pdf' });
      previewBody.innerHTML = `<div class="status-msg status-msg--success">✅ Output PDF now has ${out.getPageCount()} pages (added ${out.getPageCount() - src.getPageCount()} ${style} page(s)).</div>`;
      sizeInfo.textContent = `${out.getPageCount()} pages`;
      downloadArea.style.display = '';
      ProCore.toast('Pages inserted!', 'success');
    } finally {
      processBtn.disabled = false;
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._bpPdf) ProCore.downloadBlob(window._bpPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-with-pages.pdf`);
  });
})();
