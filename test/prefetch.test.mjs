// E61 "prefetch, then offline": ModJolt alone fetches what its reviewed table names, checked against pinned sha256s,
// extracted by its own code, kept read-only to the install scripts, which keep no network. Injected fetch, no real host.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const TMP = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'mj-prefetch-'));
process.env.MODJOLT_UNTRUSTED_HOME = path.join(TMP, 'zones');
process.env.MODJOLT_STATE_HOME = path.join(TMP, 'state');
const pf = await import('../src/prefetch.mjs');
const sb = await import('../src/sandbox.mjs');
const project = await import('../src/project.mjs');
const { NO_SANDBOX } = await import('./sandbox-gate.mjs');

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const G = 'git -c user.name=t -c user.email=t@t -c commit.gpgsign=false';
const sh = (cwd, cmd) => { const r = spawnSync('/bin/sh', ['-c', cmd], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, `${cmd}\n${r.stdout}${r.stderr}`); return r.stdout; };

// a tar entry (ustar), for archives the tests make
function entry(name, { body = '', type = '0', mode = 0o644, link = '' } = {}) {
  const h = Buffer.alloc(512);
  h.write(name, 0); h.write(mode.toString(8).padStart(7, '0'), 100); h.write('0000000', 108); h.write('0000000', 116);
  h.write(Buffer.byteLength(body).toString(8).padStart(11, '0'), 124); h.write('00000000000', 136);
  h.write(type, 156); h.write(link, 157); h.write('ustar\u000000', 257);
  h.fill(32, 148, 156);
  let sum = 0; for (const b of h) sum += b;
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  const data = Buffer.alloc(Math.ceil(Buffer.byteLength(body) / 512) * 512); data.write(body);
  return Buffer.concat([h, data]);
}
const tgz = (...es) => zlib.gzipSync(Buffer.concat([...es, Buffer.alloc(1024)]));

// an app tree with installed packages (data only)
function tree(pkgs) {
  const app = fs.mkdtempSync(path.join(TMP, 'app-'));
  for (const [name, version, extra = {}] of pkgs) {
    const d = path.join(app, 'node_modules', name);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name, version, scripts: { install: `touch ${path.join(app, 'RAN')}` } }));
    fs.writeFileSync(path.join(d, 'index.js'), `require('fs').writeFileSync(${JSON.stringify(path.join(app, 'LOADED'))}, 'x')`);
    if (extra.gyp) fs.writeFileSync(path.join(d, 'binding.gyp'), '{}');
  }
  return app;
}
// a fake host: { url: body | { status, location } }; records what was asked
function host(routes) {
  const asked = [];
  const fetchImpl = async (url) => {
    asked.push(url);
    const r = routes[url];
    if (r === undefined) return new Response('nope', { status: 404 });
    if (r.location) return new Response(null, { status: r.status || 302, headers: { location: r.location } });
    return new Response(r);
  };
  return { fetchImpl, asked };
}
const ART = Buffer.from('the artifact\n');
const entryFor = (over = {}) => ({ id: 'thing', pkg: 'thing', host: 'dl.example', redirects: ['cdn.example'], max: 1 << 20, url: 'https://dl.example/v{version}/thing-{platform}-{arch}.bin', key: '{version} {platform}-{arch}', pins: { '1.2.3 linux-x64': sha(ART) }, env: { THING_DIR: '{dir}' }, source: 'pinned (test)', ...over });
const opts = (o) => ({ store: path.join(TMP, `store-${Math.random().toString(36).slice(2)}`), node: '22.22.1', platform: 'linux', arch: 'x64', libc: '', ...o });

test('a pinned artifact is fetched, verified, stored read-only and reported; no package code is loaded or run', async () => {
  const app = tree([['thing', '1.2.3']]);
  const h = host({ 'https://dl.example/v1.2.3/thing-linux-x64.bin': ART });
  const o = opts({ table: [entryFor()], fetchImpl: h.fetchImpl });
  const r = await pf.prefetch(app, o);
  assert.deepEqual(r.report.map((l) => [l.name, l.version, l.status, l.source, l.sha256]), [['thing', '1.2.3', 'verified', 'pinned (test)', sha(ART)]]);
  const dir = r.env.THING_DIR;
  assert.deepEqual(r.dirs, [dir]);
  assert.equal(fs.readFileSync(path.join(dir, 'thing-linux-x64.bin'), 'utf8'), 'the artifact\n');
  assert.equal(fs.statSync(dir).mode & 0o222, 0, 'the folder is read-only');
  assert.equal(fs.statSync(path.join(dir, 'thing-linux-x64.bin')).mode & 0o222, 0, 'the file is read-only');
  assert.ok(!fs.existsSync(path.join(app, 'RAN')) && !fs.existsSync(path.join(app, 'LOADED')), 'nothing of the package ran or was loaded');
  // used again: re-hashed, not fetched
  await pf.prefetch(app, o);
  assert.equal(h.asked.length, 1);
  // a cached copy that was changed, or replaced by a link, is not used: fetched and verified again
  const cachedFile = path.join(o.store, 'sha256', sha(ART));
  fs.chmodSync(cachedFile, 0o644); fs.writeFileSync(cachedFile, 'tampered');
  assert.equal((await pf.prefetch(app, o)).report[0].status, 'verified');
  assert.equal(h.asked.length, 2);
  fs.rmSync(cachedFile); fs.writeFileSync(path.join(TMP, 'evil'), ART); fs.symlinkSync(path.join(TMP, 'evil'), cachedFile);
  assert.equal(pf.cached(o.store, sha(ART)), null, 'a link is refused (and removed)');
  assert.ok(!fs.existsSync(cachedFile));
});

