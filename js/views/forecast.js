/**
 * forecast.js — hourly (interactive chart), 16-day list, day details,
 * weather calendar (history + forecast), travel planner, wind visualisation
 * and a 35-day history table with CSV export.
 */
import { $, $$, esc, toast, h } from '../core/dom.js';
import { state, bus } from '../core/store.js';
import { t, getLocale } from '../core/i18n.js';
import { settings } from '../core/settings.js';
import { ui, weatherIcon, weatherDescription } from '../icons.js';
import { fmtTemp, fmtTempU, fmtTempRange, fmtWind, windParts, fmtClock, compassLabel, dayLabel, dateLabel, precipParts, locMinutesNow, todayIso, moonPhase } from '../core/format.js';
import { HourlyChart, RangeBars, sparkline } from '../ui/charts.js';
import { statTile, uvGaugeHtml, uvAdvice, compassHtml, feelsLikeHtml, providerCredit } from '../ui/components.js';
import { outfitAdvice, hourScore } from '../blood.js';
import * as fav from '../favorites.js';
import { fetchMultiCurrent, fetchMultiForecast } from '../data/openmeteo.js';
import { searchPlaces } from '../data/geocoding.js';
import { loadPlace } from '../app.js';

let root, chartDay = null, chartMain = null, unbinds = [], selected = null, hourRange = 48, calMonth = null;

export function show(params) {
    if (!root) mount();
    if (params?.get('day')) selected = params.get('day');
    render();
}
export function hide() { destroyChart(); }
let raf = 0;
const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };
function destroyChart() { chartDay?.destroy(); chartDay = null; chartMain?.destroy(); chartMain = null; }

function mount() {
    root = $('#view-forecast');
    unbinds.push(bus.on('weather', schedule), bus.on('loading', schedule), bus.on('error', schedule), bus.on('location', () => { selected = null; schedule(); }), bus.on('locale', schedule), bus.on('pref', schedule), bus.on('history', schedule), bus.on('favorites', schedule));
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', onChange);
}

