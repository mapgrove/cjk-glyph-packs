// Regroups a font stack's existing glyph PBFs ({start}-{end}.pbf) into the CJK index and packs.
// Glyph messages are copied byte for byte, so the packs draw exactly what the range files draw.

import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

import {Reader} from '../src/pbf.js';
import {PACK_SIZE} from '../src/glyph_index.js';
import {FORMAT} from '../src/source.js';
import {cjkGroup} from './scripts.js';
import {fBytes, fDouble, fPacked, fString, fVarint} from './pbf_write.js';

const SPEC_VERSION = 1;

/** Today's glyph PBF -> {glyphs: Map<cp, raw Glyph message>, ascender, descender}. */
export function readRangePbf(buf) {
    const out = {glyphs: new Map(), ascender: undefined, descender: undefined};
    new Reader(new Uint8Array(buf)).fields((tag, wt, r) => {
        if (tag !== 1) return;
        r.message().fields((t, w, s) => {
            if (t === 3) {
                const raw = s.bytes();
                let id;
                new Reader(raw).fields((gt, gw, gr) => { if (gt === 1) id = gr.varint(); });
                out.glyphs.set(id, raw);
            } else if (t === 4 && w === 1) out.ascender = s.double();
            else if (t === 5 && w === 1) out.descender = s.double();
        });
    });
    return out;
}

/** "U+AC00<TAB>123" lines -> Map<cp, count>. */
export function readFrequency(text) {
    const freq = new Map();
    for (const line of text.split('\n')) {
        const m = /^U\+([0-9A-Fa-f]+)\t(\d+)/.exec(line);
        if (m) freq.set(parseInt(m[1], 16), Number(m[2]));
    }
    return freq;
}

/** Sorted keys -> (start delta from the previous exclusive end, length) pairs. */
export function encodeRanges(keys) {
    const out = [];
    let prevEnd = 0;
    for (let i = 0; i < keys.length;) {
        let j = i;
        while (j + 1 < keys.length && keys[j + 1] === keys[j] + 1) j++;
        out.push(keys[i] - prevEnd, j - i + 1);
        prevEnd = keys[j] + 1;
        i = j + 1;
    }
    return out;
}

/** Each run of 256 in pack order, sorted; first value absolute, then differences. */
export function encodeRanked(ranked) {
    const out = [];
    for (let k = 0; k < ranked.length; k += PACK_SIZE) {
        const chunk = ranked.slice(k, k + PACK_SIZE).sort((a, b) => a - b);
        chunk.forEach((v, i) => out.push(i ? v - chunk[i - 1] : v));
    }
    return out;
}

/** Pack order: codepoints seen in the frequency data, most frequent first, then the rest by codepoint. */
export function packOrder(keys, freq) {
    if (keys.length <= PACK_SIZE) return {ranked: [], order: keys};
    const ranked = keys.filter((k) => freq.get(k) > 0).sort((a, b) => freq.get(b) - freq.get(a) || a - b);
    const seen = new Set(ranked);
    return {ranked, order: ranked.concat(keys.filter((k) => !seen.has(k)))};
}

/**
 * @param {object} o
 * @param {string} o.glyphsDir  folder with {start}-{end}.pbf for one font stack
 * @param {string} o.fontstack
 * @param {string} o.frequency  text of frequency.tsv
 * @param {string} o.outDir     packs root; writes {outDir}/{fontstack}/index.pbf and {build}/*.pbf
 */
export function buildPacks({glyphsDir, fontstack, frequency, outDir}) {
    const glyphs = new Map();
    let ascender = 0, descender = 0;
    const files = readdirSync(glyphsDir).filter((f) => /^\d+-\d+\.pbf$/.test(f));
    if (!files.length) throw new Error(`no {start}-{end}.pbf files in ${glyphsDir}`);
    for (const f of files.sort((a, b) => parseInt(a) - parseInt(b))) {
        const r = readRangePbf(readFileSync(join(glyphsDir, f)));
        for (const [cp, raw] of r.glyphs) glyphs.set(cp, raw);
        if (r.ascender !== undefined) ascender = r.ascender;
        if (r.descender !== undefined) descender = r.descender;
    }

    const groups = new Map();
    for (const cp of [...glyphs.keys()].sort((a, b) => a - b)) {
        const g = cjkGroup(cp);
        if (g) (groups.get(g) || groups.set(g, []).get(g)).push(cp);
    }
    const freq = readFrequency(frequency);

    const packs = [];      // [name, bytes]
    const groupMsgs = [];
    for (const script of [...groups.keys()].sort()) {
        const keys = groups.get(script);
        const {ranked, order} = packOrder(keys, freq);
        const count = Math.ceil(order.length / PACK_SIZE);
        for (let n = 0; n < count; n++) {
            const name = `${script}-${n}`;
            packs.push([name, Buffer.concat([
                fVarint(1, SPEC_VERSION), fString(2, FORMAT), fString(3, name),
                ...order.slice(n * PACK_SIZE, (n + 1) * PACK_SIZE).map((cp) => fBytes(4, glyphs.get(cp)))
            ])]);
        }
        groupMsgs.push(Buffer.concat([
            fString(1, script), fVarint(2, 0), fPacked(3, encodeRanges(keys)),
            fPacked(5, encodeRanked(ranked)), fVarint(6, count)
        ]));
    }

    // the build id is a hash of everything a client can fetch, so pack URLs can be cached forever
    const hash = createHash('sha256');
    for (const [name, bytes] of packs) hash.update(name).update(bytes);
    for (const m of groupMsgs) hash.update(m);
    const build = hash.digest('hex').slice(0, 12);

    const index = Buffer.concat([
        fVarint(1, SPEC_VERSION), fString(2, fontstack), fString(3, build),
        fString(4, process.versions.unicode || ''), fString(6, FORMAT),
        fDouble(7, ascender), fDouble(8, descender),
        ...groupMsgs.map((m) => fBytes(9, m))
    ]);

    const root = join(outDir, fontstack);
    mkdirSync(join(root, build), {recursive: true});
    for (const [name, bytes] of packs) writeFileSync(join(root, build, `${name}.${FORMAT}.pbf`), bytes);
    // written last: clients that see the new index find every pack it names already in place
    writeFileSync(join(root, 'index.pbf'), index);

    return {
        build,
        glyphs: glyphs.size,
        cjkGlyphs: [...groups.values()].reduce((n, k) => n + k.length, 0),
        groups: Object.fromEntries([...groups].map(([s, k]) => [s, k.length])),
        packs: packs.length,
        packBytes: packs.reduce((n, [, b]) => n + b.length, 0),
        indexBytes: index.length
    };
}
