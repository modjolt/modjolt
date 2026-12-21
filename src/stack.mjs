// The one primitive: rebuild(base, mods in order), then verify.
// Update, import, remove and reorder are all this with different inputs.
// The live branch is base + exactly one commit per mod. It is derived and
// disposable; intent + checks + patch in .apex are the source of truth.

import fs from 'node:fs';
import path from 'node:path';
import { ApexError, git, readJson, writeJson, secs } from './util.mjs';
import {
  LIVE, NEXT, adir, engineNote, headSha, installIfChanged, isDirty, loadCfg, lockHash, loadMod, modDir, opFile, patchFile,
  readIntent, saveCfg, saveMod, snapshot, atState, tookFromWorkingCopy,
  CLEAN,
} from './project.mjs';
import { useState } from './use.mjs';
import { taintedProject } from './sandbox.mjs';
import { removeProjectAgentFiles, writeProjectAgentFiles } from './agents.mjs';
import { browserRefused, HERE, checksChanged, describeFailure, describeFailures, failures, modState, notRunHere, notRunLines, proofOf, proveChecks, recordNotRun, relock, runChecks, stateWord, thirdParty, unsettledLines } from './checks.mjs';
import { LABEL as VM_LABEL, vmReady, vmVerifyMod } from './vm.mjs';
import { approvedCopy } from './share.mjs';

/** Mods on the current branch, oldest first: [{id, sha}]. */
export function stackCommits(root, baseSha, tip = 'HEAD') {
  const fmt = '%H%x1f%(trailers:key=Apex-Mod,valueonly,separator=%x2c)%x1e';
  const out = git(root, ['log', '--reverse', `--format=${fmt}`, `${baseSha}..${tip}`]).out;
  return out.split('\x1e').map((s) => s.trim()).filter(Boolean).map((rec) => {
    const [sha, id] = rec.split('\x1f');
    return { sha, id: (id || '').trim() };
  });
}

export function commitMod(root, id, { worked = false } = {}) {
  // in a project someone else's code ran in, a replayed mod is committed from what git staged out of
  // ModJolt's own records, never from files in the working copy (which that code may still change).
  // Callers that do take the working copy (worked) mark the mod for a person's review.
  if (worked || !taintedProject(root)) git(root, ['add', '-A']);
  git(root, ['commit', '-q', '--allow-empty', '-m', `mod: ${id}\n\nApex-Mod: ${id}`]);
  return headSha(root);
}

const versionPatch = (root, id, baseSha) => path.join(modDir(root, id), 'patches', `${baseSha.slice(0, 12)}.diff`);

/**
 * Rewrite a mod's patch and file list from its commit. A copy is kept per app
 * version the mod has lived on, so moving back to a version it already knows
 * (or importing it next to the version its author used) needs no repair.
 */
export function regenPatch(root, id, sha, base) {
  git(root, ['diff', '--binary', '--full-index', `--output=${patchFile(root, id)}`, `${sha}^`, sha]);
  const mod = loadMod(root, id);
  mod.files = git(root, ['diff', '--name-only', `${sha}^`, sha]).out.trim().split('\n').filter(Boolean);
  if (base) {
    mod.base = base;
    fs.mkdirSync(path.join(modDir(root, id), 'patches'), { recursive: true });
    fs.copyFileSync(patchFile(root, id), versionPatch(root, id, base.sha));
  }
  saveMod(root, mod);
}

function applyPatch(root, id, baseSha) {
  const current = patchFile(root, id);
  if (!fs.existsSync(current) || fs.statSync(current).size === 0) return { ok: true };
  const known = versionPatch(root, id, baseSha);
  if (fs.existsSync(known)) {
    // the code this mod had on exactly this version: it must apply as it is, or not at all
    if (git(root, ['apply', '--index', '--whitespace=nowarn', known], { ok: true }).code === 0) return { ok: true, known: true };
    git(root, ['reset', '-q', '--hard', 'HEAD']);
  }
  const r = git(root, ['apply', '--3way', '--index', '--whitespace=nowarn', current], { ok: true });
  if (r.code === 0) return { ok: true };
  // say whose side is whose in the conflict markers (git calls them "ours" and "theirs")
  for (const f of git(root, ['diff', '--name-only', '--diff-filter=U'], { ok: true }).out.split('\n').filter(Boolean)) {
    try {
      const file = path.join(root, f);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8')
        .replace(/^<<<<<<< ours$/gm, "<<<<<<< the app's new code")
        .replace(/^>>>>>>> theirs$/gm, `>>>>>>> mod "${id}"`));
    } catch { /* binary or gone: leave as is */ }
  }
  return { ok: false, partial: isDirty(root), why: (r.err || r.out).trim() };
}

