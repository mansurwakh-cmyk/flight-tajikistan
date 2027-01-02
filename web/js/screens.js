/* screens.js — version 2.00 menus: main menu, showroom, airlines, company management, career, missions, profile. */
(function () {
  'use strict';
  const F = window.FST, geo = F.geo;
  const T = (tj, ru, en) => ({ tj, ru, en });
  F.addStrings({
    showroom: T('ТОЛОРИ ҲАВОПАЙМОҲО', 'АНГАР САМОЛЁТОВ', 'AIRCRAFT SHOWROOM'), manage: T('ИДОРАИ ШИРКАТ', 'УПРАВЛЕНИЕ КОМПАНИЕЙ', 'AIRLINE MANAGEMENT'), missionsM: T('МИССИЯҲО', 'МИССИИ', 'MISSIONS'), profileM: T('ПРОФИЛ', 'ПРОФИЛЬ', 'PROFILE'),
    version: T('Версияи', 'Версия', 'Version'), about: T('Дар бораи бозӣ', 'Об игре', 'About'),
    aboutText: T('Симулятори парвоз бо харитаи Тоҷикистон. Номи ширкатҳо воқеӣ аст. Рамзҳо ва рангҳои ҳавопаймоҳо тарҳи хаёлӣ мебошанд, ба ҷуз ранги Somon Air, ки аз рӯи расми намунавӣ кашида шудааст (маводи расмии ширкат нест). Шакли ҳавопаймоҳо ва нишондиҳандаҳо тақрибӣ мебошанд.',
      'Авиасимулятор с картой Таджикистана. Названия авиакомпаний настоящие. Эмблемы и окраски вымышленные, кроме окраски Somon Air: она нарисована по картинке-образцу (это не официальный материал компании). Формы и характеристики самолётов приближённые.',
      'A flight simulator set over Tajikistan. Airline names are real. Emblems and liveries are invented, except the Somon Air paint, which is drawn after a reference picture (it is not an official company asset). Aircraft shapes and figures are approximate.'),
    preview: T('Намоиш', 'Обзор', 'Preview'), customize: T('Ранг ва тарҳ', 'Окраска', 'Customise'), maker: T('Истеҳсолкунанда', 'Производитель', 'Manufacturer'), paxCap: T('Мусофирон', 'Пассажиры', 'Passengers'), maxRange: T('Масофаи парвоз', 'Дальность', 'Range'),
    cruiseSpd: T('Суръати крейсерӣ', 'Крейсерская скорость', 'Cruise speed'), maxAlt: T('Баландии максималӣ', 'Потолок', 'Max altitude'), fuelCap: T('Ғунҷоиши сӯзишворӣ', 'Запас топлива', 'Fuel capacity'), buyPrice: T('Нарх', 'Цена', 'Price'), status: T('Ҳолат', 'Статус', 'Status'),
    notOwned: T('Харида нашудааст', 'Не куплен', 'Not owned'), runway: T('Хати парвоз', 'Полоса', 'Runway'), condition: T('Ҳолати техникӣ', 'Техсостояние', 'Condition'),
    v_orbit: T('360°', '360°', '360°'), v_front: T('Пеш', 'Спереди', 'Front'), v_rear: T('Ақиб', 'Сзади', 'Rear'), v_left: T('Чап', 'Слева', 'Left'), v_right: T('Рост', 'Справа', 'Right'), v_wing: T('Бол', 'Крыло', 'Wing'), v_engine: T('Муҳаррик', 'Двигатель', 'Engine'), v_gear: T('Шасси', 'Шасси', 'Gear'), v_cockpit: T('Кабина', 'Кабина', 'Cockpit'), v_cabin: T('Салон', 'Салон', 'Cabin'),
    regNo: T('Рақами қайд', 'Бортовой номер', 'Registration'), liveryOf: T('Ливреяи ширкат', 'Ливрея компании', 'Airline livery'), styleL: T('Нақши тана', 'Рисунок фюзеляжа', 'Body design'), tailL: T('Тарҳи дум', 'Рисунок хвоста', 'Tail design'), emblemL: T('Логотип', 'Эмблема', 'Emblem'), saveB: T('Нигоҳ доштан', 'Сохранить', 'Save'), defaultB: T('Ранги ширкат', 'Как у компании', 'Company paint'), saved: T('Нигоҳ дошта шуд', 'Сохранено', 'Saved'),
    st_stripe: T('Хат', 'Полоса', 'Stripe'), st_belly: T('Шикам', 'Низ', 'Belly'), st_wave: T('Мавҷ', 'Волна', 'Wave'), st_sweep: T('Моил', 'Диагональ', 'Sweep'), tl_emblem: T('Рамз', 'Эмблема', 'Emblem'), tl_bands: T('Тасмаҳо', 'Ленты', 'Bands'), tl_fade: T('Гузариш', 'Градиент', 'Fade'), tl_peaks: T('Қуллаҳо', 'Горы', 'Peaks'),
    fleet: T('Парки ҳавопаймоҳо', 'Парк самолётов', 'Fleet'), inHangar: T('Дар толор', 'В ангаре', 'View in hangar'), createAl: T('Сохтани ширкати нав', 'Создать авиакомпанию', 'Create an airline'), create: T('Сохтан', 'Создать', 'Create'), remove: T('Нест кардан', 'Удалить', 'Delete'), country: T('Давлат', 'Страна', 'Country'),
    wallet: T('Ҳамён', 'Кошелёк', 'Wallet'), service: T('Таъмир', 'Обслужить', 'Service'), needService: T('Ҳавопаймо ба таъмир ниёз дорад', 'Самолёту нужно обслуживание', 'This aircraft needs maintenance'), perDay: T('дар як рӯз', 'в день', 'per day'), schedule: T('Ҷадвали парвозҳо', 'Расписание', 'Flight schedule'), hubs: T('Васеъкунии ширкат', 'Расширение компании', 'Company expansion'), emptyFleet: T('Ҳанӯз ҳавопаймо нест', 'Самолётов пока нет', 'No aircraft yet'),
    needLvl: T('Аз сатҳи', 'С уровня', 'From level'), newMissions: T('Супоришҳои нав аз админ', 'Новые задания от админа', 'New missions from the admin'), certs: T('Зинаҳои карера ва шаҳодатномаҳо', 'Этапы карьеры и сертификаты', 'Career stages and certificates'), cert: T('Шаҳодатнома гирифтед', 'Получен сертификат', 'Certificate earned'),
    nick: T('Лақаб', 'Никнейм', 'Nickname'), hours: T('Соатҳои парвоз', 'Налёт, часов', 'Flight hours'), flightsDone: T('Парвозҳои анҷомёфта', 'Выполнено полётов', 'Completed flights'), travelled: T('Масофаи тайшуда', 'Пройдено', 'Distance travelled'), ownedAc: T('Ҳавопаймоҳои ман', 'Мои самолёты', 'Owned aircraft'), ownedAl: T('Ширкатҳои ман', 'Мои авиакомпании', 'Owned airlines'), rank: T('Унвон', 'Звание', 'Rank'), nextLvl: T('То сатҳи навбатӣ', 'До следующего уровня', 'To next level'),
    discovery: T('Кашфи ҷаҳон', 'Открытие мира', 'World discovery'), countriesD: T('Кишварҳо', 'Страны', 'Countries'), citiesD: T('Шаҳрҳо', 'Города', 'Cities'), cargoCap: T('Бор', 'Груз', 'Cargo'),
    safety: T('Омори парвоз ва бехатарӣ', 'Статистика и безопасность', 'Record and safety'), landingsN: T('Фурудҳо', 'Посадки', 'Landings'), avgScore: T('Баҳои миёна', 'Средняя оценка', 'Average score'), softN: T('Фурудҳои нарм', 'Мягкие посадки', 'Soft landings'), crashesN: T('Садамаҳо', 'Крушения', 'Crashes'), emergN: T('Фуруди фавқулодда', 'Аварийные посадки', 'Emergency landings'), longestD: T('Парвози дарозтарин', 'Самый дальний полёт', 'Longest flight'), safetyR: T('Баҳои бехатарӣ', 'Рейтинг безопасности', 'Safety rating'),
    report: T('Ҳисоботи молиявӣ', 'Финансовый отчёт', 'Financial report'), demandD: T('Талабот', 'Спрос', 'Demand'),
    cat_boeing: T('BOEING', 'BOEING', 'BOEING'), cat_airbus: T('AIRBUS', 'AIRBUS', 'AIRBUS'), cat_regional: T('МИНТАҚАВӢ', 'РЕГИОНАЛЬНЫЕ', 'REGIONAL')
  });
  const category = a => a.maker === 'Boeing' ? 'boeing' : a.maker === 'Airbus' ? 'airbus' : 'regional';
  const PREFIX = { TJ: 'EY-', UZ: 'UK', TR: 'TC-', AE: 'A6-', QA: 'A7-', DE: 'D-A', GB: 'G-', FR: 'F-G', SG: '9V-', RU: 'RA-', KZ: 'P4-', CN: 'B-', KR: 'HL-', SA: 'HZ-', NL: 'PH-', CH: 'HB-', JP: 'JA', AU: 'VH-', CA: 'C-F', US: 'N' };
  function regFor(al, acId) {
    const own = al.id === 'somon' && F.SOMON_FLEET.find(x => x.ac === acId); if (own) return own.reg;
    let h = 2166136261; for (const c of al.id + acId) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    let s = ''; for (let i = 0; i < 3; i++) { s += 'ABCDEFGHJKLMNPRSTUVWXYZ'[h % 23]; h = Math.floor(h / 23); }
    return (PREFIX[al.cc] || 'EY-') + s;
  }

  F.screens = function (api) {
    const { h, btn, select, field, header, show, rerender, persist, toast, money, t, L, tx } = api;
    const save = () => api.save();
    const level = () => api.level();
    const rankName = () => L(F.career.rank(level()).name);
    const condition = id => save().condition[id] == null ? 100 : save().condition[id];
    const serviceCost = spec => Math.round(spec.price * 0.00001 * (100 - condition(spec.id)));

    function airlines() {
      const m = save().mansur, base = F.airlines.find(a => a.id === 'mansur');
      const mine = Object.assign({}, base, { name: m.name, code: m.code, c1: m.c1, c2: m.c2, shape: m.shape, style: m.style || base.style, tail: m.tail || base.tail, fleet: save().owned.slice() });
      return [mine, ...F.airlines.filter(a => a.id !== 'mansur'), ...save().custom];
    }
    const airlineById = id => airlines().find(a => a.id === id) || airlines()[0];
    /* the paint an aircraft flies with: the airline's colours, unless the player saved a design for this type */
    function liveryFor(acId, airlineId, draft) {
      const p = draft || save().paint[acId], al = airlineById(p && p.airline || airlineId || save().airline);
      const lv = { name: al.name, code: al.code, c1: al.c1, c2: al.c2, shape: al.shape, style: al.style, tail: al.tail, reg: regFor(al, acId) };
      if (p) for (const k of ['c1', 'c2', 'shape', 'style', 'tail', 'reg']) if (p[k]) lv[k] = p[k];
      return lv;
    }

    const logoCanvas = (al, size) => { const c = h('canvas', { width: 96, height: 96, style: `width:${size || 44}px;height:${size || 44}px;border-radius:9px;flex:none` }); F.drawLogo(c.getContext('2d'), 96, al); return c; };
    const colorInput = (value, fn) => { const i = h('input', { type: 'color', value }); i.onchange = () => fn(i.value); return i; };
    const textInput = (value, max, fn, extra) => { const i = h('input', Object.assign({ value, maxlength: max }, extra || {})); i.onchange = () => fn(i.value.trim()); return i; };
    const choices = (list, cur, label, fn) => h('div', { class: 'row' }, list.map(x => btn(label(x), () => fn(x), cur === x ? 'on small' : 'small')));

    /* ---------- showroom ---------- */
    const sr = { id: null, airline: null, draft: null, preview: 0, shown: '' };
    function closeShowroom() { clearInterval(sr.preview); sr.preview = 0; sr.draft = null; sr.shown = ''; if (F.showroom.active) F.showroom.close(); }
    function showroom(arg) {
      if (arg) { if (arg.ac) sr.id = arg.ac; sr.airline = arg.airline || null; sr.draft = null; }
      if (!sr.id) sr.id = save().selected;
      const a = F.getAircraft(sr.id), own = save().owned.includes(a.id), rented = save().rented.includes(a.id), sel = save().selected === a.id;
      const lv = liveryFor(a.id, sr.airline || save().airline, sr.draft || (sr.airline ? {} : null));
      const key = a.id + JSON.stringify(lv);
      if (key !== sr.shown || !F.showroom.active) { sr.shown = key; F.showroom.show(a.id, lv, save().settings.quality); }

      const list = h('div', { class: 'sr-list' });
      list.append(h('small', {}, 'SOMON AIR'));
      for (const f of F.SOMON_FLEET) list.append(btn((save().owned.includes(f.ac) ? '★ ' : '') + F.getAircraft(f.ac).name.replace('Boeing ', '') + ' · ' + f.reg, () => { sr.id = f.ac; sr.airline = 'somon'; sr.draft = null; rerender(); }, sr.airline === 'somon' && f.ac === a.id ? 'on somon' : 'somon'));
      for (const cat of ['boeing', 'airbus', 'regional']) {
        list.append(h('small', {}, t('cat_' + cat)));
        for (const x of F.aircraft.filter(x => category(x) === cat && (!x.hidden || save().owned.includes(x.id)))) list.append(btn((save().owned.includes(x.id) ? '★ ' : '') + x.name.replace(/^(Boeing|Airbus) /, ''), () => { sr.id = x.id; sr.airline = null; sr.draft = null; rerender(); }, x.id === a.id && sr.airline !== 'somon' ? 'on' : ''));
      }
      setTimeout(() => { const on = list.querySelector('.on'); if (on) list.scrollTop = on.offsetTop - list.clientHeight / 2; }, 0);
      const views = h('div', { class: 'sr-views' }, F.showroom.VIEWS.map(v => btn(t('v_' + v), () => { F.showroom.view(v); markView(views, v); }, F.showroom.current() === v ? 'on' : '')));

      const row = (k, v) => h('tr', {}, h('td', {}, t(k)), h('td', {}, v));
      const info = h('div', { class: 'sr-info panel2' }, h('h2', {}, a.name),
        h('table', {}, row('maker', a.maker), a.cargo ? row('cargoCap', (a.cargo / 1000) + ' t') : row('paxCap', String(a.seats)), row('maxRange', a.range.toLocaleString('en-US') + ' km'), row('cruiseSpd', Math.round(a.cruise * 3.6) + ' km/h'), row('maxAlt', a.ceil.toLocaleString('en-US') + ' m'),
          row('fuelCap', a.fuelMax.toLocaleString('en-US') + ' kg'), row('runway', '≥ ' + a.minRwy + ' m'), row('buyPrice', money(a.price)), row('status', own ? t('own') : rented ? t('rented') : t('notOwned')), own ? row('condition', Math.round(condition(a.id)) + '%') : null),
        h('div', { class: 'row' }, btn('▶ ' + t('preview'), startPreview), btn(sel && (sr.airline !== 'somon' || (save().paint[a.id] || {}).airline === 'somon') ? '✓ ' + t('selected') : t('select'), () => { save().selected = a.id; if (sr.airline === 'somon') save().paint[a.id] = { airline: 'somon' }; persist(); rerender(); }, sel && (sr.airline !== 'somon' || (save().paint[a.id] || {}).airline === 'somon') ? 'on' : ''),
          own ? btn(t('sell') + ' ' + money(a.price * 0.7), () => { tx({ t: 'sell', ac: a.id }); rerender(); })
            : btn(t('buy'), () => { tx({ t: 'buy', ac: a.id }); rerender(); }, 'gold', a.hidden),
          !own && !rented ? btn(t('rent') + ' ' + money(a.price * 0.0009), () => api.rent(a)) : null,
          btn('🎨 ' + t('customize'), () => { const cur = save().paint[a.id]; sr.draft = Object.assign({}, cur || { airline: sr.airline || save().airline }); rerender(); })));

      let side = info;
      if (sr.draft) {
        const d = sr.draft, set = (k, v) => { d[k] = v; rerender(); };
        side = h('div', { class: 'sr-info panel2' }, h('h2', {}, '🎨 ' + a.name),
          field(t('liveryOf'), select(d.airline || save().airline, airlines().map(x => [x.id, x.name]), v => { sr.draft = { airline: v, reg: d.reg }; rerender(); })),
          field(t('colors'), h('div', { class: 'row' }, colorInput(lv.c1, v => set('c1', v)), colorInput(lv.c2, v => set('c2', v)))),
          field(t('styleL'), choices(F.LIVERY_STYLES, lv.style, x => t('st_' + x), v => set('style', v))),
          field(t('tailL'), choices(F.TAIL_STYLES, lv.tail, x => t('tl_' + x), v => set('tail', v))),
          field(t('emblemL'), choices(F.EMBLEMS, lv.shape, x => emblemIcon(x), v => set('shape', v))),
          field(t('regNo'), textInput(lv.reg, 8, v => set('reg', v.toUpperCase()))),
          h('div', { class: 'row' }, btn(t('saveB'), () => { save().paint[a.id] = Object.assign({}, d); persist(); toast(t('saved')); sr.draft = null; rerender(); }, 'gold'),
            btn(t('defaultB'), () => { delete save().paint[a.id]; persist(); sr.draft = null; rerender(); }), btn('✕', () => { sr.draft = null; rerender(); })));
      }
      return [h('div', { class: 'sr-top' }, btn('‹ ' + t('back'), () => show('home')), h('h2', {}, t('showroom')), h('span', { class: 'tag' }, lv.name + ' · ' + lv.reg), h('div', { class: 'stats' }, t('money') + ': ', h('b', {}, money(save().money)))), list, side, views,
        h('button', { class: 'sr-exit', on: stopPreview }, '✕')];
    }
    const emblemIcon = x => ({ mountain: '⛰', sun: '☀', ring: '◎', wing: '➶', star: '★', crescent: '☾', wave: '≋', diamond: '◆' })[x];
    const markView = (bar, v) => [...bar.children].forEach((b, i) => b.classList.toggle('on', F.showroom.VIEWS[i] === v));
    function startPreview() {
      const root = document.getElementById('screen'); root.classList.add('previewing');
      const tour = ['orbit', 'front', 'left', 'engine', 'gear', 'wing', 'rear', 'cockpit', 'cabin']; let i = 0;
      F.showroom.view(tour[0]); clearInterval(sr.preview);
      sr.preview = setInterval(() => { i = (i + 1) % tour.length; F.showroom.view(tour[i]); }, 4500);
    }
    function stopPreview() { clearInterval(sr.preview); sr.preview = 0; document.getElementById('screen').classList.remove('previewing'); F.showroom.view('orbit'); }

    /* ---------- airlines ---------- */
    const newAl = { name: '', code: '', cc: 'TJ', c1: '#2450a4', c2: '#e8b93c', shape: 'wing', style: 'wave', tail: 'emblem' };
    function airlinesScreen() {
      const cur = save().airline;
      const card = a => h('div', { class: 'card' + (cur === a.id ? ' sel' : '') },
        h('div', { class: 'row' }, logoCanvas(a), h('div', {}, h('b', {}, F.flagOf(a.cc) + ' ' + a.name), h('p', {}, F.countryOf(a.cc) + ' · ' + a.code))),
        h('div', { class: 'swatch' }, h('i', { style: 'background:' + a.c1 }), h('i', { style: 'background:' + a.c2 })),
        h('p', {}, t('fleet') + ': ' + (a.fleet.map(id => F.getAircraft(id).name.replace(/^(Boeing|Airbus|De Havilland Canada) /, '')).join(', ') || '—')),
        h('div', { class: 'row' }, btn(cur === a.id ? '✓ ' + t('selected') : t('select'), () => { save().airline = a.id; persist(); rerender(); }, cur === a.id ? 'on' : ''),
          btn('🛩 ' + t('inHangar'), () => show('aircraft', { ac: a.fleet[0] || save().selected, airline: a.id })),
          a.id === 'mansur' ? btn('⚙︎ ' + t('manage'), () => show('manage')) : null,
          a.custom ? btn(t('remove'), () => { save().custom = save().custom.filter(x => x.id !== a.id); if (save().airline === a.id) save().airline = 'mansur'; persist(); rerender(); }) : null));
      const form = h('div', { class: 'card' }, h('h3', {}, t('createAl')),
        field(t('name'), textInput(newAl.name, 22, v => newAl.name = v)), field('IATA-style code', textInput(newAl.code, 2, v => newAl.code = v.toUpperCase())),
        field(t('country'), select(newAl.cc, Object.keys(F.countries).map(cc => [cc, F.flagOf(cc) + ' ' + F.countryOf(cc)]), v => newAl.cc = v)),
        field(t('colors'), h('div', { class: 'row' }, colorInput(newAl.c1, v => newAl.c1 = v), colorInput(newAl.c2, v => newAl.c2 = v))),
        field(t('emblemL'), choices(F.EMBLEMS, newAl.shape, emblemIcon, v => { newAl.shape = v; rerender(); })),
        field(t('styleL'), choices(F.LIVERY_STYLES, newAl.style, x => t('st_' + x), v => { newAl.style = v; rerender(); })),
        field(t('tailL'), choices(F.TAIL_STYLES, newAl.tail, x => t('tl_' + x), v => { newAl.tail = v; rerender(); })),
        btn(t('create'), () => {
          const name = newAl.name.trim(); if (!name) return toast(t('name') + ' ?');
          if (airlines().some(a => a.name.toLowerCase() === name.toLowerCase())) return toast(name + ' ✗ ×2');
          if (save().custom.length >= 6) return toast('✗ 6/6');
          const al = Object.assign({}, newAl, { id: 'c' + Date.now().toString(36), name, code: newAl.code || name.slice(0, 2).toUpperCase(), custom: true, fleet: save().owned.slice() });
          save().custom.push(al); save().airline = al.id; newAl.name = newAl.code = ''; persist(); rerender();
        }, 'gold'));
      return [header(t('airlines')), h('div', { class: 'cards' }, airlines().map(card), form)];
    }

    /* ---------- company management (Mansur Air) ---------- */
    function manage() {
      const s = save(), m = s.mansur, al = airlines()[0];
      const set = (k, v) => { m[k] = v; persist(); rerender(); };
      const staff = (key, label) => h('div', { class: 'row' }, h('span', {}, label + ': ' + m[key]), btn(t('hire') + ' ' + money(F.economy.STAFF[key]), () => { tx({ t: 'hire', role: key }); rerender(); }), btn(t('fire'), () => { if (m[key] > 0) tx({ t: 'fire', role: key }); rerender(); }));
      const price = h('input', { type: 'range', min: 60, max: 180, step: 5, value: m.price }); price.onchange = () => set('price', +price.value);
      const p = api.plan();
      const fleet = h('div', { class: 'card' }, h('h3', {}, t('fleet') + ' (' + s.owned.length + ')'),
        s.owned.length ? s.owned.map(id => { const a = F.getAircraft(id), c = condition(id), cost = serviceCost(a), bar = h('i'); bar.style.width = c + '%'; if (c < 40) bar.style.background = 'var(--bad)';
          return h('div', { class: 'fleetRow' }, h('div', {}, a.name, h('div', { class: 'prog' }, bar)), h('small', {}, Math.round(c) + '%'), btn(t('service') + ' ' + money(cost), () => { tx({ t: 'service', ac: id }); rerender(); }, 'small', c >= 99.5)); }) : h('p', {}, t('emptyFleet')),
        btn('🛩 ' + t('buy') + ' →', () => show('aircraft', { airline: 'mansur' }), 'gold'));
      const routes = h('div', { class: 'card' }, h('h3', {}, t('schedule')),
        m.routes.map((r, i) => h('div', { class: 'row' }, h('span', {}, r.from + ' → ' + r.to + ' · ' + F.getAircraft(r.ac).name), btn('×' + (r.n || 1) + ' ' + t('perDay'), () => { r.n = (r.n || 1) % 3 + 1; persist(); rerender(); }, 'small'), btn('✕', () => { m.routes.splice(i, 1); persist(); rerender(); }, 'small'))),
        h('p', {}, p.a.id + ' → ' + p.b.id + ' · ' + p.spec.name),
        h('div', { class: 'row' }, btn(t('addRoute'), () => { if (!s.owned.includes(p.spec.id)) return toast(t('own') + ' ✗'); if (!p.ok) return toast(p.short ? t('short') : t('range')); if (p.a.type === 'fiction' || p.b.type === 'fiction') return toast(t('fiction') + ' ✗'); if (m.routes.some(r => r.ac === p.spec.id)) return toast(p.spec.name + ' ✗ ×2'); m.routes.push({ from: p.a.id, to: p.b.id, ac: p.spec.id, n: 1 }); persist(); rerender(); }),
          btn(t('from') + ' / ' + t('to') + ' →', () => show('fly'))),
        h('div', { style: 'margin-top:6px' }, btn(t('runDay'), api.runDay, 'gold', !m.routes.length)));
      const ledger = m.ledger || [], sum = k => ledger.reduce((x, l) => x + (l[k] || 0), 0);
      const books = h('div', { class: 'card' }, h('h3', {}, t('report') + ' (' + ledger.length + ')'), ledger.length ? [
        h('table', {}, [['income', sum('revenue')], ['fuelCost', -sum('fuel')], ['salary', -sum('salaries')], ['fees', -sum('fees')], ['profit', sum('profit')]].map(([k, v]) => h('tr', {}, h('td', {}, t(k)), h('td', {}, money(v))))),
        h('table', {}, ledger.slice(-8).reverse().map(l => h('tr', {}, h('td', {}, l.type === 'day' ? t('perDay') + ' · ' + l.flights : l.from + ' → ' + l.to), h('td', {}, money(l.profit)))))] : h('p', {}, '—'),
        h('p', { class: 'stats' }, t('demandD') + ': ' + p.b.name[F.lang] + ' ' + Math.round(F.economy.demand(s, p.b.id) * 100) + '%'));
      const hubList = Object.keys(m.terminals).filter(k => m.terminals[k]);
      return [header(t('manage')), h('div', { class: 'cards' },
        h('div', { class: 'card' }, h('div', { class: 'row' }, logoCanvas(al, 56), h('h2', {}, m.name), h('span', { class: 'tag' }, F.flagOf('TJ') + ' ' + m.code)),
          h('p', {}, t('wallet') + ': '), h('b', { class: 'big' }, money(s.money)), h('p', {}, t('rep') + ': ' + Math.round(s.rep) + '/100'),
          field(t('name'), textInput(m.name, 22, v => set('name', v || 'Mansur Air'))), field('IATA-style code', textInput(m.code, 2, v => set('code', v.toUpperCase() || 'MA'))),
          field(t('colors'), h('div', { class: 'row' }, colorInput(m.c1, v => set('c1', v)), colorInput(m.c2, v => set('c2', v)))),
          field(t('emblemL'), choices(F.EMBLEMS, m.shape, emblemIcon, v => set('shape', v))),
          field(t('styleL'), choices(F.LIVERY_STYLES, al.style, x => t('st_' + x), v => set('style', v))),
          field(t('tailL'), choices(F.TAIL_STYLES, al.tail, x => t('tl_' + x), v => set('tail', v)))),
        fleet, routes, books,
        h('div', { class: 'card' }, h('h3', {}, t('pilots') + ' · ' + t('crew')), staff('pilots', t('pilots')), staff('crew', t('crew')),
          field(t('price') + ': ' + m.price + '%', price), h('h3', {}, t('hubs')),
          h('p', {}, hubList.length ? hubList.map(k => k + ' Lv' + m.terminals[k]).join(' · ') : '—'),
          h('div', { class: 'row' }, h('span', {}, p.b.name[F.lang] + ' Lv ' + (m.terminals[p.b.id] || 0) + '/5'), btn(t('upgrade') + ' ' + money(F.economy.TERMINAL), () => { if ((m.terminals[p.b.id] || 0) >= 5) return; tx({ t: 'terminal', airport: p.b.id }); rerender(); }))))];
    }

    /* ---------- career, missions, profile ---------- */
    const xpBar = () => { const s = save(), lv = level(), lo = (lv - 1) ** 2 * 150, hi = lv * lv * 150, i = h('i'); i.style.width = Math.max(0, Math.min(100, (s.xp - lo) / (hi - lo) * 100)) + '%'; return h('div', {}, h('small', {}, t('nextLvl') + ': ' + (hi - s.xp) + ' XP'), h('div', { class: 'prog' }, i)); };
    const history = () => h('table', {}, save().history.slice().reverse().map(r => h('tr', {}, h('td', {}, r.from + ' → ' + r.to), h('td', {}, F.getAircraft(r.ac).name), h('td', {}, r.fpm + ' fpm · ' + r.min + ' min' + (r.grade ? ' · ' + r.grade : '')))));
    function career() {
      const certs = h('div', { class: 'card' }, h('h3', {}, t('certs')), F.stages.map(st => { const [n, all] = stageProgress(st), bar = h('i'); bar.style.width = (all ? n / all * 100 : 0) + '%';
        return h('div', { class: 'fleetRow' }, h('div', {}, (n === all ? '🎓 ' : '') + L(st.name) + ' · Lv ' + st.lvl, h('div', { class: 'prog' }, bar)), h('small', {}, n + '/' + all), h('small', {}, '+' + money(st.money))); }));
      return [header(t('career')), h('div', { class: 'card' }, h('h2', {}, t('rank') + ': ' + rankName()), h('p', {}, t('level') + ' ' + level() + ' · XP ' + save().xp), xpBar(),
        h('table', {}, F.career.ranks.map(r => h('tr', {}, h('td', {}, (level() >= r.lvl ? '✓ ' : '🔒 ') + L(r.name)), h('td', {}, 'Lv ' + r.lvl), h('td', {}, L(r.unlock)))))),
        h('div', { class: 'row', style: 'margin-top:8px' }, btn('🎯 ' + t('missionsM'), () => show('missions'), 'gold'), btn('🎓 ' + t('school'), () => show('school')), btn('🧭 ' + t('discovery'), () => show('discovery')), btn('👤 ' + t('profileM'), () => show('profile')), btn('🏆 ' + t('boardH'), () => show('board'))),
        certs, h('h3', {}, t('history')), history()];
    }
    const stageProgress = st => { const list = F.missions.filter(m => m.st === st.id); return [list.filter(m => save().missions.includes(m.id)).length, list.length]; };
    function missionCard(m) {
      const a = api.airport(m.from), b = api.airport(m.to), far = m.from !== m.to && b.id === m.to, done = save().missions.includes(m.id), spec = F.getAircraft(m.ac), locked = !done && m.lvl > level();
      const rules = [m.minAlt ? '≥ ' + m.minAlt + ' m' : '', m.fpm ? '≤ ' + m.fpm + ' fpm' : '', m.score ? t('score') + ' ≥ ' + m.score : ''].filter(Boolean).join(' · ');
      return h('div', { class: 'card mission' + (done ? ' sel' : '') + (locked ? ' locked' : '') }, h('h2', {}, (done ? '✓ ' : locked ? '🔒 ' : '') + L(m.name)),
        h('p', {}, (m.desc && L(m.desc)) || (a.name[F.lang] + ' → ' + b.name[F.lang])),
        h('p', { class: 'stats' }, [m.diff ? L(F.career.diffs[m.diff].name) : '', m.cargo ? '📦 ' + Math.round(m.cargo / 1000 * 10) / 10 + ' t' : '👥 ' + (m.pax || Math.round(spec.seats * 0.5)),
          t(m.wx || save().settings.weather), far ? Math.round(geo.haversine(a.lat, a.lon, b.lat, b.lon) / 1000) + ' km' : '', ...F.career.objectives(m, F.lang)].filter(Boolean).join(' · ')),
        h('p', {}, spec.name + ' · +' + money(m.reward) + ' · +' + m.xp + ' XP' + (rules ? ' · ' + rules : '')),
        locked ? h('p', { class: 'tag' }, t('needLvl') + ' ' + m.lvl) : btn(save().trip && save().trip.m === m.id ? t('nextLeg') + ' · ' + save().trip.at : t('accept'), () => api.flyMission(m.id), 'gold'));
    }
    let mCat = '', mDiff = '';
    function missions() {
      const s = save(), done = m => s.missions.includes(m.id);
      const pick = (label, on, fn) => btn(label, () => { fn(); rerender(); }, 'small' + (on ? ' gold' : ''));
      const cats = h('div', { class: 'chips' }, pick(t('certs'), !mCat, () => { mCat = ''; }), Object.entries(F.career.cats).map(([k, c]) => pick(c.icon + ' ' + L(c.name) + ' ' + F.missions.filter(m => m.cat === k && done(m)).length + '/' + F.missions.filter(m => m.cat === k).length, mCat === k, () => { mCat = k; })));
      const diffs = mCat ? h('div', { class: 'chips' }, pick('★', !mDiff, () => { mDiff = ''; }), Object.entries(F.career.diffs).map(([k, d]) => pick(L(d.name) + ' · Lv ' + d.lvl, mDiff === k, () => { mDiff = k; }))) : null;
      const group = (title, list) => list.length ? [h('h3', { class: 'stageHead' }, title), h('div', { class: 'cards' }, list.map(missionCard))] : [];
      const body = mCat
        ? group(L(F.career.cats[mCat].name), F.missions.filter(m => m.cat === mCat && (!mDiff || m.diff === mDiff)).sort((a, b) => F.career.diffs[a.diff].n - F.career.diffs[b.diff].n))
        : [].concat(...F.stages.map(st => { const [n, all] = stageProgress(st); return group(L(st.name) + ' · ' + n + '/' + all + (n === all ? ' · 🎓' : ' · 🎓 +' + money(st.money)), F.missions.filter(m => m.st === st.id)); }), group(t('newMissions'), F.missions.filter(m => !m.world && !F.stages.some(x => x.id === m.st))));
      return [header(t('missionsM'), h('div', { class: 'stats' }, F.missions.filter(done).length + '/' + F.missions.length)), cats, diffs, ...body].filter(Boolean);
    }
    function school() {
      const s = save(), n = F.school.lessons.filter(l => s.school[l.id]).length;
      return [header('🎓 ' + t('school'), h('div', { class: 'stats' }, n + '/' + F.school.lessons.length)), h('div', { class: 'cards' }, F.school.lessons.map((l, i) => h('div', { class: 'card mission' + (s.school[l.id] ? ' sel' : '') },
        h('h2', {}, (s.school[l.id] ? '✓ ' : '') + (i + 1) + '. ' + L(l.name)), h('p', {}, L(l.brief)), h('p', { class: 'stats' }, F.getAircraft(l.ac).name + (s.school[l.id] ? ' · ' + t('score2') + ' ' + s.school[l.id] + '/100' : '')),
        h('ol', {}, l.steps.map(x => h('li', {}, L(x.text)))), btn(t('start'), () => api.flyLesson(l.id), 'gold'))))];
    }
    function discovery() {
      const s = save(), d = s.disc, C = F.career, E = F.earth;
      const names = cc => (E && E.loaded ? E.countryName(cc, F.lang) : cc) || cc;
      const apName = id => { const a = geo.airports.find(x => x.id === id) || (E && E.airport(id)); return a ? a.name[F.lang] + ' (' + id + ')' : id; };
      const card = (title, list) => h('div', { class: 'card' }, h('h3', {}, title + ' · ' + list.length), h('p', {}, list.slice(-40).reverse().join(', ') || '—'));
      return [header('🧭 ' + t('discovery'), btn('🌍 ' + t('globe'), () => api.openGlobe(false), 'small')), h('div', { class: 'cards' },
        card('🏳 ' + t('countriesD'), d.cc.map(names)), card('🛬 ' + t('airports'), d.ap.map(apName)), card('🏙 ' + t('citiesD'), d.city.map(c => c.split(',')[0])),
        Object.entries(C.kinds).map(([kind, label]) => { const all = C.places.filter(p => p.kind === kind); return h('div', { class: 'card' }, h('h3', {}, L(label) + ' · ' + all.filter(p => d.place.includes(p.id)).length + '/' + all.length),
          h('div', { class: 'row' }, all.map(p => h('span', { class: 'tag' + (d.place.includes(p.id) ? ' real' : '') }, (d.place.includes(p.id) ? '✓ ' : '○ ') + L(p.name))))); }))];
    }
    function profile() {
      const s = save();
      const row = (k, v) => h('tr', {}, h('td', {}, t(k)), h('td', {}, v));
      return [h('div', { class: 'cards', style: 'margin-top:8px' },
        h('div', { class: 'card' },
          h('table', {}, row('rank', rankName()), row('level', String(level())), row('hours', (s.minutes / 60).toFixed(1)), row('flightsDone', String(s.flights)), row('travelled', Math.round(s.km).toLocaleString('en-US') + ' km'), row('money', money(s.money)), row('rep', Math.round(s.rep) + '/100')), xpBar()),
        h('div', { class: 'card' }, h('h3', {}, t('safety')), (() => { const st = s.stats || {}, n = st.landings || 0, safety = Math.max(0, Math.min(100, Math.round(100 - ((st.crashes || 0) * 12 + (st.hard || 0) * 4 + (st.violations || 0) * 3) / Math.max(1, (n + (st.crashes || 0)) / 10))));
          return h('table', {}, row('landingsN', String(n)), row('avgScore', n ? Math.round(st.scoreSum / n) + '/100' : '—'), row('softN', String(st.soft || 0)), row('crashesN', String(st.crashes || 0)), row('emergN', String(st.emergencies || 0)), row('longestD', (st.longest || 0) + ' km'), row('missionsM', F.missions.filter(m => s.missions.includes(m.id)).length + '/' + F.missions.length), row('safetyR', safety + '/100')); })()),
        h('div', { class: 'card' }, h('h3', {}, t('ownedAc') + ' (' + s.owned.length + ')'), h('p', {}, s.owned.map(id => F.getAircraft(id).name).join(', ') || '—'),
          h('h3', {}, t('ownedAl')), h('div', { class: 'row' }, [airlines()[0], ...s.custom].map(a => h('div', { class: 'row' }, logoCanvas(a, 34), h('span', {}, a.name))))),
        h('div', { class: 'card' }, h('h3', {}, t('achievements')), h('div', { class: 'row' }, Object.entries(F.achievements).map(([k, v]) => h('span', { class: 'tag' + (s.ach.includes(k) ? ' real' : '') }, (s.ach.includes(k) ? '✓ ' : '○ ') + L(v)))))),
        h('h3', {}, t('history')), history()];
    }

    /* ---------- main menu ---------- */
    function home() {
      const items = [['✈︎', 'fly', () => show('fly')], ['🌍', 'map', () => api.openMap(false)], ['🛩', 'showroom', () => show('aircraft', {})], ['🏢', 'airlines', () => show('airlines')], ['🛬', 'airports', () => show('airports')],
        ['🎖', 'career', () => show('career')], ['📊', 'manage', () => show('manage')], ['👥', 'multi', () => show('multi')], ['🎯', 'missionsM', () => show('missions')], ['🎓', 'school', () => show('school')], ['🧭', 'discovery', () => show('discovery')], ['⚙︎', 'settings', () => show('settings')], ['👤', 'profileM', () => show('profile')], ['⬇︎', 'downloads', () => show('downloads')]];
      const news = F.online.news()[0];
      const today = F.daily.day(), dm = F.daily.pick(today, F.missions), got = save().daily === today;
      return [F.brand.element(),
        h('button', { class: 'newsLine acctLine', on: () => show('cloud') }, F.cloud && F.cloud.name ? '👤 ' + F.cloud.name + (F.cloud.conflict ? ' · ⚠︎' : '') : '🔐 ' + t('acctIn')),
        dm ? h('button', { class: 'newsLine dailyLine', on: () => api.flyMission(dm.id) }, '📅 ' + t('dailyT') + ': ' + L(dm.name) + (got ? ' · ✓' : ' · +' + money(F.daily.MONEY))) : null,
        news ? h('button', { class: 'newsLine', on: () => show('news') }, '📰 ' + news.title + (F.online.unread() ? ' · ●' : '')) : null,
        h('div', { class: 'menu' }, items.map(([i, k, fn], n) => { const b = btn([h('span', {}, i), t(k)], fn, k === 'fly' ? 'gold' : ''); b.style.animationDelay = (n * 0.04) + 's'; return b; })),
        h('div', { class: 'stats' }, t('money') + ': ', h('b', {}, money(save().money)), ' · ' + t('level') + ' ' + level() + ' · ' + F.getAircraft(save().selected).name + (save().owner ? ' · ' + save().owner + (F.net.status === 'online' ? ' ●' : ' ○') : '') + (api.stored() ? '' : ' · ⚠︎ no storage'))].filter(Boolean);
    }

    return { home, aircraft: showroom, airlines: airlinesScreen, manage, career, missions, school, discovery, profile, closeShowroom, airlinesList: airlines, airlineById, liveryFor, condition };
  };
})();
