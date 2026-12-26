/* net.js — real WebSocket multiplayer client. No bots: if the server is unreachable the game says OFFLINE. */
(function () {
  'use strict';
  const F = window.FST;
  const net = F.net = { status: 'offline', players: new Map(), chat: [], id: null, onChange: () => {} };
  let ws = null, timer = 0, beat = 0, heard = 0;
  net.connect = function (url, hello) {
    net.disconnect();
    try { ws = new WebSocket(url); } catch (e) { net.status = 'offline'; net.onChange('error'); return; }
    net.status = 'connecting'; net.onChange('status');
    const sock = ws, to = setTimeout(() => { if (sock.readyState !== 1) sock.close(); }, 5000);
    sock.onopen = () => { clearTimeout(to); net.status = 'online'; sock.send(JSON.stringify(Object.assign({ t: 'hello' }, hello))); net.onChange('status');
      heard = Date.now(); clearInterval(beat);
      beat = setInterval(() => { if (ws !== sock) return clearInterval(beat); if (Date.now() - heard > 12000) { sock.close(); ws = null; net.status = 'offline'; net.players.clear(); net.onChange('status'); } else if (sock.readyState === 1) sock.send('{"t":"ping"}'); }, 3000); };
    sock.onclose = sock.onerror = () => { clearTimeout(to); if (ws !== sock) return; ws = null; net.status = 'offline'; net.players.clear(); net.onChange('status'); };
    sock.onmessage = e => {
      heard = Date.now();
      let m; try { m = JSON.parse(e.data); } catch (_) { return; }
      if (m.t === 'pong') return;
      if (m.t === 'welcome') net.id = m.id;
      else if (m.t === 'state') { const p = net.players.get(m.id) || {}; Object.assign(p, m, { seen: Date.now() }); net.players.set(m.id, p); return net.onChange('state'); }
      else if (m.t === 'join') net.players.set(m.id, { id: m.id, name: m.name, airline: m.airline, seen: Date.now() });
      else if (m.t === 'leave') net.players.delete(m.id);
      else if (m.t === 'chat') { net.chat.push({ name: m.name, text: m.text }); if (net.chat.length > 50) net.chat.shift(); }
      net.onChange(m.t);
    };
  };
  net.disconnect = function () { if (ws) { const s = ws; ws = null; s.close(); } net.status = 'offline'; net.players.clear(); };
  net.sendState = function (s, acId) {
    if (net.status !== 'online' || Date.now() - timer < 100) return; timer = Date.now();
    ws.send(JSON.stringify({ t: 'state', lat: s.lat, lon: s.lon, alt: s.alt, psi: s.psi, theta: s.theta, phi: s.phi, gear: s.gearPos, ac: acId, gs: s.gs }));
  };
  net.say = text => { if (net.status === 'online' && text.trim()) ws.send(JSON.stringify({ t: 'chat', text: text.slice(0, 200) })); };
})();
