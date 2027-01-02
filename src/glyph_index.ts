// The index (docs/format.md): which pack holds a codepoint.

import {Reader} from './pbf.ts';

export const PACK_SIZE = 256;

export interface Group {
    script: string;
    keyedBy: number;
    packCount: number;
    /** number of the group's first pack in the font stack's single sequence */
    firstPack: number;
    /** [start, end exclusive, codepoints in earlier ranges] */
    ranges: Array<[number, number, number]>;
    /** ranked codepoint -> pack number */
    rankedPack: Map<number, number>;
    rankedSorted: number[];
}

export interface GlyphIndex {
    specVersion: number;
    fontstack: string;
    build: string;
    unicodeVersion: string;
    formats: string[];
    ascender: number;
    descender: number;
    /** packs are named {packName}-{number}; empty in indexes from 0.1.0, which name them {script}-{number} */
    packName: string;
    groups: Group[];
}

/** Parses index.pbf. Glyph-keyed (shaping) groups are dropped: this plugin packs codepoints only. */
export function readIndex(data: ArrayBuffer | Uint8Array): GlyphIndex {
    const index: GlyphIndex = {specVersion: 0, fontstack: '', build: '', unicodeVersion: '', formats: [],
        ascender: 0, descender: 0, packName: '', groups: []};
    new Reader(toBytes(data)).fields((tag, wt, r) => {
        if (tag === 1) index.specVersion = r.varint();
        else if (tag === 2) index.fontstack = r.string();
        else if (tag === 3) index.build = r.string();
        else if (tag === 4) index.unicodeVersion = r.string();
        else if (tag === 6) index.formats.push(r.string());
        else if (tag === 7 && wt === 1) index.ascender = r.double();
        else if (tag === 8 && wt === 1) index.descender = r.double();
        else if (tag === 9) {
            const g = readGroup(r.message());
            if (g.keyedBy === 0) index.groups.push(g);
        } else if (tag === 10) index.packName = r.string();
    });
    if (index.specVersion !== 1) throw new Error(`index spec_version ${index.specVersion} is not 1`);
    return index;
}

export function toBytes(data: ArrayBuffer | Uint8Array): Uint8Array {
    return data instanceof Uint8Array ? data : new Uint8Array(data);
}

function readGroup(r: Reader): Group {
    let script = '', keyedBy = 0, packCount = 0, firstPack = 0;
    let codepoints: number[] = [], ranked: number[] = [];
    r.fields((tag, wt, rr) => {
        if (tag === 1) script = rr.string();
        else if (tag === 2) keyedBy = rr.varint();
        else if (tag === 3) codepoints = wt === 2 ? rr.packed() : [rr.varint()];
        else if (tag === 5) ranked = wt === 2 ? rr.packed() : [rr.varint()];
        else if (tag === 6) packCount = rr.varint();
        else if (tag === 7) firstPack = rr.varint();
    });
    const rankedPack = decodeRanked(ranked);
    return {script, keyedBy, packCount, firstPack, ranges: decodeRanges(codepoints), rankedPack,
        rankedSorted: [...rankedPack.keys()].sort((a, b) => a - b)};
}

/** (start delta from the previous range's exclusive end, length) pairs. */
function decodeRanges(pairs: number[]): Array<[number, number, number]> {
    const out: Array<[number, number, number]> = [];
    let prevEnd = 0, before = 0;
    for (let i = 0; i + 1 < pairs.length; i += 2) {
        const start = prevEnd + pairs[i]!, end = start + pairs[i + 1]!;
        out.push([start, end, before]);
        before += end - start;
        prevEnd = end;
    }
    return out;
}

/** Runs of 256 in pack order, each sorted and delta-coded with an absolute first value. */
function decodeRanked(values: number[]): Map<number, number> {
    const pack = new Map<number, number>();
    for (let chunk = 0; chunk * PACK_SIZE < values.length; chunk++) {
        let cp = 0;
        const n = Math.min(PACK_SIZE, values.length - chunk * PACK_SIZE);
        for (let j = 0; j < n; j++) {
            const v = values[chunk * PACK_SIZE + j]!;
            cp = j === 0 ? v : cp + v;
            pack.set(cp, chunk);
        }
    }
    return pack;
}

function findRange(ranges: Array<[number, number, number]>, cp: number): [number, number, number] | null {
    let lo = 0, hi = ranges.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const r = ranges[mid]!;
        if (cp < r[0]) hi = mid - 1;
        else if (cp >= r[1]) lo = mid + 1;
        else return r;
    }
    return null;
}

function countBelow(sorted: number[], x: number): number {
    let lo = 0, hi = sorted.length;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sorted[mid]! < x) lo = mid + 1; else hi = mid;
    }
    return lo;
}

/** Name of the pack holding cp ("Noto Sans CJK KR Regular-3"), or null when the index does not cover cp. */
export function packOf(index: GlyphIndex, cp: number): string | null {
    for (const g of index.groups) {
        const range = findRange(g.ranges, cp);
        if (!range) continue;
        let n = g.rankedPack.get(cp);
        if (n === undefined) {
            // unranked codepoints follow the ranked ones in codepoint order
            const t = range[2] + (cp - range[0]) - countBelow(g.rankedSorted, cp);
            n = Math.floor((g.rankedPack.size + t) / PACK_SIZE);
        }
        return index.packName ? `${index.packName}-${g.firstPack + n}` : `${g.script}-${n}`;
    }
    return null;
}
