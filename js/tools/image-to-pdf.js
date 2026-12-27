/**
 * image-to-pdf.js — Pro Images to PDF Converter (drag reorder, rotate, margins, fit/A4/Letter)
 */
(function () {
  let items = []; // { file, img, url, rot }
  let dragIdx = null;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');
  const fileInput = document.getElementById('fileInput');
  if (fileInput) fileInput.setAttribute('multiple', '');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group"><label class="form-label">Page Size</label>
      <select id="pdfPageSize" class="form-select">
        <option value="a4">A4 (210 × 297 mm)</option>
        <option value="letter">US Letter (8.5 × 11 in)</option>
        <option value="fit">Fit to Image Size</option>
        <option value="square">Square (210 × 210 mm)</option>
      </select>
    </div>
    <div class="form-group"><label class="form-label">Orientation</label>
      <select id="pdfOrient" class="form-select"><option value="auto">Auto per Image</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select>
    </div>
    <div class="form-group"><label class="form-label">Margin <span id="margVal">18pt</span></label><input type="range" class="form-range" id="pdfMargin" min="0" max="60" value="18"></div>
    <div class="form-group"><label class="form-label">Image Quality <span id="imgQVal">90%</span></label><input type="range" class="form-range" id="pdfImgQ" min="40" max="100" value="90"></div>
    <button type="button" class="btn btn--ghost btn--sm" id="addMoreImgs" style="width:100%;">➕ Add More Images</button>`;

  document.getElementById('pdfMargin').addEventListener('input', (e) => { document.getElementById('margVal').textContent = e.target.value + 'pt'; });
  document.getElementById('pdfImgQ').addEventListener('input', (e) => { document.getElementById('imgQVal').textContent = e.target.value + '%'; });
  document.getElementById('addMoreImgs').addEventListener('click', () => fileInput.click());

  function clearOutput() {
    window._imgPdf = null;
    downloadArea.style.display = 'none';
  }

  function renderGrid() {
    sizeInfo.textContent = `${items.length} image(s)`;
    if (!items.length) {
      previewBody.innerHTML = `<div class="status-msg status-msg--info">ℹ️ Add one or more images to create a PDF.</div>`;
      return;
    }
    previewBody.innerHTML = `<div class="pdf-thumb-grid">${items
      .map(
        (it, i) => `
      <div class="pdf-thumb-card" draggable="true" data-idx="${i}">
        <div class="pdf-thumb-stage"><span class="pdf-thumb-badge">${i + 1}</span><img class="pdf-thumb-img" src="${it.url}" style="transform:rotate(${it.rot}deg);" alt=""></div>
        <div class="pdf-thumb-label">${ProCore.escapeHtml(it.file.name)}</div>
        <div class="pdf-thumb-actions">
          <button type="button" class="pdf-thumb-btn" data-act="rot" data-i="${i}">↻</button>
          <button type="button" class="pdf-thumb-btn pdf-thumb-btn--danger" data-act="del" data-i="${i}">✕</button>
        </div>
      </div>`
      )
      .join('')}</div>`;
    previewBody.querySelectorAll('.pdf-thumb-card').forEach((c) => {
      const idx = parseInt(c.dataset.idx, 10);
      c.addEventListener('dragstart', () => { dragIdx = idx; c.classList.add('dragging'); });
      c.addEventListener('dragend', () => c.classList.remove('dragging'));
      c.addEventListener('dragover', (e) => e.preventDefault());
      c.addEventListener('drop', (e) => {
        e.preventDefault();
        if (dragIdx === null || dragIdx === idx) return;
        const [m] = items.splice(dragIdx, 1);
        items.splice(idx, 0, m);
        dragIdx = null;
        renderGrid();
      });
    });
  }

  previewBody.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const i = parseInt(b.dataset.i, 10);
    if (b.dataset.act === 'rot') items[i].rot = (items[i].rot + 90) % 360;
    else items.splice(i, 1);
    clearOutput();
    renderGrid();
  });

  processBtn.textContent = '📄 Create PDF';

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      try {
        const img = await ProCore.readImageFile(f);
        items.push({ file: f, img, url: URL.createObjectURL(f), rot: 0 });
      } catch {}
    }
    if (items.length) { workspace.style.display = ''; clearOutput(); renderGrid(); }
  });

  processBtn.addEventListener('click', async () => {
    if (!items.length) return ProCore.toast('Upload at least one image', 'warning');
    processBtn.disabled = true;
    processBtn.innerHTML = '<span class="spinner"></span> Creating PDF…';
    try {
      const { PDFDocument } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.create();
      const sz = document.getElementById('pdfPageSize').value;
      const orient = document.getElementById('pdfOrient').value;
      const margin = parseInt(document.getElementById('pdfMargin').value, 10) || 0;
      const q = parseInt(document.getElementById('pdfImgQ').value, 10) / 100;

      for (const it of items) {
        const rotated = it.rot === 90 || it.rot === 270;
        const iw = rotated ? it.img.height : it.img.width;
        const ih = rotated ? it.img.width : it.img.height;
        const c = document.createElement('canvas');
        c.width = iw; c.height = ih;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, iw, ih);
        ctx.translate(iw / 2, ih / 2);
        ctx.rotate((it.rot * Math.PI) / 180);
        ctx.drawImage(it.img, -it.img.width / 2, -it.img.height / 2);
        const jpgBytes = await (await ProCore.canvasToBlob(c, 'image/jpeg', q)).arrayBuffer();
        const emb = await doc.embedJpg(jpgBytes);

        let pw, ph;
        if (sz === 'fit') { pw = iw + margin * 2; ph = ih + margin * 2; }
        else {
          const base = sz === 'letter' ? [612, 792] : sz === 'square' ? [595.28, 595.28] : [595.28, 841.89];
          const isLand = orient === 'landscape' || (orient === 'auto' && iw > ih);
          pw = isLand ? Math.max(base[0], base[1]) : Math.min(base[0], base[1]);
          ph = isLand ? Math.min(base[0], base[1]) : Math.max(base[0], base[1]);
        }
        const availW = Math.max(10, pw - margin * 2);
        const availH = Math.max(10, ph - margin * 2);
        const scale = Math.min(availW / iw, availH / ih);
        const dw = iw * scale, dh = ih * scale;
        const page = doc.addPage([pw, ph]);
        page.drawImage(emb, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
      }
      const bytes = await doc.save();
      window._imgPdf = new Blob([bytes], { type: 'application/pdf' });
      sizeInfo.textContent = `${items.length} pages · ${ProCore.formatBytes(window._imgPdf.size)}`;
      previewBody.innerHTML = `
        <div class="pro-stat-grid">
          <div class="pro-stat-box"><div class="pro-stat-box__val">${items.length}</div><div class="pro-stat-box__lbl">Pages</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val">${ProCore.formatBytes(window._imgPdf.size)}</div><div class="pro-stat-box__lbl">PDF Size</div></div>
        </div>
        <div class="status-msg status-msg--success">✅ PDF created! Click <strong>Download PDF</strong> below.</div>`;
      downloadBtn.textContent = '⬇️ Download PDF';
      downloadBtn.className = 'btn btn--success w-full';
      downloadArea.style.display = '';
      ProCore.toast('PDF created! Ready to download.', 'success');
    } catch (err) {
      previewBody.innerHTML = `<div class="status-msg status-msg--error">❌ Failed to create PDF: ${ProCore.escapeHtml(err.message)}</div>`;
      ProCore.toast(err.message, 'error');
    } finally {
      processBtn.disabled = false;
      processBtn.textContent = '📄 Create PDF';
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._imgPdf) ProCore.downloadBlob(window._imgPdf, 'images.pdf');
  });
})();