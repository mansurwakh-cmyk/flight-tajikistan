/* Accounts, sessions and server-side verification of Google ID tokens. */
'use strict';
const crypto = require('crypto');

const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const scrypt = (password, salt) => new Promise((res, rej) => crypto.scrypt(password, salt, 32, (e, k) => e ? rej(e) : res(k)));
const fail = code => { throw Object.assign(new Error(code), { code }); };
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n);
const NAME = /^[\p{L}\p{N} _.-]{3,20}$/u;
const PLATFORMS = ['android', 'ios', 'web'];
const platform = p => (PLATFORMS.includes(p) ? p : 'web');
const playerId = id => 'FST-' + String(id).padStart(8, '0');
const accountNumber = text => { const m = /^\s*(?:FST-?)?0*(\d{1,12})\s*$/i.exec(String(text || '')); return m ? +m[1] : null; };

/* Google signs ID tokens with RS256; the public keys are published and cached here. */
function googleVerifier({ clientIds, jwksUrl }) {
  let keys = new Map(), expires = 0, loading = null;
  async function load() {
    const res = await fetch(jwksUrl); if (!res.ok) throw new Error('keys ' + res.status);
    const age = +((/max-age=(\d+)/.exec(res.headers.get('cache-control') || '') || [])[1] || 3600);
    keys = new Map((await res.json()).keys.map(k => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })])); expires = Date.now() + age * 1000;
  }
  return async function verify(token) {
    if (!clientIds.length) fail('googleNotConfigured');
    const parts = String(token || '').split('.'); if (parts.length !== 3 || token.length > 5000) fail('badGoogleToken');
    let head, body;
    try { head = JSON.parse(Buffer.from(parts[0], 'base64url')); body = JSON.parse(Buffer.from(parts[1], 'base64url')); } catch (e) { fail('badGoogleToken'); }
    if (head.alg !== 'RS256') fail('badGoogleToken');
    if (!keys.has(head.kid) || Date.now() > expires) {
      try { loading = loading || load(); await loading; } catch (e) { if (!keys.has(head.kid)) fail('googleUnavailable'); } finally { loading = null; }
    }
    const key = keys.get(head.kid);
    if (!key || !crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, Buffer.from(parts[2], 'base64url'))) fail('badGoogleToken');
    const now = Date.now() / 1000;
    if (body.iss !== 'https://accounts.google.com' && body.iss !== 'accounts.google.com') fail('badGoogleToken');
    if (!clientIds.includes(body.aud)) fail('badGoogleToken');
    if (!(body.exp > now - 30) || !(body.iat < now + 300) || !body.sub) fail('badGoogleToken');
    return { sub: String(body.sub), email: body.email_verified === true || body.email_verified === 'true' ? String(body.email || '').toLowerCase() : null, name: clean(body.name, 20), issued: body.iat * 1000 };
  };
}

module.exports = function (db, config) {
  const verifyGoogle = googleVerifier(config);
  const byId = id => db.get('SELECT * FROM accounts WHERE id = ?', id);
  const byName = name => db.get('SELECT * FROM accounts WHERE username_key = ?', clean(name, 20).toLowerCase());
  const find = ref => { const n = /^\s*FST-?\d+\s*$/i.test(String(ref)) ? accountNumber(ref) : null; const a = n ? byId(n) : byName(ref); return a && a.status !== 'deleted' && a.status !== 'merged' ? a : null; };

  function freeName(wish) {
    const base = NAME.test(wish) ? wish : 'Pilot';
    if (!byName(base) && base !== 'Pilot') return base;
    for (let i = 0; ; i++) { const name = (base.slice(0, 13) + '-' + crypto.randomInt(1000, 999999)).slice(0, 20); if (!byName(name)) return name; }
  }
  function create(fields) {
    const now = Date.now(), name = fields.username;
    const r = db.run('INSERT INTO accounts (username,username_key,google_sub,email,pass_salt,pass_hash,platform,created,last_login,last_seen) VALUES (?,?,?,?,?,?,?,?,?,?)',
      name, name.toLowerCase(), fields.sub || null, fields.email || null, fields.salt || null, fields.hash || null, fields.platform, now, now, now);
    const a = byId(Number(r.lastInsertRowid)); db.event('register', a.id, fields.how); return a;
  }
  function session(accountId, kind = 'game', hours = 24 * 90, verifiedAt = null) {
    const token = crypto.randomBytes(32).toString('base64url'), now = Date.now();
    db.run('INSERT INTO sessions (token_hash,account_id,kind,verified_at,created,last_used,expires) VALUES (?,?,?,?,?,?,?)', sha(token), accountId, kind, verifiedAt, now, now, now + hours * 3600e3);
    db.run('DELETE FROM sessions WHERE account_id = ? AND kind = ? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE account_id = ? AND kind = ? ORDER BY created DESC, rowid DESC LIMIT 8)', accountId, kind, accountId, kind);
    return token;
  }
  function bySession(token, kind = 'game') {
    const now = Date.now(), s = db.get('SELECT * FROM sessions WHERE token_hash = ? AND kind = ? AND expires > ?', sha(token), kind, now);
    if (!s) return null;
    db.run('UPDATE sessions SET last_used = ? WHERE token_hash = ?', now, s.token_hash);
    return { session: s, account: byId(s.account_id) };
  }
  const usable = a => { if (!a) fail('badToken'); if (a.status === 'suspended') fail('suspended'); if (a.status !== 'active') fail('badToken'); return a; };
  /* the owner's Google address becomes Super Admin, and only through a token Google signed for a verified address */
  function applyOwner(a, g) {
    if (g.email && g.email === config.superAdmin && a.role !== 'super') { db.run("UPDATE accounts SET role = 'super' WHERE id = ?", a.id); db.audit(a.id, 'super_admin_verified', playerId(a.id), g.email); }
    return byId(a.id);
  }
  const RECOVERY = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const newRecoveryCode = () => Array.from({ length: 16 }, () => RECOVERY[crypto.randomInt(RECOVERY.length)]).join('').replace(/(....)(?=.)/g, '$1-');
  const normaliseCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  return { verifyGoogle, byId, byName, find, create, freeName, session, bySession, usable, applyOwner, newRecoveryCode, normaliseCode, sha, scrypt, fail, clean, NAME, platform, playerId, accountNumber };
};
