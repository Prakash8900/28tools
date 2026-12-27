/**
 * pdf-sign.js — Sign & Annotate PDF directly in the browser
 * Supports draw/type/upload signatures (with auto white-bg removal),
 * date stamps, check/cross, custom text, and translucent highlights.
 */
(function () {
  const workspace = document.getElementById('workspace');
  const pdfCanvas = document.getElementById('pdfPageCanvas');
  const overlayLayer = document.getElementById('overlayLayer');
  const pageLabel = document.getElementById('pageLabel');
  const sigPad = document.getElementById('sigPad');
  const sigCtx = sigPad.getContext('2d');
  const selControls = document.getElementById('selControls');
  const itemScale = document.getElementById('itemScale');
  const itemScaleVal = document.getElementById('itemScaleVal');
  const statusArea = document.getElementById('statusArea');

  let pdfBytes = null;
  let pdfJsDoc = null;
  let currentPage = 1;
  let fileName = 'signed';
  // items stored in normalized 0..1 coordinates relative to page
  // { id, page, type: 'image'|'highlight', dataUrl, x, y, w, h, color, baseW, baseH, scale }
  let annotations = [];
  let selectedId = null;
  let idSeq = 1;
  let drawing = false;
  let hasDrawn = false;

  // Signature pad drawing
  sigCtx.lineCap = 'round';
  sigCtx.lineJoin = 'round';
  function padCoords(e) {
    const r = sigPad.getBoundingClientRect();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    return { x: ((cx - r.left) / r.width) * sigPad.width, y: ((cy - r.top) / r.height) * sigPad.height };
  }
  const startDraw = (e) => {
    e.preventDefault();
    drawing = true;
    hasDrawn = true;
    const p = padCoords(e);
    sigCtx.strokeStyle = document.getElementById('sigColor').value;
    sigCtx.lineWidth = parseInt(document.getElementById('sigThick').value, 10);
    sigCtx.beginPath();
    sigCtx.moveTo(p.x, p.y);
  };
  const moveDraw = (e) => {
    if (!drawing) return;
    e.preventDefault();
    const p = padCoords(e);
    sigCtx.lineTo(p.x, p.y);
    sigCtx.stroke();
  };
  const endDraw = () => { drawing = false; };
  sigPad.addEventListener('mousedown', startDraw);
  sigPad.addEventListener('mousemove', moveDraw);
  window.addEventListener('mouseup', endDraw);
  sigPad.addEventListener('touchstart', startDraw, { passive: false });
  sigPad.addEventListener('touchmove', moveDraw, { passive: false });
  window.addEventListener('touchend', endDraw);

  document.getElementById('clearSigBtn').addEventListener('click', () => {
    sigCtx.clearRect(0, 0, sigPad.width, sigPad.height);
    hasDrawn = false;
  });

  // Tabs
  document.getElementById('sigTabGroup').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    document.querySelectorAll('#sigTabGroup .pro-preset-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    const t = b.dataset.tab;
    document.getElementById('tabDraw').style.display = t === 'draw' ? '' : 'none';
    document.getElementById('tabType').style.display = t === 'type' ? '' : 'none';
    document.getElementById('tabUpload').style.display = t === 'upload' ? '' : 'none';
  });

  function trimTransparentCanvas(srcCanvas) {
    const w = srcCanvas.width, h = srcCanvas.height;
    const data = srcCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = 0, maxY = 0, found = false;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 12) {
          found = true;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (!found) return null;
    const pad = 8;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(w - 1, maxX + pad);
    maxY = Math.min(h - 1, maxY + pad);
    const out = document.createElement('canvas');
    out.width = maxX - minX + 1;
    out.height = maxY - minY + 1;
    out.getContext('2d').drawImage(srcCanvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  function addImageAnnotation(dataUrl, aspect, normWidth = 0.28) {
    const item = {
      id: idSeq++,
      page: currentPage,
      type: 'image',
      dataUrl,
      x: 0.35,
      y: 0.68,
      baseW: normWidth,
      baseH: normWidth / aspect,
      scale: 1,
    };
    annotations.push(item);
    selectedId = item.id;
    renderOverlays();
  }

  function textToDataUrl(text, font, color) {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    ctx.font = font;
    const metrics = ctx.measureText(text);
    c.width = Math.ceil(metrics.width + 36);
    c.height = 90;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 18, c.height / 2);
    const trimmed = trimTransparentCanvas(c) || c;
    return { dataUrl: trimmed.toDataURL('image/png'), aspect: trimmed.width / trimmed.height };
  }

  document.getElementById('placeDrawSigBtn').addEventListener('click', () => {
    if (!hasDrawn) return ProCore.toast('Draw your signature first', 'warning');
    const trimmed = trimTransparentCanvas(sigPad);
    if (!trimmed) return ProCore.toast('Signature pad is empty', 'warning');
    addImageAnnotation(trimmed.toDataURL('image/png'), trimmed.width / trimmed.height, 0.28);
  });

  document.getElementById('placeTypeSigBtn').addEventListener('click', () => {
    const text = document.getElementById('sigText').value.trim();
    if (!text) return ProCore.toast('Enter your name first', 'warning');
    const fontFamily = document.getElementById('sigFont').value;
    const color = document.getElementById('sigTypeColor').value;
    const { dataUrl, aspect } = textToDataUrl(text, `600 54px ${fontFamily}`, color);
    addImageAnnotation(dataUrl, aspect, 0.30);
  });

  document.getElementById('sigImgInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = await ProCore.readImageFile(file);
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    if (document.getElementById('sigRemoveWhite').checked) {
      const idata = ctx.getImageData(0, 0, c.width, c.height);
      const d = idata.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum > 225) d[i + 3] = 0;
        else if (lum > 180) d[i + 3] = Math.round(((225 - lum) / 45) * d[i + 3]);
      }
      ctx.putImageData(idata, 0, 0);
    }
    const trimmed = trimTransparentCanvas(c) || c;
    addImageAnnotation(trimmed.toDataURL('image/png'), trimmed.width / trimmed.height, 0.26);
    e.target.value = '';
  });

  document.getElementById('addDateBtn').addEventListener('click', () => {
    const today = new Date().toLocaleDateString();
    const { dataUrl, aspect } = textToDataUrl(today, '600 30px Inter, sans-serif', '#0f172a');
    addImageAnnotation(dataUrl, aspect, 0.16);
  });
  document.getElementById('addCheckBtn').addEventListener('click', () => {
    const { dataUrl, aspect } = textToDataUrl('✓', '800 54px Inter, sans-serif', '#10b981');
    addImageAnnotation(dataUrl, aspect, 0.06);
  });
  document.getElementById('addCrossBtn').addEventListener('click', () => {
    const { dataUrl, aspect } = textToDataUrl('✕', '800 54px Inter, sans-serif', '#dc2626');
    addImageAnnotation(dataUrl, aspect, 0.06);
  });
  document.getElementById('addTextBtn').addEventListener('click', () => {
    const txt = prompt('Enter annotation text:', 'Approved');
    if (!txt) return;
    const { dataUrl, aspect } = textToDataUrl(txt, '600 30px Inter, sans-serif', '#1e293b');
    addImageAnnotation(dataUrl, aspect, Math.min(0.45, Math.max(0.14, txt.length * 0.02)));
  });
  document.getElementById('addHighlightBtn').addEventListener('click', () => {
    const item = {
      id: idSeq++,
      page: currentPage,
      type: 'highlight',
      x: 0.2,
      y: 0.4,
      baseW: 0.35,
      baseH: 0.035,
      scale: 1,
      color: '#fde047',
    };
    annotations.push(item);
    selectedId = item.id;
    renderOverlays();
  });

  itemScale.addEventListener('input', (e) => {
    const it = annotations.find((a) => a.id === selectedId);
    if (!it) return;
    it.scale = parseInt(e.target.value, 10) / 100;
    itemScaleVal.textContent = e.target.value + '%';
    renderOverlays();
  });
  document.getElementById('deleteItemBtn').addEventListener('click', () => {
    annotations = annotations.filter((a) => a.id !== selectedId);
    selectedId = null;
    renderOverlays();
  });

  function renderOverlays() {
    const pageItems = annotations.filter((a) => a.page === currentPage);
    const sel = annotations.find((a) => a.id === selectedId && a.page === currentPage);
    selControls.style.display = sel ? '' : 'none';
    if (sel) {
      itemScale.value = Math.round(sel.scale * 100);
      itemScaleVal.textContent = Math.round(sel.scale * 100) + '%';
    }

    const stageW = pdfCanvas.clientWidth || pdfCanvas.width;
    const stageH = pdfCanvas.clientHeight || pdfCanvas.height;

    overlayLayer.innerHTML = '';
    pageItems.forEach((it) => {
      const el = document.createElement('div');
      const wPct = it.baseW * it.scale * 100;
      const hPx = it.baseH * it.scale * stageW;
      const isSel = it.id === selectedId;
      el.style.cssText = `
        position:absolute;
        left:${it.x * 100}%;
        top:${it.y * 100}%;
        width:${wPct}%;
        height:${Math.max(12, hPx)}px;
        cursor:move;
        box-sizing:border-box;
        border:${isSel ? '2px dashed #4f46e5' : '1px solid transparent'};
        background:${it.type === 'highlight' ? 'rgba(253,224,71,0.45)' : 'transparent'};
        border-radius:3px;
        user-select:none;
      `;
      if (it.type === 'image') {
        const img = document.createElement('img');
        img.src = it.dataUrl;
        img.draggable = false;
        img.style.cssText = 'width:100%;height:100%;object-fit:contain;pointer-events:none;display:block;';
        el.appendChild(img);
      }

      let startX, startY, origX, origY;
      const onDown = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        selectedId = it.id;
        renderOverlays();
        const pt = ev.touches ? ev.touches[0] : ev;
        startX = pt.clientX;
        startY = pt.clientY;
        origX = it.x;
        origY = it.y;
        const onMove = (mv) => {
          const mp = mv.touches ? mv.touches[0] : mv;
          const r = overlayLayer.getBoundingClientRect();
          it.x = Math.max(0, Math.min(0.95, origX + (mp.clientX - startX) / r.width));
          it.y = Math.max(0, Math.min(0.95, origY + (mp.clientY - startY) / r.height));
          el.style.left = it.x * 100 + '%';
          el.style.top = it.y * 100 + '%';
        };
        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          window.removeEventListener('touchmove', onMove);
          window.removeEventListener('touchend', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        window.addEventListener('touchmove', onMove, { passive: false });
        window.addEventListener('touchend', onUp);
      };
      el.addEventListener('mousedown', onDown);
      el.addEventListener('touchstart', onDown, { passive: false });
      overlayLayer.appendChild(el);
    });
  }

  overlayLayer.addEventListener('mousedown', (e) => {
    if (e.target === overlayLayer) {
      selectedId = null;
      renderOverlays();
    }
  });

  async function renderCurrentPage() {
    const page = await pdfJsDoc.getPage(currentPage);
    const vp = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 760 / vp.width);
    const renderVp = page.getViewport({ scale });
    pdfCanvas.width = renderVp.width;
    pdfCanvas.height = renderVp.height;
    const ctx = pdfCanvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, renderVp.width, renderVp.height);
    await page.render({ canvasContext: ctx, viewport: renderVp }).promise;
    pageLabel.textContent = `Page ${currentPage} / ${pdfJsDoc.numPages}`;
    renderOverlays();
  }

  async function loadFile(file) {
    if (statusArea) statusArea.innerHTML = '';
    try {
      fileName = ProCore.stripExt(file.name);
      pdfBytes = new Uint8Array(await file.arrayBuffer());
      pdfJsDoc = await ProCore.openPDFJS(pdfBytes);
      currentPage = 1;
      annotations = [];
      selectedId = null;
      workspace.style.display = '';
      await renderCurrentPage();
      ProCore.toast(`Loaded ${pdfJsDoc.numPages} page(s)`, 'success');
    } catch (err) {
      const msg = err?.name === 'PasswordException'
        ? 'This PDF is password-protected. Please unlock it first using Unlock PDF.'
        : 'Could not load PDF: ' + (err?.message || 'Unknown error');
      if (statusArea) statusArea.innerHTML = `<div class="status-msg status-msg--error" style="margin-top:12px;">${ProCore.escapeHtml(msg)}</div>`;
      ProCore.toast(msg, 'error');
    }
  }

  document.getElementById('prevPageBtn').addEventListener('click', () => {
    if (pdfJsDoc && currentPage > 1) { currentPage--; renderCurrentPage(); }
  });
  document.getElementById('nextPageBtn').addEventListener('click', () => {
    if (pdfJsDoc && currentPage < pdfJsDoc.numPages) { currentPage++; renderCurrentPage(); }
  });

  document.getElementById('saveSignedBtn').addEventListener('click', async () => {
    if (!pdfBytes) return;
    if (!annotations.length) return ProCore.toast('Place at least one signature or stamp first', 'warning');
    const btn = document.getElementById('saveSignedBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Saving…';
    try {
      const { PDFDocument, rgb } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const pages = doc.getPages();

      for (const it of annotations) {
        const page = pages[it.page - 1];
        if (!page) continue;
        const { width: pw, height: ph } = page.getSize();
        const w = it.baseW * it.scale * pw;
        const h = it.baseH * it.scale * pw;
        const x = it.x * pw;
        const y = ph - it.y * ph - h;

        if (it.type === 'highlight') {
          page.drawRectangle({
            x,
            y,
            width: w,
            height: h,
            color: rgb(0.99, 0.88, 0.28),
            opacity: 0.42,
          });
        } else {
          const pngBytes = ProCore.dataUrlToUint8Array(it.dataUrl);
          const img = await doc.embedPng(pngBytes);
          page.drawImage(img, { x, y, width: w, height: h });
        }
      }
      const outBytes = await doc.save();
      ProCore.downloadBlob(new Blob([outBytes], { type: 'application/pdf' }), `${fileName}-signed.pdf`);
      if (statusArea) statusArea.innerHTML = `<div class="status-msg status-msg--success" style="margin-top:12px;">Signed PDF saved successfully!</div>`;
      ProCore.toast('Signed PDF downloaded!', 'success');
    } catch (err) {
      const msg = 'Save failed: ' + (err?.message || 'Unknown error');
      if (statusArea) statusArea.innerHTML = `<div class="status-msg status-msg--error" style="margin-top:12px;">${ProCore.escapeHtml(msg)}</div>`;
      ProCore.toast(msg, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Download Signed PDF';
    }
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();
