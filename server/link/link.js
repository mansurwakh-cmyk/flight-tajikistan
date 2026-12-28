/* The page the game opens in the phone's browser: Google sign-in, then a number to type into the game. */
(function () {
  'use strict';
  const link = new URLSearchParams(location.search).get('c'), $ = id => document.getElementById(id);
  const show = text => { $('error').textContent = text; };
  const EXPIRED = 'Пайванд кӯҳна шуд: аз бозӣ аз нав кушоед. · Ссылка устарела: откройте из игры заново. · The link has expired: open it from the game again.';
  if (!link) return show(EXPIRED);
  async function credential(r) {
    const res = await fetch('/api/link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ link, idToken: r.credential }) }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (!data.pin) return show(data.error === 'linkExpired' ? EXPIRED : 'Хато · Ошибка · Error: ' + (data.error || 'network'));
    $('button').hidden = true; $('intro').hidden = true; $('done').hidden = false; $('pin').textContent = data.pin; show('');
  }
  async function start() {
    const cfg = await (await fetch('/api/config')).json();
    if (!cfg.googleClientId) return show('Google ҳанӯз танзим нашудааст. · Google ещё не настроен. · Google sign-in is not configured on this server.');
    if (!window.google) return setTimeout(start, 200);
    window.google.accounts.id.initialize({ client_id: cfg.googleClientId, callback: credential });
    window.google.accounts.id.renderButton($('button'), { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'signin_with' });
  }
  start().catch(() => show('network'));
})();
