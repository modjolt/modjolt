// From a verified change to the app the user really runs.
// Deliberately small: a launcher on the PATH for programs, and plain, recorded
// guidance for the cases ModJolt cannot do itself (a container image, a library
// inside another project). No deployment system.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ApexError, run, shell } from './util.mjs';
import { loadCfg, loadMod, requireRoot, saveCfg, treeSha, isDirty, pythonScripts } from './project.mjs';
import { approveStep, isApproved, modState, notRunLines, overlayPlansWaiting } from './checks.mjs';
import { activate, activeLine, currentLink, deactivate } from './activate.mjs';
import { taintedProject } from './sandbox.mjs';
import { userCommand } from './brand.mjs';
import { loadOp } from './stack.mjs';
import { runChecks } from './checks.mjs';
import { describePlan, installOverlay, installedVersion, overlayLine, planOverlay, recoverOverlay, removeOverlay, rootsOf } from './overlay.mjs';

const MARK = '# made by modjolt';
// launchers made before the rename carry the old mark: still ours, refreshed or removed like new ones
const LEGACY_MARK = '# made by apex';
const ours = (t) => t.includes(MARK) || t.includes(LEGACY_MARK);
const short = (p) => (p.startsWith(os.homedir()) ? `~${p.slice(os.homedir().length)}` : p);
const appName = (cfg, root) => String(cfg.app || '').split('/').pop().replace(/\.git$/, '') || path.basename(root);

// the ways this app is normally used, read from its files
export function waysToUse(root, cfg) {
  const has = (f) => fs.existsSync(path.join(root, f));
  const name = appName(cfg, root);
  const ways = [];
  if (cfg.commands?.run) ways.push({ kind: 'link', text: `as a command on this machine: modjolt use --link [folder]   (puts "${name}" in ~/.local/bin, or in the folder given; it always runs this copy as it is now, also after updates. Undo: modjolt use --off)` });
  const dockerfile = ['Dockerfile', 'docker/Dockerfile', 'docker/default.Dockerfile', 'Containerfile'].find(has);
  if (dockerfile) {
    ways.push({ kind: 'docker', text: `as a container (the app ships a ${dockerfile}): docker build -t ${name.toLowerCase()}:modjolt ${dockerfile === 'Dockerfile' ? '' : `-f ${path.join(root, dockerfile)} `}${root}\n      then use the image "${name.toLowerCase()}:modjolt" where the user's compose file or run command names the official image; their data volume stays as it is.\n      When that is done, put it on record: modjolt use --note "<what now runs the customised copy>"` });
  }
  const pkg = has('package.json') ? JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) : null;
  if (pkg?.name && !dockerfile) ways.push({ kind: 'npm', text: `inside another project that depends on ${pkg.name}: in that project run  npm install ${root}\n      then: modjolt use --note "<which project now uses this copy>"` });
  if ((has('pyproject.toml') || has('setup.py')) && !dockerfile) ways.push({ kind: 'pip', text: `inside another Python environment: <that environment's pip> install -e ${root}\n      then: modjolt use --note "<which environment now uses this copy>"` });
  return ways;
}

// A Python app's own commands, installed into its private environment by ModJolt's install: those it declares
// (pyproject, setup.cfg, setup.py), and the scripts it ships in bin/ (AWS CLI installs bin/aws that way).
// The one named like the app comes first (aws-cli → aws), helper scripts (completers) last.
export function venvPrograms(root, cfg) {
  const vbin = path.join(root, '.apex', 'venv', 'bin');
  if (!fs.existsSync(vbin)) return [];
  let shipped = [];
  try { shipped = fs.readdirSync(path.join(root, 'bin')).filter((n) => !n.includes('.') && !/complete/i.test(n)); } catch { /* none */ }
  const names = [...new Set([...pythonScripts(root), ...shipped])].filter((n) => fs.existsSync(path.join(vbin, n)));
  const want = appName(cfg, root).toLowerCase();
  const rank = (n) => (n.toLowerCase() === want ? 0 : n.toLowerCase() === want.replace(/[-_]?cli$/, '') ? 1 : 2);
  return names.map((n, i) => ({ n, i })).sort((x, y) => rank(x.n) - rank(y.n) || x.i - y.i).map((x) => path.join(vbin, x.n));
}

