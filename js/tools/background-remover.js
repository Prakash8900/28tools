/**
 * background-remover.js — Smart Client-Side Background Remover Pro
 * Modes: Auto Border Cutout, Color/Chroma Key, Magic Wand, Erase Brush, Restore Brush
 * Features: Perceptual color distance, edge feathering, alpha shrink (defringe),
 * undo/redo stack, background replacement (transparent, solid, gradient, blur, custom image),
 * and interactive original-vs-cutout preview.
 */
(function () {
  const uploadZone = document.getElementById('uploadZone');
  const workspace = document.getElementById('workspace');
  const previewBody = document.getElementById('previewBody');
  const sizeInfo = document.getElementById('sizeInfo');
  const downloadArea = document.getElementById('downloadArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const processBtn = document.getElementById('processBtn');
  const controls = document.getElementById('toolControls');

  let origImg = null;
  let origCanvas = document.createElement('canvas');
  let origCtx = origCanvas.getContext('2d', { willReadFrequently: true });
  let origData = null; // Uint8ClampedArray copy
  let alphaMask = null; // Float32Array (0..1) per pixel
  let undoStack = [];
  let redoStack = [];
  let width = 0;
  let height = 0;
  let fileName = 'image';

  let mode = 'auto'; // auto | color | wand | erase | restore | pick
  let bgType = 'transparent'; // transparent | solid | gradient | blur | image
  let bgColor = '#ffffff';
  let bgGradient = 'linear-gradient(135deg,#667eea,#764ba2)';
  let bgImage = null;
  let showOriginal = false;
  let painting = false;
  let lastPt = null;
  let displayCanvas = null;
  let displayCtx = null;
  let previewZoom = 100;

  controls.innerHTML = `
    <div class="form-group">
      <label class="form-label">Tool Mode</label>
      <div class="pro-preset-group" id="bgModeGroup">
        <button type="button" class="pro-preset-btn active" data-mode="auto">🪄 Auto</button>
        <button type="button" class="pro-preset-btn" data-mode="wand">✨ Magic Wand</button>
        <button type="button" class="pro-preset-btn" data-mode="color">🎨 Color Key</button>
        <button type="button" class="pro-preset-btn" data-mode="erase">🧹 Erase</button>
        <button type="button" class="pro-preset-btn" data-mode="restore">🖌️ Restore</button>
      </div>
    </div>

    <div class="form-group" id="colorKeyGroup" style="display:none;">
      <label class="form-label">Target Color to Remove</label>
      <div style="display:flex;gap:8px;align-items:center;">
        <input type="color" id="keyColor" value="#ffffff" style="width:44px;height:36px;border:none;border-radius:8px;cursor:pointer;">
        <button type="button" class="btn btn--ghost btn--sm" id="pickColorBtn">💧 Pick on Image</button>
        <button type="button" class="btn btn--ghost btn--sm" id="greenScreenBtn">🟩 Green</button>
        <button type="button" class="btn btn--ghost btn--sm" id="whiteKeyBtn">⬜ White</button>
      </div>
    </div>

    <div class="form-group" id="toleranceGroup">
      <label class="form-label">Sensitivity / Tolerance <span id="tolVal">34</span></label>
      <input type="range" class="form-range" id="tolerance" min="5" max="120" value="34">
    </div>

    <div class="form-group" id="brushGroup" style="display:none;">
      <label class="form-label">Brush Size <span id="brushVal">28px</span></label>
      <input type="range" class="form-range" id="brushSize" min="4" max="140" value="28">
      <label class="form-label" style="margin-top:8px;">Brush Softness <span id="softVal">40%</span></label>
      <input type="range" class="form-range" id="brushSoft" min="0" max="100" value="40">
    </div>

    <div class="form-group">
      <label class="form-label">Edge Feather <span id="featherVal">1px</span></label>
      <input type="range" class="form-range" id="feather" min="0" max="6" value="1">
    </div>

    <div class="form-group">
      <label class="form-label">Shrink Edge / Defringe <span id="shrinkVal">1px</span></label>
      <input type="range" class="form-range" id="shrink" min="0" max="4" value="1">
    </div>

    <div class="form-group">
      <label class="form-label">Background Replacement</label>
      <div class="pro-preset-group" id="bgTypeGroup">
        <button type="button" class="pro-preset-btn active" data-bg="transparent">Transparent</button>
        <button type="button" class="pro-preset-btn" data-bg="solid">Color</button>
        <button type="button" class="pro-preset-btn" data-bg="gradient">Gradient</button>
        <button type="button" class="pro-preset-btn" data-bg="blur">Blur BG</button>
        <button type="button" class="pro-preset-btn" data-bg="image">Photo</button>
      </div>
      <div id="bgSolidWrap" style="display:none;margin-top:8px;">
        <div class="pro-swatch-row">
          <input type="color" id="bgSolidColor" value="#ffffff" style="width:32px;height:32px;border:none;border-radius:50%;cursor:pointer;">
          <button type="button" class="pro-swatch active" data-color="#ffffff" style="background:#ffffff;"></button>
          <button type="button" class="pro-swatch" data-color="#0f172a" style="background:#0f172a;"></button>
          <button type="button" class="pro-swatch" data-color="#2563eb" style="background:#2563eb;"></button>
          <button type="button" class="pro-swatch" data-color="#dc2626" style="background:#dc2626;"></button>
          <button type="button" class="pro-swatch" data-color="#10b981" style="background:#10b981;"></button>
          <button type="button" class="pro-swatch" data-color="#f59e0b" style="background:#f59e0b;"></button>
          <button type="button" class="pro-swatch" data-color="#ec4899" style="background:#ec4899;"></button>
        </div>
      </div>
      <div id="bgGradWrap" style="display:none;margin-top:8px;">
        <div class="pro-swatch-row">
          <button type="button" class="pro-swatch active" data-grad="#667eea,#764ba2" style="background:linear-gradient(135deg,#667eea,#764ba2);"></button>
          <button type="button" class="pro-swatch" data-grad="#4f46e5,#06b6d4" style="background:linear-gradient(135deg,#4f46e5,#06b6d4);"></button>
          <button type="button" class="pro-swatch" data-grad="#f43f5e,#fb923c" style="background:linear-gradient(135deg,#f43f5e,#fb923c);"></button>
          <button type="button" class="pro-swatch" data-grad="#10b981,#0ea5e9" style="background:linear-gradient(135deg,#10b981,#0ea5e9);"></button>
          <button type="button" class="pro-swatch" data-grad="#111827,#374151" style="background:linear-gradient(135deg,#111827,#374151);"></button>
          <button type="button" class="pro-swatch" data-grad="#fef3c7,#fbcfe8" style="background:linear-gradient(135deg,#fef3c7,#fbcfe8);"></button>
        </div>
      </div>
      <div id="bgBlurWrap" style="display:none;margin-top:8px;">
        <label class="form-label">Blur Strength <span id="bgBlurVal">14px</span></label>
        <input type="range" class="form-range" id="bgBlurAmt" min="4" max="36" value="14">
      </div>
      <div id="bgImageWrap" style="display:none;margin-top:8px;">
        <input type="file" id="bgImageInput" class="form-input" accept="image/*">
      </div>
    </div>

    <div class="pro-toolbar" style="margin-bottom:0;">
      <button type="button" class="btn btn--ghost btn--sm" id="undoBtn" disabled>↩ Undo</button>
      <button type="button" class="btn btn--ghost btn--sm" id="redoBtn" disabled>↪ Redo</button>
      <button type="button" class="btn btn--ghost btn--sm" id="invertBtn">⇄ Invert</button>
      <button type="button" class="btn btn--ghost btn--sm" id="compareBtn">👁 Original</button>
      <button type="button" class="btn btn--ghost btn--sm" id="resetMaskBtn">↺ Reset</button>
    </div>
  `;

  let gradPair = ['#667eea', '#764ba2'];

  function pushUndo() {
    if (!alphaMask) return;
    undoStack.push(new Float32Array(alphaMask));
    if (undoStack.length > 15) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    document.getElementById('undoBtn').disabled = undoStack.length === 0;
    document.getElementById('redoBtn').disabled = redoStack.length === 0;
  }

  // Perceptual color distance (weighted RGB approximation of human vision)
  function colorDist(r1, g1, b1, r2, g2, b2) {
    const rm = (r1 + r2) * 0.5;
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    return Math.sqrt(
      (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db
    ) / 3; // scaled ~0..255
  }

  function autoRemoveBackground() {
    if (!origData) return;
    pushUndo();
    const tol = parseInt(document.getElementById('tolerance').value, 10);
    const total = width * height;
    alphaMask = new Float32Array(total);
    alphaMask.fill(1);

    // Sample border colors densely to detect dominant background tones (supports multi-tone/gradient BGs)
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;

    // Seed all 4 borders
    const seedPixel = (x, y) => {
      const idx = y * width + x;
      if (!visited[idx]) {
        visited[idx] = 1;
        queue[qTail++] = idx;
      }
    };
    for (let x = 0; x < width; x++) {
      seedPixel(x, 0);
      seedPixel(x, height - 1);
    }
    for (let y = 0; y < height; y++) {
      seedPixel(0, y);
      seedPixel(width - 1, y);
    }

    // Flood fill using local neighbor similarity + tolerance against local border color
    const stepTol = Math.max(8, tol * 0.55);
    const softBand = tol * 0.4;

    while (qHead < qTail) {
      const idx = queue[qHead++];
      const p4 = idx * 4;
      const r = origData[p4];
      const g = origData[p4 + 1];
      const b = origData[p4 + 2];
      const a = origData[p4 + 3];
      alphaMask[idx] = 0;

      if (a < 10) {
        // transparent pixel always propagates
      }

      const x = idx % width;
      const y = (idx / width) | 0;

      const neighbors = [];
      if (x > 0) neighbors.push(idx - 1);
      if (x < width - 1) neighbors.push(idx + 1);
      if (y > 0) neighbors.push(idx - width);
      if (y < height - 1) neighbors.push(idx + width);

      for (let i = 0; i < neighbors.length; i++) {
        const nIdx = neighbors[i];
        if (visited[nIdx]) continue;
        const n4 = nIdx * 4;
        const d = colorDist(r, g, b, origData[n4], origData[n4 + 1], origData[n4 + 2]);
        if (origData[n4 + 3] < 20 || d <= stepTol) {
          visited[nIdx] = 1;
          queue[qTail++] = nIdx;
        } else if (d <= stepTol + softBand) {
          // Soft boundary feathering
          const frac = (d - stepTol) / softBand;
          alphaMask[nIdx] = Math.min(alphaMask[nIdx], frac);
        }
      }
    }

    // Also remove trapped background islands inside holes if they closely match median border color
    const bSamples = [];
    const stride = Math.max(1, Math.floor((width + height) / 40));
    for (let x = 0; x < width; x += stride) {
      bSamples.push(0 * width + x, (height - 1) * width + x);
    }
    for (let y = 0; y < height; y += stride) {
      bSamples.push(y * width, y * width + (width - 1));
    }
    let mr = 0, mg = 0, mb = 0, cnt = 0;
    for (const sIdx of bSamples) {
      const p4 = sIdx * 4;
      if (origData[p4 + 3] > 20) {
        mr += origData[p4]; mg += origData[p4 + 1]; mb += origData[p4 + 2]; cnt++;
      }
    }
    if (cnt > 0) {
      mr /= cnt; mg /= cnt; mb /= cnt;
      // Check border variance — only punch interior holes when BG is fairly uniform
      let variance = 0;
      for (const sIdx of bSamples) {
        const p4 = sIdx * 4;
        variance += colorDist(mr, mg, mb, origData[p4], origData[p4 + 1], origData[p4 + 2]);
      }
      variance /= Math.max(1, bSamples.length);
      if (variance < 22) {
        for (let idx = 0; idx < total; idx++) {
          if (alphaMask[idx] === 0) continue;
          const p4 = idx * 4;
          const d = colorDist(mr, mg, mb, origData[p4], origData[p4 + 1], origData[p4 + 2]);
          if (d < tol * 0.48) {
            alphaMask[idx] = 0;
          } else if (d < tol * 0.65) {
            alphaMask[idx] = Math.min(alphaMask[idx], (d - tol * 0.48) / (tol * 0.17));
          }
        }
      }
    }

    renderResult();
    ProCore.toast('Background removed! Use Erase/Restore brush to refine edges.', 'success');
  }

  function removeByColorKey() {
    if (!origData) return;
    pushUndo();
    const { r: kr, g: kg, b: kb } = ProCore.hexToRgb(document.getElementById('keyColor').value);
    const tol = parseInt(document.getElementById('tolerance').value, 10);
    const total = width * height;
    const inner = tol * 0.7;
    const outer = tol * 1.15;
    for (let idx = 0; idx < total; idx++) {
      const p4 = idx * 4;
      const d = colorDist(kr, kg, kb, origData[p4], origData[p4 + 1], origData[p4 + 2]);
      if (d <= inner) alphaMask[idx] = 0;
      else if (d < outer) alphaMask[idx] = Math.min(alphaMask[idx], (d - inner) / (outer - inner));
    }
    renderResult();
    ProCore.toast('Color key applied!', 'success');
  }

  function magicWandAt(sx, sy) {
    if (!origData) return;
    const x0 = Math.max(0, Math.min(width - 1, Math.floor(sx)));
    const y0 = Math.max(0, Math.min(height - 1, Math.floor(sy)));
    pushUndo();
    const tol = parseInt(document.getElementById('tolerance').value, 10);
    const startIdx = y0 * width + x0;
    const sr = origData[startIdx * 4];
    const sg = origData[startIdx * 4 + 1];
    const sb = origData[startIdx * 4 + 2];

    const visited = new Uint8Array(width * height);
    const queue = new Int32Array(width * height);
    let qHead = 0, qTail = 0;
    visited[startIdx] = 1;
    queue[qTail++] = startIdx;

    while (qHead < qTail) {
      const idx = queue[qHead++];
      alphaMask[idx] = 0;
      const x = idx % width;
      const y = (idx / width) | 0;
      const ns = [];
      if (x > 0) ns.push(idx - 1);
      if (x < width - 1) ns.push(idx + 1);
      if (y > 0) ns.push(idx - width);
      if (y < height - 1) ns.push(idx + width);
      for (let i = 0; i < ns.length; i++) {
        const n = ns[i];
        if (visited[n]) continue;
        const p4 = n * 4;
        const d = colorDist(sr, sg, sb, origData[p4], origData[p4 + 1], origData[p4 + 2]);
        if (d <= tol) {
          visited[n] = 1;
          queue[qTail++] = n;
        } else if (d <= tol * 1.25) {
          alphaMask[n] = Math.min(alphaMask[n], (d - tol) / (tol * 0.25));
        }
      }
    }
    renderResult();
  }

  function applyShrinkAndFeather(mask) {
    const shrink = parseInt(document.getElementById('shrink').value, 10);
    const feather = parseInt(document.getElementById('feather').value, 10);
    let out = new Float32Array(mask);

    // Morphological erosion (removes halo fringe)
    for (let s = 0; s < shrink; s++) {
      const tmp = new Float32Array(out);
      for (let y = 1; y < height - 1; y++) {
        const row = y * width;
        for (let x = 1; x < width - 1; x++) {
          const idx = row + x;
          if (out[idx] === 0) continue;
          const m = Math.min(
            out[idx],
            out[idx - 1],
            out[idx + 1],
            out[idx - width],
            out[idx + width]
          );
          tmp[idx] = m;
        }
      }
      out = tmp;
    }

    // Fast separable box blur for soft feathering
    if (feather > 0) {
      const r = feather;
      const tmp = new Float32Array(out.length);
      for (let y = 0; y < height; y++) {
        const row = y * width;
        let sum = 0;
        let count = 0;
        for (let x = 0; x <= r && x < width; x++) {
          sum += out[row + x];
          count++;
        }
        for (let x = 0; x < width; x++) {
          tmp[row + x] = sum / count;
          const addIdx = x + r + 1;
          const remIdx = x - r;
          if (addIdx < width) { sum += out[row + addIdx]; count++; }
          if (remIdx >= 0) { sum -= out[row + remIdx]; count--; }
        }
      }
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let count = 0;
        for (let y = 0; y <= r && y < height; y++) {
          sum += tmp[y * width + x];
          count++;
        }
        for (let y = 0; y < height; y++) {
          out[y * width + x] = sum / count;
          const addY = y + r + 1;
          const remY = y - r;
          if (addY < height) { sum += tmp[addY * width + x]; count++; }
          if (remY >= 0) { sum -= tmp[remY * width + x]; count--; }
        }
      }
    }
    return out;
  }

  function buildCutoutCanvas(includeBackground = true) {
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');

    if (includeBackground) {
      if (bgType === 'solid') {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, height);
      } else if (bgType === 'gradient') {
        const grad = ctx.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, gradPair[0]);
        grad.addColorStop(1, gradPair[1]);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      } else if (bgType === 'blur') {
        const blurAmt = parseInt(document.getElementById('bgBlurAmt').value, 10);
        ctx.save();
        ctx.filter = `blur(${blurAmt}px)`;
        ctx.drawImage(origCanvas, -blurAmt, -blurAmt, width + blurAmt * 2, height + blurAmt * 2);
        ctx.restore();
      } else if (bgType === 'image' && bgImage) {
        const ir = bgImage.width / bgImage.height;
        const cr = width / height;
        let dw = width, dh = height, dx = 0, dy = 0;
        if (ir > cr) {
          dw = height * ir;
          dx = (width - dw) / 2;
        } else {
          dh = width / ir;
          dy = (height - dh) / 2;
        }
        ctx.drawImage(bgImage, dx, dy, dw, dh);
      }
    }

    const fg = document.createElement('canvas');
    fg.width = width;
    fg.height = height;
    const fgCtx = fg.getContext('2d');
    const imgData = fgCtx.createImageData(width, height);
    const d = imgData.data;
    const processedAlpha = applyShrinkAndFeather(alphaMask);

    for (let i = 0; i < width * height; i++) {
      const p4 = i * 4;
      d[p4] = origData[p4];
      d[p4 + 1] = origData[p4 + 1];
      d[p4 + 2] = origData[p4 + 2];
      d[p4 + 3] = Math.round(origData[p4 + 3] * processedAlpha[i]);
    }
    fgCtx.putImageData(imgData, 0, 0);
    ctx.drawImage(fg, 0, 0);
    return out;
  }

  function renderResult() {
    if (!origData || !displayCanvas) return;
    if (showOriginal) {
      displayCtx.clearRect(0, 0, width, height);
      displayCtx.drawImage(origCanvas, 0, 0);
      return;
    }
    const result = buildCutoutCanvas(true);
    displayCtx.clearRect(0, 0, width, height);
    displayCtx.drawImage(result, 0, 0);
    downloadArea.style.display = '';
  }

  function paintBrushLine(p1, p2, eraseMode) {
    const radius = parseInt(document.getElementById('brushSize').value, 10) / 2;
    const softness = parseInt(document.getElementById('brushSoft').value, 10) / 100;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(dist / Math.max(1, radius * 0.25)));

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = p1.x + dx * t;
      const cy = p1.y + dy * t;
      const xStart = Math.max(0, Math.floor(cx - radius));
      const xEnd = Math.min(width - 1, Math.ceil(cx + radius));
      const yStart = Math.max(0, Math.floor(cy - radius));
      const yEnd = Math.min(height - 1, Math.ceil(cy + radius));
      const innerR = radius * (1 - softness);

      for (let y = yStart; y <= yEnd; y++) {
        for (let x = xStart; x <= xEnd; x++) {
          const d = Math.hypot(x - cx, y - cy);
          if (d > radius) continue;
          let strength = 1;
          if (d > innerR && radius > innerR) {
            strength = 1 - (d - innerR) / (radius - innerR);
          }
          const idx = y * width + x;
          if (eraseMode) {
            alphaMask[idx] = Math.min(alphaMask[idx], 1 - strength);
          } else {
            alphaMask[idx] = Math.max(alphaMask[idx], strength);
          }
        }
      }
    }
    renderResult();
  }

  function getCanvasCoords(e) {
    const rect = displayCanvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * width,
      y: ((clientY - rect.top) / rect.height) * height,
    };
  }

  function setupCanvasEvents() {
    const onStart = (e) => {
      if (!origData) return;
      const pt = getCanvasCoords(e);
      if (mode === 'pick') {
        const px = Math.max(0, Math.min(width - 1, Math.floor(pt.x)));
        const py = Math.max(0, Math.min(height - 1, Math.floor(pt.y)));
        const p4 = (py * width + px) * 4;
        const hex = ProCore.rgbToHex(origData[p4], origData[p4 + 1], origData[p4 + 2]);
        document.getElementById('keyColor').value = hex;
        mode = 'color';
        displayCanvas.style.cursor = 'crosshair';
        ProCore.toast(`Picked color ${hex.toUpperCase()}`, 'success');
        removeByColorKey();
        return;
      }
      if (mode === 'wand') {
        magicWandAt(pt.x, pt.y);
        return;
      }
      if (mode === 'erase' || mode === 'restore') {
        e.preventDefault();
        pushUndo();
        painting = true;
        lastPt = pt;
        paintBrushLine(pt, pt, mode === 'erase');
      }
    };
    const onMove = (e) => {
      if (!painting) return;
      e.preventDefault();
      const pt = getCanvasCoords(e);
      paintBrushLine(lastPt, pt, mode === 'erase');
      lastPt = pt;
    };
    const onEnd = () => { painting = false; lastPt = null; };

    displayCanvas.addEventListener('mousedown', onStart);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    displayCanvas.addEventListener('touchstart', onStart, { passive: false });
    displayCanvas.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
  }

  async function loadFile(file) {
    try {
      fileName = ProCore.stripExt(file.name);
      origImg = await ProCore.readImageFile(file);
      // Cap extreme dimensions to keep real-time editing ultra-fast (max 1800px)
      const maxDim = 1800;
      let scale = 1;
      if (origImg.width > maxDim || origImg.height > maxDim) {
        scale = maxDim / Math.max(origImg.width, origImg.height);
      }
      width = Math.max(1, Math.round(origImg.width * scale));
      height = Math.max(1, Math.round(origImg.height * scale));
      origCanvas.width = width;
      origCanvas.height = height;
      origCtx.clearRect(0, 0, width, height);
      origCtx.drawImage(origImg, 0, 0, width, height);
      origData = new Uint8ClampedArray(origCtx.getImageData(0, 0, width, height).data);
      alphaMask = new Float32Array(width * height);
      alphaMask.fill(1);
      undoStack = [];
      redoStack = [];
      updateHistoryButtons();

      previewBody.innerHTML = '';
      displayCanvas = document.createElement('canvas');
      displayCanvas.width = width;
      displayCanvas.height = height;
      displayCanvas.style.cssText = 'max-width:100%;height:auto;border-radius:8px;box-shadow:var(--shadow-md);cursor:crosshair;';
      displayCtx = displayCanvas.getContext('2d');
      previewBody.appendChild(displayCanvas);
      setupCanvasEvents();

      sizeInfo.textContent = `${width} × ${height}px · ${ProCore.formatBytes(file.size)}`;
      workspace.style.display = '';
      downloadArea.style.display = 'none';

      // Auto-run immediately for magical instant experience!
      autoRemoveBackground();
    } catch (err) {
      ProCore.toast(err.message || 'Could not load image', 'error');
    }
  }

  // Controls wiring
  document.getElementById('bgModeGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mode]');
    if (!btn) return;
    document.querySelectorAll('#bgModeGroup .pro-preset-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    mode = btn.dataset.mode;
    document.getElementById('colorKeyGroup').style.display = mode === 'color' ? '' : 'none';
    document.getElementById('toleranceGroup').style.display = (mode === 'auto' || mode === 'color' || mode === 'wand') ? '' : 'none';
    document.getElementById('brushGroup').style.display = (mode === 'erase' || mode === 'restore') ? '' : 'none';
    processBtn.textContent =
      mode === 'color' ? '🎨 Remove Target Color' :
      mode === 'wand' ? '✨ Click Image to Remove' :
      mode === 'erase' ? '🧹 Drag on Image to Erase' :
      mode === 'restore' ? '🖌️ Drag on Image to Restore' :
      '🪄 Auto Remove BG';
  });

  document.getElementById('bgTypeGroup').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-bg]');
    if (!btn) return;
    document.querySelectorAll('#bgTypeGroup .pro-preset-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    bgType = btn.dataset.bg;
    document.getElementById('bgSolidWrap').style.display = bgType === 'solid' ? '' : 'none';
    document.getElementById('bgGradWrap').style.display = bgType === 'gradient' ? '' : 'none';
    document.getElementById('bgBlurWrap').style.display = bgType === 'blur' ? '' : 'none';
    document.getElementById('bgImageWrap').style.display = bgType === 'image' ? '' : 'none';
    renderResult();
  });

  document.getElementById('bgSolidColor').addEventListener('input', (e) => { bgColor = e.target.value; renderResult(); });
  document.querySelectorAll('#bgSolidWrap .pro-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      document.querySelectorAll('#bgSolidWrap .pro-swatch').forEach((s) => s.classList.remove('active'));
      sw.classList.add('active');
      bgColor = sw.dataset.color;
      document.getElementById('bgSolidColor').value = bgColor;
      renderResult();
    });
  });

  document.querySelectorAll('#bgGradWrap .pro-swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      document.querySelectorAll('#bgGradWrap .pro-swatch').forEach((s) => s.classList.remove('active'));
      sw.classList.add('active');
      gradPair = sw.dataset.grad.split(',');
      renderResult();
    });
  });

  document.getElementById('bgBlurAmt').addEventListener('input', (e) => {
    document.getElementById('bgBlurVal').textContent = e.target.value + 'px';
    renderResult();
  });

  document.getElementById('bgImageInput').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    bgImage = await ProCore.readImageFile(f);
    bgType = 'image';
    renderResult();
  });

  document.getElementById('tolerance').addEventListener('input', (e) => {
    document.getElementById('tolVal').textContent = e.target.value;
  });
  document.getElementById('brushSize').addEventListener('input', (e) => {
    document.getElementById('brushVal').textContent = e.target.value + 'px';
  });
  document.getElementById('brushSoft').addEventListener('input', (e) => {
    document.getElementById('softVal').textContent = e.target.value + '%';
  });
  document.getElementById('feather').addEventListener('input', (e) => {
    document.getElementById('featherVal').textContent = e.target.value + 'px';
    renderResult();
  });
  document.getElementById('shrink').addEventListener('input', (e) => {
    document.getElementById('shrinkVal').textContent = e.target.value + 'px';
    renderResult();
  });

  document.getElementById('pickColorBtn').addEventListener('click', () => {
    mode = 'pick';
    if (displayCanvas) displayCanvas.style.cursor = 'cell';
    ProCore.toast('Click any color on the image to remove it', 'info');
  });
  document.getElementById('greenScreenBtn').addEventListener('click', () => {
    document.getElementById('keyColor').value = '#00ff00';
    removeByColorKey();
  });
  document.getElementById('whiteKeyBtn').addEventListener('click', () => {
    document.getElementById('keyColor').value = '#ffffff';
    removeByColorKey();
  });

  document.getElementById('undoBtn').addEventListener('click', () => {
    if (!undoStack.length) return;
    redoStack.push(new Float32Array(alphaMask));
    alphaMask = undoStack.pop();
    updateHistoryButtons();
    renderResult();
  });
  document.getElementById('redoBtn').addEventListener('click', () => {
    if (!redoStack.length) return;
    undoStack.push(new Float32Array(alphaMask));
    alphaMask = redoStack.pop();
    updateHistoryButtons();
    renderResult();
  });
  document.getElementById('invertBtn').addEventListener('click', () => {
    if (!alphaMask) return;
    pushUndo();
    for (let i = 0; i < alphaMask.length; i++) alphaMask[i] = 1 - alphaMask[i];
    renderResult();
  });
  document.getElementById('compareBtn').addEventListener('click', (e) => {
    showOriginal = !showOriginal;
    e.currentTarget.textContent = showOriginal ? '🪄 Cutout' : '👁 Original';
    renderResult();
  });
  document.getElementById('resetMaskBtn').addEventListener('click', () => {
    if (!alphaMask) return;
    pushUndo();
    alphaMask.fill(1);
    renderResult();
  });

  processBtn.addEventListener('click', () => {
    if (!origData) return;
    if (mode === 'auto') autoRemoveBackground();
    else if (mode === 'color') removeByColorKey();
    else ProCore.toast('Click or drag directly on the preview image', 'info');
  });

  downloadBtn.addEventListener('click', async () => {
    if (!origData) return;
    const mime = document.getElementById('exportFormat').value;
    const includeBg = mime === 'image/jpeg' || bgType !== 'transparent';
    const canvas = buildCutoutCanvas(includeBg);
    if (mime === 'image/jpeg' && bgType === 'transparent') {
      // Fill white underneath JPG
      const c2 = document.createElement('canvas');
      c2.width = width; c2.height = height;
      const ctx2 = c2.getContext('2d');
      ctx2.fillStyle = '#ffffff';
      ctx2.fillRect(0, 0, width, height);
      ctx2.drawImage(canvas, 0, 0);
      const blob = await ProCore.canvasToBlob(c2, mime, 0.94);
      ProCore.downloadBlob(blob, `${fileName}-no-bg.jpg`);
      return;
    }
    const blob = await ProCore.canvasToBlob(canvas, mime, 0.94);
    ProCore.downloadBlob(blob, `${fileName}-no-bg.${ProCore.extForMime(mime)}`);
    ProCore.toast('Downloaded!', 'success');
  });

  ProCore.bindUpload('uploadZone', 'fileInput', (files) => loadFile(files[0]));
})();
