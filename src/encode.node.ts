import { promisify } from 'node:util';
import { deflate } from 'node:zlib';
import jpeg from 'jpeg-js';
import { HeiclyError, type DecodedImage, type MimeType } from './types.js';

export async function encode(image: DecodedImage, type: MimeType, quality: number): Promise<Blob> {
  if (type === 'image/webp') {
    throw new HeiclyError('UNSUPPORTED_FORMAT', 'WebP output works only in browsers. Use jpeg or png in Node.js.');
  }
  const bytes = type === 'image/png' ? await encodePng(image) : encodeJpeg(image, quality);
  return new Blob([bytes], { type });
}

/** Node.js has no HEIC decoder of its own. */
export const convertNatively: (
  blob: Blob,
  type: MimeType,
  quality: number,
  maxPixels?: number,
) => Promise<Blob | undefined> = async () => undefined;

function encodeJpeg({ width, height, data }: DecodedImage, quality: number): Uint8Array<ArrayBuffer> {
  if (width > 65535 || height > 65535) {
    throw new HeiclyError('TOO_LARGE', `The picture is ${width} x ${height}. JPEG allows at most 65535 per side.`);
  }
  const percent = Math.max(1, Math.round(quality * 100));
  return new Uint8Array(jpeg.encode({ width, height, data }, percent).data);
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function chunk(name: string, body: Uint8Array): Buffer {
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  out.write(name, 4, 'latin1');
  out.set(body, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < body.length + 8; i++) crc = CRC_TABLE[(crc ^ out[i]!) & 0xff]! ^ (crc >>> 8);
  out.writeUInt32BE(~crc >>> 0, body.length + 8);
  return out;
}

async function encodePng({ width, height, data }: DecodedImage): Promise<Uint8Array<ArrayBuffer>> {
  let opaque = true;
  for (let i = 3; opaque && i < data.length; i += 4) opaque = data[i] === 255;
  const channels = opaque ? 3 : 4;

  // Every row starts with its filter type. 4 is Paeth, which suits photos.
  const stride = width * channels + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    let out = y * stride;
    rows[out++] = 4;
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      for (let c = 0; c < channels; c++) {
        const left = x > 0 ? data[at + c - 4]! : 0;
        const up = y > 0 ? data[at + c - width * 4]! : 0;
        const corner = x > 0 && y > 0 ? data[at + c - width * 4 - 4]! : 0;
        const dLeft = Math.abs(up - corner);
        const dUp = Math.abs(left - corner);
        const dCorner = Math.abs(left + up - 2 * corner);
        const guess = dLeft <= dUp && dLeft <= dCorner ? left : dUp <= dCorner ? up : corner;
        rows[out++] = data[at + c]! - guess;
      }
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per channel
  header[9] = opaque ? 2 : 6; // RGB or RGBA
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', await promisify(deflate)(rows)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}
