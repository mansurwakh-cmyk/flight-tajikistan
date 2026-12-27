/* Zero-dependency game server: serves the game files and relays multiplayer messages over WebSocket.
   Run: node server/server.js   then open http://<computer-ip>:8080 on each phone. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', 'web'), PORT = process.env.PORT || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png' };
const clients = new Set();
let nextId = 1;

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  const ok = /^\/($|index\.html$|js\/[\w.-]+\.js$|css\/[\w.-]+\.css$)/.test(url);
  if (!ok || !file.startsWith(ROOT)) { res.writeHead(404); return res.end('not found'); }
  fs.readFile(file, (err, data) => { if (err) { res.writeHead(404); return res.end('not found'); } res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(data); });
});

function frame(text) {
  const p = Buffer.from(text), n = p.length;
  const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : null;
  return head ? Buffer.concat([head, p]) : null;
}
const send = (c, obj) => { if (!c.socket.destroyed) c.socket.write(frame(JSON.stringify(obj))); };
const room = (c, obj, includeSelf) => { for (const o of clients) if (o.ready && o.room === c.room && (includeSelf || o !== c)) send(o, obj); };
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, '').slice(0, n);
const num = v => (Number.isFinite(v) ? v : 0);

function handle(c, text) {
  let m; try { m = JSON.parse(text); } catch (e) { return; }
  if (m.t === 'hello' && !c.ready) {
    c.ready = true; c.name = clean(m.name, 20) || 'Pilot' + c.id; c.room = clean(m.room, 20) || 'public'; c.airline = clean(m.airline, 30);
    send(c, { t: 'welcome', id: c.id });
    for (const o of clients) if (o.ready && o !== c && o.room === c.room) send(c, { t: 'join', id: o.id, name: o.name, airline: o.airline });
    room(c, { t: 'join', id: c.id, name: c.name, airline: c.airline });
  } else if (!c.ready) return;
  else if (m.t === 'ping') send(c, { t: 'pong' });
  else if (m.t === 'state') room(c, { t: 'state', id: c.id, name: c.name, airline: c.airline, lat: num(m.lat), lon: num(m.lon), alt: num(m.alt), psi: num(m.psi), theta: num(m.theta), phi: num(m.phi), gear: num(m.gear), gs: num(m.gs), ac: clean(m.ac, 8) });
  else if (m.t === 'chat') { const now = Date.now(); if (now - (c.lastChat || 0) < 500) return; c.lastChat = now; room(c, { t: 'chat', name: c.name, text: clean(m.text, 200) }, true); }
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || clients.size >= 100) return socket.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  const c = { socket, id: nextId++, buf: Buffer.alloc(0), ready: false };
  clients.add(c);
  const drop = () => { if (!clients.delete(c)) return; if (c.ready) room(c, { t: 'leave', id: c.id }); socket.destroy(); };
  socket.on('data', d => {
    c.buf = Buffer.concat([c.buf, d]);
    if (c.buf.length > 16384) return drop();
    while (c.buf.length >= 6) {
      const op = c.buf[0] & 15, masked = c.buf[1] & 128; let len = c.buf[1] & 127, off = 2;
      if (len === 126) { len = c.buf.readUInt16BE(2); off = 4; } else if (len === 127) return drop();
      if (!masked) return drop();
      if (c.buf.length < off + 4 + len) return;
      const mask = c.buf.subarray(off, off + 4), data = Buffer.from(c.buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
      c.buf = c.buf.subarray(off + 4 + len);
      if (op === 8) return drop();
      if (op === 1) handle(c, data.toString());
    }
  });
  socket.on('close', drop); socket.on('error', drop);
});
server.listen(PORT, () => console.log('Flight Simulator Tajikistan server: http://localhost:' + PORT));
module.exports = server;
