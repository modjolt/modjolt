// Checks are the contract of a mod: any shell command that exits 0 or not.
// ModJolt runs them isolated, remembers passes for the exact same tree, proves
// that they really detect the mod, and refuses to let them change quietly.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApexError, execLogged, git, listFiles, readJson, secs, sha256, shell, tail, writeJson } from './util.mjs';
import { adir, apexHome, atState, isDirty, loadMod, modDir, patchFile, treeSha } from './project.mjs';
import { buildOutputsFor, markUntrusted, noSandboxWhy, safeEnv, sandboxed, sandboxKind, taintedProject, unsandboxed, zoneDir } from './sandbox.mjs';
import { blockedAdvice, blockedWrites, leftoversBefore, retryWatcher } from './blocked.mjs';
import { userCommand } from './brand.mjs';
import { approvedHash, overlayPlanApproved } from './trust.mjs';
import { planSpec } from './overlay.mjs';
import { LABEL as VM_LABEL, vmVerdictFor } from './vm.mjs';

const DEFAULT_TIMEOUT_S = 600;
/** How long a build or check may go without progress (no output, almost no processor time) before it is stopped. */
export const stallMs = () => Math.max(2, Number(process.env.MODJOLT_STALL_S) || 300) * 1000;

/**
 * One isolated step (a build, or a check) that cannot hang without a word: stopped when it retries a write the
 * sandbox refuses, or makes no progress for stallMs(); when it fails, the refused writes it reported are named with
 * the rule that refused each one and what to do, in `diag` and at the end of its log.
 */
export async function runStep(argv, { root, cwd = root, env, logFile, timeoutMs, build = false, what = build ? 'the build' : 'the check', note = (t) => process.stderr.write(`${t}\n`) }) {
  const isolated = argv[0] !== shell();
  const outs = isolated && build ? buildOutputsFor(root) : { dirs: [], refused: [] };
  const ctx = { root: fs.realpathSync(root), cwd, zone: isolated ? zoneDir(root) : null, build, outputs: outs.dirs };
  const left = isolated && build ? leftoversBefore(root, outs) : [];
  const leftWords = left.map((l) => `${l.path} (${l.rule}${l.why && l.why.includes('not a build-output folder') ? `; ${l.why}` : ''})`).join('; ');
  const leftFix = [...new Set(left.map((l) => l.dir))].join(', ');
  if (left.length) note(`  note: left by an earlier build, and not changed by an isolated build: ${leftWords}. A build that empties its output folder stops there; delete ${leftFix} first (build output, made again by the build).`);
  const r = await execLogged(argv[0], argv.slice(1), { cwd, env, logFile, timeoutMs, stallMs: stallMs(), watchLog: isolated ? retryWatcher(ctx) : null });
  let diag = '';
  if (r.code !== 0 || r.stalled || r.stopped || r.timedOut) {
    let text = '';
    try { text = fs.readFileSync(logFile, 'utf8'); } catch { /* no output */ }
    const head = r.stopped ? `${what} was stopped: ${r.stopped}`
      : r.stalled ? `${what} was stopped: no progress for ${secs(stallMs())} (no output and almost no processor time); it may have been waiting on something the sandbox refuses`
      : r.timedOut ? `${what} ran out of time (${secs(timeoutMs)})` : '';
    const list = isolated ? blockedWrites(text, ctx) : [];
    const advice = blockedAdvice(list, what.replace(/^the /, 'The '));
    // nothing printed about it (Next.js retries a refused delete without a word): what was there before it started
    const guess = !list.length && left.length ? `    probably on what an earlier build left in its output folder, which an isolated build may not change or delete: ${leftWords}. What to do: delete ${leftFix} (build output git ignores; the build makes it again), then run this again.` : '';
    diag = [head, advice, guess].filter(Boolean).join('\n');
    if (diag) try { fs.appendFileSync(logFile, `\nmodjolt: ${diag}\n`); } catch { /* no log */ }
  }
  return { ...r, diag };
}

/** Hash of everything that defines a mod's checks: the commands and every file under checks/. */
export function checksHash(root, mod) {
  const dir = path.join(modDir(root, mod.id), 'checks');
  const parts = [JSON.stringify(mod.checks.map((c) => [c.name, c.run, !!c.net, c.timeout || 0]))];
  for (const f of listFiles(dir)) parts.push(f, sha256(fs.readFileSync(path.join(dir, f))));
  return sha256(parts.join('\n'));
}

const defHash = (c) => sha256(JSON.stringify([c.run, !!c.net, c.timeout || 0])).slice(0, 20);

/**
 * 'proven' | 'guard' | null. A proof stays valid while the check's command and
 * every check file that existed when it was proven are unchanged. New files
 * and new checks never cancel an old proof.
 */
