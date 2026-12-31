#!/usr/bin/env bash
# Build the all-Blood website into dist/.
# 1. Sync the wx.* Blood engine from blood/src.
# 2. Compile the Blood app to WebAssembly with Blood Native's web exporter
#    (outputs app.wasm and the Blood Native runtime.js).
# 3. Put our static shell, styles and the deploy worker beside them in dist/.
set -euo pipefail
cd "$(dirname "$0")/.."
WEB="$PWD"
ROOT="$(cd .. && pwd)"
OUT="$ROOT/dist"
BN="${BLOOD_NATIVE:-$HOME/blood-native}"
export PATH="$HOME/.blood/bin:$HOME/.local/bin:$PATH"

./scripts/sync-engine.sh

rm -rf "$OUT"
mkdir -p "$OUT"
( cd "$BN" && node packages/blood-native/bin/blood-native.mjs export --project "$WEB" "$OUT" )

# The app ships its own shell (no index.js is generated: the app is pure Blood).
rm -f "$OUT/index.js"
cp "$WEB/index.html" "$OUT/index.html"
cp "$WEB/blood-native.css" "$OUT/blood-native.css"
cp "$WEB/site.css" "$OUT/site.css"
cp "$WEB/favicon.svg" "$OUT/favicon.svg"
cp "$WEB/worker.js" "$OUT/freebuff-worker.js"

echo "built dist/:"
ls -la "$OUT"
