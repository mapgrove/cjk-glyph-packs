// Library-independent part: fetches the index and packs, and answers "glyph for this codepoint?".

import {readIndex, packOf, type GlyphIndex} from './glyph_index.ts';
import {readPack, FORMAT, type PackGlyph} from './glyph_pack.ts';

export type FetchArrayBuffer = (url: string) => Promise<ArrayBuffer>;

/**
 * An index.pbf bundled with the client, so the first glyph does not wait for an index request
 * before its pack can start downloading. Pass one index, or one per font stack.
 */
export type EmbeddedIndex = ArrayBuffer | Uint8Array | Record<string, ArrayBuffer | Uint8Array>;

export interface PackStats {
    indexRequests: number;
    packRequests: number;
    /** bytes of pack bodies after decompression */
    packBytes: number;
    /** glyph lookups answered from packs */
    fromPacks: number;
    /** glyph lookups handed back to the style's glyphs URL (not CJK, no packs, or a request failed) */
    fallbacks: number;
}

export interface PackSource {
    /**
     * The glyph; null when the font stack lacks it; undefined when the packs do not cover this
     * codepoint and the style's glyphs URL should be used.
     */
    glyph(stack: string, cp: number): Promise<PackGlyph | null | undefined>;
    stats: PackStats;
}

export function createPackSource(options: {
    baseUrl: () => string | undefined;
    fetchArrayBuffer?: FetchArrayBuffer;
    index?: EmbeddedIndex;
}): PackSource {
    const fetchArrayBuffer = options.fetchArrayBuffer ?? defaultFetch;
    const stats: PackStats = {indexRequests: 0, packRequests: 0, packBytes: 0, fromPacks: 0, fallbacks: 0};
    const indexes = new Map<string, Promise<GlyphIndex>>();
    const packs = new Map<string, Promise<Map<number, PackGlyph>>>();
    const embedded = new Map<string, GlyphIndex | null>();
    let warnedEmbedded = false;

    function once<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
        let p = cache.get(key);
        if (!p) {
            p = load();
            p.catch(() => cache.delete(key));  // a failed request is tried again next time
            cache.set(key, p);
        }
        return p;
    }

    function embeddedIndex(stack: string): GlyphIndex | null {
        if (!options.index) return null;
        let index = embedded.get(stack);
        if (index !== undefined) return index;
        index = null;
        const data = options.index instanceof ArrayBuffer || options.index instanceof Uint8Array
            ? options.index : options.index[stack];
        if (data) {
            try {
                const parsed = readIndex(data);
                if (parsed.fontstack === stack) index = parsed;
                else if (!warnedEmbedded) {
                    console.warn(`cjk-glyph-packs: embedded index is for "${parsed.fontstack}", not "${stack}"; fetching index.pbf`);
                    warnedEmbedded = true;
                }
            } catch (e) {
                if (!warnedEmbedded) {
                    console.warn(`cjk-glyph-packs: embedded index could not be read (${(e as Error).message}); fetching index.pbf`);
                    warnedEmbedded = true;
                }
            }
        }
        embedded.set(stack, index);
        return index;
    }

    const getIndex = (base: string, stack: string) => {
        const index = embeddedIndex(stack);
        if (index) return Promise.resolve(index);
        return once(indexes, `${base}|${stack}`, () => {
            stats.indexRequests++;
            return fetchArrayBuffer(`${base}/${encodeURIComponent(stack)}/index.pbf`).then(readIndex);
        });
    };

    const getPack = (base: string, stack: string, build: string, name: string) =>
        once(packs, `${base}|${stack}|${build}|${name}`, () => {
            stats.packRequests++;
            const url = `${base}/${encodeURIComponent(stack)}/${encodeURIComponent(build)}/${encodeURIComponent(name)}.${FORMAT}.pbf`;
            return fetchArrayBuffer(url).then((buf) => {
                stats.packBytes += buf.byteLength;
                return readPack(buf);
            });
        });

    /** The pack holding cp, or undefined when the index does not cover cp. */
    async function packFor(base: string, stack: string, cp: number): Promise<Map<number, PackGlyph> | undefined> {
        const index = await getIndex(base, stack);
        const name = packOf(index, cp);
        if (!name) return undefined;
        try {
            return await getPack(base, stack, index.build, name);
        } catch (e) {
            // An embedded index from an older build can name packs the server no longer has:
            // drop it and continue with the server's index.pbf.
            if (embedded.get(stack) !== index) throw e;
            embedded.set(stack, null);
            console.warn(`cjk-glyph-packs: a pack of the embedded index (build ${index.build}) failed (${(e as Error).message}); fetching index.pbf`);
            return packFor(base, stack, cp);
        }
    }

    async function glyph(stack: string, cp: number): Promise<PackGlyph | null | undefined> {
        const base = options.baseUrl()?.replace(/\/+$/, '');
        if (base) {
            try {
                const glyphs = await packFor(base, stack, cp);
                if (glyphs) {
                    stats.fromPacks++;
                    return glyphs.get(cp) ?? null;
                }
            } catch (e) {
                console.warn(`cjk-glyph-packs: ${(e as Error).message}; using the glyphs URL for U+${cp.toString(16).toUpperCase()}`);
            }
        }
        stats.fallbacks++;
        return undefined;
    }

    return {glyph, stats};
}

async function defaultFetch(url: string): Promise<ArrayBuffer> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.arrayBuffer();
}
