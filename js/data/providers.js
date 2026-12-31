/**
 * providers.js — orchestrates every weather provider with a strict fallback
 * chain and a "source matrix" of independent cross-checks.
 *
 *   PRIMARY  Open-Meteo (best-match NWP)      → full fidelity
 *   FALLBACK MET Norway locationforecast (Yr) → limited fields, flagged
 *   FALLBACK wttr.in (WorldWeatherOnline)     → 3 days, flagged
 *   FALLBACK NWS gridpoints (US only)         → limited fields, flagged
 *   LAST     last cached bundle, flagged STALE
 *
 * Honesty rules: the bundle's `source` always says who produced it, `limited`
 * marks reduced-fidelity fallbacks, and the UI must show both. Fetchers are
 * injected so the whole chain is unit-testable without a network.
 */
import { fetchForecast, fetchModelCurrent, fetchAirQuality, fetchArchiveDaily, fetchWttr } from './openmeteo.js';
import { fetchMet } from './metno.js';
import { fetchPointAlerts, fetchNwsBundle, inNwsArea } from './nws.js';
import { cacheGet, cacheSet } from './cache.js';
import { deriveAdvisories } from '../blood.js';
import { settings } from '../core/settings.js';
import { locMinutesNow, sunTimes } from '../core/format.js';

export const SOURCES = {
    'open-meteo': { label: 'Open-Meteo', detail: 'Best-match NWP · GFS / ICON / ECMWF blend', license: 'CC-BY 4.0', url: 'https://open-meteo.com' },
    ecmwf:        { label: 'ECMWF', detail: 'IFS 0.25° via Open-Meteo', license: 'CC-BY 4.0', url: 'https://www.ecmwf.int' },
    'met-norway': { label: 'MET Norway', detail: 'Locationforecast (Yr) · Nordic-RR', license: 'NLOD / CC-BY 4.0', url: 'https://www.met.no' },
    'wttr-in':    { label: 'wttr.in', detail: 'WorldWeatherOnline', license: 'Custom', url: 'https://wttr.in' },
    nws:          { label: 'US National Weather Service', detail: 'NDFD gridpoints', license: 'Public domain', url: 'https://www.weather.gov' },
};

export const defaultDeps = {
    omForecast: fetchForecast,
    omModel: (lat, lon) => fetchModelCurrent(lat, lon, 'ecmwf_ifs025'),
    omAir: fetchAirQuality,
    omArchive: fetchArchiveDaily,
    omWttr: fetchWttr,
    met: fetchMet,
    nwsPoint: fetchPointAlerts,
    nwsBundle: fetchNwsBundle,
    now: () => Date.now(),
};

const ok = (r) => r.status === 'fulfilled';
const why = (r) => String(r.reason?.message || 'failed').slice(0, 80);
export const locKey = (lat, lon) => `fc:${(+lat).toFixed(2)},${(+lon).toFixed(2)}`;
const toMin = (hhmm) => +hhmm.slice(0, 2) * 60 + +hhmm.slice(3);
export const isoDaysAgo = (now, days) => new Date(now - days * 86400000).toISOString().slice(0, 10);

/** Fallback bundles lack sun times → compute them astronomically. */
export function fillSunTimes(bundle) {
    const lat = bundle.latitude, lon = bundle.longitude, off = bundle.utcOffsetSeconds || 0;
    bundle.daily.forEach(d => {
        if (d.sunrise && d.sunset) return;
        const s = sunTimes(lat, lon, d.date, off);
        if (s.polar) { d.polar = s.polar; d.sunrise = null; d.sunset = null; return; }
        d.sunrise = `${d.date}T${s.sunrise}`; d.sunset = `${d.date}T${s.sunset}`;
        if (d.daylightSec == null) d.daylightSec = (toMin(s.sunset) - toMin(s.sunrise)) * 60; // computed, not measured
    });
    return bundle;
}

