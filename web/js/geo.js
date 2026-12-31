/* geo.js — Tajikistan geography: places, airports, rivers, ridges, synthesized elevation.
   Coordinates are real (approximate to ~1-3 km). Elevation is SYNTHESIZED from real river
   valley levels, ridge lines and peak heights; it is not a surveyed DEM. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const D2R = Math.PI / 180, MLAT = 110950, MLON = 111320;

  function haversine(a, b, c, d) {
    const s = Math.sin((c - a) * D2R / 2) ** 2 + Math.cos(a * D2R) * Math.cos(c * D2R) * Math.sin((d - b) * D2R / 2) ** 2;
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(s)));
  }
  function bearing(a, b, c, d) {
    const y = Math.sin((d - b) * D2R) * Math.cos(c * D2R);
    const x = Math.cos(a * D2R) * Math.sin(c * D2R) - Math.sin(a * D2R) * Math.cos(c * D2R) * Math.cos((d - b) * D2R);
    return (Math.atan2(y, x) / D2R + 360) % 360;
  }
  const wrap180 = d => (d > 180 ? d - 360 : d < -180 ? d + 360 : d);
  function offset(lat, lon, hdg, dist) {
    return { lat: lat + Math.cos(hdg * D2R) * dist / MLAT, lon: wrap180(lon + Math.sin(hdg * D2R) * dist / (MLON * Math.max(0.02, Math.cos(lat * D2R)))) };
  }
  /* great circle: the point `dist` metres from (lat, lon) on the initial bearing, and the point a share f of the way to (c, d) */
  function direct(lat, lon, brg, dist) {
    const p = lat * D2R, r = dist / 6371000, t = brg * D2R;
    const q = Math.asin(Math.sin(p) * Math.cos(r) + Math.cos(p) * Math.sin(r) * Math.cos(t));
    const l = lon * D2R + Math.atan2(Math.sin(t) * Math.sin(r) * Math.cos(p), Math.cos(r) - Math.sin(p) * Math.sin(q));
    return { lat: q / D2R, lon: ((l / D2R + 540) % 360) - 180 };
  }
  const along = (a, b, c, d, f) => direct(a, b, bearing(a, b, c, d), haversine(a, b, c, d) * f);

  /* ---------- places: [id, lat, lon, elev, size, region, tj, ru, en] ---------- */
  const P = [
    ['dushanbe',38.560,68.787,800,5,'DU','Душанбе','Душанбе','Dushanbe'],
    ['khujand',40.283,69.622,330,4,'SU','Хуҷанд','Худжанд','Khujand'],
    ['bokhtar',37.836,68.780,430,4,'KT','Бохтар','Бохтар','Bokhtar'],
    ['kulob',37.909,69.781,610,3,'KT','Кӯлоб','Куляб','Kulob'],
    ['norak',38.388,69.325,880,3,'KT','Норак','Нурек','Norak'],
    ['vakhsh',37.7108,68.8311,426,3,'KT','Вахш (шаҳрак)','Вахш (посёлок)','Vakhsh (town)'],
    ['levakant',37.873,68.914,450,2,'KT','Левакант','Левакант','Levakant'],
    ['danghara',38.096,69.347,660,2,'KT','Данғара','Дангара','Danghara'],
    ['vose',37.804,69.645,600,2,'KT','Восеъ','Восе','Vose'],
    ['farkhor',37.492,69.405,450,2,'KT','Фархор','Фархор','Farkhor'],
    ['panj',37.240,69.099,370,2,'KT','Панҷ','Пяндж','Panj'],
    ['yovon',38.312,69.040,660,2,'KT','Ёвон','Яван','Yovon'],
    ['shahritus',37.262,68.138,370,1,'KT','Шаҳритус','Шаартуз','Shahritus'],
    ['qubodiyon',37.350,68.167,380,1,'KT','Қубодиён','Кубодиён','Qubodiyon'],
    ['hamadoni',37.660,69.650,480,1,'KT','Ҳамадонӣ','Хамадони','Hamadoni'],
    ['muminobod',38.110,70.030,1200,1,'KT','Мӯъминобод','Муминабад','Muminobod'],
    ['khovaling',38.350,69.960,1450,1,'KT','Ховалинг','Ховалинг','Khovaling'],
    ['panjakent',39.495,67.609,990,3,'SU','Панҷакент','Пенджикент','Panjakent'],
    ['istaravshan',39.914,69.003,1000,3,'SU','Истаравшан','Истаравшан','Istaravshan'],
    ['isfara',40.127,70.625,860,3,'SU','Исфара','Исфара','Isfara'],
    ['konibodom',40.294,70.431,400,2,'SU','Конибодом','Канибадам','Konibodom'],
    ['buston',40.235,69.697,380,2,'SU','Бӯстон','Бустон','Buston'],
    ['ayni',39.394,68.540,1400,1,'SU','Айнӣ','Айни','Ayni'],
    ['asht',40.660,70.330,650,1,'SU','Ашт','Ашт','Asht'],
    ['shahriston',39.770,68.810,1400,1,'SU','Шаҳристон','Шахристан','Shahriston'],
    ['tursunzoda',38.511,68.231,700,3,'DU','Турсунзода','Турсунзаде','Tursunzoda'],
    ['hisor',38.526,68.551,790,2,'DU','Ҳисор','Гиссар','Hisor'],
    ['vahdat',38.556,69.019,900,2,'DU','Ваҳдат','Вахдат','Vahdat'],
    ['rogun',38.700,69.760,1200,1,'DU','Роғун','Рогун','Rogun'],
    ['garm',39.004,70.292,1320,2,'DU','Ғарм (маркази Рашт)','Гарм (центр Рашта)','Garm (Rasht centre)'],
    ['rasht',39.090,70.200,1350,1,'DU','Рашт (ноҳия)','Рашт (район)','Rasht (district)'],
    ['khorog',37.490,71.553,2100,3,'GB','Хоруғ','Хорог','Khorog'],
    ['murghob',38.170,73.965,3620,2,'GB','Мурғоб','Мургаб','Murghob'],
    ['ishkoshim',36.725,71.612,2520,1,'GB','Ишкошим','Ишкашим','Ishkoshim'],
    ['darvoz',38.461,70.783,1300,1,'GB','Дарвоз (Қалъаи Хумб)','Дарваз (Калаи-Хумб)','Darvoz (Qalai Khumb)'],
    ['rushon',37.941,71.557,1980,1,'GB','Рӯшон','Рушан','Rushon'],
    ['vanj',38.390,71.450,1700,1,'GB','Ванҷ','Вандж','Vanj']
  ];
  const places = P.map(p => ({ id: p[0], lat: p[1], lon: p[2], elev: p[3], size: p[4], region: p[5], name: { tj: p[6], ru: p[7], en: p[8] } }));
  const regions = { DU: { tj: 'Душанбе ва НТҶ', ru: 'Душанбе и РРП', en: 'Dushanbe & RRS' }, SU: { tj: 'Вилояти Суғд', ru: 'Согдийская обл.', en: 'Sughd Region' },
    KT: { tj: 'Вилояти Хатлон', ru: 'Хатлонская обл.', en: 'Khatlon Region' }, GB: { tj: 'ВМКБ (Бадахшон)', ru: 'ГБАО', en: 'GBAO' } };

  /* ---------- airports: heading = landing direction of the first runway end, length in m ---------- */
  function ap(id, icao, iata, lat, lon, elev, hdg, len, type, tj, ru, en, city) {
    return { id, icao, iata, lat, lon, elev, hdg, len, width: len < 1500 ? 30 : 45, type, name: { tj, ru, en }, city };
  }
  const airports = [
    ap('DYU','UTDD','DYU',38.5434,68.8249,785,86,3100,'real','Фурудгоҳи байналмилалии Душанбе','Аэропорт Душанбе','Dushanbe Intl','Душанбе'),
    ap('LBD','UTDL','LBD',40.2153,69.6946,442,80,3100,'real','Фурудгоҳи Хуҷанд','Аэропорт Худжанд','Khujand','Хуҷанд'),
    ap('KQT','UTDT','KQT',37.8622,68.8628,446,30,2500,'real','Фурудгоҳи Бохтар','Аэропорт Бохтар','Bokhtar','Бохтар'),
    ap('TJU','UTDK','TJU',37.9833,69.8000,698,10,2800,'real','Фурудгоҳи Кӯлоб','Аэропорт Куляб','Kulob','Кӯлоб'),
    ap('KHG','UTOD','—',37.5022,71.5133,2070,60,1800,'real','Фурудгоҳи Хоруғ','Аэропорт Хорог','Khorog','Хоруғ'),
    ap('AYN','—','—',39.4039,68.5239,1500,70,1100,'field','Майдони парвози Айнӣ','Аэродром Айни','Ayni airfield','Айнӣ'),
    ap('GRM','—','—',39.0039,70.2914,1320,70,1300,'field','Майдони парвози Ғарм','Аэродром Гарм','Garm airfield','Ғарм'),
    ap('ISF','—','—',40.1217,70.6653,860,80,1500,'field','Майдони парвози Исфара','Аэродром Исфара','Isfara airfield','Исфара'),
    ap('MGB','—','—',38.1903,74.0247,3600,150,2000,'field','Майдони парвози Мурғоб','Аэродром Мургаб','Murghob airfield','Мурғоб'),
    ap('PJK','—','—',39.4839,67.6033,990,90,1300,'field','Майдони парвози Панҷакент','Аэродром Пенджикент','Panjakent airfield','Панҷакент'),
    ap('LZVA','LZ','—',37.6850,68.8200,420,20,2200,'fiction','Минтақаи фуруди Вахш (ХАЁЛӢ)','Площадка Вахш (ВЫМЫШЛЕННАЯ)','Vakhsh LZ (FICTIONAL)','Вахш'),
    ap('LZNO','LZ','—',38.3060,69.3050,640,15,2000,'fiction','Минтақаи фуруди Норак (ХАЁЛӢ)','Площадка Норак (ВЫМЫШЛЕННАЯ)','Norak LZ (FICTIONAL)','Норак'),
    ap('TAS','UTTT','TAS',41.2579,69.2812,432,80,3900,'intl','Тошканд','Ташкент','Tashkent','Uzbekistan'),
    ap('SKD','UTSS','SKD',39.7005,66.9838,679,90,3100,'intl','Самарқанд','Самарканд','Samarkand','Uzbekistan'),
    ap('IST','LTFM','IST',41.2753,28.7519,99,170,4100,'intl','Истанбул','Стамбул','Istanbul','Turkey'),
    ap('DXB','OMDB','DXB',25.2528,55.3644,19,120,4000,'intl','Дубай','Дубай','Dubai','UAE'),
    ap('DOH','OTHH','DOH',25.2731,51.6081,4,160,4250,'intl','Доҳа','Доха','Doha','Qatar'),
    ap('DME','UUDD','DME',55.4088,37.9063,179,140,3800,'intl','Москва Домодедово','Москва Домодедово','Moscow Domodedovo','Russia'),
    ap('ALA','UAAA','ALA',43.3521,77.0405,681,50,4400,'intl','Алмаато','Алматы','Almaty','Kazakhstan'),
    ap('FRU','UCFM','BSZ',43.0613,74.4776,637,80,4200,'intl','Бишкек Манас','Бишкек Манас','Bishkek Manas','Kyrgyzstan'),
    ap('KBL','OAKB','KBL',34.5659,69.2123,1791,110,3500,'intl','Кобул','Кабул','Kabul','Afghanistan'),
    ap('URC','ZWWW','URC',43.9071,87.4742,648,70,3600,'intl','Урумчӣ','Урумчи','Urumqi','China'),
    ap('NQZ','UACC','NQZ',51.0222,71.4669,355,40,3500,'intl','Остона','Астана','Astana','Kazakhstan')
  ];

  /* ---------- rivers: [lat, lon, valleyFloorElev]; w = flat valley half width (m) ---------- */
  const rivers = [
    { id:'panj', w:1500, draw:120, pts:[[36.95,72.95,3000],[36.72,72.20,2800],[36.72,71.62,2500],[37.05,71.50,2320],[37.49,71.51,2070],[37.93,71.53,1960],[38.27,71.33,1780],[38.46,70.83,1320],[38.34,70.60,1180],[38.02,70.25,780],[37.75,70.05,560],[37.50,69.80,460],[37.45,69.42,430],[37.20,69.10,370],[37.11,68.60,340],[37.10,68.30,320],[37.20,67.80,300],[37.40,66.60,260],[37.90,65.80,240]] },
    { id:'vakhsh', w:900, draw:110, pts:[[39.49,72.85,2700],[39.33,71.95,2000],[39.22,71.20,1700],[39.05,70.55,1400],[39.00,70.30,1290],[38.83,70.02,1150],[38.70,69.76,1000],[38.56,69.70,915],[38.47,69.55,912],[38.40,69.42,910],[38.372,69.348,650],[38.31,69.32,620],[38.20,69.22,560],[38.05,69.05,500],[37.93,68.95,460]] },
    { id:'vakhsh2', w:11000, draw:110, pts:[[37.93,68.95,460],[37.84,68.84,430],[37.70,68.76,410],[37.55,68.66,390],[37.35,68.52,360],[37.11,68.30,322]] },
    { id:'kofar', w:4000, draw:60, pts:[[38.90,69.40,1600],[38.68,69.22,1100],[38.54,69.02,880],[38.52,68.77,740],[38.35,68.55,640],[38.05,68.30,500],[37.60,68.10,400],[37.15,68.05,315]] },
    { id:'hisor', w:7000, draw:35, pts:[[38.55,68.75,760],[38.52,68.50,740],[38.50,68.20,680],[38.40,68.00,620],[38.15,67.90,540],[37.55,67.60,360],[37.20,67.40,300]] },
    { id:'yovon', w:5000, draw:25, pts:[[38.45,69.05,850],[38.30,69.04,660],[38.10,68.95,540],[37.93,68.93,455]] },
    { id:'kyzylsu', w:5500, draw:45, pts:[[38.35,69.98,1350],[38.10,69.90,900],[37.91,69.79,620],[37.80,69.65,590],[37.60,69.55,480],[37.45,69.42,430]] },
    { id:'danghara', w:8000, draw:0, pts:[[38.14,69.32,680],[38.02,69.34,630]] },
    { id:'zeravshan', w:3000, draw:80, pts:[[39.50,70.90,2800],[39.48,69.80,2200],[39.46,69.00,1700],[39.40,68.54,1400],[39.50,68.00,1150],[39.50,67.60,960],[39.65,66.95,700],[39.85,66.00,500],[40.10,65.00,350]] },
    { id:'syr', w:30000, draw:200, pts:[[40.95,72.00,450],[40.55,70.95,380],[40.36,70.40,347],[40.30,70.00,347],[40.29,69.62,320],[40.20,69.20,300],[40.55,68.75,270],[41.20,68.20,250],[42.00,67.50,220]] },
    { id:'isfara', w:2500, draw:25, pts:[[39.85,70.55,1900],[40.05,70.60,1000],[40.13,70.63,860],[40.30,70.55,390]] },
    { id:'varzob', w:400, draw:25, pts:[[39.08,68.82,2600],[38.90,68.82,1500],[38.77,68.82,1100],[38.56,68.79,800]] },
    { id:'bartang', w:500, draw:45, pts:[[38.20,74.00,3600],[38.28,73.40,3450],[38.24,72.80,3250],[38.20,72.30,2700],[38.05,71.85,2200],[37.93,71.57,1975]] },
    { id:'gunt', w:600, draw:40, pts:[[37.72,73.10,3900],[37.73,72.55,3100],[37.62,72.00,2500],[37.49,71.55,2080]] },
    { id:'shakhdara', w:500, draw:25, pts:[[37.15,72.40,3600],[37.25,71.90,2700],[37.47,71.60,2120]] },
    { id:'vanj', w:700, draw:30, pts:[[38.72,72.00,2500],[38.55,71.70,2000],[38.39,71.45,1700],[38.27,71.33,1500]] },
    { id:'khingob', w:700, draw:40, pts:[[38.85,71.55,2700],[38.75,70.90,1900],[38.70,70.49,1650],[38.90,70.20,1300],[39.00,70.30,1290]] },
    { id:'pamir', w:3500, draw:30, pts:[[37.42,73.70,4100],[37.30,73.00,3500],[36.95,72.95,3000]] },
    { id:'alichur', w:4000, draw:20, pts:[[37.75,73.60,3900],[37.73,73.10,3880]] },
    { id:'aksu', w:4000, draw:30, pts:[[37.50,74.70,3900],[38.17,73.98,3620],[38.20,74.00,3600]] },
    { id:'karakul', w:14000, draw:0, pts:[[39.05,73.35,3910],[38.98,73.55,3910],[38.60,73.65,4000]] },
    { id:'amu_w', w:40000, draw:0, pts:[[37.30,66.00,260],[38.80,65.40,380],[39.80,65.00,330]] }
  ];

  /* ---------- ridge lines: [lat, lon, crestElev] ---------- */
  const ridges = [
    [[40.00,68.15,1500],[39.62,68.45,3500],[39.56,69.00,4400],[39.63,69.80,5100],[39.55,70.60,5300],[39.45,71.20,5000]], // Turkestan
    [[39.55,67.35,2200],[39.30,67.95,4300],[39.17,68.20,5489],[39.15,68.90,5000],[39.25,69.80,4900],[39.28,70.80,4600]], // Zeravshan / Fann
    [[38.95,67.30,3000],[39.00,67.90,4200],[39.07,68.55,4600],[39.00,69.20,4400],[39.20,69.90,4500],[39.27,70.30,4000]], // Hissar
    [[38.20,67.30,2200],[38.60,67.75,3600],[38.95,68.05,4400]], // Babatag/Surkhandarya
    [[38.25,68.50,1500],[37.90,68.40,1200],[37.55,68.35,900],[37.30,68.25,600]], // Aktau (west of Vakhsh valley)
    [[38.78,69.40,3400],[38.55,69.22,2000],[38.20,68.95,1500]], // Rangontau
    [[38.62,69.55,2500],[38.45,69.30,1900],[38.27,69.17,1500],[38.05,69.18,1200]], // Sanglok / Norak west-south
    [[38.90,70.10,3800],[38.68,69.95,3500],[38.50,69.72,2800],[38.33,69.55,2000],[38.10,69.45,1500],[37.85,69.15,1400],[37.55,68.95,1100],[37.35,68.75,700]], // Vakhsh range
    [[38.80,70.25,3600],[38.45,70.20,3100],[38.15,69.90,1800]], // Hazrati Shoh
    [[37.75,69.30,1500],[37.62,69.20,1100]],
    [[39.05,70.60,4300],[38.90,71.20,6000],[38.95,72.00,7495],[39.00,72.40,6400],[39.20,72.80,5600]], // Peter I / Academy
    [[38.60,70.60,3900],[38.55,71.00,5500],[38.60,71.50,5900],[38.85,72.00,6940],[39.10,72.00,7105]], // Darvaz
    [[38.25,71.60,5000],[38.35,72.00,6083],[38.45,72.45,5800],[38.55,72.90,5600]], // Vanj / Yazgulom
    [[37.85,71.75,4600],[37.95,72.25,6095],[37.90,72.85,5500],[38.05,73.30,5200]], // Rushan
    [[37.30,71.75,4500],[37.35,72.40,6096],[37.55,72.95,5300],[37.45,73.40,5000]], // Shugnan / Shakhdara
    [[36.75,71.85,4600],[36.95,72.50,5700],[37.20,73.20,5300],[37.20,74.00,5200],[37.30,74.90,5600]], // Wakhan north
    [[39.45,71.30,5200],[39.35,72.00,6200],[39.34,72.88,7134],[39.40,73.50,6700],[39.35,74.00,5800]], // Trans-Alay
    [[39.00,73.00,6000],[38.60,73.10,5700],[38.30,73.30,5300]],
    [[39.30,74.00,5500],[38.75,73.90,5200],[38.40,74.50,5600],[38.00,74.85,5500],[37.55,75.10,5600]], // Sarikol
    [[39.90,69.60,1000],[40.55,69.30,1500],[40.85,70.20,3300],[41.25,70.80,3800],[41.80,71.50,4200]], // Kurama / Chatkal
    [[39.85,70.20,3500],[39.75,71.00,4600],[39.70,72.00,4800],[40.00,73.50,4500]], // Alay
    [[36.40,69.80,2500],[36.20,70.80,5500],[36.40,71.80,6800],[36.60,72.80,6500],[36.90,74.00,6800]], // Hindu Kush
    [[36.90,69.90,1500],[37.35,70.40,3500],[37.90,70.85,4500],[37.40,71.10,4800],[36.90,71.20,5000]] // Afghan Badakhshan
  ];
  const peaks = [
    { name:'Қуллаи Исмоили Сомонӣ', lat:38.943, lon:72.016, elev:7495 }, { name:'Қуллаи Абуалӣ ибни Сино', lat:39.346, lon:72.877, elev:7134 },
    { name:'Қуллаи Корженевская', lat:39.058, lon:72.008, elev:7105 }, { name:'Чимтарға', lat:39.180, lon:68.198, elev:5489 },
    { name:'Қуллаи Карл Маркс', lat:37.163, lon:72.485, elev:6723 }, { name:'Революция', lat:38.497, lon:72.355, elev:6940 }
  ];
  /* water bodies: ribbon of [lat,lon] with half width (m) and surface level */
  const lakes = [
    { id:'norak', name:'Обанбори Норак', level:910, w:1500, pts:[[38.374,69.352],[38.385,69.385],[38.405,69.425],[38.430,69.470],[38.445,69.510],[38.470,69.550],[38.500,69.585],[38.520,69.620],[38.545,69.680]] },
    { id:'kayrak', name:'Баҳри Тоҷик', level:347, w:6000, pts:[[40.285,69.80],[40.305,70.02],[40.330,70.20],[40.360,70.36]] },
    { id:'karakul', name:'Қарокӯл', level:3914, w:10000, pts:[[39.07,73.42],[38.97,73.47]] },
    { id:'sarez', name:'Сарез', level:3255, w:900, pts:[[38.28,72.62],[38.25,72.75],[38.22,72.90],[38.23,73.02]] },
    { id:'iskander', name:'Искандаркӯл', level:2195, w:700, pts:[[39.075,68.360],[39.070,68.380]] }
  ];

  const roads = [
    ['dushanbe','vahdat','norak'], ['norak','danghara','vose','kulob'], ['dushanbe','yovon','levakant','bokhtar'], ['bokhtar','vakhsh','panj'],
    ['bokhtar','levakant','danghara'], ['dushanbe','hisor','tursunzoda'], ['bokhtar','qubodiyon','shahritus'], ['vose','hamadoni','farkhor','panj'],
    ['dushanbe',[38.90,68.82],[39.12,68.80],'ayni',[39.55,68.57],'shahriston','istaravshan','khujand'], ['ayni','panjakent'],
    ['khujand','buston','konibodom','isfara'], ['vahdat','rogun','garm'], ['kulob','muminobod'], ['danghara',[38.19,69.20],'yovon'], ['vakhsh','levakant'], ['shahritus',[37.22,68.55],'panj'],
    ['kulob',[38.02,70.20],'darvoz','vanj','rushon','khorog','ishkoshim'], ['khorog',[37.62,72.0],[37.73,73.1],'murghob',[39.02,73.55],[39.40,73.35]]
  ].map(r => r.map(x => Array.isArray(x) ? x : (p => [p.lat, p.lon])(places.find(q => q.id === x))));

  const border = [[40.95,70.45],[40.75,70.65],[40.45,70.38],[40.20,70.95],[39.98,70.55],[39.88,69.50],[39.55,69.30],[39.55,70.60],[39.42,71.40],[39.28,71.75],[39.45,72.30],[39.35,72.90],[39.45,73.65],[38.95,73.75],[38.55,73.85],[38.45,74.75],[37.90,74.95],[37.40,75.12],[37.24,74.89],[37.42,74.40],[37.23,73.75],[37.45,73.75],[37.33,73.30],[36.95,72.85],[36.68,72.00],[36.73,71.62],[37.05,71.50],[37.49,71.51],[37.93,71.60],[38.27,71.33],[38.46,70.83],[38.34,70.60],[38.02,70.25],[37.75,70.20],[37.50,69.80],[37.55,69.40],[37.20,69.20],[37.11,68.60],[37.10,68.30],[36.95,68.00],[37.20,67.80],[37.55,67.95],[38.10,68.10],[38.65,68.05],[39.00,68.10],[39.15,67.45],[39.50,67.40],[39.65,67.75],[39.62,68.55],[40.20,68.70],[40.25,69.30],[40.70,69.35],[40.95,70.45]];

  /* ---------- elevation grid ---------- */
  const B = { lat0: 35.8, lat1: 42.2, lon0: 64.8, lon1: 76.2, step: 0.012 };
  const NX = Math.round((B.lon1 - B.lon0) / B.step) + 1, NY = Math.round((B.lat1 - B.lat0) / B.step) + 1;
  let H = null, R = null; // height, relief (ruggedness)

  function hash(x, y) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  /* Rasterise distance to a set of polylines: keeps the nearest and its interpolated value. */
  function field(lines, maxKm) {
    const dist = new Float32Array(NX * NY).fill(1e9), val = new Float32Array(NX * NY), wsum = new Float32Array(NX * NY), vsum = new Float32Array(NX * NY);
    const kx = MLON * Math.cos(39 * D2R), ky = MLAT, max = maxKm * 1000;
    for (const L of lines) {
      for (let s = 0; s < L.pts.length - 1; s++) {
        const a = L.pts[s], b = L.pts[s + 1], w = L.w || 0;
        const ax = a[1] * kx, ay = a[0] * ky, dx = b[1] * kx - ax, dy = b[0] * ky - ay, l2 = dx * dx + dy * dy || 1;
        const padLat = (max + w) / ky, padLon = (max + w) / kx;
        const i0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - padLon - B.lon0) / B.step)), i1 = Math.min(NX - 1, Math.ceil((Math.max(a[1], b[1]) + padLon - B.lon0) / B.step));
        const j0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - padLat - B.lat0) / B.step)), j1 = Math.min(NY - 1, Math.ceil((Math.max(a[0], b[0]) + padLat - B.lat0) / B.step));
        for (let j = j0; j <= j1; j++) {
          const py = (B.lat0 + j * B.step) * ky;
          for (let i = i0; i <= i1; i++) {
            const px = (B.lon0 + i * B.step) * kx;
            let t = ((px - ax) * dx + (py - ay) * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
            const ex = px - ax - dx * t, ey = py - ay - dy * t;
            const d = Math.max(0, Math.sqrt(ex * ex + ey * ey) - w), k = j * NX + i;
            const v = a[2] + (b[2] - a[2]) * t, q = 1 / Math.pow(d + 1500, 4);
            if (d < dist[k]) dist[k] = d;
            wsum[k] += q; vsum[k] += q * v;
          }
        }
      }
    }
    for (let k = 0; k < dist.length; k++) val[k] = wsum[k] > 0 ? vsum[k] / wsum[k] : NaN;
    return { dist, val };
  }

  function build() {
    if (H) return;
    const V = field(rivers, 90), C = field(ridges.map(r => ({ pts: r })), 70);
    H = new Float32Array(NX * NY); R = new Float32Array(NX * NY);
    for (let k = 0; k < H.length; k++) {
      const hv = isNaN(V.val[k]) ? 600 : V.val[k], dv = Math.min(V.dist[k], 60000);
      let h, rough;
      if (isNaN(C.val[k])) { h = hv + Math.min(dv * 0.006, 250); rough = 0.03; }
      else {
        const dr = C.dist[k], hr = Math.max(C.val[k], hv);
        const t = dv / (dv + dr + 1);
        let s = Math.pow(t, 1.15);
        s *= 1 - Math.min(1, dr / 70000) * 0.75;
        h = hv + (hr - hv) * s;
        rough = Math.min(1, (hr - hv) / 2200) * Math.min(1, dv / 3500) * (1 - Math.min(1, dr / 60000));
      }
      H[k] = h; R[k] = rough;
    }
    for (const pk of peaks) stamp(pk.lat, pk.lon, pk.elev, 7000);
  }
  function stamp(lat, lon, elev, rad) {
    const kx = MLON * Math.cos(lat * D2R);
    const i0 = Math.floor((lon - rad / kx - B.lon0) / B.step), i1 = Math.ceil((lon + rad / kx - B.lon0) / B.step);
    const j0 = Math.floor((lat - rad / MLAT - B.lat0) / B.step), j1 = Math.ceil((lat + rad / MLAT - B.lat0) / B.step);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (i < 0 || j < 0 || i >= NX || j >= NY) continue;
      const d = Math.hypot((B.lon0 + i * B.step - lon) * kx, (B.lat0 + j * B.step - lat) * MLAT);
      const t = Math.max(0, 1 - d / rad), k = j * NX + i;
      if (t > 0) H[k] = Math.max(H[k], H[k] + (elev - H[k]) * Math.pow(t, 0.8));
    }
  }

  /* ---------- real-world data: OpenStreetMap vectors and an elevation grid (built by tools/geodata.js) ---------- */
  let dem = null; // { lat0, lon0, step, nx, ny, H: Int16Array }
  const real = { loaded: false, rivers: [], roads: [], water: [], land: [], regions: [], districts: [], places: [], cities: [] };
  function gridHeight(g, lat, lon) {
    const x = (lon - g.lon0) / g.step, y = (lat - g.lat0) / g.step;
    if (x < 0 || y < 0 || x >= g.nx - 1 || y >= g.ny - 1) return null;
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * g.nx + i, H = g.H;
    return (H[k] * (1 - fx) + H[k + 1] * fx) * (1 - fy) + (H[k + g.nx] * (1 - fx) + H[k + g.nx + 1] * fx) * fy;
  }
  /* finer grids from downloaded region packs, coarsest first; each fades in over its outer 0.03 degrees */
  let patches = [];
  function demHeight(lat, lon) {
    if (F.tiles) { const fine = F.tiles.height(lat, lon); if (fine != null) return fine; } // streamed high-resolution tiles
    let h = dem ? gridHeight(dem, lat, lon) : null;
    for (let n = 0; n < patches.length; n++) {
      const p = patches[n], v = gridHeight(p, lat, lon); if (v == null) continue;
      const edge = Math.min(lat - p.lat0, p.lat0 + (p.ny - 1) * p.step - lat, lon - p.lon0, p.lon0 + (p.nx - 1) * p.step - lon), t = edge >= 0.03 ? 1 : edge / 0.03;
      h = h == null ? v : h + (v - h) * t;
    }
    return h;
  }
  /* real building footprints from packs, counted in cells of about 440 m so that drawn-in houses can give way to them */
  const builtGrid = new Map(), builtKey = (i, j) => i * 100000 + j;
  function buildingsNear(lat, lon, metres) {
    if (!builtGrid.size) return 0;
    const r = Math.max(0, Math.round(metres / 440)), i = Math.floor(lat / 0.004), j = Math.floor(lon / 0.005);
    let n = 0; for (let a = i - r; a <= i + r; a++) for (let b = j - r; b <= j + r; b++) n += builtGrid.get(builtKey(a, b)) || 0;
    return n;
  }
  function countBuildings(c) {
    const v = new DataView(c.data.buffer, c.data.byteOffset, c.data.byteLength), k = Math.cos(c.lat * D2R);
    for (let i = 0; i < c.count; i++) {
      const lat = c.lat + v.getInt16(i * 9 + 2, true) / MLAT, lon = c.lon + v.getInt16(i * 9, true) / (MLON * k), key = builtKey(Math.floor(lat / 0.004), Math.floor(lon / 0.005));
      builtGrid.set(key, (builtGrid.get(key) || 0) + 1);
    }
  }
  /* the installed region packs: [{ dem: {lat0, lon0, step, nx, ny, H}, cells: [{id, lat, lon, count, data}] }] */
  function setPacks(list) {
    patches = list.map(p => p.dem).filter(Boolean).sort((a, b) => b.step - a.step);
    const cells = new Map();
    for (const p of list) for (const c of p.cells || []) if (!cells.has(c.id)) cells.set(c.id, { id: c.id, lat: c.lat, lon: c.lon, km: 7, count: c.count, data: c.data, pack: true });
    real.cities = real.cities.filter(c => !c.pack).concat([...cells.values()]);
    builtGrid.clear(); for (const c of cells.values()) countBuildings(c);
    for (const a of airports) if (a._demElev) { a._p = a._ends = null; a.elev = Math.round(demHeight(a.lat, a.lon)); }
    for (const p of places) { const h = demHeight(p.lat, p.lon); if (h != null) p.elev = Math.round(h); }
    if (real.loaded) pads = allRunways();
  }
  /* integer deltas in 1e-5 degrees -> [[lat, lon], ...] */
  function decode(a) { const out = []; let la = 0, lo = 0; for (let i = 0; i < a.length; i += 2) { la += a[i]; lo += a[i + 1]; out.push([la / 1e5, lo / 1e5]); } return out; }
  function boxOf(pts) { let a = 90, b = -90, c = 180, d = -180; for (const p of pts) { if (p[0] < a) a = p[0]; if (p[0] > b) b = p[0]; if (p[1] < c) c = p[1]; if (p[1] > d) d = p[1]; } return [a, b, c, d]; }
  function inRing(lat, lon, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[0] > lat) !== (b[0] > lat) && lon < (b[1] - a[1]) * (lat - a[0]) / (b[0] - a[0]) + a[1]) c = !c; } return c; }
  /* grid index so that thousands of features can be searched by area */
  function makeIndex(cell) {
    const map = new Map(), key = (i, j) => i * 100000 + j;
    return {
      add(item, box) { for (let i = Math.floor(box[0] / cell); i <= Math.floor(box[1] / cell); i++) for (let j = Math.floor(box[2] / cell); j <= Math.floor(box[3] / cell); j++) { const k = key(i, j); let l = map.get(k); if (!l) map.set(k, l = []); l.push(item); } },
      find(lat0, lat1, lon0, lon1) {
        const out = new Set();
        for (let i = Math.floor(lat0 / cell); i <= Math.floor(lat1 / cell); i++) for (let j = Math.floor(lon0 / cell); j <= Math.floor(lon1 / cell); j++) { const l = map.get(key(i, j)); if (l) for (const x of l) out.add(x); }
        return out;
      }
    };
  }
  /* move our airfields onto the surveyed runway centre, direction and length */
  function adoptRunways(list) {
    for (const a of airports) {
      if (a.type === 'fiction' || a.type === 'intl') continue;
      let best = null;
      for (const f of list) {
        if (haversine(a.lat, a.lon, f.lat, f.lon) > 7000) continue;
        for (const r of f.runways) { const len = haversine(r.a[0], r.a[1], r.b[0], r.b[1]); if (len > 500 && (!best || len > best.len)) best = { r, len }; }
      }
      if (!best) continue;
      let { a: p, b: q } = best.r;
      if (Math.abs(wrap180(bearing(p[0], p[1], q[0], q[1]) - a.hdg)) > 90) [p, q] = [q, p];
      a.lat = (p[0] + q[0]) / 2; a.lon = (p[1] + q[1]) / 2; a.hdg = Math.round(bearing(p[0], p[1], q[0], q[1]) * 10) / 10; a.len = Math.round(best.len);
      if (best.r.width >= 18) a.width = Math.min(60, best.r.width);
      a.surveyed = true;
    }
  }
  function applyWorld(w, heights) {
    if (heights && w.dem) dem = Object.assign({ H: heights }, w.dem);
    const line = x => { const pts = decode(x.p); return Object.assign({}, x, { p: undefined, pts, box: boxOf(pts) }); };
    real.rivers = w.rivers.map(line); real.roads = w.roads.map(line); real.land = w.land.map(line);
    real.water = w.water.map(x => { const rings = x.r.map(decode); return { n: x.n, rings, box: boxOf(rings.flat()) }; }).filter(x => x.rings.length);
    const area = x => { const rings = x.r.map(decode); return { n: x.n, c: x.c, rings, box: boxOf(rings.flat()) }; };
    real.regions = w.regions.map(area); real.districts = w.districts.map(area);
    real.places = w.places.map(p => ({ lat: p[0], lon: p[1], kind: p[2], pop: p[3], name: { tj: p[4], ru: p[5] || p[4], en: p[6] || p[5] || p[4] } }));
    real.cities = w.cities;
    real.index = { rivers: makeIndex(0.1), roads: makeIndex(0.1), land: makeIndex(0.1), water: makeIndex(0.2), places: makeIndex(0.1) };
    for (const k of ['rivers', 'roads', 'land', 'water']) for (const x of real[k]) real.index[k].add(x, x.box);
    for (const p of real.places) real.index.places.add(p, [p.lat, p.lat, p.lon, p.lon]);
    if (w.border.length) { border.length = 0; for (const p of decode(w.border[0])) border.push(p); }
    if (real.water.length) lakes.length = 0; // surveyed shorelines replace the sketched reservoir ribbons
    adoptRunways(w.airports || []);
    for (const a of airports) { a._p = a._ends = null; const h = a.type === 'intl' ? null : demHeight(a.lat, a.lon); if (h != null) { a.elev = Math.round(h); a._demElev = true; } }
    for (const p of places) { const h = demHeight(p.lat, p.lon); if (h != null) p.elev = Math.round(h); }
    pads = allRunways();
    real.loaded = true;
  }
  /* nearest surveyed settlement within about `km` */
  function settlementNear(lat, lon, km) {
    if (!real.loaded) return null;
    const dLat = (km || 8) / 111, dLon = (km || 8) / 85; let best = null, bd = 1e12;
    for (const p of real.index.places.find(lat - dLat, lat + dLat, lon - dLon, lon + dLon)) { const d = haversine(lat, lon, p.lat, p.lon); if (d < bd) { bd = d; best = p; } }
    return best && { place: best, dist: bd };
  }
  const areaAt = (list, lat, lon) => list.find(x => lat >= x.box[0] && lat <= x.box[1] && lon >= x.box[2] && lon <= x.box[3] && x.rings.some(r => inRing(lat, lon, r))) || null;
  const districtAt = (lat, lon) => areaAt(real.districts, lat, lon);
  const regionAt = (lat, lon) => areaAt(real.regions, lat, lon);

  function sample(arr, lat, lon) {
    let x = (lon - B.lon0) / B.step, y = (lat - B.lat0) / B.step;
    x = x < 0 ? 0 : x > NX - 1.001 ? NX - 1.001 : x; y = y < 0 ? 0 : y > NY - 1.001 ? NY - 1.001 : y;
    const i = x | 0, j = y | 0, fx = x - i, fy = y - j, k = j * NX + i;
    return (arr[k] * (1 - fx) + arr[k + 1] * fx) * (1 - fy) + (arr[k + NX] * (1 - fx) + arr[k + NX + 1] * fx) * fy;
  }

  function segDist(lat, lon, pts, kx) {
    let best = 1e12;
    for (let s = 0; s < pts.length - 1; s++) {
      const ax = (pts[s][1] - lon) * kx, ay = (pts[s][0] - lat) * MLAT, bx = (pts[s + 1][1] - lon) * kx, by = (pts[s + 1][0] - lat) * MLAT;
      const dx = bx - ax, dy = by - ay; let t = -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(ax + dx * t, ay + dy * t); if (d < best) best = d;
    }
    return best;
  }
  for (const l of lakes) {
    const la = l.pts.map(p => p[0]), lo = l.pts.map(p => p[1]);
    l.box = [Math.min(...la) - 0.15, Math.max(...la) + 0.15, Math.min(...lo) - 0.2, Math.max(...lo) + 0.2];
  }

  function farElev(lat, lon) {
    let ws = 0, vs = 0;
    for (const a of airports) if (a.type === 'intl') { const d = (a.lat - lat) ** 2 + (a.lon - lon) ** 2 + 0.3, w = 1 / (d * d); ws += w; vs += w * a.elev; }
    return vs / ws;
  }

  function rawHeight(lat, lon) {
    const real_ = demHeight(lat, lon), world = F.earth && F.earth.loaded;
    const home = lat > B.lat0 && lat < B.lat1 && lon > B.lon0 && lon < B.lon1;
    const beyond = () => { const h = F.earth.height(lat, lon); return h != null ? h : home ? synthHeight(lat, lon) : 0; };
    if (real_ != null) {
      if (!dem) return real_; // only a pack or a streamed tile covers this point
      /* blend into the synthetic world near the edge of the surveyed grid */
      const edge = Math.min(lat - dem.lat0, dem.lat0 + (dem.ny - 1) * dem.step - lat, lon - dem.lon0, dem.lon0 + (dem.nx - 1) * dem.step - lon);
      if (edge >= 0.15 || edge < 0) return real_;
      const t = edge / 0.15;
      return real_ * t + (world ? beyond() : synthHeight(lat, lon)) * (1 - t);
    }
    return world ? beyond() : synthHeight(lat, lon);
  }
  function synthHeight(lat, lon) {
    build();
    const edge = Math.min(lat - B.lat0, B.lat1 - lat, lon - B.lon0, B.lon1 - lon);
    let h, rough;
    if (edge <= 0) { h = farElev(lat, lon); rough = 0.05; }
    else {
      h = sample(H, lat, lon); rough = sample(R, lat, lon);
      if (edge < 0.8) { const t = edge / 0.8; h = h * t + farElev(lat, lon) * (1 - t); rough = rough * t + 0.05 * (1 - t); }
    }
    const x = lon * 870, y = lat * 1109; // ~100 m units
    let n = 0, amp = 1, f = 1 / 55;
    for (let o = 0; o < 4; o++) { n += (1 - Math.abs(noise(x * f + o * 17, y * f) * 2 - 1) - 0.62) * amp; amp *= 0.5; f *= 2.15; }
    h += n * (900 * rough + 8);
    return h;
  }

  /* airport pads flatten terrain */
  function padInfo(a) { return { a, c: Math.cos(a.hdg * D2R), s: Math.sin(a.hdg * D2R), kx: MLON * Math.cos(a.lat * D2R) }; }
  const allRunways = () => airports.flatMap(a => [a, ...(a.extra || [])]).map(padInfo);
  let pads = allRunways();
  function rwyCoords(a, lat, lon) { // along / across metres from runway centre
    const p = a._p || (a._p = padInfo(a)), e = wrap180(lon - a.lon) * p.kx, n = (lat - a.lat) * MLAT;
    return { along: e * p.s + n * p.c, across: e * p.c - n * p.s };
  }
  const refreshPads = () => { pads = allRunways(); };
  function addAirport(a) { airports.push(a); pads = allRunways(); }
  function removeAirport(id) { const i = airports.findIndex(a => a.id === id); if (i >= 0) { airports.splice(i, 1); pads = allRunways(); } }

  function height(lat, lon) {
    lon = wrap180(lon);
    let h = rawHeight(lat, lon);
    for (const l of lakes) {
      const b = l.box; if (lat < b[0] || lat > b[1] || lon < b[2] || lon > b[3]) continue;
      const d = segDist(lat, lon, l.pts, MLON * Math.cos(lat * D2R));
      if (d < l.w) h = Math.min(h, l.level - 4 - 40 * (1 - d / l.w));
      else if (d < l.w + 700) { const t = (d - l.w) / 700; h = (l.level + 3) * (1 - t) + Math.max(h, l.level + 3) * t; }
    }
    if (!dem) for (const t of places) { // the sketched terrain needs level ground under towns; the surveyed one already has it
      const n = (lat - t.lat) * MLAT; if (n > 5000 || n < -5000) continue;
      const e = (lon - t.lon) * MLON * 0.78; if (e > 5000 || e < -5000) continue;
      const d = Math.sqrt(e * e + n * n) - 1500;
      if (d < 3000) { const u = d < 0 ? 0 : d / 3000, k = u * u * (3 - 2 * u); h = t.elev * (1 - k) + h * k; }
    }
    for (const p of pads) {
      const a = p.a, n = (lat - a.lat) * MLAT; if (Math.abs(n) > 6000) continue;
      const e = wrap180(lon - a.lon) * p.kx; if (Math.abs(e) > 6000) continue;
      const al = Math.abs(e * p.s + n * p.c), ac = Math.abs(e * p.c - n * p.s);
      const d = Math.max(al - a.len / 2 - 250, ac - 640, 0);
      if (d < 1600) { const t = d / 1600, s = t * t * (3 - 2 * t); h = a.elev * (1 - s) + h * s; }
    }
    return h;
  }
  function waterAt(lat, lon) {
    if (real.loaded) for (const w of real.index.water.find(lat, lat, lon, lon)) if (lat >= w.box[0] && lat <= w.box[1] && lon >= w.box[2] && lon <= w.box[3] && w.rings.some(r => inRing(lat, lon, r))) return w;
    for (const l of lakes) { const b = l.box; if (lat < b[0] || lat > b[1] || lon < b[2] || lon > b[3]) continue; if (segDist(lat, lon, l.pts, MLON * Math.cos(lat * D2R)) < l.w) return l; }
    if (F.earth && F.earth.loaded && !(lat > 36.6 && lat < 41.1 && lon > 67.3 && lon < 75.2) && F.earth.water(lat, lon))
      return pads.some(p => { const c = rwyCoords(p.a, lat, lon); return Math.abs(c.along) < p.a.len / 2 + 200 && Math.abs(c.across) < 500; }) ? null : SEA_WATER; // airports built into the sea stay dry
    return null;
  }

  const SEA_WATER = { id: 'sea' };
  /* natural-looking polyline between coarse control points (deterministic) */
  function meander(pts, amp, stepM) {
    const out = [];
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s], b = pts[s + 1], d = haversine(a[0], a[1], b[0], b[1]), n = Math.max(1, Math.round(d / stepM));
      const brg = bearing(a[0], a[1], b[0], b[1]);
      for (let i = 0; i < n; i++) {
        const t = i / n, lat = a[0] + (b[0] - a[0]) * t, lon = a[1] + (b[1] - a[1]) * t;
        const k = (noise(lat * 60, lon * 60) - 0.5) * 2 * amp * Math.sin(Math.PI * t);
        const o = offset(lat, lon, brg + 90, k); out.push([o.lat, o.lon]);
      }
    }
    const e = pts[pts.length - 1]; out.push([e[0], e[1]]); return out;
  }
  /* runway directions: worst terrain margin under a 3 degree path for each landing direction */
  function runwayEnds(a) {
    if (a._ends) return a._ends;
    a._ends = [a.hdg, (a.hdg + 180) % 360].map(hdg => {
      let margin = 1e9;
      for (let d = 1000; d <= 12000; d += 400) {
        const p = offset(a.lat, a.lon, (hdg + 180) % 360, a.len / 2 + d);
        margin = Math.min(margin, a.elev + 15 + d * 0.0524 - height(p.lat, p.lon));
      }
      return { hdg, margin };
    });
    return a._ends;
  }
  function bestRunway(a, windFrom, windSpd) {
    const score = e => Math.min(e.margin, 40) + (windSpd || 0) * 8 * Math.cos(((windFrom || 0) - e.hdg) * D2R);
    const ends = runwayEnds(a); return score(ends[0]) >= score(ends[1]) ? ends[0] : ends[1];
  }
  F.geo = { meander, runwayEnds, bestRunway, D2R, MLAT, MLON, places, regions, airports, rivers, ridges, peaks, lakes, roads, border, bounds: B, height, waterAt, noise, hash, haversine, bearing, offset, direct, along, wrap180, rwyCoords, segDist, addAirport, removeAirport, build, real, applyWorld, demHeight, refreshPads, setPacks, buildingsNear, decode, settlementNear, districtAt, regionAt };
  if (typeof module !== 'undefined') module.exports = F.geo;
})(typeof window !== 'undefined' ? window : globalThis);
