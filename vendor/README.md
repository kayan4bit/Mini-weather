# Vendored assets

Everything BloodyWeather needs at runtime is self-hosted — no CDN requests
leave the user's browser when they use the app. These files are binaries that
git stores as-is; this directory documents exactly what they are, where they
come from, and how to restore them.

Run `bash scripts/setup.sh` to fetch anything missing (every file is
sha256-pinned, so a corrupted or tampered download fails loudly). The
[engine CI](../.github/workflows/engine.yml) does the same on every push.

| File | What it is | Source |
|---|---|---|
| `vendor/three/three.module.min.js` | three.js **r160** (MIT) — WebGL rendering for the 3D globe | [unpkg three@0.160.0](https://unpkg.com/three@0.160.0/build/three.module.min.js) |
| `vendor/three/LICENSE` | three.js MIT licence text | the three.js repository |
| `assets/earth/*.jpg` | NASA Blue Marble-derived day / night / bump / water-specular globe textures | the project's live deployment (see below) |
| `assets/fonts/*.woff2` | Self-hosted latin subsets of Inter (OFL) and Space Grotesk (OFL) | the project's live deployment |

The earth textures are project-provided files without a canonical download
URL of their own, so `scripts/setup.sh` restores them (and the font subsets)
from the project's own live deployment, `https://bloodyweather-s359.zai-ai.site`,
verifying each file's SHA-256 before accepting it. If you would rather not
fetch from there, place your own NASA Blue Marble derivatives (2048 px JPG)
under `assets/earth/` with these names: `earth-day.jpg`, `earth-night.jpg`,
`earth-bump.jpg`, `earth-water.jpg`.

## The engine

`blood/wx.wasm` is **built from source** in this repository — it is the
compiled form of `blood/src/*.blood`:

```sh
bash blood/scripts/build.sh    # check → test → lint → blood/wx.wasm
```

The CI workflow builds and commits it on every push, so a fresh clone
contains a working engine; rebuilding it locally after editing the Blood
sources is the normal development loop.

## Why binaries are not all committed as text

They are committed as binaries in the local repository; the ones restored
by `scripts/setup.sh` are simply reproduced deterministically instead of
being carried by hand. The pinned SHA-256 hashes in that script are the
integrity guarantee either way.