/* ------------------------------------------------------------------ */
function render() {
    destroyChart();
    const w = state.weather;
    if (!state.location) { root.innerHTML = empty(); return; }
    if (state.loading && !w) { root.innerHTML = `<div class="stack" aria-busy="true"><div class="skeleton" style="height:120px"></div><div class="skeleton" style="height:360px"></div><div class="skeleton" style="height:300px"></div></div>`; return; }
    if (!w) { root.innerHTML = `<div class="status">${ui('cloudOff')}<p class="status__text">${esc(t('forecast.nodata', 'No forecast available.'))}</p></div>`; return; }
    const today = w.current.time.slice(0, 10);
    const days = w.daily.filter(d => d.date >= today);
    if (!selected || !w.daily.some(d => d.date === selected)) selected = today;
    const day = w.daily.find(d => d.date === selected);
    const di = w.daily.indexOf(day);
    const loc = getLocale();
    const isPast = selected < today;

    root.innerHTML = `
      <div class="view__head"><div><h2 class="view__title">${esc(t('forecast.title', 'Forecast'))}</h2><p class="view__sub">${providerCredit(w)} · ${esc(state.location?.label || state.location?.name || '')}${w.limited ? ` · <span class="chip chip--warn">${esc(t('data.limited', 'limited fallback'))}</span>` : ''}</p></div>
        <div class="view__tools"><span class="chip">${esc(t('forecast.updated', 'Updated {rel}', { rel: rel() }))}</span></div></div>
      <div class="stack">
        <section class="day-picked">
          <div class="day-summary glass">
            <div class="day-summary__head">${weatherIcon(day.code, true, 'wx-lg')}<div><div class="eyebrow">${esc(dateLabel(day.date, loc))}${isPast ? ` · <span class="chip chip--warn">${esc(t('forecast.past', 'past · reanalysis'))}</span>` : ''}</div><div class="day-summary__temp num">${fmtTempRange(day.minTemp, day.maxTemp)}</div><div class="muted">${esc(day.description)}</div></div></div>
            <div class="day-summary__grid">
              ${kv('unit.feels', 'Feels', day.feelsMax != null ? fmtTempRange(day.feelsMin, day.feelsMax) : '—')}
              ${kv('unit.precip', 'Precip', day.precip != null ? `${precipParts(day.precip).value} ${precipParts(day.precip).unit}` : '—', day.precipProb != null ? `${day.precipProb}%` : '')}
              ${kv('w.wind', 'Wind', day.windMax != null ? fmtWind(day.windMax) : '—', day.gustMax != null ? t('forecast.gusts', 'gusts {g}', { g: fmtWind(day.gustMax) }) : '')}
              ${kv('w.uv', 'UV', day.uvMax != null ? String(Math.round(day.uvMax)) : '—')}
              ${kv('sun.riseSet', 'Sun', day.sunrise && day.sunset ? `${fmtClock(day.sunrise.slice(11))} · ${fmtClock(day.sunset.slice(11))}` : day.polar ? t('sun.polar', day.polar === 'day' ? 'Midnight sun' : 'Polar night') : '—', day.daylightSec ? t('sun.daylight', 'Daylight {h}', { h: fmtDur(day.daylightSec) }) : '')}
              ${kv('w.humidity', 'Humidity', midHumidity(w, day.date), '')}
            </div>
            <div class="row-flex" style="justify-content:space-between"><button class="btn btn--sm" type="button" data-act="prev-day">${ui('chevronR')} ${esc(t('forecast.prevDay', 'Previous day'))}</button><button class="btn btn--sm" type="button" data-act="today">${esc(t('day.today', 'Today'))}</button><button class="btn btn--sm" type="button" data-act="next-day">${esc(t('forecast.nextDay', 'Next day'))} ${ui('chevronR')}</button></div>
          </div>
          <div class="widget glass">${head('clock', 'forecast.hourlyFor', 'Hourly · {day}', { day: dayLabel(day.date, today, loc) })}${extra(`forecast.dayScore`, 'Outdoor score {s}/100', { s: dayScore(w, day.date) })}<div class="widget__body"><div class="chart"></div></div></div>
        </section>
        <div class="day-picked">
          <div class="widget glass">${head('wind', 'w.wind', 'Wind')}<div class="widget__body wind-body"></div></div>
          <div class="widget glass">${head('shirt', 'outfit.title', 'Outfit & activities')}<div class="widget__body outfit-body"></div></div>
        </div>
        <section class="widget glass">${head('clock', 'w.hourly', 'Hourly forecast')}<div class="widget__tools"><div class="seg" role="group" aria-label="${esc(t('hourly.range', 'Range'))}">${[24, 48, 168].map(n => `<button type="button" data-hours="${n}" aria-pressed="${hourRange === n}">${n === 168 ? t('hourly.week', '7 days') : n + 'h'}</button>`).join('')}</div></div><div class="widget__body"><div class="chart chart--main"></div><details class="table-fallback"><summary>${esc(t('chart.tableToggle', 'Show as table'))}</summary>${HourlyChart.table(w.hourly, startIdx(w), Math.min(48, hourRange))}</details></div></section>
        <section class="widget glass span-12">${head('calendar', 'w.daily', '16-day forecast')}<div class="widget__body"><ol class="days">${days.map((d, i) => dayRow(d, today, loc, i, i === di)).join('')}</ol><p class="dim">${esc(t('daily.note', 'Up to 16 days — beyond day 10 forecast skill drops quickly.'))}</p></div></section>
        <section class="widget glass">${head('calendar', 'calendar.title', 'Weather calendar')}<div class="widget__tools"><div class="seg"><button type="button" data-act="cal-prev" aria-label="${esc(t('calendar.prev', 'Previous month'))}">${ui('chevronR')}</button><b class="mono" data-cal-label style="padding:0 8px"></b><button type="button" data-act="cal-next" aria-label="${esc(t('calendar.next', 'Next month'))}" style="transform:scaleX(-1)">${ui('chevronR')}</button></div></div><div class="widget__body"><div class="calendar"></div><p class="dim">${esc(t('calendar.note', 'Past days come from the archive API (ERA5 reanalysis, ~5-day delay); upcoming days are forecast.'))}</p></div></section>
        <section class="widget glass">${head('plane', 'travel.title', 'Travel planner')}<div class="widget__body">
          <div class="cmp-add"><label class="field"><span class="label">${esc(t('travel.date', 'Travel date'))}</span><input class="input" type="date" min="${today}" max="${days[days.length - 1]?.date || today}" value="${days[Math.min(1, days.length - 1)]?.date || today}" data-travel-date style="max-width:200px"></label><div class="search" style="max-width:360px;flex:1"><div class="search__box">${ui('search')}<input class="search__input" type="search" placeholder="${esc(t('travel.add', 'Add a destination…'))}" data-travel-search autocomplete="off" aria-label="${esc(t('travel.add', 'Add a destination…'))}"></div><div class="search__list" role="listbox" hidden></div></div></div>
          <div class="travel-grid" data-travel-grid></div></div></section>
        <section class="widget glass">${head('history', 'history.title', 'Weather history')}<div class="widget__tools"><button class="btn btn--sm" type="button" data-act="export">${ui('export')} ${esc(t('history.export', 'Export CSV'))}</button></div><div class="widget__body scroll-x"><div data-history></div></div></section>
      </div>`;
    RangeBars.attach(root, days);
    // charts
    const dayHours = w.hourly.filter(x => x.time.slice(0, 10) === day.date);
    chartDay = new HourlyChart($('.day-summary + .widget .chart', root), dayHours, { count: 24, labelEvery: 2, height: 220, nowIso: isPast ? null : w.current.time });
    chartMain = new HourlyChart($('.chart--main', root), w.hourly, { start: startIdx(w), count: hourRange, labelEvery: hourRange > 48 ? 12 : hourRange > 24 ? 6 : 3, height: hourRange > 48 ? 250 : 220, nowIso: w.current.time });
    renderWind($('.wind-body', root), w); renderOutfit($('.outfit-body', root), w, day);
    renderCalendar(w, today); renderTravel(w, today); renderHistory(w);
}
const kv = (key, fb, value, sub) => `<div class="kv"><b>${value}</b><span>${esc(t(key, fb))}</span>${sub ? `<span style="text-transform:none;letter-spacing:0">${sub}</span>` : ''}</div>`;
const head = (icon, key, fb, vars) => `<div class="widget__head"><div class="widget__title">${ui(icon)}<span>${esc(t(key, fb, vars))}</span></div></div>`;
const extra = (key, fb, vars) => `<div class="widget__tools"><span class="chip chip--accent">${esc(t(key, fb, vars))}</span></div>`;
const startIdx = (w) => Math.max(0, w.hourly.findIndex(x => x.time >= w.current.time.slice(0, 13) + ':00'));
const fmtDur = (sec) => sec == null ? '—' : `${Math.floor(sec / 3600)}h ${String(Math.round((sec % 3600) / 60)).padStart(2, '0')}m`;
const rel = () => { if (!state.fetchedAt) return ''; const m = Math.round((Date.now() - state.fetchedAt) / 60000); return m < 1 ? t('time.now', 'now') : t('time.ago', '{n} min ago', { n: m }); };
function dayScore(w, date) { const hs = w.hourly.filter(x => x.time.slice(0, 10) === date && x.isDay); return hs.length ? Math.round(hs.reduce((s, x) => s + hourScore(x, 'walk'), 0) / hs.length) : 0; }
function midHumidity(w, date) { const hs = w.hourly.filter(x => x.time.slice(0, 10) === date); return hs.length ? `${Math.round(hs.reduce((s, x) => s + (x.humidity ?? 0), 0) / hs.length)}%` : '—'; }
function dayRow(d, today, loc, i, sel) {
    const past = d.date < today;
    return `<li><button type="button" class="day ${sel ? 'is-selected' : ''}" data-day="${d.date}" aria-pressed="${sel}" aria-label="${esc(dateLabel(d.date, loc))}: ${esc(d.description)}, ${fmtTempRange(d.minTemp, d.maxTemp)}"><span class="day__name">${esc(dayLabel(d.date, today, loc))}</span>${weatherIcon(d.code, true, 'day__icon')}<span class="day__desc dim">${esc(d.description)}</span><span class="day__prob num ${d.precipProb >= 50 ? 'wet' : ''}">${!past && d.precipProb ? d.precipProb + '%' : ''}</span><span class="day__min num">${fmtTemp(d.minTemp)}</span><span class="day__bar" data-range="${i}"><i></i></span><span class="day__max num">${fmtTemp(d.maxTemp)}</span></button></li>`;
}

