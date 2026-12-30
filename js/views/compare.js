/**
 * compare.js — side-by-side city comparison. Uses ONE multi-point request
 * for current conditions and one for 7-day ranges, so comparing 8 cities
 * costs two API calls. Places come from favorites + the current location.
 */
import { $, $$, esc, toast } from '../core/dom.js';
import { state, bus } from '../core/store.js';
import { t, getLocale } from '../core/i18n.js';
import { ui, weatherIcon, weatherDescription } from '../icons.js';
import { fmtTemp, fmtTempRange, fmtWind, dayLabel } from '../core/format.js';
import * as fav from '../favorites.js';
import { searchPlaces } from '../data/geocoding.js';
import { fetchMultiForecast } from '../data/openmeteo.js';
import { loadPlace } from '../app.js';

let root, extra = [], unbinds = [], results = null, resultsAt = 0, busy = false, travel = [];

export function show() { if (!root) mount(); render(); load(); }
export function hide() {}

function mount() {
    root = $('#view-compare');
    unbinds.push(bus.on('favorites', () => { results = null; render(); load(); }), bus.on('location', () => { results = null; render(); load(); }), bus.on('locale', render), bus.on('pref', render));
    root.addEventListener('click', onClick); root.addEventListener('input', onInput); root.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('.search__list', root).hidden = true; });
}

function places() {
    const cur = state.location ? [{ ...state.location, id: 'cur', name: state.location.label || state.location.name, current: true }] : [];
    return [...cur, ...fav.getFavorites(), ...extra].slice(0, 8);
}

function render() {
    if (!root) return;
    const list = places();
    root.innerHTML = `
      <div class="view__head"><div><h2 class="view__title">${esc(t('compare.title', 'Compare cities'))}</h2><p class="view__sub">${esc(t('compare.sub', 'Current conditions and the next 7 days, side by side. Add places here or star them as favorites — up to 8.'))}</p></div>
        <div class="view__tools"><div class="search" style="min-width:260px"><div class="search__box">${ui('search')}<input class="search__input" type="search" placeholder="${esc(t('compare.add', 'Add a city…'))}" aria-label="${esc(t('compare.add', 'Add a city…'))}" autocomplete="off"><div class="search__list" role="listbox" hidden></div></div></div></div></div>
      ${results ? `<div class="row-flex" style="margin-bottom:12px"><span class="chip">${esc(t('compare.updated', 'Updated {rel}', { rel: rel() }))}</span>${results.spread != null ? `<span class="chip chip--accent">${esc(t('compare.spread', 'Temperature spread {s}°', { s: results.spread.toFixed(1) }))}</span>` : ''}<span class="chip">${esc(t('compare.request', '2 requests for {n} cities', { n: list.length }))}</span></div>` : ''}
      <div class="cmp" aria-live="polite">${results ? list.map(p => card(p, results)).join('') : list.map(() => `<div class="cmp-card glass"><span class="skeleton" style="width:60%"></span><span class="skeleton" style="height:48px"></span><span class="skeleton" style="height:120px"></span></div>`).join('')}</div>
      <section class="widget glass" style="margin-top:16px">${travelSection()}</section>`;
}
function rel() { const m = Math.round((Date.now() - resultsAt) / 60000); return m < 1 ? t('time.now', 'now') : t('time.ago', '{n} min ago', { n: m }); }

