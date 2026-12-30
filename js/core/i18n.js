/**
 * i18n.js — lightweight localisation. English text lives inline as the
 * fallback in each t('key', 'English') call; other locales live in DICT.
 * Missing keys fall back to English, so a partial translation never breaks the UI.
 */
import { settings } from './settings.js';
import { bus } from './store.js';
import { DICT } from './i18n-dict.js';

export const LOCALES = { en: 'English', es: 'Español', fr: 'Français', de: 'Deutsch', hi: 'हिन्दी' };
export { DICT };

let current = 'en';
export function detectLocale() {
    const pref = settings.get('locale');
    if (pref !== 'auto') return pref;
    const nav = (navigator.languages?.[0] || navigator.language || 'en').slice(0, 2).toLowerCase();
    return nav in LOCALES ? nav : 'en';
}
export function getLocale() { return current; }
export function setLocale(loc) {
    current = loc in LOCALES ? loc : 'en';
    document.documentElement.lang = current;
    bus.emit('locale', current);
}

/** Translate a key. vars: {name: 'value'} replaces {name} placeholders. */
export function t(key, fallback, vars) {
    const s = (DICT[current] && DICT[current][key]) || fallback || key;
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
}
