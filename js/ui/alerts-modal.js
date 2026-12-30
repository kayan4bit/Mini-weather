/**
 * alerts-modal.js — full alerts list: OFFICIAL NWS warnings (US) with the
 * original text and links, then forecast-derived advisories, clearly separated.
 */
import { $, esc, h } from '../core/dom.js';
import { state } from '../core/store.js';
import { t } from '../core/i18n.js';
import { ui, weatherDescription } from '../icons.js';
import { advisoryText } from './components.js';
import { fmtClock } from '../core/format.js';
import { openModal } from './modal.js';

export function open() {
    const official = state.officialAlerts || [], adv = state.advisories || [];
    const body = `
      ${!state.location ? `<p class="muted">${esc(t('alerts.pick', 'Search a place to see its alerts.'))}</p>` : ''}
      ${official.length ? `<h3 class="eyebrow" style="margin-bottom:8px">${esc(t('alerts.officialTitle', 'Official warnings · US National Weather Service'))}</h3><div class="alert-list">${official.map(a => `<div class="alert-full ${a.severity === 'extreme' || a.severity === 'severe' ? 'alert-full--sev' : a.severity === 'moderate' ? 'alert-full--warn' : ''}"><div class="row-flex"><span class="chip chip--${a.severity === 'extreme' || a.severity === 'severe' ? 'sev' : a.severity === 'moderate' ? 'warn' : 'accent'}">${esc(a.severity.toUpperCase())}</span><b>${esc(a.event)}</b></div><div class="dim">${esc(a.headline)}</div><pre>${esc(a.description)}</pre>${a.instruction ? `<p><b>${esc(t('alerts.instruction', 'What to do'))}:</b> ${esc(a.instruction)}</p>` : ''}<div class="row-flex">${a.onset ? `<span class="chip">${esc(t('alerts.from', 'from'))} ${fmtClock(a.onset.slice(11, 16))}</span>` : ''}${a.expires ? `<span class="chip">${esc(t('alerts.until', 'until {time}', { time: fmtClock(a.expires.slice(11, 16)) }))}</span>` : ''}${a.area ? `<span class="chip">${esc(a.area)}</span>` : ''}</div><div class="dim">${esc(a.sender || '')} · ${esc(t('alerts.official', 'Official'))}</div>${a.id && String(a.id).startsWith('https') ? `<a href="${esc(a.id)}" target="_blank" rel="noopener noreferrer">${esc(t('alerts.source', 'Source'))} ↗</a>` : ''}</div>`).join('')}</div>` : ''}
      ${state.location && !official.length && (!state.weather || state.weather.limited === undefined) ? `<p class="muted" style="margin-top:8px">${esc(t('alerts.noOfficial', 'No official warnings for this location. Official government alerts are only available for US territories here — elsewhere, follow your national weather service.'))}</p>` : ''}
      ${adv.length ? `<h3 class="eyebrow" style="margin:16px 0 8px">${esc(t('alerts.derivedTitle', 'Forecast-derived advisories · not official'))}</h3><div class="alert-list">${adv.map(a => { const tx = advisoryText(a); return `<div class="alert-full ${a.severity === 'severe' ? 'alert-full--sev' : a.severity === 'warn' ? 'alert-full--warn' : ''}"><div class="row-flex"><span class="chip">${esc(a.severity.toUpperCase())}</span><b>${esc(tx.title)}</b><span class="chip">${esc(t('alerts.window.' + a.window, a.window))}</span></div><p class="muted">${esc(tx.text)}</p><div class="dim">${esc(t('alerts.derived', 'Derived from forecast — not an official warning'))} · ${esc(state.weather?.source || '')}</div></div>`; }).join('')}</div>` : ''}
      ${!official.length && !adv.length && state.weather ? `<p class="muted">${esc(t('alerts.allClear', 'All clear: no official warnings and nothing worrying in the forecast for {place}.', { place: state.location?.label || state.location?.name }))}</p>` : ''}
      <p class="dim" style="margin-top:12px">${esc(t('alerts.safety', 'Never rely on any app for life-safety decisions. Follow official channels (NWS weather.gov, your national met service, local emergency management).'))}</p>`;
    const m = openModal(t('alerts.title', 'Alerts'), body, { id: 'alerts-modal' });
    return m;
}