function card(p, r) {
    const c = r.current.get(p.id), d = r.daily.get(p.id);
    const isBest = r.bestId === p.id;
    const lo = r.lo, hi = r.hi, span = Math.max(1, hi - lo);
    return `<article class="cmp-card glass ${isBest ? 'is-best' : ''}" aria-label="${esc(p.name)}">
      <div class="cmp-card__head"><div><div class="eyebrow">${p.current ? esc(t('compare.current', 'Current location')) : esc(p.country || '')}</div><div class="cmp-card__name">${esc(p.name)}</div></div>${isBest ? `<span class="chip chip--ok">${esc(t('compare.best', 'Most comfortable'))}</span>` : ''}</div>
      ${c ? `${weatherIcon(c.code, c.isDay, 'wx-lg')}<div class="num" style="font-family:var(--font-display);font-size:2.25rem;font-weight:600">${fmtTemp(c.temp)}</div><div class="muted">${esc(weatherDescription(c.code))}</div>` : `<div class="status">${ui('cloudOff')}<p class="status__text">${esc(t('compare.fail', 'No data'))}</p></div>`}
      <div class="cmp-rows">
        <div class="cmp-row"><span>${esc(t('unit.feels', 'Feels like'))}</span><b class="num">${c?.feels != null ? fmtTemp(c.feels) : '—'}</b></div>
        <div class="cmp-row"><span>${esc(t('w.wind', 'Wind'))}</span><b class="num">${c?.wind != null ? fmtWind(c.wind) : '—'}</b></div>
        <div class="cmp-row"><span>${esc(t('w.humidity', 'Humidity'))}</span><b class="num">${c?.humidity != null ? c.humidity + '%' : '—'}</b></div>
        <div class="cmp-row"><span>${esc(t('unit.precipChance', 'Precip chance'))}</span><b class="num">${d?.precipProb?.[0] != null ? d.precipProb[0] + '%' : '—'}</b></div>
        <div class="cmp-row"><span>${esc(t('compare.delta', 'vs. first city'))}</span><b class="num">${c && r.refTemp != null ? `${c.temp - r.refTemp > 0 ? '+' : ''}${(c.temp - r.refTemp).toFixed(1)}°` : '—'}</b></div>
      </div>
      ${d ? `<div class="eyebrow">${esc(t('compare.next7', 'Next 7 days'))}</div><div class="cmp-bars">${d.time.map((date, i) => `<div class="cmp-bar"><span class="num">${esc(dayLabel(date, r.today, getLocale()))}</span><i style="margin-left:${(((d.temperature_2m_min?.[i] ?? lo) - lo) / span * 100).toFixed(1)}%;width:${(Math.max(6, ((d.temperature_2m_max?.[i] ?? lo) - (d.temperature_2m_min?.[i] ?? lo)) / span * 100)).toFixed(1)}%"></i><span class="num">${fmtTempRange(d.temperature_2m_min?.[i], d.temperature_2m_max?.[i])}</span></div>`).join('')}</div>` : ''}
      <div class="row-flex"><button class="btn btn--sm" type="button" data-act="go" data-id="${esc(p.id)}">${ui('pin')} ${esc(t('compare.open', 'Open'))}</button>${!p.current && !fav.isFavorite(p) ? `<button class="btn btn--sm" type="button" data-act="rm" data-id="${esc(p.id)}">${ui('close')} ${esc(t('a.remove', 'Remove'))}</button>` : ''}</div>
    </article>`;
}

async function load() {
    const list = places(); if (!list.length) { results = null; render(); return; }
    if (busy) return; busy = true;
    try {
        // one request for every place (response rows come back in request order)
        const arr = await fetchMultiForecast(list, { current: true, days: 7 });
        const current = new Map(), daily = new Map();
        list.forEach((p, i) => { const x = arr[i]; if (x?.current) current.set(p.id, x.current); if (x?.daily) daily.set(p.id, x.daily); });
        const temps = [...current.values()].map(c => c.temp).filter(v => v != null);
        const allMax = [...daily.values()].flatMap(d => d.maxTemp), allMin = [...daily.values()].flatMap(d => d.minTemp);
        const scored = [...current.entries()].map(([id, c]) => ({ id, s: 100 - Math.abs(21 - (c.feels ?? c.temp)) * 3 - (c.wind ?? 0) * 0.3 - (c.humidity > 85 ? 5 : 0) })).sort((a, b) => b.s - a.s);
        results = { current, daily, spread: temps.length > 1 ? Math.max(...temps) - Math.min(...temps) : null, refTemp: current.get(list[0].id)?.temp ?? null, lo: Math.min(...allMax, ...allMin), hi: Math.max(...allMax, ...allMin), bestId: scored.length > 1 ? scored[0].id : null, today: arr[0]?.current?.time?.slice(0, 10) };
        resultsAt = Date.now();
    } catch (e) { toast(e.name === 'TimeoutError' || e.offline ? t('compare.offline', 'Comparison unavailable offline') : t('compare.fail', 'Could not load comparison')); results = null; }
    busy = false; render();
}