export function proofOf(root, mod, name, now = lockState(root, mod)) {
  const p = mod.proven?.[name];
  const c = mod.checks.find((x) => x.name === name);
  if (!p || typeof p !== 'object' || !c || p.def !== defHash(c)) return null;
  for (const [f, h] of Object.entries(p.files || {})) if (now.files[f] !== h) return null;
  return p.kind;
}

/** What is locked once a mod is saved: every check file and every check command. */
function lockState(root, mod) {
  const dir = path.join(modDir(root, mod.id), 'checks');
  return {
    files: Object.fromEntries(listFiles(dir).map((f) => [f, sha256(fs.readFileSync(path.join(dir, f))).slice(0, 20)])),
    checks: Object.fromEntries(mod.checks.map((c) => [c.name, defHash(c)])),
  };
}

/**
 * Locked checks that were changed or removed since the mod was saved.
 * Adding new checks or new check files is always allowed.
 */
export function lockedChanges(root, mod) {
  if (!mod.lockFiles && !mod.lockChecks) return [];
  const now = lockState(root, mod);
  const out = [];
  for (const [f, h] of Object.entries(mod.lockFiles || {})) if (now.files[f] !== h) out.push(`checks/${f} ${now.files[f] ? 'changed' : 'deleted'}`);
  for (const [n, h] of Object.entries(mod.lockChecks || {})) if (now.checks[n] !== h) out.push(`check "${n}" ${now.checks[n] ? 'command changed' : 'removed'}`);
  return out;
}

export const checksChanged = (root, mod) => lockedChanges(root, mod).length > 0;

export function relock(root, mod) {
  const s = lockState(root, mod);
  mod.lockFiles = s.files;
  mod.lockChecks = s.checks;
}

// ---- trust ------------------------------------------------------------------

/** Made here, shipped with this release, or approved by the user for exactly this content. */
export function isApproved(root, mod) {
  if (!mod.origin || mod.origin.firstParty) return true;
  return approvedHash(mod.origin.approval || mod.origin.hash);
}
/** Someone else's approved mods in a config overlay whose plan as it is now (src/overlay.mjs planSpec) is not the one the person approved: [{ id, plan, approval }]. */
export function overlayPlansWaiting(root, cfg) {
  if (!cfg.overlay) return [];
  return (cfg.order || []).map((id) => loadMod(root, id)).filter((m) => m.origin && !m.origin.firstParty && isApproved(root, m))
    .map((m) => ({ id: m.id, approval: m.origin.approval || m.origin.hash, plan: planSpec(cfg.overlay, m.files || [], cfg.base.sha).hash }))
    .filter((x) => !overlayPlanApproved(x.approval, x.plan));
}
/** Someone else's code that has not been approved: while it is in the app, nothing of the app runs. */
export const thirdParty = (mod) => !!mod.origin && !mod.origin.firstParty;

/**
 * How the person approves a mod that is waiting: one that arrived through an import is approved as
 * it was screened (modjolt approve). One installed before approvals came first has no record of what
 * was screened, and updates have re-based its code since: it is fetched again and approved fresh.
 */
export function approveStep(root, id) {
  if (fs.existsSync(path.join(adir(root), 'inbox', 'pending', id))) return `${userCommand()} approve ${id}`;
  const src = loadMod(root, id).origin?.source;
  return src ? `modjolt import '${src}' --replace   (it then asks for approval: ${userCommand()} approve)` : `modjolt remove ${id}   (its source is unknown, so it cannot be approved again)`;
}

/** Why nothing of the app may run now (an unapproved mod is in it, or someone else's code and no sandbox), or null. */
export function executionBlocked(root, cfg) {
  const mods = (cfg.order || []).map((id) => loadMod(root, id));
  const waiting = mods.filter((m) => !isApproved(root, m)).map((m) => m.id);
  if (waiting.length) return `someone else's mod (${waiting.join(', ')}) is in the app and not approved: nothing of the app runs until the user approves it, in their own terminal (${approveStep(root, waiting[0])})`;
  if (!sandboxKind() && mods.some(thirdParty)) return `this machine has no sandbox${noSandboxWhy()}, and the app with someone else's mod in it is built and tested only isolated`;
  if (!sandboxKind() && taintedProject(root)) return `this machine has no sandbox${noSandboxWhy()}, and someone else's code ran in this project before: its steps run only isolated`;
  return null;
}

// ---- running ----------------------------------------------------------------

