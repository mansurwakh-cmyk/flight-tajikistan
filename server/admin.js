/* The administration API. Every request is authorised here, on the server: the dashboard page has no rights of its own. */
'use strict';

const PERMS = ['players', 'content', 'news', 'reports'];
const FRESH = 10 * 60000; // sensitive actions need a Google confirmation no older than this

module.exports = function (ctx) {
  const { db, auth, game, gameData, clients, send } = ctx;
  const { fail, clean, playerId, accountNumber } = auth;
  const can = (a, perm) => a.role === 'super' || (a.role === 'admin' && JSON.parse(a.perms).includes(perm));
  const who = a => ({ id: playerId(a.id), name: a.username, email: a.email, role: a.role, perms: a.role === 'super' ? PERMS : JSON.parse(a.perms) });
  const target = ref => { const n = accountNumber(ref), a = n && auth.byId(n); return a || fail('noSuchPlayer'); };

  async function login(body, ip) {
    if (ctx.throttled(ip)) fail('tooManyAttempts');
    const g = await auth.verifyGoogle(body.idToken);
    if (Date.now() - g.issued > 5 * 60000) fail('badGoogleToken'); // only a token Google has just issued
    let a = db.get('SELECT * FROM accounts WHERE google_sub = ?', g.sub);
    if (!a && g.email && g.email === ctx.config.superAdmin) a = auth.create({ username: auth.freeName(g.name), sub: g.sub, email: g.email, platform: 'web', how: 'google' });
    if (a) a = auth.applyOwner(a, g);
    if (!a || a.status !== 'active' || a.role === 'player') { db.event('admin_refused', a && a.id); fail('notAdmin'); }
    const token = auth.session(a.id, 'admin', 8, Date.now());
    db.audit(a.id, 'admin_login', null, null, ip);
    return { token, me: who(a) };
  }

  /* ---------- statistics: counted from the database, zero when there is nothing ---------- */
  function stats(q) {
    const today = db.day(), from = Math.max(today - 366, Math.min(today, q.from ? +q.from : today - 29)), to = Math.max(from, Math.min(today, q.to ? +q.to : today));
    const n = (sql, ...a) => db.value(sql, ...a) || 0;
    const days = []; for (let d = from; d <= to; d++) days.push(d);
    const series = sql => { const m = new Map(db.all(sql, from, to).map(r => [r.day, r.n])); return days.map(d => m.get(d) || 0); };
    const top = sql => db.all(sql, from, to);
    let owned = 0; for (const r of db.all('SELECT data FROM wallets')) owned += JSON.parse(r.data).state.owned.length;
    const online = new Set([...clients].filter(c => c.account).map(c => c.account));
    const created = db.all("SELECT created FROM accounts WHERE status != 'deleted' AND created >= ? AND created < ?", db.dayStart(from), db.dayStart(to + 1));
    const reg = new Map(); for (const r of created) { const d = db.day(r.created); reg.set(d, (reg.get(d) || 0) + 1); }
    return {
      today, from, to, days,
      totals: {
        users: n("SELECT COUNT(*) FROM accounts WHERE status IN ('active','suspended')"),
        online: online.size,
        guestsOnline: [...clients].filter(c => c.ready && !c.account).length,
        activeToday: n('SELECT COUNT(*) FROM activity WHERE day = ?', today),
        newToday: n("SELECT COUNT(*) FROM accounts WHERE status != 'deleted' AND created >= ?", db.dayStart(today)),
        wau: n('SELECT COUNT(DISTINCT account_id) FROM activity WHERE day > ?', today - 7),
        mau: n('SELECT COUNT(DISTINCT account_id) FROM activity WHERE day > ?', today - 30),
        flights: n('SELECT COUNT(*) FROM flights'),
        verifiedFlights: n('SELECT COUNT(*) FROM flights WHERE verified = 1'),
        flightHours: Math.round(n('SELECT SUM(minutes) FROM flights') / 6) / 10,
        aircraftOwned: owned,
        airlines: n('SELECT COUNT(*) FROM companies'),
        activeAirlines: n('SELECT COUNT(DISTINCT company_id) FROM flights WHERE company_id IS NOT NULL AND day > ?', today - 30),
        sessions: n('SELECT COUNT(*) FROM play_sessions WHERE day BETWEEN ? AND ?', from, to),
        avgSessionMin: Math.round(n('SELECT AVG(ended - started) FROM play_sessions WHERE ended IS NOT NULL AND day BETWEEN ? AND ?', from, to) / 6000) / 10
      },
      series: {
        dau: series('SELECT day, COUNT(*) n FROM activity WHERE day BETWEEN ? AND ? GROUP BY day'),
        registrations: days.map(d => reg.get(d) || 0),
        flights: series('SELECT day, COUNT(*) n FROM flights WHERE day BETWEEN ? AND ? GROUP BY day')
      },
      popular: {
        aircraft: top('SELECT aircraft name, COUNT(*) n FROM flights WHERE aircraft IS NOT NULL AND day BETWEEN ? AND ? GROUP BY aircraft ORDER BY n DESC LIMIT 8'),
        airports: db.all('SELECT name, COUNT(*) n FROM (SELECT from_id name FROM flights WHERE day BETWEEN ? AND ? UNION ALL SELECT to_id FROM flights WHERE day BETWEEN ? AND ?) GROUP BY name ORDER BY n DESC LIMIT 8', from, to, from, to),
        routes: top("SELECT from_id || ' → ' || to_id name, COUNT(*) n FROM flights WHERE day BETWEEN ? AND ? GROUP BY from_id, to_id ORDER BY n DESC LIMIT 8")
      },
      platforms: top('SELECT COALESCE(platform, \'web\') name, COUNT(DISTINCT account_id) n FROM activity WHERE day BETWEEN ? AND ? GROUP BY 1 ORDER BY n DESC')
    };
  }

  function player(ref) {
    const a = target(ref), p = game.profile(a), w = game.readWallet(a.id);
    return { player: Object.assign(p, { status: a.status, statusReason: a.status_reason, role: a.role, perms: JSON.parse(a.perms), email: a.email, google: !!a.google_sub, platform: a.platform, money: w ? Math.round(w.state.money) : null, imported: w ? !!w.imported : false }),
      flights: db.all('SELECT from_id "from", to_id "to", aircraft, minutes, km, verified, at FROM flights WHERE account_id = ? ORDER BY id DESC LIMIT 50', a.id),
      reports: db.all("SELECT r.id, r.text, r.status, r.created, b.username \"by\" FROM reports r LEFT JOIN accounts b ON b.id = r.account_id WHERE r.kind = 'player' AND r.target_id = ? ORDER BY r.id DESC LIMIT 50", a.id),
      history: db.all('SELECT x.at, x.action, x.detail, b.username "by" FROM audit x LEFT JOIN accounts b ON b.id = x.admin_id WHERE x.target = ? ORDER BY x.id DESC LIMIT 30', playerId(a.id)) };
  }

  const kick = (id, reason) => { for (const c of [...clients]) if (c.account === id) { send(c, { t: 'kicked', reason }); c.drop(); } };

  /* route table: [method, pattern, permission ('' = any admin, 'super'), sensitive, handler] */
  const routes = [
    ['GET', /^me$/, '', false, x => ({ me: who(x.a) })],
    ['POST', /^logout$/, '', false, x => { db.run('DELETE FROM sessions WHERE token_hash = ?', x.session.token_hash); return {}; }],
    ['GET', /^stats$/, '', false, x => stats(x.q)],
    ['GET', /^activity$/, '', false, () => ({ events: db.all('SELECT e.at, e.type, e.detail, a.username name, e.account_id id FROM events e LEFT JOIN accounts a ON a.id = e.account_id ORDER BY e.id DESC LIMIT 100').map(r => Object.assign(r, { id: r.id ? playerId(r.id) : null })) })],
    ['GET', /^players$/, 'players', false, x => {
      const q = clean(x.q.q, 60), n = accountNumber(q);
      const rows = !q ? db.all("SELECT * FROM accounts WHERE status != 'merged' ORDER BY last_seen DESC LIMIT 50")
        : n ? db.all('SELECT * FROM accounts WHERE id = ?', n)
        : db.all("SELECT * FROM accounts WHERE username_key LIKE ? ESCAPE '\\' OR email = ? ORDER BY last_seen DESC LIMIT 50", '%' + q.toLowerCase().replace(/[\\%_]/g, '\\$&') + '%', q.toLowerCase());
      return { players: rows.map(a => ({ id: playerId(a.id), name: a.username, email: a.email, status: a.status, role: a.role, platform: a.platform, created: a.created, lastLogin: a.last_login, online: [...clients].some(c => c.account === a.id) })) };
    }],
    ['GET', /^players\/([\w-]+)$/, 'players', false, x => player(x.args[0])],
    ['POST', /^players\/([\w-]+)\/suspend$/, 'players', true, x => {
      const a = target(x.args[0]), reason = clean(x.body.reason, 200); if (reason.length < 3) fail('reasonRequired');
      if (a.status !== 'active' || a.role === 'super' || (a.role === 'admin' && x.a.role !== 'super') || a.id === x.a.id) fail('notAllowed');
      db.run("UPDATE accounts SET status = 'suspended', status_reason = ? WHERE id = ?", reason, a.id); db.run('DELETE FROM sessions WHERE account_id = ?', a.id);
      db.audit(x.a.id, 'suspend', playerId(a.id), reason, x.ip); kick(a.id, 'suspended'); return player(x.args[0]);
    }],
    ['POST', /^players\/([\w-]+)\/restore$/, 'players', true, x => {
      const a = target(x.args[0]); if (a.status !== 'suspended') fail('notAllowed');
      db.run("UPDATE accounts SET status = 'active', status_reason = NULL WHERE id = ?", a.id); db.audit(x.a.id, 'restore', playerId(a.id), null, x.ip); return player(x.args[0]);
    }],

    ['GET', /^reports$/, 'reports', false, () => ({ reports: db.all("SELECT r.id, r.kind, r.text, r.status, r.created, a.username \"by\", t.username target, r.target_id tid FROM reports r LEFT JOIN accounts a ON a.id = r.account_id LEFT JOIN accounts t ON t.id = r.target_id ORDER BY r.status = 'closed', r.id DESC LIMIT 200").map(r => Object.assign(r, { tid: r.tid ? playerId(r.tid) : null })) })],
    ['POST', /^reports\/(\d+)\/close$/, 'reports', false, x => { db.run("UPDATE reports SET status = 'closed' WHERE id = ?", +x.args[0]); db.audit(x.a.id, 'close_report', x.args[0], null, x.ip); return {}; }],
    ['GET', /^errors$/, 'reports', false, () => ({ errors: db.all('SELECT category, message, detail, version, platform, severity, count, first, last FROM errors ORDER BY last DESC LIMIT 200') })],

    ['GET', /^catalog$/, 'content', false, () => ({ catalog: Object.fromEntries(gameData.KINDS.map(k => [k, gameData.rows(k, true)])), builtin: gameData.builtin() })],
    ['POST', /^catalog\/([a-z]+)\/([\w-]+)$/, 'content', false, x => {
      const [kind, id] = x.args, data = gameData.put(kind, id, x.body.data, !!x.body.published);
      db.audit(x.a.id, x.body.published ? 'publish' : 'edit', kind + ':' + id, JSON.stringify(data).slice(0, 500), x.ip); ctx.announce(); return { data };
    }],
    ['POST', /^catalog\/([a-z]+)\/([\w-]+)\/delete$/, 'content', true, x => {
      const [kind, id] = x.args; if (!gameData.remove(kind, id)) fail('notFound'); db.audit(x.a.id, 'delete', kind + ':' + id, null, x.ip); ctx.announce(); return {};
    }],
    ['GET', /^news$/, 'news', false, () => ({ news: gameData.news(true) })],
    ['POST', /^news$/, 'news', false, x => {
      const kind = ['news', 'update', 'maintenance', 'event'].includes(x.body.kind) ? x.body.kind : 'news', title = clean(x.body.title, 100), body = clean(x.body.body, 1000);
      if (!title || !body) fail('badData');
      db.run('INSERT INTO news (kind,title,body,by_id,created) VALUES (?,?,?,?,?)', kind, title, body, x.a.id, Date.now()); db.audit(x.a.id, 'news', title, kind, x.ip); ctx.announce(); return { news: gameData.news(true) };
    }],
    ['POST', /^news\/(\d+)$/, 'news', false, x => { db.run('UPDATE news SET active = ? WHERE id = ?', x.body.active ? 1 : 0, +x.args[0]); db.audit(x.a.id, x.body.active ? 'news_show' : 'news_hide', x.args[0], null, x.ip); ctx.announce(); return { news: gameData.news(true) }; }],

    ['GET', /^admins$/, 'super', false, () => ({ perms: PERMS, admins: db.all("SELECT * FROM accounts WHERE role != 'player' ORDER BY id").map(a => Object.assign(who(a), { status: a.status, lastLogin: a.last_login, actions: db.value('SELECT COUNT(*) FROM audit WHERE admin_id = ?', a.id) })) })],
    ['POST', /^admins$/, 'super', true, x => {
      const ref = clean(x.body.player, 80), a = ref.includes('@') ? db.get('SELECT * FROM accounts WHERE email = ?', ref.toLowerCase()) || fail('noSuchPlayer') : target(ref);
      const role = ['player', 'admin', 'super'].includes(x.body.role) ? x.body.role : fail('badData');
      const perms = role === 'admin' ? (Array.isArray(x.body.perms) ? x.body.perms.filter(p => PERMS.includes(p)) : []) : [];
      if (a.id === x.a.id) fail('notAllowed');
      if (role !== 'player' && (!a.google_sub || a.status !== 'active')) fail('needsGoogle');
      if (a.email === ctx.config.superAdmin && role !== 'super') fail('notAllowed'); // the owner cannot be demoted
      db.run('UPDATE accounts SET role = ?, perms = ? WHERE id = ?', role, JSON.stringify(perms), a.id);
      db.run("DELETE FROM sessions WHERE account_id = ? AND kind = 'admin'", a.id);
      db.audit(x.a.id, 'set_role', playerId(a.id), role + ' ' + perms.join(','), x.ip); return { admin: who(auth.byId(a.id)) };
    }],
    ['GET', /^audit$/, 'super', false, x => ({ audit: db.all('SELECT x.at, x.action, x.target, x.detail, x.ip, a.username "by" FROM audit x LEFT JOIN accounts a ON a.id = x.admin_id ORDER BY x.id DESC LIMIT ?', 300) })]
  ];

  /* returns the reply object, or throws an error code */
  return async function handle(method, path, query, body, token, ip) {
    if (method === 'POST' && path === 'login') return login(body, ip);
    const s = token && auth.bySession(token, 'admin');
    if (!s || !s.account || s.account.status !== 'active' || s.account.role === 'player') fail('signIn');
    const a = s.account;
    if (method === 'POST' && path === 'reauth') {
      const g = await auth.verifyGoogle(body.idToken);
      if (g.sub !== a.google_sub || Date.now() - g.issued > 5 * 60000) fail('badGoogleToken');
      db.run('UPDATE sessions SET verified_at = ? WHERE token_hash = ?', Date.now(), s.session.token_hash); return {};
    }
    for (const [m, pattern, perm, sensitive, fn] of routes) {
      const hit = m === method && pattern.exec(path); if (!hit) continue;
      if (perm === 'super' ? a.role !== 'super' : perm && !can(a, perm)) fail('forbidden');
      const granting = path === 'admins' && method === 'POST';
      if ((sensitive || granting) && Date.now() - s.session.verified_at > FRESH) fail('reauth');
      return fn({ a, session: s.session, args: hit.slice(1), q: query, body, ip });
    }
    fail('notFound');
  };
};
