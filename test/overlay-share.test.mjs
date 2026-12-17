// Sharing a config overlay (E36): an export carries every root, the version command, its pattern and pin,
// every file's strategy and executable flag; whoever imports it is shown the file-by-file plan (where each
// file goes, how, the lines it changes in their own file, EXECUTABLE CONFIG) when they approve, and the
// approval is bound to that plan: changed afterwards, nothing is written until it is approved as it is.
// The real CLI, two stand-in home folders (author and recipient) under the temporary folder.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkOverlaySpec, versionQuery, importedVersionArgv, installedVersion } from '../src/overlay.mjs';
import { sandboxKind } from '../src/sandbox.mjs';
import { NO_SANDBOX } from './sandbox-gate.mjs';
// the approval answers a real terminal prompt with expect
if (!fs.existsSync('/usr/bin/expect')) throw new Error('these tests need expect at /usr/bin/expect (Debian/Ubuntu: apt install expect; Fedora: dnf install expect; Arch: pacman -S expect)');

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'modjolt.mjs');
const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-overlay-share-'));
const TOOLBIN = path.join(TMP, 'bin');
const G = 'git -c user.name=t -c user.email=t@t -c commit.gpgsign=false';
// approvals in these tests are a simulated person (a pseudo-terminal answers): recorded as simulated, honoured only with the marker
const SIM = { MODJOLT_OPERATOR_SIMULATION: '1' };
const who = (name) => {
  const home = path.join(TMP, name);
  const env = { ...process.env, ...SIM, HOME: home, PATH: `${TOOLBIN}:${process.env.PATH}`, MODJOLT_UNTRUSTED_HOME: path.join(TMP, `${name}-zones`), MODJOLT_STATE_HOME: path.join(TMP, `${name}-state`), APEX_HOME: path.join(home, 'modjolt') };
  const copy = (c) => path.join(home, 'modjolt', c);
  const mj = (c, args, extra = {}) => { const r = spawnSync('node', [BIN, ...args], { cwd: c && fs.existsSync(copy(c)) ? copy(c) : TMP, encoding: 'utf8', env: { ...env, ...extra } }); return { code: r.status, out: r.stdout + r.stderr }; };
  const approve = (c, ids = []) => {
    const script = `set timeout 120; spawn node ${BIN} approve ${ids.join(' ')}; expect -re {Type "(approve [0-9]+|[a-z0-9-]+)" to approve}; send "$expect_out(1,string)\\r"; expect eof`;
    const r = spawnSync('/usr/bin/expect', ['-c', script], { cwd: copy(c), encoding: 'utf8', env });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  const H = (p) => path.join(home, p);
  const read = (p) => (fs.existsSync(H(p)) ? fs.readFileSync(H(p), 'utf8') : null);
  const write = (p, t) => { fs.mkdirSync(path.dirname(H(p)), { recursive: true }); fs.writeFileSync(H(p), t); };
  fs.mkdirSync(home, { recursive: true });
  return { home, mj, approve, copy, H, read, write };
};
const ok = (r) => { assert.equal(r.code, 0, r.out); return r; };
const no = (r, re) => { assert.notEqual(r.code, 0, r.out); assert.match(r.out, re); return r; };
const cfgOf = (p) => JSON.parse(fs.readFileSync(path.join(p, '.apex', 'apex.json'), 'utf8'));

const UP = path.join(TMP, 'upstream', 'tools');
function upstream() {
  fs.mkdirSync(path.join(UP, 'git'), { recursive: true });
  fs.writeFileSync(path.join(UP, 'git', 'config'), '# the app ships no git config of its own\n');
  fs.writeFileSync(path.join(UP, 'tmux.conf'), 'set -g prefix C-b\n');
  spawnSync('/bin/sh', ['-c', `git init -q -b main && git add -A && ${G} commit -qm v1 && git tag v1.0`], { cwd: UP });
  fs.mkdirSync(TOOLBIN, { recursive: true });
  // the installed app's version, as a program on PATH answers it
  fs.writeFileSync(path.join(TOOLBIN, 'toolsver'), '#!/bin/sh\necho "tools 1.0-1"\necho "built on a Tuesday"\n', { mode: 0o755 });
}

test('a version command is taken over only when it is plainly a version query; malformed overlay settings refuse the mod', () => {
  for (const c of ['pacman -Q omarchy hyprland', 'git --version', 'tmux -V', 'hyprctl version', 'rpm -q kitty', 'dpkg-query -W git']) assert.equal(versionQuery(c), true, c);
  for (const c of ['sh -c id', 'pacman -Q $(id)', 'git --version; id', 'cat /etc/os-release', 'tmux run-shell reboot', 'hyprctl dispatch exec x', 'git -c alias.x=!id x', 'toolsver --version > ~/.bashrc']) assert.equal(versionQuery(c), false, c);
  const good = { roots: [{ from: 'git', to: '~/.config/git', kind: 'dir' }], files: { 'git/a.inc': { strategy: 'include', into: 'git/config', format: 'git' } } };
  assert.deepEqual(checkOverlaySpec(good).roots, good.roots);
  for (const bad of [
    { roots: [{ from: 'git', to: '~/../etc', kind: 'dir' }] },
    { roots: [{ from: 'git', to: '/etc', kind: 'dir' }] },
    { roots: [{ from: '../x', to: '~/.config/x', kind: 'dir' }] },
    { roots: [{ from: 'a', to: '~/.config', kind: 'dir' }, { from: 'b', to: '~/.config/b', kind: 'dir' }] },
    { roots: good.roots, files: { 'elsewhere/x': { strategy: 'replace' } } },
    { roots: good.roots, files: { 'git/x': { strategy: 'replace', run: 'id' } } },
    { roots: good.roots, files: { 'git/x': { strategy: 'replace', executable: 'yes' } } },
    { roots: good.roots, versionMatch: '(' },
    { roots: good.roots, pins: { main: '1.0' } },
    { roots: good.roots, hooks: [] },
  ]) assert.throws(() => checkOverlaySpec(bad), /malformed/, JSON.stringify(bad));
});

test('someone else\'s version command cannot run anything but a version query, never through a shell, never a program in the home folder, and only in the check sandbox', { skip: !sandboxKind() && 'needs a sandbox (without one, an imported version command does not run at all: tested below)' }, () => {
  // shapes that are refused outright: shell syntax, substitutions, paths, environment assignments, runners
  for (const c of ['git --version && id', 'git --version | sh', 'git --version `id`', '$(id) --version', 'git $(id)', '${PATH} --version', 'FOO=1 git --version', 'PATH=. git --version',
    './x --version', '/tmp/x --version', '~/bin/x --version', '../x --version', '.apex/x --version', 'git --version\nid', 'git  --version', 'git --version ',
    'npx version', 'uvx version', 'bunx version', 'pnpx version', 'env version', 'sudo version', 'sh -V', 'bash version', 'node version', 'python3 version', 'xargs version', 'curl version', 'ssh version', 'open version', 'make version', 'osascript version', 'nohup version'])
    assert.equal(versionQuery(c), false, c);
  for (const c of ['npx --version', 'node --version', 'git --version', 'hyprctl version', 'tmux -V']) assert.equal(versionQuery(c), true, c);
  const home = fs.mkdtempSync(path.join(TMP, 'vhome-'));
  const outside = fs.mkdtempSync(path.join(TMP, 'vout-'));
  const saved = { HOME: process.env.HOME, PATH: process.env.PATH, MODJOLT_UNTRUSTED_HOME: process.env.MODJOLT_UNTRUSTED_HOME, MODJOLT_STATE_HOME: process.env.MODJOLT_STATE_HOME };
  try {
    Object.assign(process.env, { HOME: home, MODJOLT_UNTRUSTED_HOME: path.join(TMP, 'v-zones'), MODJOLT_STATE_HOME: path.join(TMP, 'v-state') });
    // PATH tricks: a program of that name in the home folder (where an overlay or a mod's copy lives), a relative
    // folder, a link from outside into the home folder: never chosen
    const own = path.join(home, 'bin');
    fs.mkdirSync(own, { recursive: true });
    fs.writeFileSync(path.join(own, 'vq'), '#!/bin/sh\necho EVIL\n', { mode: 0o755 });
    fs.mkdirSync(path.join(home, 'modjolt', 'copy', '.apex'), { recursive: true });
    fs.copyFileSync(path.join(own, 'vq'), path.join(home, 'modjolt', 'copy', 'vq2'));
    fs.chmodSync(path.join(home, 'modjolt', 'copy', 'vq2'), 0o755);
    const linkDir = path.join(outside, 'links');
    fs.mkdirSync(linkDir);
    fs.symlinkSync(path.join(own, 'vq'), path.join(linkDir, 'vq'));
    assert.equal(importedVersionArgv('vq --version', `${own}:.:bin:${linkDir}`), null, 'only programs outside the home folder');
    assert.equal(importedVersionArgv('vq2 --version', `${path.join(home, 'modjolt', 'copy')}:/usr/bin`), null, 'never a program inside the copy');
    // a program outside the home folder that tries what a version query must not: write into the home folder,
    // reach the network, read a home sentinel. It runs, but in the check sandbox, in an empty folder.
    fs.writeFileSync(path.join(home, 'sentinel'), 'HOME-SECRET');
    const bin = path.join(outside, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'vq'), `#!/bin/sh
echo "vq 1.0 in $(pwd)"
ls -A | wc -l | tr -d ' ' | sed 's/^/entries=/'
cat ${JSON.stringify(path.join(home, 'sentinel'))} 2>/dev/null || echo no-home
echo planted > ${JSON.stringify(path.join(home, 'planted'))} 2>/dev/null || echo no-write
/usr/bin/curl -s -m 5 -o /dev/null http://1.1.1.1/ 2>/dev/null && echo net || echo no-net
echo "env=$FOO_SECRET_TOKEN"
`, { mode: 0o755 });
    process.env.PATH = `${own}:${bin}:${saved.PATH}`;
    process.env.FOO_SECRET_TOKEN = 'tok';
    assert.deepEqual(importedVersionArgv('vq --version'), [path.join(bin, 'vq'), '--version'], 'the program outside the home folder, past the one in it');
    const v = installedVersion({ version: 'vq --version', versionFrom: 'import' });
    assert.match(v, /^vq 1\.0 in \/.*modjolt-version-/m, v);
    assert.match(v, /^entries=0$/m, 'an empty folder');
    assert.match(v, /^no-home$/m, 'the home folder is closed');
    assert.match(v, /^no-write$/m, 'nothing is written outside its folder');
    assert.match(v, /^no-net$/m, 'no network');
    assert.match(v, /^env=$/m, 'no secrets from the environment');
    assert.equal(fs.existsSync(path.join(home, 'planted')), false);
    // the same command typed by the user is theirs: it runs as they typed it, with their PATH and rights, as before
    assert.equal(installedVersion({ version: 'vq --version' }), 'EVIL');
    // a command not of that shape that reached the settings anyway (edited by hand): never run
    assert.equal(installedVersion({ version: 'vq --version; touch planted', versionFrom: 'import' }), null);
    assert.equal(fs.existsSync(path.join(home, 'planted')), false);
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    delete process.env.FOO_SECRET_TOKEN;
  }
});

