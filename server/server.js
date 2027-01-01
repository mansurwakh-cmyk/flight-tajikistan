/* Flight Simulator Tajikistan 4.1.9 game server. No packages to install: Node 22.13 or newer.
   Accounts (guest, password, Google), live positions, rooms, chat, friends, shared airlines, cloud saves,
   the server-checked wallet and the administration dashboard.
   Run: node server/server.js      Settings are environment variables: see server/README.md.
   Put it behind HTTPS (or give TLS_CERT and TLS_KEY) before using it over the internet. */
'use strict';
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', 'web'), PORT = process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PROTOCOL = 4, MAX_CLIENTS = +process.env.MAX_CLIENTS || 200, MAX_PER_IP = +process.env.MAX_PER_IP || 12;
const TRUST_PROXY = process.env.TRUST_PROXY === '1', ATTEMPTS = +process.env.SIGNIN_LIMIT || 20;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.bin': 'application/octet-stream' };
const list = v => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
const config = {
  protocol: PROTOCOL,
  clientIds: list(process.env.GOOGLE_CLIENT_IDS),            // every OAuth client ID the game and dashboard use
  webClientId: process.env.GOOGLE_WEB_CLIENT_ID || list(process.env.GOOGLE_CLIENT_IDS)[0] || '',
  superAdmin: String(process.env.SUPER_ADMIN_EMAIL || 'mansurwakh@gmail.com').toLowerCase(),
  jwksUrl: process.env.GOOGLE_JWKS_URL || 'https://www.googleapis.com/oauth2/v3/certs'
};

const db = require('./db.js')(DATA_DIR, Number(process.env.TZ_OFFSET_MINUTES || 300)); // Dushanbe is UTC+5
const auth = require('./auth.js')(db, config);
const gameData = require('./gamedata.js')(db);
const clients = new Set();

/* ---------- helpers ---------- */
const { clean, sha } = auth;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const attempts = new Map(); // sign-in attempts per address
function throttled(ip) {
  const now = Date.now(), seen = (attempts.get(ip) || []).filter(t => now - t < 300000);
  seen.push(now); attempts.set(ip, seen.slice(-ATTEMPTS - 1)); return seen.length > ATTEMPTS;
}
const posted = new Map(); // error reports and feedback per address
function flooding(ip, limit) {
  const now = Date.now(), seen = (posted.get(ip) || []).filter(t => now - t < 600000);
  seen.push(now); posted.set(ip, seen.slice(-limit - 1)); return seen.length > limit;
}
setInterval(() => { const now = Date.now(); for (const m of [attempts, posted]) for (const [ip, l] of m) if (l.every(t => now - t > 600000)) m.delete(ip); }, 60000).unref();

function frame(text) {
  const p = Buffer.from(text), n = p.length;
  let head;
  if (n < 126) head = Buffer.from([0x81, n]); else if (n < 65536) head = Buffer.from([0x81, 126, n >> 8, n & 255]);
  else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, p]);
}
const send = (c, obj) => { if (!c.socket.destroyed) c.socket.write(frame(JSON.stringify(obj))); };
const toUser = (id, obj) => { for (const c of clients) if (c.account === id) send(c, obj); };
const announce = () => { for (const c of clients) send(c, { t: 'catalog' }); }; // games fetch /api/catalog again

const ctx = { db, auth, config, gameData, clients, send, toUser, throttled, announce };
const game = require('./game.js')(ctx); ctx.game = game;
const admin = require('./admin.js')(ctx);
const moved = game.migrateJson(DATA_DIR);
if (moved) console.log('Copied ' + moved + ' accounts from the version 3 database.');
db.run('UPDATE play_sessions SET ended = started WHERE ended IS NULL'); // left open by a crash