// Programs ModJolt itself built for this copy: the obvious thing to start when no
// start command is recorded, or when the recorded one points at a build that is gone.
export function builtPrograms(root, cfg) {
  const b = path.join(root, '.apex', 'build');
  const want = appName(cfg, root).toLowerCase();
  const found = [];
  for (const d of [b, path.join(b, 'target', 'release'), path.join(b, 'target', 'debug'), path.join(b, 'bin')]) {
    let names = [];
    try { names = fs.readdirSync(d); } catch { continue; }
    for (const n of names) {
      const f = path.join(d, n);
      try {
        const st = fs.statSync(f);
        if (st.isFile() && (st.mode & 0o111) && !n.includes('.')) found.push({ f, n, m: st.mtimeMs });
      } catch { /* gone */ }
    }
  }
  // the one named like the app first, then the most recently built
  return found.sort((x, y) => (y.n.toLowerCase() === want) - (x.n.toLowerCase() === want) || y.m - x.m).map((x) => x.f);
}

// The launcher runs the activated snapshot (src/activate.mjs), never the working copy
// ModJolt checks, updates and repairs in. With no snapshot it refuses: it never falls back.
// (the marker of a launcher that runs the sealed copy outside the project; older ones are rewritten)
const SAFE = 'modjolt-copy-in-use-3';
// a path for sh, single-quoted
const shq = (p) => `'${p.split("'").join(`'\\''`)}'`;
/**
 * The run command with the working copy's paths replaced by the copy in use, as shell variables
 * inserted the way the quoting around them needs (the copy's path has a space in it on macOS:
 * ~/Library/Application Support/…, and a home folder may have one too).
 */
function rewriteRun(cmd, root) {
  const subs = [[path.join(root, '.apex', 'build'), 'B'], [root, 'T']];
  let out = '';
  let q = null; // null, "'" or '"'
  for (let i = 0; i < cmd.length;) {
    const hit = subs.find(([from]) => cmd.startsWith(from, i));
    if (hit) {
      const v = `\${MODJOLT_${hit[1]}}`;
      out += q === '"' ? v : q === "'" ? `'"${v}"'` : `"${v}"`;
      i += hit[0].length;
      continue;
    }
    const c = cmd[i];
    if (q === null && c === '\\' && i + 1 < cmd.length) { out += c + cmd[i + 1]; i += 2; continue; }
    if (q === '"' && c === '\\' && i + 1 < cmd.length) { out += c + cmd[i + 1]; i += 2; continue; }
    if (q === null && (c === '"' || c === "'")) q = c;
    else if (q === c) q = null;
    out += c;
    i += 1;
  }
  return out;
}
function launcher(root, cfg, file, cmd) {
  const cur = currentLink(root);
  const tree = path.join(cur, 'tree');
  const run = rewriteRun(cmd, root);
  const anywhere = run.includes('${MODJOLT_T}') && !/&&|;|\|/.test(run);
  // `exec VAR=1 prog` is not a command sh can run (exit 127): a run command that starts with settings goes through env (F-E006)
  const body = anywhere ? `exec ${/^[A-Za-z_][A-Za-z0-9_]*=/.test(run) ? 'env ' : ''}${run} "$@"` : `cd "$MODJOLT_T" && ${run} "$@"`;
  return `#!/bin/sh\n${MARK}: runs the customised copy of ${cfg.app} in ${root}\n# it runs the last finished, verified state (${SAFE}), never a copy ModJolt is still checking\n# remove with: modjolt use --off   (inside that folder)\nMODJOLT_T=${shq(tree)}\nMODJOLT_B=${shq(path.join(cur, 'build'))}\nif [ ! -d "$MODJOLT_T" ]; then\n  echo "modjolt: no finished copy of ${cfg.app} is ready to run; inside ${root} run: modjolt use --link" >&2\n  exit 1\nfi\nif [ -f ${shq(path.join(cur, 'SIMULATED'))} ] && [ "$MODJOLT_OPERATOR_SIMULATION" != 1 ]; then\n  echo "modjolt: this copy of ${cfg.app} was approved only in a test simulation, not by you; inside ${root} run: modjolt approve" >&2\n  exit 1\nfi\n${body}\n`;
}

