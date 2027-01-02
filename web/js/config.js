/* Where the online features live: the public https address of the game server (server/README.md).
   Empty means none is built in: the game works offline, and an address can be typed on the profile screen.
   The release build fills this in from the FST_SERVER_URL variable (see prepare.js). Nothing secret goes here. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  /* packs: where the region packs are published (the packs branch of the game's repository) */
  F.config = { cloud: 'api/account.php', server: '', packed: false, packs: 'https://raw.githubusercontent.com/mansurwakh-cmyk/flight-tajikistan/packs/' };
})(typeof window !== 'undefined' ? window : globalThis);
