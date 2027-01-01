/* node tests/server.test.js — starts the real server and connects the real client code with Node's WebSocket.
   Google is replaced by a local key server, so tokens can be signed here; everything else is the real thing. */
'use strict';
process.env.FST_WORLD_AIRPORTS = '0'; // tests do not download anything
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http'), crypto = require('crypto'), { spawn } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const PORT = 8131, KEYS = 8132, URL_ = 'ws://localhost:' + PORT, WEB = 'http://localhost:' + PORT, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fstdb-'));
let failed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const env = { ...process.env, PORT, DATA_DIR: dir, GOOGLE_CLIENT_IDS: 'web-client', GOOGLE_JWKS_URL: 'http://localhost:' + KEYS, SIGNIN_LIMIT: '1000' };
const start = () => new Promise(res => { const p = spawn('node', [path.join(__dirname, '../server/server.js')], { env }); p.stdout.on('data', d => /Flight Simulator/.test(d) && res(p)); p.stderr.on('data', d => { if (!/ExperimentalWarning|trace-warnings/.test(d)) process.stderr.write(d); }); });
/* every player gets their own copy of the client module */
const client = () => { const file = require.resolve('../web/js/net.js'); delete require.cache[file]; globalThis.FST = {}; return require(file); };
const rejects = async (promise, code) => { try { await promise; return false; } catch (e) { if (e.message !== code) console.log('  (got ' + e.message + ')'); return e.message === code; } };

