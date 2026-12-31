# BloodyWeather — Blood everywhere

## What runs in Blood
The whole computation layer is in `blood/` and builds to `blood/wx.wasm`:

| Module | Role |
| --- | --- |
| `providers.blood`, `metno.blood`, `nws.blood`, `wttr.blood` | decode weather provider JSON into one bundle |
| `astro.blood`, `chrono.blood`, `units.blood`, `fmt.blood` | sun, moon, time, units, formatting |
| `feels.blood`, `insights.blood`, `garden.blood`, `roast.blood` | feels-like maths, advisories, garden, roast |
| `icons.blood`, `assistant.blood`, `geo.blood` | icon SVG + text, assistant intent, geocoding normalisers |
| `bridge.blood` | the exported wasm entry points |

The website `js/blood.js` loads `wx.wasm` and checks its SHA-256 before it runs.
The thin JavaScript left in `js/` only touches the DOM, network and WebGL,
which wasm cannot reach directly.

Engine tests: `cd blood && blood test` — 71 tests pass.
Site tests: `node --test tests/*.test.mjs` — 68 tests pass.

## Android app (Blood Native · Plasma)
`mobile/` is a standalone Blood Native app. It has no JavaScript,
no React Native and no WebView.

- `mobile/src/main.blood` — the whole app: state, updates and views.
- `mobile/src/engine/` — a copy of the shared `blood/src` engine
  (keep it in sync with `mobile/scripts/sync-engine.sh`).
- `mobile/plasma.json` — app permissions: location and notifications.

What the app does:
- Asks for location, reads the GPS fix, fetches live Open-Meteo weather.
- Shows current conditions, the next 10 hours and the next 7 days.
- Builds forecast advisories in Blood and can schedule local alerts
  for severe ones (once per day).
- Refreshes every 10 minutes.
- Sends coordinates only to Open-Meteo. No account, no cookies, no tracking.

App tests: `blood test` inside the app workspace — 10 app tests pass.

### Build the APK
```bash
export JAVA_HOME=$HOME/android-tools/jdk21
export ANDROID_HOME=$HOME/android-tools/sdk
export ANDROID_NDK_HOME=$HOME/android-tools/sdk/ndk/27.1.12297006
export BLOOD_CC="$(echo $ANDROID_NDK_HOME/toolchains/llvm/prebuilt/*/bin)/clang"
cd $HOME/blood-native
./standalone/build android <path>/mobile
# output: .build/android/Tour.apk  (signed debug APK, arm64-v8a)
```
The built APK goes to `mobile/build/BloodyWeather-4.1.0.apk` with its
`.sha256` checksum. Package: `dev.bloodnative.plasma.bloodyweather`.
Permissions: INTERNET, ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION,
POST_NOTIFICATIONS. GitHub Releases are published by
`.github/workflows/release.yml` (tag `v<version>` from `mobile/plasma.json`,
APK + checksum attached, notes from `mobile/RELEASE_NOTES.md`).

Note: the APK was built and signature-checked, but not run on a device
or emulator here.

## Live site
- Production URL: https://bloodyweather-qrylp7.freebuff.site
- The site worker (`freebuff-worker.js`) serves the Blood engine at `/blood/wx.wasm`
  and blocks private paths (`/blood/*` except the engine, `/mobile`, `/tests`,
  `/scripts`, `/docs`, `/.git`).
- Response headers: `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Permissions-Policy` (geolocation only for self),
  `Cross-Origin-Opener-Policy: same-origin`.
- `dist/` is the upload folder for the worker (it is rebuilt from the repo files).

## 3.0 — Nothing dot-matrix remake
- New UI: the old CSS was removed and rewritten in a Nothing OS-inspired dot-matrix style
  (`css/tokens.css`, `base.css`, `views.css`, `globe.css`, `icons.css`):
  pure black canvas with a dot grid, square corners, dashed dividers, mono uppercase
  labels, one signal red accent, dotted bars and corner marks.
- 20 new Blood modules (with 12 new tests, 71 Blood tests in total):
  `dew`, `wetbulb`, `humidex`, `beaufort`, `windrose`, `visibility`, `pressure_trend`,
  `uv`, `air`, `hydrate`, `run`, `cycle`, `stargaze`, `laundry`, `sleep`, `pollen`,
  `paint`, `fishing`, `mood`, `dotmatrix` (●○ dot bars for the Nothing style).
  They are exposed to the site through one wasm call: `wx_lab` / `labBlood()`.
- Android app 3.0.0 (build 3, versionCode 3):
  `mobile/build/BloodyWeather-3.0.0.apk` — signed debug APK, arm64-v8a,
  adds the dot-matrix theme, dew point, Beaufort scale, humidity dot bar and a
  weather mood line, plus the earlier city search and air quality (US AQI).
  It has an app icon (dot-matrix cloud + red bar) at `mobile/icon.png`.
  Icon note: the APK icon needs a small patch in the local blood-native
  `standalone/android/run.sh` (compile `$app_dir/icon.png` into
  `mipmap-xxxhdpi/ic_launcher.png` and add `android:icon` to the manifest).
