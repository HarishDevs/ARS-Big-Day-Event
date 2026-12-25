export type ImageType = 'image/png' | 'image/jpeg' | 'image/webp';
export const IMAGE_TYPES: ImageType[] = ['image/png', 'image/jpeg', 'image/webp'];
export const EXTENSION: Record<ImageType, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export interface ImageInfo { type: ImageType; width: number; height: number }

/** Reads the type and size from the bytes themselves. The name and stated type are not trusted. */
export function readImage(b: Buffer): ImageInfo | null {
  try {
    if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && b.toString('latin1', 12, 16) === 'IHDR')
      return { type: 'image/png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
      const type = 'image/webp';
      const kind = b.toString('latin1', 12, 16);
      if (kind === 'VP8X') return { type, width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
      if (kind === 'VP8 ' && b.readUIntBE(23, 3) === 0x9d012a) return { type, width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
      if (kind === 'VP8L' && b[20] === 0x2f) { const bits = b.readUInt32LE(21); return { type, width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }; }
      return null;
    }
    if (b.readUInt16BE(0) === 0xffd8) {
      for (let at = 2; b[at] === 0xff;) {
        const marker = b[at + 1]!;
        if (marker === 0xff) { at++; continue; }
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { type: 'image/jpeg', height: b.readUInt16BE(at + 5), width: b.readUInt16BE(at + 7) };
        at += 2 + b.readUInt16BE(at + 2);
      }
    }
  } catch { /* cut short */ }
  return null;
}
