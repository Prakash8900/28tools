/**
 * pdf-header-footer.js — Pro PDF Header & Footer (local pdf-lib, tokens, divider line)
 */
(function () {
  let pdfBytes = null, currentFile = null;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group"><label class="form-label">Header Text <span>({page}, {total}, {date})</span></label><input type="text" class="form-input" id="headerText" placeholder="e.g. CONFIDENTIAL — {date}"></div>
    <div class="form-group"><label class="form-label">Header Alignment</label><select id="headerAlign" class="form-select"><option value="center">Center</option><option value="left">Left</option><option value="right">Right</option></select></div>
    <div class="form-group"><label class="form-label">Footer Text <span>({page}, {total}, {date})</span></label><input type="text" class="form-input" id="footerText" value="Page {page} of {total}"></div>
    <div class="form-group"><label class="form-label">Footer Alignment</label><select id="footerAlign" class="form-select"><option value="center">Center</option><option value="left">Left</option><option value="right">Right</option></select></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-group"><label class="form-label">Font Size</label><input type="number" class="form-input" id="hfSize" value="10" min="7" max="22"></div>
      <div class="form-group"><label class="form-label">Color</label><input type="color" id="hfColor" value="#475569" style="width:100%;height:38px;border:none;border-radius:8px;"></div>
    </div>
    <div class="form-group"><label class="toggle-switch"><input type="checkbox" id="hfLine"><div class="toggle-track"></div><span class="toggle-label">Add Subtle Divider Line</span></label></div>`;

  processBtn.textContent = '📋 Apply Header & Footer';

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    currentFile = files[0];
    pdfBytes = new Uint8Array(await currentFile.arrayBuffer());
    sizeInfo.textContent = ProCore.formatBytes(currentFile.size);
    previewBody.innerHTML = `<div class="status-msg status-msg--info">ℹ️ Ready to stamp header/footer on <strong>${ProCore.escapeHtml(currentFile.name)}</strong></div>`;
    workspace.style.display = '';
    downloadArea.style.display = 'none';
  });

  processBtn.addEventListener('click', async () => {
    if (!pdfBytes) return;
    processBtn.disabled = true;
    try {
      const { PDFDocument, StandardFonts, rgb } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const pages = doc.getPages();
      const hTpl = document.getElementById('headerText').value;
      const fTpl = document.getElementById('footerText').value;
      const hAlign = document.getElementById('headerAlign').value;
      const fAlign = document.getElementById('footerAlign').value;
      const size = parseInt(document.getElementById('hfSize').value, 10) || 10;
      const c = ProCore.hexToRgb(document.getElementById('hfColor').value);
      const drawLine = document.getElementById('hfLine').checked;
      const today = new Date().toLocaleDateString();
      const col = rgb(c.r / 255, c.g / 255, c.b / 255);

      pages.forEach((p, idx) => {
        const { width, height } = p.getSize();
        const sub = (t) => t.replace(/\{page\}/g, idx + 1).replace(/\{total\}/g, pages.length).replace(/\{date\}/g, today);
        const calcX = (txt, al) => {
          const w = font.widthOfTextAtSize(txt, size);
          return al === 'left' ? 32 : al === 'right' ? width - w - 32 : (width - w) / 2;
        };
        if (hTpl) {
          const ht = sub(hTpl);
          p.drawText(ht, { x: calcX(ht, hAlign), y: height - 26, size, font, color: col });
          if (drawLine) p.drawLine({ start: { x: 32, y: height - 34 }, end: { x: width - 32, y: height - 34 }, thickness: 0.5, color: col, opacity: 0.45 });
        }
        if (fTpl) {
          const ft = sub(fTpl);
          p.drawText(ft, { x: calcX(ft, fAlign), y: 18, size, font, color: col });
          if (drawLine) p.drawLine({ start: { x: 32, y: 32 }, end: { x: width - 32, y: 32 }, thickness: 0.5, color: col, opacity: 0.45 });
        }
      });

      const bytes = await doc.save();
      window._hfPdf = new Blob([bytes], { type: 'application/pdf' });
      previewBody.innerHTML = `<div class="status-msg status-msg--success">✅ Header &amp; footer applied to ${pages.length} page(s)!</div>`;
      downloadArea.style.display = '';
      ProCore.toast('Header & footer added!', 'success');
    } catch (err) {
      ProCore.toast(err.message, 'error');
    } finally {
      processBtn.disabled = false;
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._hfPdf) ProCore.downloadBlob(window._hfPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-hf.pdf`);
  });
})();
