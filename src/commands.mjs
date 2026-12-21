import fs from 'node:fs';
import os from 'node:os';
import { BRAND } from './brand.mjs';
import { approvalOf } from './trust.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApexError, git, listFiles, readJson, run, secs, sha256, writeJson } from './util.mjs';
import {
  LIVE, adir, apexHome, checkId, guessCommands, headSha, installIfChanged, installedNow, isDirty, loadCfg, loadMod,
  lockHash, modDir, offLive, readIntent, requireRoot, saveCfg, saveMod, snapshot, tookFromWorkingCopy,
  CLEAN,
} from './project.mjs';
import { useState } from './use.mjs';
import { selectEvidence, selectedEvidence, transcriptFile, unselectEvidence } from './share.mjs';
import { cleanTranscript } from './package.mjs';
import { configOverlay } from './overlay.mjs';
import {
  approveStep, BROWSER_REFUSED_NOTE, HERE, checkLeftovers, checksChanged, executionBlocked, describeFailure, describeFailures, failures, isApproved, lockedChanges, modState, notRunHere, notRunLines, recordNotRun, relock, rememberPasses, resultsAt, runChecks, stateWord, statusWord, unsettledLines, verification,
} from './checks.mjs';
import {
  abortOp, commitMod, continueOp, foldInto, loadOp, proveAll, regenPatch, requireClean, requireNoOp,
  stackCommits, startOp,
} from './stack.mjs';
import { linuxBrowserProbe, noSandboxWhy, sandboxKind, sandboxStatus } from './sandbox.mjs';
import { realBrowser } from './browser.mjs';
import { searchRepos, searchTrouble } from './find.mjs';
import { catalogMods } from './catalog.mjs';
import { removeProjectAgentFiles, writeProjectAgentFiles } from './agents.mjs';

// ---- finding the app ----------------------------------------------------------

