(function () {
  const workspace = document.getElementById('workspace');
  const canvas = document.getElementById('redCanvas');
  const ctx = canvas.getContext('2d');
  const pageLabel = document.getElementById('pageLabel');
  const redCount = document.getElementById('redCount');
  const statusArea = document.getElementById('statusArea');

  let pdfBytes = null, pdfJsDoc = null, currentPage = 1, fileName = 'redacted';
  let pageBgCanvas = document.createElement('canvas');
  let boxes = []; // { page, x, y, w, h, color } normalized 0..1
  let dragStart = null, currentRect = null;

  document.querySelectorAll('[data-rc]').forEach((b) => {
    b.addEventListener('click', () => { document.getElementById('redColor').value = b.dataset.rc; });
  });

  function updateCount() {
    redCount.textContent = `${boxes.length} redaction box${boxes.length === 1 ? '' : 'es'} across document`;
  }

  function redraw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(pageBgCanvas, 0, 0);
    for (const b of boxes) {
      if (b.page !== currentPage) continue;
      ctx.fillStyle = b.color;
      ctx.fillRect(b.x * canvas.width, b.y * canvas.height, b.w * canvas.width, b.h * canvas.height);
    }
    if (currentRect) {
      ctx.fillStyle = document.getElementById('redColor').value;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(currentRect.x * canvas.width, currentRect.y * canvas.height, currentRect.w * canvas.width, currentRect.h * canvas.height);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 2;
      ctx.strokeRect(currentRect.x * canvas.width, currentRect.y * canvas.height, currentRect.w * canvas.width, currentRect.h * canvas.height);
    }
    updateCount();
  }

  function ptFromEvent(e) {
    const r = canvas.getBoundingClientRect();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: Math.max(0, Math.min(1, (cx - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (cy - r.top) / r.height)),
    };
  }

  canvas.addEventListener('mousedown', (e) => { dragStart = ptFromEvent(e); });
  window.addEventListener('mousemove', (e) => {
    if (!dragStart) return;
    const p = ptFromEvent(e);
    currentRect = {
      x: Math.min(dragStart.x, p.x),
      y: Math.min(dragStart.y, p.y),
      w: Math.abs(p.x - dragStart.x),
      h: Math.abs(p.y - dragStart.y),
    };
    redraw();
  });
  window.addEventListener('mouseup', () => {
    if (!dragStart) return;
    if (currentRect && currentRect.w > 0.008 && currentRect.h > 0.006) {
      boxes.push({ page: currentPage, ...currentRect, color: document.getElementById('redColor').value });
    }
    dragStart = null; currentRect = null;
    redraw();
  });

  async function renderPage() {
    const page = await pdfJsDoc.getPage(currentPage);
    const vp = page.getViewport({ scale: 1 });
    const scale = Math.min(1.8, 720 / vp.width);
    const rvp = page.getViewport({ scale });
    canvas.width = rvp.width; canvas.height = rvp.height;
    pageBgCanvas.width = rvp.width; pageBgCanvas.height = rvp.height;
    const bgCtx = pageBgCanvas.getContext('2d');
    bgCtx.fillStyle = '#fff'; bgCtx.fillRect(0, 0, rvp.width, rvp.height);
    await page.render({ canvasContext: bgCtx, viewport: rvp }).promise;
    pageLabel.textContent = `Page ${currentPage} / ${pdfJsDoc.numPages}`;
    redraw();
  }

  document.getElementById('prevBtn').addEventListener('click', () => { if (pdfJsDoc && currentPage > 1) { currentPage--; renderPage(); } });
  document.getElementById('nextBtn').addEventListener('click', () => { if (pdfJsDoc && currentPage < pdfJsDoc.numPages) { currentPage++; renderPage(); } });
  document.getElementById('undoRedBtn').addEventListener('click', () => {
    boxes.pop(); redraw();
  });
  document.getElementById('clearPageRedBtn').addEventListener('click', () => {
    boxes = boxes.filter((b) => b.page !== currentPage); redraw();
  });

  document.getElementById('saveRedBtn').addEventListener('click', async () => {
    if (!pdfBytes || !boxes.length) return ProCore.toast('Draw at least one redaction box first', 'warning');
    const btn = document.getElementById('saveRedBtn');
    btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Redacting…';
    try {
      const { PDFDocument, rgb } = await ProCore.loadPDFLib();
      const secure = document.getElementById('secureFlatten').checked;

      if (secure) {
        // Rasterize ONLY redacted pages so hidden text underneath is permanently destroyed!
        const outDoc = await PDFDocument.create();
        for (let pn = 1; pn <= pdfJsDoc.numPages; pn++) {
          ProCore.setProgress(statusArea, (pn / pdfJsDoc.numPages) * 100, `Securing page ${pn}/${pdfJsDoc.numPages}…`);
          const page = await pdfJsDoc.getPage(pn);
          const vp1 = page.getViewport({ scale: 1 });
          const pBoxes = boxes.filter((b) => b.page === pn);
          if (pBoxes.length === 0) {
            const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
            const [copied] = await outDoc.copyPages(srcDoc, [pn - 1]);
            outDoc.addPage(copied);
          } else {
            const rvp = page.getViewport({ scale: 2 });
            const tmp = document.createElement('canvas');
            tmp.width = rvp.width; tmp.height = rvp.height;
            const tctx = tmp.getContext('2d');
            tctx.fillStyle = '#fff'; tctx.fillRect(0, 0, tmp.width, tmp.height);
            await page.render({ canvasContext: tctx, viewport: rvp }).promise;
            for (const b of pBoxes) {
              tctx.fillStyle = b.color;
              tctx.fillRect(b.x * tmp.width, b.y * tmp.height, b.w * tmp.width, b.h * tmp.height);
            }
            const imgBytes = await (await ProCore.canvasToBlob(tmp, 'image/jpeg', 0.92)).arrayBuffer();
            const img = await outDoc.embedJpg(imgBytes);
            const p = outDoc.addPage([vp1.width, vp1.height]);
            p.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
          }
        }
        const bytes = await outDoc.save();
        ProCore.downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${fileName}-redacted.pdf`);
      } else {
        const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
        const pages = doc.getPages();
        for (const b of boxes) {
          const p = pages[b.page - 1];
          if (!p) continue;
          const { width, height } = p.getSize();
          const c = ProCore.hexToRgb(b.color);
          p.drawRectangle({
            x: b.x * width,
            y: height - (b.y + b.h) * height,
            width: b.w * width,
            height: b.h * height,
            color: rgb(c.r / 255, c.g / 255, c.b / 255),
          });
        }
        const bytes = await doc.save();
        ProCore.downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${fileName}-redacted.pdf`);
      }
      statusArea.innerHTML = '';
      ProCore.toast('Redacted PDF saved!', 'success');
    } catch (err) {
      ProCore.toast('Redaction failed: ' + err.message, 'error');
    } finally {
      btn.disabled = false; btn.textContent = '🛡️ Apply & Download Redacted PDF';
    }
  });

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      fileName = ProCore.stripExt(files[0].name);
      pdfBytes = new Uint8Array(await files[0].arrayBuffer());
      pdfJsDoc = await ProCore.openPDFJS(pdfBytes);
      currentPage = 1; boxes = [];
      workspace.style.display = '';
      await renderPage();
    } catch (err) {
      ProCore.toast('Could not load PDF: ' + err.message, 'error');
    }
  });
})();
