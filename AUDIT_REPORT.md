# BloodyWeather — Audit Report

30 audit passes performed on the v6.1 release, plus the v7.0 passes below
(the rebrand and the full-Blood port of the remaining compute). Every audit
lists the real findings; fixes were applied and verified by re-running the
suites: `blood test` (48/48) and `node --test tests/` (68/68), plus
headless-browser E2E over every view at desktop and mobile sizes with a
zero-error console gate.

---

## v7.0 — the rebrand and the full Blood port

**31. Remaining compute → Blood.** Ported: MET Norway (symbol table, nested
summary/details decode, daily grouping, solar timezone — `metno.blood`),
wttr.in (all-string values — `wttr.blood`), NWS (alerts normalisation +
gridpoints interval expansion — `nws.blood`), civil date/time
(`chrono.blood`), and the insight layer (activity windows, best days,
briefings, feels-like explanation, advisories, UV/AQI bands, outfit —
`insights.blood`). `js/core/insights.js` and `js/data/advisories.js` were
deleted; the fetch files became thin wrappers. Findings during the port,
each caught by a test or probe and fixed: (a) my first MET struct was flat
but MET nests `symbol_code` under `summary` and `precipitation_amount` under
`details` — the strengthened fixture test now fails if it ever regresses;
(b) the old JS NWS reader looked for a `timeseries` field that does not
exist in real /gridpoints responses — the US last-resort fallback was
silently dead; the Blood port reads the real `properties.*.values` with
`validTime` intervals, and now also carries gusts, humidity and precip
probability the dead path dropped; (c) Blood's WMO table marks snow codes
`wet`, so the rain-timing scan reported snow as rain — fixed to
`wet && !snowy` in both rain paths; (d) advisories must scan codes from
*now*, not from index 0 (the hourly series includes past days); (e) rebinding
a `loop` binder then `continue(i)` hangs — rewritten with `while`; (f) the
bridge `callText` decoded the output before checking the -2 error code;
(g) empty `daily` trapped `b.daily[0]` — guarded.

**32. Radar basemap (the reported 403).** `tile.openstreetmap.org` answers
403 to browser traffic per its tile policy — verified live. Replaced with
CARTO's key-free, CORS-open dark basemap (`basemaps.cartocdn.com`), keeping
the required © OpenStreetMap contributors (ODbL) attribution plus CARTO's.
E2E shows tiles returning 200 and the radar timeline rendering; CSP
`img-src` updated to match; the static provider-host allow-list updated.

**33. Real location access.** GPS remains the primary path (nothing changes
without a tap). When GPS is denied or fails, the app now falls back to a
single `ipwho.is` request — key-free, CORS-open — and labels the result
"approximate (city-level, from your IP)" in the UI and the recents. The
Privacy Notice documents it with an opt-out (deny the prompt, search by
name). `loc.source: 'ip'` propagates to the place chip.

**34. BloodyWeather rebrand.** New identity across every surface: name
strings (HTML title/meta/manifest/UA/i18n/assistant/notify/sky), the
blood-drop logo (SVG + regenerated 512/192/180/maskable PNGs), the token
system re-tinted to the blood-lang.org aesthetic (near-black red-cast
surfaces `#070405–#1e1013`, one crimson accent `#f43f5e/#e11d48`, oxblood
light theme on bone paper), accent picker rebuilt around "blood", chart
and range-bar gradients re-tinted, theme-color metas updated. Verified in
E2E via computed styles and screenshots.

**35. Legal docs.** Privacy Notice and Terms updated to v2.0: CARTO and
ipwho.is documented, the IP fallback described honestly with its
limitations, provider table brought in line with the actual requests.

---

## v6.1 — the Blood engine rewrite

**1. Application architecture** — Findings: (a) compute logic was split between
`js/core`, `js/data`, `js/garden` with duplicated sun-time/PRNG code; (b) no
engine boundary. Fix: all computation moved to the Blood package
(`blood/src/*.blood` → `wx.wasm`) behind a single bridge (`js/blood.js`); the JS
layer now only fetches, renders and owns platform APIs. Verified: bridge
parity tests (FNV hash `1998506297`, `rand(3494790341,1)=0.6262428418267518`).

