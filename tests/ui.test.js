/* node tests/ui.test.js — drives the real UI in headless Chrome (3D engine stubbed). Needs Playwright. */
const { chromium } = require('playwright'), path = require('path'), { spawn } = require('child_process'), fs = require('fs');
const PORT = 8123, URL_ = 'http://localhost:' + PORT, shots = process.env.SHOTS || path.join(__dirname, 'shots');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  fs.mkdirSync(shots, { recursive: true });
  /* a stand-in for Google's signing keys, so sign-in can be tested without Google */
  const crypto = require('crypto'), http = require('http'), pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwks = http.createServer((q, r) => { r.setHeader('Content-Type', 'application/json'); r.end(JSON.stringify({ keys: [Object.assign(pair.publicKey.export({ format: 'jwk' }), { kid: 'k1', alg: 'RS256', use: 'sig' })] })); }).listen(8124);
  const idToken = claims => { const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000), body = b({ alg: 'RS256', kid: 'k1' }) + '.' + b(Object.assign({ iss: 'https://accounts.google.com', aud: 'ui-test', iat: now, exp: now + 600, email_verified: true }, claims)); return body + '.' + crypto.sign('RSA-SHA256', Buffer.from(body), pair.privateKey).toString('base64url'); };
  const srv = spawn('node', [path.join(__dirname, '../server/server.js')], { stdio: 'ignore', env: { ...process.env, PORT, DATA_DIR: fs.mkdtempSync(path.join(require('os').tmpdir(), 'fstui-')), GOOGLE_CLIENT_IDS: 'ui-test', GOOGLE_JWKS_URL: 'http://localhost:8124/' } });
  await sleep(900);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = [];
  /* a small region pack made by the real builder from made-up data, served in place of the published ones */
  require('../web/js/geo.js');
  const packDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fstpk-')), ring = [[68.55, 38.45], [68.5502, 38.45], [68.5502, 38.4502], [68.55, 38.4502], [68.55, 38.45]];
  await require('../tools/packs.js').build(packDir, [{ id: 'dushanbe', box: [38.3, 68.15, 38.9, 69.15], step: 0.002, name: { tj: 'Душанбе ва водии Ҳисор', ru: 'Душанбе', en: 'Dushanbe' } }],
    async (lat0, lon0, step, nx, ny) => Int16Array.from({ length: nx * ny }, (_, k) => 900 + (k % nx)), [{ properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }], require('../tools/cities.json'));
  process.on('exit', () => srv.kill());
  async function open() {
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/cdn.jsdelivr.net/**', r => r.fulfill({ path: path.join(__dirname, 'babylon-stub.js'), contentType: 'text/javascript' }));
    await page.route('**/s3.amazonaws.com/**', r => r.abort());
    await page.route('**/api.open-meteo.com/**', r => r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json',
      body: JSON.stringify({ current: { temperature_2m: 3, weather_code: 73, cloud_cover: 100, wind_speed_10m: 7, wind_direction_10m: 123, wind_gusts_10m: 12, visibility: 5000 } }) }));
    await ctx.route('**/raw.githubusercontent.com/**', r => r.fulfill({ path: path.join(packDir, r.request().url().split('/packs/')[1]), headers: { 'Access-Control-Allow-Origin': '*' } }));
    await page.goto(URL_);
    await page.waitForSelector('.menu', { timeout: 60000 });
    await page.evaluate(() => { FST.app.getSave().settings.emergencies = 'off'; }); // random failures would make this test random; they are tested on demand
    return page;
  }
  const page = await open(), ev = f => page.evaluate(f);
  const click = async text => page.locator('#screen button:not(.dailyLine)', { hasText: text }).first().click();
  const shot = n => page.screenshot({ path: path.join(shots, n + '.png') });
  await shot('01-home'); ok(true, 'loads to main menu');

  /* every menu entry opens and returns */
  for (const name of ['ПАРВОЗ', 'ТОЛОРИ ҲАВОПАЙМОҲО', 'ШИРКАТҲО', 'ФУРУДГОҲҲО', 'КАРЕРА', 'ИДОРАИ ШИРКАТ', 'МУЛТИПЛЕЕР', 'МИССИЯҲО', 'ТАНЗИМОТ', 'ПРОФИЛ']) {
    await click(name); const n = await page.locator('#screen button').count(); await shot('menu-' + name); ok(n >= 1, 'screen ' + name); await click('Ба қафо');
  }

  ok(await page.locator('.menu button').count() === 14, 'main menu has 14 entries');
  ok((await page.locator('#screen .brand').innerText()).includes('5.12'), 'logo block shows version 5.12');

  /* 5.10: flight of the day and live weather */
  ok(await page.locator('#screen .dailyLine').count() === 1, 'the main menu shows the flight of the day');
  await page.locator('#screen .dailyLine').click();
  /* without the world data (not built on this machine) a mission abroad says so instead of starting */
  await sleep(1500);
  ok(await ev(() => FST.flight.active ? FST.flight.cfg.mission === FST.daily.pick(FST.daily.day(), FST.missions) : !(FST.earth && FST.earth.loaded) && document.getElementById('toast').textContent.length > 0), 'it opens today\'s mission');
  await ev(() => { if (FST.flight.active) FST.flight.stop(); FST.app.show('home'); });
  await ev(() => FST.app.launch({ from: FST.geo.airports[0], to: FST.geo.airports[1], ac: 'dhc6', wx: 'live', noEmergency: true }));
  await page.waitForFunction(() => FST.flight.active, null, { timeout: 30000 });
  await sleep(600);
  ok((await page.locator('#toast').innerText()).includes('Open-Meteo'), 'live weather is announced');
  const hud = await page.locator('#cWind').innerText();
  ok(hud.includes('123°'), 'the flight has the real wind: ' + hud);
  await ev(() => { FST.flight.stop(); FST.app.show('home'); });

  /* accounts: the screen opens; the service itself is tested in cloud.test.js */
  await page.route('**/api/account.php', r => { const b = r.request().postDataJSON(); r.fulfill({ contentType: 'application/json', body: JSON.stringify(b.action === 'register' ? { token: b.name + '.t', name: b.name, rev: 0 } : b.action === 'save' ? { rev: 1, saved: 1798900000 } : b.action === 'load' ? { rev: 1, saved: 1798900000, data: null } : { ok: true }) }); });
  await page.locator('#screen .acctLine').click(); await shot('account');
  await page.fill('#screen input[name=username]', 'mansur'); await page.fill('#screen input[name=password]', 'Sw0rd-fish-77'); await click('Аккаунти нав');
  await page.waitForFunction(() => FST.cloud.name === 'mansur' && !FST.cloud.waiting, null, { timeout: 10000 });
  ok((await page.locator('#screen').innerText()).includes('mansur'), 'account is created from the screen and the progress is sent');
  await click('Баромадан'); await page.waitForFunction(() => !FST.cloud.name, null, { timeout: 10000 });
  ok(await page.locator('#screen input[name=password]').count() === 1, 'signing out shows the form again'); await click('Ба қафо');

  /* leaderboard */
  await page.route('**/api/account.php', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ players: [{ name: 'pilot_one', best: 88, minutes: 90, xp: 700, flights: 3 }] }) }));
  await page.locator('#screen .acctLine').click(); await click('Ҷадвали беҳтаринҳо');
  await page.waitForFunction(() => document.querySelector('#screen table.board'), null, { timeout: 10000 });
  ok((await page.locator('#screen table.board').innerText()).includes('pilot_one'), 'the leaderboard is shown'); await shot('board'); await click('Ба қафо');

  /* map + search */
  await click('ХАРИТАИ ҶАҲОН'); await page.click('#mapTj'); await sleep(400); await shot('02-map');
  for (const q of ['Вахш', 'Норак', 'Nurek', 'Vakhsh']) { await page.fill('#mapSearch', q); const n = await page.locator('#mapHits button').count(); ok(n > 0, `map search "${q}": ${n} hits`); }
  await page.fill('#mapSearch', 'Вахш (ш'); await page.locator('#mapHits button').first().click(); await sleep(300); await shot('03-map-vakhsh');
  await page.fill('#mapSearch', 'Норак'); await page.locator('#mapHits button').first().click(); await sleep(300); await shot('04-map-norak');
  await page.locator('#mapCard button', { hasText: 'Ба ин ҷо' }).click();
  ok(await ev(() => FST.app.getSave().plan.to === 'LZNO'), 'map → destination Norak (fictional LZ)');

  /* route planner */
  const sel = page.locator('#screen select'); await sel.nth(0).selectOption('DYU'); await sel.nth(1).selectOption('LBD'); await sel.nth(3).selectOption('a320');
  const txt = await page.locator('#screen .card').innerText(); ok(/\d+ km/.test(txt), 'route distance/time: ' + txt.replace(/\n/g, ' '));
  await sel.nth(1).selectOption('KHG'); ok(await page.locator('#screen button', { hasText: 'ОҒОЗИ ПАРВОЗ' }).isDisabled(), 'A320 to Khorog is blocked (runway too short)');
  await sel.nth(1).selectOption('KQT'); await sel.nth(3).selectOption('dhc6'); await shot('05-route');

  /* ---------- flying with the Phase 2 controls ---------- */
  const st = () => page.evaluate(() => { const s = FST.flight.s; return { onGround: s.onGround, gs: s.gs, ias: s.ias, thr: s.throttle, park: s.parking, flaps: s.flaps, gear: s.gearDown, phi: s.phi, rudder: s.rudder, eng: s.engState, crashed: s.crashed, phase: FST.flight.phase, cam: FST.flight.cam }; });
  const visible = sel => page.evaluate(q => { const e = document.querySelector(q); if (!e) return false; const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0; }, sel);
  const box = sel => page.locator(sel).boundingBox();
  const dragOn = async (sel, fx0, fy0, fx1, fy1, hold) => { const b = await box(sel); await page.mouse.move(b.x + b.width * fx0, b.y + b.height * fy0); await page.mouse.down(); await page.mouse.move(b.x + b.width * fx1, b.y + b.height * fy1, { steps: 5 }); if (hold) await sleep(hold); if (hold !== 0) await page.mouse.up(); };

  await click('ОҒОЗИ ПАРВОЗ'); await sleep(1500); await shot('06-runway');
  let q = await st(); ok(await ev(() => FST.flight.active && FST.flight.s.onGround), 'flight starts on the runway');
  ok(q.phase === 'takeoff' && await visible('#thr') && await visible('#bPark') && await visible('#flapLever') && !(await visible('#gnd')), 'take-off controls shown (phase ' + q.phase + ')');
  await page.click('[data-act=atc]'); for (const n of ['Clearance', 'Taxi', 'Take-off']) await page.locator('#atcBtns button').filter({ hasText: n }).click(); await sleep(1200);
  ok(await ev(() => FST.flight.info.atc === 3), 'ATC clearance → taxi → take-off'); await page.click('[data-act=atc]');
  if ((await st()).park) await page.click('#bPark'); ok(!(await st()).park, 'parking brake releases');
  await dragOn('#thr', 0.5, 0.97, 0.5, 0.02); ok((await st()).thr > 0.95, 'throttle lever drag');
  await page.click('#thrDn'); ok((await st()).thr < 0.97, 'throttle step down'); await page.click('#thrUp');
  await dragOn('#flapLever .track', 0.5, 0.05, 0.5, 0.36); ok((await st()).flaps === 1, 'flap lever');
  await dragOn('#rudder', 0.5, 0.5, 0.56, 0.5, 250); ok(true, 'rudder dragged');
  await ev(() => { FST.flight.rate = 2; });
  await page.waitForFunction(() => FST.flight.s.ias > FST.physics.vRotate(FST.flight.s), null, { timeout: 90000 });
  const jb = await box('#joy'), jx = jb.x + jb.width / 2, jy = jb.y + jb.height / 2;
  await page.mouse.move(jx, jy); await page.mouse.down(); await page.mouse.move(jx, jy + 44, { steps: 4 });
  await page.waitForFunction(() => !FST.flight.s.onGround, null, { timeout: 30000 }); await page.mouse.up(); ok(true, 'take-off with touch joystick (pull back)');
  await sleep(2500); await page.click('#bGear'); ok((await st()).gear, 'DHC-6 has fixed gear: stays down'); await sleep(2000);
  await page.mouse.move(jx, jy); await page.mouse.down(); await page.mouse.move(jx + 45, jy, { steps: 4 }); await sleep(1200); await page.mouse.up(); await sleep(1000);
  q = await st(); ok(q.phi > 0.08 && !q.crashed, 'joystick right banks right');
  const rb = await box('#rudder'); await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2); await page.mouse.down(); await page.mouse.move(rb.x + rb.width, rb.y + rb.height / 2, { steps: 3 }); await sleep(500);
  ok((await st()).rudder > 0.6, 'rudder slider'); await page.mouse.up(); await sleep(700); ok(Math.abs((await st()).rudder) < 0.05, 'rudder returns to centre');
  await page.click('[data-act=info]'); await shot('07-airborne'); await page.click('[data-act=info]');

  /* cameras */
  await page.click('#bCam'); const nCam = await page.locator('#camPop button').count(); await shot('08-camera-menu'); ok(nCam === 12, 'camera menu lists ' + nCam + ' views');
  for (let i = 0; i < nCam; i++) { if (!(await visible('#camPop'))) await page.click('#bCam'); await page.locator('#camPop button').nth(i).click(); await sleep(350); const c = (await st()).cam; if (c !== (await ev(() => FST.cameras.LIST))[i]) ok(false, 'camera ' + i + ' → ' + c); }
  ok((await st()).cam === 'tower', 'every camera selectable');
  await page.click('#bCam'); await page.locator('#camPop button').nth(1).click(); await sleep(700); await shot('09-cockpit');
  ok((await st()).cam === 'cockpit' && await ev(() => document.body.classList.contains('deck') && !!FST.flight.deck()), 'cockpit view builds the flight deck and dims controls');
  /* view gestures */
  await page.mouse.move(420, 180); await page.mouse.down(); await page.mouse.move(470, 200, { steps: 4 }); await page.mouse.up();
  await page.click('#bCam'); await page.locator('#camPop button').nth(0).click(); await sleep(500);

  /* autopilot */
  await page.click('#bAP'); ok(await ev(() => FST.flight.s.ap.on) && await visible('#apPanel'), 'autopilot engages and shows its panel');
  await page.click('#aNav'); ok(await ev(() => FST.flight.s.ap.lat === 'NAV'), 'AP NAV mode');
  const alt0 = await ev(() => FST.flight.s.ap.alt); await page.click('[data-ap="alt+"]'); ok(await ev(() => FST.flight.s.ap.alt) > alt0, 'AP altitude +');

  /* lights, systems, speed brake, time rate */
  await page.click('#bLights'); const l0 = await ev(() => FST.flight.lights.strobe); await page.locator('#lightPop button').nth(2).click(); ok(await ev(() => FST.flight.lights.strobe) !== l0, 'individual light switch'); await shot('10-lights'); await page.click('#bLights');
  await page.click('#iEng'); await page.locator('#sysPop button[data-cmd=wiper]').click(); ok(await ev(() => FST.flight.wiper), 'systems menu: wipers');
  await page.locator('#sysPop button[data-cmd=panel2d]').click(); await page.click('#iEng');
  await page.click('#bCam'); await page.locator('#camPop button').nth(1).click(); await sleep(600); ok(await visible('#pfd') && await visible('#nd') && await visible('#eicas'), 'large 2D instruments option'); await shot('11-cockpit-2d');
  const nonBlank = await ev(() => ['pfd', 'nd', 'eicas', 'mcp2'].every(id => { const c = document.getElementById(id), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const set = new Set(); for (let i = 0; i < d.length; i += 4 * 97) set.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); return set.size > 3; }));
  ok(nonBlank, 'instruments draw live content');
  await page.click('#iEng'); await page.locator('#sysPop button[data-cmd=panel2d]').click(); await page.click('#iEng');
  await page.click('#bCam'); await page.locator('#camPop button').nth(0).click(); await sleep(500);
  const r0 = await ev(() => FST.flight.rate); await page.click('#bRate'); ok(await ev(() => FST.flight.rate) !== r0, 'time rate button');
  await page.click('#mini'); await sleep(300); await shot('12-inflight-map'); ok(await ev(() => FST.flight.paused), 'mini map opens world map, flight paused'); await page.click('#mapClose');
  await page.click('[data-act=settings]'); await page.locator('#screen select').nth(2).selectOption('storm'); await page.locator('#screen select').nth(1).selectOption('low'); await shot('13-settings'); await click('Идома'); await sleep(800);
  ok(await ev(() => !FST.flight.paused), 'change weather/quality mid-flight and resume');
  /* autopilot the rest and land */
  await ev(() => { FST.flight.action('ap:appr'); FST.flight.rate = 16; });
  ok(await ev(() => FST.flight.s.ap.lat === 'NAV' && !!FST.flight.s.ap.appr), 'APPR far from the airport is armed, not flown blindly');
  await page.waitForSelector('#screen table', { timeout: 240000 }).catch(() => {});
  const rep = await page.locator('#screen .results').innerText().catch(() => ''); await shot('12-result');
  ok(/fpm/.test(rep) && /\/100/.test(rep) && await ev(() => !!FST.flight.info.landed.runway), 'autoland → flight report with landing score: ' + rep.replace(/\s+/g, ' ').slice(0, 160));
  await click('Анҷоми парвоз'); ok(await ev(() => FST.app.getSave().flights === 1), 'flight saved to history');

  /* ---------- airliner in cruise: gear, speed brake ---------- */
  await ev(() => { const g = FST.geo.airports; FST.app.launch({ from: g[0], to: g[1], ac: 'a320', airborne: true, pax: 0, payload: 0 }); }); await sleep(1500);
  await ev(() => { FST.flight.s.airTime = 100; FST.flight.s.alt += 1500; }); await sleep(600);
  q = await st(); ok(q.phase === 'flight' && await visible('#spdLever') && !(await visible('#bBrake')) && !(await visible('#gnd')), 'cruise controls (phase ' + q.phase + ')');
  await dragOn('#spdLever .track', 0.5, 0.05, 0.5, 0.95); ok(await ev(() => FST.flight.s.spoiler === 1), 'speed brake lever'); await dragOn('#spdLever .track', 0.5, 0.95, 0.5, 0.02); ok(await ev(() => FST.flight.s.spoiler === 0), 'speed brake retracts');
  await page.click('#bGear'); ok((await st()).gear, 'gear down'); await page.click('#bGear'); ok(!(await st()).gear, 'gear up');
  await shot('14b-cruise');
  await page.click('[data-act=pause]'); await click('Ба меню');

  /* ---------- an emergency: MAYDAY, landing, fire brigade ---------- */
  await ev(async () => { const g = id => FST.geo.airports.find(a => a.id === id); await FST.app.launch({ from: g('DYU'), to: g('LBD'), ac: 'a320', airborne: true, pax: 0, payload: 0, noEmergency: true }); }); await sleep(800);
  await ev(() => { FST.flight.fail('engfire', 1); }); await sleep(3500);
  ok(await visible('#mayday') && await ev(() => FST.flight.info.emergency && FST.flight.s.dead === 1 && /MAYDAY/.test(document.querySelector('#atcLog').textContent)), 'engine fire: MAYDAY at once, one engine out');
  ok(await ev(() => !!FST.flight.cfg.orig && FST.flight.s.ap.dest === FST.flight.cfg.to), 'diverting to the nearest airport');
  await page.click('#bExt'); await sleep(4500); ok(await ev(() => !FST.flight.em.fire), 'fire bottle puts the flames out');
  await ev(() => { const s = FST.flight.s, a = FST.flight.cfg.to, end = FST.geo.bestRunway(a, 0, 0), p = FST.geo.offset(a.lat, a.lon, (end.hdg + 180) % 360, a.len / 2 + 9000), psi = end.hdg * Math.PI / 180;
    Object.assign(s, { lat: p.lat, lon: p.lon, alt: a.elev + 480, psi, theta: 0, phi: 0, vel: [Math.sin(psi) * 80, 0, Math.cos(psi) * 80], flaps: 2, gearDown: true, gearPos: 1, airTime: 100 });
    Object.assign(s.ap, { dest: a, appr: end, lat: 'APPR', on: true, thrI: 0.4 }); FST.flight.rate = 8; });
  await page.waitForFunction(() => !!FST.flight.em && !!FST.flight.em.rescue, null, { timeout: 200000 }).catch(() => {});
  ok(await ev(() => !!FST.flight.em.rescue && FST.flight.s.engState === 'off' && FST.flight.s.gs < 2), 'stops after landing, engines shut, fire brigade called');
  await sleep(1000); await shot('31-rescue'); await page.click('#bEmSkip'); await page.waitForSelector('#screen table', { timeout: 20000 }).catch(() => {});
  ok(await ev(() => FST.app.getSave().ach.includes('mayday')), 'safe emergency landing is recorded');
  await click('Анҷоми парвоз');
  await ev(async () => { const g = id => FST.geo.airports.find(a => a.id === id); await FST.app.launch({ from: g('DYU'), to: g('LBD'), ac: 'a320', airborne: true, pax: 0, payload: 0, noEmergency: true }); }); await sleep(600);
  await ev(() => { const s = FST.flight.s; s.alt = FST.geo.height(s.lat, s.lon) - 5; s.vel[1] = -60; }); await sleep(2500);
  ok(await ev(() => !!FST.flight.s.crashed && !!FST.flight.em && !!FST.flight.em.rescue), 'a crash burns and the fire brigade comes before the report');
  await page.click('#bEmSkip'); await page.waitForSelector('#screen h2', { timeout: 20000 }).catch(() => {}); await click('Ба меню');

  /* ---------- gate start: ground services, engine start, pushback, taxi ---------- */
  await click('ПАРВОЗ'); { const sel = page.locator('#screen select'); await sel.nth(0).selectOption('DYU'); await sel.nth(1).selectOption('KQT'); await sel.nth(3).selectOption('a320'); await sel.nth(5).selectOption('clear'); await sel.nth(6).selectOption('gate'); }
  await click('ОҒОЗИ ПАРВОЗ'); await sleep(1500); q = await st(); await shot('15-gate');
  ok(q.phase === 'parked' && q.eng === 'off' && await visible('#gnd') && !(await visible('#joy')) && !(await visible('#flapLever')), 'parked at gate: ground panel only (phase ' + q.phase + ', engines ' + q.eng + ')');
  const cmd = c => page.locator('#gndBtns button[data-cmd="' + c + '"]').click();
  await cmd('svc:fuel'); await cmd('svc:baggage'); await ev(() => { FST.flight.rate = 16; }); await page.waitForFunction(() => FST.flight.services.fuel.done && FST.flight.services.baggage.done, null, { timeout: 60000 }).catch(() => {}); await shot('16-services');
  ok(await ev(() => FST.flight.services.fuel.done && FST.flight.services.baggage.done), 'fuel truck and baggage finish their jobs');
  await ev(() => { FST.flight.rate = 1; });
  await cmd('pushback'); ok(await ev(() => !FST.flight.s.push), 'pushback refused with bridge attached / doors open');
  await cmd('svc:bridge'); await cmd('doors'); await ev(() => { FST.flight.rate = 16; }); await page.waitForFunction(() => FST.ops.servicesClear(FST.flight.services), null, { timeout: 40000 }).catch(() => {}); await ev(() => { FST.flight.rate = 1; });
  ok(await ev(() => FST.ops.servicesClear(FST.flight.services) && !FST.flight.doors), 'bridge removed, doors closed');
  await cmd('pushback'); ok(await ev(() => !!FST.flight.s.push), 'pushback starts');
  await cmd('engines'); await ev(() => { FST.flight.rate = 8; });
  await page.waitForFunction(() => !FST.flight.s.push && FST.flight.s.engState === 'running', null, { timeout: 60000 }); await ev(() => { FST.flight.rate = 1; }); await sleep(600);
  ok(true, 'pushback completes and engines running');
  if ((await st()).park) await page.click('#bPark');
  await page.waitForFunction(() => FST.flight.phase === 'taxi', null, { timeout: 5000 }).catch(() => {}); q = await st();
  await sleep(700); ok(q.phase === 'taxi' && await visible('#rudder') && await visible('#bBrake') && !(await visible('#joy')), 'taxi controls: tiller, brake, no joystick (phase ' + q.phase + ', rudder ' + await visible('#rudder') + ' brake ' + await visible('#bBrake') + ' joy ' + await visible('#joy') + ')');
  await dragOn('#thr', 0.5, 0.95, 0.5, 0.72); await sleep(2500); await shot('17-taxi'); ok((await st()).gs > 1, 'aircraft taxis under own power');
  const bb = await box('#bBrake'); await page.mouse.move(bb.x + 20, bb.y + 20); await dragOn('#thr', 0.5, 0.7, 0.5, 0.99);
  await page.mouse.move(bb.x + 20, bb.y + 20); await page.mouse.down(); await ev(() => { FST.flight.rate = 4; }); await sleep(3000); ok((await st()).gs < 1.5, 'wheel brakes stop the aircraft'); await page.mouse.up(); await ev(() => { FST.flight.rate = 1; });
  await page.click('[data-act=pause]'); await click('Ба меню');

  /* HUD visibility options */
  await click('ТАНЗИМОТ'); await page.locator('#screen select').nth(16).selectOption('0'); await page.locator('header button').first().click();
  ok(await ev(() => FST.app.getSave().settings.hudMap === false), 'HUD mini-map can be switched off');
  await click('ТАНЗИМОТ'); await page.locator('#screen select').nth(16).selectOption('1'); await page.locator('header button').first().click();
  await click('ПАРВОЗ'); { const sel = page.locator('#screen select'); await sel.nth(5).selectOption('clear'); await sel.nth(6).selectOption('runway'); await sel.nth(3).selectOption('dhc6'); }
  await page.locator('header button').first().click();

  /* commercial flight with boarding + economy */
  await click('ПАРВОЗ'); await page.locator('#screen select').nth(4).selectOption('biz'); await click('Ба саворшавӣ'); await click('Гузаштан'); await shot('11-boarding');
  await click('ОҒОЗИ ПАРВОЗ'); await sleep(500); ok(await ev(() => FST.flight.active && FST.flight.cfg.biz && FST.flight.cfg.pax > 0), 'boarding → commercial flight');
  await page.click('[data-act=pause]'); await click('Ба меню');

  /* showroom: list, views, buying, repaint */
  await click('ТОЛОРИ ҲАВОПАЙМОҲО');
  ok(await page.locator('.sr-list button').count() === 26, 'showroom lists the three Somon Air aircraft and 23 types');
  await page.locator('.sr-list button.somon', { hasText: 'EY-777' }).click(); await sleep(400);
  ok((await page.locator('.sr-top .tag').innerText()).includes('Somon Air · EY-777') && await ev(() => FST.showroom.current() !== null), 'Somon Air 737-900ER is shown with its registration');
  const selBefore = await ev(() => FST.app.getSave().selected);
  await page.locator('.sr-info button', { hasText: 'Интихоб' }).click(); ok(await ev(() => { const v = FST.app.getSave(); return v.selected === 'b739' && v.paint.b739.airline === 'somon'; }), 'choosing it keeps the Somon Air paint for the flight');
  await page.locator('.sr-info button', { hasText: 'Ранг ва тарҳ' }).click(); await page.locator('.sr-info button', { hasText: 'Ранги ширкат' }).click();
  await ev(id => { FST.app.getSave().selected = id; }, selBefore);   // back to an owned aircraft for the company checks below
  await page.locator('.sr-list').getByRole('button', { name: '737-800', exact: true }).click();
  for (let i = 0; i < 10; i++) await page.locator('.sr-views button').nth(i).click();
  ok(await ev(() => FST.showroom.current() === 'cabin'), 'all ten showroom views can be selected');
  const info = await page.locator('.sr-info').innerText(); ok(/Boeing/.test(info) && /189/.test(info) && /km\/h/.test(info) && /kg/.test(info), 'aircraft data sheet: ' + info.replace(/\s+/g, ' ').slice(0, 150));
  await page.locator('.sr-info button', { hasText: 'Харидан' }).click();
  ok(await ev(() => !FST.app.getSave().owned.includes('b738') || FST.app.getSave().money < 12000000), 'buy is refused without funds');
  await ev(() => { FST.app.getSave().money = 200000000; });
  await page.locator('.sr-info button', { hasText: 'Харидан' }).click(); ok(await ev(() => FST.app.getSave().owned.includes('b738')), 'buy with in-game money');
  await page.locator('.sr-info button', { hasText: 'Ранг ва тарҳ' }).click();
  await page.locator('.sr-info button', { hasText: 'Диагональ' }).count();
  await page.locator('.sr-info button', { hasText: 'Моил' }).click(); await page.locator('.sr-info button', { hasText: 'Қуллаҳо' }).click();
  await page.locator('.sr-info input:not([type])').fill('EY-TJK'); await page.locator('.sr-info input:not([type])').blur(); await sleep(150);
  await shot('18-customize');
  await page.locator('.sr-info button', { hasText: 'Нигоҳ доштан' }).click();
  ok(await ev(() => { const p = FST.app.getSave().paint.b738; return p && p.style === 'sweep' && p.tail === 'peaks' && p.reg === 'EY-TJK'; }), 'custom paint, tail and registration saved');
  await page.locator('.sr-info button', { hasText: 'Намоиш' }).click(); ok(!(await page.locator('.sr-list').isVisible()), 'preview hides the panels'); await page.locator('.sr-exit').click();
  await click('Ба қафо'); ok(await ev(() => !FST.showroom.active), 'leaving closes the showroom');

  /* the terminal (nothing is drawn here: the real rendering is checked by the screenshot run) */
  await click('ФУРУДГОҲҲО'); await page.locator('#screen .card button', { hasText: 'Терминал' }).first().click(); await sleep(2500);
  ok(await ev(() => FST.terminal.active && FST.terminal.sim().count() > 0), 'terminal opens with people in it: ' + await ev(() => FST.terminal.sim().count()));
  const t0 = await ev(() => FST.terminal.sim().time); await sleep(1500); ok(await ev(() => FST.terminal.sim().time) > t0, 'life in the terminal goes on');
  await page.locator('.thead button', { hasText: 'Ҷадвал' }).click(); const tb = await page.locator('.tboard').innerText(); ok(/\d\d:\d\d/.test(tb) && /Ҷадвали бозӣ/.test(tb), 'departures board is shown and marked as the game timetable'); await shot('25-terminal');
  for (const z of ['Бақайдгирӣ', 'Назорат', 'Дӯконҳо', 'Гейтҳо', 'Бағоҷ', 'Экипаж', 'Умумӣ']) await page.locator('.tzones button', { hasText: z }).click();
  ok(await ev(() => FST.terminal.current() === 'all'), 'every terminal area can be selected');
  await click('Ба қафо'); ok(await ev(() => !FST.terminal.active), 'leaving closes the terminal'); await click('Ба қафо');

  /* region packs: download, installed after a reload, delete */
  await click('БОРГИРӢ'); await page.waitForSelector('.pack'); await shot('26-downloads');
  await click('⬇︎ Боргирӣ'); await page.waitForFunction(() => /Насб шудааст/.test(document.querySelector('.pack .pkState').textContent), null, { timeout: 20000 }).catch(() => {});
  ok(/Насб шудааст/.test(await page.locator('.pack .pkState').innerText()) && await ev(() => FST.geo.real.cities.some(c => c.pack) && FST.geo.buildingsNear(38.4501, 68.5501, 450) === 1), 'a region pack downloads, verifies and reaches the world'); await shot('27-installed');
  await click('Ба қафо'); await page.reload(); await page.waitForSelector('.menu', { timeout: 60000 });
  ok(await ev(() => FST.geo.real.cities.some(c => c.pack)), 'the installed pack is still there after a restart');
  await click('БОРГИРӢ'); await page.waitForSelector('.pack'); await click('🗑 Нест кардан'); await click('Боз ламс кунед'); await sleep(600);
  ok(await ev(() => !FST.geo.real.cities.some(c => c.pack)) && /Боргирӣ нашудааст/.test(await page.locator('.pack .pkState').innerText()), 'deleting the pack removes it'); await click('Ба қафо');

  /* airlines: choose and create */
  await click('ШИРКАТҲО');
  ok(await page.locator('#screen .card').count() >= 25, 'airline cards with flags and fleets');
  await page.locator('#screen .card', { hasText: 'Somon Air' }).locator('button', { hasText: 'Интихоб' }).click();
  ok(await ev(() => FST.app.getSave().airline === 'somon'), 'airline chosen for flights');
  const form = page.locator('#screen .card').last(); await form.locator('input').first().fill('Pamir Wings'); await form.locator('input').first().blur();
  await form.locator('button', { hasText: 'Сохтан' }).last().click(); await sleep(150);
  ok(await ev(() => FST.app.getSave().custom.length === 1 && FST.app.getSave().airline === FST.app.getSave().custom[0].id), 'custom airline created and selected');
  await click('Ба қафо');

  /* company management */
  await click('ИДОРАИ ШИРКАТ'); await page.locator('#screen input').first().fill('Mansur Sky'); await page.locator('#screen input').first().blur(); await sleep(200);
  await click('Илова кардани'); await ev(() => { FST.app.getSave().condition.dhc6 = 50; }); await click('Як рӯзи корӣ'); await shot('12-airline');
  ok(await ev(() => FST.app.getSave().mansur.name === 'Mansur Sky' && FST.app.getSave().mansur.routes.length === 1), 'airline editor + route + schedule');
  ok(await ev(() => FST.app.getSave().condition.dhc6 < 50), 'scheduled flights wear the aircraft');
  await page.locator('.fleetRow button').first().click(); ok(await ev(() => FST.app.getSave().condition.dhc6 === undefined), 'maintenance restores condition'); await click('Ба қафо');

  /* profile and missions */
  await click('ПРОФИЛ'); const nick = page.locator('#screen label', { hasText: 'Лақаб' }).locator('xpath=following-sibling::input'); await nick.fill('Sino'); await nick.blur();
  const prof = await page.locator('#screen').innerText(); ok(/km/.test(prof) && /Идома чун меҳмон/.test(prof) && await ev(() => FST.app.getSave().mp.name === 'Sino'), 'profile shows totals and the ways to sign in'); await shot('19-profile'); await click('Ба қафо');
  ok(await ev(() => FST.app.getSave().km > 0 && FST.app.getSave().minutes > 0), 'flight hours and distance are recorded');
  await click('МИССИЯҲО'); await click('Қабул'); await sleep(400); ok(await ev(() => FST.flight.active && FST.flight.cfg.mission.id === 'first'), 'mission starts');
  await page.click('[data-act=pause]'); await click('Ба меню');

  /* custom LZ */
  await click('ХАРИТАИ ҶАҲОН'); const before = await ev(() => FST.geo.airports.length);
  await ev(() => {}); await page.fill('#mapSearch', 'Данғара'); await page.locator('#mapHits button').first().click(); await page.click('#mapLz'); await page.mouse.click(470, 230); await sleep(500);
  ok(await ev(() => FST.geo.airports.length) === before + 1, 'custom fictional landing zone created'); await page.click('#mapClose');

  /* persistence */
  await page.reload(); await page.waitForSelector('.menu', { timeout: 60000 });
  ok(await ev(() => FST.app.getSave().mansur.name === 'Mansur Sky' && FST.app.getSave().lz.length === 1), 'save survives reload');

  /* a save written by version 2.00 (no account fields) opens in 3.00 with nothing lost */
  const kept = await ev(() => localStorage.getItem('fst-save-v1'));
  await ev(() => localStorage.setItem('fst-save-v1', JSON.stringify({ v: 1, money: 4242, xp: 900, owned: ['dhc6', 'a320'], rented: [], selected: 'a320', airline: 'mansur', rep: 61, mansur: { name: 'Mansur Air', price: 110 }, missions: ['first'], ach: [], history: [], flights: 7, lz: [], friends: ['Old friend'], settings: { lang: 'tj' }, mp: { name: 'Old', room: 'tj', url: '' }, plan: { from: 'DYU', to: 'LBD', mode: 'free' } })));
  await page.reload(); await page.waitForSelector('.menu', { timeout: 60000 });
  ok(await ev(() => { const s = FST.app.getSave(); return s.money === 4242 && s.flights === 7 && s.owned.includes('a320') && s.missions[0] === 'first' && s.mansur.price === 110 && s.plan.to === 'LBD' && s.mp.name === 'Old' && s.mp.token === '' && s.settings.sens === 1; }), 'version 2.00 save is read in full');
  await page.evaluate(k => localStorage.setItem('fst-save-v1', k), kept); await page.reload(); await page.waitForSelector('.menu', { timeout: 60000 });

  /* languages */
  for (const [l, word] of [['ru', 'ЛЕТЕТЬ'], ['en', 'FLY NOW'], ['tj', 'ПАРВОЗ']]) { await page.locator('.menu button', { hasText: '⚙︎' }).click(); await page.locator('#screen select').first().selectOption(l); await page.locator('header button').first().click(); ok((await page.locator('.menu').innerText()).includes(word), 'language ' + l); }

  /* ---------- accounts, with a real server ---------- */
  const field = (p, label) => p.locator('#screen label', { hasText: label }).locator('xpath=following-sibling::input');
  const online = p => p.waitForFunction(() => FST.net.status === 'online', null, { timeout: 15000 });
  const press = (p, text) => p.locator('#screen button', { hasText: text }).first().click();
  const idle = p => p.evaluate(() => document.activeElement && document.activeElement.blur());

  const funds = await ev(() => FST.online.meaningful() && FST.app.getSave().money);
  await click('ПРОФИЛ'); await press(page, 'Идома чун меҳмон'); await online(page); await sleep(800); await shot('20-guest');
  const id1 = await ev(() => FST.net.account.me.id);
  ok(/^FST-\d{8}$/.test(id1) && (await page.locator('#screen').innerText()).includes(id1), 'guest account has a permanent player ID: ' + id1);
  ok(await page.locator('#screen .code').count() === 1, 'a recovery code is shown once');
  ok(await ev(() => FST.net.account.imported === 1) && await ev(() => FST.app.getSave().money) === funds, 'the progress on the phone moved into the account');
  await press(page, 'Навиштам');

  /* money is checked by the server */
  const money0 = await ev(() => FST.app.getSave().money);
  ok(await ev(() => FST.online.econ({ t: 'buy', ac: 'q400' }).ok), 'buy applies at once on the phone'); await sleep(800);
  ok(await ev(async () => (await FST.net.request('wallet')).wallet.owned.includes('q400')), 'and the server has it');
  await ev(() => { FST.app.getSave().money = 999999999; FST.app.persist(); });
  await ev(() => FST.online.econ({ t: 'sell', ac: 'q400' })); await sleep(900);
  ok(await ev(() => FST.app.getSave().money) < money0 && await ev(() => FST.app.getSave().money) > 0, 'money edited on the phone is replaced by the server\'s figure');

  /* Google: link the guest account through the browser page */
  await page.evaluate(() => { window.open = () => null; }); await press(page, 'Пайваст кардани Google'); await page.waitForSelector('#screen .url'); await shot('21-google-step');
  const link = await ev(() => FST.online.linking.link);
  const pin = await (await fetch(URL_ + '/api/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ link, idToken: idToken({ sub: 'g-ui', email: 'pilot@example.com', name: 'Ui Pilot' }) }) })).json();
  await page.locator('#screen input[inputmode=numeric]').fill(pin.pin); await press(page, 'Тасдиқ'); await sleep(900);
  ok(await ev(() => FST.net.account.me.google) && await ev(() => FST.net.account.me.id) === id1, 'Google linked, same player ID');

  /* the account survives a restart of the game */
  await page.reload(); await page.waitForSelector('.menu', { timeout: 60000 }); await online(page);
  ok(await ev(() => FST.net.account.me.id) === id1, 'the game signs back in by itself');

  /* a second phone, same Google account: progress follows */
  const p2 = await open(); await p2.evaluate(() => { window.open = () => null; });
  await press(p2, 'ПРОФИЛ'); await press(p2, 'Ворид шудан бо Google'); await p2.waitForSelector('#screen .url');
  const link2 = await p2.evaluate(() => FST.online.linking.link);
  const pin2 = await (await fetch(URL_ + '/api/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ link: link2, idToken: idToken({ sub: 'g-ui', email: 'pilot@example.com' }) }) })).json();
  await ev(() => FST.online.upload()); await sleep(500);
  await p2.locator('#screen input[inputmode=numeric]').fill(pin2.pin); await press(p2, 'Тасдиқ'); await p2.waitForTimeout(2500); await p2.waitForSelector('.menu, #screen header', { timeout: 60000 });
  await p2.waitForFunction(id => window.FST && FST.net.account && FST.net.account.me.id === id && FST.app.getSave().mansur.name === 'Mansur Sky', id1, { timeout: 30000 }).catch(() => {});
  ok(await p2.evaluate(() => FST.app.getSave().mansur.name === 'Mansur Sky' && FST.app.getSave().flights >= 1), 'second device gets the same account and progress');
  await p2.evaluate(() => FST.online.signOut()); await sleep(500);
  ok(await p2.evaluate(() => FST.net.status === 'offline' && !FST.app.getSave().mp.token), 'sign out');

  /* another player: guest on the second phone, then name and password */
  await p2.evaluate(() => FST.app.show('profile')); await press(p2, 'Идома чун меҳмон'); await online(p2); await sleep(900);
  ok(await p2.evaluate(id => FST.net.account.me.id !== id && FST.app.getSave().flights === 0, id1), 'a different account starts with its own progress');
  await idle(p2); await p2.evaluate(() => FST.app.show('multi')); await p2.waitForSelector('#chatLog');
  await idle(page); await ev(() => FST.app.show('multi')); await page.waitForSelector('#chatLog'); await sleep(500);
  ok(await ev(() => FST.net.players.size >= 1), 'two players see each other');
  await p2.locator('.chat + .row input').fill('Салом!'); await press(p2, 'Фиристодан'); await sleep(500);
  ok(await ev(() => FST.net.chat.some(c => c.text === 'Салом!')), 'chat delivered');
  const name2 = await p2.evaluate(() => FST.net.account.name);
  await idle(page); await page.locator('input[placeholder^="Номи дӯст"]').fill(name2); await press(page, 'Ба дӯстон'); await sleep(500);
  await idle(p2); await p2.evaluate(() => FST.app.show('multi')); await press(p2, 'Қабул'); await sleep(500);
  ok(await ev(() => FST.net.friends.length === 1 && FST.net.friends[0].online), 'friend request accepted');
  await idle(page); await field(page, 'Номи ширкат').fill('Pamir Wings'); await field(page, 'Рамз (2–3 ҳарф)').fill('PW'); await press(page, 'Сохтан'); await sleep(600);
  const code = await ev(() => FST.net.company && FST.net.company.invite); ok(!!code, 'shared airline created from the screen');
  await idle(p2); await field(p2, 'Рамзи даъват').fill(code); await press(p2, 'Ҳамроҳ шудан'); await sleep(500);
  await idle(page); await press(page, 'Илова кардани хатсайр'); await sleep(500);
  ok(await ev(() => FST.net.company.members.length === 2 && FST.net.company.routes.length === 1), 'partner joined and a route is shared');
  await p2.evaluate(() => { const g = FST.geo.airports; FST.app.launch({ from: g[0], to: g[2], ac: 'dhc6', airborne: true, pax: 0, payload: 0 }); }); await sleep(1200);
  ok(await ev(() => [...FST.net.players.values()].some(x => x.lat > 30)), 'live aircraft position received');
  await shot('22-multiplayer');

  /* a completed flight reaches the shared airline */
  await p2.evaluate(() => { const s = FST.flight.s; s.time = 3000; s.distance = 200000; s.bounces = 0; FST.flight.info.landed = { fpm: 150, runway: true, fromThreshold: 420, offset: 1, crab: 0.5, xwind: 2, g: 1.2, bank: 0, ias: 60, vref: 60 }; FST.app.landed(FST.geo.airports[2]); }); await sleep(900);
  ok(await ev(() => FST.net.company.flights === 1 && FST.net.company.km === 200), 'landing is counted for the shared airline');

  /* cloud save and other players */
  await idle(page); await ev(() => FST.app.show('profile')); await press(page, 'Ҳозир захира кардан'); await sleep(600);
  ok(await ev(async () => (await FST.net.request('save_get')).data.mansur.name === 'Mansur Sky'), 'save uploaded to the server');
  await idle(page); await page.locator('input[placeholder="Ном ё FST-…"]').fill(name2); await press(page, 'Ёфтан'); await sleep(500);
  ok((await page.locator('#screen').innerText()).includes(name2), 'another player\'s profile can be viewed');
  await shot('23-account');
  await ev(async () => { await FST.online.feedback('санҷиши фикр'); });
  ok(true, 'feedback is accepted');

  /* ---------- the whole-world data (made-up block built by the real builder) ---------- */
  {
    const work = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fstw-'));
    const built = require('child_process').spawnSync('python3', [path.join(__dirname, 'world_fixture.py'), work], { encoding: 'utf8' });
    ok(built.status === 0, 'world fixture builds' + (built.status ? ': ' + built.stderr.slice(-300) : ''));
    const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true });
    const w = await ctx.newPage(); w.on('pageerror', e => errors.push(e.message));
    await w.route('**/cdn.jsdelivr.net/**', r => r.fulfill({ path: path.join(__dirname, 'babylon-stub.js'), contentType: 'text/javascript' }));
    await w.route('**/s3.amazonaws.com/**', r => r.abort());
    await w.route('**/data/global/**', r => r.fulfill({ path: path.join(work, 'out', r.request().url().split('/data/global/')[1]) }));
    await w.goto(URL_); await w.waitForSelector('.menu', { timeout: 60000 });
    ok(await w.evaluate(() => FST.earth.loaded && FST.earth.airports.length > 2), 'world data loads with the game');
    await w.evaluate(() => FST.app.launch({ from: FST.geo.airports.find(a => a.id === 'DYU'), to: FST.earth.airport('EGLL'), ac: 'a320', airborne: true, pax: 0, payload: 0 })); await sleep(2500);
    ok(await w.evaluate(() => FST.flight.active && FST.flight.s.alt > 1000 && FST.geo.airports.some(a => a.global)), 'flight towards an airport of the world database');
    await w.evaluate(() => { const s = FST.flight.s; s.lat = 37.5; s.lon = 63.2; s.alt = 4000; }); await sleep(2500);
    ok(await w.evaluate(() => { const s = FST.flight.s; return !s.crashed && FST.geo.height(37.5, 63.2) >= 0; }), 'flying outside Tajikistan');
    await w.screenshot({ path: path.join(shots, '30-world.png') });
    await w.click('[data-act=pause]'); await w.locator('#screen button', { hasText: 'Ба меню' }).click();
    await w.locator('#screen button:not(.dailyLine)', { hasText: 'ПАРВОЗ' }).first().click(); await w.locator('.pickRow button').first().click();
    await w.fill('#pickSearch', 'london'); await sleep(300);
    await w.locator('.pickCard', { hasText: 'LHR' }).locator('button').first().click(); await sleep(300);
    ok(await w.evaluate(() => FST.app.getSave().plan.from === 'EGLL') && /km/.test(await w.locator('#screen .card').innerText()), 'any airport can be searched and chosen as departure');
    await w.locator('#screen button', { hasText: 'Глобус' }).click(); await sleep(800);
    ok(await w.evaluate(() => !document.querySelector('#globeWrap').classList.contains('hidden')), 'the globe opens with the route');
    await w.fill('#globeSearch', 'dush'); await w.locator('#globeHits button').first().click(); await sleep(500);
    ok(await w.locator('#globeCard button').count() === 2, 'globe search shows the place with departure/destination buttons');
    await w.screenshot({ path: path.join(shots, '32-globe.png') });
    await w.click('#globeZin'); await w.click('#globeClose');
    /* 5.00: missions by category, a long one leg by leg, the flight school, discovery */
    await w.evaluate(() => { document.querySelector('#globeWrap').classList.add('hidden'); });
    await w.goto(URL_); await w.waitForSelector('.menu', { timeout: 60000 });
    await w.locator('.menu button', { hasText: 'МИССИЯҲО' }).click();
    await w.locator('.chips button', { hasText: 'Байналмилалӣ' }).click();
    ok(await w.locator('.card.mission').count() >= 12, 'missions are listed by category');
    await w.locator('.chips button', { hasText: 'АФСОНАВӢ' }).click();
    ok(await w.locator('.card.mission').count() === 1 && /Аз сатҳи 10/.test(await w.locator('.card.mission').innerText()), 'a legendary mission is locked until the rank');
    await w.screenshot({ path: path.join(shots, '33-missions.png') });
    await w.evaluate(() => { FST.app.getSave().xp = 40000; FST.app.flyMission('w_n01'); }); await sleep(2000);
    ok(await w.evaluate(() => FST.flight.active && FST.flight.cfg.mission.id === 'w_n01' && FST.flight.cfg.hour === 21), 'a night mission starts at night');
    await w.evaluate(() => { FST.flight.stop(); FST.app.flyMission('w_x02'); }); await sleep(2500);
    ok(await w.evaluate(() => FST.flight.active && !FST.flight.s.onGround && FST.flight.s.gearDown && FST.flight.s.flaps === 3), 'a landing challenge starts on the final approach');
    await w.screenshot({ path: path.join(shots, '34-approach.png') });
    await w.goto(URL_); await w.waitForSelector('.menu', { timeout: 60000 });
    await w.locator('.menu button', { hasText: 'Мактаби парвоз' }).click();
    ok(await w.locator('.card.mission').count() === 11, 'the flight school has eleven lessons');
    await w.locator('.card.mission button').first().click(); await sleep(2000);
    ok(await w.evaluate(() => /1\/6/.test(document.querySelector('#school').textContent)), 'a lesson shows its first step');
    await w.evaluate(() => { FST.flight.s.phi = -0.6; }); await sleep(3500);
    ok(await w.evaluate(() => /2\/6/.test(document.querySelector('#school').textContent)), 'banking left ticks the step');
    await w.screenshot({ path: path.join(shots, '35-school.png') });
    await w.evaluate(() => { FST.flight.stop(); }); await w.goto(URL_); await w.waitForSelector('.menu', { timeout: 60000 });
    /* photo mode, ATC and traffic */
    await w.evaluate(() => { const d = FST.geo.airports.find(a => a.id === 'DYU'); FST.app.getSave().settings.traffic = 'high'; FST.app.launch({ from: d, to: d, ac: 'dhc6', airborne: true, pax: 0, payload: 0 }); }); await sleep(2500);
    await w.click('[data-act=atc]'); ok(/TWR/.test(await w.locator('#atcLog').innerText()), 'ATC shows the airport frequencies');
    await w.locator('#atcBtns button', { hasText: 'Altitude' }).click(); await sleep(1500);
    ok(/maintain \d+ feet/.test(await w.locator('#atcLog').innerText()), 'ATC gives an altitude instruction, in English by default');
    await w.click('[data-act=atc]');
    await w.waitForFunction(() => FST.flight.traffic().length > 0, null, { timeout: 40000 }).catch(() => {});
    ok(await w.evaluate(() => FST.flight.traffic().length > 0), 'other aircraft are flying nearby');
    await w.click('[data-act=pause]'); await w.locator('#screen button', { hasText: 'аксгирӣ' }).click(); await sleep(800);
    ok(await w.evaluate(() => FST.photo.active && FST.flight.paused && document.querySelector('#hud').classList.contains('hidden')), 'photo mode hides the instruments');
    await w.selectOption('#phCam', 'wing'); await w.selectOption('#phWx', 'rain'); await w.click('#phShoot'); await sleep(800);
    ok(await w.evaluate(() => (document.querySelector('#phImg').getAttribute('src') || '').startsWith('data:image/jpeg')), 'a picture is taken'); // 3D is a stub here, so only the file type can be checked
    await w.screenshot({ path: path.join(shots, '37-photo.png') });
    await w.click('#phBack'); await w.click('#phClose'); await sleep(300);
    ok(await w.evaluate(() => !FST.photo.active && FST.flight.cam === 'chase'), 'leaving photo mode restores the flight');
    await w.goto(URL_); await w.waitForSelector('.menu', { timeout: 60000 });
    await w.locator('.menu button', { hasText: 'Кашфи ҷаҳон' }).click();
    ok(/Эверест/.test(await w.locator('#screen').innerText()), 'the discovery screen lists the places to find');
    await w.screenshot({ path: path.join(shots, '36-discovery.png') });
    await ctx.close();
  }

  srv.kill(); await sleep(800);
  ok(await p2.evaluate(() => FST.net.status === 'offline'), 'server stopped → OFFLINE shown'); jwks.close();

  ok(errors.length === 0, 'no JavaScript errors ' + [...new Set(errors)].slice(0, 6).join(' | '));
  await browser.close(); srv.kill();
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
