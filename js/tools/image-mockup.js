(function () {
  const workspace = document.getElementById('workspace');
  const canvas = document.getElementById('mkCanvas');
  const ctx = canvas.getContext('2d');
  const mkDims = document.getElementById('mkDims');
  let img = null, grad = ['#4f46e5', '#06b6d4'], fileName = 'mockup';

  function render() {
    if (!img) return;
    const pad = parseInt(document.getElementById('mkPad').value, 10);
    const rad = parseInt(document.getElementById('mkRad').value, 10);
    const shad = parseInt(document.getElementById('mkShad').value, 10);
    const frame = document.getElementById('mkFrame').value;
    const title = document.getElementById('mkTitle').value.trim();
    const aspect = document.getElementById('mkAspect').value;
    document.getElementById('mkPadVal').textContent = pad + 'px';
    document.getElementById('mkRadVal').textContent = rad + 'px';
    document.getElementById('mkShadVal').textContent = shad + 'px';

    const barH = frame === 'none' ? 0 : 40;
    const innerW = img.width;
    const innerH = img.height + barH;

    let cw = innerW + pad * 2;
    let ch = innerH + pad * 2;
    let drawScale = 1;

    if (aspect !== 'auto') {
      const [aw, ah] = aspect.split(':').map(Number);
      const targetR = aw / ah;
      if (cw / ch < targetR) cw = Math.round(ch * targetR);
      else ch = Math.round(cw / targetR);
      const maxW = Math.max(200, cw - pad * 2);
      const maxH = Math.max(200, ch - pad * 2);
      drawScale = Math.min(maxW / innerW, maxH / innerH, 1.4);
    }

    canvas.width = cw;
    canvas.height = ch;
    const g = ctx.createLinearGradient(0, 0, cw, ch);
    g.addColorStop(0, grad[0]);
    g.addColorStop(1, grad[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cw, ch);

    const w = innerW * drawScale;
    const h = innerH * drawScale;
    const bH = barH * drawScale;
    const x = (cw - w) / 2;
    const y = (ch - h) / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.38)';
    ctx.shadowBlur = shad;
    ctx.shadowOffsetY = shad * 0.4;
    ctx.fillStyle = frame === 'macos-dark' ? '#1e293b' : '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, rad);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, rad);
    ctx.clip();

    if (frame !== 'none') {
      ctx.fillStyle = frame === 'macos-dark' ? '#1e293b' : '#f1f5f9';
      ctx.fillRect(x, y, w, bH);
      const cy = y + bH / 2;
      const dotR = Math.max(4, 6 * drawScale);
      [['#ef4444', 20], ['#f59e0b', 38], ['#10b981', 56]].forEach(([col, dx]) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x + dx * drawScale, cy, dotR, 0, Math.PI * 2);
        ctx.fill();
      });
      if (title) {
        ctx.fillStyle = frame === 'macos-dark' ? '#cbd5e1' : '#475569';
        ctx.font = `600 ${Math.round(13 * drawScale)}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(title, x + w / 2, cy);
      }
    }

    ctx.drawImage(img, x, y + bH, w, h - bH);
    ctx.restore();
    mkDims.textContent = `${cw} × ${ch}px`;
  }

  document.querySelectorAll('#mkGrads .pro-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      document.querySelectorAll('#mkGrads .pro-swatch').forEach((s) => s.classList.remove('active'));
      sw.classList.add('active');
      grad = sw.dataset.g.split(',');
      render();
    });
  });

  ['mkFrame', 'mkTitle', 'mkPad', 'mkRad', 'mkShad', 'mkAspect'].forEach((id) => {
    document.getElementById(id).addEventListener('input', render);
  });

  document.getElementById('dlPngBtn').addEventListener('click', async () => {
    ProCore.downloadBlob(await ProCore.canvasToBlob(canvas, 'image/png', 1), `${fileName}-mockup.png`);
  });
  document.getElementById('dlWebpBtn').addEventListener('click', async () => {
    ProCore.downloadBlob(await ProCore.canvasToBlob(canvas, 'image/webp', 0.94), `${fileName}-mockup.webp`);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    try {
      fileName = ProCore.stripExt(files[0].name);
      img = await ProCore.readImageFile(files[0]);
      workspace.style.display = '';
      render();
    } catch (err) {
      ProCore.toast(err.message, 'error');
    }
  });
})();
