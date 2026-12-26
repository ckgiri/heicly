import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assertQuadrants, fixtureUrl, read } from './helpers.js';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const folder = mkdtempSync(join(tmpdir(), 'heicly-'));
after(() => rmSync(folder, { recursive: true, force: true }));
for (const name of ['quadrants', 'multi']) copyFileSync(fixtureUrl(name), join(folder, `${name}.heic`));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd: folder, encoding: 'utf8' });

test('converts, refuses to overwrite, and overwrites with --force', async () => {
  assert.equal(run('quadrants.heic').status, 0);
  const target = join(folder, 'quadrants.jpg');
  assertQuadrants(await read(readFileSync(target)));
  writeFileSync(target, 'mine');
  const refused = run('quadrants.heic');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /--force/);
  assert.equal(readFileSync(target, 'utf8'), 'mine');
  assert.equal(run('quadrants.heic', '--force').status, 0);
  assertQuadrants(await read(readFileSync(target)));
});

test('converts folders, all pictures, to another folder', () => {
  const result = run('.', '--all', '--to', 'png', '--out', 'out/png');
  assert.equal(result.status, 0, result.stderr);
  const names = readdirSync(join(folder, 'out/png')).sort();
  assert.deepEqual(names, ['multi-1.png', 'multi-2.png', 'multi-3.png', 'quadrants.png']);
});

test('goes on after a bad file and exits with 1', () => {
  writeFileSync(join(folder, 'bad.heic'), 'nope');
  const result = run('missing.heic', 'bad.heic', 'quadrants.heic', '-o', 'after');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /missing\.heic[^]*bad\.heic: The input is not a HEIC/);
  assert.ok(existsSync(join(folder, 'after/quadrants.jpg')));
});

test('help, version and bad options', () => {
  assert.match(run('--help').stdout, /Usage/);
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(run('--version').stdout.trim(), manifest.version);
  for (const args of [[], ['--nope'], ['a.heic', '--to', 'gif'], ['a.heic', '-q', '900'], ['a.heic', '--out=']]) {
    assert.equal(run(...args).status, 2, args.join(' '));
  }
});
