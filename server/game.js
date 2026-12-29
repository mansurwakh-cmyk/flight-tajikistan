/* What signed-in players can do: sign-in, profiles, friends, shared airlines, cloud saves and the server-checked wallet. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const E = require('../web/js/economy.js');
const AIRPORT = /^[A-Z0-9]{3,7}$/;
const PRESETS = /^preset:[a-z]{2,12}$/;

module.exports = function (ctx) {
  const { db, auth, config, clients, send, toUser, gameData } = ctx;
  const { fail, clean, NAME, playerId, sha } = auth;

  /* ---------- wallet ---------- */
  const readWallet = id => { const r = db.get('SELECT * FROM wallets WHERE account_id = ?', id); if (!r) return null; const data = JSON.parse(r.data); return { state: data.state, applied: data.applied || [], days: data.days || {}, imported: r.imported }; };
  const writeWallet = (id, w) => db.run('INSERT INTO wallets (account_id,data,imported,updated) VALUES (?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET data = excluded.data, imported = excluded.imported, updated = excluded.updated',
    id, JSON.stringify({ state: w.state, applied: w.applied, days: w.days }), w.imported ? 1 : 0, Date.now());
  const newWallet = () => ({ state: E.fresh(), applied: [], days: {}, imported: 0 });
  const wallet = id => readWallet(id) || newWallet();

  /* ---------- views ---------- */
  const level = xp => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 150));
  const online = id => [...clients].find(c => c.account === id);
  const companyName = a => a.company_id ? db.value('SELECT name FROM companies WHERE id = ?', a.company_id) : null;
  function profile(a) {
    const w = readWallet(a.id), f = db.get('SELECT COUNT(*) n, COALESCE(SUM(minutes),0) minutes, COALESCE(SUM(km),0) km FROM flights WHERE account_id = ?', a.id);
    const s = w ? w.state : null, c = online(a.id);
    return { id: playerId(a.id), name: a.username, country: a.country, avatar: a.avatar, joined: a.created, lastLogin: a.last_login, online: !!c,
      level: level(s ? s.xp : 0), flights: Math.max(f.n, s ? s.flights : 0), minutes: Math.round(Math.max(f.minutes, s ? s.minutes : 0)), km: Math.round(Math.max(f.km, s ? s.km : 0)),
      owned: s ? s.owned : [], achievements: s ? s.ach : [], company: companyName(a) };
  }
  /* what only the player sees about themselves */
  const me = a => Object.assign(profile(a), { role: a.role, google: !!a.google_sub, email: a.email, password: !!a.pass_hash, recovery: !!a.recovery_hash });
  const summary = a => { const p = profile(a), w = readWallet(a.id); return { id: p.id, name: p.name, money: w ? w.state.money : null, owned: p.owned.length, flights: p.flights, level: p.level, created: p.joined, lastLogin: p.lastLogin }; };

  /* ---------- friends and blocks ---------- */
  function friendList(id) {
    const rows = db.all("SELECT f.other_id, f.state, a.username FROM friends f JOIN accounts a ON a.id = f.other_id WHERE f.account_id = ? AND a.status = 'active' ORDER BY a.username", id);
    return {
      friends: rows.filter(r => r.state === 'friend').map(r => { const c = online(r.other_id); return { name: r.username, id: playerId(r.other_id), online: !!c, room: c && c.ready && !/^p-/.test(c.room) ? c.room : null }; }),
      requests: rows.filter(r => r.state === 'request').map(r => r.username),
      blocked: db.all('SELECT a.username FROM blocks b JOIN accounts a ON a.id = b.other_id WHERE b.account_id = ?', id).map(r => r.username)
    };
  }
  const pushFriends = id => { if (online(id)) toUser(id, Object.assign({ t: 'friends' }, friendList(id))); };
  const pushAllFriendsOf = id => { for (const r of db.all("SELECT other_id FROM friends WHERE account_id = ? AND state = 'friend'", id)) pushFriends(r.other_id); };
  const blocked = (by, other) => !!db.get('SELECT 1 FROM blocks WHERE account_id = ? AND other_id = ?', by, other);
  const unlink = (a, b) => db.run('DELETE FROM friends WHERE (account_id = ? AND other_id = ?) OR (account_id = ? AND other_id = ?)', a, b, b, a);
  const putFriend = (a, b, state) => db.run('INSERT INTO friends (account_id,other_id,state) VALUES (?,?,?) ON CONFLICT(account_id,other_id) DO UPDATE SET state = excluded.state', a, b, state);
  const target = (u, m) => { const o = auth.find(m.name || m.id); if (!o || o.id === u.id) fail('noSuchPlayer'); return o; };

  /* ---------- shared airlines ---------- */
  function companyView(id) {
    const co = db.get('SELECT * FROM companies WHERE id = ?', id); if (!co) return null;
    const totals = db.get('SELECT COUNT(*) n, COALESCE(SUM(km),0) km FROM flights WHERE company_id = ?', id);
    return { name: co.name, code: co.code, invite: co.invite, owner: db.value('SELECT username FROM accounts WHERE id = ?', co.owner) || '',
      members: db.all('SELECT id, username FROM accounts WHERE company_id = ? ORDER BY id', id).map(a => ({ name: a.username, online: !!online(a.id), flights: db.value('SELECT COUNT(*) FROM flights WHERE company_id = ? AND account_id = ?', id, a.id) })),
      routes: db.all('SELECT r.from_id, r.to_id, a.username FROM routes r JOIN accounts a ON a.id = r.by_id WHERE r.company_id = ?', id).map(r => ({ from: r.from_id, to: r.to_id, by: r.username })),
      log: db.all('SELECT a.username by, f.from_id "from", f.to_id "to", f.km, f.at FROM flights f JOIN accounts a ON a.id = f.account_id WHERE f.company_id = ? ORDER BY f.id DESC LIMIT 20', id).reverse().map(r => Object.assign(r, { km: Math.round(r.km) })),
      km: Math.round(totals.km), flights: totals.n };
  }
  const pushCompany = id => { const view = id && companyView(id); if (!view) return; for (const r of db.all('SELECT id FROM accounts WHERE company_id = ?', id)) toUser(r.id, { t: 'company', company: view }); };
  function leaveCompany(u) {
    const id = u.company_id; if (!id) return;
    db.run('UPDATE accounts SET company_id = NULL WHERE id = ?', u.id);
    const next = db.value('SELECT id FROM accounts WHERE company_id = ? ORDER BY id LIMIT 1', id);
    if (!next) db.run('DELETE FROM companies WHERE id = ?', id); else { db.run('UPDATE companies SET owner = ? WHERE id = ? AND owner = ?', next, id, u.id); pushCompany(id); }
  }

  function recordFlight(u, f, verified, platform) {
    db.run('INSERT INTO flights (account_id,company_id,from_id,to_id,aircraft,minutes,km,verified,platform,at,day) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      u.id, u.company_id || null, f.from, f.to, f.aircraft || null, f.minutes, f.km, verified ? 1 : 0, platform || null, Date.now(), db.day());
    db.event('flight', u.id, f.from + ' → ' + f.to + (verified ? '' : ' (reported)'));
    pushCompany(u.company_id);
  }
  /* did the server itself see this flight? */
  const observed = (c, minutes, km) => !!c.seenFlight && c.seenFlight.seconds >= minutes * 60 * 0.6 && c.seenFlight.km >= km * 0.6;

  /* ---------- an incoming progress import: a one-time, clamped copy of what the device already had ---------- */
  function sanitise(raw, env) {
    const s = E.fresh(), num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d), list = (v, ok) => (Array.isArray(v) ? [...new Set(v)].filter(ok).slice(0, 60) : []);
    if (!raw || typeof raw !== 'object') fail('badRequest');
    const craft = id => !!env.aircraft(id), m = raw.mansur || {};
    s.money = num(raw.money, -1e8, 2e9, s.money); s.xp = num(raw.xp, 0, 1e7, 0); s.rep = num(raw.rep, 0, 100, 50);
    s.owned = list(raw.owned, craft); s.rented = list(raw.rented, craft);
    s.missions = list(raw.missions, id => env.missions.some(x => x.id === id)); s.ach = list(raw.ach, id => Object.prototype.hasOwnProperty.call(env.achievements, id));
    s.flights = Math.round(num(raw.flights, 0, 1e5, 0)); s.minutes = num(raw.minutes, 0, 1e7, 0); s.km = num(raw.km, 0, 1e8, 0);
    for (const [id, v] of Object.entries(raw.condition || {})) if (craft(id)) s.condition[id] = num(v, 0, 100, 100);
    s.mansur.price = num(m.price, 60, 180, 100); s.mansur.pilots = Math.round(num(m.pilots, 0, 99, 1)); s.mansur.crew = Math.round(num(m.crew, 0, 99, 2));
    for (const [id, v] of Object.entries(m.terminals || {})) if (env.airport(id)) s.mansur.terminals[id] = Math.round(num(v, 0, 5, 0));
    s.mansur.routes = (Array.isArray(m.routes) ? m.routes : []).filter(r => r && env.airport(r.from) && env.airport(r.to) && env.aircraft(r.ac)).slice(0, 40).map(r => ({ from: r.from, to: r.to, ac: r.ac, n: [1, 2, 3].includes(r.n) ? r.n : 1 }));
    return s;
  }

  const requests = {
    me(c, u) { return { me: me(u) }; },
    profile(c, u, m) { const o = m.name || m.id ? auth.find(m.name || m.id) : u; return o ? { profile: profile(o) } : fail('noSuchPlayer'); },
    set_profile(c, u, m) {
      if (m.name !== undefined && m.name !== u.username) {
        const name = clean(m.name, 20); if (!NAME.test(name)) fail('badName');
        const other = auth.byName(name); if (other && other.id !== u.id) fail('nameTaken');
        db.run('UPDATE accounts SET username = ?, username_key = ? WHERE id = ?', name, name.toLowerCase(), u.id); c.name = name;
      }
      if (m.country !== undefined) { const cc = clean(m.country, 2).toUpperCase(); if (cc && !/^[A-Z]{2}$/.test(cc)) fail('badRequest'); db.run('UPDATE accounts SET country = ? WHERE id = ?', cc || null, u.id); }
      if (m.avatar !== undefined) {
        const v = m.avatar == null ? null : String(m.avatar);
        if (v && !PRESETS.test(v) && !(v.length <= 40000 && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v))) fail('badImage');
        db.run('UPDATE accounts SET avatar = ? WHERE id = ?', v, u.id);
      }
      return { me: me(auth.byId(u.id)) };
    },

    friends(c, u) { return friendList(u.id); },
    friend_add(c, u, m) {
      const o = target(u, m);
      if (blocked(u.id, o.id)) fail('blocked');
      if (blocked(o.id, u.id)) return friendList(u.id); // a block is not announced to the blocked player
      const mine = db.value('SELECT state FROM friends WHERE account_id = ? AND other_id = ?', u.id, o.id);
      if (mine === 'request') { putFriend(u.id, o.id, 'friend'); putFriend(o.id, u.id, 'friend'); }
      else if (mine !== 'friend') { if (db.value("SELECT COUNT(*) FROM friends WHERE account_id = ? AND state = 'request'", o.id) >= 50) fail('tooMany'); db.run("INSERT OR IGNORE INTO friends (account_id,other_id,state) VALUES (?,?,'request')", o.id, u.id); }
      pushFriends(o.id); pushFriends(u.id); return friendList(u.id);
    },
    friend_remove(c, u, m) { const o = target(u, m); unlink(u.id, o.id); pushFriends(o.id); pushFriends(u.id); return friendList(u.id); },
    block(c, u, m) { const o = target(u, m); unlink(u.id, o.id); db.run('INSERT OR IGNORE INTO blocks (account_id,other_id) VALUES (?,?)', u.id, o.id); pushFriends(o.id); pushFriends(u.id); return friendList(u.id); },
    unblock(c, u, m) { const o = target(u, m); db.run('DELETE FROM blocks WHERE account_id = ? AND other_id = ?', u.id, o.id); return friendList(u.id); },
    report_player(c, u, m) {
      const o = target(u, m), text = clean(m.text, 500); if (text.length < 3) fail('badRequest');
      if (db.value('SELECT COUNT(*) FROM reports WHERE account_id = ? AND created > ?', u.id, Date.now() - 864e5) >= 10) fail('tooMany');
      db.run("INSERT INTO reports (kind,account_id,target_id,text,created) VALUES ('player',?,?,?,?)", u.id, o.id, text, Date.now()); db.event('report', u.id, playerId(o.id)); return {};
    },
    invite(c, u, m) {
      const o = target(u, m); if (db.value('SELECT state FROM friends WHERE account_id = ? AND other_id = ?', u.id, o.id) !== 'friend') fail('notAllowed');
      if (!online(o.id)) fail('offlinePlayer'); if (!c.ready) fail('badRequest');
      if (Date.now() - (c.lastInvite || 0) < 3000) fail('tooSoon'); c.lastInvite = Date.now();
      toUser(o.id, { t: 'invite', from: u.username, room: c.room }); return {};
    },

    company(c, u) { return { company: u.company_id ? companyView(u.company_id) : null }; },
    company_create(c, u, m) {
      if (u.company_id) fail('alreadyInCompany');
      const name = clean(m.name, 30), code = clean(m.code, 3).toUpperCase();
      if (name.length < 3 || !/^[A-Z0-9]{2,3}$/.test(code)) fail('badName');
      if (db.get('SELECT 1 FROM companies WHERE name_key = ?', name.toLowerCase())) fail('nameTaken');
      const r = db.run('INSERT INTO companies (name,name_key,code,invite,owner,created) VALUES (?,?,?,?,?,?)', name, name.toLowerCase(), code, crypto.randomBytes(4).toString('hex'), u.id, Date.now()), id = Number(r.lastInsertRowid);
      db.run('UPDATE accounts SET company_id = ? WHERE id = ?', id, u.id); db.event('airline', u.id, name); return { company: companyView(id) };
    },
    company_join(c, u, m) {
      if (u.company_id) fail('alreadyInCompany');
      const id = db.value('SELECT id FROM companies WHERE invite = ?', clean(m.invite, 16).toLowerCase()); if (!id) fail('badInvite');
      if (db.value('SELECT COUNT(*) FROM accounts WHERE company_id = ?', id) >= 50) fail('tooMany');
      db.run('UPDATE accounts SET company_id = ? WHERE id = ?', id, u.id); pushCompany(id); return { company: companyView(id) };
    },
    company_leave(c, u) { if (!u.company_id) fail('noCompany'); leaveCompany(u); return { company: null }; },
    company_route(c, u, m) {
      const id = u.company_id; if (!id) fail('noCompany');
      const from = clean(m.from, 7).toUpperCase(), to = clean(m.to, 7).toUpperCase(); if (!AIRPORT.test(from) || !AIRPORT.test(to) || from === to) fail('badRoute');
      const route = db.get('SELECT * FROM routes WHERE company_id = ? AND from_id = ? AND to_id = ?', id, from, to);
      if (m.remove) { if (!route) fail('badRoute'); if (db.value('SELECT owner FROM companies WHERE id = ?', id) !== u.id && route.by_id !== u.id) fail('notAllowed'); db.run('DELETE FROM routes WHERE company_id = ? AND from_id = ? AND to_id = ?', id, from, to); }
      else if (!route) { if (db.value('SELECT COUNT(*) FROM routes WHERE company_id = ?', id) >= 60) fail('tooMany'); db.run('INSERT INTO routes (company_id,from_id,to_id,by_id) VALUES (?,?,?,?)', id, from, to, u.id); }
      pushCompany(id); return { company: companyView(id) };
    },

    /* version 3 games report a flight this way: it counts for the profile and the airline, never for money */
    flight(c, u, m) {
      const from = clean(m.from, 7).toUpperCase(), to = clean(m.to, 7).toUpperCase(), minutes = +m.minutes, km = +m.km;
      if (!AIRPORT.test(from) || !AIRPORT.test(to) || !(minutes > 0.5 && minutes < 1500) || !(km >= 0 && km < 20000) || km > minutes * 18 + 20) fail('badFlight');
      const now = Date.now(); if (now - (c.lastFlight || 0) < 60000) fail('tooSoon'); c.lastFlight = now;
      recordFlight(u, { from, to, minutes, km }, observed(c, minutes, km), c.platform);
      return { profile: profile(u) };
    },

    wallet(c, u) { const w = readWallet(u.id); return { wallet: w ? w.state : null, imported: w ? w.imported : 0 }; },
    /* start the server's wallet: from the progress on this device (once), or as a new career */
    econ_import(c, u, m) {
      let w = readWallet(u.id);
      if (!w) {
        w = newWallet();
        if (m.state) { w.state = sanitise(m.state, gameData.env()); w.imported = 1; db.event('import', u.id, 'money ' + Math.round(w.state.money) + ', aircraft ' + w.state.owned.length); }
        writeWallet(u.id, w);
      }
      return { wallet: w.state, imported: w.imported };
    },
    /* transactions made in the game, possibly while it was offline; each has an id, so sending twice is harmless */
    econ(c, u, m) {
      if (!Array.isArray(m.txs) || m.txs.length > 100) fail('badRequest');
      const env = gameData.env(), rejected = [], results = [];
      return db.tx(() => {
        const w = wallet(u.id), day = db.day(), today = w.days.day === day ? w.days : { day, flight: 0, day_: 0 };
        for (const tx of m.txs) {
          const uid = clean(tx && tx.uid, 24); if (!uid || w.applied.includes(uid)) continue;
          let error = null, verified = false;
          if (tx.t === 'flight' && today.flight >= 60) error = 'tooMany';
          else if (tx.t === 'day' && today.day_ >= 300) error = 'tooMany';
          else { const r = E.apply(w.state, tx, env); if (r.error) error = r.error; else if (r.info) results.push({ uid, info: r.info }); }
          w.applied.push(uid); if (w.applied.length > 600) w.applied.shift();
          if (error) { rejected.push({ uid, t: tx.t, error }); continue; }
          if (tx.t === 'day') today.day_++;
          if (tx.t === 'flight') {
            today.flight++; verified = observed(c, +tx.minutes, +tx.km); c.seenFlight = null;
            if (tx.runway && tx.at) recordFlight(u, { from: clean(tx.from, 7), to: clean(tx.at, 7), aircraft: clean(tx.ac, 8), minutes: +tx.minutes, km: +tx.km }, verified, c.platform);
          }
          if (tx.t === 'buy') db.event('buy', u.id, tx.ac);
        }
        w.days = today; writeWallet(u.id, w);
        return { wallet: w.state, rejected, results };
      });
    },

    save_put(c, u, m) {
      if (!m.data || typeof m.data !== 'object') fail('badRequest');
      const data = JSON.stringify(m.data); if (data.length > 200000) fail('saveTooBig');
      const old = db.get("SELECT * FROM saves WHERE account_id = ? AND slot = 'main'", u.id);
      /* "base" is the version this device last saw; if the cloud has moved on since, another device wrote it */
      if (old && m.base !== undefined && m.base !== old.version && !m.force) return { conflict: true, version: old.version, at: old.updated };
      const version = old ? old.version + 1 : 1, now = Date.now();
      if (old) db.run("INSERT INTO saves (account_id,slot,data,version,updated) VALUES (?,'previous',?,?,?) ON CONFLICT(account_id,slot) DO UPDATE SET data = excluded.data, version = excluded.version, updated = excluded.updated", u.id, old.data, old.version, old.updated);
      db.run("INSERT INTO saves (account_id,slot,data,version,updated) VALUES (?,'main',?,?,?) ON CONFLICT(account_id,slot) DO UPDATE SET data = excluded.data, version = excluded.version, updated = excluded.updated", u.id, data, version, now);
      return { at: now, version };
    },
    save_get(c, u, m) {
      const s = db.get('SELECT * FROM saves WHERE account_id = ? AND slot = ?', u.id, m.previous ? 'previous' : 'main');
      return s ? { data: JSON.parse(s.data), at: s.updated, version: s.version } : { data: null, at: 0, version: 0 };
    },

    recovery_code(c, u) { const code = auth.newRecoveryCode(); db.run('UPDATE accounts SET recovery_hash = ? WHERE id = ?', sha(auth.normaliseCode(code)), u.id); return { code }; },
    logout(c, u, m) { db.run('DELETE FROM sessions WHERE token_hash = ? AND account_id = ?', sha(String(m.token || '')), u.id); endSession(c); c.account = null; return {}; },
    /* remove the person's data; anonymous flight statistics stay */
    delete_account(c, u, m) {
      if (clean(m.confirm, 20) !== u.username) fail('confirmName');
      if (u.role === 'super') fail('notAllowed');
      const friends = db.all('SELECT other_id FROM friends WHERE account_id = ?', u.id).map(r => r.other_id);
      db.tx(() => {
        leaveCompany(u);
        for (const t of ['sessions', 'saves', 'wallets']) db.run('DELETE FROM ' + t + ' WHERE account_id = ?', u.id);
        db.run('DELETE FROM friends WHERE account_id = ? OR other_id = ?', u.id, u.id); db.run('DELETE FROM blocks WHERE account_id = ? OR other_id = ?', u.id, u.id);
        db.run("UPDATE accounts SET username = 'Deleted', username_key = NULL, google_sub = NULL, email = NULL, pass_salt = NULL, pass_hash = NULL, recovery_hash = NULL, avatar = NULL, country = NULL, role = 'player', perms = '[]', status = 'deleted' WHERE id = ?", u.id);
        db.run('DELETE FROM events WHERE account_id = ?', u.id);
      });
      for (const id of friends) pushFriends(id);
      for (const o of clients) if (o.account === u.id) { endSession(o); o.account = null; }
      return {};
    }
  };

  /* ---------- signing in ---------- */
  const SIGN_IN = ['register', 'login', 'resume', 'guest', 'google', 'recover', 'link_start', 'link_finish'];
  /* Sign-in in the phone's own browser (Google does not allow it inside an app's web view):
     the game asks for a link, the person signs in on that page, and types the number the page shows
     into the game. A link sent to someone else is useless without the number only they can see,
     and finishing also needs the key that only the game which asked for the link holds. */
  const links = new Map();
  const tidy = () => { for (const [id, l] of links) if (l.expires < Date.now()) links.delete(id); };
  async function webSignIn(id, idToken) {
    tidy(); const l = links.get(String(id || '')); if (!l || l.identity) fail('linkExpired');
    const identity = await auth.verifyGoogle(idToken); if (l.identity) fail('linkExpired');
    l.identity = identity; l.pin = String(crypto.randomInt(1000000)).padStart(6, '0'); return { pin: l.pin };
  }
  function signedIn(c, a, reply, extra) {
    const now = Date.now(), day = db.day();
    if (c.account !== a.id) endSession(c);
    db.run('UPDATE accounts SET last_login = ?, last_seen = ?, platform = ? WHERE id = ?', now, now, c.platform, a.id);
    db.run('INSERT OR IGNORE INTO activity (day,account_id,platform) VALUES (?,?,?)', day, a.id, c.platform);
    if (c.account !== a.id) { c.playSession = Number(db.run('INSERT INTO play_sessions (account_id,platform,started,day) VALUES (?,?,?,?)', a.id, c.platform, now, day).lastInsertRowid); }
    c.account = a.id; c.name = a.username;
    a = auth.byId(a.id); const w = readWallet(a.id);
    reply(Object.assign({ name: a.username, me: me(a), profile: profile(a), wallet: w ? w.state : null, imported: w ? w.imported : 0, saveVersion: db.value("SELECT version FROM saves WHERE account_id = ? AND slot = 'main'", a.id) || 0, protocol: config.protocol }, extra));
    send(c, Object.assign({ t: 'friends' }, friendList(a.id)));
    if (a.company_id) send(c, { t: 'company', company: companyView(a.company_id) });
    pushAllFriendsOf(a.id);
  }
  function endSession(c) {
    if (!c.playSession) return;
    db.run('UPDATE play_sessions SET ended = ? WHERE id = ?', Date.now(), c.playSession); c.playSession = 0;
    if (c.account) db.run('UPDATE accounts SET last_seen = ? WHERE id = ?', Date.now(), c.account);
  }

  async function authenticate(c, m) {
    const reply = o => send(c, Object.assign({ t: 'reply', rid: m.rid }, o));
    if (c.busy) return reply({ error: 'busy' });
    c.busy = true;
    try {
      c.platform = auth.platform(m.platform);
      if (m.t === 'resume') {
        const s = auth.bySession(String(m.token || ''));
        if (!s) return reply({ error: 'badToken' });
        return signedIn(c, auth.usable(s.account), reply, { token: m.token });
      }
      if (m.t === 'link_start') {
        tidy(); if (!config.clientIds.length) return reply({ error: 'googleNotConfigured' });
        if (Date.now() - (c.lastLink || 0) < 3000 || links.size > 5000) return reply({ error: 'tooSoon' }); c.lastLink = Date.now();
        for (const [id, l] of links) if (l.conn === c.id) links.delete(id);
        /* the key stays in the game: the phone may drop the connection while the browser is in front, so the link is not tied to it */
        const id = crypto.randomBytes(18).toString('base64url'), key = crypto.randomBytes(18).toString('base64url');
        links.set(id, { conn: c.id, key: sha(key), identity: null, pin: null, tries: 0, expires: Date.now() + 10 * 60000 });
        return reply({ link: id, key, path: '/link/?c=' + id });
      }
      if (m.t === 'link_finish') {
        tidy(); const l = links.get(String(m.link || ''));
        if (!l || l.key !== sha(String(m.key || ''))) return reply({ error: 'linkExpired' });
        if (!l.identity) return reply({ error: 'linkPending' });
        if (String(m.pin || '').replace(/\D/g, '') !== l.pin) { if (++l.tries >= 5) links.delete(m.link); return reply({ error: 'wrongPin' }); }
        return await google(c, m, reply, l.identity, () => links.delete(m.link));
      }
      if (ctx.throttled(c.ip)) return reply({ error: 'tooManyAttempts' });
      if (m.t === 'guest') {
        const code = auth.newRecoveryCode(), a = auth.create({ username: auth.freeName(clean(m.name, 20)), platform: c.platform, how: 'guest' });
        db.run('UPDATE accounts SET recovery_hash = ? WHERE id = ?', sha(auth.normaliseCode(code)), a.id);
        return signedIn(c, a, reply, { token: auth.session(a.id), recovery: code, created: true });
      }
      if (m.t === 'recover') {
        const code = auth.normaliseCode(m.code), a = code.length === 16 ? db.get('SELECT * FROM accounts WHERE recovery_hash = ?', sha(code)) : null;
        if (!a) return reply({ error: 'badCode' });
        return signedIn(c, auth.usable(a), reply, { token: auth.session(a.id) });
      }
      if (m.t === 'google') return await google(c, m, reply, await auth.verifyGoogle(m.idToken));
      const name = clean(m.name, 20), password = String(m.password || '');
      if (!NAME.test(name)) return reply({ error: 'badName' });
      if (password.length < 8 || password.length > 100) return reply({ error: 'weakPassword' });
      let a;
      if (m.t === 'register') {
        const salt = crypto.randomBytes(16).toString('hex'), hash = (await auth.scrypt(password, salt)).toString('hex');
        const current = c.account && auth.byId(c.account);
        if (auth.byName(name) && !(current && auth.byName(name).id === current.id)) return reply({ error: 'nameTaken' }); // checked after hashing: no gap before the write
        if (current && !current.pass_hash) { // a guest or Google player adds a name and password to the same account
          db.run('UPDATE accounts SET username = ?, username_key = ?, pass_salt = ?, pass_hash = ? WHERE id = ?', name, name.toLowerCase(), salt, hash, current.id); a = auth.byId(current.id);
        } else a = auth.create({ username: name, salt, hash, platform: c.platform, how: 'password' });
      } else {
        const found = auth.byName(name), hash = await auth.scrypt(password, found && found.pass_salt ? found.pass_salt : 'no-such-user');
        if (!found || !found.pass_hash || !crypto.timingSafeEqual(hash, Buffer.from(found.pass_hash, 'hex'))) return reply({ error: 'wrongPassword' });
        a = auth.usable(found);
      }
      signedIn(c, a, reply, { token: auth.session(a.id) });
    } catch (e) { if (!e.code || /^ERR_/.test(e.code)) console.error(e); reply({ error: e.code && !/^ERR_/.test(e.code) ? e.code : 'server' }); } finally { c.busy = false; }
  }

  async function google(c, m, reply, g, used = () => {}) {
    const current = c.account ? auth.byId(c.account) : null;
    let other = db.get('SELECT * FROM accounts WHERE google_sub = ?', g.sub);
    const link = a => { db.run('UPDATE accounts SET google_sub = ?, email = ? WHERE id = ?', g.sub, g.email, a.id); db.event('google', a.id); };
    const done = (a, extra) => { used(); a = auth.applyOwner(a, g); signedIn(c, a, reply, Object.assign({ token: auth.session(a.id) }, extra)); };
    if (other) {
      if (current && current.id !== other.id && !current.google_sub) {
        /* two sets of progress: the player chooses, and the other one is kept and can be recovered with a code */
        if (m.use !== 'google' && m.use !== 'device') return reply({ conflict: { mine: summary(current), theirs: summary(other) } });
        const code = auth.newRecoveryCode(), keep = m.use === 'google' ? current : other;
        if (m.use === 'google') auth.usable(other);
        db.run('UPDATE accounts SET recovery_hash = ? WHERE id = ?', sha(auth.normaliseCode(code)), keep.id);
        if (m.use === 'google') return done(other, { otherAccount: { id: playerId(current.id), name: current.username, recovery: code } });
        db.tx(() => {
          db.run("UPDATE accounts SET google_sub = NULL, email = NULL, role = 'player', perms = '[]' WHERE id = ?", other.id);
          db.run('DELETE FROM sessions WHERE account_id = ?', other.id);
          link(current); db.run('UPDATE accounts SET role = ?, perms = ? WHERE id = ?', other.role, other.perms, current.id);
        });
        return done(auth.byId(current.id), { otherAccount: { id: playerId(other.id), name: other.username, recovery: code } });
      }
      if (current && current.id !== other.id) return reply({ error: 'otherGoogle' });
      auth.usable(other); db.run('UPDATE accounts SET email = ? WHERE id = ?', g.email, other.id);
      return done(other);
    }
    if (current) { if (current.google_sub) return reply({ error: 'otherGoogle' }); link(current); return done(auth.byId(current.id), { linked: true }); }
    const a = auth.create({ username: auth.freeName(g.name), sub: g.sub, email: g.email, platform: c.platform, how: 'google' });
    done(a, { created: true });
  }

  /* accounts of the version 3 server (one JSON file) are copied over once */
  function migrateJson(dir) {
    const file = path.join(dir, 'db.json');
    if (!fs.existsSync(file) || db.value('SELECT COUNT(*) FROM accounts') > 0) return 0;
    const old = JSON.parse(fs.readFileSync(file, 'utf8')), ids = {};
    db.tx(() => {
      for (const [key, u] of Object.entries(old.users || {})) {
        const a = auth.create({ username: u.name, salt: u.salt, hash: u.hash, platform: 'web', how: 'migrated' }); ids[key] = a.id;
        db.run('UPDATE accounts SET created = ? WHERE id = ?', u.joined || Date.now(), a.id);
        for (const h of u.tokens || []) db.run("INSERT OR IGNORE INTO sessions (token_hash,account_id,kind,created,last_used,expires) VALUES (?,?,'game',?,?,?)", h, a.id, Date.now(), Date.now(), Date.now() + 90 * 864e5);
        if (u.save) db.run("INSERT INTO saves (account_id,slot,data,version,updated) VALUES (?,'main',?,1,?)", a.id, JSON.stringify(u.save.data), u.save.at);
      }
      for (const [key, u] of Object.entries(old.users || {})) {
        for (const k of u.friends || []) if (ids[k]) putFriend(ids[key], ids[k], 'friend');
        for (const k of u.requests || []) if (ids[k]) putFriend(ids[key], ids[k], 'request');
      }
      for (const co of Object.values(old.companies || {})) {
        const id = Number(db.run('INSERT INTO companies (name,name_key,code,invite,owner,created) VALUES (?,?,?,?,?,?)', co.name, co.name.toLowerCase(), co.code, co.invite, ids[co.owner] || 0, Date.now()).lastInsertRowid);
        for (const k of co.members) if (ids[k]) db.run('UPDATE accounts SET company_id = ? WHERE id = ?', id, ids[k]);
        for (const r of co.routes || []) { const by = ids[String(r.by).toLowerCase()]; if (by) db.run('INSERT OR IGNORE INTO routes (company_id,from_id,to_id,by_id) VALUES (?,?,?,?)', id, r.from, r.to, by); }
        for (const f of co.log || []) { const by = ids[String(f.by).toLowerCase()]; if (by) db.run('INSERT INTO flights (account_id,company_id,from_id,to_id,minutes,km,at,day) VALUES (?,?,?,?,0,?,?,?)', by, id, f.from, f.to, f.km, f.at, db.day(f.at)); }
      }
    });
    fs.renameSync(file, file + '.migrated');
    return Object.keys(ids).length;
  }

  return { requests, SIGN_IN, webSignIn, authenticate, endSession, pushAllFriendsOf, pushFriends, blocked, profile, summary, me, migrateJson, readWallet, companyView };
};
