/* map.js — interactive 2D world map (pan, pinch zoom, search, airports, routes, traffic). */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo, D = geo.D2R;
  let relief = null;
  const RB = { lon0: 66.2, lon1: 75.6, lat0: 36.2, lat1: 41.4 };

  function makeRelief() {
    if (relief) return relief;
    geo.build();
    const w = 720, h = 500, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), img = g.createImageData(w, h), H = new Float32Array(w * h);
    const dLat = (RB.lat1 - RB.lat0) / h, dLon = (RB.lon1 - RB.lon0) / w;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = geo.height(RB.lat1 - y * dLat, RB.lon0 + x * dLon);
    const stops = [[200, [112, 142, 84]], [600, [138, 158, 92]], [1200, [168, 156, 100]], [2200, [150, 122, 88]], [3200, [132, 108, 92]], [4200, [164, 154, 152]], [5200, [236, 240, 246]]];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x, v = H[k];
      let i = 0; while (i < stops.length - 2 && v > stops[i + 1][0]) i++;
      const t = Math.max(0, Math.min(1, (v - stops[i][0]) / (stops[i + 1][0] - stops[i][0])));
      const shade = Math.max(0.55, Math.min(1.35, 1 + ((v - H[y > 0 ? k - w : k]) + (v - H[x > 0 ? k - 1 : k])) / 900));
      for (let j = 0; j < 3; j++) img.data[k * 4 + j] = (stops[i][1][j] + (stops[i + 1][1][j] - stops[i][1][j]) * t) * shade;
      const edge = Math.min(x, w - 1 - x, y, h - 1 - y); img.data[k * 4 + 3] = Math.min(255, edge * 7);
    }
    g.putImageData(img, 0, 0);
    return (relief = c);
  }

  const seas = [
    [[47,47],[46.5,52.5],[44.5,50.5],[41,53],[37,54],[37,50],[39,49],[42,48],[45,47]],
    [[46.5,30],[45,36.5],[44,38],[41.5,41.5],[41,31],[43,28],[45.5,29]],
    [[36.5,28],[36,36],[32,34.5],[31,27],[33,22],[37,23],[40,26]],
    [[30,48],[29,50.5],[26.5,50],[24.5,52],[26,56],[27,56.5],[28,51],[30,49]],
    [[46.5,59],[45,61],[43.8,59.5],[45.5,58.5]]
  ];
  const countries = [['ТОҶИКИСТОН',38.9,71],['UZBEKISTAN',41.8,63.5],['KYRGYZSTAN',41.5,75],['KAZAKHSTAN',48,67],['AFGHANISTAN',34,66],['RUSSIA',57,50],['TURKEY',39,34],['UAE',23.8,54],['QATAR',25.2,49.3],['CHINA',39,83],['IRAN',33,54],['TURKMENISTAN',39.3,59],['PAKISTAN',30,70],['INDIA',26,78]];

  F.createMap = function (canvas, opts) {
    const ctx = canvas.getContext('2d');
    const view = { lat: 38.7, lon: 71, ppd: 75 };
    let sel = null, pointers = new Map(), moved = false, pinch = 0;
    const api = { view, addMode: false };
    const W = () => canvas.clientWidth, H = () => canvas.clientHeight;
    const merc = lat => Math.log(Math.tan(Math.PI / 4 + lat * D / 2)) / D;
    const imerc = y => (2 * Math.atan(Math.exp(y * D)) - Math.PI / 2) / D;
    const X = lon => W() / 2 + (lon - view.lon) * view.ppd;
    const Y = lat => H() / 2 - (merc(lat) - merc(view.lat)) * view.ppd;
    const inv = (x, y) => ({ lon: view.lon + (x - W() / 2) / view.ppd, lat: imerc(merc(view.lat) - (y - H() / 2) / view.ppd) });

    function path(pts) { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(X(p[1]), Y(p[0])) : ctx.moveTo(X(p[1]), Y(p[0]))); }
    function greatCircle(a, b) {
      const out = [], φ1 = a.lat * D, λ1 = a.lon * D, φ2 = b.lat * D, λ2 = b.lon * D, d = geo.haversine(a.lat, a.lon, b.lat, b.lon) / 6371000;
      if (d < 1e-5) return [[a.lat, a.lon], [b.lat, b.lon]];
      for (let i = 0; i <= 60; i++) { const f = i / 60, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
        const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2), y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2), z = A * Math.sin(φ1) + B * Math.sin(φ2);
        out.push([Math.atan2(z, Math.hypot(x, y)) / D, Math.atan2(y, x) / D]); }
      return out;
    }

    api.draw = function () {
      const dpr = Math.min(2, window.devicePixelRatio || 1), w = W(), h = H(); if (!w) return;
      if (canvas.width !== (w * dpr | 0) || canvas.height !== (h * dpr | 0)) { canvas.width = w * dpr; canvas.height = h * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#2b3a34'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#17395c'; for (const s of seas) { path(s); ctx.closePath(); ctx.fill(); }
      ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1;
      const gs = view.ppd > 60 ? 1 : view.ppd > 15 ? 5 : 10;
      for (let lon = 0; lon <= 120; lon += gs) { path([[10, lon], [70, lon]]); ctx.stroke(); }
      for (let lat = 10; lat <= 70; lat += gs) { path([[lat, 0], [lat, 120]]); ctx.stroke(); }
      const r = makeRelief(), rx = X(RB.lon0), ry = Y(RB.lat1); ctx.drawImage(r, rx, ry, X(RB.lon1) - rx, Y(RB.lat0) - ry);
      /* Tajikistan highlighted */
      path(geo.border); ctx.closePath(); ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 4.5; ctx.stroke(); ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = 'rgba(255,211,77,0.07)'; ctx.fill();
      const real = geo.real.loaded;
      if (real) surveyedLayers(w, h);
      const v = real ? { rivers: [], roads: [] } : F.terrain.vectors();
      ctx.strokeStyle = '#5fc3e8'; for (const rv of v.rivers) { ctx.lineWidth = view.ppd > 300 ? 3 : 1.3; path(rv.pts); ctx.stroke(); }
      ctx.lineCap = 'round'; for (const l of geo.lakes) { ctx.strokeStyle = '#2fa8d8'; ctx.lineWidth = Math.max(3, l.w * 2 / 111000 * view.ppd * 1.25); path(l.pts); ctx.stroke(); }
      if (view.ppd > 110) { ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.2; for (const rd of v.roads) { path(rd.pts); ctx.stroke(); } }
      ctx.textAlign = 'center';
      if (view.ppd < 130) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = 'bold 11px system-ui'; for (const c of countries) ctx.fillText(c[0], X(c[2]), Y(c[1])); }
      /* routes */
      for (const rt of opts.routes()) { if (!rt.a || !rt.b) continue; path(greatCircle(rt.a, rt.b)); ctx.setLineDash(rt.saved ? [3, 5] : [10, 6]); ctx.strokeStyle = rt.saved ? '#7dffb0' : '#ff7ad9'; ctx.lineWidth = rt.saved ? 1.5 : 3; ctx.stroke(); ctx.setLineDash([]); }
      /* lake and mountain names */
      ctx.font = '11px system-ui';
      if (view.ppd > 90) { ctx.fillStyle = '#bfeaff'; for (const l of geo.lakes) ctx.fillText(l.name, X(l.pts[l.pts.length >> 1][1]), Y(l.pts[l.pts.length >> 1][0]) - 9); }
      if (view.ppd > 70) { ctx.fillStyle = '#fff'; for (const p of geo.peaks) { ctx.fillText('▲', X(p.lon), Y(p.lat)); if (view.ppd > 140) ctx.fillText(p.name + ' ' + p.elev, X(p.lon), Y(p.lat) + 13); } }
      /* cities */
      const used = [];
      const label = (text, x, y, color, font) => { ctx.font = font; const tw = ctx.measureText(text).width, box = [x - tw / 2, y - 10, x + tw / 2, y + 3];
        if (used.some(u => !(box[2] < u[0] || box[0] > u[2] || box[3] < u[1] || box[1] > u[3]))) return; used.push(box);
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y); };
      const order = [...geo.places].sort((a, b) => (b.id === 'norak' || b.id === 'vakhsh' ? 9 : b.size) - (a.id === 'norak' || a.id === 'vakhsh' ? 9 : a.size));
      for (const p of real ? [] : order) {
        if (view.ppd < 40 && p.size < 5) continue;
        if (view.ppd < 90 && p.size < 3) continue;
        const x = X(p.lon), y = Y(p.lat); if (x < -40 || y < -20 || x > w + 40 || y > h + 20) continue;
        const key = p.id === 'norak' || p.id === 'vakhsh';
        ctx.fillStyle = key ? '#ff9b4a' : '#fff'; ctx.beginPath(); ctx.arc(x, y, key ? 4.5 : 1.5 + p.size * 0.5, 0, 7); ctx.fill();
        label(p.name[F.lang], x, y - 7, key ? '#ffc48a' : '#fff', `${key || p.size > 3 ? 'bold ' : ''}12px system-ui`);
      }
      if (real) settlements(w, h, label);
      /* airports */
      for (const a of geo.airports) {
        if (a.type !== 'intl' && view.ppd < 45) continue;
        const x = X(a.lon), y = Y(a.lat); if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
        ctx.save(); ctx.translate(x, y + (a.type === 'intl' ? 0 : 9)); ctx.rotate(a.hdg * D);
        ctx.fillStyle = a.type === 'fiction' ? '#ff8a4a' : a.type === 'field' ? '#9ad0ff' : '#ffe066'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
        ctx.strokeRect(-2.5, -8, 5, 16); ctx.fillRect(-2.5, -8, 5, 16); ctx.restore();
        if (view.ppd > 130 || a.type === 'intl') label(a.type === 'fiction' ? a.name[F.lang] : (a.iata !== '—' ? a.iata : a.name[F.lang]), x, y + 30, '#ffe9a3', 'bold 11px system-ui');
      }
      /* traffic */
      for (const t of opts.traffic()) {
        ctx.save(); ctx.translate(X(t.lon), Y(t.lat)); ctx.rotate(t.hdg * D); ctx.fillStyle = t.me ? '#ff3d6e' : '#5dff9a'; ctx.strokeStyle = '#000';
        ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
        if (t.name) label(t.name, X(t.lon), Y(t.lat) - 15, '#5dff9a', '11px system-ui');
      }
      if (sel) { ctx.strokeStyle = '#ff3d6e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(sel.lon), Y(sel.lat), 13, 0, 7); ctx.stroke(); }
      if (real) { ctx.font = '9px system-ui'; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillText(F.worlddata.ATTRIBUTION, w - 6, h - 5); ctx.textAlign = 'center'; } // the map data licence asks for this
    };

    /* what is on screen, in degrees */
    const bounds = (w, h) => { const a = inv(0, h), b = inv(w, 0); return [a.lat, b.lat, a.lon, b.lon]; };
    const seen = (box, b) => !(box[1] < b[0] || box[0] > b[1] || box[3] < b[2] || box[2] > b[3]);
    function surveyedLayers(w, h) {
      const rw = geo.real, b = bounds(w, h), z = view.ppd;
      const wide = z < 250, find = kind => wide ? rw[kind] : rw.index[kind].find(b[0], b[1], b[2], b[3]);
      const trace = pts => { for (let i = 0; i < pts.length; i++) { const x = X(pts[i][1]), y = Y(pts[i][0]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } };
      if (z > 700) for (const x of find('land')) { if (!seen(x.box, b)) continue; ctx.beginPath(); trace(x.pts); ctx.closePath(); ctx.fillStyle = ['rgba(190,170,150,0.75)', 'rgba(130,125,135,0.7)', 'rgba(140,175,80,0.5)', 'rgba(40,100,45,0.7)', 'rgba(100,160,70,0.6)', 'rgba(240,248,255,0.8)'][x.k]; ctx.fill(); }
      ctx.fillStyle = '#2fa8d8';
      for (const x of find('water')) { if (!seen(x.box, b) || (x.box[3] - x.box[2]) * z < 1) continue; ctx.beginPath(); for (const r of x.rings) { trace(r); ctx.closePath(); } ctx.fill(); }
      ctx.strokeStyle = '#5fc3e8'; ctx.lineJoin = ctx.lineCap = 'round';
      ctx.lineWidth = z > 700 ? 2.5 : 1; ctx.beginPath();
      for (const r of find('rivers')) if (seen(r.box, b) && (z > 220 || r.w >= 40) && (z > 90 || r.n)) trace(r.pts);
      ctx.stroke();
      const top = z < 90 ? 0 : z < 220 ? 1 : z < 550 ? 2 : 3;
      for (let c = top; c >= 0; c--) {
        ctx.strokeStyle = ['#ffcf5c', '#ffe9b0', '#ffffff', 'rgba(255,255,255,0.65)'][c]; ctx.lineWidth = [2.2, 1.7, 1.2, 0.9][c] * (z > 1200 ? 1.6 : 1); ctx.beginPath();
        for (const r of find('roads')) if (r.c === c && seen(r.box, b)) trace(r.pts);
        ctx.stroke();
      }
      /* administrative borders and their names */
      const areas = (list, color, width, dash, names, font) => {
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
        for (const a of list) if (seen(a.box, b)) for (const r of a.rings) { trace(r); ctx.closePath(); }
        ctx.stroke(); ctx.setLineDash([]);
        if (names) { ctx.font = font; ctx.textAlign = 'center'; ctx.fillStyle = color; for (const a of list) if (seen(a.box, b)) ctx.fillText(a.n[F.lang === 'tj' ? 0 : F.lang === 'ru' ? 1 : 2], X(a.c[1]), Y(a.c[0])); }
      };
      if (z > 45) areas(rw.regions, 'rgba(255,170,90,0.9)', 1.6, [7, 4], z < 160, 'bold 13px system-ui');
      if (z > 160) areas(rw.districts, 'rgba(225,190,255,0.75)', 1, [3, 3], z < 900, 'italic 11px system-ui');
    }
    function settlements(w, h, label) {
      const rw = geo.real, b = bounds(w, h), z = view.ppd;
      const kinds = z < 60 ? 0 : z < 200 ? 1 : z < 650 ? 2 : 3;
      const list = z < 200 ? rw.places : [...rw.index.places.find(b[0], b[1], b[2], b[3])].sort((p, q) => p.kind - q.kind || q.pop - p.pop);
      for (const p of list) {
        if (p.kind > kinds) continue;
        const x = X(p.lon), y = Y(p.lat); if (x < -40 || y < -20 || x > w + 40 || y > h + 20) continue;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, [4, 3, 2, 1.5][p.kind], 0, 7); ctx.fill();
        label(p.name[F.lang], x, y - 7, '#fff', `${p.kind === 0 ? 'bold 13px' : p.kind === 1 ? 'bold 12px' : '11px'} system-ui`);
      }
    }

    api.focus = function (lat, lon, ppd) { view.lat = lat; view.lon = lon; if (ppd) view.ppd = ppd; api.draw(); };
    api.select = function (item) { sel = item; api.draw(); };
    api.fit = function (a, b) {
      const dx = Math.abs(a.lon - b.lon) || 0.5, dy = Math.abs(merc(a.lat) - merc(b.lat)) || 0.5;
      view.lon = (a.lon + b.lon) / 2; view.lat = imerc((merc(a.lat) + merc(b.lat)) / 2);
      view.ppd = Math.max(8, Math.min(600, Math.min(W() * 0.6 / dx, H() * 0.55 / dy))); api.draw();
    };
    api.zoom = function (f) { view.ppd = Math.max(6, Math.min(2500, view.ppd * f)); api.draw(); };
    api.search = function (q) {
      q = q.trim().toLowerCase(); if (q.length < 2) return [];
      const norm = s => s.toLowerCase().replace(/ӣ/g, 'и').replace(/ӯ/g, 'у').replace(/қ/g, 'к').replace(/ғ/g, 'г').replace(/ҳ/g, 'х').replace(/ҷ/g, 'ч');
      if (geo.real.loaded) return surveyedSearch(norm, norm(q));
      const nq = norm(q), all = [...geo.places.map(p => ({ kind: 'place', o: p, names: [...Object.values(p.name), p.id === 'norak' ? 'Nurek' : ''] })), ...geo.airports.map(a => ({ kind: 'airport', o: a, names: [...Object.values(a.name), a.iata, a.icao, a.id] })),
        ...geo.lakes.map(l => ({ kind: 'lake', o: { lat: l.pts[0][0], lon: l.pts[0][1], name: { tj: l.name, ru: l.name, en: l.name } }, names: [l.name, l.id, l.id === 'norak' ? 'Norak Nurek reservoir Нурекское' : ''] }))];
      return all.filter(e => e.names.some(n => norm(String(n)).includes(nq))).slice(0, 6);
    };

    /* every surveyed settlement, district, region, lake and airport, in any of the three languages */
    function surveyedSearch(norm, nq) {
      const rw = geo.real, hits = [];
      const add = (kind, o, names, rank) => { let best = 9; for (const n of names) { const s = norm(String(n)), at = s.indexOf(nq); if (at >= 0) best = Math.min(best, s === nq ? 0 : at === 0 ? 1 : 2); } if (best < 9) hits.push({ kind, o, score: best * 10 + rank }); };
      for (const a of geo.airports) add('airport', a, [...Object.values(a.name), a.iata, a.icao, a.id], 0);
      const area = (a, label) => ({ lat: a.c[0], lon: a.c[1], area: true, name: { tj: a.n[0] + label.tj, ru: a.n[1] + label.ru, en: a.n[2] + label.en } });
      for (const a of rw.regions) add('place', area(a, { tj: '', ru: '', en: '' }), a.n, 1);
      for (const a of rw.districts) add('place', area(a, { tj: ' (ноҳия)', ru: ' (район)', en: ' (district)' }), a.n, 2);
      for (const p of rw.places) add('place', p, Object.values(p.name), 3 + p.kind);
      for (const w of rw.water) if (w.n) add('lake', { lat: (w.box[0] + w.box[1]) / 2, lon: (w.box[2] + w.box[3]) / 2, name: { tj: w.n[0], ru: w.n[1], en: w.n[2] } }, w.n, 5);
      return hits.sort((a, b) => a.score - b.score).slice(0, 12);
    }

    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); moved = pointers.size > 1; pinch = 0; });
    canvas.addEventListener('pointermove', e => {
      const p = pointers.get(e.pointerId); if (!p) return;
      const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      if (pointers.size === 1 && moved) { view.lon -= dx / view.ppd; view.lat = Math.max(15, Math.min(65, imerc(merc(view.lat) + dy / view.ppd))); p.x = e.offsetX; p.y = e.offsetY; }
      else if (pointers.size === 2) { p.x = e.offsetX; p.y = e.offsetY; const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) api.zoom(d / pinch); pinch = d; }
      api.draw();
    });
    const up = e => {
      if (!pointers.delete(e.pointerId)) return; pinch = 0;
      if (moved || pointers.size || e.type === 'pointercancel') return;
      const x = e.offsetX, y = e.offsetY;
      if (api.addMode) { api.addMode = false; opts.onAdd(inv(x, y)); return; }
      let best = null, bd = 28;
      for (const a of geo.airports) { const d = Math.hypot(X(a.lon) - x, Y(a.lat) + (a.type === 'intl' ? 0 : 9) - y); if (d < bd) { bd = d; best = { kind: 'airport', o: a }; } }
      if (!geo.real.loaded) for (const p of geo.places) { const d = Math.hypot(X(p.lon) - x, Y(p.lat) - y); if (d < bd) { bd = d; best = { kind: 'place', o: p }; } }
      if (geo.real.loaded) {
        const q = inv(x, y);
        if (!best) { const near = geo.settlementNear(q.lat, q.lon, 30); if (near && Math.hypot(X(near.place.lon) - x, Y(near.place.lat) - y) < 24) best = { kind: 'place', o: near.place }; }
        if (!best) best = { kind: 'point', o: { lat: q.lat, lon: q.lon, name: { tj: 'Нуқтаи харита', ru: 'Точка на карте', en: 'Map point' } } }; // any spot can be inspected
      }
      sel = best ? best.o : null; opts.onSelect(best); api.draw();
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', e => { e.preventDefault(); api.zoom(e.deltaY < 0 ? 1.2 : 0.83); }, { passive: false });
    return api;
  };
})();