const cacheFile = (root) => path.join(adir(root), 'cache.json');
// What is remembered (a finished build, check results) holds only for the build
// command it was produced with: a changed build command starts from nothing.
// ...and only on the same machine set-up: another runtime or another way of installing
// the dependencies can change what a check sees, so nothing remembered carries over
// (the tool's own version too: a fixed sandbox can turn yesterday's failure into today's pass)
const TOOL = process.env.APEX_TEST_TOOL_VERSION || readJson(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), {}).version || '';
const envSig = (cfg) => [process.platform, process.arch, process.versions.node, TOOL, cfg?.commands?.install || ''].join('|');
const envOf = (root) => envSig(readJson(path.join(adir(root), 'apex.json'), {}));
export function loadCache(root, cfg) {
  const c = readJson(cacheFile(root), {});
  const cmd = cfg.commands?.build || '';
  const env = envSig(cfg);
  if ((c.builtCmd || '') === cmd && c.env === env) return c;
  return { builtCmd: cmd, env };
}

function cacheKey(tree, mod, check, lock, root) {
  return sha256([tree, mod.id, check.name, check.run, !!check.net, lock, envOf(root)].join('\n'));
}

/**
 * Run checks of the given mods on the current tree.
 * Returns { [modId]: [{name, status: pass|fail|timeout|notrun, ms, cached, reason, log}] }.
 * A check that did not run is never a pass.
 */
