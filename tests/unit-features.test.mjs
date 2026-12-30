// Unit tests — feature logic: insights, assistant, garden engine, roast, icons, widgets,
// favourites, geocoding normalisers, NWS alerts, radar. No network: every fetch is injected or mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k), key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; }, clear: () => mem.clear() };
const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));

const settings = (await import('../js/core/settings.js')).settings;
const storage = await import('../js/core/storage.js');
const cache = await import('../js/data/cache.js');
const assistant = await import('../js/core/assistant.js');
const blood = await import('../js/blood.js');
blood.engineBytes(readFileSync(new URL('../blood/wx.wasm', import.meta.url)));
await blood.engine(); // the engine must be loaded before the sync insight calls
const insights = blood;
const garden = { buildGarden: (q) => blood.buildGarden(q), hashStr: (x) => blood.hashStrSync(x), rand: (a, b) => blood.randSync(a, b), daysInMonth: (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate() };
const roast = { ROAST_TOTAL: 175200, OPENINGS: blood.OPENINGS, MIDDLES: blood.MIDDLES, CLOSERS: blood.CLOSERS, generateRoast: (seed, cond) => blood.generateRoast(seed, cond) };
const icons = await import('../js/icons.js');
const widgets = await import('../js/ui/widgets.js');
const favorites = await import('../js/favorites.js');
const geo = await import('../js/data/geocoding.js');
const nws = await import('../js/data/nws.js');
const radar = await import('../js/data/radar.js');

const mockFetch = (fn) => { const prev = globalThis.fetch; globalThis.fetch = fn; return () => { globalThis.fetch = prev; }; };
const hour = (date, h, over = {}) => ({ time: `${date}T${String(h).padStart(2, '0')}:00`, temp: 20, feels: 20, humidity: 55, dewPoint: 10, precipProb: 5, precip: 0, code: 1, cloud: 20, visibility: 20, wind: 8, windDir: 180, gusts: 14, uv: 3, isDay: h >= 8 && h <= 17, pressure: 1015, ...over });
const B = (over = {}) => ({ source: 'Open-Meteo', limited: false, utcOffsetSeconds: 0, latitude: 51.5, longitude: -0.1,
  current: { time: '2026-12-30T09:00', temp: 7.4, feels: 5.2, humidity: 80, dewPoint: 4, isDay: true, precip: 0, code: 3, cloud: 90, pressure: 1010, wind: 22, windDir: 230, gusts: 38, uv: 1, visibility: 12, description: 'Overcast' },
  // today: windy morning, rain 11:00–12:00, clear mild afternoon; tomorrow clear; Jan 1 windy
  hourly: [9, 10, 11, 12, 13, 14, 15, 16, 17].map(h => hour('2026-12-30', h, h === 9 ? { wind: 25 } : h === 11 ? { code: 61, precip: 1.5, precipProb: 85 } : h === 12 ? { code: 63, precip: 2.5, precipProb: 85 } : {}))
    .concat([9, 10, 11, 12, 13, 14, 15].map(h => hour('2026-12-31', h)))
    .concat([9, 10, 11, 12, 13, 14, 15].map(h => hour('2027-01-01', h, { wind: 30 }))), daily: [
    { date: '2026-12-30', code: 61, maxTemp: 9, minTemp: 3, feelsMax: 7, feelsMin: 1, sunrise: '2026-12-30T08:05', sunset: '2026-12-30T16:00', daylightSec: 28500, uvMax: 1, precip: 4.2, precipProb: 70, windMax: 25 },
    { date: '2026-12-31', code: 0, maxTemp: 6, minTemp: -1, sunrise: '2026-12-31T08:05', sunset: '2026-12-31T16:01', daylightSec: 28560, uvMax: 1, precip: 0, precipProb: 10, windMax: 15 },
    { date: '2027-01-01', code: 2, maxTemp: 8, minTemp: 2, sunrise: '2027-01-01T08:05', sunset: '2027-01-01T16:02', daylightSec: 28620, uvMax: 1, precip: 0, precipProb: 10, windMax: 12 },
    { date: '2027-01-02', code: 95, maxTemp: 12, minTemp: 6, precip: 9, precipProb: 80, windMax: 40 },
    { date: '2026-12-29', code: 0, maxTemp: 11, minTemp: 4, precip: 0, precipProb: 0 }, // yesterday (past_days) → must be excluded by bestDays
  ], ...over });

/* ---------------- insights ---------------- */
test('feels-like explanation names the physical cause', () => {
  assert.equal(insights.feelsLikeExplanation({ temp: 20, feels: 20, wind: 10, humidity: 50 }).causes.length, 0);
  const w = insights.feelsLikeExplanation({ temp: -5, feels: -13, wind: 40, humidity: 70 }); assert.equal(w.causes[0].type, 'wind'); assert.ok(w.causes[0].delta > 3);
  const h = insights.feelsLikeExplanation({ temp: 33, feels: 37, wind: 5, humidity: 75 }); assert.equal(h.causes[0].type, 'humidity');
  const f = insights.feelsLikeExplanation({ temp: 10, feels: 6, wind: 5, humidity: 50 }); assert.equal(f.causes[0].type, 'wind', 'provider "feels" lower without wind chill → still reported, labelled wind'); assert.equal(f.diff, -4);
});
test('outfit advice follows temperature, rain, snow, ice and UV', () => {
  const cold = insights.outfitAdvice({ feels: -12, wind: 10, precipProb: 0, code: 0 }); assert.equal(cold.level, 'extreme'); assert.ok(cold.items.includes('heavy-coat') && cold.items.includes('gloves'));
  const cool = insights.outfitAdvice({ feels: 6 }); assert.equal(cool.level, 'warm'); assert.ok(cool.items.includes('jacket'));
  const mild = insights.outfitAdvice({ feels: 13 }); assert.equal(mild.level, 'layers'); assert.ok(mild.items.includes('light-jacket'));
  const hot = insights.outfitAdvice({ feels: 29, uv: 8, isDay: true, precipProb: 65 }); assert.equal(hot.level, 'very-light'); assert.ok(hot.items.includes('shorts') && hot.items.includes('sunglasses') && hot.items.includes('sunscreen') && hot.items.includes('umbrella'));
  assert.ok(insights.outfitAdvice({ feels: 15, wind: 30 }).items.includes('windbreaker')); assert.ok(!insights.outfitAdvice({ feels: 5, wind: 30 }).items.includes('windbreaker'), 'no windbreaker over a winter coat');
  const snow = insights.outfitAdvice({ feels: -1, code: 73 }); assert.ok(snow.items.includes('boots') && snow.items.includes('gloves') && !snow.items.includes('umbrella'));
  assert.ok(insights.outfitAdvice({ feels: 1, code: 66 }).items.includes('traction-aids'), 'freezing rain → traction aids');
  assert.equal(new Set(insights.outfitAdvice({ feels: -12, code: 73 }).items).size, insights.outfitAdvice({ feels: -12, code: 73 }).items.length, 'items are de-duplicated');
  assert.equal(insights.outfitAdvice({ feels: 20, uv: 8, isDay: false }).items.includes('sunscreen'), false, 'no sunscreen at night');
});
test('hourly activity score rewards mild dry days and punishes storms, night, wind', () => {
  const good = insights.hourScore(hour('2026-06-21', 14, { temp: 22, feels: 22, precipProb: 0, wind: 6, uv: 4, isDay: true }), 'walk');
  const storm = insights.hourScore(hour('2026-06-21', 14, { code: 95 }), 'walk'); assert.equal(good, 85, 'a perfect daylight hour scores 85 — above the 55 window threshold'); assert.ok(storm < good - 50, `${good} vs ${storm}`);
  assert.ok(insights.hourScore(hour('2026-06-21', 14, { isDay: false })) < good, 'night is penalised');
  assert.ok(insights.hourScore(hour('2026-06-21', 14, { wind: 45 })) < good, 'wind is penalised');
  assert.ok(insights.hourScore(hour('2026-06-21', 14, { temp: 5, feels: 5 })) < insights.hourScore(hour('2026-06-21', 14, { temp: 22, feels: 22 })), 'cold is penalised');
  assert.equal(insights.hourScore(null), 0); assert.equal(insights.hourScore({ temp: null }), 0);
  for (let t = -30; t < 50; t += 1) { const s = insights.hourScore(hour('2026-06-21', 14, { temp: t, feels: t })); assert.ok(s >= 0 && s <= 100); }
});
test('activity windows pick the best contiguous dry run today and summarise tomorrow', () => {
  const w = insights.activityWindows(B(), 9 * 60); assert.equal(w.walk.start, '13:00'); assert.equal(w.walk.end, '16:00', 'windows are at most 3 hours'); assert.ok(w.walk.avg >= 55); assert.equal(w.tomorrow.date, '2026-12-31'); assert.ok(w.tomorrow.score > 0);
  assert.equal(w.walk.start > '11:00', true, 'the rainy late morning is skipped');
  const night = B({ hourly: [20, 21, 22].map(h => hour('2026-12-30', h)) }); assert.equal(insights.activityWindows(night, 0).walk.start, null, 'night hours are never proposed');
  const allRain = B({ hourly: [9, 10, 11].map(h => hour('2026-12-30', h, { code: 95, precip: 5 })) }); const none = insights.activityWindows(allRain, 0).walk; assert.equal(none.start, null); assert.ok(none.avg < 55);
});
test('rain timing reports the next rain event and its total', () => {
  const b = B({ hourly: [hour('2026-12-30', 9), hour('2026-12-30', 10), hour('2026-12-30', 11, { code: 61, precip: 1.5 }), hour('2026-12-30', 12, { code: 63, precip: 2.5 }), hour('2026-12-30', 13), hour('2026-12-30', 14, { code: 80, precip: 0.3 })] });
  assert.deepEqual(insights.rainTiming(b, '2026-12-30T09:00'), { start: '2026-12-30T11:00', end: '2026-12-30T12:00', mm: 4 });
  assert.deepEqual(insights.rainTiming(B(), '2026-12-30T09:00'), { start: '2026-12-30T11:00', end: '2026-12-30T12:00', mm: 4 }, 'same event from the shared fixture');
  assert.deepEqual(insights.rainTiming(B({ hourly: [hour('2026-12-30', 9), hour('2026-12-30', 10, { code: 71, precip: 1 })] }), '2026-12-30T09:00'), { start: null, end: null, mm: 0 }, 'snow is not reported as rain');
});
test('best days are ranked, limited, and never include past days', () => {
  const d = insights.bestDays(B(), 3); assert.ok(d[0].score > d[2].score, 'clear tomorrow outranks the rainy today'); assert.equal(d.length, 3); assert.ok(d.every(x => x.date >= '2026-12-30'), 'past_days entries excluded');
  for (let i = 1; i < d.length; i++) assert.ok(d[i - 1].score >= d[i].score); assert.deepEqual(d.map(x => x.date), ['2026-12-31', '2027-01-01', '2026-12-30']);
});
test('daily briefing orders severe alerts first and carries outfit + window facts', () => {
  const parts = insights.dailyBriefing(B(), { aqiUS: 130 }, [{ kind: 'thunder', severity: 'severe', values: {} }, { kind: 'uv', severity: 'moderate', values: {} }], 9 * 60);
  assert.equal(parts[0].key, 'alert'); assert.deepEqual(parts.slice(1, 3).map(p => p.key), ['now', 'range']); assert.ok(parts.some(p => p.key === 'aqi' && p.aqi === 130)); assert.ok(parts.some(p => p.key === 'rain'));
  const outfit = parts.find(p => p.key === 'outfit'); assert.equal(outfit.items.length, 2);
  const calm = insights.dailyBriefing(B({ hourly: [9, 10, 11].map(h => hour('2026-12-30', h)), daily: [{ date: '2026-12-30', code: 0, maxTemp: 20, minTemp: 10, uvMax: 9, precipProb: 5, daylightSec: 36000 }] }), null, [], 9 * 60);
  assert.ok(calm.some(p => p.key === 'dry' && p.prob === 5) && calm.some(p => p.key === 'uv' && p.uv === 9)); assert.ok(!calm.some(p => p.key === 'alert'));
});

/* ---------------- assistant ---------------- */
test('assistant intent detection', () => {
  const cases = { 'any alerts?': 'alerts', 'is it going to rain now': 'rain', 'showers later?': 'rain', 'windy today?': 'wind', 'my plants': 'garden', 'this weekend': 'week', 'Will it rain tomorrow?': 'rain', 'What should I wear today?': 'outfit', 'any alerts?': 'alerts', 'uv index?': 'uv', 'how windy is it': 'wind', 'air quality': 'aqi', 'when is sunrise': 'sun', 'why does it feel colder': 'feel', 'compare paris and rome': 'compare', 'show radar': 'radar', 'how is my garden': 'garden', 'tmr': 'tomorrow', '10-day forecast': 'week', 'best day for a run': 'best', 'what is the weather': 'now', 'hello': 'greet', 'what can you do': 'help', 'xyzzy': 'now' };
  for (const [q, intent] of Object.entries(cases)) assert.equal(assistant.detectIntent(q), intent, q);
});
test('assistant rule answers quote the real bundle only', () => {
  const ctx = { place: 'London', bundle: B(), air: { aqiUS: 130, pm25: 40 }, alerts: [{ severity: 'severe', event: 'Wind Warning', expires: 'x' }], advisories: [{ severity: 'severe', kind: 'rain', values: {} }], garden: { growthPct: 42, alive: 30, dayOfMonth: 12 }, compare: [{ name: 'Paris', temp: 9.4, code: 1, wind: 5, max: 11 }], nowMin: 540 };
  const now = assistant.answerRules('what is the weather', ctx); assert.equal(now.engine, 'rules'); assert.equal(now.blocks[0].key, 'now'); assert.equal(now.blocks[0].vars.temp, 7); assert.equal(now.blocks[0].vars.feels, 5);
  const stat = now.blocks[1].items; assert.ok(stat.some(i => i.value === '9° / 3°')); assert.ok(stat.every(i => i.value != null), 'null stats are dropped');
  const rain = assistant.answerRules('will it rain', ctx); assert.equal(rain.blocks[0].key, 'rain-yes'); assert.equal(rain.blocks[0].vars.start, '2026-12-30T11:00');
  assert.equal(assistant.answerRules('umbrella?', { ...ctx, bundle: B({ hourly: [hour('2026-12-30', 9), hour('2026-12-30', 10)], daily: [{ date: '2026-12-30', precipProb: 10 }] }) }).blocks[0].key, 'rain-no');
  const outfit = assistant.answerRules('what to wear', ctx).blocks[0]; assert.equal(outfit.type, 'outfit'); assert.ok(outfit.items.length > 0 && outfit.feels === 5);
  const alerts = assistant.answerRules('alerts', ctx).blocks[0]; assert.equal(alerts.official[0].official, true); assert.equal(alerts.official[0].event, 'Wind Warning'); assert.equal(alerts.derived[0].official, false); assert.equal(alerts.derived[0].kind, 'rain');
  assert.equal(assistant.answerRules('air', { ...ctx, air: null }).blocks[0].key, 'aqi-none'); assert.equal(assistant.answerRules('air', ctx).blocks[0].vars.aqi, 130);
  assert.equal(assistant.answerRules('garden', ctx).blocks[0].vars.pct, 42); assert.equal(assistant.answerRules('garden', { ...ctx, garden: null }).blocks[0].key, 'garden-none');
  assert.equal(assistant.answerRules('compare', ctx).blocks[0].rows[0].temp, 9);
  const week = assistant.answerRules('week', ctx).blocks[0].days; assert.deepEqual(week.map(d => d.date), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'], 'past days never shown');
  assert.equal(assistant.answerRules('anything', { bundle: null }).blocks[0].key, 'no-data');
  const sun = assistant.answerRules('sunrise', ctx).blocks[0].vars; assert.equal(sun.sunrise, '08:05'); assert.equal(sun.hours, 8);
  const wind = assistant.answerRules('wind', ctx).blocks[0].vars; assert.equal(wind.maxGust, 38);
});
test('assistant context summary discloses source, fallback state and alert provenance', () => {
  const s = assistant.buildContextSummary({ place: 'Amsterdam', bundle: B({ source: 'MET Norway', limited: true }), air: { aqiUS: 42, pm25: 10, pm10: 20 }, alerts: [{ event: 'Flood Watch', severity: 'moderate' }], advisories: [{ kind: 'gust' }] });
  assert.match(s, /Source: MET Norway \(limited fallback\)/); assert.match(s, /Air quality: US AQI 42/); assert.match(s, /Official alerts: Flood Watch \(moderate\)/); assert.match(s, /Forecast-derived advisories: gust/);
  assert.equal(assistant.buildContextSummary({ bundle: null }), 'No weather data loaded.');
  assert.match(assistant.REMOTE_SYSTEM, /Never invent data/);
});
test('remote assistant: https-only, credentials omitted, key sent only when configured, errors surfaced', async () => {
  const ctx = { place: 'London', bundle: B() };
  await assert.rejects(assistant.answerRemote('q', ctx, { aiEndpoint: 'http://example.com/v1' }, mockFetch(async () => { throw new Error('must not fetch'); })), /https/);
  let seen = null; const restore = mockFetch(async (url, init) => { seen = { url, init }; return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'Hi <b>x</b>' } }] }) }; });
  const out = await assistant.answerRemote('q', ctx, { aiEndpoint: 'https://ai.example.com/v1/', aiModel: 'm', aiKey: 'secret' });
  assert.equal(seen.url, 'https://ai.example.com/v1'); assert.equal(seen.init.credentials, 'omit'); assert.equal(seen.init.referrerPolicy, 'no-referrer'); assert.equal(seen.init.headers.Authorization, 'Bearer secret');
  assert.equal(JSON.parse(seen.init.body).messages[0].role, 'system'); assert.equal(out.engine, 'remote'); assert.equal(out.blocks[0].text, 'Hi <b>x</b>', 'raw markdown — the panel renders it as text/markdown, never as HTML');
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ content: 'a' }) }); assert.equal((await assistant.answerRemote('q', ctx, { aiEndpoint: 'https://a.b' })).blocks[0].text, 'a');
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ reply: 'r' }) }); assert.equal((await assistant.answerRemote('q', ctx, { aiEndpoint: 'https://a.b' })).blocks[0].text, 'r');
  globalThis.fetch = async () => ({ ok: false, status: 500 }); await assert.rejects(assistant.answerRemote('q', ctx, { aiEndpoint: 'https://a.b' }), /HTTP 500/);
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) }); await assert.rejects(assistant.answerRemote('q', ctx, { aiEndpoint: 'https://a.b' }), /Unexpected/);
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ content: 'x'.repeat(5000) }) }); assert.equal((await assistant.answerRemote('q', ctx, { aiEndpoint: 'https://a.b' })).blocks[0].text.length, 2000, 'answers are capped');
  restore();
});

