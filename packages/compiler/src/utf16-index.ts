import { createHash } from "node:crypto";

/**
 * Maps parse5 UTF-16 code-unit offsets to UTF-8 byte offsets in the original buffer.
 *
 * parse5 reports `startOffset` / `endOffset` as UTF-16 indices into the decoded string.
 * Manifest spans must be exact UTF-8 byte ranges into the original source bytes.
 */
export class Utf16ByteIndex {
  /** `utf16Offset → byteOffset`. Length is `string.length + 1` (sentinel at end). */
  private readonly map: Uint32Array;

  readonly utf16Length: number;
  readonly byteLength: number;

  constructor(bytes: Uint8Array) {
    this.byteLength = bytes.length;
    // Worst case: every byte is ASCII → utf16Length === byteLength.
    // Non-BMP: 4 UTF-8 bytes → 2 UTF-16 units.
    const map = new Uint32Array(bytes.length + 2);
    let utf16 = 0;
    let i = 0;

    while (i < bytes.length) {
      const b0 = bytes[i]!;
      let codePoint: number;
      let byteLen: number;

      if (b0 < 0x80) {
        codePoint = b0;
        byteLen = 1;
      } else if (b0 < 0xc0) {
        throw new Error(
          `Invalid UTF-8 continuation byte at offset ${i}: 0x${b0.toString(16)}`,
        );
      } else if (b0 < 0xe0) {
        if (i + 1 >= bytes.length) {
          throw new Error(`Truncated 2-byte UTF-8 sequence at offset ${i}`);
        }
        const b1 = bytes[i + 1]!;
        if ((b1 & 0xc0) !== 0x80) {
          throw new Error(`Invalid UTF-8 continuation at offset ${i + 1}`);
        }
        codePoint = ((b0 & 0x1f) << 6) | (b1 & 0x3f);
        byteLen = 2;
      } else if (b0 < 0xf0) {
        if (i + 2 >= bytes.length) {
          throw new Error(`Truncated 3-byte UTF-8 sequence at offset ${i}`);
        }
        const b1 = bytes[i + 1]!;
        const b2 = bytes[i + 2]!;
        if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) {
          throw new Error(`Invalid UTF-8 continuation near offset ${i}`);
        }
        codePoint = ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f);
        byteLen = 3;
      } else if (b0 < 0xf8) {
        if (i + 3 >= bytes.length) {
          throw new Error(`Truncated 4-byte UTF-8 sequence at offset ${i}`);
        }
        const b1 = bytes[i + 1]!;
        const b2 = bytes[i + 2]!;
        const b3 = bytes[i + 3]!;
        if (
          (b1 & 0xc0) !== 0x80 ||
          (b2 & 0xc0) !== 0x80 ||
          (b3 & 0xc0) !== 0x80
        ) {
          throw new Error(`Invalid UTF-8 continuation near offset ${i}`);
        }
        codePoint =
          ((b0 & 0x07) << 18) |
          ((b1 & 0x3f) << 12) |
          ((b2 & 0x3f) << 6) |
          (b3 & 0x3f);
        byteLen = 4;
      } else {
        throw new Error(`Invalid UTF-8 lead byte at offset ${i}: 0x${b0.toString(16)}`);
      }

      if (codePoint <= 0xffff) {
        map[utf16++] = i;
      } else {
        // Surrogate pair: both UTF-16 units map; exclusive end after the pair uses the next entry.
        map[utf16++] = i;
        map[utf16++] = i;
      }
      i += byteLen;
    }

    map[utf16] = bytes.length;
    this.utf16Length = utf16;
    this.map = map.subarray(0, utf16 + 1);
  }

  /** Convert an inclusive or exclusive UTF-16 offset to a UTF-8 byte offset. */
  toByteOffset(utf16Offset: number): number {
    if (utf16Offset < 0 || utf16Offset > this.utf16Length) {
      throw new RangeError(
        `UTF-16 offset ${utf16Offset} out of range [0, ${this.utf16Length}]`,
      );
    }
    return this.map[utf16Offset]!;
  }

  span(utf16Start: number, utf16End: number): { start: number; end: number } {
    const start = this.toByteOffset(utf16Start);
    const end = this.toByteOffset(utf16End);
    if (end < start) {
      throw new Error(
        `Inverted span: utf16[${utf16Start},${utf16End}) → bytes[${start},${end})`,
      );
    }
    return { start, end };
  }
}

export function sha256Hex(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** Unpadded base64url (RFC 4648 §5) encoding. */
export function toBase64Url(data: Uint8Array): string {
  return Buffer.from(data)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/u, "");
}

export function fromBase64Url(encoded: string): Buffer {
  const padded =
    encoded + "=".repeat((4 - (encoded.length % 4)) % 4);
  return Buffer.from(
    padded.replace(/-/g, "+").replace(/_/g, "/"),
    "base64",
  );
}

export function byteSpanHash(
  bytes: Uint8Array,
  start: number,
  end: number,
): { start: number; end: number; sha256: string } {
  return {
    start,
    end,
    sha256: sha256Hex(bytes.subarray(start, end)),
  };
}