export async function runChecks(root, cfg, ids, { only = null, useCache = true, onResult = () => {}, logTag = '' } = {}) {
  const dirty = isDirty(root);
  const tree = dirty ? null : treeSha(root);
  const cache = loadCache(root, cfg);
  const mods = cfg.order.concat(ids.filter((i) => !cfg.order.includes(i))).map((id) => loadMod(root, id));
  const unapprovedPresent = mods.some((m) => !isApproved(root, m));
  const kind = sandboxKind();
  // fail closed: someone else's code runs only approved, and only isolated
  const blocked = unapprovedPresent
    ? `someone else's mod (${mods.filter((m) => !isApproved(root, m)).map((m) => m.id).join(', ')}) is in the app and not approved: nothing of the app runs until the user approves it`
    : (!kind && mods.some(thirdParty)) ? `this machine has no sandbox${noSandboxWhy()}, and checks of someone else's mod run only isolated` : null;
  if (!blocked && mods.some(thirdParty)) markUntrusted(root);
  const out = {};
  // A place for build output that is never part of the app or of a mod.
  const buildDir = path.join(adir(root), 'build');
  // The build command runs at most once per code state, right before the first
  // check that really has to run; checks use its output instead of each building.
  let built = !cfg.commands?.build || (tree && cache.builtTree === tree) ? 'ok' : null;
  let buildWhy = '';
  const ensureBuilt = async () => {
    if (built) return built;
    fs.mkdirSync(buildDir, { recursive: true });
    const argv = (kind && sandboxed(cfg.commands.build, { root, net: false, build: true })) || unsandboxed(root, cfg.commands.build);
    const logFile = path.join(adir(root), 'logs', 'build.log');
    const t0 = Date.now();
    // a long build says that it is alive
    const beat = setInterval(() => process.stderr.write(`  … still building (${secs(Date.now() - t0)})\n`), 30000);
    const r = await runStep(argv, { root, env: safeEnv({ APEX_ROOT: root, APEX_BUILD: buildDir }), logFile, timeoutMs: 1800 * 1000, build: true });
    clearInterval(beat);
    if (Date.now() - t0 > 5000) process.stderr.write(`  ${r.code === 0 ? 'built' : 'build failed'} in ${secs(Date.now() - t0)}\n`);
    if (r.diag) process.stderr.write(`  ${r.diag.split('\n').join('\n  ')}\n`);
    buildWhy = r.diag ? r.diag.split('\n')[0] : '';
    built = r.code === 0 ? 'ok' : logFile;
    cache.builtTree = r.code === 0 && tree && !isDirty(root) ? tree : null;
    // built from unsaved changes: if exactly this code is committed next, the build is still good
    cache.builtDirty = r.code === 0 && !cache.builtTree;
    return built;
  };

  for (const id of ids) {
    const mod = mods.find((m) => m.id === id);
    const lock = checksHash(root, mod);
    const trusted = isApproved(root, mod);
    out[id] = [];
    for (const check of mod.checks) {
      if (only && !only.includes(check.name)) continue;
      const res = { name: check.name, status: 'notrun', ms: 0, cached: false };
      const key = tree && cacheKey(tree, mod, check, lock, root);
      if (blocked) {
        res.reason = blocked;
      } else if (useCache && key && cache[key]) {
        Object.assign(res, { status: 'pass', cached: true });
      } else if (check.net && !trusted) {
        res.reason = 'needs the network and the mod is not approved';
      } else if ((await ensureBuilt()) !== 'ok') {
        // (not a result of the check: a failed build says nothing about the behaviour it tests)
        Object.assign(res, { status: 'fail', build: true, reason: `the build failed: ${cfg.commands.build}${buildWhy ? `; ${buildWhy}` : ''}`, log: built });
      } else {
        const env = safeEnv({
          APEX_ROOT: root,
          APEX_BUILD: buildDir,
          APEX_MOD_DIR: modDir(root, id),
          APEX_CHECKS: path.join(modDir(root, id), 'checks'),
          ...(kind ? { NPM_CONFIG_USERCONFIG: '/dev/null' } : {}),
        });
        const argv = (kind && sandboxed(check.run, { root, net: !!check.net })) || unsandboxed(root, check.run);
        // a run on an earlier state (without the mod: the proof) keeps its own log, so the check's own log stays the last run with the mod
        const logFile = path.join(adir(root), 'logs', `${id}--${check.name}${logTag}.log`);
        const before = projectFiles(root);
        const r = await runStep(argv, { root, env, logFile, timeoutMs: (check.timeout || DEFAULT_TIMEOUT_S) * 1000 });
        res.ms = r.ms;
        res.log = logFile;
        res.sandbox = kind || 'none';
        res.status = r.timedOut ? 'timeout' : r.code === 0 ? 'pass' : 'fail';
        // stopped without an answer (no progress, or retrying a refused write): not a clear failure of the behaviour
        if (r.stalled || r.stopped) { res.status = 'timeout'; res.reason = r.diag.split('\n')[0]; }
        // the sandbox refused a write the check needed (a scratch file outside $TMPDIR, say): the check could not do its
        // job, so the failure says nothing about the code. Shown with what to do; never a proof that the mod is needed
        if (res.status === 'fail' && /was refused these writes by the sandbox/.test(r.diag || '')) { res.refusedWrite = true; res.reason = r.diag; }
        // a check uses the app; it does not change it. What a check leaves in the project would be
        // saved into a mod, installed and run with the user's rights, so it is a failure, not a pass.
        const now = projectFiles(root);
        const changed = changedFiles(before, now);
        if (changed.length) {
          // remembered until they are gone: a later run sees no change, but save must still refuse them
          const t = readJson(taintFile(root), {});
          for (const f of changed) t[f] = now.map.get(f) || 'tracked';
          writeJson(taintFile(root), t);
          res.status = 'fail';
          // a broken contract, not an answer about the code: never a proof that the mod is needed
          res.changedApp = true;
          res.reason = `the check changed the app's own files (${changed.slice(0, 5).join(', ')}${changed.length > 5 ? ', …' : ''}); a check must write only to $TMPDIR. Undo those changes (modjolt diff shows them) before going on`;
        }
        // no browser for this check here (macOS: macBrowserRefusal; Linux: none to isolate): the check did not run, so it
        // is no answer about the code (never a proof, never remembered as a failure)
        if (res.status === 'fail' && noBrowserHere(res)) { res.status = 'notrun'; res.refused = true; res.reason = `not run on ${HERE}: it needs a browser`; }
        if (key && !isDirty(root)) {
          if (res.status === 'pass') cache[key] = { at: Date.now(), ms: r.ms };
          // a clear failure on a known code state is remembered too: it is what proves a mod later
          else if (res.status === 'fail' && !res.refusedWrite && !res.changedApp) cache[`F:${key}`] = { at: Date.now(), ms: r.ms };
        }
      }
      out[id].push(res);
      onResult(id, res);
    }
  }
  writeJson(cacheFile(root), cache);
  return out;
}

const taintFile = (root) => path.join(adir(root), 'check-leftovers.json');

/** Files a check changed that are still as the check left them (save and export refuse them). */
export function checkLeftovers(root) {
  const t = readJson(taintFile(root), {});
  if (!Object.keys(t).length) return [];
  const now = projectFiles(root);
  const left = Object.entries(t).filter(([f, h]) => (h === 'tracked' ? now.map.has(f) : now.map.get(f) === h)).map(([f]) => f);
  if (!left.length) fs.rmSync(taintFile(root), { force: true });
  else writeJson(taintFile(root), Object.fromEntries(left.map((f) => [f, t[f]])));
  return left;
}