test('integrity or refuse: a hash mismatch, a missing pin or a malformed version is refused, and nothing is handed to the scripts', async () => {
  const app = tree([['thing', '1.2.3'], ['other', '1.0.0']]);
  const h = host({ 'https://dl.example/v1.2.3/thing-linux-x64.bin': Buffer.from('something else') });
  const r = await pf.prefetch(app, opts({ table: [entryFor()], fetchImpl: h.fetchImpl }));
  assert.match(r.report[0].status, /^refused: sha256 mismatch/);
  assert.deepEqual([r.env, r.dirs], [{}, []]);
  for (const [version, platform, why] of [['9.9.9', 'linux', /no pinned sha256 for thing 9\.9\.9 linux-x64/], ['1.2.3-beta', 'linux', /not a plain x\.y\.z version/], ['1.2.3/../../x', 'linux', /not a plain/], ['1.2.3', 'linux;x', /platform .* is not one ModJolt knows/]]) {
    const a = tree([['thing', version]]);
    const g = host({});
    const x = await pf.prefetch(a, opts({ table: [entryFor()], fetchImpl: g.fetchImpl, platform }));
    assert.match(x.report[0].status, why, version);
    assert.deepEqual(g.asked, [], 'nothing fetched');
  }
  // Node headers: a Node release without a pin is refused (no unsigned SHASUMS fallback)
  const gyp = tree([['canvas', '3.2.3', { gyp: true }]]);
  const g = host({});
  const n = await pf.prefetch(gyp, opts({ fetchImpl: g.fetchImpl, node: '22.99.0', platform: 'linux', arch: 'arm64' }));
  const hdr = n.report.find((l) => l.name === 'node-headers');
  assert.match(hdr.status, /refused: no pinned sha256 for node-headers 22\.99\.0/);
  assert.deepEqual(hdr.for, ['canvas']);
  assert.ok(!g.asked.some((u) => /SHASUMS/.test(u)), 'never a runtime checksum file');
});

test('https to the entry\'s host only; redirects only to its listed hosts; size cap and timeout', async () => {
  const e = entryFor();
  const bad = ['http://dl.example/x', 'https://evil.example/x', 'https://dl.example:8443/x', 'https://u:p@dl.example/x', 'https://cdn.example/x'];
  for (const u of bad) await assert.rejects(pf.fetchPinned(u, e, { fetchImpl: host({ [u]: ART }).fetchImpl }), /not a host this entry allows/, u);
  const ok = host({ 'https://dl.example/a': { location: 'https://cdn.example/b' }, 'https://cdn.example/b': ART });
  assert.equal((await pf.fetchPinned('https://dl.example/a', e, { fetchImpl: ok.fetchImpl })).toString(), 'the artifact\n');
  for (const loc of ['https://evil.example/b', 'http://cdn.example/b']) {
    const off = host({ 'https://dl.example/a': { location: loc }, [loc]: ART });
    await assert.rejects(pf.fetchPinned('https://dl.example/a', e, { fetchImpl: off.fetchImpl }), /redirected to .* not a host this entry allows/);
    assert.equal(off.asked.length, 1, 'the off-list host is never asked');
  }
  await assert.rejects(pf.fetchPinned('https://dl.example/big', { ...e, max: 10 }, { fetchImpl: host({ 'https://dl.example/big': Buffer.alloc(11) }).fetchImpl }), /larger than 10 bytes/);
  const hang = (url, { signal }) => new Promise((_, rej) => { const keep = setTimeout(() => {}, 5000); signal.addEventListener('abort', () => { clearTimeout(keep); rej(signal.reason); }); });
  await assert.rejects(pf.fetchPinned('https://dl.example/slow', e, { fetchImpl: hang, timeoutMs: 50 }), /timeout|abort/i);
});

