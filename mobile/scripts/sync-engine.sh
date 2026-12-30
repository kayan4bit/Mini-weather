#!/usr/bin/env bash
# Keep the mobile app's copy of the Blood engine in sync with blood/src.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p src/engine
for f in providers geo wmo astro feels insights chrono units fmt icons assistant metno nws wttr roast garden; do
  cp "../blood/src/$f.blood" "src/engine/$f.blood"
done
echo "engine synced ($(ls src/engine | wc -l) files)"
