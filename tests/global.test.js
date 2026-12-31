/* node tests/global.test.js — the world loader, read back from what the real builder makes of made-up input. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib'), { execFileSync } = require('child_process');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
require('../web/js/geo.js');
const E = require('../web/js/global.js'), geo = globalThis.FST.geo;
(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'fstw-'));
  execFileSync('python3', [path.join(__dirname, 'world_fixture.py'), work], { stdio: 'ignore' });
  await E.load({ fetch: async p => new Uint8Array(fs.readFileSync(path.join(work, 'out', p))), gunzip: async b => new Uint8Array(zlib.gunzipSync(b)) });
  ok(E.loaded && E.index.blocks.join() === '16_8', 'index loaded: ' + E.index.blocks);
  ok(E.height(39, 68) === null, 'a block that is not in memory has no height yet');
  ok(E.height(0, -140) === 0 && E.water(0, -140), 'open ocean is sea at height 0');
  ok(await E.ensure(38.5, 68.8, 100), 'the block loads');
  ok(Math.abs(E.height(39.0, 68) - 4000) < 30, 'ridge height ' + E.height(39.0, 68));
  ok(Math.abs(E.height(36.0, 68) - 1000) < 10, 'plain height ' + E.height(36.0, 68));
  ok(!E.water(36, 68) && E.water(41.5, 64.5) && E.water(44.5, 74.5), 'land, lake and sea are told apart');
  ok(E.isUrban(38.55, 68.8) && !E.isUrban(36, 68) && E.isIce(39, 72.5), 'city and glacier outlines');
  const c = E.color(36, 68); ok(c && Math.abs(c[0] - 190) < 8 && Math.abs(c[2] - 110) < 8, 'ground colour ' + (c && c.map(Math.round)));
  const v = E.vectors(36, 39, 66, 69); ok(v.land.length >= 1 && v.river.length === 1 && !v.missing, 'vectors for a tile');

  const lhr = E.airport('EGLL'), dyu = E.airport('UTDD');
  ok(lhr && lhr.type === 'intl' && lhr.len > 3800 && lhr.extra.length === 1, 'Heathrow: two runways, the closed one left out');
  ok(dyu && dyu.id === 'DYU' && E.airport('DYU') === dyu && dyu.freqs.TWR === 118.1, 'Dushanbe stays the built-in airport and gains its frequency');
  ok(!E.airport('NORW') && !E.airport('STRP'), 'no runway data or private strips: not listed');
  ok(E.search('heath', 'en')[0].o === lhr && E.search('LHR', 'tj')[0].o === lhr && E.search('душан', 'ru').some(r => r.kind === 'city'), 'search by name, code and Russian name');
  const n = geo.airports.length;
  ok(E.activate(51.47, -0.4) && geo.airports.includes(lhr) && geo.airports.length === n + 1, 'airports of the surroundings become active');
  ok(E.activate(38.5, 68.8) && !geo.airports.includes(lhr) && geo.airports.length === n, 'and leave again');

  const city = E.neighbourhood({ id: 't', lat: 36, lon: 68, pop: 2000000 });
  ok(city.count > 1500 && city.data.length === city.count * 9, 'generated neighbourhoods: ' + city.count + ' buildings');
  ok(E.regionOf(51, 0) === 'europe' && E.regionOf(40.7, -74) === 'america' && E.regionOf(25, 55) === 'gulf' && E.regionOf(64, -51) === 'arctic', 'regional styles');
  console.log(failed ? failed + ' FAILED' : 'ALL GLOBAL TESTS PASSED'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