/* ---------- error reports and feedback from games (no sign-in needed: a crash can happen before it) ---------- */
function report(body) {
  if (body.kind === 'feedback') {
    const text = clean(body.text, 1000); if (text.length < 3) return false;
    const s = body.token && auth.bySession(String(body.token));
    db.run("INSERT INTO reports (kind,account_id,text,created) VALUES ('feedback',?,?,?)", s ? s.account.id : null, text + ' [' + clean(body.version, 12) + ' ' + auth.platform(body.platform) + ']', Date.now());
    return true;
  }
  const message = clean(body.message, 300); if (!message) return false;
  const category = ['crash', 'error', 'graphics', 'network', 'load', 'physics'].includes(body.category) ? body.category : 'error';
  const version = clean(body.version, 12) || '?', platform = auth.platform(body.platform), detail = String(body.detail || '').slice(0, 1500), now = Date.now();
  const fingerprint = sha(category + '|' + message.replace(/\d+/g, '#') + '|' + detail.split('\n')[0].replace(/\d+/g, '#')).slice(0, 24);
  if (db.value('SELECT COUNT(*) FROM errors') >= 2000 && !db.get('SELECT 1 FROM errors WHERE fingerprint = ?', fingerprint)) return false;
  db.run('INSERT INTO errors (fingerprint,version,platform,category,message,detail,severity,count,first,last) VALUES (?,?,?,?,?,?,?,1,?,?) ON CONFLICT(fingerprint,version,platform) DO UPDATE SET count = count + 1, last = excluded.last',
    fingerprint, version, platform, category, message, detail, ['crash', 'load', 'physics'].includes(category) ? 'high' : 'normal', now, now);
  return true;
}

/* ---------- HTTP ---------- */
const json = (res, status, obj, headers) => { res.writeHead(status, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, headers)); res.end(JSON.stringify(obj)); };
const body = (req, limit) => new Promise((resolve, reject) => {
  const parts = []; let size = 0;
  req.on('data', d => { size += d.length; if (size > limit) { reject(Object.assign(new Error('tooBig'), { code: 'tooBig' })); req.destroy(); } else parts.push(d); });
  req.on('end', () => { try { const v = JSON.parse(Buffer.concat(parts).toString() || '{}'); resolve(v && typeof v === 'object' ? v : {}); } catch (e) { reject(Object.assign(new Error('badJson'), { code: 'badData' })); } });
  req.on('error', reject);
});
const STATUS = { signIn: 401, reauth: 401, forbidden: 403, notAdmin: 403, notFound: 404, noSuchPlayer: 404, tooManyAttempts: 429, server: 500 };
const ADMIN_HEADERS = {
  'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer-when-downgrade', 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'"
};
const open_ = { 'Access-Control-Allow-Origin': '*' }; // public data and reports: the apps run on their own local origin; no cookies are used

const clientIp = req => (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress;

async function handleHttp(req, res) {
  let url, query;
  try { const u = new URL(req.url, 'http://x'); url = decodeURIComponent(u.pathname); query = Object.fromEntries(u.searchParams); } catch (e) { res.writeHead(400); return res.end(); }
  const ip = clientIp(req);
  if (url === '/health') return json(res, 200, { ok: true, protocol: PROTOCOL, players: [...clients].filter(c => c.ready).length });
  if (req.method === 'OPTIONS' && url.startsWith('/api/') && !url.startsWith('/api/admin/')) { res.writeHead(204, Object.assign({ 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' }, open_)); return res.end(); }
  if (url === '/api/config') return json(res, 200, { protocol: PROTOCOL, googleClientId: config.webClientId }, open_);
  if (url === '/api/catalog') return json(res, 200, gameData.publicCatalog(), open_);
  if (url === '/api/link' && req.method === 'POST') { // the sign-in page opened from the game
    if (flooding(ip, 30)) return json(res, 429, { error: 'tooManyAttempts' });
    try { if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 400, { error: 'badData' }); const b = await body(req, 8000); return json(res, 200, await game.webSignIn(b.link, b.idToken)); }
    catch (e) { const code = e.code && !/^ERR_/.test(e.code) ? e.code : 'server'; if (code === 'server') console.error(e); return json(res, 400, { error: code }); }
  }
  if (url === '/api/report' && req.method === 'POST') {
    if (flooding(ip, 30)) return json(res, 429, { error: 'tooManyAttempts' }, open_);
    try { return json(res, report(await body(req, 6000)) ? 200 : 400, {}, open_); } catch (e) { return json(res, 400, { error: e.code || 'server' }, open_); }
  }
  if (url.startsWith('/api/admin/')) {
    try {
      if (req.method !== 'GET' && req.method !== 'POST') return json(res, 405, { error: 'notFound' });
      // a form on another site cannot send this type without the browser asking first, and nothing here permits that
      if (req.method === 'POST' && !/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 400, { error: 'badData' });
      const token = (/^Bearer ([\w-]{20,})$/.exec(req.headers.authorization || '') || [])[1];
      return json(res, 200, await admin(req.method, url.slice('/api/admin/'.length), query, req.method === 'POST' ? await body(req, 60000) : {}, token, ip));
    } catch (e) {
      const code = e.code && !/^ERR_/.test(e.code) ? e.code : 'server';
      if (code === 'server') console.error(e);
      return json(res, STATUS[code] || 400, { error: code, why: e.why });
    }
  }
  const page = /^\/(admin|link)(\/.*)?$/.exec(url); // the dashboard and the sign-in page
  if (page) {
    if (!page[2]) { res.writeHead(301, { Location: '/' + page[1] + '/' }); return res.end(); }
    const name = page[2] === '/' ? 'index.html' : page[2].slice(1);
    if (!/^[\w-]+\.(html|js|css)$/.test(name)) { res.writeHead(404); return res.end('not found'); }
    return fs.readFile(path.join(__dirname, page[1], name), (err, data) => { if (err) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, Object.assign({ 'Content-Type': TYPES[path.extname(name)], 'Cache-Control': 'no-cache' }, ADMIN_HEADERS)); res.end(data); });
  }
  /* the browser version of the game */
  const ok = /^\/($|index\.html$|(js|css|img|data|data\/buildings|vendor)\/[\w.-]+\.(js|css|png|jpg|json|bin)$)/.test(url);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!ok || url.includes('..') || !file.startsWith(ROOT)) { res.writeHead(404); return res.end('not found'); }
  fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data); });
}

