/**
 * pdf-unlock.js — Unlock Password-Protected PDF (Pro)
 * Uses local PDF.js decryption + pdf-lib rebuild (100% browser-based, zero uploads)
 */
(function () {
  let currentFile = null;
  let pdfBytes = null;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <label class="form-label" for="pdfPass">PDF Password <span>(leave blank if only restricted from printing/copying)</span></label>
      <div style="display:flex;gap:6px;">
        <input type="password" class="form-input" id="pdfPass" placeholder="Enter password" autocomplete="current-password" style="flex:1;">
        <button type="button" class="btn btn--ghost btn--sm" id="toggleUnlockPw">👁</button>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label" for="unlockDpi">Output Quality (for encrypted PDFs)</label>
      <select class="form-select" id="unlockDpi">
        <option value="2">High (150 DPI — Recommended)</option>
        <option value="2.8">Ultra (200 DPI — Sharpest Text)</option>
        <option value="1.5">Compact (110 DPI — Smaller File)</option>
      </select>
    </div>
    <div class="status-msg status-msg--info" style="margin-top:8px;">ℹ️ Only unlock PDFs you own or have permission to access. Processed 100% locally.</div>`;

  document.getElementById('toggleUnlockPw').addEventListener('click', () => {
    const el = document.getElementById('pdfPass');
    el.type = el.type === 'password' ? 'text' : 'password';
  });

  processBtn.textContent = '🔓 Unlock PDF';

  async function loadFile(file) {
    currentFile = file;
    pdfBytes = new Uint8Array(await file.arrayBuffer());
    previewBody.innerHTML = `<div class="status-msg status-msg--info">ℹ️ Ready to unlock <strong>${ProCore.escapeHtml(file.name)}</strong> (${ProCore.formatBytes(file.size)}). Enter password if prompted.</div>`;
    sizeInfo.textContent = ProCore.formatBytes(file.size);
    workspace.style.display = '';
    downloadArea.style.display = 'none';
  }

  processBtn.addEventListener('click', async () => {
    if (!pdfBytes) return;
    const pass = document.getElementById('pdfPass').value;
    const scale = parseFloat(document.getElementById('unlockDpi').value) || 2;
    processBtn.disabled = true;
    processBtn.innerHTML = '<span class="spinner"></span> Unlocking…';
    try {
      const { PDFDocument } = await ProCore.loadPDFLib();
      // First try direct lossless pdf-lib unlock (works for owner-restricted or unencrypted PDFs)
      try {
        const directDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
        const bytes = await directDoc.save();
        window._unlockedPdf = new Blob([bytes], { type: 'application/pdf' });
        previewBody.innerHTML = `<div class="status-msg status-msg--success">✅ PDF unlocked losslessly! (${directDoc.getPageCount()} pages, original text preserved)</div>`;
        sizeInfo.textContent = `${directDoc.getPageCount()} pages · ${ProCore.formatBytes(window._unlockedPdf.size)}`;
        downloadArea.style.display = '';
        ProCore.toast('Unlocked PDF ready!', 'success');
        return;
      } catch {
        // Password-encrypted -> decrypt with PDF.js using the supplied password & rebuild clean PDF
      }

      const pdfJsDoc = await ProCore.openPDFJS(pdfBytes, pass || '');
      const outDoc = await PDFDocument.create();
      for (let i = 1; i <= pdfJsDoc.numPages; i++) {
        ProCore.setProgress(previewBody, (i / pdfJsDoc.numPages) * 100, `Decrypting page ${i} of ${pdfJsDoc.numPages}…`);
        const page = await pdfJsDoc.getPage(i);
        const vp1 = page.getViewport({ scale: 1 });
        const rvp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = rvp.width; canvas.height = rvp.height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: rvp }).promise;
        const imgBytes = await (await ProCore.canvasToBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer();
        const img = await outDoc.embedJpg(imgBytes);
        const p = outDoc.addPage([vp1.width, vp1.height]);
        p.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
      }
      const outBytes = await outDoc.save();
      const blob = new Blob([outBytes], { type: 'application/pdf' });
      window._unlockedPdf = blob;
      previewBody.innerHTML = `<div class="status-msg status-msg--success">✅ PDF unlocked &amp; decrypted! All ${pdfJsDoc.numPages} pages are now password-free.</div>`;
      sizeInfo.textContent = `${pdfJsDoc.numPages} pages · ${ProCore.formatBytes(blob.size)}`;
      downloadArea.style.display = '';
      ProCore.toast('PDF unlocked!', 'success');
    } catch (e) {
      let msg = e?.message || 'Unknown error';
      if (e?.name === 'PasswordException') {
        msg = e.code === 1
          ? 'This PDF requires a password. Please enter it above and try again.'
          : 'Incorrect password. Please double-check and try again.';
      }
      previewBody.innerHTML = `<div class="status-msg status-msg--error">${ProCore.escapeHtml(msg)}</div>`;
      ProCore.toast(msg, 'error');
    } finally {
      processBtn.disabled = false;
      processBtn.textContent = 'Unlock PDF';
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._unlockedPdf) {
      const name = currentFile ? `${ProCore.stripExt(currentFile.name)}-unlocked.pdf` : 'unlocked.pdf';
      ProCore.downloadBlob(window._unlockedPdf, name);
    }
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();