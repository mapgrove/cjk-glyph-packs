# Changelog

## 0.1.0 (2026-12-20)

- First release: `installCjkGlyphPacks(map)` for MapLibre GL JS 6.x and Mapbox GL JS 3.x.
- CLI `cjk-glyph-packs count` and `cjk-glyph-packs build`: frequency table and packs from existing glyph PBFs.
- `index` install option and `build --embed-index`: bundle `index.pbf` with the client so the first pack starts without waiting for the index; the README sets it up by default. An embedded index whose packs are gone falls back to `index.pbf`.
- Pack format version 1 (docs/format.md).
