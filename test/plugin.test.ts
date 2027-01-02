import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {buildPacks} from '../tools/build.ts';
import {installCjkGlyphPacks} from '../src/index.ts';
import {writeRanges, range} from './fixtures.ts';

const STACK = 'Test Regular';
const outDir = mkdtempSync(join(tmpdir(), 'cjk-packs-'));
buildPacks({glyphsDir: writeRanges([...range(0x20, 0x7E), ...range(0xAC00, 0xAC00 + 600), 0xC11C, 0xC6B8]),
    fontstack: STACK, frequency: 'U+C11C\t5\nU+C6B8\t4\n', outDir});

function fakeMap(metadata: Record<string, string> = {'glyph-packs': 'packs'}) {
    const originalCalls: string[] = [];
    const gm: any = {
        entries: {[STACK]: {glyphs: {default: {}}, requests: {}}},
        _downloadAndCacheRangePromise: async function original(stack: string, id: string) {
            originalCalls.push(id);
            return {stack, id, glyph: null};
        }
    };
    const handlers: Record<string, () => void> = {};
    const map: any = {
        version: '6.22.0', _localIdeographFontFamily: false, style: {glyphManager: gm},
        getStyle: () => ({metadata}), on: (t: string, f: () => void) => { handlers[t] = f; }, off: (t: string) => { delete handlers[t]; }
    };
    return {map, gm, originalCalls, handlers};
}

