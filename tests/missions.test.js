/* Every mission must be flyable with its aircraft, and the career rules must hold on the server side. */
'use strict';
require('../web/js/geo.js'); require('../web/js/aircraft-data.js'); require('../web/js/data.js'); require('../web/js/career.js'); require('../web/js/economy.js'); require('../web/js/planner.js'); require('../web/js/school.js');
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const F = globalThis.FST, E = F.economy;
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const airport = id => F.geo.airports.find(a => a.id === id), craft = id => F.aircraft.find(a => a.id === id);
const env = { aircraft: craft, airport, missions: F.missions, stages: F.stages, achievements: F.achievements, haversine: F.geo.haversine };

ok(F.missions.length === 142 && new Set(F.missions.map(m => m.id)).size === 142, '142 missions with distinct ids');
ok(Object.keys(F.career.cats).length === 10 && Object.keys(F.career.cats).every(c => F.missions.filter(m => m.cat === c).length >= 10), 'ten categories with ten or more missions each');
ok(F.missions.every(m => F.career.cats[m.cat] && F.career.diffs[m.diff] && craft(m.ac) && m.reward > 0 && m.xp > 0 && m.name.tj && m.name.ru && m.name.en), 'every mission has category, difficulty, aircraft, rewards and names');
ok(F.missions.filter(m => m.world).every(m => (m.cargo ? m.cargo <= (craft(m.ac).cargo || craft(m.ac).seats * 110) : m.pax <= craft(m.ac).seats) && F.career.placeName(m.from).en !== m.from && F.career.placeName(m.to).en !== m.to), 'loads fit the aircraft and every place has a name');
ok(F.career.ranks.length === 8, 'eight ranks');
for (const m of F.missions.filter(m => !m.world)) {
  const a = airport(m.from), b = airport(m.to), s = craft(m.ac);
  const km = a && b ? F.geo.haversine(a.lat, a.lon, b.lat, b.lon) / 1000 : 0;
  const way = (m.way || []).reduce((t, w) => t + 2 * F.geo.haversine(a.lat, a.lon, w.lat, w.lon) / 1000, 0);
  ok(a && b && s && a.len >= s.minRwy && b.len >= s.minRwy && Math.max(km, way) < s.range && !!F.stages.find(x => x.id === m.st),
    `${m.id}: ${m.from}→${m.to} ${m.ac}, ${Math.round(km)} km, runways ${a && a.len}/${b && b.len} m for ${s && s.minRwy} m`);
}
for (const st of F.stages) ok(F.missions.filter(m => m.st === st.id).length >= 3, 'stage ' + st.id + ' has missions');

