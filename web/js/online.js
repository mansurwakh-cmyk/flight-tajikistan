/* online.js — the account on this device: connecting, progress sync, cloud save, news and error reports.
   The game never needs any of this to fly. Money and aircraft of a signed-in player are decided by the server:
   the game applies each transaction at once (so it works offline), queues it, and then takes the server's answer. */
(function (G) {
  'use strict';
  const F = G.FST, geo = F.geo, E = F.economy, net = F.net;
  const platform = (G.Capacitor && G.Capacitor.getPlatform && G.Capacitor.getPlatform()) || 'web';
  /* everything that is the player's progress (settings and connection details stay with the device) */
  const PROGRESS = ['money', 'xp', 'owned', 'rented', 'selected', 'airline', 'rep', 'mansur', 'missions', 'ach', 'history', 'flights', 'lz', 'friends', 'paint', 'custom', 'condition', 'minutes', 'km', 'plan'];
  const O = F.online = { platform, conflict: null, linking: null, catalog: null, recovery: null, lastError: '' };
  net.platform = platform;

  let api = null, flushing = false, uploadTimer = 0, retry = 5000, nextTry = 0, busy = false, stopped = false;
  const save = () => api.save();
  const copy = v => JSON.parse(JSON.stringify(v));
  const store = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }, del: k => { try { localStorage.removeItem(k); } catch (e) { /* no storage */ } } };
  const KEEP = 'fst-progress-'; // the progress of an account that is not the one in use
  const redraw = () => api && api.redraw();

  /* ---------- addresses ---------- */
  const sameOrigin = () => (platform === 'web' && /^https?:$/.test(location.protocol) ? location.protocol + '//' + location.host : '');
  const isLocal = host => /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(host);
  /* the server's address as https://host[/path]; '' when there is none or it would send data unencrypted */
  O.base = function () {
    let raw = String((save().mp.url || F.config.server || sameOrigin()) || '').trim().replace(/\/+$/, '');
    if (!raw) return '';
    if (!/^[a-z]+:\/\//i.test(raw)) raw = 'https://' + raw;
    raw = raw.replace(/^ws(s?):/i, 'http$1:');
    try { const u = new URL(raw); if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLocal(u.host))) return ''; } catch (e) { return ''; }
    return raw;
  };
  const socketUrl = () => O.base().replace(/^http/, 'ws');

  /* ---------- the money rules, on this device ---------- */
  O.env = () => ({ aircraft: id => F.aircraft.find(a => a.id === id) || null, airport: id => geo.airports.find(a => a.id === id) || (F.earth && F.earth.airport(id)) || null, missions: F.missions, stages: F.stages, daily: F.daily, achievements: F.achievements, haversine: geo.haversine });
  const uid = () => { const b = new Uint8Array(9); (G.crypto || {}).getRandomValues ? G.crypto.getRandomValues(b) : b.forEach((x, i) => b[i] = Math.random() * 256); return [...b].map(x => x.toString(16).padStart(2, '0')).join(''); };
  const queue = () => { const s = save(); if (!s.queues[s.owner]) s.queues[s.owner] = []; return s.queues[s.owner]; };
  /* apply one transaction: { ok, info } or { error }. Signed-in progress is also queued for the server. */
  O.econ = function (tx) {
    const r = E.apply(save(), tx, O.env());
    if (r.error) return r;
    if (save().owner) queue().push(Object.assign({ uid: uid() }, copy(tx)));
    api.persist(); O.flush();
    return r;
  };

  const mine = () => !!net.account && net.status === 'online' && save().owner === net.account.me.id;
  /* take the server's figures, then repeat what it has not seen yet. Routes and ticket price are the player's plans. */
  function adopt(wallet) {
    if (!wallet) return;
    const s = save(), routes = s.mansur.routes, price = s.mansur.price;
    E.put(s, wallet); s.mansur.routes = routes; s.mansur.price = price;
    const env = O.env(); for (const tx of queue()) E.apply(s, tx, env);
    api.persist(true);
  }
  O.flush = function () {
    if (flushing || !mine()) return Promise.resolve();
    const q = queue(); if (!q.length) return Promise.resolve();
    flushing = true;
    const owner = save().owner, batch = q.slice(0, 100);
    return net.request('econ', { txs: batch }).then(r => {
      flushing = false;
      const sent = new Set(batch.map(t => t.uid)); save().queues[owner] = (save().queues[owner] || []).filter(t => !sent.has(t.uid));
      if (save().owner !== owner) return api.persist();
      net.account.wallet = r.wallet; adopt(r.wallet);
      if (r.rejected.length) api.toast(F.t('txRejected') + ' (' + r.rejected.length + ')');
      redraw();
      return O.flush();
    }, () => { flushing = false; });
  };

  /* ---------- switching accounts without losing anyone's progress ---------- */
  const progress = s => { const out = {}; for (const k of PROGRESS) out[k] = copy(s[k]); return out; };
  const meaningful = s => s.flights > 0 || s.xp > 0 || s.money !== 12000000 || s.owned.length > 1 || s.custom.length > 0 || s.lz.length > 0 || s.missions.length > 0;
  O.meaningful = () => meaningful(save());
  function load(p) { const s = save(), fresh = api.fresh(); for (const k of PROGRESS) s[k] = copy(p && p[k] !== undefined ? p[k] : fresh[k]); s.mansur = Object.assign(fresh.mansur, s.mansur); }
  /* after this, the progress on the screen is the signed-in account's */
  function switchOwner(account) {
    const s = save(), id = account.me.id;
    if (s.owner === id) return;
    const before = JSON.stringify(s.lz);
    if (s.owner) { // another account's progress is on the screen: put it aside and bring this account's
      store.set(KEEP + s.owner, progress(s)); load(store.get(KEEP + id)); s.dirty = 0;
    } else if (account.wallet) { // the account has its own money already
      if (meaningful(s)) { store.set(KEEP + 'local', progress(s)); api.toast(F.t('localKept')); }
      load(store.get(KEEP + id)); s.dirty = 0;
    } // otherwise the device's own, never-synced progress becomes this account's
    s.owner = id; if (!s.queues[id]) s.queues[id] = [];
    if (JSON.stringify(s.lz) !== before) api.syncZones();
  }

  /* ---------- cloud save (everything, not only money) ---------- */
  const cloudData = () => Object.assign({ v: 1, settings: copy(save().settings) }, progress(save()));
  const version = () => save().sync[save().owner];
  O.upload = function (manual) {
    clearTimeout(uploadTimer);
    if (!mine()) { if (manual) api.toast(F.t('offline')); return Promise.resolve(); }
    if (O.conflict && !manual) return Promise.resolve();
    const owner = save().owner, data = cloudData();
    save().dirty = 0;
    return net.request('save_put', { data, base: version() || 0 }).then(r => {
      if (r.conflict) { save().dirty = 1; O.conflict = { version: r.version, at: r.at }; api.toast(F.t('cloudConflict')); }
      else { save().sync[owner] = r.version; O.conflict = null; O.syncedAt = r.at; if (manual) api.toast(F.t('cloudSaved')); }
      api.persist(true); redraw();
    }, e => { save().dirty = 1; if (manual) api.toast(F.t('e_' + e.message)); });
  };
  /* "keep this phone": write over the cloud copy (the server keeps the one before) */
  O.keepDevice = function () { const c = O.conflict; if (!c) return Promise.resolve(); save().sync[save().owner] = c.version; O.conflict = null; return O.upload(true); };
  O.download = function () {
    if (!mine()) return Promise.resolve(api.toast(F.t('offline')));
    const owner = save().owner;
    return net.request('save_get').then(r => {
      if (!r.data || !Array.isArray(r.data.owned) || !Array.isArray(r.data.lz)) return api.toast(F.t('noCloud'));
      const s = save(), before = JSON.stringify(s.lz);
      store.set('fst-save-v1-backup', s);
      for (const k of PROGRESS) if (r.data[k] !== undefined) s[k] = k === 'mansur' || k === 'plan' ? Object.assign({}, s[k], r.data[k]) : r.data[k];
      if (r.data.settings) Object.assign(s.settings, r.data.settings);
      s.sync[owner] = r.version; s.dirty = 0; O.conflict = null; O.syncedAt = r.at;
      adopt(net.account.wallet); api.persist(true); api.apply();
      if (JSON.stringify(s.lz) !== before) api.syncZones();
      api.toast(F.t('cloudLoaded')); redraw();
    }, e => api.toast(F.t('e_' + e.message)));
  };
  function cloud(cloudVersion, hadLocal) {
    if (!cloudVersion) return O.upload();
    if (cloudVersion === version()) return save().dirty ? O.upload() : null;
    /* another device wrote since this one last looked. Take it only when nothing here would be lost. */
    if (!hadLocal || (!save().dirty && version() !== undefined)) return O.download();
    O.conflict = { version: cloudVersion }; api.toast(F.t('cloudConflict'));
  }
  /* called after every change of the save */
  O.changed = function () {
    if (!save().owner) return;
    save().dirty = 1; clearTimeout(uploadTimer);
    uploadTimer = setTimeout(() => { if (F.flight.active) return O.changed(); O.upload(); }, 20000);
  };

  /* ---------- connecting ---------- */
  function signedIn(account) {
    const s = save();
    stopped = false; retry = 5000; O.lastError = '';
    s.mp.token = account.token; s.mp.name = s.mp.account = account.name;
    switchOwner(account); const hadLocal = meaningful(s);
    if (account.recovery) O.recovery = { code: account.recovery, id: account.me.id };
    if (account.otherAccount) O.recovery = { code: account.otherAccount.recovery, id: account.otherAccount.id, other: true };
    api.persist(true);
    /* an account without a wallet starts from the progress on the screen; what was queued is already part of it */
    const queued = queue().length;
    const wallet = account.wallet ? Promise.resolve(account.wallet)
      : net.request('econ_import', meaningful(s) ? { state: E.pick(s) } : {}).then(r => { queue().splice(0, queued); account.imported = r.imported; return r.wallet; });
    return wallet.then(w => {
      account.wallet = w;
      if (queue().length) return O.flush(); // the server has not seen these yet: send them, then take its figures
      adopt(w);
    }).then(() => cloud(account.saveVersion, hadLocal)).catch(() => {}).then(() => {
      api.persist(true);
      redraw();
      return account;
    });
  }
  const failed = e => {
    O.lastError = e.message;
    if (e.message === 'badToken') { save().mp.token = ''; stopped = true; api.persist(true); }
    if (e.message === 'suspended' || e.message === 'deletedAccount') stopped = true;
    throw e;
  };
  /* mode: resume | guest | google | login | register | recover | link_start | link_finish */
  O.connect = function (mode, extra) {
    const url = socketUrl(); if (!url) return Promise.reject(new Error('badUrl'));
    const s = save(); busy = true; stopped = false;
    return net.connect(url, Object.assign({ mode, name: s.mp.name, token: s.mp.token, room: s.mp.room || 'tj', airline: api.airlineName(), platform }, extra)).then(r => {
      busy = false;
      if (r && r.conflict) return r;
      if (mode === 'link_start') return r;
      return signedIn(net.account).then(() => net.account);
    }, e => { busy = false; return failed(e); });
  };
  /* results of net.google / net.register / net.linkFinish on an open connection */
  const finish = p => p.then(r => (r.conflict ? r : signedIn(r)), failed);
  O.register = (name, password) => (net.status === 'online' ? finish(net.register(name, password)) : O.connect('register', { name, password }));

  /* Google, through the phone's browser */
  O.googleStart = function () {
    const go = net.status === 'online' ? net.linkStart() : O.connect('link_start');
    return go.then(r => { O.linking = { link: r.link, key: r.key, url: O.base() + r.path }; redraw(); O.openPage(O.linking.url); return O.linking; });
  };
  O.openPage = url => { try { G.open(url, '_blank', 'noopener'); } catch (e) { /* the address is shown to copy */ } };
  O.googleFinish = function (pin, use) {
    const l = O.linking; if (!l) return Promise.reject(new Error('linkExpired'));
    const done = r => { if (!r.conflict) O.linking = null; return r; };
    if (net.status === 'online') return finish(net.linkFinish(l.link, l.key, pin, use)).then(done);
    /* the connection dropped while the browser was in front: sign back in first, so the guest account is the one linked */
    const args = { link: l.link, key: l.key, pin, use };
    if (save().mp.token) return O.connect('resume').then(() => O.googleFinish(pin, use));
    return O.connect('link_finish', args).then(done);
  };
  O.googleCancel = () => { O.linking = null; redraw(); };

  O.signOut = function () {
    const token = save().mp.token, bye = net.status === 'online' ? net.request('logout', { token }).catch(() => {}) : Promise.resolve();
    return O.upload().then(() => bye).then(() => {
      save().mp.token = ''; save().mp.account = ''; O.conflict = O.linking = O.recovery = null; stopped = true; clearTimeout(uploadTimer);
      net.disconnect(); api.persist(true); api.toast(F.t('signedOut')); redraw();
    });
  };
  O.deleteAccount = function (confirm) {
    const id = save().owner;
    return net.request('delete_account', { confirm }).then(() => {
      const s = save(); delete s.queues[id]; delete s.sync[id]; store.del(KEEP + id);
      s.owner = ''; s.mp.token = ''; s.mp.account = ''; O.conflict = O.linking = O.recovery = null; stopped = true; clearTimeout(uploadTimer);
      net.disconnect(); api.persist(true); api.toast(F.t('accountDeleted')); redraw();
    });
  };
  O.disconnect = () => { stopped = true; net.disconnect(); redraw(); };

  /* keep a signed-in device connected, waiting longer after each failure */
  function tick() {
    if (stopped || busy || O.linking || net.status !== 'offline' || !save().mp.token || !O.base() || Date.now() < nextTry) return;
    if (G.navigator && G.navigator.onLine === false) return;
    nextTry = Date.now() + retry;
    O.connect('resume').then(() => O.fetchCatalog()).catch(() => { retry = Math.min(retry * 2, 120000); nextTry = Date.now() + retry; redraw(); });
  }
  O.onNet = function (type) {
    if (type === 'kicked') { stopped = true; api.toast(F.t(net.kicked === 'suspended' ? 'e_suspended' : 'e_kicked')); }
    else if (type === 'catalog') O.fetchCatalog();
    else if (type === 'invite' && net.invite) api.toast(net.invite.from + ' → ' + F.t('invitedYou'));
  };

  /* ---------- news and published content ---------- */
  const okText = (v, n) => String(v == null ? '' : v).slice(0, n);
  function applyCatalog(cat) {
    O.catalog = cat;
    for (const row of cat.aircraft || []) {
      const d = Object.assign({}, row); delete d.base; delete d.id;
      let a = F.aircraft.find(x => x.id === row.id);
      if (!a) { const base = F.aircraft.find(x => x.id === row.base); if (!base) continue; a = Object.assign({}, base, { id: row.id, added: true }); F.aircraft.push(a); }
      a.hidden = false; Object.assign(a, d);
    }
    for (const r of cat.airport || []) if (!geo.airports.some(a => a.id === r.id) && Number.isFinite(r.lat) && Number.isFinite(r.lon)) geo.addAirport({ id: r.id, icao: '—', iata: '—', lat: r.lat, lon: r.lon, elev: r.elev, hdg: r.hdg, len: r.len, width: r.len < 1500 ? 30 : 45, type: r.type, name: r.name, city: r.city || '' });
    const known = id => geo.airports.some(a => a.id === id);
    for (const m of cat.mission || []) if (known(m.from) && known(m.to) && F.aircraft.some(a => a.id === m.ac) && !(m.endsAt && m.endsAt < Date.now())) {
      const i = F.missions.findIndex(x => x.id === m.id), v = Object.assign({}, m, { desc: m.desc || m.name }); if (i < 0) F.missions.push(v); else F.missions[i] = v;
    }
    for (const a of cat.airline || []) if (!F.airlines.some(x => x.id === a.id) && !a.hidden) F.airlines.push({ id: a.id, name: a.name, code: a.code, cc: F.countries[a.cc] ? a.cc : 'TJ', c1: a.c1, c2: a.c2, shape: a.shape || 'wing', style: a.style || 'wave', tail: a.tail || 'emblem', fleet: [] });
  }
  O.news = () => ((O.catalog && O.catalog.news) || []).map(n => ({ id: n.id, kind: okText(n.kind, 20), title: okText(n.title, 100), body: okText(n.body, 1000), created: n.created }));
  O.unread = () => O.news().filter(n => n.id > (save().mp.newsSeen || 0)).length;
  O.markRead = () => { const top = Math.max(0, ...O.news().map(n => n.id)); if (top > (save().mp.newsSeen || 0)) { save().mp.newsSeen = top; api.persist(true); } };
  O.fetchCatalog = function () {
    const base = O.base(); if (!base) return Promise.resolve();
    return fetch(base + '/api/catalog', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(cat => {
      if (!cat || !Array.isArray(cat.news)) return;
      const before = O.unread(); applyCatalog(cat); store.set('fst-catalog', cat);
      if (O.unread() > before) api.toast('📰 ' + O.news()[0].title);
      if (!F.flight.active) redraw();
    }).catch(() => {});
  };

  /* ---------- error reports: the message and where it happened, nothing about the player ---------- */
  const seen = new Set(), WAITING = 'fst-reports';
  const send = r => fetch(O.base() + '/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r), keepalive: true });
  F.report = function (category, message, detail) {
    const clean = v => String(v == null ? '' : v).replace(/(https?|capacitor|file):\/\/[^\s)]*\//g, '');
    const r = { category, message: clean(message).slice(0, 300), detail: clean(detail).slice(0, 1500), version: F.brand.VERSION, platform };
    const key = category + r.message; if (!r.message || seen.has(key) || seen.size >= 12) return; seen.add(key);
    const later = () => { const list = store.get(WAITING) || []; list.push(r); store.set(WAITING, list.slice(-10)); };
    if (!api || !O.base()) return later();
    send(r).catch(later);
  };
  function flushReports() {
    const list = store.get(WAITING); if (!list || !list.length || !O.base()) return;
    store.del(WAITING); for (const r of list) send(r).catch(() => { const l = store.get(WAITING) || []; l.push(r); store.set(WAITING, l.slice(-10)); });
  }
  O.feedback = function (text) {
    if (!O.base()) return Promise.reject(new Error('badUrl'));
    return send({ kind: 'feedback', text, token: save().mp.token || undefined, version: F.brand.VERSION, platform }).then(r => { if (!r.ok) throw new Error('server'); });
  };

  /* app: { save, persist(quiet), fresh, toast, redraw, apply, syncZones, airlineName } */
  O.init = function (app) {
    api = app;
    const cached = store.get('fst-catalog'); if (cached) applyCatalog(cached);
  };
  O.start = function () {
    flushReports(); O.fetchCatalog(); tick(); setInterval(tick, 3000);
    G.addEventListener('online', () => { nextTry = 0; retry = 5000; });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { nextTry = 0; tick(); } else if (mine() && save().dirty) O.upload(); });
  };
})(window);
