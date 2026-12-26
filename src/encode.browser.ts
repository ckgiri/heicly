import { checkPixels } from './decode.js';
import { HeiclyError, type DecodedImage, type MimeType } from './types.js';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function createCanvas(width: number, height: number): { context: Context; toBlob: ToBlob; release: () => void } {
  let canvas: HTMLCanvasElement | OffscreenCanvas;
  let toBlob: ToBlob;
  if (typeof OffscreenCanvas !== 'undefined') {
    const offscreen = (canvas = new OffscreenCanvas(width, height));
    toBlob = (type, quality) => offscreen.convertToBlob({ type, quality });
  } else if (typeof document !== 'undefined') {
    const element = (canvas = Object.assign(document.createElement('canvas'), { width, height }));
    toBlob = (type, quality) => new Promise((resolve) => element.toBlob(resolve, type, quality));
  } else {
    throw new HeiclyError('UNSUPPORTED_FORMAT', 'This environment has no canvas to write images with.');
  }
  const context = canvas.getContext('2d') as Context | null;
  // A canvas over the browser's size limit ignores drawing and would give a blank picture, so test one pixel.
  context?.fillRect(width - 1, height - 1, 1, 1);
  if (!context || context.getImageData(width - 1, height - 1, 1, 1).data[3] !== 255) {
    throw new HeiclyError(
      'TOO_LARGE',
      `The picture is ${width} x ${height}, more than this browser's canvas can hold.`,
    );
  }
  context.clearRect(0, 0, width, height);
  // Safari keeps canvas memory until the canvas is resized or collected.
  return { context, toBlob, release: () => void (canvas.width = canvas.height = 0) };
}

type ToBlob = (type: MimeType, quality: number) => Promise<Blob | null>;

async function write(
  width: number,
  height: number,
  type: MimeType,
  quality: number,
  draw: (context: Context) => void,
): Promise<Blob> {
  const { context, toBlob, release } = createCanvas(width, height);
  try {
    draw(context);
    const blob = await toBlob(type, quality);
    if (!blob) throw new HeiclyError('ENCODE_FAILED', 'The browser could not write the image.');
    // Browsers write a PNG when they don't know the requested type.
    if (blob.type !== type) throw new HeiclyError('UNSUPPORTED_FORMAT', `This browser cannot write ${type}.`);
    return blob;
  } finally {
    release();
  }
}

export function encode({ width, height, data }: DecodedImage, type: MimeType, quality: number): Promise<Blob> {
  return write(width, height, type, quality, (context) =>
    context.putImageData(new ImageData(data, width, height), 0, 0),
  );
}

/** Converts with the browser's own HEIC decoder. Gives undefined when the browser has none. */
export async function convertNatively(
  blob: Blob,
  type: MimeType,
  quality: number,
  maxPixels?: number,
): Promise<Blob | undefined> {
  if (typeof createImageBitmap === 'undefined') return undefined;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return undefined;
  }
  try {
    const { width, height } = bitmap;
    checkPixels(width, height, maxPixels);
    return await write(width, height, type, quality, (context) => {
      if (type === 'image/jpeg') {
        context.fillStyle = '#fff';
        context.fillRect(0, 0, width, height);
      }
      context.drawImage(bitmap, 0, 0);
    });
  } finally {
    bitmap.close();
  }
}
