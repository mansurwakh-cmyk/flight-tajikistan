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
    owner: '', queues: {}, sync: {}, dirty: 0, // the signed-in account, what it has not sent yet and the cloud version last seen
    paint: {}, custom: [], condition: {}, minutes: 0, km: 0, stats: {}, trip: null, school: {}, disc: { ap: [], cc: [], city: [], place: [] },
    settings: { lang: 'tj', quality: 'medium', sound: true, weather: 'clear', hour: 11, season: 'winter', emergencies: 'rare', invert: false, atcLang: 'en', traffic: 'low', hd: true,
      sens: 1, rudSens: 1, deadZone: 0.05, response: 'real', voice: true, start: 'runway', panel2d: false, hudMap: true, hudData: true, hudExtra: true, hudGuide: true, hudGates: true, hudCtx: true },
    mp: { name: '', room: 'tj', url: '', account: '', token: '' }, plan: { from: 'DYU', to: 'KQT', mode: 'free' }
  });
  let save = fresh(), stored = true;
  /* a stored save from any earlier version, completed with the fields added since; null if it is not a save */
  function upgrade(raw) {
    if (!raw || raw.v !== 1) return null;
    const out = Object.assign(fresh(), raw); for (const k of ['mansur', 'settings', 'mp', 'plan', 'queues', 'sync', 'disc']) out[k] = Object.assign(fresh()[k], raw[k]);
    return out;
  }
  try { save = upgrade(JSON.parse(localStorage.getItem(KEY))) || save; } catch (e) { stored = false; }
  /* quiet: the change came from the server, or is not part of the progress */
  const persist = quiet => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { stored = false; } if (!quiet) F.online.changed(); if (cloud) cloud.changed(); };
  F.settings = () => save.settings;
  let multiView, accountView, cloud = null, cloudView, boardView;
  /* what goes to the account: the progress, without this device's sign-in details for the game server */
  const snapshot = () => { const out = Object.assign({}, save); delete out.mp; return JSON.stringify(out); };

  let world, terrain, map, ui, screen = 'home', mapFlight = false, lastFlight = null;
  const level = () => 1 + Math.floor(Math.sqrt(save.xp / 150));
  const airlines = () => ui.airlinesList();
  const curAirline = () => ui.airlineById(save.airline);
  const airport = id => geo.airports.find(a => a.id === id) || (F.earth && F.earth.airport(id)) || geo.airports[0];
  let toastT = 0;
  function toast(text) { const el = $('toast'); el.textContent = text; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600); }

  let termId = 'DYU', termBoard = false, packsView = null;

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
  const WEATHERS = ['clear', 'cloudy', 'rain', 'snow', 'fog', 'storm', 'crosswind', 'turbulence', 'auto', 'live'];
  const startOptions = () => [['runway', t('atRunway')], ['gate', t('atGate')]];
  const header = (title, right) => h('header', {}, h('div', { class: 'row' }, btn('‹ ' + t('back'), () => show('home')), h('h2', {}, title)), right || h('div', { class: 'stats' }, t('money') + ': ', h('b', {}, money(save.money))));

  function show(name, arg) {
    screen = name;
    const root = $('screen'); root.textContent = ''; root.className = name === 'home' ? 'home' : name === 'aircraft' || name === 'terminal' ? 'showroom' : 'dim';
    if (name !== 'aircraft') ui.closeShowroom();
    if (name !== 'terminal') F.terminal.close();
    if (name !== 'downloads' && packsView) packsView.leave();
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
    const range = F.flight.fuelFor(spec, km) * 1.1 > spec.fuelMax;
    /* too far for one tank: the chain of airports to refuel at, if there is one */
    const stops = range && F.earth && F.earth.loaded ? F.planner.stops(a, b, spec, geo, F.earth.airportsNear) : null;
    const leg = stops && stops.length ? stops[0] : b;
    return { a, b, spec, km, hours, short, range, stops, leg, ok: !short && !range };
  }
  const apLabel = a => (a.type === 'fiction' ? '◇ ' : '') + a.name[F.lang] + (a.iata !== '—' && a.type !== 'fiction' ? ' (' + a.iata + ')' : '');
  function flyPlan(p, airborne) {
    const to = p.leg;
    if (to.global) F.earth.pinned.push(to);
    const cfg = { from: p.a, to, ac: p.spec.id, leg: to !== p.b };
    const load = p.spec.cargo ? { pax: 0, cargo: p.spec.cargo * 0.7, payload: p.spec.cargo * 0.7 } : { pax: Math.round(p.spec.seats * 0.6), payload: p.spec.seats * 60 };
    launch(airborne ? Object.assign(cfg, { airborne: true, pax: 0, payload: 0 }) : Object.assign(cfg, load, { start: save.settings.start, gateN: save.flights }));
  }
  const hm = hrs => Math.floor(hrs) + ':' + String(Math.round((hrs % 1) * 60) % 60).padStart(2, '0');
  const demand = (spec, km, toId) => F.economy.demand(save, toId);
  /* one money transaction through the shared rules (and the server, when signed in) */
  function tx(change) { const r = F.online.econ(change); if (r.error) toast(r.error === 'noMoney' ? t('noMoney') : '✗ ' + r.error); return r; }

  /* ---------- screens ---------- */
  const SCREENS = {
    fly() {
      const p = plan(), sel = save.plan;
      const list = geo.airports.filter(a => !a.global);
      for (const x of [p.a, p.b]) if (!list.includes(x)) list.push(x);
      const aps = list.map(a => [a.id, apLabel(a)]);
      const where = which => h('div', { class: 'row pickRow' }, select(sel[which], aps, set(v => sel[which] = v)), F.earth && F.earth.loaded ? btn('🔍', () => show('pick', which)) : null);
      const usable = save.owned.includes(save.selected) || save.rented.includes(save.selected);
      const set = fn => v => { fn(v); persist(); rerender(); };
      return [header(t('fly')),
        h('div', { class: 'form' },
          field(t('from'), where('from')), field(t('to'), where('to')),
          field(t('airline'), select(save.airline, airlines().map(a => [a.id, a.name]), set(v => save.airline = v))),
          field(t('plane'), select(save.selected, F.aircraft.filter(a => !a.hidden || save.owned.includes(a.id)).map(a => [a.id, a.name + (save.owned.includes(a.id) ? ' ★' : '')]), set(v => save.selected = v))),
          field(t('mode'), select(sel.mode, [['free', t('free')], ['biz', t('biz')]], set(v => sel.mode = v))),
          field(t('weather'), select(save.settings.weather, WEATHERS.map(w => [w, t(w)]), set(v => { save.settings.weather = v; apply('weather'); }))),
          field(t('startAt'), select(save.settings.start, startOptions(), set(v => save.settings.start = v)))),
        h('div', { class: 'card', style: 'margin-top:8px' },
          h('div', { class: 'row' }, h('span', {}, t('dist') + ': '), h('b', { class: 'big' }, Math.round(p.km) + ' km'), h('span', {}, ' · ' + t('time') + ': '), h('b', { class: 'big' }, hm(p.hours))),
          p.a.type === 'fiction' || p.b.type === 'fiction' ? h('p', {}, h('span', { class: 'tag fiction' }, t('fiction')), ' ' + (p.a.type === 'fiction' ? p.a : p.b).name[F.lang]) : null,
          p.short ? h('p', { style: 'color:var(--bad)' }, t('short') + ' (' + Math.min(p.a.len, p.b.len) + ' m < ' + p.spec.minRwy + ' m)') : null,
          p.range ? h('p', { style: 'color:var(--bad)' }, t('range')) : null,
          p.stops && p.stops.length ? h('p', {}, '⛽ ' + t('viaStops') + ': ', h('b', {}, [p.a, ...p.stops, p.b].map(x => x.iata !== '—' ? x.iata : x.id).join(' → '))) : null,
          p.range && !(p.stops && p.stops.length) ? h('p', { style: 'color:var(--bad)' }, t('noStops')) : null,
          p.range ? h('p', { class: 'stats' }, t('directWith') + ': ' + (F.planner.direct(F.aircraft, p.a, p.b, p.km).slice(0, 4).map(x => x.name).join(', ') || '—')) : null,
          sel.mode === 'biz' && !usable ? h('div', { class: 'row' }, btn(t('rent') + ' ' + money(p.spec.price * 0.0009), () => rent(p.spec)), btn(t('buy'), () => show('aircraft', { ac: p.spec.id }))) : null),
        h('div', { class: 'row', style: 'margin-top:8px' },
          btn(t('showMap'), () => { openMap(false); map.fit(p.a, p.b); }),
          F.earth && F.earth.loaded ? btn('🌍 ' + t('globe'), () => { openGlobe(); globe.fit(p.a, p.b); }) : null,
          p.stops && p.stops.length && !p.short && sel.mode !== 'biz' ? [btn(t('flyLeg') + ': ' + (p.leg.iata !== '—' ? p.leg.iata : p.leg.id), () => flyPlan(p, false), 'gold', p.leg.len < p.spec.minRwy), btn(t('startAir'), () => flyPlan(p, true))] : null,
          sel.mode === 'biz' ? btn(t('board'), () => show('boarding', { from: p.a.id, to: p.b.id, ac: p.spec.id }), 'gold', !p.ok || !usable)
            : p.stops && p.stops.length ? null : [btn(t('start'), () => flyPlan(p, false), 'gold', !p.ok), btn(t('startAir'), () => flyPlan(p, true), '', p.range)])];
    },
    /* any airport on Earth, found by name, code, city or country */
    pick(which) {
      const out = h('div', { class: 'cards' });
      const choose = a => { save.plan[which] = a.id; if (a.global) F.earth.pinned.push(a); persist(); show('fly'); };
      const card = (a, note) => h('div', { class: 'card pickCard' }, h('b', {}, apLabel(a)),
        h('p', { class: 'stats' }, [a.icao, a.city, F.earth.countryName(a.cc || 'TJ', F.lang), a.len + ' m'].filter(x => x && x !== '—').join(' · ') + (note ? ' · ' + note : '')), btn(t('choose'), () => choose(a), 'gold'));
      const list = (title, items) => { out.textContent = ''; if (title) out.append(h('h3', { style: 'width:100%' }, title)); if (!items.length) out.append(h('p', {}, '—')); else out.append(...items); };
      const near = (lat, lon, km) => F.earth.airportsNear(lat, lon, km).sort((x, y) => (y.a.size || 0) - (x.a.size || 0) || x.d - y.d).slice(0, 12).map(x => card(x.a, Math.round(x.d / 1000) + ' km'));
      const input = h('input', { type: 'search', id: 'pickSearch', autocomplete: 'off', placeholder: t('pickHint') });
      const popular = () => list(t('popular'), ['DYU', 'UTTT', 'UAAA', 'UUDD', 'LTFM', 'OMDB', 'OTHH', 'EGLL', 'LFPG', 'EDDF', 'KJFK', 'KLAX', 'RJTT', 'VHHH', 'WSSS', 'YSSY', 'FACT', 'SBGR', 'BIKF', 'BGGH'].map(id => F.earth.airport(id)).filter(Boolean).map(a => card(a)));
      input.oninput = () => {
        const hits = F.earth.search(input.value, F.lang === 'en' ? 'en' : 'ru', 16);
        if (input.value.trim().length < 2) return popular();
        list('', hits.map(r => r.kind === 'airport' ? card(r.o) : h('div', { class: 'card pickCard' }, h('b', {}, (r.kind === 'city' ? '🏙 ' : '🗺 ') + (F.lang === 'en' ? r.o.en : r.o.ru)),
          h('p', { class: 'stats' }, r.kind === 'city' ? F.earth.countryName(r.o.cc, F.lang) : ''),
          btn('🛬 ' + t('airports'), () => list('🛬 ' + (F.lang === 'en' ? r.o.en : r.o.ru), r.kind === 'city' ? near(r.o.lat, r.o.lon, 150)
            : F.earth.airports.filter(a => a.cc === r.o.cc).sort((x, y) => (y.size || 0) - (x.size || 0) || y.len - x.len).slice(0, 24).map(a => card(a)))))));
      };
      popular();
      return [header(which === 'from' ? t('from') : t('to')), input, out];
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
      const go = () => { clearInterval(timer); launch({ from: a, to: b, ac: spec.id, pax: spec.cargo ? 0 : pax, cargo: spec.cargo ? spec.cargo * 0.7 : 0, seat, biz: true, payload: spec.cargo ? spec.cargo * 0.7 : pax * 100, start: save.settings.start, gateN: save.flights }); };
      const step = d => { prog = Math.min(3, prog + d); bars.forEach((x, n) => x.i.style.width = Math.max(0, Math.min(1, prog - n)) * 100 + '%'); if (prog >= 3) { startB.disabled = false; clearInterval(timer); } };
      const timer = setInterval(() => { if (screen !== 'boarding') return clearInterval(timer); step(0.08); }, 200);
      F.audio.chime();
      return [header(a.id + ' → ' + b.id + (F.ops.gateFor(a, spec, save.flights) ? ' · Gate ' + F.ops.gateFor(a, spec, save.flights).label : '')), h('p', {}, t('pax') + ': ' + pax + '/' + spec.seats + ' · ' + t('crew') + ': ' + save.mansur.crew),
        h('div', { class: 'card' }, bars.map(x => x.el)), h('h3', {}, t('seat')), grid, h('div', { class: 'row' }, btn(t('skip'), () => step(3)), startB)];
    },
    multi() { return multiView(); },
    cloud() { return cloudView(); },
    board() { return boardView(); },
    profile() { return accountView(); },
    news() { return accountView.news(); },
    airports() {
      const tag = a => a.type === 'fiction' ? h('span', { class: 'tag fiction' }, t('fiction')) : h('span', { class: 'tag' + (a.type === 'field' ? '' : ' real') }, a.type === 'field' ? t('field') : a.type === 'intl' ? t('intlAp') : t('real'));
      return [header(t('airports')), h('div', { class: 'cards' }, geo.airports.map(a => h('div', { class: 'card' }, h('h2', {}, a.name[F.lang]), tag(a),
        h('p', {}, `${a.iata} / ${a.icao} · RWY ${String(Math.round(a.hdg / 10) || 36).padStart(2, '0')} · ${a.len} m · ${a.elev} m · ${a.lat.toFixed(3)}, ${a.lon.toFixed(3)}`),
        h('div', { class: 'row' }, btn(t('setDep'), () => { save.plan.from = a.id; persist(); show('fly'); }), btn(t('setArr'), () => { save.plan.to = a.id; persist(); show('fly'); }), btn('🌍', () => { openMap(false); map.focus(a.lat, a.lon, 500); map.select(a); }),
          hasTerminal(a) ? btn('🚶 ' + t('terminalB'), () => show('terminal', a.id), 'gold') : null))))];
    },
    terminal(id) { return terminalView(id); },
    downloads() { return packsView.view(); },
    settings() {
      const s = save.settings, set = (k, fn) => v => { s[k] = fn ? fn(v) : v; persist(); apply(k); rerender(); };
      const toggle = k => select(s[k] ? '1' : '0', [['1', t('on')], ['0', t('off')]], set(k, v => v === '1'));
      let armed = false;
      /* a signed-in player's progress lives in the account: sign out first, so nothing is erased there by mistake */
      const reset = btn(t('reset'), () => { if (!armed) { armed = true; reset.textContent = t('confirm'); return; } const keep = save.mp; save = fresh(); save.mp = Object.assign(keep, { token: '', account: '' }); F.net.disconnect(); persist(true); apply('lang'); apply('quality'); show('home'); });
      return [F.flight.active ? h('header', {}, h('h2', {}, t('settings')), btn(t('resume'), resume, 'gold')) : header(t('settings')),
        h('div', { class: 'form' },
          field(t('lang'), select(s.lang, [['tj', 'Тоҷикӣ'], ['ru', 'Русский'], ['en', 'English']], set('lang'))),
          field(t('quality'), select(s.quality, [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], set('quality'))),
          field(t('weather'), select(s.weather, WEATHERS.map(w => [w, t(w)]), set('weather'))),
          field(t('tod'), select(String(s.hour), [[6, '06:00'], [8, '08:00'], [11, '11:00'], [14, '14:00'], [17.6, '17:40'], [19, '19:00'], [23, '23:00']].map(x => [String(x[0]), x[1]]), set('hour', Number))),
          field(t('season'), select(s.season, [['summer', t('summer')], ['winter', t('winter')]], set('season'))),
          field(t('emergencies'), select(s.emergencies || 'rare', ['off', 'rare', 'often'].map(x => [x, t('em_' + x)]), set('emergencies'))),
          field(t('atcLang'), select(s.atcLang || 'en', [['en', 'English'], ['ru', 'Русский'], ['tj', 'Тоҷикӣ']], set('atcLang'))),
          field(t('aiTraffic'), select(s.traffic || 'low', ['off', 'low', 'high'].map(x => [x, t('tr_' + x)]), set('traffic'))),
          field(t('hdT'), select(s.hd === false ? '0' : '1', [['1', t('on')], ['0', t('off')]], set('hd', v => v === '1'))),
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
        h('div', { class: 'form' }, ['hudMap', 'hudData', 'hudExtra', 'hudGuide', 'hudGates', 'hudCtx', 'panel2d'].map(k => field(t(k), toggle(k)))),
        F.flight.active ? null : h('div', { style: 'margin-top:10px' }, reset),
        h('h3', {}, t('about')), h('div', { class: 'card about' }, F.brand.element(), h('p', {}, t('aboutText')), h('p', { class: 'stats' }, F.worlddata.ATTRIBUTION))];
    },
    pause() {
      return [h('h2', {}, t('pause')), h('div', { class: 'menu' }, btn(t('resume'), resume, 'gold'), btn(t('restart'), () => launch(F.flight.cfg)), btn(t('settings'), () => show('settings')), btn('📷 ' + t('photoB'), () => { show('none'); F.photo.open({ world, done: () => pause('pause') }); }), btn(t('multi') + ' · chat', () => show('multi')), btn(t('quit'), quit)), h('p', { class: 'stats' }, t('help'))];
    },
    result(r) {
      const sc = r.score;
      return [h('h2', {}, t('result')), h('div', { class: 'results' },
        sc ? h('div', { class: 'card score' }, h('div', { class: 'row' }, h('span', { class: 'grade g' + sc.grade[0] }, sc.grade), h('div', {}, h('b', { class: 'big' }, sc.score + '/100'), h('div', {}, t('score')))),
          sc.parts.map(p => { const i = h('i'); i.style.width = p.score + '%'; return h('div', { class: 'part' }, h('div', { class: 'partH' }, h('span', {}, t(p.key)), h('small', {}, p.detail), h('b', {}, String(p.score))), h('div', { class: 'prog' }, i)); })) : null,
        h('div', { class: 'card' }, h('table', {}, r.rows.map(x => h('tr', {}, h('td', {}, x[0]), h('td', {}, x[1])))))),
        h('div', { class: 'row', style: 'margin-top:8px' }, btn(t('endFlight'), quit, 'gold'), r.next ? btn(t('nextLeg') + ' ▸', () => { quit(); if (typeof r.next === 'string') flyMission(r.next); else show('fly'); }, 'gold') : null, r.lesson ? btn('🎓 ' + t('school'), () => { quit(); show('school'); }, 'gold') : null, btn(t('restart'), () => launch(F.flight.cfg)), r.stay ? btn(t('resume'), resume) : null)];
    },
    crash(why) {
      const s = F.flight.s;
      return [h('h2', { style: 'color:var(--bad)' }, t('crash')), h('p', {}, why), s ? h('p', { class: 'stats' }, t('dist') + ': ' + (s.distance / 1000).toFixed(1) + ' km · ' + t('dur') + ': ' + Math.round(s.time / 60) + ' min') : null, h('div', { class: 'menu' }, btn(t('restart'), () => launch(F.flight.cfg), 'gold'), btn(t('quit'), quit))];
    }
  };

  /* ---------- the walk-in terminal ---------- */
  const hasTerminal = a => a.type === 'real' || a.type === 'intl';
  function terminalView(id) {
    if (id) termId = id;
    const a = airport(termId), clock = h('b', {}), count = h('b', {}), board = h('div', { class: 'card tboard' + (termBoard ? '' : ' hidden') });
    const places = geo.airports.filter(p => p !== a && hasTerminal(p)).map(p => ({ id: p.id, name: p.name[F.lang] }));
    const mine = curAirline(), airlines = [mine, ...F.airlines.filter(x => x.cc === 'TJ' && x.name !== mine.name)];
    const row = (...cells) => h('tr', {}, cells.map(c => h('td', {}, c)));
    const tick = sim => {
      clock.textContent = sim.clock(); count.textContent = String(sim.count()); board.textContent = '';
      board.append(h('h3', {}, t('departures')), h('table', {}, sim.board().map(f => row(f.time, f.code, f.to, f.gate, t('fs_' + f.status)))),
        h('h3', {}, t('arrivalsH')), h('table', {}, sim.arrivals().map(f => row(f.time, f.code, f.from, t('fs_' + f.status)))), h('small', {}, t('gameTimetable')));
    };
    tick(F.terminal.open(a, { quality: save.settings.quality, hour: save.settings.hour, seed: save.flights + 5, airlines, places, onTick: tick }));
    const chips = h('div', { class: 'row tzones' }, F.terminal.VIEWS.map(v => btn(t('tz_' + v), () => { F.terminal.view(v); for (const c of chips.children) c.classList.toggle('on', c.dataset.v === v); }, F.terminal.current() === v ? 'on' : '')));
    F.terminal.VIEWS.forEach((v, i) => chips.children[i].dataset.v = v);
    return [h('div', { class: 'thead' }, btn('‹ ' + t('back'), () => show('airports')), h('div', {}, h('b', {}, a.name[F.lang]), h('div', { class: 'stats' }, '🕒 ', clock, ' · ' + t('inHall') + ': ', count)), btn('📋 ' + t('boardB'), () => { termBoard = !termBoard; board.classList.toggle('hidden', !termBoard); })), board, chips];
  }

  /* ---------- economy ---------- */
  function rent(spec) { tx({ t: 'rent', ac: spec.id }); rerender(); }
  function runDay() {
    const m = save.mansur, real = id => geo.airports.some(a => a.id === id && a.type !== 'fiction');
    const routes = m.routes.filter(r => real(r.from) && real(r.to)); if (!routes.length) return toast(t('addRoute'));
    const r = tx({ t: 'day', price: m.price, routes: routes.map(x => ({ from: x.from, to: x.to, ac: x.ac, n: x.n || 1 })) });
    if (r.ok) m.routes = routes;
    rerender();
    if (r.ok) toast(`${t('flightsDone')}: ${r.info.flown} · ${t('profit')}: ${money(r.info.total)}`);
  }
  function addFuel(kg) {
    const fl = F.flight; if (!fl.s || !(kg > 0)) return;
    fl.s.fuel += kg; if (fl.cfg.biz) fl.info.startFuel += kg; // billed after landing, by the amount burned
  }
  function refuel() {
    const s = F.flight.s, add = F.flight.spec.fuelMax * 0.9 - s.fuel; if (add <= 0) return toast('⛽ ✓');
    addFuel(add); toast('⛽ +' + Math.round(add) + ' kg');
  }
  function achieve(id) { if (!save.ach.includes(id) && F.online.econ({ t: 'ach', id }).ok) toast('🏅 ' + L(F.achievements[id])); }

  function landed(at) {
    const fl = F.flight, s = fl.s, cfg = fl.cfg, I = fl.info, e = I.landed, spec = fl.spec;
    const onDest = !!at && at.id === cfg.to.id && !!e.runway, min = Math.round(s.time / 60), km = s.distance / 1000;
    const rows = [[t('landingRate'), e.fpm + ' fpm'], [t('dist'), km.toFixed(0) + ' km'], [t('dur'), min + ' min'], [t('to'), at ? at.name[F.lang] : '—']];
    const score = F.ops.scoreLanding(Object.assign({}, e, { bounces: s.bounces }));
    save.history.push({ from: cfg.from.id, to: at ? at.id : '—', ac: spec.id, fpm: e.fpm, min, grade: score.grade }); if (save.history.length > 30) save.history.shift();
    const m = cfg.mission, biz = !!cfg.biz;
    const r = tx({ t: 'flight', from: cfg.from.id, to: cfg.to.id, at: at ? at.id : null, ac: spec.id, runway: !!e.runway, minutes: s.time / 60, km, fpm: e.fpm, score: score.score,
      em: !!fl.em, cargo: cfg.cargo || 0, maxG: s.maxG, maxBank: s.maxBank, violations: I.violations, beltsInTurb: !!I.beltsInTurb, biz, pax: biz ? cfg.pax : 0, fuel: biz ? Math.max(0, I.startFuel - s.fuel) : 0,
      mission: m ? m.id : null, daily: m && todays() === m ? F.daily.day() : undefined, way: I.way || 0, climb: I.maxClimb || 0 });
    cfg.biz = false;
    if (r.ok && r.info.eco) { const x = r.info.eco; rows.push([t('satisf'), r.info.sat + '%'], [t('income'), money(x.revenue)], [t('fuelCost'), money(-x.fuel)], [t('salary'), money(-x.salaries)], [t('fees'), money(-x.fees)], [t('profit'), money(x.profit)]); }
    if (m) { rows.push([t('mission'), r.ok && r.info.mission ? '✓ ' + t('done') : '✗']); if (r.ok && r.info.reward != null) rows.push(['+', money(r.info.reward) + ' · ' + r.info.xp + ' XP']); if (r.ok && r.info.cert) rows.push(['🎓 ' + t('cert'), F.L(F.stages.find(x => x.id === r.info.cert).name) + ' · +' + money(r.info.certMoney)]); }
    if (r.ok && r.info.daily) rows.push(['📅 ' + t('dailyT'), '+' + money(r.info.daily.money) + ' · ' + r.info.daily.xp + ' XP']);
    if (onDest && at.type === 'intl') achieve('intl'); if (save.flights >= 10) achieve('ten');
    if (at && e.runway) for (const id of F.career.arrive(save.disc, { from: cfg.from, at, continent })) achieve(id);
    /* a refuelling stop on a long route: the next leg starts here */
    const next = m ? (r.ok && r.info.leg ? m.id : false) : cfg.leg && onDest && save.plan.to !== at.id;
    if (next === true) save.plan.from = at.id;
    persist(); fl.paused = true; show('result', { rows, score, stay: true, next });
  }
  function crashed(why) { const fl = F.flight; fl.paused = true; if (!fl.cfg.lesson) { tx({ t: 'crash', ac: fl.spec.id, biz: !!fl.cfg.biz, mission: fl.cfg.mission && fl.cfg.mission.id }); fl.cfg.biz = false; } show('crash', why); }

  /* ---------- missions, flight school, discovery ---------- */
  const continent = cc => { const c = F.earth && F.earth.countries[cc]; return c ? c[4] : cc === 'TJ' ? 'Asia' : null; };
  const todays = () => F.daily.pick(F.daily.day(), F.missions);
  /* a mission: straight there when one tank is enough, otherwise leg by leg with fuel stops */
  function flyMission(id) {
    const m = F.missions.find(x => x.id === id); if (!m) return;
    const spec = F.getAircraft(m.ac), known = x => geo.airports.find(a => a.id === x) || (F.earth && F.earth.airport(x));
    const trip = save.trip && save.trip.m === m.id ? save.trip : null;
    const a = known(trip ? trip.at : m.from), goal = known(m.to);
    if (!a || !goal) return toast(t('needWorld'));
    let b = goal;
    if (a !== goal && F.flight.fuelFor(spec, geo.haversine(a.lat, a.lon, goal.lat, goal.lon) / 1000) * 1.1 > spec.fuelMax) {
      const stops = F.earth && F.earth.loaded ? F.planner.stops(a, goal, spec, geo, F.earth.airportsNear) : null;
      if (!stops) return toast(t('noStops'));
      if (stops.length) b = stops[0];
    }
    for (const x of [a, b]) if (x.global) F.earth.pinned.push(x);
    const pax = m.cargo ? 0 : m.pax || Math.round(spec.seats * 0.5);
    launch({ from: a, to: b, ac: m.ac, mission: m, leg: b !== goal, pax, cargo: m.cargo || 0, payload: m.cargo || pax * 100, wx: m.wx, hour: m.hour,
      approach: m.approach, airborne: !!m.approach, emergency: m.em, noEmergency: !m.em });
  }
  function flyLesson(id) {
    const l = F.school.get(id); if (!l) return;
    const a = airport(l.from);
    launch({ from: a, to: a, ac: l.ac, lesson: l.id, airborne: !!(l.airborne || l.approach), approach: l.approach, wx: l.wx || 'clear', hour: l.hour != null ? l.hour : 11, emergency: l.emergency, noEmergency: !l.emergency, pax: 0, payload: 0 });
  }
  function lessonDone(id, score) {
    const fl = F.flight, l = F.school.get(id);
    save.school[id] = Math.max(save.school[id] || 0, score);
    if (F.school.lessons.every(x => save.school[x.id])) achieve('school');
    persist(); fl.paused = true;
    show('result', { rows: [[t('school'), L(l.name)], [t('score2'), score + '/100'], [t('done'), Object.keys(save.school).length + '/' + F.school.lessons.length]], lesson: id });
  }
  function discover(lat, lon) {
    const out = F.career.discover(save.disc, lat, lon, { haversine: geo.haversine, citiesNear: F.earth && F.earth.loaded ? F.earth.citiesNear : null });
    if (out.length) persist(true);
    return out;
  }

  /* ---------- flight lifecycle ---------- */
  let launching = false;
  async function launch(cfg) {
    if (launching) return;
    F.audio.init(); ui.closeShowroom();
    packsView.flush();
    cfg = Object.assign({}, cfg); if (cfg.orig) { cfg.to = cfg.orig; delete cfg.orig; } const al = cfg.mission && cfg.mission.al; // a mission flown for a named airline uses its paint
    cfg.airline = ui.liveryFor(cfg.ac, al || save.airline, al ? { airline: al } : null);
    const wx = cfg.wx || save.settings.weather;
    let live = null;
    F.tiles.enabled = save.settings.hd !== false;
    if ((F.earth && F.earth.loaded) || wx === 'live') {
      launching = true;
      try {
        /* finer ground at both ends, but never keep the pilot waiting for a slow network */
        const sharp = Promise.race([Promise.all([F.tiles.ensure(cfg.to.lat, cfg.to.lon), F.tiles.ensure(cfg.from.lat, cfg.from.lon)]), new Promise(done => setTimeout(done, 6000))]);
        if (wx === 'live') live = await F.liveWeather.at(cfg.from.lat, cfg.from.lon);
        if (F.earth && F.earth.loaded) { try { cfg.routeTop = await F.earth.prepare(cfg.from, cfg.to); } catch (e) { console.warn('World data: ' + e.message); } }
        await sharp;
      } finally { launching = false; }
      terrain.invalidate();
    }
    world.setLive(live);
    if (wx === 'live') toast(live ? t('liveOk') + ' ' + (cfg.from.icao !== '—' ? cfg.from.icao : '') + ': ' + (live.temp != null ? live.temp + '°C, ' : '') + '🌬 ' + live.windDir + '° ' + Math.round(live.values.wind) + ' m/s · Open-Meteo' : t('noLive'));
    world.setEnvironment(wx, cfg.hour != null ? cfg.hour : save.settings.hour);
    show('none'); F.flight.start(cfg, save.settings); F.net.spawn(); // a new flight may start anywhere
    const el = document.documentElement; try { if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => {}); if (screenOri()) screenOri().lock('landscape').catch(() => {}); } catch (e) { /* not supported on iPhone */ }
  }
  const screenOri = () => window.screen && window.screen.orientation && window.screen.orientation.lock ? window.screen.orientation : null;
  function pause(which) { if (!F.flight.active) return; F.flight.paused = true; show(which); }
  function resume() { show('none'); F.flight.paused = false; F.flight.sync(); }
  function quit() { F.flight.stop(); world.resetObjects(); packsView.flush(); show('home'); }

  /* ---------- globe ---------- */
  let globe = null, globeFromFlight = false;
  function routeLines() {
    if (F.flight.active) return [{ a: F.flight.cfg.from, b: F.flight.cfg.to, done: true }];
    const p = plan(), chain = [p.a, ...(p.stops || []), p.b];
    return chain.slice(1).map((b, i) => ({ a: chain[i], b }));
  }
  const trafficNow = () => { const out = []; if (F.flight.active) out.push({ lat: F.flight.s.lat, lon: F.flight.s.lon, hdg: F.flight.s.psi / geo.D2R, me: true });
    for (const p of F.net.players.values()) if (p.lat != null) out.push({ lat: p.lat, lon: p.lon, hdg: p.psi / geo.D2R, name: p.name });
    if (F.flight.active) for (const p of F.flight.traffic()) out.push({ lat: p.lat, lon: p.lon, hdg: p.hdg, name: p.callsign }); return out; };
  function openGlobe(fromFlight) {
    globeFromFlight = !!fromFlight; if (globeFromFlight) F.flight.paused = true;
    $('globeWrap').classList.remove('hidden'); $('globeHits').textContent = ''; $('globeCard').classList.add('hidden'); $('globeSearch').value = ''; $('globeSearch').placeholder = t('pickHint');
    if (!globe) {
      globe = F.createGlobe($('globeCanvas'), { onSelect: globeSelect, routes: routeLines, traffic: trafficNow });
      $('globeClose').onclick = closeGlobe; $('globeZin').onclick = () => globe.zoom(1.6); $('globeZout').onclick = () => globe.zoom(0.625);
      $('globeSearch').oninput = () => {
        const hits = $('globeHits'); hits.textContent = '';
        for (const r of F.earth.search($('globeSearch').value, F.lang === 'en' ? 'en' : 'ru', 8)) {
          const name = r.kind === 'airport' ? apLabel(r.o) : F.lang === 'en' ? r.o.en : r.o.ru;
          hits.append(btn((r.kind === 'airport' ? '🛬 ' : r.kind === 'city' ? '🏙 ' : '🗺 ') + name, () => { hits.textContent = ''; $('globeSearch').blur(); globe.focus(r.o.lat, r.o.lon, r.kind === 'country' ? 3 : 12); globe.select(r.o); globeSelect(r); }));
        }
      };
      window.addEventListener('resize', () => { if (!$('globeWrap').classList.contains('hidden')) globe.draw(); });
    }
    const at = globeFromFlight ? F.flight.s : airport(save.plan.from);
    globe.focus(at.lat, at.lon, globe.view.zoom); globe.draw();
  }
  function closeGlobe() { $('globeWrap').classList.add('hidden'); if (globeFromFlight) { F.flight.paused = false; globeFromFlight = false; } else if (screen === 'fly') rerender(); }
  function globeSelect(hit) {
    const card = $('globeCard'), o = hit.o, lang = F.lang; card.textContent = ''; card.classList.remove('hidden');
    const title = hit.kind === 'airport' ? apLabel(o) : hit.kind === 'point' ? '📍' : lang === 'en' ? o.en : o.ru;
    card.append(h('b', {}, title), h('div', {}, o.lat.toFixed(3) + '°, ' + o.lon.toFixed(3) + '°' + (o.cc ? ' · ' + F.earth.countryName(o.cc, lang) : '')));
    if (hit.kind === 'city' && o.pop) card.append(h('div', {}, '👥 ' + o.pop.toLocaleString('ru-RU')));
    if (hit.kind === 'airport') {
      card.append(h('div', { class: 'stats' }, `${o.iata} / ${o.icao} · ${o.len} m · ${o.noElev ? '—' : o.elev + ' m'} · RWY ×${1 + (o.extra || []).length}`));
      const f = Object.entries(o.freqs || {}); if (f.length) card.append(h('div', { class: 'stats' }, f.map(([k, v]) => k + ' ' + v).join(' · ')));
    }
    const ap = hit.kind === 'airport' ? o : (F.earth.airportsNear(o.lat, o.lon, 120).sort((x, y) => (y.a.size || 0) - (x.a.size || 0) || x.d - y.d)[0] || {}).a;
    if (!ap) return;
    if (ap !== o) card.append(h('div', {}, '🛬 ' + apLabel(ap)));
    const from = globeFromFlight ? F.flight.s : airport(save.plan.from);
    card.append(h('div', {}, '↔ ' + Math.round(geo.haversine(from.lat, from.lon, ap.lat, ap.lon) / 1000) + ' km'));
    const take = which => { save.plan[which] = ap.id; if (ap.global) F.earth.pinned.push(ap); persist(); };
    if (!globeFromFlight) card.append(h('div', { class: 'row' }, btn(t('setDep'), () => { take('from'); globe.draw(); globeSelect(hit); }), btn(t('setArr'), () => { take('to'); $('globeWrap').classList.add('hidden'); if (!$('mapWrap').classList.contains('hidden')) closeMap(); show('fly'); }, 'gold')));
  }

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
    const elev = o.elev || (geo.real.loaded && geo.demHeight(o.lat, o.lon) != null ? Math.round(geo.demHeight(o.lat, o.lon)) : 0);
    card.append(h('b', {}, o.name[F.lang]), h('div', {}, (o.region ? L(geo.regions[o.region]) + ' · ' : '') + o.lat.toFixed(4) + '°, ' + o.lon.toFixed(4) + '°' + (elev ? ' · ' + elev + ' m' : '')));
    if (geo.real.loaded && !o.area) { // where exactly this is, from the survey
      const k = F.lang === 'tj' ? 0 : F.lang === 'ru' ? 1 : 2, district = geo.districtAt(o.lat, o.lon), region = geo.regionAt(o.lat, o.lon), near = geo.settlementNear(o.lat, o.lon, 25);
      const parts = [district && district.n[k], region && region.n[k]].filter(Boolean);
      if (parts.length) card.append(h('div', {}, parts.join(' · ')));
      if (hit.kind === 'point' && near) card.append(h('div', {}, '📍 ' + near.place.name[F.lang] + ' · ' + (near.dist / 1000).toFixed(1) + ' km'));
      if (o.pop) card.append(h('div', {}, '👥 ' + o.pop.toLocaleString('ru-RU') + ' (OpenStreetMap)'));
    }
    if (isAp && o.type === 'fiction') card.append(h('span', { class: 'tag fiction' }, t('fiction')));
    if (ap) {
      if (!isAp) card.append(h('div', {}, '🛬 ' + ap.name[F.lang] + ' · ' + Math.round(geo.haversine(ap.lat, ap.lon, o.lat, o.lon) / 1000) + ' km'));
      const from = airport(save.plan.from);
      card.append(h('div', {}, from.id + ' → ' + ap.id + ': ' + Math.round(geo.haversine(from.lat, from.lon, ap.lat, ap.lon) / 1000) + ' km'));
      card.append(h('div', { class: 'row' }, mapFlight ? btn(t('setArr'), () => { F.flight.cfg.to = ap; Object.assign(F.flight.s.ap, { dest: ap, appr: null }); toast('→ ' + ap.name[F.lang]); closeMap(); }, 'gold')
        : [btn(t('setDep'), () => { save.plan.from = ap.id; persist(); map.draw(); mapSelect(hit); }), btn(t('setArr'), () => { save.plan.to = ap.id; persist(); $('mapWrap').classList.add('hidden'); show('fly'); }, 'gold')]));
    }
    if ((hit.kind === 'place' || hit.kind === 'point') && !mapFlight) card.append(btn('✈︎ ' + t('startAir'), () => { const n = airport(save.plan.from); $('mapWrap').classList.add('hidden'); launch({ from: n, to: ap || n, ac: save.selected, airborne: true, pax: 0, payload: 0 });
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

  /* another account or a cloud copy may bring its own landing zones */
  function syncZones() {
    for (const a of geo.airports.filter(a => a.icao === 'LZ' && /^U[A-Z0-9]+$/.test(a.id))) geo.removeAirport(a.id);
    save.lz.forEach((r, i) => registerLZ(r, i + 1));
    if (terrain) terrain.clear();
  }

  function apply(k) {
    const s = save.settings;
    F.lang = s.lang; F.audio.enabled = s.sound; F.audio.voice = s.voice;
    if (!world) return;
    if (k === 'quality') { world.setQuality(s.quality); terrain.quality = s.quality; terrain.clear(); world.resetObjects(); }
    if (k === 'hd') { F.tiles.enabled = s.hd !== false; terrain.invalidate(); }
    if (k === 'season') { terrain.season = s.season; terrain.clear(); }
    if (k === 'lang') world.resetObjects();
    if (k === 'weather' || k === 'hour') { world.setEnvironment(s.weather, s.hour); if (!F.flight.active) world.snapWeather(); }
    $('mapLz').title = t('addLZ');
  }

  /* a region pack was installed or removed: the ground, villages and buildings are drawn again */
  function worldChanged() { if (!world) return; F.terrain.reset(); terrain.clear(); world.resetObjects(); }

  /* ---------- boot ---------- */
  function boot() {
    ui = F.screens({ h, btn, select, field, header, show, rerender, persist, toast, money, t, L, tx, save: () => save, level, openMap, rent, plan, runDay, launch, flyMission, flyLesson, airport, stored: () => stored });
    multiView = F.multiScreen({ h, btn, select, field, header, show, resume, rerender, persist, toast, t, save: () => save, launch, airport, curAirline });
    accountView = F.accountScreen({ h, btn, field, header, show, rerender, persist, toast, t, save: () => save, localProfile: () => ui.profile() });
    cloud = F.cloudCore.create({
      url: F.config.cloud, fetch: (u, o) => fetch(u, o), storage: localStorage, snapshot,
      secure: location.protocol === 'https:' || location.protocol === 'capacitor:' || ['localhost', '127.0.0.1'].includes(location.hostname),
      adopt: data => { const next = upgrade(Object.assign({}, data, { mp: save.mp })); if (!next) return; save = next; persist(true); apply('lang'); apply('quality'); apply('weather'); syncZones(); },
      isFresh: () => !save.flights && !save.xp && !save.missions.length, busy: () => F.flight.active,
      notify: () => { toast(t('acctTwo')); if (screen === 'home') show('cloud'); }
    });
    F.cloud = cloud;
    boardView = F.boardScreen({ h, btn, header, show, rerender: () => { if (screen === 'board') rerender(); }, toast, t, cloud, save: () => save, persist });
    cloudView = F.cloudScreen({ h, btn, header, show, rerender: () => { if (screen === 'cloud') rerender(); }, toast, t, cloud });
    packsView = F.packsScreen({ h, btn, header, rerender, toast, t, isOpen: () => screen === 'downloads', worldChanged });
    Object.assign(SCREENS, { home: ui.home, aircraft: ui.aircraft, airlines: ui.airlines, manage: ui.manage, career: ui.career, missions: ui.missions, school: ui.school, discovery: ui.discovery });
    /* redraw when something arrives from the server, unless the player is typing or flying */
    F.online.init({ save: () => save, persist, fresh, toast, apply: () => { apply('lang'); apply('quality'); apply('weather'); }, syncZones, airlineName: () => curAirline().name,
      redraw: () => { if (['profile', 'multi', 'news', 'home', 'manage'].includes(screen) && !F.multiScreen.busy()) rerender(); } });
    apply();
    $('rotGo').onclick = () => $('rotate').classList.add('off');
    const bar = $('progBar'), pct = $('progPct'), txt = $('loadTxt'); txt.textContent = t('loading') + ' · ' + t('version') + ' ' + F.brand.VERSION;
    if (!window.BABYLON) { txt.textContent = 'Babylon.js бор нашуд. Интернетро санҷед ва саҳифаро нав кунед. / Не удалось загрузить Babylon.js. / Babylon.js failed to load.'; return; }
    // the loading line runs from 0 to 100: it follows the real loading stages and reaches 100 only when the game is ready
    const load = { target: 5, shown: 0, at: performance.now() };
    let dem = false;
    const tick = now => {
      const step = Math.max(0, Math.min(0.1, (now - load.at) / 1000)) * 50; load.at = now;
      load.shown = Math.min(load.target, load.shown + step);
      bar.style.width = load.shown.toFixed(1) + '%'; pct.textContent = Math.floor(load.shown) + '%';
      if (load.shown < 100) return void requestAnimationFrame(tick);
      setTimeout(() => { $('loading').classList.add('hidden'); toast(t(dem ? 'realDem' : 'synthDem')); }, 350);
    };
    requestAnimationFrame(tick);
    const stage = n => { load.target = n; return new Promise(done => setTimeout(done, 60)); };
    setTimeout(async () => {
      try {
        await stage(12);
        /* website: the worker that keeps the files on the device should be in charge before the big ones are asked for */
        if (F.config.packed && location.protocol === 'https:' && navigator.serviceWorker) {
          try {
            const took = new Promise(done => navigator.serviceWorker.addEventListener('controllerchange', done, { once: true }));
            await navigator.serviceWorker.register('sw.js');
            if (!navigator.serviceWorker.controller) await Promise.race([took, new Promise(done => setTimeout(done, 2000))]);
          } catch (e) { console.warn('Offline copy: ' + e.message); }
        }
        geo.build();
        await stage(20);
        dem = await F.worlddata.load(); // surveyed terrain, roads, rivers, towns and city buildings shipped with the app
        try { if (F.earth) await F.earth.load(); } catch (e) { console.warn('World data: ' + e.message); } // the rest of the planet
        save.lz.forEach((r, i) => registerLZ(r, i + 1));
        await stage(35);
        world = F.createWorld($('view'), save.settings);
        await stage(45);
        terrain = F.terrain.create(world.scene, { quality: save.settings.quality, season: save.settings.season });
        F.flight.init(world, terrain);
        try { await packsView.boot(); } catch (e) { console.warn('Region packs: ' + e.message); } // after the surveyed data, which they refine
        F.showroom.init(world.engine, $('view'));
        F.terminal.init(world.engine, $('view'));
        F.menuScene.init(world, terrain, save.settings);
        map = F.createMap($('mapCanvas'), {
          onSelect: mapSelect, onAdd: addLZ,
          routes: () => { const out = save.mansur.routes.map(r => ({ a: airport(r.from), b: airport(r.to), saved: true }));
            if (mapFlight) out.push({ a: F.flight.cfg.from, b: F.flight.cfg.to }); else out.push({ a: airport(save.plan.from), b: airport(save.plan.to) }); return out; },
          traffic: () => { const out = []; if (F.flight.active) out.push({ lat: F.flight.s.lat, lon: F.flight.s.lon, hdg: F.flight.s.psi / geo.D2R, me: true });
            for (const p of F.net.players.values()) if (p.lat != null) out.push({ lat: p.lat, lon: p.lon, hdg: p.psi / geo.D2R, name: p.name }); for (const p of F.flight.traffic()) out.push({ lat: p.lat, lon: p.lon, hdg: p.hdg, name: p.callsign }); return out; }
        });
        bindMap();
        load.target = 55;
        F.net.onChange = type => {
          F.online.onNet(type);
          const c = F.net.chat[F.net.chat.length - 1], log = $('chatLog');
          if (screen === 'multi' && type !== 'state') {
            if (type === 'status' || !F.multiScreen.busy()) rerender();
            else if (type === 'chat' && log) { log.append(h('div', {}, c.name + ': ' + c.text)); log.scrollTop = 1e6; } // the player is typing: do not redraw under them
          }
          if (type === 'chat' && F.flight.active && screen === 'none') toast('💬 ' + c.name + ': ' + c.text);
        };
        let last = performance.now(), loaded = false, idle = 0;
        world.engine.runRenderLoop(() => {
          const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
          let hangar = false;
          try {
          if (F.flight.active) F.flight.frame(dt);
          else if (loaded && F.showroom.active) { hangar = true; F.showroom.frame(dt); }
          else if (loaded && F.terminal.active) { hangar = true; F.terminal.frame(dt); }
          else F.menuScene.frame(dt, loaded);
          } catch (e) { window.fstError(e.message + ' | ' + String(e.stack || '').split('\n').slice(0, 3).join(' ').replace(/https?:\/\/[^ )]*\//g, '')); } // keep drawing even if one part fails
          if (!hangar) world.scene.render();
          if (!loaded) {
            load.target = Math.max(load.target, 55 + Math.round((terrain.progress || 0) * 40));
            if (terrain.ready) { loaded = true; load.target = 100; show('home'); F.online.start(); cloud.sync().then(() => { if (screen === 'home') show('home'); }, () => {}); }
          }
          if (!$('mapWrap').classList.contains('hidden') && F.net.status === 'online') map.draw();
        });
        document.addEventListener('visibilitychange', () => { if (document.hidden) cloud.changed(0); else cloud.sync().catch(() => {}); if (document.hidden && F.flight.active && screen === 'none') pause('pause'); });
      } catch (err) { txt.textContent = 'Хато / Ошибка: ' + err.message; throw err; }
    }, 60);
  }
  function bindMap() {
    $('mapClose').onclick = closeMap;
    $('mapGlobe').onclick = () => { const flying = mapFlight; if (flying) { $('mapWrap').classList.add('hidden'); mapFlight = false; } openGlobe(flying); }; $('mapZin').onclick = () => map.zoom(1.5); $('mapZout').onclick = () => map.zoom(0.67);
    $('mapTj').onclick = () => map.focus(38.7, 71, Math.min($('mapCanvas').clientWidth / 9.5, $('mapCanvas').clientHeight / 6));
    $('mapLz').onclick = () => { if (mapFlight) return; map.addMode = !map.addMode; toast(map.addMode ? t('addLZ') + ': ' + t('lzMode') : '✕'); };
    $('mapSearch').oninput = () => {
      const hits = $('mapHits'); hits.textContent = '';
      for (const r of map.search($('mapSearch').value)) hits.append(btn((r.kind === 'airport' ? '🛬 ' : r.kind === 'lake' ? '💧 ' : '📍 ') + r.o.name[F.lang], () => { hits.textContent = ''; $('mapSearch').blur(); map.focus(r.o.lat, r.o.lon, 650); map.select(r.o); mapSelect(r.kind === 'lake' ? null : r); }));
    };
    window.addEventListener('resize', () => { if (!$('mapWrap').classList.contains('hidden')) map.draw(); });
  }

  F.app = { openMap, openGlobe, pause, refuel, addFuel, persist, achieve, landed, crashed, discover, lessonDone, flyMission, show, getSave: () => save, launch };
  boot();
})();