// ---- operations that can stop for the agent and be continued or aborted ------

export const loadOp = (root) => (fs.existsSync(opFile(root)) ? readJson(opFile(root)) : null);

export function requireNoOp(root) {
  const op = loadOp(root);
  if (op) {
    throw new ApexError(
      `An ${op.type} is in progress.`,
      'modjolt continue   (after fixing what it asked for)   or   modjolt abort   (back to the last good state)',
    );
  }
}

export function requireClean(root) {
  if (isDirty(root)) {
    throw new ApexError(
      'There are unsaved changes in the app.',
      'modjolt save <mod-name>   to keep them as a mod, or: modjolt discard   to drop them (back to the last verified state), then run this again',
    );
  }
}

/**
 * Start rebuilding on `base` with `order`. `drop` lists mod folders to delete on success.
 */
export async function startOp(root, cfg, { type, base, order, drop = [], note = '' }, out) {
  requireNoOp(root);
  requireClean(root);
  const op = {
    type, note, base, order, drop, idx: 0, phase: 'apply', pending: null,
    prev: { live: headSha(root), base: cfg.base, order: cfg.order, apex: headSha(adir(root)) },
    lockBefore: lockHash(root),
    lockStart: lockHash(root),
    t0: Date.now(),
  };
  removeProjectAgentFiles(root); // ours must never collide with a file the new version brings
  git(root, ['checkout', '-q', '-B', NEXT, base.sha]);
  writeProjectAgentFiles(root);
  writeJson(opFile(root), op);
  return advanceOp(root, cfg, op, out);
}

function repairBrief(root, op, id, headline) {
  const mod = loadMod(root, id);
  const lines = [
    headline,
    `  what "${id}" must do (${path.join('.apex', 'mods', id, 'intent.md')}):`,
    ...readIntent(root, id).split('\n').slice(0, 12).map((l) => `    ${l}`),
    `  its previous code: .apex/mods/${id}/patch.diff`,
  ];
  if (op.prev.base.sha !== op.base.sha && mod.files?.length) {
    const stat = git(root, ['diff', '--stat=100', op.prev.base.sha, op.base.sha, '--', ...mod.files], { ok: true }).out.trim();
    if (stat) {
      lines.push('  what upstream changed in the files it touches:');
      lines.push(...stat.split('\n').slice(-8).map((l) => `    ${l}`));
      lines.push(`  see it: modjolt diff ${op.prev.base.sha.slice(0, 10)} ${op.base.sha.slice(0, 10)} -- ${mod.files.slice(0, 6).join(' ')}`);
    }
  }
  return lines;
}

async function installStep(root, op, out) {
  let inst;
  try {
    inst = await installIfChanged(root, loadCfg(root), op.lockBefore);
  } catch (e) {
    // the operation can go on once the install command is right
    op.phase = 'install';
    writeJson(opFile(root), op);
    if (e instanceof ApexError) e.next = 'correct it: modjolt config install "<command>"   then: modjolt continue   (or: modjolt abort)';
    throw e;
  }
  if (inst.ran) out.lines.push(`dependencies reinstalled (${secs(inst.ms)})`);
  else if (inst.note) out.lines.push(`note: ${inst.note}`);
  op.lockBefore = lockHash(root);
}