const tls = process.env.TLS_CERT && process.env.TLS_KEY ? { cert: fs.readFileSync(process.env.TLS_CERT), key: fs.readFileSync(process.env.TLS_KEY) } : null;
const onRequest = (req, res) => handleHttp(req, res).catch(e => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); });
const server = tls ? https.createServer(tls, onRequest) : http.createServer(onRequest);

/* ---------- live play ---------- */
let nextId = 1;
const inRoom = (c, obj, includeSelf) => { for (const o of clients) if (o.ready && o.room === c.room && (includeSelf || o !== c)) send(o, obj); };
/* players who blocked each other do not see each other's messages */
const muted = (from, to) => from !== to && from.account && to.account && (game.blocked(to.account, from.account) || game.blocked(from.account, to.account));

function join(c, m) {
  if (c.ready) inRoom(c, { t: 'leave', id: c.id });
  c.ready = true; c.room = clean(m.room, 20) || 'public'; c.airline = clean(m.airline, 30); c.last = null;
  send(c, { t: 'welcome', id: c.id, room: c.room });
  for (const o of clients) if (o.ready && o !== c && o.room === c.room) { send(c, { t: 'join', id: o.id, name: o.name, airline: o.airline }); if (o.last) send(c, o.last.msg); }
  inRoom(c, { t: 'join', id: c.id, name: c.name, airline: c.airline });
  if (c.account) game.pushAllFriendsOf(c.account);
}

/* a position is relayed only when it is physically possible; a new flight announces itself with "spawn" */
function position(c, m) {
  const n = v => (Number.isFinite(v) ? v : NaN), now = Date.now();
  const lat = n(m.lat), lon = n(m.lon), alt = n(m.alt), gs = n(m.gs);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && alt > -500 && alt < 20000 && gs >= 0 && gs < 450)) return;
  if (now - (c.lastState || 0) < 60) return;
  if (c.last) {
    const dt = Math.max(0.2, (now - c.last.at) / 1000), dy = (lat - c.last.msg.lat) * 111000, dx = (lon - c.last.msg.lon) * 111000 * Math.cos(lat * Math.PI / 180), d = Math.hypot(dx, dy);
    if (d / dt > 500) { c.rejected = (c.rejected || 0) + 1; return; }
    if (gs > 25 && now - c.last.at < 5000) { // what the server itself has seen of this flight
      const f = c.seenFlight || (c.seenFlight = { seconds: 0, km: 0 }); f.seconds += (now - c.last.at) / 1000; f.km += d / 1000;
    }
  }
  c.lastState = now;
  const a = v => (Number.isFinite(v) ? v : 0);
  const msg = { t: 'state', id: c.id, name: c.name, airline: c.airline, lat, lon, alt, gs, psi: a(m.psi), theta: a(m.theta), phi: a(m.phi), gear: a(m.gear), ac: clean(m.ac, 8) };
  c.last = { at: now, msg }; inRoom(c, msg);
}

/* rooms anyone may join; a name starting with "p-" is a private session */
const rooms = () => { const m = new Map(); for (const c of clients) if (c.ready && !/^p-/.test(c.room)) m.set(c.room, (m.get(c.room) || 0) + 1); return [...m].map(([name, players]) => ({ name, players })).sort((a, b) => b.players - a.players).slice(0, 30); };

