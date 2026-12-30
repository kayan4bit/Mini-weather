/**
 * radar.js — precipitation radar on a slippy map. Past frames are OBSERVED
 * Doppler composites (RainViewer, ~10 min cadence); "nowcast" frames are
 * RainViewer's short extrapolation and are labelled as such.
 */
import { $, esc, toast } from '../core/dom.js';
import { state, bus } from '../core/store.js';
import { t } from '../core/i18n.js';
import { settings } from '../core/settings.js';
import { ui } from '../icons.js';
import { SlippyMap } from '../ui/slippy.js';
import { fetchRadar } from '../data/radar.js';

let root, map, radar, idx = 0, playing = false, timer = 0, bound = false, unbinds = [];

/** CARTO dark basemap — key-free, CORS-open raster tiles (data © OpenStreetMap
 *  contributors ODbL, tiles © CARTO). Replaced tile.openstreetmap.org, whose tile
 *  policy answers 403 to browser traffic. */
export const baseTile = (z, x, y) => `https://basemaps.cartocdn.com/dark_all/${z}/${x}/${y}.png`;
export const overlayTile = (z, x, y, frame) => (frame ? `${radar.host}${frame.path}/256/${z}/${x}/${y}/2/1_1.png` : null);

export async function show() {
    if (!root) mount();
    map.resize(); map.setMarker(state.location?.latitude, state.location?.longitude, t('radar.you', 'You')); map.startPulse();
    if (!radar) await load();
}
export function hide() { stopPlay(); map?.stopPulse(); }

function mount() {
    root = $('#view-radar');
    root.innerHTML = `
      <div class="view__head"><div><h2 class="view__title">${esc(t('radar.title', 'Precipitation radar'))}</h2><p class="view__sub">${esc(t('radar.sub', 'Real Doppler radar composites, updated about every 10 minutes. Frames marked “nowcast” are RainViewer’s short-range extrapolation, not measurements. Blank areas have no radar coverage.'))}</p></div>
        <div class="view__tools"><label class="row-flex"><span class="eyebrow">${esc(t('radar.opacity', 'Radar opacity'))}</span><input class="range" type="range" min="0" max="1" step="0.05" value="0.8" data-opacity aria-label="${esc(t('radar.opacity', 'Radar opacity'))}" style="width:120px"></label><button class="btn btn--sm" type="button" data-act="locate">${ui('locate')} ${esc(t('radar.center', 'Center on me'))}</button><button class="btn btn--sm" type="button" data-act="latest">${ui('target')} ${esc(t('radar.latest', 'Latest'))}</button></div></div>
      <div class="radar-map"><canvas tabindex="0" role="application" aria-label="${esc(t('radar.aria', 'Radar map. Drag to pan, scroll or pinch to zoom, arrow keys pan, plus and minus zoom.'))}"></canvas>
        <div class="radar-map__zoom"><button class="icon-btn" type="button" data-act="in" aria-label="${esc(t('map.zoomIn', 'Zoom in'))}">${ui('plus')}</button><button class="icon-btn" type="button" data-act="out" aria-label="${esc(t('map.zoomOut', 'Zoom out'))}">${ui('minus')}</button></div>
        <div class="radar-map__legend"><span data-frame-kind>${esc(t('radar.observed', 'Observed'))}</span><div class="bar"></div><span>${esc(t('radar.legend', 'light → heavy precipitation'))}</span></div>
        <div class="radar-map__attr">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors · <a href="https://carto.com/attributions/" target="_blank" rel="noopener noreferrer">CARTO</a> · <a href="https://www.rainviewer.com/" target="_blank" rel="noopener noreferrer">RainViewer</a></div>
      </div>
      <div class="radar-timeline glass">
        <button class="icon-btn" type="button" data-act="play" aria-label="${esc(t('radar.play', 'Play radar loop'))}" aria-pressed="false">${ui('play')}</button>
        <div><input class="range" type="range" min="0" max="0" step="1" value="0" data-range aria-label="${esc(t('radar.timeline', 'Radar timeline'))}"><div class="radar-timeline__labels"><span data-first>—</span><span class="radar-timeline__now" data-now>—</span><span data-last>—</span></div></div>
        <div class="seg" role="group" aria-label="${esc(t('radar.speed', 'Loop speed'))}">${[['slow', '0.5×'], ['normal', '1×'], ['fast', '2×']].map(([k, l]) => `<button type="button" data-speed="${k}" aria-pressed="${k === 'normal'}">${l}</button>`).join('')}</div>
      </div>
      <p class="dim" style="margin-top:8px">${esc(t('radar.note', 'Tiles are fetched by your browser directly from CARTO and RainViewer (map data © OpenStreetMap contributors). The map is not a weather warning — for official warnings see the Alerts bell.'))}</p>`;
    map = new SlippyMap($('.radar-map canvas', root), { center: [state.location?.latitude ?? 30, state.location?.longitude ?? 10], zoom: state.location ? 5 : 3, minZoom: 2, maxZoom: 8, base: baseTile, overlay: overlayTile, overlayOpacity: 0.8 });
    wire();
    unbinds.push(bus.on('location', (l) => map.setMarker(l?.latitude, l?.longitude, t('radar.you', 'You'))));
}