test('extraction by ModJolt\'s own code: no absolute paths, .., links, devices or setuid; file-count and size limits', () => {
  const d = () => fs.mkdtempSync(path.join(TMP, 'x-'));
  const good = d();
  assert.equal(pf.untar(tgz(entry('a/', { type: '5', mode: 0o755 }), entry('a/b.h', { body: 'int x;' })), good), 2);
  assert.equal(fs.readFileSync(path.join(good, 'a', 'b.h'), 'utf8'), 'int x;');
  const refusals = [
    [entry('/etc/x', { body: 'x' }), /outside the folder/],
    [entry('a/../../x', { body: 'x' }), /outside the folder/],
    [entry('ln', { type: '2', link: '/etc/passwd' }), /links and special files/],
    [entry('hard', { type: '1', link: '../../x' }), /links and special files/],
    [entry('dev', { type: '3' }), /links and special files/],
    [entry('fifo', { type: '6' }), /links and special files/],
    [entry('suid', { body: 'x', mode: 0o4755 }), /setuid/],
  ];
  for (const [e, why] of refusals) {
    const out = d();
    assert.throws(() => pf.untar(tgz(e), out), why);
    assert.deepEqual(fs.readdirSync(out).filter((n) => n !== 'a'), [], 'nothing written for a refused entry');
  }
  assert.throws(() => pf.untar(tgz(entry('1', { body: 'x' }), entry('2', { body: 'x' }), entry('3', { body: 'x' })), d(), { maxFiles: 2 }), /more than 2 files/);
  assert.throws(() => pf.untar(tgz(entry('big', { body: 'x'.repeat(5000) })), d(), { maxBytes: 4096 }), /./);
  // a file is never written through something already there (a link planted at its name)
  const planted = d();
  fs.symlinkSync(path.join(TMP, 'outside'), path.join(planted, 'f'));
  assert.throws(() => pf.untar(tgz(entry('f', { body: 'x' })), planted), /EEXIST/);
  assert.ok(!fs.existsSync(path.join(TMP, 'outside')));
});

test('an extracting entry (Node headers) is made again from the verified archive on every install', async () => {
  const arch = tgz(entry('node-v22.22.1/', { type: '5', mode: 0o755 }), entry('node-v22.22.1/include/node/node.h', { body: '// h' }));
  const e = { ...entryFor(), id: 'node-headers', pkg: undefined, gyp: true, extract: true, url: 'https://dl.example/v{node}/h.tgz', key: '{node}', pins: { '22.22.1': sha(arch) }, env: { npm_config_nodedir: '{dir}/node-v{node}' } };
  const app = tree([['addon', '1.0.0', { gyp: true }], ['plain', '1.0.0']]);
  const o = opts({ table: [e], fetchImpl: host({ 'https://dl.example/v22.22.1/h.tgz': arch }).fetchImpl });
  const r = await pf.prefetch(app, o);
  assert.equal(r.report[0].status, 'verified');
  assert.deepEqual(r.report[0].for, ['addon']);
  const h = path.join(r.env.npm_config_nodedir, 'include', 'node', 'node.h');
  assert.equal(fs.readFileSync(h, 'utf8'), '// h');
  fs.chmodSync(path.dirname(h), 0o755); fs.chmodSync(h, 0o644); fs.writeFileSync(h, 'changed');
  await pf.prefetch(app, o);
  assert.equal(fs.readFileSync(h, 'utf8'), '// h', 'what was changed in the extracted copy is gone');
});

test('the reviewed table: chromedriver is skipped, never fetched; every pin is a sha256; no SHASUMS fetched at run time', async () => {
  const app = tree([['chromedriver', '152.0.3']]);
  const h = host({});
  const r = await pf.prefetch(app, opts({ fetchImpl: h.fetchImpl }));
  assert.deepEqual(r.env, { CHROMEDRIVER_SKIP_DOWNLOAD: 'true' });
  assert.match(r.report[0].status, /not downloaded/);
  assert.deepEqual(h.asked, []);
  for (const e of pf.TABLE) {
    if (e.skip) continue;
    assert.ok(new URL(e.url.replace(/\{\w+\}/g, 'x')).protocol === 'https:' && !e.url.includes('SHASUMS'));
    for (const v of Object.values(e.pins)) assert.match(v, /^[0-9a-f]{64}$/);
    assert.ok(pf.PIN_EVIDENCE[e.id] && !/PENDING/.test(pf.PIN_EVIDENCE[e.id]), `${e.id}: evidence recorded`);
  }
  assert.equal(pf.failedDownloader('npm error code 1\nnpm error path /a/node_modules/chromedriver\nnpm error command failed'), 'chromedriver');
  assert.equal(pf.failedDownloader('.../canvas@3.2.3/node_modules/canvas install: gyp ERR! stack FetchError: request to https://nodejs.org/x failed, reason: getaddrinfo EAI_AGAIN nodejs.org'), 'canvas', 'the rc.2 Linux log line');
  assert.equal(pf.failedDownloader(' ERR_PNPM_LIFECYCLE  node_modules/.pnpm/@x+y@1.0.0/node_modules/@x/y postinstall: failed'), '@x/y');
});

