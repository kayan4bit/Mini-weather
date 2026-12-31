/**
 * app.js — BloodyWeather boot: applies preferences, wires the header, the
 * router, location loading, consent, notifications, UI sound effects and the
 * service worker. Views are lazy-loaded modules (see core/router.js).
 */
import { sfx } from './audio/sfx.js';
import { settings } from './core/settings.js';
import { state, setState, bus } from './core/store.js';
import { $, $$, esc, toast, prefersReducedMotion } from './core/dom.js';
import { t, setLocale, detectLocale } from './core/i18n.js';
import { consentState, grantConsent, denyConsent } from './core/storage.js';
import { provider } from './data/providers.js';
import { engine } from './blood.js';
import { reverseGeocode, ipLocate } from './data/geocoding.js';
import { start as startRouter, register, go } from './core/router.js';
import { initHeader, setAlertBadge } from './ui/header.js';
import * as fav from './favorites.js';
import { locWallClock, fmtClock } from './core/format.js';
import { ui } from './icons.js';
import { evaluate as evaluateNotifications } from './ui/notify.js';

const de = document.documentElement;
const mqLight = window.matchMedia('(prefers-color-scheme: light)');
let header, refreshTimer = null, loadSeq = 0;
const lazy = {};

/* ---------------- preferences → DOM ---------------- */
const isLight = () => { const p = settings.get('theme'); return p === 'light' || (p === 'auto' && mqLight.matches); };
function applyTheme() {
    const light = isLight();
    de.setAttribute('data-theme', light ? 'light' : 'dark');
    $$('meta[name="theme-color"]').forEach(m => m.setAttribute('media', m.content.toLowerCase() === '#f7f0ee' ? '(prefers-color-scheme: light)' : '(prefers-color-scheme: dark)'));
}
function autoEco() {
    const nav = navigator;
    return prefersReducedMotion() || (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4) || !!nav.connection?.saveData;
}
function applyPower() {
    const mode = settings.get('powerMode');
    const eco = mode === 'eco' || (mode === 'auto' && autoEco());
    de.setAttribute('data-motion', eco ? 'off' : 'on');
    if (state.power !== (eco ? 'eco' : 'full')) setState({ power: eco ? 'eco' : 'full' });
}
function applyContrast() { de.setAttribute('data-contrast', settings.get('highContrast') ? 'high' : 'normal'); } // "normal" = explicit user choice, overrides the OS prefers-contrast hint
function applyGlass() { if (settings.get('glass')) de.removeAttribute('data-glass'); else de.setAttribute('data-glass', 'off'); }
function applyAll() {
    applyTheme();
    de.setAttribute('data-accent', settings.get('accent'));
    de.setAttribute('data-font', settings.get('fontSize'));
    applyContrast(); applyGlass();
    applyPower();
}
settings.onChange('*', (k) => {
    switch (k) {
        case '*': applyAll(); break;
        case 'theme': applyTheme(); break;
        case 'accent': de.setAttribute('data-accent', settings.get('accent')); break;
        case 'fontSize': de.setAttribute('data-font', settings.get('fontSize')); break;
        case 'highContrast': applyContrast(); break;
        case 'glass': applyGlass(); break;
        case 'powerMode': applyPower(); break;
        case 'locale': setLocale(detectLocale()); break;
        case 'refreshMinutes': scheduleRefresh(); break;
        case 'uiSfx': sfx.setEnabled(settings.get('uiSfx')); break;
        case 'soundVolume': sfx.setVolume(settings.get('soundVolume')); break;
        default: break;
    }
    bus.emit('pref', k);
});
/* ---------------- location & data ---------------- */
export async function loadPlace(place, { force = false } = {}) {
    const my = ++loadSeq;
    setState({ location: place, loading: true, error: null });
    fav.setLastPlace({ ...place, latitude: +place.latitude.toFixed(3), longitude: +place.longitude.toFixed(3) });
    try {
        const r = await provider.load(place, { force });
        if (my !== loadSeq) return;
        setState({
            loading: false, error: null, weather: r.weather, airQuality: r.air, history: r.history, officialAlerts: r.officialAlerts, advisories: r.advisories,
            sources: r.sources, spread: r.spread, primaryId: r.primaryId, stale: !!r.stale, offline: !!r.offline, errors: r.errors || [], fetchedAt: r.fetchedAt,
        });
        updateTitle(r.weather);
        evaluateNotifications(r, place.label || place.name);
        if (r.stale) toast(t('load.stale', 'Could not refresh — showing saved data'));
        scheduleRefresh();
    } catch (e) {
        if (my !== loadSeq) return;
        setState({ loading: false, error: e.message === 'ALL_SOURCES_DOWN' ? 'down' : 'error', errors: e.errors || [], stale: !!state.weather });
    }
}
function updateTitle(w) {
    const name = state.location?.label || state.location?.name || '';
    document.title = t('title.temp', '{t}° {cond} · {place} · BloodyWeather', { t: Math.round(w.current.temp), cond: w.current.description, place: name });
}
function scheduleRefresh() {
    clearTimeout(refreshTimer);
    const min = settings.get('refreshMinutes');
    if (!min || !state.location) return;
    refreshTimer = setTimeout(async () => { if (state.online && !document.hidden) { await loadPlace(state.location); } else scheduleRefresh(); }, Math.max(5, min) * 60000);
}