// the project's own files (tracked, and untracked but not ignored), by content
function projectFiles(root) {
  const diff = git(root, ['diff', 'HEAD', '--binary', '--no-ext-diff', '--no-textconv'], { ok: true }).out;
  const map = new Map();
  for (const line of git(root, ['diff', 'HEAD', '--name-only', '--no-ext-diff'], { ok: true }).out.split('\n').filter(Boolean)) map.set(line, 'tracked');
  for (const f of git(root, ['ls-files', '-o', '--exclude-standard'], { ok: true }).out.split('\n').filter(Boolean)) {
    let h = 'gone';
    try { const st = fs.lstatSync(path.join(root, f)); h = st.isFile() ? sha256(fs.readFileSync(path.join(root, f))) : `link:${st.isSymbolicLink() ? fs.readlinkSync(path.join(root, f)) : 'other'}`; } catch { /* vanished */ }
    map.set(f, h);
  }
  return { diff: sha256(diff), map };
}
function changedFiles(a, b) {
  const names = new Set([...a.map.keys(), ...b.map.keys()]);
  const changed = [...names].filter((n) => a.map.get(n) !== b.map.get(n));
  if (!changed.length && a.diff !== b.diff) return ['(tracked files changed again)'];
  return changed;
}

/** After a commit whose tree equals what was just tested dirty: remember those passes. */
// After a command that leaves the app in a finished state, the build folder must
// hold THAT state (a proof run or an undo can leave an older build behind), so the
// program the user runs from it is their customised one.
export async function buildCurrent(root, cfg) {
  if (!cfg.commands?.build || isDirty(root) || executionBlocked(root, cfg)) return null;
  const tree = treeSha(root);
  if ((cfg.order || []).some((id) => thirdParty(loadMod(root, id)))) markUntrusted(root);
  const cache = loadCache(root, cfg);
  if (cache.builtTree === tree) return null;
  const kind = sandboxKind();
  const buildDir = path.join(adir(root), 'build');
  fs.mkdirSync(buildDir, { recursive: true });
  const argv = (kind && sandboxed(cfg.commands.build, { root, net: false, build: true })) || unsandboxed(root, cfg.commands.build);
  const t0 = Date.now();
  const beat = setInterval(() => process.stderr.write(`  … still building (${secs(Date.now() - t0)})\n`), 30000);
  const r = await runStep(argv, { root, env: safeEnv({ APEX_ROOT: root, APEX_BUILD: buildDir }), logFile: path.join(adir(root), 'logs', 'build.log'), timeoutMs: 1800 * 1000, build: true });
  clearInterval(beat);
  if (r.diag) process.stderr.write(`  ${r.diag.split('\n').join('\n  ')}\n`);
  const now = loadCache(root, cfg);
  now.builtTree = r.code === 0 ? tree : null;
  now.builtDirty = false;
  writeJson(cacheFile(root), now);
  return { ok: r.code === 0, ms: Date.now() - t0 };
}

export function rememberPasses(root, results) {
  if (isDirty(root)) return;
  const tree = treeSha(root);
  const cache = readJson(cacheFile(root), {});
  if (cache.builtDirty) { cache.builtTree = tree; cache.builtDirty = false; }
  for (const [id, list] of Object.entries(results)) {
    const mod = loadMod(root, id);
    const lock = checksHash(root, mod);
    for (const r of list) {
      const check = mod.checks.find((c) => c.name === r.name);
      if (check && r.status === 'pass') cache[cacheKey(tree, mod, check, lock, root)] = { at: Date.now(), ms: r.ms };
    }
  }
  writeJson(cacheFile(root), cache);
}

/** How many of a mod's checks are known to pass on exactly the current tree. */
export function knownGreen(root, mod) {
  if (isDirty(root)) return 0;
  const tree = treeSha(root);
  const cache = readJson(cacheFile(root), {});
  const lock = checksHash(root, mod);
  return mod.checks.filter((c) => cache[cacheKey(tree, mod, c, lock, root)]).length;
}

/**
 * THE state of a mod's verification, for every output that states it (status, export record, README, listing,
 * publish plan): one place, so they cannot disagree (F-C014).
 *   status: verified | vm-verified | not-checked | failed | not-verified | no-checks
 *   exact:  a run of the checks on exactly the code here now is known (the results cache, keyed by tree)
 *   checks: [{ name, role: proof|guard|unsettled|null, result: pass|fail|null }]: roles and results only for a run on
 *           exactly this code; otherwise null, and the saved proof history is carried apart (history), never as a result
 *   date:   that run's own date (never an export's), or null
 */
