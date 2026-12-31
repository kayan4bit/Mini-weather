/**
 * settings.js — settings view (numbered sections, structure ported from Ghost
 * Weather) + launchers for the in-app Privacy Notice and Terms reader.
 * Everything here only touches this device.
 */
import { $, $$, esc, toast } from '../core/dom.js';
import { bus } from '../core/store.js';
import { t, LOCALES, setLocale, detectLocale } from '../core/i18n.js';
import { settings } from '../core/settings.js';
import { consentState, grantConsent, denyConsent, eraseEverything, storageUsage } from '../core/storage.js';
import { cacheClear } from '../data/cache.js';
import { ui } from '../icons.js';
import { go } from '../core/router.js';
import { requestPermission, permission, sendTest } from '../ui/notify.js';
import { openLegal } from '../core/legal.js';

const E = {
    'unit.temp': 'Temperature', 'w.wind': 'Wind', 'unit.precip': 'Precipitation', 'w.pressure': 'Pressure', 'sound.volume': 'Volume', 'settings.layout.l': 'Layout',
    'settings.title': 'Settings', 'settings.sub': 'Everything is stored on this device only — and only if you allow it.',
    'settings.sec.appearance': 'Appearance', 'settings.sec.units': 'Units & format', 'settings.sec.data': 'Data', 'settings.sec.globe': 'Globe & map', 'settings.sec.sound': 'Sound', 'settings.sec.notify': 'Notifications', 'settings.sec.privacy': 'Privacy & data', 'settings.sec.assistant': 'Assistant', 'settings.sec.about': 'About & sources',
    'settings.appearance.d': 'Theme, accent, text size and visual effects. "Auto" follows your system.',
    'settings.theme.l': 'Theme', 'settings.theme.h': 'Dark is the signature look; light is fully polished too.',
    'settings.accent.l': 'Accent colour', 'settings.accent.h': 'Used for highlights, buttons and the primary chart line.',
    'settings.fontSize.l': 'Text size', 'settings.fontSize.h': 'Scales the whole interface.',
    'settings.font.small': 'Small', 'settings.font.medium': 'Medium', 'settings.font.large': 'Large',
    'settings.contrast.l': 'High contrast', 'settings.contrast.h': 'Stronger text and border contrast.',
    'settings.glass.l': 'Glass effects', 'settings.glass.h': 'Translucent blur layers. Turn off on weak GPUs to save battery.',
    'settings.units.d': 'Applied instantly everywhere, including the assistant.',
    'settings.timeFormat.l': 'Clock', 'settings.locale.l': 'Language', 'settings.locale.h': 'Translations are bundled; nothing is downloaded.', 'settings.locale.auto': 'Automatic',
    'settings.data.d': 'How often to refresh, and how much to ask the providers.',
    'settings.refresh.l': 'Refresh every', 'settings.refresh.h': 'Minutes between automatic refreshes. "Manual" never refreshes on its own.', 'settings.manual': 'Manual',
    'settings.crossCheck.l': 'Cross-check sources', 'settings.crossCheck.h': 'Also asks ECMWF and MET Norway so the source matrix can show how much models agree.',
    'settings.grid.l': 'Globe detail', 'settings.grid.h': 'How many points are sampled for the global layers. "Eco" uses a quarter of the data.',
    'settings.grid.eco': 'Eco · 60 points', 'settings.grid.high': 'High · 264 points',
    'settings.showAlerts.l': 'Show advisories', 'settings.showAlerts.h': 'Forecast-derived advisories on the dashboard (official alerts are always shown).',
    'settings.widgets.l': 'Widget order & visibility', 'settings.widgets.h': 'Drag a widget handle (or focus it and press Alt+↑/↓) to reorder; use the menu to hide widgets you do not need.',
    'settings.globe.d': 'Defaults for the 3D globe and maps.',
    'settings.rotate.l': 'Auto-rotate', 'settings.rotate.h': 'The globe slowly spins when idle.',
    'settings.particles.l': 'Wind particles', 'settings.particles.h': 'Animated streaks driven by the forecast wind.',
    'settings.layer.l': 'Default layer', 'settings.layer.h': 'Layer shown when the globe opens.',
    'settings.power.l': 'Power & motion', 'settings.power.h': 'Eco pauses decorative animation and lowers 3D quality. Auto picks Eco for reduced-motion, low-end devices or data-saver.',
    'settings.power.auto': 'Auto', 'settings.power.eco': 'Eco', 'settings.power.full': 'Full',
    'settings.sound.d': 'All audio is synthesized in your browser — no files, no streams.',
    'settings.soundscapes.l': 'Weather soundscapes', 'settings.soundscapes.h': 'Rain, wind, thunder and calm pads that follow the real conditions.',
    'settings.sfx.l': 'Interface sounds', 'settings.sfx.h': 'Subtle clicks and key ticks.',
    'settings.notify.d': 'Opt-in browser notifications. Nothing is pushed from a server — there is no server; checks run while the app is open.',
    'settings.notifyEnable.l': 'Browser notifications', 'settings.notifyEnable.h': 'The browser will ask for permission.',
    'settings.notify.enable': 'Enable', 'settings.notify.on': 'Enabled', 'settings.notify.denied': 'Blocked by browser', 'settings.notify.unsupported': 'Not supported',
    'settings.notifySevere.l': 'Severe weather', 'settings.notifySevere.h': 'Official severe alerts and severe forecast advisories for your place.',
    'settings.notifyChange.l': 'Big forecast changes', 'settings.notifyChange.h': 'When today’s or tomorrow’s high shifts by several degrees, or storms appear.',
    'settings.notifyTest.l': 'Test', 'settings.notifyTest.h': 'Check that notifications are working.', 'settings.notifyTestBtn': 'Send test', 'settings.notifySent': 'Test notification sent', 'settings.notifyFail': 'Notifications are not permitted',
    'settings.privacy.d': 'BloodyWeather has no cookies, no analytics and no server. Storage is opt-in and coordinates are rounded before they leave the device.',
    'settings.ipFallback.l': 'Approximate location by IP', 'settings.ipFallback.h': 'When GPS is denied or fails, ask ipwho.is for a city-level position (one request). Off by default — nothing is sent.',
    'settings.storageUse.l': 'Stored on this device', 'settings.storageUse.v': '{n} keys · {kb} KB',
    'settings.eraseCache.l': 'Cached weather', 'settings.eraseCache.h': 'Removes cached forecast responses. Settings and favorites stay.', 'settings.eraseCacheBtn': 'Erase cached weather', 'settings.eraseCacheDone': 'Cached weather erased',
    'settings.storage.l': 'Local storage',
    'settings.storage.granted': 'Preferences, favorites and the last weather are saved in this browser only.', 'settings.storage.denied': 'Nothing is stored. Settings last for this session only.', 'settings.storage.ask': 'Nothing is stored until you allow it.',
    'settings.erase.l': 'Erase data', 'settings.erase.h': 'Removes settings, favorites, caches and the consent answer.', 'settings.eraseBtn': 'Erase all local data', 'settings.eraseConfirm': 'Erase all BloodyWeather data on this device (settings, favorites, caches, consent)?',
    'settings.assistant.d': 'The assistant explains the forecast you already loaded.',
    'settings.assistant.clear': 'Clear endpoint', 'settings.assistant.active': 'Remote endpoint active', 'settings.assistant.inactive': 'On-device rules only',
    'settings.about.d': 'Who provides what, under which licence.',
};
const T = (k, vars) => (k in E ? t(k, E[k], vars) : t(k, k, vars));

