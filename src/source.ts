// Library-independent part: fetches the index and packs, and answers "glyph for this codepoint?".

import {readIndex, packOf, type GlyphIndex} from './glyph_index.ts';
import {readPack, FORMAT, type PackGlyph} from './glyph_pack.ts';

export type FetchArrayBuffer = (url: string) => Promise<ArrayBuffer>;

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

export function createPackSource(options: {baseUrl: () => string | undefined; fetchArrayBuffer?: FetchArrayBuffer}): PackSource {
    const fetchArrayBuffer = options.fetchArrayBuffer ?? defaultFetch;
    const stats: PackStats = {indexRequests: 0, packRequests: 0, packBytes: 0, fromPacks: 0, fallbacks: 0};
    const indexes = new Map<string, Promise<GlyphIndex>>();
    const packs = new Map<string, Promise<Map<number, PackGlyph>>>();

    function once<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
        let p = cache.get(key);
        if (!p) {
            p = load();
            p.catch(() => cache.delete(key));  // a failed request is tried again next time
            cache.set(key, p);
        }
        return p;
    }

    const getIndex = (base: string, stack: string) => once(indexes, `${base}|${stack}`, () => {
        stats.indexRequests++;
        return fetchArrayBuffer(`${base}/${encodeURIComponent(stack)}/index.pbf`).then(readIndex);
    });

    const getPack = (base: string, stack: string, build: string, name: string) =>
        once(packs, `${base}|${stack}|${build}|${name}`, () => {
            stats.packRequests++;
            const url = `${base}/${encodeURIComponent(stack)}/${encodeURIComponent(build)}/${name}.${FORMAT}.pbf`;
            return fetchArrayBuffer(url).then((buf) => {
                stats.packBytes += buf.byteLength;
                return readPack(buf);
            });
        });

    async function glyph(stack: string, cp: number): Promise<PackGlyph | null | undefined> {
        const base = options.baseUrl()?.replace(/\/+$/, '');
        if (base) {
            try {
                const index = await getIndex(base, stack);
                const name = packOf(index, cp);
                if (name) {
                    const glyphs = await getPack(base, stack, index.build, name);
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