const urls: string[] = [];
const fetchArrayBuffer = async (url: string): Promise<ArrayBuffer> => {
    urls.push(url);
    const b = readFileSync(join(outDir, decodeURIComponent(url.replace(/^packs\//, ''))));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

test('CJK comes from packs, everything else from the original', async () => {
    const {map, gm, originalCalls} = fakeMap();
    const handle = installCjkGlyphPacks(map, {fetchArrayBuffer});
    assert.equal(handle.active, true);
    assert.equal(handle.library, 'maplibre');
    for (const ch of '서울가각A1') {
        const r: any = await gm._downloadAndCacheRangePromise(STACK, ch);
        assert.equal(r.id, ch);
        if (/[A-Z0-9]/.test(ch)) continue;
        assert.equal(r.glyph.id, ch.codePointAt(0));
        assert.equal(r.glyph.bitmap.width, r.glyph.metrics.width + 6);
        assert.equal(gm.entries[STACK].glyphs.default[ch], r.glyph);
        assert.equal(r.glyph.bitmap.clone().data.length, r.glyph.bitmap.data.length);
    }
    assert.deepEqual(originalCalls, ['A', '1']);
    assert.equal(handle.stats.indexRequests, 1);
    assert.equal(handle.stats.packRequests, 1);   // 서울 lead the first pack by frequency; 가각 fill it after
    handle.uninstall();
    assert.equal(gm._downloadAndCacheRangePromise.name, 'original');
    assert.equal(handle.active, false);
});

test('an embedded index skips the index request', async () => {
    const {map, gm} = fakeMap();
    const index = readFileSync(join(outDir, STACK, 'index.pbf'));
    const requested: string[] = [];
    const handle = installCjkGlyphPacks(map, {index, fetchArrayBuffer: async (url) => {
        requested.push(url);
        return fetchArrayBuffer(url);
    }});
    const r: any = await gm._downloadAndCacheRangePromise(STACK, '가');
    assert.equal(r.glyph.id, '가'.codePointAt(0));
    assert.equal(handle.stats.indexRequests, 0);
    assert.equal(handle.stats.packRequests, 1);
    assert.ok(requested.every((url) => !url.endsWith('/index.pbf')));
});

test('embedded indexes can be keyed by font stack', async () => {
    const {map, gm} = fakeMap();
    const index = readFileSync(join(outDir, STACK, 'index.pbf'));
    const handle = installCjkGlyphPacks(map, {index: {[STACK]: index}, fetchArrayBuffer});
    const r: any = await gm._downloadAndCacheRangePromise(STACK, '가');
    assert.ok(r.glyph);
    assert.equal(handle.stats.indexRequests, 0);
});

test('an unreadable embedded index falls back to fetching index.pbf', async () => {
    const {map, gm} = fakeMap();
    const warn = console.warn;
    console.warn = () => {};
    const handle = installCjkGlyphPacks(map, {index: new Uint8Array([0]), fetchArrayBuffer});
    const r: any = await gm._downloadAndCacheRangePromise(STACK, '가');
    console.warn = warn;
    assert.ok(r.glyph);
    assert.equal(handle.stats.indexRequests, 1);
});

test('an embedded index whose packs are gone is dropped for index.pbf', async () => {
    const staleDir = mkdtempSync(join(tmpdir(), 'cjk-packs-stale-'));
    buildPacks({glyphsDir: writeRanges([...range(0xAC00, 0xAC00 + 600), 0xC11C, 0xC6B8]),
        fontstack: STACK, frequency: 'U+AC00\t9\n', outDir: staleDir});
    const stale = readFileSync(join(staleDir, STACK, 'index.pbf'));
    const {map, gm} = fakeMap();
    const warn = console.warn;
    const warnings: string[] = [];
    console.warn = (m: string) => { warnings.push(m); };
    const handle = installCjkGlyphPacks(map, {index: stale, fetchArrayBuffer});
    const r: any = await gm._downloadAndCacheRangePromise(STACK, '서');
    const r2: any = await gm._downloadAndCacheRangePromise(STACK, '울');
    console.warn = warn;
    assert.equal(r.glyph.id, '서'.codePointAt(0));
    assert.equal(r2.glyph.id, '울'.codePointAt(0));
    assert.equal(handle.stats.indexRequests, 1);
    assert.equal(handle.stats.packRequests, 2);   // the stale pack, then the current one
    assert.equal(handle.stats.fallbacks, 0);
    assert.equal(warnings.length, 1);
});

test('an embedded index for another font stack is not used', async (t) => {
    const {map, gm} = fakeMap();
    const warn = t.mock.method(console, 'warn', () => {});
    const otherDir = mkdtempSync(join(tmpdir(), 'cjk-packs-other-'));
    buildPacks({glyphsDir: writeRanges(range(0xAC00, 0xAC00 + 600)), fontstack: 'Other Bold', frequency: '', outDir: otherDir});
    const index = readFileSync(join(otherDir, 'Other Bold', 'index.pbf'));
    const handle = installCjkGlyphPacks(map, {index, fetchArrayBuffer});
    for (const ch of '서울') {
        const r: any = await gm._downloadAndCacheRangePromise(STACK, ch);
        assert.equal(r.glyph.id, ch.codePointAt(0));
    }
    assert.equal(handle.stats.indexRequests, 1);
    assert.equal(warn.mock.callCount(), 1);
    assert.match(String(warn.mock.calls[0]!.arguments[0]), /"Other Bold", not "Test Regular"/);
});

test('without fetchArrayBuffer it uses fetch, and an HTTP error falls back', async (t) => {
    const {map, gm, originalCalls} = fakeMap();
    const warn = t.mock.method(console, 'warn', () => {});
    let status = 503;
    t.mock.method(globalThis, 'fetch', async (url: string) =>
        status === 200 ? new Response(await fetchArrayBuffer(url)) : new Response('<html>', {status}));
    const handle = installCjkGlyphPacks(map);
    await gm._downloadAndCacheRangePromise(STACK, '서');
    assert.deepEqual(originalCalls, ['서']);
    assert.match(String(warn.mock.calls[0]!.arguments[0]), /HTTP 503 for packs\/Test%20Regular\/index\.pbf/);
    status = 200;
    const r: any = await gm._downloadAndCacheRangePromise(STACK, '서');
    assert.equal(r.glyph.id, '서'.codePointAt(0));
    assert.equal(handle.stats.fallbacks, 1);
});

test('an unknown map library is left alone, with one warning', (t) => {
    const {map, handlers} = fakeMap();
    const warn = t.mock.method(console, 'warn', () => {});
    const gm = {entries: {}, renamedMethod() {}};
    const before = {...gm};
    map.version = '99.0.0';
    map.style = {glyphManager: gm};
    const handle = installCjkGlyphPacks(map, {fetchArrayBuffer});
    handlers.styledata!();
    assert.equal(handle.active, false);
    assert.equal(handle.library, null);
    assert.deepEqual(gm, before);
    assert.equal(warn.mock.callCount(), 1);
    assert.match(String(warn.mock.calls[0]!.arguments[0]), /99\.0\.0/);
    handle.uninstall();
});

test('without metadata["glyph-packs"] or url, nothing changes', async () => {
    const {map, gm, originalCalls} = fakeMap({});
    installCjkGlyphPacks(map, {fetchArrayBuffer});
    await gm._downloadAndCacheRangePromise(STACK, '가');
    assert.deepEqual(originalCalls, ['가']);
});

test('a failed index request falls back and is retried later', async () => {
    const {map, gm, originalCalls} = fakeMap();
    let fail = true;
    const handle = installCjkGlyphPacks(map, {fetchArrayBuffer: async (u) => {
        if (fail) throw new Error('offline');
        return fetchArrayBuffer(u);
    }});
    const warn = console.warn;
    console.warn = () => {};
    await gm._downloadAndCacheRangePromise(STACK, '가');
    console.warn = warn;
    assert.deepEqual(originalCalls, ['가']);
    fail = false;
    const r = await gm._downloadAndCacheRangePromise(STACK, '각');
    assert.ok(r.glyph);
    assert.equal(handle.stats.indexRequests, 2);
});

test('a new style gets patched too', () => {
    const {map, handlers} = fakeMap();
    installCjkGlyphPacks(map, {fetchArrayBuffer});
    const gm2: any = {entries: {}, _downloadAndCacheRangePromise: async function original() {}};
    map.style = {glyphManager: gm2};
    handlers.styledata!();
    assert.notEqual(gm2._downloadAndCacheRangePromise.name, 'original');
});

test('warns when the map draws CJK locally', () => {
    const {map} = fakeMap();
    map._localIdeographFontFamily = 'sans-serif';
    const warn = console.warn;
    let said = '';
    console.warn = (m) => { said = m; };
    installCjkGlyphPacks(map, {fetchArrayBuffer});
    console.warn = warn;
    assert.match(said, /localIdeographFontFamily/);
});

// --- Mapbox GL JS 3.x: getGlyphs() with a range loader (shape of src/render/glyph_manager.ts) ---

function fakeMapbox({local = (_id: number): boolean => false} = {}) {
    const rangeLoads: number[] = [];
    const gm: any = {
        entries: {},
        localGlyphs: {supports: local},
        glyphLoader: {},
        getGlyphs: function original(this: any, glyphs: Record<string, number[]>, callback: (e: Error | null, r?: any) => void) {
            const result: any = {};
            for (const stack in glyphs) {
                result[stack] = {glyphs: {}};
                const entry = this.entries[stack] || (this.entries[stack] = {glyphs: {}, requests: {}, ranges: {}});
                for (const id of glyphs[stack]!) {
                    if (entry.glyphs[id] === undefined) {
                        rangeLoads.push(id >> 8);
                        entry.glyphs[id] = null;
                    }
                    const g = entry.glyphs[id];
                    result[stack].glyphs[id] = g && {id: g.id, bitmap: g.bitmap.clone(), metrics: g.metrics};
                }
            }
            callback(null, result);
        }
    };
    const map: any = {version: '3.37.0', style: {glyphManager: gm}, getStyle: () => ({metadata: {'glyph-packs': 'packs'}}),
        on() {}, off() {}};
    return {map, gm, rangeLoads};
}

const getGlyphs = (gm: any, glyphs: Record<string, number[]>) => new Promise<any>((res, rej) => gm.getGlyphs(glyphs, (e, r) => e ? rej(e) : res(r)));

test('Mapbox: CJK from packs, the rest through range loads', async () => {
    const {map, gm, rangeLoads} = fakeMapbox();
    const handle = installCjkGlyphPacks(map, {fetchArrayBuffer});
    assert.equal(handle.library, 'mapbox');
    const ids = [...'서울가A1'].map((c) => c.codePointAt(0)!);
    const r = await getGlyphs(gm, {[STACK]: ids});
    for (const id of ids.slice(0, 3)) {
        const g = r[STACK].glyphs[id];
        assert.equal(g.id, id);
        assert.equal(g.bitmap.width, g.metrics.width + 6);
    }
    assert.deepEqual(rangeLoads, [0, 0]);         // only A and 1 went to the glyphs URL
    assert.equal(handle.stats.packRequests, 1);
    handle.uninstall();
    assert.equal(gm.getGlyphs.name, 'original');
});

test('Mapbox: glyphs the map draws locally are not taken from packs', async () => {
    const {map, gm, rangeLoads} = fakeMapbox({local: (id) => id >= 0xAC00 && id <= 0xD7A3});
    const handle = installCjkGlyphPacks(map, {fetchArrayBuffer});
    await getGlyphs(gm, {[STACK]: ['가'.codePointAt(0)!]});
    assert.equal(handle.stats.packRequests, 0);
    assert.deepEqual(rangeLoads, [0xAC]);
});
