import type { LibHeif } from 'libheif-js/libheif-wasm/libheif-bundle.mjs';
import { readIcc } from './icc.js';
import { hasHeicBrand, toBytes } from './input.js';
import { HeiclyError, type DecodedImage, type DecodeOptions, type HeicInput } from './types.js';

const DEFAULT_MAX_PIXELS = 2 ** 28;

let library: Promise<LibHeif> | undefined;

/** Loads the decoder on first use, so importing heicly stays cheap. */
function load(): Promise<LibHeif> {
  library ??= import('libheif-js/libheif-wasm/libheif-bundle.mjs').then((module) => module.default());
  library.catch(() => (library = undefined));
  return library;
}

export function checkPixels(width: number, height: number, maxPixels = DEFAULT_MAX_PIXELS): void {
  if (width * height > maxPixels) {
    throw new HeiclyError('TOO_LARGE', `The picture is ${width} x ${height}, over the limit of ${maxPixels} pixels.`);
  }
}

/** libheif returns either a value or a status object with an error message. */
function unwrap<T extends object>(result: T | { code: unknown; message: string } | null | undefined): T {
  if (!result) throw new HeiclyError('DECODE_FAILED', 'The HEIC file could not be decoded.');
  if ('code' in result && 'message' in result) {
    throw new HeiclyError('DECODE_FAILED', `The HEIC file could not be decoded: ${result.message}`);
  }
  return result as T;
}

async function readPixels(lib: LibHeif, handle: object, maxPixels?: number): Promise<DecodedImage> {
  checkPixels(lib.heif_image_handle_get_width(handle), lib.heif_image_handle_get_height(handle), maxPixels);
  const decoded = unwrap(
    await lib.heif_js_decode_image2(handle, lib.heif_colorspace_RGB, lib.heif_chroma_interleaved_RGBA),
  );
  try {
    const channel = decoded.channels.find((item) => item.id === lib.heif_channel_interleaved);
    if (!channel) throw new HeiclyError('DECODE_FAILED', 'The HEIC file has no color data.');
    const { width, height, stride } = channel;
    const row = width * 4;
    const data = new Uint8ClampedArray(row * height);
    // Rows in the decoder's memory can be padded.
    for (let y = 0; y < height; y++) data.set(channel.data.subarray(y * stride, y * stride + row), y * row);
    return { width, height, data };
  } finally {
    lib.heif_image_release(decoded.image);
  }
}

/** Decodes one picture at a time, so a file with many pictures doesn't hold all of them in memory. */
export async function* pictures(
  input: HeicInput,
  which: 'primary' | 'all',
  { maxPixels }: DecodeOptions = {},
): AsyncGenerator<DecodedImage, void, undefined> {
  const bytes = await toBytes(input);
  if (!hasHeicBrand(bytes)) throw new HeiclyError('NOT_HEIC', 'The input is not a HEIC or HEIF file.');
  const icc = readIcc(bytes);
  const lib = await load();
  const context = lib.heif_context_alloc();
  if (!context) throw new HeiclyError('DECODE_FAILED', 'The HEIC decoder ran out of memory.');
  let crashed = false;
  try {
    const status = lib.heif_context_read_from_memory(context, bytes);
    if (status.code !== lib.heif_error_Ok) unwrap(status);
    const handles =
      which === 'primary'
        ? [() => lib.heif_js_context_get_primary_image_handle(context)]
        : unwrap(lib.heif_js_context_get_list_of_top_level_image_IDs(context) as number[]).map(
            (id) => () => lib.heif_js_context_get_image_handle(context, id),
          );
    for (const open of handles) {
      const handle = unwrap(open());
      let image: DecodedImage;
      try {
        image = await readPixels(lib, handle, maxPixels);
      } finally {
        lib.heif_image_handle_release(handle);
      }
      if (icc) image.icc = icc;
      yield image;
    }
  } catch (error) {
    if (error instanceof HeiclyError) throw error;
    // The WebAssembly module itself failed (for example, out of memory). It can't be trusted after that.
    crashed = true;
    library = undefined;
    throw new HeiclyError('DECODE_FAILED', 'The HEIC decoder crashed on this file.', { cause: error });
  } finally {
    if (!crashed) lib.heif_context_free(context);
  }
}

/** Decodes the main picture to RGBA pixels. */
export async function decode(input: HeicInput, options?: DecodeOptions): Promise<DecodedImage> {
  for await (const image of pictures(input, 'primary', options)) return image;
  throw new HeiclyError('DECODE_FAILED', 'The HEIC file contains no picture.');
}

/** Decodes every picture in the file to RGBA pixels, in file order. */
export async function decodeAll(input: HeicInput, options?: DecodeOptions): Promise<DecodedImage[]> {
  const images: DecodedImage[] = [];
  for await (const image of pictures(input, 'all', options)) images.push(image);
  return images;
}
