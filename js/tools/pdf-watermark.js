/**
 * pdf-watermark.js — Pro PDF Watermark (Text or Image, Tiled or Positioned, Page Range)
 */
(function () {
  let pdfBytes = null, currentFile = null, wmImageBytes = null, wmImageType = '';
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <div class="pro-preset-group" id="wmTypeGroup">
        <button type="button" class="pro-preset-btn active" data-t="text">🔤 Text</button>
        <button type="button" class="pro-preset-btn" data-t="image">🖼️ Logo/Image</button>
      </div>
    </div>
    <div id="wmTextWrap">
      <div class="form-group"><label class="form-label">Watermark Text</label><input type="text" class="form-input" id="wmText" value="CONFIDENTIAL"></div>
      <div class="form-group"><label class="form-label">Font Size <span id="wmSizeVal">48pt</span></label><input type="range" class="form-range" id="wmSize" min="14" max="120" value="48"></div>
      <div class="form-group"><label class="form-label">Color</label><input type="color" id="wmColor" value="#dc2626" style="width:48px;height:36px;border:none;border-radius:8px;cursor:pointer;"></div>
    </div>
    <div id="wmImgWrap" style="display:none;">
      <div class="form-group"><label class="form-label">Upload Logo (PNG/JPG)</label><input type="file" id="wmImgInput" class="form-input" accept="image/png,image/jpeg"></div>
      <div class="form-group"><label class="form-label">Scale <span id="wmScaleVal">35%</span></label><input type="range" class="form-range" id="wmImgScale" min="10" max="90" value="35"></div>
    </div>
    <div class="form-group"><label class="form-label">Position</label>
      <select id="wmPos" class="form-select">
        <option value="center">Center</option>
        <option value="tile">Tiled Grid (All Over Page)</option>
        <option value="top-left">Top Left</option>
        <option value="top-right">Top Right</option>
        <option value="bottom-left">Bottom Left</option>
        <option value="bottom-right">Bottom Right</option>
      </select>
    </div>
    <div class="form-group"><label class="form-label">Opacity <span id="wmOpVal">25%</span></label><input type="range" class="form-range" id="wmOp" min="5" max="100" value="25"></div>
    <div class="form-group"><label class="form-label">Rotation <span id="wmRotVal">-35°</span></label><input type="range" class="form-range" id="wmRot" min="-90" max="90" value="-35"></div>
    <div class="form-group"><label class="form-label">Pages <span>(blank = all)</span></label><input type="text" class="form-input" id="wmPages" placeholder="e.g. 1-3, odd"></div>`;

  let wmType = 'text';
  document.getElementById('wmTypeGroup').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    document.querySelectorAll('#wmTypeGroup .pro-preset-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    wmType = b.dataset.t;
    document.getElementById('wmTextWrap').style.display = wmType === 'text' ? '' : 'none';
    document.getElementById('wmImgWrap').style.display = wmType === 'image' ? '' : 'none';
  });
  document.getElementById('wmSize').addEventListener('input', (e) => { document.getElementById('wmSizeVal').textContent = e.target.value + 'pt'; });
  document.getElementById('wmImgScale').addEventListener('input', (e) => { document.getElementById('wmScaleVal').textContent = e.target.value + '%'; });
  document.getElementById('wmOp').addEventListener('input', (e) => { document.getElementById('wmOpVal').textContent = e.target.value + '%'; });
  document.getElementById('wmRot').addEventListener('input', (e) => { document.getElementById('wmRotVal').textContent = e.target.value + '°'; });
  document.getElementById('wmImgInput').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    wmImageBytes = await f.arrayBuffer();
    wmImageType = f.type;
    ProCore.toast('Watermark image loaded!', 'success');
  });

  processBtn.textContent = '💧 Apply Watermark';

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    currentFile = files[0];
    pdfBytes = new Uint8Array(await currentFile.arrayBuffer());
    sizeInfo.textContent = ProCore.formatBytes(currentFile.size);
    previewBody.innerHTML = `<div class="status-msg status-msg--info">ℹ️ Ready to watermark <strong>${ProCore.escapeHtml(currentFile.name)}</strong></div>`;
    workspace.style.display = '';
    downloadArea.style.display = 'none';
  });

  processBtn.addEventListener('click', async () => {
    if (!pdfBytes) return;
    processBtn.disabled = true;
    try {
      const { PDFDocument, rgb, degrees, StandardFonts } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const pages = doc.getPages();
      const targetIdxs = ProCore.parsePageRanges(document.getElementById('wmPages').value, pages.length);
      const opacity = parseInt(document.getElementById('wmOp').value, 10) / 100;
      const rot = parseInt(document.getElementById('wmRot').value, 10);
      const pos = document.getElementById('wmPos').value;

      if (wmType === 'text') {
        const text = document.getElementById('wmText').value || 'WATERMARK';
        const size = parseInt(document.getElementById('wmSize').value, 10);
        const c = ProCore.hexToRgb(document.getElementById('wmColor').value);
        const font = await doc.embedFont(StandardFonts.HelveticaBold);
        const tw = font.widthOfTextAtSize(text, size);
        targetIdxs.forEach((idx) => {
          const p = pages[idx];
          const { width, height } = p.getSize();
          if (pos === 'tile') {
            for (let y = 60; y < height; y += Math.max(120, size * 3)) {
              for (let x = 20; x < width; x += Math.max(180, tw + 60)) {
                p.drawText(text, { x, y, size, font, color: rgb(c.r / 255, c.g / 255, c.b / 255), opacity, rotate: degrees(rot) });
              }
            }
          } else {
            let x = width / 2 - tw / 2, y = height / 2 - size / 2;
            if (pos === 'top-left') { x = 40; y = height - 80; }
            if (pos === 'top-right') { x = width - tw - 40; y = height - 80; }
            if (pos === 'bottom-left') { x = 40; y = 50; }
            if (pos === 'bottom-right') { x = width - tw - 40; y = 50; }
            p.drawText(text, { x, y, size, font, color: rgb(c.r / 255, c.g / 255, c.b / 255), opacity, rotate: degrees(rot) });
          }
        });
      } else {
        if (!wmImageBytes) return ProCore.toast('Upload a logo/image first', 'warning');
        const img = wmImageType === 'image/jpeg' ? await doc.embedJpg(wmImageBytes) : await doc.embedPng(wmImageBytes);
        const sc = parseInt(document.getElementById('wmImgScale').value, 10) / 100;
        targetIdxs.forEach((idx) => {
          const p = pages[idx];
          const { width, height } = p.getSize();
          const iw = width * sc;
          const ih = (img.height / img.width) * iw;
          p.drawImage(img, { x: (width - iw) / 2, y: (height - ih) / 2, width: iw, height: ih, opacity });
        });
      }
      const bytes = await doc.save();
      window._wmPdf = new Blob([bytes], { type: 'application/pdf' });
      previewBody.innerHTML = `<div class="status-msg status-msg--success">✅ Watermark applied to ${targetIdxs.length} page(s)!</div>`;
      downloadArea.style.display = '';
      ProCore.toast('Watermark applied!', 'success');
    } catch (err) {
      ProCore.toast(err.message, 'error');
    } finally {
      processBtn.disabled = false;
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._wmPdf) ProCore.downloadBlob(window._wmPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-watermarked.pdf`);
  });
})();