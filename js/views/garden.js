/**
 * garden.js — Weather Garden (grows from this month's REAL weather at the
 * chosen place, rebuilt every 1st of the month), the Roast Machine and the
 * sound studio. When no weather data exists for a day, growth is estimated and
 * the UI says so — nothing here pretends to be observed.
 */
import { $, $$, esc, toast } from '../core/dom.js';
import { state, bus } from '../core/store.js';
import { t, getLocale } from '../core/i18n.js';
import { settings } from '../core/settings.js';
import { ui, weatherDescription } from '../icons.js';
import { fmtTemp, fmtWind, moonPhase } from '../core/format.js';
import { buildGarden, weatherByDate, rebuildCountdown, MONTH_NAMES, PLANTS, ROBOTS, stageOf, generateRoast, ROAST_TOTAL } from '../blood.js';
import { plotSvg, plantIcon } from '../garden/render.js';
import { sfx } from '../audio/sfx.js';
import { soundscapes, SCENES } from '../audio/soundscapes.js';
import { loadPlace } from '../app.js';

let root, unbinds = [], garden = null, simulated = false, roastTimer = 0, clockTimer = 0, roastFired = 0;

export function show() {
    if (!root) mount();
    render();
    clearInterval(clockTimer); clockTimer = setInterval(tickClock, 1000);
}
export function hide() { clearInterval(clockTimer); clearInterval(roastTimer); }
function mount() {
    root = $('#view-garden');
    unbinds.push(bus.on('weather', schedule), bus.on('loading', schedule), bus.on('location', () => { simulated = false; schedule(); }), bus.on('history', schedule), bus.on('locale', schedule), bus.on('pref', schedule));
    root.addEventListener('click', onClick);
}
let raf = 0; const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };

