/**
 * widgets.js — a reorderable dashboard grid.
 * Order and visibility come from settings (widgetOrder / hiddenWidgets).
 * Reordering works by drag-and-drop AND by keyboard (Alt+↑/↓ on the handle),
 * following the WAI-ARIA "reorderable list" guidance.
 */
import { h, $, $$, esc } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { ui } from '../icons.js';
import { settings } from '../core/settings.js';

// One document-level listener closes any open widget menu (no per-render listeners to leak).
if (typeof document !== 'undefined') document.addEventListener('click', (e) => {
    $$('.widget__menu.is-open').forEach((m) => {
        const w = m.closest('.widget');
        if (w && w.contains(e.target)) return;
        m.classList.remove('is-open');
        w?.querySelector('.menu-btn')?.setAttribute('aria-expanded', 'false');
    });
});

export function orderFor(defs) {
    const ids = defs.map(d => d.id);
    const saved = settings.get('widgetOrder');
    const order = Array.isArray(saved) ? saved.filter(id => ids.includes(id)) : [];
    return [...order, ...ids.filter(id => !order.includes(id))];
}

/**
 * @param grid    container element
 * @param defs    [{ id, title, icon, span, render(body, ctx) }]
 * @param ctx     passed through to render
 */
export function renderWidgets(grid, defs, ctx = {}) {
    const order = orderFor(defs);
    const hidden = new Set(settings.get('hiddenWidgets') || []);
    const byId = Object.fromEntries(defs.map(d => [d.id, d]));
    const prev = new Map($$('[data-widget]', grid).map(el => [el.dataset.widget, el]));

    grid.innerHTML = order.filter(id => byId[id]).map(id => {
        const d = byId[id];
        if (hidden.has(id)) return '';
        const shell = prev.get(id);
        const tools = `<button class="icon-btn icon-btn--sm drag" type="button" draggable="true" aria-label="${esc(t('widget.drag', 'Reorder {title}: drag or press Alt+Arrow keys', { title: d.title }))}" title="${esc(t('widget.dragHint', 'Drag to reorder · Alt+↑/↓'))}">${ui('drag')}</button>
          <button class="icon-btn icon-btn--sm menu-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(t('widget.menu', 'Widget options'))}">${ui('chevronD')}</button>
          <div class="widget__menu" role="menu"></div>`;
        return `<div class="widget glass ${d.span || 'span-12'} ${shell ? 'is-keep' : ''}" data-widget="${esc(id)}" data-title="${esc(d.title)}">
          <div class="widget__head"><div class="widget__title">${d.icon ? ui(d.icon) : ''}<span>${esc(d.title)}</span></div><div class="widget__tools">${tools}${d.more ? `<a class="widget__more" href="${d.more.href}">${esc(d.more.label)}</a>` : ''}</div></div>
          <div class="widget__body"></div></div>`;
    }).join('');

    order.filter(id => byId[id]).forEach(id => {
        if (hidden.has(id)) return;
        const el = grid.querySelector(`[data-widget="${CSS.escape(id)}"]`);
        if (!el) return;
        const body = $('.widget__body', el);
        try { byId[id].render(body, ctx); } catch (e) { console.error(`[widget ${id}]`, e); body.innerHTML = `<div class="status">${ui('cloudOff')}<p class="status__text">${esc(t('widget.failed', 'This widget could not be rendered.'))}</p></div>`; }
        wireMenu(el, id, order, hidden, byId, grid, ctx);
    });
}

function persist(order, hidden) {
    settings.set('widgetOrder', order);
    settings.set('hiddenWidgets', [...hidden]);
}

