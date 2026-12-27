(function () {
  const workspace = document.getElementById('workspace');
  const statusArea = document.getElementById('statusArea');
  const docPreview = document.getElementById('docPreview');
  const docStats = document.getElementById('docStats');
  let fileName = 'document';
  let lastBytes = null;
  let lastMd = '';
  let lastTxt = '';

  async function extractDoc() {
    if (!lastBytes) return;
    const detectHeadings = document.getElementById('detectHeadings').checked;
    const pageBreaks = document.getElementById('pageBreaks').checked;
    const pdfJsDoc = await ProCore.openPDFJS(lastBytes);

    let htmlParts = [];
    let mdParts = [];
    let txtParts = [];
    let wordCount = 0;

    // First estimate median font size
    const sizes = [];
    for (let pn = 1; pn <= Math.min(5, pdfJsDoc.numPages); pn++) {
      const p = await pdfJsDoc.getPage(pn);
      const tc = await p.getTextContent();
      for (const it of tc.items) {
        if (it.str && it.str.trim() && it.transform) {
          sizes.push(Math.round(Math.abs(it.transform[0] || it.height || 12)));
        }
      }
    }
    sizes.sort((a, b) => a - b);
    const bodySize = sizes.length ? sizes[Math.floor(sizes.length * 0.5)] : 12;

    for (let pn = 1; pn <= pdfJsDoc.numPages; pn++) {
      ProCore.setProgress(statusArea, (pn / pdfJsDoc.numPages) * 100, `Converting page ${pn}/${pdfJsDoc.numPages}…`);
      const p = await pdfJsDoc.getPage(pn);
      const tc = await p.getTextContent();

      // Group text items into visual lines by Y coordinate
      const lineMap = new Map();
      for (const it of tc.items) {
        if (!it.str) continue;
        const y = Math.round(it.transform[5] / 4) * 4;
        if (!lineMap.has(y)) lineMap.set(y, []);
        lineMap.get(y).push({
          x: it.transform[4],
          str: it.str,
          size: Math.abs(it.transform[0] || it.height || bodySize),
        });
      }
      const ys = Array.from(lineMap.keys()).sort((a, b) => b - a);
      const lines = ys.map((y) => {
        const items = lineMap.get(y).sort((a, b) => a.x - b.x);
        const text = items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
        const maxSize = Math.max(...items.map((i) => i.size));
        return { text, size: maxSize };
      }).filter((l) => l.text);

      for (const l of lines) {
        wordCount += l.text.split(/\s+/).filter(Boolean).length;
        const esc = ProCore.escapeHtml(l.text);
        if (detectHeadings && l.size >= bodySize * 1.45 && l.text.length < 120) {
          htmlParts.push(`<h1>${esc}</h1>`);
          mdParts.push(`# ${l.text}`);
        } else if (detectHeadings && l.size >= bodySize * 1.2 && l.text.length < 120) {
          htmlParts.push(`<h2>${esc}</h2>`);
          mdParts.push(`## ${l.text}`);
        } else {
          htmlParts.push(`<p>${esc}</p>`);
          mdParts.push(l.text);
        }
        txtParts.push(l.text);
      }

      if (pageBreaks && pn < pdfJsDoc.numPages) {
        htmlParts.push(`<hr style="page-break-after:always;border:none;border-top:1px dashed #cbd5e1;margin:20px 0;">`);
        mdParts.push(`\n---\n`);
        txtParts.push(`\n--- Page ${pn + 1} ---\n`);
      }
    }

    statusArea.innerHTML = '';
    docPreview.innerHTML = htmlParts.join('\n') || '<p><em>No selectable text found (this PDF may be scanned images).</em></p>';
    lastMd = mdParts.join('\n\n');
    lastTxt = txtParts.join('\n');
    docStats.innerHTML = `
      <div class="pro-stat-box"><div class="pro-stat-box__val">${pdfJsDoc.numPages}</div><div class="pro-stat-box__lbl">Pages</div></div>
      <div class="pro-stat-box"><div class="pro-stat-box__val">${wordCount.toLocaleString()}</div><div class="pro-stat-box__lbl">Words</div></div>
    `;
    workspace.style.display = '';
    ProCore.toast(`Converted ${pdfJsDoc.numPages} page(s)!`, 'success');
  }

  function wrapHtmlDoc(bodyHtml) {
    return `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${ProCore.escapeHtml(fileName)}</title><style>body{font-family:Calibri,Arial,sans-serif;line-height:1.5;color:#111;max-width:800px;margin:0 auto;padding:24px;}h1{font-size:22pt;margin:14pt 0 6pt;}h2{font-size:15pt;margin:12pt 0 4pt;}p{margin:0 0 8pt;}</style></head><body>${bodyHtml}</body></html>`;
  }

  document.getElementById('detectHeadings').addEventListener('change', extractDoc);
  document.getElementById('pageBreaks').addEventListener('change', extractDoc);
  document.getElementById('dlWordBtn').addEventListener('click', () => {
    const docHtml = wrapHtmlDoc(docPreview.innerHTML);
    ProCore.downloadBlob(new Blob(['\ufeff', docHtml], { type: 'application/msword' }), `${fileName}.doc`);
  });
  document.getElementById('dlHtmlBtn').addEventListener('click', () => {
    ProCore.downloadBlob(new Blob([wrapHtmlDoc(docPreview.innerHTML)], { type: 'text/html' }), `${fileName}.html`);
  });
  document.getElementById('dlMdBtn').addEventListener('click', () => {
    ProCore.downloadBlob(new Blob([lastMd], { type: 'text/markdown' }), `${fileName}.md`);
  });
  document.getElementById('dlTxtBtn').addEventListener('click', () => {
    ProCore.downloadBlob(new Blob([lastTxt], { type: 'text/plain' }), `${fileName}.txt`);
  });
  document.getElementById('copyBtn').addEventListener('click', () => ProCore.copyText(docPreview.innerText));

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      fileName = ProCore.stripExt(files[0].name);
      lastBytes = new Uint8Array(await files[0].arrayBuffer());
      await extractDoc();
    } catch (err) {
      statusArea.innerHTML = '';
      ProCore.toast('Conversion failed: ' + err.message, 'error');
    }
  });
})();