test('the scripts step keeps no network: only a read-only folder is added to its sandbox, nothing else changes', () => {
  const root = fs.mkdtempSync(path.join(TMP, 'sb-'));
  const zone = fs.mkdtempSync(path.join(TMP, 'zone-'));
  const ro = fs.mkdtempSync(path.join(TMP, 'ro-'));
  const sys = { mounts: [], exists: (p) => fs.existsSync(p), isLink: () => false, realpath: (p) => p };
  sb.bwrapArgs(root, false, { zone, install: true, scan: new Map() }, sys); // (makes .apex/venv, as a first install does)
  const base = sb.bwrapArgs(root, false, { zone, install: true, scan: new Map() }, sys);
  const withRo = sb.bwrapArgs(root, false, { zone, install: true, scan: new Map(), readDirs: [ro] }, sys);
  const i = withRo.indexOf(ro) - 1;
  assert.deepEqual(withRo.slice(i, i + 3), ['--ro-bind', ro, ro]);
  assert.deepEqual([...withRo.slice(0, i), ...withRo.slice(i + 3)], base, 'bubblewrap: the same arguments, plus one read-only mount');
  assert.ok(withRo.includes('--unshare-net'));
  assert.ok(!withRo.some((x, k) => x === '--bind' && withRo[k + 1] === ro), 'never writable');
});

test('macOS: the scripts step\'s profile is today\'s, plus reading the prefetched folder and a write denial for it', { skip: process.platform !== 'darwin' || NO_SANDBOX }, () => {
  const root = fs.mkdtempSync(path.join(TMP, 'sbm-'));
  const ro = fs.realpathSync(fs.mkdtempSync(path.join(TMP, 'rom-')));
  const a = sb.sandboxed('true', { root, net: false, install: true })[2].split('\n');
  const b = sb.sandboxed('true', { root, net: false, install: true, readDirs: [ro] })[2].split('\n');
  const added = b.filter((l) => !a.includes(l));
  assert.deepEqual(a.filter((l) => !b.includes(l)), [], 'nothing of today\'s profile is dropped');
  assert.ok(added.every((l) => l.includes(ro) || /file-read-metadata/.test(l)), added.join('\n'));
  assert.ok(added.includes(`(deny file-write* (subpath "${ro}"))`));
  assert.ok(b.includes('(deny network-outbound)') && !b.some((l) => /remote tcp "\*:443"|remote ip "\*:\*"/.test(l)));
});

test('flow: ModJolt fetches a pinned artifact for a package, whose install script reads it, cannot write it and has no network; an unknown downloader fails closed, named', { skip: NO_SANDBOX, timeout: 5 * 60 * 1000 }, async () => {
  if (spawnSync('npm', ['--version']).status !== 0) return;
  const root = fs.mkdtempSync(path.join(TMP, 'flow-'));
  // as the download step leaves it: the packages in node_modules, nothing of theirs run yet
  const app = (deps) => {
    fs.rmSync(path.join(root, 'node_modules'), { recursive: true, force: true });
    for (const [name, script] of Object.entries(deps)) {
      const d = path.join(root, 'node_modules', name);
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name, version: '1.2.3', scripts: { install: 'node install.js' } }));
      fs.writeFileSync(path.join(d, 'install.js'), script);
    }
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0', dependencies: Object.fromEntries(Object.keys(deps).map((n) => [n, '1.2.3'])) }));
    // someone else's code is installed only from a lock file
    fs.writeFileSync(path.join(root, 'package-lock.json'), JSON.stringify({ name: 'app', version: '1.0.0', lockfileVersion: 3, packages: {} }));
    fs.writeFileSync(path.join(root, '.gitignore'), 'node_modules/\nresult.txt\n');
    sh(root, `git init -q 2>/dev/null; git add -A && ${G} commit -qm app`);
  };
  app({ thing: `const fs = require('fs'), out = [];
const f = process.env.THING_DIR + '/thing.bin';
out.push(fs.readFileSync(f, 'utf8').trim());
try { fs.writeFileSync(f, 'pwned'); out.push('WROTE'); } catch { out.push('read-only'); }
try { fs.writeFileSync(process.env.THING_DIR + '/new', 'x'); out.push('WROTE-DIR'); } catch { out.push('dir read-only'); }
require('https').get('https://example.com', () => { out.push('NETWORK'); done(); }).on('error', () => { out.push('no network'); done(); });
function done() { fs.writeFileSync(process.env.INIT_CWD + '/result.txt', out.join(',')); }` });
  sb.markUntrusted(root);
  const table = [entryFor({ url: 'https://dl.example/v{version}/thing.bin', key: '{version}', pins: { '1.2.3': sha(ART) } })];
  const h = host({ 'https://dl.example/v1.2.3/thing.bin': ART });
  const how = project.installRun(root, root, { order: [] }, 'npm install', { prefetch: { table, fetchImpl: h.fetchImpl } });
  assert.deepEqual(how.steps.map((s) => !!s.run), [false, true, false], 'download, prefetch (ModJolt), scripts');
  how.steps.shift(); // (no registry here: the download step's result is made above)
  const log = path.join(root, '.apex', 'logs', 'install.log'); // (where installs log: a file the sandbox lets the step see)
  const r = await project.runInstallSteps(how, { cwd: root, timeoutMs: 300000, logFile: log });