function renderWind(box, w) {
    const next = w.hourly.filter(x => x.time >= w.current.time.slice(0, 13) + ':00').slice(0, 48);
    const winds = next.map(x => x.wind), gusts = next.map(x => x.gusts);
    const unit = windParts(1).unit;
    box.innerHTML = `<div class="row-flex" style="justify-content:space-between;gap:16px;flex-wrap:wrap">${compassHtml(w.current.windDir, w.current.wind)}<div style="flex:1;min-width:220px"><div class="eyebrow">${esc(t('wind.next48', 'Next 48 h · {unit}', { unit }))}</div>${sparkline(winds, { width: 320, height: 44, color: 'var(--chart-wind)' })}${sparkline(gusts, { width: 320, height: 44, color: 'var(--warn)' })}<div class="dim" style="display:flex;justify-content:space-between"><span>${esc(t('wind.sustained', 'sustained'))} · ${esc(t('wind.gusts', 'gusts'))}</span><span class="num">${esc(fmtClock(next[0]?.time.slice(11)))} → ${esc(fmtClock(next[next.length - 1]?.time.slice(11)))}</span></div></div></div>
      <div class="wind-rose">${next.filter((_, i) => i % 3 === 0).map(x => `<div class="wr" title="${esc(t('wind.at', '{time}: {dir} {speed}', { time: fmtClock(x.time.slice(11)), dir: compassLabel(x.windDir), speed: fmtWind(x.wind) }))}"><span class="wr__arrow" style="transform:rotate(${(x.windDir ?? 0) + 180}deg)">${ui('arrowUp')}</span><span class="num">${fmtClock(x.time.slice(11))}</span></div>`).join('')}</div>`;
}
function renderOutfit(box, w, day) {
    const o = outfitAdvice({ feels: day.feelsMax ?? day.maxTemp, wind: day.windMax, precipProb: day.precipProb, code: day.code, uv: day.uvMax, isDay: true });
    const ITEM_ICON = { 'heavy-coat': 'thermo', gloves: 'thermo', beanie: 'thermo', boots: 'snow', jacket: 'shirt', 'light-jacket': 'shirt', 't-shirt': 'shirt', windbreaker: 'wind', umbrella: 'umbrella', 'waterproof-shoes': 'umbrella', sunglasses: 'sun', sunscreen: 'sun', 'long-sleeves': 'shirt', 'long-pants': 'shirt', shorts: 'shirt', 'traction-aids': 'snow' };
    const hs = w.hourly.filter(x => x.time.slice(0, 10) === day.date);
    const best = hs.map(x => ({ x, s: hourScore(x, 'walk') })).sort((a, b) => b.s - a.s)[0];
    const worst = hs.map(x => ({ x, s: hourScore(x, 'walk') })).sort((a, b) => a.s - b.s)[0];
    box.innerHTML = `<div class="eyebrow">${esc(t('outfit.title', 'Outfit'))} · ${esc(t('outfit.level.' + o.level, o.level))}</div><div class="row-flex">${o.items.map(i => `<span class="chip">${ui(ITEM_ICON[i] || 'shirt')} ${esc(t('outfit.' + i, i.replace(/-/g, ' ')))}</span>`).join('')}</div>
      <p class="dim">${esc(t('outfit.basedOn', 'Based on {temp}, {wind} wind and {prob}% precipitation chance.', { temp: fmtTempU(day.feelsMax ?? day.maxTemp), wind: fmtWind(day.windMax ?? 0), prob: day.precipProb ?? 0 }))}</p>
      ${best && hs.length > 3 ? `<div class="row-flex" style="gap:8px"><span class="chip chip--ok">${ui('sparkles')} ${esc(t('activity.bestHour', 'Best hour: {time} ({s}/100)', { time: fmtClock(best.x.time.slice(11)), s: best.s }))}</span><span class="chip">${ui('alert')} ${esc(t('activity.worstHour', 'Worst: {time} ({s}/100)', { time: fmtClock(worst.x.time.slice(11)), s: worst.s }))}</span></div>` : ''}`;
}

