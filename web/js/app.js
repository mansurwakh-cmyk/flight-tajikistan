/* app.js — save data, menus, route planner, hangar, airline business, career, multiplayer lobby, results. */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo, P = F.physics;
  const $ = id => document.getElementById(id);
  const t = k => F.t(k), L = o => F.L(o);
  const money = v => (v < 0 ? '−$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US');
  const KEY = 'fst-save-v1';

  const fresh = () => ({
    v: 1, money: 12000000, xp: 0, owned: ['dhc6'], rented: [], selected: 'dhc6', airline: 'mansur', rep: 50,
    mansur: { name: 'Mansur Air', c1: '#0f7a5a', c2: '#e8b93c', code: 'MA', shape: 'mountain', price: 100, pilots: 1, crew: 2, routes: [], terminals: {} },
    missions: [], ach: [], history: [], flights: 0, lz: [], friends: [],
    settings: { lang: 'tj', quality: 'medium', sound: true, weather: 'clear', hour: 11, season: 'winter', invert: false,
      sens: 1, rudSens: 1, deadZone: 0.05, response: 'real', voice: true, start: 'runway', panel2d: false, hudMap: true, hudData: true, hudExtra: true, hudGuide: true, hudCtx: true },
    mp: { name: '', room: 'tj', url: '' }, plan: { from: 'DYU', to: 'KQT', mode: 'free' }
  });
  let save = fresh(), stored = true;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw && raw.v === 1) { const f = fresh(); save = Object.assign(f, raw); for (const k of ['mansur', 'settings', 'mp', 'plan']) save[k] = Object.assign(fresh()[k], raw[k]); }
  } catch (e) { stored = false; }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { stored = false; } };
  F.settings = () => save.settings;

  let world, terrain, map, screen = 'home', mapFlight = false, hangarModel = null, spin = 0, lastFlight = null;
  const level = () => 1 + Math.floor(Math.sqrt(save.xp / 150));
  const airlines = () => { const a = F.airlines.map(x => Object.assign({}, x)); Object.assign(a[0], { name: save.mansur.name, c1: save.mansur.c1, c2: save.mansur.c2, code: save.mansur.code, shape: save.mansur.shape }); F.airlines[0] = a[0]; return a; };
  const curAirline = () => airlines().find(a => a.id === save.airline) || airlines()[0];
  const airport = id => geo.airports.find(a => a.id === id) || geo.airports[0];
  let toastT = 0;
  function toast(text) { const el = $('toast'); el.textContent = text; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600); }

  /* tiny DOM builder; strings always become text nodes */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const k in attrs || {}) { const v = attrs[k]; if (k === 'on') el.onclick = v; else if (k === 'change') el.onchange = v; else if (k === 'class') el.className = v; else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v); }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c);
    return el;
  }
  const btn = (label, fn, cls, disabled) => h('button', { class: cls || '', disabled: !!disabled, on: () => { F.audio.init(); F.audio.click(); fn(); } }, label);
  const select = (value, options, fn) => { const s = h('select', { change: () => fn(s.value) }, options.map(o => h('option', { value: o[0] }, o[1]))); s.value = value; return s; };
  const field = (label, control) => h('div', {}, h('label', {}, label), control);
  const WEATHERS = ['clear', 'cloudy', 'rain', 'snow', 'fog', 'storm', 'auto'];
  const startOptions = () => [['runway', t('atRunway')], ['gate', t('atGate')]];
  const header = (title, right) => h('header', {}, h('div', { class: 'row' }, btn('‹ ' + t('back'), () => show('home')), h('h2', {}, title)), right || h('div', { class: 'stats' }, t('money') + ': ', h('b', {}, money(save.money))));

  function show(name, arg) {
    screen = name;
    const root = $('screen'); root.textContent = ''; root.className = name === 'home' ? 'home' : 'dim';
    if (name !== 'aircraft') dropHangar();
    $('mapWrap').classList.add('hidden');
    if (name === 'none') return;
    const view = SCREENS[name](arg); root.append(...[].concat(view)); root.scrollTop = 0;
  }
  const rerender = () => { const y = $('screen').scrollTop; show(screen); $('screen').scrollTop = y; };

  /* ---------- route maths ---------- */
  function plan() {
    const a = airport(save.plan.from), b = airport(save.plan.to), spec = F.getAircraft(save.selected);
    const km = geo.haversine(a.lat, a.lon, b.lat, b.lon) / 1000;
    const hours = km / (spec.cruise * 3.6) + (spec.prop ? 0.15 : 0.25);
    const short = Math.min(a.len, b.len) < spec.minRwy;
    const range = P && F.flight.fuelFor(spec, km) * 1.1 > spec.fuelMax;
    return { a, b, spec, km, hours, short, range, ok: !short && !range };
  }
  const hm = hrs => Math.floor(hrs) + ':' + String(Math.round((hrs % 1) * 60) % 60).padStart(2, '0');
  const baseFare = km => 30 + km * 0.11;
  const demand = (spec, km, toId) => Math.max(0.15, Math.min(1, 1.25 - save.mansur.price / 200 + (save.rep - 50) / 200 + (save.mansur.terminals[toId] || 0) * 0.05));

  /* ---------- screens ---------- */
  const SCREENS = {
    home() {
      const items = [['✈︎', 'fly', () => show('fly')], ['🌍', 'map', () => openMap(false)], ['🛩', 'aircraft', () => show('aircraft')], ['🏢', 'airlines', () => show('airlines')], ['🎖', 'career', () => show('career')], ['👥', 'multi', () => show('multi')], ['🛬', 'airports', () => show('airports')], ['⚙︎', 'settings', () => show('settings')]];
      return [h('h1', {}, 'FLIGHT SIMULATOR ', h('em', {}, 'TAJIKISTAN')),
        h('div', { class: 'menu' }, items.map(([i, k, fn]) => btn([h('span', {}, i), t(k)], fn, k === 'fly' ? 'gold' : ''))),
        h('div', { class: 'stats' }, t('money') + ': ', h('b', {}, money(save.money)), ' · ' + t('level') + ' ' + level() + ' · ' + F.getAircraft(save.selected).name + (stored ? '' : ' · ⚠︎ no storage'))];
    },
    fly() {
      const p = plan(), sel = save.plan;
      const aps = geo.airports.map(a => [a.id, (a.type === 'fiction' ? '◇ ' : '') + a.name[F.lang] + (a.iata !== '—' && a.type !== 'fiction' ? ' (' + a.iata + ')' : '')]);
      const usable = save.owned.includes(save.selected) || save.rented.includes(save.selected);
      const set = fn => v => { fn(v); persist(); rerender(); };
      return [header(t('fly')),
        h('div', { class: 'form' },
          field(t('from'), select(sel.from, aps, set(v => sel.from = v))), field(t('to'), select(sel.to, aps, set(v => sel.to = v))),
          field(t('airline'), select(save.airline, airlines().map(a => [a.id, a.name]), set(v => save.airline = v))),
          field(t('plane'), select(save.selected, F.aircraft.map(a => [a.id, a.name + (save.owned.includes(a.id) ? ' ★' : '')]), set(v => save.selected = v))),
          field(t('mode'), select(sel.mode, [['free', t('free')], ['biz', t('biz')]], set(v => sel.mode = v))),
          field(t('weather'), select(save.settings.weather, WEATHERS.map(w => [w, t(w)]), set(v => { save.settings.weather = v; apply('weather'); }))),
          field(t('startAt'), select(save.settings.start, startOptions(), set(v => save.settings.start = v)))),
        h('div', { class: 'card', style: 'margin-top:8px' },
          h('div', { class: 'row' }, h('span', {}, t('dist') + ': '), h('b', { class: 'big' }, Math.round(p.km) + ' km'), h('span', {}, ' · ' + t('time') + ': '), h('b', { class: 'big' }, hm(p.hours))),
          p.a.type === 'fiction' || p.b.type === 'fiction' ? h('p', {}, h('span', { class: 'tag fiction' }, t('fiction')), ' ' + (p.a.type === 'fiction' ? p.a : p.b).name[F.lang]) : null,
          p.short ? h('p', { style: 'color:var(--bad)' }, t('short') + ' (' + Math.min(p.a.len, p.b.len) + ' m < ' + p.spec.minRwy + ' m)') : null,
          p.range ? h('p', { style: 'color:var(--bad)' }, t('range')) : null,
          sel.mode === 'biz' && !usable ? h('div', { class: 'row' }, btn(t('rent') + ' ' + money(p.spec.price * 0.0009), () => rent(p.spec)), btn(t('buy'), () => show('aircraft'))) : null),
        h('div', { class: 'row', style: 'margin-top:8px' },
          btn(t('showMap'), () => { openMap(false); map.fit(p.a, p.b); }),
          sel.mode === 'biz' ? btn(t('board'), () => show('boarding', { from: p.a.id, to: p.b.id, ac: p.spec.id }), 'gold', !p.ok || !usable)
            : [btn(t('start'), () => launch({ from: p.a, to: p.b, ac: p.spec.id, pax: Math.round(p.spec.seats * 0.6), payload: p.spec.seats * 60, start: save.settings.start, gateN: save.flights }), 'gold', !p.ok),
              btn(t('startAir'), () => launch({ from: p.a, to: p.b, ac: p.spec.id, airborne: true, pax: 0, payload: 0 }), '', p.range)])];
    },
    boarding(o) {
      o = o || lastFlight; lastFlight = o;
      const spec = F.getAircraft(o.ac), a = airport(o.from), b = airport(o.to), km = geo.haversine(a.lat, a.lon, b.lat, b.lon) / 1000;
      const pax = Math.max(1, Math.round(spec.seats * demand(spec, km, b.id))), cols = F.seatColumns(spec).length, rows = Math.ceil(spec.seats / cols);
      const taken = new Set(); for (let i = 0; taken.size < pax && i < spec.seats * 20; i++) taken.add(Math.floor(geo.hash(i, save.flights + 3) * spec.seats));
      for (let i = 0; taken.size < pax; i++) taken.add(i);
      let seat = 0; while (taken.has(seat) && seat < spec.seats - 1) seat++;
      const grid = h('div', { class: 'seats', style: `grid-template-rows:repeat(${cols},22px)` });
      const btns = [];
      for (let i = 0; i < spec.seats; i++) {
        const name = (Math.floor(i / cols) + 1) + 'ABCDEFGHJK'[i % cols];
        const el = h('button', { class: taken.has(i) ? 'taken' : i === seat ? 'me' : '', disabled: taken.has(i), on: () => { btns[seat].className = ''; seat = i; el.className = 'me'; } }, name);
        btns.push(el); grid.append(el);
      }
      const bars = ['checkin', 'baggage', 'boarding'].map(k => { const i = h('i'); return { i, el: h('div', {}, h('small', {}, t(k)), h('div', { class: 'prog' }, i)) }; });
      let prog = 0;
      const startB = btn(t('start'), () => go(), 'gold', true);
      const go = () => { clearInterval(timer); launch({ from: a, to: b, ac: spec.id, pax, seat, biz: true, payload: pax * 100, start: save.settings.start, gateN: save.flights }); };
      const step = d => { prog = Math.min(3, prog + d); bars.forEach((x, n) => x.i.style.width = Math.max(0, Math.min(1, prog - n)) * 100 + '%'); if (prog >= 3) { startB.disabled = false; clearInterval(timer); } };
      const timer = setInterval(() => { if (screen !== 'boarding') return clearInterval(timer); step(0.08); }, 200);
      F.audio.chime();
      return [header(a.id + ' → ' + b.id + ' · Gate ' + (1 + (save.flights % 4))), h('p', {}, t('pax') + ': ' + pax + '/' + spec.seats + ' · ' + t('crew') + ': ' + save.mansur.crew),
        h('div', { class: 'card' }, bars.map(x => x.el)), h('h3', {}, t('seat')), grid, h('div', { class: 'row' }, btn(t('skip'), () => step(3)), startB)];
    },
    aircraft() {
      previewAircraft();
      const cards = F.aircraft.map(a => {
        const own = save.owned.includes(a.id), sel = save.selected === a.id;
        return h('div', { class: 'card' + (sel ? ' sel' : '') }, h('h2', {}, a.name),
          h('p', {}, `${a.seats} PAX · ${a.len} × ${a.span} m · MTOW ${Math.round(a.mtow / 1000)} t · RWY ≥ ${a.minRwy} m · ${money(a.price)}`),
          h('div', { class: 'row' },
            btn(sel ? t('selected') : t('select'), () => { save.selected = a.id; persist(); rerender(); }, sel ? 'on' : ''),
            own ? btn(t('sell') + ' ' + money(a.price * 0.7), () => { save.owned = save.owned.filter(x => x !== a.id); save.money += a.price * 0.7; persist(); rerender(); })
              : btn(t('buy'), () => { if (save.money < a.price) return toast(t('noMoney')); save.money -= a.price; save.owned.push(a.id); persist(); rerender(); }),
            !own ? (save.rented.includes(a.id) ? h('span', { class: 'tag' }, t('rented')) : btn(t('rent') + ' ' + money(a.price * 0.0009), () => rent(a))) : h('span', { class: 'tag real' }, t('own'))));
      });
      return [header(t('aircraft')), h('div', { class: 'cards', style: 'max-width:56%' }, cards)];
    },
    airlines() {
      const m = save.mansur, logo = h('canvas', { width: 96, height: 96, style: 'width:64px;height:64px;border-radius:10px' });
      const redraw = () => F.drawLogo(logo.getContext('2d'), 96, m);
      const input = (val, key, max) => { const i = h('input', { value: val, maxlength: max, change: () => { m[key] = (key === 'code' ? i.value.toUpperCase() : i.value).trim() || fresh().mansur[key]; persist(); rerender(); } }); return i; };
      const color = key => { const i = h('input', { type: 'color', value: m[key], change: () => { m[key] = i.value; persist(); redraw(); } }); return i; };
      const staff = (key, label, cost) => h('div', { class: 'row' }, h('span', {}, label + ': ' + m[key]), btn(t('hire') + ' ' + money(cost), () => { if (save.money < cost) return toast(t('noMoney')); save.money -= cost; m[key]++; persist(); rerender(); }), btn(t('fire'), () => { if (m[key] > 0) m[key]--; persist(); rerender(); }));
      const price = h('input', { type: 'range', min: 60, max: 180, step: 5, value: m.price, change: () => { m.price = +price.value; persist(); rerender(); } });
      const p = plan(); setTimeout(redraw, 0);
      return [header(t('airlines')), h('div', { class: 'cards' },
        h('div', { class: 'card' }, h('div', { class: 'row' }, logo, h('h2', {}, m.name), h('span', { class: 'tag' }, m.code)),
          field(t('name'), input(m.name, 'name', 22)), field('IATA-style code', input(m.code, 'code', 2)),
          field(t('colors'), h('div', { class: 'row' }, color('c1'), color('c2'))),
          field(t('logo'), h('div', { class: 'row' }, ['mountain', 'sun', 'ring', 'wing'].map(sh => btn(sh, () => { m.shape = sh; persist(); rerender(); }, m.shape === sh ? 'on' : ''))))),
        h('div', { class: 'card' }, h('p', {}, t('rep') + ': ' + Math.round(save.rep) + '/100'), staff('pilots', t('pilots'), 50000), staff('crew', t('crew'), 20000),
          field(t('price') + ': ' + m.price + '%', price), h('h3', {}, t('upgrade') + ' · ' + p.b.name[F.lang]),
          h('div', { class: 'row' }, h('span', {}, 'Lv ' + (m.terminals[p.b.id] || 0) + '/5'), btn(t('upgrade') + ' ' + money(400000), () => { if ((m.terminals[p.b.id] || 0) >= 5) return; if (save.money < 400000) return toast(t('noMoney')); save.money -= 400000; m.terminals[p.b.id] = (m.terminals[p.b.id] || 0) + 1; save.rep = Math.min(100, save.rep + 1); persist(); rerender(); }))),
        h('div', { class: 'card' }, h('h3', {}, t('routes')),
          m.routes.map((r, i) => h('div', { class: 'row' }, h('span', {}, r.from + ' → ' + r.to + ' · ' + F.getAircraft(r.ac).name), btn('✕', () => { m.routes.splice(i, 1); persist(); rerender(); }))),
          h('p', {}, p.a.id + ' → ' + p.b.id + ' · ' + p.spec.name),
          btn(t('addRoute'), () => { if (!save.owned.includes(p.spec.id)) return toast(t('own') + ' ✗'); if (!p.ok) return toast(p.short ? t('short') : t('range')); if (m.routes.some(r => r.ac === p.spec.id)) return toast(p.spec.name + ' ✗ ×2'); m.routes.push({ from: p.a.id, to: p.b.id, ac: p.spec.id }); persist(); rerender(); }),
          h('div', { style: 'margin-top:6px' }, btn(t('runDay'), runDay, 'gold', !m.routes.length))))];
    },
    career() {
      return [header(t('career'), h('div', { class: 'stats' }, t('level') + ' ', h('b', {}, level()), ' · XP ' + save.xp + ' / ' + level() * level() * 150)),
        h('div', { class: 'cards' }, F.missions.map(m => h('div', { class: 'card' + (save.missions.includes(m.id) ? ' sel' : '') }, h('h2', {}, (save.missions.includes(m.id) ? '✓ ' : '') + L(m.name)),
          h('p', {}, L(m.desc) || (airport(m.from).name[F.lang] + ' → ' + airport(m.to).name[F.lang] + (m.minAlt ? ' · ≥ ' + m.minAlt + ' m' : ''))),
          h('p', {}, F.getAircraft(m.ac).name + ' · +' + money(m.reward) + ' · +' + m.xp + ' XP'),
          btn(t('accept'), () => launch({ from: airport(m.from), to: airport(m.to), ac: m.ac, mission: m, pax: Math.round(F.getAircraft(m.ac).seats * 0.5), payload: F.getAircraft(m.ac).seats * 50 }), 'gold')))),
        h('h3', {}, t('achievements')), h('div', { class: 'row' }, Object.entries(F.achievements).map(([k, v]) => h('span', { class: 'tag' + (save.ach.includes(k) ? ' real' : '') }, (save.ach.includes(k) ? '✓ ' : '○ ') + L(v)))),
        h('h3', {}, t('history')), h('table', {}, save.history.slice().reverse().map(r => h('tr', {}, h('td', {}, r.from + ' → ' + r.to), h('td', {}, F.getAircraft(r.ac).name), h('td', {}, r.fpm + ' fpm · ' + r.min + ' min'))))];
    },
    multi() {
      const mp = save.mp, net = F.net;
      const url = mp.url || (location.protocol === 'http:' ? 'ws://' + location.host : '');
      const nameI = h('input', { value: mp.name, maxlength: 20, change: () => { mp.name = nameI.value; persist(); } });
      const roomI = h('input', { value: mp.room, maxlength: 20, change: () => { mp.room = roomI.value; persist(); } });
      const urlI = h('input', { value: url, placeholder: 'ws://192.168.1.10:8080', change: () => { mp.url = urlI.value.trim(); persist(); } });
      const chatI = h('input', { maxlength: 200 });
      const log = h('div', { class: 'chat', id: 'chatLog' }, net.chat.map(c => h('div', {}, c.name + ': ' + c.text)));
      setTimeout(() => log.scrollTop = 1e6, 0);
      const players = [...net.players.values()];
      return [header(t('multi'), h('span', { class: 'tag ' + (net.status === 'online' ? 'real' : 'fiction') }, net.status === 'online' ? t('online') + ' · ' + (players.length + 1) : net.status === 'connecting' ? '…' : t('offline'))),
        h('div', { class: 'form' }, field(t('pname'), nameI), field(t('room'), roomI), field(t('server'), urlI),
          h('div', { class: 'row' }, net.status === 'offline' ? btn(t('connect'), () => { const u = urlI.value.trim(); if (!/^wss?:\/\//.test(u)) return toast(t('offlineNote')); mp.url = u; persist(); net.connect(u, { name: mp.name, room: mp.room, airline: curAirline().name }); }, 'gold') : btn(t('disconnect'), () => { net.disconnect(); rerender(); }))),
        net.status === 'offline' ? h('p', { class: 'card', style: 'margin-top:8px' }, t('offlineNote')) : null,
        h('div', { class: 'cards', style: 'margin-top:8px' }, players.map(p => h('div', { class: 'card' + (save.friends.includes(p.name) ? ' sel' : '') }, h('b', {}, (save.friends.includes(p.name) ? '★ ' : '') + p.name), h('p', {}, (p.airline || '') + (p.airline === curAirline().name ? ' 🤝' : '') + (p.ac ? ' · ' + F.getAircraft(p.ac).name : '')),
          h('div', { class: 'row' }, btn(t('addFriend'), () => { if (!save.friends.includes(p.name)) save.friends.push(p.name); persist(); rerender(); }),
            btn(t('join'), () => { const q = geo.offset(p.lat, p.lon, 180, 400); let near = airport('DYU'), nd = 1e12; for (const a of geo.airports) { const d = geo.haversine(p.lat, p.lon, a.lat, a.lon); if (d < nd) { nd = d; near = a; } }
              launch({ from: near, to: near, ac: p.ac || save.selected, airborne: true, pax: 0, payload: 0 }); Object.assign(F.flight.s, { lat: q.lat, lon: q.lon, alt: p.alt + 40, psi: p.psi }); }, '', p.lat == null))))),
        h('p', { class: 'stats' }, t('friends') + ': ' + (save.friends.join(', ') || '—')),
        log, h('div', { class: 'row' }, h('div', { style: 'flex:1' }, chatI), btn(t('send'), () => { net.say(chatI.value); chatI.value = ''; }, '', net.status !== 'online'))];
    },
    airports() {
      const tag = a => a.type === 'fiction' ? h('span', { class: 'tag fiction' }, t('fiction')) : h('span', { class: 'tag' + (a.type === 'field' ? '' : ' real') }, a.type === 'field' ? t('field') : a.type === 'intl' ? t('intlAp') : t('real'));
      return [header(t('airports')), h('div', { class: 'cards' }, geo.airports.map(a => h('div', { class: 'card' }, h('h2', {}, a.name[F.lang]), tag(a),
        h('p', {}, `${a.iata} / ${a.icao} · RWY ${String(Math.round(a.hdg / 10) || 36).padStart(2, '0')} · ${a.len} m · ${a.elev} m · ${a.lat.toFixed(3)}, ${a.lon.toFixed(3)}`),
        h('div', { class: 'row' }, btn(t('setDep'), () => { save.plan.from = a.id; persist(); show('fly'); }), btn(t('setArr'), () => { save.plan.to = a.id; persist(); show('fly'); }), btn('🌍', () => { openMap(false); map.focus(a.lat, a.lon, 500); map.select(a); })))))];
    },
    settings() {
      const s = save.settings, set = (k, fn) => v => { s[k] = fn ? fn(v) : v; persist(); apply(k); rerender(); };
      const toggle = k => select(s[k] ? '1' : '0', [['1', t('on')], ['0', t('off')]], set(k, v => v === '1'));
      let armed = false;
      const reset = btn(t('reset'), () => { if (!armed) { armed = true; reset.textContent = t('confirm'); return; } save = fresh(); persist(); apply('lang'); apply('quality'); show('home'); });
      return [F.flight.active ? h('header', {}, h('h2', {}, t('settings')), btn(t('resume'), resume, 'gold')) : header(t('settings')),
        h('div', { class: 'form' },
          field(t('lang'), select(s.lang, [['tj', 'Тоҷикӣ'], ['ru', 'Русский'], ['en', 'English']], set('lang'))),
          field(t('quality'), select(s.quality, [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], set('quality'))),
          field(t('weather'), select(s.weather, WEATHERS.map(w => [w, t(w)]), set('weather'))),
          field(t('tod'), select(String(s.hour), [[6, '06:00'], [8, '08:00'], [11, '11:00'], [14, '14:00'], [17.6, '17:40'], [19, '19:00'], [23, '23:00']].map(x => [String(x[0]), x[1]]), set('hour', Number))),
          field(t('season'), select(s.season, [['summer', t('summer')], ['winter', t('winter')]], set('season'))),
          field(t('sound'), select(s.sound ? '1' : '0', [['1', 'ON'], ['0', 'OFF']], set('sound', v => v === '1'))),
          field(t('invert'), select(s.invert ? '1' : '0', [['0', 'ON'], ['1', 'OFF']], set('invert', v => v === '1'))),
          field(t('voice'), toggle('voice'))),
        h('h3', {}, t('controlsH')),
        h('div', { class: 'form' },
          field(t('response'), select(s.response, ['real', 'linear', 'soft'].map(x => [x, t('r_' + x)]), set('response'))),
          field(t('sens'), select(String(s.sens), [0.6, 0.8, 1, 1.25, 1.5].map(x => [String(x), Math.round(x * 100) + '%']), set('sens', Number))),
          field(t('deadZone'), select(String(s.deadZone), [0, 0.05, 0.1, 0.15].map(x => [String(x), Math.round(x * 100) + '%']), set('deadZone', Number))),
          field(t('rudSens'), select(String(s.rudSens), [0.6, 0.8, 1, 1.25, 1.5].map(x => [String(x), Math.round(x * 100) + '%']), set('rudSens', Number)))),
        h('h3', {}, t('hudH')),
        h('div', { class: 'form' }, ['hudMap', 'hudData', 'hudExtra', 'hudGuide', 'hudCtx', 'panel2d'].map(k => field(t(k), toggle(k)))),
        F.flight.active ? null : h('div', { style: 'margin-top:10px' }, reset)];
    },
    pause() {
      return [h('h2', {}, t('pause')), h('div', { class: 'menu' }, btn(t('resume'), resume, 'gold'), btn(t('restart'), () => launch(F.flight.cfg)), btn(t('settings'), () => show('settings')), btn(t('multi') + ' · chat', () => { show('multi'); $('screen').prepend(btn(t('resume'), resume, 'gold')); }), btn(t('quit'), quit)), h('p', { class: 'stats' }, t('help'))];
    },
    result(r) {
      const sc = r.score;
      return [h('h2', {}, t('result')), h('div', { class: 'results' },
        sc ? h('div', { class: 'card score' }, h('div', { class: 'row' }, h('span', { class: 'grade g' + sc.grade[0] }, sc.grade), h('div', {}, h('b', { class: 'big' }, sc.score + '/100'), h('div', {}, t('score')))),
          sc.parts.map(p => { const i = h('i'); i.style.width = p.score + '%'; return h('div', { class: 'part' }, h('div', { class: 'partH' }, h('span', {}, t(p.key)), h('small', {}, p.detail), h('b', {}, String(p.score))), h('div', { class: 'prog' }, i)); })) : null,
        h('div', { class: 'card' }, h('table', {}, r.rows.map(x => h('tr', {}, h('td', {}, x[0]), h('td', {}, x[1])))))),
        h('div', { class: 'row', style: 'margin-top:8px' }, btn(t('endFlight'), quit, 'gold'), btn(t('restart'), () => launch(F.flight.cfg)), r.stay ? btn(t('resume'), resume) : null)];
    },
    crash(why) {
      const s = F.flight.s;
      return [h('h2', { style: 'color:var(--bad)' }, t('crash')), h('p', {}, why), s ? h('p', { class: 'stats' }, t('dist') + ': ' + (s.distance / 1000).toFixed(1) + ' km · ' + t('dur') + ': ' + Math.round(s.time / 60) + ' min') : null, h('div', { class: 'menu' }, btn(t('restart'), () => launch(F.flight.cfg), 'gold'), btn(t('quit'), quit))];
    }
  };

  /* ---------- economy ---------- */
  function rent(spec) { const c = spec.price * 0.0009; if (save.money < c) return toast(t('noMoney')); save.money -= c; save.rented.push(spec.id); persist(); rerender(); }
  function flightEconomy(spec, km, pax, fuelKg, toId) {
    const revenue = pax * baseFare(km) * save.mansur.price / 100, fuel = fuelKg * 0.9;
    const salaries = 600 + save.mansur.crew * 150, fees = spec.mtow / 1000 * 8 * (1 - (save.mansur.terminals[toId] || 0) * 0.05);
    return { revenue, fuel, salaries, fees, profit: revenue - fuel - salaries - fees };
  }
  function runDay() {
    const m = save.mansur; let total = 0, flown = 0;
    const wages = m.pilots * 900 + m.crew * 300;
    for (const r of m.routes) {
      const spec = F.getAircraft(r.ac); if (!save.owned.includes(r.ac) || flown * 2 >= m.pilots * 2) continue;
      if (m.crew < Math.ceil(spec.seats / 50) ) continue;
      const a = airport(r.from), b = airport(r.to), km = geo.haversine(a.lat, a.lon, b.lat, b.lon) / 1000;
      const e = flightEconomy(spec, km, Math.round(spec.seats * demand(spec, km, b.id)), F.flight.fuelFor(spec, km), b.id);
      total += e.revenue - e.fuel - e.fees; flown++;
    }
    total -= wages; save.money += total; if (flown) save.rep = Math.min(100, save.rep + 0.3 * flown); persist(); rerender();
    toast(`${t('routes')}: ${flown}/${m.routes.length} · ${t('profit')}: ${money(total)}`);
  }
  function addFuel(kg) {
    const fl = F.flight; if (!fl.s || !(kg > 0)) return;
    fl.s.fuel += kg; if (fl.cfg.biz) fl.info.startFuel += kg; // billed after landing, by the amount burned
  }
  function refuel() {
    const s = F.flight.s, add = F.flight.spec.fuelMax * 0.9 - s.fuel; if (add <= 0) return toast('⛽ ✓');
    addFuel(add); toast('⛽ +' + Math.round(add) + ' kg');
  }
  function achieve(id) { if (!save.ach.includes(id)) { save.ach.push(id); save.xp += 50; persist(); toast('🏅 ' + L(F.achievements[id])); } }

  function landed(at) {
    const fl = F.flight, s = fl.s, cfg = fl.cfg, I = fl.info, e = I.landed, spec = fl.spec;
    const onDest = !!at && at.id === cfg.to.id && !!e.runway, min = Math.round(s.time / 60), km = s.distance / 1000;
    const rows = [[t('landingRate'), e.fpm + ' fpm'], [t('dist'), km.toFixed(0) + ' km'], [t('dur'), min + ' min'], [t('to'), at ? at.name[F.lang] : '—']];
    const score = F.ops.scoreLanding(Object.assign({}, e, { bounces: s.bounces }));
    save.flights++; save.history.push({ from: cfg.from.id, to: at ? at.id : '—', ac: spec.id, fpm: e.fpm, min, grade: score.grade }); if (save.history.length > 30) save.history.shift();
    if (e.runway) save.xp += Math.round(20 + km * 0.3 + score.score * 0.4);
    if (onDest && at.type === 'intl') achieve('intl'); if (save.flights >= 10) achieve('ten');
    let sat = 90 - Math.max(0, e.fpm - 180) / 8 - Math.max(0, s.maxG - 1.4) * 40 - Math.max(0, s.maxBank - 30) - I.violations * 10 - (onDest ? 0 : 40) + Math.min(10, save.mansur.crew * 2) - Math.max(0, save.mansur.price - 120) / 4;
    if (!I.beltsInTurb) sat -= 8; // turbulence with the seat-belt sign off
    sat = Math.round(Math.max(0, Math.min(100, sat)));
    if (cfg.biz) {
      const used = Math.max(0, I.startFuel - s.fuel), eco = flightEconomy(spec, km, onDest ? cfg.pax : 0, used, cfg.to.id);
      save.money += eco.profit; save.rep = Math.max(0, Math.min(100, save.rep + (sat - 65) / 10 - I.violations * 2));
      rows.push([t('satisf'), sat + '%'], [t('income'), money(eco.revenue)], [t('fuelCost'), money(-eco.fuel)], [t('salary'), money(-eco.salaries)], [t('fees'), money(-eco.fees)], [t('profit'), money(eco.profit)]);
      cfg.biz = false; save.rented = save.rented.filter(x => x !== spec.id);
    } else if (I.violations) save.rep = Math.max(0, save.rep - 2 * I.violations);
    const m = cfg.mission;
    if (m) {
      const done = onDest && (!m.way || I.way >= m.way.length) && (!m.climb || I.maxClimb >= m.climb);
      rows.push([t('mission'), done ? '✓ ' + t('done') : '✗']);
      if (done && !save.missions.includes(m.id)) { save.missions.push(m.id); save.money += m.reward; save.xp += m.xp; rows.push(['+', money(m.reward) + ' · ' + m.xp + ' XP']); }
    }
    persist(); fl.paused = true; show('result', { rows, score, stay: true });
  }
  function crashed(why) { F.flight.paused = true; if (F.flight.cfg.biz) { save.rep = Math.max(0, save.rep - 10); save.money -= F.flight.spec.price * 0.002; save.rented = save.rented.filter(x => x !== F.flight.spec.id); persist(); } show('crash', why); }

  /* ---------- flight lifecycle ---------- */
  function launch(cfg) {
    F.audio.init(); dropHangar();
    cfg = Object.assign({}, cfg); cfg.airline = curAirline();
    show('none'); F.flight.start(cfg, save.settings);
    const el = document.documentElement; try { if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => {}); if (screenOri()) screenOri().lock('landscape').catch(() => {}); } catch (e) { /* not supported on iPhone */ }
  }
  const screenOri = () => window.screen && window.screen.orientation && window.screen.orientation.lock ? window.screen.orientation : null;
  function pause(which) { if (!F.flight.active) return; F.flight.paused = true; show(which); }
  function resume() { show('none'); F.flight.paused = false; F.flight.sync(); }
  function quit() { F.flight.stop(); world.resetObjects(); show('home'); }

  /* ---------- hangar preview ---------- */
  function previewAircraft() {
    if (hangarModel && hangarModel.spec.id === save.selected) return;
    dropHangar(); hangarModel = F.build3D(world.scene, F.getAircraft(save.selected), curAirline());
  }
  function dropHangar() { if (hangarModel) { hangarModel.dispose(); hangarModel = null; } }

  /* ---------- map ---------- */
  function openMap(fromFlight) {
    mapFlight = !!fromFlight; if (mapFlight) F.flight.paused = true;
    $('mapWrap').classList.remove('hidden'); $('mapHits').textContent = ''; $('mapCard').classList.add('hidden'); $('mapSearch').value = ''; $('mapSearch').placeholder = t('search'); $('mapLz').textContent = '◇＋';
    if (mapFlight) map.focus(F.flight.s.lat, F.flight.s.lon, 250); else map.draw();
  }
  function closeMap() { $('mapWrap').classList.add('hidden'); map.addMode = false; if (mapFlight) { F.flight.paused = false; mapFlight = false; } else if (screen === 'fly') rerender(); }
  function mapSelect(hit) {
    const card = $('mapCard'); card.textContent = ''; card.classList.toggle('hidden', !hit); if (!hit) return;
    const o = hit.o, isAp = hit.kind === 'airport';
    const ap = isAp ? o : geo.airports.filter(a => geo.haversine(a.lat, a.lon, o.lat, o.lon) < 40000).sort((a, b) => geo.haversine(a.lat, a.lon, o.lat, o.lon) - geo.haversine(b.lat, b.lon, o.lat, o.lon))[0];
    card.append(h('b', {}, o.name[F.lang]), h('div', {}, (o.region ? L(geo.regions[o.region]) + ' · ' : '') + o.lat.toFixed(4) + '°, ' + o.lon.toFixed(4) + '°' + (o.elev ? ' · ' + o.elev + ' m' : '')));
    if (isAp && o.type === 'fiction') card.append(h('span', { class: 'tag fiction' }, t('fiction')));
    if (ap) {
      if (!isAp) card.append(h('div', {}, '🛬 ' + ap.name[F.lang] + ' · ' + Math.round(geo.haversine(ap.lat, ap.lon, o.lat, o.lon) / 1000) + ' km'));
      const from = airport(save.plan.from);
      card.append(h('div', {}, from.id + ' → ' + ap.id + ': ' + Math.round(geo.haversine(from.lat, from.lon, ap.lat, ap.lon) / 1000) + ' km'));
      card.append(h('div', { class: 'row' }, mapFlight ? btn(t('setArr'), () => { F.flight.cfg.to = ap; Object.assign(F.flight.s.ap, { dest: ap, appr: null }); toast('→ ' + ap.name[F.lang]); closeMap(); }, 'gold')
        : [btn(t('setDep'), () => { save.plan.from = ap.id; persist(); map.draw(); mapSelect(hit); }), btn(t('setArr'), () => { save.plan.to = ap.id; persist(); $('mapWrap').classList.add('hidden'); show('fly'); }, 'gold')]));
    }
    if (hit.kind === 'place' && !mapFlight) card.append(btn('✈︎ ' + t('startAir'), () => { const n = airport(save.plan.from); $('mapWrap').classList.add('hidden'); launch({ from: n, to: ap || n, ac: save.selected, airborne: true, pax: 0, payload: 0 });
      const s = F.flight.s, p = geo.offset(o.lat, o.lon, 180, 5000); Object.assign(s, { lat: p.lat, lon: p.lon, psi: 0, alt: Math.max(geo.height(p.lat, p.lon), geo.height(o.lat, o.lon)) + 900 }); s.vel = [0, 0, F.flight.spec.prop ? 70 : 130]; }));
  }
  function addLZ(pos) {
    const n = save.lz.length + 1;
    const near = geo.places.slice().sort((a, b) => geo.haversine(a.lat, a.lon, pos.lat, pos.lon) - geo.haversine(b.lat, b.lon, pos.lat, pos.lon))[0];
    const elev = geo.height(pos.lat, pos.lon), rec = { id: 'U' + Date.now().toString(36).toUpperCase().slice(-4), lat: pos.lat, lon: pos.lon, elev: Math.round(elev), place: near.id };
    let slope = 0; for (const brg of [0, 90, 180, 270]) { const q = geo.offset(pos.lat, pos.lon, brg, 800); slope = Math.max(slope, Math.abs(geo.height(q.lat, q.lon) - elev)); }
    if (slope > 160 || geo.waterAt(pos.lat, pos.lon)) return toast('◇ ✗ ' + (slope > 160 ? t('terrain') : t('water')));
    const a = registerLZ(rec, n); save.lz.push(rec); if (save.lz.length > 8) save.lz.shift(); persist();
    if (terrain) terrain.clear(); map.select(a); mapSelect({ kind: 'airport', o: a });
  }
  function registerLZ(r, n) {
    const p = geo.places.find(x => x.id === r.place), nm = lang => ({ tj: 'Фуруди хаёлӣ', ru: 'Вымышл. площадка', en: 'Fictional LZ' })[lang] + ' ' + n + ' (' + p.name[lang] + ')';
    const a = { id: r.id, icao: 'LZ', iata: '—', lat: r.lat, lon: r.lon, elev: r.elev, hdg: 0, len: 1200, width: 30, type: 'fiction', name: { tj: nm('tj'), ru: nm('ru'), en: nm('en') }, city: p.name.tj };
    let best = -1e9; for (let hd = 0; hd < 180; hd += 15) { const c = Object.assign({}, a, { hdg: hd, _ends: null, _p: null }); const m = Math.max(...geo.runwayEnds(c).map(e => e.margin)); if (m > best) { best = m; a.hdg = hd; } }
    geo.addAirport(a); return a;
  }

  function apply(k) {
    const s = save.settings;
    F.lang = s.lang; F.audio.enabled = s.sound; F.audio.voice = s.voice;
    if (!world) return;
    if (k === 'quality') { world.setQuality(s.quality); terrain.quality = s.quality; terrain.clear(); world.resetObjects(); }
    if (k === 'season') { terrain.season = s.season; terrain.clear(); }
    if (k === 'lang') world.resetObjects();
    if (k === 'weather' || k === 'hour') { world.setEnvironment(s.weather, s.hour); if (!F.flight.active) world.snapWeather(); }
    $('mapLz').title = t('addLZ');
  }

  /* ---------- boot ---------- */
  function boot() {
    apply();
    $('rotGo').onclick = () => $('rotate').classList.add('off');
    const bar = $('progBar'), txt = $('loadTxt'); txt.textContent = t('loading');
    if (!window.BABYLON) { txt.textContent = 'Babylon.js бор нашуд. Интернетро санҷед ва саҳифаро нав кунед. / Не удалось загрузить Babylon.js. / Babylon.js failed to load.'; return; }
    setTimeout(async () => {
      try {
        geo.build();
        let dem = false;
        if (/^https?:/.test(location.protocol)) { try { dem = (await geo.loadRealDEM(5000)) > 0; } catch (e) { dem = false; } }
        save.lz.forEach((r, i) => registerLZ(r, i + 1));
        world = F.createWorld($('view'), save.settings);
        terrain = F.terrain.create(world.scene, { quality: save.settings.quality, season: save.settings.season });
        F.flight.init(world, terrain);
        map = F.createMap($('mapCanvas'), {
          onSelect: mapSelect, onAdd: addLZ,
          routes: () => { const out = save.mansur.routes.map(r => ({ a: airport(r.from), b: airport(r.to), saved: true }));
            if (mapFlight) out.push({ a: F.flight.cfg.from, b: F.flight.cfg.to }); else out.push({ a: airport(save.plan.from), b: airport(save.plan.to) }); return out; },
          traffic: () => { const out = []; if (F.flight.active) out.push({ lat: F.flight.s.lat, lon: F.flight.s.lon, hdg: F.flight.s.psi / geo.D2R, me: true });
            for (const p of F.net.players.values()) if (p.lat != null) out.push({ lat: p.lat, lon: p.lon, hdg: p.psi / geo.D2R, name: p.name }); return out; }
        });
        bindMap();
        F.net.onChange = type => { if (screen === 'multi' && type !== 'state') rerender(); if (type === 'chat' && F.flight.active && screen === 'none') { const c = F.net.chat[F.net.chat.length - 1]; toast('💬 ' + c.name + ': ' + c.text); } };
        let last = performance.now(), loaded = false, idle = 0;
        world.engine.runRenderLoop(() => {
          const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
          try {
          if (F.flight.active) F.flight.frame(dt);
          else { // menu backdrop: slow orbit above Norak reservoir, or the hangar view
            idle += dt; const lat = 38.362, lon = 69.318, alt = 1900;
            terrain.update(lat, lon, alt, loaded ? 7 : 40);
            world.update(lat, lon, alt, 900, dt, idle, [2, 0]);
            const cam = world.camera; cam.rotationQuaternion = null; cam.updateUpVectorFromRotation = false; cam.upVector = new BABYLON.Vector3(0, 1, 0); cam.minZ = 1.5; cam.fov = 0.9;
            if (hangarModel) {
              spin += dt * 0.35; const sp = hangarModel.spec, d = Math.max(sp.len, sp.span) * 1.75;
              hangarModel.root.position.set(0, alt, 0); hangarModel.root.rotationQuaternion = BABYLON.Quaternion.RotationYawPitchRoll(spin, 0, 0);
              hangarModel.update({ gearPos: 1, flapPos: 0, p: 0, q: 0, rudder: 0, spoiler: 0, engine: 0.12, stick: { x: 0, y: 0 } }, idle, true, false, dt);
              cam.position.set(0, alt + d * 0.3, -d); cam.setTarget(new BABYLON.Vector3(-d * 0.3, alt, 0));
            } else { const a = idle * 0.04; cam.position.set(Math.sin(a) * 2500, alt, Math.cos(a) * 2500); cam.setTarget(new BABYLON.Vector3(0, 900, 0)); }
          }
          } catch (e) { window.fstError(e.message + ' | ' + String(e.stack || '').split('\n').slice(0, 3).join(' ').replace(/https?:\/\/[^ )]*\//g, '')); } // keep drawing even if one part fails
          world.scene.render();
          if (!loaded) {
            bar.style.width = Math.round((terrain.progress || 0) * 100) + '%';
            if (terrain.ready) { loaded = true; $('loading').classList.add('hidden'); show('home'); toast(t(dem ? 'realDem' : 'synthDem')); }
          }
          if (!$('mapWrap').classList.contains('hidden') && F.net.status === 'online') map.draw();
        });
        document.addEventListener('visibilitychange', () => { if (document.hidden && F.flight.active && screen === 'none') pause('pause'); });
      } catch (err) { txt.textContent = 'Хато / Ошибка: ' + err.message; throw err; }
    }, 60);
  }
  function bindMap() {
    $('mapClose').onclick = closeMap; $('mapZin').onclick = () => map.zoom(1.5); $('mapZout').onclick = () => map.zoom(0.67);
    $('mapTj').onclick = () => map.focus(38.7, 71, Math.min($('mapCanvas').clientWidth / 9.5, $('mapCanvas').clientHeight / 6));
    $('mapLz').onclick = () => { if (mapFlight) return; map.addMode = !map.addMode; toast(map.addMode ? t('addLZ') + ': ' + t('lzMode') : '✕'); };
    $('mapSearch').oninput = () => {
      const hits = $('mapHits'); hits.textContent = '';
      for (const r of map.search($('mapSearch').value)) hits.append(btn((r.kind === 'airport' ? '🛬 ' : r.kind === 'lake' ? '💧 ' : '📍 ') + r.o.name[F.lang], () => { hits.textContent = ''; $('mapSearch').blur(); map.focus(r.o.lat, r.o.lon, 650); map.select(r.o); mapSelect(r.kind === 'lake' ? null : r); }));
    };
    window.addEventListener('resize', () => { if (!$('mapWrap').classList.contains('hidden')) map.draw(); });
  }

  F.app = { openMap, pause, refuel, addFuel, persist, achieve, landed, crashed, show, getSave: () => save, launch };
  boot();
})();