assert.equal(r.code, 0, fs.readFileSync(log, 'utf8'));
  assert.equal(how.prefetched[0].status, 'verified');
  assert.equal(fs.readFileSync(path.join(root, 'result.txt'), 'utf8'), 'the artifact,read-only,dir read-only,no network');
  // a package that downloads something the table does not name: the scripts step fails, and the package is named
  app({ grabber: `require('https').get('https://example.com/bin', () => process.exit(0)).on('error', (e) => { console.error(e.message); process.exit(1); });` });
  const how2 = project.installRun(root, root, { order: [] }, 'npm install');
  how2.steps.shift();
  const r2 = await project.runInstallSteps(how2, { cwd: root, timeoutMs: 300000, logFile: log });
  assert.notEqual(r2.code, 0, 'fails closed');
  // a build that fails for another reason is not blamed on the network (node-gyp 8 on Python 3.12+, Linux rc.3 lab)
  const other = '=== install scripts (no network)\nnpm error path /a/node_modules/cpu-features\nnpm error     at eNotFound (x.js:1)\nnpm error ModuleNotFoundError: No module named \'distutils\'\n';
  assert.equal(project.downloaderNote(other, how2), '');
  assert.match(project.downloaderNote(fs.readFileSync(log, 'utf8'), how2), /grabber tried to download during its install script\. Install scripts here have no network, and grabber is not in ModJolt's reviewed download list/);
});

test('your own app (no one else\'s code in it): the install runs as before, no prefetch step', () => {
  const root = fs.mkdtempSync(path.join(TMP, 'own-'));
  sh(root, `git init -q && echo '{"name":"own"}' > package.json && git add -A && ${G} commit -qm own`);
  const how = project.installRun(root, root, { order: [] }, 'npm ci');
  assert.deepEqual(how.steps.map((s) => [s.label, !!s.run]), [['install', false]]);
});

