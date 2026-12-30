/**
 * components.js — shared widget fragments (pure HTML builders).
 * All dynamic text passes through esc(); data comes from normalised bundles.
 */
import { esc } from '../core/dom.js';
import { t } from '../core/i18n.js';
import { ui, weatherIcon } from '../icons.js';
import { fmtTemp, fmtWind, compassLabel, precipParts, pressureParts, fmtClock, windChill, heatIndex } from '../core/format.js';
import { uvBand, aqiBand } from '../blood.js';
import { SOURCES } from '../data/providers.js';

export const statTile = ({ icon, label, value, sub = '', tone = '' }) =>
    `<div class="tile ${tone ? 'tile--' + tone : ''}">${icon ? ui(icon) : null}<div class="tile__body"><div class="tile__value">${value}</div><div class="tile__label">${esc(label)}</div>${sub ? `<div class="tile__sub">${sub}</div>` : ''}</div></div>`;

/** Localised title + explanation for a derived advisory. */
export function advisoryText(a) {
    const v = a.values || {};
    const map = {
        thunder: ['adv.thunder.title', 'Thunderstorm expected', 'adv.thunder.text', 'Lightning is possible — avoid open ground and shelter indoors.'],
        gust: ['adv.gust.title', 'Damaging gusts', 'adv.gust.text', 'Gusts up to {gust} km/h in the next 12 hours. Secure loose objects.'],
        wind: ['adv.wind.title', 'Strong wind', 'adv.wind.text', 'Sustained wind around {wind} km/h. Cycling and driving on open roads will be difficult.'],
        heat: ['adv.heat.title', 'Heat', 'adv.heat.text', 'Feels like {feels}° with a high of {max}°. Hydrate and avoid the midday sun.'],
        cold: ['adv.cold.title', 'Bitter cold', 'adv.cold.text', 'Feels like {feels}°. Cover exposed skin; frostbite is possible.'],
        ice: ['adv.ice.title', 'Freezing rain', 'adv.ice.text', 'Ice glaze likely on roads and pavements.'],
        rain: ['adv.rain.title', 'Heavy rain', 'adv.rain.text', 'Around {mm} mm today — ponding and reduced visibility.'],
        snow: ['adv.snow.title', 'Snow', 'adv.snow.text', 'Roughly {cm} cm of snow today. Allow extra time.'],
        fog: ['adv.fog.title', 'Fog', 'adv.fog.text', 'Visibility under 1 km in places. Use low beams.'],
        uv: ['adv.uv.title', 'High UV', 'adv.uv.text', 'UV index peaks at {uv}. Sunscreen, hat and shade around midday.'],
        aqi: ['adv.aqi.title', 'Air quality', 'adv.aqi.text', 'US AQI {aqi}. Sensitive groups should limit outdoor exertion.'],
        shift: ['adv.shift.title', 'Big change tomorrow', 'adv.shift.text', 'Tomorrow’s high is {delta}° {dir,select,up|warmer|down|colder} than today.'],
        rainTomorrow: ['adv.rainTomorrow.title', 'Rain tomorrow', 'adv.rainTomorrow.text', '{prob}% chance with about {mm} mm. Plan indoors or bring a coat.'],
    };
    const m = map[a.kind];
    if (!m) return { title: a.kind, text: '' };
    let text = t(m[2], m[3], v);
    text = text.replace(/\{dir,select,up\|([^|]*)\|down\|([^}]*)\}/, v.dir === 'up' ? '$1' : '$2');
    return { title: t(m[0], m[1]), text };
}

export function alertBanner(a, { official }) {
    const sev = a.severity === 'extreme' || a.severity === 'severe' ? 'sev' : a.severity === 'moderate' || a.severity === 'warn' ? 'warn' : 'info';
    if (official) {
        const until = a.expires ? t('alerts.until', 'until {time}', { time: fmtClock(a.expires.slice(11, 16)) }) : '';
        return `<div class="banner banner--${sev} alert" role="region" aria-label="${esc(a.event)}">${ui('alert')}<div class="banner__body"><div class="banner__title">${esc(a.headline)}</div><div class="banner__text">${esc((a.description || '').slice(0, 220))}${a.instruction ? ` <strong>${esc(a.instruction)}</strong>` : ''}</div><div class="row-flex" style="margin-top:6px"><span class="chip chip--${sev}">${esc(a.severity.toUpperCase())}</span><span class="chip">${esc(t('alerts.official', 'Official'))} · ${esc(a.sender || 'NWS')}</span>${until ? `<span class="chip">${until}</span>` : ''}${a.area ? `<span class="chip">${esc(a.area)}</span>` : ''}</div></div></div>`;
    }
    const { title, text } = advisoryText(a);
    return `<div class="banner banner--${sev} adv" role="region" aria-label="${esc(title)}">${ui(sev === 'sev' ? 'alert' : 'info')}<div class="banner__body"><div class="banner__title">${esc(title)}</div><div class="banner__text">${esc(text)}</div><div class="row-flex" style="margin-top:6px"><span class="chip chip--${sev}">${esc(a.severity.toUpperCase())}</span><span class="chip">${esc(t('alerts.derived', 'Derived from forecast — not an official warning'))}</span></div></div></div>`;
}