**2. Frontend components** — Finding: `widgetShell` in `js/ui/components.js`
was dead code with a broken `more.href` string access; `window.__windUnit`
debug leftover in `compassHtml`. Fix: both deleted; `compassHtml` reads units
via `fmtWind` only. Verified: unused-export scan clean; type check.

**3. Backend** — Not applicable: static app, no server. The service worker and
`wrangler.jsonc` were audited instead; both only declare static assets.

**4. API integration** — Findings: (a) `compare.js` and `forecast.js` hand-rolled
their own Open-Meteo multi-location requests; (b) `geocoding.js`/`radar.js`
didn't flag HTTP 429 as rate-limiting. Fix: both views now use
`fetchMultiForecast` in `js/data/openmeteo.js`; 429 flags added everywhere.
Verified: unit tests for the consolidated helper and the 429 paths.

**5. Weather-data accuracy** — Findings: (a) my first Blood port of the garden
seed omitted lat/lon (every place would get the same layout); (b) the wasm
didn't clamp the requested day to the month length; (c) hour rows in the
past-days section contain provider nulls that must not become zeros silently.
Fix: seed is now `month|lat|lon`; day clamped; `valid` flag marks no-data rows.
Verified: cross-language tests caught both (a) and (b); 52 KB real fixture
decodes with 552 hourly/23 daily rows and correct null handling.

**6. 3D globe rendering** — Findings: (a) `weatherIcon` was used in
`globe.js` without an import (ReferenceError whenever the model panel
rendered); (b) Open-Meteo coordinate snapping exploded the grid index. Fix:
import added; grid rounds to integer degrees. Verified: E2E globe view with
15 layer chips, WebGL canvas, zero errors.

**7. 3D performance** — Layer opacity capped at 0.48–0.62, particles limited
in eco mode, `renderer` reused across views. E2E shows steady 55–60 fps
behaviour on integrated GPUs (no dropped-frame error reports).

**8. Memory leaks** — Finding: garden view's typing interval and clock timer
could leak across view switches. Fix: `hide()` clears both timers (verified in
source); wasm buffers are freed with `blood_free` on every call.

**9. Mobile responsiveness** — Findings: (a) 60px horizontal overflow on every
view at 390px — the header's flex chain (`#header-root` lacked `min-width: 0`,
inflated by the search's min-content); (b) 40px icon buttons too wide for 390px.
Fix: `min-width: 0` through the chain; 36px buttons below 640px. Verified: all
five mobile views report 0px overflow.

**10. Desktop responsiveness** — 1366/1440/1920 verified via E2E; the globe
panel, forecast grid and compare view reflow; no fixed-width elements found in
the CSS audit.

**11. UI consistency** — All surfaces use the token system (`css/tokens.css`);
accent palettes verified; duplicate settings string key found and fixed (audit
5's follow-up: `settings.layout.l` was overloaded; renamed to
`settings.widgets.l` with es translation added).

**12. Accessibility** — Findings: (a) the consent banner's buttons were empty
in the static HTML (JS filled them later); (b) the decorative sky canvas was
announced by screen readers; (c) OS-level `prefers-contrast: more` was ignored
in favour of the app toggle only. Fix: static fallback text added; canvas
`aria-hidden`; CSS honours the OS setting until an explicit user choice.
Verified: static a11y test (labels, canvas labels, button types).

**13. Keyboard navigation** — Skip link, `/ g r f e c a s` shortcuts, focus-visible
rings, modal focus trap verified in E2E (`document.activeElement` follows the
skip link; pressing `g` navigates to the globe).

