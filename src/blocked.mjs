// When an isolated step is refused a write, say so: which path, which rule, what to do.
//
// The sandbox's own record of what it refused is not readable on macOS (sandbox-exec's deny reports go to a
// log only an administrator can read), and bubblewrap keeps none. So what a step was refused is read from what
// it printed (EPERM, EACCES, EROFS: "Operation not permitted", "Read-only file system"), each path is matched
// against the rules it broke (sandbox.mjs), and a step that keeps retrying the same refused write, or stops
// making progress, is stopped with that explanation instead of waiting for its time limit (execLogged).

import fs from 'node:fs';
import path from 'node:path';
import { OUTPUT_NAMES, protectedRel, readableRoots } from './sandbox.mjs';

const DENIED = /\b(EPERM|EACCES|EROFS)\b|operation not permitted|read-only file system|permission denied/i;
// a path in a line that reports a refusal: quoted ('…', "…", `…`) or before ": Operation not permitted" (sh, cp, rm, mkdir)
const QUOTED = /['"`](\/[^'"`\n]+|\.{0,2}\/?[\w.@+-][^'"`\n]*\/[^'"`\n]*|[\w.@+-]+\.[\w]+)['"`]/g;
const PREFIX = /(?:^|\s)((?:\/|\.{1,2}\/|[\w.@+-]+\/)[^\s:'"]*|[\w.@+-]+\.[\w]+): (?:Operation not permitted|Read-only file system|Permission denied)/gi;

/** Paths named in lines that report a refused write, with how often each was named: Map(path → count). */
export function deniedPaths(text) {
  const out = new Map();
  for (const line of String(text || '').split('\n')) {
    if (!DENIED.test(line)) continue;
    const found = new Set();
    for (const m of line.matchAll(QUOTED)) found.add(m[1]);
    for (const m of line.matchAll(PREFIX)) found.add(m[1]);
    for (const p of found) out.set(p, (out.get(p) || 0) + 1);
  }
  return out;
}

/**
 * Why an isolated step may not write `p` (absolute, or relative to `cwd`), in words, or null when no rule of
 * ModJolt's explains it. `root` is the folder the sandbox opened (the project, or a snapshot), `zone` its zone.
 */
export function whyBlocked(p, { root, cwd = root, zone = null, build = false, install = false, outputs = [] }) {
  const abs = path.resolve(cwd || root, p);
  const real = (x) => { try { return fs.realpathSync(x); } catch { return x; } };
  const r = real(root);
  let a = abs;
  // (resolve what exists of it: a link inside the app can lead out of it)
  for (let d = abs, rest = ''; d !== path.dirname(d); rest = path.join(path.basename(d), rest), d = path.dirname(d)) if (fs.existsSync(d)) { a = path.join(real(d), rest); break; }
  const inside = (x, d) => x === d || x.startsWith(`${d}/`);
  // A venv link (.apex/venv/bin/python) to a Python outside the folders the sandbox opens (uv's own
  // downloaded interpreter, say) fails as "Operation not permitted" on the link, but nothing was written
  // and there is nothing to delete: name that Python and how to remake the environment instead.
  const linkSegs = path.relative(r, abs).split(path.sep);
  if (linkSegs.length === 4 && linkSegs[0] === '.apex' && linkSegs[1] === 'venv' && linkSegs[2] === 'bin') {
    let target = null;
    try { if (fs.lstatSync(abs).isSymbolicLink()) target = fs.realpathSync(abs); } catch { /* no link, or a broken one: the rules below */ }
    if (target) {
      if (!readableRoots(r, zone).some((d) => d && inside(target, d))) {
        return { rule: 'unreadable Python', why: `this link leads to ${target}, which is outside the folders the sandbox opens, so isolated steps cannot read that Python`, fix: 'make the environment again with the system Python, for example: modjolt config install \'uv venv -q --clear -p /usr/bin/python3 .apex/venv && uv pip install -q -p .apex/venv/bin/python -e .\' then: modjolt install' };
      }
      a = abs; // a readable Python: judge the link where it sits, not where it leads
    }
  }
  if (zone && inside(a, real(zone))) return null;
  // macOS mktemp (and anything else asking for the per-user temporary folder) ignores $TMPDIR: name the one fix
  if (!inside(a, r) && /^\/(?:private\/)?var\/folders\/[^/]+\/[^/]+\/T\//.test(a)) return { rule: 'outside the app', why: 'this is the Mac\'s own temporary folder, closed to isolated steps; macOS mktemp uses it whatever $TMPDIR says', fix: 'give mktemp a place in $TMPDIR: mktemp -d "$TMPDIR/x.XXXXXX" (Python\'s tempfile already uses $TMPDIR)' };
  if (!inside(a, r)) return { rule: 'outside the app', why: 'isolated steps write only inside the app\'s folder and their own zone ($TMPDIR, the stand-in home folder); everything else on this computer is closed to them', fix: 'write temporary files to $TMPDIR and build output to $MODJOLT_BUILD or a build folder inside the app' };
  const rel = path.relative(r, a);
  const segs = rel.split(path.sep);
  if (segs[0] === '.git' || segs.includes('.git')) return { rule: 'git data', why: 'git\'s own data (.git) decides what git checks out and can make git run programs: no isolated step writes it' };
  if (segs[0] === '.apex' && !(build && segs[1] === 'build') && !(install && segs[1] === 'venv')) return { rule: 'ModJolt\'s records', why: 'ModJolt\'s own folder (.apex) is closed to isolated steps; a build writes only $MODJOLT_BUILD (.apex/build) there' };
  const outRels = (outputs || []).map((o) => path.relative(r, o)).filter((x) => x && !x.startsWith('..')).map((x) => x.split(path.sep));
  if (!protectedRel(segs, { install, build, outRels })) return null;
  const name = segs.at(-1).toLowerCase();
  const inOut = segs.length > 1 && OUTPUT_NAMES.includes(segs.find((s) => OUTPUT_NAMES.includes(s)) || '');
  if (name === 'package.json' && build && inOut) {
    return { rule: 'dependency files', why: `a build may write a package.json only inside a build-output folder (one of ${OUTPUT_NAMES.slice(0, 6).join(', ')}, … that git ignores, that holds no tracked file and that no workspace pattern of the app names); ${segs.slice(0, segs.findIndex((s) => OUTPUT_NAMES.includes(s)) + 1).join('/')} is not one here`, fix: 'make git ignore that folder (add it to .gitignore), or build into $MODJOLT_BUILD' };
  }
  if (/^(package\.json|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|go\.(mod|sum)|cargo\.(toml|lock)|pyproject\.toml|uv\.lock)$/.test(name)) return { rule: 'dependency files', why: 'the app\'s dependency files decide what the next install fetches: only install steps write them (a build may write a package.json only inside a build-output folder git ignores)' };
  return { rule: 'protected names', why: 'agent instructions, editor and CI folders, git hooks and package-manager configuration are never written by an isolated step, at any depth, build-output folders included (an AI agent or a later install would read them as instructions)' };
}

/** The refused writes in `text` that ModJolt's rules explain: [{ path (relative to root where inside), rule, why, fix, count }]. */
export function blockedWrites(text, ctx) {
  const out = [];
  for (const [p, count] of deniedPaths(text)) {
    const w = whyBlocked(p, ctx);
    if (!w) continue;
    const abs = path.resolve(ctx.cwd || ctx.root, p);
    const shown = abs.startsWith(`${ctx.root}/`) ? path.relative(ctx.root, abs) : abs;
    if (!out.some((x) => x.path === shown)) out.push({ path: shown, count, ...w });
  }
  return out;
}

/** A stop for execLogged's watchLog: the same refused write reported again and again (a tool retrying it). */
export function retryWatcher(ctx, { times = 20 } = {}) {
  const counts = new Map();
  return (text) => {
    for (const [p, n] of deniedPaths(text)) counts.set(p, (counts.get(p) || 0) + n);
    for (const [p, n] of counts) if (n >= times) { const w = whyBlocked(p, ctx); if (w) return `it tried ${n} times to write ${p}, which the sandbox refuses (${w.rule})`; }
    return null;
  };
}

/** Words for a step that failed or was stopped, naming each refused write, the rule and what to do; '' when none applies. */
export function blockedAdvice(list, step = 'the build') {
  if (!list.length) return '';
  const lines = list.slice(0, 5).map((b) => `    ${b.path}: refused (${b.rule}): ${b.why}${b.fix ? `. What to do: ${b.fix}` : ''}`);
  const leftover = list.some((b) => b.rule !== 'unreadable Python') ? '\n    If a file there is left over from an earlier build made outside the sandbox, delete that build folder (it is build output: git ignores it) and run this again.' : '';
  const head = list.every((b) => b.rule === 'unreadable Python') ? `${step} could not read the app's Python:` : `${step} was refused these writes by the sandbox:`;
  return `${head}\n${lines.join('\n')}${list.length > 5 ? `\n    … and ${list.length - 5} more` : ''}${leftover}`;
}

/**
 * Before a build: files in its output folders (and in folders of an output's name that are no build output here) that
 * this isolated build may not change or delete, left by an earlier build made outside the sandbox. A build that
 * empties its output folder first (Next.js does) is refused there, and may retry for ever without a word.
 * Returns [{ path (relative), dir (relative), rule, why }], at most `max`.
 */
export function leftoversBefore(root, { dirs = [], refused = [] } = {}, { max = 5 } = {}) {
  const r = fs.realpathSync(root);
  const outRels = dirs.map((d) => path.relative(r, d)).filter((x) => x && !x.startsWith('..')).map((x) => x.split(path.sep));
  const out = [];
  for (const { dir, why: notOut } of [...dirs.map((dir) => ({ dir, why: null })), ...refused]) {
    const walk = (d, depth) => {
      if (out.length >= max || depth > 6) return;
      let ents = [];
      try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const e of ents) {
        if (out.length >= max) return;
        if (e.name === 'node_modules') continue;
        const abs = path.join(d, e.name);
        const segs = path.relative(r, abs).split(path.sep);
        if (segs[0] === '..') return;
        if (protectedRel(segs, { build: true, outRels })) {
          const w = whyBlocked(abs, { root: r, build: true, outputs: dirs });
          out.push({ path: segs.join('/'), dir: path.relative(r, dir), rule: w?.rule || 'protected', why: notOut ? `${path.relative(r, dir)} is not a build-output folder here: ${notOut}` : (w?.why || '') });
        } else if (e.isDirectory()) walk(abs, depth + 1);
      }
    };
    if (fs.existsSync(dir) && !fs.lstatSync(dir).isSymbolicLink()) walk(dir, 0);
  }
  return out;
}
