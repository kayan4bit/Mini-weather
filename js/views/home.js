/**
 * home.js — the dashboard: hero (place, local time, temperature, condition),
 * alerts, and a reorderable widget grid (globe, hourly, daily, insights, air,
 * UV, sun, sources, favorites).
 */
import { $, $$, esc, h, clear, toast } from '../core/dom.js';
import { state, bus } from '../core/store.js';
import { t, getLocale } from '../core/i18n.js';
import { settings } from '../core/settings.js';
import { ui, weatherIcon, weatherDescription } from '../icons.js';
import { fmtTemp, fmtTempU, fmtTempRange, fmtWind, fmtClock, compassLabel, precipParts, pressureParts, locMinutesNow, dayLabel, moonPhase, windParts, tempValue, tempUnit } from '../core/format.js';
import { HourlyChart, RangeBars, sparkline } from '../ui/charts.js';
import { renderWidgets, restoreMenu } from '../ui/widgets.js';
import { statTile, alertBanner, uvGaugeHtml, uvAdvice, aqiHtml, compassHtml, feelsLikeHtml, sourceMatrixHtml, skeleton, providerCredit, advisoryText } from '../ui/components.js';
import { outfitAdvice, activityWindows, rainTiming, dailyBriefing, bestDays, feelsLikeExplanation, labBlood } from '../blood.js';
import * as fav from '../favorites.js';
import { fetchMultiCurrent } from '../data/openmeteo.js';
import { bindClock, loadPlace } from '../app.js';
import { go } from '../core/router.js';

let root, chart = null, unbinds = [], unbindClock = null, favData = { t: 0, byId: {} }, miniGlobe = null, miniLoading = false;

const POPULAR = [
    { name: 'Tokyo', admin1: '', country: 'Japan', latitude: 35.6895, longitude: 139.6917, id: '35.69,139.69' },
    { name: 'London', admin1: '', country: 'United Kingdom', latitude: 51.5085, longitude: -0.1257, id: '51.51,-0.13' },
    { name: 'New York', admin1: '', country: 'United States', latitude: 40.7143, longitude: -74.006, id: '40.71,-74.01' },
    { name: 'Sydney', admin1: 'New South Wales', country: 'Australia', latitude: -33.8679, longitude: 151.2073, id: '-33.87,151.21' },
    { name: 'Cairo', admin1: '', country: 'Egypt', latitude: 30.0626, longitude: 31.2497, id: '30.06,31.25' },
    { name: 'São Paulo', admin1: '', country: 'Brazil', latitude: -23.5475, longitude: -46.6361, id: '-23.55,-46.64' },
    { name: 'Reykjavík', admin1: 'Capital Region', country: 'Iceland', latitude: 64.1355, longitude: -21.8954, id: '64.14,-21.90' },
    { name: 'Mumbai', admin1: 'Maharashtra', country: 'India', latitude: 19.0728, longitude: 72.8826, id: '19.07,72.88' },
];

/* ------------------------------------------------------------------ */
export function show() {
    if (!root) { root = $('#view-home'); subscribe(); }
    render();
}
export function hide() { destroyChart(); }
function subscribe() {
    unbinds.push(bus.on('weather', schedule), bus.on('loading', schedule), bus.on('error', schedule), bus.on('location', schedule), bus.on('officialAlerts', schedule),
        bus.on('advisories', schedule), bus.on('airQuality', schedule), bus.on('sources', schedule), bus.on('favorites', () => { favData.t = 0; schedule(); }), bus.on('locale', schedule), bus.on('pref', schedule), bus.on('stale', schedule));
}
let raf = 0;
function schedule() { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); }

