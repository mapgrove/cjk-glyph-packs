# cjk-glyph-packs

[![CI](https://github.com/mapgrove/cjk-glyph-packs/actions/workflows/ci.yml/badge.svg)](https://github.com/mapgrove/cjk-glyph-packs/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/cjk-glyph-packs.svg)](https://www.npmjs.com/package/cjk-glyph-packs)

**Load Korean, Chinese and Japanese map labels with about 5× fewer glyph requests and bytes.** It is a one-line
plugin for **MapLibre GL JS** and **Mapbox GL JS**, with a CLI that builds everything from the glyph PBFs you
already serve.

![Loading one screen of Seoul labels: 256-codepoint ranges (top) vs cjk-glyph-packs (bottom)](docs/media/loading.gif)

*Same page, font, labels and POI icons over an OpenStreetMap base map, served over HTTP/2 with a cold cache on a
network throttled to 100 Mbps and 50 ms (about the global median for mobile). The panel on the right lists every
glyph request as the browser saw it.*

| One screen of Seoul (z15 tile, 3,365 labels, 659 distinct characters) | 256-codepoint ranges | cjk-glyph-packs |
|---|---|---|
| Glyph requests | 60 | **10** (7 packs, 3 non-CJK ranges; the index is embedded) |
| Transferred (gzip) | 5,513 KB | **921 KB** |
| Uncompressed | 8,560 KB | **1,358 KB** |
| Labels drawn, 100 Mbps / 50 ms (median of 5) | 1.46 s | **1.07 s** |
| Labels drawn, 10 Mbps / 80 ms (median of 5) | 6.34 s | **2.62 s** |

What it saves depends on the network.
- **Data** is about 5× smaller on every network: 4.5 MB less to download for this screen.
- **Time** is saved on slow or busy links. At 10 Mbps the labels appear 3.7 s sooner.
- At a typical 100 Mbps the glyphs arrive about 0.4 s sooner. With a base map loading at the same time, that
  difference is about the size of the run-to-run variation, so the video above shows both finishing at roughly
  the same time.
- **Embedding the index** removes the index request before the first pack. At 10 Mbps / 80 ms the glyphs
  finish about 0.1 s sooner (2.39 s instead of 2.49 s, median of 5), which is less than the run-to-run variation
  of the times above; those were measured with `index.pbf` fetched.

The times are from navigation to the first moment every label is drawn, measured without the base map so that
only glyphs differ. They were measured with MapLibre GL JS 6.22.0 and AppleGothic using
`demo/record/record.mjs`, and the frequency data came from Seoul, Daegu and Gwangju labels. Mapbox GL JS 3.37.0
makes the same requests.

The comparison is with fetching CJK glyphs from your server (`localIdeographFontFamily: false`). By default,
MapLibre and Mapbox do not download CJK glyphs at all: they draw them with the device's fonts, and labels then
look different on every OS.

## Contents

- [Why](#why)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Step by step](#step-by-step)
- [Checking the network](#checking-the-network)
- [API](#api)
- [CLI](#cli)
- [Compatibility and limits](#compatibility-and-limits)
- [Demo and the video](#demo-and-the-video)
- [Development](#development)

## Why

Map libraries fetch label glyphs as signed-distance-field PBFs, one file per 256 consecutive codepoints
(`{fontstack}/{range}.pbf`). That suits alphabets. Hangul, however, has 11,172 syllables and Han has tens of
thousands of characters, in no useful order. One CJK screen touches 20 to 60 ranges and downloads mostly glyphs
it never shows.

That is why MapLibre and Mapbox draw CJK with the device's own fonts by default (`localIdeographFontFamily`).
This costs CPU on every device and makes labels look different on every OS.

The characters on a map are far from uniform: a few thousand cover almost every label. cjk-glyph-packs puts the
most frequent characters together, so one screen needs a handful of files.

## How it works

```
your glyph PBFs ─┐
                 ├─ cjk-glyph-packs build ─→ packs/{fontstack}/index.pbf               (5–9 KB gzip)
frequency.tsv  ──┘                           packs/{fontstack}/{build}/{fontstack}-0.r8-24.pbf
                                                                       {fontstack}-1 …     (256 glyphs each)
```

1. **Groups.** Every CJK codepoint of the font stack goes to a group by Unicode script.
   - The groups are `Hang`, `Hani`, `Hira`, `Kana` and `Bopo`.
   - `Zyyy` holds punctuation used only with CJK (ー 「」 、 。 ・).
   - Latin, digits and all other scripts are not packed. They keep using your `glyphs` URL.
2. **Order.** Within a group, characters are sorted by how often they appear in your map's labels and cut into
   packs of 256. Characters never seen in the labels follow in codepoint order. Packs are named after the font
   stack and numbered in one sequence through all groups.
3. **Index.** One small file per font stack says which pack holds which codepoint.
4. **Client.** The plugin hooks into the map library's glyph loading.
   - For a CJK codepoint, it looks up the index bundled with the client (or fetches `index.pbf` once) and
     then fetches the pack that holds the codepoint.
   - Every other glyph goes through the library's normal path, as does any glyph whose request fails.

Pack glyphs are **byte-for-byte copies** of the glyphs in your range files. The SDF is the same 24 px bitmap
with the same metrics, so labels render exactly as before. Nothing is rasterised again.

## Quick start

```bash
npm install cjk-glyph-packs

# 1. count characters in your labels (once)
npx cjk-glyph-packs count --fields name,name:ko,name:ja,name:zh --out frequency.tsv labels.geojson

# 2. build packs from the glyph folder you already serve (once per font stack),
#    and the index as a module for the client
npx cjk-glyph-packs build --glyphs "fonts/Noto Sans CJK KR Regular" \
    --fontstack "Noto Sans CJK KR Regular" --frequency frequency.tsv --out packs \
    --embed-index src/cjk-glyph-index.ts

# 3. upload packs/ next to your fonts
```

```jsonc
// 4. style: add one metadata entry (clients without the plugin ignore it)
{
  "glyphs": "https://tiles.example.com/fonts/{fontstack}/{range}.pbf",
  "metadata": {"glyph-packs": "https://tiles.example.com/packs"}
}
```

```js
// 5. client: one line
import {installCjkGlyphPacks} from 'cjk-glyph-packs';
import {cjkGlyphIndex} from './cjk-glyph-index.ts';

const map = new maplibregl.Map({container: 'map', style, localIdeographFontFamily: false});
installCjkGlyphPacks(map, {index: cjkGlyphIndex});
```

## Step by step

### 1. Count the characters on your map

The pack order comes from a frequency table of the characters in your labels. Count the labels your map
actually shows: use the source data of your tiles, with every name field your style can display.

```bash
# GeoJSON: counts the given properties
npx cjk-glyph-packs count --fields name,name:ko --out frequency.tsv places.geojson roads.geojson

# Overpass / OSM JSON ({"elements": [{"tags": {...}}]}): counts the given tags
npx cjk-glyph-packs count --fields name,name:ja --out frequency.tsv tokyo.json

# plain text: one label per line (for example, dumped from your tile database)
npx cjk-glyph-packs count --out frequency.tsv labels.txt
```

The output looks like this:

```
# source: places.geojson, roads.geojson
# fields: name,name:ko
# labels: 338548
# unicode: 18.0
# counted: 2026-12-13
U+B85C	92701
U+AE38	61240
…
```

**How much data is enough?** The table should cover the regions you serve.
- In our measurements, labels from two other Korean cities ranked only 973 Hangul syllables. One screen of
  Seoul then needed 33 packs instead of 7.
- Count once and keep the table. The most common characters of a language hardly change.
- Recount only when you add a region or change fonts. Changing fonts rebuilds everything anyway.

### 2. Build the packs

Run `build` once per font stack. Point it at the folder that holds that font stack's `{start}-{end}.pbf` files,
as made by tools such as `fontnik`, `build-glyphs` or `font-maker`.

```bash
npx cjk-glyph-packs build --glyphs "fonts/Noto Sans CJK KR Regular" \
    --fontstack "Noto Sans CJK KR Regular" --frequency frequency.tsv --out packs \
    --embed-index src/cjk-glyph-index.ts
# 16492 of 17867 glyphs are CJK {"Hang":11392,"Hani":4892,"Hira":83,"Kana":86,"Zyyy":39}
# 68 packs (11761 KB), index 8662 B, build d8fe611600f0
```

It writes:

```
packs/
  Noto Sans CJK KR Regular/
    index.pbf                       ← which pack holds which codepoint; names the build
    d8fe611600f0/                   ← build id: a hash of the content
      Noto Sans CJK KR Regular-0.r8-24.pbf  …  Noto Sans CJK KR Regular-67.r8-24.pbf
src/
  cjk-glyph-index.ts                ← the same index.pbf as a module for the client (--embed-index)
```

- `--fontstack` must be exactly the string the map puts in `{fontstack}` of your glyph URL: the `text-font`
  entries joined with `,`.
- Each build goes into a new folder, and `index.pbf` is written last. A client therefore never sees an index
  whose packs are missing.
- Keep older build folders for a while, for clients that still hold the old index, embedded or cached.
- `--embed-index` writes plain JavaScript, so the file may end in `.ts` or `.js`. Commit it with the client
  and redeploy the client when you rebuild the packs.

### 3. Host them

Serve `packs/` from the same place as your fonts, or from any CORS-enabled origin.

| File | Cache-Control | Why |
|---|---|---|
| `{fontstack}/index.pbf` | `public, max-age=3600` | points at the current build |
| `{fontstack}/{build}/*.pbf` | `public, max-age=31536000, immutable` | the build id changes whenever the content does |

Turn on gzip or brotli for `.pbf`; it cuts SDF bitmaps by about a third. For example, with nginx:

```nginx
location /packs/ {
    gzip on;
    gzip_types application/x-protobuf application/octet-stream;
    location ~ /index\.pbf$ {
        add_header Access-Control-Allow-Origin *;
        add_header Cache-Control "public, max-age=3600";
    }
    add_header Access-Control-Allow-Origin *;
    add_header Cache-Control "public, max-age=31536000, immutable";
}
```

### 4. Point the style at them

Add the packs URL to the style's `metadata`.
- Keep `glyphs`. It still serves every non-CJK glyph, and it is the fallback if the packs are unreachable.
- Clients without the plugin ignore `metadata` and work as before.

```json
"glyphs": "https://tiles.example.com/fonts/{fontstack}/{range}.pbf",
"metadata": {"glyph-packs": "https://tiles.example.com/packs"}
```

You can also pass the URL in code: `installCjkGlyphPacks(map, {url: 'https://tiles.example.com/packs'})`.

### 5. Turn it on in the client

**MapLibre GL JS**

```js
import maplibregl from 'maplibre-gl';
import {installCjkGlyphPacks} from 'cjk-glyph-packs';
import {cjkGlyphIndex} from './cjk-glyph-index.ts';   // from build --embed-index

const map = new maplibregl.Map({
    container: 'map',
    style: 'https://tiles.example.com/style.json',
    localIdeographFontFamily: false   // fetch CJK glyphs instead of drawing them with device fonts
});
const packs = installCjkGlyphPacks(map, {index: cjkGlyphIndex});
```

**Mapbox GL JS**

```js
import mapboxgl from 'mapbox-gl';
import {installCjkGlyphPacks} from 'cjk-glyph-packs';
import {cjkGlyphIndex} from './cjk-glyph-index.ts';   // from build --embed-index

mapboxgl.accessToken = '…';
const map = new mapboxgl.Map({container: 'map', style, localIdeographFontFamily: false});
const packs = installCjkGlyphPacks(map, {index: cjkGlyphIndex});
```

**Without a bundler**

```html
<script type="module">
  import {installCjkGlyphPacks} from 'https://cdn.jsdelivr.net/npm/cjk-glyph-packs/+esm';
  import {cjkGlyphIndex} from './cjk-glyph-index.js';   // build --embed-index cjk-glyph-index.js
  installCjkGlyphPacks(map, {index: cjkGlyphIndex});
</script>
```

Call it right after creating the map, before the first labels load. It stays on after `setStyle()`.

**Why embed the index.** The plugin needs the index before it knows which pack to fetch. Bundled with the
client, it costs 5–9 KB of the client's own download and the first pack starts at once; without it, every
first CJK glyph waits one round trip for `index.pbf`. Leave out `index` and the plugin fetches `index.pbf`
as before.

With several font stacks, pass one index per stack: `{index: {'Noto Sans Regular': regularIndex, ...}}`.
The index names its build, so redeploy the client when the packs change. If the embedded index is unreadable,
is for another font stack, or names a build whose packs are gone, the plugin fetches `index.pbf` instead.

**`localIdeographFontFamily: false` is required.** With the default (`'sans-serif'`), both libraries draw Hangul,
Han and kana with device fonts and never request them. The plugin then has nothing to do and warns in the
console.

## Checking the network

In the browser's DevTools, open **Network**, filter by `.pbf`, disable the cache and reload. You should see:

- The packs: `{fontstack}-0.r8-24.pbf`, `{fontstack}-1…`. `index.pbf` only once per font stack if the index
  is not embedded.
- `0-255.pbf` and a few other ranges. These are Latin, digits and symbols, from your `glyphs` URL as before.
- No Hangul or Han range files such as `44032-44287.pbf`.

From code:

```js
const packs = installCjkGlyphPacks(map, {index: cjkGlyphIndex});
map.on('idle', () => console.log(packs.library, packs.active, packs.stats));
// maplibre true {indexRequests: 0, packRequests: 7, packBytes: 1269852, fromPacks: 585, fallbacks: 74}
```

The demo page (below) shows the same information in a live panel next to the map. The video records that page.

## API

### `installCjkGlyphPacks(map, options?) → Handle`

| Option | Type | Default | |
|---|---|---|---|
| `url` | `string` | `style.metadata["glyph-packs"]` | Base URL of the packs: the folder that holds `{fontstack}/index.pbf` |
| `fetchArrayBuffer` | `(url) => Promise<ArrayBuffer>` | `fetch` | Replace it to add headers, auth or your own caching |
| `index` | `ArrayBuffer \| Uint8Array \| Record<fontstack, ArrayBuffer \| Uint8Array>` | fetch `index.pbf` | The index from `build --embed-index`; saves the index request before the first pack |

| Handle field | |
|---|---|
| `active` | `true` once a glyph hook was found; `false` means the map works exactly as before |
| `library` | `'maplibre'`, `'mapbox'` or `null` |
| `stats` | `indexRequests`, `packRequests`, `packBytes` (uncompressed), `fromPacks` (glyphs served from packs), `fallbacks` (glyphs left to the `glyphs` URL) |
| `uninstall()` | Restores the library's own glyph loading |

Lower-level pieces are exported too: `createPackSource`, `readIndex`, `packOf` and `readPack`.

### Failure handling

| Situation | What happens |
|---|---|
| No `metadata["glyph-packs"]` and no `url` | Nothing changes |
| Codepoint not in the index (Latin, digits, other scripts) | It uses the library's `glyphs` URL, as before |
| Codepoint in a group but missing from the font | No glyph, as with range files |
| Embedded index missing, for another font stack, or unreadable | It fetches `index.pbf` |
| Embedded index from an older build whose packs are gone | The first failed pack drops it; then `index.pbf` |
| Index or pack request fails | That glyph falls back to the `glyphs` URL; the request is retried next time |
| Unknown library version (hook missing) | `active: false`, a console warning, map unchanged |

## CLI

```
cjk-glyph-packs count [--fields name,name:ko] --out frequency.tsv <labels...>
    labels: .geojson / .json (GeoJSON or Overpass/OSM JSON) or text, one label per line
    one name field of one feature = one label; each character in it adds one

cjk-glyph-packs build --glyphs <dir of {start}-{end}.pbf> --fontstack <name> --frequency <tsv> --out <dir>
                      [--embed-index <file.ts>]
    --embed-index also writes the index as a module (plain JS, .ts or .js) to bundle with the client
```

Build scripts can import the same functions:

```js
import {buildPacks} from 'cjk-glyph-packs/tools/build';
import {countLabels, formatFrequency} from 'cjk-glyph-packs/tools/count';
```

The pack format is documented in [docs/format.md](docs/format.md).

## Compatibility and limits

| Library | Tested | Where it hooks (internal API) |
|---|---|---|
| MapLibre GL JS 6.x | 6.22.0 | `GlyphManager._downloadAndCacheRangePromise(stack, id)`: answers single-codepoint requests from packs |
| Mapbox GL JS 3.x | 3.37.0 | `GlyphManager.getGlyphs(glyphs, callback)`: puts pack glyphs in its cache first, so only the rest is loaded by range |

- **Both hooks are internal APIs.** The plugin checks for them and stays off (`active: false`) when a version
  lacks them. A library upgrade can therefore switch the plugin off, but cannot break the map.
- CI tests both adapters against stand-ins for the libraries' glyph managers.
- Locally drawn glyphs keep priority. These are MapLibre `font-faces`, and anything the library draws itself
  because of `localIdeographFontFamily` or `localFontFamily`.
- Packs are built from the 24 px SDF PBFs made by fontnik and its descendants, which is the format both
  libraries read.
- Only CJK is packed. Other large scripts and complex shaping are out of scope.
- The CLI needs Node 22 or later. The client code is plain ES2022 with no dependencies.

## Demo and the video

The demo draws its own labels (place names, POIs with an icon per category, road names) over OpenFreeMap's
OpenStreetMap base map with the base map's text removed, so every label on screen uses the glyphs under test.
Turn the labels from an Overpass / OSM JSON export into the demo's GeoJSON first:

```bash
node demo/osm-to-geojson.mjs --bbox 126.94,37.54,127.02,37.59 seoul.json > labels.geojson
```

```bash
npm run build
demo/prepare.sh "<glyph folder of one font stack>" "<fontstack>" labels.geojson [frequency.tsv]
node demo/serve.mjs 8766 --h2       # HTTP/2 with gzip and no caching, like a CDN on a cold visit
# open https://localhost:8766/demo/?font=<fontstack> (self-signed certificate)
#   add &packs=0 to load 256-codepoint ranges instead of packs
#   add &index=0 to fetch index.pbf instead of using the embedded index
#   add &bbox=w,s,e,n to keep only the labels inside a box
#   add &basemap=0 for a plain background
```

First copy `maplibre-gl.mjs`, `maplibre-gl-worker.mjs`, `maplibre-gl-shared.mjs` and `maplibre-gl.css` from
`node_modules/maplibre-gl/dist` into `demo/vendor/`.

For Mapbox GL JS, copy `mapbox-gl.js` and `mapbox-gl.css` into `demo/vendor/mapbox/` and open
`?lib=mapbox&token=<access token>`. Mapbox draws nothing without a token.

To record the video yourself, using headless Chrome and no other dependencies:

```bash
node demo/record/record.mjs --base https://localhost:8766/demo/ --mbps 100 --rtt 50 --out docs/media/loading.gif
```

## Development

```bash
npm ci
npm test            # node:test, runs the TypeScript sources directly
npm run typecheck
npm run build       # dist/
```

When a `v*` tag is pushed, the `release` workflow publishes the package to npm.

## License

BSD-3-Clause. Frequency tables counted from OpenStreetMap are derived from ODbL data. If you publish them,
attribute "© OpenStreetMap contributors".
