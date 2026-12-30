/**
 * globe.js — the 3D weather globe view: layer panel, timeline, cities,
 * storms, official alerts, radar, fly-to search, point inspection.
 * Also exports mountMini() for the dashboard's globe widget.
 */
import { $, $$, esc, h, clear, toast } from '../core/dom.js';
import { state, setState, bus } from '../core/store.js';
import { t } from '../core/i18n.js';
import { settings } from '../core/settings.js';
import { ui, weatherIcon, weatherDescription } from '../icons.js';
import { fetchGrid, fetchMultiCurrent } from '../data/openmeteo.js';
import { fetchActiveAlerts } from '../data/nws.js';
import { fetchRadar, radarTileUrl } from '../data/radar.js';
import { searchPlaces, reverseGeocode } from '../data/geocoding.js';
import { fresh, cacheSet } from '../data/cache.js';
import { LAYERS, legendTicks, makeSampler } from '../globe/grid.js';
import { createGlobe } from '../globe/scene.js';
import { loadPlace, openAssistant } from '../app.js';
import { pushRecent } from '../favorites.js';

export const CITIES = [
    { name: 'Tokyo', country: 'Japan', lat: 35.68, lon: 139.69, major: true }, { name: 'Delhi', country: 'India', lat: 28.61, lon: 77.21, major: true },
    { name: 'Shanghai', country: 'China', lat: 31.23, lon: 121.47, major: true }, { name: 'São Paulo', country: 'Brazil', lat: -23.55, lon: -46.63, major: true },
    { name: 'Mexico City', country: 'Mexico', lat: 19.43, lon: -99.13 }, { name: 'Cairo', country: 'Egypt', lat: 30.04, lon: 31.24, major: true },
    { name: 'Mumbai', country: 'India', lat: 19.08, lon: 72.88 }, { name: 'Beijing', country: 'China', lat: 39.90, lon: 116.41 },
    { name: 'New York', country: 'United States', lat: 40.71, lon: -74.01, major: true }, { name: 'Los Angeles', country: 'United States', lat: 34.05, lon: -118.24 },
    { name: 'London', country: 'United Kingdom', lat: 51.51, lon: -0.13, major: true }, { name: 'Paris', country: 'France', lat: 48.86, lon: 2.35, major: true },
    { name: 'Moscow', country: 'Russia', lat: 55.76, lon: 37.62 }, { name: 'Istanbul', country: 'Türkiye', lat: 41.01, lon: 28.98, major: true },
    { name: 'Lagos', country: 'Nigeria', lat: 6.52, lon: 3.38, major: true }, { name: 'Nairobi', country: 'Kenya', lat: -1.29, lon: 36.82 },
    { name: 'Johannesburg', country: 'South Africa', lat: -26.20, lon: 28.05 }, { name: 'Dubai', country: 'United Arab Emirates', lat: 25.20, lon: 55.27 },
    { name: 'Singapore', country: 'Singapore', lat: 1.35, lon: 103.82, major: true }, { name: 'Jakarta', country: 'Indonesia', lat: -6.21, lon: 106.85 },
    { name: 'Sydney', country: 'Australia', lat: -33.87, lon: 151.21, major: true }, { name: 'Seoul', country: 'South Korea', lat: 37.57, lon: 126.98 },
    { name: 'Buenos Aires', country: 'Argentina', lat: -34.60, lon: -58.38, major: true }, { name: 'Toronto', country: 'Canada', lat: 43.65, lon: -79.38 },
    { name: 'Reykjavík', country: 'Iceland', lat: 64.15, lon: -21.94 }, { name: 'Anchorage', country: 'United States', lat: 61.22, lon: -149.90 },
    { name: 'Honolulu', country: 'United States', lat: 21.31, lon: -157.86 }, { name: 'Cape Town', country: 'South Africa', lat: -33.92, lon: 18.42 },
];

let root, scene, mini = null, grid = null, cities = [], alerts = null, radar = null, radarCanvas = null;
let playing = false, playTimer = 0, timeIdx = 0, bound = false, unbinds = [], popup = null, radarLoading = false;

const density = () => settings.get('gridDensity');
function gridPoints() {
    const out = [];
    const latStep = density() === 'eco' ? 30 : 15, lonStep = density() === 'eco' ? 30 : 15;
    for (let la = -75; la <= 75; la += latStep) for (let lo = -180; lo < 180; lo += lonStep) out.push([la, lo]);
    return out;
}