export async function advanceOp(root, cfg, op, out) {
  // 0. the new release's own dependencies first, so a mod that needs repair is repaired and checked on a working copy
  if (op.base.sha !== op.prev?.base?.sha && !op.baseInstalled && op.idx === 0) {
    await installStep(root, op, out);
    op.baseInstalled = true;
    writeJson(opFile(root), op);
  }
  // 1. apply mods one by one
  while (op.idx < op.order.length) {
    const id = op.order[op.idx];
    const r = applyPatch(root, id, op.base.sha);
    if (!r.ok) {
      if (!r.partial) git(root, ['reset', '-q', '--hard', 'HEAD']);
      op.pending = id;
      writeJson(opFile(root), op);
      const marked = r.partial ? git(root, ['diff', '--name-only', '--diff-filter=U'], { ok: true }).out.trim().split('\n').filter(Boolean) : [];
      out.lines.push(...repairBrief(root, op, id, r.partial
        ? `✗ "${id}" conflicts with the new code. The conflict markers are in the files now${marked.length ? `: ${marked.slice(0, 6).join(', ')}` : ''}.\n  see them: modjolt diff${marked.length ? ` -- ${marked.slice(0, 6).join(' ')}` : ''}   (Claude Code may refuse git in this copy; modjolt diff shows the same)`
        : `✗ "${id}" no longer applies at all (the code it changed moved or is gone). Nothing of it is in the tree.`));
      { const madeOn = loadMod(root, id).base || {};
        if (op.type === 'import' && madeOn.ref && madeOn.ref !== cfg.base.ref) out.lines.push(...baseHint(root, madeOn, cfg.base));
      }
      out.next = r.partial
        ? `resolve the conflict markers so that "${id}" works as intended — or, if the code moved a lot, keep the app's new side of each conflict and re-implement it from its intent. Do not touch its checks. Then: modjolt continue`
        : `re-implement "${id}" from its intent on the current code (do not touch its checks), then: modjolt continue`;
      out.code = 2;
      return false;
    }
    commitMod(root, id);
    op.idx += 1;
    op.pending = null;
    writeJson(opFile(root), op);
  }

  // 2. dependencies again, only if the mods changed lockfiles
  if (!op.installed) {
    await installStep(root, op, out);
    op.installed = true;
  }

  // 3. verify every mod together
  op.phase = 'verify';
  writeJson(opFile(root), op);
  for (const id of op.order) {
    const mod = loadMod(root, id);
    if (checksChanged(root, mod)) {
      out.lines.push(`✗ the checks of "${id}" were changed.`);
      out.next = `modjolt check edit ${id} --reason "<why the check had to change>"   then: modjolt continue`;
      out.code = 2;
      return false;
    }
  }
  const results = await runChecks(root, { ...cfg, order: op.order }, op.order);
  let bad = failures(results);
  delete op.vm; delete op.vmSkip; delete op.notRun;
  // macOS: when the only failures are browser checks refused for someone else's code, and the user set up ModJolt's
  // Linux VM, those mods are verified there (src/vm.mjs); the app here stays installed and built natively, as always
  let vmFailed = false;
  if (bad.length && browserRefused(bad).length === bad.length && vmReady().ok) {
    const r = await inLinuxVm(root, op, bad, out);
    vmFailed = r === 'failed';
    if (r === 'verified') {
      op.vm = [...new Set(bad.map((b) => b.id))];
      op.vmSkip = byMod(bad);
      writeJson(opFile(root), op);
      bad = [];
    }
  } else if (notRunHere(bad).length && process.platform === 'darwin' && bad.every((b) => b.refused)) {
    out.lines.push(`  (optional, to run these checks too: modjolt vm setup; see docs/PLATFORMS.md)`);
  }
  // a check this machine cannot run is no reason to refuse the mod: it goes on, marked as not checked here. Only
  // real failures stop it (a check that ran, here or in the VM the user set up, and did not pass).
  if (!vmFailed && notRunHere(bad).length) {
    op.notRun = byMod(notRunHere(bad));
    writeJson(opFile(root), op);
    bad = bad.filter((b) => !b.refused);
  }
  if (bad.length) {
    const ids = [...new Set(bad.map((b) => b.id))];
    op.failing = ids;
    writeJson(opFile(root), op);
    out.lines.push(`✗ ${bad.length} check(s) fail after the ${op.type}:`);
    out.lines.push(...describeFailures(bad));
    if (vmFailed) {
      out.lines.push(`  ModJolt's Linux VM could run these checks, and the mod did not pass there (above), so the ${op.type} stops. modjolt abort returns to the last good state${op.type === 'import' ? ' (the mod is not added)' : ''}.`);
      out.next = 'tell the user what the Linux VM reported; do not change the checks because of it. To go back: modjolt abort';
      out.code = 2;
      return false;
    }
    const broken = await brokenWithoutMods(root, cfg, op, bad);
    if (broken.length) {
      out.lines.push(`✗ ${broken.length} of these are guard checks that also fail on the untouched ${op.base.ref}, with no mod in place:`);
      out.lines.push(`    ${broken.map((x) => `${x.id} / ${x.name}`).join(', ')}`);
      out.lines.push('  So the mods\' code is not what breaks them. It is one of two things; the check output above says which:');
      out.lines.push(`  1. The app changed how it is started or reached in ${op.base.ref} (start command, set-up, login, an API). Compare how the checks start the app with the app's own start script. Then port the checks without weakening what they assert, and record why: modjolt check edit <mod> --reason "<what changed>"`);
      out.lines.push('  2. The app does not run in this set-up at this version (dependencies, tool versions). Fix the set-up: modjolt config install "<command>", modjolt install.');
      const eng = engineNote(root);
      if (eng) out.lines.push(`  note: ${eng}`);
      out.lines.push('  If neither can be done: modjolt abort returns to the last good state.');
      out.next = 'find out which of the two it is, fix that (not the mods\' code), then: modjolt continue   — or: modjolt abort';
      out.code = 2;
      return false;
    }
    for (const id of ids) out.lines.push(...repairBrief(root, op, id, `repair "${id}":`));
    out.lines.push('  If the app changed how a check must reach it (login, start-up, an API), port the check and record why:');
    out.lines.push('    modjolt check edit <mod> --reason "<why>"   — never weaken what a check asserts.');
    out.next = ids.length === 1
      ? `fix the code of "${ids[0]}" in the working tree, then: modjolt continue`
      : 'fix the code of each mod in the working tree, then: modjolt continue   (each changed file goes to the mod that owns it)';
    out.code = 2;
    return false;
  }

  // 4. finish: the new stack becomes the live one
  await finishOp(root, cfg, op, results, out);
  return true;
}

