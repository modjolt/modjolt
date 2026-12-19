import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { releases } from '../src/commands.mjs';
import { guessCommands, installIfChanged, nodeAdvice, nodeMismatch, nodeSatisfies, splitInstall } from '../src/project.mjs';
import { git } from '../src/util.mjs';

function taggedRepo(t, tags) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-releases-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  git(root, ['init', '-q']);
  git(root, ['commit', '-q', '--allow-empty', '-m', 'initial']);
  for (const tag of tags) git(root, ['tag', tag]);
  return root;
}

test('releases sorts date-and-commit tags newest first alongside numeric tags', (t) => {
  const root = taggedRepo(t, ['v2.19.0', 'v2024.5.13-a0bc346', 'v2024.10.22-7ca5933']);
  assert.deepEqual(releases(root), ['v2024.10.22-7ca5933', 'v2024.5.13-a0bc346', 'v2.19.0']);
  assert.deepEqual(releases(root, 1), ['v2024.10.22-7ca5933']);
  assert.deepEqual(releases(root, 0), []);
});

test('releases compares the day without the commit suffix and accepts dates without v', (t) => {
  const root = taggedRepo(t, ['v2024.10.9-fffffff', '2024.10.22-0000000', 'v2024.10.21-abcdef1234', 'v2024.09.30-a0bc346']);
  assert.deepEqual(releases(root), ['2024.10.22-0000000', 'v2024.10.21-abcdef1234', 'v2024.10.9-fffffff', 'v2024.09.30-a0bc346']);
});

test('releases excludes prereleases and tags without a year or a short hexadecimal commit', (t) => {
  const root = taggedRepo(t, [
    'v2.19.0', 'v3.0.0-rc.1', 'v3.0.0-beta', 'v3.0.0-1', 'v3.0.0-abcdef1',
    'v2024.10.22-beta', 'v2024.10.22-1', 'v2024.10.22-123abc', 'v2024.10.22-7ca593z',
    'v2024.10-7ca5933', 'v2024.10.22.1-7ca5933', 'v2024.10.22-7ca5933-rc.1',
  ]);
  assert.deepEqual(releases(root), ['v2.19.0']);
});

test('releases excludes date-and-commit tags with out-of-range months or days', (t) => {
  const root = taggedRepo(t, [
    'v2024.00.22-7ca5933', 'v2024.13.22-7ca5933',
    'v2024.10.00-7ca5933', 'v2024.10.32-7ca5933',
  ]);
  assert.deepEqual(releases(root), []);
});

test('releases preserves numeric ordering when a project drops the v prefix', (t) => {
  const root = taggedRepo(t, ['v1.9', 'v2.19.0', '3.0.0', '3.0.0.1', '3.10.0', '3.2.0', 'v0.9']);
  assert.deepEqual(releases(root), ['3.10.0', '3.2.0', '3.0.0.1', '3.0.0', 'v2.19.0', 'v1.9']);
  assert.deepEqual(releases(root, 10), ['3.10.0', '3.2.0', '3.0.0.1', '3.0.0', 'v2.19.0', 'v1.9', 'v0.9']);
});

function fakeProgram(dir, name) {
  const file = path.join(dir, `${name}${process.platform === 'win32' ? '.cmd' : ''}`);
  fs.writeFileSync(file, process.platform === 'win32' ? '@echo off\r\n' : '#!/bin/sh\n', { mode: 0o755 });
  return file;
}

test('a yarn project whose start script needs yarn starts through corepack when yarn is not installed', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-start-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ scripts: { start: 'yarn --cwd ./app start' } }));
  fs.writeFileSync(path.join(d, 'yarn.lock'), '');
  const old = process.env.PATH;
  process.env.PATH = d;                       // no yarn here
  try { assert.equal(guessCommands(d).run, `cd ${d} && corepack yarn start`); } finally { process.env.PATH = old; }
  fs.rmSync(path.join(d, 'yarn.lock'));
  assert.equal(guessCommands(d).run, `cd ${d} && npm start`);
});

test('F-E010: packageManager names pnpm, pnpm is not installed and Corepack is: the guessed install goes through Corepack', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-start-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const bin = path.join(d, 'bin');
  fs.mkdirSync(bin);
  const corepack = fakeProgram(bin, 'corepack');
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ packageManager: 'pnpm@11.9.0' }));
  fs.writeFileSync(path.join(d, 'pnpm-lock.yaml'), '');
  const old = process.env.PATH;
  try {
    process.env.PATH = [bin, path.join(d, 'missing')].join(path.delimiter);
    assert.equal(guessCommands(d).install, 'corepack pnpm install --frozen-lockfile');
    // the command the isolated install already splits into its two steps
    assert.deepEqual(splitInstall(d, guessCommands(d).install), { fetch: 'corepack pnpm install --frozen-lockfile --ignore-scripts', scripts: 'corepack pnpm rebuild', pm: 'pnpm' });
    const pnpm = fakeProgram(bin, 'pnpm');
    assert.equal(guessCommands(d).install, 'pnpm install --frozen-lockfile', 'pnpm installed: used directly');
    fs.rmSync(pnpm);
    fs.rmSync(corepack);
    assert.equal(guessCommands(d).install, 'pnpm install --frozen-lockfile', 'no Corepack either: as before');
    // Yarn named and not installed: Corepack, as before
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ packageManager: 'yarn@1.22.22' }));
    fs.rmSync(path.join(d, 'pnpm-lock.yaml'));
    fs.writeFileSync(path.join(d, 'yarn.lock'), '');
    assert.equal(guessCommands(d).install, 'corepack yarn install --frozen-lockfile');
  } finally { process.env.PATH = old; }
});