- APK SHA-256 (3.0.0): `1e6b66a7fa0114c06855114329431ca2020e1fdd90b0c57ba0d4b19c094e65ae`

## 4.0 — pure black dots, sounds, app fixes
- Site: removed the animated sky layer (sun, clouds, moon, stars) and `js/sky.js`.
  The page is now pure black with a white dot grid; cards, header and nav are black
  with thin white lines, square corners and one red accent. The hero sunrise card
  lost the sun-arc drawing and keeps the sunrise/sunset times as text.
- Added the Blood "Weather lab" widget on the home page. It calls `labBlood()`
  (wasm `wx_lab`) and shows dew point, wet bulb, humidex, Beaufort, UV burn time,
  pressure trend, hydration, running, cycling, stargazing, laundry, sleep, pollen,
  paint drying, fishing, mood and a dot-matrix humidity bar.
- Sound effects: UI clicks and key ticks are now on by default (`uiSfx: true`).
  `js/app.js` installs the effects at boot for the whole site (before, only the
  garden view wired them). Toggle in Settings or in the Garden sound panel.
- App 4.0.0 (build 4, versionCode 4): `mobile/build/BloodyWeather-4.0.0.apk`,
  arm64-v8a, debug-signed, dot-matrix app icon.
  Fixes:
  - Air quality fetch no longer loops forever when the AQI request fails
    (new `air_tried` flag, one request per place).
  - Refresh no longer clears the AQI row and AQI is passed to the advisory engine.
  - Poor air quality now creates an advisory, and US AQI >= 201 schedules a
    severe notification (also when alerts are already on).
  - Dew point and humidity dots use a safe fallback when humidity is missing.
  - UI restyled to match the site: pure black cards, square corners, thin lines,
    dot-matrix header and welcome stripe; smaller header so it does not clip.
  APK SHA-256 (4.0.0): `a34fe5e71649c6fef45858fd64885967b5aa0ef97887461c959a048bca6ff7eb`
- Emulator note: the APK has only arm64-v8a code (the Blood compiler emits
  android-arm64 only). The x86_64 Android 11 emulator refuses to install it
  (`INSTALL_FAILED_NO_MATCHING_ABIS`). An arm64 image cannot run on this x86_64
  host: the Android emulator refuses arm64 guests on x86_64, and the bundled
  qemu-system-aarch64 aborts on this 3.9 GB RAM VM. The app was checked with
  `blood check` and Blood app tests, not on a live emulator.

## 4.1 — privacy, security, bug fixes and a real release
- **Android 4.1.0 (build 5, versionCode 5)**: `mobile/build/BloodyWeather-4.1.0.apk`
  (arm64-v8a, debug-signed, dot-matrix icon).
  APK SHA-256: `6b2b6c9a09d61e1fb2ef48098368c9069006e83bcf5f7616a9c79361b729f291`
  GitHub Release: <https://github.com/kayan4bit/Mini-weather/releases/tag/v4.1.0>
  - Fix: city search decodes the real Open-Meteo geocoding reply
    (`name/latitude/longitude`, region, country) — v4.0.0 expected other keys.
  - Fix: severe alerts use a stable key per advisory kind (no repeats/skips).
  - Fix: air quality retries once per refresh; no duplicate AQI advisory;
    retry keeps the chosen city.
  - New: encrypted last place + alert switch (AES-256-GCM, Android Keystore via
    Blood Native `secure` storage), restored on start.
  - New: city search on welcome and error screens, "Forget saved place",
    "Share forecast", today's high/low, UV, sunrise and sunset.
  - UI: dot-matrix section headers, cleaner hero, privacy copy.
  - Tests: 10 Blood app tests (saved place, corrupt record, search, retry,
    forget, share, alerts). The APK is still not run on a device or emulator
    (arm64 only; this x86_64 host cannot run an arm64 Android guest).
- **Site 4.1**:
  - Privacy: `ipFallback` is now opt-in (off by default) — with GPS denied the
    app asks you to search and sends nothing to ipwho.is. Coordinates are
    rounded to 3 decimals (~110 m) before every provider request. Stored
    favorites/recents/last place are validated and trimmed; saved weather
    cache expires after 7 days; Settings shows how much is stored and can
    erase cached weather separately. The saved AI key is never rendered back
    into the page.
  - Security: worker sends Content-Security-Policy, HSTS,
    Cross-Origin-Resource-Policy, X-Permitted-Cross-Domain-Policies and
    blocks more private paths (`.github`, README/AUDIT/DESIGN docs, configs);
    CSP adds `frame-ancestors 'none'`.
  - New: Share weather (native share or clipboard) and Read briefing aloud
    (on-device Web Speech, no network) buttons on the hero.
  - UI fixes: light theme no longer has hard-coded black cards; widget menu
    no longer adds a document click listener per render; welcome screen no
    longer stacks click listeners; settings no longer crashes when the
    Notification API is missing; forecast calendar dead code removed.
  - Service worker cache `bloodyweather-v12-1-0`.
- **Release workflow**: `.github/workflows/release.yml` publishes tag
  `v<version>` and a GitHub Release with the APK and `.sha256` file whenever
  `mobile/plasma.json`, the APK or the release notes change.
