/* liveweather.js — the real weather at an airport, now, from Open-Meteo (open-meteo.com, CC BY 4.0).
   Turned into the numbers the simulator flies with. */
(function (G) {
  'use strict';
  const F = G.FST = G.FST || {};
  const URL_ = 'https://api.open-meteo.com/v1/forecast?current=temperature_2m,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility&wind_speed_unit=ms';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* the "current" block of the answer -> { preset, temp, windDir, values }, or null if it is not usable */
  function read(c) {
    if (!c || ![c.weather_code, c.cloud_cover, c.wind_speed_10m, c.wind_direction_10m].every(Number.isFinite)) return null;
    const code = c.weather_code, wind = clamp(c.wind_speed_10m, 0, 25);
    const gust = clamp((Number.isFinite(c.wind_gusts_10m) ? c.wind_gusts_10m : wind) - wind, 0, 10);
    const preset = code >= 95 ? 'storm' : (code >= 71 && code <= 77) || code === 85 || code === 86 ? 'snow' : (code >= 51 && code <= 67) || (code >= 80 && code <= 82) ? 'rain'
      : code === 45 || code === 48 ? 'fog' : c.cloud_cover > 35 ? 'cloudy' : 'clear';
    const values = { wind, gust, cloud: clamp(c.cloud_cover, 5, 95), turb: clamp((wind + gust) / 30, 0.03, preset === 'storm' ? 1 : 0.8) };
    if (Number.isFinite(c.visibility)) values.vis = clamp(c.visibility * 1.5, 2500, 110000); // the game's haze is lighter than a weather report's limit
    return { preset, temp: Number.isFinite(c.temperature_2m) ? Math.round(c.temperature_2m) : null, windDir: Math.round(((c.wind_direction_10m % 360) + 360) % 360), values };
  }

  async function at(lat, lon, fetcher) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 6000);
    try {
      const r = await (fetcher || fetch)(URL_ + '&latitude=' + lat.toFixed(3) + '&longitude=' + lon.toFixed(3), { signal: stop.signal });
      return r.ok ? read((await r.json()).current) : null;
    } catch (e) { return null; } finally { clearTimeout(timer); }
  }

  F.liveWeather = { read, at };
  if (typeof module !== 'undefined') module.exports = F.liveWeather;
})(typeof window !== 'undefined' ? window : globalThis);
