// MapLibre GL JS 6.x: GlyphManager._downloadAndCacheRangePromise(stack, id) is asked for every glyph
// MapLibre decided to fetch from the server (after font-faces and locally drawn glyphs had their turn).
// We answer from the packs when they cover the codepoint and hand everything else to the original.

import type {PackSource} from './source.ts';
import {toStyleGlyph, type StyleGlyph} from './style_glyph.ts';

type Result = {stack: string; id: string; glyph: StyleGlyph | null};

export interface MapLibreGlyphManager {
    entries: Record<string, {glyphs: {default: Record<string, StyleGlyph | null>}}>;
    _downloadAndCacheRangePromise(stack: string, id: string): Promise<Result>;
}

export function canPatchMapLibre(gm: any): gm is MapLibreGlyphManager {
    return typeof gm._downloadAndCacheRangePromise === 'function' && !!gm.entries;
}

/** @returns a function that restores the original */
export function patchMapLibre(gm: MapLibreGlyphManager, source: PackSource): () => void {
    const original = gm._downloadAndCacheRangePromise;
    gm._downloadAndCacheRangePromise = async function (this: MapLibreGlyphManager, stack: string, id: string) {
        const glyph = await source.glyph(stack, id.codePointAt(0)!);
        if (glyph === undefined) return original.call(this, stack, id);
        const styleGlyph = toStyleGlyph(glyph);
        // like the original, cache only the glyph asked for, so font-faces still win for the rest
        this.entries[stack]!.glyphs.default[id] = styleGlyph;
        return {stack, id, glyph: styleGlyph};
    };
    return () => { gm._downloadAndCacheRangePromise = original; };
}