async function render() {
    clearInterval(roastTimer);
    const w = state.weather, loc = state.location;
    if (!loc) { root.innerHTML = empty(); return; }
    if (!w) { root.innerHTML = `<div class="status" aria-busy="true"><span class="spinner"></span><p class="status__text">${esc(t('load.loading', 'Loading {title}', { title: t('nav.garden', 'Garden') }))}</p></div>`; return; }
    const today = w.current.time.slice(0, 10);
    const month = today.slice(0, 7), day = +today.slice(8, 10);
    const wb = simulated ? simulatedWeather(month, day, loc) : weatherByDate(state.history || [], w.daily);
    garden = await buildGarden({ month, day, lat: loc.latitude, lon: loc.longitude, weatherByDate: wb });
    setState_garden(garden);
    const g = garden;
    const mi = +month.slice(5) - 1;
    const est = g.estimatedDays > 0 && !simulated;
    const stageCount = [0, 0, 0, 0, 0, 0]; g.cells.forEach(c => stageCount[c.stage]++);
    const daysWithData = day - g.estimatedDays;
    const cd = rebuildCountdown();
    root.innerHTML = `
      <div class="view__head"><div><h2 class="view__title">${esc(t('garden.title', 'Weather Garden'))}</h2><p class="view__sub">${esc(t('garden.sub', 'A plot that grows from the real weather of this month at {place}. Sunny, mild, well-watered days feed it; frost, heat waves, drought and storms set it back. It is rebuilt with a new layout on the 1st of every month.', { place: loc.label || loc.name }))}</p></div>
        <div class="view__tools"><div class="seg" role="group" aria-label="${esc(t('garden.mode', 'Garden mode'))}"><button type="button" data-mode="real" aria-pressed="${!simulated}">${esc(t('garden.real', 'Real weather'))}</button><button type="button" data-mode="sim" aria-pressed="${simulated}">${esc(t('garden.sim', 'Perfect weather (simulation)'))}</button></div></div></div>
      <div class="garden-wrap">
        <section class="garden" aria-label="${esc(t('garden.title', 'Weather Garden'))}">
          <div class="garden__head"><div><div class="eyebrow">${esc(MONTH_NAMES[mi])} · ${esc(t('garden.cycle', 'cycle'))} ${esc(month)} · <span class="mono">${esc(String(g.seed))}</span></div><div class="garden__title">${esc(t('garden.day', 'Day {d} of {n}', { d: g.dayOfMonth, n: g.daysInMonth }))}</div></div><div style="text-align:right"><div class="garden__pct num">${g.growthPct}%</div><div class="dim">${esc(t('garden.grown', 'grown'))}</div></div></div>
          <div class="garden__bar"><i style="width:${g.growthPct}%"></i></div>
          <div class="garden__plot">${plotSvg(g.cells, { soilTint: simulated ? '#1f3a2e' : '#1b2a3a' })}<div class="garden__robots" aria-hidden="true"><div class="robot robot--a">🤖<small>R-01</small></div><div class="robot robot--b">🦾<small>R-02</small></div><div class="robot robot--c">🛸<small>R-03</small></div></div></div>
          <div class="row-flex" style="justify-content:space-between"><div class="row-flex">${stageCount.slice(1).map((n, i) => n ? `<span class="chip">${esc(t('garden.stage.' + (i + 1), ['', 'sprouts', 'growing', 'budding', 'blooming', 'sparkling'][i + 1]))} <b class="num">${n}</b></span>` : '').join('')}</div><span class="garden__cd" data-countdown>${esc(fmtCd(cd))}</span></div>
          ${simulated ? `<div class="banner banner--info">${ui('sparkles')}<div class="banner__body"><div class="banner__title">${esc(t('garden.simTitle', 'Simulation'))}</div><div class="banner__text">${esc(t('garden.simText', 'This is what the garden would look like if every day this month had been mild and sunny. Switch back to see the real weather version.'))}</div></div></div>` : ''}
          ${est ? `<div class="banner banner--warn">${ui('info')}<div class="banner__body"><div class="banner__title">${esc(t('garden.estTitle', '{n} days estimated', { n: g.estimatedDays }))}</div><div class="banner__text">${esc(t('garden.estText', 'No archived weather for {n} of the {d} days so far this month (the archive lags a few days). Those days use a neutral default, so the real garden may look different.', { n: g.estimatedDays, d: g.dayOfMonth }))}</div></div></div>` : ''}
        </section>
        <div class="stack">
          <section class="widget glass">${head('thermo', 'garden.month', 'This month’s weather')}<div class="widget__body">
            <div class="gstats">
              <div class="gstat"><b class="num">${g.summary.avgT != null ? fmtTemp(g.summary.avgT) : '—'}</b><span>${esc(t('garden.avgT', 'mean temp'))}</span></div>
              <div class="gstat"><b class="num">${g.summary.sunHours}h</b><span>${esc(t('garden.sun', 'sunshine'))}</span></div>
              <div class="gstat"><b class="num">${g.summary.rainMm} mm</b><span>${esc(t('unit.precip', 'precip'))}</span></div>
              <div class="gstat"><b class="num">${g.summary.frostDays}</b><span>${esc(t('garden.frost', 'frost days'))}</span></div>
              <div class="gstat"><b class="num">${g.summary.hotDays}</b><span>${esc(t('garden.hot', 'hot days ≥34°'))}</span></div>
              <div class="gstat"><b class="num">${g.summary.stormDays}</b><span>${esc(t('garden.storm', 'storm days'))}</span></div>
            </div>
            <p class="dim">${esc(t('garden.source', 'Past days: ERA5 archive reanalysis · recent days: model analysis. {d} of {t} days had weather data.', { d: daysWithData, t: g.dayOfMonth }))}</p>
            <div class="row-flex">${PLANTS.filter(p => p.rare).length ? `<span class="chip">${esc(t('garden.rare', 'rare'))}: ${g.cells.filter(c => c.rare && c.stage > 0).length}</span>` : ''}<span class="chip">${esc(t('garden.alive', 'sprouted'))}: ${g.alive}/${g.cells.length}</span><span class="chip">${esc(t('garden.bloomed', 'in bloom'))}: ${g.bloomed}</span></div>
          </div></section>
          <section class="widget glass">${head('list', 'garden.log', 'Robot ops log')}<div class="widget__body"><div class="glog">${g.log.map(l => `<p><span class="num">D${String(l.day).padStart(2, '0')}</span><span>${esc(l.robot)}</span><span class="${l.weather ? 'w' : ''}">${esc(l.text)}</span></p>`).join('') || `<p><span>[000]</span><span>SYS</span><span>${esc(t('garden.prep', 'Monthly rebuild in progress — soil preparation…'))}</span></p>`}</div><p class="dim" style="margin-top:6px">${ROBOTS.map(r => `${r.id} ${r.name} · ${r.task}`).join(' · ')}</p></div></section>
          <section class="widget glass">${head('flower', 'garden.legend', 'Field guide')}<div class="widget__body"><div class="row-flex">${PLANTS.map(p => `<span class="chip" title="${esc(p.name)}${p.rare ? ' · ' + esc(t('garden.rare', 'rare')) : ''}">${plantIcon(p, 20)} ${esc(p.name)}</span>`).join('')}</div><p class="dim">${esc(t('garden.deterministic', 'Layout is deterministic per month + location, so everyone in the same place sees the same garden. Nothing personal is stored.'))}</p></div></section>
        </div>
      </div>
      <div class="day-picked" style="margin-top:16px">
        <section class="widget glass roast">${head('flame', 'roast.title', 'Roast Machine')}<div class="widget__tools"><span class="chip">${ROAST_TOTAL.toLocaleString()} ${esc(t('roast.combos', 'combos'))}</span></div>
          <div class="widget__body" style="gap:12px">
            <div class="roast__term" role="status" aria-live="polite"><span class="prompt">weather@mini:~$ </span><span data-roast-text>${esc(t('roast.wait', 'awaiting authorization to disrespect you… press INITIATE.'))}</span><span class="roast__cursor" data-roast-cursor hidden></span></div>
            <div class="row-flex"><button class="btn btn--primary btn--sm" type="button" data-act="roast">${ui('spark')} ${esc(t('roast.fire', 'Initiate roast'))}</button><button class="btn btn--sm" type="button" data-act="copy" disabled>${ui('list')} ${esc(t('a.copy', 'Copy'))}</button><span class="dim mono" data-roast-count>${esc(t('roast.fired', 'roasts fired this session: {n}', { n: roastFired }))}</span></div>
            <div class="roast__foot">${esc(t('roast.foot', 'Generated on-device · zero storage · current sky: {cond}', { cond: w.current.description }))}</div>
          </div></section>
        <section class="widget glass">${head('volume', 'sound.title', 'Weather soundscapes')}<div class="widget__body sound">
          <div class="row-flex" style="justify-content:space-between"><div class="row-flex"><button class="btn btn--sm ${settings.get('soundscapes') ? 'btn--primary' : ''}" type="button" data-act="sound-toggle" aria-pressed="${settings.get('soundscapes')}">${ui(settings.get('soundscapes') ? 'pause' : 'play')} ${esc(settings.get('soundscapes') ? t('sound.stop', 'Stop') : t('sound.play', 'Play'))}</button>${settings.get('soundscapes') ? `<span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>` : ''}</div><label class="row-flex"><span class="eyebrow">${esc(t('sound.volume', 'Volume'))}</span><input class="range" type="range" min="0" max="1" step="0.05" value="${settings.get('soundVolume')}" data-sound-volume aria-label="${esc(t('sound.volume', 'Volume'))}" style="width:140px"></label></div>
          <div class="sound__scenes" role="group" aria-label="${esc(t('sound.scene', 'Scene'))}">${SCENES.map(s => `<button class="sound__scene" type="button" data-scene="${s}" aria-pressed="${sceneNow() === s}">${ui(SCENE_ICON[s])}<span>${esc(t('sound.' + s, s))}</span>${s === 'auto' ? `<small class="dim">${esc(t('sound.autoHint', 'follows real weather'))}</small>` : ''}</button>`).join('')}</div>
          <p class="dim">${esc(t('sound.note', 'Synthesized live in your browser with Web Audio — no files, no streams, no licences. In “auto”, rain, wind and thunder follow the actual conditions where you are.'))}</p>
          <label class="row-flex"><input type="checkbox" data-sfx ${settings.get('uiSfx') ? 'checked' : ''}> <span>${esc(t('sound.sfx', 'Interface sound effects (clicks, keys)'))}</span></label>
        </div></section>
      </div>`;
    soundscapes.setWeather(w.current);
}
const head = (icon, key, fb) => `<div class="widget__head"><div class="widget__title">${ui(icon)}<span>${esc(t(key, fb))}</span></div></div>`;
const SCENE_ICON = { auto: 'sparkles', calm: 'sun', rain: 'rain', storm: 'thunder', wind: 'wind', snow: 'snow', night: 'moon' };
const sceneNow = () => soundscapes.scene;
function setState_garden(g) { /* shared for the assistant's garden answer */ state.garden = { growthPct: g.growthPct, alive: g.alive, dayOfMonth: g.dayOfMonth }; }
const pad2 = (n) => String(n).padStart(2, '0');
const fmtCd = (c) => t('garden.rebuildIn', 'rebuild in {d}d {h}h {m}m {s}s', { d: c.d, h: pad2(c.h), m: pad2(c.m), s: pad2(c.s) });
function tickClock() { const el = root && $('[data-countdown]', root); if (el) el.textContent = fmtCd(rebuildCountdown()); }
function simulatedWeather(month, day, loc) {
    const out = {}; for (let d = 1; d <= day; d++) { const date = `${month}-${String(d).padStart(2, '0')}`; const base = 18 + 6 * Math.sin((d / 30) * Math.PI); out[date] = { tMin: base - 5, tMax: base + 5, sunshineSec: 7.5 * 3600, precip: d % 5 === 0 ? 3 : 0, code: d % 5 === 0 ? 61 : 1, windMax: 12 }; } return out;
}

