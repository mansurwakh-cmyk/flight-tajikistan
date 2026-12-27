/* brand.js — the game logo, drawn in code: dark navy, gold ring, white airliner. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const NAME1 = 'FLIGHT SIMULATOR', NAME2 = 'TAJIKISTAN', VERSION = '2.00';
  const FONT = '"Avenir Next","Segoe UI",Roboto,Helvetica,Arial,sans-serif';

  /* airliner seen from above, nose pointing to -y, about 2 units long */
  function plane(g) {
    const half = [[0, -1], [0.052, -0.955], [0.09, -0.85], [0.102, -0.7], [0.102, -0.24], [0.93, 0.2], [0.945, 0.265], [0.9, 0.29], [0.42, 0.135], [0.102, 0.13], [0.096, 0.5], [0.074, 0.66], [0.37, 0.87], [0.37, 0.94], [0.052, 0.86], [0.022, 0.98], [0, 1]];
    g.beginPath(); half.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]));
    for (let i = half.length - 2; i > 0; i--) g.lineTo(-half[i][0], half[i][1]);
    g.closePath(); g.fill();
    for (const s of [-1, 1]) for (const [x, y] of [[0.33, -0.17]]) { g.beginPath(); g.ellipse(s * x, y, 0.062, 0.15, 0, 0, 7); g.fill(); }
  }

  /* square emblem; bg = false leaves the corners transparent */
  function mark(g, size, bg) {
    const s = size, c = s / 2;
    g.save(); g.clearRect(0, 0, s, s);
    if (bg !== false) {
      const gr = g.createRadialGradient(c, s * 0.3, s * 0.05, c, c, s * 0.75); gr.addColorStop(0, '#17386b'); gr.addColorStop(1, '#050c1d');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }
    const gold = g.createLinearGradient(0, 0, s, s); gold.addColorStop(0, '#fff0b8'); gold.addColorStop(0.45, '#e4ae2c'); gold.addColorStop(1, '#8f6412');
    g.strokeStyle = gold; g.lineWidth = s * 0.028; g.beginPath(); g.arc(c, c, s * 0.385, -0.35, Math.PI * 1.72); g.stroke();
    g.lineWidth = s * 0.009; g.beginPath(); g.arc(c, c, s * 0.335, 0.6, Math.PI * 1.45); g.stroke();
    /* mountain ridge inside the lower part of the ring */
    g.fillStyle = gold; g.beginPath(); const P = [[0.2, 0.69], [0.34, 0.6], [0.41, 0.645], [0.52, 0.555], [0.62, 0.64], [0.68, 0.61], [0.8, 0.69], [0.66, 0.665], [0.52, 0.605], [0.4, 0.68], [0.33, 0.645]];
    P.forEach((p, i) => i ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s)); g.closePath(); g.fill();
    /* the aircraft climbs out through the ring */
    g.save(); g.translate(c + s * 0.012, c - s * 0.035); g.rotate(Math.PI / 4); g.scale(s * 0.345, s * 0.345);
    g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = s * 0.035; g.shadowOffsetY = s * 0.018;
    g.fillStyle = '#ffffff'; plane(g); g.restore();
    g.restore();
  }

  function canvas(size, bg, css) {
    const c = document.createElement('canvas'); c.width = c.height = size; if (css) c.style.cssText = css;
    mark(c.getContext('2d'), size, bg); return c;
  }
  /* emblem + name + version, used on the main menu, loading screen and About */
  function element(cls) {
    const box = document.createElement('div'); box.className = 'brand' + (cls ? ' ' + cls : '');
    const c = canvas(192, false); box.appendChild(c);
    const t = document.createElement('div');
    for (const [tag, text] of [['small', NAME1], ['b', NAME2], ['span', (F.t ? F.t('version') : 'Version') + ' ' + VERSION]]) { const e = document.createElement(tag); e.textContent = text; t.appendChild(e); }
    box.appendChild(t); return box;
  }

  /* app icon and launch image for the native builds (rendered by tools/icons.js) */
  function icon(size) { const c = canvas(size, true); return c; }
  function splash(w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    g.fillStyle = '#050c1d'; g.fillRect(0, 0, w, h);
    const gr = g.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.min(w, h) * 0.6); gr.addColorStop(0, '#15325f'); gr.addColorStop(1, '#050c1d'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const u = Math.min(w, h), m = canvas(Math.round(u * 0.34), false); g.drawImage(m, w / 2 - m.width / 2, h / 2 - m.height * 0.82);
    g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.font = `300 ${u * 0.032}px ${FONT}`; g.fillText(NAME1.split('').join(' '), w / 2, h / 2 + u * 0.095);
    g.fillStyle = '#f0c04a'; g.font = `800 ${u * 0.062}px ${FONT}`; g.fillText(NAME2, w / 2, h / 2 + u * 0.17);
    g.fillStyle = '#8fa6c6'; g.font = `400 ${u * 0.024}px ${FONT}`; g.fillText('Version ' + VERSION, w / 2, h / 2 + u * 0.215);
    return c;
  }

  F.brand = { NAME1, NAME2, VERSION, mark, canvas, element, icon, splash };
})(typeof window !== 'undefined' ? window : globalThis);
