/**
 * assistant.js (UI) — slide-in weather assistant.
 * Default engine: ON-DEVICE RULES over the loaded forecast (offline, private).
 * If the user configured their own OpenAI-compatible endpoint in Settings, the
 * question plus a compact weather context is sent THERE and the answer is
 * labelled "remote model". Nothing is ever sent to BloodyWeather — there is no
 * BloodyWeather server.
 */
import { $, $$, esc, h, clear, toast, trapFocus } from '../core/dom.js';
import { state, bus } from '../core/store.js';
import { t } from '../core/i18n.js';
import { settings } from '../core/settings.js';
import { ui, weatherIcon, weatherDescription } from '../icons.js';
import { answerRules, answerRemote, QUICK_ACTIONS } from '../core/assistant.js';
import * as fav from '../favorites.js';
import { sfx } from '../audio/sfx.js';
import { getLocale } from '../core/i18n.js';
import { dateLabel, fmtTemp, fmtTempRange, fmtWind, fmtClock } from '../core/format.js';
import { advisoryText } from './components.js';

let panel = null, backdrop = null, log = null, input = null, untrap = null, compareCache = { t: 0, rows: [] };

export function isOpen() { return !!panel?.classList.contains('is-open'); }
export function toggle(force) { (force ?? !isOpen()) ? open() : close(); }
export function open() {
    if (!panel) mount();
    backdrop.classList.add('is-open'); panel.classList.add('is-open');
    input?.focus({ preventScroll: true });
    untrap?.(); untrap = trapFocus(panel);
    if (!log.children.length) greet();
}
export function close() {
    if (!panel) return;
    panel.classList.remove('is-open'); backdrop.classList.remove('is-open');
    untrap?.(); untrap = null;
    $('#btn-assistant')?.focus({ preventScroll: true });
}

function mount() {
    backdrop = h('div', { class: 'assist-backdrop', id: 'assist-backdrop' }); backdrop.addEventListener('click', close);
    panel = h('aside', { class: 'assist', id: 'assistant', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('assistant.title', 'Weather assistant') });
    panel.innerHTML = `
      <div class="assist__head">${ui('chat')}<span class="assist__title">${esc(t('assistant.title', 'Weather assistant'))}</span><span class="assist__engine" data-engine></span><button class="icon-btn icon-btn--sm" type="button" data-act="close" aria-label="${esc(t('assistant.close', 'Close assistant'))}">${ui('close')}</button></div>
      <div class="assist__log" data-log aria-live="polite"></div>
      <div class="assist__quick" data-quick></div>
      <form class="assist__form" data-form><input class="input" type="text" placeholder="${esc(t('assistant.placeholder', 'Ask about the weather…'))}" aria-label="${esc(t('assistant.placeholder', 'Ask about the weather…'))}" autocomplete="off" maxlength="300"><button class="btn btn--primary" type="submit" aria-label="${esc(t('assistant.send', 'Send'))}">${ui('send')}</button></form>
      <p class="assist__hint" data-hint></p>`;
    document.body.append(backdrop, panel);
    log = $('[data-log]', panel); input = $('input', panel);
    panel.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.act === 'close') close(); if (b.dataset.q) ask(b.dataset.q); });
    $('[data-form]', panel).addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.trim(); if (!q) return; input.value = ''; ask(q); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) close(); });
    paintEngine(); settings.onChange('*', paintEngine);
    bus.on('weather', () => { if (isOpen()) paintEngine(); });
}
function paintEngine() {
    if (!panel) return;
    const remote = !!settings.get('aiEndpoint');
    const eng = $('[data-engine]', panel); eng.textContent = remote ? t('assistant.remote', 'Remote model') : t('assistant.rules', 'On-device rules');
    eng.classList.toggle('assist__engine--remote', remote);
    $('[data-hint]', panel).textContent = remote
        ? t('assistant.remoteHint', 'Questions and a summary of the current forecast are sent to your own endpoint ({host}). Nothing goes to anyone else.', { host: hostOf(settings.get('aiEndpoint')) })
        : t('assistant.rulesHint', 'Answers are generated on this device from the loaded forecast. It is a rule engine, not a chatbot — every number is real. Works offline.');
}
const hostOf = (u) => { try { return new URL(u).host; } catch { return u; } };

