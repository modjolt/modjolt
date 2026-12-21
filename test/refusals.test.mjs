// Where there is no sandbox (Ubuntu 24.04 by default: AppArmor refuses bubblewrap its user namespaces), ModJolt
// refuses someone else's code, with the reason. These tests assert those refusals explicitly, on every machine: on
// one without a sandbox, as the machine itself words it; on one with a sandbox, by switching it off for the test the
// way Ubuntu 24.04 does (APEX_TEST_NO_SANDBOX=apparmor gives the Linux probe's own words for that case). Tests that
// need a working sandbox skip on such a machine with the reason (sandbox-gate.mjs), never fail for it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SANDBOX, SANDBOX_REASON } from './sandbox-gate.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(HERE, '..', 'bin', 'modjolt.mjs');
const SRC = path.resolve(HERE, '..', 'src');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-refusals-'));
// the real machine has no sandbox: its own reason; otherwise Ubuntu 24.04's, forced
const forced = !!SANDBOX;
const ENV = { ...process.env, MODJOLT_STATE_HOME: path.join(TMP, 'state'), MODJOLT_UNTRUSTED_HOME: path.join(TMP, 'zones'), APEX_HOME: path.join(TMP, 'apps'), ...(forced ? { APEX_TEST_NO_SANDBOX: 'apparmor' } : {}) };
const APPARMOR = /^AppArmor restricts unprivileged user namespaces \(kernel\.apparmor_restrict_unprivileged_userns = 1, the default on Ubuntu 23\.10 and later\), so bubblewrap cannot isolate \(.*\)\. Allow it for bubblewrap alone with an AppArmor profile \(see docs\/PLATFORMS\.md\)$/;
const ubuntuLike = () => { try { return fs.readFileSync('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8').trim() === '1'; } catch { return false; } };

const doctor = () => {
  const r = spawnSync(process.execPath, [BIN, 'doctor', '--json'], { encoding: 'utf8', env: ENV });
  return { code: r.status, json: JSON.parse(r.stdout) };
};

test(`doctor: no sandbox is said, with the reason, and exits 1 (${forced ? 'Ubuntu 24.04\'s AppArmor refusal, forced' : `this machine: ${SANDBOX_REASON}`})`, () => {
  const { code, json } = doctor();
  assert.equal(code, 1, 'doctor exits 1 where there is no sandbox');
  assert.equal(json.sandbox, null);
  if (forced || ubuntuLike()) assert.match(json.reason, APPARMOR);
  else assert.equal(json.reason, SANDBOX_REASON);
  assert.ok(json.lines.includes(`sandbox: none (${json.reason}). Your own mods work; someone else's mods, and the checks of a config overlay (Omarchy), are refused on this machine.`), json.lines.join('\n'));
  // what stops a first mod is reported too: git, Node.js, disk space, GitHub
  assert.equal(json.git, true);
  assert.equal(json.nodeSupported, true);
  assert.equal(typeof json.diskFreeGB, 'number');
  assert.equal(typeof json.github, 'boolean');
  assert.ok(json.lines.some((l) => /^git: \d/.test(l)) && json.lines.some((l) => /^disk: [\d.]+ GB free/.test(l)) && json.lines.some((l) => /^github\.com: /.test(l)), json.lines.join('\n'));
  if (process.platform === 'linux') assert.match(json.lines.find((l) => l.startsWith('browser for checks:')) || '', /^browser for checks: refused \(.*\)\. Checks that start "\$CHROME" fail with this reason; ModJolt never starts the browser without its own sandbox\.$/);
});

