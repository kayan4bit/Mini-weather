/**
 * blood.js — the bridge to the Blood engine (blood/wx.wasm).
 *
 * BloodyWeather's computation core is written in Blood (blood/src/*.blood) and
 * compiled to WebAssembly: provider normalisation, astronomy, feels-like
 * science, the weather garden and the roast machine. This module loads the
 * module once and exposes the same interfaces the old JavaScript
 * implementations had, so the views do not change shape — only the engine
 * under them changed language.
 *
 * The wasm surface is C-ABI shaped: (in_ptr, in_len, out_ptr, out_cap) -> n.
 * Buffers come from Blood's own allocator (blood_alloc/blood_free), so every
 * byte crosses the boundary exactly once.
 */

let _ex = null;
const enc = new TextEncoder();
const dec = new TextDecoder();

/** Instantiate the engine once. Throws if WebAssembly is unavailable. */
let _injected = null;

/** Tests inject the module bytes; the app fetches blood/wx.wasm. */
export function engineBytes(bytes) { _injected = bytes; }

export async function engine() {
    if (_ex) return _ex;
    let bytes;
    if (_injected) bytes = _injected;
    else {
        const res = await fetch('blood/wx.wasm', { credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!res.ok) throw new Error(`blood engine HTTP ${res.status}`);
        bytes = await res.arrayBuffer();
    }
    await verifyEngine(bytes);
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const ex = instance.exports;
    if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
    _ex = ex;
    return ex;
}

/** Pinned SHA-256 of blood/wx.wasm: the engine is verified before it runs. */
export const ENGINE_SHA256 = '3ae7435c1b20a17106f53a021b8e96789c523688d04cf84585719c3d0cec1827';
async function verifyEngine(bytes) {
    if (typeof crypto === 'undefined' || !crypto.subtle) return;
    const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hex = Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
    if (hex !== ENGINE_SHA256) throw new Error('blood engine integrity check failed');
}

/** Call a (text, buffer) export; returns the decoded string. */
function callText(ex, fn, text) {
    const inp = enc.encode(text);
    const p = ex.blood_alloc(inp.length, 16) >>> 0;
    new Uint8Array(ex.memory.buffer, p, inp.length).set(inp);
    const cap = inp.length * 3 + 65536;
    const outP = ex.blood_alloc(cap, 16) >>> 0;
    const n = ex[fn](p, inp.length, outP, cap);
    ex.blood_free(p, inp.length);
    if (n < 0) { ex.blood_free(outP, cap); throw new Error(`blood ${fn} failed (${n})`); }
    const s = dec.decode(new Uint8Array(ex.memory.buffer, outP, n));
    ex.blood_free(outP, cap);
    return s;
}

/**
 * Call a numeric-arg export. `bigints` marks which leading arguments are
 * wasm u64 (JS BigInt); the rest are f64 (JS number).
 */
function callNums(ex, fn, args, bigints = 0) {
    const cap = 4096;
    const outP = ex.blood_alloc(cap, 16) >>> 0;
    const passed = args.map((v, i) => (i < bigints ? BigInt(v) : v));
    const n = ex[fn](...passed, outP, cap);
    if (n < 0) { ex.blood_free(outP, cap); throw new Error(`blood ${fn} failed (${n})`); }
    const s = dec.decode(new Uint8Array(ex.memory.buffer, outP, n));
    ex.blood_free(outP, cap);
    return JSON.parse(s);
}

const mm = (min) => (min == null || min < 0 ? null : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`);

/** Map one wasm hour row to the canonical hourly shape. */
function hourIn(h, nulls = {}) {
    return {
        time: h.t, temp: h.temp, feels: h.feels, humidity: h.hum, dewPoint: null,
        precipProb: nulls.precipProb ? null : (h.pp ?? 0), precip: h.mm, code: h.code, cloud: h.cloud,
        visibility: nulls.visibility ? null : h.vis_km, windDir: h.wd, gusts: nulls.gusts ? null : h.gust,
        uv: nulls.uv ? null : h.uv, isDay: h.is_day, pressure: nulls.pressure ? null : h.pres, valid: !!h.valid,
    };
}

/** Map a wasm OutBundle to the canonical bundle shape the app consumes. */
function mapBundle(o, meta = {}, nulls = {}) {
    const days = o.daily.map((d) => {
        const sunrise = d.polar ? null : (d.sr ? `${d.d}T${d.sr}` : (d.sr_min >= 0 ? `${d.d}T${mm(d.sr_min)}` : null));
        const sunset = d.polar ? null : (d.ss ? `${d.d}T${d.ss}` : (d.ss_min >= 0 ? `${d.d}T${mm(d.ss_min)}` : null));
        const daylight = d.polar === 1 ? 86400 : d.polar === 2 ? 0 : (d.dl || (d.sr_min >= 0 && d.ss_min >= 0 ? (d.ss_min - d.sr_min) * 60 : null));
        return {
            date: d.d, code: d.code, maxTemp: d.max, minTemp: d.min, feelsMax: d.fx_max, feelsMin: d.fx_min,
            sunrise, sunset, daylightSec: daylight,
            sunshineSec: null, uvMax: nulls.uv ? null : d.uv, precip: d.mm, rain: null, snow: null, precipHours: null,
            precipProb: nulls.precipProb ? null : d.pp, windMax: d.wind, gustMax: nulls.gusts ? null : d.gust, windDir: null,
            polar: d.polar ? (d.polar === 1 ? 'day' : 'night') : undefined,
            description: weatherDesc(d.code), valid: !!d.valid,
        };
    });
    return {
        source: meta.source || 'Open-Meteo',
        license: meta.license || 'CC-BY 4.0',
        fetchedAt: Date.now(),
        utcOffsetSeconds: o.off,
        approxTimezone: meta.approxTimezone || false,
        timezone: o.tz || meta.timezone || 'UTC',
        elevation: meta.elevation ?? null,
        modelUpdatedAt: meta.modelUpdatedAt || null,
        latitude: meta.lat, longitude: meta.lon,
        current: {
            time: o.cur.t, temp: o.cur.temp, feels: o.cur.feels, humidity: o.cur.hum, dewPoint: null,
            isDay: o.cur.is_day, precip: o.cur.mm, rain: null, showers: null, snow: null,
            code: o.cur.code, cloud: o.cur.cloud, pressure: nulls.pressure ? null : o.cur.pres, surfacePressure: null,
            wind: o.cur.wind, windDir: o.cur.wd, gusts: nulls.gusts ? null : o.cur.gust, uv: nulls.uv ? null : o.cur.uv,
            visibility: nulls.visibility ? null : o.cur.vis_km, description: weatherDesc(o.cur.code),
        },
        hourly: o.hourly.map((h) => hourIn(h, nulls)),
        daily: days,
        limited: meta.limited || false,
        engine: 'blood-wasm',
    };
}

/**
 * Open-Meteo forecast JSON → the canonical bundle, computed in Blood.
 * `meta` carries the identity fields the wasm does not need (source label).
 */
export async function normalizeForecast(jsonText, meta = {}) {
    const ex = await engine();
    const o = JSON.parse(callText(ex, 'wx_normalize', jsonText));
    return mapBundle(o, meta);
}

/** Alias used by the provider layer: raw Open-Meteo text -> canonical bundle. */
export const normalizeForecastText = (text, meta) => normalizeForecast(text, meta);

/** MET Norway Locationforecast JSON → canonical bundle (limited fallback). */
export async function normalizeMet(jsonText, lat, lon, nowMs = Date.now()) {
    const ex = await engine();
    const r = JSON.parse(callText(ex, 'wx_met', JSON.stringify({ lat, lon, now_ms: nowMs, json: jsonText })));
    return mapBundle(r.bundle, {
        source: 'MET Norway', license: 'NLOD / CC-BY 4.0', limited: true, approxTimezone: true,
        lat, lon, elevation: r.elevation, modelUpdatedAt: r.updated_at,
        timezone: `UTC${r.bundle.off >= 0 ? '+' : '−'}${Math.abs(r.bundle.off) / 3600}`,
    }, { precipProb: true, visibility: true, gusts: true, uv: true });
}

/** wttr.in j1 JSON → canonical bundle (3-day limited fallback). */
export async function normalizeWttr(jsonText, lat, lon) {
    const ex = await engine();
    const o = JSON.parse(callText(ex, 'wx_wttr', JSON.stringify({ lat, lon, json: jsonText })));
    return mapBundle(o, { source: 'wttr.in', license: 'Custom', limited: true, lat, lon, approxTimezone: true }, { uv: true });
}

/** NWS gridpoints + points JSON → canonical bundle (US last-resort fallback).
 *  `offSec` is the IANA zone offset resolved by the caller (platform API). */
export async function normalizeNws(gridJson, pointsJson, lat, lon, offSec, nowMs = Date.now()) {
    const ex = await engine();
    const o = JSON.parse(callText(ex, 'wx_nws', JSON.stringify({ lat, lon, off_sec: offSec, now_ms: nowMs, grid: gridJson, points: pointsJson })));
    return mapBundle(o, { source: 'US National Weather Service', license: 'Public domain', limited: true, lat, lon }, { visibility: true, uv: true, pressure: true });
}

/** NWS GeoJSON alerts → compact rows; polygons are attached by the fetch layer by index. */
export async function normalizeNwsAlerts(alertsJson) {
    const ex = await engine();
    const rows = JSON.parse(callText(ex, 'wx_nws_alerts', alertsJson));
    return rows.map((a) => ({ ...a, source: 'US National Weather Service', official: true }));
}

/** The bundle as the wasm engine expects it (for the insight calls). */
function toQuery(bundle, aqi = 0, nowMin = 0) {
    return JSON.stringify({
        aqi, now_min: nowMin,
        bundle: {
            tz: bundle.timezone || 'UTC', off: bundle.utcOffsetSeconds || 0,
            cur: {
                t: bundle.current.time || '', temp: bundle.current.temp ?? 0, feels: bundle.current.feels ?? 0,
                code: bundle.current.code ?? 0, pp: bundle.current.precipProb ?? 0, mm: bundle.current.precip ?? 0,
                wind: bundle.current.wind ?? 0, wd: bundle.current.windDir ?? 0, uv: bundle.current.uv ?? 0,
                is_day: bundle.current.isDay ?? true, valid: true,
                vis_km: bundle.current.visibility ?? 0, hum: bundle.current.humidity ?? 0,
                cloud: bundle.current.cloud ?? 0, pres: bundle.current.pressure ?? 0, gust: bundle.current.gusts ?? 0,
            },
            hourly: bundle.hourly.filter((h) => h.temp != null).map((h) => ({
                t: h.time, temp: h.temp ?? 0, feels: h.feels ?? h.temp ?? 0, code: h.code ?? 0,
                pp: h.precipProb ?? 0, mm: h.precip ?? 0, wind: h.wind ?? 0, wd: h.windDir ?? 0,
                uv: h.uv ?? 0, is_day: h.isDay !== false, valid: h.temp != null,
                vis_km: h.visibility ?? 0, hum: h.humidity ?? 0, cloud: h.cloud ?? 0, pres: h.pressure ?? 0, gust: h.gusts ?? 0,
            })),
            daily: bundle.daily.map((d) => ({
                d: d.date, code: d.code ?? 0, max: d.maxTemp ?? 0, min: d.minTemp ?? 0,
                fx_max: d.feelsMax ?? 0, fx_min: d.feelsMin ?? 0, sr: (d.sunrise || '').slice(11), ss: (d.sunset || '').slice(11),
                dl: d.daylightSec ?? 0, uv: d.uvMax ?? 0, mm: d.precip ?? 0, pp: d.precipProb ?? 0,
                wind: d.windMax ?? 0, gust: d.gustMax ?? 0, valid: d.maxTemp != null,
                sr_min: -1, ss_min: -1, polar: 0,
            })),
        },
    });
}

/** Forecast-derived advisories (NOT official warnings) — computed in Blood.
 *  Synchronous: only called after data loaded (which loads the engine first). */
function mustEngine() { if (!_ex) throw new Error('blood engine not loaded'); return _ex; }

export function deriveAdvisories(bundle, air, nowMin = 0) {
    const ex = mustEngine();
    const rows = JSON.parse(callText(ex, 'wx_advisories', toQuery(bundle, air?.aqiUS ?? 0, nowMin)));
    return rows.map((a) => ({ ...a, official: false, source: bundle.source }));
}

/** Best activity windows today (walk/run/ride) + tomorrow preview — Blood. */
export function activityWindows(bundle, nowMin) {
    const ex = mustEngine();
    return JSON.parse(callText(ex, 'wx_windows', toQuery(bundle, 0, nowMin)));
}

/** Structured morning briefing — computed in Blood. */
export function dailyBriefing(bundle, air, advisories, nowMin) {
    const ex = mustEngine();
    const parts = JSON.parse(callText(ex, 'wx_briefing', toQuery(bundle, air?.aqiUS ?? 0, nowMin)));
    // official/severe alerts the engine cannot see come first (parity with the reference)
    const severe = (advisories || []).filter((a) => a.severity === 'severe').slice(0, 2)
        .map((a) => ({ key: 'alert', kind: a.kind, values: a.values }));
    return [...severe.filter((x) => !parts.some((p) => p.key === 'alert' && p.kind === x.kind)), ...parts];
}

/** Why it feels different from the air temperature — computed in Blood. */
export function feelsLikeExplanation(cur) {
    const ex = mustEngine();
    return JSON.parse(callText(ex, 'wx_feels_expl', toQuery({ current: cur, hourly: [], daily: [], timezone: 'UTC', utcOffsetSeconds: 0 })));
}

/** Next rain event within 48h, location-local — computed in Blood. */
export function rainTiming(bundle, nowLocalIso) {
    const ex = mustEngine();
    const parts = JSON.parse(callText(ex, 'wx_briefing', toQuery(bundle, 0, 0)));
    const rain = parts.find((p) => p.key === 'rain');
    return rain ? { start: rain.start, end: rain.end, mm: rain.mm } : { start: null, end: null, mm: 0 };
}

/** Days ranked for outdoor plans — computed in Blood. */
export function bestDays(bundle, n = 3) {
    const ex = mustEngine();
    return JSON.parse(callText(ex, 'wx_best_days', toQuery(bundle, 0, 0)));
}

/** One hour's outdoor comfort score 0..100 (kind: walk/run/ride) — Blood. */
export function hourScore(h, kind = 'walk') {
    if (!h || h.temp == null) return 0;
    const ex = mustEngine();
    const t = h.feels ?? h.temp;
    return Number(ex.wx_hour_score(t ?? 0, h.precipProb ?? 0, h.precip ?? 0, h.wind ?? 0, h.code ?? 0, h.uv ?? 0, h.isDay === false ? 0 : 1, kind === 'run' ? 1 : kind === 'ride' ? 2 : 0));
}

const OUTFIT_LEVELS = ['extreme', 'warm', 'layers', 'light', 'very-light'];
const OUTFIT_BITS = ['heavy-coat', 'jacket', 'light-jacket', 't-shirt', 'shorts', 'gloves', 'beanie', 'boots', 'umbrella', 'windbreaker', 'sunglasses', 'sunscreen', 'traction-aids'];
const WET_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82]);
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);

/** Clothing advice — level and items computed in Blood. */
export function outfitAdvice({ feels = 15, wind = 0, precipProb = 0, code = 0, uv = 0, isDay = true } = {}) {
    const ex = mustEngine();
    const v = Number(ex.wx_outfit(feels, wind, precipProb, code, uv, isDay ? 1 : 0));
    const level = OUTFIT_LEVELS[(v >> 13) & 7] || 'light';
    const items = OUTFIT_BITS.filter((_, i) => v & (1 << i));
    const wet = precipProb >= 40 || WET_CODES.has(code);
    const snowy = SNOW_CODES.has(code);
    if (snowy && !items.includes('boots')) items.push('boots');
    return { level, items, summary: { temp: Math.round(feels), wet, snowy, windy: wind >= 25 } };
}

const UV_BANDS = ['low', 'moderate', 'high', 'veryhigh', 'extreme'];
const UV_BURN = [null, 45, 30, 20, 12];

/** WHO UV bands — band number computed in Blood. */
export function uvBand(uv) {
    if (uv == null) return null;
    const ex = mustEngine();
    const b = Number(ex.wx_uv_band(uv));
    return { band: UV_BANDS[b], burnMin: UV_BURN[b] };
}

const AQI_BANDS = [
    ['good', '#34d399'], ['moderate', '#fbbf24'], ['usg', '#fb923c'],
    ['unhealthy', '#f87171'], ['veryunhealthy', '#c084fc'], ['hazardous', '#a16207'],
];

/** EPA US AQI bands — band number computed in Blood. */
export function aqiBand(aqi) {
    if (aqi == null) return null;
    const ex = mustEngine();
    const b = Number(ex.wx_aqi_band(aqi));
    return { band: AQI_BANDS[b][0], color: AQI_BANDS[b][1] };
}

/** The weather garden, grown in Blood. Mirrors the old engine's output. */
export const PLANTS = [
    { id: 'sprout', name: 'Sprout', leaf: '#4ade80', flower: '#86efac', rare: false },
    { id: 'fern', name: 'Fern', leaf: '#34d399', flower: '#6ee7b7', rare: false },
    { id: 'tulip', name: 'Tulip', leaf: '#22c55e', flower: '#fb7185', rare: false },
    { id: 'clover', name: 'Clover', leaf: '#16a34a', flower: '#bef264', rare: false },
    { id: 'wheat', name: 'Wheat', leaf: '#a3e635', flower: '#fde68a', rare: false },
    { id: 'sunflower', name: 'Sunflower', leaf: '#65a30d', flower: '#fbbf24', rare: false },
    { id: 'poppy', name: 'Poppy', leaf: '#15803d', flower: '#ef4444', rare: false },
    { id: 'kale', name: 'Kale', leaf: '#166534', flower: '#a7f3d0', rare: false },
    { id: 'hyacinth', name: 'Hyacinth', leaf: '#10b981', flower: '#8b5cf6', rare: true },
    { id: 'glowcap', name: 'Glowcap', leaf: '#d8b4fe', flower: '#c084fc', rare: true },
    { id: 'cactus', name: 'Cactus', leaf: '#4d7c0f', flower: '#f472b6', rare: true },
    { id: 'cherry', name: 'Cherry blossom', leaf: '#86efac', flower: '#f9a8d4', rare: true },
    { id: 'hibiscus', name: 'Hibiscus', leaf: '#059669', flower: '#fb7185', rare: true },
    { id: 'orchid', name: 'Orchid', leaf: '#0d9488', flower: '#e879f9', rare: true },
    { id: 'lotus', name: 'Lotus', leaf: '#0f766e', flower: '#f0abfc', rare: true },
    { id: 'starflower', name: 'Starflower', leaf: '#2dd4bf', flower: '#67e8f9', rare: true },
];

export async function buildGarden({ month, day, lat = 0, lon = 0, weatherByDate = {} }) {
    const ex = await engine();
    const days = [];
    const dim = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
    for (let d = 1; d <= dim; d++) {
        const w = weatherByDate[`${month}-${String(d).padStart(2, '0')}`];
        days.push(w ? { t_min: w.tMin, t_max: w.tMax, sun: w.sunshineSec ?? -1, mm: w.precip ?? 0, code: w.code ?? 0, wind: w.windMax ?? 10, est: false } : null);
    }
    const q = { month, today: day, lat, lon, days };
    const g = JSON.parse(callText(ex, 'wx_garden', JSON.stringify(q)));
    return {
        month, dayOfMonth: g.day, growthPct: g.pct, alive: g.alive, bloomed: g.bloomed,
        estimatedDays: g.est, daysInMonth: dim, cells: g.cells.map((c, i) => ({
            index: i, col: i % 12, row: Math.floor(i / 12), plant: PLANTS[c.p], rare: PLANTS[c.p].rare,
            sproutDay: c.sd, growth: c.g, health: c.h, stage: c.s,
        })),
        summary: { sunHours: g.sun, rainMm: g.rain, frostDays: g.frost, hotDays: g.hot, dryDaysNow: 0, stormDays: g.storm, avgT: g.avgT === -999 ? null : g.avgT },
        log: buildLog(month, day, g, weatherByDate),
    };
}

/** Roast fragments (content tables; selection logic lives in Blood). */
export const OPENINGS = [
  "Honestly,",
  "Let's be real:",
  "No offence, but",
  "Science fact:",
  "Breaking news:",
  "Hot take:",
  "Weather update:",
  "According to my sensors,",
  "Fun fact:",
  "Statistically speaking,",
  "Trust me, I'm a certified meteorologist here —",
  "Just so you know,",
  "With all due respect (none),",
  "In the kindest possible way,",
  "Brutal honesty mode:",
  "My forecast circuits say",
  "After 0.0003 seconds of analysis,",
  "Deep-learning verdict:",
  "My lawyer advised me to say",
  "Big brain moment:",
  "Cloud computing has concluded",
  "Zero-cloud judgment:",
  "The barometer dropped, and so did my expectations —",
  "Even the fog is embarrassed",
  "The UV index isn't the only thing that's high",
  "Historical records show",
  "Per my last forecast,",
  "Radar picked something up:",
  "The satellites filed a complaint:",
  "Not to be dramatic, but",
  "As an ad-free service, I'll say this for free:",
  "My privacy policy protects you from this next sentence:",
  "Consulting the open-source data:",
  "All 180,000 of my roasts agree:",
  "The moon called — it wants to know how you lower the temperature of every room",
  "Quantum superposition confirms",
  "Anonymous source (me):",
  "The wind whispered your name and then gagged",
  "Local news at 11:",
  "In a landslide decision, every robot in the garden voted that",
  "Even my background music stopped to process",
  "Error 404: chill not found, because",
  "The Doppler effect detected you coming ages ago",
  "My thermal camera sees one hot mess:",
  "Per atmospheric pressure readings,",
  "Cirrus-ly speaking,",
  "The rain checked the forecast and stayed away —",
  "Peer-reviewed study:",
  "My weather balloon refused to come back down",
  "Ten out of ten climate models agree",
  "The sun took one look and requested cloud cover:",
  "Your aura triggered a severe weather warning;",
  "The lightning struck twice out of sheer enthusiasm:",
  "My barometric sensors are haunted by",
  "The barometric trend line looks like your excuses:",
  "Alert level: RED. Reason:",
  "Incoming transmission from the Death Star:",
  "This forecast is 100% accurate:",
  "Free of ads, full of audacity:",
  "Data source: open-meteo. Data conclusion:",
]
export const MIDDLES = [
  "you're the reason weather apps added a 'stay indoors' warning",
  "your aura could use a hard reboot",
  "you have the energy of a wet sock in a hurricane",
  "you're what happens when a cloud fails its performance review",
  "you bring the temperature down everywhere you go, and not in a good way",
  "your vibe forecast is 100% chance of disappointment",
  "even solar panels would refuse your energy",
  "you're the human version of a heatwave in a library",
  "your presence is classified as light precipitation with heavy nonsense",
  "you have main-character energy in a town with no electricity",
  "you're the fog that refuses to lift",
  "you're a drizzle pretending to be a thunderstorm",
  "your personality has a 0% chance of precipitation and a 0% chance of personality",
  "you're the reason umbrellas have trust issues",
  "your confidence is unfounded, much like a sunny forecast in November",
  "you're an overcast personality with delusions of clear skies",
  "you have the charisma of a broken wind vane",
  "you're what the weather channel warns you about emotionally",
  "your ideas evaporate faster than morning dew",
  "you're a 1% battery moment in human form",
  "you're the static before the storm, minus the storm",
  "you're proof that even thunder needs a warm-up act",
  "you're the 'feels like' temperature nobody asked for",
  "your playlist could cause localized rainfall",
  "you're a drizzle with delusions of a monsoon",
  "you're the human embodiment of a fog horn",
  "your opinions are like hail — small, hard, and damaging for no reason",
  "you're the reason the garden robots unionized",
  "you make barometers want to quit",
  "you're the climate change of group chats — everyone notices, nobody enjoys",
  "you're a heat index with no heat and no index",
  "your potential is like the horizon: visible, unreachable",
  "you're the cold front nobody invited but everyone expected",
  "you're the meteorological equivalent of a dead pixel",
  "you're a windchill to every conversation's warmth",
  "your sparkle is set to airplane mode",
  "you're the reason rain checks were invented",
  "you're a flood warning for the vibes",
  "you're humidity: present, uncomfortable, impossible to ignore",
  "your aura failed the air quality index",
  "you're a low-pressure system in every sense",
  "your thermostat is set to 'disappointing'",
  "you're the reason the sun wears protective gear",
  "you're a cloudy day with extra steps",
  "your presence crashes more vibes than a firmware update",
  "you're the dew point of despair",
  "you're a UV burn to everyone's eyes",
  "you're the 'partly' in partly cloudy — never fully anything",
  "you're a hailstone: cold, round, and arrives uninvited",
  "you're the reason robots drink oil straight from the can",
  "you're a weather balloon that never made it",
  "your charm diffuses slower than ozone",
  "you're a sandstorm in a porcelain shop",
  "you're the pressure system that gives everyone a headache",
  "you're a raindance with two left feet",
  "your energy signature reads 'abandoned weather station'",
  "you're the forecast nobody screenshotted",
  "you're a drizzle in a world thirsting for thunder",
  "you're the plot twist nobody wanted and nobody needed",
  "you're the carbon footprint of a bad idea",
  "you're a wind turbine that only spins to point away from people",
  "you're the reason my ghost is haunting elsewhere",
  "you're a 404 in a world of 200 OKs",
  "you're the atmospheric drag on society",
  "you're a cold sore on the lip of the horizon",
  "you're the moon's stunt double: same look, zero gravity",
  "you're the void the satellites orbit around",
  "you're a solar flare with the wattage of a nightlight",
  "you're the precipitation of disappointment, at a 90% confidence interval",
  "you're a cloud with heavy storage and no backups",
  "you're the reason the moon hides during the day",
  "you're proof the simulation skipped QA on this one",
  "you're a heat Mirage: promising from far, empty up close",
]
export const CLOSERS = [
  "Stay hydrated though — even disasters need maintenance.",
  "Anyway, the weather's fine. Can't say the same.",
  "I'd say 'no offence', but accuracy was the priority here.",
  "This message was 100% ad-free. The disrespect? Also free.",
  "Current conditions: embarrassing, with scattered excuses.",
  "I ran the numbers twice. Still you.",
  "Forecast confidence: 100%. Your improvement: 0%.",
  "The garden robots saw this and turned off their cameras.",
  "I've notified the moon. It's taking notes.",
  "This roast is open-source. Fork it, you can't fix it.",
  "Anyway, enjoy your day. Or don't. The forecast is indifferent.",
  "I'd give you a jacket recommendation, but nothing covers this.",
  "Even light mode is too bright for this take.",
  "My AI summary: 'oof'.",
  "The ozone layer called. It wants distance.",
  "I've seen clearer skies in a car wash.",
  "Try again during a meteor shower. Maybe cosmic intervention helps.",
  "The wind tried to carry this conversation away. Respect to the wind.",
  "Air quality index: your vibes are a pollutant.",
  "This data is open-source. Unfortunately, so is your behavior.",
  "My privacy policy prevents me from storing this roast. Pity — it was evidence.",
  "Even offline mode can't escape this truth.",
  "I cleaned the orbit so my Death Star can destroy you. You're welcome.",
  "The Death Star is charging. Estimated arrival: your next bad hair day.",
  "I asked the satellites to blur you out. They said 'which one?'",
  "My monthly garden rebuild will forget you. Nothing else will.",
  "Even the on-device assistant refused to summarize that personality.",
  "I'd block your location, but the geolocation API refused the request.",
  "Your vibe could power a city — a ghost town, but a city.",
  "The weather balloon popped itself to avoid this conversation.",
  "Sunscreen won't help with that burn. That one's internal.",
  "My synthesized music hit a wrong note in your honor.",
  "The robots watered the plants extra after reading this. Trauma response.",
  "No sign-in required to hear this. No refund available either.",
  "Cached for offline reading. You'll need it.",
  "The storm took notes. It's improving faster than you.",
  "Some weather apps show ads. I show truth.",
  "My ghost is legally required to say: 'yikes'.",
  "The thermostat dropped 10 degrees reading this. Coincidence? Sure.",
  "I'd roast you further, but even open data has limits.",
]

/** The combinatorial size of the roast space (60 x 73 x 40). */
export const ROAST_TOTAL = OPENINGS.length * MIDDLES.length * CLOSERS.length;

/** Deterministic roast: Blood picks the fragments, JS supplies the words. */
export async function generateRoast(seed, condition) {
    const ex = await engine();
    const r = callNums(ex, 'wx_roast', [seed, condition ? 1 : 0], 2);
    const hooks = condition ? [
        `and the sky over you is literally ${condition} right now, which tracks`,
        `which explains why your forecast says ${condition}`,
        `even the globe rotated away when it saw ${condition} heading your way`,
    ] : [];
    let open = OPENINGS[r.o % OPENINGS.length].trim();
    if (open.endsWith('—') || open.endsWith('-')) open = open.slice(0, -1).trim();
    const mid = r.h === 999 || !hooks.length ? MIDDLES[r.m % MIDDLES.length] : `${MIDDLES[r.m % MIDDLES.length]} ${hooks[r.h % hooks.length]}`;
    return `${open} ${mid}. ${CLOSERS[r.c % CLOSERS.length]}`;
}

/** Subsolar point and moon phase, computed in Blood. */
export async function astro(unixMs) {
    const ex = await engine();
    const a = callNums(ex, 'wx_astro', [unixMs], 0);
    return { subsolar: { lat: a.lat, lon: a.lon }, moon: { phase: a.phase, illum: a.illum, nameIdx: a.name } };
}


/** Deterministic primitives from the engine — synchronous once loaded (the
 *  data path always awaits the engine first, so the garden renderer can use
 *  these directly). Cosmetic jitter and hashing live in Blood too. */
export function randSync(seed, salt) {
    if (!_ex) throw new Error('blood engine not loaded');
    return _ex.wx_rand(BigInt(seed), BigInt(salt));
}

export function hashStrSync(s) {
    if (!_ex) throw new Error('blood engine not loaded');
    const inp = enc.encode(s);
    const p = _ex.blood_alloc(inp.length, 16) >>> 0;
    new Uint8Array(_ex.memory.buffer, p, inp.length).set(inp);
    const h = _ex.wx_hash(p, inp.length);
    _ex.blood_free(p, inp.length);
    return Number(h);
}

/** The robot ops log — one line per day at most, weather facts first.
 *  Event facts (frost/heat/storm) come from the Blood engine's day loop;
 *  the line text is presentation, and the filler uses the Blood PRNG. */
const ROUTINE = [
    'Soil sensor array calibrated', 'Photosynthesis sync complete', 'Drip lines flushed', 'Seed vault integrity 100%',
    'Sunlight budget reallocated', 'Compost compactor emptied', 'North patch weeded', 'Crow detected — deterrence emitted',
    'Beneficial insects released', 'Mulch layer topped up', 'Trellis tension checked', 'Leaf-wipe rotation done',
];

function buildLog(month, day, g, weatherByDate) {
    if (!g || g.day == null) return [];
    const seed = hashStrSync(`${month}|grown`);
    const log = [];
    for (let d = 1; d <= g.day; d++) {
        const w = weatherByDate[`${month}-${String(d).padStart(2, '0')}`];
        if (w && (w.code ?? 0) >= 95) log.push({ day: d, robot: 'R-03', text: 'Thunderstorm — stakes secured', weather: true });
        else if (w && (w.windMax ?? 0) >= 50) log.push({ day: d, robot: 'R-03', text: `Gale ${Math.round(w.windMax)} km/h — windbreak raised`, weather: true });
        else if (w && (w.tMin ?? 10) <= -1) log.push({ day: d, robot: 'R-02', text: `Frost ${Math.round(w.tMin)}°C — row covered`, weather: true });
        else if (w && (w.tMax ?? 18) >= 34) log.push({ day: d, robot: 'R-03', text: `Heat ${Math.round(w.tMax)}°C — shade cloth deployed`, weather: true });
        else if (randSync(seed, d) > 0.55) log.push({ day: d, robot: ROBOTS[d % 3].id, text: ROUTINE[Math.floor(randSync(seed, d + 31) * ROUTINE.length)], weather: false });
    }
    return log.slice(-10).reverse();
}

/** Merge archive + forecast daily rows into a per-date weather map for the garden. */
export function weatherByDate(history = [], daily = []) {
    const out = {};
    history.forEach((d) => { out[d.date] = { tMin: d.minTemp, tMax: d.maxTemp, sunshineSec: d.sunshineSec, precip: d.precip, code: d.code, windMax: d.windMax, source: 'archive' }; });
    daily.forEach((d) => { out[d.date] = { tMin: d.minTemp, tMax: d.maxTemp, sunshineSec: d.sunshineSec ?? out[d.date]?.sunshineSec ?? null, precip: d.precip, code: d.code, windMax: d.windMax, source: 'forecast' }; });
    return out;
}

/** Countdown to the next 1st-of-month garden rebuild (local time). */
export function rebuildCountdown(now = new Date()) {
    const target = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
    let diff = Math.max(0, target - now.getTime());
    const d = Math.floor(diff / 86400000); diff -= d * 86400000;
    const h = Math.floor(diff / 3600000); diff -= h * 3600000;
    const m = Math.floor(diff / 60000); diff -= m * 60000;
    return { d, h, m, s: Math.floor(diff / 1000) };
}

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const ROBOTS = [
    { id: 'R-01', name: 'HOSEBOT', task: 'Irrigation · misting' },
    { id: 'R-02', name: 'TILLOBOT', task: 'Aeration · replanting' },
    { id: 'R-03', name: 'SCAREBOT', task: 'Storm patrol · stakes' },
];

/** Growth stage 0..5 from a cell's growth value (presentation mapping). */
export const stageOf = (g) => (g < 0.04 ? 0 : g < 0.25 ? 1 : g < 0.5 ? 2 : g < 0.85 ? 3 : g < 1.15 ? 4 : 5);


/** WMO code sets (presentation mirrors of blood/src/wmo.blood). */
export const THUNDER = new Set([95, 96, 99]);
export const SNOWY = new Set([71, 73, 75, 77, 85, 86]);
export const WET = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82]);

/* ————— synchronous components: formatting, weather icons, assistant intent —————
 * The engine must be loaded first (app boot awaits engine(); the data layer awaits
 * it before every call). Each helper crosses the boundary once and frees its buffers. */

function callNumText(fn, args, bigints = 0) {
    const ex = mustEngine();
    const cap = 4096;
    const outP = ex.blood_alloc(cap, 16) >>> 0;
    const passed = args.map((v, i) => (i < bigints ? BigInt(v) : v));
    const n = ex[fn](...passed, outP, cap);
    if (n < 0) { ex.blood_free(outP, cap); throw new Error(`blood ${fn} failed (${n})`); }
    const s = dec.decode(new Uint8Array(ex.memory.buffer, outP, n));
    ex.blood_free(outP, cap);
    return s;
}

function callJsonText(fn, text) {
    return callText(mustEngine(), fn, text);
}

export function tempValueBlood(c, fahrenheit) { return mustEngine().wx_temp_value(c, fahrenheit ? 1 : 0); }
export function fmtTempStr(c, fahrenheit) { return callNumText('wx_temp_str', [c, fahrenheit ? 1 : 0]); }
export function fmtTempUStr(c, fahrenheit) { return callNumText('wx_temp_u_str', [c, fahrenheit ? 1 : 0]); }
export function fmtTempRangeStr(lo, hi, fahrenheit) { return callNumText('wx_temp_range_str', [lo, hi, fahrenheit ? 1 : 0]); }
export function windPartsBlood(kmh, unitId) { return JSON.parse(callNumText('wx_wind_parts', [kmh, unitId])); }
export function precipPartsBlood(mm, inch) { return JSON.parse(callNumText('wx_precip_parts', [mm, inch ? 1 : 0])); }
export function pressurePartsBlood(hpa, inhg) { return JSON.parse(callNumText('wx_pressure_parts', [hpa, inhg ? 1 : 0])); }
export function compassBlood(deg) { return callNumText('wx_compass', [deg]); }
export function time12to24Blood(s) { const r = callJsonText('wx_time12to24', String(s ?? '')); return r === '' ? null : r; }
export function clockStrBlood(s, twelve) { return callJsonText(twelve ? 'wx_clock12' : 'wx_clock24', String(s ?? '')); }
export function locWallBlood(offsetSec, ms) { return callNumText('wx_loc_wall', [offsetSec, ms]); }
export function locMinutesBlood(offsetSec, ms) { return Number(mustEngine().wx_loc_minutes(offsetSec, ms)); }
export function dayDiffBlood(iso, today) { return Number(callJsonText('wx_day_diff', JSON.stringify({ a: iso, b: today }))); }
export function windChillBlood(t, windKmh) { return JSON.parse(callNumText('wx_wind_chill', [t, windKmh])); }
export function heatIndexBlood(t, rh) { return JSON.parse(callNumText('wx_heat_index', [t, rh])); }
export function feelsCausesBlood(temp, feels, windKmh, rh) { return JSON.parse(callNumText('wx_feels_causes', [temp, feels, windKmh, rh])); }
export function sunTimesBlood(lat, lon, dateStr, offSec) { return JSON.parse(callJsonText('wx_sun_times', JSON.stringify({ lat, lon, date: dateStr, off: offSec }))); }
export function iconKeyBlood(code, isDay) { return callNumText('wx_icon_key', [Number(code) || 0, isDay ? 1 : 0]); }
export function iconSvgBlood(code, isDay, cls = '') { return callJsonText('wx_icon_svg', JSON.stringify({ c: Number(code) || 0, d: isDay ? 1 : 0, cls: cls || '' })); }
export function weatherDesc(code) { return callNumText('wx_icon_desc', [Number(code) || 0]); }
export function intentBlood(q) { return callJsonText('wx_intent', String(q ?? '')); }
export function geoPlaceBlood(jsonText) { return callJsonText('wx_geo_place', String(jsonText ?? '')); }
export function geoSearchBlood(jsonText) { return callJsonText('wx_geo_search', String(jsonText ?? '[]')); }
export function geoReverseBlood(jsonText) { return callJsonText('wx_geo_reverse', String(jsonText ?? '')); }
export function geoIpBlood(jsonText) { return callJsonText('wx_geo_ip', String(jsonText ?? '')); }
export function shortCountryBlood(name) { return callJsonText('wx_geo_short', String(name ?? '')); }
export function labBlood(q) { return JSON.parse(callJsonText('wx_lab', JSON.stringify(q || {}))); }

/** Synchronous astronomy (subsolar point + moon phase), engine already loaded. */
export function astroSync(unixMs) {
    return callNums(mustEngine(), 'wx_astro', [unixMs], 0);
}
