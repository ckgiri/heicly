import { convert, convertAll } from './convert.js';
import { toBytes } from './input.js';
import type { HeicInput } from './types.js';

export interface HeicConvertOptions {
  buffer: HeicInput;
  format: 'JPEG' | 'PNG';
  /** JPEG quality from 0 to 1. Default: 0.92. */
  quality?: number;
}

export interface HeicConvertImage {
  convert(): Promise<Uint8Array>;
}

const settings = ({ format, quality }: HeicConvertOptions) => ({
  to: format === 'PNG' ? ('png' as const) : ('jpeg' as const),
  quality,
});

/** Takes the same options as the `heic-convert` package. */
async function heicConvert(options: HeicConvertOptions): Promise<Uint8Array> {
  return toBytes(await convert(options.buffer, settings(options)));
}

/** Converts every picture up front; each `convert()` returns its result. */
heicConvert.all = async (options: HeicConvertOptions): Promise<HeicConvertImage[]> =>
  (await convertAll(options.buffer, settings(options))).map((blob) => ({ convert: () => toBytes(blob) }));

export default heicConvert;
