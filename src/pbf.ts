// A minimal protobuf reader: varints, length-delimited fields and fixed64 doubles.

export type WireType = 0 | 1 | 2 | 5;

export class Reader {
    buf: Uint8Array;
    pos: number;
    end: number;

    constructor(buf: Uint8Array, start = 0, end = buf.length) {
        this.buf = buf;
        this.pos = start;
        this.end = end;
    }

    /** Calls fn(tag, wireType, reader) for each field; fields fn does not read are skipped. */
    fields(fn: (tag: number, wireType: number, reader: Reader) => void): void {
        while (this.pos < this.end) {
            const key = this.varint();
            const before = this.pos;
            fn(Math.floor(key / 8), key & 7, this);
            if (this.pos === before) this.skip(key & 7);
        }
    }

    varint(): number {
        let n = 0, shift = 0, b: number;
        do {
            if (this.pos >= this.end) throw new Error('truncated varint');
            b = this.buf[this.pos++]!;
            n += (b & 0x7f) * 2 ** shift;
            shift += 7;
        } while (b & 0x80);
        return n;
    }

    svarint(): number {
        const n = this.varint();
        return n % 2 === 1 ? (n + 1) / -2 : n / 2;
    }

    bytes(): Uint8Array {
        const n = this.varint();
        if (this.pos + n > this.end) throw new Error('truncated bytes');
        const out = this.buf.subarray(this.pos, this.pos + n);
        this.pos += n;
        return out;
    }

    string(): string {
        return new TextDecoder().decode(this.bytes());
    }

    double(): number {
        const v = new DataView(this.buf.buffer, this.buf.byteOffset + this.pos, 8).getFloat64(0, true);
        this.pos += 8;
        return v;
    }

    message(): Reader {
        const n = this.varint();
        const r = new Reader(this.buf, this.pos, this.pos + n);
        this.pos += n;
        return r;
    }

    packed(): number[] {
        const r = this.message();
        const out: number[] = [];
        while (r.pos < r.end) out.push(r.varint());
        return out;
    }

    skip(wireType: number): void {
        if (wireType === 0) this.varint();
        else if (wireType === 1) this.pos += 8;
        else if (wireType === 2) {
            const n = this.varint();  // read the length before moving pos
            this.pos += n;
        } else if (wireType === 5) this.pos += 4;
        else throw new Error(`unsupported wire type ${wireType}`);
    }
}
