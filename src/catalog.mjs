// The official catalog, shipped with this release (catalog.json, copied in by scripts/sync-catalog.sh):
// the published mods, each with its repository, its folder and the commit it is pinned to.
// Read offline; it is the first place `find` and `import` look.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'catalog.json');

/** The catalog's mods with a usable pin, or [] when this install has no catalog. */
export function catalogMods(file = process.env.MODJOLT_CATALOG || FILE) {
  let d;
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; }
  if (!d || d.format !== 1 || !Array.isArray(d.mods)) return [];
  return d.mods.filter((m) => m && /^[a-z0-9][a-z0-9-]*$/.test(m.id || '') && /^[\w.-]+\/[\w.-]+$/.test(m.repo || '') && typeof m.path === 'string' && pinOf(m));
}

/** The supported pin (the first one marked supported). */
export const pinOf = (m) => (Array.isArray(m.pins) ? m.pins.find((p) => p && p.supported && /^[0-9a-f]{40}$/.test(p.commit || '')) : null);

/** The exact address `modjolt import` takes: the repository, pinned to the commit, and the mod's folder. */
export const refOf = (m) => `https://github.com/${m.repo}/tree/${pinOf(m).commit}/${m.path}`.replace(/\/$/, '');

/** Whether this exact address is an official mod: its catalog entry, at one of its pinned commits (any pin). */
export function officialSource(src, mods = catalogMods()) {
  if (typeof src !== 'string') return false;
  return mods.some((m) => (m.pins || []).some((p) => p && /^[0-9a-f]{40}$/.test(p.commit || '') && `https://github.com/${m.repo}/tree/${p.commit}/${m.path}`.replace(/\/$/, '') === src));
}

const OS = process.platform === 'darwin' ? 'macos' : process.platform === 'linux' ? 'linux' : process.platform;
const OS_NAME = { macos: 'macOS', linux: 'Linux' }[OS] || OS;

// How a mod stands on each system (catalog field compat): macOS native | runs (installed, built and tried on a Mac; its
// checks need a browser, so they do not run there) | vm (ModJolt's opt-in Linux VM on a Mac)
// | unverified | unsupported; Linux verified | known-issue | unverified | unsupported.
const COMPAT = {
  native: 'verified on macOS',
  runs: 'runs on macOS; its checks need a browser, so they do not run on a Mac',
  vm: "verified in ModJolt's opt-in Linux VM on this Mac (needs Lima: brew install lima, then modjolt vm setup)",
  verified: 'verified on Linux (Debian 13 VM, not real hardware)',
  unverified: 'not yet verified here',
  'known-issue': 'known issue here',
  unsupported: 'not supported here',
};
export function compatHere(m) {
  const c = m.compat && m.compat[OS];
  if (c) return c;
  const env = String((m.environments && m.environments[OS]) || '').trim();
  if (OS === 'macos' && /^supported in ModJolt's Linux VM/.test(env)) return 'vm';
  if (/^supported\b/.test(env)) return 'native';
  if (/^verified\b/.test(env)) return 'verified';
  if (/^not supported\b/.test(env)) return 'unsupported';
  if (/^known issue\b/.test(env)) return 'known-issue';
  return 'unverified';
}

/** Ready to use on this system: marked ready, and verified here (natively, in the Linux VM on a Mac, or on Linux). */
export function readyHere(m) {
  return !!m.readyToUse && ['native', 'runs', 'vm', 'verified'].includes(compatHere(m));
}

/** A catalog environment note, whole when it is short; else cut at the last sentence that fits (never mid-word). */
export function envNote(s, max = 320) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('; '));
  if (stop > 60) return `${head.slice(0, stop + 1)} …`;
  return `${head.slice(0, head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : max)} …`;
}

