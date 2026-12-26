import type { HeicInput } from './types.js';

const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs']);

export function isBlob(input: unknown): input is Blob {
  return typeof Blob !== 'undefined' && input instanceof Blob;
}

export async function toBytes(input: HeicInput): Promise<Uint8Array> {
  if (isBlob(input)) return new Uint8Array(await input.arrayBuffer());
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (input instanceof ArrayBuffer || Object.prototype.toString.call(input) === '[object ArrayBuffer]') {
    return new Uint8Array(input);
  }
  throw new TypeError('heicly: expected a Blob, File, ArrayBuffer or typed array.');
}

/** Reads the brands in the "ftyp" box at the start of the file. */
export function hasHeicBrand(bytes: Uint8Array): boolean {
  const text = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 12 || text(4) !== 'ftyp') return false;
  const size = bytes[0]! * 2 ** 24 + bytes[1]! * 2 ** 16 + bytes[2]! * 2 ** 8 + bytes[3]!;
  const brands = [text(8)];
  for (let at = 16; at + 4 <= Math.min(size, bytes.length); at += 4) brands.push(text(at));
  if (brands.some((brand) => HEIC_BRANDS.has(brand))) return true;
  // "mif1" is any HEIF file. AVIF files carry it too, next to an AVIF brand.
  return brands.includes('mif1') && !brands.includes('avif') && !brands.includes('avis');
}

/**
 * Tells whether a file is HEIC or HEIF by its first bytes. File names and MIME types are ignored,
 * because browsers often report an empty type for HEIC files.
 */
export async function isHeic(input: HeicInput): Promise<boolean> {
  return hasHeicBrand(await toBytes(isBlob(input) ? input.slice(0, 256) : input));
}
