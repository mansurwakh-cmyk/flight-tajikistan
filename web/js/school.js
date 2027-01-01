/* school.js — version 5.00: the flight school. Eleven lessons; each step is a condition on the real flight state,
   so a step is ticked only when the aircraft actually does it. No DOM, tested in Node. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const T = (tj, ru, en) => ({ tj, ru, en });
  const D = Math.PI / 180;
  const diff = (a, b) => ((a - b) % 360 + 540) % 360 - 180;
  const hdg = s => ((s.psi / D) % 360 + 360) % 360;
  /* step: text, test(s, c), seconds it must hold. c: { alt0, hdg0, landed, mayday, dist(lat, lon) } */
  const step = (text, test, hold) => ({ text, test, hold: hold || 0 });
  const onRunway = fpm => step(T(`Ба хати парвоз нишинед (то ${fpm} fpm)`, `Сядьте на полосу (до ${fpm} fpm)`, `Touch down on the runway (${fpm} fpm or less)`), (s, c) => !!c.landed && !!c.landed.runway && c.landed.fpm <= fpm);
  const stop = step(T('Пурра истед: газ 0, тормоз', 'Остановитесь: газ 0, тормоз', 'Come to a stop: throttle idle, brake'), s => s.onGround && s.gs < 1);

  const S = F.school = {};
  S.lessons = [
    { id: 'controls', name: T('Идоракунии асосӣ', 'Основы управления', 'Basic controls'), brief: T('Асо, тормоз ва газ.', 'Ручка и газ.', 'The stick and the throttle.'), from: 'DYU', ac: 'dhc6', airborne: true, par: 120, steps: [
      step(T('Ба чап кҷ шавед (на кам аз 20°)', 'Накрените влево (не меньше 20°)', 'Bank left, 20° or more'), s => s.phi < -20 * D, 1),
      step(T('Ба рост кҷ шавед (на кам аз 20°)', 'Накрените вправо (не меньше 20°)', 'Bank right, 20° or more'), s => s.phi > 20 * D, 1),
      step(T('Болҳоро рост нигоҳ доред (5 сония)', 'Держите крылья ровно (5 секунд)', 'Hold the wings level for 5 seconds'), s => Math.abs(s.phi) < 5 * D, 5),
      step(T('Бинии ҳавопайморо боло бардоред (8°)', 'Поднимите нос (8°)', 'Raise the nose to 8°'), s => s.theta > 8 * D, 1),
      step(T('Газро то 40% кам кунед', 'Убавьте газ до 40%', 'Reduce the throttle to 40%'), s => s.throttle <= 0.42, 2),
      step(T('Газро то 90% зиёд кунед', 'Дайте газ 90%', 'Advance the throttle to 90%'), s => s.throttle >= 0.88, 2)
    ] },
    { id: 'takeoff', name: T('Бархестан', 'Взлёт', 'Take-off'), brief: T('Аз хати парвози Душанбе.', 'С полосы Душанбе.', 'From the runway at Dushanbe.'), from: 'DYU', ac: 'atr72', par: 150, steps: [
      step(T('Тормози истро раҳо кунед', 'Снимите стояночный тормоз', 'Release the parking brake'), s => !s.parking),
      step(T('Газ 100%', 'Газ 100%', 'Full throttle'), s => s.throttle > 0.95),
      step(T('Дар суръати VR асоро ба худ кашед', 'На VR возьмите ручку на себя', 'At VR pull the stick back'), s => !s.onGround),
      step(T('Шассиро бардоред', 'Уберите шасси', 'Gear up'), s => !s.onGround && !s.gearDown),
      step(T('Ба 300 м баландӣ бароед', 'Наберите 300 м', 'Climb to 300 m above the ground'), s => s.agl > 300),
      step(T('Флапро пурра бардоред', 'Уберите закрылки', 'Flaps up'), s => s.flaps === 0)
    ] },
    { id: 'climb', name: T('Баландшавӣ', 'Набор высоты', 'Climbing'), brief: T('Суръати амудӣ ва ҳамворкунӣ.', 'Вертикальная скорость и выравнивание.', 'Vertical speed and levelling off.'), from: 'DYU', ac: 'dhc6', airborne: true, par: 240, steps: [
      step(T('Бо 500 fpm ё зиёдтар бароед (10 сония)', 'Набирайте 500 fpm и больше (10 секунд)', 'Climb at 500 fpm or more for 10 seconds'), s => s.vs > 2.5, 10),
      step(T('300 м боло равед', 'Поднимитесь на 300 м', 'Gain 300 m'), (s, c) => s.alt > c.alt0 + 300),
      step(T('Ҳамвор шавед: баландиро нигоҳ доред (10 сония)', 'Выровняйтесь: держите высоту (10 секунд)', 'Level off and hold the height for 10 seconds'), s => Math.abs(s.vs) < 1.2, 10)
    ] },
    { id: 'turns', name: T('Гардиш', 'Развороты', 'Turning'), brief: T('Гардиши ҳамвор ба самти лозима.', 'Плавный разворот на курс.', 'Smooth turns onto a heading.'), from: 'DYU', ac: 'dhc6', airborne: true, par: 240, maxBank: 40, steps: [
      step(T('90° ба рост гардед ва рост шавед', 'Разворот вправо на 90° и выход', 'Turn right 90° and roll out'), (s, c) => Math.abs(diff(hdg(s), c.hdg0 + 90)) < 8 && Math.abs(s.phi) < 7 * D, 3),
      step(T('180° ба чап гардед ва рост шавед', 'Разворот влево на 180° и выход', 'Turn left 180° and roll out'), (s, c) => Math.abs(diff(hdg(s), c.hdg0 - 90)) < 8 && Math.abs(s.phi) < 7 * D, 3)
    ] },
    { id: 'nav', name: T('Навигатсия', 'Навигация', 'Navigation'), brief: T('Аз рӯи харита ба нуқта расед ва баргардед.', 'Долетите до точки по карте и вернитесь.', 'Fly to a point on the map and back.'), from: 'DYU', ac: 'dhc6', airborne: true, par: 600, steps: [
      step(T('Ба Ҳисор парвоз кунед (харитаро кушоед)', 'Долетите до Гиссара (откройте карту)', 'Fly over Hisor (open the map)'), (s, c) => c.dist(38.526, 68.551) < 3000),
      step(T('Ба Душанбе (DYU) баргардед', 'Вернитесь к Душанбе (DYU)', 'Come back over Dushanbe airport (DYU)'), (s, c) => c.dist(38.5433, 68.825) < 4000)
    ] },
    { id: 'autopilot', name: T('Автопилот', 'Автопилот', 'Autopilot'), brief: T('Автопилотро фаъол кунед ва баландӣ диҳед.', 'Включите автопилот и задайте высоту.', 'Engage the autopilot and give it a height.'), from: 'DYU', ac: 'a320', airborne: true, par: 300, steps: [
      step(T('Тугмаи AP → Фаъол', 'Кнопка AP → включить', 'AP button → engage'), s => s.ap.on),
      step(T('Баландии AP-ро 300 м зиёд кунед', 'Задайте высоту на 300 м выше', 'Set the AP altitude 300 m higher'), (s, c) => s.ap.on && s.ap.alt >= c.apAlt0 + 250),
      step(T('Интизор шавед, ки ҳавопаймо он баландиро гирад', 'Дождитесь выхода на высоту', 'Wait until the aircraft captures it'), s => s.ap.on && Math.abs(s.alt - s.ap.alt) < 45 && Math.abs(s.vs) < 2, 5),
      step(T('Автопилотро хомӯш кунед', 'Выключите автопилот', 'Disengage the autopilot'), s => !s.ap.on, 2)
    ] },
    { id: 'landing', name: T('Фуруд', 'Посадка', 'Landing'), brief: T('Шумо аллакай дар хати фуруд: суръатро нигоҳ доред, дар 10 м бинӣ каме боло.', 'Вы на глиссаде: держите скорость, у земли чуть поднимите нос.', 'You are on final: hold the speed, raise the nose a little near the ground.'), from: 'DYU', ac: 'dhc6', approach: true, par: 240, steps: [onRunway(350), stop] },
    { id: 'crosswind', name: T('Боди паҳлӯӣ', 'Боковой ветер', 'Crosswind landing'), brief: T('Бод аз паҳлӯ меовард: самтро бо руль ислоҳ кунед.', 'Ветер сбоку: держите ось полосы педалями.', 'The wind pushes you sideways: keep to the centre line with the rudder.'), from: 'DYU', ac: 'atr72', approach: true, wx: 'crosswind', par: 240, steps: [onRunway(400), stop] },
    { id: 'mountain', name: T('Парвози кӯҳӣ', 'Горный полёт', 'Mountain flying'), brief: T('Аз Хоруғ, дар дараи танг, ба баландӣ бароед.', 'Из Хорога в узкой долине наберите высоту.', 'Climb out of the narrow valley at Khorog.'), from: 'KHG', ac: 'dhc6', par: 600, steps: [
      step(T('Бархезед', 'Взлетите', 'Take off'), s => !s.onGround),
      step(T('Аз сатҳи замин 500 м боло бароед, бе бархӯрд', 'Поднимитесь на 500 м над землёй', 'Get 500 m above the ground'), s => s.agl > 500),
      step(T('Ба баландии 4000 м расед', 'Наберите 4000 м над морем', 'Reach 4000 m above sea level'), s => s.alt > 4000)
    ] },
    { id: 'night', name: T('Парвози шабона', 'Ночной полёт', 'Night flying'), brief: T('Чароғҳои хати парвозро бинед ва нишинед.', 'Сядьте по огням полосы.', 'Land by the runway lights.'), from: 'DYU', ac: 'dhc6', approach: true, hour: 22, par: 240, steps: [onRunway(400), stop] },
    { id: 'emergency', name: T('Ҳолати фавқулодда', 'Аварийная ситуация', 'Emergency'), brief: T('Баъди бархестан муҳаррик аз кор мебарояд. Саломат нишинед.', 'После взлёта откажет двигатель. Сядьте благополучно.', 'An engine will fail after take-off. Land safely.'), from: 'DYU', ac: 'atr72', emergency: 'engfail', par: 600, steps: [
      step(T('Бархезед', 'Взлетите', 'Take off'), s => !s.onGround),
      step(T('Садама: баландиро нигоҳ доред ва ба фурудгоҳ баргардед', 'Отказ: держите высоту и возвращайтесь', 'Failure: keep flying and turn back to the airport'), (s, c) => c.mayday),
      step(T('Ба хати парвоз саломат нишинед', 'Благополучно сядьте на полосу', 'Land safely on a runway'), (s, c) => !!c.landed && !!c.landed.runway),
      stop
    ] }
  ];
  S.get = id => S.lessons.find(l => l.id === id) || null;

  /* one attempt at a lesson */
  S.start = function (lesson, s) {
    const a = { lesson, i: 0, held: 0, time: 0, penalty: 0, banked: false, done: false, alt0: s.alt, hdg0: hdg(s), apAlt0: s.ap.alt };
    /* call every frame; returns true when a step has just been completed */
    a.step = function (dt, s, c) {
      if (a.done) return false;
      a.time += dt;
      if (lesson.maxBank && !a.banked && Math.abs(s.phi) > lesson.maxBank * D) { a.banked = true; a.penalty += 15; }
      const st = lesson.steps[a.i];
      if (!st.test(s, Object.assign(c, { alt0: a.alt0, hdg0: a.hdg0, apAlt0: a.apAlt0 }))) { a.held = 0; return false; }
      if ((a.held += dt) < st.hold) return false;
      a.held = 0; a.i++;
      if (a.i >= lesson.steps.length) a.done = true;
      return true;
    };
    /* 100, less a point for every 4 seconds over the usual time, a hard touchdown and steep banking */
    a.score = function (landed) {
      const slow = Math.max(0, a.time - lesson.par) / 4, hard = landed ? Math.max(0, landed.fpm - 180) / 8 : 0;
      return Math.round(Math.max(10, Math.min(100, 100 - slow - hard - a.penalty)));
    };
    return a;
  };
  if (typeof module !== 'undefined') module.exports = S;
})(typeof window !== 'undefined' ? window : globalThis);
