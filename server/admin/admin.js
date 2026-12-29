/* Administration dashboard. It only shows what the server returns; every permission is checked by the server.
   Text from players is always inserted as text, never as HTML. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  let token = sessionStorage.getItem('fst-admin') || '', me = null, clientId = '', pending = null, tab = 'overview', range = { key: '30d' }, timer = 0;

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const k in attrs || {}) { const v = attrs[k]; if (k === 'on') el.onclick = v; else if (k === 'change') el.onchange = v; else if (k === 'class') el.className = v; else if (k === 'value') el.value = v; else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v); }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c);
    return el;
  }
  const btn = (label, fn, cls) => h('button', { type: 'button', class: cls || '', on: fn }, label);
  const table = (head, rows, empty) => rows.length ? h('table', {}, h('tr', {}, head.map(x => h('th', {}, x))), rows.map(r => h('tr', {}, r.map(c => h('td', {}, c))))) : h('p', { class: 'dim' }, empty || 'Ҳоло маълумот нест.');
  const card = (title, ...kids) => h('section', { class: 'card' }, title ? h('h2', {}, title) : null, kids);
  const when = t => (t ? new Date(t).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '—');
  const toast = text => { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(t.timer); t.timer = setTimeout(() => { t.hidden = true; }, 3500); };
  const ERRORS = { forbidden: 'Иҷозат нест', notAdmin: 'Ин ҳисоб администратор нест', badGoogleToken: 'Google тасдиқ нашуд', googleNotConfigured: 'Google дар сервер танзим нашудааст', notAllowed: 'Ин амал мумкин нест', needsGoogle: 'Ин бозингар аввал бояд бо Google ворид шавад', noSuchPlayer: 'Бозингар ёфт нашуд', reasonRequired: 'Сабабро нависед', badData: 'Маълумот нодуруст', tooManyAttempts: 'Кӯшишҳо зиёд, баъдтар' };

  async function api(path, body) {
    const res = await fetch('/api/admin/' + path, { method: body ? 'POST' : 'GET', headers: Object.assign(body ? { 'Content-Type': 'application/json' } : {}, token ? { Authorization: 'Bearer ' + token } : {}), body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    if (data.error === 'reauth') return new Promise((resolve, reject) => { pending = { resolve: () => api(path, body).then(resolve, reject), reject }; $('reauth').hidden = false; });
    if (data.error === 'signIn') { signOut(); }
    throw Object.assign(new Error(data.error || 'server'), { why: data.why });
  }
  const fail = e => toast((ERRORS[e.message] || e.message) + (e.why ? ': ' + e.why : ''));
  const act = (p, done) => p.then(() => { toast('Иҷро шуд'); done(); }, fail);

  /* ---------- sign-in ---------- */
  async function credential(r) {
    try {
      if (pending) { await api('reauth', { idToken: r.credential }); const p = pending; pending = null; $('reauth').hidden = true; return p.resolve(); }
      const res = await api('login', { idToken: r.credential }); token = res.token; sessionStorage.setItem('fst-admin', token); me = res.me; open_();
    } catch (e) { $('signerr').textContent = ERRORS[e.message] || e.message; fail(e); }
  }
  function signOut() { token = ''; me = null; sessionStorage.removeItem('fst-admin'); $('app').hidden = true; $('signin').hidden = false; clearInterval(timer); }
  async function google() {
    const cfg = await (await fetch('/api/config')).json(); clientId = cfg.googleClientId;
    if (!clientId) { $('signerr').textContent = 'Google дар сервер танзим нашудааст: GOOGLE_CLIENT_IDS-ро гузоред (server/README.md).'; return; }
    const ready = () => { if (!window.google) return setTimeout(ready, 200); window.google.accounts.id.initialize({ client_id: clientId, callback: credential }); for (const id of ['gbutton', 'gbutton2']) window.google.accounts.id.renderButton($(id), { theme: 'filled_blue', size: 'large', shape: 'pill' }); };
    ready();
  }

  /* ---------- views ---------- */
  const TABS = [['overview', 'Омор', ''], ['activity', 'Фаъолият', ''], ['players', 'Бозингарон', 'players'], ['reports', 'Шикоятҳо', 'reports'], ['errors', 'Хатогиҳо', 'reports'], ['content', 'Мундариҷа', 'content'], ['news', 'Хабарҳо', 'news'], ['admins', 'Админҳо', 'super'], ['audit', 'Журнал', 'super']];
  const allowed = p => !p || me.role === 'super' || me.perms.includes(p);
  function open_() {
    $('signin').hidden = true; $('app').hidden = false; $('who').textContent = me.name + ' · ' + (me.role === 'super' ? 'SUPER ADMIN' : 'admin');
    show(tab); clearInterval(timer); timer = setInterval(() => { if (tab === 'overview' && !document.hidden) show('overview', true); }, 15000);
  }
  async function show(name, quiet) {
    tab = name; const nav = $('nav'); nav.textContent = '';
    for (const [id, label, perm] of TABS) if (allowed(perm)) nav.append(btn(label, () => show(id), id === tab ? 'on' : ''));
    try { const nodes = await VIEWS[name](); if (tab === name) { $('view').textContent = ''; $('view').append(...[].concat(nodes)); } } catch (e) { if (!quiet) fail(e); }
  }

  const tile = (label, value) => h('div', { class: 'tile' }, h('small', {}, label), h('b', {}, String(value)));
  const chart = (title, values, labels) => {
    const max = Math.max(1, ...values), total = values.reduce((a, b) => a + b, 0);
    return card(title + ' · ' + (total ? 'ҳадди аксар ' + Math.max(...values) : 'холӣ'),
      h('div', { class: 'bars' }, values.map((v, i) => { const b = h('i', { title: labels[i] + ': ' + v }); b.style.height = v / max * 100 + '%'; return b; })),
      h('div', { class: 'axis' }, h('span', {}, labels[0]), h('span', {}, labels[labels.length - 1])));
  };
  const dayName = d => new Date(d * 864e5).toISOString().slice(5, 10);
  const top = (title, rows) => { const max = Math.max(1, ...rows.map(r => r.n)); return card(title, table(['Ном', '', 'Шумора'], rows.map(r => { const bar = h('i'); bar.style.width = r.n / max * 100 + '%'; return [r.name, h('div', { class: 'meter' }, bar), String(r.n)]; }))); };

  const VIEWS = {
    async overview() {
      let q = '';
      if (range.today != null) {
        const t = range.today, map = { today: [t, t], yesterday: [t - 1, t - 1], '7d': [t - 6, t], '30d': [t - 29, t] };
        const [from, to] = range.key === 'custom' ? [range.from, range.to] : map[range.key]; q = '?from=' + from + '&to=' + to;
      }
      const s = await api('stats' + q); range.today = s.today;
      const T = s.totals, labels = s.days.map(dayName);
      const iso = d => new Date(d * 864e5).toISOString().slice(0, 10), from = h('input', { type: 'date', value: iso(s.from) }), to = h('input', { type: 'date', value: iso(s.to) });
      return [
        h('div', { class: 'row' }, [['today', 'Имрӯз'], ['yesterday', 'Дирӯз'], ['7d', '7 рӯз'], ['30d', '30 рӯз']].map(([k, l]) => btn(l, () => { range.key = k; show('overview'); }, range.key === k ? 'on' : '')),
          from, to, btn('Фосила', () => { range.key = 'custom'; range.from = Math.floor(Date.parse(from.value) / 864e5); range.to = Math.floor(Date.parse(to.value) / 864e5); show('overview'); }, range.key === 'custom' ? 'on' : '')),
        h('div', { class: 'tiles' }, tile('Ҳамагӣ бозингарон', T.users), tile('Ҳоло онлайн', T.online), tile('Меҳмонони бе ҳисоб (v2)', T.guestsOnline), tile('Фаъол имрӯз', T.activeToday), tile('Нав имрӯз', T.newToday), tile('Фаъол дар ҳафта', T.wau), tile('Фаъол дар моҳ', T.mau),
          tile('Парвозҳо', T.flights), tile('Аз онҳо тасдиқшуда', T.verifiedFlights), tile('Соатҳои парвоз', T.flightHours), tile('Ҳавопаймоҳои харидашуда', T.aircraftOwned), tile('Ширкатҳо', T.airlines), tile('Ширкатҳои фаъол (30 рӯз)', T.activeAirlines), tile('Сессияҳои онлайн (фосила)', T.sessions), tile('Миёнаи сессия, дақиқа', T.avgSessionMin)),
        h('div', { class: 'grid2' }, chart('Бозингарони фаъол дар як рӯз', s.series.dau, labels), chart('Қайдшавиҳо', s.series.registrations, labels), chart('Парвозҳо', s.series.flights, labels), top('Платформаҳо', s.platforms),
          top('Ҳавопаймоҳои маъмул', s.popular.aircraft), top('Фурудгоҳҳои маъмул', s.popular.airports), top('Хатсайрҳои маъмул', s.popular.routes))];
    },
    async activity() {
      const d = await api('activity');
      return card('Фаъолияти охирин', table(['Вақт', 'Ҳодиса', 'Бозингар', 'Тафсил'], d.events.map(e => [when(e.at), e.type, e.name ? e.name + ' · ' + e.id : '—', e.detail || ''])));
    },
    async players() {
      const q = h('input', { placeholder: 'FST-…, ном ё email', value: VIEWS.query || '' }), out = h('div');
      const search = async () => {
        VIEWS.query = q.value;
        try { const d = await api('players?q=' + encodeURIComponent(q.value)); out.textContent = ''; out.append(card('', table(['ID', 'Ном', 'Email', 'Платформа', 'Ҳолат', 'Охирин даромад', ''], d.players.map(p => [p.id, (p.online ? '● ' : '') + p.name, p.email || '—', p.platform || '—', p.status + (p.role !== 'player' ? ' · ' + p.role : ''), when(p.lastLogin), btn('Кушодан', () => detail(p.id))]), 'Ҳеҷ кас ёфт нашуд.'))); } catch (e) { fail(e); }
      };
      async function detail(id) {
        try {
          const d = await api('players/' + id), p = d.player; out.textContent = '';
          const reason = h('input', { placeholder: 'Сабаби боздоштан', maxlength: 200 });
          out.append(card(p.name + ' · ' + p.id,
            h('p', {}, ['Ҳолат: ' + p.status + (p.statusReason ? ' (' + p.statusReason + ')' : ''), 'Нақш: ' + p.role, 'Google: ' + (p.google ? p.email || 'ҳа' : 'не'), 'Платформа: ' + (p.platform || '—'), 'Сатҳ ' + p.level, p.flights + ' парвоз', p.minutes + ' дақ', p.km + ' км', p.money == null ? 'ҳамён нест' : '$' + p.money.toLocaleString('en-US') + (p.imported ? ' (аз дастгоҳ гирифта шуда)' : ''), 'Ширкат: ' + (p.company || '—'), 'Сохта шуд: ' + when(p.joined)].map(x => h('div', {}, x))),
            h('p', {}, 'Ҳавопаймоҳо: ' + (p.owned.join(', ') || '—')),
            h('div', { class: 'row' }, p.status === 'active' ? [reason, btn('Боздоштан', () => { if (window.confirm('Ҳисоби ' + p.name + ' боздошта шавад?')) act(api('players/' + id + '/suspend', { reason: reason.value }), () => detail(id)); }, 'danger')]
              : p.status === 'suspended' ? btn('Барқарор кардан', () => { if (window.confirm('Ҳисоби ' + p.name + ' барқарор шавад?')) act(api('players/' + id + '/restore', {}), () => detail(id)); }, 'primary') : null, btn('‹ Рӯйхат', search))),
          card('Парвозҳо', table(['Вақт', 'Аз', 'Ба', 'Ҳавопаймо', 'Дақ', 'Км', 'Тасдиқ'], d.flights.map(f => [when(f.at), f.from, f.to, f.aircraft || '—', Math.round(f.minutes), Math.round(f.km), f.verified ? '✓' : '—']))),
          card('Шикоятҳо дар бораи ӯ', table(['Вақт', 'Аз кӣ', 'Матн', 'Ҳолат'], d.reports.map(r => [when(r.created), r.by || '—', r.text, r.status]))),
          card('Амалҳои админҳо', table(['Вақт', 'Админ', 'Амал', 'Тафсил'], d.history.map(r => [when(r.at), r.by || '—', r.action, r.detail || '']))));
        } catch (e) { fail(e); }
      }
      q.onkeydown = e => { if (e.key === 'Enter') search(); };
      search();
      return [h('div', { class: 'row' }, q, btn('Ҷустуҷӯ', search, 'primary')), out];
    },
    async reports() {
      const d = await api('reports');
      return card('Шикоят ва фикрҳо', table(['Вақт', 'Навъ', 'Аз кӣ', 'Дар бораи', 'Матн', 'Ҳолат'], d.reports.map(r => [when(r.created), r.kind === 'player' ? 'шикоят' : 'фикр', r.by || '—', r.target ? r.target + ' · ' + r.tid : '—', r.text, r.status === 'open' ? btn('Пӯшидан', () => act(api('reports/' + r.id + '/close', {}), () => show('reports'))) : 'пӯшида'])));
    },
    async errors() {
      const d = await api('errors');
      return card('Хатогиҳо ва садамаҳо', table(['Навъ', 'Паём', 'Версия', 'Платформа', 'Дараҷа', 'Шумора', 'Охирин'], d.errors.map(e => [e.category, h('details', {}, h('summary', {}, e.message), h('pre', {}, e.detail || '')), e.version, e.platform, e.severity, e.count, when(e.last)])));
    },
    async content() {
      const d = await api('catalog');
      const kind = h('select', {}, ['aircraft', 'airline', 'airport', 'mission', 'pack'].map(k => h('option', { value: k }, k))), id = h('input', { placeholder: 'id', maxlength: 20 }), json = h('textarea', { spellcheck: 'false' });
      const pub = h('input', { type: 'checkbox' });
      const SAMPLE = {
        aircraft: { base: 'dhc6', name: 'Номи нав', price: 7000000, seats: 19 }, airline: { name: 'Ширкати нав', code: 'NW', cc: 'TJ', c1: '#2450a4', c2: '#e8b93c', shape: 'wing', style: 'wave', tail: 'emblem' },
        airport: { name: { tj: 'Майдони нав', ru: 'Новая площадка', en: 'New field' }, lat: 38.7, lon: 69.1, elev: 900, hdg: 90, len: 1200, type: 'field' },
        mission: { name: { tj: 'Супориши нав', ru: 'Новое задание', en: 'New mission' }, from: 'DYU', to: 'KQT', ac: 'dhc6', reward: 150000, xp: 150 },
        pack: { name: 'Бастаи минтақа', description: 'Тафсил', version: 1, files: [{ name: 'dem.bin', url: 'https://example.org/dem.bin', size: 1000, sha256: '0'.repeat(64) }] }
      };
      kind.onchange = () => { json.value = JSON.stringify(SAMPLE[kind.value], null, 2); }; kind.onchange();
      const edit = (k, e) => { kind.value = k; id.value = e.id; json.value = JSON.stringify(e.data, null, 2); pub.checked = e.published; id.scrollIntoView(); };
      const save = () => { let data; try { data = JSON.parse(json.value); } catch (e) { return toast('JSON нодуруст'); } act(api('catalog/' + kind.value + '/' + encodeURIComponent(id.value.trim()), { data, published: pub.checked }), () => show('content')); };
      const rows = Object.entries(d.catalog).flatMap(([k, list]) => list.map(e => [k, e.id, e.published ? 'нашр шуд' : 'сиёҳнавис', when(e.updated), h('div', { class: 'row' }, btn('Таҳрир', () => edit(k, e)), btn('Нест', () => { if (window.confirm('Нест карда шавад: ' + k + ' ' + e.id + '?')) act(api('catalog/' + k + '/' + e.id + '/delete', {}), () => show('content')); }, 'danger'))]));
      return [card('Тағйироти шумо', table(['Навъ', 'ID', 'Ҳолат', 'Вақт', ''], rows, 'Ҳоло ягон тағйирот нест. Мундариҷаи дохилии бозӣ поён оварда шудааст.')),
        card('Илова ё таҳрир', h('p', { class: 'dim' }, 'Ҳавопаймои нав модели яке аз мавҷудаҳоро (base) истифода мебарад. Барои пинҳон кардан: "hidden": true.'), h('div', { class: 'row' }, kind, id, h('label', {}, pub, ' нашр шавад'), btn('Захира', save, 'primary')), json),
        h('div', { class: 'grid2' }, card('Ҳавопаймоҳои дохилӣ', table(['ID', 'Ном', 'Нарх', 'Ҷой'], d.builtin.aircraft.map(a => [a.id, a.name, '$' + a.price.toLocaleString('en-US'), a.seats]))), card('Фурудгоҳҳои дохилӣ', table(['ID', 'Ном', 'Хати парвоз, м'], d.builtin.airport.map(a => [a.id, a.name, a.len]))), card('Супоришҳои дохилӣ', table(['ID', 'Ном', 'Мукофот'], d.builtin.mission.map(m => [m.id, m.name, m.reward]))))];
    },
    async news() {
      const d = await api('news');
      const kind = h('select', {}, [['news', 'хабар'], ['update', 'навсозӣ'], ['maintenance', 'корҳои техникӣ'], ['event', 'чорабинӣ']].map(([v, l]) => h('option', { value: v }, l))), title = h('input', { placeholder: 'Сарлавҳа', maxlength: 100 }), body = h('textarea', { maxlength: 1000, placeholder: 'Матн' });
      return [card('Хабари нав', h('div', { class: 'row' }, kind, title), body, h('div', { class: 'row' }, btn('Нашр кардан', () => act(api('news', { kind: kind.value, title: title.value, body: body.value }), () => show('news')), 'primary'))),
        card('Нашршуда', table(['Вақт', 'Навъ', 'Сарлавҳа', 'Матн', ''], d.news.map(n => [when(n.created), n.kind, n.title, n.body, btn(n.active ? 'Пинҳон' : 'Нишон додан', () => act(api('news/' + n.id, { active: !n.active }), () => show('news')))])))];
    },
    async admins() {
      const d = await api('admins');
      const player = h('input', { placeholder: 'FST-… ё email' }), role = h('select', {}, [['admin', 'admin'], ['super', 'super admin'], ['player', 'гирифтани ҳуқуқ']].map(([v, l]) => h('option', { value: v }, l)));
      const boxes = d.perms.map(p => { const c = h('input', { type: 'checkbox', value: p }); return [c, h('label', {}, c, ' ' + p)]; });
      return [card('Админҳо', table(['ID', 'Ном', 'Email', 'Нақш', 'Иҷозатҳо', 'Амалҳо', 'Охирин даромад'], d.admins.map(a => [a.id, a.name, a.email || '—', a.role, a.perms.join(', '), a.actions, when(a.lastLogin)]))),
        card('Додан ё гирифтани ҳуқуқ', h('p', { class: 'dim' }, 'Бозингар бояд ақаллан як бор бо Google ворид шуда бошад.'), h('div', { class: 'row' }, player, role, boxes.map(b => b[1]), btn('Татбиқ', () => act(api('admins', { player: player.value, role: role.value, perms: boxes.filter(b => b[0].checked).map(b => b[0].value) }), () => show('admins')), 'primary')))];
    },
    async audit() {
      const d = await api('audit');
      return card('Журнали амалҳо', table(['Вақт', 'Админ', 'Амал', 'Ба чӣ', 'Тафсил', 'IP'], d.audit.map(r => [when(r.at), r.by || '—', r.action, r.target || '', r.detail || '', r.ip || ''])));
    }
  };

  $('out').onclick = () => { api('logout', {}).catch(() => {}); signOut(); };
  $('cancelReauth').onclick = () => { $('reauth').hidden = true; if (pending) { pending.reject(new Error('reauth')); pending = null; } };
  google().catch(() => { $('signerr').textContent = 'network'; });
  if (token) api('me').then(r => { me = r.me; open_(); }, () => {});
})();