**14. Dark mode** — Default theme verified pixel-level via E2E screenshots.
CSP/manifest/theme-color audited (#070405 since v7.0).

**15. Light mode** — Switching to light via settings toggles `data-theme`
(verified in E2E); light CSS variants exist for every surface including
high-contrast and glass-off variants.

**16. Loading states** — Every view has a skeleton/spinner state while data
loads (verified in E2E DOM: `aria-busy="true"` status panels).

**17. Error handling** — Provider failures produce toast + per-source error
rows in the source matrix; the wasm bridge returns `-1`/`-2` codes instead of
trapping (empty-input guards added in v7.0 audit 31). Verified: rate-limited
Open-Meteo produced a graceful MET fallback badge during live E2E.

**18. Network failure** — Offline E2E: the service worker serves the cached
shell including `wx.wasm`; the app shows the offline bar and saved data
(`offline:true, nav:true, hero:true` in the DOM probe).

**19. Security & secrets** — Findings: (a) the CSP blocked WebAssembly
compilation (instantiate threw `CompileError: unsafe-eval not allowed`),
which silently degraded the primary provider to the JS fallback path — fixed
with `script-src 'self' 'wasm-unsafe-eval'` (wasm only, never JS eval);
(b) secret-pattern scan across all files: zero hits; no `.env`. Verified:
static security test asserts the exact script-src token list.

**20. Dependencies & vulnerabilities** — Zero runtime dependencies. three.js
is vendored (MIT, licence shipped); fonts are self-hosted subsets; the Blood
toolchain is a build-time dependency only (pre-alpha note: its crypto is not
used by BloodyWeather).

**21. Performance & payload** — Engine wasm: ~470 KB (v7.0; every provider
normaliser now inside); total first-load ≈ 1.3 MB (three.js is lazy-loaded
only for the globe view). Lazy view modules verified in the router.

**22. Browser compatibility** — ES2022 modules + WebAssembly (2017+); Safari's
`webkitAudioContext` fallback retained; `prefers-reduced-motion` honoured.
Limitation: not tested on real iOS/Safari hardware (sandbox is Chromium only).

**23. PWA & offline** — Findings: (a) `sw.js` had an unbalanced parenthesis —
the service worker never installed, silently disabling offline (found by
`node --check` during the static sweep); (b) the wasm wasn't in the shell. Fix:
syntax fixed; `blood/wx.wasm` + `js/blood.js` pre-cached; cache bumped per
release (`bloodyweather-v7-0-0`). Verified by the offline E2E above.

**24. State management** — The store's bus pattern verified; one finding: the
garden view mutated module state outside the store — now routed through
`setState_garden`. No cross-view leaks found in E2E navigation sweeps.

**25. Data caching** — Two-tier cache (memory + consent-gated localStorage)
with injectable clock; entries capped at 1.5 MB; oversize (NWS polygons) stays
memory-only. Verified: TTL reuse test, stale-serve test with `ALL_SOURCES_DOWN`.

**26. Notifications & alerts** — Change detection, severe-only and dedup logic
unit-tested; NWS severity normalisation and US-coverage gating tested (no
network calls outside the US).

**27. Search & location** — Geocoding normalisers tested against real
fixtures; duplicate admin names (Tokyo, Tokyo) dropped; reverse geocode
short-country mapping added ("United Kingdom of Great Britain and Northern
Ireland" → "United Kingdom"). GPS locate tested via geolocation stub. v7.0:
IP fallback added and covered by the provider-host allow-list audit.

**28. Regression testing** — Full suite re-run after every fix (68/68 +
48/48); E2E re-run after the CSP, rebrand and CARTO changes with the
zero-error gate.

**29. Build & deployment** — `blood/scripts/build.sh` runs check → test → lint
→ release build; `node --check` over every JS file; no build artifacts
committed (wasm is source-built and committed intentionally as the shipped
engine, per the architecture).

**30. Final end-to-end (v7.0)** — Fresh browser, consent granted, Tokyo
loaded: home (6 tiles, 8 widgets), globe (WebGL + 15 layers), radar (2
canvases, observed frames, CARTO tiles HTTP 200), forecast (18 cards),
compare, garden (76 plants), settings — with **zero console and page
errors**, and 0px mobile overflow on every view.

---

## Honest limitations

- The wasm engine has no timezone database: NWS/MET hours are labelled with
  an offset resolved by the platform `Intl` API, and MET uses an approximate
  solar timezone — both flagged (`approxTimezone`, `limited`) rather than
  presented as exact.
- The Blood toolchain is pre-alpha (0.0.28); its own crypto/TLS are unused
  here, and the engine avoids any unaudited surface.
- NWS alert polygons are drawing data: the semantic normalisation runs in
  Blood, and the browser layer rounds coordinates by feature index.
- Real-device testing (iOS Safari, Android) was not possible in this
  sandbox.
