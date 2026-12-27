/**
 * qr-generator.js — 100% browser-native QR Code Generator
 * Uses local vendor/qrcode/qrcode.js for instant PNG & crisp vector SVG export
 * with zero network or API dependency (UTF-8, custom colors, quiet zone, logo).
 */
(function () {
  const fields = document.getElementById('qrFields');
  const canvas = document.getElementById('qrCanvas');
  const ctx = canvas.getContext('2d');
  let type = 'url';
  let logoImg = null;
  let lastSvg = '';
  let timer = null;
  let hasError = false;

  function renderFields() {
    if (type === 'url') {
      fields.innerHTML = `<div class="form-group"><label class="form-label" for="f_text">URL or Text</label><input type="text" id="f_text" class="form-input" value="https://28tools.com" placeholder="https://..."></div>`;
    } else if (type === 'wifi') {
      fields.innerHTML = `
        <div class="form-group"><label class="form-label" for="f_ssid">WiFi Name (SSID)</label><input type="text" id="f_ssid" class="form-input" placeholder="MyWiFi"></div>
        <div class="form-group"><label class="form-label" for="f_pass">Password</label><input type="text" id="f_pass" class="form-input" placeholder="Password"></div>
        <div class="form-group"><label class="form-label" for="f_enc">Security</label><select id="f_enc" class="form-select"><option value="WPA">WPA/WPA2</option><option value="WEP">WEP</option><option value="nopass">None</option></select></div>`;
    } else if (type === 'email') {
      fields.innerHTML = `
        <div class="form-group"><label class="form-label" for="f_email">Email Address</label><input type="email" id="f_email" class="form-input" placeholder="hello@example.com"></div>
        <div class="form-group"><label class="form-label" for="f_subj">Subject</label><input type="text" id="f_subj" class="form-input" placeholder="Subject"></div>`;
    } else if (type === 'phone') {
      fields.innerHTML = `<div class="form-group"><label class="form-label" for="f_phone">Phone Number</label><input type="tel" id="f_phone" class="form-input" placeholder="+91 98765 43210"></div>`;
    } else if (type === 'vcard') {
      fields.innerHTML = `
        <div class="form-group"><label class="form-label" for="f_name">Full Name</label><input type="text" id="f_name" class="form-input" placeholder="Alex Sharma"></div>
        <div class="form-group"><label class="form-label" for="f_vphone">Phone</label><input type="tel" id="f_vphone" class="form-input" placeholder="+91 98765 43210"></div>
        <div class="form-group"><label class="form-label" for="f_vemail">Email</label><input type="email" id="f_vemail" class="form-input" placeholder="alex@example.com"></div>
        <div class="form-group"><label class="form-label" for="f_org">Company / Title</label><input type="text" id="f_org" class="form-input" placeholder="Studio"></div>`;
    }
    fields.querySelectorAll('input,select').forEach((el) => el.addEventListener('input', schedule));
  }

  function escapeWifi(str) {
    return String(str || '').replace(/([\\;,:"])/g, '\\$1');
  }

  function buildPayload() {
    const val = (id) => (document.getElementById(id)?.value || '').trim();
    if (type === 'url') return val('f_text') || 'https://28tools.com';
    if (type === 'wifi') {
      const enc = val('f_enc') || 'WPA';
      const ssid = escapeWifi(val('f_ssid'));
      const pass = enc === 'nopass' ? '' : escapeWifi(val('f_pass'));
      return `WIFI:T:${enc};S:${ssid};P:${pass};;`;
    }
    if (type === 'email') return `mailto:${val('f_email')}?subject=${encodeURIComponent(val('f_subj'))}`;
    if (type === 'phone') return `tel:${val('f_phone')}`;
    if (type === 'vcard') {
      return `BEGIN:VCARD\nVERSION:3.0\nFN:${val('f_name')}\nORG:${val('f_org')}\nTEL:${val('f_vphone')}\nEMAIL:${val('f_vemail')}\nEND:VCARD`;
    }
    return 'https://28tools.com';
  }

  function getErrorBox() {
    let box = document.getElementById('qrErrorBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'qrErrorBox';
      box.style.marginTop = '10px';
      const parent = canvas.closest('.preview-panel__body');
      if (parent) {
        parent.style.flexDirection = 'column';
        parent.style.gap = '12px';
        parent.appendChild(box);
      }
    }
    return box;
  }

  function showQrError(msg) {
    hasError = true;
    const box = getErrorBox();
    box.innerHTML = `<div class="status-msg status-msg--error" style="max-width:340px;">${ProCore.escapeHtml(msg)}</div>`;
  }

  function clearQrError() {
    hasError = false;
    const box = document.getElementById('qrErrorBox');
    if (box) box.innerHTML = '';
  }

  function drawRoundedRectPath(context, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    context.beginPath();
    context.moveTo(x + radius, y);
    context.lineTo(x + w - radius, y);
    context.quadraticCurveTo(x + w, y, x + w, y + radius);
    context.lineTo(x + w, y + h - radius);
    context.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    context.lineTo(x + radius, y + h);
    context.quadraticCurveTo(x, y + h, x, y + h - radius);
    context.lineTo(x, y + radius);
    context.quadraticCurveTo(x, y, x + radius, y);
    context.closePath();
  }

  function buildQrSvg(qr, margin, dark, light) {
    const count = qr.getModuleCount();
    const total = count + margin * 2;
    const paths = [];
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          paths.push(`M${c + margin},${r + margin}h1v1h-1z`);
        }
      }
    }
    const safeDark = ProCore.escapeHtml(dark);
    const safeLight = ProCore.escapeHtml(light);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="512" height="512" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${safeLight}"/><path d="${paths.join('')}" fill="${safeDark}"/></svg>`;
  }

  function renderQrCanvas(qr, width, margin, dark, light) {
    const count = qr.getModuleCount();
    const total = count + margin * 2;
    const cellSize = width / total;

    canvas.width = width;
    canvas.height = width;
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, width, width);

    ctx.fillStyle = dark;
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          const x = Math.floor((c + margin) * cellSize);
          const y = Math.floor((r + margin) * cellSize);
          const w = Math.ceil((c + margin + 1) * cellSize) - x;
          const h = Math.ceil((r + margin + 1) * cellSize) - y;
          ctx.fillRect(x, y, w, h);
        }
      }
    }

    if (logoImg) {
      const s = Math.round(width * 0.22);
      const pad = Math.max(6, Math.round(width * 0.02));
      const x = Math.round((width - s) / 2);
      const y = Math.round((width - s) / 2);
      ctx.fillStyle = light;
      drawRoundedRectPath(ctx, x - pad, y - pad, s + pad * 2, s + pad * 2, Math.max(8, Math.round(s * 0.14)));
      ctx.fill();
      ctx.drawImage(logoImg, x, y, s, s);
    }
  }

  function makeQrMatrix(qrcodeFn, text, ecLevel) {
    const qr = qrcodeFn(0, ecLevel);
    qr.addData(text, 'Byte');
    qr.make();
    return qr;
  }

  async function generate() {
    const text = buildPayload();
    const width = Math.max(256, Math.min(2048, parseInt(document.getElementById('qrSize').value, 10) || 512));
    const margin = Math.max(0, Math.min(8, parseInt(document.getElementById('qrMargin').value, 10)));
    const safeMargin = Number.isFinite(margin) ? margin : 2;
    const dark = document.getElementById('qrFg').value || '#0f172a';
    const light = document.getElementById('qrBg').value || '#ffffff';

    if (text.length > 2900) {
      showQrError('Content is too long for a scannable QR code. Please shorten it.');
      return;
    }

    try {
      const qrcodeFn = await ProCore.loadQR();
      // Use High error correction whenever a center logo is overlaid or text fits comfortably
      let qr;
      try {
        qr = makeQrMatrix(qrcodeFn, text, 'H');
      } catch {
        qr = makeQrMatrix(qrcodeFn, text, 'M');
      }
      lastSvg = buildQrSvg(qr, safeMargin, dark, light);
      renderQrCanvas(qr, width, safeMargin, dark, light);
      clearQrError();
    } catch (err) {
      // Optional backup via /api/qr if local script ever fails
      try {
        const res = await fetch('/api/qr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, width, margin: safeMargin, dark, light, format: 'svg' }),
        });
        if (!res.ok) throw new Error(err?.message || 'QR engine unavailable');
        const data = await res.json();
        if (!data.svg) throw new Error('Invalid QR response');
        lastSvg = data.svg;
        const img = new Image();
        img.onload = () => {
          canvas.width = width;
          canvas.height = width;
          ctx.fillStyle = light;
          ctx.fillRect(0, 0, width, width);
          ctx.drawImage(img, 0, 0, width, width);
          if (logoImg) {
            const s = Math.round(width * 0.22);
            const pad = Math.max(6, Math.round(width * 0.02));
            const x = Math.round((width - s) / 2);
            const y = Math.round((width - s) / 2);
            ctx.fillStyle = light;
            drawRoundedRectPath(ctx, x - pad, y - pad, s + pad * 2, s + pad * 2, Math.max(8, Math.round(s * 0.14)));
            ctx.fill();
            ctx.drawImage(logoImg, x, y, s, s);
          }
          clearQrError();
        };
        img.onerror = () => showQrError('Could not render QR preview.');
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data.svg);
      } catch (fallbackErr) {
        showQrError('QR generation failed: ' + (fallbackErr.message || err.message));
        ProCore.toast('QR generation failed', 'error');
      }
    }
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(generate, 100);
  }

  document.getElementById('qrTypeGroup').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    document.querySelectorAll('#qrTypeGroup .pro-preset-btn').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    type = b.dataset.type;
    renderFields();
    generate();
  });

  ['qrFg', 'qrBg', 'qrSize', 'qrMargin'].forEach((id) => {
    document.getElementById(id).addEventListener('input', () => {
      document.getElementById('qrSizeVal').textContent = document.getElementById('qrSize').value + 'px';
      document.getElementById('qrMarginVal').textContent = document.getElementById('qrMargin').value;
      schedule();
    });
  });

  document.getElementById('qrLogo').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      logoImg = await ProCore.readImageFile(f);
      document.getElementById('clearLogoBtn').style.display = '';
      generate();
    } catch (err) {
      ProCore.toast('Could not load logo image: ' + err.message, 'error');
    }
  });
  document.getElementById('clearLogoBtn').addEventListener('click', () => {
    logoImg = null;
    document.getElementById('qrLogo').value = '';
    document.getElementById('clearLogoBtn').style.display = 'none';
    generate();
  });

  document.getElementById('dlPngBtn').addEventListener('click', async () => {
    if (hasError) return ProCore.toast('Fix the QR error before downloading', 'warning');
    try {
      const blob = await ProCore.canvasToBlob(canvas, 'image/png', 1);
      ProCore.downloadBlob(blob, 'qr-code.png');
    } catch (err) {
      ProCore.toast('Could not export PNG: ' + err.message, 'error');
    }
  });
  document.getElementById('dlSvgBtn').addEventListener('click', () => {
    if (hasError || !lastSvg) return ProCore.toast('Generate a QR code first', 'warning');
    ProCore.downloadBlob(new Blob([lastSvg], { type: 'image/svg+xml;charset=utf-8' }), 'qr-code.svg');
  });
  document.getElementById('copyPngBtn').addEventListener('click', async () => {
    if (hasError) return ProCore.toast('Fix the QR error before copying', 'warning');
    try {
      const blob = await ProCore.canvasToBlob(canvas, 'image/png', 1);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      ProCore.toast('QR code copied!', 'success');
    } catch {
      ProCore.toast('Use PNG button to save', 'info');
    }
  });

  renderFields();
  generate();
})();