/* ------------------------------------------------------------------ */
function render() {
    const loc = state.location;
    unbindClock?.(); unbindClock = null;
    destroyChart();
    miniGlobe?.destroy?.(); miniGlobe = null;
    if (!loc) { root.innerHTML = welcome(); wireWelcome(); return; }
    if (state.loading && !state.weather) { root.innerHTML = `<div class="grid" aria-busy="true">${skeleton(t('w.hero', 'Current weather'), 220)}${skeleton(t('w.hourly', 'Hourly'))}${skeleton(t('w.daily', '10-day forecast'))}</div>`; return; }
    if (state.error && !state.weather) { root.innerHTML = errorState(); wireError(); return; }
    const w = state.weather;
    if (!w) return;

    const alertsHtml = renderAlerts();
    root.innerHTML = `
      <div class="hero glass" data-hero>
        <div class="hero__top">
          <div class="hero__place">
            <span class="eyebrow">${esc(sourceLabel(loc))} · <span class="mono" data-clock>—</span></span>
            <h1 class="hero__name">${esc(loc.label || loc.name)}${loc.admin1 && loc.label == null ? `<span class="dim">, ${esc(loc.admin1)}</span>` : ''}${loc.country && loc.label == null ? `<span class="dim"> · ${esc(loc.country)}</span>` : ''}</h1>
            <div class="row-flex hero__meta">${providerCredit(w)}${state.stale ? `<span class="chip chip--warn">${esc(t('data.stale', 'Saved data'))}</span>` : ''}<span class="chip">${esc(t('hero.updated', 'Updated {rel}', { rel: relTime(state.fetchedAt) }))}</span>${w.elevation != null ? `<span class="chip">${esc(t('hero.elevation', 'Elev. {m} m', { m: Math.round(w.elevation) }))}</span>` : ''}</div>
          </div>
          <div class="hero__tools">
            <button class="icon-btn ${fav.isFavorite(loc) ? 'is-fav' : ''}" type="button" data-act="fav" aria-pressed="${fav.isFavorite(loc)}" aria-label="${esc(t('fav.toggle', 'Save to favorites'))}" title="${esc(t('fav.toggle', 'Save to favorites'))}">${ui('star')}</button>
            <button class="icon-btn" type="button" data-act="share" aria-label="${esc(t('hero.share', 'Share this weather'))}" title="${esc(t('hero.share', 'Share this weather'))}">${ui('send')}</button>
            <button class="icon-btn" type="button" data-act="speak" aria-label="${esc(t('hero.speak', 'Read the briefing aloud'))}" title="${esc(t('hero.speak', 'Read the briefing aloud'))}">${ui('volume')}</button>
            <button class="icon-btn" type="button" data-act="refresh" aria-label="${esc(t('hero.refresh', 'Refresh'))}" title="${esc(t('hero.refresh', 'Refresh'))}" ${state.loading ? 'disabled' : ''}>${ui('refresh')}</button>
            <button class="icon-btn" type="button" data-act="assistant" aria-label="${esc(t('assistant.ask', 'Ask about this weather'))}" title="${esc(t('assistant.ask', 'Ask about this weather'))}">${ui('chat')}</button>
          </div>
        </div>
        <div class="hero__main">
          <div class="hero__icon">${weatherIcon(w.current.code, w.current.isDay, 'wx-lg')}</div>
          <div class="hero__temp"><span class="num">${Math.round(tempValue(w.current.temp))}</span><span class="unit">${esc(tempUnit())}</span></div>
          <div class="hero__cond">
            <div class="hero__desc">${esc(w.current.description)}</div>
            <div class="hero__range">${ui('arrowUp')}${fmtTemp(w.daily[0].maxTemp)} <span class="sep"></span> ${ui('arrowDown')}${fmtTemp(w.daily[0].minTemp)}</div>
            <div class="hero__feels dim">${esc(t('unit.feels', 'Feels like'))} <b class="num" style="color:var(--ink-2)">${fmtTemp(w.current.feels ?? w.current.temp)}</b></div>
          </div>
          <div class="hero__precip">
            <div class="hero__precip-val num">${w.daily[0].precipProb != null ? w.daily[0].precipProb + '<small>%</small>' : '—'}</div>
            <div class="dim">${esc(t('hero.precipChance', 'precip chance today'))}</div>
            <div class="dim">${esc(rainLine(w))}</div>
          </div>
        </div>
        <div class="hero__tiles">
          ${statTile({ icon: 'wind', label: t('w.wind', 'Wind'), value: fmtWind(w.current.wind), sub: `${esc(t('wind.from', 'from'))} ${esc(compassLabel(w.current.windDir))}${w.current.gusts != null ? ` · <span title="${esc(t('wind.gusts', 'gusts'))}">${ui('wind')} ${fmtWind(w.current.gusts)}</span>` : ''}` })}
          ${statTile({ icon: 'droplet', label: t('w.humidity', 'Humidity'), value: w.current.humidity != null ? `${Math.round(w.current.humidity)}%` : '—', sub: w.current.dewPoint != null ? `${esc(t('w.dewPoint', 'Dew'))} ${fmtTemp(w.current.dewPoint)}` : '' })}
          ${statTile({ icon: 'gauge', label: t('w.pressure', 'Pressure'), value: pressureParts(w.current.pressure ?? 0).value, sub: esc(pressureParts(w.current.pressure ?? 0).unit) + (pressureTrend(w) ? ` · <span class="${pressureTrend(w) > 0 ? '' : ''}">${pressureTrend(w) > 0 ? '▲' : pressureTrend(w) < 0 ? '▼' : '—'} ${esc(fmtTemp(Math.abs(pressureTrend(w))).replace('°', ''))} hPa/3h</span>` : '') })}
          ${statTile({ icon: 'eye', label: t('w.visibility', 'Visibility'), value: w.current.visibility != null ? `${Math.round(w.current.visibility)} km` : '—', sub: w.current.cloud != null ? `${esc(t('w.cloud', 'Cloud'))} ${Math.round(w.current.cloud)}%` : '' })}
          ${statTile({ icon: 'thermo', label: t('unit.feels', 'Feels like'), value: fmtTemp(w.current.feels ?? w.current.temp), sub: esc(feelShort(w.current)) })}
          ${sunTile(w)}
        </div>
      </div>
      ${alertsHtml}
      <div class="home__bar"><div class="row-flex"><span class="eyebrow">${esc(t('home.widgets', 'Dashboard widgets'))}</span></div><div id="restore-slot" class="row-flex"></div><button class="btn btn--sm btn--ghost" type="button" data-act="reset-layout">${ui('refresh')} ${esc(t('widget.reset', 'Reset layout'))}</button></div>
      <div class="grid" id="widget-grid"></div>`;
    wireHero();
    renderGrid();
}

