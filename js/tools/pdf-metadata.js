/**
 * pdf-metadata.js — Pro PDF Metadata Editor & Privacy Stripper (local pdf-lib)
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
    <div class="form-group"><label class="form-label">Title</label><input type="text" class="form-input" id="mTitle"></div>
    <div class="form-group"><label class="form-label">Author</label><input type="text" class="form-input" id="mAuthor"></div>
    <div class="form-group"><label class="form-label">Subject</label><input type="text" class="form-input" id="mSubject"></div>
    <div class="form-group"><label class="form-label">Keywords (comma separated)</label><input type="text" class="form-input" id="mKeywords"></div>
    <div class="form-group"><label class="form-label">Creator</label><input type="text" class="form-input" id="mCreator"></div>
    <div class="form-group"><label class="form-label">Producer</label><input type="text" class="form-input" id="mProducer"></div>
    <button type="button" class="btn btn--ghost btn--sm" id="stripMetaBtn" style="width:100%;color:var(--clr-pdf);">🧹 Clear All Metadata (Privacy)</button>`;

  document.getElementById('stripMetaBtn').addEventListener('click', () => {
    ['mTitle', 'mAuthor', 'mSubject', 'mKeywords', 'mCreator', 'mProducer'].forEach((id) => { document.getElementById(id).value = ''; });
    ProCore.toast('Fields cleared — click Save Metadata to strip!', 'info');
  });

  processBtn.textContent = '💾 Save Metadata';

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      currentFile = files[0];
      pdfBytes = new Uint8Array(await currentFile.arrayBuffer());
      const { PDFDocument } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      document.getElementById('mTitle').value = doc.getTitle() || '';
      document.getElementById('mAuthor').value = doc.getAuthor() || '';
      document.getElementById('mSubject').value = doc.getSubject() || '';
      document.getElementById('mKeywords').value = doc.getKeywords() || '';
      document.getElementById('mCreator').value = doc.getCreator() || '';
      document.getElementById('mProducer').value = doc.getProducer() || '';
      sizeInfo.textContent = `${doc.getPageCount()} pages · ${ProCore.formatBytes(currentFile.size)}`;
      previewBody.innerHTML = `<div class="status-msg status-msg--info">ℹ️ Loaded <strong>${ProCore.escapeHtml(currentFile.name)}</strong>. Edit any field or click Clear All for privacy.</div>`;
      workspace.style.display = '';
      downloadArea.style.display = 'none';
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });

  processBtn.addEventListener('click', async () => {
    if (!pdfBytes) return;
    processBtn.disabled = true;
    try {
      const { PDFDocument } = await ProCore.loadPDFLib();
      const doc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      doc.setTitle(document.getElementById('mTitle').value);
      doc.setAuthor(document.getElementById('mAuthor').value);
      doc.setSubject(document.getElementById('mSubject').value);
      const kw = document.getElementById('mKeywords').value.split(',').map((s) => s.trim()).filter(Boolean);
      doc.setKeywords(kw);
      doc.setCreator(document.getElementById('mCreator').value);
      doc.setProducer(document.getElementById('mProducer').value);
      doc.setModificationDate(new Date());
      const bytes = await doc.save();
      window._metaPdf = new Blob([bytes], { type: 'application/pdf' });
      previewBody.innerHTML = `<div class="status-msg status-msg--success">✅ Metadata updated successfully!</div>`;
      downloadArea.style.display = '';
      ProCore.toast('Metadata saved!', 'success');
    } finally {
      processBtn.disabled = false;
    }
  });

  downloadBtn.addEventListener('click', () => {
    if (window._metaPdf) ProCore.downloadBlob(window._metaPdf, `${ProCore.stripExt(currentFile?.name || 'file')}-updated.pdf`);
  });
})();