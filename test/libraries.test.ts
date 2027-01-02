// The adapters replace private methods, so these tests run them against the real glyph managers of the
// installed maplibre-gl and mapbox-gl: a release that renames or reshapes the hook fails here.
// Only the glyph path runs: workers are stubbed and nothing is drawn.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {buildPacks} from '../tools/build.ts';
import {installCjkGlyphPacks} from '../src/index.ts';
import {writeRanges, range} from './fixtures.ts';

const STACK = 'Test Regular';
const glyphsDir = writeRanges([...range(0x20, 0x7E), ...range(0xAC00, 0xAC00 + 600), 0xC11C, 0xC6B8]);
const outDir = mkdtempSync(join(tmpdir(), 'cjk-packs-'));
buildPacks({glyphsDir, fontstack: STACK, frequency: 'U+C11C\t5\nU+C6B8\t4\n', outDir});

const GLYPHS = 'https://example.com/glyphs/{fontstack}/{range}.pbf';
const PACKS = 'https://example.com/packs';
let requested: string[] = [];

// the little of a browser that creating a style and fetching glyphs needs
const RealMessageChannel = globalThis.MessageChannel;
const browser: Record<string, unknown> = {
    self: globalThis,
    window: globalThis,
    location: new URL('https://example.com/'),
    Worker: class {
        postMessage() {}
        addEventListener() {}
        removeEventListener() {}
        terminate() {}
    },
    ImageData: class {},
    // the libraries never close their channels, which would keep the test process alive
    MessageChannel: class extends RealMessageChannel {
        constructor() {
            super();
            for (const port of [this.port1, this.port2]) {
                let handler: unknown = null;
                Object.defineProperty(port, 'onmessage', {
                    get: () => handler,
                    set(f) { handler = f; port.addEventListener('message', f); port.start(); (port as any).unref(); }
                });
            }
        }
    },
    fetch: async (input: string | Request) => {
        const path = decodeURIComponent(new URL(typeof input === 'string' ? input : input.url).pathname);
        requested.push(path);
        const file = path.startsWith('/packs/') ? join(outDir, path.slice('/packs/'.length))
            : join(glyphsDir, path.split('/').pop()!);
        return new Response(new Uint8Array(readFileSync(file)));
    }
};
const saved = new Map(Object.keys(browser).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
before(() => {
    for (const k in browser) Object.defineProperty(globalThis, k, {value: browser[k], configurable: true, writable: true});
});
after(() => {
    for (const [k, d] of saved) d ? Object.defineProperty(globalThis, k, d) : delete (globalThis as any)[k];
});

const mapOf = (version: string, gm: unknown): any =>
    ({version, style: {glyphManager: gm}, getStyle: () => ({metadata: {'glyph-packs': PACKS}}), on() {}, off() {}});

function checkRequests() {
    assert.ok(requested.some((p) => p.endsWith(`/${STACK}-0.r8-24.pbf`)), 'Hangul comes from a pack');
    assert.deepEqual(requested.filter((p) => p.startsWith('/glyphs/')), [`/glyphs/${STACK}/0-255.pbf`]);
}

function checkGlyph(g: any, ch: string) {
    assert.equal(g?.id, ch.codePointAt(0), ch);
    assert.equal(g.bitmap.width, g.metrics.width + 6);
    assert.equal(g.bitmap.data.length, g.bitmap.width * g.bitmap.height);
}

test('real MapLibre GL JS: CJK from packs, Latin from the glyphs URL', async () => {
    const maplibregl: any = await import('maplibre-gl');
    const host = Object.assign(Object.create(maplibregl.Map.prototype), {
        _store: {setState() {}}, _getMapId: () => 1, _onStyleError() {},
        _requestManager: {transformRequest: async (url: string) => ({url})}
    });
    try { host._lazyInitEmptyStyle(); } catch (e) { if (!host.style) throw e; }
    const gm = host.style.glyphManager;
    gm.setURL(GLYPHS);

    requested = [];
    const original = gm._downloadAndCacheRangePromise;
    const handle = installCjkGlyphPacks(mapOf(maplibregl.getVersion(), gm));
    assert.equal(handle.active, true);
    assert.equal(handle.library, 'maplibre');
    const r = await gm.getGlyphs({[STACK]: {default: ['서', '울', 'A']}});
    for (const ch of '서울A') checkGlyph(r[STACK].default[ch], ch);
    checkRequests();
    assert.equal(handle.stats.fromPacks, 2);
    handle.uninstall();
    assert.equal(gm._downloadAndCacheRangePromise, original);
});

test('real Mapbox GL JS: CJK from packs, Latin from the glyphs URL', async () => {
    const mapboxgl: any = (await import('mapbox-gl')).default;
    // the constructor needs a whole map after this point; the glyph manager is all we want from it
    let gm: any;
    class Style extends (mapboxgl.Style as new (map: object, options: object) => object) {
        set glyphManager(v: unknown) { gm = v; }
        get glyphManager() { return gm; }
    }
    const requestManager = {
        transformRequest: (url: string) => ({url}),
        normalizeGlyphsURL: (url: string) => url
    };
    try { new Style({_requestManager: requestManager}, {dispatcher: {broadcast() {}}}); } catch (e) { if (!gm) throw e; }
    gm.setURL(GLYPHS);

    requested = [];
    const original = gm.getGlyphs;
    const handle = installCjkGlyphPacks(mapOf(mapboxgl.version, gm));
    assert.equal(handle.active, true);
    assert.equal(handle.library, 'mapbox');
    const ids = [...'서울A'].map((c) => c.codePointAt(0)!);
    const r = await new Promise<any>((res, rej) => gm.getGlyphs({[STACK]: ids}, (e: Error | null, v: any) => e ? rej(e) : res(v)));
    for (const ch of '서울A') checkGlyph(r[STACK].glyphs[ch.codePointAt(0)!], ch);
    checkRequests();
    assert.equal(handle.stats.fromPacks, 2);
    handle.uninstall();
    assert.equal(gm.getGlyphs, original);
});
