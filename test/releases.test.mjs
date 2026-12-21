import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defaultCopyDir, latestRelease, newerRelease, pickLatest, releases } from '../src/commands.mjs';

function makeTaggedRepo(tags) {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-releases-'));
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
      cwd: dir,
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, `${args.join(' ')}\n${r.stdout}${r.stderr}`);
  };
  git('init', '-q', '-b', 'main');
  for (const tag of tags) {
    fs.writeFileSync(path.join(dir, 'VERSION'), `${tag}\n`);
    git('add', 'VERSION');
    git('commit', '-q', '-m', tag);
    git('tag', tag);
  }
  return dir;
}

test('releases filters and sorts monorepo tags with the same prefix newest first', (t) => {
  const repo = makeTaggedRepo([
    'v3.3.0',
    'v3.3.1',
    'api/v0.21.0',
    'kustomize/v5.7.1',
    'kustomize/v5.8.2',
    'kustomize/v5.8.3',
    'kustomize/v5.9.0-rc.1',
  ]);
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));

  assert.deepEqual(
    releases(repo, 6, 'kustomize/v5.8.3'),
    ['kustomize/v5.8.3', 'kustomize/v5.8.2', 'kustomize/v5.7.1'],
  );
  assert.deepEqual(releases(repo, 6, 'api/v0.21.0'), ['api/v0.21.0']);
  assert.deepEqual(releases(repo, 6, 'v3.3.1'), ['v3.3.1', 'v3.3.0']);
  assert.deepEqual(releases(repo, 6), ['v3.3.1', 'v3.3.0']);
  assert.deepEqual(releases(repo, 6, 'main'), ['v3.3.1', 'v3.3.0']);
});

test('newerRelease compares only same-prefix tags against a monorepo ref', (t) => {
  const repo = makeTaggedRepo(['v3.3.1', 'api/v9.9.9', 'kustomize/v5.8.2', 'kustomize/v5.8.3']);
  const prev = process.env.MODJOLT_UPDATE_CHECK_ANY;
  process.env.MODJOLT_UPDATE_CHECK_ANY = '1';
  t.after(() => {
    if (prev === undefined) delete process.env.MODJOLT_UPDATE_CHECK_ANY;
    else process.env.MODJOLT_UPDATE_CHECK_ANY = prev;
    fs.rmSync(repo, { recursive: true, force: true });
  });

  assert.equal(newerRelease(repo, { base: { ref: 'kustomize/v5.8.2' }, upstream: { url: repo } }), 'kustomize/v5.8.3');
  assert.equal(newerRelease(repo, { base: { ref: 'kustomize/v5.8.3' }, upstream: { url: repo } }), null);
  assert.equal(newerRelease(repo, { base: { ref: 'v3.3.1' }, upstream: { url: repo } }), null);
  assert.equal(newerRelease(repo, { base: { ref: 'api/v9.9.9' }, upstream: { url: repo } }), null);
  assert.equal(newerRelease(repo, { base: { ref: 'main' }, upstream: { url: repo } }), null);
});

test('latestRelease stays on the same monorepo tag prefix', (t) => {
  const repo = makeTaggedRepo(['v3.3.1', 'api/v0.21.0', 'kustomize/v5.8.2', 'kustomize/v5.8.3']);
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));

  assert.equal(latestRelease(repo, 'origin', 'kustomize/v5.8.2').ref, 'kustomize/v5.8.3');
  assert.equal(latestRelease(repo, 'origin', 'kustomize/v5.8.3').ref, 'kustomize/v5.8.3');
  assert.equal(latestRelease(repo, 'origin', 'api/v0.21.0').ref, 'api/v0.21.0');
  assert.equal(latestRelease(repo, 'origin', 'v3.3.1').ref, 'v3.3.1');
  assert.equal(latestRelease(repo, 'origin').ref, 'v3.3.1');
});

test('the newest release: a version line that stopped long ago is not newer than this month\'s release, whatever its number', () => {
  const day = 24 * 3600 * 1000;
  const now = Date.UTC(2026, 11, 1);
  // Metabase: an enterprise line last tagged a year ago, the open-source line tagged this month
  const metabase = { 'v1.52.2.5': now - 400 * day, 'v0.66.1': now, 'v0.66.0': now - 20 * day };
  assert.equal(pickLatest(Object.keys(metabase), (t) => metabase[t]), 'v0.66.1');
  // a patch to the older line a few weeks after a new major: the higher number is still the newest
  const usual = { 'v3.0.0': now - 30 * day, 'v2.9.4': now };
  assert.equal(pickLatest(Object.keys(usual), (t) => usual[t]), 'v3.0.0');
  assert.equal(pickLatest([], () => 0), null);
});

test('get under Claude Code: the copy goes where Claude Code may work, unless the folder is a repository or the home was chosen', () => {
  const keep = { cwd: process.cwd(), CLAUDECODE: process.env.CLAUDECODE, MODJOLT_HOME: process.env.MODJOLT_HOME, APEX_HOME: process.env.APEX_HOME };
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mj-copydir-')));
  const home = path.join(d, 'home');
  const work = path.join(d, 'work');
  const repo = path.join(d, 'repo');
  fs.mkdirSync(work); fs.mkdirSync(repo);
  spawnSync('git', ['init', '-q'], { cwd: repo });
  try {
    delete process.env.APEX_HOME;
    process.env.MODJOLT_HOME = home;
    delete process.env.CLAUDECODE;
    process.chdir(work);
    assert.deepEqual(defaultCopyDir('cli'), { dir: path.join(home, 'cli') }, 'not under Claude Code: as before');
    process.env.CLAUDECODE = '1';
    const chosen = defaultCopyDir('cli');
    assert.equal(chosen.dir, path.join(home, 'cli'), 'a home the person chose stands');
    assert.match(chosen.note, /\/add-dir /);
    delete process.env.MODJOLT_HOME;
    assert.equal(defaultCopyDir('cli').dir, path.join(work, 'cli'), 'into the folder Claude Code works in');
    process.chdir(repo);
    const inRepo = defaultCopyDir('cli');
    assert.notEqual(inRepo.dir, path.join(repo, 'cli'), 'nothing is added to a person\'s own repository');
    assert.match(inRepo.note, /\/add-dir /);
  } finally {
    process.chdir(keep.cwd);
    for (const k of ['CLAUDECODE', 'MODJOLT_HOME', 'APEX_HOME']) { if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; }
    fs.rmSync(d, { recursive: true, force: true });
  }
});