/* ---------- calendar ---------- */
function renderCalendar(w, today) {
    calMonth = calMonth || today.slice(0, 7);
    const [y, m] = calMonth.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const offset = (first.getUTCDay() + 6) % 7; // Monday-first
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const byDate = {};
    (state.history || []).forEach(d => { byDate[d.date] = { ...d, past: true }; });
    w.daily.forEach(d => { byDate[d.date] = { ...d, past: d.date < today }; });
    const loc = getLocale();
    const [lo, hi] = allRange(w);
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push('<div class="cal-day is-empty" aria-hidden="true"></div>');
    for (let d = 1; d <= dim; d++) {
        const iso = `${calMonth}-${String(d).padStart(2, '0')}`;
        const info = byDate[iso];
        if (!info) { cells.push(`<div class="cal-day ${iso < today ? 'is-past' : 'is-future'}"><span class="cal-day__num">${d}</span><span class="dim" style="font-size:0.625rem">${iso < today ? esc(t('calendar.noData', 'no data')) : '—'}</span></div>`); continue; }
        cells.push(`<button type="button" class="cal-day ${iso < today ? 'is-past' : ''} ${iso === today ? 'is-today' : ''} ${iso === selected ? 'is-selected' : ''}" data-day="${iso}" aria-label="${esc(dateLabel(iso, loc))}: ${esc(info.description || weatherDescription(info.code))}, ${fmtTempRange(info.minTemp, info.maxTemp)}${iso < today ? ' (past)' : ''}"><span class="cal-day__num">${d}${iso === today ? ` · ${esc(t('day.today', 'Today'))}` : ''}</span>${weatherIcon(info.code ?? 0, true)}<span class="cal-day__temps"><b>${fmtTemp(info.maxTemp)}</b> ${fmtTemp(info.minTemp)}</span><i class="cal-day__bar ${iso < today ? 'cal-day__bar--past' : ''}" style="${calBarStyle(info, lo, hi)}"></i></button>`);
    }
    $('.calendar', root).innerHTML = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => `<div class="calendar__dow">${esc(t('dow.' + d, d))}</div>`).join('') + cells.join('');
    $('[data-cal-label]', root).textContent = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(loc, { month: 'long', year: 'numeric' });
    $('.cal-day__bar', root);
    root.querySelectorAll('.cal-day__bar').forEach(b => { b.style.setProperty('--l', b.style.getPropertyValue('--l')); });
    $('.calendar', root).style.setProperty('--x', '');
    root.querySelectorAll('.cal-day__bar').forEach(b => { b.style.left = b.style.getPropertyValue('--l'); b.style.right = b.style.getPropertyValue('--r'); b.style.position = 'relative'; });
}
/** Position a day's range inside the month's overall range (left %, width %). */
function calBarStyle(d, lo, hi) {
    const span = Math.max(1, hi - lo);
    const mid = ((d.minTemp + d.maxTemp) / 2 - lo) / span;
    const width = Math.max(12, Math.min(50, 50 * (d.maxTemp - d.minTemp) / span));
    return `width:${width.toFixed(0)}%;margin-left:${(mid * 100 - width / 2).toFixed(0)}%`;
}
const allRange = (w) => { const ds = [...(state.history || []), ...w.daily].filter(d => d.minTemp != null && d.maxTemp != null); if (!ds.length) return [0, 30]; return [Math.min(...ds.map(d => d.minTemp)), Math.max(...ds.map(d => d.maxTemp))]; };