export function verification(root, mod) {
  const st = modState(root, mod);
  const history = { state: st.state, proven: st.names.vmProven ? [...new Set([...st.names.proven, ...st.names.vmProven])] : st.names.proven, guards: st.names.vmGuards ? [...new Set([...st.names.guards, ...st.names.vmGuards])] : st.names.guards };
  const roleOf = (n) => (history.proven.includes(n) ? 'proof' : history.guards.includes(n) ? 'guard' : 'unsettled');
  const host = { os: process.platform, arch: process.arch, where: 'host' };
  if (!mod.checks.length) return { status: 'no-checks', state: st.state, exact: false, date: null, env: null, checks: [], history, st };
  // a VM verdict holds only for exactly the code here now (vmVerdictFor is keyed by it)
  if (st.state === 'vm-verified') {
    return { status: 'vm-verified', state: st.state, exact: true, date: st.vm?.at ? String(st.vm.at).slice(0, 10) : null, env: { os: 'linux', arch: 'arm64', where: 'linux-vm', osVersion: 'Debian 13' },
      checks: mod.checks.map((c) => ({ name: c.name, role: roleOf(c.name), result: 'pass' })), history, st };
  }
  // the newest result of each check on exactly this tree: a pass, a clear failure, or none
  let results = mod.checks.map(() => null);
  let ats = [];
  if (!isDirty(root)) {
    const tree = treeSha(root);
    const cache = readJson(cacheFile(root), {});
    const lock = checksHash(root, mod);
    results = mod.checks.map((c) => {
      const k = cacheKey(tree, mod, c, lock, root);
      const p = cache[k]?.at || 0;
      const f = cache[`F:${k}`]?.at || 0;
      if (!p && !f) return null;
      ats.push(Math.max(p, f));
      return f > p ? 'fail' : 'pass';
    });
  }
  const failed = results.includes('fail');
  const exact = failed || results.every((r) => r === 'pass');
  if (!exact) ats = [];
  const date = ats.length ? new Date(Math.max(...ats)).toISOString().slice(0, 10) : null;
  let status;
  if (failed) status = 'failed';
  else if (['partly', 'incomplete', 'unverified', 'broken'].includes(st.state)) status = 'not-verified';
  else if (!exact) status = 'not-checked';
  else status = 'verified';
  const checks = mod.checks.map((c, i) => (exact ? { name: c.name, role: roleOf(c.name), result: results[i] } : { name: c.name, role: null, result: null }));
  return { status, state: st.state, exact, date, env: exact ? host : null, checks, history, st };
}

/** The word status shows for a verification: the saved proof history's word only when it holds for this code. */
export const statusWord = (v) => (v.status === 'failed' ? 'FAILED' : v.status === 'not-checked' && v.st.state !== 'not-run-here' ? 'NOT CHECKED' : stateWord(v.st));

export const failures = (results) =>
  Object.entries(results).flatMap(([id, list]) => list.filter((r) => r.status !== 'pass').map((r) => ({ id, ...r })));

// several checks stopped by one and the same build failure are one message, not one per check
// macOS: checks that drive a browser get none where someone else's code is or was in the project (sandbox.mjs
// macBrowserRefusal). Such a failure says nothing about the code: it is told apart, so no one is sent to "fix" it.
// The same on Linux when no browser is installed there, or none can be isolated: the check did not run.
const MAC_BROWSER_REFUSED = "no browser for checks on macOS where someone else's code is or was in the project";
const LINUX_NO_BROWSER = ['no browser is available to isolated checks on this Linux machine', 'the browser for checks cannot be isolated here'];
const logHas = (f, words) => { try { const t = f.log ? fs.readFileSync(f.log, 'utf8') : ''; return words.some((w) => t.includes(w)); } catch { return false; } };
export const browserRefused = (list) => list.filter((f) => logHas(f, [MAC_BROWSER_REFUSED]));
const noBrowserHere = (f) => logHas(f, [MAC_BROWSER_REFUSED, ...LINUX_NO_BROWSER]);
/** "this Mac" | "this computer": where checks run, as a person calls it. */
export const HERE = process.platform === 'darwin' ? 'this Mac' : 'this computer';
/** Checks this machine could not run (no browser for them): no answer about the code, so nothing is stopped because of them. */
export const notRunHere = (list) => list.filter((f) => f.refused);

/** Put on record, per mod, the checks that could not run on this machine (local bookkeeping; never exported). */
export function recordNotRun(root, mod, names) {
  const kept = Object.fromEntries(mod.checks.filter((c) => names.includes(c.name)).map((c) => [c.name, defHash(c)]));
  if (Object.keys(kept).length) mod.notRunHere = kept; else delete mod.notRunHere;
}

/** What to say about checks that could not run here: plain words, never as verified. */
export function notRunLines(id, st) {
  const u = st.names.notRun || [];
  if (!u.length) return [];
  return [`  ! "${id}": NOT CHECKED ON ${HERE.toUpperCase()}: ${u.join(', ')} ${u.length === 1 ? 'needs' : 'need'} a browser, and checks get none here${process.platform === 'darwin' ? " (on a Mac, ModJolt starts no browser for someone else's code)" : ' (modjolt doctor says why)'}.${st.proven ? ` Its other checks ran here (${st.names.proven.join(', ')}).` : ''} The mod can be used; start the app and try the feature. To take it out again: modjolt remove ${id}`];
}