/* ---------- travel strip: which of these places is best on a given day ---------- */
function travelSection() {
    return `<div class="widget__head"><div class="widget__title">${ui('plane')}<span>${esc(t('compare.travel', 'Best place on a date'))}</span></div></div>
      <div class="row-flex"><label class="field"><span class="label">${esc(t('travel.date', 'Travel date'))}</span><input class="input" type="date" data-travel-date style="max-width:200px"></label><span class="dim">${esc(t('compare.travelHint', 'Pick a date within the next 7 days.'))}</span></div>
      <div class="travel-grid" data-travel-grid>${travel.length ? travel.map(x => `<div class="travel-card ${x.best ? 'is-best' : ''}"><b>${esc(x.name)}</b>${weatherIcon(x.code, true, 'wx-sm')}<div class="num">${fmtTempRange(x.min, x.max)}</div><div class="dim">${esc(weatherDescription(x.code))} · ${x.prob != null ? x.prob + '%' : ''}</div>${x.best ? `<span class="chip chip--ok">${esc(t('travel.best', 'best pick'))}</span>` : ''}</div>`).join('') : `<p class="dim">${esc(t('compare.travelEmpty', 'Choose a date to rank these places.'))}</p>`}</div>`;
}
async function travelPick(date) {
    const list = places(); if (!list.length || !results) return;
    const r = results; const rows = list.map(p => { const d = r.daily.get(p.id); if (!d) return null; const i = d.time.indexOf(date); if (i < 0) return null; return { name: p.name, code: d.code[i], max: d.maxTemp[i], min: d.minTemp[i], prob: d.precipProb[i] }; }).filter(Boolean);
    const scored = rows.map(x => ({ ...x, s: 100 - Math.abs(21 - ((x.max + x.min) / 2 || 21)) * 3 - (x.prob ?? 0) * 0.4 })).sort((a, b) => b.s - a.s);
    travel = scored.map((x, i) => ({ ...x, best: i === 0 && scored.length > 1 }));
    const grid = $('[data-travel-grid]', root); if (grid) grid.innerHTML = travel.map(x => `<div class="travel-card ${x.best ? 'is-best' : ''}"><b>${esc(x.name)}</b>${weatherIcon(x.code ?? 0, true, 'wx-sm')}<div class="num">${fmtTempRange(x.min, x.max)}</div><div class="dim">${esc(weatherDescription(x.code ?? 0))} · ${x.prob != null ? x.prob + '%' : ''}</div>${x.best ? `<span class="chip chip--ok">${esc(t('travel.best', 'best pick'))}</span>` : ''}</div>`).join('');
}

function onClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.act === 'go') { const p = places().find(x => x.id === b.dataset.id); if (p && !p.current) loadPlace({ ...p, source: 'favorite' }); }
    if (b.dataset.act === 'rm') { extra = extra.filter(x => x.id !== b.dataset.id); results = null; render(); load(); }
    if (b.dataset.act === 'add') { const p = found.find(x => x.id === b.dataset.id); if (p && places().length < 8) { extra.push(p); results = null; $('.search__input', root).value = ''; $('.search__list', root).hidden = true; render(); load(); } else toast(t('compare.max', 'Up to 8 cities')); }
}
let found = [], timer = 0;
function onInput(e) {
    if (e.target.matches('[data-travel-date]')) { travelPick(e.target.value); return; }
    if (!e.target.matches('.search__input')) return;
    clearTimeout(timer); const q = e.target.value.trim(); const list = $('.search__list', root);
    if (q.length < 2) { list.hidden = true; return; }
    timer = setTimeout(async () => {
        list.hidden = false; list.innerHTML = `<div class="search__status"><span class="spinner"></span></div>`;
        try { found = await searchPlaces(q); list.innerHTML = found.map(p => `<button type="button" class="search__item" data-act="add" data-id="${esc(p.id)}">${ui('plus')}<span class="search__item-main"><span class="search__item-name">${esc(p.name)}</span><span class="search__item-sub">${esc([p.admin1, p.country].filter(Boolean).join(', '))}</span></span></button>`).join('') || `<div class="search__status">${esc(t('search.none', 'No places found'))}</div>`; }
        catch { list.innerHTML = `<div class="search__status">${esc(t('search.error', 'Search is unavailable right now.'))}</div>`; }
    }, 220);
}