async function resolveTarget(target) {
  if (/^(https?:\/\/|git@|ssh:\/\/|file:\/\/|\/|\.\.?\/)/.test(target)) {
    const m = target.match(/github\.com[/:]([^/]+)\/([^/#?]+?)(?:\.git)?(?:[/#?].*)?$/);
    if (m) return { url: `https://github.com/${m[1]}/${m[2]}.git`, app: `${m[1]}/${m[2]}`, name: m[2] };
    return { url: target, app: target, name: path.basename(target).replace(/\.git$/, '') };
  }
  if (/^[\w.-]+\/[\w.-]+$/.test(target)) {
    return { url: `https://github.com/${target}.git`, app: target, name: target.split('/')[1] };
  }
  // an app name: ask GitHub which repository people mean by it. The app is
  // often not the repository's name (HTTPie lives in httpie/cli), so look at
  // repositories named like it and at what a plain search ranks highest.
  const troubles = [];
  const search = (q) => {
    const res = searchRepos(q, 5, { sort: 'stars' });
    if (res.error) { troubles.push(res); return []; }
    return res.items;
  };
  const seen = new Set();
  const items = [...search(`${target} in:name`), ...search(target)]
    .filter((i) => !seen.has(i.full_name) && seen.add(i.full_name))
    .sort((x, y) => y.stargazers_count - x.stargazers_count);
  if (!items.length && troubles.length) {
    throw new ApexError(`Could not look up "${target}" on GitHub: ${searchTrouble(troubles[0])}`, 'modjolt get <owner/repo>   or   modjolt get <repository URL>   (no search needed)');
  }
  if (!items.length) {
    throw new ApexError(`Could not find an app called "${target}".`, 'modjolt get <owner/repo>   or   modjolt get <repository URL>');
  }
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const named = (i) => norm(i.name) === norm(target) || norm(i.owner?.login || '') === norm(target);
  const cands = items.filter(named);
  const [top, second] = cands;
  // sure only when one repository carrying the name clearly leads the others that carry it
  if (top && top.stargazers_count >= 500 && (!second || second.stargazers_count * 3 < top.stargazers_count)) {
    return { url: top.clone_url, app: top.full_name, name: norm(top.name) === norm(target) ? top.name : target.toLowerCase().replace(/[^a-z0-9._-]/g, '-'), about: `★${top.stargazers_count} — ${(top.description || '').slice(0, 80)}` };
  }
  const shown = [...cands, ...items.filter((i) => !named(i))].slice(0, 6);
  const list = shown.map((i) => `  ${i.full_name}  ★${i.stargazers_count}  ${(i.description || '').slice(0, 70)}`).join('\n');
  throw new ApexError(`Several repositories match "${target}":\n${list}`, 'modjolt get <owner/repo>   with the one the user means (ask them if unsure)', 2);
}

// stable releases, newest first (for "the version before this one")
// (compared by number: git's own ordering puts every "v1.x" above "3.x" when a project dropped the "v")
const splitTag = (t) => {
  const i = t.lastIndexOf('/');
  return i === -1 ? { prefix: '', ver: t } : { prefix: t.slice(0, i + 1), ver: t.slice(i + 1) };
};
const isStableVer = (v) => /^v?\d+(\.\d+){1,3}$/.test(v) || /^v?[12]\d{3}\.(?:0?[1-9]|1[0-2])\.(?:0?[1-9]|[12]\d|3[01])-[0-9a-f]{7,40}$/.test(v);
const tagPrefix = (ref) => {
  if (typeof ref !== 'string') return null;
  const { prefix, ver } = splitTag(ref);
  return isStableVer(ver) ? prefix : null;
};
const samePrefixStable = (prefix) => (t) => {
  const s = splitTag(t);
  return s.prefix === prefix && isStableVer(s.ver);
};
// Date-based releases compare by date; the commit identifies the build.
const tagNum = (t) => splitTag(t).ver.replace(/^v/, '').split('-')[0].split('.').map(Number);
const newestFirst = (a, b) => { const x = tagNum(a); const y = tagNum(b); for (let i = 0; i < 4; i++) { const d = (y[i] || 0) - (x[i] || 0); if (d) return d; } return 0; };
export const releases = (root, n = 6, ref = '') => {
  const prefix = tagPrefix(ref) ?? '';
  return git(root, ['tag'], { ok: true }).out.split('\n').map((t) => t.trim()).filter(samePrefixStable(prefix)).sort(newestFirst).slice(0, n);
};

/**
 * A newer stable release of the app, or null: read from the app's public tags (git ls-remote, nothing is
 * downloaded or sent but the request itself), at most once a day per copy. MODJOLT_NO_UPDATE_CHECK=1 turns it off.
 */
export function newerRelease(root, cfg, { offline = false } = {}) {
  if (process.env.MODJOLT_NO_UPDATE_CHECK === '1') return null;
  const prefix = tagPrefix(cfg.base?.ref || '');
  if (prefix === null) return null;
  const url = cfg.upstream?.url || '';
  if (!/^https:\/\//.test(url) && process.env.MODJOLT_UPDATE_CHECK_ANY !== '1') return null;
  const file = path.join(adir(root), 'tmp', 'upstream-check.json');
  let seen = readJson(file, null);
  // offline: only what an earlier check found (a hook at session start never waits on the network)
  if (offline) return seen && seen.url === url && seen.prefix === prefix && seen.latest && newestFirst(seen.latest, cfg.base.ref) < 0 ? seen.latest : null;
  if (!seen || seen.url !== url || seen.prefix !== prefix || Date.now() - (seen.at || 0) > 24 * 3600 * 1000) {
    const r = run('git', ['ls-remote', '--tags', '--refs', url], { timeout: 8000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    if (r.code !== 0) return null;
    const latest = r.out.split('\n').map((l) => (l.split('\trefs/tags/')[1] || '').trim()).filter(samePrefixStable(prefix)).sort(newestFirst)[0] || null;
    seen = { url, prefix, at: Date.now(), latest };
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); writeJson(file, seen); } catch { /* a read-only copy: no cache */ }
  }
  return seen.latest && newestFirst(seen.latest, cfg.base.ref) < 0 ? seen.latest : null;
}

// A version line that stopped long ago is not the newest, whatever its number: Metabase's v1.52.2.5 (an enterprise line
// last tagged in 2025) sorts above v0.66.1 (this month). When the highest number was tagged more than this much
// earlier than the most recent release, the most recent one is taken. A patch to an older line released weeks after
// a new major (common) is well inside it, so the highest number stands there.
const ABANDONED_LINE_MS = 180 * 24 * 3600 * 1000;
export function pickLatest(tags, dateOf) {
  const byNumber = [...tags].sort(newestFirst)[0];
  if (!byNumber) return null;
  const byDate = [...tags].sort((a, b) => (dateOf(b) || 0) - (dateOf(a) || 0))[0];
  return (dateOf(byDate) || 0) - (dateOf(byNumber) || 0) > ABANDONED_LINE_MS ? byDate : byNumber;
}

export function latestRelease(root, remote, ref = '') {
  const prefix = tagPrefix(ref) ?? '';
  const dates = new Map(git(root, ['for-each-ref', '--format=%(refname:short)%09%(creatordate:unix)', 'refs/tags'], { ok: true }).out.split('\n')
    .map((l) => l.split('\t')).filter((x) => x.length === 2).map(([t, d]) => [t.trim(), Number(d) * 1000]));
  const tag = pickLatest([...dates.keys()].filter(samePrefixStable(prefix)), (t) => dates.get(t));
  if (tag) return { ref: tag, sha: git(root, ['rev-list', '-n1', tag]).out.trim() };
  return defaultBranch(root, remote);
}

function defaultBranch(root, remote) {
  let ref = git(root, ['symbolic-ref', '-q', '--short', `refs/remotes/${remote}/HEAD`], { ok: true }).out.trim();
  if (!ref) {
    git(root, ['remote', 'set-head', remote, '-a'], { ok: true });
    ref = git(root, ['symbolic-ref', '-q', '--short', `refs/remotes/${remote}/HEAD`], { ok: true }).out.trim();
  }
  if (!ref) throw new ApexError(`Cannot tell which branch of ${remote} is the main one.`, 'modjolt update <branch-or-tag>');
  return { ref, sha: headSha(root, ref) };
}

function resolveRef(root, remote, ref) {
  for (const cand of [ref, `${remote}/${ref}`, `v${ref}`, ref.replace(/^v/, '')]) {
    const r = git(root, ['rev-parse', '-q', '--verify', `${cand}^{commit}`], { ok: true });
    if (r.code === 0) return { ref: cand, sha: r.out.trim() };
  }
  throw new ApexError(`"${ref}" is not a version or branch of this app.`, 'modjolt update   (the latest release)');
}

let lastNotes = [];
function createProject(root, { remote, url, app, base }) {
  const a = adir(root);
  fs.mkdirSync(path.join(a, 'mods'), { recursive: true });
  git(a, ['init', '-q']);
  fs.writeFileSync(path.join(a, '.gitignore'), ['log.jsonl', 'logs/', 'cache.json', 'tmp/', 'inbox/', 'op.json', 'build/', 'venv/', 'installed', 'away', 'active/', ''].join('\n'));
  const exclude = path.join(root, '.git', 'info', 'exclude');
  fs.mkdirSync(path.dirname(exclude), { recursive: true });
  fs.appendFileSync(exclude, ['', '# modjolt', '.apex/', ''].join('\n'));
  lastNotes = writeProjectAgentFiles(root); // lists its notes in the same exclude file
  const cfg = {
    version: 1, app, upstream: { remote, url }, base, order: [], open: null,
    commands: guessCommands(root), live: null,
  };
  snapshot(root, cfg, 'start');
  return cfg;
}

// Where a copy goes when no --dir is given. Claude Code lets its shell enter only the folder it was started in (and
// folders the person adds), so under Claude Code a copy that would land outside it goes into that folder instead,
// unless the folder is itself a git repository (a person's own project: nothing is added to it unasked) or the
// person chose ModJolt's home themselves (MODJOLT_HOME). Then a line says how to let Claude Code in.
export function defaultCopyDir(name) {
  const home = path.join(apexHome(), name);
  if (!process.env.CLAUDECODE) return { dir: home };
  const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
  const cwd = real(process.cwd());
  const homeReal = path.join(real(path.dirname(home)), name);
  if (homeReal === cwd || homeReal.startsWith(cwd + path.sep)) return { dir: home };
  const chosen = !!(process.env.MODJOLT_HOME || process.env.APEX_HOME);
  const inRepo = git(cwd, ['rev-parse', '--is-inside-work-tree'], { ok: true }).code === 0;
  if (chosen || inRepo) return { dir: home, note: `Claude Code works only inside ${cwd}: to let it into the copy, type /add-dir ${home} in Claude Code (or fetch it again with --dir <a folder inside ${cwd}>)` };
  return { dir: path.join(cwd, name), note: `the copy is in this folder, where Claude Code can work (another place: --dir <folder>)` };
}

export async function get(a, out) {
  const target = a._[0];
  if (!target) throw new ApexError('Say which app.', 'modjolt get <github-url | owner/repo | app name>');
  // the mod this copy is for, when import (run outside a copy) sent the person here: the next step imports it
  const forRef = typeof a.for === 'string' && /^[\w@%+=:,./~-][\w@%+=:,./~#-]*$/.test(a.for) ? a.for : null;
  const t = await resolveTarget(target);
  const placed = a.dir ? { dir: a.dir } : defaultCopyDir(t.name);
  const dir = path.resolve(placed.dir);
  if (placed.note) out.lines.push(`  ${placed.note}`);
  if (fs.existsSync(path.join(dir, '.apex', 'apex.json'))) {
    out.lines.push(`"${t.name}" is already set up at ${dir}`);
    out.next = forRef ? `cd ${dir}   then: modjolt import ${forRef}` : `cd ${dir} && modjolt status`;
    return;
  }
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) {
    throw new ApexError(`${dir} already exists and is not a ModJolt project.`, `modjolt get ${target} --dir <another folder>`);
  }
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const t0 = Date.now();
  // history without file contents: fast to fetch, and files arrive when needed
  const c = run('git', ['clone', '-q', '--filter=blob:none', '--no-checkout', t.url, dir]);
  if (c.code !== 0) throw new ApexError(`Could not fetch ${t.url}: ${c.err.trim().split('\n').pop()}`, 'check the address or the network, then run it again');
  // the version may be given as --ref <v> or simply as a second word
  const want = a.ref || a._[1];
  const base = want ? resolveRef(dir, 'origin', want) : latestRelease(dir, 'origin');
  git(dir, ['checkout', '-q', '-B', LIVE, base.sha]);
  const cfg = createProject(dir, { remote: 'origin', url: t.url, app: t.app, base });
  const notes = lastNotes;
  if (forRef) { fs.mkdirSync(path.dirname(FOR_FILE(dir)), { recursive: true }); fs.writeFileSync(FOR_FILE(dir), `${forRef}\n`); }
  out.lines.push(`✓ ${t.app} is ready at ${dir}   (version ${base.ref}, ${secs(Date.now() - t0)})`);
  { const rs = releases(dir, 6, base.ref); if (rs.length > 1) out.lines.push(`  releases, newest first: ${rs.join(', ')}   (another one: modjolt update <version>, before the first mod)`); }
  if (t.about) out.lines.push(`  found by name: ${t.app}  ${t.about}. If the user meant another app: delete that folder and run modjolt get <owner/repo>.`);
  out.lines.push(`  ModJolt keeps its records in .apex/ and added agent instructions (${notes.length ? notes.join(', ') : 'none needed'}) where the app had none; none of that is part of the app.`);
  describeCommands(cfg, out);
  const inst = cfg.commands.install ? 'modjolt install   (once), then ' : '';
  out.next = forRef
    ? `cd ${dir}   then: ${inst}modjolt import ${forRef}`
    : `cd ${dir}   then: ${inst}to use a published mod: modjolt find "<what they want>" (or modjolt import <its ref>); to make a new change: modjolt new <mod-name> "<what they asked for>"`;
}

const COMMAND_USES = {
  install: 'fetches dependencies; ModJolt re-runs it only when dependency files change',
  build: 'compiles the app (output to $MODJOLT_BUILD); ModJolt runs it once before checks whenever the code changed',
  test: "the app's own test suite, for: modjolt test",
  run: 'how the user starts their own copy of the app (told to the user; ModJolt never runs it)',
};

function describeCommands(cfg, out) {
  out.lines.push('  commands ModJolt will run for this app (guesses; correct any with: modjolt config <install|build|test|run> "<command>"):');
  for (const [k, use] of Object.entries(COMMAND_USES)) out.lines.push(`    ${k.padEnd(8)}${(cfg.commands[k] || '(none)').padEnd(34)} ${use}`);
  for (const h of cfg.commands.hints || []) out.lines.push(`  note: ${h}`);
}

export async function init(a, out) {
  const top = run('git', ['rev-parse', '--show-toplevel']);
  if (top.code !== 0) throw new ApexError('This folder is not a copy of an app.', 'modjolt get <github-url | owner/repo | app name>');
  const root = top.out.trim();
  if (fs.existsSync(path.join(adir(root), 'apex.json'))) throw new ApexError('Already a ModJolt project.', 'modjolt status');
  requireClean(root);
  const remotes = git(root, ['remote']).out.split('\n').filter(Boolean);
  const remote = remotes.includes('upstream') ? 'upstream' : remotes.includes('origin') ? 'origin' : remotes[0];
  if (!remote) throw new ApexError('This copy has no upstream to follow.', 'modjolt get <repository URL>');
  const url = git(root, ['remote', 'get-url', remote]).out.trim();
  git(root, ['fetch', '-q', '--tags', remote], { ok: true });
  const head = headSha(root);
  const wasOn = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).out.trim();
  let base;
  if (a.ref) base = resolveRef(root, remote, a.ref);
  else {
    const def = defaultBranch(root, remote);
    const mb = git(root, ['merge-base', head, def.sha], { ok: true }).out.trim() || head;
    const tag = git(root, ['describe', '--tags', '--exact-match', mb], { ok: true }).out.trim();
    base = { ref: tag || def.ref, sha: mb };
  }
  const m = url.match(/github\.com[/:]([^/]+\/[^/]+?)(\.git)?$/);
  git(root, ['checkout', '-q', '-B', LIVE, base.sha]);
  const cfg = createProject(root, { remote, url, app: m ? m[1] : url, base });
  out.lines.push(`✓ ModJolt project created (version ${base.ref}).`);
  if (head !== base.sha) {
    // an existing fork: keep its changes as one mod, honestly marked unverified
    const id = 'existing-changes';
    const tmp = path.join(adir(root), 'tmp', 'adopt.diff');
    fs.mkdirSync(path.dirname(tmp), { recursive: true });
    git(root, ['diff', '--binary', '--full-index', `--output=${tmp}`, base.sha, head]);
    git(root, ['apply', '--index', '--whitespace=nowarn', tmp]);
    fs.mkdirSync(path.join(modDir(root, id), 'checks'), { recursive: true });
    fs.writeFileSync(path.join(modDir(root, id), 'intent.md'),
      `Changes that were already in this copy before ModJolt (from "${wasOn}").\nNot yet described and not yet checked.\n`);
    saveMod(root, { id, title: 'Existing changes', requires: [], checks: [], proven: {} });
    regenPatch(root, id, commitMod(root, id), base);
    cfg.order = [id];
    snapshot(root, cfg, `adopt existing changes from ${wasOn}`);
    const n = loadMod(root, id).files.length;
    out.lines.push(`  This copy already had changes (${n} files). They are kept as one mod, "existing-changes": UNVERIFIED.`);
    out.lines.push('  To protect them through updates, split them into named mods with intent and checks.');
  }
  describeCommands(cfg, out);
  out.next = 'modjolt new <mod-name> "<what the user asked for>"';
}

// ---- creating and saving ----------------------------------------------------------

const titleOf = (intent) => {
  // the first sentence; "e.g." and the like do not end one
  const first = intent.split(/(?<!\b(?:e\.g|i\.e|etc|vs|cf))[.!?](?=\s|$)|\n/)[0].trim();
  return first.length <= 80 ? first : `${first.slice(0, 77).replace(/\s+\S*$/, '')}…`;
};

const NEW_BRIEF = (id) => [
  `  1. Write the checks FIRST, as files in .apex/mods/${id}/checks/ — commands that exit 0 when the behaviour is there.`,
  '     Test through the app\'s real surface (HTTP, CLI, its own API), not by grepping your own code. Localhost is allowed; the internet is not.',
  '     Register each: modjolt check add <name> "<command>"      ($MODJOLT_CHECKS is that checks folder; default time limit 600s)',
  `  2. modjolt check ${id}      — the new behaviour checks should fail now; guard checks (what must not change) should pass.`,
  '  3. Make the change in the app.',
  '  4. modjolt save      — proves the checks, keeps every other mod working, records it.',
];

export async function newMod(a, out) {
  const root = requireRoot();
  requireNoOp(root);
  const cfg = loadCfg(root);
  const id = checkId(a._[0]);
  const intent = a._.slice(1).join(' ').trim();
  if (fs.existsSync(modDir(root, id))) throw new ApexError(`A mod called "${id}" already exists.`, `modjolt edit ${id}   to extend it`);
  if (cfg.open && cfg.open !== id) {
    throw new ApexError(`"${cfg.open}" is still open.`, `modjolt save   to finish it first, or: modjolt discard`);
  }
  if (!intent) throw new ApexError('Say what the mod should do.', `modjolt new ${id} "<what the user asked for, in their words>"`);
  const requires = (a.on ? String(a.on).split(',') : []).map((s) => s.trim()).filter(Boolean);
  for (const r of requires) {
    if (!cfg.order.includes(r)) throw new ApexError(`"${r}" is not installed here, so "${id}" cannot build on it.`, 'modjolt status');
  }
  fs.mkdirSync(path.join(modDir(root, id), 'checks'), { recursive: true });
  fs.writeFileSync(path.join(modDir(root, id), 'intent.md'), intent + '\n');
  saveMod(root, { id, title: titleOf(intent), requires: requires.map((r) => ({ id: r })), checks: [], proven: {} });
  cfg.open = id;
  saveCfg(root, cfg);
  out.lines.push(`✓ mod "${id}" started${requires.length ? ` on top of ${requires.join(', ')}` : ''}.`, ...NEW_BRIEF(id));
  // last, so it survives an agent's `| tail`
  out.lines.push(`  checks folder: ${path.join(modDir(root, id), 'checks')}`);
  out.next = `write and register the checks, run: modjolt check ${id}   (expect the new ones to fail), make the change, then: modjolt save`;
}

export async function edit(a, out) {
  const root = requireRoot();
  requireNoOp(root);
  const cfg = loadCfg(root);
  const id = checkId(a._[0]);
  const mod = loadMod(root, id);
  if (cfg.open && cfg.open !== id) throw new ApexError(`"${cfg.open}" is still open.`, 'modjolt save   or: modjolt discard');
  cfg.open = id;
  saveCfg(root, cfg);
  out.lines.push(`✓ "${id}" is open for changes.`);
  out.lines.push(`  intent: .apex/mods/${id}/intent.md   (update it if what the mod does changes)`);
  out.lines.push(`  files:  ${(mod.files || []).join(', ') || '(none)'}`);
  out.lines.push(`  checks: ${mod.checks.map((c) => c.name).join(', ') || '(none)'}   add new ones for new behaviour: modjolt check add <name> "<command>"`);
  if (!isApproved(root, mod)) out.lines.push('  This mod came from someone else. To share your addition without copying theirs, make a new mod on top instead:');
  if (mod.origin) out.lines.push(`    modjolt discard && modjolt new <name> "<what you add>" --on ${id}`);
  out.next = 'make the change, then: modjolt save';
}

export async function discard(a, out) {
  const root = requireRoot();
  requireNoOp(root);
  const cfg = loadCfg(root);
  git(root, ['reset', '-q', '--hard', 'HEAD']);
  git(root, CLEAN); // never the installed node_modules (as a state switch)
  const aa = adir(root);
  git(aa, ['reset', '-q', '--hard', 'HEAD']);
  git(aa, ['clean', '-fdq']);
  // only the unsaved code and mod files are discarded: how the app installs, builds, tests and
  // starts, and the launcher record, are the user's settings and stay as they were
  const now = loadCfg(root);
  saveCfg(root, { ...now, commands: cfg.commands, use: cfg.use });
  out.lines.push(`✓ unsaved changes discarded${cfg.open ? ` ("${cfg.open}")` : ''}.`);
}

export async function check(a, out) {
  const root = requireRoot();
  const cfg = loadCfg(root);
  const sub = a._[0];
  if (sub === 'add') return checkAdd(root, cfg, a, out);
  if (sub === 'edit') return checkEdit(root, cfg, a, out);
  if (sub === 'rm' || sub === 'remove') return checkRemove(root, cfg, a, out);
  const op = loadOp(root);
  const all = [...new Set([...(op ? op.order : cfg.order), ...(cfg.open ? [cfg.open] : [])])];
  const ids = sub ? [checkId(sub)] : all;
  const blocked = executionBlocked(root, { ...cfg, order: all });
  if (blocked) throw needsApproval(root, blocked);
  const t0 = Date.now();
  // a transcript for the mod's page is of a real run, never of remembered results
  const results = await runChecks(root, { ...cfg, order: all.filter((i) => i !== cfg.open || cfg.order.includes(i)) }, ids, { useCache: !a.fresh && !a.transcript });
  printResults(results, out);
  if (a.transcript) writeTranscript(root, cfg, sub, results, out);
  let bad = failures(results);
  const total = Object.values(results).flat().length;
  // a build that failed, or a check stopped without an answer, says nothing about the behaviour: never "as expected"
  const noAnswer = bad.filter((b) => b.build || b.refusedWrite || b.changedApp || b.status === 'timeout' || b.status === 'notrun');
  // checks this machine cannot run: said, and nothing stops because of them
  const unrun = notRunHere(bad);
  if (unrun.length) {
    out.lines.push(...unrun.map((b) => `  ? ${b.id} / ${b.name}: ${b.reason}`), BROWSER_REFUSED_NOTE);
    if (unrun.length === bad.length) {
      out.next = cfg.open ? 'go on with the change, then: modjolt save (it is saved as NOT CHECKED here); start the app and look at the feature with the user' : `tell the user these checks did not run on ${HERE}; start the app and look at the feature with them`;
      return;
    }
    bad = bad.filter((b) => !b.refused);
  }
  const before = cfg.open && !cfg.order.includes(cfg.open) && !isDirty(root) && bad.length > 0 && !noAnswer.length && bad.every((b) => b.id === cfg.open);
  if (before) {
    // a new mod, no code yet: failing behaviour checks are exactly what should happen. This is the run without the mod
    // that save's proof takes from memory, so its output is kept where save's own run without the mod writes
    for (const b of bad) { try { fs.copyFileSync(b.log, b.log.replace(/\.log$/, '--without-the-mod.log')); } catch { /* no log */ } }
    out.lines.push(...bad.map((b) => `  ✗ ${b.id} / ${b.name}: fails before the change. It said: ${lastLine(b.log)}\n      full output: ${b.log}`));
    out.lines.push(`${total - bad.length} pass (guards), ${bad.length} fail as expected, in ${secs(Date.now() - t0)}`);
    out.lines.push('  Make sure each one fails for the right reason (the behaviour is missing), not because the check itself is broken or the app did not start.');
    if (bad.length === total && total > 1) out.lines.push('  ! Every check fails, including any meant as a guard for what must not change. A guard should pass now: look at the output above before going on.');
    out.next = 'make the change in the app, then: modjolt save';
    return;
  }
  if (bad.length) {
    out.lines.push(...describeFailures(bad));
    out.code = 1;
    out.next = cfg.open ? 'fix the code, or the check if it is the check that is wrong (allowed until the mod is saved), then: modjolt save' : 'fix the code (not the checks), then: modjolt check';
    if (noAnswer.some((b) => b.build)) {
      out.lines.push(`  ! The build failed${cfg.open && !cfg.order.includes(cfg.open) && !isDirty(root) ? ' before any change' : ''}: no check could say anything about the behaviour (a failed build is not "failing as expected").`);
      out.next = `make the build work first (modjolt config build "<command>"; its output: ${noAnswer.find((b) => b.build).log}), then: modjolt check`;
    }
  }
  if (!total) {
    out.lines.push('? nothing was checked: no checks are registered.');
    out.next = cfg.open ? 'modjolt check add <name> "<command that exits 0 when the behaviour is there>"' : 'modjolt new <mod-name> "<what the user asked for>"';
    return;
  }
  out.lines.push(`${bad.length ? '✗' : '✓'} ${total - bad.length} green, ${bad.length} not, in ${secs(Date.now() - t0)}`);
  if (!bad.length) out.next = op ? 'modjolt continue' : cfg.open ? 'modjolt save' : null;
  else if (op) out.next = 'fix the mod\'s code; or, if the app changed how a check must reach it, port the check and record it (modjolt check edit <mod> --reason "<why>"); then: modjolt continue';
  // green now, but a saved check with no proof or guard role says nothing yet about what the mod changes (E56)
  for (const id of op ? [] : ids.filter((i) => cfg.order.includes(i) && i !== cfg.open)) {
    const lines = unsettledLines(id, modState(root, loadMod(root, id)));
    out.lines.push(...lines);
    if (lines.length && !bad.length) out.next = `modjolt save ${id}   (proves only what is missing)`;
  }
}

/**
 * modjolt check <mod> --transcript: the terminal transcript of this run, for the mod's page, kept beside the mod
 * (.apex/evidence/<mod>/transcript.txt, never inside the mod) and only when every check of the mod passed. It names
 * this content's hash, so an export uses it only while the mod is exactly what was run.
 */
function writeTranscript(root, cfg, sub, results, out) {
  const id = sub ? checkId(sub) : null;
  const list = id ? results[id] || [] : [];
  if (!id || !list.length) { out.lines.push('  no transcript: name the mod, which needs at least one check (modjolt check <mod> --transcript)'); return; }
  if (list.some((r) => r.status !== 'pass')) { out.lines.push(`  no transcript: not every check of "${id}" passed, and a page only shows checks passing`); return; }
  const date = new Date().toISOString().slice(0, 10);
  const mod = loadMod(root, id);
  const L = [`$ ${BRAND.command} check ${id}`, ...list.map((r) => `  ✓ ${r.name}  ${secs(r.ms)}`), `✓ ${list.length} green, 0 not  (${BRAND.product} ${ENGINE_VERSION}, ${process.platform}-${process.arch}, ${date})`];
  for (const r of list) {
    const c = mod.checks.find((x) => x.name === r.name);
    let tail = '';
    try { tail = fs.readFileSync(r.log, 'utf8').trim().split('\n').slice(-12).join('\n'); } catch { /* no output */ }
    L.push('', `--- ${r.name}: ${String(c?.run || '').slice(0, 200)}`, tail || '(no output: the command exited 0)');
  }
  const f = transcriptFile(root, id);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, `${cleanTranscript(L.join('\n'), root)}\n`);
  // running it for the page is the author's selection of it (not an approval of anything)
  selectEvidence(root, id, f, { alt: `Terminal transcript: the checks of ${id} passing`, kind: 'transcript' });
  out.lines.push(`  transcript saved and selected for "${id}"'s page (${path.relative(root, f)}); ${BRAND.command} export ${id} shows it while the mod stays as it is now`);
}

const ENGINE_VERSION = readJson(fileURLToPath(new URL('../package.json', import.meta.url)), {}).version || '?';

/**
 * modjolt evidence add <mod> <file> --alt "<what it shows>"   select a real picture or transcript for the mod's page
 * modjolt evidence <mod>                                      what is selected, and for which content
 * modjolt evidence rm <mod> <name>                            unselect it
 * A selection is the author's choice of what the page shows; publishing still needs the person's approval of the plan.
 */
export async function evidence(a, out) {
  const root = requireRoot();
  const cfg = loadCfg(root);
  const sub = ['add', 'rm'].includes(a._[0]) ? a._[0] : null;
  const id = checkId((sub ? a._[1] : a._[0]) || cfg.open || '');
  if (!cfg.order.includes(id) && cfg.open !== id) throw new ApexError(`"${id}" is not a mod here.`, 'modjolt status');
  if (sub === 'add') {
    const file = a._[2];
    if (!file || !fs.existsSync(file)) throw new ApexError('Name a picture or transcript file that exists.', `modjolt evidence add ${id} <file> --alt "<what it shows>"`);
    if (typeof a.alt !== 'string' || !a.alt.trim()) throw new ApexError('Say what it shows, for people who cannot see it.', `modjolt evidence add ${id} ${file} --alt "<what it shows>"`);
    const name = selectEvidence(root, id, file, { alt: a.alt });
    out.lines.push(`✓ selected ${name} for "${id}"'s page (this version of the mod). It is published only inside a plan the user approves.`);
    out.next = `modjolt export ${id}`;
    return;
  }
  if (sub === 'rm') { out.lines.push(unselectEvidence(root, id, String(a._[2] || '')) ? `✓ unselected ${a._[2]}` : `${a._[2]} was not selected`); return; }
  const sel = selectedEvidence(root, id);
  out.lines.push(`evidence selected for "${id}": ${sel.now.length ? sel.now.map((e) => e.path).join(', ') : 'none'}${sel.stale.length ? `; of an earlier version (left out): ${sel.stale.join(', ')}` : ''}`);
}

// the line that best says why: the first that looks like an error, else the last line with words in it
const lastLine = (log) => {
  try {
    const lines = fs.readFileSync(log, 'utf8').trim().split('\n').filter((l) => /[A-Za-z0-9]{3}/.test(l));
    const err = lines.find((l) => /\b(\w*Error|expected|assert|not found|refused|cannot|failed)\b/i.test(l));
    return ((err || lines.pop() || '(no output)').trim()).slice(0, 240);
  } catch { return '(no output)'; }
};

function printResults(results, out) {
  for (const [id, list] of Object.entries(results)) {
    if (!list.length) { out.lines.push(`  ${id}: no checks`); continue; }
    const cells = list.map((r) => `${r.status === 'pass' ? '✓' : '✗'} ${r.name}${r.cached ? ' (same code, already green)' : ` ${secs(r.ms)}`}`);
    out.lines.push(`  ${id}: ${cells.join(' · ')}`);
  }
}

function targetMod(root, cfg, a) {
  const id = a.mod || cfg.open;
  if (!id) throw new ApexError('No mod is open.', 'add --mod <name>, or: modjolt edit <name>');
  return loadMod(root, checkId(id));
}

// nothing runs while someone else's unapproved mod is in the app: say so, with the one way on
const needsApproval = (root, why) => new ApexError(`Nothing was run: ${why}.`, /no sandbox/.test(why)
  ? 'an approval does not change this: this machine needs a working sandbox first (modjolt doctor says what is missing), or start from a fresh copy of the app: modjolt get'
  : `show the user what it touches (modjolt show <mod>) and ask them to run, in their own terminal (not through you): cd ${root} && ${process.env.MODJOLT_INVOKE || process.env.APEX_INVOKE || BRAND.command} approve`, 2);

function checkAdd(root, cfg, a, out) {
  const mod = targetMod(root, cfg, a);
  const [, name, ...cmd] = a._;
  const runCmd = cmd.join(' ').trim();
  if (!name || !runCmd || !/^[a-z0-9][a-z0-9-]*$/.test(name)) {
    if (name && runCmd) throw new ApexError(`"${name}" cannot be a check name: use lower-case letters, digits and dashes only (for example ${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'my-check'}).`, 'modjolt check add <name> "<command>"');
    throw new ApexError('Usage: modjolt check add <name> "<command>"', 'name: lower-case letters, digits, dashes; command: exits 0 when the behaviour is there');
  }
  // "modjolt check add <mod> <name> <command>": the mod's name taken for the check's, the check's name
  // glued onto the command. The check goes to the mod being edited; its name comes first.
  if ((cfg.order || []).includes(name) && cmd.length >= 2 && /^[a-z0-9][a-z0-9-]*$/.test(cmd[0])) {
    throw new ApexError(`"${name}" is a mod; a check is added to the mod being edited (${mod.id}) and its name comes first. Nothing was added.`, `modjolt check add ${cmd[0]} "${cmd.slice(1).join(' ').replace(/"/g, '\\"')}"`);
  }
  if (mod.lockChecks?.[name]) {
    throw new ApexError(`"${name}" is a saved check of "${mod.id}"; give the new one another name.`, `or change it on the record: edit it in mod.json, then modjolt check edit ${mod.id} --reason "<why>"`);
  }
  mod.checks = mod.checks.filter((c) => c.name !== name);
  const c = { name, run: runCmd };
  if (a.net) c.net = true;
  if (a.timeout) c.timeout = Number(a.timeout);
  mod.checks.push(c);
  saveMod(root, mod);
  out.lines.push(`✓ check "${name}" added to "${mod.id}"${c.net ? ' (allowed to use the network)' : ''}.`);
  out.next = `when all checks are registered: modjolt check ${mod.id}   (before the change: behaviour checks fail, guard checks pass). Time limit ${c.timeout || 600}s; change with --timeout <s>.`;
}

function checkRemove(root, cfg, a, out) {
  // check rm <name>, or check rm <mod> <name>
  const both = a._.length >= 3 && !a.mod;
  const mod = targetMod(root, cfg, both ? { ...a, mod: a._[1] } : a);
  const name = both ? a._[2] : a._[1];
  if (!name) throw new ApexError('Say which check.', `modjolt check rm <check-name>   (checks of "${mod.id}": ${mod.checks.map((c) => c.name).join(', ') || 'none'})`);
  if (!mod.checks.some((c) => c.name === name)) throw new ApexError(`"${mod.id}" has no check called "${name}".`, `its checks: ${mod.checks.map((c) => c.name).join(', ') || 'none'}`);
  mod.checks = mod.checks.filter((c) => c.name !== name);
  fs.rmSync(path.join(adir(root), 'logs', `${mod.id}--${name}.log`), { force: true });
  saveMod(root, mod);
  out.lines.push(`✓ check "${name}" removed from "${mod.id}".`);
  if (mod.lockChecks?.[name]) out.next = `it was a saved check, so put the removal on the record: modjolt check edit ${mod.id} --reason "<why>"`;
}

/** The only way a saved mod's checks may change: on the record, with a reason the user sees. */
function checkEdit(root, cfg, a, out) {
  const id = checkId(a._[1]);
  const mod = loadMod(root, id);
  if (!a.reason || String(a.reason).trim().length < 8) {
    throw new ApexError('A check change needs a real reason; the user will see it.', `modjolt check edit ${id} --reason "<what changed in the app that forced this>"`);
  }
  const files = lockedChanges(root, mod);
  if (!files.length) { out.lines.push(`No saved check of "${id}" has changed.`); return; }
  (mod.checkChanges ||= []).push({ at: new Date().toISOString(), reason: String(a.reason).trim(), files });
  relock(root, mod);
  saveMod(root, mod);
  out.lines.push(`✓ check change recorded for "${id}": ${files.join('; ')} — "${String(a.reason).trim()}"`);
  out.lines.push('  The changed checks will be proven again (they must fail without the mod). Tell the user about this change.');
  out.next = loadOp(root) ? 'modjolt continue' : `modjolt save ${id}`;
}

export async function save(a, out) {
  const root = requireRoot();
  requireNoOp(root);
  const cfg = loadCfg(root);
  const blocked = executionBlocked(root, cfg);
  if (blocked) throw needsApproval(root, blocked);
  const t0 = Date.now();
  let id = a._[0] || cfg.open;
  if (!id) throw new ApexError('No mod is open.', 'modjolt save <mod-name> "<what the change does>"   to keep the current changes as a new mod');
  checkId(id);
  if (!fs.existsSync(modDir(root, id))) {
    // capture: the work was done first, name it now
    const intent = a._.slice(1).join(' ').trim();
    if (!intent) throw new ApexError(`There is no mod "${id}" yet.`, `modjolt save ${id} "<what the change does, in the user's words>"`);
    if (!isDirty(root)) throw new ApexError(`There are no changes in the app to save as "${id}".`, `modjolt new ${id} "<intent>"   then make the change`);
    fs.mkdirSync(path.join(modDir(root, id), 'checks'), { recursive: true });
    fs.writeFileSync(path.join(modDir(root, id), 'intent.md'), intent + '\n');
    saveMod(root, { id, title: titleOf(intent), requires: [], checks: [], proven: {} });
  }
  let mod = loadMod(root, id);
  // a save stopped after it committed the mod and before it recorded it (its output closed early, a kill): the commit
  // is the work, so the record is finished now instead of the mod being reported as having no changes
  if (!cfg.order.includes(id)) {
    const stack = stackCommits(root, cfg.base.sha);
    const stray = stack.find((c) => c.id === id);
    if (stray) {
      cfg.order = stack.map((c) => c.id).filter((x) => x === id || cfg.order.includes(x));
      regenPatch(root, id, stray.sha, cfg.base);
      saveCfg(root, cfg);
      out.lines.push(`  finished an earlier save of "${id}" that was stopped part way (its change was kept; its checks run again now)`);
    }
  }
  const existing = cfg.order.includes(id);
  const dirty = isDirty(root);
  if (!existing && !dirty) throw new ApexError(`"${id}" has no changes in the app yet.`, 'make the change, then: modjolt save');
  if (existing && checksChanged(root, mod)) {
    throw new ApexError(`Saved checks of "${id}" were changed (${lockedChanges(root, mod).join('; ')}).`, `undo that, or put it on the record: modjolt check edit ${id} --reason "<why>"`, 2);
  }
  for (const other of cfg.order.filter((o) => o !== id)) {
    if (checksChanged(root, loadMod(root, other))) {
      throw new ApexError(`The checks of another mod, "${other}", were changed.`, `undo that change, or: modjolt check edit ${other} --reason "<why>"`, 2);
    }
  }

  // what a check wrote into the app is never saved into a mod (it would be installed and run as the user)
  const leftovers = checkLeftovers(root);
  if (leftovers.length) {
    throw new ApexError(`A check changed these files of the app, and they are still as it left them: ${leftovers.slice(0, 8).join(', ')}. They are not part of any mod.`, `look at them (modjolt diff), undo them (git checkout -- <file> / delete the new files), then: modjolt save`, 2);
  }
  // 1. green: this mod's checks, then everyone else's, on the tree as it is now
  const order = existing ? cfg.order : [...cfg.order, id];
  const results = await runChecks(root, { ...cfg, order }, [id, ...order.filter((o) => o !== id)], { useCache: !dirty });
  const all = failures(results);
  // a check this machine cannot run does not stop a save: the mod is kept, marked as not checked here
  const unrun = notRunHere(all);
  const bad = all.filter((b) => !b.refused);
  if (bad.length) {
    const own = bad.filter((b) => b.id === id);
    out.lines.push(own.length ? `✗ "${id}" is not working yet:` : `✗ "${id}" works, but it breaks another mod:`);
    out.lines.push(...describeFailures(bad));
    out.code = 1;
    out.next = (own.length ? (existing ? 'fix the code (not the saved checks), then: modjolt save' : 'fix the code, or the check if it is the check that is wrong (allowed until the mod is saved), then: modjolt save') : 'change the code so both mods work, then: modjolt save'
      ) + '   (to give up this change instead: modjolt discard, which returns to the last verified state)';
    return;
  }

  // An extension of a saved mod is proven on its own: against the mod as it was
  // before this change (or before the first change that is still unproven).
  const before = headSha(root);
  const extending = existing && (dirty || !!mod.ext);
  // (an imported mod can carry the mark without the earlier state being here: then this change starts afresh)
  const baseHere = mod.ext && git(root, ['cat-file', '-e', `${mod.ext.base}^{commit}`], { ok: true }).code === 0;
  const extBase = baseHere ? mod.ext.base : before;
  const knownBefore = baseHere ? mod.ext.names : Object.keys(mod.proven || {});

  // 2. record: one commit per mod
  if (!existing) {
    const sha = commitMod(root, id, { worked: true });
    cfg.order = order;
    regenPatch(root, id, sha, cfg.base);
  } else if (dirty) {
    foldInto(root, cfg.base.sha, id);
    for (const c of stackCommits(root, cfg.base.sha)) regenPatch(root, c.id, c.sha, cfg.base);
  }
  rememberPasses(root, results);

  // 3. proof: checks without proof must fail when the mod is taken out
  for (const o of order) { const m = loadMod(root, o); recordNotRun(root, m, unrun.filter((b) => b.id === o).map((b) => b.name)); saveMod(root, m); }
  await proveAll(root, cfg, [id], { skip: { [id]: unrun.filter((b) => b.id === id).map((b) => b.name) } });
  mod = loadMod(root, id);
  let ext = null;
  if (extending) {
    const fresh = mod.checks.map((c) => c.name).filter((n) => !knownBefore.includes(n));
    const r = fresh.length ? await resultsAt(root, { ...cfg, order }, mod, extBase, fresh) : { fail: [], pass: [], unclear: [] };
    ext = { fresh, ...r };
    if (!r.fail.length && typeof a.reason === 'string' && a.reason.trim().length >= 10) {
      // a change that alters no behaviour (formatting, a refactor, a repair after an update) is put on record instead
      mod.sameBehaviour = [...(mod.sameBehaviour || []), { at: new Date().toISOString(), reason: a.reason.trim() }];
      ext.stated = a.reason.trim();
      delete mod.ext;
      git(root, ['update-ref', '-d', `refs/apex/ext/${id}`], { ok: true });
    } else if (r.fail.length) {
      delete mod.ext;
      git(root, ['update-ref', '-d', `refs/apex/ext/${id}`], { ok: true });
    } else {
      mod.ext = { base: extBase, names: knownBefore, since: mod.ext?.since || new Date().toISOString() };
      git(root, ['update-ref', `refs/apex/ext/${id}`, extBase], { ok: true }); // keeps that state reachable
    }
    saveMod(root, mod);
  }
  // saved while someone else's code could write this working copy: not run with the user's rights
  // until a person approves exactly this content (any earlier approval of it no longer counts)
  tookFromWorkingCopy(root, [id]);
  cfg.open = null;
  snapshot(root, cfg, `${existing ? 'change' : 'add'} ${id}`);

  const st = modState(root, mod);
  const others = order.length - 1;
  const ms = Date.now() - t0;
  if (st.state === 'not-run-here') {
    out.lines.push(`? ${id}: saved, ${stateWord(st)}. (${secs(ms)})`, ...notRunLines(id, st));
    out.next = `start the app and look at the feature with the user; tell them it was not checked on ${HERE}, never that it is verified. To put it in use: modjolt use`;
  } else if (st.state === 'incomplete') {
    // a check whose run without the mod was not run or timed out is never dropped in silence (E56)
    out.lines.push(`⚠ ${id}: saved, but NOT VERIFIED — ${st.names.unsettled.length} of its ${st.total} check(s) gave no clear answer without the mod${st.proven ? ` (${st.proven} proven: ${st.names.proven.join(', ')}` + (st.guards ? `; guards: ${st.names.guards.join(', ')}` : '') + ')' : ''}. (${secs(ms)})`);
    out.lines.push(...unsettledLines(id, st));
    out.next = `modjolt save ${id}   (again, on a quieter machine; or raise the time limit of ${st.names.unsettled.join(', ')} first). Do not tell the user it is verified until it says VERIFIED.`;
  } else if (st.state === 'partly') {
    out.lines.push(`⚠ ${id}: saved. What it did before is still verified (${st.proven} check(s) fail without the mod and pass with it), but the NEW change is NOT PROVEN. (${secs(ms)})`);
    out.lines.push(!ext?.fresh.length
      ? '  No check was added for the new behaviour, so nothing tells the mod as it was before from the mod as it is now.'
      : `  The new check(s) ${ext.fresh.join(', ')} already pass${ext.unclear.length ? ' (or could not run)' : ''} on the mod as it was before this change, so they do not show that the new part works.`);
    out.next = `modjolt edit ${id} → modjolt check add <name> "<a command that fails with the mod as it was and passes now>" → modjolt save   (do not tell the user the new part is verified until then). Only if the change alters no behaviour at all (formatting, a refactor): modjolt save ${id} --reason "<why no behaviour changed>"`;
  } else if (st.state === 'verified') {
    out.lines.push(`✓ ${id}: VERIFIED — ${st.proven} check(s) fail without it and pass with it${st.guards ? `, ${st.guards} guard(s) pass` : ''}${others ? `, ${others} other mod(s) still green` : ''}. (${secs(ms)})`);
    out.lines.push(`  proven: ${st.names.proven.join(', ')}${st.names.guards.length ? `   guards: ${st.names.guards.join(', ')}` : ''}`);
    if (ext?.stated) out.lines.push(`  the newest change is on record as changing no behaviour ("${ext.stated}"); it is covered by the existing checks only.`);
    if (ext?.fail.length) {
      out.lines.push(`  the new part is proven on its own: ${ext.fail.join(', ')} fail${ext.fail.length === 1 ? 's' : ''} with the mod as it was before this change and pass${ext.fail.length === 1 ? 'es' : ''} now.`);
      if (ext.pass.length) out.lines.push(`  (${ext.pass.join(', ')} already passed before this change: kept as guard(s) for the new part, not as proof of it)`);
    }
  } else {
    out.lines.push(`⚠ ${id}: saved, but UNVERIFIED — ${mod.checks.length ? 'none of its checks fails when the mod is taken out, so they do not detect it' : 'it has no checks'}. (${secs(ms)})`);
    out.next = `add a check that fails without the mod: modjolt edit ${id} → modjolt check add <name> "<command>" → modjolt save`;
  }
  // never leave the impression that everything is verified when another mod is not
  for (const other of order.filter((o) => o !== id)) {
    const om = loadMod(root, other);
    if (om.checks.length && modState(root, om).state !== 'verified' && om.checkChanges?.length) {
      out.lines.push(`  ! "${other}" is UNVERIFIED: its checks were changed and not proven again yet. Run: modjolt save ${other}`);
      out.next = `modjolt save ${other}   (then tell the user)`;
    }
  }
  const deps = (mod.files || []).filter((f) => DEP_FILE.test(f));
  if (deps.length) {
    out.lines.push(`  note: this mod changes dependency files (${deps.join(', ')}). Anyone who imports it will have to approve it by hand.`);
    out.lines.push(`  If the user's request did not need that: modjolt edit ${id}, then git checkout ${cfg.base.sha.slice(0, 10)} -- ${deps.join(' ')}, then modjolt save.`);
  }
  if (!cfg.overlay) out.lines.push(cfg.commands.run ? `  the user's copy starts with (as recorded; ModJolt does not try it): ${cfg.commands.run}\n  to show it live: modjolt run -- <arguments>   (one modjolt command; not the program's path)` : `  the user's copy is in ${root}. Work out how they start it, record it (modjolt config run "<command>") and tell them.`);
  out.op = { type: 'save', id, state: st.state, proven: st.proven, guards: st.guards, ms };
  const inUse = useState(root, cfg);
  out.lines.push(inUse ? `  ${inUse.line}` : `  This is ${st.state === 'verified' ? 'verified' : 'saved'} in the copy above; the app the user runs day to day is not changed until that copy is put in use: modjolt use`);
  if (!out.next) out.next = inUse && !inUse.stale ? 'tell the user it is done and verified, and how to run it; they can ask for the next change' : (cfg.overlay ? 'modjolt use --overlay --preview   (every file and line it would change in the user\'s own configuration; show it and ask them first), then modjolt use --overlay, then tell the user it is done and verified' : 'modjolt use   (make this copy the app the user really runs), then tell the user it is done and verified');
}

const DEP_FILE = /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|poetry\.lock|uv\.lock|Pipfile\.lock|go\.sum|Cargo\.lock|Gemfile\.lock|composer\.lock)$/;

// ---- the stack -------------------------------------------------------------------

export async function remove(a, out) {
  const root = requireRoot();
  const cfg = loadCfg(root);
  const id = checkId(a._[0]);
  if (!cfg.order.includes(id)) throw new ApexError(`"${id}" is not installed.`, 'modjolt status');
  const gone = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const o of cfg.order) {
      if (!gone.has(o) && loadMod(root, o).requires.some((r) => gone.has(r.id || r))) { gone.add(o); grew = true; }
    }
  }
  if (gone.size > 1 && !a['with-dependents']) {
    const deps = [...gone].filter((g) => g !== id).join(', ');
    throw new ApexError(`Other mods are built on "${id}": ${deps}.`, `modjolt remove ${id} --with-dependents   removes them too (ask the user first)`, 2);
  }
  const order = cfg.order.filter((o) => !gone.has(o));
  await startOp(root, cfg, { type: 'remove', note: [...gone].join(', '), base: cfg.base, order, drop: [...gone] }, out);
}