export const BROWSER_REFUSED_NOTE = `  ! These checks need a browser, and ${process.platform === 'darwin' ? "on macOS ModJolt starts none where someone else's code is or was in this project (see SECURITY.md, Browsers)" : 'checks get none on this computer (modjolt doctor says why)'}. They did not run, and nothing in the code or the checks is wrong because of it. This does not stop anything: the mod can be saved and used, marked NOT CHECKED ON ${HERE.toUpperCase()}.`;

export function describeFailures(list) {
  const isBuild = (f) => String(f.reason || '').startsWith('the build failed');
  const build = list.filter(isBuild);
  if (build.length < 2) return list.map(describeFailure);
  return [describeFailure({ ...build[0], name: `${build.length} checks could not run` }), ...list.filter((f) => !isBuild(f)).map(describeFailure)];
}

export function describeFailure(f) {
  const head = `  ✗ ${f.id} / ${f.name}: ${f.status}${f.reason ? ` (${f.reason})` : ''}`;
  if (!f.log || !fs.existsSync(f.log)) return head;
  const text = fs.readFileSync(f.log, 'utf8');
  // the first line that looks like the cause is often far above the end of a stack trace
  const first = text.split('\n').find((l) => /\b(\w*Error|ERR_\w+|not supported|cannot find|refused|not found|EADDRINUSE|ENOENT|EPERM)\b/i.test(l));
  const body = tail(text, 12).split('\n').map((l) => `      ${l.slice(0, 300)}`).join('\n');
  return `${head}\n${first && !body.includes(first.slice(0, 80)) ? `      first error: ${first.trim().slice(0, 300)}\n` : ''}${body}\n      full output: ${f.log}`;
}

/**
 * Proof that checks detect the mod: put the tree back to just before the mod
 * (`parentSha`), run the checks that have no valid proof, return to where we
 * were. A check that fails there is "proven"; one that passes both ways is a
 * guard. Needs a clean tree. Returns the names newly proven.
 */
export async function proveChecks(root, cfg, mod, parentSha, { skip = [] } = {}) {
  const now = lockState(root, mod);
  const need = mod.checks.filter((c) => !proofOf(root, mod, c.name, now) && !skip.includes(c.name)).map((c) => c.name);
  if (!need.length) return [];
  if (isDirty(root)) throw new ApexError('internal: proof needs a clean tree');
  // What is already known about exactly the code without the mod is used as it
  // is (the agent normally ran the checks there, before making the change):
  // no second checkout, build and run for the same answer.
  const parentTree = git(root, ['rev-parse', `${parentSha}^{tree}`]).out.trim();
  const cache = readJson(cacheFile(root), {});
  const lock = checksHash(root, mod);
  const known = [];
  const torun = [];
  for (const name of need) {
    const key = cacheKey(parentTree, mod, mod.checks.find((c) => c.name === name), lock, root);
    if (cache[key]) known.push({ name, status: 'pass' });
    else if (cache[`F:${key}`]) known.push({ name, status: 'fail' });
    else torun.push(name);
  }
  let results = { [mod.id]: known };
  if (torun.length) {
    await atState(root, parentSha, async () => {
      const ran = await runChecks(root, cfg, [mod.id], { only: torun, useCache: false, logTag: '--without-the-mod' });
      results = { [mod.id]: [...known, ...ran[mod.id]] };
    });
  }
  const proven = [];
  for (const r of results[mod.id]) {
    const c = mod.checks.find((x) => x.name === r.name);
    // only a clear answer counts: a check that did not run, or ran out of time
    // without the mod, proves nothing about the mod. It is left with no role, which
    // modState reports as 'incomplete' (never verified), naming it (E56); the next
    // proof run tries it again.
    if (r.status === 'notrun' || r.status === 'timeout' || r.build || r.changedApp || r.refusedWrite) continue;
    const kind = r.status === 'pass' ? 'guard' : 'proven';
    mod.proven[r.name] = { kind, def: defHash(c), files: now.files };
    if (mod.notRunHere) delete mod.notRunHere[r.name];
    if (kind === 'proven') proven.push(r.name);
  }
  return proven;
}

