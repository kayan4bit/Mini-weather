/**
 * legal.js — in-app Privacy Notice and Terms of Service (reader structure
 * ported from Ghost Weather; the text below describes BloodyWeather as it
 * actually works). Version 2.0 · 31 December 2026.
 */
import { esc } from './dom.js';
import { t } from './i18n.js';
import { openModal } from '../ui/modal.js';

const DOCS = {
    privacy: {
        title: 'BloodyWeather — Privacy Notice',
        sections: [
            ['summary', 'Summary', p(`BloodyWeather is a static website. It has no server of its own, no account system, no cookies, no analytics, no trackers, no advertising and no third-party CDNs. Weather data is fetched by <em>your</em> browser directly from open-data providers. Nothing about you is ever sent to the people who run this site — there is nowhere for it to go.`)],
            ['device', 'What lives on your device', `<p>Only if you click “Remember me”, BloodyWeather stores the following in this browser's <code>localStorage</code>:</p><ul><li>your settings (units, theme, language…),</li><li>your favorite places and recent searches (coordinates rounded to ~1 km),</li><li>the last weather response for your place (so the app works offline),</li><li>the consent answer itself.</li></ul><p>If you choose “Store nothing”, <b>nothing is persisted at all</b> and settings last for the current session only. “Erase all local data” in Settings removes everything, including the consent answer. BloodyWeather never uses cookies, never uses IndexedDB, and never reads storage written by other websites.</p>`],
            ['network', 'What leaves your device, request by request', `<p>Each request is a plain HTTPS GET from your browser to the provider, with <code>credentials: omit</code> and <code>referrerPolicy: no-referrer</code>:</p><ul><li><b>Open-Meteo</b> (api.open-meteo.com, archive-api.open-meteo.com, air-quality-api.open-meteo.com, geocoding-api.open-meteo.com): forecasts, history, air quality and place search for the coordinates you choose.</li><li><b>MET Norway</b> (api.met.no): an independent cross-check and fallback forecast.</li><li><b>US National Weather Service</b> (api.weather.gov): official alerts — only for coordinates in US territory.</li><li><b>RainViewer</b> (api.rainviewer.com, tilecache.rainviewer.com) for radar, and <b>CARTO</b> (basemaps.cartocdn.com) for the dark basemap tiles — map data © OpenStreetMap contributors (ODbL).</li><li><b>BigDataCloud</b> (api.bigdatacloud.net): turns a GPS fix into a place name.</li><li><b>ipwho.is</b>: only if you turn on “Approximate location by IP” in Settings → Privacy and GPS is denied or unavailable — a city-level <em>approximate</em> location from your IP (one request, honestly labelled). Off by default.</li><li><b>wttr.in</b>: a last-resort fallback forecast when everything else fails.</li></ul><p>These providers see your IP address and the coordinates you ask about — that is inherent to fetching weather. If that matters to you, use a VPN or Tor Browser. If you enable the optional “bring your own model” assistant, your question and a weather summary are also sent to <b>your</b> endpoint with your key.</p>`],
            ['location', 'Location', `<p>BloodyWeather never asks for your position on its own. When you tap “Use my location”, the browser's geolocation API returns a fix. Coordinates are rounded to three decimals (about 110 m) before any request is sent, and only a rounded copy is stored — and only with consent. An IP-based city estimate through <b>ipwho.is</b> is off by default; you can turn it on in Settings → Privacy. With it off, a denied GPS prompt simply asks you to search for a place by name.</p>`],
            ['never', 'What we never do', `<ul><li>No cookies of any kind (no “necessary”, no “analytics”, no “consent” cookies — the consent answer itself is kept in localStorage).</li><li>No fingerprinting, no A/B tags, no session replay, no heatmaps.</li><li>No selling or sharing of data — there is no data to sell.</li><li>No hidden requests when the app is idle; refreshes follow the interval you chose.</li><li>No third-party scripts and no CDNs: a strict Content-Security-Policy and a SHA-256 pin of the WebAssembly engine guard what can run.</li></ul>`],
            ['retention', 'Retention', `<p>On our side: nothing is retained because nothing is received. On your side: cached weather is replaced on every refresh and deleted with “Erase all local data” or by clearing site data. Each provider's retention of request logs is governed by their own privacy policy.</p>`],
            ['changes', 'Changes', `<p>If this ever changes, the version and date at the top of this notice change with it.</p>`],
        ],
    },
    terms: {
        title: 'BloodyWeather — Terms of Service',
        sections: [
            ['agreement', 'Agreement', p(`By using BloodyWeather you agree to these terms. If you do not agree, please do not use it. BloodyWeather is provided as open-source software, free of charge, without ads and without warranties.`)],
            ['service', 'The service', p(`BloodyWeather displays weather information produced by third parties (Open-Meteo, MET Norway, the US National Weather Service, RainViewer and others) under their own licences. Forecasts are model output; radar frames are observations; archive data is reanalysis; the weather garden and soundscapes are simulations driven by that data. The interface labels each of these so nothing is presented as something it is not.`)],
            ['nws', 'No warranty', p(`Weather information may be wrong, incomplete, delayed or unavailable. Providers can change or stop their APIs at any time. BloodyWeather does not guarantee accuracy, availability or fitness for any purpose.`)],
            ['safety', 'Life safety — read this', `<div class="callout"><p><b>Never rely on BloodyWeather (or any app) for decisions that protect life or property.</b> “Advisories” are heuristic readings of forecast numbers, not official warnings. Official warnings in this app come only from the US National Weather Service and only for US territory. Everywhere else, follow your national meteorological service and local emergency management.</p></div>`],
            ['ai', 'Assistant', p(`The built-in assistant is a rule engine, not a large language model. If you connect your own model endpoint, its answers are produced by that model, may be wrong, and are governed by your agreement with that provider.`)],
            ['data', 'Your data', p(`Anything stored by BloodyWeather stays in your browser and belongs to you. You can erase it at any time from Settings.`)],
            ['third', 'Third-party services', p(`Use of third-party APIs and map tiles is subject to their terms: Open-Meteo (CC-BY 4.0, non-commercial free tier), MET Norway (NLOD / CC-BY 4.0), NWS (public domain), RainViewer, CARTO for map tiles (data © OpenStreetMap contributors, ODbL), ipwho.is for optional approximate location, NASA for Earth imagery, three.js (MIT) and the Inter and Space Grotesk fonts (OFL).`)],
            ['liability', 'Limitation of liability', p(`To the maximum extent permitted by law, the authors are not liable for any indirect, incidental or consequential loss arising from the use of, or inability to use, BloodyWeather or from decisions taken in reliance on its content.`)],
            ['changes', 'Changes & contact', p(`These terms may be updated with new releases; the version and date at the top tell you which applies. BloodyWeather is maintained as an open-source project — please use the project's issue tracker for questions.`)],
        ],
    },
};
function p(html) { return `<p>${html}</p>`; }

export function openLegal(which = 'privacy') {
    const doc = DOCS[which] || DOCS.privacy;
    const body = `<div class="legal-tabs" role="tablist"><button class="btn btn--sm ${which === 'privacy' ? 'btn--primary' : ''}" type="button" data-doc="privacy" role="tab" aria-selected="${which === 'privacy'}">${esc(t('legal.privacy', 'Privacy notice'))}</button><button class="btn btn--sm ${which === 'terms' ? 'btn--primary' : ''}" type="button" data-doc="terms" role="tab" aria-selected="${which === 'terms'}">${esc(t('legal.terms', 'Terms of service'))}</button></div>
      <div class="legal"><p class="dim mono">v2.1 · 31 December 2026 · English (the legally binding version)</p>${doc.sections.map(([id, title, html], i) => `<h3 id="legal-${id}">${i + 1}. ${esc(title)}</h3>${html}`).join('')}</div>`;
    const m = openModal(doc.title, body, { id: 'legal-modal' });
    m.panel.querySelectorAll('[data-doc]').forEach(b => b.addEventListener('click', () => { closeModalLegal(m); openLegal(b.dataset.doc); }));
    return m;
}
function closeModalLegal(m) { m.close(); }