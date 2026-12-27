/**
 * exif-viewer.js — Pro EXIF / XMP / GPS Metadata Inspector & Stripper
 * Powered by local exifr (supports JPG, PNG, WebP, TIFF, HEIC!)
 */
(function () {
  let currentFile = null;
  let lastMeta = {};
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');

  document.getElementById('toolControls').innerHTML = `
    <p class="text-muted" style="font-size:.86rem;margin-bottom:12px;">Inspect hidden camera, lens, shutter, ISO, software, and GPS coordinates — or download a clean privacy-safe copy with all metadata stripped.</p>
    <button type="button" class="btn btn--ghost btn--sm" id="copyExifBtn" style="width:100%;margin-bottom:8px;">📋 Copy Metadata JSON</button>
    <button type="button" class="btn btn--ghost btn--sm" id="dlExifJsonBtn" style="width:100%;">⬇ Download JSON Report</button>`;

  processBtn.textContent = '🧹 Strip Metadata & Save Clean Image';

  document.getElementById('copyExifBtn').addEventListener('click', () => {
    ProCore.copyText(JSON.stringify(lastMeta, null, 2));
  });
  document.getElementById('dlExifJsonBtn').addEventListener('click', () => {
    ProCore.downloadBlob(new Blob([JSON.stringify(lastMeta, null, 2)], { type: 'application/json' }), `${ProCore.stripExt(currentFile?.name || 'image')}-exif.json`);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      currentFile = files[0];
      workspace.style.display = '';
      downloadArea.style.display = 'none';
      const exifr = await ProCore.loadExifr();
      const parsed = (await exifr.parse(currentFile, { gps: true, tiff: true, exif: true, ifd0: true })) || {};
      const img = await ProCore.readImageFile(currentFile);
      lastMeta = {
        FileName: currentFile.name,
        FileSize: ProCore.formatBytes(currentFile.size),
        Dimensions: `${img.width} × ${img.height} px`,
        MimeType: currentFile.type,
        ...parsed,
      };
      sizeInfo.textContent = `${img.width}×${img.height} · ${ProCore.formatBytes(currentFile.size)}`;
      const entries = Object.entries(lastMeta).filter(([, v]) => v !== undefined && v !== null && typeof v !== 'object' || v instanceof Date);
      const gpsHtml = (parsed.latitude && parsed.longitude)
        ? `<div class="status-msg status-msg--info" style="margin-bottom:12px;">📍 GPS Coordinates detected: <strong>${parsed.latitude.toFixed(5)}, ${parsed.longitude.toFixed(5)}</strong></div>`
        : '';
      previewBody.innerHTML = `
        ${gpsHtml}
        <div style="overflow:auto;max-height:460px;">
          <table style="width:100%;border-collapse:collapse;font-size:.85rem;">
            ${entries.map(([k, v]) => `<tr style="border-bottom:1px solid var(--clr-border);"><td style="padding:7px 8px;color:var(--clr-text-muted);width:38%;">${ProCore.escapeHtml(k)}</td><td style="padding:7px 8px;font-weight:600;word-break:break-word;">${ProCore.escapeHtml(v instanceof Date ? v.toISOString() : String(v))}</td></tr>`).join('')}
          </table>
        </div>`;
    } catch (err) {
      previewBody.innerHTML = `<div class="status-msg status-msg--info">ℹ️ No EXIF metadata found in this image (clean!).</div>`;
    }
  });

  processBtn.addEventListener('click', async () => {
    if (!currentFile) return;
    const img = await ProCore.readImageFile(currentFile);
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d').drawImage(img, 0, 0);
    const mime = currentFile.type === 'image/png' ? 'image/png' : currentFile.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const blob = await ProCore.canvasToBlob(c, mime, 0.94);
    window._cleanImg = { blob, name: `${ProCore.stripExt(currentFile.name)}-clean.${ProCore.extForMime(mime)}` };
    downloadArea.style.display = '';
    ProCore.toast('Metadata stripped! Clean copy ready.', 'success');
  });

  downloadBtn.addEventListener('click', () => {
    if (window._cleanImg) ProCore.downloadBlob(window._cleanImg.blob, window._cleanImg.name);
  });
})();