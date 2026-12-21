// Project state. Everything ModJolt knows lives in <app>/.apex, which is its own
// small git repo: every finished operation is one commit there, so undo and
// rollback are plain history, and backing up or sharing a set-up is a push.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { languageCommands } from './languages.mjs';
import { ApexError, execLogged, git, listFiles, readJson, run, secs, sha256, shell, tail, writeJson } from './util.mjs';
import { markUntrusted, noSandboxWhy, prefetchHome, safeEnv, sandboxKind, sandboxed, taintedProject, zoneEnv } from './sandbox.mjs';
import { failedDownloader, prefetch } from './prefetch.mjs';
import { DRIVER, Refusal, parseLockCommand, readLock } from './pylock.mjs';
import { pickPython } from './pyseal.mjs';

export const LIVE = 'apex/live';
export const NEXT = 'apex/next';
export const ID_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** The apps folder versions before the rename used by default. */
export const legacyHomes = () => [path.join(os.homedir(), 'apex')];
// ~/apex counts as an earlier ModJolt installation only on ModJolt's own evidence: its approvals record,
// or an app copy in its project format (.apex/apex.json). A folder of that name made by anything else is
// never taken over.
function ourLegacyHome(d) {
  try {
    if (fs.existsSync(path.join(d, '.approvals.json'))) return true;
    return fs.readdirSync(d).some((n) => fs.existsSync(path.join(d, n, '.apex', 'apex.json')));
  } catch { return false; }
}
// Where app copies, exports and approvals live: MODJOLT_HOME, or APEX_HOME as set for versions before the
// rename; else ~/modjolt, except on a machine whose earlier installation already keeps them in ~/apex
// (and has no ~/modjolt yet): there they stay, so existing apps, approvals and links keep working. Nothing is moved.
export const apexHome = () => {
  if (process.env.MODJOLT_HOME) return process.env.MODJOLT_HOME;
  if (process.env.APEX_HOME) return process.env.APEX_HOME;
  const fresh = path.join(os.homedir(), 'modjolt');
  const old = legacyHomes()[0];
  return !fs.existsSync(fresh) && ourLegacyHome(old) ? old : fresh;
};
export const adir = (root) => path.join(root, '.apex');
export const modDir = (root, id) => path.join(adir(root), 'mods', id);
export const patchFile = (root, id) => path.join(modDir(root, id), 'patch.diff');
export const opFile = (root) => path.join(adir(root), 'op.json');

export function findRoot(cwd = process.cwd()) {
  let d = path.resolve(cwd);
  for (;;) {
    if (fs.existsSync(path.join(d, '.apex', 'apex.json'))) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
}

export function requireRoot() {
  const root = findRoot();
  if (!root) {
    throw new ApexError(
      'This folder is not a ModJolt project.',
      'modjolt get <github-url | owner/repo | app name>   (or `modjolt init` inside an existing clone)',
    );
  }
  return root;
}

export const loadCfg = (root) => readJson(path.join(adir(root), 'apex.json'));
export const saveCfg = (root, cfg) => { writeJson(path.join(adir(root), 'apex.json'), cfg); rememberCopy(root); };

// Every app copy ModJolt keeps, wherever it is (a copy made inside the folder Claude Code was started in is not
// under the ModJolt home), so `modjolt updates` and the session-start note can find each one.
const copiesFile = () => path.join(apexHome(), '.copies.json');
export function rememberCopy(root) {
  try {
    const f = copiesFile();
    const known = readJson(f, { copies: [] });
    const abs = path.resolve(root);
    if (known.copies.includes(abs)) return;
    known.copies.push(abs);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    writeJson(f, known);
  } catch { /* a read-only home: nothing remembered */ }
}
/** Copies that still exist: those remembered, and any copy directly inside the ModJolt home. */
export function knownCopies() {
  const known = readJson(copiesFile(), { copies: [] }).copies;
  let inHome = [];
  try { inHome = fs.readdirSync(apexHome()).map((d) => path.join(apexHome(), d)); } catch { /* no home yet */ }
  return [...new Set([...known, ...inHome])].filter((d) => fs.existsSync(path.join(d, '.apex', 'apex.json')));
}

export function checkId(id) {
  if (!id || !ID_RE.test(id)) {
    throw new ApexError(`"${id}" is not a valid mod name. Use lower-case letters, digits and dashes, e.g. monitors-from-file.`);
  }
  return id;
}

/**
 * A mod whose code was taken from the working copy while someone else's code could write it (saved,
 * or repaired during an update): what is in it may not all be the user's. It is not run with the
 * user's rights until a person approves exactly this content (modjolt approve); every later change asks again.
 */
export const unreviewed = (root, mod) => !!mod?.review?.since && !(mod.review.by && (mod.review.by === 'person' || (mod.review.by === 'simulated' && process.env.MODJOLT_OPERATOR_SIMULATION === '1')) && mod.review.hash === ownContentHash(root, mod.id));
/** Mark mods whose code was just taken from a working copy someone else's code could write. */
export function tookFromWorkingCopy(root, ids) {
  if (!taintedProject(root)) return;
  for (const id of ids) {
    const m = loadMod(root, id);
    m.review = { since: new Date().toISOString() };
    saveMod(root, m);
  }
}
/** The content of a mod as approved: every file of it but its record. */
export function ownContentHash(root, id) {
  const d = modDir(root, id);
  return sha256(listFiles(d).filter((f) => f !== 'mod.json').map((f) => `${f}\0${fs.readFileSync(path.join(d, f)).toString('base64')}`).join('\n'));
}

export function loadMod(root, id) {
  const f = path.join(modDir(root, id), 'mod.json');
  if (!fs.existsSync(f)) throw new ApexError(`There is no mod called "${id}".`, 'modjolt status');
  const mod = readJson(f);
  mod.checks ||= [];
  mod.requires = (mod.requires || []).map((r) => (typeof r === 'string' ? { id: r } : r));
  mod.proven ||= {};
  return mod;
}

export const saveMod = (root, mod) => writeJson(path.join(modDir(root, mod.id), 'mod.json'), mod);

export function readIntent(root, id) {
  try { return fs.readFileSync(path.join(modDir(root, id), 'intent.md'), 'utf8').trim(); } catch { return ''; }
}

export const headSha = (root, ref = 'HEAD') => git(root, ['rev-parse', ref]).out.trim();
export const treeSha = (root) => git(root, ['rev-parse', 'HEAD^{tree}']).out.trim();
export const isDirty = (root) => git(root, ['status', '--porcelain']).out.trim() !== '';

/** One commit in .apex per finished operation. Also pins the app commits it points at. */
export function snapshot(root, cfg, message) {
  cfg.live = headSha(root);
  saveCfg(root, cfg);
  const a = adir(root);
  git(a, ['add', '-A']);
  const r = git(a, ['commit', '-q', '-m', message], { ok: true });
  const sha = headSha(a);
  if (r.code === 0) git(root, ['update-ref', `refs/apex/snap/${sha.slice(0, 12)}`, cfg.live]);
  return sha;
}

export function logEvent(root, rec) {
  try {
    fs.appendFileSync(path.join(adir(root), 'log.jsonl'), JSON.stringify({ t: new Date().toISOString(), ...rec }) + '\n');
  } catch { /* the log must never break a command */ }
}

// ---- dependency installs: only when the lockfiles really changed ----------

const LOCKFILES = [
  'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lockb', 'bun.lock', 'package.json',
  'requirements.txt', 'poetry.lock', 'uv.lock', 'Pipfile.lock', 'pyproject.toml', 'pdm.lock', 'pylock.toml',
  'go.sum', 'Cargo.lock', 'Gemfile.lock', 'composer.lock',
];

export function lockHash(root) {
  // and the files a python-lock install command names (requirements/prod.txt, say)
  const inst = readJson(path.join(adir(root), 'apex.json'), {})?.commands?.install || '';
  const named = parseLockCommand(inst)?.files || [];
  // and the dependency files of a subfolder an npm install names (`npm ci --prefix client`, F-E002)
  for (const m of inst.matchAll(/(?:^|\s)--prefix(?:=|\s+)([\w.-]+(?:\/[\w.-]+)*)/g)) {
    if (!m[1].split('/').includes('..')) named.push(...['package.json', 'package-lock.json', 'npm-shrinkwrap.json'].map((f) => `${m[1]}/${f}`));
  }
  const have = [...new Set([...LOCKFILES, ...named])].filter((f) => fs.existsSync(path.join(root, f)));
  if (!have.length) return '';
  return git(root, ['hash-object', '--', ...have]).out.trim().split('\n').join('.');
}

/** A plain sentence when the app asks for a newer Node than the one running, else ''. */
export function engineNote(root) {
  const want = readJson(path.join(root, 'package.json'), {}).engines?.node;
  const m = typeof want === 'string' && want.match(/>=\s*(\d+)(?:\.(\d+))?/);
  if (!m) return '';
  const [maj, min] = process.versions.node.split('.').map(Number);
  const low = maj < Number(m[1]) || (maj === Number(m[1]) && min < Number(m[2] || 0));
  return low ? `this version of the app asks for Node ${want}; this machine runs ${process.versions.node}. It may work, but the app's authors do not support it.` : '';
}

// ---- the Node an app asks for (engines.node, devEngines.runtime): a simple range check -----------------

const ver = (v) => { const m = String(v).match(/^v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?$/); if (!m) return null; const n = m.slice(1).map((x) => (x === undefined || /[xX*]/.test(x) ? null : Number(x))); return n; };
const cmp = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; return 0; };
/** Whether version (x.y.z) satisfies range; null when the range is not one this simple check reads
 *  (only ^, ~, >=, >, <=, <, =, plain or x versions, spaces for "and", || for "or"). */
export function nodeSatisfies(range, version) {
  const v = version.split('.').map(Number);
  if (typeof range !== 'string' || !range.trim() || v.length !== 3 || v.some(Number.isNaN)) return null;
  let any = false;
  for (const alt of range.replace(/(>=|<=|>|<|=|\^|~)\s+(?=\d)/g, '$1').split('||')) {
    const parts = alt.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return null;
    let all = true;
    for (const p of parts) {
      const m = p.match(/^(\^|~|>=|<=|>|<|=)?(.+)$/);
      const n = m && ver(m[2]);
      if (!n || (n[0] === null && n.slice(1).some((x) => x !== null)) || (n[1] === null && n[2] !== null)) return null;
      const op = m[1] || '';
      const lo = n.map((x) => x ?? 0);
      // the first version past a partial or caret/tilde range
      const bump = (i) => { const u = [...lo]; u[i] += 1; for (let j = i + 1; j < 3; j++) u[j] = 0; return u; };
      const fixed = n.filter((x) => x !== null).length;
      let ok;
      if (n[0] === null) ok = true;
      else if (op === '>=') ok = cmp(v, lo) >= 0;
      else if (op === '<') ok = cmp(v, lo) < 0;
      else if (op === '>') ok = fixed === 3 ? cmp(v, lo) > 0 : cmp(v, bump(fixed - 1)) >= 0;
      else if (op === '<=') ok = fixed === 3 ? cmp(v, lo) <= 0 : cmp(v, bump(fixed - 1)) < 0;
      else if (op === '^') ok = cmp(v, lo) >= 0 && cmp(v, bump(lo[0] > 0 || fixed === 1 ? 0 : lo[1] > 0 || fixed === 2 ? 1 : 2)) < 0;
      else if (op === '~') ok = cmp(v, lo) >= 0 && cmp(v, bump(fixed === 1 ? 0 : 1)) < 0;
      else ok = cmp(v, lo) >= 0 && cmp(v, fixed === 3 ? lo : bump(fixed - 1)) <= (fixed === 3 ? 0 : -1);
      if (!ok) all = false;
    }
    if (all) any = true;
  }
  return any;
}

