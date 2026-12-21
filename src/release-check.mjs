// Is a newer ModJolt released than the one running? Asked of GitHub's public release tags at most once a day (the answer
// is kept in the ModJolt home), with a short time limit. MODJOLT_NO_UPDATE_CHECK=1 turns it off.
import fs from 'node:fs';
import path from 'node:path';
import { apexHome } from './project.mjs';

const DAY = 24 * 3600 * 1000;
// tags, not the releases list: a tag reads the same whoever made the release
const URL_TAGS = 'https://api.github.com/repos/modjolt/modjolt/tags?per_page=30';

/** 0.4.0-rc.7 → [0, 4, 0, 6, 7]: a final release sorts above every rc of the same number. */
export function versionKey(v) {
  const m = String(v).trim().replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-rc\.?(\d+))?$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : 0, m[4] === undefined ? 0 : Number(m[4])];
}

export function isNewer(a, b) {
  const x = versionKey(a);
  const y = versionKey(b);
  if (!x || !y) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** The newest released version when it is newer than `mine`, else null. */
export async function newerRelease(mine, { now = Date.now(), fetchImpl = globalThis.fetch, file = path.join(apexHome(), '.release-check.json') } = {}) {
  if (process.env.MODJOLT_NO_UPDATE_CHECK === '1' || typeof fetchImpl !== 'function') return null;
  let seen = null;
  try { seen = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first time */ }
  if (!seen || typeof seen.at !== 'number' || now - seen.at > DAY) {
    const res = await fetchImpl(URL_TAGS, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'modjolt' }, signal: AbortSignal.timeout(2000) });
    if (!res.ok) return null;
    const list = await res.json();
    const tags = (Array.isArray(list) ? list : []).filter((r) => r && typeof r.name === 'string').map((r) => r.name.replace(/^v/, '')).filter((t) => versionKey(t));
    const latest = tags.sort((a, b) => (isNewer(a, b) ? -1 : isNewer(b, a) ? 1 : 0))[0] || null;
    seen = { at: now, latest };
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(seen)); } catch { /* read-only home: ask again next time */ }
  }
  return seen.latest && isNewer(seen.latest, mine) ? seen.latest : null;
}
