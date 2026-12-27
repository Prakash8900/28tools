/**
 * Shared high-speed local library loader, PDF thumbnail engine,
 * page-range parser, progress UI, toast notifications & utilities.
 */
(function () {
  const loadedScripts = new Map();

  function detectAppBase() {
    try {
      const current =
        document.currentScript ||
        document.querySelector('script[src*="js/main.js"]');
      if (current && current.src) {
        return new URL('../', current.src).href;
      }
      const p = window.location.pathname;
      const idx = p.indexOf('/tools/');
      if (idx !== -1) {
        return window.location.origin + p.slice(0, idx + 1);
      }
      return new URL('./', window.location.href).href;
    } catch {
      return '/';
    }
  }

  const APP_BASE = detectAppBase();

  function vendorUrl(relPath) {
    const clean = String(relPath).replace(/^\/?(vendor\/)?/, '');
    try {
      return new URL('vendor/' + clean, APP_BASE).href;
    } catch {
      return '/vendor/' + clean;
    }
  }

  function loadScript(src) {
    if (loadedScripts.has(src)) return loadedScripts.get(src);
    const promise = new Promise((resolve, reject) => {
      const existing = Array.from(document.querySelectorAll('script[src]')).find(
        (el) => el.getAttribute('src') === src || el.src === src
      );
      if (existing && existing.dataset.loaded === '1') return resolve();
      const s = existing || document.createElement('script');
      s.src = src;
      s.async = false;
      const onLoad = () => {
        s.dataset.loaded = '1';
        s.removeEventListener('load', onLoad);
        s.removeEventListener('error', onError);
        resolve();
      };
      const onError = () => {
        s.removeEventListener('load', onLoad);
        s.removeEventListener('error', onError);
        loadedScripts.delete(src);
        if (!existing && s.parentNode) s.parentNode.removeChild(s);
        reject(new Error(`Failed to load ${src}`));
      };
      s.addEventListener('load', onLoad);
      s.addEventListener('error', onError);
      if (!existing) document.head.appendChild(s);
    });
    loadedScripts.set(src, promise);
    return promise;
  }

  async function loadVendor(relPath, isReady, label) {
    if (isReady()) return;
    const clean = String(relPath).replace(/^\/?(vendor\/)?/, '');
    const candidates = [vendorUrl(clean)];
    const rootCandidate = '/vendor/' + clean;
    if (!candidates.includes(rootCandidate)) candidates.push(rootCandidate);
    if (window.location.pathname.includes('/tools/')) {
      const relCandidate = '../vendor/' + clean;
      if (!candidates.includes(relCandidate)) candidates.push(relCandidate);
    }

    let lastErr = null;
    for (const url of candidates) {
      try {
        await loadScript(url);
        if (isReady()) return;
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error(`${label || relPath} failed to initialize`);
  }

  async function loadPDFLib() {
    await loadVendor('pdf-lib/pdf-lib.min.js', () => Boolean(window.PDFLib), 'PDFLib');
    return window.PDFLib;
  }

  async function loadPDFEncrypt() {
    await loadPDFLib();
    await loadVendor(
      'pdf-encrypt/pdf-encrypt-lite.umd.js',
      () => Boolean(window.PDFEncryptLite),
      'PDFEncryptLite'
    );
    return window.PDFEncryptLite;
  }

  async function loadPDFJS() {
    await loadVendor('pdfjs/pdf.min.js', () => Boolean(window.pdfjsLib), 'PDF.js');
    const workerUrl = vendorUrl('pdfjs/pdf.worker.min.js');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

    // Preload worker script onto main thread so PDF.js works reliably inside
    // sandboxed iframes, strict CSP policies, and proxied subpaths without Web Worker errors.
    if (!window.pdfjsWorker || !window.pdfjsWorker.WorkerMessageHandler) {
      try {
        await loadVendor(
          'pdfjs/pdf.worker.min.js',
          () => Boolean(window.pdfjsWorker && window.pdfjsWorker.WorkerMessageHandler),
          'PDF.js Worker'
        );
      } catch {
        // Non-fatal: openPDFJS will fall back to workerSrc or disableWorker mode
      }
    }
    return window.pdfjsLib;
  }

  async function loadJSZip() {
    await loadVendor('jszip/jszip.min.js', () => Boolean(window.JSZip), 'JSZip');
    return window.JSZip;
  }

  async function loadJsPDF() {
    await loadVendor(
      'jspdf/jspdf.umd.min.js',
      () => Boolean(window.jspdf && window.jspdf.jsPDF),
      'jsPDF'
    );
    return window.jspdf.jsPDF;
  }

  async function loadQR() {
    await loadVendor('qrcode/qrcode.js', () => typeof window.qrcode === 'function', 'QRCode');
    if (window.qrcode.stringToBytesFuncs && window.qrcode.stringToBytesFuncs['UTF-8']) {
      window.qrcode.stringToBytes = window.qrcode.stringToBytesFuncs['UTF-8'];
    }
    return window.qrcode;
  }

  function dataUrlToUint8Array(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    const b64 = parts.length > 1 ? parts[1] : parts[0];
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  /**
   * Smart page-range parser.
   * Supports: "1-3, 5, 7-end, odd, even" -> sorted unique 0-based indices
   */
  function parsePageRanges(input, totalPages, { preserveOrder = false } = {}) {
    const raw = (input || '').trim().toLowerCase();
    if (!raw || raw === 'all') {
      return Array.from({ length: totalPages }, (_, i) => i);
    }
    const result = [];
    const seen = new Set();
    const add = (idx) => {
      if (idx >= 0 && idx < totalPages && !seen.has(idx)) {
        seen.add(idx);
        result.push(idx);
      }
    };
    for (const part of raw.split(',')) {
      const p = part.trim();
      if (!p) continue;
      if (p === 'odd') {
        for (let i = 0; i < totalPages; i += 2) add(i);
      } else if (p === 'even') {
        for (let i = 1; i < totalPages; i += 2) add(i);
      } else if (p.includes('-')) {
        const [aRaw, bRaw] = p.split('-').map((s) => s.trim());
        const a = parseInt(aRaw, 10);
        const b = bRaw === 'end' || bRaw === 'last' || !bRaw ? totalPages : parseInt(bRaw, 10);
        if (!Number.isNaN(a) && !Number.isNaN(b)) {
          if (a <= b) {
            for (let n = a; n <= b; n++) add(n - 1);
          } else {
            for (let n = a; n >= b; n--) add(n - 1);
          }
        }
      } else {
        const n = parseInt(p, 10);
        if (!Number.isNaN(n)) add(n - 1);
      }
    }
    if (!preserveOrder) result.sort((a, b) => a - b);
    return result;
  }

  /**
   * Renders a single PDF page to a canvas thumbnail (fast & crisp).
   */
  async function renderPageThumb(pdfJsDoc, pageNum, targetWidth = 180) {
    const page = await pdfJsDoc.getPage(pageNum);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = targetWidth / baseVp.width;
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return {
      canvas,
      dataUrl: canvas.toDataURL('image/jpeg', 0.78),
      width: baseVp.width,
      height: baseVp.height,
      rotation: page.rotate || 0,
    };
  }

  /**
   * Opens a PDF with PDF.js safely (copies buffer & falls back to main-thread mode if workers are blocked).
   */
  async function openPDFJS(arrayBuffer, password) {
    const pdfjsLib = await loadPDFJS();
    const baseBytes =
      arrayBuffer instanceof Uint8Array
        ? arrayBuffer.slice()
        : new Uint8Array(arrayBuffer).slice();
    const hasMainThreadWorker = Boolean(
      window.pdfjsWorker && window.pdfjsWorker.WorkerMessageHandler
    );
    const params = {
      data: baseBytes.slice(),
      useWorkerFetch: false,
      isEvalSupported: false,
    };
    if (hasMainThreadWorker) params.disableWorker = true;
    if (password !== undefined && password !== null) params.password = password;

    try {
      return await pdfjsLib.getDocument(params).promise;
    } catch (err) {
      if (err && err.name === 'PasswordException') throw err;
      // Retry cleanly on main thread if Web Worker instantiation failed
      const retryParams = {
        data: baseBytes.slice(),
        disableWorker: true,
        useWorkerFetch: false,
        isEvalSupported: false,
      };
      if (password !== undefined && password !== null) retryParams.password = password;
      return await pdfjsLib.getDocument(retryParams).promise;
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes, decimals = 1) {
    if (!bytes || bytes <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(decimals))} ${sizes[i]}`;
  }

  function toast(message, type = 'info', duration = 3000) {
    let stack = document.getElementById('proToastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'proToastStack';
      stack.className = 'pro-toast-stack';
      document.body.appendChild(stack);
    }
    const el = document.createElement('div');
    el.className = `pro-toast pro-toast--${type}`;
    const icon = type === 'success' ? '✓' : type === 'error' ? '!' : type === 'warning' ? '⚠' : 'ℹ';
    el.innerHTML = `<span class="pro-toast__icon">${icon}</span><span>${escapeHtml(message)}</span>`;
    stack.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 260);
    }, duration);
  }

  function setProgress(container, pct, label = '') {
    const el = typeof container === 'string' ? document.getElementById(container) : container;
    if (!el) return;
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    el.innerHTML = `
      <div class="pro-progress">
        <div class="pro-progress__top">
          <span>${escapeHtml(label || 'Processing…')}</span>
          <span>${clamped}%</span>
        </div>
        <div class="pro-progress__track">
          <div class="pro-progress__fill" style="width:${clamped}%"></div>
        </div>
      </div>`;
  }

  async function copyText(text, successMsg = 'Copied to clipboard!') {
    try {
      await navigator.clipboard.writeText(text);
      toast(successMsg, 'success', 2200);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        toast(successMsg, 'success', 2200);
        return true;
      } catch {
        toast('Could not copy automatically', 'error');
        return false;
      } finally {
        ta.remove();
      }
    }
  }

  function readImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error(`Could not decode image: ${file.name}`));
      };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, type = 'image/png', quality = 0.92) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to export image'));
        },
        type,
        quality
      );
    });
  }

  function stripExt(name) {
    return String(name || 'file').replace(/\.[^.]+$/, '');
  }

  function extForMime(mime) {
    if (mime === 'image/jpeg') return 'jpg';
    if (mime === 'image/webp') return 'webp';
    if (mime === 'image/svg+xml') return 'svg';
    return 'png';
  }

  function hexToRgb(hex) {
    const clean = (hex || '#000000').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
    const n = parseInt(full.slice(0, 6), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function rgbToHex(r, g, b) {
    return (
      '#' +
      [r, g, b]
        .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
        .join('')
    );
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6000);
  }

  function bindUpload(zoneId, inputId, onFiles) {
    const zone = document.getElementById(zoneId);
    const input = document.getElementById(inputId);
    if (!zone || !input) return;
    zone.addEventListener('dragover', (e) => {
      e.preventDefault();
      zone.classList.add('drag-over');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault();
      zone.classList.remove('drag-over');
      if (e.dataTransfer.files && e.dataTransfer.files.length) {
        onFiles(Array.from(e.dataTransfer.files));
      }
    });
    input.addEventListener('change', () => {
      if (input.files && input.files.length) {
        const picked = Array.from(input.files);
        input.value = '';
        onFiles(picked);
      }
    });
  }

  window.ProCore = {
    vendorUrl,
    loadScript,
    loadPDFLib,
    loadPDFEncrypt,
    loadPDFJS,
    loadJSZip,
    loadJsPDF,
    loadQR,
    dataUrlToUint8Array,
    parsePageRanges,
    renderPageThumb,
    openPDFJS,
    escapeHtml,
    formatBytes,
    toast,
    setProgress,
    copyText,
    readImageFile,
    canvasToBlob,
    stripExt,
    extForMime,
    hexToRgb,
    rgbToHex,
    downloadBlob,
    bindUpload,
  };
})();

/**
 * main.js - Shared logic: theme toggle, navigation, search/filter
 * 28tools - Image & PDF Tools
 */

/* ============================================================
   THEME TOGGLE
   ============================================================ */
const THEME_KEY = '28tools-theme';

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = saved || (prefersDark ? 'dark' : 'light');
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(THEME_KEY, theme);
  const btn = document.getElementById('themeToggle');
  if (btn) btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  const icon = document.getElementById('themeIcon');
  if (icon) {
    icon.innerHTML = theme === 'dark'
      ? '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>'
      : '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"/></svg>';
  }
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

/* ============================================================
   NAVIGATION / HAMBURGER
   ============================================================ */
function initNav() {
  const hamburger = document.getElementById('hamburger');
  const drawer    = document.getElementById('navDrawer');
  const themeBtn  = document.getElementById('themeToggle');

  if (themeBtn) themeBtn.addEventListener('click', toggleTheme);

  if (hamburger && drawer) {
    hamburger.addEventListener('click', () => {
      const open = hamburger.classList.toggle('open');
      drawer.classList.toggle('open', open);
      hamburger.setAttribute('aria-expanded', open);
      document.body.style.overflow = open ? 'hidden' : '';
    });

    // Close drawer on outside click
    document.addEventListener('click', (e) => {
      if (drawer.classList.contains('open') &&
          !drawer.contains(e.target) &&
          !hamburger.contains(e.target)) {
        hamburger.classList.remove('open');
        drawer.classList.remove('open');
        document.body.style.overflow = '';
      }
    });

    // Close on link click
    drawer.querySelectorAll('a').forEach(a => {
      a.addEventListener('click', () => {
        hamburger.classList.remove('open');
        drawer.classList.remove('open');
        document.body.style.overflow = '';
      });
    });
  }

  // Highlight active nav link
  const currentPath = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.nav__link').forEach(link => {
    const href = link.getAttribute('href');
    if (href === currentPath) link.classList.add('active');
  });

  // Elevated header on scroll
  const nav = document.querySelector('.nav');
  if (nav) {
    const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 10);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }
}

/* ============================================================
   SEARCH & FILTER (Homepage)
   ============================================================ */
function initSearch() {
  const input    = document.getElementById('toolSearch');
  const clearBtn = document.getElementById('searchClear');
  const chips    = document.querySelectorAll('.chip[data-filter]');
  const cards    = document.querySelectorAll('.tool-card');
  const noResult = document.getElementById('noResults');
  const imgSection = document.getElementById('image-tools');
  const pdfSection = document.getElementById('pdf-tools');
  const proSection = document.getElementById('pro-tools');

  if (!input) return;

  let activeFilter = 'all';

  function filterTools() {
    const query = input.value.trim().toLowerCase();
    if (clearBtn) clearBtn.classList.toggle('visible', query.length > 0);

    let visible = 0;
    const sections = [imgSection, pdfSection, proSection].filter(Boolean);
    const sectionCounts = new Map(sections.map(s => [s, 0]));

    cards.forEach(card => {
      const title = card.querySelector('.tool-card__title')?.textContent.toLowerCase() || '';
      const desc  = card.querySelector('.tool-card__desc')?.textContent.toLowerCase() || '';
      const kw    = (card.dataset.keywords || '').toLowerCase();
      const cat   = card.dataset.category || '';
      const isPro = card.dataset.pro === 'true';

      const matchesQuery  = !query || title.includes(query) || desc.includes(query) || kw.includes(query);
      const matchesFilter =
        activeFilter === 'all' ||
        (activeFilter === 'pro' ? isPro : cat === activeFilter);

      if (matchesQuery && matchesFilter) {
        card.style.display = '';
        visible++;
        const sec = sections.find(s => s.contains(card));
        if (sec) sectionCounts.set(sec, (sectionCounts.get(sec) || 0) + 1);
      } else {
        card.style.display = 'none';
      }
    });

    sections.forEach(sec => {
      sec.style.display = (sectionCounts.get(sec) || 0) > 0 ? '' : 'none';
    });

    if (noResult) noResult.classList.toggle('visible', visible === 0);
  }

  input.addEventListener('input', filterTools);

  clearBtn?.addEventListener('click', () => {
    input.value = '';
    filterTools();
    input.focus();
  });

  chips.forEach(chip => {
    chip.addEventListener('click', () => {
      chips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      activeFilter = chip.dataset.filter;
      filterTools();
    });
  });

  // Keyboard shortcut: "/" focuses search
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== input && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      input.focus();
      input.select();
    }
  });

  // Honor ?q= query param from schema SearchAction
  const qParam = new URLSearchParams(window.location.search).get('q');
  if (qParam) {
    input.value = qParam;
    filterTools();
  }
}

/* ============================================================
   SCROLL REVEAL ANIMATION
   ============================================================ */
function initReveal() {
  const els = document.querySelectorAll('.reveal');
  if (!els.length) return;
  if (!('IntersectionObserver' in window)) {
    els.forEach(el => el.classList.add('visible'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  els.forEach(el => observer.observe(el));
}

/* ============================================================
   FAQ ACCORDION (Tool Pages)
   ============================================================ */
function initFAQ() {
  document.querySelectorAll('.faq__q').forEach(btn => {
    btn.addEventListener('click', () => {
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      // Close all
      document.querySelectorAll('.faq__q').forEach(b => {
        b.setAttribute('aria-expanded', 'false');
        b.nextElementSibling?.classList.remove('open');
      });
      // Open clicked if it was closed
      if (!expanded) {
        btn.setAttribute('aria-expanded', 'true');
        btn.nextElementSibling?.classList.add('open');
      }
    });
  });
}

/* ============================================================
   LAZY LOADING IMAGES
   ============================================================ */
function initLazyLoad() {
  const imgs = document.querySelectorAll('img.lazy');
  if (!imgs.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const img = entry.target;
        img.src = img.dataset.src;
        img.classList.add('loaded');
        observer.unobserve(img);
      }
    });
  });

  imgs.forEach(img => observer.observe(img));
}

/* ============================================================
   UTILITY: Format file size
   ============================================================ */
function formatBytes(bytes, decimals = 1) {
  if (!bytes) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/* ============================================================
   UTILITY: Show status message
   ============================================================ */
function showStatus(containerId, type, message) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const iconSvg = type === 'success'
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>'
    : type === 'error'
    ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/></svg>'
    : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>';
  container.innerHTML = `
    <div class="status-msg status-msg--${type}" role="alert">
      <span style="display:inline-flex;flex-shrink:0;">${iconSvg}</span>
      <span>${message}</span>
    </div>`;
}

/* ============================================================
   UTILITY: Drag & Drop Upload Setup
   ============================================================ */
function setupDragDrop(zoneId, fileInputId, onFiles) {
  const zone  = document.getElementById(zoneId);
  const input = document.getElementById(fileInputId);
  if (!zone || !input) return;

  zone.addEventListener('dragover', e => {
    e.preventDefault();
    zone.classList.add('drag-over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('drag-over');
    const files = e.dataTransfer.files;
    if (files.length) onFiles(files);
  });
  input.addEventListener('change', () => {
    if (input.files.length) {
      const picked = Array.from(input.files);
      input.value = '';
      onFiles(picked);
    }
  });
}

/* ============================================================
   UTILITY: Download blob
   ============================================================ */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href     = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* ============================================================
   UTILITY: Download canvas as image
   ============================================================ */
function downloadCanvas(canvas, filename, type = 'image/png', quality = 0.92) {
  canvas.toBlob(blob => {
    if (blob) downloadBlob(blob, filename);
  }, type, quality);
}

/* ============================================================
   ADS — Disabled for ultra-fast, ad-free Pro experience
   ============================================================ */
function initAds() {
  document.querySelectorAll('.ad-banner-wrap').forEach(el => el.remove());
}

/* ============================================================
   DEDICATED MOBILE APP SHELL (<= 767px)
   Desktop/laptop views stay completely untouched.
   ============================================================ */
function initMobileShell() {
  const path = window.location.pathname;
  const isToolPage = /\/tools\/[^/]+\.html$/i.test(path);
  const fileName = path.split('/').pop() || 'index.html';
  const isHomePage = !isToolPage && (fileName === 'index.html' || fileName === '');
  const toolSlug = isToolPage ? fileName.replace(/\.html$/i, '') : '';

  document.body.dataset.page = isToolPage ? 'tool' : isHomePage ? 'home' : 'info';
  if (toolSlug) document.body.dataset.tool = toolSlug;

  const prefix = isToolPage ? '../' : '';
  const navInner = document.querySelector('.nav__inner');
  const themeActions = document.querySelector('.nav__actions');

  // 1. Mobile Tool Top App Bar (Back Arrow + Centered Tool Title + Theme)
  if (isToolPage && navInner && !document.querySelector('.m-appbar-back')) {
    const titleText =
      document.querySelector('.tool-title-row h1')?.textContent.trim() ||
      document.title.split('–')[0].trim() ||
      '28tools';

    const back = document.createElement('a');
    back.className = 'm-appbar-back';
    back.href = prefix + 'index.html';
    back.setAttribute('aria-label', 'Back to all tools');
    back.innerHTML =
      '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>';

    const titleEl = document.createElement('span');
    titleEl.className = 'm-appbar-title';
    titleEl.textContent = titleText;

    navInner.insertBefore(back, navInner.firstChild);
    if (themeActions) navInner.insertBefore(titleEl, themeActions);
    else navInner.appendChild(titleEl);
  }

  // 2. Mobile Fixed Bottom Tab Bar (Home / PDF / Image / About)
  if (!document.querySelector('.m-bottom-nav')) {
    const bnav = document.createElement('nav');
    bnav.className = 'm-bottom-nav';
    bnav.setAttribute('aria-label', 'Mobile quick navigation');
    const homeHref = prefix + 'index.html';
    const pdfHref = isHomePage ? '#pdf-tools' : prefix + 'index.html#pdf-tools';
    const imgHref = isHomePage ? '#image-tools' : prefix + 'index.html#image-tools';
    const aboutHref = prefix + 'about.html';

    bnav.innerHTML = `
      <a class="m-bottom-nav__item${isHomePage ? ' active' : ''}" href="${homeHref}" data-mtab="home">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 10v10h14V10"/></svg>
        <span>Tools</span>
      </a>
      <a class="m-bottom-nav__item m-bottom-nav__item--pdf" href="${pdfHref}" data-mtab="pdf">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/></svg>
        <span>PDF</span>
      </a>
      <a class="m-bottom-nav__item m-bottom-nav__item--img" href="${imgHref}" data-mtab="image">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-4.5-4.5L7 20"/></svg>
        <span>Image</span>
      </a>
      <a class="m-bottom-nav__item${fileName === 'about.html' ? ' active' : ''}" href="${aboutHref}" data-mtab="about">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>
        <span>About</span>
      </a>`;
    document.body.appendChild(bnav);
    document.body.classList.add('m-has-bottom-bar');

    if (isHomePage) {
      bnav.querySelectorAll('[data-mtab="home"], [data-mtab="pdf"], [data-mtab="image"]').forEach((link) => {
        link.addEventListener('click', (e) => {
          const tab = link.dataset.mtab;
          const filterVal = tab === 'home' ? 'all' : tab;
          const chip = document.querySelector(`.chip[data-filter="${filterVal}"]`);
          if (chip) {
            e.preventDefault();
            chip.click();
            bnav.querySelectorAll('.m-bottom-nav__item').forEach((it) => it.classList.remove('active'));
            link.classList.add('active');
            const target = tab === 'pdf'
              ? document.getElementById('pdf-tools')
              : tab === 'image'
                ? document.getElementById('image-tools')
                : null;
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            else window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        });
      });
    }
  }

  if (!isToolPage) return;

  const mqMobile = window.matchMedia('(max-width: 767px)');
  const workspace = document.getElementById('workspace');
  const isVisible = (el) => {
    if (!el) return false;
    return window.getComputedStyle(el).display !== 'none';
  };

  // Helper: create bottom action dock once
  function ensureDock() {
    let dock = document.querySelector('.m-action-dock');
    if (!dock) {
      dock = document.createElement('div');
      dock.className = 'm-action-dock';
      dock.setAttribute('role', 'region');
      dock.setAttribute('aria-label', 'Quick tool actions');
      document.body.appendChild(dock);
    }
    return dock;
  }

  function cleanLabel(str) {
    return String(str || '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Case A: QR Code Generator (preview pinned on top + PNG / SVG bottom dock)
  if (toolSlug === 'qr-generator') {
    const pngBtn = document.getElementById('dlPngBtn');
    const svgBtn = document.getElementById('dlSvgBtn');
    if (pngBtn && svgBtn) {
      const dock = ensureDock();
      const dPng = document.createElement('button');
      dPng.type = 'button';
      dPng.className = 'btn btn--primary';
      dPng.textContent = 'Download PNG';
      dPng.addEventListener('click', () => pngBtn.click());

      const dSvg = document.createElement('button');
      dSvg.type = 'button';
      dSvg.className = 'btn btn--success';
      dSvg.textContent = 'Vector SVG';
      dSvg.addEventListener('click', () => svgBtn.click());

      dock.appendChild(dPng);
      dock.appendChild(dSvg);
      const syncQr = () => {
        document.body.classList.toggle('m-dock-active', mqMobile.matches);
      };
      mqMobile.addEventListener?.('change', syncQr);
      syncQr();
    }
    return;
  }

  // Case B: Organize PDF (Add PDF + Save Organized PDF bottom dock)
  if (toolSlug === 'pdf-organize' && workspace) {
    const addBtn = document.getElementById('addMoreBtn');
    const saveBtn = document.getElementById('saveOrgBtn');
    const orgCount = document.getElementById('orgCount');
    const orgGrid = document.getElementById('orgGrid');
    if (orgCount && orgGrid && orgGrid.parentElement) {
      orgGrid.parentElement.insertBefore(orgCount, orgGrid);
    }
    const dock = ensureDock();
    if (addBtn) {
      const dAdd = document.createElement('button');
      dAdd.type = 'button';
      dAdd.className = 'btn m-dock-secondary';
      dAdd.textContent = '+ Add PDF';
      dAdd.addEventListener('click', () => addBtn.click());
      dock.appendChild(dAdd);
    }
    if (saveBtn) {
      const dSave = document.createElement('button');
      dSave.type = 'button';
      dSave.className = 'btn btn--primary';
      dSave.addEventListener('click', () => saveBtn.click());
      dock.appendChild(dSave);
      const syncOrg = () => {
        const active = mqMobile.matches && isVisible(workspace);
        document.body.classList.toggle('m-dock-active', active);
        dSave.textContent = cleanLabel(saveBtn.textContent) || 'Save PDF';
        dSave.disabled = saveBtn.disabled;
      };
      new MutationObserver(syncOrg).observe(workspace, { attributes: true, attributeFilter: ['style', 'class'] });
      new MutationObserver(syncOrg).observe(saveBtn, { childList: true, characterData: true, subtree: true, attributes: true });
      mqMobile.addEventListener?.('change', syncOrg);
      syncOrg();
    }
    return;
  }

  // Case C: Split-workspace tools (11 standard + pdf-sign) & image-cropper
  // Keep BOTH Settings and Preview visible at all times on mobile so no setting is ever hidden!
  // The segmented bar acts as a sticky quick-jump bar with smooth scroll & active highlight.
  const split = document.querySelector('.tool-workspace--split');
  let jumpToMobileSection = null;

  if (split && split.children.length >= 2) {
    const controlsPane = split.children[0];
    const previewPane = split.children[1];
    const isSign = toolSlug === 'pdf-sign';

    const tabsBar = document.createElement('div');
    tabsBar.className = 'm-ws-tabs';
    tabsBar.setAttribute('role', 'tablist');
    tabsBar.setAttribute('aria-label', 'Jump to tool section');

    const tabA = document.createElement('button');
    tabA.type = 'button';
    tabA.className = 'm-ws-tab active';
    tabA.setAttribute('role', 'tab');
    tabA.innerHTML = `<span>${isSign ? 'Sign & Stamps' : 'Settings'}</span>`;

    const tabB = document.createElement('button');
    tabB.type = 'button';
    tabB.className = 'm-ws-tab';
    tabB.setAttribute('role', 'tab');
    tabB.innerHTML = `<span>${isSign ? 'Document' : 'Preview'}</span><span class="m-ws-dot" aria-hidden="true"></span>`;

    tabsBar.appendChild(tabA);
    tabsBar.appendChild(tabB);
    split.parentNode.insertBefore(tabsBar, split);

    // Guarantee both panes are never hidden
    controlsPane.classList.remove('m-ws-pane-hidden');
    previewPane.classList.remove('m-ws-pane-hidden');

    const setJumpHighlight = (section) => {
      tabA.classList.toggle('active', section === 'controls');
      tabB.classList.toggle('active', section === 'preview');
      const secBtn = document.querySelector('.m-action-dock .m-dock-secondary');
      if (isSign && secBtn) {
        secBtn.textContent = section === 'preview' ? 'Sign Pad' : 'Document';
      }
    };

    jumpToMobileSection = (target) => {
      const wantPreview = target === 'preview' || target === 'document';
      const el = wantPreview ? previewPane : controlsPane;
      setJumpHighlight(wantPreview ? 'preview' : 'controls');
      if (mqMobile.matches && el) {
        const y = el.getBoundingClientRect().top + window.scrollY - 108;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      }
    };

    tabA.addEventListener('click', () => jumpToMobileSection('controls'));
    tabB.addEventListener('click', () => jumpToMobileSection('preview'));

    // Light scroll-spy so the sticky jump bar highlights whichever panel is currently in view
    let ticking = false;
    const onScrollSpy = () => {
      if (!mqMobile.matches || !document.body.classList.contains('m-dock-active')) return;
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const rect = previewPane.getBoundingClientRect();
        setJumpHighlight(rect.top < window.innerHeight * 0.45 ? 'preview' : 'controls');
      });
    };
    window.addEventListener('scroll', onScrollSpy, { passive: true });

    // After placing any signature or stamp on pdf-sign, gently scroll to the Document canvas
    if (isSign) {
      ['placeDrawSigBtn', 'placeTypeSigBtn', 'addDateBtn', 'addCheckBtn', 'addCrossBtn', 'addTextBtn', 'addHighlightBtn'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', () => {
          if (mqMobile.matches) setTimeout(() => jumpToMobileSection('preview'), 80);
        });
      });
      const sigImgInput = document.getElementById('sigImgInput');
      if (sigImgInput) sigImgInput.addEventListener('change', () => {
        if (mqMobile.matches) setTimeout(() => jumpToMobileSection('preview'), 220);
      });
    }
  }

  // Sync sticky bottom action dock for tool primary + download buttons
  const primaryBtn =
    document.getElementById('processBtn') ||
    document.getElementById('compressBtn') ||
    document.getElementById('convertBtn') ||
    document.getElementById('resizeBtn') ||
    document.getElementById('cropBtn') ||
    document.getElementById('saveSignedBtn');

  const downloadWrap =
    document.getElementById('downloadArea') ||
    document.getElementById('resultArea');
  const downloadBtn = document.getElementById('downloadBtn');
  const resetBtn = document.getElementById('resetBtn');

  if (workspace && primaryBtn) {
    const dock = ensureDock();
    let dSec = null;
    if (toolSlug === 'pdf-sign') {
      dSec = document.createElement('button');
      dSec.type = 'button';
      dSec.className = 'btn m-dock-secondary';
      dSec.textContent = 'Document';
      dSec.addEventListener('click', () => {
        const onPreview = document.querySelector('.m-ws-tabs .m-ws-tab:nth-child(2)')?.classList.contains('active');
        jumpToMobileSection?.(onPreview ? 'controls' : 'preview');
      });
      dock.appendChild(dSec);
    } else if (resetBtn) {
      dSec = document.createElement('button');
      dSec.type = 'button';
      dSec.className = 'btn m-dock-secondary';
      dSec.textContent = 'Reset';
      dSec.addEventListener('click', () => resetBtn.click());
      dock.appendChild(dSec);
    }

    const dPrimary = document.createElement('button');
    dPrimary.type = 'button';
    dPrimary.className = toolSlug === 'pdf-sign' ? 'btn btn--success' : 'btn btn--primary';
    dPrimary.addEventListener('click', () => {
      primaryBtn.click();
      if (jumpToMobileSection && toolSlug !== 'pdf-sign') {
        setTimeout(() => {
          if (primaryBtn.disabled || (downloadWrap && isVisible(downloadWrap))) {
            jumpToMobileSection('preview');
          }
        }, 120);
      }
      if (toolSlug === 'image-cropper' && mqMobile.matches) {
        setTimeout(() => {
          const res = document.getElementById('resultArea');
          if (res && isVisible(res)) res.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 120);
      }
    });
    dock.appendChild(dPrimary);

    let dDownload = null;
    if (downloadBtn) {
      dDownload = document.createElement('button');
      dDownload.type = 'button';
      dDownload.className = 'btn btn--success';
      dDownload.style.display = 'none';
      dDownload.addEventListener('click', () => downloadBtn.click());
      dock.appendChild(dDownload);
    }

    const syncDock = () => {
      const wsOpen = isVisible(workspace);
      const active = mqMobile.matches && wsOpen;
      document.body.classList.toggle('m-dock-active', active);

      dPrimary.textContent = cleanLabel(primaryBtn.textContent) || 'Process';
      dPrimary.disabled = primaryBtn.disabled;

      const dlReady = Boolean(downloadWrap && isVisible(downloadWrap) && downloadBtn);
      if (dDownload) {
        dDownload.style.display = dlReady ? '' : 'none';
        dDownload.textContent = cleanLabel(downloadBtn.textContent) || 'Download';
        dDownload.className = 'btn btn--success';
      }
      // Make primary button compact when Download is also ready
      dPrimary.classList.toggle('m-dock-secondary', dlReady && toolSlug !== 'pdf-sign');

      const previewTab = document.querySelector('.m-ws-tabs .m-ws-tab:nth-child(2)');
      if (previewTab && toolSlug !== 'pdf-sign') {
        previewTab.classList.toggle('has-ready', dlReady);
      }
      if (toolSlug === 'pdf-sign' && dSec && previewTab) {
        dSec.textContent = previewTab.classList.contains('active') ? 'Sign Pad' : 'Document';
      }
    };

    new MutationObserver(syncDock).observe(workspace, { attributes: true, attributeFilter: ['style', 'class'] });
    new MutationObserver(syncDock).observe(primaryBtn, { childList: true, characterData: true, subtree: true, attributes: true });
    if (downloadWrap) {
      new MutationObserver(syncDock).observe(downloadWrap, { attributes: true, attributeFilter: ['style', 'class'] });
    }
    if (downloadBtn) {
      new MutationObserver(syncDock).observe(downloadBtn, { childList: true, characterData: true, subtree: true });
    }
    mqMobile.addEventListener?.('change', syncDock);
    syncDock();
  }
}

/* ============================================================
   INIT
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initNav();
  initSearch();
  initReveal();
  initFAQ();
  initLazyLoad();
  initAds();
  initMobileShell();
});

// Expose utilities globally for tool scripts
const ToolsApp = {
  formatBytes,
  showStatus,
  setupDragDrop,
  downloadBlob,
  downloadCanvas,
  toggleTheme,
};

window.ToolsApp = ToolsApp;
window.OmniTools = ToolsApp;
window['28tools'] = ToolsApp;
