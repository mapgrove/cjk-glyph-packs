// Library-independent part: fetches the index and packs, and answers "glyph for this codepoint?".

import {readIndex, packOf} from './glyph_index.js';
import {readPack} from './glyph_pack.js';

export const FORMAT = 'r8-24';

/**
 * @param {object} options
 * @param {() => string|undefined} options.baseUrl
 * @param {(url: string) => Promise<ArrayBuffer>} [options.fetchArrayBuffer]
 */
export function createPackSource({baseUrl, fetchArrayBuffer = defaultFetch}) {
    const stats = {indexRequests: 0, packRequests: 0, packBytes: 0, fromPacks: 0, fallbacks: 0};
    const indexes = new Map();
    const packs = new Map();

    function once(cache, key, load) {
        if (!cache.has(key)) {
            const p = load();
            p.catch(() => cache.delete(key));  // a failed request is tried again next time
            cache.set(key, p);
        }
        return cache.get(key);
    }

    const getIndex = (base, stack) => once(indexes, `${base}|${stack}`, () => {
        stats.indexRequests++;
        return fetchArrayBuffer(`${base}/${encodeURIComponent(stack)}/index.pbf`).then(readIndex);
    });

    const getPack = (base, stack, build, name) => once(packs, `${base}|${stack}|${build}|${name}`, () => {
        stats.packRequests++;
        return fetchArrayBuffer(`${base}/${encodeURIComponent(stack)}/${encodeURIComponent(build)}/${name}.${FORMAT}.pbf`)
            .then((buf) => {
                stats.packBytes += buf.byteLength;
                return readPack(buf);
            });
    });

    /**
     * Resolves to the glyph, to null when the pack lacks it, or to undefined when the packs do not
     * cover this codepoint (not CJK, no packs configured, or a request failed): use the glyphs URL then.
     */
    async function glyph(stack, cp) {
        const base = baseUrl();
        if (base) {
            try {
                const index = await getIndex(base, stack);
                const name = packOf(index, cp);
                if (name) {
                    const glyphs = await getPack(base, stack, index.build, name);
                    stats.fromPacks++;
                    return glyphs.get(cp) || null;
                }
            } catch (e) {
                console.warn(`cjk-glyph-packs: ${e.message}; using the glyphs URL for U+${cp.toString(16).toUpperCase()}`);
            }
        }
        stats.fallbacks++;
        return undefined;
    }

    return {glyph, stats};
}

async function defaultFetch(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return res.arrayBuffer();
}
