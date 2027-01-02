import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

import {countLabels, formatFrequency} from '../tools/count.ts';
import {readFrequency} from '../tools/build.ts';
import {readIndex, packOf} from '../src/glyph_index.ts';
import {writeRanges, range} from './fixtures.ts';

const STACK = 'Test Regular';
const dir = mkdtempSync(join(tmpdir(), 'cjk-cli-'));
const file = (name: string, content: unknown) => {
    const path = join(dir, name);
    writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
    return path;
};
const cli = (...args: string[]) =>
    spawnSync(process.execPath, [resolve(import.meta.dirname, '../bin/cli.ts'), ...args], {encoding: 'utf8'});
const countOf = (counts: Map<number, number>, ch: string) => counts.get(ch.codePointAt(0)!);

const geojson = file('places.geojson', {features: [
    {properties: {name: '서울 서점', 'name:ko': '서울'}}, {properties: {name: 7}}, {properties: null}, {}]});

test('count: GeoJSON properties, only the given fields, no whitespace', () => {
    const one = countLabels([geojson]);                      // default field: name
    assert.equal(one.labels, 1);
    assert.equal(countOf(one.counts, '서'), 2);
    assert.equal(countOf(one.counts, '울'), 1);
    assert.equal(countOf(one.counts, ' '), undefined);
    const two = countLabels([geojson], ['name', 'name:ko']);
    assert.equal(two.labels, 2);
    assert.equal(countOf(two.counts, '서'), 3);
});

test('count: OSM JSON tags and plain text add up; characters beyond the BMP stay whole', () => {
    const osm = file('osm.json', {elements: [{tags: {name: '東京'}}, {type: 'node'}]});
    const text = file('labels.txt', '東\r\n\n𠮷野家\n');
    const {counts, labels} = countLabels([osm, text]);
    assert.equal(labels, 3);
    assert.equal(countOf(counts, '東'), 2);
    assert.equal(counts.get(0x20BB7), 1);
    assert.equal(counts.size, 5);
});

test('count: the table is sorted by count and build reads it back', () => {
    const counted = countLabels([file('sort.txt', '나나나\n가\n다다\n𠮷\n')]);
    const tsv = formatFrequency(counted, ['/some/where/sort.txt'], ['name']);
    assert.match(tsv, /^# source: sort\.txt$/m);
    assert.match(tsv, /^# labels: 4$/m);
    assert.deepEqual(tsv.split('\n').filter((l) => l.startsWith('U+')), ['U+B098\t3', 'U+B2E4\t2', 'U+AC00\t1', 'U+20BB7\t1']);
    assert.deepEqual(readFrequency(tsv), counted.counts);
});

test('CLI: count, then build with an embedded index that works as .js and .ts', async () => {
    const tsv = join(dir, 'frequency.tsv');
    const counted = cli('count', '--fields', 'name,name:ko', '--out', tsv, geojson);
    assert.equal(counted.status, 0, counted.stderr);
    assert.match(counted.stdout, /2 labels/);

    const glyphs = writeRanges([...range(0x20, 0x7E), ...range(0xAC00, 0xAC00 + 600), 0xC11C, 0xC6B8]);
    const out = join(dir, 'packs');
    for (const name of ['index.mjs', 'index.ts']) {
        const module = join(dir, 'new-folder', name);        // the CLI creates the folder
        const built = cli('build', '--glyphs', glyphs, '--fontstack', STACK, '--frequency', tsv, '--out', out, '--embed-index', module);
        assert.equal(built.status, 0, built.stderr);
        const {cjkGlyphIndex} = await import(pathToFileURL(module).href);
        assert.deepEqual(Buffer.from(cjkGlyphIndex), readFileSync(join(out, STACK, 'index.pbf')));
        const index = readIndex(cjkGlyphIndex);
        assert.equal(index.fontstack, STACK);
        assert.equal(packOf(index, 0xC11C), `${STACK}-0`);       // 서 is ranked by the counted labels
        assert.ok(existsSync(join(out, STACK, index.build, `${STACK}-0.r8-24.pbf`)));
    }
});

test('CLI: missing arguments print the usage and fail', () => {
    for (const args of [[], ['nope'], ['count'], ['build', '--out', dir]]) {
        const r = cli(...args);
        assert.notEqual(r.status, 0, args.join(' '));
        assert.match(r.stdout + r.stderr, /usage:/);
    }
});
