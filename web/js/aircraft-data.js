/* aircraft-data.js — performance, dimensions, handling and shape of every type (approximate public figures, tuned for gameplay) */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  // id, maker, name, length, span, fuselage dia, wing area, OEW, MTOW, thrust N, fuel kg, tsfc, seats, price $M, min runway, range km, pitch °/s, roll °/s
  function a(id, maker, name, len, span, dia, S, oew, mtow, thrust, fuel, tsfc, seats, price, minRwy, range, qmax, pmax, extra) {
    return Object.assign({ id, maker, name, len, span, dia, S, oew, mtow, thrust, fuelMax: fuel, tsfc, seats, price: price * 1e6, minRwy, range,
      qmax, pmax, cd0: 0.021, vctrl: 70, vmo: 180, ceil: 12500, gearH: dia / 2 + dia * 0.55, engines: 2, cruise: 230,
      // handling: how fast roll / pitch / yaw answer the controls (1/s), rudder power, engine spool rate, flap and gear limit speeds (m/s IAS)
      kp: 4, kq: 3, kr: 3, rud: 0.2, spool: 0.26, vfe: [999, 128, 103, 90], vle: 140, fbw: false, startTime: 14,
      // shape
      nose: 'boeing', winglet: 'blended', eng: 0.5, ttail: false, blades: 0, mainAxles: 1, abreast: 6 }, extra || {});
  }
  const B = 'Boeing', A = 'Airbus';
  const nb = { cruise: 230 };
  const wide = o => Object.assign({ fbw: true, kr: 2.2, rud: 0.16, spool: 0.23, startTime: 18, mainAxles: 2, abreast: 9 }, o);
  const bus = o => Object.assign({ fbw: true, nose: 'airbus', winglet: 'fence', kp: 4.4, kq: 3.2 }, o);
  const tp = o => Object.assign({ prop: true, highWing: true, ttail: true, blades: 6, winglet: 'none', ceil: 7600, abreast: 4, startTime: 10, cd0: 0.028, rud: 0.26, spool: 0.45 }, o);

  F.aircraft = [
    a('dhc6','De Havilland Canada','DHC-6 Twin Otter',15.8,19.8,1.75,39,3400,5670,21000,1100,2.4e-5,19,6,700,1400,8,28,{ prop:true, highWing:true, fixedGear:true, blades:3, winglet:'none', nose:'otter', abreast:3, cd0:0.034, vctrl:36, vmo:87, ceil:7600, gearH:2.0, cruise:80, kp:6, kq:4.5, kr:4, rud:0.3, spool:0.55, vfe:[999,53,50,47], vle:999, torque:0.025, startTime:8 }),
    a('atr72','ATR','ATR 72-600',27.2,27.1,2.77,61,13500,23000,76000,5000,1.7e-5,70,26,1400,1500,6.5,22,tp({ nose:'atr', vctrl:48, vmo:128, cruise:140, vprop:300, kp:5, kq:3.8, kr:3.4, vfe:[999,95,88,80], vle:100 })),
    a('q400','De Havilland Canada','Dash 8 Q400',32.8,28.4,2.69,63,17800,29600,108000,5300,1.7e-5,78,32,1500,2000,6.5,22,tp({ nose:'q400', vctrl:54, vmo:146, cruise:165, vprop:340, kp:4.8, kq:3.6, kr:3.2, vfe:[999,103,93,85], vle:110 })),
    a('e190','Embraer','Embraer E190',36.2,28.7,3.0,92.5,27700,51800,168000,13000,1.65e-5,100,53,1750,4500,6,24,{ nose:'ejet', abreast:4, fbw:true, kp:4.6, kq:3.3, eng:0.55, cruise:225 }),
    a('e195','Embraer','Embraer E195',38.7,28.7,3.0,92.5,28700,52300,168000,13000,1.65e-5,120,58,1900,4200,5.8,23,{ nose:'ejet', abreast:4, fbw:true, kp:4.4, kq:3.1, eng:0.55, cruise:225 }),
    a('b737',B,'Boeing 737-700',33.6,35.8,3.76,125,37600,70000,205000,20900,1.75e-5,149,80,1800,5900,6.5,22,Object.assign({ kp:4, kq:3.1 }, nb)),
    a('b738',B,'Boeing 737-800',39.5,35.8,3.76,125,41400,79000,242000,20900,1.75e-5,189,90,2000,5400,6,20,{ kp:3.6, kq:2.8 }),
    a('b739',B,'Boeing 737-900ER',42.1,35.8,3.76,125,44700,85100,242000,23800,1.75e-5,215,101,2300,5500,5.4,19,{ kp:3.3, kq:2.5 }),
    a('b38m',B,'Boeing 737 MAX 8',39.5,35.9,3.76,127,45000,82200,260000,20700,1.5e-5,189,110,2000,6500,6,20,{ winglet:'split', eng:0.6, chevron:true, kp:3.5, kq:3, spool:0.28 }),
    a('a319',A,'Airbus A319',33.8,35.8,3.95,122.6,40800,75500,214000,19000,1.65e-5,156,92,1850,6900,6.5,23,bus({ kp:4.7, kq:3.4 })),
    a('a320',A,'Airbus A320',37.6,35.8,3.95,122.6,42600,78000,240000,19000,1.65e-5,180,95,2000,6100,6,22,bus({})),
    a('a20n',A,'Airbus A320neo',37.6,35.8,3.95,122.6,44300,79000,242000,19000,1.45e-5,186,111,2000,6500,6,22,bus({ winglet:'sharklet', eng:0.62, spool:0.28 })),
    a('a321',A,'Airbus A321',44.5,35.8,3.95,122.6,48500,93500,294000,23700,1.65e-5,220,118,2300,5950,5.2,20,bus({ winglet:'sharklet', kp:3.8, kq:2.7 })),
    a('a333',A,'Airbus A330-300',63.7,60.3,5.64,362,124500,242000,632000,78000,1.6e-5,300,230,2400,11700,4.5,15,wide({ nose:'airbus', winglet:'canted', eng:0.52, abreast:8, kp:2.6, kq:2.1, spool:0.22 })),
    a('a359',A,'Airbus A350-900',66.8,64.8,5.96,442,142400,280000,750000,108000,1.4e-5,325,300,2500,15000,4.5,15,wide({ nose:'a350', winglet:'curved', eng:0.58, kp:2.7, kq:2.1 })),
    a('b789',B,'Boeing 787-9 Dreamliner',62.8,60.1,5.77,377,129000,254000,640000,101000,1.4e-5,296,250,2400,14000,4.5,15,wide({ nose:'b787', winglet:'raked', eng:0.57, chevron:true, kp:2.8, kq:2.2, kr:2.3 })),
    a('b78x',B,'Boeing 787-10',68.3,60.1,5.77,377,135500,254000,676000,101000,1.4e-5,330,338,2700,11900,4.2,14,wide({ nose:'b787', winglet:'raked', eng:0.57, chevron:true, kp:2.6, kq:2.0 })),
    a('b77w',B,'Boeing 777-300ER',73.9,64.8,6.2,437,167800,351500,1026000,145500,1.55e-5,396,340,2700,13600,4,13,wide({ winglet:'raked', eng:0.62, mainAxles:3, abreast:10, kp:2.2, kq:1.8, kr:1.9, rud:0.14, spool:0.21, startTime:20 })),
    a('b744',B,'Boeing 747-400',70.7,64.4,6.5,525,178800,396900,1128000,163000,1.6e-5,416,266,2800,13400,3.8,12,wide({ fbw:false, winglet:'canted', eng:0.4, engines:4, hump:true, abreast:10, kp:2.0, kq:1.7, kr:1.7, rud:0.13, spool:0.2, startTime:24 })),
    a('a388',A,'Airbus A380-800',72.7,79.8,7.14,845,277000,575000,1280000,253000,1.55e-5,525,400,2800,15000,3.5,11,wide({ nose:'airbus', winglet:'fence', engines:4, eng:0.42, doubleDeck:true, abreast:10, kp:1.8, kq:1.6, kr:1.6, rud:0.12, spool:0.19, startTime:24 }))
  ];
  /* freighters (5.00): no passenger windows; cargo = the most they carry, kg */
  const freight = (cargo, o) => wide(Object.assign({ freighter: true, cargo, fbw: false }, o));
  F.aircraft.push(
    a('b763f',B,'Boeing 767-300F',54.9,47.6,5.03,283,86000,186900,564000,73000,1.65e-5,4,220,2300,6000,4.5,15,freight(52000,{ winglet:'blended', eng:0.6, abreast:7, kp:2.8, kq:2.2 })),
    a('b77f',B,'Boeing 777F',63.7,64.8,6.2,437,144400,347800,1026000,145000,1.55e-5,4,350,2700,9200,4,13,freight(102000,{ winglet:'raked', eng:0.62, mainAxles:3, abreast:10, kp:2.2, kq:1.8, kr:1.9, rud:0.14, spool:0.21, startTime:20 })),
    a('b748f',B,'Boeing 747-8F',76.3,68.4,6.5,554,197000,447700,1200000,181000,1.55e-5,4,400,2800,8100,3.6,12,freight(134000,{ winglet:'raked', eng:0.4, engines:4, hump:true, chevron:true, abreast:10, kp:1.9, kq:1.6, kr:1.6, rud:0.13, spool:0.2, startTime:24 }))
  );
  /* fuel flow correction so that each type really reaches its catalogue range in this flight model (measured in cruise) */
  const BURN = { dhc6: 0.62, atr72: 1.55, q400: 1.09, e190: 0.72, e195: 0.77, b737: 0.68, b738: 0.63, b739: 0.7, b38m: 0.56, a319: 0.54, a320: 0.54, a20n: 0.58, a321: 0.57,
    a333: 0.45, a359: 0.47, b789: 0.55, b78x: 0.62, b77w: 0.47, b744: 0.47, a388: 0.58, b763f: 0.6, b77f: 0.5, b748f: 0.5 };
  for (const x of F.aircraft) x.burn = BURN[x.id] || 1;
  F.getAircraft = id => F.aircraft.find(x => x.id === id) || F.aircraft.find(x => x.id === 'dhc6');
  if (typeof module !== 'undefined') module.exports = F;
})(typeof window !== 'undefined' ? window : globalThis);
