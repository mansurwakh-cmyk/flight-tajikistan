/* Flight Simulator Tajikistan 3.00 game server. No dependencies.
   Accounts, live positions, rooms, chat, friends, shared airlines and cloud saves over one WebSocket.
   Run: node server/server.js          (PORT=8080, DATA_DIR=server/data)
   Put it behind HTTPS (wss://) before using it over the internet: see server/README.md. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', 'web'), PORT = process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data'), DB_FILE = path.join(DATA_DIR, 'db.json');
const PROTOCOL = 3, MAX_CLIENTS = +process.env.MAX_CLIENTS || 200, MAX_PER_IP = +process.env.MAX_PER_IP || 12;
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.bin': 'application/octet-stream' };

/* ---------- database: one JSON file, written atomically ---------- */
let db = { users: {}, companies: {} };
fs.mkdirSync(DATA_DIR, { recursive: true });
try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') { console.error('Cannot read ' + DB_FILE + ': ' + e.message); process.exit(1); } }
let dirty = false, writing = null;
function saveSoon() { dirty = true; if (!writing) writing = setTimeout(flush, 500); }
function flush() {
  clearTimeout(writing); writing = null; if (!dirty) return; dirty = false;
  fs.writeFileSync(DB_FILE + '.tmp', JSON.stringify(db), { mode: 0o600 }); fs.renameSync(DB_FILE + '.tmp', DB_FILE);
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { flush(); process.exit(0); });

/* ---------- helpers ---------- */
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const keyOf = name => name.toLowerCase();
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const scrypt = (password, salt) => new Promise((res, rej) => crypto.scrypt(password, salt, 32, (e, k) => e ? rej(e) : res(k)));
const NAME = /^[\p{L}\p{N} _.-]{3,20}$/u;
const userByName = name => { const k = keyOf(clean(name, 20)); return own(db.users, k) ? db.users[k] : null; };
function newToken(user) { const t = crypto.randomBytes(32).toString('base64url'); user.tokens = [...(user.tokens || []), sha(t)].slice(-5); saveSoon(); return t; }
const profile = u => ({ name: u.name, joined: u.joined, flights: u.flights || 0, minutes: u.minutes || 0, km: u.km || 0, company: u.company && own(db.companies, u.company) ? db.companies[u.company].name : null });

const attempts = new Map(); // login attempts per address
function throttled(ip) {
  const now = Date.now(), list = (attempts.get(ip) || []).filter(t => now - t < 300000);
  list.push(now); attempts.set(ip, list); return list.length > 10;
}
setInterval(() => { const now = Date.now(); for (const [ip, l] of attempts) if (l.every(t => now - t > 300000)) attempts.delete(ip); }, 60000).unref();

/* ---------- static files (the browser version of the game) ---------- */
const server = http.createServer((req, res) => {
  let url; try { url = decodeURIComponent(req.url.split('?')[0]); } catch (e) { res.writeHead(400); return res.end(); }
  if (url === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: true, protocol: PROTOCOL, players: [...clients].filter(c => c.ready).length })); }
  const ok = /^\/($|index\.html$|(js|css|img|data|data\/buildings|vendor)\/[\w.-]+\.(js|css|png|jpg|json|bin)$)/.test(url);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!ok || url.includes('..') || !file.startsWith(ROOT)) { res.writeHead(404); return res.end('not found'); }
  fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data); });
});

/* ---------- WebSocket plumbing ---------- */
const clients = new Set();
let nextId = 1;
function frame(text) {
  const p = Buffer.from(text), n = p.length;
  let head;
  if (n < 126) head = Buffer.from([0x81, n]); else if (n < 65536) head = Buffer.from([0x81, 126, n >> 8, n & 255]);
  else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, p]);
}
const send = (c, obj) => { if (!c.socket.destroyed) c.socket.write(frame(JSON.stringify(obj))); };
const inRoom = (c, obj, includeSelf) => { for (const o of clients) if (o.ready && o.room === c.room && (includeSelf || o !== c)) send(o, obj); };
const online = userKey => [...clients].find(c => c.user === userKey);
const toUser = (userKey, obj) => { for (const c of clients) if (c.user === userKey) send(c, obj); };

/* ---------- friends ---------- */
function friendList(u) {
  const info = k => { const f = db.users[k], c = online(k); return { name: f.name, online: !!c, room: c && c.ready ? c.room : null }; };
  return { friends: (u.friends || []).filter(k => own(db.users, k)).map(info), requests: (u.requests || []).filter(k => own(db.users, k)).map(k => db.users[k].name) };
}
const pushFriends = k => { if (own(db.users, k)) toUser(k, Object.assign({ t: 'friends' }, friendList(db.users[k]))); };

