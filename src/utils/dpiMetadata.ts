import { MM_PER_INCH } from '../constants/presets';

/**
 * Computes standard IEEE 802.3 CRC-32 used by PNG chunks.
 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Patches or inserts a JFIF APP0 segment in a JPEG ArrayBuffer to record exact DPI.
 */
export function setJpegDpi(buffer: ArrayBuffer, dpi: number): ArrayBuffer {
  const src = new Uint8Array(buffer);
  if (src.length < 2 || src[0] !== 0xff || src[1] !== 0xd8) {
    return buffer;
  }

  const clampedDpi = Math.max(1, Math.min(65535, Math.round(dpi)));
  const xHi = (clampedDpi >> 8) & 0xff;
  const xLo = clampedDpi & 0xff;
  const yHi = xHi;
  const yLo = xLo;

  // Scan segments starting after SOI (0xFF 0xD8) up to SOS (0xFF 0xDA)
  let pos = 2;
  while (pos + 4 <= src.length) {
    if (src[pos] !== 0xff) break;
    const marker = src[pos + 1];
    // Standalone markers or SOS
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }

    const segLen = (src[pos + 2] << 8) | src[pos + 3];
    if (segLen < 2 || pos + 2 + segLen > src.length) break;

    // Look for APP0 (0xFF 0xE0) with signature "JFIF\0"
    if (
      marker === 0xe0 &&
      segLen >= 16 &&
      src[pos + 4] === 0x4a && // J
      src[pos + 5] === 0x46 && // F
      src[pos + 6] === 0x49 && // I
      src[pos + 7] === 0x46 && // F
      src[pos + 8] === 0x00 // \0
    ) {
      const out = new Uint8Array(src);
      out[pos + 11] = 0x01; // units = DPI
      out[pos + 12] = xHi;
      out[pos + 13] = xLo;
      out[pos + 14] = yHi;
      out[pos + 15] = yLo;
      return out.buffer;
    }

    pos += 2 + segLen;
  }

  // APP0 not found: insert 18-byte JFIF APP0 segment immediately after FF D8
  const app0 = new Uint8Array([
    0xff,
    0xe0,
    0x00,
    0x10,
    0x4a,
    0x46,
    0x49,
    0x46,
    0x00,
    0x01,
    0x01,
    0x01,
    xHi,
    xLo,
    yHi,
    yLo,
    0x00,
    0x00,
  ]);

  const out = new Uint8Array(src.length + app0.length);
  out.set(src.subarray(0, 2), 0);
  out.set(app0, 2);
  out.set(src.subarray(2), 2 + app0.length);
  return out.buffer;
}

/**
 * Patches or inserts a PNG pHYs chunk with exact pixels-per-meter for the requested DPI.
 */
export function setPngDpi(buffer: ArrayBuffer, dpi: number): ArrayBuffer {
  const src = new Uint8Array(buffer);
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (src.length < 33 || !pngSig.every((b, i) => src[i] === b)) {
    return buffer;
  }

  const ppm = Math.round(dpi / (MM_PER_INCH / 1000)); // Math.round(dpi / 0.0254)
  const chunk = buildPngPhysChunk(ppm);

  // Parse chunks starting at offset 8
  let pos = 8;
  let ihdrEnd = -1;
  let existingPhysStart = -1;
  let existingPhysEnd = -1;

  while (pos + 12 <= src.length) {
    const length =
      ((src[pos] << 24) | (src[pos + 1] << 16) | (src[pos + 2] << 8) | src[pos + 3]) >>> 0;
    const totalChunkLen = 12 + length;
    if (pos + totalChunkLen > src.length) break;

    const type = String.fromCharCode(src[pos + 4], src[pos + 5], src[pos + 6], src[pos + 7]);

    if (type === 'IHDR') {
      ihdrEnd = pos + totalChunkLen;
    } else if (type === 'pHYs') {
      existingPhysStart = pos;
      existingPhysEnd = pos + totalChunkLen;
      break;
    } else if (type === 'IDAT' || type === 'IEND') {
      break;
    }

    pos += totalChunkLen;
  }

  if (existingPhysStart !== -1) {
    const before = src.subarray(0, existingPhysStart);
    const after = src.subarray(existingPhysEnd);
    const out = new Uint8Array(before.length + chunk.length + after.length);
    out.set(before, 0);
    out.set(chunk, before.length);
    out.set(after, before.length + chunk.length);
    return out.buffer;
  }

  if (ihdrEnd === -1) {
    return buffer;
  }

  const before = src.subarray(0, ihdrEnd);
  const after = src.subarray(ihdrEnd);
  const out = new Uint8Array(before.length + chunk.length + after.length);
  out.set(before, 0);
  out.set(chunk, before.length);
  out.set(after, before.length + chunk.length);
  return out.buffer;
}

function buildPngPhysChunk(ppm: number): Uint8Array {
  // 4 bytes len + 4 bytes type + 9 bytes data + 4 bytes crc = 21 bytes
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);

  // Length = 9
  view.setUint32(0, 9, false);
  // Type = "pHYs"
  chunk[4] = 0x70; // p
  chunk[5] = 0x48; // H
  chunk[6] = 0x59; // Y
  chunk[7] = 0x73; // s
  // Data: X ppm (4 BE), Y ppm (4 BE), unit = 1 (meter)
  view.setUint32(8, ppm >>> 0, false);
  view.setUint32(12, ppm >>> 0, false);
  chunk[16] = 0x01;

  // CRC-32 over type + data (bytes 4..16)
  const crc = crc32(chunk.subarray(4, 17));
  view.setUint32(17, crc, false);
  return chunk;
}