// Checks of an imported mod run in the sandbox; the app the user runs does not: it has their
// files, their network and their accounts. So someone else's code becomes the command in use
// only with the user's own approval of exactly that content, given at their keyboard.
export function unapprovedImports(root, cfg) {
  return (cfg.order || []).map((id) => loadMod(root, id)).filter((m) => m.origin && !isApproved(root, m)).map((m) => m.id);
}
const approvalNeeded = (root, ids) => new ApexError(
  `${ids.map((i) => `"${i}"`).join(', ')} ${ids.length > 1 ? 'are' : 'is'} someone else's code. Its checks ran isolated, but the app you use runs with your own rights (your files, network and accounts), so it is used only once you approve it yourself.`,
  `ask the user to read what it touches (modjolt show ${ids[0]}) and, if they trust it, run in their own terminal: cd ${root} && ${ids.map((i) => approveStep(root, i)).join(' && ')}   then: modjolt use --link`, 2);

// a launcher made before snapshots ran the working copy itself: from now on it runs only a
// finished snapshot (or refuses). Done after every command, whatever its outcome.
const legacyCopyUsable = (root, text) => text.includes('.apex/active/current') && !fs.existsSync(path.join(currentLink(root), 'tree'))
  && fs.existsSync(path.join(root, '.apex', 'active', 'current', 'tree')) && !taintedProject(root);
export function upgradeLauncher(root, cfg) {
  const u = cfg?.use;
  try {
    if (u?.kind !== 'link' || !u.cmd || !fs.existsSync(u.path)) return;
    const t = fs.readFileSync(u.path, 'utf8');
    if (!ours(t) || (t.includes(SAFE) && t.includes('SIMULATED'))) return;
    // made by 0.3.0-rc.16 or earlier for a finished copy in the project (.apex/active): while no copy has been
    // made in the new place, and no one else's code ever ran here, it keeps running that copy; the next
    // finished change (or modjolt use --link) moves it. Where someone else's code ran, it refuses instead.
    if (legacyCopyUsable(root, t)) return;
    fs.writeFileSync(u.path, launcher(root, cfg, u.path, u.cmd), { mode: 0o755 });
  } catch { /* a launcher that cannot be read or written is reported by modjolt status */ }
}

/** After a command that finishes a state: make it the one in use (only when a launcher is set up). */
export async function refreshUse(root, cfg, out) {
  const u = cfg.use;
  // a config overlay is the user's own files: never rewritten by itself after a change, only by modjolt use --overlay
  if (u?.kind === 'overlay') {
    recoverOverlay(root, out); // whether it is this state is said once, by the summary of what finished (useState)
    return;
  }
  if (u?.kind !== 'link' || !fs.existsSync(u.path) || !ours(fs.readFileSync(u.path, 'utf8'))) return;
  const waiting = unapprovedImports(root, cfg);
  upgradeLauncher(root, cfg);
  if (waiting.length) {
    out.lines.push(`  ! "${u.name}" still runs the previous finished state: ${waiting.join(', ')} ${waiting.length > 1 ? 'need' : 'needs'} the user's own approval before it runs with their rights (in their terminal: ${approveStep(root, waiting[0])}; then modjolt use --link)`);
    return;
  }
  try {
    const r = await activate(root, cfg, { note: (l) => process.stderr.write(`${l}\n`) });
    if (r.changed) out.lines.push(`  "${u.name}" now runs this state (switched in one step after it was finished${r.took ? `; prepared in ${r.took}` : ''})`);
  } catch (e) {
    out.lines.push(`  ! "${u.name}" still runs the previous finished state: ${e.message}`);
    return;
  }
  const text = fs.readFileSync(u.path, 'utf8');
  if (!text.includes(SAFE) && u.cmd) fs.writeFileSync(u.path, launcher(root, cfg, u.path, u.cmd), { mode: 0o755 });
}