/* ---------- shared airlines ---------- */
function companyView(id) {
  const co = db.companies[id];
  return { name: co.name, code: co.code, invite: co.invite, owner: db.users[co.owner] ? db.users[co.owner].name : '', members: co.members.filter(k => own(db.users, k)).map(k => ({ name: db.users[k].name, online: !!online(k), flights: co.stats[k] || 0 })), routes: co.routes, log: co.log.slice(-20), km: co.km, flights: co.flights };
}
const pushCompany = id => { const co = db.companies[id]; if (!co) return; const view = companyView(id); for (const k of co.members) toUser(k, { t: 'company', company: view }); };
const AIRPORT = /^[A-Z0-9]{3,4}$/;

/* ---------- requests from a signed-in player: each returns the reply data or throws an error code ---------- */
const fail = code => { throw Object.assign(new Error(code), { code }); };
const requests = {
  profile(c, u, m) { const other = m.name ? userByName(m.name) : u; return other ? { profile: profile(other) } : fail('noSuchPlayer'); },
  friends(c, u) { return friendList(u); },
  friend_add(c, u, m) {
    const other = userByName(m.name), me = keyOf(u.name);
    if (!other || other === u) fail('noSuchPlayer');
    const k = keyOf(other.name);
    u.friends = u.friends || []; other.friends = other.friends || []; u.requests = u.requests || []; other.requests = other.requests || [];
    if (u.friends.includes(k)) return friendList(u);
    if (u.requests.includes(k)) { // they asked first: accept
      u.requests = u.requests.filter(x => x !== k); other.requests = other.requests.filter(x => x !== me); u.friends.push(k); other.friends.push(me);
    } else if (!other.requests.includes(me)) { if (other.requests.length >= 50) fail('tooMany'); other.requests.push(me); }
    saveSoon(); pushFriends(k); pushFriends(me); return friendList(u);
  },
  friend_remove(c, u, m) {
    const other = userByName(m.name), me = keyOf(u.name); if (!other) fail('noSuchPlayer');
    const k = keyOf(other.name);
    for (const [who, x] of [[u, k], [other, me]]) { who.friends = (who.friends || []).filter(y => y !== x); who.requests = (who.requests || []).filter(y => y !== x); }
    saveSoon(); pushFriends(k); pushFriends(me); return friendList(u);
  },
  company(c, u) { return { company: u.company && db.companies[u.company] ? companyView(u.company) : null }; },
  company_create(c, u, m) {
    if (u.company && db.companies[u.company]) fail('alreadyInCompany');
    const name = clean(m.name, 30), code = clean(m.code, 3).toUpperCase();
    if (name.length < 3 || !/^[A-Z0-9]{2,3}$/.test(code)) fail('badName');
    if (Object.values(db.companies).some(x => keyOf(x.name) === keyOf(name))) fail('nameTaken');
    const id = 'c' + crypto.randomBytes(6).toString('hex');
    db.companies[id] = { name, code, owner: keyOf(u.name), invite: crypto.randomBytes(4).toString('hex'), members: [keyOf(u.name)], routes: [], log: [], stats: {}, km: 0, flights: 0 };
    u.company = id; saveSoon(); return { company: companyView(id) };
  },
  company_join(c, u, m) {
    if (u.company && db.companies[u.company]) fail('alreadyInCompany');
    const invite = clean(m.invite, 16).toLowerCase(), id = Object.keys(db.companies).find(k => db.companies[k].invite === invite);
    if (!id) fail('badInvite');
    const co = db.companies[id]; if (co.members.length >= 50) fail('tooMany');
    co.members.push(keyOf(u.name)); u.company = id; saveSoon(); pushCompany(id); return { company: companyView(id) };
  },
  company_leave(c, u) {
    const id = u.company, co = id && db.companies[id]; if (!co) fail('noCompany');
    co.members = co.members.filter(k => k !== keyOf(u.name)); u.company = null;
    if (!co.members.length) delete db.companies[id]; else { if (co.owner === keyOf(u.name)) co.owner = co.members[0]; pushCompany(id); }
    saveSoon(); return { company: null };
  },
  company_route(c, u, m) {
    const id = u.company, co = id && db.companies[id]; if (!co) fail('noCompany');
    const from = clean(m.from, 4).toUpperCase(), to = clean(m.to, 4).toUpperCase();
    if (!AIRPORT.test(from) || !AIRPORT.test(to) || from === to) fail('badRoute');
    const at = co.routes.findIndex(r => r.from === from && r.to === to);
    if (m.remove) { if (at < 0) fail('badRoute'); if (co.owner !== keyOf(u.name) && co.routes[at].by !== u.name) fail('notAllowed'); co.routes.splice(at, 1); }
    else if (at < 0) { if (co.routes.length >= 60) fail('tooMany'); co.routes.push({ from, to, by: u.name }); }
    saveSoon(); pushCompany(id); return { company: companyView(id) };
  },
  /* a completed flight reported by the game: plausibility is checked, it is still the player's own report */
  flight(c, u, m) {
    const from = clean(m.from, 4).toUpperCase(), to = clean(m.to, 4).toUpperCase(), minutes = +m.minutes, km = +m.km;
    if (!AIRPORT.test(from) || !AIRPORT.test(to) || !(minutes > 0.5 && minutes < 1500) || !(km >= 0 && km < 20000) || km > minutes * 18 + 20) fail('badFlight');
    const now = Date.now(); if (now - (u.lastFlight || 0) < 60000) fail('tooSoon'); u.lastFlight = now;
    u.flights = (u.flights || 0) + 1; u.minutes = Math.round((u.minutes || 0) + minutes); u.km = Math.round((u.km || 0) + km);
    const id = u.company, co = id && db.companies[id];
    if (co) { co.flights++; co.km = Math.round(co.km + km); co.stats[keyOf(u.name)] = (co.stats[keyOf(u.name)] || 0) + 1; co.log = [...co.log, { by: u.name, from, to, km: Math.round(km), at: now }].slice(-100); pushCompany(id); }
    saveSoon(); return { profile: profile(u) };
  },
  save_put(c, u, m) {
    if (!m.data || typeof m.data !== 'object' || JSON.stringify(m.data).length > 200000) fail('saveTooBig');
    u.save = { data: m.data, at: Date.now() }; saveSoon(); return { at: u.save.at };
  },
  save_get(c, u) { return u.save ? { data: u.save.data, at: u.save.at } : { data: null, at: 0 }; },
  logout(c, u, m) { u.tokens = (u.tokens || []).filter(h => h !== sha(String(m.token || ''))); saveSoon(); return {}; }
};

