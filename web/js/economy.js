/* economy.js — the money rules, used twice: by the game, and by the server to check every transaction.
   apply() changes the state only when the whole transaction is valid. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const baseFare = km => 30 + km * 0.11;
  const demand = (s, toId) => Math.max(0.15, Math.min(1, 1.25 - s.mansur.price / 200 + (s.rep - 50) / 200 + (s.mansur.terminals[toId] || 0) * 0.05));
  const fuelFor = (spec, km) => spec.tsfc * spec.thrust * (spec.prop ? 0.55 : 0.2) * (km * 1000 / spec.cruise + 600);
  const condition = (s, id) => (s.condition[id] == null ? 100 : s.condition[id]);
  const serviceCost = (s, spec) => Math.round(spec.price * 0.00001 * (100 - condition(s, spec.id)));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number.isFinite(+v) ? +v : a));
  const STAFF = { pilots: 50000, crew: 20000 }, TERMINAL = 400000;
  const stat = (s, k, v) => { s.stats = s.stats || {}; s.stats[k] = (s.stats[k] || 0) + (v === undefined ? 1 : v); };
  /* one line of the company's books (the newest 40 are kept) */
  function book(s, line) {
    for (const k in line) if (typeof line[k] === 'number') line[k] = Math.round(line[k]);
    s.mansur.ledger = (s.mansur.ledger || []).concat(line).slice(-40);
  }

  function flightEconomy(s, spec, km, pax, fuelKg, toId) {
    /* a freighter is paid by weight: 110 kg of cargo earns about what one passenger does */
    const revenue = (spec.cargo ? pax / 110 : pax) * baseFare(km) * s.mansur.price / 100, fuel = fuelKg * 0.9;
    const salaries = 600 + s.mansur.crew * 150, fees = spec.mtow / 1000 * 8 * (1 - (s.mansur.terminals[toId] || 0) * 0.05);
    return { revenue, fuel, salaries, fees, profit: revenue - fuel - salaries - fees };
  }

  const levelOf = xp => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 150));
  const fresh = () => ({ money: 12000000, xp: 0, rep: 50, owned: ['dhc6'], rented: [], condition: {}, missions: [], ach: [], flights: 0, minutes: 0, km: 0,
    trip: null, stats: {},
    mansur: { price: 100, pilots: 1, crew: 2, routes: [], terminals: {} } });
  /* only the economic part of a save */
  const pick = s => {
    const out = {}; for (const k of ['money', 'xp', 'rep', 'owned', 'rented', 'condition', 'missions', 'ach', 'flights', 'minutes', 'km', 'trip', 'stats', 'daily']) out[k] = s[k];
    out.mansur = {}; for (const k of ['price', 'pilots', 'crew', 'routes', 'terminals', 'ledger']) out.mansur[k] = s.mansur[k];
    return JSON.parse(JSON.stringify(out));
  };
  const put = (save, state) => { const c = JSON.parse(JSON.stringify(state)), m = c.mansur; delete c.mansur; Object.assign(save, c); Object.assign(save.mansur, m); };

  /* env: { aircraft(id), airport(id), missions, achievements, haversine(lat, lon, lat, lon) in metres } */
  const RULES = {
    buy(s, tx, env) {
      const a = env.aircraft(tx.ac); if (!a || a.hidden) return 'unknownAircraft'; if (s.owned.includes(a.id)) return 'alreadyOwned'; if (s.money < a.price) return 'noMoney';
      s.money -= a.price; s.owned.push(a.id); s.rented = s.rented.filter(x => x !== a.id);
    },
    sell(s, tx, env) {
      const a = env.aircraft(tx.ac); if (!a || !s.owned.includes(a.id)) return 'notOwned';
      s.owned = s.owned.filter(x => x !== a.id); s.money += a.price * 0.7;
    },
    rent(s, tx, env) {
      const a = env.aircraft(tx.ac); if (!a || a.hidden) return 'unknownAircraft'; if (s.owned.includes(a.id) || s.rented.includes(a.id)) return 'alreadyOwned';
      const c = a.price * 0.0009; if (s.money < c) return 'noMoney'; s.money -= c; s.rented.push(a.id);
    },
    service(s, tx, env) {
      const a = env.aircraft(tx.ac); if (!a || !s.owned.includes(a.id)) return 'notOwned';
      const c = serviceCost(s, a); if (s.money < c) return 'noMoney'; s.money -= c; delete s.condition[a.id];
    },
    hire(s, tx) {
      const c = STAFF[tx.role]; if (!c || s.mansur[tx.role] >= 99) return 'badRequest'; if (s.money < c) return 'noMoney'; s.money -= c; s.mansur[tx.role]++;
    },
    fire(s, tx) { if (!STAFF[tx.role] || !(s.mansur[tx.role] > 0)) return 'badRequest'; s.mansur[tx.role]--; },
    terminal(s, tx, env) {
      if (!env.airport(tx.airport)) return 'badRequest'; const lv = s.mansur.terminals[tx.airport] || 0;
      if (lv >= 5) return 'badRequest'; if (s.money < TERMINAL) return 'noMoney';
      s.money -= TERMINAL; s.mansur.terminals[tx.airport] = lv + 1; s.rep = Math.min(100, s.rep + 1);
    },
    /* one day of the Mansur Air schedule */
    day(s, tx, env) {
      if (!Array.isArray(tx.routes) || !tx.routes.length || tx.routes.length > 40 || !(tx.price >= 60 && tx.price <= 180)) return 'badRequest';
      const seen = new Set(), routes = [];
      for (const r of tx.routes) {
        const spec = env.aircraft(r.ac), a = env.airport(r.from), b = env.airport(r.to), n = r.n || 1;
        if (!spec || !a || !b || a === b || !(n === 1 || n === 2 || n === 3) || seen.has(r.ac)) return 'badRequest';
        seen.add(r.ac); routes.push({ from: a.id, to: b.id, ac: spec.id, n });
      }
      const m = s.mansur; m.price = +tx.price; m.routes = routes;
      let total = 0, flown = 0, revenue = 0, fuelCost = 0, fees = 0;
      for (const r of routes) {
        const spec = env.aircraft(r.ac); if (!s.owned.includes(r.ac) || flown + r.n > m.pilots * 2) continue;
        if (m.crew < Math.ceil(spec.seats / 50) || condition(s, r.ac) < 30) continue; // no crew, or grounded until serviced
        const a = env.airport(r.from), b = env.airport(r.to), km = env.haversine(a.lat, a.lon, b.lat, b.lon) / 1000;
        if (km > spec.range) continue;
        const e = flightEconomy(s, spec, km, Math.round((spec.cargo || spec.seats) * demand(s, b.id)), fuelFor(spec, km), b.id);
        revenue += e.revenue * r.n; fuelCost += e.fuel * r.n; fees += e.fees * r.n;
        total += (e.revenue - e.fuel - e.fees) * r.n; flown += r.n; s.condition[r.ac] = Math.max(0, condition(s, r.ac) - 4 * r.n);
      }
      const pay = m.pilots * 900 + m.crew * 300; total -= pay; s.money += total;
      book(s, { type: 'day', flights: flown, revenue, fuel: fuelCost, fees, salaries: pay, profit: total }); if (flown) s.rep = Math.min(100, s.rep + 0.3 * flown);
      return { info: { total, flown } };
    },
    /* a finished flight. Everything that earns money is recomputed here from the facts of the flight. */
    flight(s, tx, env) {
      const spec = env.aircraft(tx.ac); if (!spec) return 'unknownAircraft';
      const a = env.airport(tx.from), b = env.airport(tx.to), own = id => /^U[A-Z0-9]{1,6}$/.test(id); // U…: a landing zone the player marked
      if (!(a || own(tx.from)) || !(b || own(tx.to))) return 'badRequest';
      const minutes = +tx.minutes, km = +tx.km;
      if (!(minutes > 0.2 && minutes < 1500) || !(km >= 0 && km < 20000) || km > minutes * spec.cruise * 0.09 + 25) return 'badFlight';
      const at = tx.at ? String(tx.at) : null, onDest = at === tx.to && !!tx.runway, fpm = clamp(tx.fpm, 0, 5000);
      const score = clamp(tx.score, 0, 100), violations = Math.round(clamp(tx.violations, 0, 50));
      if (tx.biz && !s.owned.includes(spec.id) && !s.rented.includes(spec.id)) return 'notOwned';
      const lvlBefore = levelOf(s.xp);
      s.flights++; s.minutes += minutes; s.km += km;
      if (tx.runway) { stat(s, 'landings'); stat(s, 'scoreSum', score); s.stats.best = Math.max(s.stats.best || 0, Math.round(score)); if (fpm < 180) stat(s, 'soft'); if (fpm > 500) stat(s, 'hard'); }
      if (violations) stat(s, 'violations', violations);
      if (tx.em && tx.runway) stat(s, 'emergencies');
      s.stats = s.stats || {}; s.stats.longest = Math.max(s.stats.longest || 0, Math.round(km));
      if (s.owned.includes(spec.id)) s.condition[spec.id] = Math.max(0, condition(s, spec.id) - 3 - Math.max(0, fpm - 250) / 30);
      if (tx.runway) s.xp += Math.round(20 + km * 0.3 + score * 0.4);
      let sat = 90 - Math.max(0, fpm - 180) / 8 - Math.max(0, clamp(tx.maxG, 0, 9) - 1.4) * 40 - Math.max(0, clamp(tx.maxBank, 0, 180) - 30) - violations * 10 - (onDest ? 0 : 40) + Math.min(10, s.mansur.crew * 2) - Math.max(0, s.mansur.price - 120) / 4;
      if (tx.beltsInTurb === false) sat -= 8; // turbulence with the seat-belt sign off
      sat = Math.round(Math.max(0, Math.min(100, sat)));
      const info = { sat, onDest };
      if (tx.biz) {
        const route = a && b ? env.haversine(a.lat, a.lon, b.lat, b.lon) / 1000 : km;
        const paidKm = Math.min(km, route * 1.2 + 30); // circling does not sell longer tickets
        const pax = onDest ? Math.round(spec.cargo ? clamp(tx.cargo, 0, spec.cargo) : clamp(tx.pax, 0, spec.seats)) : 0;
        const fuel = clamp(tx.fuel, fuelFor(spec, paidKm) * 0.3, spec.fuelMax * 3);
        info.eco = flightEconomy(s, spec, paidKm, pax, fuel, tx.to);
        s.money += info.eco.profit; book(s, Object.assign({ type: 'flight', flights: 1, from: String(tx.from), to: String(tx.to) }, info.eco)); s.rep = Math.max(0, Math.min(100, s.rep + (sat - 65) / 10 - violations * 2));
        s.rented = s.rented.filter(x => x !== spec.id);
      } else if (violations) s.rep = Math.max(0, s.rep - 2 * violations);
      const m = tx.mission && env.missions.find(x => x.id === tx.mission);
      /* the flight of the day: open to every level, its bonus paid once, and only for today's date */
      const date = String(tx.daily || '');
      const today = !!m && !!env.daily && /^\d{4}-\d{2}-\d{2}$/.test(date) && Math.abs(Date.parse(date) - Date.parse(env.daily.day())) <= 86400000 && env.daily.pick(date, env.missions) === m;
      if (m && m.ac === spec.id && (today || !m.lvl || lvlBefore >= m.lvl)) {
        /* a mission longer than one tank: each stop is remembered, and the next leg starts from there */
        const started = m.from === tx.from || (!!s.trip && s.trip.m === m.id && s.trip.at === tx.from);
        const goals = (!m.way || tx.way >= m.way.length) && (!m.climb || tx.climb >= m.climb) && (!m.fpm || fpm <= m.fpm) && (!m.score || score >= m.score);
        if (m.em) info.mission = m.from === tx.from && !!tx.runway && !!tx.em && minutes >= 0.5 && goals; // any runway will do in an emergency
        else if (onDest && started && m.to === tx.to) info.mission = goals && minutes >= (m.approach ? 0.5 : 2);
        else { info.mission = false; if (onDest && started && tx.to !== m.from) { s.trip = { m: m.id, at: String(tx.to) }; info.leg = true; } }
        if (info.mission && s.trip && s.trip.m === m.id) s.trip = null;
        if (info.mission && !s.missions.includes(m.id)) {
          s.missions.push(m.id); s.money += m.reward; s.xp += m.xp; info.reward = m.reward; info.xp = m.xp;
          const stage = m.st && (env.stages || []).find(x => x.id === m.st);
          if (stage && env.missions.filter(x => x.st === stage.id).every(x => s.missions.includes(x.id))) { s.money += stage.money; s.xp += stage.xp; info.cert = stage.id; info.certMoney = stage.money; }
        }
      } else if (m) info.mission = false;
      if (today && info.mission && date > (s.daily || '')) { s.daily = date; s.money += env.daily.MONEY; s.xp += env.daily.XP; info.daily = { money: env.daily.MONEY, xp: env.daily.XP }; }
      return { info };
    },
    crash(s, tx, env) {
      const spec = env.aircraft(tx.ac); if (!spec) return 'unknownAircraft';
      stat(s, 'crashes'); if (s.trip && s.trip.m === tx.mission) s.trip = null;
      if (tx.biz) { s.rep = Math.max(0, s.rep - 10); s.money -= spec.price * 0.002; s.rented = s.rented.filter(x => x !== spec.id); }
    },
    ach(s, tx, env) { if (!Object.prototype.hasOwnProperty.call(env.achievements, tx.id) || s.ach.includes(tx.id)) return 'badRequest'; s.ach.push(tx.id); s.xp += 50; }
  };

  function apply(state, tx, env) {
    if (!tx || !Object.prototype.hasOwnProperty.call(RULES, tx.t)) return { error: 'badRequest' };
    const r = RULES[tx.t](state, tx, env);
    return typeof r === 'string' ? { error: r } : { ok: true, info: r && r.info };
  }

  F.economy = { apply, levelOf, fresh, pick, put, fuelFor, demand, baseFare, flightEconomy, serviceCost, STAFF, TERMINAL };
  if (typeof module !== 'undefined') module.exports = F.economy;
})(typeof window !== 'undefined' ? window : globalThis);
