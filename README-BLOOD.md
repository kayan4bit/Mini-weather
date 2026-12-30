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

Engine tests: `cd blood && blood test` — 59 tests pass.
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

App tests: `blood test` inside the app workspace — 4 app tests pass.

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
The built APK is in `mobile/build/BloodyWeather-1.0.0.apk`.
Package: `dev.bloodnative.plasma.bloodyweather`.
Permissions: INTERNET, ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION,
POST_NOTIFICATIONS.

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
  `blood check` and 4 Blood app tests, not on a live emulator.