/* ---------------- garden ---------------- */
const W = (tMin, tMax, sun, precip, code = 0, windMax = 10) => ({ tMin, tMax, sunshineSec: sun * 3600, precip, code, windMax });
test('garden is deterministic for month + location and changes with either', async () => {
  const weather = (fn) => Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`2026-12-${String(i + 1).padStart(2, '0')}`, fn(i + 1)]));
  const q = { month: '2026-12', day: 15, lat: 52.37, lon: 4.9, weatherByDate: weather(() => W(14, 23, 8, 1)) };
  const a = await garden.buildGarden(q), b = await garden.buildGarden(q);
  assert.equal(JSON.stringify(a.cells), JSON.stringify(b.cells), 'bit-identical rebuilds');
  assert.equal(a.cells.length, 60);
  assert.equal(a.summary.sunHours, 15 * 8, 'sun counted over the 15 grown days');
  const otherPlace = await garden.buildGarden({ ...q, lat: 48.85, lon: 2.35 });
  const otherMonth = await garden.buildGarden({ ...q, month: '2027-01', weatherByDate: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`2027-01-${String(i + 1).padStart(2, '0')}`, W(14, 23, 8, 1)])) });
  assert.notEqual(JSON.stringify(a.cells.map((c) => c.plant.id)), JSON.stringify(otherPlace.cells.map((c) => c.plant.id)), 'layout changes with location');
  assert.notEqual(a.month, otherMonth.month, 'layout changes with month');
  for (let i = 0; i < 2000; i++) { const v = garden.rand(12345, i); assert.ok(v >= 0 && v < 1); }
  assert.equal(garden.hashStr('2026-12'), 1998506297, 'FNV-1a parity with the engine');
  assert.equal(garden.daysInMonth('2026-02'), 28); assert.equal(garden.daysInMonth('2028-02'), 29);
  assert.equal((await garden.buildGarden({ month: '2026-12', day: 99, weatherByDate: {} })).dayOfMonth, 31, 'day clamped');
});
test('garden growth is driven by the real weather: mild+sunny+rain > cold > frozen, and harms are counted', async () => {
  const weather = (fn) => Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`2026-12-${String(i + 1).padStart(2, '0')}`, fn(i + 1)]));
  const lovely = await garden.buildGarden({ month: '2026-12', day: 20, lat: 0, lon: 0, weatherByDate: weather(() => W(14, 23, 8, 1)) });
  const cool = await garden.buildGarden({ month: '2026-12', day: 20, lat: 0, lon: 0, weatherByDate: weather(() => W(2, 8, 2, 0.1)) });
  const frozen = await garden.buildGarden({ month: '2026-12', day: 20, lat: 0, lon: 0, weatherByDate: weather(() => W(-8, -2, 1, 0)) });
  assert.ok(lovely.growthPct > cool.growthPct && cool.growthPct > frozen.growthPct, `${lovely.growthPct} > ${cool.growthPct} > ${frozen.growthPct}`);
  assert.equal(frozen.summary.frostDays, 20); assert.equal(frozen.summary.avgT, -5);
  const hot = await garden.buildGarden({ month: '2026-12', day: 20, weatherByDate: weather(() => W(26, 38, 11, 0)) });
  assert.equal(hot.summary.hotDays, 20);
  const stormy = await garden.buildGarden({ month: '2026-12', day: 20, weatherByDate: weather((d) => W(12, 20, 5, 2, d % 2 ? 95 : 0, d % 3 ? 20 : 70)) });
  assert.equal(stormy.summary.stormDays, 13, 'odd days thunder, even multiples of 3 gale-force');
  assert.equal(lovely.growthPct, (await garden.buildGarden({ month: '2026-12', day: 20, lat: 10, lon: 10, weatherByDate: weather(() => W(14, 23, 8, 1)) })).growthPct, 'identical weather → identical growth regardless of location');
});
test('days without weather count as estimated; archive + forecast merge by date', async () => {
  const wb = { '2026-12-01': W(5, 10, 2, 0), '2026-12-02': W(6, 11, 3, 0) };
  const g = await garden.buildGarden({ month: '2026-12', day: 5, weatherByDate: wb });
  assert.equal(g.estimatedDays, 3, 'days 3–5 have no data');
  assert.equal(g.cells.length, 60);
  const merged = blood.weatherByDate([{ date: '2026-12-10', minTemp: 1, maxTemp: 5, sunshineSec: 3600, precip: 0, code: 0, windMax: 5 }], [{ date: '2026-12-10', minTemp: 2, maxTemp: 6, precip: 0.2, code: 1, windMax: 6 }, { date: '2026-12-11', minTemp: 3, maxTemp: 7, precip: 0, code: 0, windMax: 4 }]);
  assert.equal(merged['2026-12-10'].source, 'forecast'); assert.equal(merged['2026-12-10'].tMax, 6, 'forecast wins for the same date');
  assert.equal(merged['2026-12-10'].sunshineSec, 3600, 'sunshine kept from the archive');
  const cd = blood.rebuildCountdown(new Date(2026, 11, 30, 12, 0, 0));
  assert.deepEqual(cd, { d: 1, h: 12, m: 0, s: 0 }, 'first of next month, local time');
  assert.equal(blood.stageOf(0.3), 2);
});

