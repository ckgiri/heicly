#!/usr/bin/env node
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { convert, convertAll } from './convert.js';

const HELP = `Usage: heicly <files or folders...> [options]

Converts HEIC and HEIF photos. Each result is written next to its original.
A folder means every .heic, .heif and .hif file directly inside it.

Options:
  -t, --to <format>    jpeg or png (default: jpeg)
  -q, --quality <n>    JPEG quality, 1 to 100 (default: 92)
  -o, --out <folder>   write results to this folder
  -a, --all            convert every picture in each file (photo-1.jpg, photo-2.jpg, ...)
  -f, --force          overwrite files that exist
  -v, --version        print the version
  -h, --help           print this help
`;

async function findFiles(paths: string[]): Promise<string[]> {
  const files: string[] = [];
  for (const path of paths) {
    if ((await stat(path).catch(() => undefined))?.isDirectory()) {
      const names = (await readdir(path)).filter((name) => /\.(heic|heif|hif)$/i.test(name)).sort();
      files.push(...names.map((name) => join(path, name)));
    } else {
      files.push(path);
    }
  }
  return files;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      to: { type: 'string', short: 't', default: 'jpeg' },
      quality: { type: 'string', short: 'q', default: '92' },
      out: { type: 'string', short: 'o' },
      all: { type: 'boolean', short: 'a', default: false },
      force: { type: 'boolean', short: 'f', default: false },
      version: { type: 'boolean', short: 'v', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.version) {
    const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    console.log(manifest.version);
    return 0;
  }
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (positionals.length === 0) {
    console.error(HELP);
    return 2;
  }
  if (!['jpeg', 'jpg', 'png'].includes(values.to)) throw new Error(`--to must be jpeg or png, not "${values.to}".`);
  const quality = Number(values.quality) / 100;
  if (!(quality >= 0.01 && quality <= 1)) throw new Error('--quality must be a number from 1 to 100.');

  // An unset shell variable gives an empty value, which would write to the current folder.
  if (values.out?.trim() === '') throw new Error('--out needs a folder.');

  const to = values.to === 'png' ? 'png' : 'jpeg';
  const extension = to === 'png' ? 'png' : 'jpg';
  const files = await findFiles(positionals);
  if (files.length === 0) {
    console.error('No HEIC files found.');
    return 1;
  }
  if (values.out) await mkdir(values.out, { recursive: true });

  let failures = 0;
  for (const file of files) {
    try {
      const input = await readFile(file);
      const blobs = values.all ? await convertAll(input, { to, quality }) : [await convert(input, { to, quality })];
      const stem = join(values.out ?? dirname(file), basename(file, extname(file)));
      for (const [index, blob] of blobs.entries()) {
        const target = `${stem}${blobs.length > 1 ? `-${index + 1}` : ''}.${extension}`;
        await writeFile(target, new Uint8Array(await blob.arrayBuffer()), { flag: values.force ? 'w' : 'wx' });
        console.log(`${file} -> ${target}`);
      }
    } catch (error) {
      failures++;
      const { code, message, path } = error as NodeJS.ErrnoException;
      console.error(`${file}: ${code === 'EEXIST' ? `${path} exists. Use --force to overwrite it.` : message}`);
    }
  }
  return failures ? 1 : 0;
}

main().then(
  (code) => (process.exitCode = code),
  (error: unknown) => {
    console.error(`heicly: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  },
);
