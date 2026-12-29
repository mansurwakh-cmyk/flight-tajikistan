/* multi.js — multiplayer screen: room, players, friends, shared airline, chat (the account is on the profile screen).
   Everything shown here comes from the server; offline it says so and offers nothing else. */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo;
  const T = (tj, ru, en) => ({ tj, ru, en });
  const S = {
    goRoom: T('Ба ҳуҷра гузаштан', 'Перейти в комнату', 'Switch room'), players: T('Дар ҳуҷра', 'В комнате', 'In this room'), alone: T('Ҳоло касе нест', 'Пока никого нет', 'Nobody else yet'),
    friendName: T('Номи дӯст ё FST-…', 'Имя друга или FST-…', "Friend's name or FST-…"), requests: T('Дархостҳои дӯстӣ', 'Заявки в друзья', 'Friend requests'), accept: T('Қабул', 'Принять', 'Accept'), remove: T('Нест кардан', 'Удалить', 'Remove'), toRoom: T('Ба ҳуҷраи ӯ', 'В его комнату', 'To their room'), inviteB: T('Даъват', 'Пригласить', 'Invite'),
    rooms: T('Ҳуҷраҳои кушода', 'Открытые комнаты', 'Public rooms'), privateHint: T('Ҳуҷрае, ки номаш бо p- оғоз мешавад, дар рӯйхат нишон дода намешавад.', 'Комната с именем на p- не показывается в списке.', 'A room whose name starts with p- is not listed.'),
    company: T('Ширкати муштарак', 'Совместная авиакомпания', 'Shared airline'), coName: T('Номи ширкат', 'Название компании', 'Airline name'), coCode: T('Рамз (2–3 ҳарф)', 'Код (2–3 буквы)', 'Code (2–3 letters)'), create: T('Сохтан', 'Создать', 'Create'),
    invite: T('Рамзи даъват', 'Код приглашения', 'Invite code'), joinCo: T('Ҳамроҳ шудан', 'Вступить', 'Join'), leave: T('Тарк кардан', 'Покинуть', 'Leave'), members: T('Аъзоён', 'Участники', 'Members'), routes: T('Хатсайрҳои муштарак', 'Общие маршруты', 'Shared routes'), addRoute: T('Илова кардани хатсайр', 'Добавить маршрут', 'Add route'), fly: T('Парвоз', 'Лететь', 'Fly'), flights: T('парвоз', 'рейсов', 'flights'), logT: T('Парвозҳои охирин', 'Последние рейсы', 'Recent flights'),
    needAccount: T('Барои парвози муштарак аввал ворид шавед (меҳмон ҳам мешавад).', 'Для совместных полётов сначала войдите (можно гостем).', 'Sign in first to fly with others (a guest account will do).'), toProfile: T('Ба ПРОФИЛ', 'В ПРОФИЛЬ', 'Open PROFILE'),
    badInvite: T('Рамзи даъват нодуруст', 'Неверный код', 'Wrong invite code'), alreadyInCompany: T('Шумо аллакай дар ширкат ҳастед', 'Вы уже в компании', 'Already in an airline'), badRoute: T('Хатсайр нодуруст', 'Неверный маршрут', 'Bad route'), offlinePlayer: T('Бозингар онлайн нест', 'Игрок не в сети', 'That player is offline')
  };
  const L = k => S[k][F.lang];
  const draft = { friend: '', coName: '', coCode: '', invite: '', chat: '', from: 'DYU', to: 'LBD' };

  F.multiScreen = function (ctx) {
    const { h, btn, select, field, header, rerender, persist, toast, t, show, resume, launch, airport, curAirline } = ctx;
    const net = F.net;
    let rooms = null;
    const errText = e => toast(S[e.message] ? L(e.message) : F.errText(e));
    const run = p => p.then(() => rerender(), errText);
    const input = (key, attrs) => { const i = h('input', Object.assign({ value: draft[key], maxlength: 40 }, attrs)); i.oninput = () => { draft[key] = i.value; }; return i; };
    const card = (...kids) => h('div', { class: 'card', style: 'margin-top:8px' }, ...kids);

    return function () {
      const save = ctx.save(), mp = save.mp, online = net.status === 'online', account = net.account;
      const roomI = h('input', { value: mp.room, maxlength: 20, autocapitalize: 'off' }); roomI.oninput = () => { mp.room = roomI.value; persist(true); };
      const players = [...net.players.values()];
      const title = F.flight.active ? h('header', {}, h('h2', {}, t('multi')), btn(t('resume'), resume, 'gold')) : header(t('multi'));
      const badge = h('p', {}, h('span', { class: 'tag ' + (online ? 'real' : 'fiction') }, online ? t('online') + ' · ' + (players.length + 1) : net.status === 'connecting' ? '…' : t('offline')), account ? ' ' + account.name + ' · ' + account.me.id : '');

      if (!online) return [title, badge,
        card(h('p', {}, L('needAccount')), h('div', { class: 'row' }, mp.token && F.online.base() ? btn(t('connect'), () => F.online.connect('resume').then(() => rerender(), e => { errText(e); rerender(); }), 'gold') : null, btn(L('toProfile'), () => show('profile'), mp.token ? '' : 'gold')))];

      /* ---- in the room ---- */
      const join = p => { let near = airport('DYU'), best = 1e12; for (const a of geo.airports) { const d = geo.haversine(p.lat, p.lon, a.lat, a.lon); if (d < best) { best = d; near = a; } }
        launch({ from: near, to: near, ac: F.aircraft.some(a => a.id === p.ac) ? p.ac : save.selected, airborne: true, pax: 0, payload: 0 }); const q = geo.offset(p.lat, p.lon, 180, 400); // the velocity must point where the nose does, or the aircraft arrives flying backwards and stalls
        const s = F.flight.s, v = F.flight.spec.prop ? 70 : 130; Object.assign(s, { lat: q.lat, lon: q.lon, alt: p.alt + 40, psi: p.psi, vel: [Math.sin(p.psi) * v, 0, Math.cos(p.psi) * v] }); };
      const acName = id => { const a = F.aircraft.find(x => x.id === id); return a ? a.name : ''; };
      const isFriend = name => net.friends.some(f => f.name === name);
      const playerCards = h('div', { class: 'cards', style: 'margin-top:8px' }, players.map(p => h('div', { class: 'card' + (isFriend(p.name) ? ' sel' : '') }, h('b', {}, (isFriend(p.name) ? '★ ' : '') + p.name), h('p', {}, [p.airline, acName(p.ac), p.alt != null ? Math.round(p.alt) + ' m' : ''].filter(Boolean).join(' · ')),
        h('div', { class: 'row' }, !/\(guest\)$/.test(p.name) && !isFriend(p.name) ? btn(t('addFriend'), () => run(net.request('friend_add', { name: p.name }))) : null, btn(t('join'), () => join(p), '', p.lat == null)))));
      const chatI = input('chat', { maxlength: 200 });
      const log = h('div', { class: 'chat', id: 'chatLog' }, net.chat.map(c => h('div', {}, c.name + ': ' + c.text)));
      setTimeout(() => { log.scrollTop = 1e6; }, 0);
      const say = () => { net.say(draft.chat); draft.chat = chatI.value = ''; };
      chatI.onkeydown = e => { if (e.key === 'Enter') say(); };

      const goTo = room => { mp.room = room; net.invite = null; persist(true); net.join(room, curAirline().name); };
      const view = [title, badge,
        net.invite ? card(h('p', {}, net.invite.from + ' ' + F.t('invitedYou')), h('div', { class: 'row' }, btn(L('toRoom') + ' ' + net.invite.room, () => { goTo(net.invite.room); rerender(); }, 'gold'), btn('✕', () => { net.invite = null; rerender(); }))) : null,
        h('div', { class: 'form' }, field(t('room'), roomI), h('div', { class: 'row' }, btn(L('goRoom'), () => goTo(roomI.value)), btn(L('rooms'), () => run(net.rooms().then(r => { rooms = r; }))), btn(t('disconnect'), () => F.online.disconnect()))),
        h('p', { class: 'stats' }, L('privateHint')),
        rooms ? h('div', { class: 'row' }, rooms.map(r => btn(r.name + ' · ' + r.players, () => { goTo(r.name); rooms = null; rerender(); }, r.name === net.room ? 'on small' : 'small'))) : null,
        h('h3', {}, L('players')), players.length ? playerCards : h('p', { class: 'stats' }, L('alone')),
        log, h('div', { class: 'row' }, h('div', { style: 'flex:1' }, chatI), btn(t('send'), say))].filter(Boolean);

      /* ---- friends ---- */
      view.push(h('h3', {}, t('friends')),
        net.requests.length ? card(h('b', {}, L('requests')), net.requests.map(n => h('div', { class: 'row' }, h('span', { style: 'flex:1' }, n), btn(L('accept'), () => run(net.request('friend_add', { name: n }))), btn(L('remove'), () => run(net.request('friend_remove', { name: n })))))) : null,
        card(net.friends.map(f => h('div', { class: 'row' }, h('span', { style: 'flex:1' }, (f.online ? '● ' : '○ ') + f.name + (f.room ? ' · ' + f.room : '')),
          f.online && f.room && f.room !== net.room ? btn(L('toRoom'), () => { goTo(f.room); rerender(); }) : null,
          f.online && f.room !== net.room ? btn(L('inviteB'), () => net.request('invite', { name: f.name }).then(() => toast(F.t('sent')), errText)) : null,
          btn(L('remove'), () => run(net.request('friend_remove', { name: f.name }))))),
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

      return view.filter(Boolean); // an absent section would otherwise print as the word "null"
    };
  };

  /* keep what the player is typing: redraw only when no field on the screen has the keyboard */
  F.multiScreen.busy = () => { const a = document.activeElement; return !!a && a.tagName === 'INPUT' && !!a.closest('#screen'); };
})();
