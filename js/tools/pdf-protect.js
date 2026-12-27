/**
 * pdf-protect.js — REAL RC4 128-bit PDF Password Encryption (Pro)
 * Powered by local @pdfsmaller/pdf-encrypt-lite + pdf-lib (zero uploads!)
 */
(function () {
  let currentFile = null;
  let pdfBytes = null;
  let pageCount = 0;
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <label class="form-label" for="userPass">Open Password <span>(required to view PDF)</span></label>
      <div style="display:flex;gap:6px;">
        <input type="password" class="form-input" id="userPass" placeholder="Enter strong password" autocomplete="new-password" style="flex:1;">
        <button type="button" class="btn btn--ghost btn--sm" id="togglePwBtn" title="Show/hide">👁</button>
      </div>
      <div class="pw-meter"><div class="pw-meter__fill" id="pwFill"></div></div>
      <small id="pwLabel" class="text-muted" style="font-size:.76rem;"></small>
    </div>
    <div class="form-group">
      <label class="form-label" for="ownerPass">Owner Password <span>(optional, for permissions)</span></label>
      <input type="password" class="form-input" id="ownerPass" placeholder="Leave blank to reuse open password" autocomplete="new-password">
    </div>
    <div class="form-group">
      <label class="form-label">Document Permissions</label>
      <label class="toggle-switch" style="margin-bottom:8px;"><input type="checkbox" id="allowPrint" checked><div class="toggle-track"></div><span class="toggle-label">Allow Printing</span></label>
      <label class="toggle-switch" style="margin-bottom:8px;"><input type="checkbox" id="allowCopy" checked><div class="toggle-track"></div><span class="toggle-label">Allow Copying Text &amp; Images</span></label>
      <label class="toggle-switch" style="margin-bottom:8px;"><input type="checkbox" id="allowModify"><div class="toggle-track"></div><span class="toggle-label">Allow Editing / Modifying</span></label>
      <label class="toggle-switch"><input type="checkbox" id="allowAnnotate" checked><div class="toggle-track"></div><span class="toggle-label">Allow Comments &amp; Forms</span></label>
    </div>
    <div class="status-msg status-msg--info" style="margin-top:8px;">🔐 Real <strong>RC4 128-bit PDF encryption</strong> — Adobe, Chrome, Safari &amp; Preview will prompt for the password before opening.</div>`;

  const userPassEl = document.getElementById('userPass');
  const pwFill = document.getElementById('pwFill');
  const pwLabel = document.getElementById('pwLabel');

  document.getElementById('togglePwBtn').addEventListener('click', () => {
    userPassEl.type = userPassEl.type === 'password' ? 'text' : 'password';
  });

  userPassEl.addEventListener('input', () => {
    const v = userPassEl.value;
    let score = 0;
    if (v.length >= 6) score += 25;
    if (v.length >= 10) score += 25;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score += 20;
    if (/\d/.test(v)) score += 15;
    if (/[^A-Za-z0-9]/.test(v)) score += 15;
    pwFill.style.width = score + '%';
    if (!v) { pwLabel.textContent = ''; return; }
    if (score < 40) { pwFill.style.background = '#dc2626'; pwLabel.textContent = 'Weak password'; }
    else if (score < 75) { pwFill.style.background = '#f59e0b'; pwLabel.textContent = 'Medium strength'; }
    else { pwFill.style.background = '#10b981'; pwLabel.textContent = 'Strong password ✓'; }
  });

  processBtn.textContent = '🔒 Encrypt & Protect PDF';

  async function loadFile(file) {
    try {
      currentFile = file;
      pdfBytes = new Uint8Array(await file.arrayBuffer());
      const { PDFDocument } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      pageCount = doc.getPageCount();
      sizeInfo.textContent = `${pageCount} pages · ${ProCore.formatBytes(file.size)}`;
      previewBody.innerHTML = `<div class="pro-stat-grid">
        <div class="pro-stat-box"><div class="pro-stat-box__val">${pageCount}</div><div class="pro-stat-box__lbl">Pages</div></div>
        <div class="pro-stat-box"><div class="pro-stat-box__val">${ProCore.formatBytes(file.size)}</div><div class="pro-stat-box__lbl">Size</div></div>
        <div class="pro-stat-box"><div class="pro-stat-box__val">RC4-128</div><div class="pro-stat-box__lbl">Cipher</div></div>
      </div><div class="status-msg status-msg--info">ℹ️ Enter a password and click <strong>Encrypt &amp; Protect PDF</strong>.</div>`;
      workspace.style.display = '';
      downloadArea.style.display = 'none';
    } catch (err) {
      workspace.style.display = '';
      previewBody.innerHTML = `<div class="status-msg status-msg--error">Could not read PDF: ${ProCore.escapeHtml(err.message)}</div>`;
      ProCore.toast('Could not read PDF: ' + err.message, 'error');
    }
  }

  processBtn.addEventListener('click', async () => {
    const uPass = userPassEl.value;
    if (!uPass) {
      previewBody.innerHTML = '<div class="status-msg status-msg--error">Please enter a password to lock this PDF.</div>';
      return;
    }
    if (!pdfBytes) return;
    processBtn.disabled = true;
    processBtn.innerHTML = '<span class="spinner"></span> Encrypting with RC4-128…';
    try {
      const encryptLib = await ProCore.loadPDFEncrypt();
      const { PDFDocument } = await ProCore.loadPDFLib();
      // Normalize via pdf-lib so structure & xref are clean before encrypting
      const cleanDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const cleanBytes = await cleanDoc.save({ useObjectStreams: false });
      const oPass = document.getElementById('ownerPass').value || uPass;
      const encryptedBytes = await encryptLib.encryptPDF(cleanBytes, uPass, {
        ownerPassword: oPass,
        allowPrinting: document.getElementById('allowPrint').checked,
        allowHighQualityPrint: document.getElementById('allowPrint').checked,
        allowCopying: document.getElementById('allowCopy').checked,
        allowExtraction: document.getElementById('allowCopy').checked,
        allowModifying: document.getElementById('allowModify').checked,
        allowAssembly: document.getElementById('allowModify').checked,
        allowAnnotating: document.getElementById('allowAnnotate').checked,
        allowFillingForms: document.getElementById('allowAnnotate').checked,
      });
      const blob = new Blob([encryptedBytes], { type: 'application/pdf' });
      window._protectedPdf = blob;
      previewBody.innerHTML = `
        <div class="status-msg status-msg--success">PDF is genuinely encrypted with RC4 128-bit password protection! Opening this file in any PDF reader will require your password.</div>
        <div class="pro-stat-grid">
          <div class="pro-stat-box"><div class="pro-stat-box__val">${pageCount}</div><div class="pro-stat-box__lbl">Pages Locked</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val">${ProCore.formatBytes(blob.size)}</div><div class="pro-stat-box__lbl">Protected Size</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val">LOCKED</div><div class="pro-stat-box__lbl">Status</div></div>
        </div>`;
      sizeInfo.textContent = `Protected · ${ProCore.formatBytes(blob.size)}`;
      downloadArea.style.display = '';
      ProCore.toast('PDF encrypted successfully!', 'success');
    } catch (err) {
      let msg = err?.message || 'Unknown error';
      if (err?.name === 'AlreadyEncryptedError') {
        msg = 'This PDF is already encrypted. Unlock it first before adding a new password.';
      } else if (err?.name === 'PasswordEncodingError') {
        msg = 'Please use standard ASCII characters (letters, numbers, symbols) for the password.';
      }
      previewBody.innerHTML = `<div class="status-msg status-msg--error">Encryption failed: ${ProCore.escapeHtml(msg)}</div>`;
      ProCore.toast('Encryption failed', 'error');
    } finally {
      processBtn.disabled = false;
      processBtn.textContent = 'Encrypt & Protect PDF';
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._protectedPdf) {
      const name = currentFile ? `${ProCore.stripExt(currentFile.name)}-protected.pdf` : 'protected.pdf';
      ProCore.downloadBlob(window._protectedPdf, name);
    }
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();