function renderGrid() {
    const grid = $('#widget-grid');
    const w = state.weather, loc = state.location;
    const nowMin = locMinutesNow(w.utcOffsetSeconds || 0);
    const defs = [
        { id: 'globe', title: t('w.globe', '3D Globe'), icon: 'globe', span: 'span-8', more: { href: '#/globe', label: t('globe.open', 'Open') }, render: (body) => renderMiniGlobe(body) },
        { id: 'hourly', title: t('w.hourly', 'Hourly forecast'), icon: 'clock', span: 'span-12', render: (body) => renderHourly(body, w, nowMin) },
        { id: 'daily', title: t('w.daily', '10-day forecast'), icon: 'calendar', span: 'span-7', more: { href: '#/forecast', label: t('daily.all', '16 days & calendar') }, render: (body) => renderDaily(body, w) },
        { id: 'insights', title: t('w.insights', 'Smart briefing'), icon: 'sparkles', span: 'span-5', render: (body) => renderInsights(body, w, nowMin) },
        { id: 'lab', title: t('w.lab', 'Weather lab · Blood'), icon: 'thermo', span: 'span-12', render: (body) => renderLab(body, w) },
        { id: 'air', title: t('w.air', 'Air quality'), icon: 'leaf', span: 'span-4', render: (body) => { body.innerHTML = aqiHtml(state.airQuality); } },
        { id: 'uv', title: t('w.uv', 'UV index'), icon: 'sun', span: 'span-4', render: (body) => { const uv = w.daily[0].uvMax ?? w.current.uv; body.innerHTML = uvGaugeHtml(uv) + uvAdvice(uv); } },
        { id: 'sources', title: t('w.sources', 'Data sources'), icon: 'satellite', span: 'span-7', render: (body) => { body.innerHTML = sourceMatrixHtml(state.sources, state.spread, state.primaryId, state.errors); } },
        { id: 'favorites', title: t('w.favorites', 'Favorites'), icon: 'star', span: 'span-5', more: { href: '#/compare', label: t('compare.title', 'Compare') }, render: (body) => renderFavorites(body) },
    ];
    renderWidgets(grid, defs, { w, nowMin });
    const slot = $('#restore-slot'); if (slot) { clear(slot); const m = restoreMenu(defs); if (m) slot.append(m); }
    $('[data-act="reset-layout"]')?.addEventListener('click', () => { settings.set('widgetOrder', null); settings.set('hiddenWidgets', []); toast(t('widget.resetDone', 'Layout reset')); });
}

/* ---------- widgets ---------- */
let hourlyRange = 24;
function renderHourly(body, w, nowMin) {
    const today = w.current.time.slice(0, 10);
    const startIdx = Math.max(0, w.hourly.findIndex(x => x.time >= w.current.time.slice(0, 13) + ':00'));
    const labelEvery = hourlyRange > 48 ? 12 : hourlyRange > 24 ? 6 : 3;
    body.innerHTML = `<div class="seg" role="group" aria-label="${esc(t('hourly.range', 'Range'))}">${[24, 48, 168].map(n => `<button type="button" data-n="${n}" aria-pressed="${hourlyRange === n}">${n === 168 ? t('hourly.week', '7 days') : n + 'h'}</button>`).join('')}</div>
      <div class="chart" style="height:auto"></div>
      <details class="table-fallback"><summary>${esc(t('chart.tableToggle', 'Show as table'))}</summary>${HourlyChart.table(w.hourly, startIdx, Math.min(48, hourlyRange))}</details>`;
    const mount = $('.chart', body);
    chart = new HourlyChart(mount, w.hourly, { start: startIdx, count: hourlyRange, labelEvery, height: hourlyRange > 48 ? 240 : 210, nowIso: w.current.time });
    $('.seg', body).addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; hourlyRange = +b.dataset.n; renderHourly(body, w, nowMin); });
}
function destroyChart() { chart?.destroy(); chart = null; }