test('Yarn detection searches later PATH entries, ignores directories, and handles paths with spaces', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-start-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const bin = path.join(d, 'tools with spaces');
  fs.mkdirSync(bin);
  fs.mkdirSync(path.join(d, process.platform === 'win32' ? 'yarn.cmd' : 'yarn'));
  const yarn = fakeProgram(bin, 'yarn');
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ scripts: { start: 'yarn app' } }));
  fs.writeFileSync(path.join(d, 'yarn.lock'), '');
  const old = process.env.PATH;
  try {
    process.env.PATH = [path.join(d, 'missing'), d, bin].join(path.delimiter);
    assert.equal(guessCommands(d).install, 'yarn install --frozen-lockfile');
    assert.equal(guessCommands(d).run, `cd ${d} && npm start`);
    fs.writeFileSync(path.join(d, '.yarnrc.yml'), 'nodeLinker: node-modules\n');
    assert.equal(guessCommands(d).install, 'yarn install --immutable');
    fs.rmSync(yarn);
    assert.equal(guessCommands(d).install, 'corepack yarn install --immutable');
    assert.equal(guessCommands(d).run, `cd ${d} && corepack yarn start`);
  } finally { process.env.PATH = old; }
});

test('Unix PATH lookup requires an executable file', { skip: process.platform === 'win32' }, (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-start-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ packageManager: 'pnpm@11.9.0' }));
  fs.writeFileSync(path.join(d, 'pnpm-lock.yaml'), '');
  fakeProgram(d, 'corepack');
  const pnpm = fakeProgram(d, 'pnpm');
  fs.chmodSync(pnpm, 0o644);
  const old = process.env.PATH;
  try {
    process.env.PATH = d;
    assert.equal(guessCommands(d).install, 'corepack pnpm install --frozen-lockfile');
    fs.chmodSync(pnpm, 0o755);
    assert.equal(guessCommands(d).install, 'pnpm install --frozen-lockfile');
  } finally { process.env.PATH = old; }
});

test('Windows PATH lookup uses PATHEXT and its default when unset', { skip: process.platform !== 'win32' }, (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-start-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ packageManager: 'pnpm@11.9.0' }));
  fs.writeFileSync(path.join(d, 'pnpm-lock.yaml'), '');
  fs.writeFileSync(path.join(d, 'corepack.exe'), '');
  fs.writeFileSync(path.join(d, 'pnpm'), '#!/bin/sh\n');
  fakeProgram(d, 'pnpm');
  const oldPath = process.env.PATH;
  const oldExt = process.env.PATHEXT;
  try {
    process.env.PATH = d;
    process.env.PATHEXT = '.BAT;.EXE';
    assert.equal(guessCommands(d).install, 'corepack pnpm install --frozen-lockfile', 'Unix shims and extensions outside PATHEXT are not Windows commands');
    fs.writeFileSync(path.join(d, 'pnpm.bat'), '@echo off\r\n');
    assert.equal(guessCommands(d).install, 'pnpm install --frozen-lockfile');
    fs.rmSync(path.join(d, 'pnpm.bat'));
    delete process.env.PATHEXT;
    process.env.PATH = `"${d}"`;
    assert.equal(guessCommands(d).install, 'pnpm install --frozen-lockfile');
  } finally {
    process.env.PATH = oldPath;
    if (oldExt === undefined) delete process.env.PATHEXT;
    else process.env.PATHEXT = oldExt;
  }
});

