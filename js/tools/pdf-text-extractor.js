/**
 * pdf-text-extractor.js — Pro PDF Text Extractor (local PDF.js, TXT/MD/JSON export)
 */
(function () {
  let pdfJsDoc = null, currentFile = null, extractedPages = [];
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group"><label class="form-label">Export Format</label>
      <select id="extFmt" class="form-select"><option value="txt">Plain Text (.txt)</option><option value="md">Markdown (.md)</option><option value="json">Structured JSON (.json)</option></select>
    </div>
    <div class="form-group">
      <label class="toggle-switch"><input type="checkbox" id="addHeaders" checked><div class="toggle-track"></div><span class="toggle-label">Include Page Headers</span></label>
    </div>
    <button type="button" class="btn btn--ghost btn--sm" id="copyExtractedBtn" style="width:100%;">📋 Copy All Text</button>
    <div id="extStats" class="pro-stat-grid"></div>`;

  processBtn.textContent = '📝 Extract Text';

  document.getElementById('copyExtractedBtn').addEventListener('click', () => {
    const ta = document.getElementById('extractedArea');
    if (ta && ta.value) ProCore.copyText(ta.value);
  });

  function formatOutput() {
    const fmt = document.getElementById('extFmt').value;
    const headers = document.getElementById('addHeaders').checked;
    if (fmt === 'json') return JSON.stringify(extractedPages, null, 2);
    if (fmt === 'md') return extractedPages.map((p) => (headers ? `## Page ${p.page}\n\n` : '') + p.text).join('\n\n---\n\n');
    return extractedPages.map((p) => (headers ? `=== Page ${p.page} ===\n` : '') + p.text).join('\n\n');
  }

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      currentFile = files[0];
      const bytes = new Uint8Array(await currentFile.arrayBuffer());
      pdfJsDoc = await ProCore.openPDFJS(bytes);
      sizeInfo.textContent = `${pdfJsDoc.numPages} pages · ${ProCore.formatBytes(currentFile.size)}`;
      workspace.style.display = '';
      processBtn.click();
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });

  processBtn.addEventListener('click', async () => {
    if (!pdfJsDoc) return;
    processBtn.disabled = true;
    extractedPages = [];
    let words = 0, chars = 0;
    try {
      for (let i = 1; i <= pdfJsDoc.numPages; i++) {
        ProCore.setProgress(previewBody, (i / pdfJsDoc.numPages) * 100, `Extracting page ${i}/${pdfJsDoc.numPages}…`);
        const p = await pdfJsDoc.getPage(i);
        const tc = await p.getTextContent();
        const text = tc.items.map((it) => it.str + (it.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').trim();
        words += text.split(/\s+/).filter(Boolean).length;
        chars += text.length;
        extractedPages.push({ page: i, text });
      }
      const out = formatOutput();
      document.getElementById('extStats').innerHTML = `
        <div class="pro-stat-box"><div class="pro-stat-box__val">${words.toLocaleString()}</div><div class="pro-stat-box__lbl">Words</div></div>
        <div class="pro-stat-box"><div class="pro-stat-box__val">${chars.toLocaleString()}</div><div class="pro-stat-box__lbl">Chars</div></div>`;
      previewBody.innerHTML = `<textarea id="extractedArea" class="form-input" style="width:100%;min-height:420px;font-family:var(--font-mono);font-size:.84rem;line-height:1.55;resize:vertical;">${ProCore.escapeHtml(out)}</textarea>`;
      downloadArea.style.display = '';
      ProCore.toast(`Extracted ${words.toLocaleString()} words!`, 'success');
    } finally {
      processBtn.disabled = false;
    }
  });

  document.getElementById('extFmt').addEventListener('change', () => {
    const ta = document.getElementById('extractedArea');
    if (ta && extractedPages.length) ta.value = formatOutput();
  });
  document.getElementById('addHeaders').addEventListener('change', () => {
    const ta = document.getElementById('extractedArea');
    if (ta && extractedPages.length) ta.value = formatOutput();
  });

  downloadBtn.addEventListener('click', () => {
    const fmt = document.getElementById('extFmt').value;
    const text = document.getElementById('extractedArea')?.value || formatOutput();
    const mime = fmt === 'json' ? 'application/json' : fmt === 'md' ? 'text/markdown' : 'text/plain';
    ProCore.downloadBlob(new Blob([text], { type: mime }), `${ProCore.stripExt(currentFile?.name || 'extracted')}.${fmt}`);
  });
})();