async function authenticate(c, m) {
  const reply = o => send(c, Object.assign({ t: 'reply', rid: m.rid }, o));
  if (c.busy) return reply({ error: 'busy' });
  c.busy = true;
  try {
    let user = null, token = null;
    if (m.t === 'resume') {
      user = userByName(m.name);
      if (!user || !(user.tokens || []).includes(sha(String(m.token || '')))) return reply({ error: 'badToken' });
      token = m.token;
    } else {
      if (throttled(c.ip)) return reply({ error: 'tooManyAttempts' });
      const name = clean(m.name, 20), password = String(m.password || '');
      if (!NAME.test(name)) return reply({ error: 'badName' });
      if (password.length < 8 || password.length > 100) return reply({ error: 'weakPassword' });
      if (m.t === 'register') {
        const salt = crypto.randomBytes(16).toString('hex'), hash = (await scrypt(password, salt)).toString('hex');
        if (userByName(name)) return reply({ error: 'nameTaken' }); // checked after hashing: no gap before the write
        user = db.users[keyOf(name)] = { name, salt, hash, joined: Date.now() };
      } else {
        const found = userByName(name), hash = await scrypt(password, found ? found.salt : 'no-such-user');
        if (!found || !crypto.timingSafeEqual(hash, Buffer.from(found.hash, 'hex'))) return reply({ error: 'wrongPassword' });
        user = found;
      }
      token = newToken(user);
    }
    c.user = keyOf(user.name); c.name = user.name;
    reply({ name: user.name, token, profile: profile(user), protocol: PROTOCOL });
    send(c, Object.assign({ t: 'friends' }, friendList(user)));
    if (user.company && db.companies[user.company]) send(c, { t: 'company', company: companyView(user.company) });
    for (const k of user.friends || []) pushFriends(k);
  } catch (e) { console.error(e); reply({ error: 'server' }); } finally { c.busy = false; }
}