/* ---------- travel planner ---------- */
let travelPlaces = [];
async function renderTravel(w, today) {
    if (!travelPlaces.length) travelPlaces = fav.getFavorites().slice(0, 6);
    const grid = $('[data-travel-grid]', root); if (!grid) return;
    const date = $('[data-travel-date]', root)?.value || today;
    const cur = state.location ? [{ ...state.location, id: 'cur' }] : [];
    const list = [...cur, ...travelPlaces];
    if (!list.length) { grid.innerHTML = `<p class="dim">${esc(t('travel.empty', 'Add destinations above — or star places as favorites and they appear here.'))}</p>`; return; }
    grid.innerHTML = `<p class="dim" style="grid-column:1/-1">${esc(t('travel.for', 'Forecast for {date} · {n} places', { date: dateLabel(date, getLocale()), n: list.length }))}</p>`;
    // current place from bundle, others from multi-point daily (16-day daily isn't in multi-current → use per-place forecast via providers cache when available, else compact request)
    const others = list.filter(p => p.id !== 'cur');
    const results = [];
    if (cur.length && w) results.push({ p: cur[0], day: w.daily.find(d => d.date === date) });
    try {
        if (others.length) {
            // one compact request for every destination (rows come back in request order)
            const arr = await fetchMultiForecast(others, { startDate: date, endDate: date, dailyVars: 'wind_speed_10m_max' });
            others.forEach((p, i) => { const d = arr[i]?.daily; if (d?.time?.length) results.push({ p, day: { date: d.time[0], code: d.code[0], maxTemp: d.maxTemp[0], minTemp: d.minTemp[0], precipProb: d.precipProb[0], windMax: d.windMax[0] } }); else results.push({ p, day: null }); });
        }
    } catch (e) { others.forEach(p => results.push({ p, day: null, failed: true })); if (e.rateLimited) toast(t('travel.limited', 'Provider rate-limited — try again in a minute.')); }
    const scored = results.filter(r => r.day).map(r => ({ ...r, score: travelScore(r.day) })).sort((a, b) => b.score - a.score);
    const bestId = scored[0] && scored.length > 1 ? `${scored[0].p.latitude},${scored[0].p.longitude}` : null;
    grid.innerHTML = `<p class="dim" style="grid-column:1/-1">${esc(t('travel.for', 'Forecast for {date} · {n} places', { date: dateLabel(date, getLocale()), n: list.length }))}</p>` + results.map(r => {
        const id = `${r.p.latitude},${r.p.longitude}`;
        const d = r.day;
        return `<div class="travel-card ${bestId === id ? 'is-best' : ''}"><div class="row-flex" style="justify-content:space-between"><b>${esc(r.p.name || 'Current')}${r.p.id === 'cur' ? ` <span class="chip chip--accent">${esc(t('travel.current', 'current'))}</span>` : ''}</b>${bestId === id ? `<span class="chip chip--ok">${esc(t('travel.best', 'best pick'))}</span>` : ''}</div>
          ${d ? `${weatherIcon(d.code ?? 0, true, 'wx-sm')}<div class="num" style="font-size:1.0625rem">${fmtTempRange(d.minTemp, d.maxTemp)}</div><div class="dim">${esc(weatherDescription(d.code ?? 0))} · ${d.precipProb != null ? d.precipProb + '%' : '—'} ${esc(t('unit.precipChance', 'precip'))} · ${esc(fmtWind(d.windMax ?? 0))}</div>` : `<p class="dim">${esc(r.failed ? t('travel.failed', 'Forecast unavailable') : t('travel.outOfRange', 'Outside the forecast range'))}</p>`}
          <div class="row-flex"><button class="btn btn--sm" type="button" data-act="travel-go" data-lat="${r.p.latitude}" data-lon="${r.p.longitude}" data-name="${esc(r.p.name || '')}">${ui('pin')} ${esc(t('travel.open', 'Open'))}</button>${r.p.id !== 'cur' ? `<button class="icon-btn icon-btn--sm" type="button" data-act="travel-rm" data-id="${id}" aria-label="${esc(t('a.remove', 'Remove'))}">${ui('close')}</button>` : ''}</div></div>`;
    }).join('');
}
const travelScore = (d) => Math.round(100 - Math.abs(21 - ((d.maxTemp + d.minTemp) / 2 || 21)) * 3 - (d.precipProb ?? 0) * 0.4 - (d.windMax ?? 0) * 0.3);

