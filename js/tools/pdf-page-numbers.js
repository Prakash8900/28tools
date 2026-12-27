/**
 * pdf-page-numbers.js — Pro PDF Page Numbers (local pdf-lib, Roman/Arabic/Custom, Skip Cover)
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
    <div class="form-group"><label class="form-label">Position</label>
      <select id="pnPos" class="form-select">
        <option value="bottom-center">Bottom Center</option>
        <option value="bottom-right">Bottom Right</option>
        <option value="bottom-left">Bottom Left</option>
        <option value="top-center">Top Center</option>
        <option value="top-right">Top Right</option>
        <option value="top-left">Top Left</option>
      </select>
    </div>
    <div class="form-group"><label class="form-label">Number Format</label>
      <select id="pnFmt" class="form-select">
        <option value="num">1, 2, 3…</option>
        <option value="of">Page 1 of N</option>
        <option value="slash">1 / N</option>
        <option value="roman">i, ii, iii…</option>
      </select>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <div class="form-group"><label class="form-label">Start Number</label><input type="number" class="form-input" id="pnStart" value="1" min="1"></div>
      <div class="form-group"><label class="form-label">Font Size</label><input type="number" class="form-input" id="pnSize" value="11" min="7" max="28"></div>
    </div>
    <div class="form-group"><label class="form-label">Color</label><input type="color" id="pnColor" value="#334155" style="width:48px;height:36px;border:none;border-radius:8px;cursor:pointer;"></div>
    <div class="form-group"><label class="toggle-switch"><input type="checkbox" id="pnSkipFirst"><div class="toggle-track"></div><span class="toggle-label">Skip Cover Page (Page 1)</span></label></div>`;

  const toRoman = (num) => {
    const map = [[1000,'m'],[900,'cm'],[500,'d'],[400,'cd'],[100,'c'],[90,'xc'],[50,'l'],[40,'xl'],[10,'x'],[9,'ix'],[5,'v'],[4,'iv'],[1,'i']];
    let n = num, s = '';
    for (const [v, r] of map) { while (n >= v) { s += r; n -= v; } }
    return s;
  };

  processBtn.textContent = '🔢 Add Page Numbers';

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    currentFile = files[0];
    pdfBytes = new Uint8Array(await currentFile.arrayBuffer());
    sizeInfo.textContent = ProCore.formatBytes(currentFile.size);
    previewBody.innerHTML = `<div class="status-msg status-msg--info">ℹ️ Ready to number <strong>${ProCore.escapeHtml(currentFile.name)}</strong></div>`;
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
      const pos = document.getElementById('pnPos').value;
      const fmt = document.getElementById('pnFmt').value;
      const start = parseInt(document.getElementById('pnStart').value, 10) || 1;
      const size = parseInt(document.getElementById('pnSize').value, 10) || 11;
      const c = ProCore.hexToRgb(document.getElementById('pnColor').value);
      const skipFirst = document.getElementById('pnSkipFirst').checked;
      const total = pages.length - (skipFirst ? 1 : 0);

      pages.forEach((p, idx) => {
        if (skipFirst && idx === 0) return;
        const n = start + idx - (skipFirst ? 1 : 0);
        const label = fmt === 'of' ? `Page ${n} of ${start + total - 1}` : fmt === 'slash' ? `${n} / ${start + total - 1}` : fmt === 'roman' ? toRoman(n) : String(n);
        const { width, height } = p.getSize();
        const tw = font.widthOfTextAtSize(label, size);
        const y = pos.startsWith('top') ? height - 30 : 22;
        const x = pos.endsWith('left') ? 32 : pos.endsWith('right') ? width - tw - 32 : (width - tw) / 2;
        p.drawText(label, { x, y, size, font, color: rgb(c.r / 255, c.g / 255, c.b / 255) });
      });

      const bytes = await doc.save();
      window._numberedPdf = new Blob([bytes], { type: 'application/pdf' });
      previewBody.innerHTML = `<div class="status-msg status-msg--success">✅ Added page numbers to ${total} page(s)!</div>`;
      downloadArea.style.display = '';
      ProCore.toast('Page numbers added!', 'success');
    } catch (err) {
      ProCore.toast(err.message, 'error');
    } finally {
      processBtn.disabled = false;
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._numberedPdf) ProCore.downloadBlob(window._numberedPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-numbered.pdf`);
  });
})();
