/* data.js — airlines, missions, achievements, translations (tj / ru / en) */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const T = (tj, ru, en) => ({ tj, ru, en });
  F.missions = [
    { id:'first', name:T('Аввалин парвоз аз Душанбе','Первый полёт из Душанбе','First flight from Dushanbe'), from:'DYU', to:'DYU', ac:'dhc6', reward:60000, xp:100, desc:T('Бархезед, ба баландии 600 м бароед ва дубора дар DYU нишинед.','Взлетите, наберите 600 м и вернитесь в DYU.','Take off, climb 600 m and land back at DYU.'), climb:600 },
    { id:'khujand', name:T('Душанбе → Хуҷанд','Душанбе → Худжанд','Dushanbe → Khujand'), from:'DYU', to:'LBD', ac:'b738', reward:250000, xp:250 },
    { id:'bokhtar', name:T('Душанбе → Бохтар','Душанбе → Бохтар','Dushanbe → Bokhtar'), from:'DYU', to:'KQT', ac:'dhc6', reward:120000, xp:150 },
    { id:'kulob', name:T('Бохтар → Кӯлоб','Бохтар → Куляб','Bokhtar → Kulob'), from:'KQT', to:'TJU', ac:'dhc6', reward:120000, xp:150 },
    { id:'norak', name:T('Парвоз болои Норак','Полёт над Нуреком','Flight over Norak'), from:'DYU', to:'DYU', ac:'dhc6', reward:200000, xp:250, way:[{lat:38.388,lon:69.325,r:4000},{lat:38.43,lon:69.47,r:4000}] },
    { id:'vakhsh', name:T('Парвоз болои Вахш','Полёт над Вахшем','Flight over Vakhsh'), from:'KQT', to:'LZVA', ac:'dhc6', reward:180000, xp:220, way:[{lat:37.7108,lon:68.8311,r:3000}] },
    { id:'pamir', name:T('Парвози кӯҳӣ дар Помир','Горный полёт на Памире','Pamir mountain flight'), from:'KHG', to:'KHG', ac:'dhc6', reward:600000, xp:600, way:[{lat:37.62,lon:72.0,r:6000}], minAlt:4200 },
    { id:'intl', name:T('Парвози байналмилалӣ: Тошканд','Международный: Ташкент','International: Tashkent'), from:'LBD', to:'TAS', ac:'b738', reward:500000, xp:500 }
  ];
  /* career stages: the missions of a stage open at its level; flying all of them earns the certificate bonus */
  F.stages = [
    { id:'cadet', lvl:1, money:300000, xp:200, name:T('Курсант','Курсант','Cadet') },
    { id:'first', lvl:2, money:600000, xp:400, name:T('Халабони дуюм','Второй пилот','First officer') },
    { id:'captain', lvl:3, money:1500000, xp:800, name:T('Капитан','Капитан','Captain') },
    { id:'senior', lvl:5, money:3000000, xp:1500, name:T('Капитани калон','Старший капитан','Senior captain') },
    { id:'chief', lvl:7, money:6000000, xp:2500, name:T('Сарҳалабон','Шеф-пилот','Chief pilot') }
  ];
  /* the first eight missions were always open and stay open (no lvl) */
  const stageOf = { first:'cadet', bokhtar:'cadet', vakhsh:'cadet', kulob:'first', norak:'first', khujand:'captain', intl:'captain', pamir:'senior' };
  for (const m of F.missions) m.st = stageOf[m.id];
  const M = (st, id, from, to, ac, reward, xp, name, desc, more) => F.missions.push(Object.assign({ id, st, lvl: F.stages.find(s => s.id === st).lvl, from, to, ac, reward, xp, name: T(...name) }, desc ? { desc: T(...desc) } : {}, more || {}));
  M('cadet','soft','DYU','DYU','dhc6',90000,150,['Фуруди аввалини нарм','Первая мягкая посадка','First soft landing'],['Ба 400 м бароед ва дар DYU нарм нишинед: на бештар аз 220 fpm.','Наберите 400 м и мягко сядьте в DYU: не более 220 fpm.','Climb 400 m and land softly at DYU: 220 fpm at most.'],{ climb:400, fpm:220 });
  M('cadet','hisor','DYU','DYU','dhc6',100000,150,['Гашти Ҳисор','Облёт Гиссара','Hisor circuit'],['Аз болои Ҳисор гузаред ва баргардед.','Пролетите над Гиссаром и вернитесь.','Fly over Hisor and return.'],{ way:[{lat:38.526,lon:68.551,r:4000}] });
  M('first','garm','DYU','GRM','dhc6',260000,300,['Ба водии Рашт','В долину Рашта','Into the Rasht valley'],['Душанбе → Ғарм: майдони кӯтоҳи кӯҳӣ.','Душанбе → Гарм: короткий горный аэродром.','Dushanbe → Garm: a short mountain strip.']);
  M('first','panjakent','LBD','PJK','dhc6',280000,300,['Ба Панҷакент','В Пенджикент','To Panjakent'],['Аз Хуҷанд ба водии Зарафшон.','Из Худжанда в долину Зеравшана.','From Khujand into the Zeravshan valley.']);
  M('first','atr','DYU','TJU','atr72',300000,300,['Рейси минтақавӣ: Кӯлоб','Региональный рейс: Куляб','Regional service: Kulob'],['ATR 72-ро ба Кӯлоб расонед, фуруд на сахттар аз 300 fpm.','Доведите ATR 72 до Куляба, посадка не жёстче 300 fpm.','Take the ATR 72 to Kulob; touch down at 300 fpm or less.'],{ fpm:300 });
  M('captain','somonkhujand','DYU','LBD','b738',450000,450,['Somon Air: Душанбе → Хуҷанд','Somon Air: Душанбе → Худжанд','Somon Air: Dushanbe → Khujand'],['Бо 737-800-и Somon Air аз болои қаторкӯҳи Ҳисор. Баҳо на камтар аз 70.','На 737-800 Somon Air через Гиссарский хребет. Оценка не ниже 70.','The Somon Air 737-800 over the Hisor range. Score 70 or better.'],{ al:'somon', score:70 });
  M('captain','khorogatr','DYU','KHG','atr72',600000,550,['Ба Бадахшон','В Бадахшан','To Badakhshan'],['Душанбе → Хоруғ бо ATR 72: хати кӯтоҳ дар дараи танг.','Душанбе → Хорог на ATR 72: короткая полоса в узкой долине.','Dushanbe → Khorog in the ATR 72: a short runway in a narrow valley.']);
  M('captain','samarkand','DYU','SKD','b38m',650000,550,['Somon Air: Самарқанд','Somon Air: Самарканд','Somon Air: Samarkand'],null,{ al:'somon' });
  M('senior','somondubai','DYU','DXB','b739',1500000,900,['Somon Air: Дубай','Somon Air: Дубай','Somon Air: Dubai'],null,{ al:'somon', score:70 });
  M('senior','somonistanbul','DYU','IST','b38m',1700000,1000,['Somon Air: Истанбул','Somon Air: Стамбул','Somon Air: Istanbul'],null,{ al:'somon', fpm:300 });
  M('senior','murghob','KHG','MGB','dhc6',900000,800,['Боми ҷаҳон','Крыша мира','Roof of the world'],['Хоруғ → Мурғоб: фурудгоҳ дар баландии 3600 м.','Хорог → Мургаб: аэродром на высоте 3600 м.','Khorog → Murghob: a strip 3600 m above the sea.']);
  M('chief','lakes','DYU','DYU','dhc6',1200000,900,['Искандаркӯл','Искандеркуль','Iskanderkul'],['Аз болои қаторкӯҳ то Искандаркӯл ва бозгашт.','Через хребет к Искандеркулю и обратно.','Over the range to Iskanderkul and back.'],{ way:[{lat:39.075,lon:68.37,r:5000}], minAlt:3500 });
  M('chief','sarez','KHG','KHG','dhc6',1600000,1200,['Кӯли Сарез','Озеро Сарез','Lake Sarez'],['Аз Хоруғ то кӯли Сарез дар баландии на камтар аз 4500 м ва бозгашт.','От Хорога к озеру Сарез на высоте не ниже 4500 м и обратно.','From Khorog to Lake Sarez at 4500 m or higher, and back.'],{ way:[{lat:38.26,lon:72.75,r:7000}], minAlt:4500 });
  M('chief','moscow','DYU','DME','b738',2500000,1500,['Somon Air: Москва','Somon Air: Москва','Somon Air: Moscow'],['Рейси дарозтарин: фуруди нарм ва баҳои на камтар аз 80.','Самый длинный рейс: мягкая посадка и оценка не ниже 80.','The long one: a smooth landing and a score of 80 or better.'],{ al:'somon', fpm:250, score:80 });
  F.achievements = {
    takeoff:T('Аввалин парвоз ба ҳаво','Первый взлёт','First take-off'), landing:T('Аввалин фуруд','Первая посадка','First landing'),
    butter:T('Фуруди нарм (<180 fpm)','Мягкая посадка','Smooth landing (<180 fpm)'), mayday:T('Ҳавопайморо ҳангоми MAYDAY саломат шинондед','Благополучная аварийная посадка','Safe emergency landing'), norak:T('Норакро дидед','Увидел Нурек','Saw Norak'),
    vakhsh:T('Болои Вахш','Над Вахшем','Over Vakhsh'), intl:T('Парвозгари байналмилалӣ','Международник','International pilot'), ten:T('10 парвоз','10 полётов','10 flights')
  };
  const S = {
    fly:T('ПАРВОЗ','ЛЕТЕТЬ','FLY NOW'), map:T('ХАРИТАИ ҶАҲОН','КАРТА МИРА','WORLD MAP'), aircraft:T('ҲАВОПАЙМОҲО','САМОЛЁТЫ','AIRCRAFT'),
    airlines:T('ШИРКАТҲО','АВИАКОМПАНИИ','AIRLINES'), career:T('КАРЕРА','КАРЬЕРА','CAREER MODE'), multi:T('МУЛТИПЛЕЕР','МУЛЬТИПЛЕЕР','MULTIPLAYER'),
    airports:T('ФУРУДГОҲҲО','АЭРОПОРТЫ','AIRPORTS'), settings:T('ТАНЗИМОТ','НАСТРОЙКИ','SETTINGS'), back:T('Ба қафо','Назад','Back'),
    from:T('Аз куҷо','Откуда','From'), to:T('Ба куҷо','Куда','To'), airline:T('Ширкат','Авиакомпания','Airline'), plane:T('Ҳавопаймо','Самолёт','Aircraft'),
    dist:T('Масофа','Расстояние','Distance'), dur:T('Давомнокӣ','Длительность','Duration'), time:T('Вақти тахминӣ','Время в пути','Est. time'), mode:T('Реҷа','Режим','Mode'),
    free:T('Парвози озод','Свободный полёт','Free flight'), biz:T('Рейси тиҷоратӣ','Коммерческий рейс','Airline flight'),
    board:T('Ба саворшавӣ','К посадке','To boarding'), start:T('ОҒОЗИ ПАРВОЗ','НАЧАТЬ ПОЛЁТ','START FLIGHT'), startAir:T('Дар ҳаво оғоз кардан','Начать в воздухе','Start airborne'),
    showMap:T('Дар харита','На карте','Show on map'), short:T('Роҳи парвоз барои ин ҳавопаймо кӯтоҳ аст','Полоса слишком коротка для этого самолёта','Runway too short for this aircraft'),
    range:T('Сӯзишворӣ намерасад','Не хватит топлива','Out of range'), noMoney:T('Пул намерасад','Недостаточно денег','Not enough money'),
    own:T('Моликият','В собственности','Owned'), buy:T('Харидан','Купить','Buy'), sell:T('Фурӯхтан','Продать','Sell'), rent:T('Иҷора (1 рейс)','Аренда (1 рейс)','Rent (1 flight)'), rented:T('Иҷора шуд','Арендован','Rented'), select:T('Интихоб','Выбрать','Select'), selected:T('Интихобшуда','Выбран','Selected'),
    money:T('Маблағ','Деньги','Money'), level:T('Сатҳ','Уровень','Level'), rep:T('Обрӯ','Репутация','Reputation'),
    pilots:T('Халабонҳо','Пилоты','Pilots'), crew:T('Стюардҳо','Бортпроводники','Cabin crew'), hire:T('Киро кардан','Нанять','Hire'), fire:T('Ҷавоб додан','Уволить','Dismiss'),
    name:T('Номи ширкат','Название','Company name'), colors:T('Рангҳо','Цвета','Colours'), logo:T('Логотип','Логотип','Logo'), price:T('Нархи чипта (% аз муқаррарӣ)','Цена билета (% от базовой)','Ticket price (% of base)'),
    routes:T('Хатсайрҳо','Маршруты','Routes'), addRoute:T('Илова кардани хатсайри интихобшуда','Добавить выбранный маршрут','Add selected route'), runDay:T('Як рӯзи корӣ (ҷадвал)','Отработать день','Run one day of schedule'),
    upgrade:T('Такмили терминал','Расширить терминал','Upgrade terminal'),
    mission:T('Миссия','Миссия','Mission'), accept:T('Қабул','Принять','Accept'), done:T('Иҷро шуд','Выполнено','Done'), achievements:T('Дастовардҳо','Достижения','Achievements'), history:T('Таърихи парвозҳо','История полётов','Flight log'),
    search:T('Ҷустуҷӯ: Вахш, Норак…','Поиск: Вахш, Нурек…','Search: Vakhsh, Norak…'), setDep:T('Аз ин ҷо','Отсюда','Depart here'), setArr:T('Ба ин ҷо','Сюда','Fly here'), addLZ:T('Минтақаи фуруди хаёлӣ созед','Создать вымышленную площадку','Create fictional LZ'), lzMode:T('Ба харита ламс кунед','Коснитесь карты','Tap the map'),
    fiction:T('ХАЁЛӢ','ВЫМЫШЛ.','FICTIONAL'), real:T('Воқеӣ','Реальный','Real'), field:T('Аэродром (ҳолати кориаш тасдиқ нашудааст)','Аэродром (статус не подтверждён)','Airfield (status unverified)'), intlAp:T('Байналмилалӣ','Международный','International'),
    checkin:T('Бақайдгирӣ','Регистрация','Check-in'), baggage:T('Бор','Багаж','Baggage'), boarding:T('Саворшавӣ','Посадка','Boarding'), seat:T('Ҷои худро интихоб кунед (барои намои салон)','Выберите место (вид из салона)','Pick your seat (cabin view)'), skip:T('Гузаштан','Пропустить','Skip'), pax:T('Мусофирон','Пассажиры','Passengers'),
    pause:T('Таваққуф','Пауза','Paused'), resume:T('Идома','Продолжить','Resume'), restart:T('Аз нав','Заново','Restart'), quit:T('Ба меню','В меню','Main menu'),
    emergencies:T('Ҳолатҳои фавқулодда','Аварийные ситуации','Emergencies'), em_off:T('Хомӯш','Выкл.','Off'), em_rare:T('Кам-кам','Редко','Rare'), em_often:T('Зуд-зуд','Часто','Often'),
    em_engfire:T('сӯхтори муҳаррик','пожар двигателя','engine fire'), em_engfail:T('муҳаррик аз кор баромад','отказ двигателя','engine failure'), em_birds:T('бархӯрд бо паррандаҳо','столкновение с птицами','bird strike'), em_smoke:T('дуд дар салон','дым в салоне','smoke in the cabin'),
    em_rescue:T('Сӯхторнишонҳо кор мекунанд','Работают пожарные','Fire brigade at work'), em_bottle:T('Баллони оташнишонӣ кушода шуд','Огнетушитель двигателя сработал','Fire bottle discharged'), em_test:T('Санҷиши садама','Тест аварии','Test a failure'),
    globe:T('Глобус','Глобус','Globe'), viaStops:T('Бо сӯзишгирӣ','С дозаправкой','Fuel stops'), noStops:T('Ин ҳавопаймо ба он ҷо бо сӯзишгирӣ ҳам намерасад','Этот самолёт не долетит туда даже с дозаправками','This aircraft cannot get there, even with fuel stops'),
    directWith:T('Бе нишастан мерасад','Долетят без посадки','Can fly it direct'), flyLeg:T('Қисми аввал','Первый участок','Fly first leg'), nextLeg:T('Қисми навбатӣ','Следующий участок','Next leg'), choose:T('Интихоб','Выбрать','Choose'),
    school:T('Мактаби парвоз','Лётная школа','Flight school'), score2:T('Баҳо','Оценка','Score'), needWorld:T('Маълумоти ҷаҳон бор нашудааст','Данные мира не загружены','World data is not loaded'),
    atcLang:T('Забони радио (ATC)','Язык радиообмена (ATC)','ATC language'), aiTraffic:T('Ҳавопаймоҳои дигар','Другие самолёты','AI traffic'), tr_off:T('Хомӯш','Выкл.','Off'), tr_low:T('Кам','Мало','Low'), tr_high:T('Зиёд','Много','High'),
    pickHint:T('Фурудгоҳ, шаҳр ё кишвар…','Аэропорт, город или страна…','Airport, city or country…'), popular:T('Маъмултарин','Популярные','Popular'),
    crosswind:T('Боди паҳлӯӣ','Боковой ветер','Crosswind'), turbulence:T('Турбулентӣ','Турбулентность','Turbulence'),
    quality:T('Сифати графика','Качество графики','Graphics quality'), lang:T('Забон','Язык','Language'), sound:T('Садо','Звук','Sound'), weather:T('Обу ҳаво','Погода','Weather'), tod:T('Вақти рӯз','Время суток','Time of day'), season:T('Фасл','Сезон','Season'),
    clear:T('Соф','Ясно','Clear'), cloudy:T('Абрнок','Облачно','Cloudy'), rain:T('Борон','Дождь','Rain'), snow:T('Барф','Снег','Snow'), fog:T('Туман','Туман','Fog'), storm:T('Раъду барқ','Гроза','Storm'), summer:T('Тобистон','Лето','Summer'), winter:T('Зимистон','Зима','Winter'),
    invert:T('Асои идора: поён = боло (мисли ҳавопаймо)','Джойстик: на себя = вверх','Stick: pull down to climb'), reset:T('Тоза кардани пешрафт','Сбросить прогресс','Reset progress'), confirm:T('Боз ламс кунед барои тасдиқ','Нажмите ещё раз','Tap again to confirm'),
    online:T('Онлайн','Онлайн','Online'), offline:T('ОФЛАЙН','ОФЛАЙН','OFFLINE'), connect:T('Пайваст шудан','Подключиться','Connect'), disconnect:T('Ҷудо шудан','Отключиться','Disconnect'), server:T('Суроғаи сервер','Адрес сервера','Server address'), pname:T('Номи бозингар','Имя игрока','Player name'), room:T('Ҳуҷра (рейси муштарак)','Комната (общий рейс)','Room (shared flight)'), friends:T('Дӯстон','Друзья','Friends'), addFriend:T('Ба дӯстон','В друзья','Add friend'), join:T('Ба назди ӯ','Лететь к нему','Join'), send:T('Фиристодан','Отправить','Send'),
    rotate:T('Телефонро уфуқӣ гардонед','Поверните телефон горизонтально','Rotate your phone to landscape'), loading:T('Релеф бор мешавад…','Загрузка рельефа…','Loading terrain…'),
    realDem:T('Харита ва релефи воқеии Тоҷикистон бор шуд','Загружены реальные карта и рельеф Таджикистана','Real map and elevation of Tajikistan loaded'), synthDem:T('Релеф тақрибӣ аст (DEM дастрас нест)','Рельеф приблизительный (DEM недоступен)','Approximate relief (DEM unavailable)'),
    stall:T('СТОЛЛ!','СВАЛИВАНИЕ!','STALL!'), overspeed:T('СУРЪАТ АЗ ҲАД!','ПРЕВЫШЕНИЕ СКОРОСТИ!','OVERSPEED!'), pullup:T('БОЛО КАШЕД!','ТЯНИ ВВЕРХ!','PULL UP!'), gearW:T('ШАССИ!','ШАССИ!','GEAR!'), lowFuel:T('СӮЗИШВОРӢ КАМ!','МАЛО ТОПЛИВА!','LOW FUEL!'),
    gear:T('Шасси','Шасси','Gear'), flaps:T('Флап','Закрылки','Flaps'), ap:T('Автопилот','Автопилот','Autopilot'), lights:T('Чароғҳо','Огни','Lights'), brake:T('Тормоз','Тормоз','Brake'), spoil:T('Спойлер','Спойлер','Spoiler'), camera:T('Камера','Камера','Camera'), info:T('Маълумот','Инфо','Info'), doors:T('Дарҳо','Двери','Doors'), refuel:T('Сӯзишворӣ','Заправка','Refuel'), rate:T('Суръати вақт','Ускорение','Time rate'), skipCruise:T('Ба наздики мақсад','К месту назначения','Skip to approach'),
    crash:T('ҲАВОПАЙМО ШИКАСТ','КРУШЕНИЕ','CRASHED'), water:T('Ба об афтод','Упал в воду','Hit water'), gearC:T('Бе шасси','Без шасси','Gear not down'), hard:T('Зарбаи сахт','Жёсткий удар','Impact too hard'), bankC:T('Крен зиёд буд','Большой крен','Too much bank'), nose:T('Бинӣ поён буд','Нос вниз','Nose-first'), terrain:T('Бархӯрд ба релеф','Столкновение с рельефом','Terrain impact'),
    result:T('Натиҷаи парвоз','Итоги полёта','Flight report'), landingRate:T('Суръати фуруд','Скорость касания','Touchdown rate'), income:T('Даромад','Доход','Revenue'), fuelCost:T('Сӯзишворӣ','Топливо','Fuel'), salary:T('Маош','Зарплаты','Salaries'), fees:T('Ҳаққи фурудгоҳ','Сборы','Airport fees'), profit:T('Фоида','Прибыль','Profit'), satisf:T('Қаноатмандии мусофирон','Довольство пассажиров','Passenger satisfaction'), endFlight:T('Анҷоми парвоз','Завершить рейс','End flight'),
    help:T('Бархестан: тормози истро раҳо кунед → газ 100% → дар VR асоро ба худ кашед → шасси ва флапро бардоред.','Взлёт: снять стояночный тормоз → газ 100% → на VR взять ручку на себя → убрать шасси и закрылки.','Take-off: release the parking brake → throttle 100% → at VR pull the stick back → gear and flaps up.'),
    /* Phase 2: controls, ground handling, cockpit, warnings */
    ground:T('Замин','Земля','Ground'), gate:T('Гейт','Гейт','Gate'),
    apprArmed:T('APPR омода: NAV то нуқтаи оғози фуруд мебарад','APPR взведён: NAV выведет в точку начала захода','APPR armed: NAV flies to the initial approach fix'),
    gateHelp:T('Шумо дар гейти {g}. Дарҳоро пӯшед ва трапро дур кунед → муҳаррик → «Пушбэк» → то хати парвоз такси кунед.','Вы у гейта {g}. Уберите трап, закройте двери → запустите двигатели → «Буксировка» → рулите на полосу.','You are at gate {g}. Remove the bridge, close doors → start engines → Pushback → taxi to the runway.'),
    fixed:T('шассии доимӣ','неубирающееся','fixed gear'), onGround:T('дар замин','на земле','on the ground'), parkMoving:T('Тормози ист ҳангоми ҳаракат!','Стояночный тормоз на ходу!','Parking brake while moving!'),
    panelLight:T('Равшании асбобҳо','Подсветка приборов','Panel light'), engStarting:T('Муҳаррикҳо ба кор медароянд…','Запуск двигателей…','Starting engines…'), engAir:T('Дар ҳаво муҳаррикро хомӯш кардан мумкин нест','В воздухе выключить нельзя','Cannot shut down in flight'),
    engStart:T('Муҳаррикро равшан кардан','Запустить двигатели','Start engines'), engStop:T('Муҳаррикро хомӯш кардан','Выключить двигатели','Stop engines'),
    stopFirst:T('аввал истед','сначала остановитесь','stop first'), needStand:T('Аввал дар ҷои истгоҳ (гейт) истед','Сначала встаньте на стоянку у гейта','Park on a stand at a gate first'), closeDoors:T('Дарҳоро пӯшед','Закройте двери','Close the doors'), clearServices:T('Аввал техникаи заминиро дур кунед','Сначала уберите наземную технику','Remove the ground equipment first'),
    pushback:T('Пушбэк','Буксировка','Pushback'), pushbackGo:T('Пушбэк оғоз шуд','Буксировка началась','Pushback started'), pushbackDone:T('Пушбэк тамом. Тормозро раҳо кунед ва такси кунед.','Буксировка окончена. Снимите тормоз и рулите.','Pushback complete. Release the brake and taxi.'),
    boarded:T('Саворшавӣ тамом. Дарҳоро пӯшед.','Посадка завершена. Закройте двери.','Boarding complete. Close the doors.'), vrRotate:T('бинӣ боло','поднимайте нос','rotate'),
    doorsOpen:T('Дарҳо кушода','Двери открыты','Doors open'), doorsClosed:T('Дарҳо пӯшида','Двери закрыты','Doors closed'),
    wiper:T('Тозакунаки шиша','Дворники','Wipers'), belts:T('Камарбандҳо','Ремни','Seat belts'), panel2d:T('Асбобҳои калон','Крупные приборы','Large instruments'), parkBrake:T('Тормози ист','Стояночный тормоз','Parking brake'), chime:T('Занги салон','Сигнал в салон','Cabin chime'),
    sv_bridge:T('Трапи телескопӣ','Телетрап','Jet bridge'), sv_stairs:T('Зинапоя','Трап','Stairs'), sv_bus:T('Автобус','Автобус','Bus'), sv_fuel:T('Сӯзишворӣ','Топливозаправщик','Fuel truck'), sv_baggage:T('Бағоҷ','Багаж','Baggage'),
    ph_parked:T('ДАР ИСТГОҲ','СТОЯНКА','PARKED'), ph_pushback:T('ПУШБЭК','БУКСИРОВКА','PUSHBACK'), ph_taxi:T('ТАКСИ','РУЛЕНИЕ','TAXI'), ph_takeoff:T('БАРХЕСТАН','ВЗЛЁТ','TAKE-OFF'), ph_flight:T('ПАРВОЗ','ПОЛЁТ','CRUISE'), ph_landing:T('ФУРУД','ЗАХОД','LANDING'),
    cam_chase:T('Аз паси ҳавопаймо','Следом','Chase'), cam_cockpit:T('Кабина','Кабина','Flight deck'), cam_captain:T('Капитан','Капитан','Captain'), cam_fo:T('Халабони дуюм','Второй пилот','First officer'), cam_cabin:T('Салон','Салон','Cabin'), cam_wing:T('Бол','Крыло','Wing'),
    cam_engine:T('Муҳаррик','Двигатель','Engine'), cam_tail:T('Дум','Хвост','Tail'), cam_orbit:T('Давр задан','Облёт','Orbit'), cam_landing:T('Фуруд','Посадочная','Landing'), cam_cinema:T('Синамоӣ','Кино','Cinematic'), cam_tower:T('Бурҷ','Вышка','Tower'),
    lt_beacon:T('Маёчок','Маяк','Beacon'), lt_nav:T('Навигатсионӣ','Навигационные','Navigation'), lt_strobe:T('Строб','Стробы','Strobes'), lt_landing:T('Фуруд','Посадочные','Landing'), lt_taxi:T('Такси','Рулёжные','Taxi'), lt_dome:T('Чароғи кабина','Плафон кабины','Dome light'),
    windshear:T('ТАҒЙИРИ БОД!','СДВИГ ВЕТРА!','WINDSHEAR!'), sink:T('ЗУД ПОЁН МЕРАВЕД!','БОЛЬШАЯ ВЕРТИКАЛЬНАЯ!','SINK RATE!'), flapSpeed:T('СУРЪАТ БАРОИ ФЛАП ЗИЁД!','СКОРОСТЬ ДЛЯ ЗАКРЫЛКОВ!','FLAP SPEED!'), gearSpeed:T('СУРЪАТ БАРОИ ШАССИ ЗИЁД!','СКОРОСТЬ ДЛЯ ШАССИ!','GEAR SPEED!'),
    flapsW:T('ФЛАП!','ЗАКРЫЛКИ!','FLAPS!'), bankW:T('КРЕН ЗИЁД!','БОЛЬШОЙ КРЕН!','BANK ANGLE!'), parkW:T('ТОРМОЗИ ИСТ!','СТОЯНОЧНЫЙ ТОРМОЗ!','PARKING BRAKE!'), configW:T('ФЛАП БАРОИ БАРХЕСТАН!','КОНФИГУРАЦИЯ ВЗЛЁТА!','TAKE-OFF CONFIG!'),
    /* landing score */
    score:T('Баҳои фуруд','Оценка посадки','Landing score'), sPos:T('Нуқтаи расиш','Точка касания','Touchdown point'), sVs:T('Суръати амудӣ','Вертикальная скорость','Vertical speed'), sAlign:T('Самт нисбат ба хат','Соосность с полосой','Alignment'), sWind:T('Боди паҳлуӣ','Боковой ветер','Crosswind handling'), sSmooth:T('Ҳамворӣ','Плавность','Smoothness'),
    /* settings */
    auto:T('Тағйирёбанда','Меняющаяся','Changing'), live:T('Воқеӣ (ҳозир)','Реальная (сейчас)','Live (now)'), liveOk:T('Обу ҳавои воқеӣ','Реальная погода','Live weather'), noLive:T('Обу ҳавои воқеӣ дастрас нест (интернет)','Реальная погода недоступна (интернет)','Live weather is not available (internet)'),
    hudGates:T('Дарвозаҳои фуруд дар осмон','Посадочные ворота в небе','Landing gates in the sky'), tip_good:T('✓ Хуб','✓ Хорошо','✓ On path'), tip_up:T('↑ Баландтар','↑ Выше','↑ Go higher'), tip_down:T('↓ Пасттар','↓ Ниже','↓ Go lower'), tip_left:T('← Чаптар','← Левее','← Left'), tip_right:T('Ростар →','Правее →','Right →'), tip_slow:T('Суръатро кам кунед','Убавьте скорость','Slow down'), tip_fast:T('Суръатро зиёд кунед','Добавьте скорость','Speed up'), tip_gear:T('Шассиро бароред!','Выпустите шасси!','Gear down!'), tip_flaps:T('Флапсро бароред','Выпустите закрылки','Flaps down'), tip_sink:T('⚠︎ Тез фуромада истодаед','⚠︎ Быстро снижаетесь','⚠︎ Sinking fast'), tip_flare:T('Бинӣ каме боло','Нос чуть вверх','Flare'),
    dailyT:T('Парвози рӯз','Полёт дня','Flight of the day'), hdT:T('Релефи дақиқи ҷаҳон (интернет)','Подробный рельеф мира (интернет)','Detailed world terrain (internet)'), startAt:T('Оғоз аз','Начать с','Start at'), atRunway:T('Хати парвоз','Полоса','Runway'), atGate:T('Гейт (бо хизматрасонии заминӣ)','Гейт (с наземным обслуживанием)','Gate (with ground services)'),
    sens:T('Ҳассосияти асо','Чувствительность ручки','Stick sensitivity'), rudSens:T('Ҳассосияти руль','Чувствительность руля','Rudder sensitivity'), deadZone:T('Минтақаи бетаъсир','Мёртвая зона','Dead zone'), response:T('Вокуниши асо','Отклик ручки','Stick response'),
    r_real:T('Воқеӣ','Реалистичный','Realistic'), r_linear:T('Хаттӣ','Линейный','Linear'), r_soft:T('Нарм','Мягкий','Soft'),
    hudMap:T('Харитаи хурд','Мини-карта','Mini-map'), hudData:T('Маълумоти асосии парвоз','Основные данные полёта','Main flight data'), hudExtra:T('Сӯзишворӣ, бод, ETA','Топливо, ветер, ETA','Fuel, wind, ETA'), hudGuide:T('Роҳнамо (ILS, такси)','Подсказки (ILS, руление)','Guidance (ILS, taxi)'), hudCtx:T('Тугмаҳо мувофиқи вазъият','Кнопки по обстановке','Contextual controls'),
    on:T('Фаъол','Вкл','On'), off:T('Хомӯш','Выкл','Off'), voice:T('Овози ATC ва эълонҳо','Голос ATC и объявления','ATC and PA voice'), controlsH:T('Идоракунӣ','Управление','Controls'), hudH:T('Экрани парвоз (HUD)','Экран полёта (HUD)','Flight HUD')
  };
  /* ATC phrases: {cs} callsign, {rw} runway, {ap} airport */
  F.atcText = {
    clr:T('{cs}, {ap}: иҷозати парвоз дода шуд. Хати {rw}.','{cs}, {ap}: маршрут разрешён. Полоса {rw}.','{cs}, {ap}: cleared to destination. Runway {rw}.'),
    taxi:T('{cs}, то хати {rw} ҳаракат кунед.','{cs}, руление к полосе {rw} разрешаю.','{cs}, taxi to runway {rw}.'),
    takeoff:T('{cs}, хати {rw}, бархестан иҷозат аст.','{cs}, полоса {rw}, взлёт разрешаю.','{cs}, runway {rw}, cleared for take-off.'),
    land:T('{cs}, хати {rw}, фуруд иҷозат аст.','{cs}, полоса {rw}, посадку разрешаю.','{cs}, runway {rw}, cleared to land.'),
    emerg:T('{cs}, ҳолати фавқулодда қабул шуд. Наздиктарин фурудгоҳ: {ap}, хати {rw}. Ҳама хатҳо озоданд.','{cs}, аварию принял. Ближайший аэродром: {ap}, полоса {rw}. Все полосы свободны.','{cs}, mayday acknowledged. Nearest airport: {ap}, runway {rw}. All runways are yours.'),
    far:T('{cs}, аввал ба фурудгоҳ наздик шавед.','{cs}, сначала приблизьтесь к аэродрому.','{cs}, get closer to the airport first.'),
    air:T('{cs}, шумо ҳоло дар ҳаво ҳастед.','{cs}, вы уже в воздухе.','{cs}, you are already airborne.'),
    gnd:T('{cs}, шумо ҳоло дар замин ҳастед.','{cs}, вы ещё на земле.','{cs}, you are still on the ground.'),
    order:T('{cs}, аввал иҷозати хатсайр гиред.','{cs}, сначала запросите разрешение.','{cs}, request clearance first.'),
    viol:T('{cs}, шумо бе иҷозат бархестед! Обрӯ −2.','{cs}, взлёт без разрешения! Репутация −2.','{cs}, take-off without clearance! Reputation −2.'),
    push:T('{cs}, пушбэк ва оғози муҳаррик иҷозат аст. Хати {rw}.','{cs}, буксировку и запуск разрешаю. Полоса {rw}.','{cs}, push and start approved. Runway {rw}.'),
    gateAssign:T('{cs}, ба гейти {g} ҳаракат кунед.','{cs}, руление к гейту {g}.','{cs}, taxi to gate {g}.'),
    bClr:T('Хатсайр','Маршрут','Clearance'), bTaxi:T('Такси','Руление','Taxi'), bTo:T('Бархестан','Взлёт','Take-off'), bLand:T('Фуруд','Посадка','Landing'), bEm:T('MAYDAY','MAYDAY','MAYDAY')
  };
  F.paText = {
    board:T('Ассалому алайкум! Хуш омадед ба борти {al}. Парвоз ба {ap}.','Добро пожаловать на борт {al}. Рейс в {ap}.','Welcome aboard {al}. This is our flight to {ap}.'),
    up:T('Мусофирони муҳтарам, мо ба баландӣ баромадем.','Уважаемые пассажиры, мы набрали высоту.','Ladies and gentlemen, we are climbing out.'),
    down:T('Ба фуруд омода шавед, камарбандҳоро бандед.','Мы начинаем снижение, пристегните ремни.','We are beginning our approach, fasten seat belts.'),
    bye:T('Мо ба {ap} расидем. Роҳи сафед!','Мы прибыли в {ap}. Всего доброго!','We have arrived at {ap}. Goodbye!'),
    belts:T('Лутфан камарбандҳоро бандед.','Пожалуйста, пристегните ремни.','Please fasten your seat belts.'),
    turb:T('Турбулентият. Дар ҷойҳоятон бошед.','Турбулентность. Оставайтесь на местах.','Turbulence. Please remain seated.')
  };
  F.addStrings = o => Object.assign(S, o);
  F.lang = 'tj';
  F.t = k => (S[k] ? S[k][F.lang] : k);
  F.L = o => (o ? o[F.lang] || o.en : '');
})(typeof window !== 'undefined' ? window : globalThis);