/** The app asks for a Node this machine does not run, in a range this check reads for certain: a sentence, else ''. */
export function nodeMismatch(root, version = process.versions.node) {
  const pkg = readJson(path.join(root, 'package.json'), {}) || {};
  const asks = [];
  // engines.node only stops an install where the package manager enforces it (engine-strict); otherwise npm only warns: nodeAdvice
  let strict = false;
  try { strict = /^\s*engine-strict\s*=\s*true\s*$/m.test(fs.readFileSync(path.join(root, '.npmrc'), 'utf8')); } catch { /* no .npmrc */ }
  if (strict && typeof pkg.engines?.node === 'string') asks.push(['engines.node', pkg.engines.node]);
  // devEngines.runtime: one entry or a list; one that only warns (onFail warn or ignore) does not stop anything
  const rt = pkg.devEngines?.runtime;
  for (const e of Array.isArray(rt) ? rt : rt ? [rt] : []) {
    if (e?.name === 'node' && typeof e.version === 'string' && !['warn', 'ignore'].includes(e.onFail)) asks.push(['devEngines.runtime', e.version]);
  }
  for (const [where, range] of asks) {
    if (nodeSatisfies(range, version) === false) return `this app's package.json (${where}) asks for Node ${range}; this machine runs Node ${version}`;
  }
  return '';
}

/** Advisory Node requirements never stop the install. */
export function nodeAdvice(root, version = process.versions.node) {
  const pkg = readJson(path.join(root, 'package.json'), {}) || {};
  const range = pkg.engines?.node;
  if (typeof range === 'string') {
    return nodeSatisfies(range, version) === false && !nodeMismatch(root, version)
      ? `this app's package.json (engines.node) asks for Node ${range}; this machine runs Node ${version}. Installing anyway, as npm does; if the install or the app fails, use a Node in that range` : '';
  }
  const runtime = pkg.devEngines?.runtime;
  if ((Array.isArray(runtime) ? runtime : [runtime]).some((e) => e?.name === 'node' && typeof e.version === 'string')) return '';
  for (const file of ['.nvmrc', '.node-version']) {
    let pin;
    try { pin = fs.readFileSync(path.join(root, file), 'utf8').trim(); } catch { continue; }
    // The first file wins, even when it names an alias we cannot resolve.
    if (!/^v?\d+(?:\.\d+){0,2}$/.test(pin) || nodeSatisfies(pin, version) !== false) return '';
    return `Installing anyway, although ${file} asks for Node ${pin} and this machine runs Node ${version}.`;
  }
  return '';
}