export function useState(root, cfg) {
  const u = cfg.use;
  if (cfg.overlay && (u?.kind === 'overlay' || !u)) { const st = overlayLine(root, cfg); return { line: `overlay: ${st.line}`, stale: st.stale }; }
  if (!u) return null;
  if (u.kind === 'link') {
    const text = fs.existsSync(u.path) ? fs.readFileSync(u.path, 'utf8') : '';
    if (!ours(text)) return { line: `the launcher ${short(u.path)} is gone: modjolt use --link`, stale: true };
    // a launcher made by an earlier ModJolt runs the working copy itself: it is replaced on the next modjolt use --link
    if (!text.includes(SAFE) && legacyCopyUsable(root, text)) return { line: `in use: the command "${u.name}" (${short(u.path)}) runs the finished copy an earlier ModJolt made; the next finished change (or modjolt use --link) moves it to the new place`, stale: false };
    if (!text.includes(SAFE)) return { line: `the command "${u.name}" (${short(u.path)}) was made by an older ModJolt and runs the copy ModJolt works in; make it safe with: modjolt use --link`, stale: true };
    const a = activeLine(root, cfg);
    return { line: `in use: the command "${u.name}" (${short(u.path)}) ${a ? a.text : 'has no finished copy to run yet: modjolt use --link'}`, stale: !a };
  }
  const same = !isDirty(root) && u.tree === treeSha(root);
  return same ? { line: `in use: ${u.text}` } : { line: `in use: ${u.text} — but the app changed since that was recorded. If that step copies or builds from this folder (an image, an install into another project), repeat it; then record it again: modjolt use --note "…"`, stale: true };
}

// ModJolt's variables in a recorded command, replaced by the paths they stand for (quotes as written)
// both names: MODJOLT_BUILD / MODJOLT_ROOT (documented) and APEX_BUILD / APEX_ROOT (run commands recorded before the rename)
// (and {copy}, the copy's folder as an export writes it, which the user may also use in their own command)
const expandVars = (cmd, root) => cmd.replace(/\$\{?(?:MODJOLT|APEX)_BUILD\}?/g, path.join(root, '.apex', 'build')).replace(/\$\{?(?:MODJOLT|APEX)_ROOT\}?/g, root).split('{copy}').join(root);
const firstWord = (cmd) => ((cmd || '').trim().match(/^"([^"]*)"|^'([^']*)'|^(\S+)/) || []).slice(1).find((x) => x !== undefined) || '';

