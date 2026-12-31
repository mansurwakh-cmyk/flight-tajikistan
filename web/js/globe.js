/* globe.js — the Earth as a globe: turn it with a finger, zoom, search, see cities, airports and the route.
   The satellite picture, borders and places come from data/global (tools/world.py). */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const D = Math.PI / 180;
  const wrap = l => ((l % 360) + 540) % 360 - 180;
  /* orthographic projection around (view.lat, view.lon) with radius r pixels about (cx, cy) */
  function project(lat, lon, v) {
    const p = lat * D, l = (lon - v.lon) * D, p0 = v.lat * D;
    const cos = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l);
    return { x: v.cx + v.r * Math.cos(p) * Math.sin(l), y: v.cy - v.r * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l)), front: cos > 0 };
  }
  function unproject(x, y, v) {
    const X = (x - v.cx) / v.r, Y = (v.cy - y) / v.r, rr = X * X + Y * Y;
    if (rr > 1) return null;
    const Z = Math.sqrt(1 - rr), p0 = v.lat * D, s = Math.sin(p0), c = Math.cos(p0);
    const lat = Math.asin(Math.max(-1, Math.min(1, Z * s + Y * c))), lon = v.lon + Math.atan2(X, Z * c - Y * s) / D;
    return { lat: lat / D, lon: wrap(lon) };
  }
  F.globeMath = { project, unproject };
  if (typeof module !== 'undefined') { module.exports = F.globeMath; return; }

  let tex = null, texLoading = false;
  F.createGlobe = function (canvas, opts) {
    const geo = F.geo, ctx = canvas.getContext('2d'), view = { lat: 38.7, lon: 68.8, zoom: 1, cx: 0, cy: 0, r: 100 };
    const back = document.createElement('canvas'), bctx = back.getContext('2d');
    let sel = null, moving = false, moved = false, pinch = 0, frame = 0;
    const pointers = new Map();
    const api = { view };
    function loadTexture() {
      if (tex || texLoading) return; texLoading = true;
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); tex = { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data }; api.draw(); };
      img.onerror = () => { texLoading = false; };
      img.src = 'data/global/globe.jpg';
    }
    /* the satellite picture wrapped on the sphere, at half resolution while the finger moves it */
    function paintSphere(w, h) {
      const k = moving ? 0.35 : 0.75, W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
      back.width = W; back.height = H;
      const img = bctx.createImageData(W, H), d = img.data, v = { lat: view.lat, lon: view.lon, cx: view.cx * k, cy: view.cy * k, r: view.r * k };
      const s = Math.sin(v.lat * D), c = Math.cos(v.lat * D);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const X = (x + 0.5 - v.cx) / v.r, Y = (v.cy - y - 0.5) / v.r, rr = X * X + Y * Y; if (rr > 1) continue;
        const Z = Math.sqrt(1 - rr), lat = Math.asin(Z * s + Y * c), lon = v.lon * D + Math.atan2(X, Z * c - Y * s);
        const o = (y * W + x) * 4, shade = 0.55 + 0.55 * Z;
        let r = 25, g = 60, b = 100;
        if (tex) { const tx = ((Math.floor((lon / D + 180) / 360 * tex.w) % tex.w) + tex.w) % tex.w, ty = Math.min(tex.h - 1, Math.max(0, Math.floor((90 - lat / D) / 180 * tex.h))), q = (ty * tex.w + tx) * 4; r = tex.d[q]; g = tex.d[q + 1]; b = tex.d[q + 2]; }
        d[o] = r * shade * 1.15; d[o + 1] = g * shade * 1.15; d[o + 2] = b * shade * 1.15; d[o + 3] = 255;
      }
      bctx.putImageData(img, 0, 0);
      ctx.drawImage(back, 0, 0, w, h);
    }
    function line(pts, color, width, dash) {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.beginPath();
      let pen = false;
      for (const p of pts) { const q = project(p[0], p[1], view); if (!q.front) { pen = false; continue; } pen ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); pen = true; }
      ctx.stroke(); ctx.setLineDash([]);
    }
    const circle = (lat, lon, rad, fill) => { const q = project(lat, lon, view); if (!q.front) return null; ctx.fillStyle = fill; ctx.beginPath(); ctx.arc(q.x, q.y, rad, 0, 7); ctx.fill(); return q; };
    api.draw = function () {
      const w = canvas.clientWidth, h = canvas.clientHeight; if (!w) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      view.cx = w / 2; view.cy = h / 2; view.r = Math.min(w, h) * 0.46 * view.zoom;
      ctx.fillStyle = '#05080f'; ctx.fillRect(0, 0, w, h);
      loadTexture(); paintSphere(w, h);
      const E = F.earth, z = view.zoom, lang = F.lang;
      const taken = [];
      const label = (text, x, y, color, font) => {
        ctx.font = font; const tw = ctx.measureText(text).width, box = [x - tw / 2, y - 10, x + tw / 2, y + 3];
        if (taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) return;
        taken.push(box); ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y);
      };
      if (E && E.loaded) {
        if (!moving || z > 2) for (const ring of E.borders) line(ring, 'rgba(255,255,255,0.35)', 0.7);
        if (!moving) {
          for (const cc in E.countries) { const c = E.countries[cc], q = project(c[2], c[3], view); if (q.front) label(c[lang === 'en' ? 0 : 1], q.x, q.y, '#ffe9a8', 'bold 11px system-ui'); }
          if (z > 1.6) for (const c of E.cities) { if (c.pop < 6e6 / (z * z) && !(c.capital && z > 3)) continue; const q = circle(c.lat, c.lon, 2, '#fff'); if (q) label(c[lang === 'en' ? 'en' : 'ru'], q.x, q.y - 5, '#fff', '10px system-ui'); }
          if (z > 4) for (const a of E.airports) { if (a.size < (z > 16 ? 0 : z > 8 ? 1 : 2)) continue; const q = circle(a.lat, a.lon, 2.5, '#7fe3ff'); if (q && z > 9) label(a.iata !== '—' ? a.iata : a.icao, q.x, q.y + 12, '#7fe3ff', '10px system-ui'); }
        }
      }
      for (const r of opts.routes()) {
        const pts = []; for (let i = 0; i <= 90; i++) { const p = geo.along(r.a.lat, r.a.lon, r.b.lat, r.b.lon, i / 90); pts.push([p.lat, p.lon]); }
        line(pts, '#ffd34d', 2.2, r.done ? [] : [6, 4]);
        for (const e of [r.a, r.b]) { const q = circle(e.lat, e.lon, 4.5, '#ffd34d'); if (q) label(e.iata && e.iata !== '—' ? e.iata : e.id, q.x, q.y - 8, '#ffd34d', 'bold 12px system-ui'); }
      }
      for (const p of opts.traffic()) {
        const q = project(p.lat, p.lon, view); if (!q.front) continue;
        ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(p.hdg * D); ctx.fillStyle = p.me ? '#ff5d6c' : '#9fe870';
        ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      if (sel) { const q = project(sel.lat, sel.lon, view); if (q.front) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q.x, q.y, 9, 0, 7); ctx.stroke(); } }
    };
    const redraw = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; api.draw(); }); };
    api.focus = (lat, lon, zoom) => { view.lat = Math.max(-85, Math.min(85, lat)); view.lon = wrap(lon); if (zoom) view.zoom = zoom; redraw(); };
    api.zoom = f => { view.zoom = Math.max(0.8, Math.min(60, view.zoom * f)); redraw(); };
    api.select = o => { sel = o; redraw(); };
    api.fit = (a, b) => { const m = geo.along(a.lat, a.lon, b.lat, b.lon, 0.5), km = geo.haversine(a.lat, a.lon, b.lat, b.lon) / 1000; api.focus(m.lat, m.lon, Math.max(1, Math.min(14, 6000 / Math.max(400, km)))); };
    /* what was tapped: an airport, else a city, else just the coordinates */
    function pick(x, y) {
      const p = unproject(x, y, view), E = F.earth; if (!p) return;
      const near = 14 / view.r / D * 111; // km under a fingertip
      let hit = { kind: 'point', o: p };
      if (E && E.loaded) {
        const ap = E.airportsNear(p.lat, p.lon, Math.max(3, near)).sort((m, n) => (n.a.size || 0) - (m.a.size || 0))[0];
        const city = E.citiesNear(p.lat, p.lon, Math.max(3, near))[0];
        if (ap) hit = { kind: 'airport', o: ap.a }; else if (city) hit = { kind: 'city', o: city.c };
      }
      api.select(hit.o); opts.onSelect(hit);
    }
    canvas.addEventListener('pointerdown', e => { pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } moved = pointers.size > 1; pinch = 0; });
    canvas.addEventListener('pointermove', e => {
      const p = pointers.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (Math.hypot(p.x - p.x0, p.y - p.y0) > 8) moved = true;
      if (pointers.size === 1 && moved) { moving = true; const k = 1 / view.r / D; api.focus(view.lat + dy * k, view.lon - dx * k / Math.max(0.3, Math.cos(view.lat * D))); }
      if (pointers.size === 2) { const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) { moving = true; api.zoom(d / pinch); } pinch = d; }
    });
    const up = e => {
      const p = pointers.get(e.pointerId); pointers.delete(e.pointerId); pinch = 0;
      if (p && !moved && e.type === 'pointerup') { const r = canvas.getBoundingClientRect(); pick(e.clientX - r.left, e.clientY - r.top); }
      if (!pointers.size && moving) { moving = false; redraw(); }
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', e => { e.preventDefault(); api.zoom(e.deltaY < 0 ? 1.2 : 0.83); }, { passive: false });
    return api;
  };
})(typeof window !== 'undefined' ? window : globalThis);