function wire() {
    if (bound) return; bound = true;
    root.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.act === 'play') togglePlay();
        if (b.dataset.act === 'in') map.setZoom(map.zoom + 1);
        if (b.dataset.act === 'out') map.setZoom(map.zoom - 1);
        if (b.dataset.act === 'latest') { stopPlay(); setFrame(lastPast()); }
        if (b.dataset.act === 'locate') { if (state.location) map.setCenter(state.location.latitude, state.location.longitude, Math.max(map.zoom, 6)); else toast(t('radar.noLocation', 'Search a place first')); }
        if (b.dataset.speed) { speed = b.dataset.speed; $$('[data-speed]', root).forEach(x => x.setAttribute('aria-pressed', String(x === b))); if (playing) { stopPlay(); togglePlay(); } }
    });
    $('[data-range]', root).addEventListener('input', (e) => { stopPlay(); setFrame(+e.target.value); });
    $('[data-opacity]', root).addEventListener('input', (e) => { map.overlayOpacity = +e.target.value; map.draw(); });
}
let speed = 'normal';
const $$ = (s, r = root) => Array.from(r.querySelectorAll(s));

async function load() {
    const now = $('[data-now]', root); now.textContent = t('radar.loading', 'Loading radar frames…');
    try {
        radar = await fetchRadar();
        const range = $('[data-range]', root); range.max = String(radar.frames.length - 1);
        const fmt = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
        $('[data-first]', root).textContent = radar.frames.length ? fmt(radar.frames[0].time) : '—';
        $('[data-last]', root).textContent = radar.frames.length ? fmt(radar.frames[radar.frames.length - 1].time) : '—';
        setFrame(lastPast());
    } catch (e) {
        now.textContent = e.offline ? t('radar.offline', 'Offline — radar unavailable') : t('radar.fail', 'Radar service is unavailable right now.');
    }
}
const lastPast = () => { let i = 0; radar.frames.forEach((f, k) => { if (f.kind === 'past') i = k; }); return i; };

function setFrame(i) {
    if (!radar?.frames.length) return;
    idx = Math.max(0, Math.min(radar.frames.length - 1, i));
    const f = radar.frames[idx];
    map.setFrame(f);
    const range = $('[data-range]', root); if (+range.value !== idx) range.value = String(idx);
    const now = $('[data-now]', root);
    const ago = Math.round((Date.now() - f.time) / 60000), ahead = Math.round((f.time - Date.now()) / 60000);
    now.textContent = `${new Date(f.time).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })} · ${f.kind === 'past' ? t('radar.observedAgo', 'observed {n} min ago', { n: ago }) : t('radar.nowcastIn', 'nowcast · in {n} min', { n: ahead })}`;
    now.classList.toggle('is-nowcast', f.kind === 'nowcast');
    $('[data-frame-kind]', root).textContent = f.kind === 'past' ? t('radar.observed', 'Observed') : t('radar.nowcast', 'Nowcast (model)');
    $('[data-frame-kind]', root).style.color = f.kind === 'past' ? 'var(--ok)' : 'var(--warn)';
}
function togglePlay() {
    if (playing) return stopPlay();
    if (!radar?.frames.length) return;
    playing = true; const b = $('[data-act="play"]', root); b.innerHTML = ui('pause'); b.setAttribute('aria-pressed', 'true'); b.setAttribute('aria-label', t('radar.pause', 'Pause radar loop'));
    const ms = speed === 'slow' ? 1100 : speed === 'fast' ? 280 : 550;
    if (idx >= lastPast()) setFrame(0);
    const step = () => { if (!playing) return; const next = idx + 1; setFrame(next > lastPast() ? 0 : next); timer = setTimeout(step, idx === lastPast() ? ms * 3 : ms); };
    timer = setTimeout(step, ms);
}
function stopPlay() {
    playing = false; clearTimeout(timer);
    const b = root && $('[data-act="play"]', root); if (b) { b.innerHTML = ui('play'); b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', t('radar.play', 'Play radar loop')); }
}
