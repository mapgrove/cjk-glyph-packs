// Turns a pack glyph into the StyleGlyph object MapLibre and Mapbox GL hand to their workers.

import {BORDER} from './glyph_pack.js';

/** Same fields as the libraries' AlphaImage, which neither exports. */
class AlphaImage {
    constructor(width, height, data) {
        this.width = width;
        this.height = height;
        this.data = data || new Uint8Array(width * height);
    }

    clone() {
        return new AlphaImage(this.width, this.height, new Uint8Array(this.data));
    }
}
// Both libraries move objects to their workers through a class registry keyed by _classRegistryKey.
// Under their own key the worker rebuilds this as the library's real AlphaImage.
Object.defineProperty(AlphaImage, '_classRegistryKey', {value: 'AlphaImage'});

export function toStyleGlyph(g) {
    if (!g) return null;
    const w = g.width + 2 * BORDER, h = g.height + 2 * BORDER;
    const data = g.bitmap && g.bitmap.length === w * h ? new Uint8Array(g.bitmap) : undefined;
    return {
        id: g.id,
        bitmap: new AlphaImage(w, h, data),
        metrics: {width: g.width, height: g.height, left: g.left, top: g.top, advance: g.advance}
    };
}
