/**
 * notify.js — browser notifications, fully opt-in.
 * Two triggers: OFFICIAL severe alerts (NWS) and significant forecast changes
 * (detected against the previous load's forecast for today). Nothing is pushed
 * from a server — there is no server.
 */
import { settings } from '../core/settings.js';
import { getItem, setItem } from '../core/storage.js';
import { weatherDescription } from '../icons.js';
import { t } from '../core/i18n.js';

const KEY = 'notify-baseline';

export const permission = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

export async function requestPermission() {
    if (permission() === 'unsupported') return 'unsupported';
    if (Notification.permission === 'default') return await Notification.requestPermission();
    return Notification.permission;
}

/** Detect what changed vs the last seen forecast (today / tomorrow). */
export function detectChanges(bundle, baseline) {
    if (!bundle || !baseline) return [];
    const out = [];
    const today = bundle.current?.time?.slice(0, 10);
    const bToday = baseline.daily?.find(d => d.date === today);
    const aToday = bundle.daily?.find(d => d.date === today);
    if (aToday && bToday) {
        const dMax = (aToday.maxTemp ?? 0) - (bToday.maxTemp ?? 0);
        if (Math.abs(dMax) >= 4) out.push({ kind: 'temp', text: t('notify.tempShift', 'Today’s high changed by {d}° since your last visit', { d: (dMax > 0 ? '+' : '') + Math.round(dMax) }) });
        const pA = aToday.precipProb ?? 0, pB = bToday.precipProb ?? 0;
        if (pA >= 60 && pB < 40) out.push({ kind: 'rain', text: t('notify.rainNew', 'Rain is now likely today ({p}% chance)', { p: pA }) });
        if ((aToday.code ?? 0) >= 95 && (bToday.code ?? 0) < 95) out.push({ kind: 'storm', text: t('notify.stormNew', 'Thunderstorms are now in today’s forecast') });
    }
    const tomorrow = bundle.daily?.[1];
    const bTmr = baseline.daily?.find(d => d.date === tomorrow?.date);
    if (tomorrow && bTmr) {
        const dMax = (tomorrow.maxTemp ?? 0) - (bTmr.maxTemp ?? 0);
        if (Math.abs(dMax) >= 5) out.push({ kind: 'temp', text: t('notify.tempShiftTmr', 'Tomorrow’s high changed by {d}°', { d: (dMax > 0 ? '+' : '') + Math.round(dMax) }) });
        if ((tomorrow.code ?? 0) >= 95 && (bTmr.code ?? 0) < 95) out.push({ kind: 'storm', text: t('notify.stormTmr', 'Thunderstorms are now expected tomorrow') });
    }
    return out;
}

/** Called after every successful load. Fire-and-forget. */
export function evaluate(result, placeName) {
    if (!settings.get('notifyEnabled') || Notification.permission !== 'granted' || !result?.weather) return;
    const baseline = readBaseline();
    const sent = readSent();
    const toSend = [];
    if (settings.get('notifySevere')) {
        for (const a of result.officialAlerts || []) {
            if (a.severity === 'severe' || a.severity === 'extreme') {
                const k = `official:${a.id}`;
                if (!sent[k]) { sent[k] = Date.now(); toSend.push({ title: `${a.event} · ${placeName}`, body: a.headline, tag: 'mw-alert' }); }
            }
        }
        for (const a of result.advisories || []) {
            if (a.severity === 'severe') {
                const d = new Date().toISOString().slice(0, 10);
                const k = `derived:${a.kind}:${d}`;
                if (!sent[k]) { sent[k] = Date.now(); toSend.push({ title: `${weatherDescription(result.weather.current.code)} · ${placeName}`, body: t(`adv.${a.kind}.title`, 'Forecast advisory') + ' — ' + t('adv.derivedNote', 'not an official warning'), tag: 'mw-adv' }); }
            }
        }
    }
    if (settings.get('notifyChange')) toSend.push(...detectChanges(result.weather, baseline).map(c => ({ title: t('notify.changeTitle', 'Forecast changed · {place}', { place: placeName }), body: c.text, tag: 'mw-change' })));
    toSend.slice(0, 3).forEach(n => { try { new Notification(n.title, { body: n.body, tag: n.tag, silent: false }); } catch { /* blocked by OS */ } });
    // prune sent markers older than 2 days
    const cut = Date.now() - 2 * 86400000;
    for (const k of Object.keys(sent)) if (sent[k] < cut) delete sent[k];
    setItem('notify-sent', JSON.stringify(sent));
    setItem(KEY, JSON.stringify({ t: Date.now(), daily: (result.weather.daily || []).slice(0, 3) }));
}
function readBaseline() { try { const b = JSON.parse(getItem(KEY) || 'null'); return b?.daily ? b : null; } catch { return null; } }
function readSent() { try { return JSON.parse(getItem('notify-sent') || '{}') || {}; } catch { return {}; } }

export async function sendTest() {
    if (Notification.permission !== 'granted') return false;
    try { new Notification(t('notify.testTitle', 'BloodyWeather notifications work'), { body: t('notify.testBody', 'You will only be notified about severe official alerts and big forecast changes.'), tag: 'mw-test' }); return true; } catch { return false; }
}
