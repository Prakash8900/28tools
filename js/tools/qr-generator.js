(function () {
  const fields = document.getElementById('qrFields');
  const canvas = document.getElementById('qrCanvas');
  const ctx = canvas.getContext('2d');
  let type = 'url';
  let logoImg = null;
  let lastSvg = '';
  let timer = null;

  function renderFields() {
    if (type === 'url') {
      fields.innerHTML = `<div class="form-group"><label class="form-label">URL or Text</label><input type="text" id="f_text" class="form-input" value="https://28tools.com" placeholder="https://..."></div>`;
    } else if (type === 'wifi') {
      fields.innerHTML = `
        <div class="form-group"><label class="form-label">WiFi Name (SSID)</label><input type="text" id="f_ssid" class="form-input" placeholder="MyWiFi"></div>
        <div class="form-group"><label class="form-label">Password</label><input type="text" id="f_pass" class="form-input" placeholder="Password"></div>
        <div class="form-group"><label class="form-label">Security</label><select id="f_enc" class="form-select"><option value="WPA">WPA/WPA2</option><option value="WEP">WEP</option><option value="nopass">None</option></select></div>`;
    } else if (type === 'email') {
      fields.innerHTML = `
        <div class="form-group"><label class="form-label">Email Address</label><input type="email" id="f_email" class="form-input" placeholder="hello@example.com"></div>
        <div class="form-group"><label class="form-label">Subject</label><input type="text" id="f_subj" class="form-input" placeholder="Subject"></div>`;
    } else if (type === 'phone') {
      fields.innerHTML = `<div class="form-group"><label class="form-label">Phone Number</label><input type="tel" id="f_phone" class="form-input" placeholder="+91 98765 43210"></div>`;
    } else if (type === 'vcard') {
      fields.innerHTML = `
        <div class="form-group"><label class="form-label">Full Name</label><input type="text" id="f_name" class="form-input" placeholder="Alex Sharma"></div>
        <div class="form-group"><label class="form-label">Phone</label><input type="tel" id="f_vphone" class="form-input" placeholder="+91 98765 43210"></div>
        <div class="form-group"><label class="form-label">Email</label><input type="email" id="f_vemail" class="form-input" placeholder="alex@example.com"></div>
        <div class="form-group"><label class="form-label">Company / Title</label><input type="text" id="f_org" class="form-input" placeholder="Studio"></div>`;
    }
    fields.querySelectorAll('input,select').forEach((el) => el.addEventListener('input', schedule));
  }

  function buildPayload() {
    const val = (id) => (document.getElementById(id)?.value || '').trim();
    if (type === 'url') return val('f_text') || 'https://28tools.com';
    if (type === 'wifi') return `WIFI:T:${val('f_enc') || 'WPA'};S:${val('f_ssid')};P:${val('f_pass')};;`;
    if (type === 'email') return `mailto:${val('f_email')}?subject=${encodeURIComponent(val('f_subj'))}`;
    if (type === 'phone') return `tel:${val('f_phone')}`;
    if (type === 'vcard') return `BEGIN:VCARD\nVERSION:3.0\nFN:${val('f_name')}\nORG:${val('f_org')}\nTEL:${val('f_vphone')}\nEMAIL:${val('f_vemail')}\nEND:VCARD`;
    return 'https://28tools.com';
  }

  async function generate() {
    const text = buildPayload();
    const width = parseInt(document.getElementById('qrSize').value, 10);
    const margin = parseInt(document.getElementById('qrMargin').value, 10);
    const dark = document.getElementById('qrFg').value;
    const light = document.getElementById('qrBg').value;

    try {
      const [pngRes, svgRes] = await Promise.all([
        fetch('/api/qr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, width, margin, dark, light, format: 'png' }) }),
        fetch('/api/qr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, width, margin, dark, light, format: 'svg' }) }),
      ]);
      const pngData = await pngRes.json();
      const svgData = await svgRes.json();
      if (svgData.svg) lastSvg = svgData.svg;
      if (pngData.dataUrl) {
        const img = new Image();
        img.onload = () => {
          canvas.width = width; canvas.height = width;
          ctx.clearRect(0, 0, width, width);
          ctx.drawImage(img, 0, 0, width, width);
          if (logoImg) {
            const s = width * 0.22;
            const x = (width - s) / 2, y = (width - s) / 2;
            ctx.fillStyle = light;
            ctx.beginPath();
            ctx.roundRect(x - 10, y - 10, s + 20, s + 20, 14);
            ctx.fill();
            ctx.drawImage(logoImg, x, y, s, s);
          }
        };
        img.src = pngData.dataUrl;
      }
    } catch (err) {
      ProCore.toast('QR generation failed: ' + err.message, 'error');
    }
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(generate, 180);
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
    logoImg = await ProCore.readImageFile(f);
    document.getElementById('clearLogoBtn').style.display = '';
    generate();
  });
  document.getElementById('clearLogoBtn').addEventListener('click', () => {
    logoImg = null;
    document.getElementById('qrLogo').value = '';
    document.getElementById('clearLogoBtn').style.display = 'none';
    generate();
  });

  document.getElementById('dlPngBtn').addEventListener('click', async () => {
    const blob = await ProCore.canvasToBlob(canvas, 'image/png', 1);
    ProCore.downloadBlob(blob, 'qr-code.png');
  });
  document.getElementById('dlSvgBtn').addEventListener('click', () => {
    if (!lastSvg) return;
    ProCore.downloadBlob(new Blob([lastSvg], { type: 'image/svg+xml' }), 'qr-code.svg');
  });
  document.getElementById('copyPngBtn').addEventListener('click', async () => {
    try {
      const blob = await ProCore.canvasToBlob(canvas, 'image/png', 1);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      ProCore.toast('QR code copied!', 'success');
    } catch {
      ProCore.toast('Use Download PNG button to save', 'info');
    }
  });

  renderFields();
  generate();
})();
