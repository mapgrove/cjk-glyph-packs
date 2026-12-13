// Just enough protobuf writing for the index and pack files.

export function varint(n: number): Buffer {
    const out: number[] = [];
    while (n > 0x7f) {
        out.push((n % 128) | 0x80);
        n = Math.floor(n / 128);
    }
    out.push(n);
    return Buffer.from(out);
}

const key = (tag: number, wireType: number) => varint(tag * 8 + wireType);

export const fVarint = (tag: number, n: number): Buffer => Buffer.concat([key(tag, 0), varint(n)]);
export const fSvarint = (tag: number, n: number): Buffer => fVarint(tag, n < 0 ? -2 * n - 1 : 2 * n);
export const fBytes = (tag: number, b: Uint8Array): Buffer => Buffer.concat([key(tag, 2), varint(b.length), b]);
export const fString = (tag: number, s: string): Buffer => fBytes(tag, Buffer.from(s, 'utf8'));
export const fPacked = (tag: number, values: number[]): Buffer =>
    values.length ? fBytes(tag, Buffer.concat(values.map(varint))) : Buffer.alloc(0);

export function fDouble(tag: number, x: number): Buffer {
    const b = Buffer.alloc(8);
    b.writeDoubleLE(x);
    return Buffer.concat([key(tag, 1), b]);
}
