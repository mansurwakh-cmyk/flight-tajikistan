/* cloud.js — a name and a password, and the progress kept on the website (web/api/account.php), so it is not
   lost with the phone. The logic takes its storage and network from outside, so it is tested in Node. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const KEY = 'fst-cloud-v1';
  const digest = s => { let a = 2166136261, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; } return s.length + '.' + (a >>> 0).toString(16) + (b >>> 0).toString(16); };

  /* env: { url, fetch, storage, snapshot() -> the progress as JSON text, adopt(object), isFresh(), busy(), notify(code), secure } */
  function create(env) {
    let st = { name: '', token: '', rev: 0, synced: '', saved: 0 };
    try { st = Object.assign(st, JSON.parse(env.storage.getItem(KEY))); } catch (e) { /* first visit */ }
    const keep = () => { try { env.storage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* no storage */ } };
    let timer = 0, chain = Promise.resolve();
    const api = { conflict: null, error: '' };
    const queue = fn => (chain = chain.then(fn, fn));

    async function call(body) {
      if (!env.secure) throw new Error('needHttps');
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
      let r, j;
      try { r = await env.fetch(env.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal }); j = await r.json(); }
      catch (e) { throw new Error('unreachable'); } finally { clearTimeout(t); }
      if (!r.ok || !j || j.error) throw Object.assign(new Error((j && j.error) || 'server'), { rev: j && j.rev });
      return j;
    }
    const forget = () => { st = { name: '', token: '', rev: 0, synced: '', saved: 0 }; api.conflict = null; keep(); };
    const failed = e => { api.error = e.message; if (e.message === 'badToken') forget(); throw e; };

    async function upload() {
      const text = env.snapshot(), h = digest(text);
      if (h === st.synced) return;
      try {
        const r = await call({ action: 'save', token: st.token, rev: st.rev, data: JSON.parse(text) });
        st.rev = r.rev; st.saved = r.saved; st.synced = h; api.error = ''; keep();
      } catch (e) {
        if (e.message === 'conflict') return compare();
        failed(e);
      }
    }
    function take(remote) {
      env.adopt(remote.data);
      st.rev = remote.rev; st.saved = remote.saved; st.synced = digest(env.snapshot()); api.conflict = null; keep();
    }
    /* what is on the website against what is on the phone; the player decides when both have changed */
    async function compare() {
      let remote;
      try { remote = await call({ action: 'load', token: st.token }); } catch (e) { return failed(e); }
      api.error = '';
      const local = digest(env.snapshot()), unchanged = st.synced ? local === st.synced : env.isFresh();
      if (!remote.data) { st.rev = remote.rev; st.synced = ''; keep(); return upload(); }
      if (st.synced && remote.rev === st.rev) return upload();
      if (unchanged && !env.busy()) return take(remote);
      api.conflict = remote; env.notify('conflict');
    }

    Object.assign(api, {
      async register(name, password) {
        const r = await call({ action: 'register', name, password });
        forget(); st.name = r.name; st.token = r.token; keep();
        await queue(upload);
      },
      async login(name, password) {
        const r = await call({ action: 'login', name, password });
        forget(); st.name = r.name; st.token = r.token; keep();
        await queue(compare);
      },
      sync: () => (st.token && !api.conflict ? queue(compare) : Promise.resolve()),
      /* the progress changed: send it a few seconds later */
      changed(delay) {
        if (!st.token || api.conflict) return;
        clearTimeout(timer);
        timer = setTimeout(() => queue(upload).catch(() => {}), delay == null ? 4000 : delay);
      },
      keepPhone: () => queue(async () => { if (!api.conflict) return; st.rev = api.conflict.rev; st.synced = ''; api.conflict = null; await upload(); }),
      useAccount: () => { if (api.conflict) take(api.conflict); },
      async logout() {
        const token = st.token; clearTimeout(timer);
        try { if (!api.conflict) await queue(upload); await call({ action: 'logout', token }); } catch (e) { /* signed out here anyway */ }
        forget();
      },
      async top() { return (await call({ action: 'top' })).players; },
      async remove(password) { await call({ action: 'delete', token: st.token, password }); forget(); }
    });
    Object.defineProperties(api, {
      name: { get: () => (st.token ? st.name : '') },
      saved: { get: () => st.saved },
      waiting: { get: () => !!st.token && digest(env.snapshot()) !== st.synced }
    });
    return api;
  }
  F.cloudCore = { create };
  if (typeof module !== 'undefined') module.exports = F.cloudCore;

  if (typeof document === 'undefined') return;

  /* ---------- the screen ---------- */
  const T = (tj, ru, en) => ({ tj, ru, en });
  F.addStrings({
    acctH: T('Аккаунт', 'Аккаунт', 'Account'), acctIn: T('Ворид шавед, то пешрафт гум нашавад', 'Войдите, чтобы прогресс не потерялся', 'Sign in so your progress is not lost'),
    acctWhy: T('Бо ном ва парол пешрафти бозӣ дар сайт нигоҳ дошта мешавад ва дар телефони дигар низ кушода мешавад.', 'С именем и паролем прогресс хранится на сайте и открывается на другом телефоне.', 'With a name and password your progress is kept on the website and opens on another phone.'),
    acctName: T('Ном (3–20: a–z, 0–9, _)', 'Логин (3–20: a–z, 0–9, _)', 'Name (3–20: a–z, 0–9, _)'), acctPass: T('Парол (камаш 8 аломат)', 'Пароль (от 8 символов)', 'Password (8 or more)'),
    acctLogin: T('Ворид шудан', 'Войти', 'Sign in'), acctNew: T('Аккаунти нав', 'Новый аккаунт', 'Create account'), acctForget: T('Паролро навишта гиред: онро барқарор кардан мумкин нест.', 'Запишите пароль: восстановить его нельзя.', 'Write the password down: it cannot be recovered.'),
    acctAs: T('Шумо ворид шудед', 'Вы вошли', 'Signed in as'), acctSaved: T('Охирин захира дар сайт', 'Последнее сохранение на сайте', 'Last saved to the website'), acctWait: T('Ҳанӯз фиристода нашудааст', 'Ещё не отправлено', 'Not sent yet'), acctNow: T('Ҳозир захира кардан', 'Сохранить сейчас', 'Save now'),
    acctTwo: T('Дар сайт ва дар ин телефон пешрафти гуногун ҳаст. Кадомашро нигоҳ дорем? Дигараш нест мешавад.', 'На сайте и на этом телефоне разный прогресс. Какой оставить? Другой будет удалён.', 'The website and this phone hold different progress. Which one should stay? The other is lost.'),
    acctSite: T('Пешрафти сайт', 'Прогресс с сайта', "The website's"), acctPhone: T('Пешрафти ин телефон', 'Прогресс этого телефона', "This phone's"),
    acctOut: T('Баромадан', 'Выйти', 'Sign out'), acctDel: T('Нест кардани аккаунт', 'Удалить аккаунт', 'Delete account'), acctDelHint: T('Барои нест кардан паролро нависед', 'Для удаления введите пароль', 'Type the password to delete'),
    acctPrivacy: T('Сайт танҳо ном, пароли рамзгузоришуда ва пешрафти бозиро нигоҳ медорад.', 'Сайт хранит только логин, зашифрованный пароль и прогресс игры.', 'The website keeps only the name, a hashed password and the game progress.'),
    boardH: T('Ҷадвали беҳтаринҳо', 'Таблица лучших', 'Leaderboard'), boardBest: T('Беҳтарин фуруд', 'Лучшая посадка', 'Best landing'), boardHours: T('Соатҳои парвоз', 'Часы налёта', 'Flight hours'), boardXp: T('Таҷриба', 'Опыт', 'Experience'),
    boardEmpty: T('Ҳоло касе дар ҷадвал нест', 'В таблице пока никого', 'Nobody is on the board yet'), boardLoad: T('Бор шуда истодааст…', 'Загрузка…', 'Loading…'),
    boardJoin: T('Маро дар ҷадвал нишон деҳ', 'Показывать меня в таблице', 'Show me on the board'), boardLeave: T('Маро аз ҷадвал бигир', 'Убрать меня из таблицы', 'Take me off the board'),
    boardNote: T('Дигарон танҳо номи вурудӣ ва натиҷаҳои шуморо мебинанд. Бе хоҳиши шумо нишон дода намешавад.', 'Другие видят только ваш логин и результаты. Без вашего согласия вы не показываетесь.', 'Others see only your sign-in name and results. You are not listed unless you choose to be.'),
    c_badName: T('Ном: 3–20 ҳарфи лотинӣ, рақам ё _', 'Логин: 3–20 латинских букв, цифр или _', 'Name: 3–20 Latin letters, digits or _'), c_weakPassword: T('Парол камаш 8 аломат', 'Пароль от 8 символов', 'Password needs 8 characters'),
    c_commonPassword: T('Ин парол хеле осон аст, дигарашро интихоб кунед', 'Слишком простой пароль, придумайте другой', 'That password is too easy, choose another'), c_nameTaken: T('Ин ном банд аст', 'Логин занят', 'That name is taken'),
    c_wrongPassword: T('Ном ё парол нодуруст', 'Неверный логин или пароль', 'Wrong name or password'), c_tooManyAttempts: T('Кӯшишҳо зиёд шуданд, баъди 15 дақиқа', 'Слишком много попыток, через 15 минут', 'Too many attempts, try again in 15 minutes'),
    c_badToken: T('Аз нав ворид шавед', 'Войдите заново', 'Please sign in again'), c_needHttps: T('Пайвасти бехатар (https) лозим аст', 'Нужно защищённое соединение (https)', 'A secure (https) connection is needed'),
    c_unreachable: T('Сайт дастрас нест, интернетро санҷед', 'Сайт недоступен, проверьте интернет', 'The website cannot be reached'), c_server: T('Хатои сервер', 'Ошибка сервера', 'Server error')
  });

  F.boardScreen = function (ctx) {
    const { h, btn, header, show, rerender, toast, t, cloud, save, persist } = ctx;
    const TABS = [['best', 'boardBest', p => p.best + ' / 100'], ['minutes', 'boardHours', p => (p.minutes / 60).toFixed(1)], ['xp', 'boardXp', p => p.xp + ' XP']];
    let tab = 'best', players = null, error = '', loading = false, fresh = 0;
    const load = () => {
      loading = true; error = '';
      cloud.top().then(list => { players = list; }, e => { error = e.message; players = []; }).finally(() => { loading = false; fresh = Date.now(); rerender(); });
    };
    const join = on => {
      save().settings.board = on; persist();
      cloud.changed(60000); cloud.sync().then(load, e => { const k = 'c_' + e.message; toast(t(k) === k ? t('c_server') : t(k)); }); rerender();
    };
    return () => {
      if (!loading && Date.now() - fresh > 20000) load();
      const [key, , show_] = TABS.find(x => x[0] === tab);
      const rows = (players || []).filter(p => p[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, 20);
      return [header(t('boardH')),
        h('div', { class: 'row' }, TABS.map(x => btn(t(x[1]), () => { tab = x[0]; rerender(); }, x[0] === tab ? 'gold' : ''))),
        h('div', { class: 'card' }, error ? h('p', {}, t('c_' + error) === 'c_' + error ? t('c_server') : t('c_' + error)) : !players ? h('p', {}, t('boardLoad')) : !rows.length ? h('p', {}, t('boardEmpty'))
          : h('table', { class: 'board' }, rows.map((p, i) => h('tr', { class: p.name === cloud.name ? 'me' : '' }, h('td', {}, i + 1), h('td', {}, p.name), h('td', {}, show_(p)))))),
        h('div', { class: 'card' }, h('p', { class: 'stats' }, t('boardNote')), h('div', { class: 'row' }, cloud.name
          ? btn(save().settings.board ? t('boardLeave') : t('boardJoin'), () => join(!save().settings.board), save().settings.board ? '' : 'gold')
          : btn('🔐 ' + t('acctIn'), () => show('cloud'), 'gold')))];
    };
  };

  F.cloudScreen = function (ctx) {
    const { h, btn, header, show, rerender, toast, t, cloud } = ctx;
    const draft = { name: '', password: '', del: '' };
    let busy = false, armed = false;
    const why = e => { const k = 'c_' + e.message, v = t(k); return v === k ? t('c_server') : v; };
    const run = job => { if (busy) return; busy = true; job().then(() => {}, e => toast(why(e))).finally(() => { busy = false; rerender(); }); };
    const input = (key, attrs) => { const i = h('input', Object.assign({ value: draft[key], autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false' }, attrs)); i.oninput = () => { draft[key] = i.value; }; return i; };
    const card = (...kids) => h('div', { class: 'card' }, ...kids);
    return () => {
      const note = h('div', {}, h('div', { class: 'row' }, btn('🏆 ' + t('boardH'), () => show('board'))), h('p', { class: 'stats' }, t('acctPrivacy')));
      if (!cloud.name) {
        const send = action => () => run(async () => { await cloud[action](draft.name.trim(), draft.password); draft.password = ''; });
        const form = h('form', { class: 'row acctForm' }, input('name', { name: 'username', autocomplete: 'username', maxlength: 20, placeholder: t('acctName') }),
          input('password', { name: 'password', type: 'password', autocomplete: 'current-password', maxlength: 72, placeholder: t('acctPass') }));
        form.onsubmit = e => { e.preventDefault(); send('login')(); };
        return [header(t('acctH')), card(h('p', {}, t('acctWhy')), form, h('div', { class: 'row', style: 'margin-top:8px' }, btn(t('acctLogin'), send('login'), 'gold'), btn(t('acctNew'), send('register'))), h('p', { class: 'stats' }, t('acctForget'))), note];
      }
      return [header(t('acctH')),
        cloud.conflict ? card(h('p', {}, t('acctTwo')), h('div', { class: 'row' }, btn(t('acctSite'), () => { cloud.useAccount(); rerender(); }, 'gold'), btn(t('acctPhone'), () => run(cloud.keepPhone)))) : null,
        card(h('h3', {}, t('acctAs') + ': ' + cloud.name),
          h('p', {}, t('acctSaved') + ': ' + (cloud.saved ? new Date(cloud.saved * 1000).toLocaleString(F.lang === 'en' ? 'en-GB' : 'ru-RU') : '—')),
          cloud.waiting ? h('p', { class: 'stats' }, t('acctWait')) : null,
          h('div', { class: 'row' }, btn(t('acctNow'), () => run(cloud.sync), 'gold', !!cloud.conflict), btn(t('acctOut'), () => run(cloud.logout)))),
        card(h('p', { class: 'stats' }, t('acctDelHint')), h('div', { class: 'row' }, input('del', { type: 'password', autocomplete: 'off', placeholder: t('acctPass') }),
          btn(armed ? t('confirm') : t('acctDel'), () => { if (!armed) { armed = true; return rerender(); } armed = false; run(() => cloud.remove(draft.del).then(() => { draft.del = ''; })); }))), note].filter(Boolean);
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