/** verified | partly | incomplete | unverified | broken — computed, never stored. */
// Run the named checks on an earlier state of the app (for an extended mod: the
// mod as it was before the newest change). Results already known are reused.
export async function resultsAt(root, cfg, mod, sha, names) {
  const tree = git(root, ['rev-parse', `${sha}^{tree}`]).out.trim();
  const cache = readJson(cacheFile(root), {});
  const lock = checksHash(root, mod);
  const res = { fail: [], pass: [], unclear: [] };
  const torun = [];
  for (const name of names) {
    const key = cacheKey(tree, mod, mod.checks.find((c) => c.name === name), lock, root);
    if (cache[key]) res.pass.push(name);
    else if (cache[`F:${key}`]) res.fail.push(name);
    else torun.push(name);
  }
  if (torun.length) {
    if (isDirty(root)) throw new ApexError('internal: needs a clean tree');
    await atState(root, sha, async () => {
      const ran = await runChecks(root, cfg, [mod.id], { only: torun, useCache: false, logTag: '--without-the-mod' });
      for (const r of ran[mod.id]) (r.status === 'pass' ? res.pass : r.status === 'fail' && !r.build && !r.changedApp && !r.refusedWrite ? res.fail : res.unclear).push(r.name);
    });
  }
  return res;
}

export function modState(root, mod, lastResults) {
  const now = lockState(root, mod);
  const kinds = mod.checks.map((c) => proofOf(root, mod, c.name, now));
  const proven = kinds.filter((k) => k === 'proven').length;
  const guards = kinds.filter((k) => k === 'guard').length;
  let state = proven ? 'verified' : 'unverified';
  // the mod was extended and no check tells the old version from the new one
  if (state === 'verified' && mod.ext) state = 'partly';
  // a declared check that is neither proven nor a guard gave no clear answer without the mod (it did not
  // run, its build failed, or it ran out of time): what it guards is unknown, so the mod is not verified (E56)
  let unsettled = mod.checks.filter((c, i) => !kinds[i]).map((c) => c.name);
  if (unsettled.length) state = 'incomplete';
  const names = {
    proven: mod.checks.filter((c, i) => kinds[i] === 'proven').map((c) => c.name),
    guards: mod.checks.filter((c, i) => kinds[i] === 'guard').map((c) => c.name),
    unsettled,
  };
  // someone else's mod whose browser checks macOS refuses, verified in ModJolt's Linux VM on this Mac for exactly
  // what is here now (src/vm.mjs): its own state, never VERIFIED alone. Proofs made on the Mac stay the Mac's.
  let vm = null;
  if ((state === 'incomplete' || state === 'unverified') && (vm = vmVerdictFor(root, mod)) && unsettled.every((n) => vm.proven.includes(n) || vm.guards.includes(n))) {
    state = 'vm-verified';
    names.vmProven = vm.proven;
    names.vmGuards = vm.guards;
    unsettled = names.unsettled = [];
  } else vm = null;
  // checks this machine could not run (they need a browser, and get none here): a state of its own.
  // Nothing is wrong, nothing was verified either; it never reads as VERIFIED.
  if (!vm && unsettled.length && (state === 'incomplete' || state === 'unverified')
    && unsettled.every((n) => mod.notRunHere?.[n] && mod.notRunHere[n] === defHash(mod.checks.find((c) => c.name === n)))) {
    state = 'not-run-here';
    names.notRun = unsettled;
    unsettled = names.unsettled = [];
  }
  if (lastResults?.some((r) => r.status === 'fail' || r.status === 'timeout')) state = 'broken';
  return { state, proven: proven + (vm ? vm.proven.filter((n) => !names.proven.includes(n)).length : 0), guards: guards + (vm ? vm.guards.filter((n) => !names.guards.includes(n)).length : 0), total: mod.checks.length, names, ...(vm ? { vm: { chromium: vm.chromium, at: vm.at } } : {}) };
}

/** A state as it is shown: the VM's is never VERIFIED alone. */
export const stateWord = (st) => (st.state === 'vm-verified' ? VM_LABEL : st.state === 'not-run-here' ? `NOT CHECKED ON ${HERE.toUpperCase()}` : st.state === 'partly' ? 'PARTLY' : st.state.toUpperCase());

/** What to tell about checks that are neither proven nor a guard: named, with what to do. Empty when there are none. */
export function unsettledLines(id, st) {
  const u = st.names.unsettled;
  if (!u.length) return [];
  return [
    `  ! "${id}": NOT VERIFIED — ${u.length === 1 ? 'check' : 'checks'} ${u.join(', ')} gave no clear answer on the app without the mod (${u.length === 1 ? 'it' : 'they'} did not run, the build failed, or ran out of time), so ${u.length === 1 ? 'it is' : 'they are'} neither proven nor a guard.`,
    `    Run modjolt save ${id} again when the machine is quieter (it proves only what is missing), or raise the check's time limit ("timeout" in seconds in .apex/mods/${id}/mod.json, then modjolt check edit ${id} --reason "<why>", then modjolt save ${id}). Do not tell the user it is verified until then.`,
  ];
}

export const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'modjolt-'));