function renderDaily(body, w) {
    const today = w.current.time.slice(0, 10);
    const days = w.daily.filter(d => d.date >= today).slice(0, 10);
    const locale = getLocale();
    body.innerHTML = `<ol class="days">${days.map((d, i) => `<li><button type="button" class="day" data-date="${d.date}" aria-label="${esc(dayLabel(d.date, today, locale))}: ${esc(d.description)}, ${fmtTempRange(d.minTemp, d.maxTemp)}"><span class="day__name">${esc(dayLabel(d.date, today, locale))}</span>${weatherIcon(d.code, true, 'day__icon')}<span class="day__desc dim">${esc(d.description)}</span><span class="day__prob num ${d.precipProb >= 50 ? 'wet' : ''}">${d.precipProb != null && d.precipProb > 0 ? d.precipProb + '%' : ''}</span><span class="day__min num">${fmtTemp(d.minTemp)}</span><span class="day__bar" data-range="${i}"><i></i></span><span class="day__max num">${fmtTemp(d.maxTemp)}</span></button></li>`).join('')}</ol>
      <p class="dim">${esc(t('daily.note', 'Up to 16 days — beyond day 10 forecast skill drops quickly.'))}</p>`;
    RangeBars.attach(body, days);
    body.addEventListener('click', (e) => { const b = e.target.closest('.day'); if (b) go(`forecast?day=${b.dataset.date}`); });
}

function renderInsights(body, w, nowMin) {
    const parts = dailyBriefing(w, state.airQuality, state.advisories, nowMin);
    const o = outfitAdvice({ feels: w.current.feels, wind: w.current.wind, precipProb: w.daily[0].precipProb, code: w.current.code, uv: w.daily[0].uvMax, isDay: w.current.isDay });
    const act = activityWindows(w, nowMin);
    const rain = rainTiming(w, w.current.time);
    const ITEM_ICON = { 'heavy-coat': 'thermo', gloves: 'thermo', beanie: 'thermo', boots: 'snow', jacket: 'shirt', 'light-jacket': 'shirt', 't-shirt': 'shirt', windbreaker: 'wind', umbrella: 'umbrella', 'waterproof-shoes': 'umbrella', sunglasses: 'sun', sunscreen: 'sun', 'long-sleeves': 'shirt', 'long-pants': 'shirt', shorts: 'shirt', 'traction-aids': 'snow' };
    const itemLabel = (k) => t('outfit.' + k, k.replace(/-/g, ' '));
    const brief = (p) => {
        switch (p.key) {
            case 'alert': return `<li class="brief brief--sev">${ui('alert')} ${esc(advisoryTitle(p.kind))}</li>`;
            case 'now': return `<li class="brief">${weatherIcon(p.code, w.current.isDay)} ${esc(t('brief.now', '{temp}° and {cond} right now', { temp: p.temp, cond: w.current.description }))}</li>`;
            case 'range': return `<li class="brief">${ui('thermo')} ${esc(t('brief.range', 'Today runs {min}° to {max}°', { min: p.min, max: p.max }))}</li>`;
            case 'rain': return `<li class="brief">${ui('umbrella')} ${esc(t('brief.rain', 'Rain {start}–{end} ({mm} mm)', { start: fmtClock(p.start.slice(11)), end: fmtClock(p.end.slice(11)), mm: p.mm }))}</li>`;
            case 'dry': return `<li class="brief">${ui('sun')} ${esc(t('brief.dry', 'Mostly dry today ({prob}% precipitation chance)', { prob: p.prob }))}</li>`;
            case 'uv': return `<li class="brief">${ui('sun')} ${esc(t('brief.uv', 'UV peaks at {uv}', { uv: p.uv }))}</li>`;
            case 'aqi': return `<li class="brief">${ui('leaf')} ${esc(t('brief.aqi', 'Air quality is poor (AQI {aqi})', { aqi: p.aqi }))}</li>`;
            case 'window': return `<li class="brief">${ui('run')} ${esc(t('brief.window', 'Best window to go out: {start}–{end}', { start: fmtClock(p.start), end: fmtClock(p.end) }))}</li>`;
            case 'outfit': return `<li class="brief">${ui('shirt')} ${esc(t('brief.outfit', 'Wear: {level}', { level: t('outfit.level.' + p.level, p.level) }))}</li>`;
            default: return '';
        }
    };
    const win = (k) => act[k]?.start ? `<div class="act"><span class="act__k">${esc(t('activity.' + k, k))}</span><b class="num">${fmtClock(act[k].start)}–${fmtClock(act[k].end)}</b><span class="score" style="--s:${act[k].avg}%">${act[k].avg}</span></div>` : `<div class="act act--none"><span class="act__k">${esc(t('activity.' + k, k))}</span><span class="dim">${esc(t('activity.none', 'No good window left today'))}</span></div>`;
    body.innerHTML = `
      <ul class="briefs">${parts.map(brief).join('')}</ul>
      <div class="sub"><div class="eyebrow">${esc(t('outfit.title', 'Outfit'))}</div><div class="row-flex">${o.items.map(i => `<span class="chip" title="${esc(itemLabel(i))}">${ui(ITEM_ICON[i] || 'shirt')} ${esc(itemLabel(i))}</span>`).join('')}</div><p class="dim">${esc(t('outfit.basedOn', 'Based on {temp}, {wind} wind and {prob}% precipitation chance.', { temp: fmtTempU(o.summary.temp), wind: fmtWind(w.current.wind), prob: w.daily[0].precipProb ?? 0 }))}</p></div>
      <div class="sub"><div class="eyebrow">${esc(t('activity.title', 'Best hours outdoors'))}</div>${win('walk')}${win('run')}${win('ride')}${act.tomorrow ? `<p class="dim">${esc(t('activity.tomorrow', 'Tomorrow scores {score}/100 for outdoor plans.', { score: act.tomorrow.score }))}</p>` : ''}</div>
      <div class="row-flex">${(bestDays(w, 2) || []).map(d => `<button class="chip chip--btn" type="button" data-day="${d.date}" title="${esc(t('best.tip', 'Best day: {score}/100', { score: d.score }))}">${ui('star')} ${esc(dayLabel(d.date, w.current.time.slice(0, 10), getLocale()))} · ${d.score}</button>`).join('')}</div>`;
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (b) go(`forecast?day=${b.dataset.day}`); });
}
function advisoryTitle(kind) { return t(`adv.${kind}.title`, kind); }

