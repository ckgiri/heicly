// Runs the built package in Chromium, Firefox and WebKit, bundled by esbuild and served with a strict CSP.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import * as playwright from 'playwright-core';

const { outputFiles } = await build({
  stdin: {
    contents: `export * from 'heicly'; export { default as heic2any } from 'heicly/heic2any';`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  splitting: true,
  format: 'esm',
  platform: 'browser',
  outdir: '/',
  entryNames: 'app',
  write: false,
});
const files = new Map(outputFiles.map((file) => [`/${file.path.split(/[\\/]/).pop()}`, file.contents]));
for (const [name, contents] of files) console.log(`${name}: ${gzipSync(contents).length} bytes gzipped`);

const server = createServer(async (request, response) => {
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'");
  const script = files.get(request.url);
  if (script) return response.setHeader('Content-Type', 'text/javascript').end(script);
  if (request.url.endsWith('.heic')) {
    return response.end(await readFile(new URL(`../test/fixtures${request.url}`, import.meta.url)));
  }
  response.setHeader('Content-Type', 'text/html').end('<!doctype html><title>heicly</title>');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

/** Runs inside the page. */
async function check() {
  const { convert, convertAll, heic2any } = await import('/app.js');
  const get = async (name) => (await fetch(`/${name}.heic`)).blob();
  const pixels = async (blob) => {
    const bitmap = await createImageBitmap(blob);
    const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return { size: `${bitmap.width}x${bitmap.height}`, at: (x, y) => [...context.getImageData(x, y, 1, 1).data] };
  };
  const expect = (label, actual, expected) => {
    const same = Array.isArray(expected)
      ? expected.every((value, i) => Math.abs(value - actual[i]) <= 8)
      : actual === expected;
    if (!same) throw new Error(`${label}: got ${actual}, expected ${expected}`);
  };
  const quadrants = async (label, blob) => {
    const image = await pixels(blob);
    expect(label, image.size, '128x96');
    expect(label, image.at(20, 20), [220, 30, 30, 255]);
    expect(label, image.at(108, 20), [30, 180, 60, 255]);
    expect(label, image.at(20, 76), [40, 60, 210, 255]);
  };

  const plain = await get('quadrants');
  const file = await convert(new File([plain], 'photo.HEIC'));
  expect('name', file.name, 'photo.jpg');
  await quadrants('jpeg', file);
  await quadrants('png', await convert(plain, { to: 'png' }));
  await quadrants('rotated', await convert(await get('rotated'), { native: false }));
  await quadrants('heic2any', await heic2any({ blob: plain }));
  for (const [to, mark] of [
    ['jpeg', 'ICC_PROFILE'],
    ['png', 'iCCP'],
  ]) {
    const output = await convert(await get('icc'), { to, native: false });
    await quadrants(`${to} with profile`, output);
    const text = new TextDecoder('latin1').decode(await output.arrayBuffer());
    expect(`${to} profiles`, text.split(mark).length - 1, 1);
  }
  const alpha = await get('alpha');
  expect('white', (await pixels(await convert(alpha))).at(8, 30), [255, 255, 255, 255]);
  expect('clear', (await pixels(await convert(alpha, { to: 'png' }))).at(8, 30)[3], 0);
  expect('all', (await convertAll(await get('multi'))).length, 3);
  const webp = await convert(plain, { to: 'webp' }).then(
    (blob) => blob.type,
    (error) => error.code,
  );
  if (!['image/webp', 'UNSUPPORTED_FORMAT'].includes(webp)) throw new Error(`webp: ${webp}`);

  // Without OffscreenCanvas (older Safari), and with a browser that decodes HEIC itself.
  const { OffscreenCanvas: Offscreen, createImageBitmap: original } = window;
  delete window.OffscreenCanvas;
  await quadrants('element canvas', await convert(plain, { native: false }));
  window.OffscreenCanvas = Offscreen;
  const ready = await convert(plain, { to: 'png' });
  window.createImageBitmap = () => original.call(window, ready);
  const native = await convert(alpha);
  window.createImageBitmap = original;
  await quadrants('native', native);
  return `webp: ${webp}`;
}

try {
  const results = await Promise.allSettled(
    ['chromium', 'firefox', 'webkit'].map(async (name) => {
      const browser = await playwright[name].launch();
      try {
        const page = await browser.newPage();
        await page.goto(origin);
        return `${name} ${browser.version()}: ok, ${await page.evaluate(check)}`;
      } catch (error) {
        throw new Error(`${name}: ${error.message}`, { cause: error });
      } finally {
        await browser.close();
      }
    }),
  );
  for (const result of results) {
    if (result.status === 'fulfilled') console.log(result.value);
    else {
      console.error(result.reason.message);
      process.exitCode = 1;
    }
  }
} finally {
  server.close();
}
