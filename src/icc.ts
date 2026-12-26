/** Reads the ICC color profile of a HEIC file, and writes it to JPEG and PNG files. */

const tag = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(bytes[at] ?? 0, bytes[at + 1] ?? 0, bytes[at + 2] ?? 0, bytes[at + 3] ?? 0);

const uint32 = (bytes: Uint8Array, at: number) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(at);

/** The way to the color boxes. "meta" starts with 4 bytes of version and flags. */
const PATH = [
  { type: 'meta', skip: 4 },
  { type: 'iprp', skip: 0 },
  { type: 'ipco', skip: 0 },
  { type: 'colr', skip: 0 },
];

/**
 * Gives the first ICC profile in the file. libheif-js decodes pixels without converting or reporting their colors,
 * so without this, Display P3 photos would be read as sRGB and look dull.
 */
export function readIcc(file: Uint8Array, depth = 0): Uint8Array | undefined {
  const step = PATH[depth];
  if (!step) {
    const isProfile = (tag(file, 0) === 'prof' || tag(file, 0) === 'rICC') && tag(file, 40) === 'acsp';
    return isProfile ? file.slice(4) : undefined;
  }
  let rest = file;
  while (rest.length >= 8) {
    // 0 means "up to the end". 1 means a 64-bit size, whose high half is 0 for any file that fits in memory.
    const short = uint32(rest, 0);
    const long = short === 1 && rest.length >= 16;
    const size = short === 0 ? rest.length : long ? uint32(rest, 12) : short;
    const start = long ? 16 : 8;
    if (size < start || size > rest.length) return undefined;
    if (tag(rest, 4) === step.type) {
      const found = readIcc(rest.subarray(start + step.skip, size), depth + 1);
      if (found) return found;
    }
    rest = rest.subarray(size);
  }
  return undefined;
}

const bigEndian = (value: number) => Uint8Array.of(value >>> 24, value >>> 16, value >>> 8, value);
const latin1 = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

async function toBytes(parts: BlobPart[]): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** A JPEG segment holds 65519 bytes of the profile, so large profiles take several. */
function jpegWithIcc(jpeg: Uint8Array<ArrayBuffer>, icc: Uint8Array): BlobPart[] {
  const total = Math.ceil(icc.length / 65519);
  if (total > 255) return [jpeg];
  const output: BlobPart[] = [jpeg.subarray(0, 2)];
  let at = 2;
  while (jpeg[at] === 0xff && (jpeg[at + 1]! & 0xf0) === 0xe0) {
    const next = at + 2 + jpeg[at + 2]! * 256 + jpeg[at + 3]!;
    // Leaves out a profile that the browser wrote.
    if (jpeg[at + 1] !== 0xe2) output.push(jpeg.subarray(at, next));
    at = next;
  }
  for (let i = 0; i < total; i++) {
    const piece = icc.slice(i * 65519, (i + 1) * 65519);
    const length = piece.length + 16;
    output.push(Uint8Array.of(0xff, 0xe2, length >> 8, length), latin1('ICC_PROFILE\0'), Uint8Array.of(i + 1, total));
    output.push(piece);
  }
  return [...output, jpeg.subarray(at)];
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

async function pngWithIcc(png: Uint8Array<ArrayBuffer>, icc: Uint8Array): Promise<BlobPart[]> {
  const compressed = new Blob([icc.slice()]).stream().pipeThrough(new CompressionStream('deflate'));
  const packed = await new Response(compressed).arrayBuffer();
  const chunk = await toBytes([latin1('iCCPphoto\0\0'), packed]);
  // The signature and the header chunk always take 33 bytes, and the profile must come before the pixels.
  const output: BlobPart[] = [png.subarray(0, 33), bigEndian(chunk.length - 4), chunk, bigEndian(crc32(chunk))];
  for (let at = 33; at < png.length;) {
    const next = at + 12 + uint32(png, at);
    if (!/^(iCCP|sRGB|gAMA|cHRM|cICP)$/.test(tag(png, at + 4))) output.push(png.subarray(at, next));
    at = next;
  }
  return output;
}

/** Gives a copy of the image that carries the profile. WebP files are returned as they are. */
export async function withIcc(image: Blob, icc: Uint8Array): Promise<Blob> {
  const { type } = image;
  if (type !== 'image/jpeg' && type !== 'image/png') return image;
  const bytes = await toBytes([image]);
  const parts = type === 'image/png' ? await pngWithIcc(bytes, icc) : jpegWithIcc(bytes, icc);
  // Joined first, because createImageBitmap in Firefox fails on a Blob whose first part is only 2 bytes long.
  return new Blob([await toBytes(parts)], { type });
}