/**
 * Browser checks macOS refused, verified in ModJolt's Linux VM on this Mac (src/vm.mjs): 'verified' when every mod they
 * belong to is someone else's, approved, alone in this copy, and VERIFIED there for exactly the approved bytes;
 * 'failed' when the VM ran them and they did not pass; 'no' when the VM could not be used (nothing is known).
 */
const byMod = (bad) => Object.fromEntries([...new Set(bad.map((b) => b.id))].map((id) => [id, bad.filter((b) => b.id === id).map((b) => b.name)]));
async function inLinuxVm(root, op, bad, out) {
  const ids = [...new Set(bad.map((b) => b.id))];
  const why = (id) => {
    const m = loadMod(root, id);
    if (!thirdParty(m)) return 'it is not someone else\'s mod (your own mods keep the browser in a fresh copy: modjolt get)';
    if (op.order.length !== 1) return 'the VM verifies one mod alone on the app; this copy has other mods too';
    return null;
  };
  for (const id of ids) {
    const no = why(id);
    if (no) { out.lines.push(`  ModJolt's Linux VM is not used for "${id}": ${no}.`); return 'no'; }
    const r = await vmVerifyMod(root, loadMod(root, id), { base: op.base, approvedCopy });
    const t = r.t ? ` (${Object.entries(r.t).map(([k, v]) => `${k} ${v}s`).join(', ')})` : '';
    if (!r.verified) {
      out.lines.push(`  ✗ "${id}" is not verified in ModJolt's Linux VM: ${r.why}${t}`);
      if (r.report?.note) out.lines.push(...r.report.note.split('\n').slice(-12).map((l) => `      | ${l.slice(0, 200)}`));
      return r.report ? 'failed' : 'no';
    }
    out.lines.push(`  ✓ "${id}": ${VM_LABEL} — proven ${r.report.proven.join(', ')}${r.report.guards.length ? `; guards ${r.report.guards.join(', ')}` : ''}; ${r.report.chromium}, its own sandbox on; ${r.checks.filter((c) => c.ok).length} isolation checks passed${t}`);
  }
  return 'verified';
}

