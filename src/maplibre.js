// MapLibre GL JS adapter. Tested with 5.x and 6.x (see README for the versions in CI).
//
// MapLibre asks GlyphManager._downloadAndCacheRangePromise(stack, id) for every glyph it decided to
// fetch from the server (after font-faces and locally drawn glyphs had their turn). We answer that
// call from the packs when they cover the codepoint and hand everything else to the original.

import {createPackSource} from './source.js';
import {BORDER} from './glyph_pack.js';

const PATCHED = Symbol('cjkGlyphPacks');

/** Same three fields as MapLibre's AlphaImage, which the library does not export. */
class AlphaImage {
    constructor(width, height, data) {
        this.width = width;
        this.height = height;
        this.data = data || new Uint8Array(width * height);
    }

    clone() {
        return new AlphaImage(this.width, this.height, new Uint8Array(this.data));
    }
}
// MapLibre moves glyphs to its worker through a class registry; under MapLibre's own key the
// worker rebuilds this as its real AlphaImage.
Object.defineProperty(AlphaImage, '_classRegistryKey', {value: 'AlphaImage'});

function toStyleGlyph(g) {
    const w = g.width + 2 * BORDER, h = g.height + 2 * BORDER;
    const data = g.bitmap && g.bitmap.length === w * h ? new Uint8Array(g.bitmap) : undefined;
    return {
        id: g.id,
        bitmap: new AlphaImage(w, h, data),
        metrics: {width: g.width, height: g.height, left: g.left, top: g.top, advance: g.advance}
    };
}

/**
 * @param {import('maplibre-gl').Map} map
 * @param {object} [options]
 * @param {string} [options.url] where the packs are; defaults to the style's metadata["glyph-packs"]
 * @param {(url: string) => Promise<ArrayBuffer>} [options.fetchArrayBuffer]
 */
export function installMapLibre(map, options = {}) {
    const source = createPackSource({
        baseUrl: () => options.url || map.getStyle()?.metadata?.['glyph-packs'],
        fetchArrayBuffer: options.fetchArrayBuffer
    });
    const handle = {stats: source.stats, active: false, uninstall() {}};

    if (map._localIdeographFontFamily) {
        console.warn('cjk-glyph-packs: localIdeographFontFamily is set, so MapLibre draws CJK on the device ' +
            'and never asks the server. Create the map with localIdeographFontFamily: false.');
    }

    function patch() {
        const gm = map.style?.glyphManager;
        if (!gm || gm[PATCHED]) return;
        const original = gm._downloadAndCacheRangePromise;
        if (typeof original !== 'function' || !gm.entries) {
            console.warn(`cjk-glyph-packs: MapLibre ${map.version} has no known glyph hook; left off`);
            return;
        }
        gm[PATCHED] = original;
        gm._downloadAndCacheRangePromise = async function (stack, id) {
            const glyph = await source.glyph(stack, id.codePointAt(0));
            if (glyph === undefined) return original.call(this, stack, id);
            const styleGlyph = glyph && toStyleGlyph(glyph);
            // like the original, cache only the glyph asked for, so font-faces still win for the rest
            this.entries[stack].glyphs.default[id] = styleGlyph;
            return {stack, id, glyph: styleGlyph};
        };
        handle.active = true;
    }

    patch();
    map.on('styledata', patch);
    handle.uninstall = () => {
        map.off('styledata', patch);
        const gm = map.style?.glyphManager;
        if (gm?.[PATCHED]) {
            gm._downloadAndCacheRangePromise = gm[PATCHED];
            delete gm[PATCHED];
        }
        handle.active = false;
    };
    return handle;
}