async function ipFallback(reason) {
    toast(reason);
    if (!settings.get('ipFallback')) return; // opt-in only: no IP lookup without the user's explicit choice
    try {
        const p = await ipLocate();
        if (!p) { toast(t('locate.ipFailed', 'Could not estimate your location — search for a place instead')); return; }
        toast(t('locate.ipUsed', 'Using your approximate location (city-level, from your IP)'));
        fav.pushRecent({ ...p, id: `${p.latitude.toFixed(2)},${p.longitude.toFixed(2)}` });
        loadPlace(p);
    } catch { toast(t('locate.ipFailed', 'Could not estimate your location — search for a place instead')); }
}

function locate() {
    if (!navigator.geolocation) { ipFallback(t('locate.unsupported', 'Geolocation is not available in this browser')); return; }
    toast(t('locate.asking', 'Requesting your position…'));
    // The fix resolves a place name and queries the weather APIs. Coordinates are
    // rounded to ≈110 m before any request, and only a rounded copy is stored —
    // only with storage consent. An IP-based city-level estimate is opt-in
    // (settings → privacy → approximate location by IP) and clearly labelled.
    navigator.geolocation.getCurrentPosition(async (pos) => {
        const lat = pos.coords.latitude, lon = pos.coords.longitude;
        let place = { latitude: lat, longitude: lon, name: t('locate.here', 'My location'), admin1: '', country: '', label: t('locate.here', 'My location'), source: 'gps' };
        try { const r = await reverseGeocode(lat, lon); if (r) place = { ...r, latitude: lat, longitude: lon, label: [r.name, r.admin1, r.country].filter(Boolean).join(', '), source: 'gps' }; } catch { /* keep generic label */ }
        fav.pushRecent({ ...place, id: `${lat.toFixed(2)},${lon.toFixed(2)}` });
        loadPlace(place);
    }, (err) => {
        const reason = err.code === 1
            ? t('locate.denied', 'Location permission denied — search for a place instead')
            : t('locate.failed', 'Could not determine your location — search for a place instead or try again');
        if (err.code === 1) ipFallback(reason + (settings.get('ipFallback') ? '' : ' · ' + t('locate.ipHint', 'approximate IP location is off in Settings → Privacy')));
        else ipFallback(reason);
    }, { timeout: 10000, maximumAge: 300000, enableHighAccuracy: false });
}

/* ---------------- shared clock (1 Hz) ---------------- */
setInterval(() => bus.emit('tick', Date.now()), 1000);
/** Keep an element showing the location's wall clock. Returns an unbind fn. */
export function bindClock(el, offsetSecFn) {
    const paint = () => { const off = offsetSecFn(); if (off == null) { el.textContent = '—'; return; } el.textContent = fmtClock(locWallClock(off).slice(11, 16)); };
    paint();
    const off = bus.on('tick', paint);
    return () => off();
}

/* ---------------- overlays (lazy) ---------------- */
export async function openAssistant() { lazy.assistant ??= await import('./ui/assistant.js'); lazy.assistant.toggle(true); }
export async function openSettings(section) { lazy.settings ??= await import('./views/settings.js'); lazy.settings.open(section); }
export async function openAlerts() { lazy.alerts ??= await import('./ui/alerts-modal.js'); lazy.alerts.open(); }