let root, unbinds = [];
export function show() { if (!root) mount(); render(); }
export function hide() {}
export function open(section) { go('settings'); setTimeout(() => scrollToSection(section), 80); }
export function scrollToSection(section) {
    if (!section) return;
    const el = $(`[data-section="${section}"]`, root);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); el?.focus?.({ preventScroll: true });
}
function mount() {
    root = $('#view-settings');
    unbinds.push(bus.on('locale', schedule));
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
}
let raf = 0; const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };

/* ---------- builders ---------- */
const row = (titleKey, hintKey, control) => `<div class="row"><div class="row__text"><span class="row__title">${esc(T(titleKey))}</span>${hintKey ? `<span class="hint">${esc(T(hintKey))}</span>` : ''}</div>${control}</div>`;
const seg = (key, opts, label, numeric = false) => `<div class="seg" role="radiogroup" aria-label="${esc(label)}">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${String(settings.get(key)) === String(v)}" data-set="${key}" data-val="${v}" data-numeric="${numeric ? 1 : 0}">${esc(l)}</button>`).join('')}</div>`;
const sw = (key, label) => `<button type="button" class="switch" role="switch" aria-checked="${settings.get(key)}" aria-label="${esc(label)}" data-toggle="${key}"></button>`;
const section = (id, num, titleKey, descKey, inner) => `<section class="section" data-section="${id}" tabindex="-1" style="outline:none"><div class="section__head"><span class="section__num">${num}</span><span class="section__title">${esc(T(titleKey))}</span></div>${descKey ? `<p class="section__desc">${esc(T(descKey))}</p>` : ''}<div class="stack" style="gap:4px">${inner}</div></section>`;
const ACCENT = { blood: '#f43f5e', rose: '#fb7185', violet: '#a78bfa', azure: '#60a5fa', emerald: '#34d399', amber: '#fbbf24', mono: '#e2d8d8' };

function render() {
    const p = permission();
    const NOTIFY_BTN = { default: T('settings.notify.enable'), granted: T('settings.notify.on'), denied: T('settings.notify.denied'), unsupported: T('settings.notify.unsupported') };
    const CONSENT_TEXT = { granted: T('settings.storage.granted'), denied: T('settings.storage.denied'), ask: T('settings.storage.ask') };
    const use = storageUsage();
    root.innerHTML = `
      <div class="view__head"><div><h2 class="view__title">${esc(T('settings.title'))}</h2><p class="view__sub">${esc(T('settings.sub'))}</p></div><div class="view__tools"><button class="btn btn--sm" type="button" data-act="home">${ui('home')} ${esc(t('a.back', 'Back to dashboard'))}</button></div></div>
      <nav class="settings-nav" aria-label="${esc(t('settings.sections', 'Sections'))}">${['appearance', 'units', 'data', 'globe', 'sound', 'notify', 'privacy', 'assistant', 'about'].map((id, i) => `<a href="#/settings" data-jump="${id}">${String(i + 1).padStart(2, '0')} ${esc(T('settings.sec.' + id))}</a>`).join('')}</nav>
      <div class="settings-grid">
        <div class="settings-card glass">${section('appearance', '01', 'settings.sec.appearance', 'settings.appearance.d',
            row('settings.theme.l', 'settings.theme.h', seg('theme', [['dark', t('theme.dark', 'Dark')], ['light', t('theme.light', 'Light')], ['auto', t('theme.auto', 'Auto')]], T('settings.theme.l')))
            + `<div class="row"><div class="row__text"><span class="row__title">${esc(T('settings.accent.l'))}</span><span class="hint">${esc(T('settings.accent.h'))}</span></div><div class="swatches" role="radiogroup" aria-label="${esc(T('settings.accent.l'))}">${Object.entries(ACCENT).map(([a, c]) => `<button type="button" class="swatch" role="radio" aria-checked="${settings.get('accent') === a}" data-set="accent" data-val="${a}" style="--sw:${c}" aria-label="${esc(a)}"></button>`).join('')}</div></div>`
            + row('settings.fontSize.l', 'settings.fontSize.h', seg('fontSize', [['small', T('settings.font.small')], ['medium', T('settings.font.medium')], ['large', T('settings.font.large')]], T('settings.fontSize.l')))
            + row('settings.contrast.l', 'settings.contrast.h', sw('highContrast', T('settings.contrast.l')))
            + row('settings.glass.l', 'settings.glass.h', sw('glass', T('settings.glass.l'))))}</div>
        <div class="settings-card glass">${section('units', '02', 'settings.sec.units', 'settings.units.d',
            row('unit.temp', '', seg('tempUnit', [['C', '°C'], ['F', '°F']], '°C'))
            + row('w.wind', '', seg('windUnit', [['kmh', 'km/h'], ['mph', 'mph'], ['ms', 'm/s']], 'km/h'))
            + row('unit.precip', '', seg('precipUnit', [['mm', 'mm'], ['in', 'in']], 'mm'))
            + row('w.pressure', '', seg('pressureUnit', [['hpa', 'hPa'], ['inhg', 'inHg']], 'hPa'))
            + row('settings.timeFormat.l', '', seg('timeFormat', [['24', '24 h'], ['12', '12 h']], T('settings.timeFormat.l')))
            + row('settings.locale.l', 'settings.locale.h', `<select class="select" data-select="locale" aria-label="${esc(T('settings.locale.l'))}">${Object.entries(LOCALES).map(([k, n]) => `<option value="${k}" ${settings.get('locale') === k ? 'selected' : ''}>${esc(k === 'auto' ? `${T('settings.locale.auto')} (${detectLocale()})` : n)}</option>`).join('')}</select>`))}</div>
        <div class="settings-card glass">${section('data', '03', 'settings.sec.data', 'settings.data.d',
            row('settings.refresh.l', 'settings.refresh.h', seg('refreshMinutes', [[5, '5'], [10, '10'], [30, '30'], [0, T('settings.manual')]], T('settings.refresh.l'), true))
            + row('settings.crossCheck.l', 'settings.crossCheck.h', sw('crossCheck', T('settings.crossCheck.l')))
            + row('settings.grid.l', 'settings.grid.h', seg('gridDensity', [['eco', T('settings.grid.eco')], ['high', T('settings.grid.high')]], T('settings.grid.l')))
            + row('settings.showAlerts.l', 'settings.showAlerts.h', sw('showAlerts', T('settings.showAlerts.l')))
            + row('settings.widgets.l', 'settings.widgets.h', `<button class="btn btn--sm" type="button" data-act="reset-layout">${ui('refresh')} ${esc(t('widget.reset', 'Reset layout'))}</button>`))}</div>
        <div class="settings-card glass">${section('globe', '04', 'settings.sec.globe', 'settings.globe.d',
            row('settings.rotate.l', 'settings.rotate.h', sw('globeAutoRotate', T('settings.rotate.l')))
            + row('settings.particles.l', 'settings.particles.h', sw('windParticles', T('settings.particles.l')))
            + row('settings.layer.l', 'settings.layer.h', `<select class="select" data-select="globeLayer" aria-label="${esc(T('settings.layer.l'))}">${['temp', 'precip', 'wind', 'pressure', 'humidity', 'clouds', 'visibility'].map(k => `<option value="${k}" ${settings.get('globeLayer') === k ? 'selected' : ''}>${esc(t('layer.' + k, k))}</option>`).join('')}</select>`)
            + row('settings.power.l', 'settings.power.h', seg('powerMode', [['auto', T('settings.power.auto')], ['eco', T('settings.power.eco')], ['full', T('settings.power.full')]], T('settings.power.l'))))}</div>
        <div class="settings-card glass">${section('sound', '05', 'settings.sec.sound', 'settings.sound.d',
            row('settings.soundscapes.l', 'settings.soundscapes.h', sw('soundscapes', T('settings.soundscapes.l')))
            + row('sound.volume', '', `<input class="range" type="range" min="0" max="1" step="0.05" value="${settings.get('soundVolume')}" data-range-setting="soundVolume" aria-label="${esc(t('sound.volume', 'Volume'))}" style="max-width:200px">`)
            + row('settings.sfx.l', 'settings.sfx.h', sw('uiSfx', T('settings.sfx.l'))))}</div>
        <div class="settings-card glass">${section('notify', '06', 'settings.sec.notify', 'settings.notify.d',
            row('settings.notifyEnable.l', 'settings.notifyEnable.h', `<button class="btn btn--sm" type="button" data-act="notify">${ui('bell')} ${esc(NOTIFY_BTN[p] || p)}</button>`)
            + row('settings.notifySevere.l', 'settings.notifySevere.h', sw('notifySevere', T('settings.notifySevere.l')))
            + row('settings.notifyChange.l', 'settings.notifyChange.h', sw('notifyChange', T('settings.notifyChange.l')))
            + row('settings.notifyTest.l', 'settings.notifyTest.h', `<button class="btn btn--sm" type="button" data-act="notify-test" ${p !== 'granted' ? 'disabled' : ''}>${ui('play')} ${esc(T('settings.notifyTestBtn'))}</button>`))}</div>
        <div class="settings-card glass">${section('privacy', '07', 'settings.sec.privacy', 'settings.privacy.d',
            `<div class="row"><div class="row__text"><span class="row__title">${esc(T('settings.storage.l'))}</span><span class="hint">${esc(CONSENT_TEXT[consentState()])}</span></div><div class="row-flex">${consentState() !== 'granted' ? `<button class="btn btn--sm" type="button" data-act="consent-yes">${esc(t('consent.yes', 'Remember me'))}</button>` : ''}${consentState() !== 'denied' ? `<button class="btn btn--sm" type="button" data-act="consent-no">${esc(t('consent.no', 'Store nothing'))}</button>` : ''}</div></div>`
            + `<p class="muted" style="font-size:0.875rem"><b>${esc(t('privacy.requests', 'Network requests'))}</b> — ${esc(t('privacy.requestsText', 'made by your browser directly to Open-Meteo, MET Norway, api.weather.gov (US), RainViewer, CARTO (map tiles), BigDataCloud and wttr.in. ipwho.is is asked only if you turn on the IP option below. Coordinates are rounded to about 110 m before any request. Sent with no cookies and no referrer. No proxy, no analytics, no CDN.'))}</p>`
            + row('settings.ipFallback.l', 'settings.ipFallback.h', sw('ipFallback', T('settings.ipFallback.l')))
            + row('settings.storageUse.l', '', `<span class="chip mono" data-storage-use>${esc(T('settings.storageUse.v', { n: use.keys, kb: (use.bytes / 1024).toFixed(1) }))}</span>`)
            + row('settings.eraseCache.l', 'settings.eraseCache.h', `<button class="btn btn--sm" type="button" data-act="erase-cache">${ui('trash')} ${esc(T('settings.eraseCacheBtn'))}</button>`)
            + row('settings.erase.l', 'settings.erase.h', `<button class="btn btn--sm btn--danger" type="button" data-act="erase">${ui('trash')} ${esc(T('settings.eraseBtn'))}</button>`)
            + `<div class="row-flex"><button class="btn btn--sm" type="button" data-act="legal" data-doc="privacy">${ui('shield')} ${esc(t('legal.privacy', 'Privacy notice'))}</button><button class="btn btn--sm" type="button" data-act="legal" data-doc="terms">${ui('list')} ${esc(t('legal.terms', 'Terms of service'))}</button></div>`)}</div>
        <div class="settings-card glass">${section('assistant', '08', 'settings.sec.assistant', 'settings.assistant.d',
            `<p class="muted" style="font-size:0.875rem">${esc(t('settings.assistant.rules', 'Default: a rule engine on this device. It quotes the loaded forecast, works offline and sends nothing anywhere.'))}</p>
             <div class="callout" style="font-size:0.875rem">${esc(t('settings.assistant.warn', 'Optional — bring your own model: the question and a weather summary go to the HTTPS endpoint you enter, with your key. BloodyWeather never sees it. Leave empty for full privacy.'))}</div>
             <label class="field"><span class="label">${esc(t('settings.assistant.url', 'Endpoint URL (OpenAI-compatible, https)'))}</span><input class="input" type="url" placeholder="https://api.example.com/v1/chat/completions" value="${esc(settings.get('aiEndpoint'))}" data-ai="aiEndpoint" autocomplete="off" inputmode="url"></label>
             <label class="field"><span class="label">${esc(t('settings.assistant.key', 'API key (stored on this device only, never in code)'))}</span><input class="input" type="password" value="" placeholder="${settings.get('aiKey') ? '•••••••• (saved)' : ''}" data-ai="aiKey" autocomplete="off"></label>
             <label class="field"><span class="label">${esc(t('settings.assistant.model', 'Model name'))}</span><input class="input" type="text" value="${esc(settings.get('aiModel'))}" data-ai="aiModel" placeholder="gpt-4o-mini / glm-4-flash …"></label>
             <div class="row-flex"><button class="btn btn--sm" type="button" data-act="ai-clear">${esc(T('settings.assistant.clear'))}</button><span class="dim" data-ai-state>${settings.get('aiEndpoint') ? esc(T('settings.assistant.active')) : esc(T('settings.assistant.inactive'))}</span></div>`)}</div>
        <div class="settings-card glass">${section('about', '09', 'settings.sec.about', 'settings.about.d',
            `<p class="muted" style="font-size:0.875rem">${esc(t('about.text', 'BloodyWeather is a static, server-less weather app: every request goes straight from your browser to open data providers. No account, no ads, no cookies, no tracking, no API keys.'))}</p>
             <table class="data"><thead><tr><th>${esc(t('about.provider', 'Provider'))}</th><th>${esc(t('about.data', 'Data'))}</th><th>${esc(t('about.license', 'Licence'))}</th></tr></thead><tbody>
               <tr><td>Open-Meteo</td><td>${esc(t('about.d.om', 'Forecast · archive · air quality · geocoding'))}</td><td>CC-BY 4.0</td></tr>
               <tr><td>MET Norway</td><td>${esc(t('about.d.met', 'Locationforecast fallback & cross-check'))}</td><td>NLOD / CC-BY 4.0</td></tr>
               <tr><td>${esc(t('about.d.nws', 'US National Weather Service'))}</td><td>${esc(t('about.d.nws2', 'Official alerts · US fallback'))}</td><td>${esc(t('about.d.pd', 'Public domain'))}</td></tr>
               <tr><td>RainViewer</td><td>${esc(t('about.d.radar', 'Radar tiles'))}</td><td>${esc(t('about.d.free', 'Free tier'))}</td></tr>
               <tr><td>© OpenStreetMap contributors</td><td>${esc(t('about.d.map', 'Map basemap'))}</td><td>ODbL / CC-BY</td></tr>
               <tr><td>NASA (Blue Marble · Black Marble)</td><td>${esc(t('about.d.tex', 'Earth textures (self-hosted)'))}</td><td>${esc(t('about.d.pd', 'Public domain'))}</td></tr>
               <tr><td>three.js · Inter · Space Grotesk</td><td>${esc(t('about.d.lib', 'Libraries & fonts (self-hosted)'))}</td><td>MIT · OFL</td></tr>
             </tbody></table>
             <p class="dim" style="font-size:0.8125rem">${esc(t('about.credits', 'Garden, roast engine, ambient synth, settings structure and legal reader are ported from Ghost Weather (UCXP Project).'))}</p>
             <div class="row-flex" style="gap:6px;font-size:0.8125rem"><span class="kbd">/</span> ${esc(t('keys.search', 'search'))} <span class="kbd">g</span> ${esc(t('nav.globe', 'Globe'))} <span class="kbd">r</span> ${esc(t('nav.radar', 'Radar'))} <span class="kbd">f</span> ${esc(t('nav.forecast', 'Forecast'))} <span class="kbd">e</span> ${esc(t('nav.garden', 'Garden'))} <span class="kbd">c</span> ${esc(t('compare.title', 'Compare'))} <span class="kbd">a</span> ${esc(t('assistant.title', 'Assistant'))} <span class="kbd">s</span> ${esc(T('settings.title'))}</div>
             <p class="dim mono">v4.1.0 · ${esc(t('about.build', 'static build, no server'))}</p>`)}</div>
      </div>`;
    root.querySelectorAll('.range').forEach(r => r.style.setProperty('--pct', ((r.value - r.min) / ((r.max - r.min) || 1) * 100) + '%'));
}

function onClick(e) {
    const b = e.target.closest('button, a'); if (!b) return;
    if (b.dataset.jump) { e.preventDefault(); scrollToSection(b.dataset.jump); return; }
    if (b.dataset.set) {
        const v = b.dataset.numeric === '1' ? +b.dataset.val : b.dataset.val;
        settings.set(b.dataset.set, v);
        if (b.dataset.set === 'locale') setLocale(detectLocale());
        render(); return;
    }
    if (b.dataset.toggle) { settings.toggle(b.dataset.toggle); render(); return; }
    switch (b.dataset.act) {
        case 'reset-layout': settings.set('widgetOrder', null); settings.set('hiddenWidgets', []); toast(t('widget.resetDone', 'Layout reset')); break;
        case 'home': go(''); break;
        case 'notify': requestPermission().then((p) => { settings.set('notifyEnabled', p === 'granted'); render(); toast(({ granted: t('settings.notify.on', 'Enabled'), denied: t('settings.notify.denied', 'Blocked by browser') })[p] || p); }); break;
        case 'notify-test': sendTest().then(ok => toast(ok ? T('settings.notifySent') : T('settings.notifyFail'))); break;
        case 'consent-yes': grantConsent(); render(); toast(t('consent.granted', 'Saved on this device only')); break;
        case 'consent-no': denyConsent(); render(); toast(t('consent.denied', 'Nothing will be stored.')); break;
        case 'erase-cache': cacheClear(); render(); toast(T('settings.eraseCacheDone')); break;
        case 'erase': if (confirm(T('settings.eraseConfirm'))) { eraseEverything(); location.reload(); } break;
        case 'legal': openLegal(b.dataset.doc); break;
        case 'ai-clear': settings.set('aiEndpoint', ''); settings.set('aiKey', ''); settings.set('aiModel', ''); render(); break;
        default: break;
    }
}
function onChange(e) {
    const s = e.target;
    if (s.dataset.select) { settings.set(s.dataset.select, s.value); if (s.dataset.select === 'locale') setLocale(detectLocale()); }
}
function onInput(e) {
    const s = e.target;
    if (s.dataset.rangeSetting) { s.style.setProperty('--pct', (s.value * 100) + '%'); settings.set(s.dataset.rangeSetting, +s.value); }
    if (s.dataset.ai) {
        if (s.dataset.ai === 'aiKey' && !s.value.trim()) return; // never overwrite a saved key with an empty box
        settings.set(s.dataset.ai, s.value.trim());
        if (s.dataset.ai === 'aiKey') { s.value = ''; s.placeholder = '•••••••• (saved)'; }
        const st = $('[data-ai-state]', root); if (st) st.textContent = settings.get('aiEndpoint') ? T('settings.assistant.active') : T('settings.assistant.inactive');
    }
}
