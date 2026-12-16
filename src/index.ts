// cjk-glyph-packs: fetch CJK map-label glyphs in frequency-ordered packs instead of 256-codepoint ranges.

import {createPackSource, type EmbeddedIndex, type FetchArrayBuffer, type PackStats} from './source.ts';
import {canPatchMapLibre, patchMapLibre} from './maplibre.ts';
import {canPatchMapbox, patchMapbox} from './mapbox.ts';

export {createPackSource, type EmbeddedIndex, type FetchArrayBuffer, type PackStats, type PackSource} from './source.ts';
export {readIndex, packOf, type GlyphIndex} from './glyph_index.ts';
export {readPack, type PackGlyph} from './glyph_pack.ts';

export interface InstallOptions {
    /** Where the packs are. Defaults to the style's metadata["glyph-packs"]. */
    url?: string;
    /** Replaces fetch(), e.g. to add headers or use a cache. */
    fetchArrayBuffer?: FetchArrayBuffer;
    /**
     * index.pbf bundled with the client, as bytes or one per font stack. Saves the index request
     * before the first pack download. A missing or mismatched index falls back to fetching it.
     */
    index?: EmbeddedIndex;
}

export interface Handle {
    stats: PackStats;
    /** false when this map library version has no known glyph hook; the map then works as before */
    active: boolean;
    library: 'maplibre' | 'mapbox' | null;
    uninstall(): void;
}

/** The parts of a MapLibre or Mapbox map this plugin touches. */
export interface MapLike {
    version?: string;
    style?: {glyphManager?: unknown} | null;
    getStyle?(): {metadata?: Record<string, unknown> | null} | undefined | null;
    on(type: 'styledata', listener: () => void): unknown;
    off(type: 'styledata', listener: () => void): unknown;
}

/** glyph manager -> restores its original method */
const patched = new WeakMap<object, () => void>();
const ADAPTERS = [
    {name: 'maplibre', can: canPatchMapLibre, patch: patchMapLibre},
    {name: 'mapbox', can: canPatchMapbox, patch: patchMapbox}
] as const;

/**
 * Turns CJK glyph packs on for a MapLibre GL JS 6.x or Mapbox GL JS 3.x map.
 *
 *     installCjkGlyphPacks(map);
 */
export function installCjkGlyphPacks(map: MapLike, options: InstallOptions = {}): Handle {
    const source = createPackSource({
        baseUrl: () => options.url ?? (map.getStyle?.()?.metadata?.['glyph-packs'] as string | undefined),
        fetchArrayBuffer: options.fetchArrayBuffer,
        index: options.index
    });
    const handle: Handle = {stats: source.stats, active: false, library: null, uninstall() {}};

    const m = map as MapLike & {_localFontFamily?: unknown; _localIdeographFontFamily?: unknown};
    if (m._localFontFamily || m._localIdeographFontFamily) {
        console.warn('cjk-glyph-packs: localIdeographFontFamily (or localFontFamily) is set, so the map draws ' +
            'CJK on the device and never asks the server. Create the map with localIdeographFontFamily: false.');
    }

    let warned = false;
    function patch() {
        const gm: unknown = map.style?.glyphManager;
        if (!gm || typeof gm !== 'object' || patched.has(gm)) return;
        for (const adapter of ADAPTERS) {
            if (adapter.can(gm)) {
                patched.set(gm, adapter.patch(gm as never, source));
                handle.active = true;
                handle.library = adapter.name;
                return;
            }
        }
        if (!warned) console.warn(`cjk-glyph-packs: no known glyph hook in this map library (${map.version}); left off`);
        warned = true;
    }

    patch();
    map.on('styledata', patch);
    handle.uninstall = () => {
        map.off('styledata', patch);
        const gm = map.style?.glyphManager;
        if (gm && typeof gm === 'object') {
            patched.get(gm)?.();
            patched.delete(gm);
        }
        handle.active = false;
    };
    return handle;
}
