/** A HEIC file: a `File` or `Blob`, an `ArrayBuffer`, or bytes such as a `Uint8Array` or Node.js `Buffer`. */
export type HeicInput = Blob | ArrayBuffer | ArrayBufferView;

/** The output format. `'jpg'` is the same as `'jpeg'`. `'webp'` works only in browsers that can encode it. */
export type OutputFormat = 'jpeg' | 'jpg' | 'png' | 'webp';

export interface DecodeOptions {
  /** Reject pictures with more pixels than this, before decoding them. Default: 268435456 (2^28). */
  maxPixels?: number;
}

export interface ConvertOptions extends DecodeOptions {
  /** Default: `'jpeg'`. */
  to?: OutputFormat;
  /** JPEG and WebP quality from 0 to 1. Default: 0.92. PNG is lossless and ignores it. */
  quality?: number;
  /**
   * Let the browser decode the file when it can (Safari), which avoids loading the 2 MB decoder.
   * Default: true. Only `convert` uses it.
   */
  native?: boolean;
}

export interface DecodedImage {
  width: number;
  height: number;
  /** RGBA, 4 bytes per pixel, rows from top to bottom. Works as the first argument of `new ImageData()`. */
  data: Uint8ClampedArray<ArrayBuffer>;
  /** The ICC color profile of the pixels, when the file has one. Without it, they are sRGB. */
  icc?: Uint8Array;
}

export type HeiclyErrorCode =
  /** The input is not a HEIC or HEIF file. */
  | 'NOT_HEIC'
  /** The file is damaged, or uses a feature the decoder does not support. */
  | 'DECODE_FAILED'
  /** The picture has more pixels than `maxPixels`, or more than this browser's canvas can hold. */
  | 'TOO_LARGE'
  /** This environment cannot write the requested format. */
  | 'UNSUPPORTED_FORMAT'
  /** Writing the output image failed. */
  | 'ENCODE_FAILED';

export class HeiclyError extends Error {
  override readonly name = 'HeiclyError';
  readonly code: HeiclyErrorCode;

  constructor(code: HeiclyErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.code = code;
  }
}

export type MimeType = 'image/jpeg' | 'image/png' | 'image/webp';
