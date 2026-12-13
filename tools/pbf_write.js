// Just enough protobuf writing for the index and pack files.

export function varint(n) {
    const out = [];
    while (n > 0x7f) {
        out.push((n % 128) | 0x80);
        n = Math.floor(n / 128);
    }
    out.push(n);
    return Buffer.from(out);
}

export const fVarint = (tag, n) => Buffer.concat([varint(tag << 3), varint(n)]);
export const fBytes = (tag, b) => Buffer.concat([varint((tag << 3) | 2), varint(b.length), b]);
export const fString = (tag, s) => fBytes(tag, Buffer.from(s, 'utf8'));
export const fPacked = (tag, values) => values.length ? fBytes(tag, Buffer.concat(values.map(varint))) : Buffer.alloc(0);
export function fDouble(tag, x) {
    const b = Buffer.alloc(8);
    b.writeDoubleLE(x);
    return Buffer.concat([varint((tag << 3) | 1), b]);
}
