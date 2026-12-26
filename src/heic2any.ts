import { convert, convertAll } from './convert.js';
import { HeiclyError, type OutputFormat } from './types.js';

export interface Heic2anyOptions {
  blob: Blob;
  /** Default: `'image/png'`, as in heic2any. GIF is not supported. */
  toType?: string;
  /** JPEG and WebP quality from 0 to 1. Default: 0.92. */
  quality?: number;
  /** Convert every picture in the file and return an array. */
  multiple?: true;
}

/** Takes the same options as the `heic2any` package. */
export default async function heic2any(options: Heic2anyOptions): Promise<Blob | Blob[]> {
  const { blob, toType = 'image/png', quality, multiple } = options;
  if (!/^image\/(jpe?g|png|webp)$/.test(toType)) {
    throw new HeiclyError(
      'UNSUPPORTED_FORMAT',
      `heicly cannot write ${toType}. Use image/jpeg, image/png or image/webp.`,
    );
  }
  const settings = { to: toType.slice('image/'.length) as OutputFormat, quality };
  return multiple ? convertAll(blob, settings) : convert(blob, settings);
}