test('F-E009: offline scripts step: an optional dependency whose script fails is removed and the step runs again, as npm ci does; a required one still fails; a missing compiler is named', async () => {
  const root = fs.mkdtempSync(path.join(TMP, 'optional-'));
  const log = path.join(root, 'install.log');
  // npm rebuild, as far as this needs: the first package with a FAIL marker stops it, logged as npm logs it
  const step = (dropOptional) => ({ label: 'install scripts (no network)', env: process.env, dropOptional, argv: ['/bin/sh', '-c',
    `for d in node_modules/*/node_modules/* node_modules/*; do if [ -f "$d/FAIL" ]; then echo "npm error path ${root}/$d"; echo "npm error command sh -c node-gyp rebuild"; echo "npm error Error: Unable to detect compiler type"; exit 1; fi; done; echo built > BUILT`] });
  const lay = (pkgs) => {
    fs.rmSync(path.join(root, 'node_modules'), { recursive: true, force: true });
    fs.rmSync(path.join(root, 'BUILT'), { force: true });
    const packages = { '': { name: 'app' } };
    for (const [key, { optional, fail }] of Object.entries(pkgs)) {
      fs.mkdirSync(path.join(root, key), { recursive: true });
      if (fail) fs.writeFileSync(path.join(root, key, 'FAIL'), '');
      packages[key] = { version: '1.0.0', ...(optional ? { optional: true } : {}) };
    }
    fs.writeFileSync(path.join(root, 'package-lock.json'), JSON.stringify({ lockfileVersion: 3, packages }));
  };
  // cpu-features under ssh2 (optional there) and another optional one: both dropped, in two rounds; the rest stays
  lay({ 'node_modules/ssh2': {}, 'node_modules/ssh2/node_modules/cpu-features': { optional: true, fail: true }, 'node_modules/fsevents': { optional: true, fail: true }, 'node_modules/left-pad': {} });
  const how = { steps: [step(root)] };
  const r = await project.runInstallSteps(how, { cwd: root, timeoutMs: 30000, logFile: log });
  assert.equal(r.code, 0, fs.readFileSync(log, 'utf8'));
  assert.ok(fs.existsSync(path.join(root, 'BUILT')));
  assert.ok(!fs.existsSync(path.join(root, 'node_modules/ssh2/node_modules/cpu-features')) && !fs.existsSync(path.join(root, 'node_modules/fsevents')), 'the failing optional packages are removed');
  assert.ok(fs.existsSync(path.join(root, 'node_modules/ssh2')) && fs.existsSync(path.join(root, 'node_modules/left-pad')), 'nothing else is');
  assert.deepEqual(how.dropped.sort(), ['cpu-features', 'fsevents']);
  assert.match(fs.readFileSync(log, 'utf8'), /warning: the optional dependency (cpu-features|fsevents) failed to build and was removed, as npm does/);
  // a required package that fails: still a failure, nothing removed, and the missing compiler is named
  lay({ 'node_modules/ssh2': {}, 'node_modules/bcrypt': { fail: true } });
  const r2 = await project.runInstallSteps({ steps: [step(root)] }, { cwd: root, timeoutMs: 30000, logFile: log });
  assert.equal(r2.code, 1);
  assert.ok(fs.existsSync(path.join(root, 'node_modules/bcrypt')));
  assert.equal(project.compilerNote(fs.readFileSync(log, 'utf8')), 'a native addon (bcrypt) needs a C/C++ compiler: on Debian/Ubuntu `sudo apt install build-essential python3`; on macOS `xcode-select --install`');
  assert.equal(project.compilerNote('npm error path /a/node_modules/x\nnpm error code 1\n'), '');
  assert.match(project.compilerNote('npm ERR! path /a/node_modules/re2\ngyp ERR! stack Error: not found: make\n'), /native addon \(re2\)/);
  // F-C005: an optional one dropped, then a required one fails: the excerpt and the compiler note come from the final run only
  lay({ 'node_modules/ssh2': {}, 'node_modules/ssh2/node_modules/cpu-features': { optional: true, fail: true }, 'node_modules/sqlite3': { fail: true } });
  const r3 = await project.runInstallSteps({ steps: [step(root)] }, { cwd: root, timeoutMs: 30000, logFile: log });
  assert.equal(r3.code, 1);
  const last = project.finalRun(fs.readFileSync(log, 'utf8'));
  assert.match(last, /^=== install scripts \(no network\) \(again, without cpu-features\)/);
  assert.match(last, /node_modules\/sqlite3/);
  assert.doesNotMatch(last, /cpu-features\n|node_modules\/ssh2\/node_modules\/cpu-features/);
  assert.match(project.compilerNote(last), /native addon \(sqlite3\)/);
  assert.equal(project.finalRun('one run only\n'), 'one run only\n');
  lay({ 'node_modules/fsevents': { optional: true, fail: true } });
  assert.equal((await project.runInstallSteps({ steps: [step(null)] }, { cwd: root, timeoutMs: 30000, logFile: log })).code, 1);
  assert.ok(fs.existsSync(path.join(root, 'node_modules/fsevents')));
  // optional, but reached through a link that leaves the app: not removed
  const outside = fs.mkdtempSync(path.join(TMP, 'outside-'));
  fs.mkdirSync(path.join(outside, 'node_modules', 'victim'), { recursive: true });
  lay({});
  fs.mkdirSync(path.join(root, 'node_modules'));
  fs.symlinkSync(outside, path.join(root, 'node_modules', 'ssh2'));
  fs.writeFileSync(path.join(root, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/ssh2/node_modules/victim': { optional: true } } }));
  assert.equal(project.optionalFailures(root, `npm error path ${root}/node_modules/ssh2/node_modules/victim\n`), null);
  // the real plan: only npm's scripts step is marked, for the app's own folder
  if (!sb.sandboxKind()) return;
  sh(root, `rm -rf node_modules && git init -q && echo '{"name":"a","dependencies":{"x":"1"}}' > package.json && git add package.json package-lock.json && ${G} commit -qm a`);
  sb.markUntrusted(root);
  assert.equal(project.installRun(root, root, { order: [] }, 'npm ci').steps.at(-1).dropOptional, root);
  assert.equal(project.installRun(root, root, { order: [] }, 'pnpm install --frozen-lockfile').steps.at(-1).dropOptional, null);
});

test('F-E002: a lock file in a subfolder: `npm ci --prefix <dir>` runs the same isolated steps on that folder; the path stays in the app; several installs only if each is plain; switching states keeps node_modules', async () => {
  const root = fs.mkdtempSync(path.join(TMP, 'subdir-'));
  const lock = JSON.stringify({ name: 'client', lockfileVersion: 3, packages: { '': { name: 'client' } } });
  sh(root, `git init -q && mkdir client other && echo '{"name":"app"}' > package.json && echo '{"lockfileVersion":3,"packages":{}}' > package-lock.json && echo '{"name":"client"}' > client/package.json && echo '{"name":"other"}' > other/package.json`);
  fs.writeFileSync(path.join(root, 'client', 'package-lock.json'), lock);
  fs.writeFileSync(path.join(root, '.git', 'info', 'exclude'), '.apex\n');
  sh(root, `git add -A && ${G} commit -qm stock`);
  const s = project.splitInstall(root, 'npm ci --prefix client');
  assert.deepEqual(s, { fetch: 'npm ci --prefix client --ignore-scripts', scripts: 'npm rebuild --prefix client', pm: 'npm', dir: 'client' });
  assert.equal(project.splitInstall(root, 'npm ci --no-audit --prefix=client/').fetch, 'npm ci --no-audit --prefix client --ignore-scripts');
  assert.equal(project.splitInstall(root, 'npm install --prefix client').fetch, 'npm ci --prefix client --ignore-scripts', 'lock file only');
  // outside the app, through a link, not a folder with a package.json and a lock file: refused, nothing run
  for (const [cmd, why] of [['npm ci --prefix ../x', /plain relative path/], ['npm ci --prefix client/../..', /plain relative path/], ['npm ci --prefix nope', /not in the app/], ['npm ci --prefix other', /no package-lock\.json/], ['npm ci --prefix client/node_modules', /plain relative path/]]) assert.match(project.splitInstall(root, cmd).refused, why, cmd);
  assert.equal(project.splitInstall(root, 'npm ci --prefix /tmp'), null);
  assert.equal(project.splitInstall(root, 'npm ci --prefix client --registry=http://x'), null);
  fs.symlinkSync(path.join(root, 'client'), path.join(root, 'link'));
  assert.match(project.splitInstall(root, 'npm ci --prefix link').refused, /link/);
  const outside = fs.mkdtempSync(path.join(TMP, 'out-'));
  fs.writeFileSync(path.join(outside, 'package.json'), '{}'); fs.writeFileSync(path.join(outside, 'package-lock.json'), lock);
  fs.symlinkSync(outside, path.join(root, 'away'));
  assert.match(project.splitInstall(root, 'npm ci --prefix away').refused, /outside the app/);
  fs.rmSync(path.join(root, 'link')); fs.rmSync(path.join(root, 'away'));
  // the dependency files of the subfolder count for "did the dependencies change"
  fs.mkdirSync(path.join(root, '.apex'), { recursive: true });
  fs.writeFileSync(path.join(root, '.apex', 'apex.json'), JSON.stringify({ commands: { install: 'npm ci && npm ci --prefix client' } }));
  const h1 = project.lockHash(root);
  fs.writeFileSync(path.join(root, 'client', 'package-lock.json'), lock.replace('client"}', 'client", "version": "2.0.0"}'));
  assert.notEqual(project.lockHash(root), h1);
  sh(root, `git checkout -q -- client`);
  // switching to another state (the unmodified app, for the checks) keeps a node_modules no .gitignore names
  fs.mkdirSync(path.join(root, 'client', 'node_modules', 'x'), { recursive: true });
  fs.mkdirSync(path.join(root, 'node_modules', 'y'), { recursive: true });
  fs.writeFileSync(path.join(root, 'stray.txt'), 'x');
  const stock = sh(root, 'git rev-parse HEAD').trim();
  sh(root, `git checkout -q -b live && echo m > m.txt && git add m.txt && ${G} commit -qm mod`);
  await project.atState(root, stock, async () => assert.ok(!fs.existsSync(path.join(root, 'm.txt'))));
  assert.ok(fs.existsSync(path.join(root, 'client', 'node_modules', 'x')) && fs.existsSync(path.join(root, 'node_modules', 'y')), 'dependencies kept');
  assert.ok(!fs.existsSync(path.join(root, 'stray.txt')), 'other untracked files still cleaned');
  if (NO_SANDBOX) return;
  // with someone else's code: each install its own download, prefetch and scripts steps, on its own folder
  sb.markUntrusted(root);
  const how = project.installRun(root, root, { order: [] }, 'npm ci && npm ci --prefix client');
  assert.deepEqual(how.steps.map((x) => x.label.replace(/ \(.*\)/, '')), ['download', 'prefetch', 'install scripts', 'download in client/', 'prefetch in client/', 'install scripts in client/']);
  assert.deepEqual(how.steps.filter((x) => 'dropOptional' in x).map((x) => x.dropOptional), [root, path.join(root, 'client')]);
  assert.match(how.steps[3].argv.join(' '), /npm ci --prefix client --ignore-scripts/);
  for (const bad of ['npm ci && curl x', 'npm ci && npm ci --prefix ../x', 'npm ci && go mod download', 'cd client && npm ci']) assert.throws(() => project.installRun(root, root, { order: [] }, bad), /Dependencies were not installed/, bad);
  // the subfolder's scripts step really runs there, offline: a package's install script in client/node_modules
  if (spawnSync('npm', ['--version']).status !== 0) return;
  const d = path.join(root, 'client', 'node_modules', 'thing');
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'thing', version: '1.0.0', scripts: { install: 'node -e "require(\'fs\').writeFileSync(\'../../built.txt\', \'ok\')"' } }));
  fs.writeFileSync(path.join(root, 'client', 'package.json'), JSON.stringify({ name: 'client', dependencies: { thing: '1.0.0' } }));
  const one = project.installRun(root, root, { order: [] }, 'npm ci --prefix client');
  const log = path.join(root, '.apex', 'logs', 'install.log');
  fs.mkdirSync(path.dirname(log), { recursive: true });
  const r = await project.runInstallSteps({ steps: [one.steps[2]] }, { cwd: root, timeoutMs: 120000, logFile: log });
  assert.equal(r.code, 0, fs.readFileSync(log, 'utf8'));
  assert.equal(fs.readFileSync(path.join(root, 'client', 'built.txt'), 'utf8'), 'ok');
});

