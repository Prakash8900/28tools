/**
 * image-watermark.js — Pro Image Watermark (Text or Logo, Tiled or 9-Point, Live Preview)
 */
(function () {
  let img = null, logoImg = null, fileName = 'watermarked', wmType = 'text';
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  document.getElementById('toolControls').innerHTML = `
    <div class="form-group">
      <div class="pro-preset-group" id="iwmMode">
        <button type="button" class="pro-preset-btn active" data-t="text">🔤 Text</button>
        <button type="button" class="pro-preset-btn" data-t="logo">🖼️ Logo Image</button>
      </div>
    </div>
    <div id="iwmTextWrap">
      <div class="form-group"><label class="form-label">Text</label><input type="text" class="form-input" id="wmText" value="© 28tools"></div>
      <div class="form-group"><label class="form-label">Font Size <span id="wmSzVal">42px</span></label><input type="range" class="form-range" id="wmSize" min="14" max="160" value="42"></div>
      <div class="form-group"><label class="form-label">Color</label><input type="color" id="wmColor" value="#ffffff" style="width:48px;height:36px;border:none;border-radius:8px;cursor:pointer;"></div>
    </div>
    <div id="iwmLogoWrap" style="display:none;">
      <div class="form-group"><label class="form-label">Upload Logo</label><input type="file" id="wmLogoInput" class="form-input" accept="image/*"></div>
      <div class="form-group"><label class="form-label">Logo Width <span id="wmLwVal">22%</span></label><input type="range" class="form-range" id="wmLogoW" min="5" max="80" value="22"></div>
    </div>
    <div class="form-group"><label class="form-label">Position</label>
      <select id="wmPos" class="form-select">
        <option value="bottom-right">Bottom Right</option>
        <option value="bottom-left">Bottom Left</option>
        <option value="top-right">Top Right</option>
        <option value="top-left">Top Left</option>
        <option value="center">Center</option>
        <option value="tile">Tiled Pattern (Diagonal)</option>
      </select>
    </div>
    <div class="form-group"><label class="form-label">Opacity <span id="wmOpVal">60%</span></label><input type="range" class="form-range" id="wmOp" min="10" max="100" value="60"></div>
    <div class="form-group"><label class="form-label">Rotation <span id="wmRotVal">0°</span></label><input type="range" class="form-range" id="wmRot" min="-60" max="60" value="0"></div>`;

  function render() {
    if (!img) return;
    canvas.width = img.width; canvas.height = img.height;
    ctx.clearRect(0, 0, img.width, img.height);
    ctx.drawImage(img, 0, 0);

    const op = parseInt(document.getElementById('wmOp').value, 10) / 100;
    const rot = (parseInt(document.getElementById('wmRot').value, 10) * Math.PI) / 180;
    const pos = document.getElementById('wmPos').value;
    document.getElementById('wmOpVal').textContent = Math.round(op * 100) + '%';
    document.getElementById('wmRotVal').textContent = document.getElementById('wmRot').value + '°';
    document.getElementById('wmSzVal').textContent = document.getElementById('wmSize').value + 'px';
    document.getElementById('wmLwVal').textContent = document.getElementById('wmLogoW').value + '%';

    ctx.save();
    ctx.globalAlpha = op;

    const drawItem = (cx, cy) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      if (wmType === 'text') {
        const text = document.getElementById('wmText').value || '';
        const sz = parseInt(document.getElementById('wmSize').value, 10);
        ctx.font = `700 ${sz}px Inter, sans-serif`;
        ctx.fillStyle = document.getElementById('wmColor').value;
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 6;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, 0, 0);
      } else if (logoImg) {
        const lw = (parseInt(document.getElementById('wmLogoW').value, 10) / 100) * img.width;
        const lh = (logoImg.height / logoImg.width) * lw;
        ctx.drawImage(logoImg, -lw / 2, -lh / 2, lw, lh);
      }
      ctx.restore();
    };

    const pad = Math.max(40, img.width * 0.08);
    if (pos === 'tile') {
      const stepX = Math.max(180, img.width / 3);
      const stepY = Math.max(140, img.height / 3);
      for (let y = 0; y <= img.height + stepY; y += stepY) {
        for (let x = 0; x <= img.width + stepX; x += stepX) drawItem(x, y);
      }
    } else if (pos === 'center') drawItem(img.width / 2, img.height / 2);
    else if (pos === 'top-left') drawItem(pad, pad);
    else if (pos === 'top-right') drawItem(img.width - pad, pad);
    else if (pos === 'bottom-left') drawItem(pad, img.height - pad);
    else drawItem(img.width - pad, img.height - pad);

    ctx.restore();
    downloadArea.style.display = '';
  }

  document.getElementById('iwmMode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    document.querySelectorAll('#iwmMode .pro-preset-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    wmType = b.dataset.t;
    document.getElementById('iwmTextWrap').style.display = wmType === 'text' ? '' : 'none';
    document.getElementById('iwmLogoWrap').style.display = wmType === 'logo' ? '' : 'none';
    render();
  });

  ['wmText', 'wmSize', 'wmColor', 'wmLogoW', 'wmPos', 'wmOp', 'wmRot'].forEach((id) => {
    document.getElementById(id).addEventListener('input', render);
  });
  document.getElementById('wmLogoInput').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    logoImg = await ProCore.readImageFile(f);
    render();
  });

  processBtn.textContent = '💧 Apply Watermark';
  processBtn.addEventListener('click', render);

  downloadBtn.addEventListener('click', async () => {
    if (!img) return;
    ProCore.downloadBlob(await ProCore.canvasToBlob(canvas, 'image/png', 0.95), `${fileName}-watermarked.png`);
  });

  ProCore.bindUpload('uploadZone', 'fileInput', async (files) => {
    fileName = ProCore.stripExt(files[0].name);
    img = await ProCore.readImageFile(files[0]);
    canvas.style.cssText = 'max-width:100%;height:auto;border-radius:8px;box-shadow:var(--shadow-md);';
    previewBody.innerHTML = '';
    previewBody.appendChild(canvas);
    sizeInfo.textContent = `${img.width} × ${img.height}px`;
    workspace.style.display = '';
    render();
  });
})();