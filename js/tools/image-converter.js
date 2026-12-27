/**
 * image-converter.js — Pro Batch Image Converter (JPG / PNG / WebP)
 * Per-file delete, clear all, white-BG fill for alpha, live comparison gallery & local ZIP export.
 */
(function () {
  let files = [], resultItems = [];
  const workspace = document.getElementById('workspace');
  const statusArea = document.getElementById('statusArea');
  const targetFormat = document.getElementById('targetFormat');
  const qualityRange = document.getElementById('qualityRange');
  const qualityVal = document.getElementById('qualityVal');
  const qualityGroup = document.getElementById('qualityGroup');
  const whiteBackground = document.getElementById('whiteBackground');
  const convertBtn = document.getElementById('convertBtn');
  const fileListArea = document.getElementById('fileListArea');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadBtn = document.getElementById('downloadBtn');
  const downloadArea = document.getElementById('downloadArea');

  qualityRange.addEventListener('input', () => { qualityVal.textContent = qualityRange.value + '%'; });
  targetFormat.addEventListener('change', () => {
    qualityGroup.style.display = targetFormat.value === 'image/png' ? 'none' : '';
  });

  function renderList() {
    fileListArea.innerHTML = files
      .map(
        (f, i) => `
      <div class="file-item">
        <span class="file-item__icon">🖼️</span>
        <span class="file-item__name">${ProCore.escapeHtml(f.name)}</span>
        <span class="file-item__size">${ProCore.formatBytes(f.size)}</span>
        <button type="button" class="file-item__remove" data-del="${i}">✕</button>
      </div>`
      )
      .join('');
    fileListArea.querySelectorAll('[data-del]').forEach((b) => {
      b.addEventListener('click', () => {
        files.splice(parseInt(b.dataset.del, 10), 1);
        renderList();
        sizeInfo.textContent = `${files.length} image(s) queued`;
      });
    });
  }

  async function convertOne(file, fmt, q, whiteBg) {
    const img = await ProCore.readImageFile(file);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (whiteBg && fmt !== 'image/png') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0);
    const blob = await ProCore.canvasToBlob(canvas, fmt, fmt === 'image/png' ? undefined : q);
    return { blob, w: img.naturalWidth, h: img.naturalHeight };
  }

  convertBtn.addEventListener('click', async () => {
    if (!files.length) return ProCore.toast('Upload at least one image', 'warning');
    convertBtn.disabled = true;
    convertBtn.innerHTML = '<span class="spinner"></span> Converting…';
    resultItems.forEach((r) => URL.revokeObjectURL(r.url));
    resultItems = [];

    const fmt = targetFormat.value;
    const ext = ProCore.extForMime(fmt);
    const q = parseInt(qualityRange.value, 10) / 100;
    const whiteBg = whiteBackground.checked;
    let totalIn = 0, totalOut = 0;

    try {
      for (let i = 0; i < files.length; i++) {
        ProCore.setProgress(previewBody, ((i + 1) / files.length) * 100, `Converting ${files[i].name}…`);
        const f = files[i];
        totalIn += f.size;
        const { blob, w, h } = await convertOne(f, fmt, q, whiteBg);
        totalOut += blob.size;
        resultItems.push({
          name: `${ProCore.stripExt(f.name)}.${ext}`,
          origSize: f.size,
          blob,
          w,
          h,
          url: URL.createObjectURL(blob),
        });
      }

      const pct = totalIn ? Math.round(((totalIn - totalOut) / totalIn) * 100) : 0;
      sizeInfo.textContent = `${resultItems.length} converted · ${ProCore.formatBytes(totalOut)}`;
      previewBody.innerHTML = `
        <div class="pro-stat-grid">
          <div class="pro-stat-box"><div class="pro-stat-box__val">${ProCore.formatBytes(totalIn)}</div><div class="pro-stat-box__lbl">Before</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val" style="color:#4f46e5;">${ProCore.formatBytes(totalOut)}</div><div class="pro-stat-box__lbl">After (${ext.toUpperCase()})</div></div>
          <div class="pro-stat-box"><div class="pro-stat-box__val" style="color:${pct >= 0 ? '#10b981' : '#f59e0b'};">${pct >= 0 ? '-' + pct + '%' : '+' + Math.abs(pct) + '%'}</div><div class="pro-stat-box__lbl">Size Change</div></div>
        </div>
        <div class="pdf-thumb-grid">${resultItems
          .map(
            (r) => `
          <div class="pdf-thumb-card" style="cursor:default;">
            <div class="pdf-thumb-stage checker-bg"><img class="pdf-thumb-img" src="${r.url}" alt=""></div>
            <div class="pdf-thumb-label">${ProCore.escapeHtml(r.name)}</div>
            <div style="font-size:.7rem;color:var(--clr-text-muted);">${ProCore.formatBytes(r.origSize)} → ${ProCore.formatBytes(r.blob.size)}</div>
            <a href="${r.url}" download="${ProCore.escapeHtml(r.name)}" class="btn btn--ghost btn--sm" style="width:100%;height:28px;font-size:.74rem;">⬇ Save</a>
          </div>`
          )
          .join('')}</div>`;
      downloadBtn.textContent = resultItems.length > 1 ? `⬇️ Download All (${resultItems.length}) as ZIP` : `⬇️ Download ${ext.toUpperCase()}`;
      downloadArea.style.display = '';
      ProCore.toast(`Converted ${resultItems.length} image(s) to ${ext.toUpperCase()}!`, 'success');
    } catch (err) {
      ProCore.toast(err.message, 'error');
    } finally {
      convertBtn.disabled = false;
      convertBtn.textContent = '🔄 Convert Images';
    }
  });

  downloadBtn.addEventListener('click', async () => {
    if (!resultItems.length) return;
    if (resultItems.length === 1) {
      ProCore.downloadBlob(resultItems[0].blob, resultItems[0].name);
      return;
    }
    const JSZip = await ProCore.loadJSZip();
    const zip = new JSZip();
    resultItems.forEach((r) => zip.file(r.name, r.blob));
    ProCore.downloadBlob(await zip.generateAsync({ type: 'blob' }), `converted-${ProCore.extForMime(targetFormat.value)}.zip`);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (list) => {
    const imgs = list.filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) {
      statusArea.innerHTML = '<div class="status-msg status-msg--error">❌ Please upload valid image files.</div>';
      return;
    }
    statusArea.innerHTML = '';
    files = [...files, ...imgs];
    renderList();
    workspace.style.display = '';
    downloadArea.style.display = 'none';
    sizeInfo.textContent = `${files.length} image(s) queued`;
  });
})();