let lastRoast = '';
function fireRoast(w) {
    const r0 = Date.now() ^ Math.floor(Math.random() * 0xffffffff);
    generateRoast(r0, w.current.description).then((r) => {
        lastRoast = r; roastFired++; sfx.play('roast');
        const out = $('[data-roast-text]', root), cur = $('[data-roast-cursor]', root); if (!out) return;
        $('[data-roast-count]', root).textContent = t('roast.fired', 'roasts fired this session: {n}', { n: roastFired });
        const copy = $('[data-act="copy"]', root); copy.disabled = true; cur.hidden = false;
        clearInterval(roastTimer); let i = 0; out.textContent = '';
        roastTimer = setInterval(() => { i += 2; out.textContent = r.slice(0, i); if (i >= r.length) { clearInterval(roastTimer); cur.hidden = true; copy.disabled = false; } }, 12);
    });
}
function onClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.mode) { simulated = b.dataset.mode === 'sim'; render(); }
    if (b.dataset.act === 'roast' && state.weather) fireRoast(state.weather);
    if (b.dataset.act === 'copy' && lastRoast) { navigator.clipboard?.writeText(lastRoast).then(() => toast(t('a.copied', 'Copied'))).catch(() => {}); }
    if (b.dataset.act === 'sound-toggle') { settings.set('soundscapes', !settings.get('soundscapes')); }
    if (b.dataset.scene) { settings.set('soundscapes', true); soundscapes.setScene(b.dataset.scene); render(); }
    if (b.matches('[data-sfx]')) { settings.set('uiSfx', b.checked); }
}
document.addEventListener('input', (e) => { if (root && root.contains(e.target) && e.target.matches('[data-sound-volume]')) settings.set('soundVolume', +e.target.value); });
// keep sound engine in sync with settings
settings.onChange('soundscapes', (on) => { if (on) { soundscapes.start(); } else soundscapes.stop(); if (state.weather) soundscapes.setWeather(state.weather.current); if (root && $('#view-garden').classList.contains('is-active')) schedule(); });
settings.onChange('soundVolume', (v) => { soundscapes.setVolume(v); sfx.setVolume(v); });
settings.onChange('uiSfx', (v) => { sfx.setEnabled(v); });
soundscapes.setVolume(settings.get('soundVolume')); sfx.setVolume(settings.get('soundVolume')); sfx.setEnabled(settings.get('uiSfx')); sfx.install();
bus.on('weather', (w) => { if (w) soundscapes.setWeather(w.current); });
function empty() { return `<div class="status">${ui('leaf')}<div class="status__title">${esc(t('garden.pick', 'Pick a place to plant your garden'))}</div><p class="status__text">${esc(t('forecast.pickText', 'Search for a city in the header or use your location.'))}</p></div>`; }
