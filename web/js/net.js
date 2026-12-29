/* net.js — real multiplayer client. No bots: if the server is unreachable the game says OFFLINE. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const net = F.net = { status: 'offline', players: new Map(), chat: [], id: null, room: null, account: null, friends: [], requests: [], blocked: [], company: null, invite: null, kicked: null, lastError: null, onChange: () => {} };
  let ws = null, timer = 0, beat = 0, heard = 0, rid = 1;
  const waiting = new Map();

  function reset() {
    net.status = 'offline'; net.players.clear(); net.account = null; net.friends = []; net.requests = []; net.blocked = []; net.company = null; net.room = null; net.invite = null;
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

  /* opts: { mode: 'register' | 'login' | 'resume' | 'guest' | 'google' | 'recover' | 'link_start' | 'link_finish', name, password, token, idToken, code, link, key, pin, use, room, airline, platform }
     guest makes a permanent guest account with its own player ID; the reply carries a recovery code once */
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
        net.room_ = { room: opts.room, airline: opts.airline };
        net.request(opts.mode, { name: opts.name, password: opts.password, token: opts.token, idToken: opts.idToken, code: opts.code, link: opts.link, key: opts.key, pin: opts.pin, use: opts.use, state: opts.state, platform: opts.platform }).then(r => {
          if (r.conflict) { resolve({ conflict: r.conflict }); return; } // Google account already has its own progress
          if (opts.mode === 'link_start') { resolve(r); return; } // signing in through the browser: not signed in yet
          adopt(r); resolve(net.account);
        }).catch(e => { net.lastError = e.message; net.disconnect(); net.onChange('status'); reject(e); });
      };
      sock.onmessage = e => { heard = Date.now(); receive(e.data); };
    });
  };
  function adopt(r) {
    net.account = { name: r.name, token: r.token, me: r.me, profile: r.profile, wallet: r.wallet, imported: r.imported, saveVersion: r.saveVersion, recovery: r.recovery, created: r.created, linked: r.linked, otherAccount: r.otherAccount, protocol: r.protocol };
    raw(Object.assign({ t: 'join' }, net.room_)); net.status = 'online'; net.onChange('status'); net.onChange('account');
  }
  /* add Google sign-in to the account in use (or switch to the Google account); use: 'google' | 'device' after a conflict */
  const signIn = (type, data) => net.request(type, data).then(r => { if (r.conflict) return { conflict: r.conflict }; adopt(r); return net.account; });
  net.google = (idToken, use) => signIn('google', { idToken, use, platform: net.platform });
  /* sign in through the phone's browser: start returns { link, key, path }, finish takes the number that page showed */
  net.linkStart = () => net.request('link_start');
  net.linkFinish = (link, key, pin, use) => signIn('link_finish', { link, key, pin, use, platform: net.platform });
  /* a guest or Google player adds a name and password to the same account */
  net.register = (name, password) => signIn('register', { name, password, platform: net.platform });
  function receive(text) {
    let m; try { m = JSON.parse(text); } catch (_) { return; }
    if (m.t === 'pong') return;
    if (m.t === 'reply') { const p = waiting.get(m.rid); if (p) { waiting.delete(m.rid); if (m.error) p.reject(new Error(m.error)); else p.resolve(m); } return; }
    if (m.t === 'welcome') { net.id = m.id; net.room = m.room; net.players.clear(); }
    else if (m.t === 'state') { const p = net.players.get(m.id) || {}; Object.assign(p, m, { seen: Date.now() }); net.players.set(m.id, p); }
    else if (m.t === 'join') net.players.set(m.id, { id: m.id, name: m.name, airline: m.airline, seen: Date.now() });
    else if (m.t === 'leave') net.players.delete(m.id);
    else if (m.t === 'chat') { net.chat.push({ name: m.name, text: m.text }); if (net.chat.length > 50) net.chat.shift(); }
    else if (m.t === 'friends') { net.friends = m.friends; net.requests = m.requests; net.blocked = m.blocked || []; }
    else if (m.t === 'kicked') net.kicked = m.reason;
    else if (m.t === 'invite') net.invite = { from: m.from, room: m.room };
    else if (m.t === 'company') net.company = m.company;
    net.onChange(m.t);
  }
  net.disconnect = function () { if (ws) { const s = ws; ws = null; s.close(); } clearInterval(beat); reset(); };
  net.join = (room, airline) => { net.room_ = { room, airline }; raw({ t: 'join', room, airline }); };
  net.rooms = () => net.request('rooms').then(r => r.rooms);
  net.spawn = () => raw({ t: 'spawn' });
  net.sendState = function (s, acId) {
    if (net.status !== 'online' || Date.now() - timer < 100) return; timer = Date.now();
    raw({ t: 'state', lat: s.lat, lon: s.lon, alt: s.alt, psi: s.psi, theta: s.theta, phi: s.phi, gear: s.gearPos, ac: acId, gs: s.gs });
  };
  net.say = text => { if (net.status === 'online' && text.trim()) raw({ t: 'chat', text: text.slice(0, 200) }); };
  if (typeof module !== 'undefined') module.exports = net;
})(typeof window !== 'undefined' ? window : globalThis);