/**
 * Of the failing checks, those known to pass without their mod (guards) are
 * run once on the bare release. The ones that fail there too say the app or
 * its set-up is broken at this version, which no repair of a mod can fix.
 */
async function brokenWithoutMods(root, cfg, op, bad) {
  if (isDirty(root)) return [];
  const suspects = bad.filter((b) => {
    const mod = loadMod(root, b.id);
    return proofOf(root, mod, b.name) === 'guard' || mod.claimedGuards?.includes(b.name);
  });
  if (!suspects.length) return [];
  const broken = [];
  await atState(root, op.base.sha, async () => {
    for (const id of [...new Set(suspects.map((s) => s.id))]) {
      const only = suspects.filter((s) => s.id === id).map((s) => s.name);
      const r = await runChecks(root, { ...cfg, order: op.order }, [id], { only, useCache: false });
      broken.push(...r[id].filter((x) => x.status === 'fail' || x.status === 'timeout').map((x) => ({ id, name: x.name })));
    }
  });
  return broken;
}

async function finishOp(root, cfg, op, results, out) {
  git(root, ['branch', '-f', LIVE, 'HEAD']);
  git(root, ['checkout', '-q', LIVE]);
  git(root, ['branch', '-q', '-D', NEXT], { ok: true });
  for (const c of stackCommits(root, op.base.sha)) regenPatch(root, c.id, c.sha, op.base);
  for (const id of op.drop) fs.rmSync(modDir(root, id), { recursive: true, force: true });
  cfg.base = op.base;
  cfg.order = op.order;
  cfg.open = null;
  // new or changed checks (an imported mod, a ported check) get their proof now
  // (browser checks verified in ModJolt's Linux VM are not run again here without the mod: macOS refuses them there too)
  for (const id of op.order) { const m = loadMod(root, id); recordNotRun(root, m, op.notRun?.[id] || []); saveMod(root, m); }
  const proofs = await proveAll(root, cfg, op.order, { skip: { ...(op.vmSkip || {}), ...(op.notRun || {}) } });
  for (const [id, got] of Object.entries(proofs)) {
    if (got.length) out.lines.push(`  proven for "${id}": ${got.join(', ')} (fail without the mod, pass with it)`);
  }
  // a check that gave no clear answer without its mod is named, never dropped in silence (E56)
  const unsettled = op.order.filter((id) => modState(root, loadMod(root, id)).names.unsettled.length);
  for (const id of unsettled) out.lines.push(...unsettledLines(id, modState(root, loadMod(root, id))));
  const unrun = op.order.filter((id) => modState(root, loadMod(root, id)).state === 'not-run-here');
  for (const id of unrun) out.lines.push(...notRunLines(id, modState(root, loadMod(root, id))));
  fs.rmSync(opFile(root), { force: true });
  snapshot(root, cfg, `${op.type}${op.note ? `: ${op.note}` : ''}`);
  const n = Object.values(results).flat().filter((r) => r.status === 'pass').length;
  for (const id of op.vm || []) out.lines.push(`  "${id}": ${stateWord(modState(root, loadMod(root, id)))}. Its browser checks (${(op.vmSkip?.[id] || []).join(', ')}) ran in ModJolt's Linux VM on this Mac, not on macOS; the app here was installed and built natively, from your own approved copy.`);
  if (op.prev.base.sha !== op.base.sha) {
    // mods that carried over untouched: upstream may still have changed the code around them
    for (const id of op.order.filter((i) => !(op.repaired || []).includes(i))) {
      const files = loadMod(root, id).files || [];
      if (!files.length) continue;
      const changed = git(root, ['diff', '--name-only', op.prev.base.sha, op.base.sha, '--', ...files], { ok: true }).out.split('\n').filter(Boolean);
      if (changed.length) out.lines.push(`  "${id}" carried over, and upstream also changed ${changed.length} file(s) it touches: ${changed.slice(0, 5).join(', ')} — review: modjolt diff ${op.prev.base.sha.slice(0, 10)} ${op.base.sha.slice(0, 10)} -- ${changed.slice(0, 5).join(' ')}`);
    }
  }
  out.lines.push(`✓ ${op.type} finished in ${secs(Date.now() - op.t0)}: ${op.order.length} mod(s) in place, ${n} check(s) green${op.vm ? ` here, ${Object.values(op.vmSkip || {}).flat().length} in the Linux VM` : ''}${op.notRun ? `, ${Object.values(op.notRun).flat().length} not run on ${HERE}` : ''}.`);
  if (op.type === 'update' && op.order.length) {
    // the moment the product exists for: the app moved on, the mods came along
    const notRun = op.notRun || {};
    const rows = [`${op.prev?.base?.ref || 'before'} → ${op.base.ref}   ${loadCfg(root).app}`];
    for (const id of op.order) {
      const m = loadMod(root, id);
      const skipped = (notRun[id] || []).length;
      rows.push(`  ${unsettled.includes(id) ? '•' : skipped ? '•' : '✓'} ${id.padEnd(28)} ${m.checks.length - skipped} check${m.checks.length - skipped === 1 ? '' : 's'} green${skipped ? `, ${skipped} not run on ${HERE}` : ''}${(op.repaired || []).includes(id) ? ', repaired' : ''}`);
    }
    rows.push('  The app updated. Your mods came along.');
    const w = Math.max(...rows.map((r) => r.length)) + 2;
    out.lines.push(`┌${'─'.repeat(w)}┐`, ...rows.map((r) => `│ ${r.padEnd(w - 1)}│`), `└${'─'.repeat(w)}┘`);
  }
  { const u = useState(root, loadCfg(root)); if (u?.stale) out.lines.push(`  ! ${u.line}`); }
  // the app's own tests: cheap ones are simply run (fzf's take seconds), long ones are offered with their time
  let appTests = null;
  if (op.type === 'update' && op.order.length && loadCfg(root).commands?.test) {
    const last = readJson(path.join(adir(root), 'logs', 'app-tests-last.json'), null)?.mine?.ms;
    appTests = last == null ? 'unknown' : last <= 5 * 60 * 1000 ? 'run' : 'offer';
    out.lines.push(`  (These are the mods' own checks. The app's own tests: modjolt test${last == null ? ', not run in this copy yet' : `, about ${secs(last)} last time with the mods (plus one run of the untouched release)`})`);
  }
  out.op = { type: op.type, ms: Date.now() - op.t0, mods: op.order.length, checks: n };
  if (unsettled.length) { out.next = `${unsettled.map((id) => `modjolt save ${id}`).join(', then ')}   (on a quieter machine, or with a higher time limit for the checks named above); do not tell the user these mods are verified until then`; return; }
  { const c = loadCfg(root); out.next = c.overlay ? 'tell the user the result in plain words; modjolt status says whether the overlay installed in their folder is this state (modjolt use --overlay installs it, with their agreement)' : c.order.length && !useState(root, c) ? 'modjolt use   (make this copy the app the user really runs), then tell the user the result in plain words' : 'tell the user the result in plain words; modjolt status shows every mod'; }
  if (op.type === 'update' && op.order.length && loadCfg(root).commands?.run && !loadCfg(root).overlay) out.lines.push('  to show a feature live on the new release: modjolt run -- <arguments>');
  if (appTests === 'run') out.next = `modjolt test   (the app's own tests on the new release with the mods; short last time), then: ${out.next}`;
  else if (appTests) out.next += `. Offer the user the app's own tests on the new release (modjolt test${appTests === 'offer' ? ', long last time' : ''}); they are not part of the result above`;
  if (unrun.length) out.next += `. Say plainly that ${unrun.join(', ')} ${unrun.length === 1 ? 'was' : 'were'} not checked on ${HERE}, start the app and show the user the feature; never call it verified`;
}