export async function update(a, out) {
  const root = requireRoot();
  requireNoOp(root);
  requireClean(root);
  const cfg = loadCfg(root);
  const { remote } = cfg.upstream;
  const f = git(root, ['fetch', '-q', '--tags', '--force', remote], { ok: true });
  if (f.code !== 0) throw new ApexError(`Could not reach upstream: ${f.err.trim().split('\n').pop()}`, 'check the network, then: modjolt update');
  const target = a._[0] ? resolveRef(root, remote, a._[0]) : latestRelease(root, remote, cfg.base?.ref);
  if (target.sha === cfg.base.sha) {
    out.lines.push(`Already on ${cfg.base.ref}; nothing newer upstream.`);
    return;
  }
  const n = Number(git(root, ['rev-list', '--count', `${cfg.base.sha}..${target.sha}`], { ok: true }).out.trim()) || 0;
  const back = Number(git(root, ['rev-list', '--count', `${target.sha}..${cfg.base.sha}`], { ok: true }).out.trim()) || 0;
  // moving to an earlier release (rolling back) has no new upstream commits: say what it is instead of "0 commits"
  const how = !n && back ? `an earlier release, ${back} upstream commit${back === 1 ? '' : 's'} back` : `${n} upstream commit${n === 1 ? '' : 's'}`;
  out.lines.push(`updating ${cfg.base.ref} → ${target.ref} (${how}), carrying ${cfg.order.length} mod(s)…`);
  // code can be rolled back, stored data cannot: say so before a release that changes how data is stored
  const data = git(root, ['diff', '--name-only', cfg.base.sha, target.sha], { ok: true }).out.split('\n')
    .filter((f) => /(^|\/)(migrations?|alembic|db\/migrate|schema)(\/|\.)|\.sql$|(^|\/)schema\.(prisma|rb|graphql)$/i.test(f));
  if (data.length) {
    out.lines.push(`  ! ${target.ref} changes how the app stores its data (${data.slice(0, 4).join(', ')}${data.length > 4 ? `, +${data.length - 4} more` : ''}).`);
    out.lines.push('    ModJolt can roll the code back, not the data: once the new version has run on the user\'s data, the old one may not read it. Back up the app\'s data before using the new version.');
  }
  await startOp(root, cfg, { type: 'update', note: `${cfg.base.ref} → ${target.ref}`, base: target, order: cfg.order }, out);
}

