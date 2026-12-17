import type { ControlMessage } from "@/lib/p2p/types";

export const CHUNK_SIZE = 64 * 1024; // 64 KB safe SCTP payload across browsers
export const ACK_INTERVAL_BYTES = 1024 * 1024; // Send resume checkpoint every 1 MB
export const HIGH_WATER_MARK = 1024 * 1024; // Pause reading when buffer > 1 MB
export const LOW_WATER_MARK = 256 * 1024; // Resume reading when buffer <= 256 KB
export const FRAME_HEADER_BYTES = 16;

export interface DecodedChunkFrame {
  fileIndex: number;
  byteOffset: number;
  payload: Uint8Array;
}

export function encodeChunkFrame(
  fileIndex: number,
  byteOffset: number,
  payload: Uint8Array,
): ArrayBuffer {
  const buffer = new ArrayBuffer(FRAME_HEADER_BYTES + payload.byteLength);
  const view = new DataView(buffer);
  view.setUint32(0, fileIndex, true);
  // Float64 safely represents integer byte offsets up to 9 PB (Number.MAX_SAFE_INTEGER).
  view.setFloat64(4, byteOffset, true);
  view.setUint32(12, payload.byteLength, true);
  new Uint8Array(buffer, FRAME_HEADER_BYTES).set(payload);
  return buffer;
}

export function decodeChunkFrame(buffer: ArrayBuffer): DecodedChunkFrame {
  if (buffer.byteLength < FRAME_HEADER_BYTES) {
    throw new Error("Corrupted chunk frame: header too short.");
  }
  const view = new DataView(buffer);
  const fileIndex = view.getUint32(0, true);
  const byteOffset = view.getFloat64(4, true);
  const payloadLength = view.getUint32(12, true);

  if (buffer.byteLength !== FRAME_HEADER_BYTES + payloadLength) {
    throw new Error("Corrupted chunk frame: payload length mismatch.");
  }

  return {
    fileIndex,
    byteOffset,
    payload: new Uint8Array(buffer, FRAME_HEADER_BYTES, payloadLength),
  };
}

export function encodeControlMessage(message: ControlMessage): string {
  return JSON.stringify(message);
}

export function decodeControlMessage(raw: string): ControlMessage {
  return JSON.parse(raw) as ControlMessage;
}

const HASH_BLOCK_BYTES = 4 * 1024 * 1024; // 4 MB bounded-memory block digest

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Computes a bounded-memory SHA-256 block-tree digest over arbitrary file sizes.
 * Each 4 MB block is hashed with hardware-accelerated Web Crypto SHA-256 so memory
 * stays bounded to ~4 MB even for multi-gigabyte transfers.
 */
export class BoundedSha256 {
  private pending = new Uint8Array(HASH_BLOCK_BYTES);
  private pendingLength = 0;
  private blockDigests: Uint8Array[] = [];

  async update(chunk: Uint8Array): Promise<void> {
    let cursor = 0;
    while (cursor < chunk.byteLength) {
      const space = HASH_BLOCK_BYTES - this.pendingLength;
      const take = Math.min(space, chunk.byteLength - cursor);
      this.pending.set(chunk.subarray(cursor, cursor + take), this.pendingLength);
      this.pendingLength += take;
      cursor += take;

      if (this.pendingLength === HASH_BLOCK_BYTES) {
        const digest = await crypto.subtle.digest("SHA-256", this.pending);
        this.blockDigests.push(new Uint8Array(digest));
        this.pendingLength = 0;
      }
    }
  }

  async finalize(): Promise<string> {
    if (this.pendingLength > 0 || this.blockDigests.length === 0) {
      const tail = this.pending.subarray(0, this.pendingLength);
      const digest = await crypto.subtle.digest("SHA-256", tail);
      this.blockDigests.push(new Uint8Array(digest));
      this.pendingLength = 0;
    }

    if (this.blockDigests.length === 1) {
      return toHex(this.blockDigests[0]);
    }

    const combined = new Uint8Array(this.blockDigests.length * 32);
    this.blockDigests.forEach((digest, idx) => {
      combined.set(digest, idx * 32);
    });
    const root = await crypto.subtle.digest("SHA-256", combined);
    return toHex(new Uint8Array(root));
  }
}
