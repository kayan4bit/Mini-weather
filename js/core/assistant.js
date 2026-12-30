/**
 * assistant.js — the weather assistant.
 *
 * Default: an ON-DEVICE rule engine. It only knows the forecast bundle that is
 * already loaded, so every number it quotes is real, nothing leaves the device
 * and it works offline. It is not an LLM and never pretends to be one.
 *
 * Optional: the user can point it at their own OpenAI-compatible endpoint
 * (settings → assistant). Then a compact context summary + the question are
 * sent THERE — clearly disclosed in the UI before anything is transmitted.
 */
import { feelsLikeExplanation, outfitAdvice, rainTiming, hourScore, bestDays, THUNDER, SNOWY, WET } from '../blood.js';
import { uvBand } from '../blood.js';

export const QUICK_ACTIONS = ['now', 'tomorrow', 'rain', 'outfit', 'week', 'alerts', 'uv', 'wind'];

// Ordered: the first match wins ("will it rain tomorrow?" → rain, not tomorrow).
const INTENT_WORDS = [
    ['rain', /\b(rain(y|ing|s|fall|drops?)?|precip(itation|s)?|drizzle\w*|showers?|wet|umbrella|snow(y|ing|s|flakes?)?)\b/i],
    ['outfit', /\b(outfit|wear(ing)?|cloth(es|ing)|dress(ed|ing)?|jacket|coat)\b/i],
    ['alerts', /\b(alerts?|warnings?|advisory|advisories|storms?|severe|tornado|hurricane\w*|flood\w*)\b/i],
    ['uv', /\b(uv|sunburn\w*|sun ?screen|sunscreen|sun protection|burn(s|ing)?|uv-index)\b/i],
    ['wind', /\b(wind\w*|gust\w*|breez\w*)\b/i],
    ['aqi', /\b(air|aqi|pollution|pm ?2\.?5|pm ?10|quality|smog|pollen)\b/i],
    ['sun', /\b(sunrise|sunset|sun|daylight|golden hour|dusk|dawn)\b/i],
    ['feel', /\b(feel(s|ing)?|chill\w*|humid\w*|heat index)\b/i],
    ['compare', /\b(compare|versus|vs\.?|difference between|warmer|colder than)\b/i],
    ['radar', /\b(radar|doppler|satellite|reflectivity)\b/i],
    ['garden', /\b(garden\w*|plant\w*|grow\w*|growth|roast\w*)\b/i],
    ['tomorrow', /\b(tomorrow|tmr)\b/i],
    ['week', /\b(week(end|ly)?|10[- ]day|ten[- ]day|forecast|upcoming|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i],
    ['best', /\b(best|outdoor\w*|run|walk\w*|cycling|cycle|ride|hik\w*|picnic|beach|bbq)\b/i],
    ['now', /\b(now|today|current|right now|outside|temperature|temp|weather)\b/i],
];

export function detectIntent(q) {
    const s = String(q || '').toLowerCase();
    if (/^(hi|hello|hey|yo)\b/.test(s)) return 'greet';
    if (/\b(help|what can you|how do)\b/.test(s)) return 'help';
    for (const [intent, re] of INTENT_WORDS) if (re.test(s)) return intent;
    return 'now';
}

const r = (v) => (v == null ? null : Math.round(v));
const hhmm = (iso) => (iso ? iso.slice(11, 16) : null);

/** Compose a structured answer from real data. ctx: { place, bundle, air, alerts, advisories, garden, nowMin, compare } */
export function answerRules(query, ctx) {
    const intent = detectIntent(query);
    const b = ctx.bundle;
    const blocks = [];
    const text = (key, vars) => blocks.push({ type: 'text', key, vars });
    const stat = (items) => blocks.push({ type: 'stat', items: items.filter(i => i.value != null) });
    const follow = (...f) => blocks.push({ type: 'followups', items: f });
    if (!b) { text('no-data', {}); return { intent, blocks, engine: 'rules' }; }

    const cur = b.current, today = b.daily[0], tmr = b.daily[1];
    switch (intent) {
        case 'greet': text('greet', { place: ctx.place }); follow('now', 'tomorrow', 'outfit'); break;
        case 'help': text('help', {}); follow('now', 'rain', 'outfit', 'alerts'); break;
        case 'now':
            text('now', { temp: r(cur.temp), feels: r(cur.feels), code: cur.code, wind: r(cur.wind), humidity: cur.humidity });
            stat([{ key: 'High / Low', value: `${r(today.maxTemp)}° / ${r(today.minTemp)}°` }, { key: 'Precip chance', value: today.precipProb != null ? `${today.precipProb}%` : null }, { key: 'Gusts', value: cur.gusts != null ? `${r(cur.gusts)}` : null }, { key: 'UV', value: cur.uv != null ? r(cur.uv) : null }]);
            follow('rain', 'outfit', 'tomorrow'); break;
        case 'tomorrow':
            text('tomorrow', { max: r(tmr.maxTemp), min: r(tmr.minTemp), code: tmr.code, prob: tmr.precipProb, precip: tmr.precip, wind: tmr.windMax });
            stat([{ key: 'Precip', value: tmr.precip ? `${tmr.precip} mm` : null }, { key: 'UV max', value: tmr.uvMax }, { key: 'Wind max', value: tmr.windMax }]);
            follow('outfit', 'week'); break;
        case 'rain': {
            const t = rainTiming(b, cur.time);
            text(t.start ? 'rain-yes' : 'rain-no', { start: t.start, end: t.end, mm: t.mm, prob: today.precipProb });
            follow('now', 'tomorrow'); break;
        }
        case 'outfit': {
            const o = outfitAdvice({ feels: cur.feels, wind: cur.wind, precipProb: today.precipProb, code: cur.code, uv: today.uvMax, isDay: cur.isDay });
            blocks.push({ type: 'outfit', level: o.level, items: o.items, feels: r(cur.feels), temp: r(cur.temp) });
            follow('now', 'rain'); break;
        }
        case 'alerts': {
            const off = (ctx.alerts || []).slice(0, 3), adv = (ctx.advisories || []).slice(0, 3);
            blocks.push({ type: 'alerts', official: off.map(a => ({ severity: a.severity, event: a.event, expires: a.expires, official: true })), derived: adv.map(a => ({ severity: a.severity, kind: a.kind, values: a.values, official: false })) });
            follow('now', 'wind'); break;
        }
        case 'uv': {
            const uv = today.uvMax ?? cur.uv, band = uvBand(uv);
            text('uv', { uv: uv == null ? null : r(uv), band: band?.band, burn: band?.burnMin });
            follow('outfit', 'now'); break;
        }
        case 'wind': {
            const ahead = b.hourly.filter(h => h.time >= cur.time).slice(0, 12);
            const maxG = Math.max(cur.gusts ?? 0, ...ahead.map(h => h.gusts ?? 0));
            text('wind', { wind: r(cur.wind), gust: cur.gusts != null ? r(cur.gusts) : null, maxGust: r(maxG) });
            stat([{ key: 'Gusts next 12 h', value: `${r(maxG)}` }, { key: 'Tomorrow max', value: tmr.windMax ? `${r(tmr.windMax)}` : null }]);
            follow('alerts', 'now'); break;
        }
        case 'aqi':
            if (!ctx.air) text('aqi-none', {}); else { text('aqi', { aqi: r(ctx.air.aqiUS), pm25: ctx.air.pm25, pm10: ctx.air.pm10, o3: ctx.air.o3 }); stat([{ key: 'PM2.5', value: ctx.air.pm25 }, { key: 'PM10', value: ctx.air.pm10 }, { key: 'Ozone', value: ctx.air.o3 }, { key: 'NO₂', value: ctx.air.no2 }].map(i => ({ ...i, value: i.value == null ? null : i.value }))); }
            follow('uv', 'now'); break;
        case 'sun':
            text('sun', { sunrise: hhmm(today.sunrise), sunset: hhmm(today.sunset), hours: today.daylightSec ? r(today.daylightSec / 3600) : null });
            follow('uv', 'now'); break;
        case 'feel': {
            const f = feelsLikeExplanation(cur);
            blocks.push({ type: 'feel', ...f });
            follow('outfit', 'now'); break;
        }
        case 'compare':
            blocks.push({ type: 'compare', rows: (ctx.compare || []).map(c => ({ name: c.name, temp: r(c.temp), code: c.code, wind: c.wind ? r(c.wind) : null, max: c.max != null ? r(c.max) : null })) });
            follow('now', 'tomorrow'); break;
        case 'radar': text('radar', { frames: ctx.radarFrames ?? null }); follow('rain', 'now'); break;
        case 'garden':
            if (ctx.garden) text('garden', { pct: ctx.garden.growthPct, plants: ctx.garden.alive, days: ctx.garden.dayOfMonth });
            else text('garden-none', {});
            follow('now', 'rain'); break;
        case 'best':
            blocks.push({ type: 'days', days: bestDays(b, 3).map(d => ({ date: d.date, score: d.score, max: r(d.maxTemp), code: d.code })) });
            follow('tomorrow', 'week'); break;
        case 'week':
            blocks.push({ type: 'days', days: b.daily.filter(d => d.date >= cur.time.slice(0, 10)).slice(0, 7).map(d => ({ date: d.date, max: r(d.maxTemp), min: r(d.minTemp), code: d.code, prob: d.precipProb })) });
            follow('best', 'outfit'); break;
        default: text('now', { temp: r(cur.temp), code: cur.code });
    }
    return { intent, blocks, engine: 'rules' };
}

/** Compact plain-text context for an optional remote model. */
export function buildContextSummary(ctx) {
    const b = ctx.bundle; if (!b) return 'No weather data loaded.';
    const cur = b.current;
    const lines = [
        `Location: ${ctx.place}. Source: ${b.source}${b.limited ? ' (limited fallback)' : ''}. Local time: ${cur.time}.`,
        `Now: ${r(cur.temp)}°C, feels ${r(cur.feels)}°C, ${cur.description}, wind ${r(cur.wind)} km/h${cur.windDir != null ? ` from ${cur.windDir}°` : ''}, gusts ${cur.gusts != null ? r(cur.gusts) : 'n/a'} km/h, humidity ${cur.humidity}%, cloud ${cur.cloud}%, pressure ${cur.pressure} hPa, UV ${cur.uv ?? 'n/a'}, visibility ${cur.visibility ?? 'n/a'} km.`,
        `Next 24h: ${b.hourly.filter(h => h.time > cur.time).slice(0, 24).map(h => `${h.time.slice(11, 16)} ${r(h.temp)}° ${h.code} ${(h.precipProb ?? 0)}%`).join('; ')}.`,
        `Daily: ${b.daily.filter(d => d.date >= cur.time.slice(0, 10)).slice(0, 7).map(d => `${d.date} ${r(d.minTemp)}-${r(d.maxTemp)}° code ${d.code} ${d.precipProb ?? 'n/a'}% ${d.precip}mm`).join('; ')}.`,
    ];
    if (ctx.air) lines.push(`Air quality: US AQI ${r(ctx.air.aqiUS)}, PM2.5 ${ctx.air.pm25}, PM10 ${ctx.air.pm10} µg/m³.`);
    if (ctx.alerts?.length) lines.push(`Official alerts: ${ctx.alerts.slice(0, 3).map(a => `${a.event} (${a.severity})`).join(', ')}.`);
    if (ctx.advisories?.length) lines.push(`Forecast-derived advisories: ${ctx.advisories.slice(0, 3).map(a => a.kind).join(', ')}.`);
    return lines.join('\n');
}

export const REMOTE_SYSTEM = 'You are BloodyWeather\'s weather assistant. Answer briefly using ONLY the supplied weather context. Quote real numbers, say when data is missing or comes from a limited fallback, and remind users that official warnings come from national weather services. Never invent data.';

/** Send to a user-provided OpenAI-compatible endpoint. `doFetch` is injectable for tests. */
export async function answerRemote(query, ctx, cfg, doFetch = fetch) {
    const base = String(cfg.aiEndpoint || '').trim().replace(/\/+$/, '');
    if (!/^https:\/\//i.test(base)) throw new Error('Endpoint must be an https URL');
    const res = await doFetch(base, {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(25000),
        headers: { 'Content-Type': 'application/json', ...(cfg.aiKey ? { Authorization: `Bearer ${cfg.aiKey}` } : {}) },
        body: JSON.stringify({ model: cfg.aiModel || 'default', temperature: 0.3, messages: [{ role: 'system', content: REMOTE_SYSTEM }, { role: 'user', content: `${buildContextSummary(ctx)}\n\nQuestion: ${query}` }] }),
    });
    if (!res.ok) throw new Error(`Endpoint returned HTTP ${res.status}`);
    const data = await res.json();
    const out = data?.choices?.[0]?.message?.content ?? data?.content ?? data?.reply;
    if (!out || typeof out !== 'string') throw new Error('Unexpected endpoint response');
    return { intent: 'remote', engine: 'remote', blocks: [{ type: 'markdown', text: out.slice(0, 2000) }] };
}

export { THUNDER, SNOWY, WET, hourScore };
