# BloodyWeather 5.0.0 for Android

**Blood Native app · arm64-v8a · minSdk 28 (Android 9+) · signed debug APK · no JavaScript, no WebView**

The whole app is written in Blood with Blood Native (Plasma). It reads the GPS, fetches Open-Meteo, decodes and analyses the forecast with the same Blood engine as the website, and schedules local alerts on the device. There is no server, no account, no analytics and no tracking.

## Download

- `BloodyWeather-5.0.0.apk` — install on an arm64 Android phone (Android 9 or newer).
- `BloodyWeather-5.0.0.apk.sha256` — SHA-256 checksum of the APK.

Package: `dev.bloodnative.plasma.bloodyweather` · version 5.0.0 · build 6 (versionCode 6).
Permissions: internet, fine + coarse location, notifications (optional, asked only when you enable alerts).

## What is new in 5.0.0
- **Weather lab row on the main card**: wet bulb, humidex (with comfort band) and the UV band, computed by the Blood engine from the live reading.
- All the 4.1.0 work is included:
  - Fixed city search: it now decodes the real Open-Meteo geocoding reply (`name/latitude/longitude`, region, country).
  - Severe alerts use a stable key per advisory kind. Air quality retries once per refresh. No duplicate air-quality advisory. Retry keeps the chosen city.
  - Encrypted saved place and alert switch (AES-256-GCM through the Android Keystore). Restored on start.
  - City search on welcome and error screens. Forget saved place. Share forecast. Today's high/low, UV, sunrise and sunset.
  - Pure black dot-matrix UI with one red accent.

## Honest limits
- The APK contains only arm64-v8a native code. The Blood compiler emits android-arm64 only, so x86_64 emulators refuse it.
- The app is checked with `blood check`, 10 Blood app tests and `apksigner verify`. It was **not run on a real phone or an arm64 emulator** while building this release.
- Forecast advisories are derived from the forecast. They are not official weather warnings.

## Privacy
- Coordinates go only to Open-Meteo, rounded to 3 decimals in the request.
- The saved place is stored encrypted with an Android Keystore key (AES-256-GCM).
- No account, no cookies, no analytics, no push server. Alerts are local notifications only.
