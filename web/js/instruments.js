/* instruments.js — flight deck displays drawn on a 2D canvas. Used by the 3D cockpit and the 2D panel.
   c = { s, spec, cfg, dest, dist, fuelPct, fd, warn, lights, doors, taxi, windDir, windKt } */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const D = Math.PI / 180, kt = v => v * 1.94384, ft = v => v * 3.28084;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const pad3 = v => String((Math.round(v) % 360 + 360) % 360).padStart(3, '0');
  const MONO = 'ui-monospace,Menlo,monospace';

  function begin(g, W, H) { g.save(); g.setTransform(g.canvas.width / W, 0, 0, g.canvas.height / H, 0, 0); g.fillStyle = '#05070a'; g.fillRect(0, 0, W, H); g.lineCap = 'round'; g.textBaseline = 'middle'; }
  function text(g, str, x, y, size, color, align) { g.font = 'bold ' + size + 'px ' + MONO; g.fillStyle = color || '#fff'; g.textAlign = align || 'center'; g.fillText(str, x, y); }
  function line(g, x1, y1, x2, y2, color, w) { g.strokeStyle = color; g.lineWidth = w || 1; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }

  /* ---------- primary flight display ---------- */
  function pfd(g, c) {
    const s = c.s, W = 400, H = 400, cx = 196, cy = 196, ias = kt(s.ias), alt = ft(s.alt), vsf = ft(s.vs) * 60;
    begin(g, W, H);
    /* attitude */
    g.save(); g.beginPath(); g.rect(86, 58, 220, 270); g.clip(); g.translate(cx, cy); g.rotate(-s.phi);
    const PX = 5.4, off = s.theta / D * PX;
    g.fillStyle = '#1c74c9'; g.fillRect(-500, -700 + off, 1000, 700); g.fillStyle = '#8a5526'; g.fillRect(-500, off, 1000, 700);
    line(g, -400, off, 400, off, '#fff', 2.5);
    for (let p = -40; p <= 40; p += 2.5) {
      if (!p) continue; const y = off - p * PX, w = p % 10 === 0 ? 46 : p % 5 === 0 ? 24 : 12;
      line(g, -w, y, w, y, '#fff', 1.6); if (p % 10 === 0) { text(g, Math.abs(p), -w - 16, y, 13); text(g, Math.abs(p), w + 16, y, 13); }
    }
    g.restore();
    /* bank scale */
    g.save(); g.translate(cx, cy);
    for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { g.save(); g.rotate(a * D); line(g, 0, -122, 0, a % 30 ? -114 : -108, '#fff', 2); g.restore(); }
    g.rotate(-s.phi); g.fillStyle = Math.abs(s.phi) > 35 * D ? '#ffb020' : '#fff'; g.beginPath(); g.moveTo(0, -107); g.lineTo(-8, -94); g.lineTo(8, -94); g.fill();
    g.fillRect(-9 + clamp(s.beta / D * 3, -22, 22), -91, 18, 4); // slip/skid
    g.restore();
    /* flight director */
    if (c.fd && !s.onGround) {
      const by = cy - clamp((c.fd.pitch - s.theta) / D, -12, 12) * PX, bx = cx + clamp((c.fd.bank - s.phi) / D * 2.2, -55, 55);
      line(g, cx - 62, by, cx + 62, by, '#ff4ad8', 3); line(g, bx, cy - 62, bx, cy + 62, '#ff4ad8', 3);
    }
    g.strokeStyle = '#000'; g.lineWidth = 9; wings(); g.strokeStyle = '#ffd34d'; g.lineWidth = 5; wings();
    function wings() { g.beginPath(); g.moveTo(cx - 82, cy); g.lineTo(cx - 34, cy); g.lineTo(cx - 34, cy + 12); g.moveTo(cx + 82, cy); g.lineTo(cx + 34, cy); g.lineTo(cx + 34, cy + 12); g.moveTo(cx - 3, cy); g.lineTo(cx + 3, cy); g.stroke(); }
    /* radio altitude */
    const ra = ft(s.agl);
    if (ra < 2500 && !s.onGround) text(g, String(Math.round(ra / (ra > 100 ? 10 : 1)) * (ra > 100 ? 10 : 1)), cx, 312, 20, ra < 200 ? '#ffb020' : '#fff');

    /* speed tape */
    const P = F.physics, sp = c.spec;
    g.save(); g.beginPath(); g.rect(6, 58, 72, 270); g.clip(); g.fillStyle = '#2a3340'; g.fillRect(6, 58, 72, 270);
    const sy = v => cy - (v - ias) * 2.7;
    for (let v = Math.max(0, Math.floor(ias / 10) * 10 - 60); v <= ias + 70; v += 10) { line(g, 64, sy(v), 76, sy(v), '#fff', 2); if (v % 20 === 0) text(g, v, 36, sy(v), 15, '#dfe7f3'); }
    const stall = kt(P.vStall(s)), lim = kt(sp.vmo), vfe = s.flaps ? kt(sp.vfe[s.flaps]) : lim;
    const top = Math.min(lim, vfe, !sp.fixedGear && s.gearPos > 0.05 ? kt(sp.vle) : lim);
    g.fillStyle = '#e8303a'; g.fillRect(72, sy(stall), 6, 400);
    for (let y = sy(top) - 14; y > 40; y -= 14) g.fillRect(72, y, 6, 8);
    const bug = (v, label, col) => { const y = sy(v); if (y < 60 || y > 326) return; line(g, 60, y, 76, y, col, 3); text(g, label, 52, y, 11, col); };
    if (s.onGround || s.airTime < 60) bug(kt(P.vRotate(s)), 'VR', '#45e08a'); else bug(kt(P.vRef(s)), 'REF', '#45e08a');
    if (s.ap.spd) { const y = clamp(sy(kt(s.ap.spd)), 62, 322); g.fillStyle = '#ff4ad8'; g.beginPath(); g.moveTo(78, y - 7); g.lineTo(66, y); g.lineTo(78, y + 7); g.fill(); }
    g.restore();
    box(6, cy - 17, 62, 34); text(g, Math.round(ias), 37, cy, 22, s.stall ? '#ff5d6c' : '#fff');
    text(g, Math.round(kt(s.ap.spd)), 42, 46, 16, '#ff4ad8');
    text(g, s.mach > 0.45 ? '.' + String(Math.round(s.mach * 1000)).padStart(3, '0') : 'GS ' + Math.round(kt(s.gs)), 42, 342, 14, '#fff');
    /* altitude tape */
    g.save(); g.beginPath(); g.rect(312, 58, 62, 270); g.clip(); g.fillStyle = '#2a3340'; g.fillRect(312, 58, 62, 270);
    const ay = v => cy - (v - alt) * 0.27;
    for (let v = Math.floor(alt / 100) * 100 - 600; v <= alt + 600; v += 100) { line(g, 312, ay(v), 320, ay(v), '#fff', 2); if (v % 200 === 0) text(g, v, 347, ay(v), 13, '#dfe7f3'); }
    const gy = ay(ft(s.ground)); g.fillStyle = 'rgba(190,130,50,0.8)'; g.fillRect(312, gy, 62, 400);
    { const y = clamp(ay(ft(s.ap.alt)), 62, 322); g.strokeStyle = '#ff4ad8'; g.lineWidth = 3; g.strokeRect(312, y - 9, 10, 18); }
    g.restore();
    box(310, cy - 17, 66, 34); text(g, Math.round(alt / 10) * 10, 343, cy, 19);
    text(g, Math.round(ft(s.ap.alt) / 10) * 10, 340, 46, 16, '#ff4ad8');
    /* vertical speed */
    g.fillStyle = '#1b222c'; g.fillRect(378, 90, 20, 212);
    const vy = v => cy - Math.sign(v) * Math.min(100, Math.abs(v) <= 2000 ? Math.abs(v) / 2000 * 70 : 70 + (Math.abs(v) - 2000) / 4000 * 30);
    for (const v of [-6000, -2000, -1000, 0, 1000, 2000, 6000]) { line(g, 378, vy(v), 383, vy(v), '#fff', 1); if (v) text(g, Math.abs(v / 1000), 391, vy(v), 10); }
    line(g, 398, cy, 380, vy(vsf), '#fff', 3);
    if (Math.abs(vsf) > 300) text(g, Math.round(vsf / 100) * 100, 368, vsf > 0 ? 80 : 312, 12);
    /* localizer and glide slope on approach */
    if (c.ils) {
      for (const k of [-2, -1, 1, 2]) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx + k * 30, 334, 3, 0, 7); g.stroke(); g.beginPath(); g.arc(298, cy + k * 30, 3, 0, 7); g.stroke(); }
      diamond(cx + clamp(c.ils.loc, -1, 1) * 60, 334); if (c.ils.gs != null) diamond(298, cy + clamp(c.ils.gs, -1, 1) * 60);
    }
    function diamond(x, y) { g.fillStyle = '#ff4ad8'; g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 6, y); g.lineTo(x, y + 7); g.lineTo(x - 6, y); g.fill(); }
    function box(x, y, w, h) { g.fillStyle = '#000'; g.fillRect(x, y, w, h); g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(x, y, w, h); }
    /* heading rose */
    g.save(); g.beginPath(); g.rect(86, 344, 220, 56); g.clip(); g.translate(cx, 470); g.fillStyle = '#222a35'; g.beginPath(); g.arc(0, 0, 118, 0, 7); g.fill();
    const hdg = s.psi / D;
    for (let a = 0; a < 360; a += 5) { g.save(); g.rotate((a - hdg) * D); line(g, 0, -118, 0, a % 10 ? -111 : -106, '#fff', 1.5); if (a % 30 === 0) text(g, a / 10, 0, -95, 14); g.restore(); }
    g.save(); g.rotate((s.ap.hdg - hdg) * D); g.fillStyle = '#ff4ad8'; g.fillRect(-7, -119, 14, 6); g.restore();
    g.restore();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx, 352); g.lineTo(cx - 6, 342); g.lineTo(cx + 6, 342); g.fill();
    text(g, pad3(hdg) + '°', 104, 388, 14, '#45e08a');
    /* mode annunciator */
    g.fillStyle = '#10151d'; g.fillRect(84, 4, 228, 48);
    line(g, 160, 6, 160, 30, '#667', 1); line(g, 236, 6, 236, 30, '#667', 1);
    text(g, s.ap.on ? 'SPD' : 'MAN', 122, 18, 15, '#45e08a'); text(g, s.ap.on ? s.ap.lat : '—', 198, 18, 15, '#45e08a');
    text(g, s.ap.on ? (s.ap.lat === 'APPR' ? 'G/S' : 'ALT') : '—', 274, 18, 15, '#45e08a');
    text(g, s.ap.on ? 'A/P' : 'FD', 198, 42, 17, s.ap.on ? '#45e08a' : '#fff');
    if (c.warn && c.warn.length) { g.fillStyle = '#a40d18'; g.fillRect(126, 236, 140, 26); text(g, c.warn[0].toUpperCase(), cx, 249, 16, '#fff'); }
    g.restore();
  }

  /* ---------- navigation display ---------- */
  function nd(g, c) {
    const s = c.s, W = 400, H = 400, cx = 200, cy = 296, geo = F.geo;
    begin(g, W, H);
    const range = c.taxi ? 1500 : c.dist > 150000 ? 160000 : c.dist > 40000 ? 60000 : 20000, k = 236 / range, cos = Math.cos(s.lat * D);
    const pt = (lat, lon) => [(lon - s.lon) * geo.MLON * cos * k, -(lat - s.lat) * geo.MLAT * k];
    g.save(); g.translate(cx, cy); g.rotate(-s.psi);
    /* terrain warning colours */
    if (!c.taxi && s.agl < 1500 && !s.onGround) {
      const step = range / 12;
      for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) {
        if (i * i + j * j > 144) continue;
        const h = geo.height(s.lat + j * step / geo.MLAT, s.lon + i * step / (geo.MLON * cos)), rel = h - s.alt;
        if (rel < -300) continue;
        g.fillStyle = rel > 30 ? 'rgba(220,50,50,0.55)' : rel > -150 ? 'rgba(235,170,30,0.45)' : 'rgba(80,160,60,0.35)';
        g.fillRect((i - 0.5) * step * k, -(j + 0.5) * step * k, step * k + 0.6, step * k + 0.6);
      }
    }
    const poly = (pts, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => { const q = pt(p[0], p[1]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); };
    const vec = F.terrain && F.terrain.vectors();
    if (vec && !c.taxi) for (const r of vec.rivers) poly(r.pts, '#2f6f8f', 2);
    for (const a of geo.airports) {
      const q = pt(a.lat, a.lon); if (Math.hypot(q[0], q[1]) > 330 + a.len * k) continue;
      const e = geo.offset(a.lat, a.lon, a.hdg, a.len / 2), w = geo.offset(a.lat, a.lon, a.hdg + 180, a.len / 2);
      poly([[w.lat, w.lon], [e.lat, e.lon]], a === c.dest ? '#ff7ad9' : '#c9d4e0', c.taxi ? Math.max(3, a.width * k) : 3);
      g.save(); g.translate(q[0], q[1]); g.rotate(s.psi); text(g, a.id, 10, -10, 12, a === c.dest ? '#ff7ad9' : '#7fd8ff', 'left'); g.restore();
    }
    if (c.route) poly(c.route, '#45e08a', 3);
    if (c.dest && !c.taxi) poly([[s.lat, s.lon], [c.dest.lat, c.dest.lon]], '#ff7ad9', 2.5);
    g.strokeStyle = '#8a93a0'; g.lineWidth = 1.5; for (const r of [118, 236]) { g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke(); }
    for (let a = 0; a < 360; a += 10) { g.save(); g.rotate(a * D); line(g, 0, -236, 0, a % 30 ? -229 : -222, '#fff', 1.5); if (a % 30 === 0) text(g, a / 10, 0, -210, 14); g.restore(); }
    g.save(); g.rotate(s.ap.hdg * D); g.setLineDash([6, 8]); line(g, 0, 0, 0, -236, '#ff4ad8', 1.5); g.setLineDash([]); g.restore();
    g.restore();
    g.fillStyle = '#ffd34d'; g.beginPath(); g.moveTo(cx, cy - 14); g.lineTo(cx + 9, cy + 9); g.lineTo(cx - 9, cy + 9); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(0, 0, W, 40); g.fillRect(0, 372, W, 28);
    text(g, 'GS ' + Math.round(kt(s.gs)), 10, 14, 15, '#fff', 'left'); text(g, 'TAS ' + Math.round(kt(s.tas)), 10, 31, 13, '#fff', 'left');
    text(g, 'HDG ' + pad3(s.psi / D), 200, 18, 17, '#45e08a');
    text(g, (c.dest ? c.dest.id + ' ' + (c.dist / 1000).toFixed(1) + ' km' : ''), 390, 14, 15, '#ff7ad9', 'right');
    text(g, c.eta != null ? 'ETA ' + c.eta + ' min' : '', 390, 31, 13, '#fff', 'right');
    text(g, pad3(c.windDir) + '° / ' + Math.round(c.windKt) + ' kt', 10, 386, 13, '#fff', 'left');
    const rel = (c.windDir + 180) * D - s.psi; g.save(); g.translate(150, 386); g.rotate(rel); line(g, 0, 9, 0, -9, '#fff', 2); line(g, 0, -9, -5, -2, '#fff', 2); line(g, 0, -9, 5, -2, '#fff', 2); g.restore();
    text(g, 'RNG ' + (range / 1000) + ' km', 390, 386, 13, '#8fa6c6', 'right');
    g.restore();
  }

  /* ---------- engine display ---------- */
  function fuelFlow(s, spec) { // kg per hour for all engines, matching the physics fuel burn
    if (s.engState === 'off') return 0;
    return spec.tsfc * spec.thrust * (s.engine * Math.pow(Math.exp(-Math.max(0, s.alt) / 8500), 0.7) + 0.03) * 3600;
  }
  function eicas(g, c) {
    const s = c.s, sp = c.spec, n = sp.engines, W = 400, H = 400;
    begin(g, W, H);
    const r = n === 4 ? 40 : 66, lit = s.engState !== 'off';
    const n1 = s.engine <= 0.05 ? s.engine / 0.05 * 21 : 21 + (s.engine - 0.05) / 0.95 * 79;
    const dial = (x, y, rad, frac, label, val, hot) => {
      g.strokeStyle = '#39424f'; g.lineWidth = 7; g.beginPath(); g.arc(x, y, rad, 0, 1.5 * Math.PI); g.stroke();
      g.strokeStyle = frac > hot ? '#ffb020' : '#dfe7f3'; g.beginPath(); g.arc(x, y, rad, 0, Math.max(0.01, 1.5 * Math.PI * clamp(frac, 0, 1.05))); g.stroke();
      const a = 1.5 * Math.PI * clamp(frac, 0, 1.05); line(g, x, y, x + Math.cos(a) * rad, y + Math.sin(a) * rad, '#45e08a', 3);
      text(g, val, x + rad * 0.55, y - rad * 0.4, rad > 50 ? 20 : 14); text(g, label, x, y + rad + 14, 12, '#8fa6c6');
    };
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * W / n;
      dial(x, 84, r, n1 / 104, 'N1', n1.toFixed(1), 0.93);
      dial(x, 222, r * 0.8, s.n2 / 1.04, 'N2', (s.n2 * 100).toFixed(1), 0.95);
    }
    const state = s.engState === 'starting' ? 'START' : s.engState === 'running' ? 'RUN' : 'OFF';
    text(g, 'ENG ' + state, 200, 140, 15, s.engState === 'running' ? '#45e08a' : '#ffb020');
    text(g, 'FF  ' + Math.round(fuelFlow(s, sp)) + ' kg/h', 16, 310, 16, '#fff', 'left');
    text(g, 'FUEL ' + Math.round(s.fuel) + ' kg', 16, 338, 16, c.fuelPct < 8 ? '#ff5d6c' : '#fff', 'left');
    g.fillStyle = '#333c48'; g.fillRect(16, 354, 170, 12); g.fillStyle = c.fuelPct < 8 ? '#ff5d6c' : '#38d6ff'; g.fillRect(16, 354, 170 * clamp(s.fuel / sp.fuelMax, 0, 1), 12);
    text(g, 'GW ' + (F.physics.mass(s) / 1000).toFixed(1) + ' t', 16, 384, 15, '#fff', 'left');
    text(g, 'THR ' + Math.round(s.throttle * 100) + '%', 384, 310, 16, '#fff', 'right');
    text(g, lit ? (s.throttle > 0.92 ? 'TOGA' : s.throttle > 0.75 ? 'CLB' : s.throttle < 0.02 ? 'IDLE' : 'MAN') : '—', 384, 338, 16, '#45e08a', 'right');
    g.restore();
  }

  /* ---------- lower (systems) display ---------- */
  function systems(g, c) {
    const s = c.s; begin(g, 400, 400);
    text(g, 'GEAR', 200, 24, 16, '#8fa6c6');
    const col = s.gearPos > 0.98 ? '#2fd673' : s.gearPos < 0.02 ? '#2a3340' : '#e8303a';
    for (const [x, y] of [[200, 62], [150, 108], [250, 108]]) { g.fillStyle = col; g.beginPath(); g.moveTo(x - 20, y - 16); g.lineTo(x + 20, y - 16); g.lineTo(x, y + 18); g.fill(); }
    text(g, s.gearPos > 0.98 ? 'DOWN' : s.gearPos < 0.02 ? 'UP' : 'TRANSIT', 200, 146, 18, s.gearPos > 0.98 ? '#45e08a' : s.gearPos < 0.02 ? '#fff' : '#ffb020');
    const row = (y, label, value, on) => { text(g, label, 24, y, 16, '#8fa6c6', 'left'); text(g, value, 376, y, 16, on ? '#ffb020' : '#fff', 'right'); line(g, 20, y + 15, 380, y + 15, '#222b36', 1); };
    row(182, 'FLAPS', Math.round(s.flapPos) + '° / ' + F.physics.FLAPS[s.flaps].deg + '°', s.flaps > 0);
    row(214, 'SPEEDBRAKE', s.spoiler >= 1 ? 'FULL' : s.spoiler > 0 ? 'HALF' : s.spoilerArm ? 'ARMED' : 'RET', s.spoiler > 0 || s.spoilerArm);
    row(246, 'PARK BRAKE', s.parking ? 'SET' : 'OFF', s.parking);
    row(278, 'WHEEL BRAKE', s.brake || s.brakeAxis > 0 ? 'ON' : 'OFF', s.brake || s.brakeAxis > 0);
    row(310, 'DOORS', c.doors ? 'OPEN' : 'CLOSED', c.doors);
    const L = c.lights || {}; row(342, 'LIGHTS', ['beacon', 'nav', 'strobe', 'landing', 'taxi'].filter(k => L[k]).map(k => k.slice(0, 3).toUpperCase()).join(' ') || 'OFF', false);
    row(374, 'G / AOA', s.gload.toFixed(2) + ' / ' + (s.aoa / D).toFixed(1) + '°', Math.abs(s.gload - 1) > 0.5);
    g.restore();
  }

  /* ---------- analogue standby instruments ---------- */
  function standby(g, c) {
    const s = c.s; begin(g, 600, 200);
    const face = x => { g.fillStyle = '#0d1014'; g.beginPath(); g.arc(x, 100, 92, 0, 7); g.fill(); g.strokeStyle = '#59616d'; g.lineWidth = 5; g.stroke(); };
    const needle = (x, a, len, col, w) => line(g, x, 100, x + Math.sin(a) * len, 100 - Math.cos(a) * len, col, w);
    const marks = (x, count, label) => { for (let i = 0; i < count; i++) { const a = i / count * Math.PI * 2; line(g, x + Math.sin(a) * 82, 100 - Math.cos(a) * 82, x + Math.sin(a) * 72, 100 - Math.cos(a) * 72, '#fff', 2); text(g, label(i), x + Math.sin(a) * 58, 100 - Math.cos(a) * 58, 14); } };
    /* airspeed: 0..400 kt */
    face(100); marks(100, 10, i => i * 40); text(g, 'KT', 100, 130, 14, '#8fa6c6'); needle(100, clamp(kt(s.ias), 0, 400) / 400 * Math.PI * 2, 76, '#fff', 4);
    /* attitude */
    face(300); g.save(); g.beginPath(); g.arc(300, 100, 88, 0, 7); g.clip(); g.translate(300, 100); g.rotate(-s.phi); const off = s.theta / D * 2.6;
    g.fillStyle = '#1c74c9'; g.fillRect(-200, -300 + off, 400, 300); g.fillStyle = '#8a5526'; g.fillRect(-200, off, 400, 300); line(g, -100, off, 100, off, '#fff', 3); g.restore();
    line(g, 250, 100, 285, 100, '#ffd34d', 6); line(g, 315, 100, 350, 100, '#ffd34d', 6);
    /* altimeter: long hand per 1000 ft, short hand per 10000 ft */
    const alt = ft(s.alt); face(500); marks(500, 10, i => i); text(g, String(Math.round(alt / 10) * 10).padStart(5, '0'), 500, 132, 17, '#45e08a');
    needle(500, alt / 10000 * Math.PI * 2, 46, '#ffd34d', 7); needle(500, (alt % 1000) / 1000 * Math.PI * 2, 78, '#fff', 3);
    g.restore();
  }

  /* ---------- touch panels: each returns the hit regions [x, y, w, h, action] in canvas units ---------- */
  function button(g, regions, x, y, w, h, label, action, on, color) {
    g.fillStyle = on ? (color || '#1b8fb8') : '#2b323c'; g.fillRect(x, y, w, h);
    g.strokeStyle = on ? '#bff0ff' : '#6b7480'; g.lineWidth = 2; g.strokeRect(x, y, w, h);
    text(g, label, x + w / 2, y + h / 2 + 1, Math.min(18, h * 0.42), '#fff');
    regions.push([x, y, w, h, action]);
  }
  function mcp(g, c) {
    const s = c.s, ap = s.ap, R = [];
    begin(g, 1024, 128); g.fillStyle = '#3a3f47'; g.fillRect(0, 0, 1024, 128);
    const win = (x, label, value, key) => {
      text(g, label, x + 85, 15, 15, '#cfd8e6');
      g.fillStyle = '#07090c'; g.fillRect(x + 36, 28, 98, 40); text(g, value, x + 85, 49, 26, '#ffc24a');
      button(g, R, x + 36, 78, 46, 44, '−', 'ap:' + key + '-'); button(g, R, x + 88, 78, 46, 44, '+', 'ap:' + key + '+');
    };
    win(0, 'IAS', Math.round(kt(ap.spd)), 'spd'); win(160, 'HDG', pad3(ap.hdg), 'hdg'); win(320, 'ALT', Math.round(ft(ap.alt) / 10) * 10, 'alt');
    button(g, R, 500, 22, 110, 46, 'A/P', 'act:ap', ap.on, '#1f9a55');
    button(g, R, 620, 22, 110, 46, 'HDG', 'ap:hdgm', ap.on && ap.lat === 'HDG');
    button(g, R, 740, 22, 110, 46, 'NAV', 'ap:nav', ap.on && ap.lat === 'NAV');
    button(g, R, 860, 22, 110, 46, 'APP', 'ap:appr', ap.on && ap.lat === 'APPR');
    const warn = c.warn || [], caution = warn.length > 0, severe = warn.some(w => ['stall', 'pullup', 'windshear', 'overspeed'].includes(w));
    g.fillStyle = severe ? '#e02430' : '#3a1013'; g.fillRect(500, 82, 230, 38); text(g, 'MASTER WARNING', 615, 102, 17, severe ? '#fff' : '#8a5055');
    g.fillStyle = caution && !severe ? '#e0a018' : '#3a2b0c'; g.fillRect(740, 82, 230, 38); text(g, 'MASTER CAUTION', 855, 102, 17, caution && !severe ? '#000' : '#8a7040');
    g.restore(); return R;
  }
  function radio(g, c) {
    const R = [];
    begin(g, 512, 256); g.fillStyle = '#4a4f57'; g.fillRect(0, 0, 512, 256);
    const com = 118.1 + ((c.dest ? c.dest.id.charCodeAt(0) : 68) % 18);
    text(g, 'COM 1', 90, 24, 18, '#cfd8e6'); g.fillStyle = '#07090c'; g.fillRect(14, 40, 152, 44); text(g, com.toFixed(3), 90, 63, 26, '#ffc24a');
    text(g, 'SQUAWK', 270, 24, 18, '#cfd8e6'); g.fillStyle = '#07090c'; g.fillRect(206, 40, 128, 44); text(g, c.emergency ? '7700' : '2000', 270, 63, 26, c.emergency ? '#ff5d6c' : '#ffc24a');
    button(g, R, 356, 34, 140, 56, 'ATC', 'act:atc');
    text(g, 'FMS  ' + (c.cfg ? c.cfg.from.id : '') + ' → ' + (c.dest ? c.dest.id : ''), 256, 122, 20, '#45e08a');
    text(g, c.dest ? (c.dist / 1000).toFixed(0) + ' km' + (c.eta != null ? '  ·  ETA ' + c.eta + ' min' : '') : '', 256, 150, 17, '#fff');
    button(g, R, 16, 180, 150, 60, 'MAP', 'act:map'); button(g, R, 181, 180, 150, 60, 'CHIME', 'act:chime'); button(g, R, 346, 180, 150, 60, '2D PANEL', 'act:panel2d', c.panel2d);
    g.restore(); return R;
  }
  function overhead(g, c) {
    const s = c.s, L = c.lights || {}, R = [];
    begin(g, 512, 384); g.fillStyle = '#585d66'; g.fillRect(0, 0, 512, 384);
    text(g, 'EXTERIOR LIGHTS', 256, 18, 17, '#e6edf7');
    [['beacon', 'BCN'], ['nav', 'NAV'], ['strobe', 'STRB'], ['landing', 'LDG'], ['taxi', 'TAXI']].forEach(([k, label], i) => button(g, R, 10 + i * 100, 34, 92, 60, label, 'light:' + k, L[k]));
    text(g, 'ENGINES', 130, 120, 17, '#e6edf7'); text(g, 'FLIGHT DECK', 382, 120, 17, '#e6edf7');
    button(g, R, 10, 136, 240, 64, s.engState === 'off' ? 'ENG START' : s.engState === 'starting' ? 'STARTING…' : 'ENG SHUTDOWN', 'act:engines', s.engState !== 'off', '#1f9a55');
    button(g, R, 262, 136, 116, 64, 'PANEL', 'act:panelLight', (c.panelLight || 0) > 0);
    button(g, R, 386, 136, 116, 64, 'DOME', 'light:dome', L.dome);
    text(g, 'CABIN', 130, 228, 17, '#e6edf7'); text(g, 'WINDSHIELD', 382, 228, 17, '#e6edf7');
    button(g, R, 10, 246, 116, 64, 'DOORS', 'act:doors', c.doors, '#b06a10'); button(g, R, 134, 246, 116, 64, 'BELTS', 'act:belts', c.belts);
    button(g, R, 262, 246, 240, 64, 'WIPER', 'act:wiper', c.wiper);
    text(g, 'FUEL ' + Math.round(s.fuel) + ' kg', 130, 346, 18, '#ffc24a'); text(g, s.engState === 'running' ? 'ELEC · HYD  ON' : 'ELEC  BATT', 382, 346, 18, '#ffc24a');
    g.restore(); return R;
  }

  F.instruments = { pfd, nd, eicas, systems, standby, mcp, radio, overhead, fuelFlow };
  if (typeof module !== 'undefined') module.exports = F.instruments;
})(typeof window !== 'undefined' ? window : globalThis);