export async function use(a, out) {
  const root = requireRoot();
  const cfg = loadCfg(root);
  // said every time: a mod verified in ModJolt's Linux VM was not browser-checked on this Mac
  if (!a.off) {
    for (const id of cfg.order || []) {
      const st = modState(root, loadMod(root, id));
      if (st.state === 'vm-verified') out.lines.push(`  note: browser checks of "${id}" ran in ModJolt's Linux VM on this Mac (${st.vm.chromium}); the macOS build you run was not browser-checked.`);
      if (st.state === 'not-run-here') out.lines.push(...notRunLines(id, st));
    }
  }
  // a Python app with no start command recorded yet (a copy made before ModJolt read its commands): its own command
  if (!a.off && !a.note && !cfg.commands?.run) {
    const own = venvPrograms(root, cfg)[0];
    if (own) {
      cfg.commands = { ...(cfg.commands || {}), run: own };
      saveCfg(root, cfg);
      out.lines.push(`  starting this copy means running its own command: ${own}   (recorded; change with: modjolt config run "<command>")`);
    }
  }
  // the command is named after the program that is started when that is a built file (a repository called "server" builds "gotify")
  const prog = firstWord(expandVars(cfg.commands?.run || '', root));
  const built = prog.startsWith(path.join(root, '.apex', 'build')) || (prog.startsWith(path.join(root, '.apex', 'venv', 'bin')) && venvPrograms(root, cfg).includes(prog)) ? path.basename(prog) : null;
  let name = typeof a.as === 'string' ? a.as : (built || appName(cfg, root));

  if (cfg.overlay && (a.overlay || a.off)) return useOverlay(root, cfg, a, out);
  if (a.overlay) throw new ApexError('This copy is not a config overlay.', 'modjolt config overlay <folder of the copy> <user folder, e.g. ~/.config>');

  if (a.off) {
    if (cfg.use?.kind === 'link' && fs.existsSync(cfg.use.path) && ours(fs.readFileSync(cfg.use.path, 'utf8'))) fs.rmSync(cfg.use.path);
    cfg.use = null;
    saveCfg(root, cfg);
    deactivate(root);
    out.lines.push('✓ this copy is no longer set up as the one in use (the copy itself is untouched).');
    out.next = 'tell the user';
    return;
  }

  if (a.note) {
    if (typeof a.note !== 'string' || a.note.trim().length < 8) throw new ApexError('Say what now runs the customised copy.', 'modjolt use --note "<for example: docker image linkding:modjolt, used by ~/linkding/compose.yml>"');
    if (isDirty(root)) throw new ApexError('There are unsaved changes; what is in use would not match what is verified.', 'modjolt save   then: modjolt use --note "…"');
    cfg.use = { kind: 'note', text: a.note.trim(), tree: treeSha(root), at: new Date().toISOString() };
    saveCfg(root, cfg);
    out.lines.push(`✓ recorded: ${cfg.use.text}`);
    out.lines.push('  ModJolt did not do or test this step itself. After an update or another change, modjolt status says that this step has to be repeated.');
    out.next = 'tell the user what now runs their customised copy';
    return;
  }

  if (a.link) {
    {
      // no start command, or one that points at a build that is no longer there: use what ModJolt built
      const first = firstWord(expandVars(cfg.commands?.run || '', root));
      const gone = first && first.startsWith(path.join(root, '.apex', 'build')) && !fs.existsSync(first);
      if (!cfg.commands?.run || gone) {
        // a Python app's own command in its private environment counts as what ModJolt built (the install made it)
        const progs = [...venvPrograms(root, cfg).slice(0, 1), ...builtPrograms(root, cfg)];
        const pick = progs.length === 1 || (progs[0] && path.basename(progs[0]).toLowerCase() === appName(cfg, root).toLowerCase()) ? progs[0] : null;
        if (!pick) {
          throw new ApexError(`How this copy is started is not recorded${gone ? ' correctly (the recorded program does not exist)' : ' yet'}.${progs.length ? `\n  Programs ModJolt built here:\n    ${progs.slice(0, 6).join('\n    ')}` : ''}`, 'modjolt config run "<command that starts this copy, with full paths>"   then: modjolt use --link');
        }
        cfg.commands.run = pick;
        saveCfg(root, cfg);
        out.lines.push(`  starting this copy means running the program ModJolt built: ${pick}   (recorded; change with: modjolt config run "<command>")`);
      }
    }
    const runFirst = firstWord(expandVars(cfg.commands.run, root));
    // named after the program ModJolt built, or the app's own command in its environment (never after the interpreter)
    if (typeof a.as !== 'string' && (runFirst.startsWith(path.join(root, '.apex', 'build')) || venvPrograms(root, cfg).includes(runFirst))) name = path.basename(firstWord(expandVars(cfg.commands.run, root)));
    if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new ApexError(`"${name}" cannot be a command name.`, 'modjolt use --link --as <name>');
    const where = typeof a.link === 'string' ? a.link : (a._[0] || (typeof a.dir === 'string' ? a.dir : null) || (typeof a.to === 'string' ? a.to : null));
    const dir = path.resolve(where ? where.replace(/^~(?=\/|$)/, os.homedir()) : path.join(os.homedir(), '.local', 'bin'));
    const file = path.join(dir, name);
    if (fs.existsSync(file) && !ours(fs.readFileSync(file, 'utf8'))) {
      throw new ApexError(`${short(file)} already exists and was not made by ModJolt; it is left alone.`, `modjolt use --link --as ${name}-mod   (or another folder: modjolt use --link <folder>)`);
    }
    // the launcher runs in the user's own shell, where ModJolt's variables do not exist
    const cmd = expandVars(cfg.commands.run, root);
    if (isDirty(root)) throw new ApexError('There are unsaved changes; the command would not run a finished state.', 'modjolt save (or modjolt discard), then: modjolt use --link');
    if (loadOp(root)) throw new ApexError('An update, import or removal is not finished yet.', 'modjolt continue or modjolt abort, then: modjolt use --link');
    // one launcher per copy: an earlier one made by ModJolt elsewhere is taken away
    if (cfg.use?.kind === 'link' && cfg.use.path !== file && fs.existsSync(cfg.use.path) && ours(fs.readFileSync(cfg.use.path, 'utf8'))) fs.rmSync(cfg.use.path);
    const waiting = unapprovedImports(root, cfg);
    if (waiting.length) throw approvalNeeded(root, waiting);
    // the copy in use: a snapshot of this finished state, apart from the copy ModJolt works in
    const act = await activate(root, cfg, { note: (l) => process.stderr.write(`${l}\n`) });
    if (act.changed && act.took) out.lines.push(`  prepared the copy in use (its own checkout, dependencies and build) in ${act.took}`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, launcher(root, cfg, file, cmd), { mode: 0o755 });
    cfg.use = { kind: 'link', path: file, name, cmd, at: new Date().toISOString() };
    saveCfg(root, cfg);
    const anywhere = cmd.includes(root) && !/&&|;|\|/.test(cmd);
    out.lines.push(`✓ "${name}" now runs this customised copy: ${short(file)}`);
    out.lines.push(`  It starts: ${cmd}${anywhere ? '' : '   (from inside the copy, so paths given to it are relative to that folder)'}`);
    out.lines.push('  It follows this copy safely: after modjolt save, update, remove or undo has finished it switches to the new state in one step; while ModJolt checks or repairs, it keeps running the last finished state.');
    const onPath = (process.env.PATH || '').split(':').map((p) => path.resolve(p)).includes(dir);
    const found = run(shell(), ['-c', `command -v ${name}`]).out.trim();
    if (!onPath) out.lines.push(`  ! ${short(dir)} is not on the PATH. The user adds this line to their shell profile:  export PATH="${dir}:$PATH"`);
    else if (found && path.resolve(found) !== file) out.lines.push(`  ! typing "${name}" still starts ${found}, which comes earlier on the PATH. Either move ${short(dir)} to the front of the PATH, or choose another name: modjolt use --link --as ${name}-mod`);
    else out.lines.push(`  Try it: ${name} --help   (or however it is normally started)`);
    out.next = 'start it once the way the user would, to see it work, and tell them the command';
    return;
  }

  // no option: where things stand, and the ways forward
  const st = useState(root, cfg);
  out.lines.push(`The customised copy of ${cfg.app} is in ${root}.`);
  out.lines.push(cfg.commands?.run ? `  it starts with: ${cfg.commands.run}` : '  how it starts is not recorded yet: modjolt config run "<command, with full paths>"');
  out.lines.push(st ? `  ${st.line}` : '  It is not yet set up as the app the user runs day to day. Until then their usual app is unchanged.');
  const ways = waysToUse(root, cfg);
  if (ways.length) {
    out.lines.push('  Ways to put it in use (ask the user how they normally run the app, then pick one):');
    for (const w of ways) out.lines.push(`    - ${w.text}`);
  }
  out.next = st && !st.stale ? 'tell the user how their customised app runs' : 'ask the user how they normally run this app, do the matching step above, and start it once to see it work';
}

