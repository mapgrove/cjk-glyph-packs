# Changelog

## 0.2.0 (2027-01-02)

- Packs are named after the font stack and numbered in one sequence (`Noto Sans CJK KR Regular-0`, `-1`, …) instead of by script code (`Hang-0`, `Hani-0`, `Zyyy-0`). Their contents and the number of requests do not change.
- **Upgrade the client before or together with rebuilding the packs.** This version reads packs built by 0.1.0, but a 0.1.0 client does not find packs built by this version and falls back to the `glyphs` URL.

## 0.1.0 (2026-12-20)

- First release: `installCjkGlyphPacks(map)` for MapLibre GL JS 6.x and Mapbox GL JS 3.x.
- CLI `cjk-glyph-packs count` and `cjk-glyph-packs build`: frequency table and packs from existing glyph PBFs.
- `index` install option and `build --embed-index`: bundle `index.pbf` with the client so the first pack starts without waiting for the index; the README sets it up by default. An embedded index whose packs are gone falls back to `index.pbf`.
- Pack format version 1 (docs/format.md).
