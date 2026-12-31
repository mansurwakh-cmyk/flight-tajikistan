const say = m => console.log(m);
const settle = async (page, sleep, ms) => { await sleep(ms || 2500); };
const launch = (page, o) => page.evaluate(o => { const g = id => FST.geo.airports.find(a => a.id === id); FST.app.launch(Object.assign({ pax: 100, payload: 9000 }, o, { from: g(o.from), to: g(o.to) })); }, o);
const cam = (page, c) => page.evaluate(c => FST.flight.setCamera(c, true), c);
const room = async (p, sleep, ac, view, airline) => { await p.evaluate(([ac, view, airline]) => { if (!FST.showroom.active || ac) FST.app.show('aircraft', { ac, airline }); if (view) FST.showroom.view(view); }, [ac, view, airline]); await sleep(5000); };
/* put the aircraft over a place, at a height above its ground, and give the city time to stream in */
const over = async (p, sleep, lat, lon, agl, psi) => {
  await p.evaluate(([lat, lon, agl, psi]) => { // hold the aircraft there: at 2 frames a second it would fly away before the city has streamed in
    const g = FST.geo.height(lat, lon), pose = () => Object.assign(FST.flight.s, { lat, lon, alt: g + agl, psi, theta: 0, phi: 0, p: 0, q: 0, r: 0, vel: [Math.sin(psi) * 75, 0, Math.cos(psi) * 75] });
    clearInterval(window.__hold); window.__hold = setInterval(pose, 100); pose(); }, [lat, lon, agl, psi || 0]);
  await sleep(45000);
};
const mapShot = async (p, shot, sleep, q, zoom, label) => {
  await p.fill('#mapSearch', q); await p.locator('#mapHits button').first().click(); await sleep(800);
  for (let i = 0; i < zoom; i++) await p.click('#mapZin'); for (let i = 0; i > zoom; i--) await p.click('#mapZout'); await sleep(800); await shot(label);
};
module.exports = [
  /* the whole world: real flights far from Tajikistan */
  { name: 'earth', async run(p, shot, sleep) {
    say('[earth] ' + await p.evaluate(() => JSON.stringify({ loaded: FST.earth.loaded, blocks: FST.earth.index && FST.earth.index.blocks.length, airports: FST.earth.airports.length, cities: FST.earth.cities.length })));
    const go = (from, to) => p.evaluate(async ([from, to]) => { clearInterval(window.__hold); await FST.app.launch({ from: FST.earth.airport(from), to: FST.earth.airport(to), ac: 'a320', airborne: true, pax: 0, payload: 0 }); }, [from, to]);
    for (const [label, from, to, lat, lon, agl, psi] of [['london', 'EGLL', 'LFPG', 51.49, -0.2, 700, 1.57], ['newyork', 'KJFK', 'KBOS', 40.68, -74.02, 700, 0], ['nuuk', 'BGGH', 'BGSF', 64.19, -51.75, 800, 0.3],
      ['dubai', 'OMDB', 'OTHH', 25.17, 55.24, 800, 1.2], ['alps', 'LSGG', 'LIPZ', 45.9, 6.9, 1500, 1.57], ['everest', 'VNKT', 'VQPR', 27.93, 86.9, 1200, 0.6], ['sydney', 'YSSY', 'YMML', -33.86, 151.19, 700, 0.5], ['fiji', 'NFFN', 'NZAA', -17.75, 177.45, 1500, 1.57]]) {
      try { await go(from, to); await settle(p, sleep, 8000); await shot(label + '-departure'); await over(p, sleep, lat, lon, agl, psi); await shot(label);
        say('[earth] ' + label + ' ' + await p.evaluate(() => JSON.stringify({ ground: Math.round(FST.geo.height(FST.flight.s.lat, FST.flight.s.lon)), hour: +FST.flight.s.time.toFixed(0), air: FST.geo.airports.filter(a => a.global).length, err: (document.querySelector('#errors') || {}).textContent }))); }
      catch (e) { say('[earth] ' + label + ' failed: ' + e.message.slice(0, 300)); }
    } } },
  /* a real download of a published region pack, then the same village with and without it */
  { name: 'packs', async run(p, shot, sleep) {
    await p.evaluate(() => FST.app.show('downloads'));
    await p.waitForSelector('[data-pack="vakhsh"]'); await shot('list');
    await p.locator('[data-pack="vakhsh"] button', { hasText: 'Боргирӣ' }).click();
    await p.waitForFunction(() => /Насб шудааст/.test(document.querySelector('[data-pack="vakhsh"] .pkState').textContent), null, { timeout: 180000 }); await sleep(1500); await shot('installed');
    const best = await p.evaluate(() => { let top = null; for (const c of FST.geo.real.cities.filter(c => c.pack)) { const v = new DataView(c.data.buffer, c.data.byteOffset, c.data.byteLength), k = Math.cos(c.lat * Math.PI / 180);
        for (let i = 0; i < c.count; i += 7) { const lat = c.lat + v.getInt16(i * 9 + 2, true) / FST.geo.MLAT, lon = c.lon + v.getInt16(i * 9, true) / (FST.geo.MLON * k), n = FST.geo.buildingsNear(lat, lon, 450);
          if (lat > 37.5 && lat < 38.0 && (!top || n > top.n)) top = { lat, lon, n }; } } return top; });
    say('[packs] densest village: ' + JSON.stringify(best));
    await launch(p, { from: 'DYU', to: 'KQT', ac: 'dhc6', airborne: true }); await settle(p, sleep, 3000);
    await over(p, sleep, best.lat - 0.008, best.lon, 260); await shot('village-with');
    await p.evaluate(() => { clearInterval(window.__hold); FST.flight.stop(); FST.app.show('downloads'); });
    await p.locator('[data-pack="vakhsh"] button', { hasText: 'Нест' }).click(); await p.locator('[data-pack="vakhsh"] button', { hasText: 'Боз' }).click(); await sleep(3000);
    await launch(p, { from: 'DYU', to: 'KQT', ac: 'dhc6', airborne: true }); await settle(p, sleep, 3000);
    await over(p, sleep, best.lat - 0.008, best.lon, 260); await shot('village-without'); } },
  { name: 'map', async run(p, shot, sleep) { await p.evaluate(() => FST.app.openMap(false)); await p.click('#mapTj'); await sleep(1500); await shot('country');
    await mapShot(p, shot, sleep, 'Душанбе', -1, 'dushanbe'); await mapShot(p, shot, sleep, 'Норак', 0, 'norak'); await mapShot(p, shot, sleep, 'Вахш', 1, 'vakhsh'); await mapShot(p, shot, sleep, 'Хоруғ', 0, 'khorog');
    say('[map] ' + await p.evaluate(() => JSON.stringify({ surveyed: FST.geo.real.loaded, districts: FST.geo.real.districts.length, places: FST.geo.real.places.length }))); } },
  { name: 'world', async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'KQT', ac: 'dhc6', airborne: true }); await settle(p, sleep, 6000); await shot('start');
    for (const [label, lat, lon, agl] of [['dushanbe', 38.545, 68.78, 600], ['dushanbe-low', 38.573, 68.787, 220], ['norak-dam', 38.34, 69.34, 900], ['vakhsh', 37.69, 68.83, 350], ['bokhtar', 37.82, 68.78, 400], ['khujand', 40.265, 69.62, 450], ['khorog', 37.475, 71.55, 600], ['pamir', 38.6, 72.3, 1500]]) { await over(p, sleep, lat, lon, agl); await shot(label); } } },
  { name: 'world-night', save: { v: 1, money: 1, xp: 0, owned: ['dhc6'], rented: [], selected: 'dhc6', airline: 'mansur', settings: { hour: 21, lang: 'ru', quality: 'high', weather: 'clear' } },
    async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'KQT', ac: 'dhc6', airborne: true }); await over(p, sleep, 38.545, 68.78, 500); await shot('dushanbe'); } },
  { name: 'multi', async run(p, shot, sleep) { await p.evaluate(() => FST.app.show('multi')); await sleep(1500); await shot('offline'); } },
  { name: 'terminal', async run(p, shot, sleep) { await p.evaluate(() => FST.app.show('terminal', 'DYU')); await sleep(9000); await shot('overview');
    for (const z of ['checkin', 'security', 'shops', 'gates', 'bags', 'crew']) { await p.evaluate(z => FST.terminal.view(z), z); await sleep(7000); await shot(z); } } },
  { name: 'ramp', async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'KQT', ac: 'a320', start: 'gate', pax: 120 }); await settle(p, sleep, 9000);
    await p.evaluate(() => { for (const k of ['stairs', 'bus', 'fuel', 'baggage']) FST.ops.request(FST.flight.services, k); FST.flight.rate = 4; });
    await p.waitForFunction(() => FST.flight.services.stairs.pos >= 1, null, { timeout: 120000 }); await p.evaluate(() => { FST.flight.rate = 1; FST.flight.doors = true; }); await sleep(14000);
    await cam(p, 'orbit'); await sleep(5000); await shot('orbit');
    await cam(p, 'tower'); await sleep(5000); await shot('tower');
    await cam(p, 'fo'); await sleep(4000); await shot('fo-seat'); await cam(p, 'captain'); await sleep(4000); await shot('captain-seat'); await cam(p, 'cabin'); await sleep(5000); await shot('cabin'); } },
  { name: 'menu', async run(p, shot, sleep) { await settle(p, sleep, 9000); await shot('home');
    for (let i = 1; i < 5; i++) { await p.evaluate(i => FST.menuScene.jump(i), i); await settle(p, sleep, 4000); await shot('shot' + i); } } },
  { name: 'showroom', async run(p, shot, sleep) {
    await room(p, sleep, 'b738', 'orbit', 'somon'); await shot('b738');
    for (const v of ['engine', 'gear', 'cockpit', 'cabin']) { await room(p, sleep, null, v); await shot('b738-' + v); }
    for (const [ac, al] of [['a388', 'uae'], ['b744', 'dlh'], ['b789', 'uzb'], ['a359', 'qtr'], ['atr72', 'mansur'], ['dhc6', 'tajik'], ['q400', 'mansur'], ['e195', 'klm'], ['b77w', 'thy'], ['a319', 's7']]) { await room(p, sleep, ac, 'orbit', al); await shot(ac); }
    await room(p, sleep, 'b38m', 'left', 'fdb'); await shot('b38m-side'); await room(p, sleep, 'a321', 'front', 'kzr'); await shot('a321-front'); } },
  { name: 'somon', async run(p, shot, sleep) {
    for (const ac of ['b738', 'b739', 'b38m']) { await room(p, sleep, ac, 'left', 'somon'); await shot(ac + '-left'); }
    await room(p, sleep, 'b738', 'orbit', 'somon'); await shot('orbit'); await room(p, sleep, null, 'right'); await shot('right');
    await room(p, sleep, null, 'front'); await shot('front'); await room(p, sleep, null, 'engine'); await shot('engine'); await room(p, sleep, null, 'rear'); await shot('rear'); } },
  { name: 'airport', async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'KQT', ac: 'a320', start: 'gate' }); await settle(p, sleep, 12000); await shot('gate-chase');
    for (const c of ['orbit', 'tower', 'cockpit', 'cabin']) { await cam(p, c); await settle(p, sleep, 4000); await shot(c); } } },
  { name: 'runway', async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'LBD', ac: 'b738', start: 'runway' }); await settle(p, sleep, 9000); await shot('chase');
    for (const c of ['wing', 'cockpit']) { await cam(p, c); await settle(p, sleep, 4000); await shot(c); } } },
  { name: 'night', save: { v: 1, money: 12000000, xp: 0, owned: ['dhc6'], rented: [], selected: 'dhc6', airline: 'mansur', settings: { hour: 23, lang: 'en', quality: 'medium', weather: 'clear' } },
    async run(p, shot, sleep) { await launch(p, { from: 'DYU', to: 'KQT', ac: 'a321', start: 'gate' }); await settle(p, sleep, 12000); await shot('gate'); await cam(p, 'tower'); await settle(p, sleep, 4000); await shot('tower'); } }
];
