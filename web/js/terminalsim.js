/* terminalsim.js — life inside a terminal, without any 3D: a flight timetable and the people who follow it.
   Departing passengers queue at check-in, pass security, wait in the lounge and board; arriving ones
   collect their bags and leave. Coordinates in metres: x along the hall, z from the entrance (-18) to
   the airside windows (+18). The timetable is part of the game, not a real airport's. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const PI = Math.PI;
  const SPEED = 1.35; // walking pace, m/s
  const EVERY = 75;   // seconds between departures
  const MINUTE = 3;   // seconds for one minute on the airport clock

  const HALL = {
    w: 72, d: 36,
    entrance: [-31, -17],
    desks: [-25, -21, -17, -13].map(x => ({ x, z: -3 })),
    security: { x: -2, z: 0, queue: [-6, 0], after: [2.5, 0] },
    gates: [{ label: 'A1', x: 14 }, { label: 'A2', x: 29 }],
    shops: [{ x: 8, z: -14.5 }, { x: 18, z: -14.5 }, { x: 28, z: -14.5 }],
    tables: [[8, -7], [11.5, -5.5], [15, -7.5], [18.5, -5.5]],
    carousel: { x: -20, z: 10.5, rx: 6, rz: 2.6 },
    arrivals: [-4, 14], exit: [-35, 9]
  };
  const seatsOf = g => { const out = []; for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) out.push({ x: HALL.gates[g].x - 5.2 + i * 1.3 + (i > 3 ? 0.8 : 0), z: 6 + r * 2.4 }); return out; };
  const tableSeats = []; for (const [x, z] of HALL.tables) tableSeats.push({ x: x - 0.75, z, h: PI / 2 }, { x: x + 0.75, z, h: -PI / 2 });

  const stream = seed => { let s = (seed * 2654435761 + 99991) >>> 0; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  const clockText = m => { m = ((Math.floor(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };

  /* opts: { seed, max, hour, places: [{id, name}], airlines: [{code, name, c1, c2}] } */
  function create(opts) {
    const r = stream(opts.seed || 7), max = opts.max || 48, places = opts.places, airlines = opts.airlines;
    const startMin = Math.round((opts.hour == null ? 11 : opts.hour) * 60);
    const pick = list => list[Math.floor(r() * list.length)];
    const jitter = w => (r() - 0.5) * w;
    let time = 0, nextId = 1, nextFlight = 0, nextArrival = 20, n = 0;
    const agents = [], flights = [], arrivals = [], bags = [], belts = [];
    const desks = HALL.desks.map(() => ({ who: null, left: 0 })), deskQueue = [], secQueue = [], arch = { who: null, left: 0 };
    const taken = { seats: [new Set(), new Set()], tables: new Set() };

    function addFlight(off) {
      const gate = n % 2, al = airlines[Math.floor(r() * airlines.length)], to = pick(places);
      flights.push({ id: n, code: al.code + ' ' + (101 + Math.floor(r() * 880)), airline: al, to, gate, off, spawn: off - 190, board: off - 30, left: 7 + Math.floor(r() * 7), crew: false, status: 'open' });
      n++;
    }
    function agent(role, x, z, more) {
      const a = Object.assign({ id: nextId++, seed: 1 + Math.floor(r() * 1e6), role, x, z, h: 0, action: 'stand', state: 'new', path: [], wait: 0, luggage: role === 'passenger', gone: false, lane: jitter(0.7) }, more);
      agents.push(a); return a;
    }
    const go = (a, points, state) => { a.path = points.map(p => [p[0], p[1]]); a.state = state; };
    const passengers = () => agents.filter(a => !a.fixed).length;

    /* people who work here and stay at their posts */
    HALL.desks.forEach((d, i) => agent('desk', d.x, d.z + 1.5, { fixed: true, h: PI, action: 'sit', desk: i, colour: airlines[i % airlines.length].c1 }));
    agent('security', HALL.security.x + 0.2, 1.9, { fixed: true, h: PI, action: 'talk' });
    agent('security', HALL.security.x - 1.4, -2.3, { fixed: true, h: 0, action: 'stand' });
    agent('security', HALL.security.x + 3, -2.6, { fixed: true, h: -PI / 2, action: 'stand' });
    HALL.shops.forEach(s => agent('vendor', s.x, s.z - 1.2, { fixed: true, h: 0, action: 'talk' }));
    HALL.gates.forEach((g, i) => agent('desk', g.x - 6.2, 16.2, { fixed: true, h: PI, action: 'stand', gateDesk: i, colour: '#1457a8' }));
    agent('ground', HALL.carousel.x + HALL.carousel.rx + 2.4, HALL.carousel.z + 3.4, { fixed: true, h: -2.2, action: 'work' });

    function spawnPassenger(f) {
      const a = agent('passenger', HALL.entrance[0] + jitter(2), HALL.entrance[1], { flight: f, h: 0 });
      go(a, [[a.x, -14]], 'arrive');
    }
    function spawnCrew(f) {
      const al = f.airline;
      ['captain', 'fo', 'crew', 'crew'].forEach((role, i) => {
        const a = agent(role, HALL.entrance[0] + 1 + (i % 2) * 1.1, HALL.entrance[1] - 0.2 - Math.floor(i / 2) * 1.3, { flight: f, staff: true, luggage: true, colour: al.c1, accent: al.c2 });
        const g = HALL.gates[f.gate];
        go(a, [[-9 + (i % 2), -9 - Math.floor(i / 2)], [-3.5, -1.2], [2.5, -0.5 + (i % 2)], [g.x - 8 + (i % 2) * 1.1, 11], [g.x - 3.6 + i * 0.9, 15.2]], 'crew');
      });
    }
    function spawnArrivals() {
      const count = 6 + Math.floor(r() * 6), from = pick(places), al = pick(airlines);
      arrivals.push({ at: time, code: al.code + ' ' + (101 + Math.floor(r() * 880)), from });
      if (arrivals.length > 3) arrivals.shift();
      for (let i = 0; i < count && passengers() < max; i++) {
        const c = HALL.carousel, a = agent('passenger', HALL.arrivals[0] + jitter(1.4), HALL.arrivals[1] + jitter(1), { inbound: true, luggage: false, wait: i * 1.4 });
        const ang = PI * (0.05 + 0.9 * r()) * -1; // round the landside half of the carousel
        const spot = [c.x + Math.cos(ang) * (c.rx + 1.1), c.z + Math.sin(ang) * (c.rz + 1.2)];
        go(a, [[-10, 14], spot], 'toBelt');
        bags.push({ owner: a.id, at: time + 14 + r() * 26, angle: PI, seed: a.seed });
      }
    }

    function walk(a, dt) {
      if (!a.path.length) return true;
      const [tx, tz] = a.path[0], dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz), step = SPEED * (a.pace || 1) * dt;
      if (d <= step) { a.x = tx; a.z = tz; a.path.shift(); return !a.path.length; }
      a.x += dx / d * step; a.z += dz / d * step; a.h = Math.atan2(dx, dz);
      return false;
    }
    /* stand in a queue: walk towards slot i, facing the front of the queue */
    function queueAt(a, x, z, facing, dt) {
      a.path = [[x, z]]; const there = walk(a, dt);
      a.action = there ? 'stand' : 'walk'; if (there) a.h = facing;
      return there;
    }

    function afterSecurity(a) {
      const f = a.flight, early = f.board - time;
      if (early > 30 && r() < 0.7) {
        const free = tableSeats.map((s, i) => i).filter(i => !taken.tables.has(i));
        if (r() < 0.55 && free.length) { const i = pick(free), s = tableSeats[i]; taken.tables.add(i); a.table = i; return go(a, [[s.x, -2], [s.x, s.z]], 'toTable'); }
        const s = pick(HALL.shops); return go(a, [[s.x + jitter(2.4), -12.6 + jitter(0.8)]], 'toShop');
      }
      toGate(a);
    }
    function toGate(a) {
      const g = a.flight.gate, seats = seatsOf(g), free = seats.map((s, i) => i).filter(i => !taken.seats[g].has(i));
      if (free.length && a.flight.board - time > 12) {
        const i = pick(free), s = seats[i]; taken.seats[g].add(i); a.seat = i;
        return go(a, [[HALL.gates[g].x - 7.4, 3.5], [HALL.gates[g].x - 7.4, s.z - 1.1], [s.x, s.z - 1.1], [s.x, s.z]], 'toSeat');
      }
      go(a, [[HALL.gates[g].x + jitter(4), 3.5 + jitter(1)]], 'waitGate');
    }
    function leaveSeat(a) { if (a.seat != null) { taken.seats[a.flight.gate].delete(a.seat); a.seat = null; } if (a.table != null) { taken.tables.delete(a.table); a.table = null; } }

    function think(a, dt) {
      const sec = HALL.security;
      if (a.fixed) {
        if (a.desk != null) { a.action = desks[a.desk].who ? 'talk' : 'sit'; }
        if (a.gateDesk != null) { a.action = flights.some(f => f.gate === a.gateDesk && f.status === 'boarding') ? 'talk' : 'stand'; }
        return;
      }
      if (a.wait > 0 && a.state === 'toBelt') { a.wait -= dt; a.action = 'stand'; return; }
      /* boarding calls everyone of that flight to the door */
      if (a.flight && !a.staff && a.flight.status === 'boarding' && ['toTable', 'table', 'toShop', 'shop', 'toSeat', 'seated', 'waitGate'].includes(a.state)) { a.wasSeated = a.state === 'seated'; leaveSeat(a); a.state = 'called'; a.wait = r() * 6; a.path = []; }
      switch (a.state) {
        case 'arrive': a.action = 'walk'; if (walk(a, dt)) { deskQueue.push(a); a.state = 'deskQueue'; } break;
        case 'deskQueue': { // one long queue, the first goes to whichever desk is free
          const i = deskQueue.indexOf(a);
          if (i === 0) { const k = desks.findIndex(d => !d.who); if (k >= 0) { deskQueue.shift(); desks[k].who = a; desks[k].left = 4 + r() * 4; a.at = k; go(a, [[HALL.desks[k].x + a.lane * 0.3, HALL.desks[k].z - 1.1]], 'toDesk'); break; } }
          queueAt(a, -19 + ((i % 12) - 5.5) * 0.95, -8 - Math.floor(i / 12) * 1.2, 0, dt); break;
        }
        case 'toDesk': a.action = 'walk'; if (walk(a, dt)) { a.state = 'desk'; a.h = 0; } break;
        case 'desk': {
          a.action = 'talk'; const d = desks[a.at]; d.left -= dt;
          if (d.left <= 0) {
            d.who = null;
            if (a.luggage) { a.luggage = false; belts.push({ x: HALL.desks[a.at].x + 0.9, z: HALL.desks[a.at].z + 0.1, t: 0, seed: a.seed }); }
            go(a, [[HALL.desks[a.at].x + 1.6, -5.5], [-10, -4 + a.lane], [sec.queue[0] - 1, a.lane]], 'toSecurity');
          }
          break;
        }
        case 'toSecurity': a.action = 'walk'; if (walk(a, dt)) { secQueue.push(a); a.state = 'secQueue'; } break;
        case 'secQueue': {
          const i = secQueue.indexOf(a);
          if (i === 0 && !arch.who) { if (queueAt(a, sec.queue[0] + 2.2, 0, PI / 2, dt)) { secQueue.shift(); arch.who = a; arch.left = 1.2; a.state = 'screen'; } break; }
          queueAt(a, sec.queue[0] + 0.6 - Math.min(i, 7) * 0.85 + (i > 7 ? jitter(0.02) : 0), i > 7 ? -1.2 - (i - 8) * 0.8 : 0, PI / 2, dt); break;
        }
        case 'screen': a.action = 'stand'; arch.left -= dt; if (arch.left <= 0) { arch.who = null; go(a, [[sec.x, 0], sec.after], 'through'); } break;
        case 'through': a.action = 'walk'; if (walk(a, dt)) afterSecurity(a); break;
        case 'toShop': a.action = 'walk'; if (walk(a, dt)) { a.state = 'shop'; a.wait = 8 + r() * 14; a.h = PI; } break;
        case 'shop': a.action = 'talk'; a.wait -= dt; if (a.wait <= 0) toGate(a); break;
        case 'toTable': a.action = 'walk'; if (walk(a, dt)) { a.state = 'table'; a.wait = 14 + r() * 22; a.h = tableSeats[a.table].h; } break;
        case 'table': a.action = 'sit'; a.wait -= dt; if (a.wait <= 0) { leaveSeat(a); toGate(a); } break;
        case 'toSeat': a.action = 'walk'; if (walk(a, dt)) { a.state = 'seated'; a.h = 0; } break;
        case 'seated': a.action = 'sit'; break;
        case 'waitGate': if (a.path.length) { a.action = 'walk'; walk(a, dt); } else { a.action = 'stand'; a.h = 0; } break;
        case 'called': {
          a.action = a.wasSeated && a.wait > 0 ? 'sit' : 'stand'; a.wait -= dt;
          if (a.wait <= 0) { const g = HALL.gates[a.flight.gate]; (a.flight.line || (a.flight.line = [])).push(a); a.state = 'boardQueue'; }
          break;
        }
        case 'boardQueue': {
          const g = HALL.gates[a.flight.gate], i = a.flight.line.indexOf(a);
          if (queueAt(a, g.x + 4.2, 14.6 - i * 0.8 < 5 ? 5 : 14.6 - i * 0.8, 0, dt) && i === 0) { a.flight.door = (a.flight.door || 0) + dt; if (a.flight.door > 1.1) { a.flight.door = 0; a.flight.line.shift(); go(a, [[g.x + 4.2, 17.6], [g.x + 4.2, 21]], 'out'); } }
          break;
        }
        case 'out': a.action = 'walk'; if (walk(a, dt)) a.gone = true; break;
        case 'crew': {
          if (a.path.length) { a.action = 'walk'; walk(a, dt); }
          else { a.action = 'talk'; a.h = a.role === 'captain' ? PI / 2 : a.role === 'fo' ? -PI / 2 : PI; if (a.flight.board - time < 4) go(a, [[HALL.gates[a.flight.gate].x + 4.2, 16.4], [HALL.gates[a.flight.gate].x + 4.2, 21]], 'out'); }
          break;
        }
        case 'toBelt': a.action = 'walk'; if (walk(a, dt)) { a.state = 'atBelt'; a.h = Math.atan2(HALL.carousel.x - a.x, HALL.carousel.z - a.z); } break;
        case 'atBelt': a.action = 'stand'; break;
        case 'leave': a.action = 'walk'; if (walk(a, dt)) a.gone = true; break;
      }
    }

    function stepBags(dt) {
      const c = HALL.carousel;
      for (let i = bags.length - 1; i >= 0; i--) {
        const b = bags[i]; if (time < b.at) continue;
        b.angle -= dt * 0.28; b.x = c.x + Math.cos(b.angle) * c.rx; b.z = c.z + Math.sin(b.angle) * c.rz;
        const a = agents.find(q => q.id === b.owner);
        if (!a) { bags.splice(i, 1); continue; }
        if (a.state === 'atBelt' && Math.hypot(a.x - b.x, a.z - b.z) < 1.9) { a.luggage = true; bags.splice(i, 1); go(a, [[-29, 6 + a.lane * 3], [HALL.exit[0] + 3, HALL.exit[1]], HALL.exit], 'leave'); }
      }
      for (let i = belts.length - 1; i >= 0; i--) { const b = belts[i]; b.t += dt; b.z += dt * 0.55; if (b.z > HALL.desks[0].z + 3.2) belts.splice(i, 1); }
    }

    function step(dt) {
      time += dt;
      while (nextFlight <= time + 210) { addFlight(nextFlight + 100); nextFlight += EVERY; }
      for (const f of flights) {
        f.status = time >= f.off ? 'gone' : time >= f.board ? 'boarding' : 'open';
        if (!f.crew && time >= f.board - 55) { f.crew = true; spawnCrew(f); }
        if (f.left > 0 && time >= f.spawn && f.status === 'open' && f.board - time > 48 && passengers() < max) {
          if (f.gap == null || time >= f.gap) { f.gap = time + 1.5 + r() * 4; f.left--; spawnPassenger(f); }
        }
      }
      if (time >= nextArrival) { nextArrival = time + 85 + r() * 30; spawnArrivals(); }
      for (const a of agents) think(a, dt);
      stepBags(dt);
      /* a flight leaves with whoever has reached it; the rest are taken through the door */
      for (let i = flights.length - 1; i >= 0; i--) if (flights[i].status === 'gone' && time > flights[i].off + 45) {
        const f = flights[i];
        for (const a of agents) if (a.flight === f && a.state !== 'out') { leaveSeat(a); if (desks[a.at] && desks[a.at].who === a) desks[a.at].who = null; if (arch.who === a) arch.who = null; for (const q of [deskQueue, secQueue]) { const j = q.indexOf(a); if (j >= 0) q.splice(j, 1); } a.gone = true; }
        flights.splice(i, 1);
      }
      for (let i = agents.length - 1; i >= 0; i--) if (agents[i].gone) agents.splice(i, 1);
    }

    /* minutes on the airport clock */
    const minutes = t => startMin + (t == null ? time : t) / MINUTE;
    const sim = {
      agents, flights, bags, belts, step,
      get time() { return time; },
      clock: () => clockText(minutes()),
      board() {
        return flights.filter(f => time < f.off + 25).slice(0, 6).map(f => ({ time: clockText(minutes(f.off)), code: f.code, to: f.to.name, gate: HALL.gates[f.gate].label, airline: f.airline.name, status: time >= f.off ? 'departed' : time >= f.board ? 'boarding' : f.board - time < 100 ? 'checkin' : 'planned' }));
      },
      arrivals() { return arrivals.slice().reverse().map(a => ({ time: clockText(minutes(a.at)), code: a.code, from: a.from.name, status: bags.length && time - a.at < 60 ? 'baggage' : 'landed' })); },
      count: () => passengers()
    };
    /* the hall is already busy when the door opens */
    for (let i = 0; i < 640; i++) step(0.25);
    return sim;
  }

  F.terminalSim = { create, HALL, seatsOf, tableSeats, clockText };
  if (typeof module !== 'undefined') module.exports = F.terminalSim;
})(typeof window !== 'undefined' ? window : globalThis);
