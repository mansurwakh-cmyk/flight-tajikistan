/* traffic.js — version 5.00: computer-flown aircraft around the player. Each one follows a plausible path:
   a departure (take-off roll and climb on the runway heading), an arrival (a 3° approach, touchdown and roll-out)
   or a cruise at a level altitude. Their paths are simple; they are not flown by the flight model. Tested in Node. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const D = Math.PI / 180;
  const R = F.traffic = { MAX: { off: 0, low: 4, high: 9 } };
  const pick = (rnd, list) => list[Math.floor(rnd() * list.length) % list.length];

  /* env: { geo, airports (near the player), aircraft (catalogue), airlines, rnd() } */
  R.create = function (env) {
    const geo = env.geo, rnd = env.rnd || Math.random, list = [];
    let serial = 0, wait = 0;
    function spawn(own, kind) {
      const airline = pick(rnd, env.airlines.filter(a => a.fleet && a.id !== 'mansur'));
      const types = airline.fleet.map(id => env.aircraft.find(a => a.id === id)).filter(Boolean);
      if (!types.length) return null;
      const ports = env.airports().filter(a => a.type !== 'fiction' && geo.haversine(own.lat, own.lon, a.lat, a.lon) < 45000);
      let port = ports.length ? pick(rnd, ports) : null;
      const fit = port ? types.filter(s => s.minRwy <= port.len) : [];
      if (!fit.length) { port = null; kind = 'cruise'; }
      if (kind === 'cruise') port = null;
      const spec = pick(rnd, fit.length ? fit : types);
      const p = { id: 'ai' + (++serial), ac: spec.id, airline, callsign: airline.code + ' ' + (100 + Math.floor(rnd() * 800)), kind, port, spec, t: 0, theta: 0, phi: 0, gear: true };
      const slow = spec.prop ? 0.55 : 1;
      if (kind === 'cruise') {
        const hdg = rnd() * 360, from = geo.offset(own.lat, own.lon, (hdg + 180 + (rnd() - 0.5) * 60 + 360) % 360, 18000 + rnd() * 12000);
        Object.assign(p, { lat: from.lat, lon: from.lon, hdg, alt: Math.min(spec.ceil, Math.max(own.alt + (rnd() - 0.4) * 1500, geo.height(from.lat, from.lon) + 1500)), speed: spec.cruise * 0.9, gear: false, life: 400 });
      } else {
        const hdg = port.hdg + (rnd() < 0.5 ? 180 : 0);
        p.hdg = hdg % 360; p.elev = port.elev;
        const at = d => geo.offset(port.lat, port.lon, d < 0 ? (p.hdg + 180) % 360 : p.hdg, Math.abs(d));
        if (kind === 'departure') { p.along = -port.len / 2 + 40; p.speed = 0; p.v2 = 75 * slow; p.life = 300; }
        else { p.along = -port.len / 2 + 300 - 9000 - rnd() * 4000; p.speed = 78 * slow; p.v2 = p.speed; p.life = 400; }
        const q = at(p.along); p.lat = q.lat; p.lon = q.lon;
        p.alt = kind === 'departure' ? port.elev + 3 : port.elev + 15 + (-port.len / 2 + 300 - p.along) * Math.tan(3 * D);
      }
      return p;
    }
    function move(p, dt) {
      p.t += dt;
      if (p.kind === 'departure') {
        p.speed = Math.min(p.spec.prop ? 120 : 190, p.speed + (p.speed < p.v2 ? 2.4 : 1) * dt);
        p.along += p.speed * dt;
        if (p.speed > p.v2 * 0.95) { p.alt += Math.min(11, p.speed * 0.09) * dt; p.theta = 8 * D; p.gear = p.alt < p.elev + 60; }
      } else if (p.kind === 'arrival') {
        const aim = -p.port.len / 2 + 300;
        if (p.along < aim) { p.alt = p.elev + 3 + (aim - p.along) * Math.tan(3 * D); p.theta = 2 * D; }
        else { p.alt = p.elev + 3; p.theta = 0; p.speed = Math.max(0, p.speed - 2.2 * dt); if (p.speed < 6) p.life = Math.min(p.life, p.t + 8); }
        p.along += p.speed * dt;
      }
      if (p.kind === 'cruise') { const q = geo.offset(p.lat, p.lon, p.hdg, p.speed * dt); p.lat = q.lat; p.lon = q.lon; p.alt = Math.max(p.alt, geo.height(p.lat, p.lon) + 800); }
      else { const q = geo.offset(p.port.lat, p.port.lon, p.along < 0 ? (p.hdg + 180) % 360 : p.hdg, Math.abs(p.along)); p.lat = q.lat; p.lon = q.lon; }
      p.psi = p.hdg * D;
    }
    return {
      list,
      /* own: { lat, lon, alt }; level: off | low | high */
      step(dt, own, level) {
        const max = R.MAX[level] || 0;
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i]; move(p, dt);
          if (p.t > p.life || geo.haversine(own.lat, own.lon, p.lat, p.lon) > 60000) list.splice(i, 1);
        }
        while (list.length > max) list.pop();
        if ((wait -= dt) > 0 || list.length >= max) return;
        wait = level === 'high' ? 8 : 20;
        const roll = rnd(), kind = roll < 0.35 ? 'arrival' : roll < 0.65 ? 'departure' : 'cruise';
        /* one aircraft at a time on a runway */
        const p = spawn(own, kind);
        if (p && !(p.port && list.some(q => q.port === p.port))) list.push(p);
      }
    };
  };
  if (typeof module !== 'undefined') module.exports = R;
})(typeof window !== 'undefined' ? window : globalThis);