/* ====================== full view ====================== */
export async function show() {
    if (!root) mount();
    scene.setActive(true);
    if (!grid) { loadGrid(); loadCities(); }
    syncToggles();
}
export function hide() { stopPlay(); scene?.setActive(false); closePopup(); }

function mount() {
    root = $('#view-globe');
    root.classList.add('view--globe');
    root.innerHTML = `<div class="globe">
      <div class="globe__stage" data-stage>
        <div class="globe__progress" data-progress><span class="spinner" aria-hidden="true"></span> <span data-progress-label></span></div>
        <div class="globe__top">
          <div class="globe__search search"><div class="search__box">${ui('target')}<input class="search__input" type="search" placeholder="${esc(t('globe.search', 'Fly to a place…'))}" aria-label="${esc(t('globe.search', 'Fly to a place…'))}" autocomplete="off"><div class="search__list" role="listbox" hidden></div></div></div>
          <div class="row-flex">
            <button class="btn btn--sm" type="button" data-toggle="panel" aria-expanded="${window.innerWidth > 760}" aria-controls="globe-panel">${ui('layers')} <span>${esc(t('globe.layers', 'Layers'))}</span></button>
            <button class="icon-btn" type="button" data-act="home" aria-label="${esc(t('globe.reset', 'Reset view'))}" title="${esc(t('globe.reset', 'Reset view'))}">${ui('home')}</button>
          </div>
        </div>
        <aside class="globe__panel glass ${window.innerWidth > 760 ? 'is-open' : ''}" id="globe-panel" aria-label="${esc(t('globe.layers', 'Layers'))}">
          <div class="eyebrow">${esc(t('globe.layer', 'Weather layer'))}</div>
          <div class="layer-list" role="radiogroup" aria-label="${esc(t('globe.layer', 'Weather layer'))}">${Object.entries(LAYERS).map(([k, L]) => `<button type="button" role="radio" class="layer" data-layer="${k}" aria-checked="false">${ui(LAYER_ICON[k])}<span>${esc(t('layer.' + k, L.label))}</span></button>`).join('')}</div>
          <div class="legend" data-legend></div>
          <p class="dim legend__note" data-note></p>
          <div class="eyebrow" style="margin-top:8px">${esc(t('globe.overlays', 'Overlays'))}</div>
          <div class="toggles">
            ${toggle('particles', 'wind', t('globe.particles', 'Wind particles'))}
            ${toggle('cities', 'pin', t('globe.cities', 'City markers'))}
            ${toggle('storms', 'alert', t('globe.storms', 'Forecast storms'))}
            ${toggle('alerts', 'shield', t('globe.alerts', 'Official alerts (US)'))}
            ${toggle('radar', 'radar', t('globe.radar', 'Radar (observed)'))}
            ${toggle('rotate', 'play', t('globe.rotate', 'Auto-rotate'))}
            ${toggle('labels', 'list', t('globe.labels', 'Labels'))}
          </div>
          <p class="dim legend__note" data-radar-note hidden></p>
        </aside>
        <div class="globe__pop" data-pop hidden></div>
        <div class="globe__timeline glass">
          <button class="icon-btn" type="button" data-act="play" aria-label="${esc(t('globe.play', 'Play timeline'))}" aria-pressed="false">${ui('play')}</button>
          <div class="tl"><div class="tl__labels"><span data-tl-past>${esc(t('globe.past', 'past 24 h · analysis'))}</span><span data-tl-time class="tl__time">—</span><span data-tl-future>${esc(t('globe.forecast', 'forecast +4 days'))}</span></div>
          <input class="range tl__range" type="range" min="0" max="10" step="0.01" value="0" aria-label="${esc(t('globe.timeline', 'Timeline'))}" data-range></div>
          <div class="tl__meta mono" data-tl-meta></div>
        </div>
      </div></div>`;

    scene = createGlobe($('[data-stage]', root), {
        canvasHost: $('[data-stage]', root), eco: state.power === 'eco', autoRotate: settings.get('globeAutoRotate'), particles: settings.get('windParticles'),
        getTime: () => (grid ? grid.times[Math.round(timeIdx)] * 1000 : Date.now()),
        onProgress: (p) => { const el = $('[data-progress-label]', root); if (el) el.textContent = t('globe.textures', 'Loading Earth textures {p}%', { p: Math.round(p * 100) }); if (p >= 1) $('[data-progress]', root)?.remove(); },
        onTextureFail: () => { $('[data-progress]', root)?.remove(); toast(t('globe.texFail', 'Earth textures unavailable — showing simplified globe')); },
        onPick: (ll, e) => openPopup(ll, e),
        onMarkerClick: (data, ll) => {
            if (data && data.name) { scene.flyTo(ll.lat, ll.lon, 2.3); openPopup(ll, null, data); }
            else if (data && data.event) openPopup(ll, null, null, data);
            else if (data && data.code != null) openPopup(ll, null, null, { event: t('globe.storm', 'Thunderstorm'), severity: 'forecast', headline: t('globe.stormNote', 'Forecast thunderstorm cell (model) — not an observation or warning.') });
        },
    });
    scene.setLayer(settings.get('globeLayer'));
    setLocationMarker();
    wire();
    if (state.location) scene.flyTo(state.location.latitude, state.location.longitude, 3.0);
    unbinds.push(bus.on('location', () => setLocationMarker()), bus.on('weather', () => setLocationMarker()), bus.on('locale', () => { const sel = $('.layer[aria-checked="true"]'); if (sel) paintLegend(sel.dataset.layer); }));
}

