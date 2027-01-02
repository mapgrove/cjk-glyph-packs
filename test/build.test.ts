import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {buildPacks, readRangePbf, encodeRanges, packOrder} from '../tools/build.ts';
import {fBytes, fPacked, fString, fVarint} from '../tools/pbf_write.ts';
import {cjkGroup} from '../tools/scripts.ts';
import {readIndex, packOf} from '../src/glyph_index.ts';
import {readPack} from '../src/glyph_pack.ts';
import {writeRanges, range, glyphMessage} from './fixtures.ts';

const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

const HANGUL = range(0xAC00, 0xAC00 + 699);          // 700 syllables -> 3 packs
const HAN = range(0x4E00, 0x4E00 + 299);
const KANA = range(0x30A1, 0x30F6);
const SHARED = [0x3001, 0x3002, 0x300C, 0x300D, 0x30FC];
const LATIN = range(0x20, 0x7E);
const FREQ = ['# test', 'U+AE38\t50', 'U+AC01\t40', 'U+B85C\t9', 'U+AC02\t30', 'U+4E2D\t20', 'U+0041\t999', ''].join('\n');

function build() {
    const glyphsDir = writeRanges([...LATIN, ...SHARED, ...KANA, ...HAN, ...HANGUL, 0xAE38]);
    const outDir = mkdtempSync(join(tmpdir(), 'cjk-packs-'));
    const result = buildPacks({glyphsDir, fontstack: 'Test Regular', frequency: FREQ, outDir});
    const root = join(outDir, 'Test Regular');
    const index = readIndex(ab(readFileSync(join(root, 'index.pbf'))));
    const packs = new Map(readdirSync(join(root, result.build)).map((f) =>
        [f.split('.')[0], {raw: readFileSync(join(root, result.build, f)), glyphs: readPack(ab(readFileSync(join(root, result.build, f))))}]));
    return {glyphsDir, outDir, result, index, packs};
}

test('groups: CJK scripts and CJK-only punctuation, nothing else', () => {
    assert.equal(cjkGroup(0xAC00), 'Hang');
    assert.equal(cjkGroup(0x3131), 'Hang');   // ㄱ
    assert.equal(cjkGroup(0x4E2D), 'Hani');
    assert.equal(cjkGroup(0x3005), 'Hani');   // 々
    assert.equal(cjkGroup(0x3042), 'Hira');
    assert.equal(cjkGroup(0x30A2), 'Kana');
    assert.equal(cjkGroup(0x30FC), 'Zyyy');   // ー
    assert.equal(cjkGroup(0x300C), 'Zyyy');   // 「
    assert.equal(cjkGroup(0x0041), null);
    assert.equal(cjkGroup(0x0031), null);     // digits stay on the glyphs URL
    assert.equal(cjkGroup(0x3000), null);     // ideographic space
    assert.equal(cjkGroup(0xFF08), null);     // fullwidth parenthesis
});

test('index and packs: every CJK glyph is in the pack the index names, Latin is not covered', () => {
    const {result, index, packs} = build();
    let n = 0;
    for (const [name, {glyphs}] of packs) {
        for (const cp of glyphs.keys()) {
            assert.equal(packOf(index, cp), name, `U+${cp.toString(16)}`);
            n++;
        }
    }
    assert.equal(n, result.cjkGlyphs);
    assert.equal(n, SHARED.length + KANA.length + HAN.length + HANGUL.length);  // 길 (U+AE38) is inside HANGUL
    for (const cp of LATIN) assert.equal(packOf(index, cp), null);
    assert.equal(packOf(index, 0xD7A3), null);  // a syllable the font lacks
    assert.deepEqual([...packs.keys()].sort(), range(0, 6).map((n) => `Test Regular-${n}`));
    // one sequence through the groups: 3 Hangul packs, 2 Han, 1 katakana, 1 punctuation
    assert.deepEqual(index.groups.map((g) => [g.script, g.firstPack, g.packCount]),
        [['Hang', 0, 3], ['Hani', 3, 2], ['Kana', 5, 1], ['Zyyy', 6, 1]]);
});

test('frequent characters come first, Latin frequency is ignored', () => {
    const {index, packs} = build();
    const first = [...packs.get('Test Regular-0')!.glyphs.keys()].slice(0, 3);
    assert.deepEqual(first, [0xAE38, 0xAC01, 0xAC02]);
    assert.equal(packOf(index, 0xAE38), 'Test Regular-0');
    assert.equal(packOf(index, 0xAC00 + 699), 'Test Regular-2');
    assert.equal(packOf(index, 0x4E2D), 'Test Regular-3');
});

test('an index from 0.1.0, without pack_name, still names packs by script', () => {
    const group = (script: string, start: number) => fBytes(9, Buffer.concat([
        fString(1, script), fVarint(2, 0), fPacked(3, [start, 300]), fVarint(6, 2)]));
    const index = readIndex(Buffer.concat([fVarint(1, 1), fString(2, 'Test Regular'), fString(3, 'abc'),
        fString(6, 'r8-24'), group('Hang', 0xAC00), group('Hani', 0x4E00)]));
    assert.equal(packOf(index, 0xAC00), 'Hang-0');
    assert.equal(packOf(index, 0x4E00 + 299), 'Hani-1');
});

test('a slash in the font stack does not split the pack file name', () => {
    const outDir = mkdtempSync(join(tmpdir(), 'cjk-packs-'));
    const {build} = buildPacks({glyphsDir: writeRanges(HAN), fontstack: 'A/B,C', frequency: '', outDir});
    const index = readIndex(readFileSync(join(outDir, 'A/B,C', 'index.pbf')));
    assert.equal(index.fontstack, 'A/B,C');
    assert.equal(packOf(index, HAN[0]!), 'A_B,C-0');
    assert.deepEqual(readdirSync(join(outDir, 'A/B,C', build)).sort(), ['A_B,C-0.r8-24.pbf', 'A_B,C-1.r8-24.pbf']);
});

test('glyph messages are copied byte for byte from the range files', () => {
    const {glyphsDir, packs} = build();
    const all = new Map();
    for (const f of readdirSync(glyphsDir)) for (const [cp, raw] of readRangePbf(readFileSync(join(glyphsDir, f))).glyphs) all.set(cp, raw);
    for (const {raw, glyphs} of packs.values()) {
        for (const cp of glyphs.keys()) {
            assert.ok(raw.includes(all.get(cp)), `U+${cp.toString(16)}`);
            assert.deepEqual(Buffer.from(all.get(cp)), glyphMessage(cp));
        }
    }
});

test('the build id depends only on the content', () => {
    const a = build(), b = build();
    assert.equal(a.result.build, b.result.build);
    assert.match(a.result.build, /^[0-9a-f]{12}$/);
});

test('range and order encoding', () => {
    assert.deepEqual(encodeRanges([3, 4, 5, 9, 10]), [3, 3, 3, 2]);
    assert.deepEqual(packOrder([1, 2, 3], new Map([[3, 5]])).ranked, []);  // one pack: no ranking needed
});
