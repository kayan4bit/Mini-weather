# BloodyWeather 4.1.0 for Android

**Blood Native app · arm64-v8a · minSdk 28 (Android 9+) · signed debug APK · no JavaScript, no WebView**

The whole app is written in Blood with Blood Native (Plasma). It reads the GPS, fetches Open-Meteo, decodes and analyses the forecast with the same Blood engine as the website, and schedules local alerts on the device. There is no server, no account, no analytics and no tracking.

## Download

- `BloodyWeather-4.1.0.apk` — install on an arm64 Android phone (Android 9 or newer).
- `BloodyWeather-4.1.0.apk.sha256` — SHA-256 checksum of the APK.

Package: `dev.bloodnative.plasma.bloodyweather` · version 4.1.0 · build 5 (versionCode 5).
Permissions: internet, fine + coarse location, notifications (optional, asked only when you enable alerts).

## What is new in 4.1.0

### Bug fixes
- **City search now works with the real Open-Meteo geocoding reply.** v4.0.0 decoded `label/lat/lon` fields, but the geocoder returns `name/latitude/longitude`. Results are now decoded from the real shape and shown as "City, Region, Country".
- **Severe alerts use a stable key per advisory kind** instead of the list position. Adding the air-quality advisory no longer shifts the key, so an alert cannot repeat or get skipped on refresh.
- **Air quality retries once per refresh** when it failed before (`air_tried`), instead of never retrying for that place.
- **Retry keeps the chosen city** after a failed fetch or offline start.
- **No duplicate AQI advisory**: the air-quality card is added once, and the advisory list is rebuilt from the Blood engine on every load.

### New features
- **Saved place, encrypted on the device.** The last place and the alert switch are stored with AES-GCM through the Android Keystore (Blood Native `secure` storage). Start the app and it opens straight on your place.
- **Search on every screen**: welcome and error screens now have city search, so a denied GPS permission or no connection never traps you.
- **"Forget saved place"** removes the encrypted record and returns to the welcome screen.
- **Share forecast** sends a plain-text summary through the Android share sheet.
- **Sun and UV details**: today's high/low, UV index, sunrise and sunset in the main card.
- **More private first screen**: explains encryption, and the loading screen shows which place is being fetched.

### UI
- Pure black dot-matrix theme with one red accent, square corners and thin lines.
- Dot-matrix section headers (`● NEXT HOURS`, `● NEXT 7 DAYS`, `● ADVISORIES`) and a cleaner hero card.

## Honest limits
- The APK contains only arm64-v8a native code. The Blood compiler emits android-arm64 only, so x86_64 emulators refuse it (`INSTALL_FAILED_NO_MATCHING_ABIS`).
- The app is checked with `blood check`, 10 Blood app tests and `apksigner verify`. It was **not run on a real phone or an arm64 emulator** while building this release: this build machine is an x86_64 host with 3.9 GB RAM and cannot run an arm64 Android guest.
- Forecast advisories are derived from the forecast. They are not official weather warnings. Official warnings come from your national weather service.

## Privacy
- Coordinates go only to Open-Meteo (`api.open-meteo.com`, `air-quality-api.open-meteo.com`, `geocoding-api.open-meteo.com`).
- The saved place is stored encrypted with an Android Keystore key (AES-256-GCM).
- No account, no cookies, no analytics, no push server. Alerts are local notifications only.
