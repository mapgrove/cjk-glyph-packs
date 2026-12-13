// cjk-glyph-packs: fetch CJK map-label glyphs in frequency-ordered packs instead of 256-codepoint ranges.

import {installMapLibre} from './maplibre.js';

export {installMapLibre};
export {createPackSource} from './source.js';
export {readIndex, packOf} from './glyph_index.js';
export {readPack} from './glyph_pack.js';

/**
 * One line to turn it on: installCjkGlyphPacks(map). Returns {stats, active, uninstall()}.
 * `active` is false when this map library version offers no glyph hook; the map then works as before.
 */
export function installCjkGlyphPacks(map, options = {}) {
    return installMapLibre(map, options);
}
