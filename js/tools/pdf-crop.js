(function () {
  const workspace = document.getElementById('workspace');
  const canvas = document.getElementById('cropCanvas');
  const cropBox = document.getElementById('cropBox');
  const pageLabel = document.getElementById('pageLabel');
  const cropDims = document.getElementById('cropDims');
  let pdfBytes = null, pdfJsDoc = null, currentPage = 1, fileName = 'cropped';

  const getMargins = () => ({
    top: parseInt(document.getElementById('cropTop').value, 10) / 100,
    bottom: parseInt(document.getElementById('cropBottom').value, 10) / 100,
    left: parseInt(document.getElementById('cropLeft').value, 10) / 100,
    right: parseInt(document.getElementById('cropRight').value, 10) / 100,
  });

  function updateBox() {
    const m = getMargins();
    document.getElementById('topVal').textContent = Math.round(m.top * 100) + '%';
    document.getElementById('botVal').textContent = Math.round(m.bottom * 100) + '%';
    document.getElementById('leftVal').textContent = Math.round(m.left * 100) + '%';
    document.getElementById('rightVal').textContent = Math.round(m.right * 100) + '%';
    cropBox.style.top = (m.top * 100) + '%';
    cropBox.style.bottom = (m.bottom * 100) + '%';
    cropBox.style.left = (m.left * 100) + '%';
    cropBox.style.right = (m.right * 100) + '%';
  }

  async function renderPage() {
    const page = await pdfJsDoc.getPage(currentPage);
    const vp = page.getViewport({ scale: 1 });
    const scale = Math.min(1.6, 660 / vp.width);
    const rvp = page.getViewport({ scale });
    canvas.width = rvp.width; canvas.height = rvp.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, rvp.width, rvp.height);
    await page.render({ canvasContext: ctx, viewport: rvp }).promise;
    pageLabel.textContent = `Page ${currentPage} / ${pdfJsDoc.numPages}`;
    cropDims.textContent = `${Math.round(vp.width)} × ${Math.round(vp.height)} pt`;
    updateBox();
  }

  ['cropTop', 'cropBottom', 'cropLeft', 'cropRight'].forEach((id) => {
    document.getElementById(id).addEventListener('input', updateBox);
  });

  document.getElementById('resetCropBtn').addEventListener('click', () => {
    ['cropTop', 'cropBottom', 'cropLeft', 'cropRight'].forEach((id) => { document.getElementById(id).value = 0; });
    updateBox();
  });

  document.getElementById('autoTrimBtn').addEventListener('click', () => {
    const w = canvas.width, h = canvas.height;
    const d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
    const isInk = (x, y) => {
      const i = (y * w + x) * 4;
      return d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245;
    };
    let top = 0, bottom = h - 1, left = 0, right = w - 1;
    outerT: for (; top < h / 2; top++) for (let x = 0; x < w; x += 2) if (isInk(x, top)) break outerT;
    outerB: for (; bottom > h / 2; bottom--) for (let x = 0; x < w; x += 2) if (isInk(x, bottom)) break outerB;
    outerL: for (; left < w / 2; left++) for (let y = 0; y < h; y += 2) if (isInk(left, y)) break outerL;
    outerR: for (; right > w / 2; right--) for (let y = 0; y < h; y += 2) if (isInk(right, y)) break outerR;
    const pad = 6;
    document.getElementById('cropTop').value = Math.max(0, Math.min(40, Math.floor(((top - pad) / h) * 100)));
    document.getElementById('cropBottom').value = Math.max(0, Math.min(40, Math.floor(((h - 1 - bottom - pad) / h) * 100)));
    document.getElementById('cropLeft').value = Math.max(0, Math.min(40, Math.floor(((left - pad) / w) * 100)));
    document.getElementById('cropRight').value = Math.max(0, Math.min(40, Math.floor(((w - 1 - right - pad) / w) * 100)));
    updateBox();
    ProCore.toast('Auto-detected white margins!', 'success');
  });

  document.getElementById('prevPageBtn').addEventListener('click', () => { if (pdfJsDoc && currentPage > 1) { currentPage--; renderPage(); } });
  document.getElementById('nextPageBtn').addEventListener('click', () => { if (pdfJsDoc && currentPage < pdfJsDoc.numPages) { currentPage++; renderPage(); } });

  document.getElementById('saveCropBtn').addEventListener('click', async () => {
    if (!pdfBytes) return;
    const btn = document.getElementById('saveCropBtn');
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Cropping…';
    try {
      const { PDFDocument } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const m = getMargins();
      const apply = document.getElementById('applyPages').value;
      doc.getPages().forEach((page, i) => {
        const pn = i + 1;
        if (apply === 'current' && pn !== currentPage) return;
        if (apply === 'odd' && pn % 2 === 0) return;
        if (apply === 'even' && pn % 2 === 1) return;
        const box = page.getMediaBox();
        const x = box.x + box.width * m.left;
        const y = box.y + box.height * m.bottom;
        const w = box.width * Math.max(0.1, 1 - m.left - m.right);
        const h = box.height * Math.max(0.1, 1 - m.top - m.bottom);
        page.setCropBox(x, y, w, h);
        page.setMediaBox(x, y, w, h);
      });
      const out = await doc.save();
      ProCore.downloadBlob(new Blob([out], { type: 'application/pdf' }), `${fileName}-cropped.pdf`);
      ProCore.toast('Cropped PDF downloaded!', 'success');
    } catch (err) {
      ProCore.toast('Crop failed: ' + err.message, 'error');
    } finally {
      btn.disabled = false; btn.textContent = '✂️ Crop & Download PDF';
    }
  });

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      fileName = ProCore.stripExt(files[0].name);
      pdfBytes = new Uint8Array(await files[0].arrayBuffer());
      pdfJsDoc = await ProCore.openPDFJS(pdfBytes);
      currentPage = 1;
      workspace.style.display = '';
      await renderPage();
    } catch (err) {
      ProCore.toast('Could not load PDF: ' + err.message, 'error');
    }
  });
})();