export async function cont(a, out) {
  const root = requireRoot();
  await continueOp(root, loadCfg(root), { modArg: a.mod }, out);
}

export async function abort(a, out) {
  const root = requireRoot();
  abortOp(root, out);
  // the dependencies of the restored version, not those of the cancelled one
  const cfg = loadCfg(root);
  if (cfg.commands?.install && !installedNow(root, cfg)) {
    try {
      const r = await installIfChanged(root, cfg, '', { force: true });
      if (r.ran) out.lines = out.lines.filter((l) => !l.includes('dependencies were reinstalled for the cancelled version')).concat('  dependencies reinstalled for the restored version');
    } catch (e) { out.lines.push(`  ! reinstalling the restored version's dependencies failed: ${e.message.split('\n')[0]}   (modjolt install)`); }
  }
}

function snapshots(root) {
  return git(adir(root), ['log', '--format=%H%x1f%cr%x1f%s']).out.trim().split('\n').map((l) => {
    const [sha, when, msg] = l.split('\x1f');
    return { sha, when, msg };
  });
}

export async function history(a, out) {
  const root = requireRoot();
  snapshots(root).slice(0, 30).forEach((s, i) => out.lines.push(`  ${String(i).padStart(2)}  ${s.msg}  (${s.when})`));
  out.lines.push('modjolt rollback <number> returns to the state right after that line (line 0 is now); modjolt undo = rollback 1. Going back is itself undoable.');
}