/* with the real world data (built by tools/world.py): airports exist, runways are long enough, fuel stops can be found */
const data = path.join(__dirname, '../web/data/global');
(async () => {
if (fs.existsSync(path.join(data, 'airports.json'))) {
  require('../web/js/global.js');
  await F.earth.load({ fetch: async p => new Uint8Array(fs.readFileSync(path.join(data, p))), gunzip: async b => zlib.gunzipSync(b) });
  const port = id => F.geo.airports.find(a => a.id === id) || F.earth.airport(id), bad = [];
  for (const m of F.missions.filter(m => m.world)) {
    const a = port(m.from), b = port(m.to), s = craft(m.ac);
    if (!a || !b) { bad.push(m.id + ': no airport ' + (a ? m.to : m.from)); continue; }
    if (a.id !== m.from || b.id !== m.to) bad.push(m.id + ': id is ' + a.id + ' / ' + b.id);
    if (a.len < s.minRwy || b.len < s.minRwy) bad.push(`${m.id}: runway ${m.from} ${a.len} / ${m.to} ${b.len} m, ${m.ac} needs ${s.minRwy}`);
    if (a !== b && !F.planner.stops(a, b, s, F.geo, F.earth.airportsNear)) bad.push(m.id + ': out of reach for ' + m.ac);
  }
  bad.forEach(x => console.log('     ' + x));
  ok(!bad.length, 'every world mission can be flown between real airports');
} else console.log('     (web/data/global is not built: airport and runway checks skipped)');

const fly = (s, m, extra) => E.apply(s, Object.assign({ t: 'flight', ac: m.ac, from: m.from, to: m.to, at: m.to, runway: true, minutes: 300, km: Math.min(3200, F.geo.haversine(airport(m.from).lat, airport(m.from).lon, airport(m.to).lat, airport(m.to).lon) / 1000 + 10), fpm: 120, score: 90, mission: m.id, way: (m.way || []).length, climb: 2000 }, extra || {}), env);
const get = id => F.missions.find(m => m.id === id);
let s = E.fresh();
ok(!fly(s, get('somonkhujand')).info.mission && !s.missions.length, 'a locked mission does not count below its level');
s.xp = 600;
ok(!fly(s, get('somonkhujand'), { score: 60 }).info.mission, 'a score below the requirement does not count');
ok(!fly(s, get('atr'), { fpm: 420 }).info.mission, 'a hard touchdown does not count');
ok(fly(s, get('atr'), { fpm: 200 }).info.mission, 'a soft touchdown counts');
ok(fly(s, get('pamir')).info.mission, 'the original missions stay open');
s = E.fresh(); let cert = null;
for (const m of F.missions.filter(m => m.st === 'cadet')) { const r = fly(s, m); ok(r.ok && r.info.mission, 'cadet mission ' + m.id + ' completes'); if (r.info.cert) cert = r.info; }
ok(cert && cert.cert === 'cadet' && cert.certMoney === 300000, 'finishing a stage earns its certificate');
const money = s.money; fly(s, get('first')); ok(s.money === money, 'rewards and the certificate are paid only once');

/* long missions: leg by leg, server rules */
s = E.fresh(); s.xp = 40000;
const far = get('w_i11'), here = id => ({ id, lat: 0, lon: 0 });
const env2 = Object.assign({}, env, { airport: id => airport(id) || here(id) });
const leg = (from, to, extra) => E.apply(s, Object.assign({ t: 'flight', ac: far.ac, from, to, at: to, runway: true, minutes: 200, km: 100, fpm: 150, score: 90, mission: far.id }, extra || {}), env2);
let r = leg('EGLL', 'BGGH'); ok(!r.info.mission && !s.trip, 'a mission cannot be started half way');
r = leg('DYU', 'UUEE'); ok(r.info.leg && s.trip.m === far.id && s.trip.at === 'UUEE', 'a fuel stop is remembered');
r = leg('UUEE', 'BIKF'); ok(r.info.leg && s.trip.at === 'BIKF', 'and the next one');
const before = s.money; r = leg('BIKF', 'BGGH'); ok(r.info.mission && !s.trip && s.money === before + far.reward, 'the last leg completes the mission');
const em = get('w_e01'); s = E.fresh();
r = E.apply(s, { t: 'flight', ac: em.ac, from: 'DYU', to: 'DYU', at: null, runway: true, minutes: 4, km: 8, fpm: 200, score: 80, mission: em.id }, env); ok(!r.info.mission, 'no emergency, no emergency mission');
r = E.apply(s, { t: 'flight', ac: em.ac, from: 'DYU', to: 'DYU', at: 'KQT', runway: true, minutes: 4, km: 8, fpm: 200, score: 80, mission: em.id, em: true }, env); ok(r.info.mission && s.stats.emergencies === 1, 'an emergency mission may end on any runway');
s = E.fresh(); s.xp = 40000; s.owned.push('b763f');
const load = cargo => { const t = E.fresh(); t.xp = 40000; t.owned.push('b763f'); const m0 = t.money; E.apply(t, { t: 'flight', ac: 'b763f', from: 'DYU', to: 'LBD', at: 'LBD', runway: true, minutes: 40, km: 200, fpm: 150, score: 90, biz: true, cargo, fuel: 3000 }, env); return t; };
ok(load(40000).money > load(5000).money && load(40000).mansur.ledger.length === 1 && load(40000).stats.landings === 1, 'a freighter earns by weight and the books record it');
s = E.fresh(); E.apply(s, { t: 'day', price: 100, routes: [{ from: 'DYU', to: 'LBD', ac: 'dhc6' }] }, env); ok(s.mansur.ledger.length === 1 && s.mansur.ledger[0].type === 'day' && s.mansur.ledger[0].revenue > 0, 'a working day is booked');

/* discovery */
const disc = F.career.newDisc(), envD = { haversine: F.geo.haversine, citiesNear: () => [{ c: { en: 'Nurek', ru: 'Нурек', cc: 'TJ', pop: 20000, capital: false } }, { c: { en: 'Dushanbe', ru: 'Душанбе', cc: 'TJ', pop: 900000, capital: true } }] };
let found = F.career.discover(disc, 38.37, 69.35, envD);
ok(found.some(x => x.name.en === 'Nurek Reservoir') && disc.city.length === 1 && disc.cc[0] === 'TJ', 'flying over Nurek discovers it');
ok(!F.career.discover(disc, 38.37, 69.35, envD).length, 'only once');
const cont = cc => ({ TJ: 'Asia', GB: 'Europe', US: 'North America' }[cc]);
let got = F.career.arrive(F.career.newDisc(), { from: airport('DYU'), at: { id: 'EGLL', cc: 'GB', global: true }, continent: cont });
ok(['firstintl', 'europe', 'transcont'].every(x => got.includes(x)), 'Dushanbe to London earns the first international, European and transcontinental landing');
got = F.career.arrive(F.career.newDisc(), { from: airport('DYU'), at: airport('LBD'), continent: cont });
ok(!got.length, 'a domestic flight does not');
ok(got.concat(['firstintl', 'europe', 'transcont', 'arctic', 'explorer', 'hundred', 'school']).every(x => F.achievements[x]), 'the achievements exist');

/* flight school: every step needs the real action */
ok(F.school.lessons.length === 11, 'eleven lessons');
for (const l of F.school.lessons) ok(craft(l.ac) && airport(l.from) && airport(l.from).len >= craft(l.ac).minRwy && l.steps.length > 0, 'lesson ' + l.id + ' can be flown');
const st = { phi: 0, theta: 0, psi: 0, alt: 1500, agl: 600, vs: 0, throttle: 0.6, onGround: false, gs: 60, parking: false, gearDown: true, flaps: 0, ap: { on: false, alt: 1500 } };
const a = F.school.start(F.school.get('autopilot'), st), ctx = { dist: () => 0 };
const run = sec => { for (let i = 0; i < sec * 10; i++) a.step(0.1, st, Object.assign({}, ctx)); };
run(3); ok(a.i === 0, 'nothing is ticked while nothing is done');
st.ap.on = true; run(1); ok(a.i === 1, 'engaging the autopilot ticks the first step');
st.ap.alt = 1800; run(1); st.alt = 1800; run(6); ok(a.i === 3, 'and the captured altitude the next ones');
st.ap.on = false; run(3); ok(a.done && a.score(null) === 100, 'the lesson is completed');
const lnd = F.school.start(F.school.get('landing'), st); st.onGround = true; st.gs = 0;
lnd.step(1, st, { landed: { runway: null, fpm: 100 }, dist: () => 0 }); ok(lnd.i === 0, 'a landing off the runway does not count');
lnd.step(1, st, { landed: { runway: '09', fpm: 200 }, dist: () => 0 }); lnd.step(1, st, { landed: { runway: '09', fpm: 200 }, dist: () => 0 }); ok(lnd.done && lnd.score({ fpm: 340 }) === 80, 'a harder touchdown scores less');

console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})();
