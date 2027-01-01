/* The server's table of world airports, from OurAirports CSV. */
'use strict';
const W = require('../server/world-airports.js');
let failed = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failed++; };
const a = '"id","ident","type","name","latitude_deg","longitude_deg","elevation_ft","iso_country"\n1,"EGLL","large_airport","London ""Heathrow"", UK",51.47,-0.46,83,"GB"\n2,"XHEL","heliport","pad",1,1,0,"GB"\n3,"SHRT","small_airport","short",1,1,0,"TJ"\n';
const r = '"airport_ident","length_ft","closed"\n"EGLL",12802,0\n"EGLL",14000,1\n"XHEL",100,0\n"SHRT",900,0\n';
const m = W.parse(a, r);
ok(m.size === 1 && m.get('EGLL').len === 3902 && m.get('EGLL').type === 'intl' && m.get('EGLL').cc === 'GB', 'airports with a real open runway are kept');
ok(W.csv(a)[0].name === 'London "Heathrow", UK', 'quoted fields are read');
ok(W.get('EGLL') === null, 'nothing is known before loading');
console.log(failed ? failed + ' FAILED' : 'ALL PASSED'); process.exit(failed ? 1 : 0);
