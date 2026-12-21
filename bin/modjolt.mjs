#!/usr/bin/env node
import fs from 'node:fs';
import { ApexError, printable } from '../src/util.mjs';
import { findRoot, loadCfg, logEvent, recoverAway } from '../src/project.mjs';
import { newerRelease } from '../src/release-check.mjs';
import { loadOp } from '../src/stack.mjs';
import { buildCurrent } from '../src/checks.mjs';
import * as c from '../src/commands.mjs';
import { exportCmd, importCmd, approve } from '../src/share.mjs';
import { setup, guide } from '../src/agents.mjs';
import { appTest } from '../src/apptest.mjs';
import { use, refreshUse, upgradeLauncher, runApp } from '../src/use.mjs';
import { find } from '../src/find.mjs';
import { publish, approvePublish } from '../src/publish.mjs';
import { vm } from '../src/vm.mjs';
import { updates, hook as updatesHook, refresh as updatesRefresh } from '../src/updates.mjs';

const COMMANDS = {
  get: c.get, init: c.init, new: c.newMod, edit: c.edit, discard: c.discard, check: c.check, save: c.save,
  remove: c.remove, update: c.update, continue: c.cont, abort: c.abort, undo: c.rollback, rollback: c.rollback,
  history: c.history, evidence: c.evidence, status: c.status, updates, doctor: c.doctor, show: c.show, diff: c.diff, card: c.card, config: c.config, install: c.install,
  export: exportCmd, import: importCmd, approve: (a, out) => (a.publish !== undefined ? approvePublish(a, out) : approve(a, out)), setup, guide, test: appTest, use, find, publish, vm,
};

const HELP = `modjolt — the features you want in open-source apps you use, made with your own AI agent and kept working

  modjolt get <url | owner/repo | name> [version]   fetch an app, ready to change (default: latest release)
  modjolt init                                the same, inside a copy you already have
  modjolt new <mod> "<intent>" [--on m]       start a change (a mod), optionally on top of another mod
  modjolt check add <name> "<command>"        add a check to the open mod   (--net, --timeout <s>)
  modjolt check rm <name>                     take a check out of the open mod (a saved one: then check edit --reason)
  modjolt check [mod]                         run checks
  modjolt save                                prove the mod works, keep the others working, record it
  modjolt discard                             drop the open mod's unsaved changes: back to the last verified state
  modjolt edit <mod>                          extend a mod
  modjolt remove <mod>                        take a mod out
  modjolt update [version]                    move to a new release, carrying every mod
  modjolt continue | abort                    after an update/import/remove stopped for a fix
  modjolt undo | history | rollback <n>       go back
  modjolt status | show <mod>                 what is installed and whether it is verified
  modjolt updates                            every modded app copy, and which have a new release
  modjolt run [--] <arguments>               start this copy once, with its mods, to see a feature live
  modjolt diff [<mod> | <from> <to>] [-- <files>]   the change, read-only (unsaved work; a mod; or two commits)
  modjolt card [mod]                          the result card: what the mod does, its proof, and what happens on update
  modjolt use [--link [folder] | --overlay [--preview] | --note "…" | --off]   make this copy the app the user really runs
                                              (--overlay: a config overlay's files, into the user's own folder)
  modjolt test [--accept --reason "…"]        the app's own tests: only failures your mods introduce
  modjolt evidence add <mod> <file> --alt "…"   select a real picture or transcript for the mod's page
  modjolt export <mod> | --all [folder] [--tar]   share: a ready package with its page (default folder: ~/modjolt/exports)
  modjolt publish <mod> [--repo name] [--private]   share it from the user's own GitHub: shows the plan; --confirm <plan> publishes it
  modjolt approve --publish <mod>             the user's own yes to that exact publication plan (their terminal)
  modjolt import <folder | .tgz | git url | example> [--preview]   add someone's mod (inspected, isolated); --preview: look only, nothing runs
  modjolt approve <mod>                       the user's own approval for a sensitive imported mod
  modjolt find "<words>" [--app o/r]          look for public mods on GitHub (optional; never installs)
  modjolt setup | guide [sharing | overlays]  teach your agents; print the agent guide (or one of its parts)
  modjolt doctor                              whether this machine can isolate someone else's mods, and why not
  modjolt vm setup | status | verify | remove     macOS, opt-in: browser checks of someone else's mods in ModJolt's own
                                              Linux VM, labelled "VERIFIED (Linux VM on this Mac)" (needs Lima)
  modjolt config | install                    how the app installs / builds / tests / runs
  modjolt config overlay <in copy> <~/path>   mods of this copy are the user's app configuration (a folder or a file)
                                              (with: config version "<cmd>" [--match "<re>"] | --pin; config overlay-file <path> <strategy>)

Agents: read "modjolt guide" once before the first command. Every command ends with a NEXT: line. Add --json for machine output.`;