const LAYER_ICON = { temp: 'thermo', precip: 'droplet', wind: 'wind', pressure: 'gauge', humidity: 'droplet', clouds: 'cloudPct', visibility: 'eye' };
const toggle = (id, icon, label) => `<label class="tg"><input type="checkbox" data-toggle="${id}"><span class="tg__label">${ui(icon)}${esc(label)}</span><span class="switch" aria-hidden="true"></span></label>`;

function wire() {
    if (bound) return; bound = true;
    root.addEventListener('click', (e) => {
        const b = e.target.closest('button, .layer'); if (!b) return;
        if (b.dataset.layer) { settings.set('globeLayer', b.dataset.layer); }
        if (b.dataset.act === 'play') togglePlay();
        if (b.dataset.act === 'home') { if (state.location) scene.flyTo(state.location.latitude, state.location.longitude, 2.6); else scene.flyTo(20, 0, 3.1); }
        if (b.dataset.toggle === 'panel') { const p = $('#globe-panel'); const open = p.classList.toggle('is-open'); b.setAttribute('aria-expanded', String(open)); }
        if (b.dataset.act === 'fly') { const lat = +b.dataset.lat, lon = +b.dataset.lon; scene.flyTo(lat, lon, 2.3); }
        if (b.dataset.act === 'forecast-here') forecastHere(+b.dataset.lat, +b.dataset.lon);
        if (b.dataset.act === 'assistant') openAssistant();
    });
    root.addEventListener('change', (e) => {
        const c = e.target.closest('input[data-toggle]'); if (!c) return;
        const on = c.checked;
        switch (c.dataset.toggle) {
            case 'particles': settings.set('windParticles', on); scene.setParticles(on); break;
            case 'cities': if (on && !cities.length) loadCities(); scene.setCities(on ? cities : []); break;
            case 'storms': scene.setStorms(on); break;
            case 'alerts': if (on) loadAlerts(); else { scene.setAlerts([]); } break;
            case 'radar': if (on) loadRadar(); else { scene.setRadarAtlas(null); } break;
            case 'rotate': settings.set('globeAutoRotate', on); scene.setAutoRotate(on); break;
            case 'labels': scene.setLabels(on); break;
        }
        c.closest('.tg')?.classList.toggle('is-on', on);
    });
    const range = $('[data-range]', root);
    range.addEventListener('input', () => { stopPlay(); setTime(+range.value); });
    range.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); togglePlay(); } });
    settings.onChange('globeLayer', (k) => { scene.setLayer(k); syncLayer(); });
    settings.onChange('windParticles', (v) => scene.setParticles(v));
    settings.onChange('globeAutoRotate', (v) => scene.setAutoRotate(v));
    settings.onChange('gridDensity', () => { grid = null; loadGrid(); });
    // fly-to search
    const input = $('.globe__search input', root), list = $('.search__list', root);
    let seq = 0, timer = 0;
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => {
        const q = input.value.trim(); if (q.length < 2) { list.hidden = true; return; }
        const my = ++seq; list.hidden = false; list.innerHTML = `<div class="search__status"><span class="spinner" aria-hidden="true"></span></div>`;
        try { const res = await searchPlaces(q); if (my !== seq) return; list.innerHTML = res.map(p => `<button type="button" class="search__item" data-lat="${p.latitude}" data-lon="${p.longitude}">${ui('pin')}<span class="search__item-main"><span class="search__item-name">${esc(p.name)}</span><span class="search__item-sub">${esc([p.admin1, p.country].filter(Boolean).join(', '))}</span></span></button>`).join('') || `<div class="search__status">${esc(t('search.none', 'No places found'))}</div>`; }
        catch { list.innerHTML = `<div class="search__status">${esc(t('search.error', 'Search is unavailable right now.'))}</div>`; }
    }, 220); });
    list.addEventListener('click', (e) => { const b = e.target.closest('[data-lat]'); if (!b) return; scene.flyTo(+b.dataset.lat, +b.dataset.lon, 2.3); list.hidden = true; input.value = ''; input.blur(); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { list.hidden = true; input.blur(); } });
}

