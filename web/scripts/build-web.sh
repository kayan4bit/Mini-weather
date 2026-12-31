#!/usr/bin/env bash
# Build the all-Blood website into dist/.
# 1. Sync the wx.* Blood engine from blood/src.
# 2. Compile the Blood app to WebAssembly with Blood Native's web exporter
#    (outputs app.wasm and the Blood Native runtime.js).
# 3. Shrink app.wasm with wasm-opt -Oz when the tool is present.
# 4. Put content hashes in the asset names and in index.html, so every asset
#    can load from browser cache forever and a new build busts the cache.
# 5. Add the static shell, styles, favicon and the deploy worker.
set -euo pipefail
cd "$(dirname "$0")/.."
WEB="$PWD"
ROOT="$(cd .. && pwd)"
OUT="$ROOT/dist"
BN="${BLOOD_NATIVE:-$HOME/blood-native}"
WASM_OPT="${WASM_OPT:-$BN/node_modules/.bin/wasm-opt}"
export PATH="$HOME/.blood/bin:$HOME/.local/bin:$PATH"

./scripts/sync-engine.sh

rm -rf "$OUT"
mkdir -p "$OUT"
( cd "$BN" && node packages/blood-native/bin/blood-native.mjs export --project "$WEB" "$OUT" )

# The app ships its own shell (no index.js is generated: the app is pure Blood).
rm -f "$OUT/index.js"

# Shrink the WebAssembly module (about 6% smaller raw, 5% smaller gzipped).
if [ -x "$WASM_OPT" ]; then
  "$WASM_OPT" --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
    --enable-mutable-globals --enable-reference-types --enable-multivalue \
    -Oz --strip-debug --strip-producers "$OUT/app.wasm" -o "$OUT/app.opt.wasm"
  mv "$OUT/app.opt.wasm" "$OUT/app.wasm"
  echo "wasm-opt: ok"
else
  echo "wasm-opt: not found, skipping size pass"
fi

h12() { sha256sum "$1" | awk '{print substr($1,1,12)}'; }

V=$(h12 "$OUT/app.wasm")
RH=$(h12 "$OUT/runtime.js");      mv "$OUT/runtime.js" "$OUT/runtime.$RH.js"
BH=$(h12 "$WEB/blood-native.css"); cp "$WEB/blood-native.css" "$OUT/blood-native.$BH.css"
SH=$(h12 "$WEB/site.css");        cp "$WEB/site.css" "$OUT/site.$SH.css"
FH=$(h12 "$WEB/favicon.svg");     cp "$WEB/favicon.svg" "$OUT/favicon.$FH.svg"

sed -e "s/__VERSION__/$V/g" \
    -e "s/__RUNTIME_HASH__/$RH/g" \
    -e "s/__BNCSS_HASH__/$BH/g" \
    -e "s/__SITE_HASH__/$SH/g" \
    -e "s/__FAVICON_HASH__/$FH/g" \
    "$WEB/index.html" > "$OUT/index.html"

cp "$WEB/worker.js" "$OUT/freebuff-worker.js"

echo "built dist/ (version $V):"
ls -la "$OUT"
echo "gzip: app.wasm $(gzip -9 -c "$OUT/app.wasm" | wc -c) bytes, runtime.$RH.js $(gzip -9 -c "$OUT/runtime.$RH.js" | wc -c) bytes"
