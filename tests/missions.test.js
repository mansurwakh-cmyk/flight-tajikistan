/* Every mission must be flyable with its aircraft, and the career rules must hold on the server side. */
'use strict';
require('../web/js/geo.js'); require('../web/js/aircraft-data.js'); require('../web/js/data.js'); require('../web/js/economy.js');
const F = globalThis.FST, E = F.economy;
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const airport = id => F.geo.airports.find(a => a.id === id), craft = id => F.aircraft.find(a => a.id === id);
const env = { aircraft: craft, airport, missions: F.missions, stages: F.stages, achievements: F.achievements, haversine: F.geo.haversine };

ok(F.missions.length === 22 && new Set(F.missions.map(m => m.id)).size === 22, 'twenty-two missions with distinct ids');
for (const m of F.missions) {
  const a = airport(m.from), b = airport(m.to), s = craft(m.ac);
  const km = a && b ? F.geo.haversine(a.lat, a.lon, b.lat, b.lon) / 1000 : 0;
  const way = (m.way || []).reduce((t, w) => t + 2 * F.geo.haversine(a.lat, a.lon, w.lat, w.lon) / 1000, 0);
  ok(a && b && s && a.len >= s.minRwy && b.len >= s.minRwy && Math.max(km, way) < s.range && !!F.stages.find(x => x.id === m.st),
    `${m.id}: ${m.from}→${m.to} ${m.ac}, ${Math.round(km)} km, runways ${a && a.len}/${b && b.len} m for ${s && s.minRwy} m`);
}
for (const st of F.stages) ok(F.missions.filter(m => m.st === st.id).length >= 3, 'stage ' + st.id + ' has missions');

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

console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
