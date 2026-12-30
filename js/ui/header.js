/**
 * header.js — brand, place search (suggestions · recents · favorites),
 * alert bell, theme toggle, assistant + settings launchers.
 */
import { $, $$, h, esc, toast } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { ui, logoSvg } from '../icons.js';
import { searchPlaces } from '../data/geocoding.js';
import { getFavorites, getRecents, clearRecents, pushRecent } from '../favorites.js';
import { settings } from '../core/settings.js';

const DEBOUNCE = 220;

export function initHeader({ onPlace, onLocate, onOpenAssistant, onOpenSettings, onOpenAlerts }) {
    const root = $('#header-root');
    root.innerHTML = `
      <div class="header__inner">
        <a class="brand" href="#/" aria-label="${esc(t('brand.home', 'BloodyWeather home'))}">${logoSvg()}<span class="brand__name">BloodyWeather</span><span class="brand__tag">3D</span></a>
        <div class="search" id="search">
          <div class="search__box">
            ${ui('search')}
            <input id="search-input" class="search__input" type="search" role="combobox" aria-expanded="false" aria-controls="search-list" aria-autocomplete="list" autocomplete="off" enterkeyhint="search" placeholder="${esc(t('search.placeholder', 'Search any city or place…'))}" aria-label="${esc(t('search.placeholder', 'Search any city or place…'))}">
            <span class="search__k" aria-hidden="true">/</span>
          </div>
          <div id="search-list" class="search__list" role="listbox" hidden></div>
        </div>
        <div class="header__actions">
          <button class="icon-btn hide-sm" id="btn-alerts" type="button" aria-label="${esc(t('alerts.title', 'Alerts'))}" title="${esc(t('alerts.title', 'Alerts'))}">${ui('bell')}<span class="badge" id="alert-badge" hidden></span></button>
          <button class="icon-btn" id="btn-locate" type="button" aria-label="${esc(t('locate.use', 'Use my location'))}" title="${esc(t('locate.use', 'Use my location'))}">${ui('locate')}</button>
          <button class="icon-btn" id="btn-theme" type="button" aria-label="${esc(t('theme.toggle', 'Toggle theme'))}" title="${esc(t('theme.toggle', 'Toggle theme'))}">${ui(sunMoon())}</button>
          <button class="icon-btn hide-sm is-on" id="btn-assistant" type="button" aria-label="${esc(t('assistant.open', 'Open weather assistant'))}" title="${esc(t('assistant.open', 'Open weather assistant'))}">${ui('chat')}</button>
          <button class="icon-btn" id="btn-settings" type="button" aria-label="${esc(t('settings.title', 'Settings'))}" title="${esc(t('settings.title', 'Settings'))}">${ui('settings')}</button>
        </div>
      </div>`;

    $('#btn-locate').addEventListener('click', onLocate);
    $('#btn-theme').addEventListener('click', () => {
        const order = ['dark', 'light', 'auto'];
        const next = order[(order.indexOf(settings.get('theme')) + 1) % 3];
        settings.set('theme', next);
        toast(t('theme.now', 'Theme: {name}', { name: themeName(next) }));
    });
    $('#btn-assistant').addEventListener('click', onOpenAssistant);
    $('#btn-settings').addEventListener('click', onOpenSettings);
    $('#btn-alerts').addEventListener('click', onOpenAlerts);
    settings.onChange('theme', () => { $('#btn-theme').innerHTML = ui(sunMoon()); });

    /* ---------- search ---------- */
    const input = $('#search-input'), list = $('#search-list');
    let items = [], active = -1, timer = null, seq = 0;

    const pick = (p) => {
        if (!p) return;
        pushRecent(p);
        close();
        input.value = '';
        onPlace({ ...p, source: isSaved(p) ? 'favorite' : 'search' });
    };
    const isSaved = (p) => getFavorites().some(f => f.id === p.id);
    const row = (p, icon) => `<button type="button" class="search__item" role="option" id="opt-${esc(p.id)}" data-id="${esc(p.id)}">${ui(icon)}<span class="search__item-main"><span class="search__item-name">${esc(p.name)}</span><span class="search__item-sub">${esc([p.admin1, p.country].filter(Boolean).join(', '))}</span></span></button>`;

    function render(html) {
        if (!html) { close(); return; }
        list.innerHTML = html;
        list.hidden = false;
        input.setAttribute('aria-expanded', 'true');
        items = $$('.search__item', list);
        active = -1;
        items.forEach(b => b.addEventListener('click', () => pick(find(b.dataset.id))));
    }
    function find(id) {
        const all = [...current, ...getFavorites(), ...getRecents()];
        return all.find(p => p.id === id) || null;
    }
    let current = [];

    function showLocal() {
        const favs = getFavorites(), rec = getRecents().filter(r => !favs.some(f => f.id === r.id));
        if (!favs.length && !rec.length) return;
        render(`${favs.length ? `<div class="search__group">${esc(t('search.favorites', 'Favorites'))}</div>` : ''}${favs.map(p => row(p, 'star')).join('')}${rec.length ? `<div class="search__group">${esc(t('search.recent', 'Recent'))}</div>` : ''}${rec.map(p => row(p, 'clock')).join('')}`);
    }

    async function run() {
        const q = input.value.trim();
        if (q.length < 2) { current = []; showLocal(); return; }
        const my = ++seq;
        list.hidden = false;
        list.innerHTML = `<div class="search__status"><span class="spinner" aria-hidden="true"></span> ${esc(t('search.searching', 'Searching…'))}</div>`;
        input.setAttribute('aria-expanded', 'true');
        try {
            const res = await searchPlaces(q);
            if (my !== seq) return;
            current = res;
            render(res.length ? res.map(p => row(p, 'pin')).join('') : `<div class="search__status">${esc(t('search.none', 'No places found for “{q}”', { q }))}</div>`);
        } catch (e) {
            if (my !== seq) return;
            render(`<div class="search__status">${esc(e.offline ? t('search.offline', 'You appear to be offline.') : t('search.error', 'Search is unavailable right now.'))}</div>`);
        }
    }
    function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; }
    function setActive(i) {
        active = (i + items.length) % items.length;
        items.forEach((b, k) => b.classList.toggle('is-active', k === active));
        if (items[active]) { input.setAttribute('aria-activedescendant', items[active].id); items[active].scrollIntoView({ block: 'nearest' }); }
    }
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, DEBOUNCE); });
    input.addEventListener('focus', () => { if (!input.value.trim()) showLocal(); });
    input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' && !list.hidden) { e.preventDefault(); if (!items.length) return; setActive(active + 1); }
        else if (e.key === 'ArrowUp' && !list.hidden) { e.preventDefault(); setActive(active - 1); }
        else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0 && items[active]) pick(find(items[active].dataset.id)); else if (current.length) pick(current[0]); }
        else if (e.key === 'Escape') { close(); input.blur(); }
    });
    document.addEventListener('click', (e) => { if (!$('#search').contains(e.target)) close(); });

    return { focus: () => input.focus(), setAlertBadge };
}

export function setAlertBadge(count) {
    const b = $('#alert-badge');
    if (!b) return;
    b.hidden = !count;
    b.textContent = count > 9 ? '9+' : String(count);
}

export function themeName(v) { return v === 'auto' ? t('theme.auto', 'Auto') : v === 'light' ? t('theme.light', 'Light') : t('theme.dark', 'Dark'); }
function sunMoon() { return document.documentElement.getAttribute('data-theme') === 'light' ? 'moon' : 'sun'; }