function context() {
    const favs = fav.getFavorites();
    let compare = [];
    if (favs.length && state.weather) {
        if (Date.now() - compareCache.t > 10 * 60000) {
            compareCache = { t: Date.now(), rows: [] };
            import('../data/openmeteo.js').then(m => m.fetchMultiCurrent(favs)).then(res => { compareCache.rows = favs.map((p, i) => ({ name: p.name, temp: res[i]?.temp, code: res[i]?.code, wind: res[i]?.wind })); }).catch(() => {});
        }
        compare = compareCache.rows;
    }
    return { place: state.location?.label || state.location?.name, bundle: state.weather, air: state.airQuality, alerts: state.officialAlerts, advisories: state.advisories, garden: state.garden, compare, nowMin: 0, radarFrames: state.radar?.frames?.length };
}

export async function ask(q) {
    if (!log) return;
    if (!isOpen()) open();
    addMsg('user', esc(q));
    const thinking = addMsg('bot', `<span class="thinking"><i></i><i></i><i></i></span>`);
    sfx.play('send');
    const ctx = context();
    const remote = !!settings.get('aiEndpoint');
    let res;
    try {
        if (remote) { try { res = await answerRemote(q, ctx, settings.all()); } catch (e) { addMsg('bot', `<p>${esc(t('assistant.remoteFail', 'Your endpoint did not answer ({err}). Here is the on-device answer instead:', { err: e.message }))}</p>`); res = answerRules(q, ctx); } }
        else res = answerRules(q, ctx);
    } catch (e) { console.error(e); res = { blocks: [{ type: 'text', key: 'no-data', vars: {} }], engine: 'rules' }; }
    thinking.remove();
    const html = res.blocks.map(b => renderBlock(b)).join('');
    addMsg('bot', html + `<span class="src">${res.engine === 'remote' ? esc(t('assistant.remoteTag', 'remote model · verify important decisions')) : esc(t('assistant.rulesTag', 'on-device rules · {source}', { source: state.weather?.source || 'no data' }))}</span>`);
    $('[data-quick]', panel).innerHTML = quickChips();
    sfx.play('receive');
    log.scrollTop = log.scrollHeight;
}
function quickChips() { return QUICK_ACTIONS.map(q => `<button class="chip chip--btn" type="button" data-q="${esc(t('assistant.q.' + q, q[0].toUpperCase() + q.slice(1)))}">${esc(t('assistant.q.' + q, q[0].toUpperCase() + q.slice(1)))}</button>`).join(''); }
function greet() {
    $('[data-quick]', panel).innerHTML = quickChips();
    addMsg('bot', `<p>${esc(t('assistant.greet', 'Hi! I can read the forecast that is already loaded on this page. Ask me about now, tomorrow, rain, what to wear, alerts, UV or wind.'))}</p>`);
}
function addMsg(kind, html) {
    const m = h('div', { class: `msg msg--${kind}` }); m.innerHTML = html; log.append(m); log.scrollTop = log.scrollHeight; return m;
}

