/* node tests/server.test.js — starts the real server and connects the real client code with Node's WebSocket. */
'use strict';
const path = require('path'), fs = require('fs'), os = require('os'), { spawn } = require('child_process');
const PORT = 8131, URL_ = 'ws://localhost:' + PORT, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fstdb-'));
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const start = () => new Promise(res => { const p = spawn('node', [path.join(__dirname, '../server/server.js')], { env: { ...process.env, PORT, DATA_DIR: dir } }); p.stdout.once('data', () => res(p)); p.stderr.on('data', d => process.stderr.write(d)); });
/* every player gets their own copy of the client module */
const client = () => { const file = require.resolve('../web/js/net.js'); delete require.cache[file]; globalThis.FST = {}; return require(file); };
const rejects = async (promise, code) => { try { await promise; return false; } catch (e) { return e.message === code; } };

(async () => {
  let server = await start();
  const a = client(), b = client(), bad = client(), guest = client();
  const acc = await a.connect(URL_, { mode: 'register', name: 'Pilot_A', password: 'correct horse 1', room: 'r1', airline: 'Somon Air' });
  ok(acc.token && a.status === 'online', 'register');
  await b.connect(URL_, { mode: 'register', name: 'Pilot_B', password: 'another pass 2', room: 'r1', airline: 'Mansur Air' });
  ok(await rejects(bad.connect(URL_, { mode: 'register', name: 'pilot_a', password: 'whatever123' }), 'nameTaken'), 'names are unique');
  ok(await rejects(bad.connect(URL_, { mode: 'login', name: 'Pilot_A', password: 'wrong password' }), 'wrongPassword'), 'wrong password refused');
  ok(await rejects(bad.connect(URL_, { mode: 'register', name: 'Shorty', password: '123' }), 'weakPassword'), 'short password refused');
  ok(await rejects(bad.connect(URL_, { mode: 'resume', name: 'Pilot_A', token: 'forged' }), 'badToken'), 'forged token refused');
  const stored = () => fs.readFileSync(path.join(dir, 'db.json'), 'utf8');
  await sleep(800);
  ok(!stored().includes('correct horse') && !stored().includes(acc.token), 'neither passwords nor tokens are stored in clear');

  await sleep(100);
  ok([...a.players.values()].some(p => p.name === 'Pilot_B') && [...b.players.values()].some(p => p.name === 'Pilot_A'), 'players see each other');
  const s = { lat: 38.54, lon: 68.82, alt: 800, psi: 1.5, theta: 0, phi: 0, gearPos: 1, gs: 80 };
  a.sendState(s, 'a320'); await sleep(250);
  let seen = [...b.players.values()].find(p => p.name === 'Pilot_A');
  ok(seen && seen.lat === 38.54 && seen.ac === 'a320' && seen.alt === 800, 'position, type and altitude are synchronised');
  a.sendState(Object.assign({}, s, { lat: 40.28 }), 'a320'); await sleep(250);
  seen = [...b.players.values()].find(p => p.name === 'Pilot_A');
  ok(seen.lat === 38.54, 'a teleport is rejected');
  a.spawn(); await sleep(120); a.sendState(Object.assign({}, s, { lat: 40.28 }), 'a320'); await sleep(250);
  ok([...b.players.values()].find(p => p.name === 'Pilot_A').lat === 40.28, 'a new flight may start elsewhere');
  a.sendState(Object.assign({}, s, { lat: 40.28, gs: 5000 }), 'a320'); await sleep(200);
  ok([...b.players.values()].find(p => p.name === 'Pilot_A').gs === 80, 'impossible speed is rejected');
  a.say('Салом <b>'); await sleep(200);
  ok(b.chat.length === 1 && b.chat[0].text === 'Салом b' && b.chat[0].name === 'Pilot_A', 'chat in the room, markup stripped');

  await a.request('friend_add', { name: 'pilot_b' }); await sleep(100);
  ok(b.requests.includes('Pilot_A'), 'friend request arrives');
  await b.request('friend_add', { name: 'Pilot_A' }); await sleep(100);
  ok(a.friends.length === 1 && a.friends[0].online && b.friends[0].name === 'Pilot_A', 'friends, with online status');

  const co = (await a.request('company_create', { name: 'Pamir Wings', code: 'PW' })).company;
  ok(co.invite && co.members.length === 1, 'shared airline created');
  await b.request('company_join', { invite: co.invite }); await sleep(100);
  ok(a.company.members.length === 2, 'partner joins with the invite code');
  await b.request('company_route', { from: 'DYU', to: 'KHG' }); await sleep(100);
  ok(a.company.routes.length === 1 && a.company.routes[0].by === 'Pilot_B', 'routes are shared');
  await b.request('flight', { from: 'DYU', to: 'KHG', minutes: 55, km: 270 }); await sleep(100);
  ok(a.company.flights === 1 && a.company.km === 270 && a.company.log[0].by === 'Pilot_B', 'flights count for the shared airline');
  ok(await rejects(b.request('flight', { from: 'DYU', to: 'KHG', minutes: 1, km: 5000 }), 'badFlight'), 'implausible flight refused');

  await a.request('save_put', { data: { money: 777, big: 'x'.repeat(100000) } });
  const got = await a.request('save_get');
  ok(got.data.money === 777 && got.data.big.length === 100000 && got.at > 0, 'cloud save round trip (large message)');
  ok((await b.request('save_get')).data === null, 'a save belongs to its owner only');

  await guest.connect(URL_, { mode: 'guest', name: 'Old', room: 'r1' }); await sleep(200);
  ok([...a.players.values()].some(p => /guest/.test(p.name)) && await rejects(guest.request('save_get'), 'signIn'), 'version 2 games can still fly as guests, without account features');

  a.disconnect(); await sleep(200);
  ok(![...b.players.values()].some(p => p.name === 'Pilot_A') && !b.friends[0].online && a.status === 'offline', 'leaving is seen; client says offline');
  b.disconnect(); guest.disconnect();
  server.kill('SIGTERM'); await sleep(400);
  server = await start();
  const again = client();
  const resumed = await again.connect(URL_, { mode: 'resume', name: 'Pilot_A', token: acc.token, room: 'r1' });
  await sleep(200);
  ok(resumed.profile.name === 'Pilot_A' && again.company && again.company.flights === 1 && (await again.request('save_get')).data.money === 777, 'data survives a server restart');
  again.disconnect(); server.kill('SIGTERM');
  ok(await rejects(client().connect('ws://localhost:1', { mode: 'guest' }), 'unreachable'), 'unreachable server is reported');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})();
