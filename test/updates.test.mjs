import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/modjolt.mjs', import.meta.url));
const G = '-c user.name=t -c user.email=t@t -c commit.gpgsign=false -c tag.gpgsign=false';

test('updates: a new release of a modded app is told at session start once, from what an earlier check found', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-updates-'));
  try {
    const up = path.join(d, 'up');
    fs.mkdirSync(up);
    const sh = (cwd, cmd) => { const r = spawnSync('sh', ['-c', cmd], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
    sh(up, `git init -q -b main && echo 1 > f && git add f && git ${G} commit -qm v1 && git ${G} tag v1.0`);
    // a copy somewhere outside the ModJolt home, with one mod, on v1.0
    const home = path.join(d, 'home');
    const copy = path.join(d, 'elsewhere', 'app');
    fs.mkdirSync(path.join(copy, '.apex'), { recursive: true });
    fs.writeFileSync(path.join(copy, '.apex', 'apex.json'), JSON.stringify({ app: 'acme/app', base: { ref: 'v1.0' }, order: ['shout'], upstream: { url: `file://${up}` } }));
    const env = { ...process.env, MODJOLT_HOME: home, MODJOLT_UPDATE_CHECK_ANY: '1', MODJOLT_NO_UPDATE_CHECK: '' };
    const mj = (...a) => spawnSync(process.execPath, [BIN, ...a], { cwd: d, encoding: 'utf8', env });
    // remembered when ModJolt writes its records
    assert.equal(spawnSync(process.execPath, ['-e', `import(${JSON.stringify(new URL('../src/project.mjs', import.meta.url).href)}).then((m) => m.saveCfg(${JSON.stringify(copy)}, JSON.parse(require('fs').readFileSync(${JSON.stringify(path.join(copy, '.apex', 'apex.json'))}, 'utf8'))))`], { env, encoding: 'utf8' }).status, 0);
    assert.match(mj('updates').stdout, /acme\/app\s+v1\.0, up to date\s+mods: shout/);
    sh(up, `echo 2 > f && git ${G} commit -qam v1.1 && git ${G} tag v1.1`);
    // nothing checked yet since: the hook says nothing and never waits on the network
    fs.rmSync(path.join(copy, '.apex', 'tmp'), { recursive: true, force: true });
    let h = mj('updates', '--hook');
    assert.equal(h.status, 0);
    assert.equal(h.stdout.trim(), '');
    assert.equal(mj('updates', '--refresh').status, 0);
    h = mj('updates', '--hook');
    const said = JSON.parse(h.stdout).hookSpecificOutput;
    assert.equal(said.hookEventName, 'SessionStart');
    assert.match(said.additionalContext, /acme\/app v1\.1 \(the copy is on v1\.0, mods: shout\)/);
    assert.match(said.additionalContext, /Do nothing until they say yes/);
    // once per release
    assert.equal(mj('updates', '--hook').stdout.trim(), '');
    assert.match(mj('updates').stdout, /★ acme\/app\s+v1\.0 → v1\.1 is out/);
    // turned off
    assert.equal(spawnSync(process.execPath, [BIN, 'updates', '--hook'], { cwd: d, encoding: 'utf8', env: { ...env, MODJOLT_NO_UPDATE_CHECK: '1' } }).stdout, '');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
