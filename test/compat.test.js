import assert from 'node:assert/strict';
import { test } from 'node:test';
import heic2any from 'heicly/heic2any';
import heicConvert from 'heicly/heic-convert';
import { assertQuadrants, fixture, read } from './helpers.js';

test('heic2any replacement', async () => {
  const blob = new Blob([await fixture('quadrants')]);
  const png = await heic2any({ blob });
  assert.equal(png.type, 'image/png');
  assertQuadrants(await read(png));
  assert.equal((await heic2any({ blob, toType: 'image/jpeg', quality: 0.5 })).type, 'image/jpeg');
  const all = await heic2any({ blob: new Blob([await fixture('multi')]), multiple: true });
  assert.equal(all.length, 3);
  await assert.rejects(heic2any({ blob, toType: 'image/gif' }), { code: 'UNSUPPORTED_FORMAT' });
});

test('heic-convert replacement', async () => {
  const jpeg = await heicConvert({ buffer: await fixture('quadrants'), format: 'JPEG', quality: 1 });
  assert.deepEqual([...jpeg.subarray(0, 2)], [0xff, 0xd8]);
  assertQuadrants(await read(jpeg));
  const images = await heicConvert.all({ buffer: await fixture('multi'), format: 'PNG' });
  assert.equal(images.length, 3);
  assert.equal((await read(await images[2].convert())).width, 96);
});
