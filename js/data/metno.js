/**
 * metno.js — MET Norway Locationforecast (api.met.no), key-free and CORS-open.
 * Used as an independent cross-check and as a FULL fallback when Open-Meteo
 * is unavailable. The normalisation (symbol→WMO mapping, daily grouping,
 * solar timezone) runs in the Blood engine (blood/src/metno.blood); this file
 * only fetches. Data © MET Norway, NLOD / CC-BY 4.0.
 */
import { normalizeMet } from '../blood.js';

const URL = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';

export async function fetchMet(lat, lon) {
    const res = await fetch(`${URL}?lat=${(+lat).toFixed(4)}&lon=${(+lon).toFixed(4)}`, { signal: AbortSignal.timeout(10000), headers: { Accept: 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (res.status === 429) { const e = new Error('rate-limited'); e.rateLimited = true; throw e; }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return normalizeMet(await res.text(), +lat, +lon);
}
