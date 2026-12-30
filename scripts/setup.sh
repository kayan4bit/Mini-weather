#!/usr/bin/env bash
# setup.sh — make a fresh clone runnable.
#
# 1. Restores the vendored binaries (each sha256-pinned): three.js from its
#    canonical CDN, the rest from the project's own live deployment.
# 2. Builds the Blood engine: bash blood/scripts/build.sh
#
# The pinned hashes guarantee integrity: a download that does not match
# fails loudly instead of silently corrupting an asset.

set -euo pipefail
cd "$(dirname "$0")/.."

MIRROR="${MIRROR:-https://bloodyweather-s359.zai-ai.site}"

fetch() { # <url> <dest> <sha256>
  local url="$1" dest="$2" sha="$3"
  if [ -f "$dest" ] && echo "$sha  $dest" | sha256sum -c --quiet 2>/dev/null; then
    echo "ok   $dest (already present)"
    return 0
  fi
  echo "get  $dest"
  mkdir -p "$(dirname "$dest")"
  local tmp="$dest.part"
  curl -fsSL "$url" -o "$tmp"
  echo "$sha  $tmp" | sha256sum -c --quiet
  mv "$tmp" "$dest"
}

# ---- three.js r160 (canonical, MIT) ----
fetch "https://unpkg.com/three@0.160.0/build/three.module.min.js" \
  vendor/three/three.module.min.js \
  3e690ac7d180b0aadf0891bea39eec643e29e2d3e75c99b18689518665f69ba6

# ---- earth textures (served by the project's live deployment) ----
fetch "$MIRROR/assets/earth/earth-day.jpg"    assets/earth/earth-day.jpg    7d42ec18758b9f3e8c612269da58582d07d0d2244371be8614e483ebf206e885
fetch "$MIRROR/assets/earth/earth-night.jpg"  assets/earth/earth-night.jpg  e8f0888b0967e416a08a399baf137f1372de6742b7800fbe3fab8c41622ffc7e
fetch "$MIRROR/assets/earth/earth-bump.jpg"   assets/earth/earth-bump.jpg   39ecddfb1141b7df99aa46565e5d3a304b0dc3062052beecf34883c5117d7fbf
fetch "$MIRROR/assets/earth/earth-water.jpg" assets/earth/earth-water.jpg  6c67052096cfaa2569e11a553f965ea3b8e6f759010d386fdb271226a78c7314

# ---- self-hosted font subsets ----
fetch "$MIRROR/assets/fonts/Inter-latin.woff2"         assets/fonts/Inter-latin.woff2         7607354f1c7c3affaa83d5efbc70b35528d5f4a9d2976f5537c21a5ffc9caa90
fetch "$MIRROR/assets/fonts/SpaceGrotesk-latin.woff2"  assets/fonts/SpaceGrotesk-latin.woff2  0640890476fc1198ab4de571fb658de443c4d85b66466ec09534a8737ab1ce9d

# ---- icons ----
fetch "$MIRROR/icons/apple-touch-icon.png"      icons/apple-touch-icon.png      3bf587c1e9be740e40dc9b28a674779bfe11266ebf5388a23091ef4c35e1fa78
fetch "$MIRROR/icons/icon-192.png"              icons/icon-192.png              fc51a24c2d04d06b7ca1896b2b55fbeffb750134ce93722d45d255b44770d88d
fetch "$MIRROR/icons/icon-512.png"              icons/icon-512.png              42d54376ccfe8d2e0cf194be8c47e8c08e4cd0baa223eb4c1ffb67af86e59409
fetch "$MIRROR/icons/icon-maskable-512.png"     icons/icon-maskable-512.png     42d54376ccfe8d2e0cf194be8c47e8c08e4cd0baa223eb4c1ffb67af86e59409

# ---- documentation screenshots ----
fetch "$MIRROR/docs/screenshots/home-welcome.png"  docs/screenshots/home-welcome.png  36f826d6b5ca49a2b4bb0d8b1a4347e0938fdae73de152486b23af06f8ecb474
fetch "$MIRROR/docs/screenshots/home.png"          docs/screenshots/home.png          b099d20292debda7c4bfd9d4ac05f049527d9a50c222429894fbdc95ae5de578
fetch "$MIRROR/docs/screenshots/home-light.png"    docs/screenshots/home-light.png    db29592f5c526256516d844896a1398958a13ee8ce6f59f6251b209a4984d9c5
fetch "$MIRROR/docs/screenshots/globe.png"         docs/screenshots/globe.png         d0e17b1cfad20acd730ecde7cacc9c38a80702a47484f7b7aa004e439e9b143f
fetch "$MIRROR/docs/screenshots/radar.png"         docs/screenshots/radar.png         82a9ac979b20a85db534dd13c1382a6e09be01df3497908ffeef6a5638f6a86c
fetch "$MIRROR/docs/screenshots/live-radar.png"    docs/screenshots/live-radar.png    6d2cea8e589e423994bf8feb0f4a9a124c40f56432648909106f34da5ff529f9
fetch "$MIRROR/docs/screenshots/forecast.png"      docs/screenshots/forecast.png      95a29da77d53fc218ed7a2692c3a6e61a174eb5466a2238b2c73aa50e5e6d06f
fetch "$MIRROR/docs/screenshots/garden.png"        docs/screenshots/garden.png        bec3ddf5fcd2ca992efc6b8caf13f8e721fa87890115d8a20c2b047e8da6e911
fetch "$MIRROR/docs/screenshots/compare.png"      docs/screenshots/compare.png      18ce6cbb76e8ffdc7b2c4fb532412c17b4d21cf19f31df856c313febc147ea09
fetch "$MIRROR/docs/screenshots/settings.png"     docs/screenshots/settings.png     ae1d04ac0548471a9e2d9c037d542506dd35ae2cfe8f2a3230aa953ebf498e4b
fetch "$MIRROR/docs/screenshots/mobile.png"        docs/screenshots/mobile.png       c7bffab3f95d6e30afb5140c805de915bbef6376e151f2c7ed288c143802bb7a

