// A pack file (docs/format.md). Its Glyph messages use the same field numbers as today's glyph PBFs.

import {Reader} from './pbf.ts';
import {toBytes} from './glyph_index.ts';

/** GLYPH_PBF_BORDER in MapLibre and Mapbox GL: SDF margin around the ink box. */
export const BORDER = 3;
export const FORMAT = 'r8-24';

export interface PackGlyph {
    id: number;
    bitmap: Uint8Array | null;
    width: number;
    height: number;
    left: number;
    top: number;
    advance: number;
}

export function readPack(data: ArrayBuffer | Uint8Array): Map<number, PackGlyph> {
    const glyphs = new Map<number, PackGlyph>();
    let format = '';
    new Reader(toBytes(data)).fields((tag, wt, r) => {
        if (tag === 1) {
            const v = r.varint();
            if (v !== 1) throw new Error(`pack spec_version ${v} is not 1`);
        } else if (tag === 2) format = r.string();
        else if (tag === 4) {
            const g = readGlyph(r.message());
            glyphs.set(g.id, g);
        }
    });
    if (format !== FORMAT) throw new Error(`pack format "${format}" is not ${FORMAT}`);
    return glyphs;
}

export function readGlyph(r: Reader): PackGlyph {
    const g: PackGlyph = {id: 0, bitmap: null, width: 0, height: 0, left: 0, top: 0, advance: 0};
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
