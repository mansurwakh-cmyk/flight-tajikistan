/* controls.js — touch flight controls, context layouts, HUD read-outs, pop-up menus and the mini map. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  /* stick response. The physics squares the deflection, so 'linear' undoes that and 'soft' adds to it. */
  function shape(v, deadZone, sens, response) {
    let a = Math.min(1, Math.abs(v));
    if (a <= deadZone) return 0;
    a = (a - deadZone) / (1 - deadZone);
    if (response === 'linear') a = Math.sqrt(a); else if (response === 'soft') a = Math.pow(a, 1.35);
    return Math.sign(v) * Math.min(1, a * sens);
  }

  /* which controls belong to which phase of the flight */
  const LAYOUT = {
    parked: ['gnd', 'thr', 'park'],
    pushback: ['gnd', 'park'],
    taxi: ['rudder', 'thr', 'brake', 'park', 'flaps'],
    takeoff: ['joy', 'rudder', 'thr', 'brake', 'flaps', 'gear', 'park'],
    flight: ['joy', 'rudder', 'thr', 'gear', 'flaps', 'spd'],
    landing: ['joy', 'rudder', 'thr', 'gear', 'flaps', 'spd', 'brake']
  };
  const visibleIn = (phase, key, contextual) => key === 'gnd' ? (phase === 'parked' || phase === 'pushback') : !contextual || (LAYOUT[phase] || LAYOUT.flight).includes(key);

  if (typeof document === 'undefined') { F.controls = { shape, LAYOUT, visibleIn }; if (typeof module !== 'undefined') module.exports = F.controls; return; }

  const $ = id => document.getElementById(id);
  const SPD = ['RET', 'ARM', '½', 'FULL'], FLP = ['UP', '5', '15', '30'];
  let hooks = null;
  const axis = { x: 0, y: 0, joyOn: false, joyEase: false, rud: 0, rudOn: false, rudEase: false };
  const keys = {};

  function press() { F.audio.init(); F.audio.click(); }
  function drag(el, onMove, onEnd) {
    let id = null;
    const end = e => { if (e.pointerId !== id) return; id = null; if (onEnd) onEnd(); };
    el.addEventListener('pointerdown', e => { id = e.pointerId; try { el.setPointerCapture(id); } catch (x) { /* synthetic pointer */ } F.audio.init(); onMove(e, true); e.preventDefault(); });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) onMove(e, false); });
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
  }

  function lever(el, labels, onSet) {
    const track = el.querySelector('.track'), handle = el.querySelector('.handle');
    const pos = i => 'calc(14px + (100% - 28px) * ' + i / (labels.length - 1) + ')';
    labels.forEach((l, i) => { const s = document.createElement('span'); s.textContent = l; s.style.top = pos(i); track.appendChild(s); });
    let cur = -1;
    drag(track, e => {
      const r = track.getBoundingClientRect(), i = Math.round(clamp((e.clientY - r.top - 14) / (r.height - 28), 0, 1) * (labels.length - 1));
      onSet(i);
    });
    return i => { if (i === cur) return; cur = i; handle.style.top = pos(i); handle.textContent = labels[i]; };
  }

  let setSpd, setFlap;
  function init(h) {
    hooks = h;
    const joy = $('joy'), knob = $('knob');
    drag(joy, e => {
      const r = joy.getBoundingClientRect(), max = Math.max(1, r.width / 2 - 16);
      let dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2; const d = Math.hypot(dx, dy); if (d > max) { dx *= max / d; dy *= max / d; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      const set = F.settings();
      axis.x = shape(dx / max, set.deadZone, set.sens, set.response);
      axis.y = (set.invert ? -1 : 1) * shape(dy / max, set.deadZone, set.sens, set.response);
      axis.joyOn = axis.joyEase = true;
      if (Math.hypot(dx, dy) > max * 0.5) hooks.override();
    }, () => { knob.style.transform = ''; axis.x = axis.y = 0; axis.joyOn = false; });

    const rud = $('rudder'), rk = $('rudKnob');
    drag(rud, e => {
      const r = rud.getBoundingClientRect(), max = Math.max(1, r.width / 2 - rk.offsetWidth / 2);
      const dx = clamp(e.clientX - r.left - r.width / 2, -max, max);
      rk.style.transform = `translateX(${dx}px)`;
      const set = F.settings(), tiller = document.body.dataset.phase === 'taxi';
      axis.rud = shape(dx / max, set.deadZone, tiller ? 1 : set.rudSens, 'real'); axis.rudOn = axis.rudEase = true;
    }, () => { rk.style.transform = ''; axis.rud = 0; axis.rudOn = false; });

    const thr = $('thr');
    drag(thr, e => { const r = thr.getBoundingClientRect(); hooks.throttle(clamp((r.bottom - e.clientY - 16) / (r.height - 32), 0, 1)); });
    for (const [id, d] of [['thrUp', 0.05], ['thrDn', -0.05]]) {
      let timer = null;
      drag($(id), (e, first) => { if (!first) return; F.audio.click(); hooks.nudge(d); clearInterval(timer); timer = setInterval(() => hooks.nudge(d), 150); }, () => clearInterval(timer));
    }

    setSpd = lever($('spdLever'), SPD, i => hooks.action('spd:' + i));
    setFlap = lever($('flapLever'), FLP, i => hooks.action('flap:' + i));

    const brake = $('bBrake');
    drag(brake, (e, first) => { if (!first) return; hooks.brake(1); brake.classList.add('on'); }, () => { hooks.brake(0); brake.classList.remove('on'); });

    document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => { press(); closePops(); hooks.action(b.dataset.act); }));
    document.querySelectorAll('[data-pop]').forEach(b => b.addEventListener('click', () => { press(); togglePop(b.dataset.pop); }));
    document.querySelectorAll('[data-ap]').forEach(b => b.addEventListener('click', () => { press(); hooks.action('ap:' + b.dataset.ap); }));

    /* keyboard, for testing on a computer */
    const apply = () => {
      axis.x = (keys.ArrowRight ? 0.8 : 0) - (keys.ArrowLeft ? 0.8 : 0); axis.y = (keys.ArrowDown ? 0.8 : 0) - (keys.ArrowUp ? 0.8 : 0); axis.joyOn = !!(axis.x || axis.y); axis.joyEase = true;
      axis.rud = (keys.e ? 1 : 0) - (keys.q ? 1 : 0); axis.rudOn = !!axis.rud; axis.rudEase = true;
    };
    window.addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' || !hooks.active()) return;
      if (e.key.startsWith('Arrow') || e.key === 'q' || e.key === 'e') { keys[e.key] = true; apply(); }
      if (e.key === 'w') hooks.nudge(0.05); if (e.key === 's') hooks.nudge(-0.05);
      if (e.key === ' ' && !e.repeat) hooks.brake(1);
      const m = { g: 'gear', f: 'flapsDn', v: 'flapsUp', b: 'park', a: 'ap', c: 'camera', p: 'pause' }[e.key]; if (m && !e.repeat) hooks.action(m);
    });
    window.addEventListener('keyup', e => { if (e.key === ' ') hooks.brake(0); if (keys[e.key]) { delete keys[e.key]; apply(); } });
  }

  /* ease the control surfaces towards the finger so inputs never jump */
  function frame(dt, s) {
    const k = Math.min(1, dt * 11);
    if (axis.joyEase) {
      s.stick.x += (axis.x - s.stick.x) * k; s.stick.y += (axis.y - s.stick.y) * k;
      if (!axis.joyOn && Math.abs(s.stick.x) < 0.02 && Math.abs(s.stick.y) < 0.02) { s.stick.x = s.stick.y = 0; axis.joyEase = false; }
    }
    if (axis.rudEase) {
      s.rudder += (axis.rud - s.rudder) * k;
      if (!axis.rudOn && Math.abs(s.rudder) < 0.02) { s.rudder = 0; axis.rudEase = false; }
    }
  }
  function release() {
    Object.assign(axis, { x: 0, y: 0, joyOn: false, joyEase: false, rud: 0, rudOn: false, rudEase: false });
    for (const k in keys) delete keys[k];
    $('knob').style.transform = ''; $('rudKnob').style.transform = ''; $('bBrake').classList.remove('on');
  }

  const toggle = (el, cls, on) => el.classList.toggle(cls, !!on);
  function throttle(v) {
    const h = $('thr').clientHeight || 136;
    $('thrFill').style.height = v * 100 + '%'; $('thrKnob').style.bottom = v * (h - 32) + 'px';
    $('thrTxt').textContent = v > 0.98 ? 'TOGA' : v < 0.01 ? 'IDLE' : Math.round(v * 100) + '%';
  }
  function lamps(el, gearPos) {
    const cls = gearPos > 0.98 ? 'g' : gearPos < 0.02 ? '' : 'r';
    el.querySelectorAll('.lamps i').forEach(i => { if (i.className !== cls) i.className = cls; });
  }

  function sync(s, st) {
    throttle(s.throttle);
    setFlap(s.flaps);
    setSpd(s.spoiler >= 1 ? 3 : s.spoiler > 0 ? 2 : s.spoilerArm ? 1 : 0);
    $('flapTxt').textContent = F.physics.FLAPS[s.flaps].deg + '°' + (Math.abs(s.flapPos - F.physics.FLAPS[s.flaps].deg) > 0.5 ? ' …' : '');
    lamps($('bGear'), s.gearPos); lamps($('iGear'), s.gearPos);
    toggle($('bGear'), 'on', s.gearDown); toggle($('bPark'), 'on', s.parking);
    toggle($('bAP'), 'on', s.ap.on); toggle($('bLights'), 'on', st.anyLight); toggle($('bRate'), 'on', st.rate > 1);
    $('bRate').textContent = '×' + st.rate;
    const el = $('engLamps'), n = s.spec.engines;
    if (el.children.length !== n) { el.textContent = ''; for (let i = 0; i < n; i++) el.appendChild(document.createElement('i')); }
    const cls = s.engState === 'running' ? 'g' : s.engState === 'starting' ? 'a' : '';
    for (const i of el.children) if (i.className !== cls) i.className = cls;
    for (const p of ['a']) { toggle($(p + 'HdgM'), 'on', s.ap.on && s.ap.lat === 'HDG'); toggle($(p + 'Nav'), 'on', s.ap.on && s.ap.lat === 'NAV'); toggle($(p + 'Appr'), 'on', s.ap.on && s.ap.lat === 'APPR'); }
  }

  function setPhase(phase, contextual, deck) {
    if (document.body.dataset.phase !== phase) document.body.dataset.phase = phase;
    $('rudLabel').textContent = phase === 'taxi' || phase === 'pushback' ? 'STEER' : 'RUDDER';
    document.querySelectorAll('.ctx').forEach(el => toggle(el, 'off', !visibleIn(phase, el.dataset.ctx, contextual)));
    toggle(document.body, 'deck', deck);
  }

  function text(id, v) { const el = $(id); if (el.textContent !== v) el.textContent = v; }
  function hud(d) { for (const id in d) text(id, d[id]); }

  /* runway alignment: loc and gs are -1..1, positive = fly right / fly down */
  function guide(g) {
    const el = $('guide'); toggle(el, 'hidden', !g); if (!g) return;
    el.querySelector('#gLoc i').style.left = (64 + clamp(g.loc, -1, 1) * 64) + 'px';
    toggle($('gGs'), 'hidden', g.gs == null);
    if (g.gs != null) el.querySelector('#gGs i').style.top = (46 + clamp(g.gs, -1, 1) * 46) + 'px';
    text('gTxt', g.text || '');
  }

  function fill(el, list) { // rebuild a button list only when it changes, so a tap is never lost
    const sig = list.map(b => [b.act, b.label, b.on, b.busy, b.disabled].join(':')).join('|');
    if (el.dataset.sig === sig) return;
    el.dataset.sig = sig; el.textContent = '';
    for (const b of list) {
      const n = document.createElement('button'); n.textContent = b.label; n.dataset.cmd = b.act; n.disabled = !!b.disabled;
      n.className = (b.on ? 'on' : '') + (b.busy ? ' busy' : '');
      n.addEventListener('click', () => { press(); if (b.close) closePops(); hooks.action(b.act); });
      el.appendChild(n);
    }
  }
  function togglePop(id) {
    const el = $(id), open = el.classList.contains('hidden');
    closePops(); if (open) { el.classList.remove('hidden'); delete el.dataset.sig; fill(el, hooks.menu(id)); }
  }
  function closePops() { for (const id of ['camPop', 'lightPop', 'sysPop']) $(id).classList.add('hidden'); }
  function refreshPops() { for (const id of ['camPop', 'lightPop', 'sysPop']) if (!$(id).classList.contains('hidden')) fill($(id), hooks.menu(id)); }
  function ground(title, list) { text('gndTitle', title); fill($('gndBtns'), list); }

  /* ---------- mini map (heading up) ---------- */
  function miniMap(d) {
    const c = $('mini'), g = c.getContext('2d'), W = c.width, s = d.s, geo = F.geo, D = Math.PI / 180;
    g.fillStyle = '#0b1b16'; g.fillRect(0, 0, W, W);
    const onGround = s.onGround && s.gs < 40;
    const range = onGround ? 700 : s.agl < 900 ? 8000 : 30000, k = W / 2 / range, cos = Math.cos(s.lat * D);
    const pt = (lat, lon) => [(lon - s.lon) * geo.MLON * cos * k, -(lat - s.lat) * geo.MLAT * k];
    g.save(); g.translate(W / 2, W * 0.62); g.rotate(-s.psi);
    const poly = (pts, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => { const q = pt(p[0], p[1]); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.stroke(); };
    const vec = F.terrain && F.terrain.vectors();
    if (vec && !onGround) {
      for (const r of vec.roads) poly(r.pts, 'rgba(200,190,170,0.45)', 1);
      for (const r of vec.rivers) poly(r.pts, '#3f8fb0', 2.5);
      for (const l of geo.lakes) poly(l.pts, '#2c7fa0', Math.max(3, l.w * 2 * k));
    }
    for (const a of geo.airports) {
      const q = pt(a.lat, a.lon); if (Math.hypot(q[0], q[1]) > W + a.len * k) continue;
      const end = h => { const p = geo.offset(a.lat, a.lon, a.hdg + h, a.len / 2); return [p.lat, p.lon]; };
      if (onGround && a.type !== 'fiction') {
        const at = (x, z) => { const p = F.ops.toGeo(a, x, z); return [p.lat, p.lon]; };
        const lay = F.ops.layout(a), w = lay.front - 156, big = lay.full;
        poly([at(156 + w / 2, lay.zMin), at(156 + w / 2, lay.zMax)], '#4a5560', w * k);
        poly([at(142, -a.len * 0.4), at(142, a.len * 0.4)], '#8c8f95', Math.max(2, 23 * k));
        for (const z of [-0.4, 0, 0.4]) poly([at(0, z * a.len), at(142, z * a.len)], '#8c8f95', Math.max(2, 23 * k));
        poly([at(lay.front + 20, big ? -270 : -25), at(lay.front + 20, big ? 270 : 25)], '#d8d8d4', 40 * k);
        if (big) poly([at(lay.front + 20, 330), at(lay.front + 20, 610)], '#d8d8d4', 40 * k);
      }
      poly([end(180), end(0)], a === d.dest ? '#ff7ad9' : '#e6edf7', Math.max(3, a.width * k));
    }
    if (d.route && onGround) { g.setLineDash([7, 6]); poly(d.route, '#45e08a', 3); g.setLineDash([]); }
    if (d.dest && !onGround) poly([[s.lat, s.lon], [d.dest.lat, d.dest.lon]], '#ff7ad9', 2);
    for (const p of d.traffic || []) { const q = pt(p.lat, p.lon); g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(q[0], q[1], 5, 0, 7); g.fill(); }
    g.restore();
    g.fillStyle = '#ffd34d'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2, W * 0.62 - 13); g.lineTo(W / 2 + 9, W * 0.62 + 9); g.lineTo(W / 2, W * 0.62 + 4); g.lineTo(W / 2 - 9, W * 0.62 + 9); g.closePath(); g.stroke(); g.fill();
    g.font = 'bold 17px ui-monospace,monospace'; g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(range >= 1000 ? range / 1000 + ' km' : range + ' m', 8, W - 10);
    g.save(); g.translate(W - 20, 22); g.rotate(-s.psi); g.fillStyle = '#ff5d6c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', 0, -5); g.restore();
  }

  F.controls = { shape, LAYOUT, visibleIn, init, frame, release, sync, throttle, setPhase, hud, guide, ground, refreshPops, closePops, miniMap };
})(typeof window !== 'undefined' ? window : globalThis);