export async function rollback(a, out) {
  const root = requireRoot();
  requireNoOp(root);
  requireClean(root);
  const list = snapshots(root);
  const n = a._[0] === undefined ? 1 : Number(a._[0]);
  if (!Number.isInteger(n) || n < 1 || n >= list.length) throw new ApexError('There is no such earlier state.', 'modjolt history');
  const snap = list[n];
  const aa = adir(root);
  // restore the old records as a NEW entry, so going back can itself be undone
  // what is set up on this machine (not part of any earlier state) is carried over
  const here = loadCfg(root);
  git(aa, ['rm', '-rqf', '--ignore-unmatch', '.']); // -f: settings noted since the last entry are not an obstacle
  git(aa, ['checkout', snap.sha, '--', '.']);
  const cfg = loadCfg(root);
  cfg.use = here.use || null;
  if (here.overlay) cfg.overlay = here.overlay; // set up on this machine, like use
  // and so is how the app is installed, built, tested and started (modjolt config install|build|test|run): going back
  // to an earlier state of the mods never puts back the commands guessed when the copy was made (E38)
  if (here.commands && typeof here.commands === 'object') {
    if (here.commands.build !== cfg.commands?.build) fs.rmSync(path.join(aa, 'cache.json'), { force: true }); // results of another build say nothing
    cfg.commands = { ...here.commands };
  }
  const before = lockHash(root);
  removeProjectAgentFiles(root);
  git(root, ['checkout', '-q', '-B', LIVE, cfg.live]);
  writeProjectAgentFiles(root);
  cfg.open = null;
  const inst = await installIfChanged(root, cfg, before);
  snapshot(root, cfg, `back to: ${snap.msg}`);
  out.lines.push(`✓ back to the state after "${snap.msg}" (${snap.when}): version ${cfg.base.ref}, mods: ${cfg.order.join(', ') || 'none'}.`);
  if (inst.ran) out.lines.push(`  dependencies reinstalled (${secs(inst.ms)})`);
  out.next = 'tell the user what state they are back in; modjolt undo once more returns to where they were';
}

