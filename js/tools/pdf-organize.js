/**
 * pdf-organize.js — iLovePDF-style Visual PDF Organizer
 * Supports multi-PDF import, drag-and-drop reorder, rotate, duplicate,
 * delete, insert blank page, reverse, select & extract, and undo.
 */
(function () {
  const workspace = document.getElementById('workspace');
  const grid = document.getElementById('orgGrid');
  const statusArea = document.getElementById('statusArea');
  const orgCount = document.getElementById('orgCount');
  const saveBtn = document.getElementById('saveOrgBtn');
  const undoBtn = document.getElementById('undoOrgBtn');

  let sources = []; // { id, name, bytes }
  let items = []; // { uid, type: 'page'|'blank', srcId, pageIndex, rotation, thumb, label, selected }
  let history = [];
  let uidSeq = 1;
  let dragIdx = null;

  function snapshot() {
    history.push(items.map((it) => ({ ...it })));
    if (history.length > 20) history.shift();
    undoBtn.disabled = history.length === 0;
  }

  async function addFiles(fileList) {
    const pdfs = fileList.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (!pdfs.length) {
      ProCore.toast('Please select valid PDF files', 'warning');
      return;
    }
    workspace.style.display = '';
    snapshot();

    let failedCount = 0;
    let firstError = '';
    for (let fIdx = 0; fIdx < pdfs.length; fIdx++) {
      const file = pdfs[fIdx];
      try {
        ProCore.setProgress(statusArea, (fIdx / pdfs.length) * 100, `Loading ${file.name}…`);
        const bytes = new Uint8Array(await file.arrayBuffer());
        const srcId = 's' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        sources.push({ id: srcId, name: file.name, bytes });

        const pdfJsDoc = await ProCore.openPDFJS(bytes);
        for (let p = 1; p <= pdfJsDoc.numPages; p++) {
          const thumb = await ProCore.renderPageThumb(pdfJsDoc, p, 160);
          items.push({
            uid: uidSeq++,
            type: 'page',
            srcId,
            pageIndex: p - 1,
            rotation: 0,
            thumb: thumb.dataUrl,
            width: thumb.width,
            height: thumb.height,
            label: `${ProCore.stripExt(file.name)} · p${p}`,
            selected: false,
          });
          ProCore.setProgress(
            statusArea,
            ((fIdx + p / pdfJsDoc.numPages) / pdfs.length) * 100,
            `Rendering ${file.name} (${p}/${pdfJsDoc.numPages})`
          );
        }
      } catch (err) {
        failedCount++;
        firstError = err?.name === 'PasswordException'
          ? `${file.name} is password-protected. Unlock it first.`
          : `Failed to read ${file.name}: ${err.message}`;
        ProCore.toast(firstError, 'error');
      }
    }
    statusArea.innerHTML = failedCount
      ? `<div class="status-msg status-msg--error">${ProCore.escapeHtml(firstError)}</div>`
      : '';
    renderGrid();
    if (failedCount < pdfs.length) {
      ProCore.toast(`Loaded ${pdfs.length - failedCount} PDF file(s)`, 'success');
    }
  }

  function renderGrid() {
    const selCount = items.filter((i) => i.selected).length;
    orgCount.textContent = `${items.length} page${items.length === 1 ? '' : 's'}${selCount ? ` · ${selCount} selected` : ''}`;

    grid.innerHTML = items
      .map(
        (it, idx) => `
        <div class="pdf-thumb-card ${it.selected ? 'selected' : ''}" draggable="true" data-idx="${idx}">
          <div class="pdf-thumb-stage" data-action="toggle" data-idx="${idx}">
            <span class="pdf-thumb-badge">${idx + 1}</span>
            ${
              it.type === 'blank'
                ? `<div style="width:72%;height:82%;background:#fff;border:1px dashed #94a3b8;border-radius:4px;display:flex;align-items:center;justify-content:center;color:#64748b;font-size:.72rem;font-weight:700;">BLANK</div>`
                : `<img class="pdf-thumb-img" src="${it.thumb}" alt="Page ${idx + 1}" style="transform:rotate(${it.rotation}deg);">`
            }
          </div>
          <div class="pdf-thumb-label" title="${ProCore.escapeHtml(it.label)}">${ProCore.escapeHtml(it.label)}</div>
          <div class="pdf-thumb-actions">
            <button type="button" class="pdf-thumb-btn" data-action="rotL" data-idx="${idx}" title="Rotate Left">↺</button>
            <button type="button" class="pdf-thumb-btn" data-action="rotR" data-idx="${idx}" title="Rotate Right">↻</button>
            <button type="button" class="pdf-thumb-btn" data-action="dup" data-idx="${idx}" title="Duplicate">⧉</button>
            <button type="button" class="pdf-thumb-btn pdf-thumb-btn--danger" data-action="del" data-idx="${idx}" title="Delete">✕</button>
          </div>
        </div>`
      )
      .join('');

    grid.querySelectorAll('.pdf-thumb-card').forEach((card) => {
      const idx = parseInt(card.dataset.idx, 10);
      card.addEventListener('dragstart', () => {
        dragIdx = idx;
        card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        grid.querySelectorAll('.drag-target').forEach((el) => el.classList.remove('drag-target'));
      });
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (dragIdx !== idx) card.classList.add('drag-target');
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-target'));
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-target');
        if (dragIdx === null || dragIdx === idx) return;
        snapshot();
        const [moved] = items.splice(dragIdx, 1);
        items.splice(idx, 0, moved);
        dragIdx = null;
        renderGrid();
      });
    });
  }

  grid.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    const idx = parseInt(el.dataset.idx, 10);
    if (Number.isNaN(idx) || !items[idx]) return;

    if (action === 'toggle') {
      items[idx].selected = !items[idx].selected;
    } else if (action === 'rotL') {
      snapshot();
      items[idx].rotation = (items[idx].rotation - 90 + 360) % 360;
    } else if (action === 'rotR') {
      snapshot();
      items[idx].rotation = (items[idx].rotation + 90) % 360;
    } else if (action === 'dup') {
      snapshot();
      items.splice(idx + 1, 0, { ...items[idx], uid: uidSeq++, selected: false });
    } else if (action === 'del') {
      snapshot();
      items.splice(idx, 1);
    }
    renderGrid();
  });

  async function buildPdf(subset, filename) {
    if (!subset.length) {
      ProCore.toast('No pages to export', 'warning');
      return;
    }
    saveBtn.disabled = true;
    const prevText = saveBtn.textContent;
    saveBtn.innerHTML = '<span class="spinner"></span> Building PDF…';
    try {
      const { PDFDocument, degrees } = await ProCore.loadPDFLib();
      const out = await PDFDocument.create();
      const loadedSrcs = new Map();
      for (const src of sources) {
        if (subset.some((it) => it.srcId === src.id)) {
          loadedSrcs.set(src.id, await PDFDocument.load(src.bytes, { ignoreEncryption: true }));
        }
      }

      for (let i = 0; i < subset.length; i++) {
        const it = subset[i];
        if (it.type === 'blank') {
          out.addPage([it.width || 595.28, it.height || 841.89]);
        } else {
          const srcDoc = loadedSrcs.get(it.srcId);
          const [copied] = await out.copyPages(srcDoc, [it.pageIndex]);
          if (it.rotation) {
            const cur = copied.getRotation().angle || 0;
            copied.setRotation(degrees((cur + it.rotation) % 360));
          }
          out.addPage(copied);
        }
      }
      const bytes = await out.save();
      ProCore.downloadBlob(new Blob([bytes], { type: 'application/pdf' }), filename);
      ProCore.toast(`Saved ${subset.length} page(s) as ${filename}`, 'success');
    } catch (err) {
      ProCore.toast('Export failed: ' + err.message, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = prevText;
    }
  }

  document.getElementById('addMoreBtn').addEventListener('click', () => document.getElementById('addMoreInput').click());
  document.getElementById('addMoreInput').addEventListener('change', (e) => {
    if (e.target.files?.length) addFiles(Array.from(e.target.files));
    e.target.value = '';
  });
  document.getElementById('addBlankBtn').addEventListener('click', () => {
    snapshot();
    const ref = items[items.length - 1];
    items.push({
      uid: uidSeq++,
      type: 'blank',
      width: ref?.width || 595.28,
      height: ref?.height || 841.89,
      rotation: 0,
      label: 'Blank Page',
      selected: false,
    });
    renderGrid();
  });
  document.getElementById('rotLeftAllBtn').addEventListener('click', () => {
    snapshot();
    items.forEach((it) => { it.rotation = (it.rotation - 90 + 360) % 360; });
    renderGrid();
  });
  document.getElementById('rotRightAllBtn').addEventListener('click', () => {
    snapshot();
    items.forEach((it) => { it.rotation = (it.rotation + 90) % 360; });
    renderGrid();
  });
  document.getElementById('reverseBtn').addEventListener('click', () => {
    snapshot();
    items.reverse();
    renderGrid();
  });
  document.getElementById('selAllBtn').addEventListener('click', () => {
    const allSel = items.every((i) => i.selected);
    items.forEach((i) => { i.selected = !allSel; });
    renderGrid();
  });
  document.getElementById('extractSelBtn').addEventListener('click', () => {
    const sel = items.filter((i) => i.selected);
    if (!sel.length) return ProCore.toast('Click page thumbnails to select pages first', 'warning');
    buildPdf(sel, 'extracted-pages.pdf');
  });
  undoBtn.addEventListener('click', () => {
    if (!history.length) return;
    items = history.pop();
    undoBtn.disabled = history.length === 0;
    renderGrid();
  });
  saveBtn.addEventListener('click', () => buildPdf(items, 'organized.pdf'));

  ProCore.bindUpload('uploadZone', 'fileInput', addFiles);
})();
