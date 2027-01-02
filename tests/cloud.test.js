/* node tests/cloud.test.js — accounts: the real PHP service (php -S) driven by the game's own client. Needs PHP. */
'use strict';
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const C = require('../web/js/cloud.js');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const why = async p => { try { await p; return ''; } catch (e) { return e.message; } };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fstacct-')), url = 'http://127.0.0.1:8137/account.php';
  const srv = spawn('php', ['-S', '127.0.0.1:8137', '-t', path.join(__dirname, '../web/api')], { stdio: 'ignore', env: { ...process.env, FST_TEST: '1', FST_DATA: dir } });
  process.on('exit', () => srv.kill());
  await new Promise(r => setTimeout(r, 800));
  /* a pretend phone: its progress and its storage */
  const phone = (progress) => {
    const mem = {}, p = { save: progress || { v: 1, xp: 0 }, notes: [] };
    p.cloud = C.create({ url, fetch, secure: true, storage: { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } }, snapshot: () => JSON.stringify(p.save),
      adopt: d => { p.save = d; }, isFresh: () => !p.save.xp, busy: () => false, notify: n => p.notes.push(n) });
    p.mem = mem; return p;
  };
  const a = phone({ v: 1, xp: 500 });
  ok(await why(a.cloud.register('mansur', '123456')) === 'weakPassword', 'a six digit password is refused');
  ok(await why(a.cloud.register('mansur', '123456789')) === 'commonPassword', 'an easy password is refused');
  ok(await why(a.cloud.register('../x', 'Sw0rd-fish-77')) === 'badName', 'a name cannot be a file path');
  await a.cloud.register('Mansur', 'Sw0rd-fish-77');
  ok(a.cloud.name === 'mansur' && !a.cloud.waiting && a.cloud.saved > 0, 'registering uploads the progress');
  const file = fs.readFileSync(path.join(dir, 'u_mansur.php'), 'utf8');
  ok(file.startsWith('<?php exit; ?>') && !file.includes('Sw0rd') && !Object.values(a.mem).join('').includes('Sw0rd'), 'the password is stored nowhere as text');
  ok(await why(phone().cloud.register('mansur', 'another-pass-1')) === 'nameTaken', 'a name is taken once');

  const b = phone();
  ok(await why(b.cloud.login('mansur', 'wrong-pass-00')) === 'wrongPassword', 'a wrong password is refused');
  await b.cloud.login('mansur', 'Sw0rd-fish-77');
  ok(b.save.xp === 500, 'a new phone receives the progress');
  b.save.xp = 900; b.cloud.changed(0); await new Promise(r => setTimeout(r, 400));
  await a.cloud.sync(); ok(a.save.xp === 900, 'progress moves back to the first phone');

  a.save.xp = 1000; b.save.xp = 1100;
  await b.cloud.sync(); await a.cloud.sync();
  ok(a.save.xp === 1000 && a.cloud.conflict && a.notes.includes('conflict'), 'two changed phones: the player is asked');
  await a.cloud.keepPhone(); await b.cloud.sync(); ok(b.save.xp === 1000, 'keeping this phone overwrites the website');

  const c = phone({ v: 1, xp: 5 });
  await c.cloud.login('mansur', 'Sw0rd-fish-77');
  ok(c.save.xp === 5 && !!c.cloud.conflict, 'a phone with its own progress is not overwritten silently');
  c.cloud.useAccount(); ok(c.save.xp === 1000 && !c.cloud.conflict, 'and can take the account\'s');

  ok((await a.cloud.top()).length === 0, 'nobody is on the leaderboard without asking');
  await a.cloud.sync(); a.save.settings = { board: true }; a.save.stats = { best: 91 }; a.save.minutes = 125; a.cloud.changed(0); await new Promise(r => setTimeout(r, 500));
  const top = await b.cloud.top();
  ok(top.length === 1 && top[0].name === 'mansur' && top[0].best === 91 && top[0].minutes === 125 && !('data' in top[0]) && !('pass' in top[0]), 'joining shows the name and results only');
  a.save.settings = { board: false }; a.cloud.changed(0); await new Promise(r => setTimeout(r, 500));
  ok((await a.cloud.top()).length === 0, 'and can be left again');
  a.save.settings = { board: true }; a.cloud.changed(0); await new Promise(r => setTimeout(r, 500));

  const raw = body => fetch(url, { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
  ok((await raw({ action: 'load', token: 'mansur.' + '0'.repeat(64) })).error === 'badToken', 'a made-up token is refused');
  ok((await fetch(url, { method: 'POST', headers: { Origin: 'https://evil.example' }, body: '{"action":"ping"}' })).status === 403, 'other websites are refused');
  await c.cloud.logout(); ok(c.cloud.name === '' && c.save.xp === 1000, 'signing out keeps the progress on the phone');
  for (let i = 0; i < 5; i++) await raw({ action: 'login', name: 'mansur', password: 'guess-' + i + '-zzzz' });
  ok((await raw({ action: 'login', name: 'mansur', password: 'Sw0rd-fish-77' })).error === 'tooManyAttempts', 'guessing locks the account for a while');
  ok(await why(a.cloud.remove('no')) === 'wrongPassword', 'deleting needs the password');
  await a.cloud.remove('Sw0rd-fish-77'); ok(a.cloud.name === '' && !fs.existsSync(path.join(dir, 'u_mansur.php')), 'the account can be deleted');
  ok((await raw({ action: 'top' })).players.length === 0, 'a deleted account leaves the leaderboard');
  console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
})();