function join(c, m) {
  if (c.ready) inRoom(c, { t: 'leave', id: c.id });
  c.ready = true; c.room = clean(m.room, 20) || 'public'; c.airline = clean(m.airline, 30); c.last = null;
  send(c, { t: 'welcome', id: c.id, room: c.room });
  for (const o of clients) if (o.ready && o !== c && o.room === c.room) { send(c, { t: 'join', id: o.id, name: o.name, airline: o.airline }); if (o.last) send(c, o.last.msg); }
  inRoom(c, { t: 'join', id: c.id, name: c.name, airline: c.airline });
}

/* a position is relayed only when it is physically possible; a new flight announces itself with "spawn" */
function position(c, m) {
  const n = v => (Number.isFinite(v) ? v : NaN), now = Date.now();
  const lat = n(m.lat), lon = n(m.lon), alt = n(m.alt), gs = n(m.gs);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && alt > -500 && alt < 20000 && gs >= 0 && gs < 450)) return;
  if (now - (c.lastState || 0) < 60) return;
  if (c.last) {
    const dt = Math.max(0.2, (now - c.last.at) / 1000), dy = (lat - c.last.msg.lat) * 111000, dx = (lon - c.last.msg.lon) * 111000 * Math.cos(lat * Math.PI / 180);
    if (Math.hypot(dx, dy) / dt > 500) { c.rejected = (c.rejected || 0) + 1; return; }
  }
  c.lastState = now;
  const a = v => (Number.isFinite(v) ? v : 0);
  const msg = { t: 'state', id: c.id, name: c.name, airline: c.airline, lat, lon, alt, gs, psi: a(m.psi), theta: a(m.theta), phi: a(m.phi), gear: a(m.gear), ac: clean(m.ac, 8) };
  c.last = { at: now, msg }; inRoom(c, msg);
}

function handle(c, text) {
  let m; try { m = JSON.parse(text); } catch (e) { return; }
  if (!m || typeof m.t !== 'string') return;
  if (m.t === 'ping') return send(c, { t: 'pong' });
  if (m.t === 'register' || m.t === 'login' || m.t === 'resume') return void authenticate(c, m);
  if (m.t === 'hello' && !c.user) { // version 2.00 games and guests: fly and chat, no account features
    c.name = (clean(m.name, 16) || 'Pilot') + '-' + c.id + ' (guest)'; return join(c, m);
  }
  if (m.t === 'join' && c.user) return join(c, m);
  if (m.t === 'state' && c.ready) return position(c, m);
  if (m.t === 'spawn' && c.ready) { if (Date.now() - (c.spawned || 0) > 5000) { c.spawned = Date.now(); c.last = null; } return; }
  if (m.t === 'chat' && c.ready) { const now = Date.now(); if (now - (c.lastChat || 0) < 700) return; c.lastChat = now; const text2 = clean(m.text, 200); if (text2) inRoom(c, { t: 'chat', name: c.name, text: text2 }, true); return; }
  if (own(requests, m.t)) {
    const user = c.user && db.users[c.user];
    if (!user) return send(c, { t: 'reply', rid: m.rid, error: 'signIn' });
    try { send(c, Object.assign({ t: 'reply', rid: m.rid }, requests[m.t](c, user, m))); }
    catch (e) { if (!e.code) console.error(e); send(c, { t: 'reply', rid: m.rid, error: e.code || 'server' }); }
  }
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  const ip = (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || socket.remoteAddress;
  if (!key || clients.size >= MAX_CLIENTS || [...clients].filter(c => c.ip === ip).length >= MAX_PER_IP) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  const c = { socket, ip, id: nextId++, buf: Buffer.alloc(0), parts: [], size: 0, ready: false, seen: Date.now() };
  clients.add(c);
  const drop = () => {
    if (!clients.delete(c)) return;
    if (c.ready) inRoom(c, { t: 'leave', id: c.id });
    if (c.user && db.users[c.user]) for (const k of db.users[c.user].friends || []) pushFriends(k);
    socket.destroy();
  };
  c.drop = drop;
  socket.on('data', d => {
    c.seen = Date.now();
    c.buf = Buffer.concat([c.buf, d]);
    const limit = c.user ? 260000 : 4096; // only signed-in players may send big messages (cloud saves)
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
        if (fin) { const text = Buffer.concat(c.parts).toString(); c.parts = []; c.size = 0; handle(c, text); }
      }
    }
  });
  socket.on('close', drop); socket.on('error', drop);
});
setInterval(() => { for (const c of clients) if (Date.now() - c.seen > 30000) c.drop(); }, 5000).unref();
server.listen(PORT, () => console.log('Flight Simulator Tajikistan server: http://localhost:' + PORT));
module.exports = server;