// A config overlay (src/overlay.mjs): the mods' files, written into the user's own configuration.
async function useOverlay(root, cfg, a, out) {
  const ov = cfg.overlay;
  const where = rootsOf(ov).map((r) => r.to).join(', ');
  if (recoverOverlay(root, out)) out.lines.push('');
  if (a.off) {
    const r = removeOverlay(root);
    if (cfg.use?.kind === 'overlay') { cfg.use = null; saveCfg(root, cfg); }
    out.lines.push(r.removed.length ? `✓ the overlay is out of ${where}: ${r.removed.map(short).join(', ')} ${r.removed.length > 1 ? 'are' : 'is'} exactly as before ModJolt wrote ${r.removed.length > 1 ? 'them' : 'it'}, apart from the user's own later edits (files it added are gone)` : `nothing of this copy is installed in ${where}`);
    for (const n of r.notes || []) out.lines.push(`  ${n}`);
    out.lines.push('  A running app or session still has what it loaded; it picks up the change at its next reload or start.');
    out.next = 'tell the user';
    return;
  }
  if (isDirty(root)) throw new ApexError('There are unsaved changes; what is installed would not match what is verified.', 'modjolt save   then: modjolt use --overlay');
  if (loadOp(root)) throw new ApexError('An update, import or removal is not finished yet.', 'modjolt continue or modjolt abort, then: modjolt use --overlay');
  if (!cfg.order.length) throw new ApexError('There is no mod to install yet.', 'modjolt new <mod> "<what the user asked for>"');
  const pin = ov.pins?.[cfg.base.sha];
  const v = ov.version ? installedVersion(ov) : null;
  // --preview: every file and line, nothing written (the version and the checks are said, not required)
  if (a.preview) {
    const p = planOverlay(root, cfg);
    out.lines.push(`modjolt use --overlay would change, in the user's own configuration (${where}):`);
    out.lines.push(...describePlan(root, p));
    for (const n of p.notes) out.lines.push(`  ${n}`);
    out.lines.push(!pin ? '  ! the installed version is not pinned yet: modjolt config version --pin' : v === pin ? `  installed version: ${pin.split('\n').join(' | ')} (the pinned one)` : `  ! the installed version (${(v || 'no answer').split('\n').join(' | ')}) is not the pinned one (${pin.split('\n').join(' | ')}): it would refuse`);
    const plans = overlayPlansWaiting(root, cfg);
    if (plans.length) out.lines.push(`  ! someone else's mod (${plans.map((x) => x.id).join(', ')}): this plan is not the one the user approved; modjolt use --overlay refuses until they approve it (modjolt approve, in their own terminal)`);
    out.lines.push('  Every check runs again before anything is written. Nothing was written now.');
    out.next = 'show the user this plan; only after they agree: modjolt use --overlay';
    return;
  }
  // pinned: the installed app must be exactly the version this copy is made for
  if (!ov.version || !pin) throw new ApexError(`It is not recorded which installed version this copy (${cfg.base.ref}) is made for; nothing was written.`, ov.version ? 'if the installed version is the one this copy is made for: modjolt config version --pin' : 'modjolt config version "<command that prints the installed version>"   then: modjolt config version --pin');
  if (v !== pin) throw new ApexError(`The installed version is not the one this copy was verified on; nothing was written.
  installed:   ${(v || '(the version command did not answer, or its output does not match the pattern)').split('\n').join(' | ')}
  this copy:   ${pin.split('\n').join(' | ')}`, `move the copy to the installed version and let its checks run there: modjolt update <its commit or tag>   then: modjolt config version --pin   and: modjolt use --overlay`);
  // someone else's mod is written into the user's own configuration only with their own approval
  const waiting = unapprovedImports(root, cfg);
  if (waiting.length) throw approvalNeeded(root, waiting);
  // and only with the file-by-file plan the person approved: a root, a strategy, an executable flag or the version changed since asks again
  const plans = overlayPlansWaiting(root, cfg);
  if (plans.length) throw new ApexError(`The plan for writing ${plans.map((x) => `"${x.id}"`).join(', ')} into the user's own configuration is not the one the user approved (a root, a file's strategy, an executable flag or the version command was changed since, or it was never shown to them). Nothing was written.`, `ask the user to run, in their own terminal (not through you): cd ${root} && ${userCommand()} approve ${plans.map((x) => x.id).join(' ')}   (it shows the plan as it is now)   then: modjolt use --overlay`, 2);
  // verified on exactly this code: every check of every mod passes (remembered passes count; nothing is installed on a failure)
  const res = await runChecks(root, cfg, cfg.order);
  const bad = Object.entries(res).flatMap(([id, rs]) => rs.filter((r) => r.status !== 'pass').map((r) => `${id}/${r.name} (${r.status}${r.reason ? `: ${r.reason}` : ''})`));
  if (bad.length) throw new ApexError(`Not verified on this version; nothing was written: ${bad.join(', ')}`, 'repair the mod (modjolt edit <mod>), or keep what is installed now');
  const r = installOverlay(root, cfg, { pin });
  cfg.use = { kind: 'overlay', to: ov.to, at: new Date().toISOString() };
  saveCfg(root, cfg);
  out.lines.push(r.changed.length ? `✓ installed into ${where}: ${r.changed.map(short).join(', ')}` : `✓ already installed in ${where}; nothing to write`);
  out.lines.push(...r.shown);
  for (const n of r.notes) out.lines.push(`  ${n}`);
  out.lines.push(`  verified on: ${pin.split('\n').join(' | ')}`);
  out.lines.push(`  What it replaced is kept in ModJolt's own state; undo takes ModJolt's change out again (the user's own later edits are kept): modjolt use --off`);
  out.lines.push('  A running app or session still has its old configuration until it reloads it (for Hyprland: hyprctl reload, or log in again).');
  out.next = 'tell the user what was installed and how to undo it; ask them to reload the app (or log in again) to see it';
}