export function createProvider(deps = defaultDeps) {
    /** Load everything for a location. Never throws for a single provider
     *  failure — only when NO source and NO cache can supply a bundle. */
    async function load(location, { force = false } = {}) {
        // Privacy: round to 3 decimals (≈110 m) before any coordinate leaves the device.
        const lat = Math.round(+location.latitude * 1000) / 1000, lon = Math.round(+location.longitude * 1000) / 1000;
        const now = deps.now();
        const key = locKey(lat, lon);
        const ttl = Math.max(5, settings.get('refreshMinutes') || 10) * 60000;
        const cached = cacheGet(key);
        if (!force && cached && now - cached.t < ttl) return { ...cached.v, fromCache: true, stale: false };

        const crossCheck = settings.get('crossCheck');
        const [om, met, air, ecmwf, official, history] = await Promise.allSettled([
            deps.omForecast(lat, lon),
            deps.met(lat, lon),
            deps.omAir(lat, lon),
            crossCheck ? deps.omModel(lat, lon) : Promise.resolve(null),
            deps.nwsPoint(lat, lon),
            deps.omArchive(lat, lon, isoDaysAgo(now, 35), isoDaysAgo(now, 1)),
        ]);

        // ---- primary, then fallbacks only when needed ----
        const errors = [];
        let weather = null, primaryId = null;
        if (ok(om)) { weather = om.value; primaryId = 'open-meteo'; } else errors.push(`Open-Meteo: ${why(om)}`);
        if (!weather && ok(met)) { weather = met.value; primaryId = 'met-norway'; }
        if (!ok(met)) errors.push(`MET Norway: ${why(met)}`);
        if (!weather) {
            try { weather = await deps.omWttr(lat, lon); primaryId = 'wttr-in'; } catch (e) { errors.push(`wttr.in: ${why({ reason: e })}`); }
        }
        if (!weather && inNwsArea(lat, lon)) {
            try { weather = await deps.nwsBundle(lat, lon); primaryId = 'nws'; } catch (e) { errors.push(`NWS: ${why({ reason: e })}`); }
        }
        if (!weather) {
            if (cached) return { ...cached.v, fromCache: true, stale: true, offline: true, errors };
            const e = new Error('ALL_SOURCES_DOWN');
            e.errors = errors;
            throw e;
        }

        // ---- source matrix (independent current-condition readings) ----
        const row = (id, r, pick) => ({ id, ...SOURCES[id], ok: ok(r) && r.value != null, ...(ok(r) && r.value != null ? pick(r.value) : { temp: null, wind: null, code: null }), error: ok(r) ? (r.value == null ? 'unavailable' : null) : why(r) });
        const sources = [row('open-meteo', om, v => ({ temp: v.current.temp, wind: v.current.wind, code: v.current.code }))];
        if (crossCheck) sources.push(row('ecmwf', ecmwf, v => ({ temp: v.temp, wind: v.wind, code: v.code })));
        sources.push(row('met-norway', met, v => ({ temp: v.current.temp, wind: v.current.wind, code: v.current.code })));
        const temps = sources.filter(s => s.ok && s.temp != null).map(s => s.temp);
        const spread = temps.length > 1 ? +(Math.max(...temps) - Math.min(...temps)).toFixed(1) : null;

        // ---- alerts, air, history, derived advisories ----
        const airQ = ok(air) ? air.value : null;
        if (!ok(air)) errors.push(`Air quality: ${why(air)}`);
        const officialAlerts = ok(official) ? official.value : [];
        if (!ok(official)) errors.push(`NWS alerts: ${why(official)}`);
        const hist = ok(history) ? history.value : [];
        if (!ok(history)) errors.push(`Archive: ${why(history)}`);

        if (weather.limited) fillSunTimes(weather);
        const advisories = deriveAdvisories(weather, airQ, locMinutesNow(weather.utcOffsetSeconds || 0));
        const result = { weather, air: airQ, history: hist, officialAlerts, advisories, sources, spread, primaryId, errors, fetchedAt: now, stale: false, fromCache: false, offline: false };
        cacheSet(key, result, now);
        return result;
    }
    return { load };
}

export const provider = createProvider();
