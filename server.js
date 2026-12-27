const express = require('express');
const path = require('path');
const QRCode = require('qrcode');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT_DIR = __dirname;

app.use(express.json({ limit: '1mb' }));

// Mount local vendor libraries so every tool works fast with zero flaky CDN dependencies
const vendorMounts = [
  ['/vendor/pdf-lib', 'node_modules/pdf-lib/dist'],
  ['/vendor/pdfjs', 'node_modules/pdfjs-dist/build'],
  ['/vendor/jszip', 'node_modules/jszip/dist'],
  ['/vendor/jspdf', 'node_modules/jspdf/dist'],
  ['/vendor/exifr', 'node_modules/exifr/dist'],
  ['/vendor/marked', 'node_modules/marked/lib'],
  ['/vendor/pdf-encrypt', 'node_modules/@pdfsmaller/pdf-encrypt-lite/dist'],
];

for (const [mountPath, relDir] of vendorMounts) {
  app.use(
    mountPath,
    express.static(path.join(ROOT_DIR, relDir), {
      maxAge: '7d',
      immutable: true,
    })
  );
}

// Fast QR Code generator API (SVG or PNG data URL)
app.post('/api/qr', async (req, res) => {
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    if (!text.trim()) {
      return res.status(400).json({ error: 'Text is required' });
    }
    if (text.length > 4000) {
      return res.status(400).json({ error: 'Text is too long (max 4000 characters)' });
    }

    const format = req.body?.format === 'svg' ? 'svg' : 'png';
    const rawSize = Number(req.body?.width) || 512;
    const width = Math.max(128, Math.min(2048, Math.round(rawSize)));
    const rawMargin = req.body?.margin === undefined ? 2 : Number(req.body.margin);
    const margin = Math.max(0, Math.min(12, Math.round(Number.isFinite(rawMargin) ? rawMargin : 2)));
    const ecLevels = new Set(['L', 'M', 'Q', 'H']);
    const errorCorrectionLevel = ecLevels.has(req.body?.errorCorrectionLevel)
      ? req.body.errorCorrectionLevel
      : 'H';
    const hexRegex = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
    const dark = typeof req.body?.dark === 'string' && hexRegex.test(req.body.dark) ? req.body.dark : '#000000';
    const light =
      req.body?.light === 'transparent'
        ? '#00000000'
        : typeof req.body?.light === 'string' && hexRegex.test(req.body.light)
          ? req.body.light
          : '#ffffff';

    const opts = {
      width,
      margin,
      errorCorrectionLevel,
      color: { dark, light },
    };

    if (format === 'svg') {
      const svg = await QRCode.toString(text, { ...opts, type: 'svg' });
      return res.json({ format: 'svg', svg });
    }
    const dataUrl = await QRCode.toDataURL(text, opts);
    return res.json({ format: 'png', dataUrl });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Failed to generate QR code' });
  }
});

// Prevent serving server/config files or node_modules as static assets
app.use((req, res, next) => {
  let reqPath;
  try {
    reqPath = decodeURIComponent(req.path).toLowerCase();
  } catch {
    return res.status(400).send('Bad Request');
  }
  if (
    reqPath === '/server.js' ||
    reqPath === '/package.json' ||
    reqPath === '/package-lock.json' ||
    reqPath === '/node_modules' ||
    reqPath.startsWith('/node_modules/')
  ) {
    return res.status(404).send('Not found');
  }
  next();
});

app.use(
  express.static(ROOT_DIR, {
    dotfiles: 'ignore',
    extensions: ['html'],
    index: 'index.html',
  })
);

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API route not found' });
  }
  res.status(404).sendFile(path.join(ROOT_DIR, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`28tools server running at http://${HOST}:${PORT}`);
});
