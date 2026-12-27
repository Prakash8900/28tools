/**
 * pdf-viewer.js — Pro PDF Viewer with local PDF.js, zoom presets,
 * page jump, keyboard navigation, rotate view, text search, print & download.
 */
(function () {
  let pdfDoc = null, currentPage = 1, currentFile = null, pdfBytes = null, viewRot = 0;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <label class="form-label">Zoom <span id="zoomVal">100%</span></label>
      <input type="range" class="form-range" id="zoomRange" min="50" max="250" step="10" value="100">
      <div class="pro-preset-group">
        <button type="button" class="pro-preset-btn" data-z="75">75%</button>
        <button type="button" class="pro-preset-btn" data-z="100">100%</button>
        <button type="button" class="pro-preset-btn" data-z="150">150%</button>
        <button type="button" class="pro-preset-btn" data-z="200">200%</button>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Search Text in PDF</label>
      <div style="display:flex;gap:6px;">
        <input type="text" class="form-input" id="searchPdfInput" placeholder="Find word…">
        <button type="button" class="btn btn--ghost btn--sm" id="searchPdfBtn">Go</button>
      </div>
      <div id="searchResults" style="font-size:.78rem;color:var(--clr-text-muted);margin-top:6px;"></div>
    </div>
    <div style="display:flex;gap:6px;margin-bottom:12px;">
      <button type="button" class="btn btn--ghost btn--sm" id="rotViewBtn" style="flex:1;">↻ Rotate</button>
      <button type="button" class="btn btn--ghost btn--sm" id="printViewBtn" style="flex:1;">🖨 Print</button>
    </div>
    <div id="pdfInfo" style="font-size:.82rem;color:var(--clr-text-muted);">Upload a PDF to inspect details.</div>`;

  processBtn.style.display = 'none';
  downloadArea.style.display = 'none';

  const zoomRange = document.getElementById('zoomRange');
  const setZoom = (v) => {
    zoomRange.value = v;
    document.getElementById('zoomVal').textContent = v + '%';
    if (pdfDoc) renderPage(currentPage);
  };
  zoomRange.addEventListener('input', () => setZoom(zoomRange.value));
  document.querySelectorAll('[data-z]').forEach((b) => b.addEventListener('click', () => setZoom(b.dataset.z)));

  document.getElementById('rotViewBtn').addEventListener('click', () => {
    viewRot = (viewRot + 90) % 360;
    if (pdfDoc) renderPage(currentPage);
  });

  document.getElementById('printViewBtn').addEventListener('click', () => {
    if (!pdfBytes) return;
    const url = URL.createObjectURL(new Blob([pdfBytes], { type: 'application/pdf' }));
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;width:0;height:0;border:0;';
    f.src = url;
    document.body.appendChild(f);
    f.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); };
  });

  document.getElementById('searchPdfBtn').addEventListener('click', async () => {
    if (!pdfDoc) return;
    const q = document.getElementById('searchPdfInput').value.trim().toLowerCase();
    const resEl = document.getElementById('searchResults');
    if (!q) { resEl.textContent = ''; return; }
    resEl.textContent = 'Searching…';
    const hits = [];
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const p = await pdfDoc.getPage(i);
      const tc = await p.getTextContent();
      const text = tc.items.map((it) => it.str).join(' ').toLowerCase();
      if (text.includes(q)) hits.push(i);
    }
    resEl.innerHTML = hits.length
      ? `Found on ${hits.length} page(s): ` + hits.map((p) => `<button type="button" class="pro-preset-btn" data-jump="${p}" style="padding:2px 8px;margin:2px;">p.${p}</button>`).join('')
      : 'No matches found.';
    resEl.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => {
      currentPage = parseInt(b.dataset.jump, 10);
      renderPage(currentPage);
    }));
  });

  async function renderPage(num) {
    const scale = parseInt(zoomRange.value, 10) / 100;
    const page = await pdfDoc.getPage(num);
    const vp = page.getViewport({ scale, rotation: (page.rotate + viewRot) % 360 });
    const canvas = document.createElement('canvas');
    canvas.width = vp.width; canvas.height = vp.height;
    canvas.style.cssText = 'display:block;max-width:100%;height:auto;margin:0 auto;box-shadow:var(--shadow-md);border-radius:4px;background:#fff;';
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, vp.width, vp.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    previewBody.innerHTML = '';
    previewBody.style.cssText = 'padding:16px;overflow:auto;text-align:center;';
    previewBody.appendChild(canvas);
    const jp = document.getElementById('pageJump');
    if (jp) jp.value = num;
    const pn = document.getElementById('pageTotal');
    if (pn) pn.textContent = `/ ${pdfDoc.numPages}`;
  }

  async function loadFile(file) {
    try {
      currentFile = file;
      pdfBytes = new Uint8Array(await file.arrayBuffer());
      pdfDoc = await ProCore.openPDFJS(pdfBytes);
      viewRot = 0;
      const meta = await pdfDoc.getMetadata().catch(() => ({ info: {} }));
      const info = meta.info || {};
      document.getElementById('pdfInfo').innerHTML = `
        <table style="width:100%;border-collapse:collapse;font-size:.82rem;">
          <tr><td style="padding:4px 0;">Pages</td><td style="font-weight:700;">${pdfDoc.numPages}</td></tr>
          <tr><td style="padding:4px 0;">Size</td><td style="font-weight:700;">${ProCore.formatBytes(file.size)}</td></tr>
          <tr><td style="padding:4px 0;">Title</td><td>${ProCore.escapeHtml(info.Title || '—')}</td></tr>
          <tr><td style="padding:4px 0;">Author</td><td>${ProCore.escapeHtml(info.Author || '—')}</td></tr>
        </table>`;
      sizeInfo.textContent = `${pdfDoc.numPages} pages · ${ProCore.formatBytes(file.size)}`;
      workspace.style.display = '';
      currentPage = 1;
      await renderPage(1);

      let nav = document.getElementById('proViewerNav');
      if (!nav) {
        nav = document.createElement('div');
        nav.id = 'proViewerNav';
        nav.className = 'pdf-page-nav';
        nav.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:10px;padding:12px;';
        nav.innerHTML = `
          <button type="button" class="btn btn--ghost btn--sm" id="prevPage">← Prev</button>
          <input type="number" id="pageJump" class="form-input" min="1" value="1" style="width:68px;height:34px;text-align:center;">
          <span id="pageTotal" style="font-size:.88rem;font-weight:600;">/ ${pdfDoc.numPages}</span>
          <button type="button" class="btn btn--ghost btn--sm" id="nextPage">Next →</button>`;
        previewBody.after(nav);
        document.getElementById('prevPage').addEventListener('click', () => { if (currentPage > 1) { currentPage--; renderPage(currentPage); } });
        document.getElementById('nextPage').addEventListener('click', () => { if (currentPage < pdfDoc.numPages) { currentPage++; renderPage(currentPage); } });
        document.getElementById('pageJump').addEventListener('change', (e) => {
          const n = Math.max(1, Math.min(pdfDoc.numPages, parseInt(e.target.value, 10) || 1));
          currentPage = n; renderPage(currentPage);
        });
      }
      document.getElementById('pageJump').max = pdfDoc.numPages;
    } catch (err) {
      ProCore.toast('Could not open PDF: ' + err.message, 'error');
    }
  }

  document.addEventListener('keydown', (e) => {
    if (!pdfDoc || ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowLeft' && currentPage > 1) { currentPage--; renderPage(currentPage); }
    if (e.key === 'ArrowRight' && currentPage < pdfDoc.numPages) { currentPage++; renderPage(currentPage); }
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();