const VALUE_FLAGS = new Set(['dir', 'ref', 'on', 'mod', 'reason', 'timeout', 'to', 'note', 'as', 'author', 'url', 'app', 'title', 'repo', 'confirm', 'publish', 'into', 'format', 'match', 'for', 'own-license', 'alt', 'readme-file']);
const FLAGS = new Set([...VALUE_FLAGS, 'json', 'net', 'all', 'tar', 'accept', 'fresh', 'remote', 'help', 'h', 'keep-install', 'link', 'overlay', 'pin', 'off', 'replace', 'preview', 'private', 'license-checked', 'executable', 'file', 'no-footer', 'transcript', 'hook', 'refresh']);

function parse(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t.startsWith('--') && t.length > 2 && !t.includes(' ')) {
      const [k, v] = t.slice(2).split(/=(.*)/s);
      if (v !== undefined) a[k] = v;
      else if (VALUE_FLAGS.has(k)) a[k] = argv[++i];
      else a[k] = true;
    } else a._.push(t);
  }
  return a;
}

const [name, ...rest] = process.argv.slice(2);
const args = parse(rest);
const out = { lines: [], next: null, code: 0 };
const t0 = Date.now();

// modjolt run [--] <args>: the app itself, its arguments untouched (not parsed as modjolt options), its output and exit code as they are
if (name === 'run') {
  try { process.exit(await runApp(process.argv.slice(3))); } catch (e) {
    console.error(e instanceof ApexError ? `✗ ${e.message}${e.next ? `\nNEXT: ${e.next}` : ''}` : `internal error: ${e.stack || e.message}`);
    process.exit(e instanceof ApexError ? (e.exitCode || 1) : 70);
  }
}
// the plugin's session-start hook and its background check: quiet, quick, never an error
if (name === 'updates' && (args.hook || args.refresh)) {
  try { if (args.hook) updatesHook(); else updatesRefresh(); } catch { /* nothing to say */ }
  process.exit(0);
}

if (!name || name === 'help' || name === '--help' || name === '-h' || args.help || args.h) {
  console.log(HELP);
  process.exit(0);
}
if (name === 'version' || name === '--version' || name === '-v') {
  const mine = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  console.log(mine);
  // A plugin from a marketplace other than Anthropic's is not updated by Claude Code on its own, so say when a
  // newer release is out: asked of GitHub at most once a day, never waited on for long, never an error.
  try {
    const newer = await newerRelease(mine);
    if (newer) console.error(`a newer ModJolt is out: ${newer} (this is ${mine}). To update, in a terminal: claude plugin marketplace update modjolt && claude plugin update modjolt@modjolt   then restart Claude Code. App copies and mods are not touched.`);
  } catch { /* offline or rate-limited: nothing to say */ }
  process.exit(0);
}
if (name === 'undo') args._ = ['1'];