/** The agent fixed what the op stopped for. */
export async function continueOp(root, cfg, { modArg }, out) {
  const op = loadOp(root);
  if (!op) throw new ApexError('Nothing is in progress.', 'modjolt status');
  if (op.phase === 'install' || (op.phase === 'apply' && !op.pending)) {
    // stopped at installing dependencies, not at a mod: nothing to fold, just go on
    op.phase = 'apply';
    writeJson(opFile(root), op);
  } else if (op.phase === 'apply') {
    const id = op.pending;
    git(root, ['add', '-A']);
    const staged = git(root, ['diff', '--cached']).out;
    if (/^\+(<<<<<<<|>>>>>>>) /m.test(staged)) {
      throw new ApexError('There are still conflict markers (<<<<<<< / >>>>>>>) in the files.', 'resolve them, then: modjolt continue', 2);
    }
    if (!staged.trim()) {
      throw new ApexError(`"${id}" has no code in the tree yet.`, `implement "${id}" from its intent, then: modjolt continue   (or: modjolt abort)`, 2);
    }
    commitMod(root, id, { worked: true });
    tookFromWorkingCopy(root, [id]);
    op.idx += 1;
    op.pending = null;
    op.repaired = [...new Set([...(op.repaired || []), id])];
    writeJson(opFile(root), op);
  } else if (isDirty(root)) {
    let id = modArg || (op.failing?.length === 1 ? op.failing[0] : null);
    if (id && !op.order.includes(id)) id = null;
    if (id) {
      foldInto(root, op.base.sha, id, { during: op.type });
      tookFromWorkingCopy(root, [id]);
      op.repaired = [...new Set([...(op.repaired || []), id])];
    } else {
      // Several mods are being repaired at once: each changed file goes to the one mod that owns it.
      git(root, ['add', '-A']);
      const files = git(root, ['diff', '--cached', '--name-only']).out.split('\n').filter(Boolean);
      const owned = Object.fromEntries(op.order.map((m) => [m, loadMod(root, m).files || []]));
      const groups = {};
      const unowned = [];
      for (const f of files) {
        const owners = op.order.filter((m) => owned[m].includes(f));
        if (owners.length === 1) (groups[owners[0]] ||= []).push(f);
        else unowned.push(f);
      }
      if (unowned.length) {
        git(root, ['reset', '-q']);
        throw new ApexError(
          `Cannot tell which mod these changed files belong to: ${unowned.slice(0, 8).join(', ')}.`,
          `fix one mod at a time: keep only that mod's changes in the tree, then: modjolt continue --mod <${(op.failing || op.order).join(' | ')}>`, 2);
      }
      const patches = Object.entries(groups).map(([m, fs_]) => [m, git(root, ['diff', '--cached', '--binary', '--', ...fs_]).out]);
      git(root, ['reset', '-q', '--hard', 'HEAD']);
      for (const [m, patch] of patches) {
        git(root, ['apply', '--index', '--whitespace=nowarn', '-'], { input: patch });
        foldInto(root, op.base.sha, m, { during: op.type });
        tookFromWorkingCopy(root, [m]);
        op.repaired = [...new Set([...(op.repaired || []), m])];
      }
      out.lines.push(`  your changes went to: ${patches.map(([m, p]) => m).join(', ')} (each file to the mod that owns it)`);
    }
    writeJson(opFile(root), op);
  }
  const done = await advanceOp(root, cfg, op, out);
  if (done && op.repaired?.length) {
    const carried = op.order.filter((i) => !op.repaired.includes(i));
    out.lines.push(`  needed a fix during this ${op.type} (made by you): ${op.repaired.join(', ')}${carried.length ? `   carried as is: ${carried.join(', ')}` : ''}`);
  }
  return done;
}

