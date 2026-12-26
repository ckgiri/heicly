import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';
import { convert, convertAll, decode, decodeAll, HeiclyError, isHeic } from 'heicly';
import { assertPixel, assertQuadrants, BLUE, fixture, GREEN, read, RED } from './helpers.js';

const fails = (code) => (error) => error instanceof HeiclyError && error.code === code;

test('converts to JPEG by default', async () => {
  const blob = await convert(await fixture('quadrants'));
  assert.equal(blob.type, 'image/jpeg');
  assertQuadrants(await read(blob));
});

test('converts to PNG without changing any decoded pixel', async () => {
  for (const name of ['quadrants', 'alpha']) {
    const input = await fixture(name);
    const blob = await convert(input, { to: 'png' });
    assert.equal(blob.type, 'image/png');
    const [png, source] = [await read(blob), await decode(input)];
    assert.ok(Buffer.from(source.data).equals(png.data), name);
  }
});

test('accepts every input type', async () => {
  const bytes = await fixture('quadrants');
  const padded = new Uint8Array(bytes.length + 20);
  padded.set(bytes, 7);
  const inputs = [
    new Blob([bytes]),
    new Uint8Array(bytes).buffer,
    padded.subarray(7, 7 + bytes.length),
    new DataView(padded.buffer, 7, bytes.length),
  ];
  for (const input of inputs) assertQuadrants(await read(await convert(input)));
  await assert.rejects(convert('photo.heic'), TypeError);
});

test('a File gives a renamed File', async () => {
  const bytes = await fixture('quadrants');
  const file = await convert(new File([bytes], 'IMG_1.0.HEIC', { lastModified: 1234 }));
  assert.ok(file instanceof File);
  assert.deepEqual([file.name, file.type, file.lastModified], ['IMG_1.0.jpg', 'image/jpeg', 1234]);
  assert.equal((await convert(new File([bytes], 'photo'), { to: 'png' })).name, 'photo.png');
});

test('applies the rotation stored in the file', async () => {
  assertQuadrants(await read(await convert(await fixture('rotated'))));
});

test('picks the primary picture, and convertAll keeps file order', async () => {
  const input = await fixture('multi');
  assertPixel(await read(await convert(input)), 30, 30, GREEN);
  const all = await Promise.all((await convertAll(input, { to: 'png' })).map(read));
  assert.deepEqual(
    all.map((image) => image.width),
    [64, 80, 96],
  );
  [RED, GREEN, BLUE].forEach((color, i) => assertPixel(all[i], 30, 30, color));
  assert.equal((await decodeAll(input)).length, 3);
});

test('keeps transparency in PNG and makes it white in JPEG', async () => {
  const input = await fixture('alpha');
  const png = await read(await convert(input, { to: 'png' }));
  assert.equal(png.data[(30 * 64 + 8) * 4 + 3], 0);
  assertPixel(png, 56, 30, RED);
  const jpeg = await read(await convert(input));
  assertPixel(jpeg, 8, 30, [255, 255, 255, 255]);
  assertPixel(jpeg, 56, 30, RED);
});

test('copies the ICC color profile to JPEG and PNG', async () => {
  const input = await fixture('icc');
  const { icc } = await decode(input);
  assert.equal(Buffer.from(icc.subarray(36, 40)).toString(), 'acsp');
  assert.ok(input.includes(Buffer.from(icc)));

  const jpeg = Buffer.from(await (await convert(input)).arrayBuffer());
  const name = jpeg.indexOf('ICC_PROFILE\0');
  assert.equal(jpeg.readUInt16BE(name - 2), icc.length + 16);
  assert.ok(jpeg.subarray(name + 14, name + 14 + icc.length).equals(icc));
  assertQuadrants(await read(jpeg));

  const png = Buffer.from(await (await convert(input, { to: 'png' })).arrayBuffer());
  const chunk = png.subarray(41, 41 + png.readUInt32BE(33));
  assert.equal(png.toString('latin1', 37, 41), 'iCCP');
  assert.ok(inflateSync(chunk.subarray(chunk.indexOf(0) + 2)).equals(Buffer.from(icc)));
  assertQuadrants(await read(png));

  assert.equal((await decode(await fixture('quadrants'))).icc, undefined);
  assert.ok(!Buffer.from(await (await convert(await fixture('quadrants'))).arrayBuffer()).includes('ICC_PROFILE'));
});

test('quality changes the JPEG size', async () => {
  const input = await fixture('quadrants');
  const [low, high] = [await convert(input, { quality: 0.1 }), await convert(input, { quality: 1 })];
  assert.ok(low.size < high.size);
  await assert.rejects(convert(input, { quality: 80 }), RangeError);
});

test('reports problems with a code', async () => {
  const input = await fixture('quadrants');
  await assert.rejects(convert(Buffer.from('not a photo at all')), fails('NOT_HEIC'));
  await assert.rejects(convert(new Uint8Array()), fails('NOT_HEIC'));
  await assert.rejects(convert(input.subarray(0, 300)), fails('DECODE_FAILED'));
  await assert.rejects(convert(input, { maxPixels: 1000 }), fails('TOO_LARGE'));
  await assert.rejects(convert(input, { to: 'webp' }), fails('UNSUPPORTED_FORMAT'));
  await assert.rejects(convert(input, { to: 'gif' }), fails('UNSUPPORTED_FORMAT'));
});

test('damaged files never break later conversions', async () => {
  const input = await fixture('quadrants');
  let rejected = 0;
  for (let at = 12; at < input.length; at += 5) {
    const damaged = Buffer.from(input);
    damaged.fill(0xff, at, at + 4);
    await convert(damaged).catch((error) => {
      assert.ok(error instanceof HeiclyError, `byte ${at}: ${error?.stack?.slice(0, 300)}`);
      rejected++;
    });
  }
  assert.ok(rejected > 10);
  assertQuadrants(await read(await convert(input)));
});

test('conversions can run at the same time', async () => {
  const input = await fixture('quadrants');
  const outputs = await Promise.all(Array.from({ length: 10 }, () => convert(input)));
  for (const output of outputs) assertQuadrants(await read(output));
});

test('isHeic looks at the content', async () => {
  const ftyp = (...brands) => {
    const text = brands[0] + '\0\0\0\0' + brands.slice(1).join('');
    return Buffer.concat([Buffer.from([0, 0, 0, 8 + text.length]), Buffer.from(`ftyp${text}`, 'latin1')]);
  };
  assert.equal(await isHeic(await fixture('quadrants')), true);
  assert.equal(await isHeic(new Blob([await fixture('quadrants')])), true);
  assert.equal(await isHeic(ftyp('mif1', 'mif1', 'heic')), true);
  assert.equal(await isHeic(ftyp('mif1', 'mif1')), true);
  assert.equal(await isHeic(ftyp('avif', 'mif1', 'miaf')), false);
  assert.equal(await isHeic(ftyp('isom', 'mp42')), false);
  assert.equal(await isHeic(Buffer.from([0xff, 0xd8, 0xff])), false);
});