test('no sandbox: steps of someone else\'s code, a config overlay\'s checks and an imported version command are refused, each with the reason; nothing runs unisolated', () => {
  const tainted = fs.mkdtempSync(path.join(TMP, 'tainted-'));
  const overlay = fs.mkdtempSync(path.join(TMP, 'overlay-'));
  fs.mkdirSync(path.join(overlay, '.apex'), { recursive: true });
  fs.writeFileSync(path.join(overlay, '.apex', 'apex.json'), JSON.stringify({ overlay: { roots: [{ from: 'c', to: '~/.config/c', kind: 'dir' }] } }));
  const script = `
const sb = await import(${JSON.stringify(path.join(SRC, 'sandbox.mjs'))});
const ck = await import(${JSON.stringify(path.join(SRC, 'checks.mjs'))});
const ov = await import(${JSON.stringify(path.join(SRC, 'overlay.mjs'))});
const out = { kind: sb.sandboxKind(), why: sb.noSandboxWhy(), sandboxed: sb.sandboxed('true', { root: ${JSON.stringify(tainted)} }) };
sb.markUntrusted(${JSON.stringify(tainted)});
out.blocked = ck.executionBlocked(${JSON.stringify(tainted)}, { order: [] });
const err = (f) => { try { f(); return null; } catch (e) { return { message: e.message, code: e.code ?? e.exitCode ?? null }; } };
out.tainted = err(() => sb.unsandboxed(${JSON.stringify(tainted)}, 'true'));
out.overlay = err(() => sb.unsandboxed(${JSON.stringify(overlay)}, 'true'));
out.version = ov.installedVersion({ version: 'git --version', versionFrom: 'import' });
if (process.platform === 'linux') out.browser = sb.linuxBrowserStatus();
console.log(JSON.stringify(out));
`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', env: ENV });
  assert.equal(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.equal(o.kind, null);
  assert.equal(o.sandboxed, null, 'no isolated command exists: nothing is run "isolated" without isolation');
  const why = o.why;
  assert.ok(why.startsWith(' (') && why.endsWith(')'));
  assert.equal(o.blocked, `this machine has no sandbox${why}, and someone else's code ran in this project before: its steps run only isolated`);
  assert.equal(o.tainted.message, `Not run: someone else's code ran in this project, so its steps run only isolated, and this machine has no sandbox to isolate them${why}.`);
  assert.equal(o.overlay.message, `Not run: the checks of a config overlay run only isolated (they load configuration your own session runs, and must not see your real files or session), and this machine has no sandbox${why}.`);
  assert.equal(o.version, null, 'an imported version command does not run: no version, nothing written');
  // (no browser at all is said first: Ubuntu 24.04 installs Chromium only as a snap, which is never used)
  if (o.browser) { assert.equal(o.browser.chrome, null); assert.ok([`no sandbox on this machine${why}`, 'no browser is available to isolated checks on this Linux machine (install chromium from your distribution, not as a snap)'].includes(o.browser.why), o.browser.why); }
});

test('no sandbox: after someone else\'s code ran in a project, the CLI refuses to check it, with the reason and exit code 2, and nothing runs', () => {
  const up = path.join(TMP, 'up');
  fs.mkdirSync(up, { recursive: true });
  fs.writeFileSync(path.join(up, 'index.js'), 'console.log("app")\n');
  const G = (args, cwd) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' });
  G(['init', '-q', '-b', 'main'], up); G(['add', '-A'], up); G(['commit', '-qm', 'v1'], up);
  const mj = (cwd, ...args) => { const r = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', env: ENV }); return { code: r.status, out: r.stdout + r.stderr }; };
  const g = mj(TMP, 'get', up);
  assert.equal(g.code, 0, g.out);
  const root = path.join(ENV.APEX_HOME, 'up');
  // the user's own mod, with a check; the project is one someone else's code ran in before (recorded, as ModJolt does)
  const ran = path.join(TMP, 'ran');
  const dir = path.join(root, '.apex', 'mods', 'mine');
  fs.mkdirSync(path.join(dir, 'checks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'mod.json'), JSON.stringify({ id: 'mine', intent: 'x', files: [], checks: [{ name: 'c', run: `touch ${ran}` }] }));
  const cfgFile = path.join(root, '.apex', 'apex.json');
  const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  cfg.order = ['mine'];
  fs.writeFileSync(cfgFile, JSON.stringify(cfg));
  const m = spawnSync(process.execPath, ['--input-type=module', '-e', `(await import(${JSON.stringify(path.join(SRC, 'sandbox.mjs'))})).markUntrusted(${JSON.stringify(root)})`], { encoding: 'utf8', env: ENV });
  assert.equal(m.status, 0, m.stderr);
  const why = forced ? doctor().json.reason : SANDBOX_REASON;
  const c = mj(root, 'check');
  assert.equal(c.code, 2, c.out);
  assert.ok(c.out.includes(`this machine has no sandbox (${why}), and someone else's code ran in this project before: its steps run only isolated`), c.out);
  assert.equal(fs.existsSync(ran), false, 'nothing ran');
});