function handle(c, text) {
  let m; try { m = JSON.parse(text); } catch (e) { return; }
  if (!m || typeof m.t !== 'string') return;
  if (m.t === 'ping') return send(c, { t: 'pong' });
  if (game.SIGN_IN.includes(m.t)) return void game.authenticate(c, m);
  if (m.t === 'hello' && !c.account) { // version 2.00 games: fly and chat without an account
    c.name = (clean(m.name, 16) || 'Pilot') + '-' + c.id + ' (guest)'; return join(c, m);
  }
  if (m.t === 'join' && c.account) return join(c, m);
  if (m.t === 'state' && c.ready) return position(c, m);
  if (m.t === 'spawn' && c.ready) { if (Date.now() - (c.spawned || 0) > 5000) { c.spawned = Date.now(); c.last = null; c.seenFlight = null; } return; }
  if (m.t === 'chat' && c.ready) {
    const now = Date.now(); if (now - (c.lastChat || 0) < 700) return; c.lastChat = now;
    const said = clean(m.text, 200); if (said) for (const o of clients) if (o.ready && o.room === c.room && !muted(c, o)) send(o, { t: 'chat', name: c.name, text: said });
    return;
  }
  if (m.t === 'rooms') return send(c, { t: 'reply', rid: m.rid, rooms: rooms() });
  if (own(game.requests, m.t)) {
    const user = c.account && auth.byId(c.account);
    if (!user || user.status !== 'active') return send(c, { t: 'reply', rid: m.rid, error: 'signIn' });
    try { send(c, Object.assign({ t: 'reply', rid: m.rid }, game.requests[m.t](c, user, m))); }
    catch (e) { const code = e.code && !/^ERR_/.test(e.code) ? e.code : 'server'; if (code === 'server') console.error(e); send(c, { t: 'reply', rid: m.rid, error: code }); }
  }
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'], ip = clientIp(req);
  if (!key || clients.size >= MAX_CLIENTS || [...clients].filter(c => c.ip === ip).length >= MAX_PER_IP) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  const c = { socket, ip, id: nextId++, buf: Buffer.alloc(0), parts: [], size: 0, ready: false, seen: Date.now(), account: null, platform: 'web', budget: 120, refill: Date.now() };
  clients.add(c);
  const drop = () => {
    if (!clients.delete(c)) return;
    if (c.ready) inRoom(c, { t: 'leave', id: c.id });
    if (c.account) { game.endSession(c); game.pushAllFriendsOf(c.account); }
    socket.destroy();
  };
  c.drop = drop;
  socket.on('data', d => {
    c.seen = Date.now();
    c.buf = Buffer.concat([c.buf, d]);
    const limit = c.account ? 260000 : 8192; // only signed-in players may send big messages (cloud saves)
    while (c.buf.length >= 2) {
      const fin = c.buf[0] & 128, op = c.buf[0] & 15, masked = c.buf[1] & 128; let len = c.buf[1] & 127, off = 2;
      if (len === 126) { if (c.buf.length < 4) return; len = c.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (c.buf.length < 10) return; len = Number(c.buf.readBigUInt64BE(2)); off = 10; }
      if (!masked || len > limit || c.size + len > limit) return drop();
      if (c.buf.length < off + 4 + len) return;
      const mask = c.buf.subarray(off, off + 4), data = Buffer.from(c.buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      c.buf = c.buf.subarray(off + 4 + len);
      if (op === 8) return drop();
      if (op === 1 || op === 0) {
        c.parts.push(data); c.size += len;
        if (c.parts.length > 64) return drop();
        if (fin) {
          const text = Buffer.concat(c.parts).toString(); c.parts = []; c.size = 0;
          /* flood protection: about 30 messages a second, with room for a burst */
          const now = Date.now(); c.budget = Math.min(120, c.budget + (now - c.refill) * 0.03); c.refill = now;
          if (--c.budget < 0) return drop();
          try { handle(c, text); } catch (e) { console.error(e); }
          if (c.socket.destroyed) return;
        }
      }
    }
  });
  socket.on('close', drop); socket.on('error', drop);
});
setInterval(() => { for (const c of clients) if (Date.now() - c.seen > 30000) c.drop(); }, 5000).unref();
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { for (const c of [...clients]) c.drop(); db.close(); process.exit(0); });
if (process.env.FST_WORLD_AIRPORTS !== '0') require('./world-airports.js').load();
server.listen(PORT, () => console.log('Flight Simulator Tajikistan server: ' + (tls ? 'https' : 'http') + '://localhost:' + PORT + (config.clientIds.length ? '' : '  (Google sign-in is not configured)')));
module.exports = server;
