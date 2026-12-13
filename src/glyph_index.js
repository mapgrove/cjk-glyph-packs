// The index (docs/format.md): which pack holds a codepoint.

import {Reader} from './pbf.js';

export const PACK_SIZE = 256;

/** Parses index.pbf. */
export function readIndex(arrayBuffer) {
    const index = {specVersion: 0, fontstack: '', build: '', formats: [], ascender: 0, descender: 0, groups: []};
    new Reader(new Uint8Array(arrayBuffer)).fields((tag, wt, r) => {
        if (tag === 1) index.specVersion = r.varint();
        else if (tag === 2) index.fontstack = r.string();
        else if (tag === 3) index.build = r.string();
        else if (tag === 6) index.formats.push(r.string());
        else if (tag === 7 && wt === 1) index.ascender = r.double();
        else if (tag === 8 && wt === 1) index.descender = r.double();
        else if (tag === 9) {
            const g = readGroup(r.message());
            if (g.keyedBy === 0) index.groups.push(g);  // glyph-keyed (shaping) groups are not for this plugin
        }
    });
    if (index.specVersion !== 1) throw new Error(`index spec_version ${index.specVersion} is not 1`);
    return index;
}

function readGroup(r) {
    const g = {script: '', keyedBy: 0, codepoints: [], ranked: [], packCount: 0};
    r.fields((tag, wt, rr) => {
        if (tag === 1) g.script = rr.string();
        else if (tag === 2) g.keyedBy = rr.varint();
        else if (tag === 3) g.codepoints = wt === 2 ? rr.packed() : [rr.varint()];
        else if (tag === 5) g.ranked = wt === 2 ? rr.packed() : [rr.varint()];
        else if (tag === 6) g.packCount = rr.varint();
    });
    g.ranges = decodeRanges(g.codepoints);   // [[start, end exclusive, keys before], ...]
    g.rankedPack = decodeRanked(g.ranked);   // Map codepoint -> pack number
    g.rankedSorted = [...g.rankedPack.keys()].sort((a, b) => a - b);
    return g;
}

/** (start delta from the previous range's exclusive end, length) pairs. */
function decodeRanges(pairs) {
    const out = [];
    let prevEnd = 0, before = 0;
    for (let i = 0; i + 1 < pairs.length; i += 2) {
        const start = prevEnd + pairs[i], end = start + pairs[i + 1];
        out.push([start, end, before]);
        before += end - start;
        prevEnd = end;
    }
    return out;
}

/** Runs of 256 in pack order, each sorted and delta-coded with an absolute first value. */
function decodeRanked(values) {
    const pack = new Map();
    for (let chunk = 0; chunk * PACK_SIZE < values.length; chunk++) {
        let cp = 0;
        const n = Math.min(PACK_SIZE, values.length - chunk * PACK_SIZE);
        for (let j = 0; j < n; j++) {
            const v = values[chunk * PACK_SIZE + j];
            cp = j === 0 ? v : cp + v;
            pack.set(cp, chunk);
        }
    }
    return pack;
}

function findRange(ranges, cp) {
    let lo = 0, hi = ranges.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (cp < ranges[mid][0]) hi = mid - 1;
        else if (cp >= ranges[mid][1]) lo = mid + 1;
        else return ranges[mid];
    }
    return null;
}

function countBelow(sorted, x) {
    let lo = 0, hi = sorted.length;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sorted[mid] < x) lo = mid + 1; else hi = mid;
    }
    return lo;
}

/** Name of the pack holding cp ("Hang-3"), or null when the index does not cover cp. */
export function packOf(index, cp) {
    for (const g of index.groups) {
        const range = findRange(g.ranges, cp);
        if (!range) continue;
        let n = g.rankedPack.get(cp);
        if (n === undefined) {
            // unranked codepoints follow the ranked ones in codepoint order
            const t = range[2] + (cp - range[0]) - countBelow(g.rankedSorted, cp);
            n = Math.floor((g.rankedPack.size + t) / PACK_SIZE);
        }
        return `${g.script}-${n}`;
    }
    return null;
}