// ---- looking ---------------------------------------------------------------------

export async function status(a, out) {
  const root = requireRoot();
  const cfg = loadCfg(root);
  const op = loadOp(root);
  out.lines.push(`${cfg.app}  ·  version ${cfg.base.ref}  ·  ${root}`);
  // an update (or import) stopped part way is the first thing to say: someone coming back later, or a new agent
  // session, would otherwise read "NOT CHECKED" below and not know why
  if (op) {
    const conflicted = git(root, ['diff', '--name-only', '--diff-filter=U'], { ok: true }).out.trim().split('\n').filter(Boolean);
    const what = op.type === 'update' && op.base?.ref ? `an update to ${op.base.ref}` : `an ${op.type}`;
    out.lines.push(`  ! ${what} is stopped part way${conflicted.length ? `: conflict markers in ${conflicted.slice(0, 5).join(', ')}` : ''}.${cfg.use?.kind === 'link' ? ' The command in use still runs the last good state.' : ''}`);
  }
  // what follows describes the live branch; a copy left elsewhere (an interrupted modjolt test) is said first
  const off = !op && offLive(root);
  if (off) {
    out.lines.push(`  ! this copy is not where your mods are: ${off}. Results of the app or its tests here are not your mods'.`);
    out.next = `run any modjolt command that changes the project (it puts back a copy an interrupted command left elsewhere), or: git checkout ${LIVE}`;
  }
  const newer = !a.remote && !op ? newerRelease(root, cfg) : null;
  if (newer) out.lines.push(`  ★ a new release is out: ${newer} (this copy is on ${cfg.base.ref}). modjolt update moves to it and carries every mod, checks re-run.`);
  if (a.remote) {
    git(root, ['fetch', '-q', '--tags', cfg.upstream.remote], { ok: true });
    const latest = latestRelease(root, cfg.upstream.remote, cfg.base?.ref);
    out.lines.push(latest.sha === cfg.base.sha ? '  up to date with upstream' : `  upstream has ${latest.ref}: modjolt update`);
  }
  if (!cfg.order.length) out.lines.push('  no mods yet');
  const json = [];
  for (const id of cfg.order) {
    const mod = loadMod(root, id);
    // one state for status, export, README, listing and publish plan (checks.mjs verification)
    const v = verification(root, mod);
    const st = v.st;
    const bits = [statusWord(v).padEnd(10), `${st.proven} proven${st.guards ? `, ${st.guards} guard` : ''}`];
    if (st.vm) bits.push(`browser checks (${[...st.names.vmProven, ...st.names.vmGuards].join(', ')}) ran in ModJolt's Linux VM on this Mac (${st.vm.chromium}), not on macOS`);
    if (mod.sameBehaviour?.length) bits.push(`${mod.sameBehaviour.length} change(s) recorded as not altering behaviour`);
    if (st.state === 'partly') bits.push(`its newest change is NOT proven (no check tells it from the mod as it was before): modjolt edit ${id}, add such a check, modjolt save`);
    if (st.state === 'not-run-here') bits.push(`${st.names.notRun.join(', ')} ${st.names.notRun.length === 1 ? 'needs' : 'need'} a browser and did not run here; the mod can be used`);
    if (st.state === 'incomplete') bits.push(`NOT VERIFIED: ${st.names.unsettled.join(', ')} neither proven nor a guard (no clear answer without the mod: not run or timed out): modjolt save ${id} on a quieter machine, or raise its time limit`);
    // a VM verdict holds only for exactly the code here now (checks.mjs modState): that is checked on this code
    if (v.status === 'failed' && !op) bits.push(`FAILED on this exact code: ${v.checks.filter((c) => c.result === 'fail').map((c) => c.name).join(', ')} (modjolt check)`);
    else if (mod.checks.length && !v.exact && !op && st.state !== 'not-run-here') bits.push('not checked on this exact code yet (modjolt check)');
    if (mod.requires.length) bits.push(`on top of ${mod.requires.map((r) => r.id || r).join(', ')}`);
    if (mod.origin) bits.push(isApproved(root, mod) ? (mod.origin.firstParty ? 'shipped with the tool' : (approvalOf(mod.origin.approval || mod.origin.hash)?.by === 'simulated' ? 'imported, approved in a SIMULATION (not by you)' : 'imported, approved by you')) : `imported; its checks run isolated. To run it as your app, approve it in your own terminal: ${approveStep(root, id)}`);
    if (lockedChanges(root, mod).length) bits.push(`saved checks were changed: modjolt check edit ${id} --reason "<why>", then modjolt save ${id}`);
    if (mod.checkChanges?.length) bits.push(`${mod.checkChanges.length} check change(s): "${mod.checkChanges.at(-1).reason}"`);
    out.lines.push(`  ${id.padEnd(24)} ${bits.join(' · ')}`);
    json.push({ id, ...st, verification: { status: v.status, exact: v.exact, date: v.date, checks: v.checks }, origin: mod.origin?.source, requires: mod.requires });
  }
  const acc = Object.keys(cfg.acceptedTests || {}).length;
  const testedOn = `${cfg.base.sha}:${cfg.order.join(',')}`;
  if (acc) out.lines.push(cfg.testedOn === testedOn
    ? `  ${acc} of the app's own test(s) fail on purpose with these mods (accepted; see: modjolt test)`
    : `  ${acc} of the app's own test(s) were accepted as failing on purpose, but the version or the mods changed since the app's tests last ran: modjolt test`);
  else if (cfg.order.length && cfg.commands.test && cfg.testedOn !== testedOn) out.lines.push("  the app's own tests have not been run on this version with these mods (modjolt test)");
  if (cfg.commands.run) out.lines.push(`  run this copy: ${cfg.commands.run}`);
  const inUse = useState(root, cfg);
  if (inUse) out.lines.push(`  ${inUse.line}`);
  else if (cfg.order.length) out.lines.push('  not set up yet as the app the user runs day to day: modjolt use');
  if (cfg.open) out.lines.push(`  open: "${cfg.open}"${isDirty(root) ? ' (unsaved changes)' : ''} → modjolt save`);
  else if (!op && isDirty(root)) out.lines.push('  unsaved changes that belong to no mod → modjolt save <mod-name> "<what they do>"');
  if (op) {
    out.lines.push(`  IN PROGRESS: ${op.type} ${op.note} — stopped at ${op.phase === 'apply' ? `"${op.pending}" (does not apply)` : `checks (${(op.failing || []).join(', ')})`}`);
    if (op.phase === 'apply') {
      const files = git(root, ['diff', '--name-only', '--diff-filter=U'], { ok: true }).out.split('\n').filter(Boolean);
      if (files.length) out.lines.push(`    conflict markers are in: ${files.join(', ')}   (intent: .apex/mods/${op.pending}/intent.md, its previous code: .apex/mods/${op.pending}/patch.diff)`);
    }
    out.next = 'modjolt continue   (after fixing; each changed file goes to the mod that owns it)   or   modjolt abort';
  }
  if (!sandboxKind()) out.lines.push(`  note: no sandbox on this machine${noSandboxWhy()}; someone else's mods are refused here (modjolt doctor)`);
  out.json = { app: cfg.app, base: cfg.base, newerRelease: newer, mods: json, open: cfg.open, op: op ? { type: op.type, phase: op.phase } : null, offLive: off || null };
}

