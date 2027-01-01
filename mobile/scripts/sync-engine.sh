#!/usr/bin/env bash
# Keep the mobile app's copy of the Blood engine in sync with blood/src.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p src/engine
for f in air assistant astro beaufort brightsky chrono cycle dew dotmatrix feels fishing fmt garden geo humidex blend hydrate icons insights laundry metno mood nws paint pollen pressure_trend providers roast run sleep stargaze units uv visibility wetbulb windrose wmo wttr; do
  cp "../blood/src/$f.blood" "src/engine/$f.blood"
done
echo "engine synced ($(ls src/engine | wc -l) files)"