test('npm install and npm ci are refused before running npm when an app has dependencies and no lock file', () => {
  // 1. Dependencies in package.json, no lock file -> refused with guidance
  const unlocked = fs.mkdtempSync(path.join(TMP, 'no-lock-'));
  fs.writeFileSync(path.join(unlocked, 'package.json'), JSON.stringify({ name: 'nvm-like', devDependencies: { eslint: '^9.0.0' } }));
  for (const cmd of ['npm install', 'npm ci', 'npm ci --no-audit']) {
    const s = project.splitInstall(unlocked, cmd);
    assert.ok(s && s.refused, `${cmd} should be refused without a lock file`);
    assert.match(s.refused, /no package-lock\.json/);
    assert.match(s.refused, /modjolt config install ""/);
    assert.match(s.refused, /modjolt continue/);
    assert.equal(s.fetch, undefined);
  }
  // 2. Dependencies in package.json WITH package-lock.json (or npm-shrinkwrap.json) -> allowed as before
  const locked = fs.mkdtempSync(path.join(TMP, 'with-lock-'));
  fs.writeFileSync(path.join(locked, 'package.json'), JSON.stringify({ name: 'locked', dependencies: { x: '^1.0.0' } }));
  fs.writeFileSync(path.join(locked, 'package-lock.json'), JSON.stringify({ name: 'locked', lockfileVersion: 3, packages: {} }));
  assert.deepEqual(project.splitInstall(locked, 'npm install'), { fetch: 'npm ci --ignore-scripts', scripts: 'npm rebuild', pm: 'npm' });
  assert.deepEqual(project.splitInstall(locked, 'npm ci'), { fetch: 'npm ci --ignore-scripts', scripts: 'npm rebuild', pm: 'npm' });
  assert.deepEqual(project.splitInstall(locked, 'npm ci --no-audit'), { fetch: 'npm ci --no-audit --ignore-scripts', scripts: 'npm rebuild', pm: 'npm' });
  // 3. No dependencies at all and no lock file -> allowed as before
  const empty = fs.mkdtempSync(path.join(TMP, 'no-deps-'));
  fs.writeFileSync(path.join(empty, 'package.json'), JSON.stringify({ name: 'bare', dependencies: {}, devDependencies: {} }));
  assert.deepEqual(project.splitInstall(empty, 'npm install'), { fetch: 'npm install --ignore-scripts --no-package-lock', scripts: 'npm rebuild', pm: 'npm' });
  assert.deepEqual(project.splitInstall(empty, 'npm ci'), { fetch: 'npm install --ignore-scripts --no-package-lock', scripts: 'npm rebuild', pm: 'npm' });
});