function renderLab(body, w) {
    const c = w.current, d = w.daily[0] || {};
    let L;
    try {
        L = labBlood({
            t: c.temp ?? 15, rh: c.humidity ?? 50, wind: c.wind ?? 0, pop: d.precipProb ?? 0,
            uv: d.uvMax ?? c.uv ?? 0, cloud: c.cloud ?? 0, vis: c.visibility ?? 10,
            delta: pressureTrend(w), code: c.code ?? 0, is_day: c.isDay ? 1 : 0,
        });
    } catch { body.innerHTML = `<p class="dim">${esc(t('lab.fail', 'The Blood lab engine is not ready.'))}</p>`; return; }
    const rows = [
        [t('lab.comfort', 'Comfort'), `Dew point <b>${L.dew}°</b> · wet bulb ${L.wet}° · humidex <b>${L.humidex}</b> (${esc(L.hband)})`],
        [t('lab.wind', 'Wind'), `${esc(L.bname)} · force <b>${L.bft}</b> · ${esc(L.sector)}`],
        [t('lab.uv', 'UV'), `${esc(L.uvband)} · burn in <b>${L.burn} min</b> · ${esc(L.uvadvice)}`],
        [t('lab.pressure', 'Pressure'), `${esc(L.ptrend)} · ${esc(L.phint)}`],
        [t('lab.water', 'Hydration'), `<b>${L.water} ml</b> per hour`],
        [t('lab.run', 'Running'), `${esc(L.runlabel)} (${L.run}/100)`],
        [t('lab.cycle', 'Cycling'), `${L.cycle}/100`],
        [t('lab.star', 'Stargazing'), `${esc(L.starch)} (${L.star}/100)`],
        [t('lab.laundry', 'Laundry'), `${esc(L.drylabel)} · dry in ~${L.dry} h`],
        [t('lab.sleep', 'Sleep'), esc(L.sleep)],
        [t('lab.pollen', 'Pollen'), `${esc(L.pollenlabel)} (risk ${L.pollen}/5)`],
        [t('lab.paint', 'Painting'), `dry in ~${L.painth} h`],
        [t('lab.fish', 'Fishing'), `${L.fish}/100`],
        [t('lab.mood', 'Mood'), esc(L.mood)],
        [t('lab.humidity', 'Humidity dots'), `<span class="lab-dots">${esc(L.dots)}</span> ${Math.round(c.humidity ?? 0)}%`],
    ];
    body.innerHTML = `<div class="lab-grid">${rows.map(([k, v]) => `<div class="lab-row"><span class="lab-row__k">${esc(k)}</span><span class="lab-row__v">${v}</span></div>`).join('')}</div>`;
}

