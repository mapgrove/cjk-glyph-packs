// MapLibre GL JS 6.x: GlyphManager._downloadAndCacheRangePromise(stack, id) is asked for every glyph
// MapLibre decided to fetch from the server (after font-faces and locally drawn glyphs had their turn).
// We answer from the packs when they cover the codepoint and hand everything else to the original.

import {toStyleGlyph} from './style_glyph.js';

export function canPatchMapLibre(gm) {
    return typeof gm._downloadAndCacheRangePromise === 'function' && !!gm.entries;
}

/** @returns {() => void} restores the original */
export function patchMapLibre(gm, source) {
    const original = gm._downloadAndCacheRangePromise;
    gm._downloadAndCacheRangePromise = async function (stack, id) {
        const glyph = await source.glyph(stack, id.codePointAt(0));
        if (glyph === undefined) return original.call(this, stack, id);
        const styleGlyph = toStyleGlyph(glyph);
        // like the original, cache only the glyph asked for, so font-faces still win for the rest
        this.entries[stack].glyphs.default[id] = styleGlyph;
        return {stack, id, glyph: styleGlyph};
    };
    return () => { gm._downloadAndCacheRangePromise = original; };
}