export function uvGaugeHtml(uv) {
    const b = uvBand(uv);
    const pct = uv == null ? 0 : Math.min(100, uv / 11 * 100);
    const label = b ? t(`uv.${b.band}`, b.band) : '—';
    return `<div class="gauge"><div class="gauge__bar"><span class="gauge__fill" style="width:${pct}%"></span></div><div class="gauge__labels"><span>0</span><span>3</span><span>6</span><span>8</span><span>11+</span></div><div class="gauge__value num">${uv == null ? '—' : Math.round(uv)} <small>${esc(label)}</small></div>${b?.burnMin ? `<div class="dim">${esc(t('uv.burn', 'Fair skin burns in about {m} min', { m: b.burnMin }))}</div>` : ''}</div>`;
}

export function uvAdvice(uv) {
    const b = uvBand(uv);
    if (!b) return '';
    const tips = {
        low: t('uv.tip.low', 'Low risk — no protection needed for most people.'),
        moderate: t('uv.tip.moderate', 'Wear sunscreen if you are out for long.'),
        high: t('uv.tip.high', 'Sunscreen, hat and shade between 11 and 15 h.'),
        veryhigh: t('uv.tip.veryhigh', 'Avoid midday sun. Reapply sunscreen every 2 hours.'),
        extreme: t('uv.tip.extreme', 'Stay in shade around midday. Cover up and use SPF 50.'),
    };
    return `<p class="muted">${esc(tips[b.band])}</p>`;
}

export function aqiHtml(air) {
    if (!air) return `<div class="status">${ui('cloudOff')}<p class="status__text">${esc(t('aqi.unavailable', 'Air quality data is unavailable for this location.'))}</p></div>`;
    const b = aqiBand(air.aqiUS);
    const pct = air.aqiUS == null ? 0 : Math.min(100, air.aqiUS / 300 * 100);
    const label = b ? t(`aqi.${b.band}`, b.band) : '—';
    const pp = (label, v) => `<div class="aqi__poll"><span>${esc(label)}</span><b class="num">${v == null ? '—' : v}</b></div>`;
    return `<div class="aqi">
      <div class="aqi__main"><div class="aqi__num num" style="color:${b?.color || 'inherit'}">${air.aqiUS == null ? '—' : Math.round(air.aqiUS)}</div><div><div class="aqi__label">${esc(label)}</div><div class="dim">${esc(t('aqi.us', 'US AQI'))} · ${esc(t('aqi.eu', 'EAQI'))} ${air.aqiEU ?? '—'}</div></div></div>
      <div class="gauge gauge--aqi"><div class="gauge__bar"><span class="gauge__fill" style="width:${pct}%;background:${b?.color || 'var(--accent)'}"></span></div></div>
      <div class="aqi__grid">${pp('PM2.5', air.pm25?.toFixed?.(1))}${pp('PM10', air.pm10?.toFixed?.(0))}${pp('O₃', air.o3?.toFixed?.(0))}${pp('NO₂', air.no2?.toFixed?.(0))}${pp('SO₂', air.so2?.toFixed?.(1))}${pp('CO', air.co?.toFixed?.(1))}</div>
      <div class="dim">${esc(t('aqi.source', 'Source: CAMS atmospheric model via Open-Meteo — modelled, not a street-level sensor.'))}</div>
    </div>`;
}

export function compassHtml(deg, kmh) {
    const d = deg ?? 0;
    return `<div class="compass" role="img" aria-label="${esc(t('wind.aria', 'Wind from {dir} at {speed}', { dir: compassLabel(d), speed: fmtWind(kmh) }))}">
      <svg viewBox="0 0 100 100" class="compass__svg"><circle cx="50" cy="50" r="44" class="compass__ring"/><g class="compass__ticks">${[0, 90, 180, 270].map(a => `<line x1="50" y1="8" x2="50" y2="14" transform="rotate(${a} 50 50)"/>`).join('')}</g>
      <text x="50" y="16" class="compass__n">N</text><text x="88" y="53" class="compass__c">E</text><text x="50" y="92" class="compass__c">S</text><text x="12" y="53" class="compass__c">W</text>
      <g class="compass__needle" style="transform-origin:50px 50px;transform:rotate(${d}deg)"><path d="M50 18 L56 50 L50 56 L44 50 Z" class="compass__head"/></g><circle cx="50" cy="50" r="4" class="compass__hub"/></svg>
      <div class="compass__val"><b class="num">${fmtWind(kmh)}</b><span>${esc(compassLabel(d))}</span></div>
    </div>`;
}