function syncToggles() {
    const map = { particles: settings.get('windParticles'), cities: cities.length > 0, storms: !!scene?.stormsOn, alerts: false, radar: !!radarCanvas, rotate: settings.get('globeAutoRotate'), labels: scene?.labelsOn !== false };
    $$('input[data-toggle]', root).forEach(c => { if (c.dataset.toggle in map) c.checked = !!map[c.dataset.toggle]; });
    syncLayer();
}
function syncLayer() {
    const key = settings.get('globeLayer');
    $$('.layer', root).forEach(b => b.setAttribute('aria-checked', String(b.dataset.layer === key)));
    paintLegend(key);
}
function paintLegend(key) {
    const L = LAYERS[key];
    $('[data-legend]', root).innerHTML = `<div class="legend__bar" style="background:linear-gradient(90deg, ${L.stops.map(([p, c]) => `${c} ${p * 100}%`).join(',')})"></div><div class="legend__ticks">${legendTicks(key).map(([v, l]) => `<span class="num">${l}</span>`).join('')}</div><div class="legend__unit dim">${esc(L.unit)}</div>`;
    $('[data-note]', root).textContent = t('globe.note', 'Sampled from {n} points every 15° (6-hourly), interpolated in between — model {kind}, not measurements.', { n: grid?.points.length ?? '…', kind: timeIdx * (grid?.stepHours || 6) < 24 ? 'analysis' : 'forecast' });
}

/* ---------- data ---------- */
async function loadGrid() {
    try {
        const key = 'grid:' + density();
        grid = fresh(key, 60 * 60000);
        if (!grid) { grid = await fetchGrid(gridPoints()); cacheSet(key, grid); }
        if (!scene) return;
        scene.setGrid(grid); paintLegend(settings.get('globeLayer'));
        const range = $('[data-range]', root); range.max = String(grid.times.length - 1);
        setTime(nearestNow());
        $('[data-progress]', root)?.remove();
    } catch (e) {
        $('[data-progress]', root)?.remove();
        const msg = e.offline ? t('globe.offline', 'Offline — global layers unavailable') : t('globe.gridFail', 'Global weather layers are unavailable right now.');
        const note = $('[data-note]', root); if (note) note.textContent = msg; else toast(msg);
    }
}
function nearestNow() {
    if (!grid) return 0;
    const now = Date.now() / 1000; let best = 0, bd = Infinity;
    grid.times.forEach((tt, i) => { const d = Math.abs(tt - now); if (d < bd) { bd = d; best = i; } });
    return best;
}
async function loadCities() {
    try { const res = await fetchMultiCurrent(CITIES); cities = CITIES.map((c, i) => ({ ...c, ...res.find(r => Math.abs(r.latitude - c.lat) < 0.05 && Math.abs(r.longitude - c.lon) < 0.05) })); scene?.setCities(cities); const c = $('input[data-toggle="cities"]', root); if (c && !c.checked && cities.length) { c.checked = true; c.closest('.tg')?.classList.add('is-on'); } }
    catch { /* city markers stay empty — the view still works */ }
}
let alertsBusy = false;
async function loadAlerts() {
    if (alerts || alertsBusy) return; alertsBusy = true;
    const note = $('[data-radar-note]', root); note.hidden = false; note.textContent = t('globe.alertsLoading', 'Downloading official NWS alerts (US only, ~3 MB)…');
    try { alerts = await fetchActiveAlerts(); scene.setAlerts(alerts); note.textContent = t('globe.alertsNote', '{n} active official alerts (US only). Polygons are NWS warning areas.', { n: alerts.length }); }
    catch { note.textContent = t('globe.alertsFail', 'NWS alerts are unavailable right now.'); }
    alertsBusy = false;
}
async function loadRadar() {
    if (radarCanvas) { scene.setRadarAtlas(radarCanvas); return; }
    if (radarLoading) return; radarLoading = true;
    const note = $('[data-radar-note]', root); note.hidden = false; note.textContent = t('globe.radarLoading', 'Loading latest observed radar tiles…');
    try {
        radar = radar || await fetchRadar();
        const latest = radar.frames.filter(f => f.kind === 'past').pop();
        if (!latest) throw new Error('no frames');
        radarCanvas = await buildAtlas(radar.host, latest.path, 3);
        scene.setRadarAtlas(radarCanvas);
        note.textContent = t('globe.radarNote', 'Radar: latest OBSERVED frame from RainViewer ({time}). Animated radar lives in the Radar view.', { time: new Date(latest.time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) });
    } catch { note.textContent = t('globe.radarFail', 'Radar tiles are unavailable right now.'); }
    radarLoading = false;
}
/** Load a whole world zoom level of tiles into one canvas (Web-Mercator atlas). */
export function buildAtlas(host, path, zoom) {
    const n = 2 ** zoom, size = 256, c = document.createElement('canvas'); c.width = n * size; c.height = n * size; const g = c.getContext('2d');
    const jobs = [];
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) jobs.push([x, y]);
    let done = 0;
    return Promise.all(jobs.map(([x, y]) => new Promise((res) => { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { g.drawImage(img, x * size, y * size); done++; optsProgress(done, jobs.length); res(); }; img.onerror = () => res(); img.src = radarTileUrl(host, path, zoom, x, y); }))).then(() => c);
}
function optsProgress(d, n) { const el = $('[data-radar-note]', root); if (el && !el.hidden && radarLoading) el.textContent = t('globe.radarLoading', 'Loading latest observed radar tiles…') + ` ${Math.round(d / n * 100)}%`; }
function setLocationMarker() { scene?.setLocation(state.location?.latitude, state.location?.longitude); }