/* ---------- history ---------- */
function renderHistory(w) {
    const box = $('[data-history]', root); if (!box) return;
    const hist = (state.history || []).slice().reverse();
    if (!hist.length) { box.innerHTML = `<p class="dim">${esc(t('history.empty', 'No archived data for this location (the archive API lags a few days behind).'))}</p>`; return; }
    const p = (mm) => precipParts(mm).value + ' ' + precipParts(mm).unit;
    box.innerHTML = `<table class="data hist-table"><caption class="sr-only">${esc(t('history.caption', 'Daily weather history'))}</caption><thead><tr><th>${esc(t('calendar.day', 'Day'))}</th><th></th><th class="num">${esc(t('unit.max', 'Max'))}</th><th class="num">${esc(t('unit.min', 'Min'))}</th><th class="num">${esc(t('unit.precip', 'Precip'))}</th><th class="num">${esc(t('unit.sun', 'Sun'))}</th><th class="num">${esc(t('w.wind', 'Wind'))}</th></tr></thead><tbody>${hist.map(d => `<tr><td>${esc(dateLabel(d.date, getLocale()))}</td><td>${weatherIcon(d.code ?? 0, true, 'wx-sm')}</td><td class="num">${fmtTemp(d.maxTemp)}</td><td class="num">${fmtTemp(d.minTemp)}</td><td class="num">${p(d.precip)}</td><td class="num">${d.sunshineSec != null ? (d.sunshineSec / 3600).toFixed(1) + 'h' : '—'}</td><td class="num">${d.windMax != null ? fmtWind(d.windMax) : '—'}</td></tr>`).join('')}</tbody></table>`;
}
function exportCsv() {
    const hist = state.history || [];
    if (!hist.length) return toast(t('history.empty', 'No archived data for this location.'));
    const rows = [['date', 'weather_code', 'description', 'tmax_c', 'tmin_c', 'precip_mm', 'sunshine_h', 'wind_kmh']].concat(hist.map(d => [d.date, d.code, d.description, d.maxTemp, d.minTemp, d.precip, d.sunshineSec != null ? (d.sunshineSec / 3600).toFixed(2) : '', d.windMax]));
    const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = h('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: `miniweather-history-${(state.location?.name || 'place').replace(/[^\w-]+/g, '-')}.csv` });
    document.body.append(a); a.click(); a.remove();
}

/* ---------- events ---------- */
function onClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.day) { selected = b.dataset.day; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    if (b.dataset.hours) { hourRange = +b.dataset.hours; render(); }
    if (b.dataset.act === 'prev-day') { const i = state.weather.daily.findIndex(d => d.date === selected); if (i > 0) { selected = state.weather.daily[i - 1].date; render(); } }
    if (b.dataset.act === 'next-day') { const i = state.weather.daily.findIndex(d => d.date === selected); if (i < state.weather.daily.length - 1) { selected = state.weather.daily[i + 1].date; render(); } }
    if (b.dataset.act === 'today') { selected = state.weather.current.time.slice(0, 10); render(); }
    if (b.dataset.act === 'cal-prev' || b.dataset.act === 'cal-next') { const [y, m] = calMonth.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + (b.dataset.act === 'cal-next' ? 1 : -1), 15)); calMonth = d.toISOString().slice(0, 7); render(); }
    if (b.dataset.act === 'export') exportCsv();
    if (b.dataset.act === 'travel-go') { const p = { latitude: +b.dataset.lat, longitude: +b.dataset.lon, name: b.dataset.name, source: 'search' }; fav.pushRecent({ ...p, id: `${p.latitude.toFixed(2)},${p.longitude.toFixed(2)}` }); loadPlace(p); window.scrollTo({ top: 0 }); }
    if (b.dataset.act === 'travel-rm') { const [la, lo] = b.dataset.id.split(',').map(Number); travelPlaces = travelPlaces.filter(p => !(Math.abs(p.latitude - la) < 0.01 && Math.abs(p.longitude - lo) < 0.01)); render(); }
    if (b.dataset.act === 'travel-add') { const p = travelResults.find(x => x.id === b.dataset.id); if (p && travelPlaces.length < 8 && !travelPlaces.some(x => x.id === p.id)) { travelPlaces.push(p); render(); } const inp = $('[data-travel-search]', root); if (inp) inp.value = ''; }
}
function onInput(e) {
    if (e.target.matches('[data-travel-date]')) { const w = state.weather; if (w) renderTravel(w, w.current.time.slice(0, 10)); }
    if (e.target.matches('[data-travel-search]')) travelSearch(e.target);
}
function onChange(e) { if (e.target.matches('[data-travel-date]')) { const w = state.weather; if (w) renderTravel(w, w.current.time.slice(0, 10)); } }
let travelResults = [], travelSeq = 0, travelTimer = 0;
async function travelSearch(input) {
    clearTimeout(travelTimer); const q = input.value.trim(); const list = input.closest('.search').querySelector('.search__list');
    if (q.length < 2) { list.hidden = true; return; }
    travelTimer = setTimeout(async () => {
        const my = ++travelSeq; list.hidden = false; list.innerHTML = `<div class="search__status"><span class="spinner"></span></div>`;
        try { travelResults = await searchPlaces(q); if (my !== travelSeq) return; list.innerHTML = travelResults.map(p => `<button type="button" class="search__item" data-act="travel-add" data-id="${esc(p.id)}">${ui('plus')}<span class="search__item-main"><span class="search__item-name">${esc(p.name)}</span><span class="search__item-sub">${esc([p.admin1, p.country].filter(Boolean).join(', '))}</span></span></button>`).join('') || `<div class="search__status">${esc(t('search.none', 'No places found'))}</div>`; }
        catch { list.innerHTML = `<div class="search__status">${esc(t('search.error', 'Search is unavailable right now.'))}</div>`; }
    }, 220);
}
function empty() { return `<div class="status">${ui('search')}<div class="status__title">${esc(t('forecast.pick', 'Pick a place to see its forecast'))}</div><p class="status__text">${esc(t('forecast.pickText', 'Search for a city in the header or use your location.'))}</p></div>`; }
