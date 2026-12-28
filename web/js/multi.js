/* multi.js — multiplayer screen: account, room, players, friends, shared airline, cloud save, chat.
   Everything shown here comes from the server; offline it says so and offers nothing else. */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo;
  const T = (tj, ru, en) => ({ tj, ru, en });
  const S = {
    password: T('Парол (камаш 8 аломат)', 'Пароль (не меньше 8 символов)', 'Password (8 characters or more)'),
    signIn: T('Ворид шудан', 'Войти', 'Sign in'), register: T('Қайди нав', 'Регистрация', 'Create account'), guest: T('Меҳмон', 'Гость', 'Guest'),
    resumeAs: T('Идома чун', 'Продолжить как', 'Continue as'), signOut: T('Баромадан аз ҳисоб', 'Выйти из аккаунта', 'Sign out'),
    goRoom: T('Ба ҳуҷра гузаштан', 'Перейти в комнату', 'Switch room'), players: T('Дар ҳуҷра', 'В комнате', 'In this room'), alone: T('Ҳоло касе нест', 'Пока никого нет', 'Nobody else yet'),
    friendName: T('Номи дӯст', 'Имя друга', "Friend's name"), requests: T('Дархостҳои дӯстӣ', 'Заявки в друзья', 'Friend requests'), accept: T('Қабул', 'Принять', 'Accept'), remove: T('Нест кардан', 'Удалить', 'Remove'), toRoom: T('Ба ҳуҷраи ӯ', 'В его комнату', 'To their room'),
    company: T('Ширкати муштарак', 'Совместная авиакомпания', 'Shared airline'), coName: T('Номи ширкат', 'Название компании', 'Airline name'), coCode: T('Рамз (2–3 ҳарф)', 'Код (2–3 буквы)', 'Code (2–3 letters)'), create: T('Сохтан', 'Создать', 'Create'),
    invite: T('Рамзи даъват', 'Код приглашения', 'Invite code'), joinCo: T('Ҳамроҳ шудан', 'Вступить', 'Join'), leave: T('Тарк кардан', 'Покинуть', 'Leave'), members: T('Аъзоён', 'Участники', 'Members'), routes: T('Хатсайрҳои муштарак', 'Общие маршруты', 'Shared routes'), addRoute: T('Илова кардани хатсайр', 'Добавить маршрут', 'Add route'), fly: T('Парвоз', 'Лететь', 'Fly'), flights: T('парвоз', 'рейсов', 'flights'), logT: T('Парвозҳои охирин', 'Последние рейсы', 'Recent flights'),
    cloud: T('Захира дар сервер', 'Сохранение на сервере', 'Cloud save'), upload: T('Бор кардан ба сервер', 'Отправить на сервер', 'Upload save'), download: T('Аз сервер гирифтан', 'Загрузить с сервера', 'Download save'), sure: T('Пешрафти ин телефон иваз мешавад — боз ламс кунед', 'Прогресс на телефоне будет заменён — нажмите ещё раз', 'This replaces progress on this phone — tap again'), uploaded: T('Захира шуд', 'Сохранено', 'Saved'), noCloud: T('Дар сервер захира нест', 'На сервере нет сохранения', 'No save on the server'),
    guestNote: T('Меҳмон танҳо парвоз ва чат дорад. Барои дӯстон, ширкат ва захира ҳисоб лозим аст.', 'Гостю доступны только полёт и чат. Для друзей, компании и сохранения нужен аккаунт.', 'Guests can fly and chat. Friends, airlines and cloud save need an account.'),
    offline: T('Ба мултиплеер суроғаи сервери бозӣ лозим аст (wss://…). Бе он бозӣ пурра офлайн кор мекунад.', 'Для мультиплеера нужен адрес игрового сервера (wss://…). Без него игра полностью работает офлайн.', 'Multiplayer needs the address of a game server (wss://…). Without one the game works fully offline.'),
    badUrl: T('Суроға бояд бо ws:// ё wss:// оғоз шавад', 'Адрес должен начинаться с ws:// или wss://', 'The address must start with ws:// or wss://'),
    badName: T('Ном: аз 3 то 20 аломат (ширкат: камаш 3, рамз 2–3)', 'Имя: 3–20 символов (компания: от 3, код 2–3)', 'Name: 3–20 characters (airline: 3 or more, code 2–3)'),
    weakPassword: T('Парол камаш 8 аломат', 'Пароль не меньше 8 символов', 'Password needs 8 characters'), nameTaken: T('Ин ном банд аст', 'Это имя занято', 'That name is taken'), wrongPassword: T('Ном ё парол нодуруст', 'Неверное имя или пароль', 'Wrong name or password'), badToken: T('Аз нав ворид шавед', 'Войдите заново', 'Please sign in again'), tooManyAttempts: T('Кӯшишҳо зиёд. Баъдтар.', 'Слишком много попыток. Позже.', 'Too many attempts. Try later.'), noSuchPlayer: T('Чунин бозингар нест', 'Такого игрока нет', 'No such player'), badInvite: T('Рамзи даъват нодуруст', 'Неверный код', 'Wrong invite code'), alreadyInCompany: T('Шумо аллакай дар ширкат ҳастед', 'Вы уже в компании', 'Already in an airline'), badRoute: T('Хатсайр нодуруст', 'Неверный маршрут', 'Bad route'), notAllowed: T('Иҷозат нест', 'Нет прав', 'Not allowed'), tooMany: T('Маҳдудият пур шуд', 'Достигнут предел', 'Limit reached'), saveTooBig: T('Захира хеле калон аст', 'Сохранение слишком большое', 'Save is too large'),
    unreachable: T('Сервер дастрас нест', 'Сервер недоступен', 'Server unreachable'), offlineErr: T('Пайваст нест', 'Нет соединения', 'Not connected'), other: T('Хатои сервер', 'Ошибка сервера', 'Server error')
  };
  const L = k => (S[k] || S.other)[F.lang];
  const draft = { password: '', friend: '', coName: '', coCode: '', invite: '', chat: '', from: 'DYU', to: 'LBD' };

  F.multiScreen = function (ctx) {
    const { h, btn, select, field, header, rerender, persist, toast, t, show, resume, launch, airport, curAirline, restore } = ctx;
    const net = F.net;
    const errText = e => toast(L(e.message === 'offline' ? 'offlineErr' : e.message));
    const run = p => p.then(() => rerender(), errText);
    const input = (key, attrs) => { const i = h('input', Object.assign({ value: draft[key], maxlength: 40 }, attrs)); i.oninput = () => { draft[key] = i.value; }; return i; };
    const card = (...kids) => h('div', { class: 'card', style: 'margin-top:8px' }, ...kids);

    return function () {
      const save = ctx.save(), mp = save.mp, online = net.status === 'online', account = net.account;
      const sameOrigin = location.protocol === 'http:' ? 'ws://' + location.host : location.protocol === 'https:' && location.hostname !== 'localhost' ? 'wss://' + location.host : '';
      const nameI = h('input', { value: mp.name, maxlength: 20, autocapitalize: 'off', autocomplete: 'off' }); nameI.oninput = () => { mp.name = nameI.value; persist(); };
      const roomI = h('input', { value: mp.room, maxlength: 20 }); roomI.oninput = () => { mp.room = roomI.value; persist(); };
      const urlI = h('input', { value: mp.url || sameOrigin, placeholder: 'wss://server.example', autocapitalize: 'off', autocomplete: 'off' }); urlI.oninput = () => { mp.url = urlI.value.trim(); persist(); };
      const connect = mode => {
        const url = urlI.value.trim();
        if (!/^wss?:\/\//.test(url)) return toast(L('badUrl'));
        mp.url = url; persist();
        net.connect(url, { mode, name: mp.name, password: draft.password, token: mp.token, room: mp.room, airline: curAirline().name }).then(acc => {
          if (!acc.guest) { mp.token = acc.token; mp.name = mp.account = acc.name; }
          draft.password = ''; persist(); rerender();
        }, e => { if (e.message === 'badToken') { mp.token = ''; persist(); } errText(e); rerender(); });
      };
      const players = [...net.players.values()];
      const title = F.flight.active ? h('header', {}, h('h2', {}, t('multi')), btn(t('resume'), resume, 'gold')) : header(t('multi'));
      const badge = h('p', {}, h('span', { class: 'tag ' + (online ? 'real' : 'fiction') }, online ? t('online') + ' · ' + (players.length + 1) : net.status === 'connecting' ? '…' : t('offline')), account ? ' ' + account.name + ' · ' + account.profile.flights + ' ' + L('flights') + ' · ' + account.profile.km + ' km' : '');

      if (!online) {
        const passI = input('password', { type: 'password', maxlength: 100, autocomplete: 'off' });
        return [title, badge,
          h('div', { class: 'form' }, field(t('server'), urlI), field(t('pname'), nameI), field(L('password'), passI), field(t('room'), roomI)),
          h('div', { class: 'row', style: 'margin-top:8px' },
            mp.token && mp.account === mp.name ? btn(L('resumeAs') + ' ' + mp.account, () => connect('resume'), 'gold') : null,
            btn(L('signIn'), () => connect('login'), mp.token ? '' : 'gold'), btn(L('register'), () => connect('register')), btn(L('guest'), () => connect('guest'))),
          card(h('p', {}, L('offline')), h('p', {}, L('guestNote')))];
      }

      /* ---- in the room ---- */
      const join = p => { let near = airport('DYU'), best = 1e12; for (const a of geo.airports) { const d = geo.haversine(p.lat, p.lon, a.lat, a.lon); if (d < best) { best = d; near = a; } }
        launch({ from: near, to: near, ac: F.aircraft.some(a => a.id === p.ac) ? p.ac : save.selected, airborne: true, pax: 0, payload: 0 }); const q = geo.offset(p.lat, p.lon, 180, 400); // the velocity must point where the nose does, or the aircraft arrives flying backwards and stalls
        const s = F.flight.s, v = F.flight.spec.prop ? 70 : 130; Object.assign(s, { lat: q.lat, lon: q.lon, alt: p.alt + 40, psi: p.psi, vel: [Math.sin(p.psi) * v, 0, Math.cos(p.psi) * v] }); };
      const acName = id => { const a = F.aircraft.find(x => x.id === id); return a ? a.name : ''; };
      const isFriend = name => net.friends.some(f => f.name === name);
      const playerCards = h('div', { class: 'cards', style: 'margin-top:8px' }, players.map(p => h('div', { class: 'card' + (isFriend(p.name) ? ' sel' : '') }, h('b', {}, (isFriend(p.name) ? '★ ' : '') + p.name), h('p', {}, [p.airline, acName(p.ac), p.alt != null ? Math.round(p.alt) + ' m' : ''].filter(Boolean).join(' · ')),
        h('div', { class: 'row' }, account && !/\(guest\)$/.test(p.name) && !isFriend(p.name) ? btn(t('addFriend'), () => run(net.request('friend_add', { name: p.name }))) : null, btn(t('join'), () => join(p), '', p.lat == null)))));
      const chatI = input('chat', { maxlength: 200 });
      const log = h('div', { class: 'chat', id: 'chatLog' }, net.chat.map(c => h('div', {}, c.name + ': ' + c.text)));
      setTimeout(() => { log.scrollTop = 1e6; }, 0);
      const say = () => { net.say(draft.chat); draft.chat = chatI.value = ''; };
      chatI.onkeydown = e => { if (e.key === 'Enter') say(); };

      const view = [title, badge,
        h('div', { class: 'form' }, field(t('room'), roomI), h('div', { class: 'row' }, btn(L('goRoom'), () => { net.join(roomI.value, curAirline().name); }), btn(t('disconnect'), () => { net.disconnect(); rerender(); }),
          account ? btn(L('signOut'), () => net.request('logout', { token: mp.token }).catch(() => {}).then(() => { mp.token = ''; mp.account = ''; persist(); net.disconnect(); rerender(); })) : null)),
        h('h3', {}, L('players')), players.length ? playerCards : h('p', { class: 'stats' }, L('alone')),
        log, h('div', { class: 'row' }, h('div', { style: 'flex:1' }, chatI), btn(t('send'), say))];
      if (!account) return view.concat(card(h('p', {}, L('guestNote'))));

      /* ---- friends ---- */
      view.push(h('h3', {}, t('friends')),
        net.requests.length ? card(h('b', {}, L('requests')), net.requests.map(n => h('div', { class: 'row' }, h('span', { style: 'flex:1' }, n), btn(L('accept'), () => run(net.request('friend_add', { name: n }))), btn(L('remove'), () => run(net.request('friend_remove', { name: n })))))) : null,
        card(net.friends.map(f => h('div', { class: 'row' }, h('span', { style: 'flex:1' }, (f.online ? '● ' : '○ ') + f.name + (f.room ? ' · ' + f.room : '')),
          f.online && f.room && f.room !== net.room ? btn(L('toRoom'), () => { mp.room = f.room; persist(); net.join(f.room, curAirline().name); }) : null, btn(L('remove'), () => run(net.request('friend_remove', { name: f.name }))))),
          h('div', { class: 'row' }, h('div', { style: 'flex:1' }, input('friend', { placeholder: L('friendName'), maxlength: 20 })), btn(t('addFriend'), () => run(net.request('friend_add', { name: draft.friend }).then(() => { draft.friend = ''; }))))));

      /* ---- shared airline ---- */
      const co = net.company;
      view.push(h('h3', {}, L('company')));
      if (!co) view.push(card(h('div', { class: 'form' }, field(L('coName'), input('coName', { maxlength: 30 })), field(L('coCode'), input('coCode', { maxlength: 3 })), h('div', { class: 'row' }, btn(L('create'), () => run(net.request('company_create', { name: draft.coName, code: draft.coCode }).then(r => { net.company = r.company; }))))),
        h('div', { class: 'form' }, field(L('invite'), input('invite', { maxlength: 16, autocapitalize: 'off' })), h('div', { class: 'row' }, btn(L('joinCo'), () => run(net.request('company_join', { invite: draft.invite }).then(r => { net.company = r.company; })))))));
      else {
        const aps = geo.airports.filter(a => a.type !== 'fiction').map(a => [a.id, a.name[F.lang]]);
        const name = id => { const a = geo.airports.find(x => x.id === id); return a ? a.name[F.lang] : id; };
        const known = id => geo.airports.some(a => a.id === id);
        view.push(card(h('b', {}, co.name + ' (' + co.code + ')'), h('p', {}, L('invite') + ': ' + co.invite + ' · ' + co.flights + ' ' + L('flights') + ' · ' + co.km + ' km'),
          h('p', {}, L('members') + ': ' + co.members.map(m => (m.online ? '● ' : '○ ') + m.name + ' (' + m.flights + ')').join(', ')),
          h('b', {}, L('routes')),
          co.routes.map(r => h('div', { class: 'row' }, h('span', { style: 'flex:1' }, name(r.from) + ' → ' + name(r.to) + ' · ' + r.by),
            btn(L('fly'), () => { save.plan.from = r.from; save.plan.to = r.to; persist(); show('fly'); }, '', !known(r.from) || !known(r.to) || F.flight.active), btn('✕', () => run(net.request('company_route', { from: r.from, to: r.to, remove: true }))))),
          h('div', { class: 'form' }, field(t('from'), select(draft.from, aps, v => { draft.from = v; })), field(t('to'), select(draft.to, aps, v => { draft.to = v; })), h('div', { class: 'row' }, btn(L('addRoute'), () => run(net.request('company_route', { from: draft.from, to: draft.to }))), btn(L('leave'), () => run(net.request('company_leave').then(() => { net.company = null; }))))),
          co.log.length ? h('p', {}, L('logT') + ': ' + co.log.slice(-5).reverse().map(x => x.by + ' ' + x.from + '→' + x.to).join(', ')) : null));
      }

      /* ---- cloud save ---- */
      let armed = false;
      const down = btn(L('download'), () => {
        if (!armed) { armed = true; down.textContent = L('sure'); return; }
        net.request('save_get').then(r => { if (!r.data) return toast(L('noCloud')); if (!restore(r.data)) toast(L('other')); }, errText);
      });
      view.push(h('h3', {}, L('cloud')), card(h('div', { class: 'row' }, btn(L('upload'), () => { const data = Object.assign({}, save); delete data.mp; net.request('save_put', { data }).then(() => toast(L('uploaded')), errText); }, 'gold'), down)));
      return view;
    };
  };

  /* keep what the player is typing: redraw only when no field on the screen has the keyboard */
  F.multiScreen.busy = () => { const a = document.activeElement; return !!a && a.tagName === 'INPUT' && !!a.closest('#screen'); };
})();