/**
 * modjolt run [--] <args>: start this copy, as it is now with its mods, once, with these arguments: the way to show the
 * feature live (one modjolt command a person can allow once, instead of a new path to approve every time). The app's
 * own output, input and exit code pass straight through; ModJolt adds nothing to them. Builds first if the code changed.
 * Never someone else's unapproved code, and never a copy someone else's code ran in (that is started through the
 * sealed copy of `modjolt use --link`).
 */
export async function runApp(argv) {
  const root = requireRoot();
  const cfg = loadCfg(root);
  if (loadOp(root)) throw new ApexError('An update is stopped part way: this copy is not a finished state.', 'modjolt continue (after the repair) or modjolt abort, then run it again');
  if (fs.existsSync(path.join(root, '.git', 'apex.lock'))) throw new ApexError('Another modjolt command is working in this copy right now.', 'wait for it to finish, then run this again');
  const waiting = unapprovedImports(root, cfg);
  if (waiting.length) throw approvalNeeded(root, waiting);
  if (taintedProject(root)) throw new ApexError("Someone else's code has run in this copy, so ModJolt does not start it directly.", 'modjolt use --link   (it runs a sealed copy), then start that command');
  if (!cfg.commands?.run) {
    const progs = [...venvPrograms(root, cfg).slice(0, 1), ...builtPrograms(root, cfg)];
    const pick = progs.length === 1 || (progs[0] && path.basename(progs[0]).toLowerCase() === appName(cfg, root).toLowerCase()) ? progs[0] : null;
    if (!pick) throw new ApexError('How this copy is started is not recorded yet.', 'modjolt config run "<command that starts this copy, with full paths>"   then: modjolt run -- <arguments>');
    cfg.commands = { ...(cfg.commands || {}), run: pick };
    saveCfg(root, cfg);
    process.stderr.write(`modjolt: starting this copy means running ${pick}   (recorded; change with: modjolt config run "<command>")\n`);
  }
  const { buildCurrent } = await import('./checks.mjs');
  const b = await buildCurrent(root, cfg);
  if (b && !b.ok) throw new ApexError('The build failed, so there is nothing current to start (see .apex/logs/build.log).', 'modjolt check   (it builds and shows why)');
  if (cfg.commands.build && isDirty(root)) process.stderr.write('modjolt: there are unsaved changes; the program built from the last saved state is started\n');
  const args = argv[0] === '--' ? argv.slice(1) : argv;
  const cmd = [expandVars(cfg.commands.run, root), ...args.map(shq)].join(' ');
  const r = await new Promise((resolve) => {
    const p = spawn(shell(), ['-c', cmd], { stdio: 'inherit', cwd: process.cwd(), env: { ...process.env, MODJOLT_ROOT: root } });
    p.on('exit', (code, sig) => resolve(code ?? (sig ? 128 : 1)));
    p.on('error', () => resolve(127));
  });
  return r;
}
