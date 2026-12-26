import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

export const RED = [220, 30, 30, 255];
export const GREEN = [30, 180, 60, 255];
export const BLUE = [40, 60, 210, 255];
export const WHITE = [245, 245, 245, 255];

export const fixtureUrl = (name) => new URL(`fixtures/${name}.heic`, import.meta.url);
export const fixture = (name) => readFile(fixtureUrl(name));

export async function read(output) {
  const bytes = Buffer.from(output instanceof Blob ? await output.arrayBuffer() : output);
  return bytes[0] === 0x89 ? PNG.sync.read(bytes) : jpeg.decode(bytes);
}

export function assertPixel(image, x, y, expected, tolerance = 6) {
  const at = (y * image.width + x) * 4;
  const actual = [...image.data.subarray(at, at + 4)];
  const close = actual.every((value, i) => Math.abs(value - expected[i]) <= tolerance);
  assert.ok(close, `pixel ${x},${y} is ${actual}, expected about ${expected}`);
}

export function assertQuadrants(image) {
  assert.deepEqual([image.width, image.height], [128, 96]);
  assertPixel(image, 20, 20, RED);
  assertPixel(image, 108, 20, GREEN);
  assertPixel(image, 20, 76, BLUE);
  assertPixel(image, 108, 76, WHITE);
}
