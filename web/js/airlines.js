/* airlines.js — airline list, liveries and emblems. Names are real companies. The emblems are original
   designs, not company logos. The paint schemes are invented too, except Somon Air's, which is drawn in
   code after a reference picture supplied by the developer (it is not an official asset). */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const T = (tj, ru, en) => ({ tj, ru, en });
  F.countries = {
    TJ: ['🇹🇯', T('Тоҷикистон', 'Таджикистан', 'Tajikistan')], UZ: ['🇺🇿', T('Ӯзбекистон', 'Узбекистан', 'Uzbekistan')], TR: ['🇹🇷', T('Туркия', 'Турция', 'Turkey')],
    AE: ['🇦🇪', T('АМА', 'ОАЭ', 'UAE')], QA: ['🇶🇦', T('Қатар', 'Катар', 'Qatar')], DE: ['🇩🇪', T('Олмон', 'Германия', 'Germany')], GB: ['🇬🇧', T('Британия', 'Великобритания', 'United Kingdom')],
    FR: ['🇫🇷', T('Фаронса', 'Франция', 'France')], SG: ['🇸🇬', T('Сингапур', 'Сингапур', 'Singapore')], RU: ['🇷🇺', T('Русия', 'Россия', 'Russia')], KZ: ['🇰🇿', T('Қазоқистон', 'Казахстан', 'Kazakhstan')],
    CN: ['🇨🇳', T('Чин', 'Китай', 'China')], KR: ['🇰🇷', T('Кореяи Ҷанубӣ', 'Южная Корея', 'South Korea')], SA: ['🇸🇦', T('Арабистони Саудӣ', 'Саудовская Аравия', 'Saudi Arabia')], NL: ['🇳🇱', T('Нидерландия', 'Нидерланды', 'Netherlands')],
    CH: ['🇨🇭', T('Швейтсария', 'Швейцария', 'Switzerland')], JP: ['🇯🇵', T('Ҷопон', 'Япония', 'Japan')], AU: ['🇦🇺', T('Австралия', 'Австралия', 'Australia')],
    CA: ['🇨🇦', T('Канада', 'Канада', 'Canada')], US: ['🇺🇸', T('ИМА', 'США', 'United States')]
  };
  /* livery styles: stripe, belly, wave, sweep · tail styles: emblem, bands, fade, peaks */
  const al = (id, name, code, cc, c1, c2, shape, style, tail, fleet) => ({ id, name, code, cc, c1, c2, shape, style, tail, fleet: fleet.split(' ') });
  F.airlines = [
    al('mansur', 'Mansur Air', 'MA', 'TJ', '#0f7a5a', '#e8b93c', 'mountain', 'sweep', 'peaks', 'dhc6 atr72 b738 a320'),
    al('somon', 'Somon Air', 'SZ', 'TJ', '#0d8a47', '#d9a441', 'wing', 'somon', 'somon', 'b737 b738 b739 b38m'),
    al('tajik', 'Tajik Air', '7J', 'TJ', '#c8102e', '#0a7d3b', 'sun', 'stripe', 'bands', 'dhc6 b737 b738 b38m'),
    al('uzb', 'Uzbekistan Airways', 'HY', 'UZ', '#1d6fb8', '#2bb673', 'wave', 'stripe', 'emblem', 'a320 a20n a321 b789 atr72'),
    al('qanot', 'Qanot Sharq', 'HH', 'UZ', '#0b8f9c', '#f29a1f', 'ring', 'belly', 'fade', 'a320 a20n a321 a333'),
    al('centrum', 'Centrum Air', 'C6', 'UZ', '#3a2a78', '#19b5c8', 'diamond', 'wave', 'fade', 'a320 a20n a321 a333'),
    al('thy', 'Turkish Airlines', 'TK', 'TR', '#b01030', '#e9e9ee', 'ring', 'stripe', 'emblem', 'a321 b738 b38m a333 a359 b789 b77w b77f'),
    al('pgt', 'Pegasus', 'PC', 'TR', '#f2b21b', '#c8102e', 'star', 'belly', 'bands', 'b738 a20n a321'),
    al('uae', 'Emirates', 'EK', 'AE', '#a5001e', '#b9975b', 'wave', 'stripe', 'fade', 'b77w a388 a359 b77f'),
    al('fdb', 'flydubai', 'FZ', 'AE', '#1488c9', '#f26a21', 'wing', 'sweep', 'bands', 'b738 b38m'),
    al('etd', 'Etihad Airways', 'EY', 'AE', '#8a6d2f', '#d8c59a', 'diamond', 'sweep', 'fade', 'a320 a321 b789 b78x a359 a388'),
    al('qtr', 'Qatar Airways', 'QR', 'QA', '#5c0a3c', '#8a8d8f', 'crescent', 'stripe', 'emblem', 'a320 b38m a333 a359 b789 b77w a388 b77f'),
    al('sva', 'Saudia', 'SV', 'SA', '#0b5d4e', '#c2a35a', 'crescent', 'belly', 'emblem', 'a320 a321 a333 b789 b78x b77w'),
    al('dlh', 'Lufthansa', 'LH', 'DE', '#101f4d', '#f2b700', 'ring', 'belly', 'emblem', 'a319 a320 a20n a321 a333 a359 b744 a388 b77f b748f'),
    al('baw', 'British Airways', 'BA', 'GB', '#1b2a5c', '#cc1f36', 'wave', 'sweep', 'bands', 'a319 a320 a321 b789 b78x b77w a359 a388'),
    al('afr', 'Air France', 'AF', 'FR', '#10357f', '#d6213a', 'wing', 'stripe', 'bands', 'a319 a320 a321 b789 b77w a359'),
    al('klm', 'KLM', 'KL', 'NL', '#1596d1', '#0d2f66', 'star', 'belly', 'emblem', 'b737 b738 b739 b789 b78x b77w e190 e195'),
    al('afl', 'Aeroflot', 'SU', 'RU', '#14286e', '#e86a10', 'wing', 'belly', 'emblem', 'a320 a321 b738 a333 a359 b77w'),
    al('s7', 'S7 Airlines', 'S7', 'RU', '#7ab51d', '#e2231a', 'star', 'sweep', 'fade', 'a319 a320 a20n a321 b738'),
    al('ural', 'Ural Airlines', 'U6', 'RU', '#d42a2a', '#24408e', 'sun', 'wave', 'bands', 'a319 a320 a321'),
    al('kzr', 'Air Astana', 'KC', 'KZ', '#1b8fb5', '#b79a5b', 'sun', 'wave', 'peaks', 'a320 a20n a321 e190'),
    al('csn', 'China Southern', 'CZ', 'CN', '#0b4ea2', '#c8102e', 'diamond', 'stripe', 'emblem', 'b737 b738 a320 a321 b789 a359 a388'),
    al('kal', 'Korean Air', 'KE', 'KR', '#4a9fd8', '#c8324a', 'ring', 'belly', 'emblem', 'b738 b739 a333 b789 b78x b77w b744 a388 b77f b748f'),
    al('sia', 'Singapore Airlines', 'SQ', 'SG', '#10235a', '#d9a227', 'wing', 'stripe', 'fade', 'b38m a359 b78x b77w a388 b77f'),
    al('swr', 'Swiss', 'LX', 'CH', '#d52b1e', '#f1f1f1', 'diamond', 'stripe', 'fade', 'a320 a20n a321 a333 b77w'),
    al('jal', 'Japan Airlines', 'JL', 'JP', '#c1001f', '#2b2b2b', 'sun', 'belly', 'emblem', 'b738 b789 a359 b763f'),
    al('ana', 'ANA', 'NH', 'JP', '#0a2f7a', '#2aa7df', 'wing', 'sweep', 'bands', 'a320 a321 b738 b789 b77w a388 b763f'),
    al('qfa', 'Qantas', 'QF', 'AU', '#d30a1e', '#f4f4f4', 'star', 'belly', 'fade', 'b738 a333 b789 a388 q400'),
    al('aca', 'Air Canada', 'AC', 'CA', '#1c1c1c', '#d22630', 'ring', 'belly', 'fade', 'a319 a320 b38m a333 b789 b77w q400 b763f'),
    al('aal', 'American Airlines', 'AA', 'US', '#35579a', '#c8102e', 'mountain', 'wave', 'bands', 'a319 a320 a321 b738 b38m b789 b77w'),
    al('dal', 'Delta Air Lines', 'DL', 'US', '#0b2a5b', '#a8102a', 'diamond', 'sweep', 'fade', 'a319 a320 a321 b738 b739 a333 a359'),
    al('ual', 'United Airlines', 'UA', 'US', '#13316b', '#5aa0d8', 'wave', 'belly', 'emblem', 'b737 b738 b739 b38m b789 b77w')
  ];
  /* the Somon Air aircraft offered as such in the showroom, with the registrations of the reference picture */
  F.SOMON_FLEET = [{ ac: 'b738', reg: 'EY-787' }, { ac: 'b739', reg: 'EY-777' }, { ac: 'b38m', reg: 'EY-737' }];
  F.EMBLEMS = ['mountain', 'sun', 'ring', 'wing', 'star', 'crescent', 'wave', 'diamond'];
  F.LIVERY_STYLES = ['stripe', 'belly', 'wave', 'sweep'];
  F.TAIL_STYLES = ['emblem', 'bands', 'fade', 'peaks'];
  F.flagOf = cc => (F.countries[cc] || F.countries.TJ)[0];
  F.countryOf = cc => F.L((F.countries[cc] || F.countries.TJ)[1]);

  /* emblem only, centred at (cx, cy) with radius r */
  F.drawEmblem = function (g, cx, cy, r, shape, color) {
    g.save(); g.translate(cx, cy); g.fillStyle = color; g.strokeStyle = color; g.lineWidth = r * 0.18; g.lineJoin = 'round'; g.beginPath();
    const P = pts => { pts.forEach((p, i) => i ? g.lineTo(p[0] * r, p[1] * r) : g.moveTo(p[0] * r, p[1] * r)); g.closePath(); g.fill(); };
    if (shape === 'ring') { g.arc(0, 0, r * 0.78, 0, 7); g.stroke(); g.beginPath(); P([[-0.55, 0.15], [0.6, -0.4], [0.05, 0.05], [0.2, 0.45]]); }
    else if (shape === 'mountain') P([[-1, 0.7], [-0.35, -0.45], [-0.05, 0.05], [0.3, -0.75], [1, 0.7]]);
    else if (shape === 'sun') { for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.moveTo(0, 0); g.lineTo(Math.cos(a - 0.12) * r, Math.sin(a - 0.12) * r); g.lineTo(Math.cos(a + 0.12) * r, Math.sin(a + 0.12) * r); } g.fill(); g.beginPath(); g.arc(0, 0, r * 0.52, 0, 7); g.fill(); }
    else if (shape === 'star') { for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, k = i % 2 ? 0.42 : 1; i ? g.lineTo(Math.cos(a) * r * k, Math.sin(a) * r * k) : g.moveTo(Math.cos(a) * r * k, Math.sin(a) * r * k); } g.fill(); }
    else if (shape === 'crescent') { g.arc(0, 0, r * 0.9, 0.5, Math.PI * 2 - 0.5); g.arc(r * 0.35, 0, r * 0.65, Math.PI * 2 - 0.75, 0.75, true); g.fill(); }
    else if (shape === 'wave') { for (let i = -1; i <= 1; i++) { g.moveTo(-r, i * r * 0.45 + r * 0.2); g.bezierCurveTo(-r * 0.3, i * r * 0.45 - r * 0.5, r * 0.3, i * r * 0.45 + r * 0.5, r, i * r * 0.45 - r * 0.2); } g.stroke(); }
    else if (shape === 'diamond') { P([[0, -1], [0.75, 0], [0, 1], [-0.75, 0]]); g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); P([[0, -1], [0.75, 0], [0, 0]]); }
    else { g.moveTo(-r, r * 0.5); g.quadraticCurveTo(0, -r * 0.8, r, -r * 0.6); g.quadraticCurveTo(0, -r * 0.1, -r * 0.35, r * 0.85); g.fill(); }
    g.restore();
  };
  /* square badge used in lists */
  F.drawLogo = function (g, size, airline) {
    g.save(); g.clearRect(0, 0, size, size);
    g.fillStyle = airline.c1; g.fillRect(0, 0, size, size);
    F.drawEmblem(g, size / 2, size * 0.4, size * 0.3, airline.shape || 'ring', airline.c2);
    g.fillStyle = '#ffffff'; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = size * 0.02; g.font = `bold ${size * 0.24}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.strokeText(airline.code, size / 2, size * 0.82); g.fillText(airline.code, size / 2, size * 0.82); g.restore();
  };
  if (typeof module !== 'undefined') module.exports = F;
})(typeof window !== 'undefined' ? window : globalThis);