/* a stand-in for Google's signing keys */
const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }), other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(claims, key = pair.privateKey) {
  const now = Math.floor(Date.now() / 1000), head = b64({ alg: 'RS256', kid: 'k1' }), body = b64(Object.assign({ iss: 'https://accounts.google.com', aud: 'web-client', iat: now, exp: now + 3600, email_verified: true }, claims));
  return head + '.' + body + '.' + crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), key).toString('base64url');
}
const keys = http.createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ keys: [Object.assign(pair.publicKey.export({ format: 'jwk' }), { kid: 'k1' })] })); });
const api = async (url, opts = {}) => {
  const r = await fetch(WEB + url, { method: opts.body ? 'POST' : 'GET', headers: Object.assign(opts.body ? { 'Content-Type': 'application/json' } : {}, opts.token ? { Authorization: 'Bearer ' + opts.token } : {}), body: opts.body ? JSON.stringify(opts.body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null), headers: r.headers };
};
const sql = q => { const d = new DatabaseSync(path.join(dir, 'fst.sqlite')); const r = /^select/i.test(q) ? d.prepare(q).all() : d.exec(q); d.close(); return r; };

(async () => {
  await new Promise(r => keys.listen(KEYS, r));
  let server = await start();
  const a = client(), b = client(), bad = client();

  console.log('— passwords, live play, friends, shared airline —');
  const acc = await a.connect(URL_, { mode: 'register', name: 'Pilot_A', password: 'correct horse 1', room: 'r1', airline: 'Somon Air' });
  ok(acc.token && a.status === 'online' && /^FST-\d{8}$/.test(acc.me.id), 'register gives a permanent player ID ' + acc.me.id);
  await b.connect(URL_, { mode: 'register', name: 'Pilot_B', password: 'another pass 2', room: 'r1', airline: 'Mansur Air' });
  ok(await rejects(bad.connect(URL_, { mode: 'register', name: 'pilot_a', password: 'whatever123' }), 'nameTaken'), 'names are unique');
  ok(await rejects(bad.connect(URL_, { mode: 'login', name: 'Pilot_A', password: 'wrong password' }), 'wrongPassword'), 'wrong password refused');
  ok(await rejects(bad.connect(URL_, { mode: 'register', name: 'Shorty', password: '123' }), 'weakPassword'), 'short password refused');
  ok(await rejects(bad.connect(URL_, { mode: 'resume', token: 'forged' }), 'badToken'), 'forged token refused');
  await sleep(100);
  const dump = () => ['fst.sqlite', 'fst.sqlite-wal'].map(f => { try { return fs.readFileSync(path.join(dir, f)).toString('latin1'); } catch (e) { return ''; } }).join('');
  ok(!dump().includes('correct horse') && !dump().includes(acc.token), 'neither passwords nor session tokens are stored in clear');
  ok([...a.players.values()].some(p => p.name === 'Pilot_B') && [...b.players.values()].some(p => p.name === 'Pilot_A'), 'players see each other');
  const s = { lat: 38.54, lon: 68.82, alt: 800, psi: 1.5, theta: 0, phi: 0, gearPos: 1, gs: 80 };
  a.sendState(s, 'a320'); await sleep(250);
  let seen = [...b.players.values()].find(p => p.name === 'Pilot_A');
  ok(seen && seen.lat === 38.54 && seen.ac === 'a320' && seen.alt === 800, 'position, type and altitude are synchronised');
  a.sendState(Object.assign({}, s, { lat: 40.28 }), 'a320'); await sleep(250);
  ok([...b.players.values()].find(p => p.name === 'Pilot_A').lat === 38.54, 'a teleport is rejected');
  a.spawn(); await sleep(120); a.sendState(Object.assign({}, s, { lat: 40.28 }), 'a320'); await sleep(250);
  ok([...b.players.values()].find(p => p.name === 'Pilot_A').lat === 40.28, 'a new flight may start elsewhere');
  a.say('Салом <b>'); await sleep(200);
  ok(b.chat.length === 1 && b.chat[0].text === 'Салом b' && b.chat[0].name === 'Pilot_A', 'chat in the room, markup stripped');
  await a.request('friend_add', { name: 'pilot_b' }); await sleep(100);
  ok(b.requests.includes('Pilot_A'), 'friend request arrives');
  await b.request('friend_add', { name: 'Pilot_A' }); await sleep(100);
  ok(a.friends.length === 1 && a.friends[0].online && b.friends[0].name === 'Pilot_A', 'friends, with online status');
  await a.request('invite', { name: 'Pilot_B' }); await sleep(100);
  ok(b.invite && b.invite.from === 'Pilot_A' && b.invite.room === 'r1', 'flight invitation reaches a friend');
  const co = (await a.request('company_create', { name: 'Pamir Wings', code: 'PW' })).company;
  ok(co.invite && co.members.length === 1, 'shared airline created');
  await b.request('company_join', { invite: co.invite }); await sleep(100);
  ok(a.company.members.length === 2, 'partner joins with the invite code');
  await b.request('company_route', { from: 'DYU', to: 'KHG' }); await sleep(100);
  ok(a.company.routes.length === 1 && a.company.routes[0].by === 'Pilot_B', 'routes are shared');
  await b.request('flight', { from: 'DYU', to: 'KHG', minutes: 55, km: 270 }); await sleep(100);
  ok(a.company.flights === 1 && a.company.km === 270 && a.company.log[0].by === 'Pilot_B', 'flights count for the shared airline');
  ok(await rejects(b.request('flight', { from: 'DYU', to: 'KHG', minutes: 1, km: 5000 }), 'badFlight'), 'implausible flight refused');
  await b.request('block', { name: 'Pilot_A' }); await sleep(100);
  a.say('are you there'); await sleep(800);
  ok(!b.chat.some(c => c.text === 'are you there') && b.friends.length === 0 && b.blocked[0] === 'Pilot_A' && await rejects(b.request('friend_add', { name: 'Pilot_A' }), 'blocked'), 'a blocked player is muted and cannot be befriended by mistake');
  await b.request('unblock', { name: 'Pilot_A' }); await b.request('report_player', { name: 'Pilot_A', text: 'rude in chat' });

  console.log('— guests, recovery, Google —');
  const g = client();
  const guest = await g.connect(URL_, { mode: 'guest', room: 'r1', platform: 'android' });
  ok(guest.me.id > acc.me.id && /^Pilot-\d+$/.test(guest.name) && guest.recovery.length === 19 && !guest.me.google, `guest account ${guest.me.id} with a recovery code`);
  const g2 = client();
  const back = await g2.connect(URL_, { mode: 'recover', code: guest.recovery.toLowerCase(), room: 'r1' });
  ok(back.me.id === guest.me.id, 'the recovery code restores the same player ID after a reinstall'); g2.disconnect();
  ok(await rejects(client().connect(URL_, { mode: 'recover', code: 'AAAA-BBBB-CCCC-DDDD' }), 'badCode'), 'a wrong recovery code is refused');
  for (const [claims, key, what] of [[{ sub: '1', aud: 'someone-else' }, undefined, 'another app\'s token'], [{ sub: '1', exp: 1000 }, undefined, 'an expired token'], [{ sub: '1' }, other.privateKey, 'a forged signature'], [{ sub: '1', iss: 'https://evil.example' }, undefined, 'another issuer']])
    ok(await rejects(client().connect(URL_, { mode: 'google', idToken: token(claims, key) }), 'badGoogleToken'), 'Google sign-in refuses ' + what);
  ok(await rejects(client().connect(URL_, { mode: 'google', idToken: b64({ alg: 'none' }) + '.' + b64({ sub: '1' }) + '.' }), 'badGoogleToken'), 'Google sign-in refuses an unsigned token');
  const linked = await g.google(token({ sub: 'sub-guest', email: 'someone@example.com', name: 'Someone' }));
  ok(linked.me.id === guest.me.id && linked.me.google && linked.me.role === 'player', 'a guest links Google and keeps the same player ID');
  const unverified = client();
  ok((await unverified.connect(URL_, { mode: 'google', idToken: token({ sub: 'sub-fake-owner', email: 'mansurwakh@gmail.com', email_verified: false }) })).me.role === 'player', 'an unverified address never becomes administrator');
  unverified.disconnect();

  /* sign-in through the browser page with a confirmation number */
  const h = client();
  const l = await h.connect(URL_, { mode: 'link_start', room: 'r1' });
  ok(l.link && l.path === '/link/?c=' + l.link && h.account === null, 'the game gets a sign-in link');
  ok((await api(l.path)).status === 200, 'the sign-in page is served');
  ok(await rejects(h.linkFinish(l.link, l.key, '000000'), 'linkPending'), 'nothing happens before the person signs in');
  const pin = (await api('/api/link', { body: { link: l.link, idToken: token({ sub: 'sub-web', email: 'web@example.com', name: 'Web Pilot' }) } })).data.pin;
  ok(/^\d{6}$/.test(pin) && (await api('/api/link', { body: { link: l.link, idToken: token({ sub: 'sub-web2' }) } })).status === 400, 'the page shows a number; the link works once');
  ok(await rejects(h.linkFinish(l.link, l.key, pin === '123456' ? '654321' : '123456'), 'wrongPin'), 'a wrong number is refused');
  const viaWeb = await h.linkFinish(l.link, l.key, pin);
  ok(viaWeb.me.google && viaWeb.name === 'Web Pilot' && h.status === 'online', 'the right number signs the game in');
  h.disconnect();
  const thief = client(); await thief.connect(URL_, { mode: 'link_start' });
  ok(await rejects(thief.linkFinish(l.link, l.key, pin), 'linkExpired'), 'a used link cannot be used again');
  thief.disconnect();

  /* the phone drops the connection while the browser is in front */
  const phoneAway = client(); const l2 = await phoneAway.connect(URL_, { mode: 'link_start' }); phoneAway.disconnect();
  const pin2 = (await api('/api/link', { body: { link: l2.link, idToken: token({ sub: 'sub-web', email: 'web@example.com' }) } })).data.pin;
  ok(await rejects(client().connect(URL_, { mode: 'link_finish', link: l2.link, key: 'not-the-key', pin: pin2 }), 'linkExpired'), 'without the key the game kept, the link is useless');
  const phoneClient = client(); const linkDone = await phoneClient.connect(URL_, { mode: 'link_finish', link: l2.link, key: l2.key, pin: pin2, room: 'r1' });
  ok(linkDone.me.id === viaWeb.me.id && phoneClient.status === 'online', 'sign-in finishes on a new connection');
  phoneClient.disconnect();

  /* two sets of progress */
  const d = client(); const second = await d.connect(URL_, { mode: 'guest', room: 'r1' });
  const clash = await d.google(token({ sub: 'sub-guest', email: 'someone@example.com' }));
  ok(clash.conflict && clash.conflict.mine.id === second.me.id && clash.conflict.theirs.id === guest.me.id, 'a conflict is shown, nothing is changed by itself');
  const chosen = await d.google(token({ sub: 'sub-guest', email: 'someone@example.com' }), 'device');
  ok(chosen.me.id === second.me.id && chosen.me.google && chosen.otherAccount.id === guest.me.id && chosen.otherAccount.recovery, 'keeping this device\'s progress: the other account survives with its own recovery code');
  const old = client(); ok((await old.connect(URL_, { mode: 'recover', code: chosen.otherAccount.recovery })).me.id === guest.me.id, 'and can be recovered'); old.disconnect(); d.disconnect(); g.disconnect();

  console.log('— server-checked money —');
  ok((await a.request('wallet')).wallet === null, 'no wallet before the game starts one');
  const imported = await a.request('econ_import', { state: { money: 5e12, owned: ['dhc6', 'ufo'], xp: 300, mansur: { pilots: 2, crew: 3, price: 500 } } });
  ok(imported.wallet.money === 2e9 && imported.wallet.owned.join() === 'dhc6' && imported.wallet.mansur.price === 180 && imported.imported === 1, 'existing progress is imported once, clamped and marked');
  ok((await a.request('econ_import', { state: { money: 0 } })).wallet.money === 2e9, 'a second import changes nothing');
  await b.request('econ_import', {});
  let r = await b.request('econ', { txs: [{ uid: 't1', t: 'buy', ac: 'a388' }] });
  ok(r.rejected[0].error === 'noMoney' && r.wallet.money === 12e6 && !r.wallet.owned.includes('a388'), 'buying without money is refused by the server');
  r = await b.request('econ', { txs: [{ uid: 't2', t: 'flight', from: 'DYU', to: 'KQT', at: 'KQT', runway: true, ac: 'dhc6', minutes: 25, km: 85, fpm: 150, score: 90, biz: true, pax: 500, fuel: 200 }] });
  const earned = r.wallet.money - 12e6;
  const eco = r.results[0].info.eco;
  ok(!r.rejected.length && Math.abs(eco.profit - earned) < 1e-6 && eco.revenue === 19 * (30 + 85 * 0.11), `the server computes a flight's money itself (ticket income $${Math.round(eco.revenue)}: 500 claimed passengers are limited to 19 seats)`);
  r = await b.request('econ', { txs: [{ uid: 't2', t: 'flight', from: 'DYU', to: 'KQT', at: 'KQT', runway: true, ac: 'dhc6', minutes: 25, km: 85, fpm: 150, score: 90, biz: true, pax: 19, fuel: 200 }] });
  ok(r.wallet.money - 12e6 === earned && r.wallet.flights === 1, 'sending the same transaction again changes nothing');
  r = await b.request('econ', { txs: [{ uid: 't3', t: 'flight', from: 'DYU', to: 'KQT', at: 'KQT', runway: true, ac: 'dhc6', minutes: 1, km: 9000 }, { uid: 't4', t: 'flight', from: 'XXX', to: 'KQT', ac: 'dhc6', minutes: 10, km: 10 }, { uid: 't5', t: 'cheat', money: 1e9 }] });
  ok(r.rejected.map(x => x.error).join() === 'badFlight,badRequest,badRequest' && r.wallet.flights === 1, 'impossible flights and unknown transactions are refused');
  r = await b.request('econ', { txs: [{ uid: 't6', t: 'flight', from: 'DYU', to: 'DYU', at: 'DYU', runway: true, ac: 'dhc6', minutes: 12, km: 20, score: 80, mission: 'first', climb: 700 }] });
  ok(r.results[0].info.reward === 60000 && r.wallet.missions.includes('first'), 'a mission reward is paid once');
  await sleep(100);
  ok(a.company.flights === 3, 'wallet flights count for the shared airline too');

  console.log('— cloud save —');
  let put = await a.request('save_put', { data: { money: 777, big: 'x'.repeat(100000) }, base: 0 });
  ok(put.version === 1, 'first cloud save');
  put = await a.request('save_put', { data: { money: 778 }, base: 1 }); const stale = await a.request('save_put', { data: { money: 1 }, base: 1 });
  ok(put.version === 2 && stale.conflict && stale.version === 2, 'a stale device cannot silently overwrite a newer save');
  ok((await a.request('save_get')).data.money === 778 && (await a.request('save_get', { previous: true })).data.money === 777, 'the previous save is kept');
  ok((await b.request('save_get')).data === null, 'a save belongs to its owner only');

  console.log('— profiles —');
  await a.request('set_profile', { country: 'tj', avatar: 'preset:eagle' });
  const prof = (await b.request('profile', { id: acc.me.id })).profile;
  ok(prof.name === 'Pilot_A' && prof.country === 'TJ' && prof.avatar === 'preset:eagle' && prof.online && !('email' in prof) && !('money' in prof), 'public profile: no email, no money');
  ok(await rejects(a.request('set_profile', { avatar: 'https://evil.example/x.png' }), 'badImage') && await rejects(a.request('set_profile', { name: 'pilot_b' }), 'nameTaken'), 'bad picture and taken name refused');
  await a.request('set_profile', { name: 'Pilot_Alpha' });
  ok((await b.request('profile', { id: acc.me.id })).profile.name === 'Pilot_Alpha', 'username changes, player ID stays');

  console.log('— administration —');
  ok((await api('/api/admin/stats')).status === 401 && (await api('/api/admin/stats', { token: acc.token })).status === 401, 'no dashboard without an admin session (a game token is not one)');
  ok((await api('/api/admin/login', { body: { idToken: token({ sub: 'sub-web', email: 'web@example.com' }) } })).data.error === 'notAdmin', 'a normal player cannot sign in to the dashboard');
  ok((await api('/api/admin/login', { body: { idToken: token({ sub: 'sub-owner', email: 'mansurwakh@gmail.com' }, other.privateKey) } })).data.error === 'badGoogleToken', 'the owner\'s address in a forged token gets nothing');
  const owner = (await api('/api/admin/login', { body: { idToken: token({ sub: 'sub-owner', email: 'mansurwakh@gmail.com', name: 'Owner' }) } })).data;
  ok(owner.token && owner.me.role === 'super', 'the verified owner account is Super Admin');
  let st = (await api('/api/admin/stats', { token: owner.token })).data;
  ok(st.totals.users === sql("SELECT COUNT(*) n FROM accounts WHERE status IN ('active','suspended')")[0].n && st.totals.flights === 3 && st.totals.aircraftOwned === 2 && st.totals.airlines === 1 && st.totals.online === 2 && st.totals.newToday === st.totals.users, `real statistics: ${st.totals.users} users, ${st.totals.online} online, ${st.totals.flights} flights`);
  ok(st.series.flights.at(-1) === 3 && st.popular.routes.length > 0 && st.platforms.some(p => p.name === 'android'), 'charts come from the recorded data');
  const found = (await api('/api/admin/players?q=alpha', { token: owner.token })).data.players;
  ok(found.length === 1 && found[0].id === acc.me.id, 'player search by name');
  const detail = (await api('/api/admin/players/' + acc.me.id, { token: owner.token })).data;
  ok(detail.player.imported === true && detail.reports.length === 1 && !JSON.stringify(detail).match(/pass_|hash|token|salt/), 'player details, with no passwords or tokens');

  /* a second administrator */
  const web = client(); const webAcc = await web.connect(URL_, { mode: 'google', idToken: token({ sub: 'sub-web', email: 'web@example.com' }) });
  ok((await api('/api/admin/admins', { token: owner.token, body: { player: 'web@example.com', role: 'admin', perms: ['players'] } })).data.admin.role === 'admin', 'super admin adds an administrator');
  const helper = (await api('/api/admin/login', { body: { idToken: token({ sub: 'sub-web', email: 'web@example.com' }) } })).data;
  ok((await api('/api/admin/admins', { token: helper.token, body: { player: acc.me.id, role: 'super' } })).status === 403 && (await api('/api/admin/audit', { token: helper.token })).status === 403, 'an administrator cannot grant roles or read the audit log');
  ok((await api('/api/admin/news', { token: helper.token, body: { title: 'x', body: 'y' } })).status === 403, 'an administrator only has the permissions given');
  ok((await api(`/api/admin/players/${owner.me.id}/suspend`, { token: helper.token, body: { reason: 'try to remove the owner' } })).status === 400, 'the owner cannot be suspended');
  sql('UPDATE sessions SET verified_at = 1 WHERE kind = \'admin\'');
  ok((await api(`/api/admin/players/${acc.me.id}/suspend`, { token: helper.token, body: { reason: 'testing' } })).data.error === 'reauth', 'a sensitive action needs a fresh Google confirmation');
  ok((await api('/api/admin/reauth', { token: helper.token, body: { idToken: token({ sub: 'sub-owner' }) } })).status === 400, 'someone else\'s confirmation does not count');
  await api('/api/admin/reauth', { token: helper.token, body: { idToken: token({ sub: 'sub-web' }) } });
  const susp = (await api(`/api/admin/players/${acc.me.id}/suspend`, { token: helper.token, body: { reason: 'testing' } })).data;
  await sleep(200);
  ok(susp.player.status === 'suspended' && a.status === 'offline' && a.kicked === 'suspended', 'suspension disconnects the player at once');
  ok(await rejects(client().connect(URL_, { mode: 'login', name: 'Pilot_Alpha', password: 'correct horse 1' }), 'suspended'), 'and blocks signing in');
  await api(`/api/admin/players/${acc.me.id}/restore`, { token: helper.token, body: {} });
  const again = client(); ok((await again.connect(URL_, { mode: 'login', name: 'Pilot_Alpha', password: 'correct horse 1' })).me.id === acc.me.id, 'restored player signs in again');
  const audit = (await api('/api/admin/audit', { token: owner.token })).data.audit.map(x => x.action);
  ok(['super_admin_verified', 'admin_login', 'set_role', 'suspend', 'restore'].every(x => audit.includes(x)), 'every administrative action is in the audit log');

  console.log('— game management, news, error reports —');
  sql('UPDATE sessions SET verified_at = ' + Date.now() + ' WHERE kind = \'admin\'');
  const catalog = (id, data, published = true, kind = 'aircraft') => api(`/api/admin/catalog/${kind}/${id}`, { token: owner.token, body: { data, published } });
  await catalog('dhc6', { price: 500000 });
  await catalog('dhc6x', { base: 'dhc6', name: 'Twin Otter X', price: 900000 });
  r = await b.request('econ', { txs: [{ uid: 'c1', t: 'buy', ac: 'dhc6x' }] });
  ok(!r.rejected.length && r.wallet.owned.includes('dhc6x'), 'a published aircraft can be bought at its server price');
  ok((await catalog('pad', { name: 'Test', lat: 10, lon: 10, len: 900, hdg: 90 }, true, 'airport')).data.error === 'badData', 'bad airport data refused');
  await catalog('TSTA', { name: 'Test field', lat: 38.7, lon: 69.1, len: 900, hdg: 90 }, true, 'airport');
  ok((await catalog('evil', { name: 'x', files: [{ url: 'http://x/a.js', sha256: 'a'.repeat(64), size: 1, name: 'a' }] }, true, 'pack')).data.why.startsWith('file url'), 'a content pack cannot carry code or plain HTTP');
  await api('/api/admin/news', { token: owner.token, body: { kind: 'maintenance', title: 'Tonight', body: 'Server restart at 23:00' } });
  const pub = await api('/api/catalog');
  ok(pub.data.aircraft.length === 2 && pub.data.airport[0].id === 'TSTA' && pub.data.news[0].title === 'Tonight' && pub.headers.get('access-control-allow-origin') === '*', 'games read the published catalogue and news');
  for (let i = 0; i < 2; i++) await api('/api/report', { body: { kind: 'error', category: 'crash', message: 'TypeError at line ' + i, version: '4.00', platform: 'ios' } });
  await api('/api/report', { body: { kind: 'feedback', text: 'great game', version: '4.00', platform: 'ios' } });
  const errs = (await api('/api/admin/errors', { token: owner.token })).data.errors;
  ok(errs.length === 1 && errs[0].count === 2 && errs[0].severity === 'high' && errs[0].platform === 'ios', 'crash reports are grouped and counted');
  ok((await api('/api/admin/reports', { token: owner.token })).data.reports.some(x => x.kind === 'feedback'), 'player feedback reaches the dashboard');
  ok((await api('/admin/')).status === 200 && (await api('/admin/')).headers.get('x-frame-options') === 'DENY' && (await api('/admin/..%2Fauth.js')).status === 404 && (await api('/server/data/fst.sqlite')).status === 404, 'dashboard page served with protection headers; server files are not');

  console.log('— restart, deletion, old data —');
  b.disconnect(); again.disconnect(); web.disconnect();
  server.kill('SIGTERM'); await sleep(500);
  server = await start();
  const resumed = client();
  const res = await resumed.connect(URL_, { mode: 'resume', token: acc.token, room: 'r1' }).catch(() => null);
  ok(res === null, 'a suspension ended the old sessions');
  const bb = client(); await bb.connect(URL_, { mode: 'login', name: 'Pilot_B', password: 'another pass 2', room: 'r1' });
  ok(bb.account.wallet.owned.includes('dhc6x') && bb.account.me.flights >= 2, 'data survives a server restart');
  ok(await rejects(bb.request('delete_account', { confirm: 'wrong' }), 'confirmName'), 'deletion needs the name typed');
  await bb.request('delete_account', { confirm: 'Pilot_B' });
  ok(await rejects(client().connect(URL_, { mode: 'login', name: 'Pilot_B', password: 'another pass 2' }), 'wrongPassword') && sql("SELECT COUNT(*) n FROM accounts WHERE username = 'Pilot_B' OR username_key = 'pilot_b'")[0].n === 0 && sql('SELECT COUNT(*) n FROM flights')[0].n >= 3, 'the account is erased; anonymous flight counts remain');
  bb.disconnect(); server.kill('SIGTERM'); await sleep(300);

  /* a database from the version 3 server */
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  const salt = 'abcd', hash = crypto.scryptSync('old password 1', salt, 32).toString('hex');
  fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify({ users: { veteran: { name: 'Veteran', salt, hash, joined: 1000, save: { data: { money: 42 }, at: 2000 } } }, companies: {} }));
  server = await start();
  const vet = client();
  const v = await vet.connect(URL_, { mode: 'login', name: 'Veteran', password: 'old password 1' }).catch(e => e.message);
  ok(v.me && v.me.joined === 1000 && (await vet.request('save_get')).data.money === 42, 'version 3 server accounts and saves are carried over');
  vet.disconnect(); server.kill('SIGTERM');

  ok(await rejects(client().connect('ws://localhost:1', { mode: 'guest' }), 'unreachable'), 'unreachable server is reported');
  keys.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
