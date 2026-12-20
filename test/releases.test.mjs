import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { latestRelease, newerRelease, releases } from '../src/commands.mjs';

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
