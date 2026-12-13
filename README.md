# cjk-glyph-packs

Korean, Chinese and Japanese map labels need thousands of glyphs. MapLibre GL JS and Mapbox GL JS fetch
glyphs in fixed 256-codepoint ranges, so one CJK screen pulls 20–60 range files of mostly unused glyphs.
That is why both draw CJK on the device by default (`localIdeographFontFamily`).

**cjk-glyph-packs** regroups the glyphs you already serve into packs ordered by how often each
character appears on the map. A screen then needs a handful of packs.

| Seoul City Hall, one z15 tile (3,365 labels, 659 distinct characters) | Requests | Glyph bytes (raw) |
|---|---|---|
| 256-codepoint ranges | 60 | 8,560 KB |
| cjk-glyph-packs | 11 (index 1, packs 7, non-CJK ranges 3) | 1,366 KB |

MapLibre GL JS 6.22.0 and Mapbox GL JS 3.37.0 give the same numbers. AppleGothic; frequency counted from
Seoul, Daegu and Gwangju OSM labels.
Same glyphs, same rendering: pack glyphs are byte-for-byte copies of your range files.

## Use it

**1. Build packs from your existing glyph folder** (Node 20+, no other dependencies)

```bash
npx cjk-glyph-packs count --fields name,name:ko,name:ja,name:zh --out frequency.tsv labels.geojson
npx cjk-glyph-packs build --glyphs "fonts/Noto Sans CJK KR Regular" --fontstack "Noto Sans CJK KR Regular" \
    --frequency frequency.tsv --out packs
```

`count` reads GeoJSON, Overpass/OSM JSON or plain text (one label per line). Count the labels your map
shows, once; recount only when you change fonts or add a region. Upload `packs/` next to your glyphs.

**2. Point the style at them** — one metadata entry; other clients ignore it:

```json
"glyphs": "https://example.com/fonts/{fontstack}/{range}.pbf",
"metadata": {"glyph-packs": "https://example.com/packs"}
```

**3. Turn it on** — one line:

```js
import {installCjkGlyphPacks} from 'cjk-glyph-packs';

const map = new maplibregl.Map({container: 'map', style, localIdeographFontFamily: false});
// or: new mapboxgl.Map({...same options})
installCjkGlyphPacks(map);
```

`localIdeographFontFamily: false` makes the map fetch CJK glyphs instead of drawing them locally.
The same call works for MapLibre GL JS and Mapbox GL JS; it finds the right hook itself.

## Safe by design

- Only CJK codepoints are packed. Latin, digits and every other script keep using your `glyphs` URL.
- If the index or a pack cannot be loaded, that glyph falls back to the `glyphs` URL; nothing breaks.
- No `metadata["glyph-packs"]`: nothing changes.
- Locally drawn glyphs (and MapLibre `font-faces`) keep priority; only glyphs the map would fetch are affected.

## Compatibility

| Library | Tested | Hook (internal API) |
|---|---|---|
| MapLibre GL JS 6.x | 6.22.0 | `GlyphManager._downloadAndCacheRangePromise(stack, id)` |
| Mapbox GL JS 3.x | 3.37.0 | `GlyphManager.getGlyphs(glyphs, callback)`; pack glyphs are put in its cache first |

Both hooks are internal. `handle.active` is `false` (and `handle.library` is `null`) when a version has
neither, and the map then works exactly as before.

## Demo

```bash
demo/prepare.sh "<glyph folder of one fontstack>" "<fontstack>" labels.geojson [frequency.tsv]
python3 demo/serve.py 8766   # open http://localhost:8766/demo/?font=<fontstack>
```

Copy `maplibre-gl.mjs`, `maplibre-gl-worker.mjs`, `maplibre-gl-shared.mjs` and `maplibre-gl.css` from
`node_modules/maplibre-gl/dist` into `demo/vendor/` first. For Mapbox GL JS, copy `mapbox-gl.js` and
`mapbox-gl.css` into `demo/vendor/mapbox/` and open `?lib=mapbox&token=<your access token>`.

## Format

See [docs/format.md](docs/format.md).

## License

BSD-3-Clause. Frequency files counted from OpenStreetMap labels are derived from ODbL data; attribute
OpenStreetMap contributors if you publish them.