export function abortOp(root, out) {
  const op = loadOp(root);
  if (!op) throw new ApexError('Nothing is in progress.', 'modjolt status');
  git(root, ['rebase', '--abort'], { ok: true });
  git(root, ['reset', '-q', '--hard', 'HEAD']);
  git(root, CLEAN); // never the installed node_modules (as a state switch)
  removeProjectAgentFiles(root);
  git(root, ['checkout', '-q', '-f', LIVE]);
  git(root, ['reset', '-q', '--hard', op.prev.live]);
  writeProjectAgentFiles(root);
  if ((op.installed || op.baseInstalled) && lockHash(root) !== (op.lockStart || op.lockBefore)) out.lines.push('  note: dependencies were reinstalled for the cancelled version: modjolt install');
  git(root, ['branch', '-q', '-D', NEXT], { ok: true });
  const a = adir(root);
  // commands corrected while the operation was stopped (a fixed install command) are not thrown away
  const cmds = loadCfg(root).commands;
  git(a, ['reset', '-q', '--hard', op.prev.apex]);
  git(a, ['clean', '-fdq']);
  fs.rmSync(opFile(root), { force: true });
  { const c = loadCfg(root); if (JSON.stringify(c.commands) !== JSON.stringify(cmds)) { c.commands = cmds; snapshot(root, c, 'commands corrected'); } }
  out.lines.push(`✓ ${op.type} cancelled. Everything is back to the last good state.`);
}