/* ---------------- consent ---------------- */
function initConsent() {
    const box = $('#consent');
    if (consentState() !== 'ask') return;
    setTimeout(() => {
        if (consentState() !== 'ask') return;
        $('#consent-title').textContent = t('consent.title', 'Private by default.');
        $('#consent-body').textContent = t('consent.body', 'BloodyWeather uses no cookies, no tracking and no analytics. May this device remember your settings, favorites and the last weather? It stays in this browser only.');
        $('#consent-yes').textContent = t('consent.yes', 'Remember me');
        $('#consent-no').textContent = t('consent.no', 'Store nothing');
        $('#consent-more').textContent = t('consent.more', 'Privacy details');
        $('#consent-yes').addEventListener('click', () => { grantConsent(); box.classList.remove('show'); toast(t('consent.granted', 'Saved on this device only')); settings.set('locale', settings.get('locale')); }, { once: true });
        $('#consent-no').addEventListener('click', () => { denyConsent(); box.classList.remove('show'); toast(t('consent.denied', 'Nothing will be stored.')); }, { once: true });
        $('#consent-more').addEventListener('click', () => { box.classList.remove('show'); openSettings('privacy'); }, { once: true });
        box.classList.add('show');
    }, 1800);
}

/* ---------------- keyboard shortcuts ---------------- */
function initKeys(headerApi) {
    document.addEventListener('keydown', (e) => {
        const a = document.activeElement;
        const typing = a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
        if (e.key === 'Escape') { $('.modal.is-open .modal__close')?.click(); return; }
        if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
        const map = { '/': () => headerApi.focus(), g: () => go('globe'), r: () => go('radar'), f: () => go('forecast'), e: () => go('garden'), c: () => go('compare'), a: openAssistant, s: () => openSettings() };
        if (map[e.key]) { e.preventDefault(); map[e.key](); }
    });
}

/* ---------------- boot ---------------- */
async function boot() {
    setLocale(detectLocale());
    await engine(); // load the Blood engine before any synchronous formatting/icon call
    applyAll();
    // Interface sound effects are on by default; every click and key plays a soft synthesized blip.
    sfx.setVolume(settings.get('soundVolume'));
    sfx.setEnabled(settings.get('uiSfx'));
    sfx.install();

    header = initHeader({ onPlace: (p) => loadPlace(p), onLocate: locate, onOpenAssistant: openAssistant, onOpenSettings: () => openSettings(), onOpenAlerts: openAlerts });
    initKeys(header);

    const NAV_ICON = { home: 'home', globe: 'globe', radar: 'radar', forecast: 'calendar', garden: 'leaf' };
    $$('.nav a').forEach(a => { const k = a.dataset.nav; a.innerHTML = `${ui(NAV_ICON[k])}<span>${esc(t(`nav.${k}`, k[0].toUpperCase() + k.slice(1)))}</span>`; });
    $('#offline-bar').textContent = t('offline.banner', 'Offline — showing saved data');

    register('home', () => import('./views/home.js'));
    register('globe', () => import('./views/globe.js'));
    register('radar', () => import('./views/radar.js'));
    register('forecast', () => import('./views/forecast.js'));
    register('compare', () => import('./views/compare.js'));
    register('garden', () => import('./views/garden.js'));
    register('settings', () => import('./views/settings.js'));
    await startRouter();

    const paintOffline = () => $('#offline-bar').classList.toggle('show', !state.online || !!state.stale);
    const last = fav.getLastPlace();
    if (last) loadPlace({ ...last, source: 'last' });
    window.addEventListener('online', () => { setState({ online: true }); paintOffline(); if (state.location && !state.loading) loadPlace(state.location); });
    window.addEventListener('offline', () => { setState({ online: false }); paintOffline(); });
    bus.on('offline', paintOffline);
    bus.on('stale', paintOffline);
    bus.on('state', () => {
        const n = (state.officialAlerts?.length || 0) + (state.advisories || []).filter(a => a.severity !== 'info').length;
        setAlertBadge(n);
    });
    mqLight.addEventListener?.('change', () => { if (settings.get('theme') === 'auto') applyTheme(); });
    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change', applyPower);
    const stuck = () => $('#header').classList.toggle('is-stuck', window.scrollY > 8);
    window.addEventListener('scroll', stuck, { passive: true }); stuck();

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
        navigator.serviceWorker.register(new URL('sw.js', location.href)).catch(() => { /* offline support unavailable */ });
    }
    initConsent();
}
boot().catch(err => {
    console.error(err);
    $('#main').innerHTML = `<div class="status" role="alert">${ui('cloudOff')}<div class="status__title">${esc(t('boot.failed', 'Something went wrong'))}</div><p class="status__text">${esc(err.message)}</p><button class="btn btn--primary" type="button">${esc(t('boot.reload', 'Reload'))}</button></div>`;
    $('.status .btn')?.addEventListener('click', () => location.reload());
});

export { go };