function renderMiniGlobe(body) {
    body.innerHTML = `<div class="mini-globe" data-mini-globe><div class="mini-globe__hint dim">${esc(t('globe.loading', 'Loading 3D engine…'))}</div><div class="mini-globe__chip chip chip--accent">${ui('layers')} <span>${esc(layerName(settings.get('globeLayer')))}</span></div></div>`;
    const box = $('[data-mini-globe]', body);
    const start = async () => {
        if (miniLoading) return; miniLoading = true;
        try {
            const m = await import('./globe.js');
            if (!box.isConnected) return;
            miniGlobe = m.mountMini(box, { lat: state.location?.latitude, lon: state.location?.longitude });
            $('.mini-globe__hint', box)?.remove();
        } catch (e) { $('.mini-globe__hint', box).textContent = t('globe.fail', '3D engine unavailable on this device.'); }
        miniLoading = false;
    };
    if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 2500 }); else setTimeout(start, 400);
}
function layerName(l) { return t('layer.' + l, l); }

let favBusy = false;
async function renderFavorites(body) {
    const list = fav.getFavorites();
    const cur = state.location;
    const html = (rows) => `<ul class="fav-list">${rows}</ul><div class="row-flex">${cur ? `<button class="btn btn--sm" type="button" data-act="add">${ui('plus')} ${esc(t('fav.addCurrent', 'Add current place'))}</button>` : ''}<a class="btn btn--sm" href="#/compare">${ui('columns')} ${esc(t('compare.title', 'Compare cities'))}</a></div>`;
    if (!list.length) {
        body.innerHTML = html(`<li class="fav-empty">${ui('star')} <span>${esc(t('fav.empty', 'No favorites yet. Star a place to keep it here — stored only in this browser.'))}</span></li>`);
    } else {
        const known = Date.now() - favData.t < 10 * 60000 ? favData.byId : {};
        body.innerHTML = html(list.map(p => row(p, known[p.id])).join(''));
        if (Date.now() - favData.t >= 10 * 60000 && !favBusy) {
            favBusy = true;
            try { const res = await fetchMultiCurrent(list); favData = { t: Date.now(), byId: Object.fromEntries(res.map(r => [`${r.latitude.toFixed(2)},${r.longitude.toFixed(2)}`, r])) }; }
            catch { /* keep placeholders */ }
            favBusy = false;
            if (body.isConnected) { const k = Date.now() - favData.t < 10 * 60000 ? favData.byId : {}; $('.fav-list', body).innerHTML = list.map(p => row(p, k[p.id])).join(''); }
        }
    }
    body.onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return;
        const id = b.dataset.id, p = list.find(x => x.id === id);
        if (b.dataset.act === 'add' && cur) { fav.toggleFavorite({ ...cur, id: `${cur.latitude.toFixed(2)},${cur.longitude.toFixed(2)}` }); toast(t('fav.added', 'Added to favorites')); return; }
        if (b.dataset.act === 'rm' && p) { fav.removeFavorite(p); return; }
        if (b.dataset.act === 'go' && p) { fav.pushRecent(p); loadPlace({ ...p, source: 'favorite' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    };
    function row(p, r) {
        return `<li class="fav"><button class="fav__main" type="button" data-act="go" data-id="${esc(p.id)}">${r ? weatherIcon(r.code, r.isDay) : ui('star')}<span class="fav__name">${esc(p.name)}<span class="dim"> · ${esc(p.country || '')}</span></span><b class="num fav__temp">${r ? fmtTemp(r.temp) : '—'}</b><span class="dim fav__cond">${r ? esc(weatherDescription(r.code)) : ''}</span></button><button class="icon-btn icon-btn--sm" type="button" data-act="rm" data-id="${esc(p.id)}" aria-label="${esc(t('fav.remove', 'Remove {name}', { name: p.name }))}">${ui('close')}</button></li>`;
    }
}

/* ---------- hero helpers ---------- */
function sunTile(w) {
    const d = w.daily[0];
    if (!d?.sunrise || !d.sunset) return d?.polar ? statTile({ icon: 'sun', label: t('sun.polar', d.polar === 'day' ? 'Midnight sun' : 'Polar night'), value: '', sub: '' }) : '';
    const sr = d.sunrise.slice(11), ss = d.sunset.slice(11);
    const moon = moonPhase();
    return `<div class="tile tile--sun">${ui('sunrise')}<div class="tile__body"><div class="tile__value num">${fmtClock(sr)} <span class="dim">·</span> ${fmtClock(ss)}</div><div class="tile__label">${esc(t('sun.riseSet', 'Sunrise · Sunset'))}</div>
      <div class="tile__sub dim">${esc(t('sun.daylight', 'Daylight {h}', { h: fmtDur(d.daylightSec) }))} · ${esc(moon.name)} ${Math.round(moon.illum * 100)}%</div></div></div>`;
}
const toMin = (s) => +s.slice(0, 2) * 60 + +s.slice(3);
const fmtDur = (sec) => sec == null ? '—' : `${Math.floor(sec / 3600)}h ${String(Math.round((sec % 3600) / 60)).padStart(2, '0')}m`;
function rainLine(w) {
    const r = rainTiming(w, w.current.time);
    if (r.start) return t('hero.rainIn', 'Rain {start}–{end} · {mm} mm', { start: fmtClock(r.start.slice(11)), end: fmtClock(r.end.slice(11)), mm: r.mm });
    return t('hero.noRain', 'No rain expected for 48 h');
}
function pressureTrend(w) {
    const i = w.hourly.findIndex(x => x.time >= w.current.time.slice(0, 13) + ':00');
    const a = w.hourly[i]?.pressure, b = w.hourly[Math.min(w.hourly.length - 1, i + 3)]?.pressure;
    return a != null && b != null ? Math.round(b - a) : 0;
}
function feelShort(cur) { const f = feelsLikeExplanation(cur); return f.causes.length ? t(`feel.cause.${f.causes[0].type}`, f.causes[0].type === 'wind' ? 'wind chill' : 'humid heat') : t('feel.match', 'matches actual'); }
function relTime(ts) { if (!ts) return ''; const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? t('time.now', 'now') : t('time.ago', '{n} min ago', { n: m }); }
function sourceLabel(loc) { return { gps: t('loc.gps', 'Your location'), search: t('loc.search', 'Searched place'), favorite: t('loc.favorite', 'Favorite'), last: t('loc.last', 'Last viewed'), example: t('loc.example', 'Example') }[loc.source] || t('loc.place', 'Place'); }

function renderAlerts() {
    if (!settings.get('showAlerts')) return '';
    const items = [...(state.officialAlerts || []).map(a => alertBanner(a, { official: true })), ...(state.advisories || []).slice(0, 3).map(a => alertBanner(a, { official: false }))];
    return items.length ? `<div class="alerts" aria-label="${esc(t('alerts.title', 'Alerts'))}">${items.join('')}</div>` : '';
}

/* ---------- share + read aloud (both on-device; speech uses the browser voice) ---------- */
function shareSummary() {
    const w = state.weather, loc = state.location;
    if (!w || !loc) return '';
    const c = w.current, d = w.daily[0] || {};
    const lines = [
        t('hero.shareText', '{place}: {temp}, {cond}. Feels like {feels}. High {hi}, low {lo}.', {
            place: loc.label || loc.name, temp: fmtTempU(c.temp), cond: c.description, feels: fmtTempU(c.feels ?? c.temp),
            hi: d.maxTemp != null ? fmtTempU(d.maxTemp) : '—', lo: d.minTemp != null ? fmtTempU(d.minTemp) : '—',
        }),
        `${t('w.wind', 'Wind')}: ${fmtWind(c.wind)} · ${t('w.humidity', 'Humidity')}: ${c.humidity != null ? Math.round(c.humidity) + '%' : '—'} · ${rainLine(w)}`,
        ...(state.advisories || []).slice(0, 2).map(a => { const x = advisoryText(a); return `${x.title}: ${x.text}`; }),
        t('hero.shareSource', 'BloodyWeather · forecast {source} · forecast advisory only, not an official warning', { source: w.source }),
    ];
    return lines.join('\n');
}
async function shareWeather() {
    const text = shareSummary();
    if (!text) return;
    try {
        if (navigator.share) { await navigator.share({ title: 'BloodyWeather', text }); return; }
        await navigator.clipboard.writeText(text);
        toast(t('hero.shared', 'Copied — paste it anywhere'));
    } catch (e) {
        if (e && e.name === 'AbortError') return;
        toast(t('hero.shareFail', 'Could not share'));
    }
}
let speaking = false;
function speakBriefing() {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') { toast(t('hero.speakFail', 'This browser cannot read text aloud')); return; }
    if (speaking && speechSynthesis.speaking) { speechSynthesis.cancel(); speaking = false; return; }
    const w = state.weather, loc = state.location;
    if (!w || !loc) return;
    const c = w.current, d = w.daily[0] || {};
    const parts = [
        t('hero.speakText', '{place}. {cond}, {temp}. Feels like {feels}. High {hi}, low {lo}.', {
            place: loc.label || loc.name, temp: fmtTempU(c.temp), cond: c.description, feels: fmtTempU(c.feels ?? c.temp),
            hi: d.maxTemp != null ? fmtTempU(d.maxTemp) : '—', lo: d.minTemp != null ? fmtTempU(d.minTemp) : '—',
        }),
        rainLine(w),
        ...(state.advisories || []).slice(0, 1).map(a => { const x = advisoryText(a); return `${x.title}. ${x.text}`; }),
        t('hero.speakSource', 'Forecast from {source}.', { source: w.source }),
    ];
    const u = new SpeechSynthesisUtterance(parts.join(' '));
    u.lang = getLocale() === 'es' ? 'es-ES' : 'en-GB';
    u.rate = 1.02;
    u.onend = () => { speaking = false; };
    u.onerror = () => { speaking = false; };
    speechSynthesis.cancel(); speaking = true; speechSynthesis.speak(u);
}

function wireHero() {
    $('[data-act="fav"]')?.addEventListener('click', () => { const on = fav.toggleFavorite({ ...state.location, id: `${state.location.latitude.toFixed(2)},${state.location.longitude.toFixed(2)}` }); toast(on ? t('fav.added', 'Added to favorites') : t('fav.removed', 'Removed from favorites')); });
    $('[data-act="share"]')?.addEventListener('click', shareWeather);
    $('[data-act="speak"]')?.addEventListener('click', speakBriefing);
    $('[data-act="refresh"]')?.addEventListener('click', () => loadPlace(state.location, { force: true }));
    $('[data-act="assistant"]')?.addEventListener('click', async () => (await import('../app.js')).openAssistant());
    const clock = $('[data-clock]'); if (clock) unbindClock = bindClock(clock, () => state.weather?.utcOffsetSeconds);
}

/* ---------- states ---------- */
function welcome() {
    return `<div class="welcome glass">
      <div class="welcome__copy">
        <span class="eyebrow">${esc(t('welcome.eyebrow', 'Open data · fetched by your device · no keys'))}</span>
        <h1 class="welcome__title">${esc(t('welcome.title', 'The whole planet’s weather, in one beautiful place.'))}</h1>
        <p class="welcome__text">${esc(t('welcome.text', 'Search any city, or let BloodyWeather use your position once. No account, no cookies, no tracking — your requests go straight to open weather providers.'))}</p>
        <div class="row-flex"><button class="btn btn--primary" type="button" data-act="search">${ui('search')} ${esc(t('welcome.search', 'Search a place'))}</button><button class="btn" type="button" data-act="locate">${ui('locate')} ${esc(t('locate.use', 'Use my location'))}</button><a class="btn" href="#/globe">${ui('globe')} ${esc(t('nav.globe', 'Globe'))}</a></div>
        <div class="row-flex welcome__chips">${POPULAR.map(p => `<button class="chip chip--btn" type="button" data-place="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div>
      </div>
      <div class="welcome__cards">
        <a class="wcard" href="#/globe">${ui('globe')}<b>${esc(t('nav.globe', 'Globe'))}</b><span>${esc(t('welcome.globe', 'Live layers, storms, day & night on a 3D Earth'))}</span></a>
        <a class="wcard" href="#/radar">${ui('radar')}<b>${esc(t('nav.radar', 'Radar'))}</b><span>${esc(t('welcome.radar', 'Real Doppler radar with a timeline'))}</span></a>
        <a class="wcard" href="#/garden">${ui('leaf')}<b>${esc(t('nav.garden', 'Garden'))}</b><span>${esc(t('welcome.garden', 'A garden that grows with this month’s real weather'))}</span></a>
      </div>
    </div>`;
}
function wireWelcome() {
    $('[data-act="search"]')?.addEventListener('click', () => document.querySelector('#search-input')?.focus());
    $('[data-act="locate"]')?.addEventListener('click', () => document.querySelector('#btn-locate')?.click());
    root.onclick = (e) => { const b = e.target.closest('[data-place]'); if (b) { const p = POPULAR.find(x => x.id === b.dataset.place); if (p) { fav.pushRecent(p); loadPlace({ ...p, source: 'search' }); } } };
}
function errorState() {
    return `<div class="status" role="alert">${ui('cloudOff')}<div class="status__title">${esc(t('load.down', 'Weather services are unreachable'))}</div><p class="status__text">${esc(t('load.downText', 'Open-Meteo, MET Norway and the fallbacks did not answer. Check your connection — or this may be a temporary outage.'))}</p><div class="row-flex"><button class="btn btn--primary" type="button" data-act="retry">${ui('refresh')} ${esc(t('load.retry', 'Try again'))}</button><button class="btn" type="button" data-act="settings">${ui('settings')} ${esc(t('settings.title', 'Settings'))}</button></div>${(state.errors || []).length ? `<p class="dim mono">${esc(state.errors.join(' · '))}</p>` : ''}</div>`;
}
async function wireError() {
    $('[data-act="retry"]')?.addEventListener('click', () => loadPlace(state.location, { force: true }));
    $('[data-act="settings"]')?.addEventListener('click', async () => (await import('../app.js')).openSettings('sources'));
}