const fn = COMMANDS[name];
// One command at a time per project: two at once (agents like to run things in
// parallel) would overwrite each other's records.
const READ_ONLY = new Set(['doctor', 'updates', 'status', 'show', 'card', 'history', 'guide', 'setup', 'get', 'find', 'vm']);
let lockDir = null;
async function takeLock() {
  const root0 = findRoot();
  if (!root0 || READ_ONLY.has(name)) return;
  const dir = `${root0}/.git/apex.lock`; // outside the records ModJolt snapshots
  const t = Date.now();
  for (;;) {
    try { fs.mkdirSync(dir); fs.writeFileSync(`${dir}/pid`, String(process.pid)); lockDir = dir; return; } catch { /* held */ }
    let pid = 0;
    try { pid = Number(fs.readFileSync(`${dir}/pid`, 'utf8')); } catch { /* being written */ }
    let alive = true;
    if (pid) { try { process.kill(pid, 0); } catch { alive = false; } }
    if (pid && !alive) {
      // left behind by a crash. Moved aside first (only one waiting command can move it), and removed only if it is still
      // the dead one: another waiting command may already have replaced it with its own live lock, which is put back.
      const aside = `${dir}.stale-${process.pid}-${Date.now()}`;
      try { fs.renameSync(dir, aside); } catch { continue; }
      let held = 0;
      try { held = Number(fs.readFileSync(`${aside}/pid`, 'utf8')); } catch { /* none */ }
      if (held && held !== pid) { try { fs.renameSync(aside, dir); } catch { /* a third one took the name: theirs stands */ } continue; }
      fs.rmSync(aside, { recursive: true, force: true });
      continue;
    }
    if (Date.now() - t > 15000) throw new ApexError('Another modjolt command is still running in this project.', 'wait for it to finish, then run this again (run modjolt commands one after another, not in parallel)', 3);
    await new Promise((r) => setTimeout(r, 150));
  }
}
const dropLock = () => { if (lockDir) { fs.rmSync(lockDir, { recursive: true, force: true }); lockDir = null; } };
process.env.GIT_NO_REPLACE_OBJECTS = '1'; // every git ModJolt starts, however it is started
process.on('exit', dropLock);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { dropLock(); process.exit(130); });
try {
  await takeLock();
  // a command killed while the copy was at another state (modjolt test on the release, a proof without the
  // newest change): put it back before anything reads it, so nothing of that state is taken for the mods'
  if (lockDir) {
    const away = recoverAway(findRoot());
    if (away?.busy) throw new ApexError(`Another modjolt command (process ${away.busy}) has this copy at another state.`, 'wait for it to finish, then run this again', 3);
    if (away?.restored) out.lines.push(`! an interrupted modjolt command had left this copy at ${away.from}; it is back on ${away.restored} (what that state built or left in the folder was cleaned)`);
  }
  if (!fn) throw new ApexError(`Unknown command "${name}".`, 'modjolt help');
  // a flag ModJolt does not know is refused, never silently dropped
  const unknown = Object.keys(args).filter((k) => k !== '_' && !FLAGS.has(k));
  if (unknown.length) throw new ApexError(`Unknown option --${unknown[0]}.`, 'modjolt help   (options: --ref --dir --on --mod --reason --timeout --to --net --all --tar --fresh --accept --json)');
  await fn(args, out);
  // leave the build folder holding the app as it now is
  if (out.code === 0 && !args.preview && args.publish === undefined && ['save', 'undo', 'rollback', 'update', 'remove', 'import', 'continue', 'abort', 'reorder', 'approve'].includes(name)) {
    const root = findRoot();
    if (root && !loadOp(root)) {
      const b = await buildCurrent(root, loadCfg(root));
      if (b && !b.ok) out.lines.push('  ! the build folder could not be brought up to date (see .apex/logs/build.log); the next modjolt check builds again');
      else if (b) out.lines.push(`  the build folder ($APEX_BUILD) now holds this state (${b.ms > 5000 ? `built in ${Math.round(b.ms / 1000)}s` : 'built'})`);
      // the command the user runs switches to this state only now that it is finished
      await refreshUse(root, loadCfg(root), out);
    }
  }
} catch (e) {
  if (!(e instanceof ApexError)) {
    out.lines.push(`internal error: ${e.stack || e.message}`);
    out.code = 70;
  } else {
    out.lines.push(`✗ ${e.message}`);
    out.next = e.next || out.next;
    out.code = e.exitCode || 1;
  }
}

const root = findRoot();
if (root) { try { upgradeLauncher(root, loadCfg(root)); } catch { /* not a project yet */ } }
if (root && name !== 'guide') {
  logEvent(root, { cmd: name, args: args._.slice(0, 2).map((s) => String(s).slice(0, 60)), ms: Date.now() - t0, code: out.code, ...(out.op ? { op: out.op } : {}) });
}
if (args.json) {
  console.log(JSON.stringify({ ok: out.code === 0, code: out.code, lines: out.lines, next: out.next, ...(out.json || {}), ...(out.op ? { op: out.op } : {}) }, null, 2));
} else {
  // every line may carry someone else's text (an intent, a check name): codes are shown, not obeyed
  if (out.lines.length) console.log(out.lines.map(printable).join('\n'));
  if (out.next) console.log(`NEXT: ${printable(out.next)}`);
}
process.exit(out.code);
