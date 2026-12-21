// New releases of the apps the person has modded. `modjolt updates` lists them; `modjolt updates --hook` is the
// plugin's session-start hook: it reads only what earlier checks found (never waits on the network), tells Claude
// once per new release, and starts a quiet check in the background for the next session.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { apexHome, knownCopies } from './project.mjs';
import { newerRelease } from './commands.mjs';
import { readJson, writeJson } from './util.mjs';

function copiesWithMods() {
  const out = [];
  for (const root of knownCopies()) {
    const cfg = readJson(path.join(root, '.apex', 'apex.json'), null);
    if (cfg?.order?.length && cfg.base?.ref) out.push({ root, cfg });
  }
  return out;
}

function rowsOf(offline) {
  return copiesWithMods().map(({ root, cfg }) => ({ root, app: cfg.app, version: cfg.base.ref, mods: cfg.order, newer: newerRelease(root, cfg, { offline }) }));
}

/** modjolt updates: every modded copy, and which have a newer release. */
export async function updates(a, out) {
  const rows = rowsOf(false);
  if (!rows.length) { out.lines.push('No app copies with mods yet.'); out.json = { copies: [] }; return; }
  const newer = rows.filter((r) => r.newer);
  for (const r of rows) {
    out.lines.push(r.newer
      ? `★ ${r.app}  ${r.version} → ${r.newer} is out   mods: ${r.mods.join(', ')}\n    ${r.root}\n    cd ${r.root} && modjolt update   (carries the mods, re-runs their checks; the command in use moves only when all pass)`
      : `  ${r.app}  ${r.version}, up to date   mods: ${r.mods.join(', ')}`);
  }
  if (!newer.length) out.lines.push('No new releases of the modded apps.');
  out.json = { copies: rows };
}

/** The session-start hook. Prints a hook answer only when there is something new to say; never fails. */
export function hook() {
  if (process.env.MODJOLT_NO_UPDATE_CHECK === '1') return;
  const told = path.join(apexHome(), '.updates-told.json');
  const seen = readJson(told, {});
  const fresh = rowsOf(true).filter((r) => r.newer && seen[r.root] !== r.newer);
  if (fresh.length) {
    const text = [
      'ModJolt: new releases are out for apps the user has modded:',
      ...fresh.map((r) => `- ${r.app} ${r.newer} (the copy is on ${r.version}, mods: ${r.mods.join(', ')}). Copy: ${r.root}`),
      'Tell the user this once, in one or two short lines, early in your first reply, and offer to update. Do nothing until they say yes. To update: cd <copy> && modjolt update (it carries the mods and re-runs their checks; if one breaks, repair it as the modjolt skill says).',
    ].join('\n');
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } }));
    for (const r of fresh) seen[r.root] = r.newer;
    try { writeJson(told, seen); } catch { /* read-only home */ }
  }
  // the check for the next session, in the background (git ls-remote of each app's public tags, at most once a day each)
  try {
    const bin = fileURLToPath(new URL('../bin/modjolt.mjs', import.meta.url));
    spawn(process.execPath, [bin, 'updates', '--refresh'], { detached: true, stdio: 'ignore', env: process.env }).unref();
  } catch { /* nothing to start */ }
}

/** The background part: refresh each copy's cached answer. Prints nothing. */
export function refresh() {
  if (process.env.MODJOLT_NO_UPDATE_CHECK === '1') return;
  for (const { root, cfg } of copiesWithMods()) { try { newerRelease(root, cfg); } catch { /* offline */ } }
}
