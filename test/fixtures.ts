// Synthetic glyph PBFs in today's format, so tests need no font.
import {mkdirSync, mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fBytes, fDouble, fString, fVarint, varint} from '../tools/pbf_write.ts';

export function glyphMessage(cp: number): Buffer {
    const width = 10 + (cp % 7), height = 12, w = width + 6, h = height + 6;
    const bitmap = Buffer.alloc(w * h, cp % 251);
    const zz = (n: number) => (n << 1) ^ (n >> 31);
    return Buffer.concat([fVarint(1, cp), fBytes(2, bitmap), fVarint(3, width), fVarint(4, height),
        fVarint(5, zz(1)), fVarint(6, zz(-cp % 9)), fVarint(7, 24)]);
}

/** Writes {start}-{end}.pbf files holding the given codepoints; returns the folder. */
export function writeRanges(codepoints) {
    const dir = mkdtempSync(join(tmpdir(), 'cjk-glyphs-'));
    const byRange = new Map();
    for (const cp of codepoints) (byRange.get(cp >> 8) || byRange.set(cp >> 8, []).get(cp >> 8)).push(cp);
    for (const [r, cps] of byRange) {
        const stack = Buffer.concat([fString(1, 'Test Regular'), fString(2, `${r * 256}-${r * 256 + 255}`),
            ...cps.map((cp) => fBytes(3, glyphMessage(cp))), fDouble(4, 0), fDouble(5, -6)]);
        writeFileSync(join(dir, `${r * 256}-${r * 256 + 255}.pbf`), fBytes(1, stack));
    }
    return dir;
}

export const range = (a, b) => Array.from({length: b - a + 1}, (_, i) => a + i);
export {varint, mkdirSync};
