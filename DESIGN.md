# Mini Weather v5 — Design & Engineering Brief (HISTORICAL)

> This is the design brief of the **v5 redesign** (the "living sky" UI).
> It is kept as history: the current architecture is documented in
> [README.md](README.md) — the app was rebranded to BloodyWeather in v7 and
> its computation layer was rewritten in the Blood language.

> This document is the **enhanced prompt** that drives the v5 redesign. It replaces the
> previous informal instructions with a precise, testable specification.
> Everything in this file was implemented in that redesign.

---

## 1. Mission

Rebuild Mini Weather's entire front-end from scratch. Remove **all** legacy UI
(inline-styled emoji buttons, 80 flat theme variables, duplicated dead pages,
fake mobile tabs) and replace it with one cohesive, animated, glassmorphic
design system. Fix every identified bug. Keep the privacy-first architecture:
no trackers, no cookies, no external fonts, no frameworks — vanilla HTML/CSS/JS.

## 2. Visual identity — "living sky"

The background is a **weather scene**, not a color:

- A full-viewport canvas engine renders the current conditions: drifting
  clouds, angled rain, swaying snow, twinkling stars, a glowing sun with
  rotating rays, a crescent moon, fog banks and lightning storms.
- A CSS gradient layer underneath cross-fades (1.8 s) between
  condition × day/night palettes (clear/partly/cloudy/fog/rain/snow/thunder…).
- UI floats above the scene on **glassmorphism cards**: translucent panels,
  `backdrop-filter: blur`, hairline borders, layered shadows, staggered
  entrance animations.
- Zero emoji in the interface. A hand-crafted **animated SVG icon set**
  (rotating sun rays, falling rain drops, drifting snow, flickering lightning)
  is used everywhere, sized by importance.

## 3. Layout

Desktop and mobile share one responsive single-page column grid:

1. **Glass top bar** — brand mark, location name, *live location-local clock*,
   icon actions (search, locate, unit, notifications, settings).
2. **Hero card** — animated condition icon, huge tweened temperature,
   description, feels-like, today's hi/lo, source + updated time.
3. **Sun path card** — SVG arc with the sun's current position between
   sunrise and sunset, day length.
4. **Hourly card** — Dark-Sky-style scroll strip: SVG temperature curve with
   gradient area fill, per-hour animated icons, precipitation bars, "Now" marker.
5. **Daily card** — Apple-Weather-style rows: range bars showing each day's
   min→max against the week's spread, precip chance.
6. **Conditions card** — metric tiles with mini-visualizations: wind compass
   with direction needle, UV arc gauge, humidity ring, pressure, visibility,
   cloud cover, dew point, precipitation.
7. **Insights card** — rule-based weather briefing (trends, advice) plus the
   statistical AI analysis (trend arrows, 7-day predictions with confidence
   bars, anomaly detection) in a collapsible section.
8. **Alerts** — colored glass banners above the hero when thresholds trigger.

Empty state = an inviting welcome screen (logo, tagline, "Use my location" /
"Search city", curated quick-city chips). Loading state = shimmering skeleton
cards. Error state = glass card with retry actions.

## 4. Motion rules

- Entrances: cards fade/slide up staggered 60 ms apart, once per render.
- Temperature value tweens (counts) between updates.
- Icon animations are CSS-driven (GPU-friendly transforms/opacity) and pause
  under `prefers-reduced-motion`, which also disables the canvas particle loop.
- Canvas loop pauses when the tab is hidden. Particle counts scale with
  viewport area. No animation may block input or scroll.

## 5. Correctness fixes (bugs found in v4)

| # | Bug | Fix |
|---|-----|-----|
| 1 | Hard-coded WeatherAPI.com key shipped in client JS | Removed. WeatherAPI is now opt-in with the user's own key, stored locally |
| 2 | XSS: Nominatim results injected via `innerHTML` unescaped | All external strings pass an `esc()` helper; results built as DOM nodes |
| 3 | Wrong hourly times for remote cities (browser TZ parsing) | Times parsed from location-local ISO strings; wall clock via `utc_offset_seconds` |
| 4 | Header clock showed the *device's* time under a remote city's name | Clock renders the location's local time, ticked from the UTC offset |
| 5 | Open-Meteo `isDay` hard-coded `true` → moon never shown | Day/night derived from sunrise/sunset at the location |
| 6 | NWS wind "mph" parsed as km/h; fake humidity/pressure/UV values | mph→km/h conversion; fabricated values removed or flagged as estimates |
| 7 | Dead files: `weather.js`, `settings.js`, `settings.html`, `PROJECT.md` | Deleted |
| 8 | Service worker broke on subpath hosting (GitHub Pages) | Cache URLs derived from registration scope; cache version bumped |
| 9 | `showAIForecast` checked inconsistently (`!== false` vs truthy) | Single accessor, consistent default |
| 10 | "Report" mobile tab duplicated content; fake bottom nav | Removed; single scroll layout, report content folded into Insights |
| 11 | Virtual Garden emoji feature tied to old UI | Removed with the old UI |
| 12 | README claims (30 s updates, 14-day WeatherAPI) didn't match reality | README rewritten to match shipped behavior |

## 6. Engineering requirements

- Vanilla JS, zero dependencies, zero external font/CDN requests.
- PWA: manifest + service worker with offline shell + API network-first.
- Accessibility: focus styles, `aria-*` on interactive elements, keyboard
  shortcuts (Ctrl+K, R, U, L, S, T, E, F, ?, Esc), 40 px+ touch targets,
  safe-area insets, `user-scalable` kept default (zoom allowed).
- Data sources: Open-Meteo (primary), wttr.in + NWS (fallback chain),
  WeatherAPI.com (opt-in key). Nominatim geocoding for search/reverse-geocode.
- All user data stays in `localStorage`; privacy modal with storage inventory,
  export and delete-all remains.
- File layout: `index.html`, `css/styles.css`, `js/icons.js`, `js/sky.js`,
  `js/app.js`, `js/privacy.js`, `ai-forecast.js`, `sw.js`, `manifest.json`.

## 7. Acceptance checklist

- [x] No legacy UI markup, classes or emoji icons remain
- [x] Weather scene animates for clear/partly/cloudy/fog/rain/snow/thunder, day & night
- [x] Gradient cross-fades when conditions or day/night change
- [x] Hourly curve, daily range bars and sun arc render correct, local times
- [x] Search results are XSS-safe; all external text is escaped
- [x] No API key in source; sources selectable in Settings
- [x] Reduced-motion and tab-hidden pause both work
- [x] PWA installable; offline shell served by service worker on subpaths
- [x] Works on iOS Safari (safe areas), Android, desktop
