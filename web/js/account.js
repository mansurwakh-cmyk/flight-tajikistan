/* account.js — the profile screen (account, Google sign-in, cloud save, other players, feedback, privacy) and news. */
(function () {
  'use strict';
  const F = window.FST;
  const T = (tj, ru, en) => ({ tj, ru, en });
  F.addStrings({
    accountH: T('Ҳисоб', 'Аккаунт', 'Account'), asGuest: T('Идома чун меҳмон', 'Продолжить как гость', 'Continue as guest'), withGoogle: T('Ворид шудан бо Google', 'Войти через Google', 'Sign in with Google'), linkGoogle: T('Пайваст кардани Google', 'Привязать Google', 'Link Google'),
    offlineNote: T('Хусусиятҳои онлайн (ҳисоб, захираи абрӣ, дӯстон) ба сервери бозӣ ниёз доранд. Бе он бозӣ пурра офлайн кор мекунад ва пешрафт дар ҳамин телефон мемонад.', 'Онлайн-функциям (аккаунт, облачное сохранение, друзья) нужен игровой сервер. Без него игра полностью работает офлайн, а прогресс хранится на этом телефоне.', 'Online features (account, cloud save, friends) need a game server. Without one the game works fully offline and progress stays on this phone.'),
    otherWays: T('Роҳҳои дигар: ном ва парол, рамзи барқарорсозӣ', 'Другие способы: имя и пароль, код восстановления', 'Other ways: name and password, recovery code'), pwd: T('Парол (камаш 8 аломат)', 'Пароль (от 8 символов)', 'Password (8 or more)'), signInB: T('Ворид шудан', 'Войти', 'Sign in'), registerB: T('Қайди нав', 'Регистрация', 'Register'), recoverB: T('Барқарор кардан', 'Восстановить', 'Recover'), recCode: T('Рамзи барқарорсозӣ', 'Код восстановления', 'Recovery code'),
    g1: T('1. Дар браузер саҳифаи кушодашударо бинед ва бо Google ворид шавед.', '1. В открывшемся браузере войдите через Google.', '1. Sign in with Google on the page that opened in your browser.'), g2: T('2. Рақами 6-хонаеро, ки он саҳифа нишон медиҳад, ин ҷо нависед.', '2. Введите здесь 6 цифр, которые покажет страница.', '2. Type the 6 digits that page shows here.'), openB: T('Боз кушодани саҳифа', 'Открыть страницу ещё раз', 'Open the page again'), copyHint: T('Агар кушода нашуд, ин суроғаро дар браузер нависед:', 'Если не открылась, введите адрес в браузере:', 'If it did not open, type this address into a browser:'), confirmB: T('Тасдиқ', 'Подтвердить', 'Confirm'), cancelB: T('Бекор', 'Отмена', 'Cancel'),
    clashH: T('Ин ҳисоби Google аллакай пешрафти худро дорад. Кадомашро истифода мебаред? Дигараш нест намешавад — барои он рамзи барқарорсозӣ дода мешавад.', 'У этого аккаунта Google уже есть свой прогресс. Какой использовать? Второй не удаляется — для него выдаётся код восстановления.', 'This Google account already has progress. Which one do you want? The other is not deleted: you get a recovery code for it.'), useThis: T('Пешрафти ин телефон', 'Прогресс этого телефона', "This phone's progress"), useGoogle: T('Пешрафти Google', 'Прогресс Google', "The Google account's progress"),
    keepCode: T('РАМЗИ БАРҚАРОРСОЗӢ — навишта гиред ва ба касе надиҳед. Танҳо як бор нишон дода мешавад.', 'КОД ВОССТАНОВЛЕНИЯ — запишите и никому не давайте. Показывается один раз.', 'RECOVERY CODE — write it down and give it to nobody. It is shown only once.'), otherCode: T('Рамзи ҳисоби дигар', 'Код другого аккаунта', 'Code for the other account'), newCode: T('Рамзи нави барқарорсозӣ', 'Новый код восстановления', 'New recovery code'), noted: T('Навиштам', 'Записал', 'I wrote it down'),
    playerId: T('ID-и бозингар', 'ID игрока', 'Player ID'), country2: T('Кишвар (2 ҳарф)', 'Страна (2 буквы)', 'Country (2 letters)'), photo: T('Акс', 'Фото', 'Picture'), upload2: T('Аз галерея', 'Из галереи', 'From photos'), joined: T('Сана сохта шуд', 'Создан', 'Created'), lastIn: T('Воридшавии охирин', 'Последний вход', 'Last sign-in'), saveName: T('Нигоҳ доштани ном', 'Сохранить имя', 'Save name'),
    cloudH: T('Захираи абрӣ', 'Облачное сохранение', 'Cloud save'), syncedAt2: T('Охирин захира', 'Последнее сохранение', 'Last saved'), waiting2: T('Дар навбати фиристодан', 'Ждут отправки', 'Waiting to be sent'), saveNow: T('Ҳозир захира кардан', 'Сохранить сейчас', 'Save now'), loadCloud: T('Аз абр гирифтан', 'Загрузить из облака', 'Load cloud copy'), cloudNewer: T('Дар абр захираи дигар (аз дастгоҳи дигар) ҳаст.', 'В облаке другое сохранение (с другого устройства).', 'The cloud holds a different save (from another device).'), keepPhone: T('Ин телефонро нигоҳ дор', 'Оставить телефон', 'Keep this phone'), sure2: T('Боз ламс кунед барои тасдиқ', 'Нажмите ещё раз', 'Tap again to confirm'),
    findH: T('Бозингарони дигар', 'Другие игроки', 'Other players'), findPh: T('Ном ё FST-…', 'Имя или FST-…', 'Name or FST-…'), findB: T('Ёфтан', 'Найти', 'Find'), blockB: T('Бастан', 'Заблокировать', 'Block'), unblockB: T('Кушодан', 'Разблокировать', 'Unblock'), reportB: T('Шикоят', 'Пожаловаться', 'Report'), reportPh: T('Чӣ шуд?', 'Что случилось?', 'What happened?'), sent: T('Фиристода шуд', 'Отправлено', 'Sent'), blockedH: T('Басташуда', 'Заблокированные', 'Blocked'),
    feedbackH: T('Фикр ва хатогиҳо', 'Отзыв и ошибки', 'Feedback and bugs'), feedbackPh: T('Чӣ кор накард ё чӣ пешниҳод доред?', 'Что не работает или что предлагаете?', 'What is broken, or what would you add?'), sendFb: T('Фиристодан ба сохтакорон', 'Отправить разработчикам', 'Send to the developers'),
    privacyH: T('Махфият', 'Конфиденциальность', 'Privacy'), privacy: T('Сервер нигоҳ медорад: ID, ном, акс ва кишваре, ки худатон гузоштед, почтаи Google (агар пайваст кунед), пешрафти бозӣ, парвозҳо ва вақти воридшавӣ. Пароли Google-ро бозӣ ва админҳо ҳеҷ гоҳ намебинанд. Гузоришҳои хатогӣ ном ё ID надоранд.', 'Сервер хранит: ID, имя, картинку и страну, которые вы указали, почту Google (если привяжете), прогресс, полёты и время входа. Пароль Google ни игра, ни администраторы не видят. Отчёты об ошибках не содержат имени или ID.', 'The server keeps: your ID, the name, picture and country you set, your Google email (if linked), progress, flights and sign-in times. Neither the game nor administrators ever see your Google password. Error reports carry no name or ID.'),
    signOutB: T('Баромадан аз ҳисоб', 'Выйти из аккаунта', 'Sign out'), deleteB: T('Нест кардани ҳисоб', 'Удалить аккаунт', 'Delete account'), deletePh: T('Барои тасдиқ номи худро нависед', 'Для подтверждения впишите своё имя', 'Type your name to confirm'), signedIn2: T('Пайваст', 'На связи', 'Connected'), notSigned: T('Ворид нашудаед', 'Вы не вошли', 'Not signed in'), willSync: T('Пешрафти ин телефон ба ҳисоби шумо тааллуқ дорад ва баъди пайвастшавӣ фиристода мешавад.', 'Прогресс на телефоне принадлежит вашему аккаунту и отправится после подключения.', 'The progress on this phone belongs to your account and is sent when you reconnect.'), reconnect: T('Аз нав пайваст шудан', 'Подключиться', 'Reconnect'),
    newsH: T('ХАБАРҲО', 'НОВОСТИ', 'NEWS'), noNews: T('Ҳоло хабар нест', 'Новостей пока нет', 'No news yet'),
    localKept: T('Пешрафти ин телефон нигоҳ дошта шуд; ҳоло пешрафти ҳисоб нишон дода мешавад', 'Прогресс телефона сохранён отдельно; показан прогресс аккаунта', "This phone's own progress was set aside; showing the account's"), txRejected: T('Сервер баъзе амалиётро қабул накард', 'Сервер не принял часть операций', 'The server refused some transactions'), cloudConflict: T('Захираи абрӣ фарқ мекунад — ба ПРОФИЛ дароед', 'Облачное сохранение отличается — откройте ПРОФИЛЬ', 'The cloud save differs: open PROFILE'), cloudSaved: T('Дар абр захира шуд', 'Сохранено в облаке', 'Saved to the cloud'), cloudLoaded: T('Захираи абрӣ бор шуд', 'Облачное сохранение загружено', 'Cloud save loaded'), noCloud: T('Дар абр захира нест', 'В облаке нет сохранения', 'No cloud save'), signedOut: T('Аз ҳисоб баромадед. Пешрафт дар ҳисоб ва телефон мондааст.', 'Вы вышли. Прогресс остался в аккаунте и на телефоне.', 'Signed out. Progress stays in the account and on this phone.'), accountDeleted: T('Ҳисоб нест карда шуд', 'Аккаунт удалён', 'Account deleted'), invitedYou: T('шуморо ба ҳуҷра даъват кард (МУЛТИПЛЕЕР)', 'зовёт в комнату (МУЛЬТИПЛЕЕР)', 'invites you to a room (MULTIPLAYER)'),
    e_badUrl: T('Суроғаи сервер нодуруст аст (https://…)', 'Неверный адрес сервера (https://…)', 'Wrong server address (https://…)'), e_unreachable: T('Сервер дастрас нест', 'Сервер недоступен', 'Server unreachable'), e_offline: T('Пайваст нест', 'Нет соединения', 'Not connected'), e_timeout: T('Сервер ҷавоб надод', 'Сервер не ответил', 'The server did not answer'), e_badName: T('Ном: 3–20 аломат', 'Имя: 3–20 символов', 'Name: 3–20 characters'), e_weakPassword: T('Парол камаш 8 аломат', 'Пароль от 8 символов', 'Password needs 8 characters'), e_nameTaken: T('Ин ном банд аст', 'Имя занято', 'That name is taken'), e_wrongPassword: T('Ном ё парол нодуруст', 'Неверное имя или пароль', 'Wrong name or password'), e_badToken: T('Аз нав ворид шавед', 'Войдите заново', 'Please sign in again'), e_tooManyAttempts: T('Кӯшишҳо зиёд, баъдтар', 'Слишком много попыток, позже', 'Too many attempts, try later'), e_tooSoon: T('Каме интизор шавед', 'Подождите немного', 'Wait a moment'), e_badCode: T('Рамз нодуруст', 'Неверный код', 'Wrong code'), e_suspended: T('Ин ҳисоб муваққатан баста шудааст', 'Аккаунт заблокирован', 'This account is suspended'), e_kicked: T('Сервер пайвастро қатъ кард', 'Сервер разорвал соединение', 'The server closed the connection'), e_googleNotConfigured: T('Google дар ин сервер ҳанӯз танзим нашудааст', 'Google на этом сервере ещё не настроен', 'Google sign-in is not set up on this server'), e_linkExpired: T('Пайванд кӯҳна шуд, аз нав оғоз кунед', 'Ссылка устарела, начните заново', 'The link expired, start again'), e_linkPending: T('Аввал дар браузер ворид шавед', 'Сначала войдите в браузере', 'Sign in in the browser first'), e_wrongPin: T('Рақам нодуруст', 'Неверные цифры', 'Wrong number'), e_otherGoogle: T('Ин ҳисоб бо Google-и дигар пайваст аст', 'Аккаунт привязан к другому Google', 'This account is linked to another Google account'), e_googleUnavailable: T('Google дастрас нест', 'Google недоступен', 'Google is unreachable'), e_badImage: T('Акс мувофиқ нест', 'Картинка не подходит', 'That picture does not work'), e_noSuchPlayer: T('Чунин бозингар нест', 'Такого игрока нет', 'No such player'), e_blocked: T('Аввал аз басташудаҳо бароред', 'Сначала разблокируйте', 'Unblock first'), e_confirmName: T('Ном мувофиқ наомад', 'Имя не совпало', 'The name does not match'), e_notAllowed: T('Иҷозат нест', 'Нет прав', 'Not allowed'), e_tooMany: T('Маҳдудият пур шуд', 'Достигнут предел', 'Limit reached'), e_server: T('Хатои сервер', 'Ошибка сервера', 'Server error')
  });
  const AVATARS = { plane: '✈️', mountain: '🏔', eagle: '🦅', star: '⭐', globe: '🌍', heli: '🚁' };
  const errText = e => { const k = 'e_' + e.message, v = F.t(k); return v === k ? F.t('e_server') : v; };
  F.errText = errText;

  F.accountScreen = function (ctx) {
    const { h, btn, field, header, show, rerender, persist, toast, t, save, localProfile } = ctx;
    const net = F.net, O = F.online;
    const draft = { password: '', code: '', pin: '', find: '', report: '', feedback: '', del: '', name: null, country: null };
    let other = null, more = false, armed = '';
    const fail = e => { toast(errText(e)); rerender(); };
    const run = p => p.then(() => rerender(), fail);
    const input = (key, attrs) => { const i = h('input', Object.assign({ value: draft[key] == null ? '' : draft[key], autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off' }, attrs)); i.oninput = () => { draft[key] = i.value; }; return i; };
    const card = (...kids) => h('div', { class: 'card' }, ...kids);
    const twice = (key, label, fn, cls) => btn(armed === key ? t('sure2') : label, () => { if (armed !== key) { armed = key; return rerender(); } armed = ''; fn(); }, cls);
    const when = v => (v ? new Date(v).toLocaleDateString(F.lang === 'en' ? 'en-GB' : 'ru-RU') : '—');
    const avatar = (v, size) => {
      const style = `width:${size}px;height:${size}px;font-size:${size * 0.6}px`;
      if (v && /^data:image\/(jpeg|png);base64,/.test(v)) return h('img', { class: 'avatar', src: v, style, alt: '' });
      return h('span', { class: 'avatar', style }, AVATARS[String(v || '').slice(7)] || '👨‍✈️');
    };

    /* shrink a chosen photo to a small square before it is sent */
    function pickPhoto() {
      const f = h('input', { type: 'file', accept: 'image/*' });
      f.onchange = () => {
        const file = f.files && f.files[0]; if (!file) return;
        const img = new Image(), url = URL.createObjectURL(file);
        img.onload = () => {
          const c = document.createElement('canvas'); c.width = c.height = 128; const s = Math.min(img.width, img.height);
          c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 128, 128); URL.revokeObjectURL(url);
          setProfile({ avatar: c.toDataURL('image/jpeg', 0.8) });
        };
        img.onerror = () => toast(t('e_badImage')); img.src = url;
      };
      f.click();
    }
    const setProfile = change => run(net.request('set_profile', change).then(r => { net.account.me = r.me; if (change.name) { net.account.name = r.me.name; save().mp.name = save().mp.account = r.me.name; persist(); draft.name = null; } }));

    function codeCard() {
      const r = O.recovery; if (!r) return null;
      return card(h('h3', {}, t('keepCode')), r.other ? h('p', {}, t('otherCode') + ': ' + r.id) : h('p', {}, t('playerId') + ': ' + r.id), h('div', { class: 'code' }, r.code), btn(t('noted'), () => { O.recovery = null; rerender(); }, 'gold'));
    }
    function googleCard() {
      const l = O.linking; if (!l) return null;
      const finish = use => O.googleFinish(draft.pin, use).then(r => { if (r && r.conflict) O.clash = r.conflict; else { O.clash = null; draft.pin = ''; } rerender(); }, fail);
      if (O.clash) {
        const side = (x, label, use) => h('div', { class: 'card' }, h('h3', {}, label), h('p', {}, x.id + ' · ' + x.name), h('p', {}, t('money') + ': $' + Math.round(x.money || 0).toLocaleString('en-US') + ' · ' + t('ownedAc') + ': ' + x.owned), h('p', {}, t('flightsDone') + ': ' + x.flights + ' · ' + t('level') + ' ' + x.level), h('p', {}, t('lastIn') + ': ' + when(x.lastLogin)), btn(t('confirmB'), () => finish(use), 'gold'));
        return card(h('p', {}, t('clashH')), h('div', { class: 'cards' }, side(O.clash.mine, t('useThis'), 'device'), side(O.clash.theirs, t('useGoogle'), 'google')), btn(t('cancelB'), () => { O.clash = null; O.googleCancel(); }));
      }
      return card(h('h3', {}, 'Google'), h('p', {}, t('g1')), h('div', { class: 'row' }, btn(t('openB'), () => O.openPage(l.url))), h('p', {}, t('copyHint')), h('div', { class: 'url' }, l.url), h('p', {}, t('g2')),
        h('div', { class: 'row' }, h('div', { style: 'max-width:160px' }, input('pin', { inputmode: 'numeric', maxlength: 6, placeholder: '000000' })), btn(t('confirmB'), () => finish(), 'gold'), btn(t('cancelB'), () => O.googleCancel())));
    }
    function serverField() {
      if (F.config.server) return null;
      const i = h('input', { value: save().mp.url || '', placeholder: 'https://…', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off' }); i.onchange = () => { save().mp.url = i.value.trim(); persist(true); O.fetchCatalog(); rerender(); };
      return field(t('server'), i);
    }
    function signedOutCards() {
      const s = save(), has = !!O.base();
      const nameI = h('input', { value: s.mp.name, maxlength: 20, placeholder: 'Pilot', autocapitalize: 'off', autocomplete: 'off' }); nameI.oninput = () => { s.mp.name = nameI.value; persist(true); };
      return [card(h('h3', {}, t('accountH') + ' · ' + (net.status === 'connecting' ? '…' : t('notSigned'))), has ? null : h('p', {}, t('offlineNote')), s.owner ? h('p', {}, s.owner + ' · ' + t('willSync')) : null,
        serverField(), field(t('nick'), nameI),
        h('div', { class: 'row', style: 'margin-top:6px' }, s.mp.token ? btn(t('reconnect'), () => run(O.connect('resume')), 'gold', !has) : btn(t('asGuest'), () => run(O.connect('guest')), 'gold', !has), btn(t('withGoogle'), () => run(O.googleStart()), '', !has), btn(more ? '▴' : '▾ ' + t('otherWays'), () => { more = !more; rerender(); }, 'small')),
        more ? h('div', {}, h('div', { class: 'row' }, h('div', { style: 'flex:1' }, input('password', { type: 'password', maxlength: 100, placeholder: t('pwd') })), btn(t('signInB'), () => run(O.connect('login', { password: draft.password }).then(() => { draft.password = ''; })), '', !has), btn(t('registerB'), () => run(O.register(s.mp.name, draft.password).then(() => { draft.password = ''; })), '', !has)),
          h('div', { class: 'row' }, h('div', { style: 'flex:1' }, input('code', { maxlength: 24, placeholder: t('recCode') })), btn(t('recoverB'), () => run(O.connect('recover', { code: draft.code }).then(() => { draft.code = ''; })), '', !has))) : null)];
    }
    function signedInCards() {
      const a = net.account, me = a.me, s = save(), pending = ((s.queues || {})[s.owner] || []).length;
      const row = (k, v) => h('tr', {}, h('td', {}, t(k)), h('td', {}, v));
      const profileCard = card(h('div', { class: 'row' }, avatar(me.avatar, 56), h('div', {}, h('h2', {}, me.name), h('div', { class: 'tag real' }, me.id), ' ', me.role !== 'player' ? h('span', { class: 'tag' }, me.role.toUpperCase()) : null)),
        h('table', {}, row('joined', when(me.joined)), row('lastIn', when(me.lastLogin)), row('accountH', (me.google ? 'Google ✓ ' + (me.email || '') : 'Google —') + (me.password ? ' · 🔑' : ''))),
        h('div', { class: 'row' }, h('div', { style: 'flex:1' }, input('name', { value: draft.name == null ? me.name : draft.name, maxlength: 20 })), btn(t('saveName'), () => { if (draft.name && draft.name !== me.name) setProfile({ name: draft.name }); })),
        field(t('country2'), (() => { const i = h('input', { value: me.country || '', maxlength: 2, placeholder: 'TJ', autocapitalize: 'characters' }); i.onchange = () => setProfile({ country: i.value.trim().toUpperCase() }); return i; })()),
        field(t('photo'), h('div', { class: 'row' }, Object.keys(AVATARS).map(k => btn(AVATARS[k], () => setProfile({ avatar: 'preset:' + k }), me.avatar === 'preset:' + k ? 'on small' : 'small')), btn(t('upload2'), pickPhoto, 'small'))),
        h('div', { class: 'row' }, me.google ? null : btn(t('linkGoogle'), () => run(O.googleStart()), 'gold'), twice('code', t('newCode'), () => run(net.request('recovery_code').then(r => { O.recovery = { code: r.code, id: me.id }; })))));
      const cloudCard = card(h('h3', {}, t('cloudH')), h('p', {}, t('syncedAt2') + ': ' + (O.syncedAt ? new Date(O.syncedAt).toLocaleTimeString() : (s.sync[s.owner] ? 'v' + s.sync[s.owner] : '—'))), pending ? h('p', {}, t('waiting2') + ': ' + pending) : null,
        O.conflict ? h('div', {}, h('p', { style: 'color:var(--gold)' }, t('cloudNewer')), h('div', { class: 'row' }, twice('keep', t('keepPhone'), () => run(O.keepDevice())), twice('take', t('loadCloud'), () => run(O.download()), 'gold')))
          : h('div', { class: 'row' }, btn(t('saveNow'), () => run(O.upload(true)), 'gold'), twice('load', t('loadCloud'), () => run(O.download()))));
      const found = other ? h('div', {}, h('div', { class: 'row' }, avatar(other.avatar, 40), h('div', {}, h('b', {}, (other.online ? '● ' : '○ ') + other.name), h('div', {}, other.id + (other.country ? ' · ' + other.country : '')))),
        h('p', {}, t('level') + ' ' + other.level + ' · ' + t('flightsDone') + ': ' + other.flights + ' · ' + Math.round(other.minutes / 60) + ' h · ' + other.km + ' km'), h('p', {}, t('ownedAc') + ': ' + other.owned.map(id => F.getAircraft(id).name).join(', ') + (other.company ? ' · ' + other.company : '')),
        other.id !== me.id ? h('div', { class: 'row' }, btn(t('addFriend'), () => run(net.request('friend_add', { name: other.name }))), net.blocked.includes(other.name) ? btn(t('unblockB'), () => run(net.request('unblock', { name: other.name }).then(r => { net.blocked = r.blocked; }))) : twice('block', t('blockB'), () => run(net.request('block', { name: other.name }).then(r => { net.blocked = r.blocked; net.friends = r.friends; })))) : null,
        other.id !== me.id ? h('div', { class: 'row' }, h('div', { style: 'flex:1' }, input('report', { maxlength: 500, placeholder: t('reportPh') })), btn(t('reportB'), () => run(net.request('report_player', { name: other.name, text: draft.report }).then(() => { draft.report = ''; toast(t('sent')); })))) : null) : null;
      const findCard = card(h('h3', {}, t('findH')), h('div', { class: 'row' }, h('div', { style: 'flex:1' }, input('find', { maxlength: 20, placeholder: t('findPh') })), btn(t('findB'), () => run(net.request('profile', { name: draft.find.trim() }).then(r => { other = r.profile; })))), found,
        net.blocked.length ? h('div', {}, h('small', {}, t('blockedH')), net.blocked.map(n => h('div', { class: 'row' }, h('span', { style: 'flex:1' }, n), btn(t('unblockB'), () => run(net.request('unblock', { name: n }).then(r => { net.blocked = r.blocked; })), 'small')))) : null);
      const endCard = card(h('h3', {}, t('accountH')), h('div', { class: 'row' }, btn(t('signOutB'), () => run(O.signOut()))),
        me.role === 'super' ? null : h('div', { class: 'row', style: 'margin-top:6px' }, h('div', { style: 'flex:1' }, input('del', { maxlength: 20, placeholder: t('deletePh') })), twice('delete', t('deleteB'), () => run(O.deleteAccount(draft.del)))));
      return [profileCard, cloudCard, findCard, endCard];
    }
    function feedbackCard() {
      const box = h('textarea', { maxlength: 1000, rows: 3, placeholder: t('feedbackPh') }); box.value = draft.feedback; box.oninput = () => { draft.feedback = box.value; };
      return card(h('h3', {}, t('feedbackH')), box, btn(t('sendFb'), () => { if (draft.feedback.trim().length < 3) return; run(O.feedback(draft.feedback).then(() => { draft.feedback = ''; toast(t('sent')); })); }, '', !O.base()), h('h3', {}, t('privacyH')), h('p', {}, t('privacy')));
    }

    const view = function () {
      const signed = !!net.account && net.status === 'online';
      return [header(t('profileM')), codeCard(), googleCard(), h('div', { class: 'cards' }, signed ? signedInCards() : signedOutCards()), ...localProfile(), h('div', { class: 'cards', style: 'margin-top:8px' }, feedbackCard())].filter(Boolean);
    };
    view.news = function () {
      const items = O.news(); O.markRead();
      return [header(t('newsH')), items.length ? h('div', { class: 'cards' }, items.map(n => card(h('small', {}, when(n.created) + ' · ' + n.kind), h('h3', {}, n.title), h('p', { class: 'newsBody' }, n.body)))) : h('p', {}, t('noNews'))];
    };
    return view;
  };
})();