test('F-E003 (E64): a Node outside the app\'s engines.node or devEngines.runtime range (devEngines, or engines.node under engine-strict) stops the install before it runs, naming both; unclear ranges never block', async () => {
  const yes = [['^22.23.5||^24.22.3||^26.13.1', '24.22.3'], ['>=20', '22.1.0'], ['>= 18 <23', '22.9.0'], ['20.x', '20.5.1'], ['^0.2.3', '0.2.9'], ['*', '1.2.3'], ['^20.19.0 || >=22.12.0', '22.22.1'], ['22', '22.1.1']];
  const no = [['^22.23.5||^24.22.3||^26.13.1', '22.22.1'], ['>=24', '22.1.0'], ['>=18 <22', '22.9.0'], ['^0.2.3', '0.3.0'], ['20.x', '21.0.0'], ['~22.3', '22.4.0'], ['>18', '18.5.0']];
  for (const [r, v] of yes) assert.equal(nodeSatisfies(r, v), true, `${r} ${v}`);
  for (const [r, v] of no) assert.equal(nodeSatisfies(r, v), false, `${r} ${v}`);
  for (const r of ['18 - 20', 'latest', 'lts/*', '>=22.0.0-rc.1', '']) assert.equal(nodeSatisfies(r, '22.0.0'), null, r);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-engines-'));
  const pkg = (p) => fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(p));
  pkg({ devEngines: { runtime: { name: 'node', version: '^22.23.5 || ^24.22.3', onFail: 'error' } } });
  assert.equal(nodeMismatch(d, '22.22.1'), 'this app\'s package.json (devEngines.runtime) asks for Node ^22.23.5 || ^24.22.3; this machine runs Node 22.22.1');
  assert.equal(nodeMismatch(d, '24.22.3'), '');
  pkg({ devEngines: { runtime: [{ name: 'bun', version: '>=9' }, { name: 'node', version: '>=99', onFail: 'warn' }] } });
  assert.equal(nodeMismatch(d, '22.22.1'), '', 'an entry that only warns, or for another runtime, does not stop it');
  pkg({ engines: { node: '18 - 20' } });
  assert.equal(nodeMismatch(d, '22.22.1'), '', 'a range this check does not read never blocks');
  // the install itself: refused before anything runs
  pkg({ devEngines: { runtime: { name: 'node', version: '>=999' } } });
  fs.mkdirSync(path.join(d, '.apex', 'logs'), { recursive: true });
  const cfg = { order: [], commands: { install: `npm install && touch ${path.join(d, 'RAN')}` } };
  await assert.rejects(installIfChanged(d, cfg, '', { force: true }), (e) => /asks for Node >=999; this machine runs Node \d+\.\d+\.\d+\. Nothing ran\./.test(e.message) && /nvm install/.test(e.next) && e.exitCode === 2);
  assert.ok(!fs.existsSync(path.join(d, 'RAN')));
  fs.rmSync(d, { recursive: true, force: true });
});

test('nodeAdvice names the version file without blocking an install', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-version-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  assert.equal(nodeAdvice(d, '22.1.0'), '');
  fs.writeFileSync(path.join(d, '.node-version'), 'v18.20.0\r\n');
  assert.match(nodeAdvice(d, '18.20.1'), /\.node-version.*v18\.20\.0.*18\.20\.1/);
  assert.equal(nodeAdvice(d, '18.20.0'), '');
  fs.writeFileSync(path.join(d, '.nvmrc'), ' 18\n');
  assert.match(nodeAdvice(d, '22.1.0'), /\.nvmrc.*18.*22\.1\.0/);
  assert.equal(nodeAdvice(d, '18.20.1'), '', '.nvmrc wins over .node-version');
  assert.equal(nodeMismatch(d, '22.1.0'), '');
  fs.writeFileSync(path.join(d, '.nvmrc'), 'lts/*\n');
  assert.equal(nodeAdvice(d, '22.1.0'), '', 'an alias must not trigger advice from the lower-priority file');
});

test('nodeAdvice skips aliases, ranges and empty version files', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-version-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  for (const pin of ['lts/*', 'lts/hydrogen', 'node', '18.x', '>=24', '18\n20', '  \n']) {
    fs.writeFileSync(path.join(d, '.nvmrc'), pin);
    assert.equal(nodeAdvice(d, '22.1.0'), '', pin);
  }
});

test('nodeAdvice prefers package.json requirements to version files', (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-version-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  const pkg = (p) => fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify(p));
  fs.writeFileSync(path.join(d, '.nvmrc'), '18');
  pkg({ name: 'sample' });
  assert.match(nodeAdvice(d, '22.1.0'), /\.nvmrc/);
  pkg({ engines: { node: '>=22' } });
  assert.equal(nodeAdvice(d, '22.1.0'), '');
  assert.match(nodeAdvice(d, '18.0.0'), /engines\.node.*>=22/);
  pkg({ devEngines: { runtime: { name: 'node', version: '22' } } });
  assert.equal(nodeAdvice(d, '22.1.0'), '');
  pkg({ devEngines: { runtime: [{ name: 'bun' }, { name: 'node', version: '22' }] } });
  assert.equal(nodeAdvice(d, '22.1.0'), '');
});

test('engines.node alone only warns (as npm); with engine-strict it stops the install', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-eng-'));
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'x', engines: { node: '>=24.0.0' } }));
  assert.equal(nodeMismatch(d, '22.22.1'), '', 'npm only warns about engines.node');
  assert.match(nodeAdvice(d, '22.22.1'), /engines\.node\) asks for Node >=24\.0\.0.*Installing anyway/);
  assert.equal(nodeAdvice(d, '24.1.0'), '');
  fs.writeFileSync(path.join(d, '.npmrc'), 'engine-strict=true\n');
  assert.match(nodeMismatch(d, '22.22.1'), /engines\.node\) asks for Node >=24\.0\.0/);
  assert.equal(nodeAdvice(d, '22.22.1'), '', 'blocking, so no separate warning');
});