function wireMenu(el, id, order, hidden, byId, grid, ctx) {
    const btn = $('.menu-btn', el), menu = $('.widget__menu', el), drag = $('.drag', el);
    const rebuild = () => renderWidgets(grid, Object.values(byId), ctx);
    const build = () => {
        const i = order.indexOf(id);
        menu.innerHTML = `
          <button type="button" role="menuitem" data-act="up" ${i === 0 ? 'disabled' : ''}>${ui('arrowUp')} ${esc(t('widget.up', 'Move up'))}</button>
          <button type="button" role="menuitem" data-act="down" ${i === order.length - 1 ? 'disabled' : ''}>${ui('arrowDown')} ${esc(t('widget.down', 'Move down'))}</button>
          <button type="button" role="menuitem" data-act="hide">${ui('close')} ${esc(t('widget.hide', 'Hide widget'))}</button>
          ${(byId[id].actions || []).map(a => `<button type="button" role="menuitem" data-act="${esc(a.id)}">${a.icon ? ui(a.icon) : ''} ${esc(a.label)}</button>`).join('')}`;
        menu.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
            const act = b.dataset.act;
            if (act === 'up' || act === 'down') move(i + (act === 'up' ? -1 : 1));
            else if (act === 'hide') { hidden.add(id); persist(order, hidden); rebuild(); }
            else (byId[id].actions || []).find(a => a.id === act)?.run();
            close();
        }));
    };
    const move = (to) => {
        const i = order.indexOf(id);
        if (to < 0 || to >= order.length) return;
        order.splice(to, 0, order.splice(i, 1)[0]);
        persist(order, hidden);
        rebuild();
        grid.querySelector(`[data-widget="${CSS.escape(id)}"] .drag`)?.focus();
    };
    const open = () => { build(); menu.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); menu.querySelector('button:not([disabled])')?.focus(); };
    const close = () => { menu.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); };
    btn.addEventListener('click', () => menu.classList.contains('is-open') ? close() : open());
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); btn.focus(); } });
    // keyboard reorder
    drag.addEventListener('keydown', (e) => {
        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); move(order.indexOf(id) + (e.key === 'ArrowUp' ? -1 : 1)); }
    });
    // drag & drop
    drag.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; el.classList.add('is-dragging'); });
    drag.addEventListener('dragend', () => { el.classList.remove('is-dragging'); $$('.widget', grid).forEach(w => w.classList.remove('drop-before', 'drop-after')); });
    el.addEventListener('dragover', (e) => {
        if (!el.classList.contains('is-dragging')) e.preventDefault();
        const r = el.getBoundingClientRect();
        const after = (e.clientY - r.top) > r.height / 2;
        el.classList.toggle('drop-after', after); el.classList.toggle('drop-before', !after);
        e.dataTransfer.dropEffect = 'move';
    });
    el.addEventListener('dragleave', () => el.classList.remove('drop-before', 'drop-after'));
    el.addEventListener('drop', (e) => {
        e.preventDefault();
        const fromId = e.dataTransfer.getData('text/plain');
        if (!fromId || fromId === id) return;
        const r = el.getBoundingClientRect();
        const after = (e.clientY - r.top) > r.height / 2;
        order.splice(order.indexOf(fromId), 1);
        let to = order.indexOf(id) + (after ? 1 : 0);
        order.splice(to, 0, fromId);
        persist(order, hidden);
        rebuild();
    });
}

/** Toolbar: restore hidden widgets. */
export function restoreMenu(defs) {
    const hidden = settings.get('hiddenWidgets') || [];
    if (!hidden.length) return null;
    const wrap = h('div', { class: 'row-flex' });
    const sel = h('select', { class: 'select', 'aria-label': t('widget.restore', 'Restore hidden widget') });
    sel.append(h('option', { value: '' }, t('widget.restore', 'Restore hidden widget')));
    hidden.forEach(id => { const d = defs.find(x => x.id === id); if (d) sel.append(h('option', { value: id }, d.title)); });
    sel.addEventListener('change', () => { if (!sel.value) return; settings.set('hiddenWidgets', hidden.filter(x => x !== sel.value)); });
    wrap.append(sel);
    return wrap;
}