/* ---------------- roast machine ---------------- */
test('roast machine: 175,200 templates, deterministic per seed, weaves in the real sky', async () => {
  assert.equal(roast.ROAST_TOTAL, 175200); assert.equal(roast.OPENINGS.length * roast.MIDDLES.length * roast.CLOSERS.length, roast.ROAST_TOTAL);
  for (const arr of [roast.OPENINGS, roast.MIDDLES, roast.CLOSERS]) assert.ok(arr.every((x) => typeof x === 'string' && x.trim().length > 0 && !/\$\{/.test(x)), 'no unrendered placeholders');
  assert.equal(await roast.generateRoast(7, 'rain'), await roast.generateRoast(7, 'rain'), 'deterministic');
  const outs = new Set(); for (let s = 0; s < 2000; s++) outs.add(await roast.generateRoast(s, 'rain')); assert.ok(outs.size > 1900, `distinct (${outs.size})`);
  let hooked = 0; for (let s = 0; s < 400; s++) if ((await roast.generateRoast(s, 'drizzle')).includes('drizzle')) hooked++;
  assert.ok(hooked > 100 && hooked < 200, `~35% hook (${hooked}/400)`);
  for (let s = 0; s < 300; s++) { const o = await roast.generateRoast(s, 'rain'); assert.ok(/^[A-Z]/.test(o) && /[.!?]['”)]?$/.test(o), o); }
});

/* ---------------- icons, widgets, favourites ---------------- */
test('WMO codes map to icons and descriptions', () => {
  const k = (c, d = true) => icons.weatherIconKey(c, d); assert.equal(k(0), 'sun'); assert.equal(k(0, false), 'moon'); assert.equal(k(1), 'cloudSun'); assert.equal(k(2, false), 'cloudMoon'); assert.equal(k(3), 'clouds'); assert.equal(k(45), 'fog');
  assert.equal(k(55), 'drizzle'); assert.equal(k(66), 'sleet'); assert.equal(k(63), 'rain'); assert.equal(k(82), 'rain'); assert.equal(k(73), 'snow'); assert.equal(k(86), 'snow'); assert.equal(k(96), 'thunder'); assert.equal(k(42, false), 'cloudMoon');
  for (const c of [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]) for (const d of [true, false]) { const body = icons.weatherIcon(c, d); assert.ok(body.startsWith('<svg class="wi ') && body.endsWith('</svg>'), `icon body exists for ${c}/${d}`); }
  const svg = icons.weatherIcon(95, true, 'wx-lg'); assert.match(svg, /^<svg class="wi thunder wx-lg"/); assert.match(svg, /aria-hidden="true"/); assert.match(svg, /focusable="false"/);
  assert.equal(icons.weatherDescription(95), 'Thunderstorm'); assert.equal(icons.weatherDescription(1234), 'Unknown');
});
test('dashboard widget order honours saved order, drops unknown ids and appends the rest', () => {
  const defs = [{ id: 'hero' }, { id: 'tiles' }, { id: 'chart' }, { id: 'insights' }];
  settings.set('widgetOrder', ['chart', 'ghost', 'hero']); assert.deepEqual(widgets.orderFor(defs), ['chart', 'hero', 'tiles', 'insights']);
  settings.set('widgetOrder', []); assert.deepEqual(widgets.orderFor(defs), ['hero', 'tiles', 'chart', 'insights']);
  settings.set('widgetOrder', 'nonsense'); assert.deepEqual(widgets.orderFor(defs), ['hero', 'tiles', 'chart', 'insights']);
});
test('favourites and recents live only on-device and only after consent', () => {
  storage.denyConsent(); assert.equal(favorites.getFavorites().length, 0);
  const paris = { name: 'Paris', country: 'France', latitude: 48.85, longitude: 2.35 }; assert.equal(favorites.toggleFavorite(paris), true); assert.equal(favorites.isFavorite(paris), true);
  assert.equal(favorites.toggleFavorite({ ...paris, latitude: 48.851 }), false, 'same 2-decimal cell toggles off'); assert.equal(favorites.getFavorites().length, 0);
  favorites.toggleFavorite(paris); assert.equal(localStorage.getItem('mw6:favorites'), null, 'nothing persisted without consent (kept in memory only)');
  storage.grantConsent(); assert.equal(localStorage.getItem('mw6:favorites'), null, 'consent alone does not back-fill old in-memory state');
  favorites.toggleFavorite(paris); favorites.toggleFavorite(paris); assert.ok(localStorage.getItem('mw6:favorites')?.includes('Paris'), 'saved once consent was granted');
  storage.denyConsent(); assert.equal(localStorage.getItem('mw6:favorites'), null, 'withdrawing consent erases the stored list'); assert.equal(storage.getItem('favorites'), null, '…and the in-memory copy');
  for (let i = 0; i < 10; i++) favorites.pushRecent({ name: 'C' + i, latitude: i, longitude: i }); assert.equal(favorites.getRecents().length, 6); favorites.pushRecent({ name: 'C9', latitude: 9, longitude: 9 }); assert.equal(favorites.getRecents().length, 6, 'duplicate moves up, does not grow');
  assert.equal(favorites.getRecents()[0].name, 'C9'); favorites.clearRecents(); assert.equal(favorites.getRecents().length, 0); favorites.clearFavorites(); assert.equal(favorites.getFavorites().length, 0);
});

/* ---------------- geocoding, NWS alerts, radar ---------------- */
test('geocoding normalisers use the real fixtures and drop duplicated admin names', () => {
  const results = fx('geocode-search.json').results.map(geo.toPlace).filter(Boolean); assert.ok(results.length >= 3); assert.equal(results[0].name, 'Paris'); assert.equal(results[0].country, 'France'); assert.match(results[0].label, /^Paris, .+France$/);
  const dup = geo.toPlace({ name: 'Tokyo', admin1: 'tokyo', country: 'Japan', latitude: 35.68, longitude: 139.69 }); assert.equal(dup.admin1, ''); assert.equal(dup.label, 'Tokyo, Japan');
  assert.equal(geo.toPlace({ name: 'x', latitude: 'abc', longitude: 1 }), null); assert.equal(geo.toPlace({ latitude: 10, longitude: 10 }).name, 'Unknown place');
  const rev = geo.normalizeReverse(fx('reverse-geocode.json')); assert.ok(rev.name === 'London' && rev.country === 'United Kingdom' && rev.source === 'gps' && rev.label === 'London, England, United Kingdom', rev.label); assert.equal(geo.shortCountry('Netherlands'), 'Netherlands', 'short names of already-short countries are untouched'); assert.equal(geo.normalizeReverse({}), null); assert.equal(geo.normalizeReverse(null), null);
  cache.cacheClear();
});
test('NWS point alerts are normalised from the real fixture, flagged official, with US-only coverage', async () => {
  storage.denyConsent(); cache.cacheClear(); // wipe the persisted cache from the favourites test
  const raw = fx('nws-point-alerts.json'); const restore = mockFetch(async () => ({ ok: true, status: 200, json: async () => raw }));
  const alerts = await nws.fetchPointAlerts(38.9, -77.0); restore();
  assert.equal(alerts.length, raw.features.length); for (const a of alerts) { assert.equal(a.official, true); assert.equal(a.source, 'US National Weather Service'); assert.ok(['extreme', 'severe', 'moderate', 'minor', 'unknown'].includes(a.severity)); assert.ok(a.headline && a.id != null); assert.equal(a.geometry, undefined, 'point alerts carry no polygon'); }
  assert.equal(alerts.length, (await nws.fetchPointAlerts(38.9, -77.0)).length, 'second call served from cache');
  const restore2 = mockFetch(async () => ({ ok: false, status: 429, json: async () => ({}) })); cache.cacheClear();
  await assert.rejects(nws.fetchPointAlerts(38.9, -77.0), (e) => e.rateLimited === true); restore2(); cache.cacheClear();
});
test('radar: frames sorted with past/nowcast labels, tile URLs, timeline blending', async () => {
  cache.cacheClear(); const raw = fx('radar-maps.json'); const restore = mockFetch(async () => ({ ok: true, status: 200, json: async () => raw }));
  const r = await radar.fetchRadar(); restore(); cache.cacheClear();
  assert.equal(r.source, 'RainViewer'); assert.equal(r.frames.length, (raw.radar.past || []).length + (raw.radar.nowcast || []).length);
  for (let i = 1; i < r.frames.length; i++) assert.ok(r.frames[i].time > r.frames[i - 1].time); assert.equal(r.frames.filter(f => f.kind === 'nowcast').length, (raw.radar.nowcast || []).length);
  assert.equal(radar.radarTileUrl('https://a', '/R', 2, 1, 3), 'https://a/R/256/2/1/3/2/1_1.png'); assert.equal(radar.radarTileUrl('https://a', '/R', 2, 1, 3, { size: 512, color: 6 }), 'https://a/R/512/2/1/3/6/1_1.png');
  const frames = [{ time: 1000, kind: 'past' }, { time: 2000, kind: 'past' }, { time: 3000, kind: 'nowcast' }];
  assert.deepEqual(radar.frameBlend(frames, 500), { a: frames[0], b: frames[0], t: 0 }); assert.deepEqual(radar.frameBlend(frames, 1000), { a: frames[0], b: frames[0], t: 0 });
  assert.deepEqual(radar.frameBlend(frames, 1500), { a: frames[0], b: frames[1], t: 0.5 }); assert.deepEqual(radar.frameBlend(frames, 2500), { a: frames[1], b: frames[2], t: 0.5 });
  assert.deepEqual(radar.frameBlend(frames, 9000), { a: frames[2], b: frames[2], t: 0 }); assert.equal(radar.frameBlend([], 1), null);
});
