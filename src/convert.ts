import { convertNatively, encode } from '#encode';
import { decode, pictures } from './decode.js';
import { withIcc } from './icc.js';
import { isBlob, isHeic } from './input.js';
import { HeiclyError, type ConvertOptions, type DecodedImage, type HeicInput, type MimeType } from './types.js';

const FORMATS = new Map<string, { type: MimeType; extension: string }>([
  ['jpeg', { type: 'image/jpeg', extension: 'jpg' }],
  ['jpg', { type: 'image/jpeg', extension: 'jpg' }],
  ['png', { type: 'image/png', extension: 'png' }],
  ['webp', { type: 'image/webp', extension: 'webp' }],
]);

function settings({ to = 'jpeg', quality = 0.92 }: ConvertOptions) {
  const format = FORMATS.get(to);
  if (!format) throw new HeiclyError('UNSUPPORTED_FORMAT', `Unknown output format "${to}". Use jpeg, png or webp.`);
  if (!(quality >= 0 && quality <= 1)) throw new RangeError('heicly: quality must be a number from 0 to 1.');
  return { ...format, quality };
}

/** JPEG has no transparency, so transparent areas become white, the same in browsers and Node.js. */
function flatten({ data }: DecodedImage): void {
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]!;
    if (alpha === 255) continue;
    for (let c = i; c < i + 3; c++) data[c] = 255 + ((data[c]! - 255) * alpha) / 255;
    data[i + 3] = 255;
  }
}

async function encodeImage(image: DecodedImage, type: MimeType, quality: number): Promise<Blob> {
  if (type === 'image/jpeg') flatten(image);
  const output = await encode(image, type, quality);
  return image.icc ? withIcc(output, image.icc) : output;
}

/** Gives a converted `File` the original's name with the new extension. */
function named(output: Blob, input: HeicInput, extension: string): Blob {
  if (typeof File === 'undefined' || !(input instanceof File)) return output;
  const name = `${input.name.replace(/\.(heic|heif|hif)$/i, '')}.${extension}`;
  return new File([output], name, { type: output.type, lastModified: input.lastModified });
}

/**
 * Converts the main picture of a HEIC or HEIF file.
 * A `File` gives a `File` with the matching extension (`photo.heic` becomes `photo.jpg`); other input gives a `Blob`.
 */
export async function convert(input: File, options?: ConvertOptions): Promise<File>;
export async function convert(input: HeicInput, options?: ConvertOptions): Promise<Blob>;
export async function convert(input: HeicInput, options: ConvertOptions = {}): Promise<Blob> {
  const { type, extension, quality } = settings(options);
  let output: Blob | undefined;
  // Other images would also decode natively, so check the type first to reject them everywhere.
  if (options.native !== false && isBlob(input) && (await isHeic(input))) {
    output = await convertNatively(input, type, quality, options.maxPixels);
  }
  output ??= await encodeImage(await decode(input, options), type, quality);
  return named(output, input, extension);
}

/** Converts every picture in the file, in file order. Most photos hold one; bursts and edited sets can hold more. */
export async function convertAll(input: HeicInput, options: ConvertOptions = {}): Promise<Blob[]> {
  const { type, quality } = settings(options);
  const outputs: Blob[] = [];
  for await (const image of pictures(input, 'all', options)) outputs.push(await encodeImage(image, type, quality));
  return outputs;
}
