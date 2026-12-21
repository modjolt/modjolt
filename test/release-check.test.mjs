import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isNewer, newerRelease, versionKey } from '../src/release-check.mjs';

test('release check: versions compare as releases (a final release is newer than its rc)', () => {
  assert.ok(isNewer('0.4.0-rc.8', '0.4.0-rc.7'));
  assert.ok(isNewer('0.4.0', '0.4.0-rc.12'));
  assert.ok(isNewer('0.4.1-rc.1', '0.4.0'));
  assert.ok(!isNewer('0.4.0-rc.7', '0.4.0-rc.7'));
  assert.ok(!isNewer('0.3.9', '0.4.0-rc.1'));
  assert.equal(versionKey('not-a-version'), null);
});

test('release check: says so once a newer release exists, asks at most once a day, and stays quiet offline', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-relcheck-'));
  const file = path.join(d, 'check.json');
  try {
    let calls = 0;
    const fetchImpl = async () => { calls++; return { ok: true, json: async () => [{ name: 'nightly' }, { name: 'v0.4.0-rc.8' }, { name: 'v0.4.0-rc.7' }] }; };
    assert.equal(await newerRelease('0.4.0-rc.7', { fetchImpl, file, now: 1000 }), '0.4.0-rc.8');
    assert.equal(await newerRelease('0.4.0-rc.7', { fetchImpl, file, now: 2000 }), '0.4.0-rc.8');
    assert.equal(calls, 1, 'the answer is kept for a day');
    assert.equal(await newerRelease('0.4.0-rc.8', { fetchImpl, file, now: 3000 }), null);
    const offline = async () => { throw new Error('offline'); };
    await assert.rejects(newerRelease('0.4.0-rc.7', { fetchImpl: offline, file: path.join(d, 'other.json') }));
    process.env.MODJOLT_NO_UPDATE_CHECK = '1';
    assert.equal(await newerRelease('0.1.0', { fetchImpl, file: path.join(d, 'third.json') }), null);
  } finally {
    delete process.env.MODJOLT_NO_UPDATE_CHECK;
    fs.rmSync(d, { recursive: true, force: true });
  }
});
