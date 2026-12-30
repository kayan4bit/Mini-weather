/**
 * modal.js — accessible modal manager: one panel in #overlay-root, focus trap,
 * Escape to close, backdrop click, focus restore, body scroll lock.
 */
import { $, esc, trapFocus } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { ui } from '../icons.js';

let current = null;

export function openModal(title, bodyHtml, { id = 'modal', wide = false, foot = '' } = {}) {
    closeModal();
    const root = $('#overlay-root');
    const prevFocus = document.activeElement;
    root.innerHTML = `<div class="modal is-open" id="${esc(id)}" role="dialog" aria-modal="true" aria-labelledby="${esc(id)}-title"><div class="modal__backdrop" data-close></div>
      <div class="modal__panel" style="${wide ? 'max-width:960px' : ''}" tabindex="-1"><div class="modal__head"><h2 class="modal__title" id="${esc(id)}-title">${esc(title)}</h2><button class="icon-btn modal__close" type="button" data-close aria-label="${esc(t('a.close', 'Close'))}">${ui('close')}</button></div>
      <div class="modal__body">${bodyHtml}</div>${foot ? `<div class="modal__foot">${foot}</div>` : ''}</div></div>`;
    document.body.style.overflow = 'hidden';
    const panel = $('.modal__panel', root);
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); closeModal(); } };
    document.addEventListener('keydown', onKey);
    root.querySelectorAll('[data-close]').forEach(el => el.addEventListener('click', closeModal));
    const untrap = trapFocus(root);
    panel.focus();
    current = { prevFocus, onKey, untrap, root };
    return { close: closeModal, panel };
}

export function closeModal() {
    if (!current) return;
    document.removeEventListener('keydown', current.onKey);
    current.untrap?.();
    current.root.innerHTML = '';
    document.body.style.overflow = '';
    current.prevFocus?.focus?.({ preventScroll: true });
    current = null;
}