// Build tools a catalog mod's note names, and the commands that show each is on this machine. Read from the note's
// words, so a mod whose note names none of these gets no line (never a guess that something is missing).
const TOOLS = [
  [/\blibtool\b/i, 'libtool', ['libtoolize', 'glibtoolize'], 'brew install libtool'],
  [/\bautoconf\b|\bautotools\b/i, 'autoconf', ['autoconf'], 'brew install autoconf'],
  [/\bautomake\b|\bautotools\b/i, 'automake', ['automake'], 'brew install automake'],
  [/\bCargo\b|\bRust\b/, 'Rust (cargo)', ['cargo'], 'https://rustup.rs'],
  [/\bGo 1\.\d+|\bwith Go\b|\bNeeds Go\b/, 'Go', ['go'], 'brew install go'],
  [/\bpnpm\b/, 'pnpm', ['pnpm'], 'corepack enable pnpm'],
  [/\buv\b/, 'uv', ['uv'], 'brew install uv'],
  [/\bC(?:\/C\+\+)? compiler\b/, 'a C compiler', ['cc'], 'xcode-select --install'],
];
const onPath = (cmd) => (process.env.PATH || '').split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, cmd)));
/** [{ name, how }] for the tools the mod's build note names that are not on this machine's PATH. */
export function missingTools(m, has = onPath) {
  const note = String(m.environments?.buildNote || '');
  // a tool the install puts in place itself ("puts pnpm inside .apex") is not needed beforehand
  return TOOLS.filter(([re, name]) => re.test(note) && !new RegExp(`puts ${name.split(' ')[0]} inside`, 'i').test(note))
    .filter(([, , cmds]) => !cmds.some(has)).map(([, name, , how]) => ({ name, how }));
}

/** Short lines describing one catalog mod: what it is, the app version, readiness here, and the import. */
export function describe(m) {
  const pin = pinOf(m);
  const missing = missingTools(m);
  const lack = missing.length ? [
    `      ! to build it here, this ${OS_NAME === 'macOS' ? 'Mac' : 'machine'} is missing: ${missing.map((t) => `${t.name} (${t.how})`).join(', ')}. Ask the user before installing anything.`,
    ...(m.download ? [`      or, without building: the ready download ${m.download}`] : []),
  ] : [];
  return [
    `  - ${m.id}   for ${m.app}${pin.upstream ? ` ${pin.upstream}` : ''}   ${OS_NAME}: ${readyHere(m) ? 'ready, ' : 'not ready: '}${COMPAT[compatHere(m)]}${readyHere(m) || compatHere(m) === 'unverified' && !m.environments?.[OS] ? '' : ` (${envNote(m.environments?.[OS])})`}`,
    `      ${String(m.benefit || '').replace(/\s+/g, ' ').slice(0, 160)}`,
    `      ref: ${refOf(m)}`,
    `      modjolt import ${refOf(m)}`,
    ...lack,
  ];
}

/** A catalog mod named by its id, its repository (owner/repo) or the repository's name. */
export function byName(name) {
  const n = String(name || '').toLowerCase().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
  if (!n || n.includes(' ')) return null;
  const all = catalogMods();
  return all.find((m) => m.id === n) || all.find((m) => m.repo.toLowerCase() === n || m.repo.split('/')[1].toLowerCase() === n) || null;
}

const STOP = new Set(['a', 'an', 'the', 'my', 'me', 'i', 'to', 'for', 'in', 'of', 'and', 'or', 'with', 'when', 'want', 'it', 'is', 'on', 'from', 'by', 'that', 'this', 'mod', 'modjolt']);
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 0);

/** Simple word matching over id, repository, app, benefit and topics; best first. */
export function searchCatalog(query, { app = '' } = {}) {
  const q = [...new Set(words(query).filter((w) => !STOP.has(w)))];
  if (!q.length) return [];
  const need = Math.max(1, Math.ceil(q.length * 0.6));
  const hits = [];
  for (const m of catalogMods()) {
    if (app && m.app.toLowerCase() !== app.toLowerCase()) continue;
    const hay = new Set(words([m.id, m.repo, m.app, m.benefit, ...(m.topics || []).filter((t) => !['vibe-modding', 'modjolt-mod'].includes(t))].join(' ')));
    const score = q.filter((t) => hay.has(t) || (t.length >= 4 && [...hay].some((h) => h.startsWith(t)))).length;
    if (score >= need) hits.push({ m, score: score + (readyHere(m) ? 0.5 : 0) });
  }
  return hits.sort((x, y) => y.score - x.score).map((h) => h.m);
}
