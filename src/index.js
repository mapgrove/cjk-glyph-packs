// cjk-glyph-packs: fetch CJK map-label glyphs in frequency-ordered packs instead of 256-codepoint ranges.

import {createPackSource} from './source.js';
import {canPatchMapLibre, patchMapLibre} from './maplibre.js';
import {canPatchMapbox, patchMapbox} from './mapbox.js';

export {createPackSource};
export {readIndex, packOf} from './glyph_index.js';
export {readPack} from './glyph_pack.js';

const PATCHED = Symbol('cjkGlyphPacks');
const ADAPTERS = [
    {name: 'maplibre', can: canPatchMapLibre, patch: patchMapLibre},
    {name: 'mapbox', can: canPatchMapbox, patch: patchMapbox}
];

/**
 * Turns CJK glyph packs on for a MapLibre GL JS 6.x or Mapbox GL JS 3.x map: installCjkGlyphPacks(map).
 * Returns {stats, active, library, uninstall()}. `active` is false when the map library offers no
 * known glyph hook; the map then works exactly as before.
 */
export function installCjkGlyphPacks(map, options = {}) {
    const source = createPackSource({
        baseUrl: () => options.url || map.getStyle?.()?.metadata?.['glyph-packs'],
        fetchArrayBuffer: options.fetchArrayBuffer
    });
    const handle = {stats: source.stats, active: false, library: null, uninstall() {}};

    if (map._localFontFamily || map._localIdeographFontFamily) {
        console.warn('cjk-glyph-packs: localIdeographFontFamily (or localFontFamily) is set, so the map draws ' +
            'CJK on the device and never asks the server. Create the map with localIdeographFontFamily: false.');
    }

    let warned = false;
    function patch() {
        const gm = map.style?.glyphManager;
        if (!gm || gm[PATCHED]) return;
        const adapter = ADAPTERS.find((a) => a.can(gm));
        if (!adapter) {
            if (!warned) console.warn(`cjk-glyph-packs: no known glyph hook in this map library (${map.version}); left off`);
            warned = true;
            return;
        }
        gm[PATCHED] = adapter.patch(gm, source);
        handle.active = true;
        handle.library = adapter.name;
    }

    patch();
    map.on('styledata', patch);
    handle.uninstall = () => {
        map.off('styledata', patch);
        const gm = map.style?.glyphManager;
        if (gm?.[PATCHED]) {
            gm[PATCHED]();
            delete gm[PATCHED];
        }
        handle.active = false;
    };
    return handle;
}
