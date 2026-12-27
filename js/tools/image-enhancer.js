(function () {
  const workspace = document.getElementById('workspace');
  const afterCanvas = document.getElementById('afterCanvas');
  const beforeCanvas = document.getElementById('beforeCanvas');
  const beforeClip = document.getElementById('beforeClip');
  const splitHandle = document.getElementById('splitHandle');
  const compareWrap = document.getElementById('compareWrap');
  const enhDims = document.getElementById('enhDims');
  let img = null, scaleFactor = 2, fileName = 'enhanced';

  function multiStepUpscale(srcImg, targetW, targetH) {
    let cur = document.createElement('canvas');
    cur.width = srcImg.width; cur.height = srcImg.height;
    cur.getContext('2d').drawImage(srcImg, 0, 0);
    while (cur.width * 1.5 < targetW) {
      const next = document.createElement('canvas');
      next.width = Math.round(cur.width * 1.5);
      next.height = Math.round(cur.height * 1.5);
      const nctx = next.getContext('2d');
      nctx.imageSmoothingEnabled = true;
      nctx.imageSmoothingQuality = 'high';
      nctx.drawImage(cur, 0, 0, next.width, next.height);
      cur = next;
    }
    const out = document.createElement('canvas');
    out.width = targetW; out.height = targetH;
    const octx = out.getContext('2d', { willReadFrequently: true });
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(cur, 0, 0, targetW, targetH);
    return out;
  }

  function applyEnhancements() {
    if (!img) return;
    const maxEdge = 4096;
    let tw = Math.round(img.width * scaleFactor);
    let th = Math.round(img.height * scaleFactor);
    if (Math.max(tw, th) > maxEdge) {
      const r = maxEdge / Math.max(tw, th);
      tw = Math.round(tw * r); th = Math.round(th * r);
    }

    const sharpAmt = parseInt(document.getElementById('enhSharp').value, 10) / 100;
    const conAmt = parseInt(document.getElementById('enhContrast').value, 10) / 100;
    const vibAmt = parseInt(document.getElementById('enhVibrance').value, 10) / 100;
    document.getElementById('sharpVal').textContent = Math.round(sharpAmt * 100) + '%';
    document.getElementById('conVal').textContent = Math.round(conAmt * 100) + '%';
    document.getElementById('vibVal').textContent = Math.round(vibAmt * 100) + '%';

    const up = multiStepUpscale(img, tw, th);
    beforeCanvas.width = tw; beforeCanvas.height = th;
    beforeCanvas.getContext('2d').drawImage(img, 0, 0, tw, th);

    const ctx = up.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, tw, th);
    const d = imgData.data;

    // Auto-levels stretch bounds (1%..99% percentile)
    let lo = 0, hi = 255;
    if (conAmt > 0) {
      const hist = new Uint32Array(256);
      for (let i = 0; i < d.length; i += 16) {
        const lum = Math.min(255, Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]));
        hist[lum]++;
      }
      const total = Math.ceil(d.length / 16);
      let acc = 0;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total * 0.01) { lo = v; break; } }
      acc = 0;
      for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= total * 0.01) { hi = v; break; } }
      if (hi - lo < 20) { lo = 0; hi = 255; }
    }
    const range = Math.max(1, hi - lo);

    for (let i = 0; i < d.length; i += 4) {
      let r = d[i], g = d[i + 1], b = d[i + 2];
      if (conAmt > 0) {
        const nr = Math.max(0, Math.min(255, ((r - lo) / range) * 255));
        const ng = Math.max(0, Math.min(255, ((g - lo) / range) * 255));
        const nb = Math.max(0, Math.min(255, ((b - lo) / range) * 255));
        r = r + (nr - r) * conAmt;
        g = g + (ng - g) * conAmt;
        b = b + (nb - b) * conAmt;
      }
      if (vibAmt !== 0) {
        const avg = (r + g + b) / 3;
        const maxC = Math.max(r, g, b);
        const sat = (maxC - avg) / 255;
        const boost = vibAmt * (1 - sat * 0.7);
        r += (r - avg) * boost;
        g += (g - avg) * boost;
        b += (b - avg) * boost;
      }
      d[i] = Math.max(0, Math.min(255, r));
      d[i + 1] = Math.max(0, Math.min(255, g));
      d[i + 2] = Math.max(0, Math.min(255, b));
    }

    // Crisp unsharp convolution
    if (sharpAmt > 0) {
      const src = new Uint8ClampedArray(d);
      const amt = sharpAmt * 0.75;
      for (let y = 1; y < th - 1; y++) {
        for (let x = 1; x < tw - 1; x++) {
          const i = (y * tw + x) * 4;
          for (let c = 0; c < 3; c++) {
            const center = src[i + c];
            const blur = (src[i + c - 4] + src[i + c + 4] + src[i + c - tw * 4] + src[i + c + tw * 4]) * 0.25;
            d[i + c] = Math.max(0, Math.min(255, center + (center - blur) * amt * 2));
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    afterCanvas.width = tw; afterCanvas.height = th;
    afterCanvas.getContext('2d').drawImage(up, 0, 0);
    enhDims.textContent = `${img.width}×${img.height} → ${tw}×${th}px`;
    syncBeforeSize();
  }

  function syncBeforeSize() {
    const w = afterCanvas.getBoundingClientRect().width;
    beforeCanvas.style.width = w + 'px';
  }

  let sliding = false;
  const setSplit = (clientX) => {
    const r = compareWrap.getBoundingClientRect();
    const pct = Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100));
    beforeClip.style.width = pct + '%';
    splitHandle.style.left = pct + '%';
  };
  compareWrap.addEventListener('mousedown', (e) => { sliding = true; setSplit(e.clientX); });
  window.addEventListener('mousemove', (e) => { if (sliding) setSplit(e.clientX); });
  window.addEventListener('mouseup', () => { sliding = false; });
  window.addEventListener('resize', syncBeforeSize);

  document.getElementById('scaleGroup').addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    document.querySelectorAll('#scaleGroup .pro-preset-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    scaleFactor = parseFloat(b.dataset.s);
    applyEnhancements();
  });

  document.getElementById('presetAuto').addEventListener('click', () => {
    document.getElementById('enhSharp').value = 40;
    document.getElementById('enhContrast').value = 40;
    document.getElementById('enhVibrance').value = 25;
    applyEnhancements();
  });
  document.getElementById('presetCrisp').addEventListener('click', () => {
    document.getElementById('enhSharp').value = 85;
    document.getElementById('enhContrast').value = 50;
    document.getElementById('enhVibrance').value = 15;
    applyEnhancements();
  });
  document.getElementById('presetPortrait').addEventListener('click', () => {
    document.getElementById('enhSharp').value = 20;
    document.getElementById('enhContrast').value = 25;
    document.getElementById('enhVibrance').value = 35;
    applyEnhancements();
  });

  document.getElementById('applyEnhBtn').addEventListener('click', applyEnhancements);
  ['enhSharp', 'enhContrast', 'enhVibrance'].forEach((id) => {
    document.getElementById(id).addEventListener('change', applyEnhancements);
  });

  document.getElementById('dlEnhBtn').addEventListener('click', async () => {
    const mime = document.getElementById('enhFmt').value;
    const blob = await ProCore.canvasToBlob(afterCanvas, mime, 0.94);
    ProCore.downloadBlob(blob, `${fileName}-${scaleFactor}x.${ProCore.extForMime(mime)}`);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      fileName = ProCore.stripExt(files[0].name);
      img = await ProCore.readImageFile(files[0]);
      workspace.style.display = '';
      applyEnhancements();
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });
})();