function renderBlock(b) {
    const v = b.vars || {};
    switch (b.type) {
        case 'text': return `<p>${esc(TEXT(b.key, v))}</p>`;
        case 'stat': return `<div class="stat">${b.items.map(i => `<div><span>${esc(i.key)}</span><b class="num">${i.value}</b></div>`).join('')}</div>`;
        case 'outfit': return `<p>${esc(t('ast.outfit', 'It feels like {temp}° right now. I would go with: {level}.', { temp: b.feels, level: t('outfit.level.' + b.level, b.level) }))}</p><div class="outfit">${b.items.map(i => `<span class="chip">${esc(t('outfit.' + i, i.replace(/-/g, ' ')))}</span>`).join('')}</div>`;
        case 'alerts': {
            if (!b.official.length && !b.derived.length) return `<p>${esc(t('ast.noAlerts', 'No alerts for this location right now — no official warnings and nothing worrying in the forecast.'))}</p>`;
            return `<p>${esc(t('ast.alertsIntro', 'Here is what I can see. Official warnings only exist for the US (NWS); everything else is derived from the forecast.'))}</p><div class="alerts-list">${b.official.map(a => `<div class="sev"><b>${esc(a.event)}</b> · ${esc(a.severity)}${a.expires ? ` · ${esc(t('alerts.until', 'until {time}', { time: fmtClock(a.expires.slice(11, 16)) }))}` : ''}<br><span class="dim">${esc(t('alerts.official', 'Official'))}</span></div>`).join('')}${b.derived.map(a => { const tx = advisoryText(a); return `<div class="${a.severity === 'severe' ? 'sev' : 'warn'}"><b>${esc(tx.title)}</b><br><span class="dim">${esc(tx.text)}</span></div>`; }).join('')}</div>`;
        }
        case 'days': return `<div class="days">${b.days.map(d => `<div><span>${esc(dateLabel(d.date, getLocale()))}</span>${weatherIcon(d.code ?? 0, true, 'wx-sm')}<span>${d.score != null ? esc(t('ast.score', '{s}/100 outdoors', { s: d.score })) : esc(weatherDescription(d.code ?? 0))}</span><b class="num">${fmtTempRange(d.min, d.max)}</b></div>`).join('')}</div>`;
        case 'feel': return `<p>${esc(t('ast.feel', 'It is {temp}° but feels like {feels}° ({diff}).', { temp: b.temp, feels: b.feels, diff: b.diff > 0 ? '+' + b.diff : b.diff }))}</p><div class="feels-causes">${b.causes.map(c => `<span class="chip">${esc(c.type === 'wind' ? t('feel.wind', 'Wind strips {d}° of warmth', { d: c.delta }) : t('feel.humid', 'Humidity adds {d}° of heat', { d: c.delta }))}</span>`).join('')}</div>`;
        case 'compare': return b.rows.length ? `<table class="compare-t"><thead><tr><th></th><th>Now</th><th>Wind</th></tr></thead><tbody>${b.rows.map(r => `<tr><td>${esc(r.name)}</td><td>${weatherIcon(r.code ?? 0, true, 'wx-sm')} <b class="num">${r.temp != null ? fmtTemp(r.temp) : '—'}</b></td><td class="num">${r.wind != null ? fmtWind(r.wind) : '—'}</td></tr>`).join('')}</tbody></table>` : `<p>${esc(t('ast.noCompare', 'Star a few places as favorites and I can compare them.'))}</p>`;
        case 'markdown': return `<div class="md">${esc(b.text)}</div>`;
        default: return '';
    }
}
const TEXT = (key, v) => {
    const map = {
        greet: ['Hello! What would you like to know about the weather?', { place: v.place }],
        help: ['Try: “will it rain today?”, “what to wear tomorrow”, “any alerts?”, “UV?”, “how windy is it?”, “compare my favorites”.', {}],
        now: ['Right now it is {temp}° and {desc}, feeling like {feels}°. Wind {wind}, humidity {humidity}%.', { ...v, desc: v.code != null ? weatherDescription(v.code).toLowerCase() : '' }],
        tomorrow: ['Tomorrow: {desc}, {min}° to {max}°, with a {prob}% chance of precipitation and wind up to {wind} km/h.', { ...v, desc: v.code != null ? weatherDescription(v.code).toLowerCase() : '' }],
        'rain-yes': ['Yes — rain is likely {start} to {end}, about {mm} mm in total.', v],
        'rain-no': ['No rain expected for the next 48 hours. Today’s precipitation chance is {prob}%.', v],
        uv: ['UV index {uv} ({band}). ' + (v.burn ? 'Fair skin burns in about {burn} minutes.' : 'Low risk today.'), v],
        wind: ['Wind {wind} km/h with gusts around {gust} km/h. The strongest gusts in the next 12 hours reach {maxGust} km/h.', { ...v, gust: v.gust ?? v.wind }],
        aqi: ['Air quality index is {aqi} (US AQI). PM2.5 {pm25}, PM10 {pm10}, ozone {o3} µg/m³.', v],
        'aqi-none': ['Air quality data is not available for this location.', {}],
        sun: ['Sunrise {sunrise}, sunset {sunset}. About {hours} hours of daylight.', v],
        radar: ['The radar view shows {frames} frames of real Doppler composites from RainViewer (past 2 hours plus a short nowcast).', v],
        garden: ['The Weather Garden is {pct}% grown this month — {plants} plants have sprouted by day {days}.', v],
        'garden-none': ['Open the Garden view after picking a place and I can tell you how it is growing.', {}],
        'no-data': ['No weather data is loaded yet — search for a place first.', {}],
    };
    const m = map[key]; if (!m) return key;
    return t('ast.' + key, m[0], m[1]);
};
