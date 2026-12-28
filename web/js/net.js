/* net.js — real multiplayer client. No bots: if the server is unreachable the game says OFFLINE. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const net = F.net = { status: 'offline', players: new Map(), chat: [], id: null, room: null, account: null, friends: [], requests: [], company: null, lastError: null, onChange: () => {} };
  let ws = null, timer = 0, beat = 0, heard = 0, rid = 1;
  const waiting = new Map();

  function reset() {
    net.status = 'offline'; net.players.clear(); net.account = null; net.friends = []; net.requests = []; net.company = null; net.room = null;
    for (const [, p] of waiting) p.reject(new Error('offline')); waiting.clear();
  }
  const raw = obj => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };
  /* a question to the server: resolves with its reply, rejects with the server's error code */
  net.request = (type, data) => new Promise((resolve, reject) => {
    if (!ws || ws.readyState !== 1) return reject(new Error('offline'));
    const id = rid++, to = setTimeout(() => { waiting.delete(id); reject(new Error('timeout')); }, 10000);
    waiting.set(id, { resolve: v => { clearTimeout(to); resolve(v); }, reject: e => { clearTimeout(to); reject(e); } });
    raw(Object.assign({}, data, { t: type, rid: id }));
  });

  /* opts: { mode: 'register' | 'login' | 'resume' | 'guest', name, password, token, room, airline } */
  net.connect = function (url, opts) {
    net.disconnect();
    try { ws = new WebSocket(url); } catch (e) { net.status = 'offline'; return Promise.reject(new Error('unreachable')); }
    net.status = 'connecting'; net.lastError = null; net.onChange('status');
    const sock = ws;
    return new Promise((resolve, reject) => {
      const to = setTimeout(() => { if (sock.readyState !== 1) sock.close(); }, 8000);
      const gone = () => { clearTimeout(to); if (ws !== sock) return; ws = null; reset(); net.onChange('status'); reject(new Error('unreachable')); };
      sock.onclose = sock.onerror = gone;
      sock.onopen = () => {
        clearTimeout(to); heard = Date.now(); clearInterval(beat);
        beat = setInterval(() => { if (ws !== sock) return clearInterval(beat); if (Date.now() - heard > 12000) { sock.close(); ws = null; reset(); net.onChange('status'); } else raw({ t: 'ping' }); }, 3000);
        const room = { room: opts.room, airline: opts.airline };
        const online = () => { net.status = 'online'; net.onChange('status'); };
        if (opts.mode === 'guest') { raw(Object.assign({ t: 'hello', name: opts.name }, room)); online(); return resolve({ guest: true }); }
        net.request(opts.mode, { name: opts.name, password: opts.password, token: opts.token }).then(r => {
          net.account = { name: r.name, token: r.token, profile: r.profile }; raw(Object.assign({ t: 'join' }, room)); online(); resolve(net.account);
        }).catch(e => { net.lastError = e.message; net.disconnect(); net.onChange('status'); reject(e); });
      };
      sock.onmessage = e => { heard = Date.now(); receive(e.data); };
    });
  };
  function receive(text) {
    let m; try { m = JSON.parse(text); } catch (_) { return; }
    if (m.t === 'pong') return;
    if (m.t === 'reply') { const p = waiting.get(m.rid); if (p) { waiting.delete(m.rid); if (m.error) p.reject(new Error(m.error)); else p.resolve(m); } return; }
    if (m.t === 'welcome') { net.id = m.id; net.room = m.room; net.players.clear(); }
    else if (m.t === 'state') { const p = net.players.get(m.id) || {}; Object.assign(p, m, { seen: Date.now() }); net.players.set(m.id, p); }
    else if (m.t === 'join') net.players.set(m.id, { id: m.id, name: m.name, airline: m.airline, seen: Date.now() });
    else if (m.t === 'leave') net.players.delete(m.id);
    else if (m.t === 'chat') { net.chat.push({ name: m.name, text: m.text }); if (net.chat.length > 50) net.chat.shift(); }
    else if (m.t === 'friends') { net.friends = m.friends; net.requests = m.requests; }
    else if (m.t === 'company') net.company = m.company;
    net.onChange(m.t);
  }
  net.disconnect = function () { if (ws) { const s = ws; ws = null; s.close(); } clearInterval(beat); reset(); };
  net.join = (room, airline) => raw({ t: 'join', room, airline });
  net.spawn = () => raw({ t: 'spawn' });
  net.sendState = function (s, acId) {
    if (net.status !== 'online' || Date.now() - timer < 100) return; timer = Date.now();
    raw({ t: 'state', lat: s.lat, lon: s.lon, alt: s.alt, psi: s.psi, theta: s.theta, phi: s.phi, gear: s.gearPos, ac: acId, gs: s.gs });
  };
  net.say = text => { if (net.status === 'online' && text.trim()) raw({ t: 'chat', text: text.slice(0, 200) }); };
  if (typeof module !== 'undefined') module.exports = net;
})(typeof window !== 'undefined' ? window : globalThis);
