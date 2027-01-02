/* node tests/online-data.test.js — the parts that use the internet (finer terrain, live weather) with made-up answers,
   and the flight of the day with its bonus. */
'use strict';
require('../web/js/geo.js'); require('../web/js/aircraft-data.js'); require('../web/js/data.js'); require('../web/js/career.js');
const T = require('../web/js/tiles.js'), W = require('../web/js/liveweather.js'), D = require('../web/js/daily.js'), E = require('../web/js/economy.js');
const F = globalThis.FST;
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
(async () => {
  /* terrain tiles */
  const px = new Uint8ClampedArray(256 * 256 * 4); px.set([128 + 4, 210, 128, 255], 0); px.set([127, 0, 0, 255], 4);
  const H = T.decode(px);
  ok(H[0] === 1235 || H[0] === 1234, 'terrarium pixel is decoded: ' + H[0] + ' m'); ok(H[1] === 0, 'the sea floor is level sea');
  let asked = [];
  const t = T.create({ load: async url => { asked.push(url); return new Int16Array(65536).fill(2000); }, coarse: () => 1000 });
  ok(t.height(46, 8) === null, 'nothing before a tile arrives');
  ok(await t.ensure(46, 8) === true && asked.length === 9, 'nine tiles around the point');
  ok(t.height(46, 8) === 2000, 'the fine height is used');
  ok(await t.ensure(46, 8) === false && asked.length === 9, 'tiles are not fetched twice');
  ok(t.height(38.5, 68.8) === null, 'Tajikistan keeps its surveyed data');
  asked = []; await t.ensure(38.5, 68.8); ok(asked.length === 0, 'no tiles are fetched over Tajikistan');
  const edge = []; for (let lon = 8; lon < 11; lon += 0.002) { const h = t.height(46, lon); if (h != null) edge.push(h); }
  ok(Math.min(...edge) < 1100 && Math.max(...edge) === 2000, 'the edge of the fine area fades into the coarse ground');
  for (let i = 0; i < 20; i++) await t.ensure(0, i * 2); ok(t.count() <= 36, 'old tiles are let go: ' + t.count());
  t.enabled = false; ok(t.height(0, 38) === null, 'can be switched off');
  const bad = T.create({ load: async () => { throw new Error('offline'); }, coarse: () => 0 });
  ok(await bad.ensure(46, 8) === false && bad.height(46, 8) === null, 'no internet: the coarse ground stays');

  /* live weather */
  const cur = { temperature_2m: 4.6, weather_code: 73, cloud_cover: 100, wind_speed_10m: 6, wind_direction_10m: 365, wind_gusts_10m: 11, visibility: 4000 };
  const w = W.read(cur);
  ok(w.preset === 'snow' && w.temp === 5 && w.windDir === 5 && w.values.wind === 6 && w.values.gust === 5 && w.values.vis === 6000, 'a weather report is turned into flying weather');
  ok(W.read({ weather_code: 0, cloud_cover: 0, wind_speed_10m: 1, wind_direction_10m: 0 }).preset === 'clear', 'clear sky');
  ok(W.read({}) === null && W.read(null) === null, 'an unusable answer is refused');
  ok((await W.at(38.5, 68.8, async url => ({ ok: url.includes('latitude=38.500'), json: async () => ({ current: cur }) }))).preset === 'snow', 'asks for the airport');
  ok(await W.at(0, 0, async () => { throw new Error('offline'); }) === null, 'offline gives nothing');

  /* flight of the day */
  const date = D.day(), m = D.pick(date, F.missions);
  ok(m && m === D.pick(date, F.missions), 'the same mission all day: ' + (m && m.id));
  ok(new Set(Array.from({ length: 30 }, (_, i) => D.pick('2027-03-' + String(i + 1).padStart(2, '0'), F.missions).id)).size > 10, 'it changes from day to day');
  const env = { aircraft: id => F.aircraft.find(a => a.id === id), airport: id => F.geo.airports.find(a => a.id === id) || { id, lat: 40, lon: 10, type: 'intl' }, missions: F.missions, stages: F.stages, daily: D, achievements: F.achievements, haversine: F.geo.haversine };
  const flight = { t: 'flight', from: m.from, to: m.to, at: m.to, ac: m.ac, runway: true, minutes: 30, km: 200, fpm: 100, score: 95, mission: m.id, way: 9, climb: 99999, daily: date };
  const s = E.fresh(), r = E.apply(s, flight, env); if (!(r.ok && r.info.mission)) console.log(JSON.stringify(r), JSON.stringify(m));
  ok(r.ok && r.info.mission && r.info.daily && s.daily === date, 'completing it pays the bonus');
  ok(!E.apply(s, flight, env).info.daily, 'only once a day');
  ok(!E.apply(E.fresh(), Object.assign({}, flight, { daily: '2030-01-01' }), env).info.daily, 'a made-up date pays nothing');
  ok(!E.apply(E.fresh(), Object.assign({}, flight, { daily: undefined }), env).info.daily, 'no bonus without today');
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})();