/**
 * modjolt diff                         what is changed in the app right now (not yet saved)
 * modjolt diff <mod>                   the change a mod makes
 * modjolt diff <from> <to> [-- files]  between two commits (as update's review lines print)
 * Read-only. An agent's own tool may refuse to run git in a copy it does not know (Claude Code does); ModJolt runs it
 * here with external diff programs and text conversion off, so nothing in the app's settings runs.
 */
export async function diff(a, out) {
  const root = requireRoot();
  const cfg = loadCfg(root);
  const dash = a._.indexOf('--');
  const refs = (dash === -1 ? a._ : a._.slice(0, dash));
  const files = dash === -1 ? [] : a._.slice(dash + 1);
  for (const x of [...refs, ...files]) if (typeof x !== 'string' || x.startsWith('-')) throw new ApexError(`Not a commit, mod or file: ${JSON.stringify(x)}`, 'modjolt diff [<mod> | <from> <to>] [-- <files>]');
  const safe = ['-c', 'core.pager=cat', '-c', 'diff.external=', '--no-pager'];
  let args;
  if (!refs.length) {
    const st = run('git', [...safe, 'status', '--short', '--untracked-files=all', '--', ...files.length ? files : ['.', ':!.apex']], { cwd: root });
    out.lines.push(st.out.trim() ? `changed now (not saved yet):\n${st.out.trimEnd()}` : 'nothing changed since the last save');
    args = ['diff', 'HEAD'];
  } else if (refs.length === 1 && cfg.order.includes(refs[0])) {
    const c = stackCommits(root, cfg.base.sha).find((x) => x.id === refs[0]);
    if (!c) throw new ApexError(`No commit for "${refs[0]}" here.`, 'modjolt status');
    args = ['show', '--format=%s%n', c.sha];
  } else if (refs.length === 2) {
    for (const r of refs) if (git(root, ['rev-parse', '-q', '--verify', `${r}^{commit}`], { ok: true }).code !== 0) throw new ApexError(`Not a commit here: ${r}`, 'modjolt diff <from> <to> -- <files>');
    args = ['diff', refs[0], refs[1]];
  } else {
    throw new ApexError(`"${refs[0]}" is not a mod here, and a comparison needs two commits.`, `modjolt diff   |   modjolt diff <mod> (mods: ${cfg.order.join(', ') || 'none'})   |   modjolt diff <from> <to> -- <files>`);
  }
  const r = run('git', [...safe, ...args, '--no-ext-diff', '--no-textconv', '--stat', '--patch', '--', ...files.length ? files : ['.', ':!.apex']], { cwd: root });
  if (r.code !== 0) throw new ApexError(`git could not show it: ${r.err.trim().split('\n').pop()}`, 'modjolt status');
  const lines = r.out.trimEnd().split('\n');
  const MAX = 600;
  out.lines.push(...lines.slice(0, MAX));
  if (lines.length > MAX) out.lines.push(`… ${lines.length - MAX} more lines: name the files after --`);
}

