/* aircraft-data.js — performance, dimensions and handling (approximate public figures, tuned for gameplay) */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  // id, name, length, span, fuselage dia, wing area, OEW, MTOW, thrust N, fuel kg, tsfc, seats, price $M, min runway, pitch °/s, roll °/s
  function a(id, name, len, span, dia, S, oew, mtow, thrust, fuel, tsfc, seats, price, minRwy, qmax, pmax, extra) {
    return Object.assign({ id, name, len, span, dia, S, oew, mtow, thrust, fuelMax: fuel, tsfc, seats, price: price * 1e6, minRwy,
      qmax, pmax, cd0: 0.021, vctrl: 70, vmo: 180, ceil: 12500, gearH: dia / 2 + dia * 0.55, engines: 2, cruise: 230,
      // handling: how fast roll / pitch / yaw answer the controls (1/s), rudder power, engine spool rate, flap and gear limit speeds (m/s IAS)
      kp: 4, kq: 3, kr: 3, rud: 0.2, spool: 0.26, vfe: [999, 128, 103, 90], vle: 140, fbw: false, startTime: 14 }, extra || {});
  }
  F.aircraft = [
    a('dhc6','DHC-6 Twin Otter',15.8,19.8,1.75,39,3400,5670,21000,1100,2.4e-5,19,6,700,8,28,{ prop:true, highWing:true, fixedGear:true, cd0:0.034, vctrl:36, vmo:87, ceil:7600, gearH:2.0, cruise:80, kp:6, kq:4.5, kr:4, rud:0.3, spool:0.55, vfe:[999,53,50,47], vle:999, torque:0.025, startTime:8 }),
    a('b738','Boeing 737-800',39.5,35.8,3.76,125,41400,79000,242000,20900,1.75e-5,189,90,2000,6,20,{ kp:3.6, kq:2.8 }),
    a('b38m','Boeing 737 MAX 8',39.5,35.9,3.76,127,45000,82200,260000,20700,1.5e-5,189,110,2000,6,20,{ split:true, kp:3.5, kq:3, spool:0.28 }),
    a('a320','Airbus A320',37.6,35.8,3.95,122.6,42600,78000,240000,19000,1.65e-5,180,95,2000,6,22,{ sharklet:true, fbw:true, kp:4.4, kq:3.2 }),
    a('a333','Airbus A330-300',63.7,60.3,5.64,362,124500,242000,632000,78000,1.6e-5,300,230,2400,4.5,15,{ fbw:true, kp:2.6, kq:2.1, kr:2.2, rud:0.16, spool:0.22, startTime:18 }),
    a('b789','Boeing 787-9 Dreamliner',62.8,60.1,5.77,377,129000,254000,640000,101000,1.4e-5,296,250,2400,4.5,15,{ raked:true, fbw:true, kp:2.8, kq:2.2, kr:2.3, rud:0.16, spool:0.23, startTime:18 }),
    a('a359','Airbus A350-900',66.8,64.8,5.96,442,142400,280000,750000,108000,1.4e-5,325,300,2500,4.5,15,{ sharklet:true, fbw:true, kp:2.7, kq:2.1, kr:2.2, rud:0.16, spool:0.23, startTime:18 }),
    a('b77w','Boeing 777-300ER',73.9,64.8,6.2,437,167800,351500,1026000,145500,1.55e-5,396,340,2700,4,13,{ raked:true, fbw:true, kp:2.2, kq:1.8, kr:1.9, rud:0.14, spool:0.21, startTime:20 }),
    a('a388','Airbus A380-800',72.7,79.8,7.14,845,277000,575000,1280000,253000,1.55e-5,525,400,2800,3.5,11,{ engines:4, doubleDeck:true, sharklet:true, fbw:true, kp:1.8, kq:1.6, kr:1.6, rud:0.12, spool:0.19, startTime:24 })
  ];
  F.getAircraft = id => F.aircraft.find(x => x.id === id) || F.aircraft[0];
  if (typeof module !== 'undefined') module.exports = F;
})(typeof window !== 'undefined' ? window : globalThis);