function onPath(name) {
  if (process.env.PATH === undefined) return false;
  const windows = process.platform === 'win32';
  const endings = windows ? (process.env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  for (const dir of process.env.PATH.split(path.delimiter)) {
    for (const ending of endings) {
      const file = path.join(windows ? dir.replace(/^"(.*)"$/, '$1') : dir, name + ending);
      try {
        if (!fs.statSync(file).isFile()) continue;
        fs.accessSync(file, windows ? fs.constants.F_OK : fs.constants.X_OK);
        return true;
      } catch { /* missing or not executable: try the next candidate */ }
    }
  }
  return false;
}

// yarn as the project itself pins it (a copy inside the repo, or through corepack), so it need not be installed
function yarnInstall(root) {
  let rc = '';
  try { rc = fs.readFileSync(path.join(root, '.yarnrc.yml'), 'utf8'); } catch { /* classic yarn */ }
  const pinned = (rc.match(/^yarnPath:\s*(\S+)/m) || [])[1];
  // read the pinned copy when it runs: a newer release pins a newer yarn under another file name
  if (pinned && fs.existsSync(path.join(root, pinned))) return `node "$(sed -n 's/^yarnPath: *//p' .yarnrc.yml)" install --immutable`;
  const haveYarn = onPath('yarn');
  if (rc || !haveYarn) return rc ? `${haveYarn ? 'yarn' : 'corepack yarn'} install --immutable` : 'corepack yarn install --frozen-lockfile';
  return 'yarn install --frozen-lockfile';
}

/** The first python3 on PATH that lives outside the home folder (the sandbox opens those), else /usr/bin/python3. */
export function readablePython() {
  const home = (() => { try { return fs.realpathSync(os.homedir()); } catch { return os.homedir(); } })();
  for (const d of (process.env.PATH || '').split(':')) {
    if (!d) continue;
    try {
      const r = fs.realpathSync(path.join(d, 'python3'));
      const rel = path.relative(home, r);
      if (fs.statSync(r).isFile() && (rel.startsWith('..') || path.isAbsolute(rel))) return path.join(d, 'python3');
    } catch { /* not there */ }
  }
  return '/usr/bin/python3';
}

/** The commands a Python app declares (pyproject [project.scripts], setup.cfg or setup.py console_scripts), in order. */
export function pythonScripts(root) {
  const read = (f) => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return ''; } };
  const names = [];
  const py = read('pyproject.toml').match(/^\[project\.scripts\]\s*\n([\s\S]*?)(?=^\[|(?![\s\S]))/m);
  if (py) for (const m of py[1].matchAll(/^\s*"?([A-Za-z0-9._-]+)"?\s*=/gm)) names.push(m[1]);
  const cfg = read('setup.cfg').match(/^console_scripts\s*=\s*\n((?:[ \t]+\S.*\n?)+)/m);
  if (cfg) for (const m of cfg[1].matchAll(/^\s+([A-Za-z0-9._-]+)\s*=/gm)) names.push(m[1]);
  const sp = read('setup.py').match(/['"]console_scripts['"]\s*:\s*\[([^\]]*)\]/);
  if (sp) for (const m of sp[1].matchAll(/['"]\s*([A-Za-z0-9._-]+)\s*=/g)) names.push(m[1]);
  return [...new Set(names)];
}

export function guessCommands(root) {
  const has = (f) => fs.existsSync(path.join(root, f));
  const c = {};
  const py = has('pyproject.toml') || has('setup.py') || has('requirements.txt');
  // a Python app that also carries a package.json (front-end assets) is still a Python app
  const pyFirst = py && (!has('package.json') || has('manage.py') || has('uv.lock') || has('poetry.lock') || has('pdm.lock') || has('pylock.toml'));
  // the pnpm that package.json's packageManager names, through Corepack when pnpm itself is not installed
  const pmName = String(readJson(path.join(root, 'package.json'), {})?.packageManager || '').split('@')[0];
  const pnpm = pmName === 'pnpm' && !onPath('pnpm') && onPath('corepack') ? 'corepack pnpm' : 'pnpm';
  const nodeInstall = has('pnpm-lock.yaml') ? `${pnpm} install --frozen-lockfile`
    : has('yarn.lock') ? yarnInstall(root)
    : has('bun.lockb') || has('bun.lock') ? 'bun install --frozen-lockfile'
    // lock files often do not fit another machine (optional platform packages): fall back without rewriting the lock
    : has('package-lock.json') ? 'npm ci || npm install --no-package-lock'
    // no lock file: the package manager package.json names (npm would install a different tree, or fail on workspace: specs)
    : pmName === 'bun' ? 'bun install'
    : pmName === 'pnpm' ? `${pnpm} install`
    : has('package.json') ? 'npm install' : null;
  if (pyFirst) {
    // a private environment inside .apex, so it is never part of the app or of a mod
    const uv = run(shell(), ['-c', 'command -v uv']).code === 0;
    const what = has('pyproject.toml') || has('setup.py') ? '-e .' : '-r requirements.txt';
    // another lock: read by ModJolt, installed with uv in the same two steps (pylock.mjs)
    let hashed = false;
    try { hashed = /--hash[=\s]+sha256:/.test(fs.readFileSync(path.join(root, 'requirements.txt'), 'utf8')); } catch { /* none */ }
    const lockFile = ['poetry.lock', 'pdm.lock', 'pylock.toml'].find(has) || (hashed ? 'requirements.txt' : null);
    c.install = has('uv.lock') && uv ? 'UV_PROJECT_ENVIRONMENT=.apex/venv uv sync --frozen'
      : lockFile && uv ? `python-lock ${lockFile}`
      // a Python the isolated steps can read: never uv's own under the home folder (blocked.mjs "unreadable Python")
      : uv ? `uv venv -q --clear -p ${quoteArg(readablePython())} .apex/venv && uv pip install -q -p .apex/venv/bin/python ${what}`
      : `python3 -m venv .apex/venv && .apex/venv/bin/pip install -q ${what}`;
    c.hints = ['Python runs from the private environment: .apex/venv/bin/python'];
    // a command-line app: its own command from the private environment (the first one it declares), so `use --link`
    // works without the person working out how the copy starts
    const script = pythonScripts(root)[0];
    if (script) c.run = path.join(root, '.apex', 'venv', 'bin', script);
    if (nodeInstall) c.hints.push(`the app also has front-end packages (package.json). If its pages need them, add to the install: && (${nodeInstall})`);
  } else if (nodeInstall) c.install = nodeInstall;
  else if (has('go.mod') && !has('vendor/modules.txt')) c.install = 'go mod download';
  else if (has('Cargo.toml')) c.install = 'cargo fetch';
  if (has('package.json') && !pyFirst) {
    const s = readJson(path.join(root, 'package.json'), {}).scripts || {};
    if (s.test) c.test = 'npm test';
    c.hints ||= [];
    const pkg = readJson(path.join(root, 'package.json'), {});
    const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin && Object.values(pkg.bin)[0];
    if (bin) c.run = `node ${path.join(root, bin)}`;
    // a yarn project's start script calls yarn, which is often not installed: corepack (part of Node) runs it, as for the install
    else if (s.start) c.run = has('yarn.lock') && !onPath('yarn') ? `cd ${root} && corepack yarn start` : `cd ${root} && npm start`;
    if (s.build) c.hints.push(`package.json has a build script (${String(s.build).slice(0, 60)}). If the app must be built before it runs: modjolt config build "npm run build"`);
    if (/&&/.test(s.test || '')) c.hints.push('the test script chains several suites with &&; a failure in the first hides the rest. Consider: modjolt config test "<suite one>; <suite two>"');
  } else if (has('go.mod')) {
    c.test = 'go test ./...';
    // every program of the app, built once into ModJolt's build folder
    c.build = 'go build -o "$MODJOLT_BUILD/" ./...';
    c.hints = ['checks should run the built program from "$MODJOLT_BUILD/<name>" instead of building it themselves'];
    const modName = ((fs.readFileSync(path.join(root, 'go.mod'), 'utf8').match(/^module\s+(\S+)/m) || [])[1] || '').split('/').filter((x) => !/^v\d+$/.test(x)).pop();
    // a program at the top of the module is built under the module's name; ModJolt keeps that build current
    if (modName && fs.readdirSync(root).some((f) => f.endsWith('.go') && /^package main\b/m.test(fs.readFileSync(path.join(root, f), 'utf8')))) c.run = path.join(root, '.apex', 'build', modName);
  } else if (has('Cargo.toml')) {
    // one target folder for build and tests, so dependencies are compiled once
    // the optimised program: what is checked is exactly what the user then runs
    // offline, and with a lock file exactly its versions (a build never fetches or re-resolves)
    const locked = has('Cargo.lock') ? ' --locked' : '';
    c.build = `cargo build --release --offline${locked} --target-dir "$MODJOLT_BUILD/target"`;
    c.test = `cargo test --release --offline${locked} --target-dir "$MODJOLT_BUILD/target"`;
    const cargo = fs.readFileSync(path.join(root, 'Cargo.toml'), 'utf8');
    // the program's name: a [[bin]] entry when there is one, otherwise the package name
    const name = (cargo.match(/^\[\[bin\]\][\s\S]*?^name\s*=\s*"([^"]+)"/m) || cargo.match(/^\[package\][\s\S]*?^name\s*=\s*"([^"]+)"/m) || [])[1];
    c.hints = [`checks should run the built program: "$MODJOLT_BUILD/target/release/${name || '<name>'}"`];
    if (name) c.run = path.join(root, '.apex', 'build', 'target', 'release', name); // ModJolt keeps that build current
  }
  else if ((c.install?.includes('.apex/venv') || /^python-lock /.test(c.install || '')) && (has('tests') || has('test'))) c.test = '.apex/venv/bin/python -m pytest -q';
  // every other language (languages.mjs)
  else if (!c.install && !py) return languageCommands(root);
  return c;
}

/**
 * Reinstall dependencies only when the dependency files differ from `before`
 * (their hash before the operation). No stored state: a manual install by the
 * user or agent can never put this out of step. Long installs report that
 * they are alive, and cannot hang forever.
 */
export const installedNow = (root, cfg) => {
  try { return fs.readFileSync(path.join(adir(root), 'installed'), 'utf8').trim() === sha256((cfg.commands?.install || '') + lockHash(root)); } catch { return false; }
};

/** Someone else's mod is in the app (imported, not made here or shipped with the tool). */
export function hasThirdParty(root, cfg) {
  // every mod in the project's records, not only the recorded order: during an import or update the
  // mods being added are applied to the tree before the order is saved, and their code is already there
  const dir = path.join(adir(root), 'mods');
  const ids = new Set([...(cfg.order || []), ...(fs.existsSync(dir) ? fs.readdirSync(dir) : [])]);
  return [...ids].some((id) => { const o = readJson(path.join(dir, id, 'mod.json'), {}).origin; return !!o && !o.firstParty; });
}

/**
 * How the dependency install runs. With someone else's mod in the app, its dependency files
 * may bring install scripts: the install runs isolated (network on, secrets and the user's own
 * caches off), its caches in the project's untrusted zone. Without one, it is the user's own
 * code: it runs as the user, with a zone no untrusted code has written.
 */
// Folders a dependency install or a build makes again, where code that ran there can stay behind
const REGENERATED = ['node_modules', '.venv', 'venv', 'target', '.gradle', 'build', 'dist', '.next', '.nuxt', '.svelte-kit', '.turbo', '.parcel-cache', 'vendor', 'site-packages'];


// What decides which programs a package manager runs or where it downloads from: a mod from someone
// else that changes any of these is not installed (no isolated install can be promised for it)
const PM_FILE = /^(\.npmrc|\.yarnrc|\.yarnrc\.yml|\.pnpmfile\.[cm]?js|bunfig\.toml)$/;
const PM_CONFIG = /(^|\/)(\.yarnrc(\.yml)?|\.npmrc|\.pnpmfile\.[cm]?js|pnpm-workspace\.yaml|bunfig\.toml|\.yarn\/(plugins|releases|patches)\/.*)$/;

// ---- the isolated install for other ecosystems: one small table --------------------------------
// Each profile: the app it is for (manifest and lock file), the recorded install command it stands in
// for, the download step (network to package hosts only; runs no code of the app or its dependencies),
// the offline step (no network), the settings every isolated build, check and test of such an app gets
// (so none can fetch), the files that steer its package manager (someone else's mod may not change
// them, and none may be planted), and what a mod may not add to its dependency files.
const quoteArg = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;
// a dependency file must stay plain text: lines a parser could read differently are refused
const ODD_CHARS = /\r(?!$)|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u0085\u2028\u2029\ufeff]/;
// a filesystem path, not a module or package name
const FS_PATH = /^\s*(\.{1,2}(\/|\\|$)|\/|~|[A-Za-z]:[\\/]|\\\\)/;

/** go.mod and go.sum lines a mod adds: no replace that points into the filesystem, go.sum lines only hashes. */
function goRisky(l, file) {
  if (ODD_CHARS.test(l)) return true;
  if (/(^|\/)go\.sum$/.test(file)) return l.trim() !== '' && !/^[^\s]+ v[^\s]+ h1:[A-Za-z0-9+/]+=*$/.test(l.trim());
  // a replace (one line, or inside a replace block) whose target is a folder: code from outside the module cache
  const arrow = l.indexOf('=>');
  return arrow >= 0 && FS_PATH.test(l.slice(arrow + 2).replace(/^\s*"/, ''));
}

const CRATES = /^(registry\+https:\/\/github\.com\/rust-lang\/crates\.io-index|sparse\+https:\/\/index\.crates\.io\/)$/;
/** Cargo.toml and Cargo.lock lines a mod adds: crates.io only; no git, other registries, patches or paths out of the app. */
function cargoRisky(l, file, app) {
  if (ODD_CHARS.test(l)) return true;
  if (/(^|\/)Cargo\.lock$/.test(file)) {
    const src = l.match(/^\s*source\s*=\s*"([^"]*)"\s*$/);
    if (src) return !CRATES.test(src[1]);
    return /source\s*=|:\/\/|git\+|path\+/.test(l);
  }
  const t = l.replace(/#.*$/, '');
  if (/^\s*\[\s*(patch|replace)\b|\.(patch|replace)\s*[.\]]|\b(git|registry|registry-index|branch|tag|rev)\s*=/.test(t)) return true;
  // a path dependency: only inside the app (its own crates); never from the rest of the machine
  for (const m of t.matchAll(/\bpath\s*=\s*["']([^"']*)["']/g)) {
    const to = path.resolve(app, path.dirname(file), m[1]);
    if (path.isAbsolute(m[1]) || /^~/.test(m[1]) || !(to === path.resolve(app) || to.startsWith(path.resolve(app) + path.sep))) return true;
  }
  return false;
}

const PYPI = /^https:\/\/(pypi\.org\/simple\/?|files\.pythonhosted\.org\/)/;
/** pyproject.toml and uv.lock lines a mod adds: PyPI only; no git, path, direct URL or index settings. */
function uvRisky(l, file) {
  if (ODD_CHARS.test(l)) return true;
  if (/(^|\/)uv\.lock$/.test(file)) {
    for (const m of l.matchAll(/[a-z][a-z0-9+.-]*:\/\/[^\s"'}]*/gi)) if (!PYPI.test(m[0])) return true;
    // the project itself ("." as a workspace member) is the only local source a lock may name
    const src = l.match(/\bsource\s*=\s*\{([^}]*)\}/);
    if (src && !/^\s*(registry\s*=\s*"https:\/\/pypi\.org\/simple\/?"|(virtual|editable)\s*=\s*"\.")\s*$/.test(src[1])) return true;
    return /\b(git|path|directory|url)\s*=/.test(l.replace(/\b(sdist|wheels)\s*=|\{\s*url\s*=\s*"https:\/\/files\.pythonhosted\.org\/[^"]*"/g, ''));
  }
  const t = l.replace(/#.*$/, '');
  // [tool.uv] settings, sources and indexes, direct references (name @ url) and keyring programs
  return /\[\s*\[?\s*tool\.uv\b|\b(git|path|url|editable|workspace)\s*=|index|find-links|keyring|insecure|no-build-isolation|@\s*[a-z+]+:/i.test(t);
}

/**
 * Whether every file uv.lock makes uv download is pinned by its content (E39: no trust on first use): each package
 * from the registry or a URL names at least one file, and every sdist and wheel carries a SHA-256, which uv checks
 * on download. A git source (pinned to a commit, never to a content hash ModJolt or uv checks for the built package),
 * or a local source outside the app, is refused. The project itself and local folders inside the app download
 * nothing. Returns why it cannot be trusted, or null.
 */
export function uvLockIntegrity(app) {
  let text;
  try { text = fs.readFileSync(path.join(app, 'uv.lock'), 'utf8'); } catch { return 'its uv.lock cannot be read'; }
  const HASH = /\bhash\s*=\s*"sha256:[0-9a-f]{64}"/;
  for (const block of text.split(/^\[\[package\]\]\s*$/m).slice(1)) {
    const body = block.split(/^\[(?!\[package\]\])/m)[0]; // (up to its sub-tables: [package.metadata] names requirements, not files)
    const name = (body.match(/^name\s*=\s*"([^"]*)"/m) || [])[1] || '?';
    const src = (body.match(/^source\s*=\s*\{([^}]*)\}/m) || [])[1];
    if (src === undefined) return `uv.lock: ${name} has no source`;
    const local = src.match(/^\s*(virtual|editable|directory|path)\s*=\s*"([^"]*)"\s*$/);
    if (local) {
      if (path.isAbsolute(local[2]) || local[2].split(/[\\/]/).includes('..')) return `uv.lock: ${name} is taken from a folder outside the app (${local[2]})`;
      continue;
    }
    if (/^\s*git\s*=/.test(src)) return `uv.lock: ${name} comes from git, which pins a commit, not the content of the files installed (no hash to check them against)`;
    if (!/^\s*(registry|url)\s*=\s*"https:\/\/[^"]*"\s*$/.test(src)) return `uv.lock: ${name} has a source ModJolt does not know (${src.trim().slice(0, 80)})`;
    const files = [];
    const sdist = body.match(/^sdist\s*=\s*(\{[^}]*\})/m);
    if (sdist) files.push(sdist[1]);
    const wheels = body.match(/^wheels\s*=\s*\[([\s\S]*?)^\]/m) || body.match(/^wheels\s*=\s*\[(.*)\]\s*$/m);
    if (wheels) files.push(...(wheels[1].match(/\{[^}]*\}/g) || []));
    if (!files.length) return `uv.lock: ${name} names no file with a hash to download`;
    const bare = files.find((f) => !HASH.test(f));
    if (bare) return `uv.lock: a file of ${name} has no SHA-256 (${(bare.match(/url\s*=\s*"([^"]*)"/) || [, 'its sdist'])[1].split('/').pop().slice(0, 80)}); ModJolt does not trust a download by its version alone`;
  }
  return null;
}

/** The build back end the project names ([build-system] requires), or null when it cannot be read safely. */
export function buildRequires(app) {
  let text;
  try { text = fs.readFileSync(path.join(app, 'pyproject.toml'), 'utf8'); } catch { return null; }
  const sec = text.match(/^\[build-system\]\s*$([\s\S]*?)(?=^\[|$(?![\s\S]))/m);
  // no [build-system]: the legacy default every installer uses
  if (!sec) return ['setuptools>=40.8.0'];
  const req = sec[1].match(/^requires\s*=\s*\[([\s\S]*?)\]/m);
  if (!req) return ['setuptools>=40.8.0'];
  const items = [...req[1].replace(/#.*$/gm, '').matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => (m[1] ?? m[2]).trim());
  // a name with versions only: no markers, URLs or local paths (pip and uv would fetch those from anywhere)
  const ok = /^[A-Za-z0-9][A-Za-z0-9._-]*(\[[A-Za-z0-9._,-]+\])?\s*((~=|==|!=|<=|>=|<|>)\s*[\w.*+!-]+\s*,?\s*)*$/;
  return items.every((x) => ok.test(x)) ? items : null;
}

// The app's own Go workspace (go.work at its root), used only when every module it names lies inside the app:
// a workspace that reaches outside it would build code that is not the app's. 'off' otherwise, as before.
export function goWork(app) {
  const file = path.join(app, 'go.work');
  let src = '';
  try { src = fs.readFileSync(file, 'utf8'); } catch { return 'off'; }
  const dirs = [];
  const block = src.match(/^\s*use\s*\(([^)]*)\)/m);
  if (block) dirs.push(...block[1].split('\n').map((l) => l.replace(/\/\/.*$/, '').trim()).filter(Boolean));
  for (const m of src.matchAll(/^\s*use\s+([^\s(][^\s]*)\s*$/gm)) dirs.push(m[1]);
  if (!dirs.length || /^\s*replace\b[^\n]*=>\s*\.{0,2}\//m.test(src)) return 'off';
  const root = path.resolve(app);
  for (const d of dirs) {
    const abs = path.resolve(app, d.replace(/^"|"$/g, ''));
    if (abs !== root && !abs.startsWith(root + path.sep)) return 'off';
  }
  return file;
}
const shq = (v) => (v === 'off' ? 'off' : `'${String(v).replace(/'/g, `'\\''`)}'`);

const PROFILES = [
  {
    id: 'go', name: 'Go', manifest: 'go.mod', lock: 'go.sum',
    install: /^go mod download$/,
    // the module cache, checked against go.sum and the public checksum database (never switched off);
    // no Go toolchain is downloaded, no workspace file or user setting is read
    // (-modcacherw: the zone holding the module cache can be emptied again; Go makes it read-only otherwise)
    fetch: (root) => `GOENV=off GOWORK=${shq(goWork(root))} GOTOOLCHAIN=local GOFLAGS="-mod=readonly -modcacherw" GOPROXY=https://proxy.golang.org,direct GOSUMDB=sum.golang.org GONOSUMDB= GONOSUMCHECK= GOPRIVATE= GONOPROXY= GOINSECURE= go mod download`,
    offline: (root) => `GOENV=off GOWORK=${shq(goWork(root))} GOTOOLCHAIN=local GOFLAGS="-mod=readonly -modcacherw" GOPROXY=off go mod verify`,
    env: (app) => ({ GOENV: 'off', GOWORK: goWork(app), GOTOOLCHAIN: 'local', GOPROXY: 'off', GOFLAGS: `${fs.existsSync(path.join(app, 'vendor', 'modules.txt')) ? '-mod=vendor' : '-mod=readonly'} -modcacherw` }),
    config: /(^|\/)(go\.work|go\.work\.sum|go\.env)$/,
    deps: /(^|\/)(go\.mod|go\.sum)$/,
    risky: goRisky,
  },
  {
    id: 'rust', name: 'Rust', manifest: 'Cargo.toml', lock: 'Cargo.lock',
    install: /^cargo fetch( --locked)?$/,
    // downloads the crates the lock file names, checked against its checksums; build scripts and
    // procedural macros run only when something is compiled, never here
    fetch: () => 'RUSTC_WRAPPER= CARGO_BUILD_RUSTC_WRAPPER= RUSTUP_AUTO_INSTALL=0 cargo fetch --locked',
    offline: () => 'RUSTC_WRAPPER= CARGO_BUILD_RUSTC_WRAPPER= RUSTUP_AUTO_INSTALL=0 cargo fetch --locked --offline',
    env: () => ({ CARGO_NET_OFFLINE: 'true', RUSTUP_AUTO_INSTALL: '0' }),
    config: /(^|\/)(\.cargo\/config(\.toml)?|rust-toolchain(\.toml)?)$/,
    deps: /(^|\/)(Cargo\.toml|Cargo\.lock)$/,
    risky: cargoRisky,
  },
  {
    id: 'uv', name: 'Python (uv.lock)', manifest: 'pyproject.toml', lock: 'uv.lock', tool: 'uv',
    install: /^(UV_PROJECT_ENVIRONMENT=\.apex\/venv )?uv sync --frozen( --python [0-9][\w.]*)?$/,
    // 1. the lock file's wheels only (pinned and hashed; nothing is built, so nothing runs), and the wheels
    //    of the build back end the project names, into the cache; 2. without network: the project itself
    //    and any source-only package are built from that cache
    // for the sealed copy the user runs (activate.mjs, pyseal.mjs): built for the exact interpreter ModJolt chose
    // and recorded (--python <its real path>), the app installed as a package rather than a link back to its
    // folder (--no-editable), every file copied rather than linked into the cache (--link-mode=copy)
    fetch: (app, cmd, o = {}) => {
      const py = (cmd.match(/ --python ([0-9][\w.]*)$/) || [])[1];
      const req = buildRequires(app);
      if (!req) return null;
      const p = o.python ? ` --python ${quoteArg(o.python)}` : py ? ` --python ${py}` : '';
      const lm = o.sealed ? ' --link-mode=copy' : '';
      // (a project that names no build requirements needs no back end)
      const backend = req.length ? ` && uv venv -q --allow-existing "$TMPDIR/modjolt-build-backend"${p} && uv pip install -q --no-build${lm} -p "$TMPDIR/modjolt-build-backend" ${req.map(quoteArg).join(' ')}` : '';
      return `export UV_PYTHON_DOWNLOADS=never UV_PROJECT_ENVIRONMENT=.apex/venv; uv sync --frozen --no-build --no-install-workspace${p}${lm}${backend}`;
    },
    offline: (app, cmd, o = {}) => {
      const py = (cmd.match(/ --python ([0-9][\w.]*)$/) || [])[1];
      const p = o.python ? ` --python ${quoteArg(o.python)}` : py ? ` --python ${py}` : '';
      return `UV_PYTHON_DOWNLOADS=never UV_PROJECT_ENVIRONMENT=.apex/venv uv sync --frozen --offline${p}${o.sealed ? ' --no-editable --link-mode=copy' : ''}`;
    },
    env: () => ({ UV_OFFLINE: '1', UV_PYTHON_DOWNLOADS: 'never', PIP_NO_INDEX: '1' }),
    config: /(^|\/)(uv\.toml|pip\.conf|pip\.ini|\.python-version)$/,
    deps: /(^|\/)(pyproject\.toml|uv\.lock)$/,
    risky: uvRisky,
  },
];
/** The ecosystem profile of an app (its manifest at the top of the app), or null. */
export const profileFor = (app) => PROFILES.find((p) => fs.existsSync(path.join(app, p.manifest))) || null;
/** Settings every isolated build, check and test of this app gets, so none of them can fetch. */
export const profileEnv = (app) => { const p = profileFor(app); return p ? p.env(app) : {}; };
/** Every file that steers a package manager, all ecosystems (for the sandbox's write rules). */
export const PM_CONFIG_ANY = new RegExp(`${PM_CONFIG.source}|${PROFILES.map((p) => p.config.source).join('|')}`);
/** Files that declare or pin an app's dependencies, all ecosystems. */
export const DEPENDENCY_FILE = /(^|\/)(package\.json|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|requirements[\w.-]*\.txt|pyproject\.toml|poetry\.lock|pdm\.lock|pylock(\.[\w-]+)?\.toml|uv\.lock|Pipfile(\.lock)?|go\.mod|go\.sum|Cargo\.toml|Cargo\.lock|Gemfile(\.lock)?|composer\.(json|lock))$/;
const SUPPORTED = 'npm, pnpm or Yarn (package lock), Go (go.sum), Rust (Cargo.lock), Python with uv (uv.lock) or Python from another lock (python-lock: poetry.lock, pdm.lock, pylock.toml or hashed requirements)';

/**
 * A Python app installed from poetry.lock, pdm.lock, pylock.toml or hashed requirements (pylock.mjs): the lock
 * read by ModJolt, its requirements, settings and script written to `opts.stage` (a folder no isolated step
 * can write), and the two steps that run the script. Returns { fetch, scripts, pm } or { refused }.
 */
function pythonLockSplit(root, cmd, opts = {}) {
  if (run(shell(), ['-c', 'command -v uv']).code !== 0) return { refused: 'uv is not installed on this machine (ModJolt installs Python locks with uv)' };
  let lock;
  try { lock = readLock(root, cmd, buildRequires); } catch (e) { if (e instanceof Refusal || e instanceof ApexError) return { refused: e.message }; throw e; }
  // the interpreter: the one recorded for a sealed copy, else a system Python ModJolt picks the same way
  let py = opts.python;
  if (!py) { try { py = pickPython(root, cmd).path; } catch (e) { return { refused: e.message.replace(/^the copy in use was not prepared: /, '') }; } }
  const stage = opts.stage || path.join(root, '.apex', 'tmp', 'pylock');
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(stage, { recursive: true });
  fs.writeFileSync(path.join(stage, 'modjolt-pylock.py'), DRIVER);
  writeJson(path.join(stage, 'settings.json'), {
    kind: lock.kind, files: lock.files, project: lock.project, copy: !!opts.sealed, editable: !opts.sealed,
    reqs: lock.reqs.map(({ name, version, line, hashes, sdist }) => ({ name, version, line, hashes, sdist })),
  });
  const step = (m) => `${quoteArg(py)} -I -S ${quoteArg(path.join(stage, 'modjolt-pylock.py'))} ${m} ${quoteArg(path.join(stage, 'settings.json'))}`;
  return { fetch: step('fetch'), scripts: step('offline'), pm: lock.kind };
}

const NPM_LIKE = ['npm', 'pnpm', 'yarn'];

/** Why a subfolder named by an install command (`--prefix <dir>`) cannot be installed into, or '' when it can:
 *  relative, inside the app (no `..`, no link out of it), an existing folder with a package.json. */
export function subdirProblem(root, dir) {
  const segs = dir.split('/');
  if (path.isAbsolute(dir) || segs.some((s) => s === '..' || s === '.' || s === '' || /^(\.git|\.apex|node_modules)$/.test(s))) return `the install folder "${dir}" must be a plain relative path inside the app (no "..", ".git", ".apex" or node_modules)`;
  let realRoot, real;
  try { realRoot = fs.realpathSync(root); real = fs.realpathSync(path.join(root, dir)); } catch { return `the install folder "${dir}" is not in the app`; }
  if (!real.startsWith(realRoot + path.sep) || !fs.statSync(real).isDirectory()) return `the install folder "${dir}" leads outside the app or is not a folder`;
  if (real !== path.join(realRoot, dir)) return `the install folder "${dir}" goes through a link`;
  try { if (fs.lstatSync(path.join(real, 'node_modules')).isSymbolicLink()) return `${dir}/node_modules is a link`; } catch { /* none yet */ }
  if (!fs.existsSync(path.join(real, 'package.json'))) return `the install folder "${dir}" has no package.json`;
  return '';
}

/**
 * A dependency install with someone else's code in the app, in two isolated steps:
 *   1. download: the lock file's exact versions (checked against the lock file's hashes), with https
 *      to package registries and no install scripts at all;
 *   2. scripts: the packages' own install scripts, with no network.
 * Both steps keep the sandbox's read and write limits. Returns the two commands, or null when the
 * command is not one of the package managers this split is known for (then nothing is installed).
 */
export function splitInstall(root, cmd, opts = {}) {
  const c = cmd.trim();
  if (/[;&|`]|\$\((?!sed -n 's\/\^yarnPath: \*\/\/p' \.yarnrc\.yml\))/.test(c.replace(/^npm ci \|\| npm install --no-package-lock$/, 'npm ci'))) return null;
  // Python from poetry.lock, pdm.lock, pylock.toml or hashed requirements
  if (parseLockCommand(c)) return pythonLockSplit(root, c, opts);
  // Go, Rust, Python with uv: the profile's own two steps stand in for the recorded command
  const prof = PROFILES.find((p) => p.install.test(c));
  if (prof) {
    const p = profileFor(root);
    if (p !== prof) return { refused: `the install command is for ${prof.name}, and this app has no ${prof.manifest} at its top` };
    if (!fs.existsSync(path.join(root, prof.lock))) return { refused: `this ${prof.name} app has no ${prof.lock}, so the exact versions to download are not pinned` };
    if (prof.tool && run(shell(), ['-c', `command -v ${prof.tool}`]).code !== 0) return { refused: `${prof.tool} is not installed on this machine` };
    if (prof.id === 'uv') { const why = uvLockIntegrity(root); if (why) return { refused: why }; }
    const fetch = prof.fetch(root, c, opts);
    if (!fetch) return { refused: `the build requirements in ${prof.manifest} ([build-system] requires) are not plain package names and versions` };
    return { fetch, scripts: prof.offline(root, c, opts), pm: prof.id };
  }
  // someone else's code: only the lock file's exact versions (no fallback to an unpinned install)
  if (/^npm ci \|\| npm install --no-package-lock$/.test(c)) return { fetch: 'npm ci --ignore-scripts', scripts: 'npm rebuild', pm: 'npm' };
  // a lock file in a subfolder of the app (F-E002): `npm ci --prefix <dir>`, the same two steps on that folder's lock file
  const pre = c.match(/^npm (ci|install)((?: --[\w-]+)*) --prefix(?:=| )([\w.-]+(?:\/[\w.-]+)*)\/?((?: --[\w-]+)*)$/);
  if (pre) {
    const dir = pre[3];
    const why = subdirProblem(root, dir);
    if (why) return { refused: why };
    if (!['package-lock.json', 'npm-shrinkwrap.json'].some((f) => fs.existsSync(path.join(root, dir, f)))) return { refused: `${dir}/ has no package-lock.json, so the exact versions to download are not pinned` };
    const flags = pre[1] === 'ci' ? `${pre[2]}${pre[4]}` : '';
    return { fetch: `npm ci${flags} --prefix ${dir} --ignore-scripts`, scripts: `npm rebuild --prefix ${dir}`, pm: 'npm', dir };
  }
  if (/(^|\s)--prefix\b/.test(c)) return null;
  // an app with no dependencies at all has nothing to download and needs no lock file
  const pkg = readJson(path.join(root, 'package.json'), null);
  const none = pkg && !['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].some((k) => pkg[k] && Object.keys(pkg[k]).length);
  const locked = ['package-lock.json', 'npm-shrinkwrap.json'].some((f) => fs.existsSync(path.join(root, f)));
  if (/^npm (ci|install)\b/.test(c) && none && !locked) return { fetch: 'npm install --ignore-scripts --no-package-lock', scripts: 'npm rebuild', pm: 'npm' };
  if (pkg && !none && !locked && (/^npm install\b/.test(c) || /^npm ci( --[\w-]+)*$/.test(c))) {
    return {
      refused: 'this app has no package-lock.json, so the exact versions to download are not pinned. If the app runs without its dependencies: modjolt config install "" then: modjolt continue',
      next: 'add a package-lock.json (then: modjolt install), or if the app runs without its dependencies: modjolt config install ""   then: modjolt continue   (or remove the mod)',
    };
  }
  if (/^npm install\b/.test(c)) return { fetch: 'npm ci --ignore-scripts', scripts: 'npm rebuild', pm: 'npm' };
  if (/^npm ci( --[\w-]+)*$/.test(c)) return { fetch: `${c} --ignore-scripts`, scripts: 'npm rebuild', pm: 'npm' };
  if (/^(corepack )?pnpm install( --[\w-]+)*$/.test(c)) return { fetch: `${c} --ignore-scripts`, scripts: `${c.startsWith('corepack') ? 'corepack ' : ''}pnpm rebuild`, pm: 'pnpm' };
  const yarn = c.match(/^((?:corepack )?yarn|node "\$\(sed -n 's\/\^yarnPath: \*\/\/p' \.yarnrc\.yml\)"|node \.yarn\/releases\/[\w.-]+\.cjs) install( --[\w-]+)*$/);
  if (!yarn) return null;
  const berry = /--immutable\b/.test(c) || (!/--frozen-lockfile\b/.test(c) && fs.existsSync(path.join(root, '.yarnrc.yml')));
  // Yarn 2+: fetch and link without building, then build with what was fetched
  if (berry) return { fetch: `${c} --mode=skip-build`, scripts: c, pm: 'yarn' };
  // Yarn 1: fetch into the zone's cache without scripts, then install again from that cache only.
  // Its 30-second socket timeout fails large installs on slow disks (a download waits while earlier
  // packages are written): the download step gets ten minutes per connection.
  const slow = /--network-timeout\b/.test(c) ? '' : ' --network-timeout 600000';
  return { fetch: `${c} --ignore-scripts${slow}`, scripts: `${c} --offline --force`, pm: 'yarn' };
}

// dependency sources whose code can run during the download step itself (git dependencies are built
// on fetch, exec: and file: run or link local code), and a change of the package manager itself
const RISKY_SPEC = /(git\+(ssh|https?|file)|git:\/\/|"(github|gitlab|bitbucket):|exec:|"file:|"link:|portal:|"packageManager"\s*:)/;
const REGISTRY = /^https:\/\/(registry\.npmjs\.org|registry\.yarnpkg\.com)\//;
const LOCK_SPEC = /(git\+(ssh|https?|file)|git:\/\/|(^|[\s"'@,{])(github|gitlab|bitbucket|exec|file|link|portal):|"packageManager"\s*:)/i;
const LOCK_FILE = /(^|\/)(yarn\.lock|pnpm-lock\.yaml|package-lock\.json|npm-shrinkwrap\.json|bun\.lock)$/i;
const DEP_FILE = /(^|\/)(package\.json|yarn\.lock|pnpm-lock\.yaml|package-lock\.json|npm-shrinkwrap\.json|bun\.lock)$/i;
const DEP_EXACT = /(^|\/)(package\.json|yarn\.lock|pnpm-lock\.yaml|package-lock\.json|npm-shrinkwrap\.json|bun\.lock)$/;
// what a package.json may name: a version, a range or a tag on the registry, an npm: alias of one, or the workspace
const RANGE = /^[\s\d.x*^~<>=|-]*$|^[a-z][\w.-]*$(?<!\.(tgz|tar|tar\.gz|zip))/i;
const SAFE_SPEC = (v) => RANGE.test(v) || v.startsWith('workspace:') || /^npm:(@[\w.-]+\/)?[\w.-]+(@[^\s:/\\]*)?$/.test(v) && RANGE.test(v.replace(/^npm:(@[\w.-]+\/)?[\w.-]+@?/, ''));
const DEP_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'resolutions', 'overrides'];

/**
 * A line a mod adds to a lock file that could resolve a package from anywhere but the registry. Fails closed:
 * lock files the package managers write never hold escapes, encodings, tags or split values, so any of
 * those counts as risky, and every address and protocol in the line (whatever key it is under, quoted or
 * not, however many on one line) must be the registry's.
 */
export function riskyLockLine(l) {
  if (/\r(?!$)|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u0085\u2028\u2029\ufeff]/.test(l)) return true;
  // a deprecation notice is plain text shown to the user (a plain value cannot open a mapping or list,
  // and no line before it can have left one open: those are refused below)
  if (/^\s*deprecated:\s+[^\s{[&*!|>"'?#%@`]/.test(l) && !/\s#|[{}[\]]/.test(l)) return false;
  // read the line the way YAML does: a quote opens a string only at the start of a value, a "#" outside a
  // string starts a comment. Lock files written by package managers have no comments (but whole header
  // lines), no quote in the middle of a word, and every flow mapping or list ({…}, […}) on one line; a line
  // that has any of these otherwise is refused, so nothing can be continued, or hidden, over several lines
  if (!/^\s*#/.test(l)) {
    let depth = 0; let q = ''; let prev = ' ';
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (q) { if (ch === q) { if (q === "'" && l[i + 1] === "'") { i++; continue; } q = ''; prev = ch; } continue; }
      if (ch === '"' || ch === "'") { if (!/[\s:,[{\-]/.test(prev)) return true; q = ch; continue; }
      if (ch === '#') return true;
      if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') { depth--; if (depth < 0) return true; }
      prev = ch;
    }
    if (q || depth !== 0) return true;
  }
  // a deprecation notice is text shown to the user, not a source (the whole rest of the line is that text)
  // YAML explicit keys ("? key" then ": value") and a key on one line with its value on the next
  if (/^\s*[?:](\s|$)/.test(l)) return true;
  if (/[\\]|%[0-9a-f]{2}/i.test(l) && !/@patch:[^"\s]*~builtin</.test(l)) return true;
  if (/(^|\s|[:,[{])[!&*][^\s,\]}]/.test(l.replace(/\bworkspace:[*^~]/g, 'workspace:')) && !/^\s*["']?[\w@/.-]+["']?\s*:\s*["']?[\^~<>=\d]/.test(l)) return true; // YAML tags, anchors, aliases
  if ((l.match(/"/g) || []).length % 2 || (l.match(/'/g) || []).length % 2) return true; // a value split over lines
  if (/^\s*\/\//.test(l) || /(^|[\s"'{,])(https?|git|ssh|file|ftp)\s*:\s*["']?\s*$/i.test(l)) return true;
  if (LOCK_SPEC.test(l) || /git@[\w.-]+:/.test(l) || /(^|[\s"'{,])(tarball|codeload|repo)\s*["']?\s*:/i.test(l)) return true;
  if (/[\w.-]@[\w.-]+\/[\w.-]+/.test(l.replace(/@npm:@?[\w.-]+\/[\w.-]+/g, ''))) return true; // owner/repo shorthand
  for (const m of l.matchAll(/([a-z][a-z0-9+.-]*):(?=[^\s'"])/gi)) {
    const scheme = m[1].toLowerCase();
    if (scheme === 'npm' || scheme === 'workspace') continue;
    if (scheme === 'patch' && /~builtin</.test(l)) continue;
    if (scheme === 'https' && REGISTRY.test(l.slice(m.index))) continue;
    return true;
  }
  return false;
}

/** Dependency entries of one parsed package.json, as [path, value] (overrides may nest). */
function depEntries(pkg) {
  const out = [];
  const walk = (o, at) => {
    if (typeof o === 'string') out.push([at, o]);
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, `${at}.${k}`);
    else out.push([at, String(o)]);
  };
  for (const f of DEP_FIELDS) if (pkg?.[f] !== undefined) walk(pkg[f], f);
  if (pkg?.pnpm?.overrides !== undefined) walk(pkg.pnpm.overrides, 'pnpm.overrides');
  if (pkg?.packageManager !== undefined) out.push(['packageManager', '\u0000changed']);
  return out;
}

const JSON_LOCK = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json)$/i;
/** Every package of an npm lock file (v1 to v3) as [where, resolved, version, link]. */
function lockEntries(lock) {
  const out = [];
  for (const [k, v] of Object.entries(lock?.packages || {})) if (k) out.push([`packages.${k}`, v?.resolved, v?.version, v?.link]);
  const walk = (deps, at) => { for (const [k, v] of Object.entries(deps || {})) { out.push([`${at}.${k}`, v?.resolved, v?.version, v?.link]); walk(v?.dependencies, `${at}.${k}`); } };
  walk(lock?.dependencies, 'dependencies');
  return out;
}
/** The first package of npm lock `now` that differs from `was` and does not come from the registry, or null. */
export function unsafeLock(now, was = {}) {
  const before = new Map(lockEntries(was).map((e) => [e[0], JSON.stringify(e.slice(1))]));
  for (const e of lockEntries(now)) {
    if (before.get(e[0]) === JSON.stringify(e.slice(1))) continue;
    const [at, resolved, version, link] = e;
    if (link || (resolved !== undefined && !(typeof resolved === 'string' && REGISTRY.test(resolved))) || (version !== undefined && !(typeof version === 'string' && /^[\w.+-]+$/.test(version)))) return `${at.replace(/^packages\.(node_modules\/)?/, '')}: "${String(resolved ?? version ?? 'link').slice(0, 60)}"`;
  }
  return null;
}

/** The first dependency entry of package.json `now` that differs from `was` and is not a registry version, or null. */
export function unsafeDeps(now, was = {}) {
  const before = new Map(depEntries(was));
  for (const [at, v] of depEntries(now)) {
    if (before.get(at) === v) continue;
    if (at === 'packageManager' || !SAFE_SPEC(v)) return `${at.split('.').slice(-1)[0]}: "${String(v).replace(/\u0000/, '').slice(0, 60)}"`;
  }
  return null;
}

/** Kept for the line screen of older callers and tests: any line of a dependency file a mod adds. */
export function riskyLine(l, file) {
  if (path.basename(file) !== 'package.json') return riskyLockLine(l);
  if (RISKY_SPEC.test(l) || /git@[\w.-]+:/.test(l) || /\\/.test(l)) return true;
  for (const m of l.matchAll(/"([^"]*)"\s*:\s*"([^"]*)"/g)) if (!SAFE_SPEC(m[2]) && !/^(scripts|name|description|version|main|module|types|license|author|homepage)$/.test(m[1]) && !/\s/.test(m[2])) return true;
  return false;
}

/**
 * What someone else's mods would make the package manager fetch from anywhere but the registry. Each
 * package.json a mod touches is read as JSON in the app with the mods applied and compared, entry by entry,
 * with the app before the mods (an unparsable file counts as risky); lines a mod adds to a lock file are
 * screened by riskyLockLine.
 */
export function riskyDependencyChanges(project, cfg, app = project) {
  // the files as they are in the app with the mods applied, compared with the app before them: what a
  // patch says (binary sections, renames, quoted names, odd line breaks) does not matter, only the result
  const dir = path.join(adir(project), 'mods');
  const names = [];
  for (const id of new Set([...(cfg.order || []), ...(fs.existsSync(dir) ? fs.readdirSync(dir) : [])])) {
    const m = readJson(path.join(dir, id, 'mod.json'), {});
    if (m.origin && !m.origin.firstParty) names.push(id);
  }
  const by = names.length === 1 ? `"${names[0]}"` : `someone else's mod (${names.slice(0, 3).join(', ')})`;
  // tracked, untracked and ignored alike: a package manager reads a lock file whether git ignores it or not
  const listed = [['--cached', '--others', '--exclude-standard'], ['--others', '--ignored', '--exclude-standard']]
    .flatMap((a) => git(app, ['ls-files', ...a, '-z'], { ok: true }).out.split('\0')).filter(Boolean);
  const all = [...new Set(listed)].filter((f) => !/(^|\/)(node_modules|target|vendor)\//.test(f));
  const files = [...new Set(listed)].filter((f) => DEP_FILE.test(f) && !/(^|\/)node_modules\//.test(f));
  const found = [];
  // Go, Rust and Python (uv) dependency files: every line a mod adds is screened by its profile
  for (const p of PROFILES) {
    const ci = new RegExp(p.deps.source, 'i');
    for (const file of all.filter((f) => ci.test(f))) {
      if (!p.deps.test(file)) { found.push(`a dependency file named in unusual capitals (${file}, ${by})`); continue; }
      let text;
      try { text = fs.readFileSync(path.join(app, file), 'utf8'); } catch { continue; }
      const old = cfg.base?.sha ? git(project, ['show', `${cfg.base.sha}:${file}`], { ok: true }) : null;
      const was = old?.code === 0 ? old.out : null;
      if (was === text) continue;
      if (ODD_CHARS.test(text.replace(/\r\n/g, '\n'))) { found.push(`unusual characters in ${file} (${by})`); continue; }
      const seen = new Map();
      for (const l of (was || '').split(/\r?\n/)) seen.set(l, (seen.get(l) || 0) + 1);
      for (const l of text.split(/\r?\n/)) {
        if (seen.get(l)) { seen.set(l, seen.get(l) - 1); continue; }
        if (p.risky(l, file, app)) { found.push(`"${l.trim().slice(0, 80)}" in ${file} (${by})`); break; }
      }
    }
  }
  for (const file of files) {
    // on a disk that ignores capitals, "Pnpm-Lock.yaml" is the file pnpm reads as pnpm-lock.yaml
    if (!DEP_EXACT.test(file)) { found.push(`a dependency file named in unusual capitals (${file}, ${by})`); continue; }
    let text;
    try { text = fs.readFileSync(path.join(app, file), 'utf8'); } catch { continue; }
    const old = cfg.base?.sha ? git(project, ['show', `${cfg.base.sha}:${file}`], { ok: true }) : null;
    const was = old?.code === 0 ? old.out : null;
    if (was === text) continue;
    if (path.basename(file).toLowerCase() === 'package.json' || JSON_LOCK.test(file)) {
      let now;
      try { now = JSON.parse(text); } catch { found.push(`a dependency file that cannot be read as JSON (${file}, ${by})`); continue; }
      let before = {};
      if (was !== null) { try { before = JSON.parse(was); } catch { before = {}; } }
      const bad = JSON_LOCK.test(file) ? unsafeLock(now, before) : unsafeDeps(now, before);
      if (bad) found.push(`${bad} in ${file} (${by})`);
      continue;
    }
    // line breaks and characters lock files never hold (a lone carriage return, other line separators,
    // control characters, a byte-order mark) could make a parser see lines this screen does not
    if (/\r(?!\n)|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u0085\u2028\u2029\ufeff]/.test(text)) { found.push(`unusual characters in ${file} (${by})`); continue; }
    const seen = new Map();
    for (const l of (was || '').split(/\r?\n/)) seen.set(l, (seen.get(l) || 0) + 1);
    for (const l of text.split(/\r?\n/)) {
      if (seen.get(l)) { seen.set(l, seen.get(l) - 1); continue; }
      if (riskyLockLine(l)) { found.push(`"${l.trim().slice(0, 80)}" in ${file} (${by})`); break; }
    }
  }
  return found;
}

/** Package-manager configuration in the app that git does not track (outside dependency folders). */
export function plantedConfig(where) {
  const r = git(where, ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '--no-empty-directory'], { ok: true }).out.split('\n').filter(Boolean);
  const u = git(where, ['ls-files', '--others', '--exclude-standard'], { ok: true }).out.split('\n').filter(Boolean);
  const profileConfig = new RegExp(PROFILES.map((p) => p.config.source).join('|'), 'i');
  return [...new Set([...r, ...u])].filter((f) => !/(^|\/)node_modules\//.test(f)).flatMap((f) => {
    const name = f.replace(/\/$/, '');
    if (PM_FILE.test(path.basename(name)) || profileConfig.test(name)) return [f];
    // a whole folder git ignores, listed as one entry (.cargo/, sub/): what is in it that a package manager
    // reads (dependency and build output folders are not walked; a bounded walk, the rest is not read)
    if (f.endsWith('/')) {
      const out = [];
      let budget = 20000;
      const walk = (rel, depth) => {
        let ents;
        try { ents = fs.readdirSync(path.join(where, rel), { withFileTypes: true }); } catch { return; }
        for (const e of ents) {
          if (--budget < 0 || out.length >= 5) return;
          const x = `${rel}/${e.name}`;
          if (e.isDirectory()) { if (depth < 8 && !/^(node_modules|target|\.git|vendor|\.venv|venv|site-packages|build|dist)$/.test(e.name)) walk(x, depth + 1); } else if (profileConfig.test(x)) out.push(x);
        }
      };
      walk(name, 0);
      return out;
    }
    return [];
  });
}

/** How the dependency install runs: a list of steps (argv and environment). */
export function installRun(project, where, cfg, cmd, opts = {}) {
  // someone else's mod is in the app, or its code ran here before (that never stops counting: what it
  // left may still be in the folder, or still running): the install is isolated
  if (hasThirdParty(project, cfg) || taintedProject(project)) {
    if (!sandboxKind()) throw new ApexError(`Dependencies were not installed: someone else's code is or was in this app and this machine has no sandbox to isolate the install${noSandboxWhy()}.`, 'modjolt doctor (what is missing)', 2);
    for (const id of cfg.order || []) {
      const m = readJson(path.join(adir(project), 'mods', id, 'mod.json'), {});
      if (!m.origin || m.origin.firstParty) continue;
      const pm = (m.files || []).filter((f) => PM_CONFIG_ANY.test(f));
      if (pm.length) throw new ApexError(`Dependencies were not installed: "${id}" (someone else's mod) changes the package manager's own configuration (${pm.slice(0, 3).join(', ')}), and an isolated install cannot be promised for that. Nothing ran.`, `remove it: modjolt remove ${id}   (or ask its author to leave the package manager alone)`, 2);
    }
    // a snapshot (.apex/active/<id>) keeps the app in its tree/ folder
    const app = fs.existsSync(path.join(where, 'tree', '.git')) ? path.join(where, 'tree') : where;
    const risky = riskyDependencyChanges(project, cfg, app);
    if (risky.length) throw new ApexError(`Dependencies were not installed: someone else's mod brings ${risky.slice(0, 3).join('; ')}. Code from such a source can run while dependencies are downloaded, so an isolated install cannot be promised for it. Nothing ran.`, 'remove the mod: modjolt remove <mod>   (or ask its author to use registry versions)', 2);
    const planted = plantedConfig(app);
    if (planted.length) throw new ApexError(`Dependencies were not installed: package-manager configuration that git does not track is in the app (${planted.slice(0, 3).join(', ')}). It may have been left by code that ran here. Nothing ran.`, `look at it, remove it if you did not put it there, then: modjolt install`, 2);
    // several installs (the app's top folder and a subfolder, say) joined by &&: each one a plain accepted
    // npm, pnpm or Yarn lock-file command, each run in its own two isolated steps (F-E002)
    const parts = cmd.trim().split(/\s+&&\s+/);
    const stage = path.join(where, '.apex', 'tmp', 'pylock');
    let splits = parts.map((p) => splitInstall(app, p, { ...opts, stage }));
    if (parts.length > 1 && splits.some((s) => !s || (!s.refused && !NPM_LIKE.includes(s.pm)))) splits = [null];
    const refused = splits.find((s) => s?.refused);
    if (refused) throw new ApexError(`Dependencies were not installed: with someone else's code in this app now or before, ModJolt installs only in its two isolated steps, and ${refused.refused}. Nothing ran.`, refused.next || 'fix that (or remove the mod), then: modjolt install', 2);
    // a Python app installed by pip or uv directly: nothing pins and hashes what they would fetch, and
    // building a source package or running setup.py runs its code while it downloads
    if (splits.includes(null) && /(^|\s|&&\s*)(uv (sync|pip|venv)|\S*pip3? install|python3? -m (venv|pip)|poetry install|pdm (install|sync))\b/.test(cmd)) throw new ApexError(`Dependencies were not installed: with someone else's code in this app now or before, a Python app is installed only from a lock that pins and hashes every package (uv.lock, poetry.lock, pdm.lock, pylock.toml or requirements with --hash; wheels downloaded without running anything, the rest built without network), never by pip, Poetry or PDM themselves: ${cmd}. Nothing ran.`, 'an app with a uv.lock: modjolt config install "UV_PROJECT_ENVIRONMENT=.apex/venv uv sync --frozen"; with poetry.lock, pdm.lock, pylock.toml or hashed requirements: modjolt config install "python-lock <file>"   then: modjolt install   (or remove the mod)', 2);
    if (splits.includes(null)) throw new ApexError(`Dependencies were not installed: with someone else's code in this app now or before, ModJolt installs only with ${SUPPORTED}, in its two isolated steps (a download that runs no code, then the rest without network), and this install command is not one of those: ${cmd}. Nothing ran.`, 'set one of those install commands: modjolt config install "<command>"   then: modjolt install   (or remove the mod)', 2);
    markUntrusted(project);
    const how = { steps: [] };
    for (const split of splits) {
      const npmLike = NPM_LIKE.includes(split.pm);
      const dir = split.dir ? path.join(app, split.dir) : app;
      const at = split.dir ? ` in ${split.dir}/` : '';
      const scripts = { label: `${npmLike ? 'install scripts (no network)' : `offline step (${split.pm}: no network)`}${at}`, argv: sandboxed(split.scripts, { root: where, net: false, install: true }), env: safeEnv(), dropOptional: split.pm === 'npm' ? dir : null };
      // a network failure is retried once, in the same isolated step and the same zone (what the first try
      // already downloaded and checked against the lock file is kept; nothing from any other zone is used)
      how.steps.push({ label: `${npmLike ? 'download (https to package registries, no install scripts)' : `download (${split.pm}: https to package hosts, pinned by the lock file, nothing built or run)`}${at}`, argv: sandboxed(split.fetch, { root: where, net: 'fetch', install: true }), env: safeEnv(), retryOnNetwork: true });
      // npm, pnpm, Yarn: between the two, ModJolt itself fetches what its reviewed table names, checked against pinned
      // sha256s, read-only to the scripts step, which keeps no network (prefetch.mjs; docs/SECURITY.md "Prefetch")
      if (npmLike) how.steps.push({ label: `prefetch (ModJolt only: reviewed list, pinned sha256)${at}`, run: async () => {
        const p = await prefetch(dir, { store: prefetchHome(), ...opts.prefetch });
        (how.prefetched ||= []).push(...p.report);
        Object.assign(scripts.env, p.env);
        if (p.dirs.length) scripts.argv = sandboxed(split.scripts, { root: where, net: false, install: true, readDirs: p.dirs });
        return p.report.map((l) => `${l.name} ${l.version}${l.for ? ` (for ${l.for.join(', ')})` : ''}: ${l.status}${l.sha256 ? ` sha256 ${l.sha256}` : ''}; hash source: ${l.source}\n`).join('');
      } });
      how.steps.push(scripts);
    }
    return how;
  }
  // your own app, with nothing of anyone else's in it: a python-lock install runs the same two steps, not isolated
  if (parseLockCommand(cmd)) {
    const app = fs.existsSync(path.join(where, 'tree', '.git')) ? path.join(where, 'tree') : where;
    const split = pythonLockSplit(app, cmd, { ...opts, stage: path.join(where, '.apex', 'tmp', 'pylock') });
    if (split.refused) throw new ApexError(`Dependencies were not installed: ${split.refused}. Nothing ran.`, 'fix that, then: modjolt install', 2);
    // (one step: not isolated, so not reported as the two isolated ones)
    return { steps: [{ label: 'install', argv: [shell(), '-c', `${split.fetch} && ${split.scripts}`], env: { ...process.env, ...zoneEnv(project) } }] };
  }
  return { steps: [{ label: 'install', argv: [shell(), '-c', cmd], env: { ...process.env, ...zoneEnv(project) } }] };
}

// what a package manager prints when the network, not the package, failed
export const NETWORK_ERROR = /ESOCKETTIMEDOUT|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|socket hang up|trouble with your network connection|network timeout/i;

/** Runs the steps of installRun one after another into one log; stops at the first that fails. */
export async function runInstallSteps(how, { cwd, timeoutMs, logFile }) {
  let all = '';
  let r = { code: 0 };
  const t0 = Date.now();
  const done = [];
  for (const st of how.steps) {
    const ts = Date.now();
    if (st.run) {
      // ModJolt's own code, in this process (never anything from the app); its failures are recorded, not thrown
      let text;
      try { text = await st.run(); } catch (e) { text = `${e.message}\n`; }
      r = { code: 0 };
      all += `=== ${st.label}\n${text}`;
      done.push({ label: st.label, ms: Date.now() - ts, code: 0 });
      continue;
    }
    for (let attempt = 1; ; attempt++) {
      r = await execLogged(st.argv[0], st.argv.slice(1), { cwd, env: st.env, timeoutMs: Math.max(1000, timeoutMs - (Date.now() - t0)), logFile });
      const text = fs.readFileSync(logFile, 'utf8');
      all += `${how.steps.length > 1 || attempt > 1 ? `=== ${st.label}${attempt > 1 ? ' (again, after a network error)' : ''}\n` : ''}${text}`;
      if (r.code === 0 || !st.retryOnNetwork || attempt > 1 || !NETWORK_ERROR.test(text)) break;
    }
    // npm's offline scripts step: an OPTIONAL dependency whose own script fails is dropped, as npm ci itself
    // would (a warning, the package's folder removed), and the step runs again; a required one still fails
    for (let round = 1; r.code !== 0 && st.dropOptional && round <= 3; round++) {
      const drop = optionalFailures(st.dropOptional, fs.readFileSync(logFile, 'utf8'));
      if (!drop) break;
      for (const k of drop) fs.rmSync(path.join(st.dropOptional, k), { recursive: true, force: true });
      const names = drop.map(pkgOfPath).join(', ');
      const warn = `warning: the optional ${drop.length > 1 ? 'dependencies' : 'dependency'} ${names} failed to build and ${drop.length > 1 ? 'were' : 'was'} removed, as npm does; the app is installed without ${drop.length > 1 ? 'them' : 'it'}`;
      process.stderr.write(`  ${warn}\n`);
      r = await execLogged(st.argv[0], st.argv.slice(1), { cwd, env: st.env, timeoutMs: Math.max(1000, timeoutMs - (Date.now() - t0)), logFile });
      all += `${warn}\n=== ${st.label} (again, without ${names})\n${fs.readFileSync(logFile, 'utf8')}`;
      (how.dropped ||= []).push(...drop.map(pkgOfPath));
    }
    done.push({ label: st.label, ms: Date.now() - ts, code: r.code });
    if (r.code !== 0) break;
  }
  fs.writeFileSync(logFile, all);
  return { ...r, steps: done };
}

// the package folder named by a path in node_modules: "node_modules/a/node_modules/@s/b" -> "@s/b"
const pkgOfPath = (p) => (p.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\/?$/) || [, p])[1];

/** The packages whose install script failed (npm's "npm error path …" lines), as package-lock.json keys, when every one
 *  of them is marked optional there; else null (something required failed, or the log or lock does not say). */
export function optionalFailures(root, log) {
  const paths = [...new Set([...log.matchAll(/^npm (?:error|ERR!) path (\S.*)$/gm)].map((m) => m[1].trim()))];
  if (!paths.length) return null;
  const lock = readJson(path.join(root, 'npm-shrinkwrap.json'), null) || readJson(path.join(root, 'package-lock.json'), null);
  const pkgs = lock?.packages;
  if (!pkgs || typeof pkgs !== 'object') return null;
  let realRoot;
  try { realRoot = fs.realpathSync(root); } catch { return null; }
  const keys = [];
  for (const p of paths) {
    const key = Object.keys(pkgs).filter((k) => /^node_modules\/(?:@[^/]+\/)?[^/]+(?:\/node_modules\/(?:@[^/]+\/)?[^/]+)*$/.test(k) && !k.split('/').includes('..') && (p === path.join(root, k) || p.endsWith(`/${k}`)))
      .sort((a, b) => b.length - a.length)[0];
    if (!key || pkgs[key]?.optional !== true) return null;
    // only a folder inside the app (a link planted on the way could point elsewhere)
    try { if (!fs.realpathSync(path.dirname(path.join(root, key))).startsWith(realRoot + path.sep)) return null; } catch { return null; }
    keys.push(key);
  }
  return [...new Set(keys)];
}

/** The log of the last run in a multi-step install log (after its last "=== " header): what finally failed. An
 *  optional package dropped in an earlier run is not quoted as the current error (F-C005). */
export function finalRun(log) {
  const i = log.lastIndexOf('\n=== ');
  return i >= 0 ? log.slice(i + 1) : log;
}

/** A native addon failed for want of a C/C++ compiler (or make, or Python for node-gyp): a sentence naming it and the fix, else ''. */
export function compilerNote(log) {
  if (!/Unable to detect compiler type|gyp ERR! find|not found: make|not found: (?:g\+\+|gcc|cc|c\+\+)\b|make: (?:g\+\+|gcc|cc|c\+\+): (?:No such file|Command not found)|xcrun: error: invalid active developer path/.test(log)) return '';
  const paths = [...log.matchAll(/^npm (?:error|ERR!) path (\S.*)$/gm)].map((m) => m[1].trim());
  const pkg = paths.length ? pkgOfPath(paths[paths.length - 1]) : 'a package';
  return `a native addon (${pkg}) needs a C/C++ compiler: on Debian/Ubuntu \`sudo apt install build-essential python3\`; on macOS \`xcode-select --install\``;
}

/** The offline scripts step failed for want of network: which package tried to download (where the log shows it), or ''. */
export function downloaderNote(log, how) {
  const last = how.steps.length > 1 ? log.slice(log.lastIndexOf('\n=== ') + 1) : '';
  // (error codes as Node prints them, in capitals: a stack trace's "eNotFound" is not one)
  if (!/^=== install scripts/.test(last) || !/\b(EAI_AGAIN|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH)\b|getaddrinfo|connect EPERM/.test(last)) return '';
  const dl = failedDownloader(last);
  const refused = (how.prefetched || []).filter((l) => l.status.startsWith('refused')).map((l) => `${l.name} ${l.version}: ${l.status.slice(9)}`);
  return `\n  ${dl || 'a package'} tried to download during its install script. Install scripts here have no network, and ${dl || 'what it fetches'} is not in ModJolt's reviewed download list${refused.length ? ` (refused: ${refused.join('; ')})` : ''}, so it fails closed.`;
}

export async function installIfChanged(root, cfg, before, { force = false } = {}) {
  // dependencies never installed here (a fresh copy): do it now rather than fail every check
  const never = !!cfg.commands?.install && !fs.existsSync(path.join(adir(root), 'installed'));
  if (!force && !never && lockHash(root) === before) return { ran: false };
  let cmd = cfg.commands?.install;
  if (!cmd) return { ran: false, note: force ? null : 'dependency files changed and no install command is recorded (modjolt config install "<command>")' };
  // a command that starts a file of this version which the new version no longer has
  // (yarn-4.9.2.cjs after an update to a release that pins 4.12.0): use what this version needs
  const file = (cmd.match(/^(?:node|python3?|sh|bash)\s+([^\s"'$-][^\s"'$]*)/) || [])[1]; // python3 -m …: not a file
  if (file && !path.isAbsolute(file) && !fs.existsSync(path.join(root, file))) {
    const fresh = guessCommands(root).install;
    if (fresh && fresh !== cmd) {
      cfg.commands.install = fresh;
      saveCfg(root, cfg);
      process.stderr.write(`  the install command started ${file}, which this version does not have; using: ${fresh}\n`);
      cmd = fresh;
    }
  }
  // a Node the app's own range rules out: say so now, not halfway through the install (E64)
  const node = /\b(npm|npx|pnpm|yarn|corepack|bun)\b|\.yarn(rc\.yml|\/releases)/.test(cmd) && !process.env.MODJOLT_IGNORE_NODE_RANGE ? nodeMismatch(root) : '';
  if (!node && /\b(npm|npx|pnpm|yarn|corepack|bun)\b/.test(cmd)) { const adv = nodeAdvice(root); if (adv) process.stderr.write(`  ! ${adv}\n`); }
  if (node) throw new ApexError(`Dependencies were not installed: ${node}. Nothing ran.`, 'run ModJolt with a Node in that range (with nvm, say: nvm install <version>), then: modjolt install   (to try anyway: MODJOLT_IGNORE_NODE_RANGE=1 modjolt install)', 2);
  const logFile = path.join(adir(root), 'logs', 'install.log');
  const t0 = Date.now();
  const last = () => { try { return tail(fs.readFileSync(logFile, 'utf8'), 1).slice(0, 120); } catch { return ''; } };
  const beat = setInterval(() => process.stderr.write(`  … still installing (${secs(Date.now() - t0)}) ${last()}\n`), 30000);
  const limit = Number(process.env.APEX_INSTALL_TIMEOUT || 1800);
  const dirtyBefore = new Set(git(root, ['diff', '--name-only'], { ok: true }).out.split('\n').filter(Boolean));
  const how = installRun(root, root, cfg, cmd);
  const r = await runInstallSteps(how, { cwd: root, timeoutMs: limit * 1000, logFile });
  clearInterval(beat);
  if (r.code !== 0) {
    const full = fs.readFileSync(logFile, 'utf8');
    const log = finalRun(full);
    const errs = log.split('\n').filter((l) => /\berr(or)?\b|ERR!|missing|not found|cannot/i.test(l)).slice(0, 8).join('\n');
    const hint = /^npm ci\b/.test(cmd) ? 'modjolt config install "npm install --no-package-lock"   (the app\'s lock file does not fit this machine)   then: modjolt install'
      // isolated, nothing is built while downloading: a package with no wheel for this Python stops it
      : /marked as `--no-build` but has no binary distribution/.test(log) ? 'a package has no ready-made wheel for this Python, and ModJolt never builds one while downloading. Pick a Python version it has wheels for, e.g.: modjolt config install "UV_PROJECT_ENVIRONMENT=.apex/venv uv sync --frozen --python 3.13"   then: modjolt install'
      : 'fix the install command with: modjolt config install "<command>"   then: modjolt install';
    const cc = compilerNote(log);
    const why = downloaderNote(full, how) + (cc ? `\n  ${cc}` : '');
    throw new ApexError(
      `install ${r.timedOut ? `did not finish in ${limit}s` : 'failed'} (${cmd}):${why}\n${errs || tail(log, 8)}\n  full output: ${logFile}`, hint,
    );
  }
  // An install must not change the app's own files (a rewritten lock file would
  // otherwise slip into the next mod): put back whatever it modified.
  const touched = git(root, ['diff', '--name-only'], { ok: true }).out.split('\n').filter((f) => f && !dirtyBefore.has(f));
  if (touched.length) git(root, ['checkout', '--', ...touched], { ok: true });
  // remembered together with what was installed, so the same install is not repeated
  fs.writeFileSync(path.join(adir(root), 'installed'), `${sha256(cmd + lockHash(root))}\n`);
  return { ran: true, ms: Date.now() - t0, restored: touched, steps: how.steps.length > 1 ? r.steps : [], prefetched: how.prefetched || [], dropped: how.dropped || [] };

}

// Run fn with the working tree switched to another state (the untouched release, a mod
// without its newest change). The launcher made by `modjolt use` waits while this marker
// exists, so the program the user runs never silently becomes a different version.
export const awayFile = (root) => path.join(adir(root), 'away');
// what switching states removes: files git does not track, but never an installed node_modules folder (at the top or in a
// subfolder), even where the state switched to does not list it in a .gitignore; else the app is left without its dependencies (F-E002)
export const CLEAN = ['clean', '-fdq', '-e', 'node_modules'];
export async function atState(root, sha, fn) {
  const back = git(root, ['symbolic-ref', '-q', '--short', 'HEAD'], { ok: true }).out.trim() || git(root, ['rev-parse', 'HEAD']).out.trim();
  // the marker names where to come back to: a command killed here (modjolt test stopped mid-run) leaves the
  // copy at the other state, and the next command puts it back (recoverAway) before anything reads it
  fs.writeFileSync(awayFile(root), `${process.pid}\n${back}\n`);
  git(root, ['checkout', '-q', '--detach', sha]);
  try {
    return await fn();
  } finally {
    git(root, ['reset', '-q', '--hard', 'HEAD']);
    git(root, CLEAN);
    git(root, ['checkout', '-q', back]);
    fs.rmSync(awayFile(root), { force: true });
  }
}

/** A command killed inside atState left the copy at another state (detached at the release, say).
 *  Put it back where that command came from, or report that the command is still running.
 *  Returns null (nothing to do), { busy: pid } or { restored: ref, from: sha }. */
export function recoverAway(root) {
  const f = awayFile(root);
  if (!fs.existsSync(f)) return null;
  const [pidText, backText] = fs.readFileSync(f, 'utf8').split('\n');
  const pid = Number(pidText);
  if (pid && pid !== process.pid) { try { process.kill(pid, 0); return { busy: pid }; } catch { /* gone: left behind */ } }
  const from = git(root, ['rev-parse', '--short', 'HEAD'], { ok: true }).out.trim();
  // (a marker of an earlier version names no ref: the live branch is where every command runs)
  const back = (backText || '').trim() || LIVE;
  git(root, ['reset', '-q', '--hard', 'HEAD']);
  git(root, CLEAN);
  git(root, ['checkout', '-q', back]);
  fs.rmSync(f, { force: true });
  return { restored: back, from };
}

/** The copy is where ModJolt's records say: on the live branch (or a stopped operation holds it). */
export function offLive(root) {
  if (fs.existsSync(awayFile(root))) return 'a modjolt command has it at another state';
  const on = git(root, ['symbolic-ref', '-q', '--short', 'HEAD'], { ok: true }).out.trim();
  return on === LIVE ? null : `it is ${on ? `on the branch ${on}` : `detached at ${git(root, ['rev-parse', '--short', 'HEAD'], { ok: true }).out.trim()}`}, not on ${LIVE}`;
}