export async function show(a, out) {
  const root = requireRoot();
  const id = checkId(a._[0]);
  const mod = loadMod(root, id);
  const st = modState(root, mod);
  out.lines.push(`${id}: ${st.state === 'vm-verified' ? `${stateWord(st)} (browser checks ran in Debian in ModJolt's VM, ${st.vm.chromium}; not on macOS)` : st.state === 'not-run-here' ? stateWord(st) : st.state}`, ...unsettledLines(id, st), ...notRunLines(id, st));
  out.lines.push(...readIntent(root, id).split('\n').map((l) => `  ${l}`));
  for (const c of mod.checks) out.lines.push(`  check ${c.name}: ${c.run}`);
  out.lines.push(`  files: ${(mod.files || []).join(', ')}`);
  for (const ch of mod.checkChanges || []) out.lines.push(`  check change ${ch.at.slice(0, 10)}: ${ch.reason}`);
}

/** The three words a person sees for a mod: it works, try it yourself (and why), or it is broken. */
export function plainState(v) {
  if (v.status === 'failed') return { word: 'Broken', mark: '✗', why: `fails on this code: ${v.checks.filter((c) => c.result === 'fail').map((c) => c.name).join(', ')}` };
  if (v.status === 'verified' || v.status === 'vm-verified') return { word: 'Works', mark: '✓', why: v.status === 'vm-verified' ? `checked in ModJolt's Linux VM on ${HERE}` : `checked on ${HERE}${v.date ? `, ${v.date}` : ''}` };
  const st = v.st;
  const why = v.status === 'no-checks' ? 'it has no checks'
    : st.state === 'not-run-here' ? `${st.names.notRun.join(', ')} need${st.names.notRun.length === 1 ? 's' : ''} a browser and did not run on ${HERE}`
      : st.state === 'partly' ? 'its newest change is not proven by a check'
        : st.state === 'incomplete' ? `${st.names.unsettled.join(', ')} gave no clear answer`
          : 'its checks have not run on this exact code yet (modjolt check)';
  return { word: 'Try it yourself', mark: '•', why };
}

/** modjolt card [mod]: one short result card a person can read and share. */
export async function card(a, out) {
  const root = requireRoot();
  const cfg = loadCfg(root);
  const ids = a._[0] ? [checkId(a._[0])] : cfg.order.slice(-1);
  if (!ids.length) throw new ApexError('No mods in this copy yet.', 'modjolt new <mod-name> "<what it should do>"');
  const json = [];
  const newer = newerRelease(root, cfg);
  for (const id of ids) {
    const mod = loadMod(root, id);
    const v = verification(root, mod);
    const p = plainState(v);
    const fromCatalog = catalogMods().find((m) => mod.origin?.source && (m.pins || []).some((x) => `https://github.com/${m.repo}/tree/${x.commit}/${m.path}`.replace(/\/$/, '') === mod.origin.source));
    const what = fromCatalog?.benefit || readIntent(root, id).split('\n').map((l) => l.trim()).find(Boolean) || id;
    const proven = v.history.proven.length;
    const guards = v.history.guards.length;
    const ev = selectedEvidence(root, id).now.map((e) => path.join(adir(root), 'evidence', id, e.path));
    const shot = (() => { try { return fs.readdirSync(path.join(adir(root), 'evidence', id)).filter((f) => /\.(png|jpe?g|gif|txt)$/.test(f)).map((f) => path.join(adir(root), 'evidence', id, f)); } catch { return []; } })();
    const share = mod.origin?.source && /^https:\/\//.test(mod.origin.source) ? mod.origin.source : null;
    const rows = [
      `${p.mark} ${p.word}   ${id}  ·  ${cfg.app} ${cfg.base.ref}`,
      `  ${what.length > 96 ? `${what.slice(0, 93)}...` : what}`,
      '',
      `  Proof     ${proven ? `${proven} test${proven === 1 ? '' : 's'} fail${proven === 1 ? 's' : ''} without the feature and pass${proven === 1 ? 'es' : ''} with it` : 'no test proves it yet'}${guards ? `, and ${guards} more check${guards === 1 ? 's' : ''} the rest of the app still works` : ''}`,
      `  Tested    ${p.why}`,
      `  Updates   when ${(() => { const [o, n] = cfg.app.split('/'); return ['cli', 'app', 'core', 'server'].includes(n) ? o : n; })()} updates, modjolt update brings the feature along and tests it again`,
    ];
    if (newer) rows.push(`  ★ New     ${cfg.app} ${newer} is out: modjolt update`);
    if (share) rows.push(`  Share     ${share}`);
    for (const f of [...new Set([...ev, ...shot])].slice(0, 3)) rows.push(`  Picture   ${f}`);
    const w = Math.max(...rows.map((r) => r.length)) + 2;
    out.lines.push(`┌${'─'.repeat(w)}┐`, ...rows.map((r) => `│ ${r.padEnd(w - 1)}│`), `└${'─'.repeat(w)}┘`);
    json.push({ id, app: cfg.app, version: cfg.base.ref, state: p.word, why: p.why, what, proven, guards, files: mod.files || [], share, pictures: [...new Set([...ev, ...shot])] });
  }
  out.json = { cards: json };
  out.next = 'show this card to the user as it is; then show the feature itself working (before and after)';
}

export async function config(a, out) {
  const root = requireRoot();
  const cfg = loadCfg(root);
  const [key, ...val] = a._;
  if (!key) return describeCommands(cfg, out);
  if (key === 'overlay' || key === 'overlay-file' || key === 'version') { configOverlay(root, cfg, key, val, a, out); saveCfg(root, cfg); return; }
  if (!Object.keys(COMMAND_USES).includes(key)) throw new ApexError('Usage: modjolt config <install|build|test|run> "<command>"   (config overlays: modjolt config overlay <folder or file> <~/folder or file>; modjolt config overlay-file <path> <strategy>; modjolt config version "<command>" [--match "<pattern>"] | --pin)');
  if (val.length === 0) {
    out.lines.push(`${key}: ${cfg.commands[key] || '(none)'}`);
    return;
  }
  cfg.commands[key] = val.join(' ').trim() || undefined;
  saveCfg(root, cfg);
  if (key === 'build') fs.rmSync(path.join(adir(root), 'cache.json'), { force: true }); // results of the old build say nothing about the new one
  out.lines.push(`✓ ${key}: ${cfg.commands[key] || '(cleared)'}`);
  out.next = key === 'install' ? 'modjolt install' : key === 'test' ? 'modjolt test' : key === 'run' ? 'tell the user this is how they start their copy' : 'modjolt check   (the build runs before the checks)';
}

// the mod this copy was fetched for (get --for), else both ways forward: a published mod or a new change
const FOR_FILE = (root) => path.join(adir(root), 'tmp', 'import-next');
const firstStep = (root) => {
  let ref = '';
  try { ref = fs.readFileSync(FOR_FILE(root), 'utf8').trim(); } catch { /* none */ }
  return ref ? `modjolt import ${ref}` : 'to use a published mod: modjolt find "<what they want>" (or modjolt import <its ref>); to make a new change: modjolt new <mod-name> "<what they asked for>"';
};

export async function install(a, out) {
  const root = requireRoot();
  const cfg = loadCfg(root);
  const nextStep = loadOp(root) ? 'modjolt continue' : cfg.order.length ? 'modjolt check' : firstStep(root);
  if (!cfg.commands.install) {
    out.lines.push('Nothing to install: no install command is recorded for this app. If it does need dependencies: modjolt config install "<command>"');
    out.next = nextStep;
    return;
  }
  if (installedNow(root, cfg) && !a.fresh) {
    out.lines.push('✓ dependencies are already installed for this version (nothing was run; to force it: modjolt install --fresh)');
    out.next = nextStep;
    return;
  }
  const r = await installIfChanged(root, cfg, '', { force: true });
  out.lines.push(`✓ dependencies installed (${secs(r.ms)})${r.steps?.length ? `, isolated in ${r.steps.length === 3 ? 'three' : 'two'} steps:` : ''}`);
  for (const st of r.steps || []) out.lines.push(`    ${st.label}: ${secs(st.ms)}`);
  // what ModJolt fetched for install scripts (prefetch.mjs): name, version, hash source, verified or refused
  for (const l of r.prefetched || []) out.lines.push(`    prefetched ${l.name} ${l.version}${l.for ? ` (for ${l.for.join(', ')})` : ''}: ${l.status}; hash source: ${l.source}`);
  if (r.dropped?.length) out.lines.push(`  ! left out: optional ${r.dropped.join(', ')}, whose install script failed (npm does the same); the app runs without ${r.dropped.length > 1 ? 'them' : 'it'}.`);
  if (r.restored?.length) out.lines.push(`  the install rewrote ${r.restored.join(', ')}; put back as the app ships it, so it does not end up inside a mod.`);
  out.next = nextStep;
}

export { lockHash, readJson, writeJson };

/** What isolation this machine has, and why not when it has none (read-only; no project needed). */
export async function doctor(a, out) {
  const kind = sandboxKind();
  const s = sandboxStatus() || {};
  out.lines.push(`platform: ${process.platform} ${process.arch}, ${os.release()}, node ${process.versions.node}`);
  if (process.platform === 'linux') {
    out.lines.push(s.bwrap ? `bubblewrap: ${s.bwrap.version || '?'} at ${s.bwrap.path}${s.bwrap.setuid ? ' (setuid root)' : ''}${s.bwrap.disableUserns ? '' : ' (cannot refuse nested user namespaces: 0.8 or later can)'}` : 'bubblewrap: not installed');
    for (const [k, v] of Object.entries(s.sysctl || {})) out.lines.push(`  ${k} = ${v}`);
    if (s.wsl && s.wsl.wsl) out.lines.push(`WSL: yes (${s.wsl.why.join(', ')}); Windows drives and /run/WSL are closed to isolated steps, and a Windows program must not start inside them`);
  }
  out.lines.push(kind ? `sandbox: ${kind}, working${kind === 'bwrap' ? ' (checked just now with the flags every step uses: ModJolt\'s state unreadable, no write outside the app, no network' + (s.wsl && s.wsl.wsl ? ', no Windows program' : '') + ')' : ''}`
    : `sandbox: none (${s.reason || 'unknown'}). Your own mods work; someone else's mods, and the checks of a config overlay (Omarchy), are refused on this machine.`);
  // Linux: the browser for checks is started exactly as for a check, and its own sandbox looked at
  let browser = null;
  if (process.platform === 'linux') {
    browser = linuxBrowserProbe();
    out.lines.push(browser.ok
      ? `browser for checks: ${browser.chrome}, started by ModJolt in a sandbox of its own; Chromium's own sandbox: active (checked just now: ${browser.renderers} renderer(s) in user, PID and network namespaces of their own, with a seccomp-bpf filter)`
      : `browser for checks: refused (${browser.why}). Checks that start "$CHROME" fail with this reason; ModJolt never starts the browser without its own sandbox.`);
  }
  if (process.platform === 'darwin' && kind) {
    const chrome = realBrowser();
    out.lines.push(chrome
      ? `browser for checks: ${chrome}, started by ModJolt under its sandbox profile with Chrome's own sandbox off (macOS cannot run it inside another sandbox), for your own mods only. Where someone else's code is or was in the project, checks that start "$CHROME" are refused with the reason (see SECURITY.md, Browsers).`
      : 'browser for checks: none found (Google Chrome or Chromium in /Applications, or CHROME)');
    browser = { ok: !!chrome, chrome: chrome || null, why: chrome ? null : 'no browser found', untrusted: 'refused' };
  }
  // what stops a first mod before any of the above matters: git, a Node.js ModJolt supports, room for app copies
  // (a large app is several GB), and GitHub within reach (apps and mods come from there)
  const gitV = run('git', ['--version'], { ok: true });
  out.lines.push(gitV.code === 0 ? `git: ${gitV.out.trim().replace(/^git version /, '')}` : `git: not found. ModJolt needs it${process.platform === 'darwin' ? ' (xcode-select --install)' : ''}`);
  const major = Number(process.versions.node.split('.')[0]);
  const nodeOk = major >= 20;
  if (!nodeOk) out.lines.push(`node: ${process.versions.node} is older than ModJolt supports (20, 22 or 24)`);
  let free = null;
  try { const st = fs.statfsSync(fs.existsSync(apexHome()) ? apexHome() : os.homedir()); free = (st.bavail * st.bsize) / 1e9; } catch { /* unknown */ }
  if (free !== null) out.lines.push(`disk: ${free.toFixed(1)} GB free where app copies go${free < 5 ? '. Low: a large app (VS Code, about 5 GB) will not fit; a small one (HTTPie, jq) will' : ''}`);
  const gh = run('git', ['ls-remote', '--heads', 'https://github.com/modjolt/modjolt'], { ok: true, timeout: 8000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  out.lines.push(gh.code === 0 ? 'github.com: reachable' : `github.com: not reachable (${(gh.err || '').trim().split('\n').pop() || 'no answer in 8s'}). Apps and mods are fetched from there.`);
  out.json = { platform: process.platform, sandbox: kind, reason: s.reason || null, wsl: !!(s.wsl && s.wsl.wsl), git: gitV.code === 0, node: process.versions.node, nodeSupported: nodeOk, diskFreeGB: free === null ? null : Math.round(free * 10) / 10, github: gh.code === 0, ...(browser ? { browser: { ok: !!browser.ok, chrome: browser.chrome || null, reason: browser.ok ? null : browser.why, ...(browser.untrusted ? { untrusted: browser.untrusted } : {}) } } : {}) };
  if (!kind || gitV.code !== 0) out.code = 1;
}
