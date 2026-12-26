# heicly

Convert HEIC and HEIF photos to JPEG, PNG or WebP, with one API for the browser and Node.js.

[![npm version](https://img.shields.io/npm/v/heicly?color=cb3837&logo=npm)](https://www.npmjs.com/package/heicly)
[![CI](https://github.com/ckgiri/heicly/actions/workflows/ci.yml/badge.svg)](https://github.com/ckgiri/heicly/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

iPhones save photos as HEIC, and Chrome and Firefox cannot show them. heicly converts them on the device or on your server. It makes no uploads.

```sh
npm install heicly
```

## Browser

```js
import { convert, isHeic } from 'heicly';

input.addEventListener('change', async () => {
  let file = input.files[0];
  if (await isHeic(file)) file = await convert(file); // photo.heic becomes photo.jpg
  preview.src = URL.createObjectURL(file);
});
```

The first conversion loads the decoder, which is about 720 kB gzipped. Importing heicly itself adds about 3 kB. Browsers with their own HEIC decoder, such as Safari, use that one and skip the download.

## Node.js

```js
import { readFile, writeFile } from 'node:fs/promises';
import { convert } from 'heicly';

const jpeg = await convert(await readFile('photo.heic'), { quality: 0.8 });
await writeFile('photo.jpg', jpeg.stream());
```

heicly needs Node.js 20 or newer. It has no native add-ons, so there is nothing to compile.

## Command line

```sh
npx heicly photo.heic                      # writes photo.jpg next to it
npx heicly ./photos --out ./jpegs -q 80    # every HEIC file in a folder
npx heicly photo.heic --to png --all       # every picture in the file
```

Existing files are kept unless you pass `--force`. Run `npx heicly --help` for all options.

## API

### `convert(input, options?)`

Converts the main picture. `input` is a `File`, `Blob`, `ArrayBuffer`, typed array or Node.js `Buffer`. A `File` gives a renamed `File`. Anything else gives a `Blob`.

| Option      | Default     | Meaning                                                                      |
| ----------- | ----------- | ---------------------------------------------------------------------------- |
| `to`        | `'jpeg'`    | `'jpeg'`, `'png'` or `'webp'`. WebP works only in browsers that can write it |
| `quality`   | `0.92`      | JPEG and WebP quality, from 0 to 1                                           |
| `maxPixels` | `268435456` | Rejects larger pictures                                                      |
| `native`    | `true`      | Lets the browser decode the file when it can                                 |

### `convertAll(input, options?)`

Converts every picture in the file and returns an array of `Blob`s in file order.

### `decode(input, options?)` and `decodeAll(input, options?)`

Return `{ width, height, data, icc }` with RGBA pixels and the ICC color profile, if the photo has one, for use with a canvas or another image library.

### `isHeic(input)`

Checks the first bytes of the file. Use it in place of `file.type`, which some browsers leave empty for HEIC files.

### Errors

Conversions reject with a `HeiclyError` that has a `code`:

| Code                 | Meaning                                                            |
| -------------------- | ------------------------------------------------------------------ |
| `NOT_HEIC`           | The input is another kind of file. Some `.heic` files are JPEGs    |
| `DECODE_FAILED`      | The file is damaged or uses an unsupported feature                 |
| `TOO_LARGE`          | The picture is over `maxPixels` or over the browser's canvas limit |
| `UNSUPPORTED_FORMAT` | The output format is unknown, or this environment cannot write it  |
| `ENCODE_FAILED`      | The browser could not write the output image                       |

## Moving from heic2any or heic-convert

Change the import. The options stay the same.

```diff
- import heic2any from 'heic2any';
+ import heic2any from 'heicly/heic2any';

- import convert from 'heic-convert';
+ import convert from 'heicly/heic-convert';
```

Three things differ:

- `heicly/heic2any` cannot write GIF.
- `heicly/heic-convert` returns a `Uint8Array` where `heic-convert` returns a `Buffer`.
- Errors are `HeiclyError` objects with the codes above.

## Good to know

- **Metadata is removed.** The output has no EXIF data, so it has no GPS position and no capture date. Rotation is applied to the pixels.
- **Colors stay the same.** JPEG and PNG files get the photo's ICC color profile. WebP files do not, so Display P3 photos look less vivid in WebP.
- **Transparency** becomes white in JPEG and is kept in PNG.
- **Speed.** A 12-megapixel photo takes a few seconds in Node.js. Decoding blocks the thread, so call heicly from a Web Worker or a worker thread to keep a page or server responsive.
- **Content Security Policy.** The decoder needs `script-src 'wasm-unsafe-eval'`. It does not need `unsafe-eval`.
- **AVIF** files are not supported. Current browsers show them directly.

## License

heicly is [MIT](LICENSE) licensed. It decodes with [libheif](https://github.com/strukturag/libheif) through [libheif-js](https://github.com/catdad-experiments/libheif-js), a separate dependency under LGPL-3.0. HEIC uses the HEVC codec, which is covered by patents in some countries.
