/* Region packs: the builder, checksums, download / pause / resume / cancel / update / delete, and the effect on the world. */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
require('../web/js/geo.js'); const core = require('../web/js/packs.js'), builder = require('../tools/packs.js');
const F = globalThis.FST, geo = F.geo;
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };

(async () => {
  for (const n of [0, 1, 55, 56, 63, 64, 1000, 100003]) {
    const b = crypto.randomBytes(n), want = crypto.createHash('sha256').update(b).digest('hex');
    if (core.sha256js(new Uint8Array(b)) !== want) ok(false, 'own SHA-256 for ' + n + ' bytes');
  }
  ok(true, 'own SHA-256 agrees with Node on eight lengths');

  ok(builder.villageKind({ building: 'yes' }, 30, 20) === 0 && builder.villageKind({ building: 'apartments' }, 30, 20) === 1 && builder.villageKind({ building: 'school' }, 30, 20) === 4, 'untagged village buildings are low houses; tagged ones keep their type');

  /* a tiny pack from made-up data: one building in one cell, heights that slope east */
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'packs-'));
  const grid = async (lat0, lon0, step, nx, ny) => Int16Array.from({ length: nx * ny }, (_, k) => 1000 + (k % nx) * 3 + Math.floor(k / nx) - (k % 7 === 0 ? 500 : 0));
  const ring = [[68.5510, 38.4510], [68.5512, 38.4510], [68.5512, 38.4512], [68.5510, 38.4512], [68.5510, 38.4510]];
  const features = [{ type: 'Feature', properties: { building: 'house' }, geometry: { type: 'Polygon', coordinates: [ring] } },
    { type: 'Feature', properties: { building: 'house' }, geometry: { type: 'Polygon', coordinates: [ring.map(([x, y]) => [x + 0.236, y + 0.109])] } }]; // inside a shipped city box
  const spec = { id: 'test', box: [38.40, 68.50, 38.50, 68.60], step: 0.001, name: { tj: 'Санҷиш', ru: 'Тест', en: 'Test' } };
  const index = await builder.build(out, [spec], grid, features, require('../tools/cities.json'));
  const p = index.packs[0];
  ok(core.valid(p) && p.buildings === 1 && p.cells.length === 1, 'builder: a valid pack with the village building and without the one in a shipped city');
  ok(p.parts.every(x => fs.statSync(path.join(out, x.file)).size === x.size), 'builder: parts have the announced sizes');
  const dec = await core.decode(p, p.parts.map(x => new Uint8Array(fs.readFileSync(path.join(out, x.file)))));
  const want = await grid(38.4, 68.5, 0.001, p.dem.nx, p.dem.ny);
  ok(dec.dem.H.length === want.length && dec.dem.H.every((v, i) => v === want[i]) && dec.cells[0].data.length === 9, 'decoding gives back exactly the same heights and records');
  ok(!core.valid(Object.assign({}, p, { raw: p.raw + 1 })) && !core.valid(Object.assign({}, p, { parts: [{ file: '../x', size: p.size, sha256: 'a'.repeat(64) }] })), 'descriptions with wrong sizes or odd file names are refused');

  /* a pack split in three parts for the manager */
  const whole = fs.readFileSync(path.join(out, p.parts[0].file)), third = Math.ceil(whole.length / 3), files = {};
  const split = Object.assign({}, p, { parts: [0, 1, 2].map(n => { const c = whole.subarray(n * third, (n + 1) * third); files['t' + n + '.bin'] = c; return { file: 't' + n + '.bin', size: c.length, sha256: crypto.createHash('sha256').update(c).digest('hex') }; }) });
  let catalog = [split], hold = null, broken = null, fetched = [];
  const fetchFake = async (url, opt) => {
    const name = url.replace('https://packs.test/', '');
    if (name === 'index.json') return new Response(JSON.stringify({ packs: catalog }));
    fetched.push(name);
    if (hold === name) await new Promise((done, fail) => opt.signal.addEventListener('abort', () => fail(new Error('aborted'))));
    if (!files[name]) return new Response('', { status: 404 });
    return new Response(broken === name ? Buffer.alloc(files[name].length) : files[name]);
  };
  const store = core.memoryStore(); let applied = [];
  const make = () => core.create({ store, fetch: fetchFake, base: 'https://packs.test/', apply: l => applied = l });
  let m = make(); await m.init(); await m.refresh();
  ok(m.list().length === 1 && m.status('test').state === 'none', 'the list of packs is read');

  broken = 't1.bin'; await m.download('test');
  ok(m.status('test').state === 'error' && m.status('test').error === 'checksum' && !applied.length, 'a damaged part is refused by its checksum and nothing is installed');
  broken = null; hold = 't2.bin'; fetched = [];
  const run = m.download('test'); while (!fetched.includes('t2.bin')) await new Promise(r => setTimeout(r, 5));
  m.pause('test'); await run;
  ok(m.status('test').state === 'paused' && m.status('test').got > 0 && !fetched.includes('t0.bin'), 'pause keeps the finished parts; resume does not fetch them again');
  m = make(); await m.init();
  ok(m.status('test').state === 'paused', 'a paused download survives a restart');
  hold = null; fetched = []; await m.download('test');
  ok(fetched.join() === 't2.bin' && m.status('test').state === 'installed' && applied.length === 1, 'resume fetches only what is missing and installs');

  /* the world uses it */
  geo.build(); const before = geo.demHeight(38.45, 68.55); geo.setPacks(applied);
  ok(before === null && Math.abs(geo.demHeight(38.45, 68.55) - (1000 + 50 * 3 + 50)) < 600, 'the terrain takes its heights from the pack');
  ok(geo.real.cities.filter(c => c.pack).length === 1 && geo.buildingsNear(38.4511, 68.5511, 450) === 1, 'the pack adds its building cell to the world');
  geo.setPacks([...applied, ...applied]); ok(geo.real.cities.filter(c => c.pack).length === 1 && geo.buildingsNear(38.4511, 68.5511, 450) === 1, 'the same cell from two packs is used once');

  m = make(); await m.init();
  ok(m.status('test').state === 'installed' && applied.length === 1, 'installed packs load without the network');
  catalog = [Object.assign({}, split, { version: 'newer' })]; await m.refresh();
  ok(m.status('test').state === 'update', 'a newer version is offered as an update');
  await m.download('test');
  ok(m.status('test').state === 'installed' && (await store.keys('part:test@' + p.version + '#')).length === 0, 'updating replaces the old files');
  await m.remove('test'); geo.setPacks(applied);
  ok(m.status('test').state === 'none' && (await store.keys('part:')).length === 0 && geo.demHeight(38.45, 68.55) === null && !geo.real.cities.some(c => c.pack), 'delete removes the files and their effect');
  hold = 't1.bin'; fetched = []; const run2 = m.download('test'); while (!fetched.includes('t1.bin')) await new Promise(r => setTimeout(r, 5));
  await m.cancel('test'); await run2;
  ok(m.status('test').state === 'none' && (await store.keys('part:')).length === 0 && !(await store.get('dl:test')), 'cancel leaves nothing behind');

  console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
