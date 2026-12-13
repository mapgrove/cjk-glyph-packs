// Mapbox GL JS 3.x: GlyphManager.getGlyphs({stack: [codepoints]}, callback) runs on the main thread for
// every glyph request from the workers. Its server path loads whole 256-codepoint ranges, so instead we
// put pack glyphs into its cache (entries[stack].glyphs) first; getGlyphs then finds them there and only
// loads ranges for what is left. Glyphs the map draws locally (localIdeographFontFamily) are left alone.

import {toStyleGlyph} from './style_glyph.js';

export function canPatchMapbox(gm) {
    return typeof gm.getGlyphs === 'function' && !!gm.glyphLoader && !!gm.entries;
}

/** @returns {() => void} restores the original */
export function patchMapbox(gm, source) {
    const original = gm.getGlyphs;
    gm.getGlyphs = function (glyphs, callback) {
        preload(this, glyphs, source).then(
            () => original.call(this, glyphs, callback),
            () => original.call(this, glyphs, callback));
    };
    return () => { gm.getGlyphs = original; };
}

async function preload(gm, glyphs, source) {
    const jobs = [];
    for (const stack in glyphs) {
        for (const id of glyphs[stack]) {
            const entry = gm.entries[stack] ||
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
