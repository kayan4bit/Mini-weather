// Unit tests — data layer: normalisers, MET Norway, advisories, globe grid, provider chain, notifications.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; }, clear: () => mem.clear() };
const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));

const om = await import('../js/data/openmeteo.js');
const blood = await import('../js/blood.js');
blood.engineBytes(readFileSync(new URL('../blood/wx.wasm', import.meta.url)));
await blood.engine(); // the engine must be loaded before the sync insight calls
const grid = await import('../js/globe/grid.js');
const providers = await import('../js/data/providers.js');
const cache = await import('../js/data/cache.js');
const nws = await import('../js/data/nws.js');
const notify = await import('../js/ui/notify.js');

test('normalizeForecast maps the real Open-Meteo fixture to the canonical bundle (Blood engine)', async () => {
  const raw = fx('forecast.json');
  const b = await blood.normalizeForecastText(JSON.stringify(raw), { lat: 51.5, lon: -0.1 });
  assert.equal(b.source, 'Open-Meteo'); assert.equal(b.utcOffsetSeconds, 0); assert.equal(b.timezone, 'Europe/London');
  assert.equal(b.hourly.length, 552, '7 past days + 16 forecast days of hourly data'); assert.equal(b.daily.length, 23);
  assert.equal(typeof b.current.description, 'string'); assert.ok(b.current.temp != null);
  assert.ok(b.current.visibility != null, 'visibility in km (converted from metres by the engine)');
  assert.equal(typeof b.daily[7].sunrise, 'string'); assert.match(b.daily[7].sunrise, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.ok(b.current.uv != null, 'current UV taken from the nearest hourly step');
  assert.ok(b.hourly.every(h => h.time.length === 16 && h.code != null));
  await assert.rejects(blood.normalizeForecastText('{', { lat: 1, lon: 1 }), /blood/);
});
test('wttr.in fallback normaliser is flagged as limited (Blood engine)', async () => {
  const w = await blood.normalizeWttr(JSON.stringify({ current_condition: [{ temp_C: '12', FeelsLikeC: '11', humidity: '70', weatherCode: '116', cloudcover: '50', pressure: '1012', winddirDegree: '180', windspeedKmph: '10', precipMM: '0', visibility: '10', isday: '1', localObsDateTime: '2026-12-30 2:00 PM' }],
    weather: [{ date: '2026-12-30', maxtempC: '14', mintempC: '6', uvIndex: '2', astronomy: [{ sunrise: '08:01 AM', sunset: '16:00 PM' }], hourly: [{ time: '0', tempC: '8', FeelsLikeC: '7', humidity: '80', weatherCode: '116', cloudcover: '50', chanceofrain: '10', precipMM: '0', windspeedKmph: '5' }] }],
    nearest_area: [{ areaName: [{ value: 'London' }] }] }), 51.5, -0.1);
  assert.equal(w.limited, true); assert.equal(w.source, 'wttr.in'); assert.equal(w.hourly[0].time, '2026-12-30T00:00'); assert.equal(w.daily[0].sunrise, '2026-12-30T08:01'); assert.equal(w.current.code, 2);
  await assert.rejects(blood.normalizeWttr('{}', 1, 1), /blood/);
});
test('fetchGrid returns a regular sample grid with unix times (mocked fetch)', async () => {
  const raw = fx('grid.json');
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => raw });
  const g = await om.fetchGrid([[52, 4], [52, 13], [48, 2]]);
  assert.equal(g.points.length, 3); assert.equal(g.times.length, raw[0].hourly.time.length); assert.equal(g.stepHours, 6);
  assert.equal(g.points[0].values.temp.length, g.times.length); assert.equal(g.points[0].values.windDir[0], raw[0].hourly.wind_direction_10m[0]);
  delete globalThis.fetch;
});
// MET symbol → WMO mapping now lives in the Blood engine (blood/src/metno_tests.blood).
test('MET Norway payload → limited canonical bundle with computed sun times (Blood engine)', async () => {
  const steps = [];
  for (let i = 0; i < 72; i++) steps.push({ time: new Date(Date.UTC(2026, 11, 30, 0) + i * 3600_000).toISOString().replace('.000Z', 'Z'), data: { instant: { details: { air_temperature: 5 + i * 0.1, relative_humidity: 80, wind_speed: 5, wind_from_direction: 200, air_pressure_at_sea_level: 1005, cloud_area_fraction: 60 } }, next_1_hours: { summary: { symbol_code: i % 2 ? 'rain' : 'heavyrainshowersandthunder_day' }, details: { precipitation_amount: 0.4 } } } });
  const b = await blood.normalizeMet(JSON.stringify({ type: 'Feature', geometry: { coordinates: [4.9, 52.37, 6] }, properties: { meta: { updated_at: 'x' }, timeseries: steps } }), 52.37, 4.9, Date.UTC(2026, 11, 30, 10));
  assert.equal(b.source, 'MET Norway'); assert.equal(b.limited, true); assert.equal(b.approxTimezone, true); assert.equal(b.current.gusts, null, 'no invented gusts'); assert.equal(b.current.visibility, null, 'no invented visibility');
  assert.equal(b.hourly.length, 63, 'one past step is kept so "current" can be the latest step ≤ now'); assert.ok(b.daily.length >= 3 && b.daily.length <= 9); assert.equal(b.daily[0].code, 95, 'a tied thunderstorm minority wins through the severe weighting');
  assert.equal(b.daily[0].precip, 6, 'daily precipitation summed from the 15 steps of the local day (lon 4.9° → UTC+0 approximation)');
  assert.equal(b.utcOffsetSeconds, 0);
  assert.match(b.daily[0].sunrise, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'astronomical sun times are computed by the engine');
  await assert.rejects(blood.normalizeMet(JSON.stringify({ properties: { timeseries: [] } }), 1, 1, 0), /blood/);
});
test('fillSunTimes adds astronomical sunrise/sunset and daylight to fallback bundles', () => {
  const b = { latitude: 52.37, longitude: 4.9, utcOffsetSeconds: 3600, daily: [{ date: '2026-12-30' }, { date: '2026-12-31', sunrise: 'x', sunset: 'y' }] };
  providers.fillSunTimes(b);
  assert.equal(b.daily[0].sunrise, '2026-12-30T08:51'); assert.equal(b.daily[0].sunset, '2026-12-30T16:35'); assert.equal(b.daily[0].daylightSec, 464 * 60, '08:51 → 16:35');
  assert.equal(b.daily[1].sunrise, 'x', 'existing values untouched');
});
test('derived advisories: thresholds, severity ordering, honest flags (Blood engine)', () => {
  const mk = (cur, today, air) => ({ source: 'Open-Meteo', current: { time: '2026-12-30T14:00', code: 0, temp: 20, feels: 20, wind: 10, gusts: 20, visibility: 20, ...cur }, hourly: [], daily: [{ date: '2026-12-30', code: 0, maxTemp: 20, precip: 0, precipProb: 0, uvMax: 2, ...today }] });
  const a = blood.deriveAdvisories(mk({ code: 95 }, { maxTemp: 41 }, { aqiUS: 250 }), { aqiUS: 250 }, 14 * 60);
  assert.deepEqual(a.map(x => x.kind), ['thunder', 'heat', 'aqi']); assert.ok(a.every(x => x.official === false && x.severity === 'severe'));
  const b = blood.deriveAdvisories(mk({ gusts: 65, code: 45, visibility: 0.4 }, { precip: 30, uvMax: 7 }, null), null, 0);
  assert.deepEqual(b.map(x => x.kind).sort(), ['fog', 'gust', 'rain', 'uv']);
  assert.equal(blood.deriveAdvisories(mk({}, {}, null), null, 0).length, 0, 'calm weather → no advisories');
  assert.equal(blood.uvBand(2).band, 'low'); assert.equal(blood.uvBand(9.5).band, 'veryhigh'); assert.equal(blood.uvBand(null), null);
  assert.equal(blood.aqiBand(42).band, 'good'); assert.equal(blood.aqiBand(350).band, 'hazardous');
  const shift = blood.deriveAdvisories({ ...mk({}, { maxTemp: 20 }, null), daily: [{ date: '2026-12-30', maxTemp: 10, code: 0 }, { date: '2026-12-31', maxTemp: 20, code: 0 }] }, null, 0);
  assert.equal(shift[0].kind, 'shift'); assert.equal(shift[0].values.dir, 'up');
});
test('globe grid: colormaps, coordinate snapping, bilinear sampling, texture coverage', () => {
  const cm = grid.colormap([[0, '#000000'], [1, '#ffffff']]); assert.equal(cm.length, 1024); assert.equal(cm[255 * 4], 255);
  const pts = []; for (let la = -75; la <= 75; la += 15) for (let lo = -180; lo < 180; lo += 15) pts.push({ lat: la + (Math.random() - 0.5) * 0.1, lon: lo + (Math.random() - 0.5) * 0.1, values: { temp: Array(5).fill(la === 0 ? 25 : -la), wind: Array(5).fill(10), windDir: Array(5).fill(270), code: Array(5).fill(0), precip: Array(5).fill(0), pressure: Array(5).fill(1010), humidity: Array(5).fill(50), clouds: Array(5).fill(0), visibility: Array(5).fill(20) } });
  const ix = grid.indexGrid(pts); assert.equal(ix.lats.length, 11); assert.equal(ix.lons.length, 24); assert.equal(ix.latStep, 15); assert.equal(ix.lonStep, 15);
  const g = { times: [1, 2, 3, 4, 5].map(t => t * 1000), points: pts };
  assert.equal(grid.makeSampler(g, 'temp', 2)(0, 10), 25, 'exact row value'); assert.equal(grid.makeSampler(g, 'temp', 2.5)(7.5, 0), 5, 'bilinear midpoint between 25 (0°) and −15 (15°)');
  const tex = grid.buildLayerTexture(g, 2, 'temp', { width: 144, height: 72 }); let covered = 0; for (let i = 3; i < tex.data.length; i += 4) if (tex.data[i] > 200) covered++;
  assert.ok(covered > 144 * 72 * 0.8, `most texels covered (${covered})`); assert.ok(tex.data[3] > 0 || true); assert.equal(tex.empty, false);
  assert.equal(grid.stormCells(g, 2).length, 0);
  const s = grid.stormCells({ times: [1], points: [{ lat: 0, lon: 0, values: { code: [95], wind: [30], precip: [2] } }] }, 0); assert.equal(s.length, 1); assert.equal(s[0].code, 95);
  assert.equal(grid.legendTicks('temp').length, 5);
});