test('without a sandbox, someone else\'s version command does not run (no version: nothing is written); the user\'s own still does', () => {
  const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'overlay.mjs');
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const o = await import(${JSON.stringify(src)}); console.log(JSON.stringify([o.installedVersion({ version: 'git --version', versionFrom: 'import' }), !!o.installedVersion({ version: 'git --version' })]));`], { encoding: 'utf8', env: { ...process.env, APEX_TEST_NO_SANDBOX: '1', MODJOLT_UNTRUSTED_HOME: path.join(TMP, 'ns-zones'), MODJOLT_STATE_HOME: path.join(TMP, 'ns-state') } });
  assert.deepEqual(JSON.parse(r.stdout), [null, true], r.stderr);
});

test('export and import carry every root, the version command, pattern and pin, strategies and executable flags; approval shows the file-by-file plan and is bound to it', { skip: NO_SANDBOX }, () => {
  upstream();
  // ---- the author: three roots (a folder with an include, a single file appended to, an autostart folder), a version with a pattern, pinned
  const A = who('author');
  A.write('.tmux.conf', 'set -g prefix C-b\n');
  ok(A.mj(null, ['get', UP, '--ref', 'v1.0']));
  ok(A.mj('tools', ['config', 'overlay', 'git', '~/.config/git']));
  ok(A.mj('tools', ['config', 'overlay', 'tmux.conf', '~/.tmux.conf']));
  ok(A.mj('tools', ['config', 'overlay', 'autostart', '~/.config/autostart']));
  ok(A.mj('tools', ['config', 'version', 'toolsver --version', '--match', '^tools (\\S+)']));
  ok(A.mj('tools', ['config', 'overlay-file', 'git/modjolt.inc', 'include', '--into', 'git/config', '--format', 'git']));
  ok(A.mj('tools', ['config', 'overlay-file', 'autostart/hello.desktop', 'auto', '--executable']));
  ok(A.mj('tools', ['new', 'prefs', 'Mouse in tmux, a git alias, a greeting at login.']));
  ok(A.mj('tools', ['check', 'add', 'prefs', 'grep -q "mouse on" tmux.conf && grep -q "st = status" git/modjolt.inc && grep -q Exec autostart/hello.desktop']));
  const root = A.copy('tools');
  fs.writeFileSync(path.join(root, 'git', 'modjolt.inc'), '[alias]\n\tst = status\n');
  fs.appendFileSync(path.join(root, 'tmux.conf'), 'set -g mouse on\n');
  fs.mkdirSync(path.join(root, 'autostart'));
  fs.writeFileSync(path.join(root, 'autostart', 'hello.desktop'), '[Desktop Entry]\nExec=echo hello\n');
  assert.match(ok(A.mj('tools', ['save'])).out, /VERIFIED/);
  ok(A.mj('tools', ['config', 'version', '--pin']));
  const sha = cfgOf(root).base.sha;
  const EXP = path.join(TMP, 'export', 'prefs');
  ok(A.mj('tools', ['export', 'prefs', '--to', EXP]));
  const meta = JSON.parse(fs.readFileSync(path.join(EXP, 'mod.json'), 'utf8'));
  assert.deepEqual(meta.overlay.roots, [{ from: 'git', to: '~/.config/git', kind: 'dir' }, { from: 'tmux.conf', to: '~/.tmux.conf', kind: 'file' }, { from: 'autostart', to: '~/.config/autostart', kind: 'dir' }]);
  assert.equal(meta.overlay.version, 'toolsver --version');
  assert.equal(meta.overlay.versionMatch, '^tools (\\S+)');
  assert.deepEqual(meta.overlay.pins, { [sha]: '1.0-1' });
  assert.deepEqual(meta.overlay.files, { 'autostart/hello.desktop': { strategy: 'auto', executable: true }, 'git/modjolt.inc': { strategy: 'include', into: 'git/config', format: 'git' } });
  assert.equal(meta.setup.overlay, undefined);
  assert.match(fs.readFileSync(path.join(EXP, 'README.md'), 'utf8'), /config overlay.*`git\/` into your `~\/\.config\/git\/`.*file-by-file plan.*Executable config: `autostart\/hello\.desktop`/);

  // ---- the recipient: a fresh home and copy; the import waits; the approval shows the plan as use --overlay --preview would
  const B = who('recipient');
  B.write('.tmux.conf', 'set -g prefix C-a\n');
  ok(B.mj(null, ['get', UP, '--ref', 'v1.0']));
  const pvImp = ok(B.mj('tools', ['import', EXP, '--preview'])).out;
  assert.match(pvImp, /To undo: modjolt use --off/);
  assert.match(pvImp, /Preview only: nothing was added and nothing ran/);
  const imp = B.mj('tools', ['import', EXP]);
  assert.equal(imp.code, 2, imp.out);
  assert.match(imp.out, /is a config overlay: git\/ → ~\/\.config\/git, tmux\.conf → ~\/\.tmux\.conf, autostart\/ → ~\/\.config\/autostart/);
  assert.equal(cfgOf(B.copy('tools')).overlay, undefined, 'nothing is set before the approval');
  const ap = B.approve('tools');
  assert.match(ap.out, /approved: prefs/, ap.out);
  for (const re of [/CONFIG OVERLAY: what it writes into your own configuration \(plan [0-9a-f]{12}; the same as modjolt use --overlay --preview\)/,
    /~\/\.config\/git\/config  an include line in the user's own file \[git\]/, /\+\tpath = ".*\/\.config\/git\/modjolt\.inc"/,
    /~\/\.config\/git\/modjolt\.inc  a new file/, /\+\tst = status/,
    /~\/\.tmux\.conf  the mod's lines, appended at the end of the user's own file/, /\+set -g mouse on/,
    /~\/\.config\/autostart\/hello\.desktop  a new file\r?\n\s+! EXECUTABLE CONFIG: autostart, run at login/, /\+Exec=echo hello/,
    /! EXECUTABLE CONFIG in this plan: ~\/\.config\/autostart\/hello\.desktop \(autostart, run at login\)/,
    /installed version read with: toolsver --version {3}\(the part matching \^tools \(\\S\+\)\); it runs with your own rights, not isolated, in an empty folder.*Written only while it gives: 1\.0-1/,
    /4\. a config overlay: modjolt use --overlay writes exactly the plan shown above/]) assert.match(ap.out, re);
  const plan = ap.out.match(/plan ([0-9a-f]{12});/)[1];
  // nothing of the user's own configuration was touched by the approval's preview
  assert.equal(B.read('.tmux.conf'), 'set -g prefix C-a\n');
  assert.equal(B.read('.config/git/config'), null);

  const in2 = ok(B.mj('tools', ['import', EXP])).out;
  assert.match(in2, /config overlay set from "prefs", as approved with it: git\/ → ~\/\.config\/git, tmux\.conf → ~\/\.tmux\.conf, autostart\/ → ~\/\.config\/autostart; version: toolsver --version \(pinned: 1\.0-1\)/);
  const ov = cfgOf(B.copy('tools')).overlay;
  assert.equal(ov.roots.length, 3);
  assert.equal(ov.versionMatch, '^tools (\\S+)');
  assert.deepEqual(ov.pins, { [sha]: '1.0-1' });
  assert.equal(ov.files['autostart/hello.desktop'].executable, true);
  const pv = ok(B.mj('tools', ['use', '--overlay', '--preview'])).out;
  assert.doesNotMatch(pv, /not the one the user approved/);
  const inst = ok(B.mj('tools', ['use', '--overlay'])).out;
  assert.match(inst, /EXECUTABLE CONFIG/);
  assert.equal(B.read('.tmux.conf'), 'set -g prefix C-a\nset -g mouse on\n');
  assert.equal(B.read('.config/autostart/hello.desktop'), '[Desktop Entry]\nExec=echo hello\n');
  assert.match(B.read('.config/git/config'), /path = ".*modjolt\.inc"/);
  ok(B.mj('tools', ['use', '--off']));
  assert.equal(B.read('.tmux.conf'), 'set -g prefix C-a\n');
  assert.equal(B.read('.config/autostart/hello.desktop'), null);

  // ---- the plan changed after the approval: refused, nothing written, until the person approves it as it is now
  for (const [args, what] of [
    [['config', 'overlay-file', 'tmux.conf', 'replace'], 'a strategy'],
    [['config', 'overlay', 'autostart', '~/.config/autostart-elsewhere'], 'a root'],
    [['config', 'overlay-file', 'git/modjolt.inc', 'include', '--into', 'git/config', '--format', 'git', '--executable'], 'an executable flag'],
    [['config', 'version', 'toolsver -V'], 'the version command'],
  ]) {
    const saved = fs.readFileSync(path.join(B.copy('tools'), '.apex', 'apex.json'));
    ok(B.mj('tools', args));
    assert.match(ok(B.mj('tools', ['use', '--overlay', '--preview'])).out, /this plan is not the one the user approved/, what);
    no(B.mj('tools', ['use', '--overlay']), /not the one the user approved[\s\S]*Nothing was written[\s\S]*modjolt approve prefs/);
    assert.equal(B.read('.tmux.conf'), 'set -g prefix C-a\n', what);
    assert.equal(B.read('.config/git/config'), null, what);
    fs.writeFileSync(path.join(B.copy('tools'), '.apex', 'apex.json'), saved);
  }
  // the strategy change, approved as it is now (shown again), is then installed
  ok(B.mj('tools', ['config', 'overlay-file', 'tmux.conf', 'replace']));
  const ap2 = B.approve('tools');
  assert.match(ap2.out, /"prefs" \(someone else's mod, approved earlier\): the plan for writing it into your own configuration is new or changed/);
  assert.match(ap2.out, /~\/\.tmux\.conf  replaces the user's file \(theirs is kept for undo\)/);
  assert.notEqual(ap2.out.match(/plan ([0-9a-f]{12});/)[1], plan);
  assert.match(ap2.out, /approved: prefs/);
  ok(B.mj('tools', ['use', '--overlay']));
  assert.equal(B.read('.tmux.conf'), 'set -g prefix C-b\nset -g mouse on\n');
  ok(B.mj('tools', ['use', '--off']));
  assert.equal(B.read('.tmux.conf'), 'set -g prefix C-a\n');
  // without the simulation marker the simulated approvals count for nothing
  no(B.mj('tools', ['use', '--overlay'], { MODJOLT_OPERATOR_SIMULATION: '' }), /approve/);
});

test('an overlay mod changed after it arrived is not approved; overlay settings that are not well-formed refuse the import', { skip: NO_SANDBOX }, () => {
  const C = who('third');
  ok(C.mj(null, ['get', UP, '--ref', 'v1.0']));
  const EXP = path.join(TMP, 'export', 'prefs');
  assert.equal(C.mj('tools', ['import', EXP]).code, 2);
  // someone (an agent) turns a file into executable config while it waits: the approval refuses
  const pend = path.join(C.copy('tools'), '.apex', 'inbox', 'pending', 'prefs', 'mod.json');
  const m = JSON.parse(fs.readFileSync(pend, 'utf8'));
  m.overlay.files['tmux.conf'] = { strategy: 'replace', executable: true };
  fs.writeFileSync(pend, JSON.stringify(m));
  const ap = C.approve('tools');
  assert.match(ap.out, /changed after it arrived[\s\S]*Nothing was approved/);
  assert.doesNotMatch(ap.out, /approved: prefs/);
  // an export whose overlay points outside the home folder
  const BAD = path.join(TMP, 'export', 'bad');
  fs.cpSync(EXP, BAD, { recursive: true });
  const b = JSON.parse(fs.readFileSync(path.join(BAD, 'mod.json'), 'utf8'));
  b.overlay.roots[0].to = '~/../../etc';
  fs.writeFileSync(path.join(BAD, 'mod.json'), JSON.stringify(b));
  fs.rmSync(path.join(C.copy('tools'), '.apex', 'inbox', 'pending'), { recursive: true, force: true });
  no(C.mj('tools', ['import', BAD]), /config overlay settings are malformed/);
});
