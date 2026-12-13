// Mapbox GL JS 3.x: GlyphManager.getGlyphs({stack: [codepoints]}, callback) runs on the main thread for
// every glyph request from the workers. Its server path loads whole 256-codepoint ranges, so instead we
// put pack glyphs into its cache (entries[stack].glyphs) first; getGlyphs then finds them there and only
// loads ranges for what is left. Glyphs the map draws locally (localIdeographFontFamily) are left alone.

import type {PackSource} from './source.ts';
import {toStyleGlyph, type StyleGlyph} from './style_glyph.ts';

type Entry = {glyphs: Record<number, StyleGlyph | null>; requests: object; ranges: object; ascender?: number; descender?: number};

export interface MapboxGlyphManager {
    entries: Record<string, Entry>;
    glyphLoader: unknown;
    localGlyphs?: {supports?(id: number): boolean};
    getGlyphs(glyphs: Record<string, number[]>, callback: (err: Error | null, result?: unknown) => void): void;
}

export function canPatchMapbox(gm: any): gm is MapboxGlyphManager {
    return typeof gm.getGlyphs === 'function' && !!gm.glyphLoader && !!gm.entries;
}

/** @returns a function that restores the original */
export function patchMapbox(gm: MapboxGlyphManager, source: PackSource): () => void {
    const original = gm.getGlyphs;
    gm.getGlyphs = function (this: MapboxGlyphManager, glyphs, callback) {
        const run = () => original.call(this, glyphs, callback);
        preload(this, glyphs, source).then(run, run);
    };
    return () => { gm.getGlyphs = original; };
}

async function preload(gm: MapboxGlyphManager, glyphs: Record<string, number[]>, source: PackSource): Promise<void> {
    const jobs: Array<Promise<void>> = [];
    for (const stack in glyphs) {
        for (const id of glyphs[stack]!) {
            const entry = gm.entries[stack] ??
                (gm.entries[stack] = {glyphs: {}, requests: {}, ranges: {}, ascender: undefined, descender: undefined});
            if (entry.glyphs[id] !== undefined || gm.localGlyphs?.supports?.(id)) continue;
            jobs.push(source.glyph(stack, id).then((g) => {
                // setURL() may have replaced the cache meanwhile; then the new one decides
                if (g !== undefined && gm.entries[stack] === entry) entry.glyphs[id] = toStyleGlyph(g);
            }));
        }
    }
    await Promise.all(jobs);
}
