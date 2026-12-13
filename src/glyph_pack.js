// A pack file (docs/format.md). Its Glyph messages use the same field numbers as today's glyph PBFs.

import {Reader} from './pbf.js';

export const BORDER = 3;  // GLYPH_PBF_BORDER in MapLibre and Mapbox GL: SDF margin around the ink box

/** @returns {Map<number, {id, bitmap: Uint8Array|null, width, height, left, top, advance}>} by codepoint */
export function readPack(arrayBuffer) {
    const glyphs = new Map();
    let format = '';
    new Reader(new Uint8Array(arrayBuffer)).fields((tag, wt, r) => {
        if (tag === 1) {
            const v = r.varint();
            if (v !== 1) throw new Error(`pack spec_version ${v} is not 1`);
        } else if (tag === 2) format = r.string();
        else if (tag === 4) {
            const g = readGlyph(r.message());
            glyphs.set(g.id, g);
        }
    });
    if (format !== 'r8-24') throw new Error(`pack format "${format}" is not r8-24`);
    return glyphs;
}

function readGlyph(r) {
    const g = {id: 0, bitmap: null, width: 0, height: 0, left: 0, top: 0, advance: 0};
    r.fields((tag, wt, rr) => {
        if (tag === 1) g.id = rr.varint();
        else if (tag === 2) g.bitmap = rr.bytes();
        else if (tag === 3) g.width = rr.varint();
        else if (tag === 4) g.height = rr.varint();
        else if (tag === 5) g.left = rr.svarint();
        else if (tag === 6) g.top = rr.svarint();
        else if (tag === 7) g.advance = rr.varint();
    });
    return g;
}