export function feelsLikeHtml(cur) {
    const diff = Math.round((cur.feels ?? cur.temp) - cur.temp);
    const wc = windChill(cur.temp, cur.wind ?? 0), hi = heatIndex(cur.temp, cur.humidity);
    const causes = [];
    if (wc != null && cur.temp - wc > 0.8) causes.push(t('feel.wind', 'Wind strips {d}° of warmth', { d: Math.round(cur.temp - wc) }));
    if (hi != null && hi - cur.temp > 0.8) causes.push(t('feel.humid', 'Humidity adds {d}° of heat', { d: Math.round(hi - cur.temp) }));
    if (!causes.length) causes.push(diff >= -1 && diff <= 1 ? t('feel.same', 'It feels close to the actual temperature.') : t('feel.other', 'It feels {d}° {dir}.', { d: Math.abs(diff), dir: diff < 0 ? t('feel.colder', 'colder') : t('feel.warmer', 'warmer') }));
    return `<div class="feels"><div class="feels__num num">${fmtTemp(cur.feels ?? cur.temp)}</div><div class="col"><div class="eyebrow">${esc(t('unit.feels', 'Feels like'))}</div><p class="muted">${causes.map(esc).join(' · ')}</p></div></div>`;
}

export function sourceMatrixHtml(sources, spread, primaryId, errors) {
    const primary = primaryId || 'open-meteo';
    const rows = (sources || []).map(s => {
        const delta = s.ok && s.temp != null && s.id !== primary ? s.temp - (sources.find(x => x.id === primary)?.temp ?? s.temp) : null;
        return `<li class="src"><span class="dot ${s.ok ? 'dot--ok' : 'dot--sev'}"></span><div class="src__name"><b>${esc(s.label)}</b><span class="dim">${esc(s.detail)} · ${esc(s.license)}</span></div>
          <div class="src__val num">${s.ok && s.temp != null ? fmtTemp(s.temp) : '—'}</div>
          ${delta != null && Math.abs(delta) >= 0.3 ? `<div class="src__delta num" title="${esc(t('sources.deltaTitle', 'Difference vs primary'))}">${delta > 0 ? '+' : ''}${delta.toFixed(1)}°</div>` : '<div class="src__delta"></div>'}
          <span class="chip">${s.id === primary ? esc(t('sources.primary', 'Primary')) : esc(t('sources.check', 'Cross-check'))}</span></li>`;
    }).join('');
    const okN = (sources || []).filter(s => s.ok).length;
    return `<ul class="src-list">${rows}</ul>
      <div class="row-flex src__foot"><span class="chip ${okN > 1 ? 'chip--ok' : ''}">${okN}/${(sources || []).length} ${esc(t('sources.online', 'online'))}</span>${spread != null ? `<span class="chip">${esc(t('sources.spread', 'Spread'))} ${spread < 0.3 ? '<0.3' : spread.toFixed(1)}°C</span>` : ''}
      ${(errors || []).length ? `<span class="chip chip--warn" title="${esc(errors.join('\n'))}">${errors.length} ${esc(t('sources.issues', 'issues'))}</span>` : ''}</div>
      <p class="dim">${esc(t('sources.note', 'Independent models rarely agree exactly. A wide spread means lower confidence in the numbers. Fetched directly from each provider by your browser — no proxy, no keys.'))}</p>`;
}

export function skeleton(title, h = 160) {
    return `<div class="widget glass span-12" aria-busy="true"><div class="widget__head"><span class="skeleton" style="width:40%;height:14px"></span></div><div class="skeleton" style="height:${h}px"></div><span class="sr-only">${esc(t('load.loading', 'Loading {title}', { title }))}</span></div>`;
}

export const providerCredit = (w) => `<span class="credit">${esc(t('data.source', 'Data'))}: ${esc(w?.source || '')}${w?.limited ? ` · <span class="chip chip--warn">${esc(t('data.limited', 'limited fallback'))}</span>` : ''}</span>`;
export { uvBand, aqiBand, SOURCES };