# ---- captured test fixtures (real provider payloads, sha256-pinned) ----
fetch "$MIRROR/blood/fixtures/forecast.json" blood/fixtures/forecast.json cde2838da7021ec4770083bb8291e69d5e7e886692b064ce831d16c611739a25
fetch "$MIRROR/blood/fixtures/met-oslo.json" blood/fixtures/met-oslo.json 9f456717f0edadf59ecd55c71fbdfd1e68fb361142aeede70c35025518604d4c
fetch "$MIRROR/blood/fixtures/nws-grid-nyc.json" blood/fixtures/nws-grid-nyc.json 77d3c8f3882915a0c1e92ebf6f867c6d2288437b6244c89bb19fbb95d8e0d42c
fetch "$MIRROR/blood/fixtures/nws-points-nyc.json" blood/fixtures/nws-points-nyc.json e18e6f8f960758c24ecdf79bd122635063b81ef6f06504940e8c67ed8e86b0d6
fetch "$MIRROR/blood/fixtures/wttr-oslo.json" blood/fixtures/wttr-oslo.json 1f6d075bc2613306e93e2a3edbf5401d4e3aee92e69f4e232eee8a9123a985ae
fetch "$MIRROR/tests/fixtures/air-quality.json" tests/fixtures/air-quality.json fd6382b192c3bb82dac7559c69dfa1e79fa7bf82edcb11d87d0f59d88fe9a882
fetch "$MIRROR/tests/fixtures/archive.json" tests/fixtures/archive.json 028de33ab98fdd734cdcd7387f97a94d159cdbe7908e69c40a18353252b9a2f7
fetch "$MIRROR/tests/fixtures/forecast.json" tests/fixtures/forecast.json cde2838da7021ec4770083bb8291e69d5e7e886692b064ce831d16c611739a25
fetch "$MIRROR/tests/fixtures/geocode-search.json" tests/fixtures/geocode-search.json 0f5b0943fd652bf0b9df44ea5c5a7817cd5cc2cd175504310eb498d863d22be2
fetch "$MIRROR/tests/fixtures/grid.json" tests/fixtures/grid.json 5b96bec7b959d84155583224fa24e7928b475d9834dd505fbe628f4724a6bf7f
fetch "$MIRROR/tests/fixtures/met-oslo.json" tests/fixtures/met-oslo.json 9f456717f0edadf59ecd55c71fbdfd1e68fb361142aeede70c35025518604d4c
fetch "$MIRROR/tests/fixtures/multi-current.json" tests/fixtures/multi-current.json c21ea40d5b2d803bbb6171498f0650592e32363b75cd7de646b99f84f989b2ccb
fetch "$MIRROR/tests/fixtures/nws-alerts-sample.json" tests/fixtures/nws-alerts-sample.json 291e3b29797cf0223e39976cb98cd506a60109aaf5b4507e4d84072246c05e6f
fetch "$MIRROR/tests/fixtures/nws-grid-nyc.json" tests/fixtures/nws-grid-nyc.json 77d3c8f3882915a0c1e92ebf6f867c6d2288437b6244c89bb19fbb95d8e0d42c
fetch "$MIRROR/tests/fixtures/nws-point-alerts.json" tests/fixtures/nws-point-alerts.json e8ec08f6d87b23729bae92aa292783aa8ceaf8cc38e49f477084d253e93b37c6
fetch "$MIRROR/tests/fixtures/nws-points-nyc.json" tests/fixtures/nws-points-nyc.json e18e6f8f960758c24ecdf79bd122635063b81ef6f06504940e8c67ed8e86b0d6
fetch "$MIRROR/tests/fixtures/radar-maps.json" tests/fixtures/radar-maps.json f0e28ccaf444ec3b8f5a39fc17883b525be996adad7e66e56a3c08fd12cb67d2
fetch "$MIRROR/tests/fixtures/reverse-geocode.json" tests/fixtures/reverse-geocode.json 3686cf6a975cecabf59a4d56ded2e1add3ef8a6d36a097e34c141a05055b7849
fetch "$MIRROR/tests/fixtures/wttr-oslo.json" tests/fixtures/wttr-oslo.json 1f6d075bc2613306e93e2a3edbf5401d4e3aee92e69f4e232eee8a9123a985ae

echo
echo "assets restored. now build the Blood engine:"
echo "  bash blood/scripts/build.sh    # check → test → lint → blood/wx.wasm"
