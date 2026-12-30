#!/usr/bin/env bash
# Build the Blood engine → blood/wx.wasm (requires `blood` and Clang 16+ on PATH,
# or BLOOD_CC=/path/to/clang; get the toolchain: https://blood-lang.org).
set -euo pipefail
cd "$(dirname "$0")/.."
blood check --all-errors
blood test
blood lint
blood build wx.bridge --emit cdylib --target wasm32-unknown-unknown --release -o wx.wasm
echo "built wx.wasm ($(wc -c < wx.wasm) bytes)"
