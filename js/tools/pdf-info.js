/**
 * pdf-info.js — Deep PDF Inspector & Analyzer (local pdf-lib + PDF.js)
 */
(function () {
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const processBtn = document.getElementById('processBtn');
  const downloadArea = document.getElementById('downloadArea');
  if (processBtn) processBtn.style.display = 'none';
  if (downloadArea) downloadArea.style.display = 'none';

  const ctrl = document.getElementById('toolControls');
  if (ctrl) ctrl.innerHTML = `<p class="text-muted" style="font-size:.86rem;">Upload a PDF to inspect pages, sizes, orientation, metadata, encryption, and estimated word count.</p>`;

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      const file = files[0];
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { PDFDocument } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const pages = doc.getPages();
      let words = 0;
      try {
        const jsDoc = await ProCore.openPDFJS(bytes);
        for (let i = 1; i <= Math.min(20, jsDoc.numPages); i++) {
          const p = await jsDoc.getPage(i);
          const tc = await p.getTextContent();
          words += tc.items.map((it) => it.str).join(' ').split(/\s+/).filter(Boolean).length;
        }
      } catch {}

      const p1 = pages[0]?.getSize() || { width: 0, height: 0 };
      const rows = [
        ['File Name', file.name],
        ['File Size', ProCore.formatBytes(file.size)],
        ['Pages', pages.length],
        ['Encrypted', doc.isEncrypted ? 'Yes 🔒' : 'No'],
        ['Page 1 Size', `${Math.round(p1.width)} × ${Math.round(p1.height)} pt (${(p1.width / 72).toFixed(2)}″ × ${(p1.height / 72).toFixed(2)}″)`],
        ['Title', doc.getTitle() || '—'],
        ['Author', doc.getAuthor() || '—'],
        ['Subject', doc.getSubject() || '—'],
        ['Keywords', doc.getKeywords() || '—'],
        ['Creator', doc.getCreator() || '—'],
        ['Producer', doc.getProducer() || '—'],
        ['Words (first 20p)', words.toLocaleString()],
      ];
      sizeInfo.textContent = `${pages.length} pages · ${ProCore.formatBytes(file.size)}`;
      const report = Object.fromEntries(rows);
      previewBody.innerHTML = `
        <div class="pro-stat-grid">
          <div class="pro-stat-box"><div class="pro-stat-box__val">${pages.length}</div><div class="pro-stat-box__lbl">Pages</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val">${ProCore.formatBytes(file.size)}</div><div class="pro-stat-box__lbl">Size</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val">${words.toLocaleString()}</div><div class="pro-stat-box__lbl">Words</div></div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:.88rem;margin-top:12px;">
          ${rows.map(([k, v]) => `<tr style="border-bottom:1px solid var(--clr-border);"><td style="padding:8px;color:var(--clr-text-muted);width:38%;">${ProCore.escapeHtml(k)}</td><td style="padding:8px;font-weight:600;word-break:break-word;">${ProCore.escapeHtml(String(v))}</td></tr>`).join('')}
        </table>
        <button type="button" class="btn btn--ghost btn--sm" id="dlReportBtn" style="margin-top:14px;">⬇ Export JSON Report</button>`;
      document.getElementById('dlReportBtn').addEventListener('click', () => {
        ProCore.downloadBlob(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }), `${ProCore.stripExt(file.name)}-info.json`);
      });
      workspace.style.display = '';
    } catch (err) {
      ProCore.toast('Could not analyze PDF: ' + err.message, 'error');
    }
  });
})();