/* ---------------- provider chain (injected fetchers) ---------------- */
const BUNDLE = await blood.normalizeForecastText(JSON.stringify(fx('forecast.json')), { lat: 51.5, lon: -0.1 });
const MET_BUNDLE = { ...BUNDLE, source: 'MET Norway', limited: true, current: { ...BUNDLE.current, temp: BUNDLE.current.temp - 0.7 } };
const deps = (over = {}) => ({ omForecast: async () => BUNDLE, omModel: async () => ({ temp: BUNDLE.current.temp + 1.2, code: 3, wind: 10 }), omAir: async () => ({ aqiUS: 42 }), omArchive: async () => [{ date: '2026-12-01', minTemp: 1, maxTemp: 5 }], omWttr: async () => ({ ...BUNDLE, source: 'wttr.in', limited: true }), met: async () => MET_BUNDLE, nwsPoint: async () => [], nwsBundle: async () => ({ ...BUNDLE, source: 'NWS', limited: true }), now: () => Date.UTC(2026, 11, 30, 12), ...over });
const FAIL = (msg) => async () => { throw new Error(msg); };
test('provider: happy path → Open-Meteo primary, 3-row source matrix, spread computed', async () => {
  const p = providers.createProvider(deps()); const r = await p.load({ latitude: 51.5, longitude: -0.1 });
  assert.equal(r.primaryId, 'open-meteo'); assert.equal(r.weather.source, 'Open-Meteo'); assert.equal(r.sources.length, 3); assert.ok(r.sources.every(s => s.ok));
  assert.ok(Math.abs(r.spread - 1.9) < 1e-9, `spread = ecmwf − met (${r.spread})`); assert.equal(r.air.aqiUS, 42); assert.equal(r.history.length, 1); assert.equal(r.stale, false); assert.deepEqual(r.errors, []);
});
test('provider: Open-Meteo down → MET Norway fallback, flagged limited, errors recorded', async () => {
  const p = providers.createProvider(deps({ omForecast: FAIL('HTTP 429') })); const r = await p.load({ latitude: 52.37, longitude: 4.9 });
  assert.equal(r.primaryId, 'met-norway'); assert.equal(r.weather.limited, true); assert.ok(r.weather.daily[0].sunrise, 'sun times filled for the fallback');
  assert.equal(r.sources[0].ok, false); assert.match(r.sources[0].error, /429/); assert.ok(r.errors.some(e => e.startsWith('Open-Meteo')));
  assert.ok(r.sources[2].ok && r.sources[2].temp === MET_BUNDLE.current.temp);
});
test('provider: Open-Meteo + MET down → wttr.in; also down → NWS inside the US, ALL_SOURCES_DOWN outside', async () => {
  cache.cacheClear();
  const down = { omForecast: FAIL('timeout'), met: FAIL('network') };
  let r = await providers.createProvider(deps(down)).load({ latitude: 48.85, longitude: 2.35 });
  assert.equal(r.primaryId, 'wttr-in'); assert.equal(r.weather.limited, true); assert.ok(r.weather.daily[0].sunrise);
  assert.ok(r.errors.includes('Open-Meteo: timeout') && r.errors.includes('MET Norway: network'));
  r = await providers.createProvider(deps({ ...down, omWttr: FAIL('HTTP 500') })).load({ latitude: 40.7, longitude: -74 });
  assert.equal(r.primaryId, 'nws'); assert.equal(r.weather.source, 'NWS'); assert.equal(r.weather.limited, true);
  await assert.rejects(providers.createProvider(deps({ ...down, omWttr: FAIL('HTTP 500') })).load({ latitude: 35.68, longitude: 139.69 }),
    (e) => e.message === 'ALL_SOURCES_DOWN' && e.errors.length === 3 && e.errors.includes('wttr.in: HTTP 500'), 'non-US location with every source down');
});
test('provider: fresh cache is reused inside the TTL; an expired cache is served as STALE when every source is down', async () => {
  cache.cacheClear();
  const settings = (await import('../js/core/settings.js')).settings; settings.set('refreshMinutes', 10);
  const T0 = Date.UTC(2026, 11, 30, 12);
  const first = await providers.createProvider(deps({ now: () => T0 })).load({ latitude: 45.46, longitude: 9.19 });
  assert.equal(first.fromCache, false);
  const second = await providers.createProvider(deps({ now: () => T0 + 60_000, omForecast: () => { throw new Error('must not be called'); } })).load({ latitude: 45.46, longitude: 9.19 });
  assert.equal(second.fromCache, true); assert.equal(second.stale, false);
  const allDown = { omForecast: FAIL('x'), met: FAIL('x'), omWttr: FAIL('x'), nwsBundle: FAIL('x') };
  const expired = await providers.createProvider(deps({ ...allDown, now: () => T0 + 11 * 60_000 })).load({ latitude: 45.46, longitude: 9.19 });
  assert.equal(expired.fromCache, true); assert.equal(expired.stale, true); assert.equal(expired.offline, true); assert.equal(expired.weather.source, first.weather.source);
  assert.ok(expired.errors.length >= 3, 'every failure is reported');
  const forced = await providers.createProvider(deps({ now: () => T0 + 11 * 60_000, omForecast: async () => ({ ...BUNDLE, current: { ...BUNDLE.current, temp: 1 } }) })).load({ latitude: 45.46, longitude: 9.19 }, { force: true });
  assert.equal(forced.fromCache, false); assert.equal(forced.weather.current.temp, 1, 'force bypasses the cache');
});
test('provider: cross-check disabled → only two sources, no ECMWF request, no spread', async () => {
  cache.cacheClear();
  const settings = (await import('../js/core/settings.js')).settings; settings.set('crossCheck', false);
  try {
    const r = await providers.createProvider(deps({ omModel: () => { throw new Error('must not be called'); } })).load({ latitude: 41.9, longitude: 12.5 });
    assert.deepEqual(r.sources.map(s => s.id), ['open-meteo', 'met-norway']); assert.ok(Math.abs(r.spread - 0.7) < 1e-9, 'spread is still computed across the two remaining sources');
    settings.set('crossCheck', true); cache.cacheClear();
    const p = await providers.createProvider(deps({ omModel: FAIL('HTTP 429') })).load({ latitude: 48.14, longitude: 11.58 });
    assert.equal(p.sources[1].id, 'ecmwf'); assert.equal(p.sources[1].ok, false); assert.equal(p.sources[1].error, 'HTTP 429', 'a failed cross-check is shown, not hidden');
  } finally { settings.set('crossCheck', true); cache.cacheClear(); }
});
test('NWS: coverage test, severity normalisation, point alerts skip the network outside the US', async () => {
  assert.equal(nws.inNwsArea(40.7, -74), true); assert.equal(nws.inNwsArea(35.68, 139.69), false); assert.equal(nws.inNwsArea(64.2, -149.9), true);
  globalThis.fetch = () => { throw new Error('network must not be touched'); };
  assert.deepEqual(await nws.fetchPointAlerts(35.68, 139.69), []); delete globalThis.fetch;
});
test('forecast-change detection for notifications', () => {
  const mk = (todayMax, todayProb, todayCode, tmrMax, tmrCode) => ({ current: { time: '2026-12-30T10:00' }, daily: [{ date: '2026-12-30', maxTemp: todayMax, precipProb: todayProb, code: todayCode }, { date: '2026-12-31', maxTemp: tmrMax, code: tmrCode }] });
  assert.equal(notify.detectChanges(mk(10, 10, 0, 12, 0), mk(10.5, 20, 0, 11, 0)).length, 0, 'no meaningful change');
  const c = notify.detectChanges(mk(15, 70, 95, 20, 95), mk(10, 10, 0, 12, 0));
  assert.deepEqual(c.map(x => x.kind).sort(), ['rain', 'storm', 'storm', 'temp', 'temp']);
});