/* ---------- timeline ---------- */
function setTime(idx) {
    timeIdx = idx; scene?.setTime(idx);
    if (!grid) return;
    const range = $('[data-range]', root); if (+range.value !== idx) range.value = String(idx);
    const tt = grid.times[Math.round(idx)] * 1000, d = new Date(tt);
    const now = Date.now() / 1000, diffH = Math.round((grid.times[Math.round(idx)] - now) / 3600);
    $('[data-tl-time]', root).textContent = d.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit', day: 'numeric' });
    $('[data-tl-meta]', root).textContent = (diffH <= 0 ? t('globe.ago', '{h} h ago · model analysis', { h: -diffH }) : t('globe.ahead', 'in {h} h · forecast', { h: diffH })) + ' · ' + t('globe.yourTime', 'your local time');
}
function togglePlay() {
    if (playing) { stopPlay(); return; }
    playing = true; const b = $('[data-act="play"]', root); b.innerHTML = ui('pause'); b.setAttribute('aria-pressed', 'true'); b.setAttribute('aria-label', t('globe.pause', 'Pause timeline'));
    if (!grid) return stopPlay();
    if (timeIdx >= grid.times.length - 1.01) setTime(nearestNow());
    const step = () => { if (!playing) return; const next = timeIdx + 0.25; if (next >= grid.times.length - 1) { setTime(grid.times.length - 1); return stopPlay(); } setTime(next); playTimer = setTimeout(step, 120); };
    playTimer = setTimeout(step, 120);
}
function stopPlay() {
    playing = false; clearTimeout(playTimer);
    const b = $('[data-act="play"]', root); if (b) { b.innerHTML = ui('play'); b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', t('globe.play', 'Play timeline')); }
}

/* ---------- point inspection ---------- */
function openPopup(ll, e, city, alert) {
    popup?.remove();
    const box = $('[data-pop]', root);
    const rows = [];
    if (grid) {
        for (const [k, L] of Object.entries(LAYERS)) {
            const v = makeSampler(grid, L.key, timeIdx)(ll.lat, ll.lon);
            rows.push(`<div class="pop__row"><span>${esc(t('layer.' + k, L.label))}</span><b class="num">${v == null ? '—' : fmtVal(k, v)}</b></div>`);
        }
        const code = makeSampler(grid, 'code', timeIdx)(ll.lat, ll.lon);
        if (code != null) rows.unshift(`<div class="pop__row pop__row--big"><span>${weatherIcon(code, true, 'wx-sm')} ${esc(weatherDescription(code))}</span><b class="num">${esc(t('globe.model', 'model'))}</b></div>`);
    }
    const title = city ? `${esc(city.name)} · ${esc(city.country)}` : alert ? esc(alert.event) : `${ll.lat.toFixed(2)}°, ${ll.lon.toFixed(2)}°`;
    const sub = city ? `${city.temp != null ? Math.round(city.temp) + '°C' : ''} ${city.temp != null ? esc(weatherDescription(city.code)) : ''}` : alert ? `<span class="chip chip--sev">${esc(alert.severity)}</span> ${esc(alert.headline)}` : t('globe.gridPoint', 'Forecast grid point — interpolated, not a station');
    box.innerHTML = `<div class="pop glass glass--strong"><div class="pop__head"><b>${title}</b><button class="icon-btn icon-btn--sm" type="button" data-act="close-pop" aria-label="${esc(t('a.close', 'Close'))}">${ui('close')}</button></div><div class="dim pop__sub">${sub}</div>${rows.length ? `<div class="pop__rows">${rows.join('')}</div>` : `<p class="dim">${esc(t('globe.noGrid', 'Layer data not loaded yet.'))}</p>`}<div class="row-flex">${!city && !alert ? `<button class="btn btn--sm" type="button" data-act="forecast-here" data-lat="${ll.lat.toFixed(3)}" data-lon="${ll.lon.toFixed(3)}">${ui('calendar')} ${esc(t('globe.forecastHere', 'Forecast here'))}</button>` : ''}${city ? `<button class="btn btn--sm" type="button" data-act="forecast-here" data-lat="${city.lat}" data-lon="${city.lon}">${ui('calendar')} ${esc(t('globe.forecastHere', 'Forecast here'))}</button>` : ''}<button class="btn btn--sm" type="button" data-act="assistant">${ui('chat')} ${esc(t('assistant.ask', 'Ask'))}</button></div></div>`;
    box.hidden = false;
    box.querySelector('[data-act="close-pop"]').addEventListener('click', closePopup);
    if (e && window.innerWidth > 900) { const r = $('[data-stage]', root).getBoundingClientRect(); box.style.left = Math.min(r.width - 300, Math.max(8, e.clientX - r.left + 12)) + 'px'; box.style.top = Math.max(8, e.clientY - r.top - 20) + 'px'; }
    else { box.style.left = ''; box.style.top = ''; }
    popup = box;
}
function closePopup() { if (popup) { popup.hidden = true; popup.innerHTML = ''; popup = null; } }
function fmtVal(k, v) {
    switch (k) { case 'temp': return `${Math.round(v)}°C`; case 'precip': return `${v.toFixed(1)} mm`; case 'wind': return `${Math.round(v)} km/h`; case 'pressure': return `${Math.round(v)} hPa`; case 'humidity': case 'clouds': return `${Math.round(v)}%`; case 'visibility': return `${v.toFixed(0)} km`; default: return String(v); }
}
async function forecastHere(lat, lon) {
    let place = { latitude: lat, longitude: lon, name: `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`, label: `${lat.toFixed(2)}°, ${lon.toFixed(2)}°`, source: 'search' };
    try { const r = await reverseGeocode(lat, lon); if (r) place = { ...r, latitude: lat, longitude: lon, label: [r.name, r.admin1, r.country].filter(Boolean).join(', '), source: 'search' }; } catch { /* keep coordinates */ }
    pushRecent({ ...place, id: `${lat.toFixed(2)},${lon.toFixed(2)}` });
    closePopup(); loadPlace(place);
}

/* ====================== dashboard mini globe ====================== */
export function mountMini(container, { lat, lon } = {}) {
    const s = createGlobe(container, { mini: true, eco: state.power === 'eco', autoRotate: true, particles: false, canvasHost: container });
    if (grid) s.setGrid(grid); else loadGrid().then(() => s.setGrid(grid));
    s.setLayer(settings.get('globeLayer')); s.setLocation(lat, lon);
    if (lat != null) s.flyTo(lat, lon, 2.9);
    const unsub = settings.onChange('globeLayer', (k) => s.setLayer(k));
    const u2 = bus.on('location', (l) => s.setLocation(l?.latitude, l?.longitude));
    return { destroy() { unsub(); u2(); s.destroy(); }, scene: s };
}
