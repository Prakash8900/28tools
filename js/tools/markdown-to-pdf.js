(function () {
  const input = document.getElementById('mdInput');
  const preview = document.getElementById('mdPreview');
  const themeSel = document.getElementById('mdTheme');
  const sizeSel = document.getElementById('mdPageSize');
  const titleInput = document.getElementById('mdTitle');

  const themes = {
    modern: { bg: '#ffffff', fg: '#0f172a', muted: '#475569', accent: '#4f46e5', font: "'Inter', system-ui, sans-serif", border: '#e2e8f0' },
    classic: { bg: '#fffdf9', fg: '#1c1917', muted: '#57534e', accent: '#7c2d12', font: "Georgia, 'Times New Roman', serif", border: '#d6d3d1' },
    dark: { bg: '#0f172a', fg: '#f1f5f9', muted: '#94a3b8', accent: '#38bdf8', font: "'Inter', system-ui, sans-serif", border: '#334155' },
  };

  let markedRef = null;

  function sanitizeHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script,iframe,object,embed,link').forEach((el) => el.remove());
    doc.querySelectorAll('*').forEach((el) => {
      Array.from(el.attributes).forEach((attr) => {
        if (attr.name.toLowerCase().startsWith('on')) el.removeAttribute(attr.name);
        if (attr.name.toLowerCase() === 'href' && attr.value.trim().toLowerCase().startsWith('javascript:')) {
          el.removeAttribute(attr.name);
        }
      });
    });
    return doc.body.innerHTML;
  }

  function themeCss(t) {
    return `
      background:${t.bg};color:${t.fg};font-family:${t.font};line-height:1.65;
      h1,h2,h3{margin:1.1em 0 .45em;line-height:1.25;}
      h1{font-size:2rem;border-bottom:2px solid ${t.accent};padding-bottom:6px;}
      h2{font-size:1.45rem;color:${t.accent};}
      p{margin:0 0 .85em;}
      ul,ol{margin:0 0 .9em 1.4em;list-style:disc;}
      table{width:100%;border-collapse:collapse;margin:1em 0;}
      th,td{border:1px solid ${t.border};padding:8px 10px;text-align:left;}
      th{background:${t.accent}18;}
      blockquote{border-left:4px solid ${t.accent};padding:8px 14px;color:${t.muted};margin:1em 0;background:${t.accent}0c;}
      code{background:${t.accent}18;padding:2px 5px;border-radius:4px;font-family:monospace;}
      pre{background:${t.accent}12;padding:12px;border-radius:8px;overflow:auto;}
    `;
  }

  async function render() {
    if (!markedRef) markedRef = await ProCore.loadMarked();
    const rawHtml = markedRef.parse(input.value || '');
    const safeHtml = sanitizeHtml(rawHtml);
    const t = themes[themeSel.value] || themes.modern;
    preview.style.background = t.bg;
    preview.style.color = t.fg;
    preview.style.fontFamily = t.font;
    preview.innerHTML = `<style>#mdPreviewScope{${themeCss(t)}}</style><div id="mdPreviewScope">${safeHtml}</div>`;
  }

  function buildFullHtml() {
    const t = themes[themeSel.value] || themes.modern;
    const rawHtml = markedRef ? markedRef.parse(input.value || '') : '';
    const safeHtml = sanitizeHtml(rawHtml);
    const pageSize = sizeSel.value === 'letter' ? 'letter' : 'A4';
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${ProCore.escapeHtml(titleInput.value || 'Document')}</title><style>@page{size:${pageSize};margin:18mm;}body{margin:0;padding:24px;max-width:820px;margin-inline:auto;${themeCss(t)}}</style></head><body>${safeHtml}</body></html>`;
  }

  input.addEventListener('input', render);
  themeSel.addEventListener('change', render);

  document.getElementById('dlHtmlBtn').addEventListener('click', () => {
    const name = ProCore.stripExt(titleInput.value || 'document');
    ProCore.downloadBlob(new Blob([buildFullHtml()], { type: 'text/html' }), `${name}.html`);
  });

  document.getElementById('printPdfBtn').addEventListener('click', () => {
    // Render into hidden iframe so printing works cleanly without window.open popups
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(frame);
    frame.contentDocument.open();
    frame.contentDocument.write(buildFullHtml());
    frame.contentDocument.close();
    frame.onload = () => {
      frame.contentWindow.focus();
      frame.contentWindow.print();
      setTimeout(() => frame.remove(), 2000);
    };
  });

  render();
})();