/**
 * Put the uncommitted changes into mod `id`'s commit. The top mod is amended;
 * a lower one is rewritten with git's own autosquash, which reports honestly
 * when later mods are in the way.
 */
export function foldInto(root, baseSha, id, { during = null } = {}) {
  const commits = stackCommits(root, baseSha);
  const target = commits.find((c) => c.id === id);
  if (!target) throw new ApexError(`"${id}" is not in the stack.`);
  git(root, ['add', '-A']);
  if (commits[commits.length - 1].id === id) {
    git(root, ['commit', '-q', '--amend', '--no-edit', '--allow-empty']);
    return;
  }
  git(root, ['commit', '-q', `--fixup=${target.sha}`]);
  const r = git(root, ['rebase', '-q', '-i', '--autosquash', baseSha], { ok: true, env: { ...process.env, GIT_SEQUENCE_EDITOR: 'true' } });
  if (r.code !== 0) {
    git(root, ['rebase', '--abort'], { ok: true });
    git(root, ['reset', '-q', '--mixed', 'HEAD~1']);
    const later = commits.slice(commits.findIndex((c) => c.id === id) + 1).map((c) => c.id).join(', ');
    throw new ApexError(
      `This change overlaps mods built after "${id}" (${later}), so it cannot go inside "${id}".`,
      during
        ? `this fix belongs to a later mod: modjolt continue --mod <${later.split(', ').join(' | ')}>`
        : `keep it as its own mod on top: modjolt new ${id}-more "<what it adds>" --on ${id}   then: modjolt save`,
      2,
    );
  }
}

/** Prove unproven checks of every listed mod, updating mod.json. Returns newly proven names per mod. */
export async function proveAll(root, cfg, ids, { skip = {} } = {}) {
  const summary = {};
  const commits = stackCommits(root, cfg.base.sha);
  for (const id of ids) {
    const mod = loadMod(root, id);
    const at = commits.find((c) => c.id === id);
    summary[id] = at ? await proveChecks(root, cfg, mod, `${at.sha}^`, { skip: skip[id] || [] }) : [];
    relock(root, mod);
    saveMod(root, mod);
  }
  return summary;
}

/**
 * What to say when a mod made on another release does not apply here. Moving the copy to the mod's
 * release is suggested only when that release is newer than the copy's (it contains the copy's): never a
 * step back, which could return the user to a release with known security fixes missing.
 */
export function baseHint(root, madeOn, base) {
  const known = (sha) => !!sha && git(root, ['cat-file', '-e', `${sha}^{commit}`], { ok: true }).code === 0;
  const ancestor = (a, b) => known(a) && known(b) && git(root, ['merge-base', '--is-ancestor', a, b], { ok: true }).code === 0;
  if (ancestor(base.sha, madeOn.sha) && madeOn.sha !== base.sha) {
    return [`  This mod was made on ${madeOn.ref}, a newer release than this copy (${base.ref}). The simple way: modjolt abort, then modjolt update ${madeOn.ref}, then import again.`];
  }
  const newer = ancestor(madeOn.sha, base.sha);
  return [`  This mod was made on ${madeOn.ref}; this copy is on ${base.ref}${newer ? ' (newer)' : ''}. Do not move this copy back to an older release to make it fit: older releases can miss security fixes.`,
    '  Instead: ask the mod\'s author for a version made on this release, or adapt it here (it then becomes your own changed copy of the mod, and its checks must pass again).'];
}
