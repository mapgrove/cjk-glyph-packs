export interface PackStats {
    indexRequests: number;
    packRequests: number;
    packBytes: number;
    /** glyph lookups answered from packs */
    fromPacks: number;
    /** glyph lookups handed back to the style's glyphs URL (not CJK, or a request failed) */
    fallbacks: number;
}

export interface InstallOptions {
    /** Where the packs are. Defaults to the style's metadata["glyph-packs"]. */
    url?: string;
    /** Replaces fetch(), e.g. to add headers. */
    fetchArrayBuffer?: (url: string) => Promise<ArrayBuffer>;
}

export interface Handle {
    stats: PackStats;
    /** false when this map library version has no known glyph hook; the map then works as before */
    active: boolean;
    uninstall(): void;
}

/** Turns CJK glyph packs on for a MapLibre GL JS map. */
export function installCjkGlyphPacks(map: unknown, options?: InstallOptions): Handle;
export function installMapLibre(map: unknown, options?: InstallOptions): Handle;
