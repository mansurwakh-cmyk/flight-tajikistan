/* career.js — version 5.00: the eight pilot ranks, over a hundred missions in ten categories around the world,
   the places to discover and the new achievements. Plain data and functions; used by the game, the server and the tests. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const T = (tj, ru, en) => ({ tj, ru, en });
  const C = F.career = {};

  /* ---------- ranks ---------- */
  C.ranks = [
    { lvl: 1, name: T('Халабони навомӯз', 'Курсант', 'Student Pilot'), unlock: T('Миссияҳои осон, мактаби парвоз', 'Лёгкие миссии, лётная школа', 'Easy missions, flight school') },
    { lvl: 2, name: T('Халабони хусусӣ', 'Частный пилот', 'Private Pilot'), unlock: T('Гашти кӯҳӣ', 'Горные маршруты', 'Mountain routes') },
    { lvl: 3, name: T('Халабони тиҷоратӣ', 'Коммерческий пилот', 'Commercial Pilot'), unlock: T('Миссияҳои муқаррарӣ', 'Обычные миссии', 'Normal missions') },
    { lvl: 5, name: T('Халабони калон', 'Старший пилот', 'Senior Pilot'), unlock: T('Миссияҳои душвор', 'Сложные миссии', 'Hard missions') },
    { lvl: 7, name: T('Капитан', 'Капитан', 'Captain'), unlock: T('Миссияҳои устодӣ', 'Экспертные миссии', 'Expert missions') },
    { lvl: 10, name: T('Капитани калон', 'Старший капитан', 'Senior Captain'), unlock: T('Миссияҳои афсонавӣ', 'Легендарные миссии', 'Legendary missions') },
    { lvl: 14, name: T('Капитани байналмилалӣ', 'Международный капитан', 'International Captain'), unlock: T('Унвони байналмилалӣ', 'Международное звание', 'International standing') },
    { lvl: 18, name: T('Халабони олиҷаноб', 'Элитный пилот', 'Elite Pilot'), unlock: T('Унвони олӣ', 'Высшее звание', 'The highest rank') }
  ];
  C.rank = level => C.ranks.filter(r => level >= r.lvl).pop() || C.ranks[0];

  /* ---------- difficulties and categories ---------- */
  C.diffs = {
    easy: { n: 0, lvl: 1, reward: 150000, xp: 150, name: T('ОСОН', 'ЛЁГКАЯ', 'EASY') },
    normal: { n: 1, lvl: 3, reward: 350000, xp: 300, name: T('МУҚАРРАРӢ', 'ОБЫЧНАЯ', 'NORMAL') },
    hard: { n: 2, lvl: 5, reward: 800000, xp: 600, name: T('ДУШВОР', 'СЛОЖНАЯ', 'HARD') },
    expert: { n: 3, lvl: 7, reward: 1800000, xp: 1000, name: T('УСТОДӢ', 'ЭКСПЕРТ', 'EXPERT') },
    legendary: { n: 4, lvl: 10, reward: 4000000, xp: 1800, name: T('АФСОНАВӢ', 'ЛЕГЕНДАРНАЯ', 'LEGENDARY') }
  };
  C.cats = {
    passenger: { icon: '👥', name: T('Мусофирбарӣ', 'Пассажирские', 'Passenger'), desc: T('Мусофиронро ором расонед.', 'Доставьте пассажиров мягко.', 'Bring the passengers in gently.') },
    cargo: { icon: '📦', name: T('Боркашонӣ', 'Грузовые', 'Cargo'), desc: T('Борро расонед: ҳавопаймои вазнин дертар метезад ва дертар меистад.', 'Доставьте груз: тяжёлый самолёт дольше разгоняется и тормозит.', 'Deliver the load: a heavy aircraft is slower to lift and to stop.') },
    international: { icon: '🌐', name: T('Байналмилалӣ', 'Международные', 'International'), desc: T('Аз сарҳад гузаред.', 'Рейс за границу.', 'Cross the borders.') },
    mountain: { icon: '⛰', name: T('Кӯҳӣ', 'Горные', 'Mountain'), desc: T('Фурудгоҳ дар байни кӯҳҳо: баландиро нигоҳ доред.', 'Аэродром среди гор: следите за высотой.', 'An airport among mountains: watch your height.') },
    arctic: { icon: '❄️', name: T('Арктика', 'Арктика', 'Arctic'), desc: T('Ях, барф ва хати лағжонак.', 'Лёд, снег и скользкая полоса.', 'Ice, snow and a slippery runway.') },
    emergency: { icon: '🚨', name: T('Садама', 'Аварийные', 'Emergency'), desc: T('Дар парвоз садама мешавад. MAYDAY эълон кунед ва дар ҳар фурудгоҳи наздик саломат нишинед.', 'В полёте будет отказ. Объявите MAYDAY и благополучно сядьте на любой ближайшей полосе.', 'Something will fail in flight. Declare MAYDAY and land safely on any runway.') },
    night: { icon: '🌙', name: T('Шабона', 'Ночные', 'Night'), desc: T('Парвоз дар торикӣ: ба асбобҳо бовар кунед.', 'Полёт в темноте: доверяйте приборам.', 'Flying in the dark: trust the instruments.') },
    weather: { icon: '⛈', name: T('Ҳавои бад', 'Плохая погода', 'Bad weather'), desc: T('Боду борон ё туман: омода бошед.', 'Ветер, дождь или туман: будьте готовы.', 'Wind, rain or fog: be ready.') },
    longhaul: { icon: '🛫', name: T('Масофаи дур', 'Дальние', 'Long distance'), desc: T('Рейси дур. Агар лозим бошад, дар роҳ сӯзишворӣ гиред; қисми навбатиро аз ҳамин миссия идома диҳед.', 'Дальний рейс. При необходимости дозаправьтесь по пути и продолжите эту же миссию.', 'A long flight. Refuel on the way if need be and continue the same mission.') },
    landing: { icon: '🎯', name: T('Санҷиши фуруд', 'Испытание посадки', 'Landing challenge'), desc: T('Танҳо фуруд: дақиқ ва нарм.', 'Только посадка: точно и мягко.', 'Just the landing: accurate and soft.') }
  };

  /* ---------- names of the places used by the missions ---------- */
  const P = {
    DYU: ['Душанбе', 'Душанбе', 'Dushanbe'], LBD: ['Хуҷанд', 'Худжанд', 'Khujand'], KQT: ['Бохтар', 'Бохтар', 'Bokhtar'], TJU: ['Кӯлоб', 'Куляб', 'Kulob'], KHG: ['Хоруғ', 'Хорог', 'Khorog'],
    MGB: ['Мурғоб', 'Мургаб', 'Murghob'], GRM: ['Ғарм', 'Гарм', 'Garm'], PJK: ['Панҷакент', 'Пенджикент', 'Panjakent'], AYN: ['Айнӣ', 'Айни', 'Ayni'], ISF: ['Исфара', 'Исфара', 'Isfara'],
    TAS: ['Тошканд', 'Ташкент', 'Tashkent'], SKD: ['Самарқанд', 'Самарканд', 'Samarkand'], IST: ['Истанбул', 'Стамбул', 'Istanbul'], DXB: ['Дубай', 'Дубай', 'Dubai'], DOH: ['Доҳа', 'Доха', 'Doha'],
    DME: ['Москва', 'Москва', 'Moscow'], ALA: ['Алмаато', 'Алматы', 'Almaty'], FRU: ['Бишкек', 'Бишкек', 'Bishkek'], KBL: ['Кобул', 'Кабул', 'Kabul'], URC: ['Урумчӣ', 'Урумчи', 'Urumqi'], NQZ: ['Астана', 'Астана', 'Astana'],
    EGLL: ['Лондон', 'Лондон', 'London'], LFPG: ['Париж', 'Париж', 'Paris'], EDDF: ['Франкфурт', 'Франкфурт', 'Frankfurt'], EDDM: ['Мюнхен', 'Мюнхен', 'Munich'], EHAM: ['Амстердам', 'Амстердам', 'Amsterdam'],
    LSZH: ['Сюрих', 'Цюрих', 'Zurich'], LSGG: ['Женева', 'Женева', 'Geneva'], LOWI: ['Инсбрук', 'Инсбрук', 'Innsbruck'], LOWW: ['Вена', 'Вена', 'Vienna'], LIPB: ['Болсано', 'Больцано', 'Bolzano'], LSZS: ['Санкт-Морис', 'Санкт-Мориц', 'St Moritz'],
    LIRF: ['Рим', 'Рим', 'Rome'], LIMC: ['Милан', 'Милан', 'Milan'], LEMD: ['Мадрид', 'Мадрид', 'Madrid'], LEBL: ['Барселона', 'Барселона', 'Barcelona'], LPPT: ['Лиссабон', 'Лиссабон', 'Lisbon'], LPMA: ['Мадейра', 'Мадейра', 'Madeira'],
    EPWA: ['Варшава', 'Варшава', 'Warsaw'], LTAI: ['Анталия', 'Анталья', 'Antalya'], UBBB: ['Боку', 'Баку', 'Baku'], UGTB: ['Тбилисӣ', 'Тбилиси', 'Tbilisi'], UTSB: ['Бухоро', 'Бухара', 'Bukhara'],
    OIII: ['Теҳрон', 'Тегеран', 'Tehran'], OERK: ['Риёз', 'Эр-Рияд', 'Riyadh'], OPIS: ['Исломобод', 'Исламабад', 'Islamabad'], OPSD: ['Скарду', 'Скарду', 'Skardu'], VIDP: ['Деҳлӣ', 'Дели', 'Delhi'], VILH: ['Леҳ', 'Лех', 'Leh'],
    VNKT: ['Катманду', 'Катманду', 'Kathmandu'], VQPR: ['Паро', 'Паро', 'Paro'], ZULS: ['Лхаса', 'Лхаса', 'Lhasa'], ZBAA: ['Пекин', 'Пекин', 'Beijing'], VHHH: ['Ҳонконг', 'Гонконг', 'Hong Kong'],
    WSSS: ['Сингапур', 'Сингапур', 'Singapore'], VTBS: ['Бангкок', 'Бангкок', 'Bangkok'], RJTT: ['Токио', 'Токио', 'Tokyo'], RKSI: ['Сеул', 'Сеул', 'Seoul'], VABB: ['Мумбай', 'Мумбаи', 'Mumbai'],
    KJFK: ['Ню-Йорк', 'Нью-Йорк', 'New York'], KLAX: ['Лос-Анҷелес', 'Лос-Анджелес', 'Los Angeles'], KSFO: ['Сан-Франсиско', 'Сан-Франциско', 'San Francisco'], KORD: ['Чикаго', 'Чикаго', 'Chicago'], CYYZ: ['Торонто', 'Торонто', 'Toronto'], CYVR: ['Ванкувер', 'Ванкувер', 'Vancouver'],
    PANC: ['Анкориҷ', 'Анкоридж', 'Anchorage'], PAFA: ['Фэрбенкс', 'Фэрбенкс', 'Fairbanks'], CYFB: ['Икалуит', 'Икалуит', 'Iqaluit'], CYRB: ['Резолют', 'Резолют', 'Resolute'], CYZF: ['Йеллоунайф', 'Йеллоунайф', 'Yellowknife'],
    PHNL: ['Гонолулу', 'Гонолулу', 'Honolulu'], MMMX: ['Мехико', 'Мехико', 'Mexico City'], SEQM: ['Кито', 'Кито', 'Quito'], SPZO: ['Куско', 'Куско', 'Cusco'], SLLP: ['Ла-Пас', 'Ла-Пас', 'La Paz'], SCEL: ['Сантяго', 'Сантьяго', 'Santiago'],
    SAEZ: ['Буэнос-Айрес', 'Буэнос-Айрес', 'Buenos Aires'], SBGR: ['Сан-Паулу', 'Сан-Паулу', 'Sao Paulo'], SCCI: ['Пунта-Аренас', 'Пунта-Аренас', 'Punta Arenas'], SAWH: ['Ушуайя', 'Ушуайя', 'Ushuaia'], TNCM: ['Синт-Маартен', 'Синт-Мартен', 'Sint Maarten'],
    HECA: ['Қоҳира', 'Каир', 'Cairo'], GMMN: ['Касабланка', 'Касабланка', 'Casablanca'], HKJK: ['Найроби', 'Найроби', 'Nairobi'], FACT: ['Кейптаун', 'Кейптаун', 'Cape Town'], FAOR: ['Йоханнесбург', 'Йоханнесбург', 'Johannesburg'],
    YSSY: ['Сидней', 'Сидней', 'Sydney'], YMML: ['Мелбурн', 'Мельбурн', 'Melbourne'], NZAA: ['Окленд', 'Окленд', 'Auckland'], NZQN: ['Квинстаун', 'Квинстаун', 'Queenstown'], NFFN: ['Нади', 'Нанди', 'Nadi'],
    BIKF: ['Рейкявик', 'Рейкьявик', 'Reykjavik'], BIAR: ['Акюрейри', 'Акюрейри', 'Akureyri'], BGGH: ['Нуук', 'Нуук', 'Nuuk'], BGSF: ['Кангерлуссуак', 'Кангерлуссуак', 'Kangerlussuaq'], BGJN: ['Илулиссат', 'Илулиссат', 'Ilulissat'], BGTL: ['Питуффик', 'Питуффик', 'Pituffik'],
    ENSB: ['Шпитсберген', 'Шпицберген', 'Svalbard'], ENTC: ['Тромсё', 'Тромсё', 'Tromso'], ENAT: ['Алта', 'Алта', 'Alta'], ULMM: ['Мурманск', 'Мурманск', 'Murmansk'], USDD: ['Салехард', 'Салехард', 'Salekhard'], UEEE: ['Якутск', 'Якутск', 'Yakutsk']
  };
  C.placeName = id => { const p = P[id]; return p ? T(p[0], p[1], p[2]) : T(id, id, id); };

  /* ---------- the missions ----------
     id from to aircraft difficulty [pax | c<cargo kg>] [options]
     options: w=weather h=hour f=max fpm s=min score e=emergency l=longer reward (times) a=start on final approach */
  const LIST = {
    passenger: `
      p01 DYU LBD atr72 easy 60 | p02 LBD DYU atr72 easy 66 f=350 | p03 DYU TJU dhc6 easy 17 | p04 DYU SKD e190 easy 88
      p05 DYU TAS a320 normal 150 f=300 | p06 DYU ALA a320 normal 162 s=65 | p07 LBD DME b738 normal 170 l=1.5 | p08 DYU FRU e195 normal 110
      p09 IST EGLL a321 hard 200 f=250 l=1.5 | p10 DXB DYU b739 hard 200 s=75 l=1.5 | p11 EGLL KJFK b789 expert 280 s=75 l=2 | p12 DYU RJTT a359 expert 300 s=80 l=2.5`,
    cargo: `
      c01 DYU KQT dhc6 easy c900 | c02 DYU KHG atr72 normal c5000 | c03 DYU DXB b763f normal c45000 l=1.5 | c04 DYU IST b763f normal c50000 l=1.5
      c05 EHAM EDDF b763f normal c40000 | c06 EDDF LEMD b763f hard c50000 s=70 | c07 LFPG EPWA b763f hard c48000 f=300 | c08 VHHH DYU b77f expert c95000 l=2
      c09 DXB EGLL b77f expert c90000 l=2 s=75 | c10 DYU EDDF b77f expert c80000 l=2 | c11 ZBAA EDDF b748f legendary c120000 l=2.5 | c12 ZULS DYU b763f legendary c30000 s=80 l=1.5`,
    international: `
      i01 DYU TAS atr72 easy 55 | i02 DYU KBL dhc6 easy 15 | i03 DYU OIII b738 normal 150 l=1.5 | i04 DYU UBBB a320 normal 140 l=1.5
      i05 DYU IST b38m normal 170 l=1.5 | i06 DYU DXB b38m normal 160 l=1.5 | i07 DYU VIDP a20n normal 160 | i08 DYU EGLL b38m hard 160 l=2
      i09 DYU LFPG a321 hard 180 l=2 | i10 DYU KJFK b789 expert 260 l=3 | i11 DYU BGGH b738 expert 100 l=3 w=cloudy | i12 DYU YSSY a359 legendary 250 l=3.5 s=75`,
    mountain: `
      m01 DYU GRM dhc6 easy 14 | m02 DYU PJK dhc6 easy 14 | m03 DYU KHG dhc6 normal 16 f=300 | m04 KHG MGB dhc6 normal 12 s=65
      m05 LSZH LSGG e190 normal 90 f=300 | m06 EDDM LOWI atr72 normal 60 s=70 | m07 LOWI LIPB dhc6 hard 14 f=250 | m08 LSZH LSZS dhc6 hard 12 s=75
      m09 OPIS OPSD atr72 expert 50 s=75 | m10 VIDP VILH a319 expert 100 s=75 f=300 | m11 VNKT VQPR a319 legendary 90 s=80 f=250 | m12 SPZO SLLP a319 legendary 110 s=80 f=250 h=16`,
    arctic: `
      a01 BIKF BIAR dhc6 easy 14 w=cloudy | a02 ENTC ENAT dhc6 easy 14 w=snow | a03 BGSF BGGH dhc6 normal 16 w=cloudy | a04 BGSF BGJN dhc6 normal 14 w=snow
      a05 BIKF BGGH atr72 hard 60 w=snow f=350 | a06 ENTC ENSB b737 hard 100 w=cloudy s=70 | a07 PANC PAFA q400 hard 60 w=snow | a08 CYFB CYRB atr72 expert 40 w=snow s=75
      a09 ULMM ENSB b737 expert 90 w=crosswind s=75 | a10 DYU USDD b737 expert 90 w=snow l=2 | a11 BIKF BGTL b737 legendary 80 w=storm s=75 l=1.5 | a12 CYZF CYRB b737 legendary 80 w=snow h=1 s=80 f=250 l=1.5`,
    emergency: `
      e01 DYU DYU dhc6 easy 10 e=engfail | e02 LBD LBD atr72 easy 40 e=birds | e03 KQT KQT dhc6 normal 12 e=engfire | e04 TAS TAS a320 normal 140 e=birds
      e05 DYU LBD atr72 hard 60 e=engfail | e06 DXB DOH a320 hard 150 e=smoke | e07 LSZH EDDF a321 hard 180 e=engfire w=rain | e08 IST IST a333 expert 280 e=engfail w=crosswind
      e09 DYU KHG dhc6 expert 15 e=engfail | e10 EGLL EGLL b744 expert 300 e=engfire h=23 | e11 BIKF BIKF b738 legendary 160 e=engfire w=storm | e12 VNKT VNKT a319 legendary 90 e=birds w=fog`,
    night: `
      n01 DYU DYU dhc6 easy 8 h=21 | n02 DYU LBD atr72 easy 50 h=22 | n03 DYU TAS a320 normal 140 h=23 | n04 DOH DXB a320 normal 150 h=1 f=300
      n05 LFPG EHAM e190 normal 90 h=22 | n06 DYU ALA b738 normal 150 h=2 | n07 VHHH WSSS a333 hard 260 h=23 s=75 l=1.5 | n08 KLAX KSFO a321 hard 190 h=0 f=250
      n09 KORD CYYZ b737 hard 120 h=3 w=snow | n10 DYU KHG dhc6 expert 10 h=20 s=70 | n11 LOWI LOWI atr72 expert 50 h=21 a f=250 | n12 KJFK EGLL b789 legendary 260 h=22 l=2 s=80`,
    weather: `
      w01 DYU KQT dhc6 easy 14 w=cloudy | w02 LBD DYU atr72 easy 50 w=rain | w03 DYU TJU atr72 normal 55 w=crosswind | w04 EGLL EHAM a319 normal 120 w=fog
      w05 EHAM EDDF e195 normal 100 w=rain f=350 | w06 LPPT LPMA a320 hard 140 w=crosswind s=70 | w07 NZAA NZQN a320 hard 130 w=turbulence s=70 | w08 RKSI RJTT b78x hard 280 w=rain s=75
      w09 VHHH VHHH a333 expert 250 w=storm a s=75 | w10 SCEL SCCI a320 expert 130 w=turbulence l=1.5 | w11 SCCI SAWH q400 expert 60 w=storm s=75 | w12 TNCM TNCM b737 legendary 100 w=storm a s=85 f=250`,
    longhaul: `
      l01 DYU DME b738 easy 150 | l02 DYU DOH a320 easy 150 | l03 DYU EDDF b38m normal 160 l=1.5 | l04 DYU ZBAA a321 normal 180 l=1.5
      l05 IST WSSS a333 hard 280 l=2 | l06 DXB YMML b77w expert 350 l=2.5 s=70 | l07 EGLL HKJK b789 hard 250 l=2 | l08 LFPG SBGR b77w expert 340 l=2.5
      l09 KLAX NZAA b789 expert 270 l=2.5 | l10 FAOR YSSY a359 legendary 300 l=3 s=75 | l11 DYU SCEL b789 legendary 220 l=4 s=75 | l12 DYU NZAA a359 legendary 260 l=4 s=75`,
    landing: `
      x01 DYU DYU dhc6 easy 6 a f=250 | x02 LBD LBD b738 easy 100 a f=300 | x03 DXB DXB a320 normal 150 a f=220 s=70 | x04 KHG KHG dhc6 normal 10 a s=70
      x05 LOWI LOWI a319 hard 110 a f=220 s=75 | x06 LPMA LPMA a320 hard 140 a w=crosswind s=75 | x07 NZQN NZQN atr72 hard 60 a f=200 s=75 | x08 PHNL PHNL a388 expert 450 a f=200 s=80
      x09 VQPR VQPR a319 expert 100 a s=80 | x10 LSZS LSZS dhc6 expert 10 a f=180 s=80 w=crosswind | x11 ENSB ENSB b737 legendary 100 a w=storm f=200 s=85 h=22 | x12 SLLP SLLP a319 legendary 100 a f=150 s=90`
  };

  const mis = F.missions;
  for (const cat in LIST) for (const row of LIST[cat].split(/[|\n]/)) {
    const p = row.trim().split(/\s+/); if (p.length < 6) continue;
    const [id, from, to, ac, diff, load] = p, d = C.diffs[diff];
    const o = {}; for (const x of p.slice(6)) { const [k, v] = x.split('='); o[k] = v === undefined ? true : v; }
    const mult = o.l ? +o.l : 1, cargo = load[0] === 'c' ? +load.slice(1) : 0;
    const a = C.placeName(from), b = C.placeName(to), title = from === to ? a : { tj: a.tj + ' → ' + b.tj, ru: a.ru + ' → ' + b.ru, en: a.en + ' → ' + b.en };
    const m = { id: 'w_' + id, cat, diff, lvl: d.lvl, from, to, ac, world: true, name: { tj: C.cats[cat].icon + ' ' + title.tj, ru: C.cats[cat].icon + ' ' + title.ru, en: C.cats[cat].icon + ' ' + title.en },
      desc: C.cats[cat].desc, reward: Math.round(d.reward * mult / 1000) * 1000, xp: Math.round(d.xp * Math.sqrt(mult) / 10) * 10 };
    if (cargo) m.cargo = cargo; else m.pax = +load;
    if (o.w) m.wx = o.w;
    if (o.h !== undefined) m.hour = +o.h; else if (cat !== 'night') m.hour = 11;
    if (o.f) m.fpm = +o.f;
    if (o.s) m.score = +o.s;
    if (o.e) m.em = o.e;
    if (o.a) m.approach = true;
    mis.push(m);
  }
  /* the missions of earlier versions get a category and a difficulty too */
  const old = { first: ['passenger', 'easy'], soft: ['landing', 'easy'], hisor: ['mountain', 'easy'], bokhtar: ['passenger', 'easy'], vakhsh: ['passenger', 'easy'], kulob: ['passenger', 'easy'], norak: ['mountain', 'easy'],
    garm: ['mountain', 'easy'], panjakent: ['mountain', 'easy'], atr: ['passenger', 'easy'], khujand: ['passenger', 'normal'], intl: ['international', 'normal'], somonkhujand: ['passenger', 'normal'], khorogatr: ['mountain', 'normal'],
    samarkand: ['international', 'normal'], pamir: ['mountain', 'hard'], somondubai: ['international', 'hard'], somonistanbul: ['international', 'hard'], murghob: ['mountain', 'hard'], lakes: ['mountain', 'expert'], sarez: ['mountain', 'expert'], moscow: ['longhaul', 'expert'] };
  for (const m of mis) if (old[m.id]) [m.cat, m.diff] = old[m.id];
  /* objectives in words */
  C.objectives = function (m, lang) {
    const t = o => o[lang] || o.en, out = [];
    out.push(t(m.em ? T('Саломат нишинед', 'Благополучно сесть', 'Land safely') : T('Дар фурудгоҳи таъинот нишинед', 'Сесть в пункте назначения', 'Land at the destination')));
    if (m.way) out.push(t(T('Аз нуқтаҳо гузаред', 'Пройти контрольные точки', 'Pass the waypoints')) + ': ' + m.way.length);
    if (m.climb) out.push('↑ ' + m.climb + ' m');
    if (m.minAlt) out.push('≥ ' + m.minAlt + ' m');
    if (m.fpm) out.push(t(T('Расиш', 'Касание', 'Touchdown')) + ' ≤ ' + m.fpm + ' fpm');
    if (m.score) out.push(t(T('Баҳо', 'Оценка', 'Score')) + ' ≥ ' + m.score);
    return out;
  };

  /* ---------- discovery ---------- */
  /* [kind, lat, lon, km, tj, ru, en] */
  C.places = [
    ['range', 38.9, 72.0, 120, 'Помир', 'Памир', 'Pamir'], ['range', 39.1, 68.6, 60, 'Қаторкӯҳи Ҳисор', 'Гиссарский хребет', 'Hisor Range'], ['range', 42.0, 78.5, 150, 'Тиёншон', 'Тянь-Шань', 'Tian Shan'],
    ['range', 35.9, 76.5, 150, 'Қароқурум', 'Каракорум', 'Karakoram'], ['range', 28.2, 85.5, 250, 'Ҳимолой', 'Гималаи', 'Himalaya'], ['range', 36.2, 71.5, 100, 'Ҳиндукуш', 'Гиндукуш', 'Hindu Kush'],
    ['range', 46.5, 9.5, 150, 'Алп', 'Альпы', 'Alps'], ['range', 43.0, 43.5, 120, 'Кавказ', 'Кавказ', 'Caucasus'], ['range', -15.0, -72.0, 300, 'Анд', 'Анды', 'Andes'], ['range', 51.5, -116.5, 250, 'Кӯҳҳои Рокки', 'Скалистые горы', 'Rocky Mountains'],
    ['range', 60.0, 58.5, 200, 'Урал', 'Урал', 'Urals'], ['range', -43.8, 170.2, 120, 'Алпҳои Ҷанубӣ', 'Южные Альпы', 'Southern Alps'], ['range', 31.2, -7.8, 150, 'Атлас', 'Атлас', 'Atlas'],
    ['island', 72.0, -40.0, 900, 'Гренландия', 'Гренландия', 'Greenland'], ['island', 64.9, -18.5, 220, 'Исландия', 'Исландия', 'Iceland'], ['island', 78.5, 16.0, 200, 'Шпитсберген', 'Шпицберген', 'Svalbard'],
    ['island', -20.0, 46.8, 400, 'Мадагаскар', 'Мадагаскар', 'Madagascar'], ['island', 7.9, 80.7, 150, 'Шри-Ланка', 'Шри-Ланка', 'Sri Lanka'], ['island', 32.75, -16.95, 60, 'Мадейра', 'Мадейра', 'Madeira'],
    ['island', 21.3, -157.8, 100, 'Ҳавайӣ', 'Гавайи', 'Hawaii'], ['island', -17.7, 178.0, 150, 'Фиҷӣ', 'Фиджи', 'Fiji'], ['island', -54.5, -68.5, 250, 'Оташсарзамин', 'Огненная Земля', 'Tierra del Fuego'], ['island', -42.0, 172.5, 400, 'Зеландияи Нав', 'Новая Зеландия', 'New Zealand'],
    ['arctic', 78.2, -75.0, 250, 'Шимоли Гренландия', 'Север Гренландии', 'North Greenland'], ['arctic', 74.7, -94.9, 250, 'Архипелаги Канада', 'Канадский архипелаг', 'Canadian Arctic'], ['arctic', 69.5, 30.0, 350, 'Арктикаи Русия', 'Русская Арктика', 'Russian Arctic'],
    ['arctic', 71.3, -156.8, 250, 'Аляскаи Шимолӣ', 'Северная Аляска', 'Northern Alaska'],
    ['landmark', 38.37, 69.35, 15, 'Обанбори Норак', 'Нурекское водохранилище', 'Nurek Reservoir'], ['landmark', 39.07, 68.37, 12, 'Искандаркӯл', 'Искандеркуль', 'Iskanderkul'], ['landmark', 38.26, 72.75, 25, 'Кӯли Сарез', 'Озеро Сарез', 'Lake Sarez'],
    ['landmark', 39.06, 73.45, 25, 'Қарокӯл', 'Каракуль', 'Karakul'], ['landmark', 38.94, 72.02, 25, 'Қуллаи Исмоили Сомонӣ', 'Пик Исмоила Сомони', 'Ismoil Somoni Peak'], ['landmark', 27.99, 86.93, 30, 'Эверест', 'Эверест', 'Everest'],
    ['landmark', 35.88, 76.51, 30, 'К2', 'К2', 'K2'], ['landmark', 45.83, 6.86, 25, 'Монблан', 'Монблан', 'Mont Blanc'], ['landmark', -3.07, 37.35, 35, 'Килиманҷаро', 'Килиманджаро', 'Kilimanjaro'],
    ['landmark', 35.36, 138.73, 30, 'Фудзияма', 'Фудзияма', 'Mount Fuji'], ['landmark', 36.1, -112.1, 60, 'Гранд Каньон', 'Гранд-Каньон', 'Grand Canyon'], ['landmark', 29.98, 31.13, 20, 'Эҳромҳои Гиза', 'Пирамиды Гизы', 'Pyramids of Giza'],
    ['landmark', 25.2, 55.27, 15, 'Бурҷи Халифа', 'Бурдж-Халифа', 'Burj Khalifa'], ['landmark', 48.86, 2.29, 8, 'Бурҷи Эйфел', 'Эйфелева башня', 'Eiffel Tower'], ['landmark', -33.86, 151.21, 10, 'Бандари Сидней', 'Сиднейская гавань', 'Sydney Harbour'],
    ['landmark', 40.69, -74.04, 12, 'Муҷассамаи Озодӣ', 'Статуя Свободы', 'Statue of Liberty'], ['landmark', 63.07, -151.0, 40, 'Денали', 'Денали', 'Denali'], ['landmark', -32.65, -70.01, 40, 'Аконкагуа', 'Аконкагуа', 'Aconcagua']
  ].map((p, i) => ({ id: 'd' + i, kind: p[0], lat: p[1], lon: p[2], km: p[3], name: T(p[4], p[5], p[6]) }));
  C.kinds = { range: T('Қаторкӯҳҳо', 'Горные хребты', 'Mountain ranges'), island: T('Ҷазираҳо', 'Острова', 'Islands'), arctic: T('Арктика', 'Арктика', 'Arctic regions'), landmark: T('Ҷойҳои машҳур', 'Достопримечательности', 'Landmarks') };

  /* save.disc = { ap: [airport ids landed at], cc: [country codes], city: [names], place: [ids] } */
  C.newDisc = () => ({ ap: [], cc: [], city: [], place: [] });
  const add = (list, v, max) => { if (v == null || v === '' || list.includes(v) || list.length >= max) return false; list.push(v); return true; };
  /* called now and then in flight; returns the places and cities seen for the first time.
     env: { haversine (metres), citiesNear?(lat, lon, km) } */
  C.discover = function (disc, lat, lon, env) {
    const out = [];
    for (const p of C.places) if (!disc.place.includes(p.id) && Math.abs(p.lat - lat) < p.km / 100 && env.haversine(lat, lon, p.lat, p.lon) < p.km * 1000) { disc.place.push(p.id); out.push({ kind: p.kind, name: p.name }); }
    if (env.citiesNear) for (const { c } of env.citiesNear(lat, lon, 18)) {
      if (c.pop < 100000 && !c.capital) continue;
      if (add(disc.city, c.en + ', ' + c.cc, 3000)) { out.push({ kind: 'city', name: T(c.ru, c.ru, c.en) }); add(disc.cc, c.cc, 300); }
    }
    return out;
  };
  /* a landing on a runway: what it adds, and which achievements it earns.
     o: { from: airport, at: airport, continent(cc) } */
  C.arrive = function (disc, o) {
    const out = [], from = o.from, at = o.at;
    add(disc.ap, at.id, 5000);
    const cc = a => a.cc || (a.global ? null : a.type === 'intl' ? null : 'TJ'), f = cc(from), t = cc(at);
    add(disc.cc, t, 300);
    if (f && t && f !== t) out.push('firstintl');
    const cont = x => (x && o.continent ? o.continent(x) : null);
    if (cont(t) === 'Europe' && from.id !== at.id) out.push('europe');
    if (cont(f) && cont(t) && cont(f) !== cont(t)) out.push('transcont');
    if (disc.ap.length >= 100) out.push('hundred');
    if (disc.cc.length >= 20) out.push('explorer');
    return out;
  };
  if (F.achievements) Object.assign(F.achievements, {
    firstintl: T('Аввалин парвози байналмилалӣ', 'Первый международный рейс', 'First International Flight'), europe: T('Аввалин фуруд дар Аврупо', 'Первая посадка в Европе', 'First European Landing'),
    arctic: T('Аввалин парвоз ба Арктика', 'Первый полёт в Арктику', 'First Arctic Flight'), transcont: T('Аввалин парвози байниқитъавӣ', 'Первый трансконтинентальный рейс', 'First Transcontinental Flight'),
    explorer: T('Кашфкунандаи ҷаҳон (20 кишвар)', 'Исследователь мира (20 стран)', 'World Explorer (20 countries)'), hundred: T('100 фурудгоҳ', '100 аэропортов', '100 Airports Visited'),
    school: T('Мактаби парвоз хатм шуд', 'Лётная школа окончена', 'Flight school completed')
  });
  if (typeof module !== 'undefined') module.exports = C;
})(typeof window !== 'undefined' ? window : globalThis);
