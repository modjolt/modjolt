// Sharing a mod with everyone, from the user's own GitHub account, in two steps:
//
//   modjolt publish <mod>                     (the agent) prepares everything locally and prints the exact
//                                             plan: repository, visibility, account, files, topics, the mods
//                                             it builds on, licence. Nothing is sent anywhere.
//   modjolt approve --publish <mod>           (the user, in their own terminal) is shown that plan in full,
//                                             every file's content included, and types "publish owner/name".
//   modjolt publish <mod> --confirm <plan>    (the agent) only with that yes for exactly this plan: creates
//                                             the repository, pushes the mod, adds its pinned link and topics,
//                                             and checks that someone else can fetch exactly that content.
//
// The yes is bound to the plan's full digest; any change (content, account, name, visibility, parents)
// makes a new plan that needs a new yes. A yes starts one publication, within 24 hours; an interrupted
// publication of the same plan continues with it, never beyond it. Every step is recorded, so a rerun
// never creates a second repository. ModJolt never deletes, renames, force-pushes or changes the
// visibility of a repository, and never publishes to an address it did not create for this mod.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { ApexError, git, listFiles, printable, readJson, run, sha256, writeJson, tempDir } from './util.mjs';
import { agentContext, markPublishApprovalUsed, publishApproval, recordPublishApproval, SIMULATION } from './trust.mjs';
import { adir, checkId, loadCfg, requireRoot } from './project.mjs';
import { requireNoOp } from './stack.mjs';
import { PUBLISHING, exportCmd, hashOfDir } from './share.mjs';
import { anonymouslyPublic, ghRepoOf, hasMarkers, mergeReadme, recordOf, statusBanner, unrelatedFiles } from './package.mjs';
import { BRAND } from './brand.mjs';

const NAME_RE = /^[A-Za-z0-9._-]{1,100}$/;
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);

/** The user's own GitHub CLI; its credentials never pass through ModJolt. */
function gh(args, opts = {}) {
  const r = run('gh', args, { ...opts, env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' } });
  if (/ENOENT/.test(r.err) && !r.out) {
    throw new ApexError('The GitHub CLI (gh) is not installed. ModJolt does not install it.', `ask the user to install it (https://cli.github.com), then sign in: gh auth login   (or publish by hand: ${BRAND.command} export <mod> <folder>)`, 2);
  }
  return r;
}

/** Who is signed in, and whether the token can create repositories (when gh can tell). */
function account() {
  const u = gh(['api', 'user', '--jq', '.login + " " + (.id|tostring)']);
  if (u.code !== 0) {
    throw new ApexError('Not signed in to GitHub (gh has no working login), so nothing can be published.', 'ask the user to run in their own terminal: gh auth login   then ask me again', 2);
  }
  const [login, id] = u.out.trim().split(/\s+/);
  const st = gh(['auth', 'status', '--hostname', 'github.com']);
  // gh may list several accounts: read the scopes of the active one (the one `gh api` used above; gh can show
  // an account under its earlier name after a rename, so the login is only a fallback)
  const blocks = (st.out + st.err).split(/(?=Logged in to github\.com account )/).slice(1);
  const isMine = (b) => new RegExp(`^Logged in to github\\.com account ${login.replace(/[.]/g, '\\.')}(\\s|$)`).test(b);
  const mine = blocks.find((b) => /Active account: true/.test(b)) || blocks.find(isMine) || (blocks.length === 1 ? blocks[0] : '');
  const scopes = (mine.match(/Token scopes:\s*(.*)/) || [])[1];
  let canCreate = 'unknown';
  if (scopes !== undefined) canCreate = /'(repo|public_repo)'/.test(scopes) ? 'yes' : 'no';
  return { login, id, canCreate };
}

export { anonymouslyPublic };
const pubDir = (root, id) => path.join(adir(root), 'publish', id);

function ignorePublishFolder(root) {
  const gi = path.join(adir(root), '.gitignore');
  try { const t = fs.readFileSync(gi, 'utf8'); if (!/^publish\/$/m.test(t)) fs.appendFileSync(gi, `${t.endsWith('\n') ? '' : '\n'}publish/\n`); } catch { /* no records yet */ }
}

/** Export the mod into `dest` through the normal export (same screen, same refusals). */
async function exportInto(id, dest, { author, title, url, footer = true, ownLicense }) {
  // always a fresh folder: a file the mod no longer has must never be published from an earlier export
  fs.rmSync(dest, { recursive: true, force: true });
  const sub = { lines: [], next: null, code: 0 };
  await exportCmd({ _: [id, dest], ...(author ? { author } : {}), ...(title ? { title } : {}), ...(url ? { url } : {}), ...(footer ? {} : { 'no-footer': true }), ...(ownLicense ? { 'own-license': ownLicense } : {}), [PUBLISHING]: true }, sub);
  if (sub.code !== 0) {
    const e = new ApexError(`Not published: the export was refused.\n${sub.lines.join('\n')}`, sub.next || 'fix the mod, then ask again', 2);
    throw e;
  }
  return sub.lines;
}

function planOf(root, cfg, id, a, acct, exp, remote = null) {
  const mod = readJson(path.join(exp, 'mod.json'), {});
  const app = String(cfg.app || '');
  const publicApp = /^[\w.-]+\/[\w.-]+$/.test(app);
  const name = typeof a.repo === 'string' ? a.repo : `${slug(app.split('/').pop() || 'app')}-${id}`;
  if (!NAME_RE.test(name) || /^\.+$/.test(name)) throw new ApexError(`"${name}" cannot be a GitHub repository name.`, `${BRAND.command} publish ${id} --repo <letters, digits, . _ ->`);
  const visibility = a.private ? 'private' : 'public';
  // the package's suggested listing (PUBLICATION-CHECKLIST.md); a private app's name never goes into public topics
  const topics = Array.isArray(mod.listing?.topics) ? mod.listing.topics : [BRAND.topic, BRAND.formatTopic, ...(publicApp ? [`${slug(app.split('/').pop())}-mod`] : [])];
  // never "a ModJolt mod": the creator's own mod, not reviewed by ModJolt (VISUAL-STANDARD.md, F-C013)
  const description = typeof mod.listing?.description === 'string' ? mod.listing.description : `${String(mod.title || id).slice(0, 120)}, for ${publicApp ? app : 'an app'} ${mod.base?.ref || ''}. ${mod.author ? `Community mod by ${mod.author}. ` : 'Community mod. '}Not reviewed by ${BRAND.product}.`.replace(/\s+\./g, '.');
  // every evidence file the page embeds, by path, size and full SHA-256 (what the yes covers)
  const evidence = (readJson(path.join(exp, 'evidence.json'), {})?.approved || []).filter((e) => e?.approved === true && typeof e.file === 'string' && fs.existsSync(path.join(exp, e.file)))
    .map((e) => ({ path: e.file, size: fs.statSync(path.join(exp, e.file)).size, sha256: sha256(fs.readFileSync(path.join(exp, e.file))), alt: e.alt || '' }));
  const files = listFiles(exp).sort().map((f) => ({ f, sha: sha256(fs.readFileSync(path.join(exp, f))).slice(0, 16) }));
  const plan = { owner: acct.login, ownerId: String(acct.id), name, visibility, topics, description, mod: id, hash: mod.hash, app, base: mod.base?.ref, author: mod.author || null, requires: mod.requires || [], licenseChecked: !!a['license-checked'], files, evidence, state: recordOf(mod).status, checkedOn: recordOf(mod).exact ? { commit: recordOf(mod).commit, content: recordOf(mod).content, date: recordOf(mod).date } : null, remoteHead: remote?.head || null, removes: remote?.head ? remoteFiles(path.join(path.dirname(exp), 'repo'), remote.head).filter((f) => !files.some((x) => x.f === f)) : [] };
  plan.digest = sha256(JSON.stringify(plan));
  plan.id = plan.digest.slice(0, 12);
  return plan;
}

/** Problems that stop a publication before anything is sent: parents others cannot fetch, a missing licence. */
function blockers(root, plan, exportLines, exp) {
  const out = [];
  // only the mod and its page are published: anything else in the folder is refused by name
  for (const f of exp ? unrelatedFiles(exp) : []) out.push(`${f} is not part of the mod (a mod is its mod.json, intent.md, patch, checks/, images/ and its page). Take it out of .apex/mods/${plan.mod}/, then ask again.`);
  for (const r of plan.requires) {
    if (!r.source) { out.push(`it builds on "${r.id}", which has no public address: nobody else could install it. Publish "${r.id}" first (${BRAND.command} publish ${r.id}), then this one.`); continue; }
    const [o, n] = ghRepoOf(r.source);
    if (!o) continue;
    const pub = anonymouslyPublic(o, n);
    if (pub === false && plan.visibility === 'public') out.push(`it builds on "${r.id}" from github.com/${o}/${n}, which is private or gone: people without access could not install this mod. Make that parent public first, or publish this one privately (--private).`);
    if (pub === null) out.push(`it builds on "${r.id}" from github.com/${o}/${n}, and GitHub could not be asked whether that is public right now. Try again later.`);
  }
  if (exportLines.some((l) => /licence of .* could not be read/.test(l))) out.push('the licence of the app could not be read, so it is not known whether a modified version may be shared. Check it, then publish with --license-checked.');
  return out;
}

function repoExists(owner, name) {
  const r = gh(['api', `repos/${owner}/${name}`, '--jq', '.full_name']);
  return r.code === 0;
}

/** The visibility GitHub reports for owner/name now: 'public', 'private', or null (gone or unknown). */
function liveVisibility(owner, name) {
  const r = gh(['api', `repos/${owner}/${name}`, '--jq', '.private']);
  if (r.code !== 0) return null;
  const v = r.out.trim();
  return v === 'true' ? 'private' : v === 'false' ? 'public' : null;
}

/**
 * git for the published repository: only ModJolt's settings and the plan's identity reach the commits.
 * The user's global and system git configuration (autocrlf, templates, identity) and identity variables
 * (GIT_AUTHOR_*, GIT_COMMITTER_*, EMAIL) never change what is committed; dates are UTC. Pushing keeps the
 * user's own configuration (proxies, the network), with ModJolt's credential helper.
 */
function isolatedEnv(plan, acct) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^GIT_/.test(k) && k !== 'EMAIL') env[k] = v;
  const name = plan.author || acct.login;
  const email = `${acct.id}+${acct.login}@users.noreply.github.com`;
  const date = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  return { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, TZ: 'UTC' };
}

const GIT_ID = (plan, acct) => ['-c', `user.name=${plan.author || acct.login}`, '-c', `user.email=${acct.id}+${acct.login}@users.noreply.github.com`, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const PUSH = ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential'];

const PLAN_ARGS = ['repo', 'private', 'author', 'title', 'license-checked', 'no-footer', 'own-license', 'readme-file'];
const pickArgs = (a) => Object.fromEntries(PLAN_ARGS.filter((k) => a[k] !== undefined).map((k) => [k, a[k]]));
const argText = (id, a) => `${id}${typeof a.repo === 'string' ? ` --repo ${a.repo}` : ''}${a.private ? ' --private' : ''}${typeof a.author === 'string' ? ` --author "${a.author}"` : ''}${typeof a.title === 'string' ? ` --title "${a.title}"` : ''}${a['license-checked'] ? ' --license-checked' : ''}${a['no-footer'] ? ' --no-footer' : ''}${typeof a['own-license'] === 'string' ? ` --own-license "${a['own-license']}"` : ''}${typeof a['readme-file'] === 'string' ? ` --readme-file ${a['readme-file']}` : ''}`;
const fileList = (d) => listFiles(d).sort().map((f) => ({ f, sha: sha256(fs.readFileSync(path.join(d, f))).slice(0, 16) }));

/** The mod exported afresh and the plan for it, exactly as it would be published now. */
async function prepare(a) {
  const root = requireRoot();
  requireNoOp(root);
  const cfg = loadCfg(root);
  const id = checkId(a._[0] || '');
  if (!cfg.order.includes(id)) throw new ApexError(`"${id}" is not a saved mod.`, `${BRAND.command} status`);
  const acct = account();
  // the page names its author: the name the user gave, else their GitHub login (someone else's mod keeps its own)
  const author = typeof a.author === 'string' ? a.author.slice(0, 100) : acct.login;
  const title = typeof a.title === 'string' ? a.title.slice(0, 120) : undefined;
  const footer = !a['no-footer'];
  const ownLicense = typeof a['own-license'] === 'string' ? a['own-license'] : undefined;
  const dir = pubDir(root, id);
  fs.mkdirSync(dir, { recursive: true });
  ignorePublishFolder(root);
  const exp = path.join(dir, 'export');
  const exportLines = await exportInto(id, exp, { author, title, footer, ownLicense });
  // the README: the creator's own text is kept, including edits made on GitHub since the last publication
  const remote = reconcileReadme(dir, planOf(root, cfg, id, a, acct, exp), exp, a, id);
  const plan = planOf(root, cfg, id, a, acct, exp, remote);
  return { root, cfg, id, author, title, footer, ownLicense, acct, dir, exp, exportLines, plan };
}

/**
 * The page that is published. Before an update of the repository ModJolt created for this mod, the README at the
 * head of its main branch is fetched; only ModJolt's marked sections are made again and the creator's text (edits
 * made on GitHub too) is kept. --readme-file <file> starts from that file instead. Refused, with how to resolve it,
 * when the published README has no markers left. The base is kept (readme-base.json) so that the second commit and
 * a continued publication of the same plan use exactly the same text. Returns { head } of the remote's main.
 */
function reconcileReadme(dir, plan0, exp, a, id) {
  const fromFile = typeof a['readme-file'] === 'string' ? a['readme-file'] : null;
  const state = readJson(path.join(dir, 'state.json'), {});
  const ours = state.created && state.owner === plan0.owner && state.name === plan0.name;
  const baseFile = path.join(dir, 'readme-base.json');
  // a publication of a plan that is under way (the repository may hold its own first commit by now): the base and
  // head it started from, never the README or the commit it pushed itself
  if (state.planId && !state.done && state.owner === plan0.owner && state.name === plan0.name && fs.existsSync(baseFile)) {
    const kept = readJson(baseFile, {});
    applyReadme(dir, exp);
    return { head: kept.head || null };
  }
  let head = null;
  let base = null;
  let where = '';
  if (ours) {
    const r = remoteMain(dir, `${plan0.owner}/${plan0.name}`);
    if (r.error) throw new ApexError(`Not ready to publish: the README published at github.com/${plan0.owner}/${plan0.name} could not be read (${r.error}), so the creator's edits there could not be kept. Nothing was sent.`, 'try again when GitHub can be reached', 2);
    // main as this mod's own last publication left it is not a change by anyone else: the plan does not depend on it
    head = state.done && r.head && r.head === state.headAfter ? null : r.head;
    if (r.readme !== null) { base = r.readme; where = `the README at github.com/${plan0.owner}/${plan0.name} (main, ${String(r.head).slice(0, 12)})`; }
  }
  if (fromFile) {
    if (!fs.existsSync(fromFile)) throw new ApexError(`--readme-file ${fromFile} does not exist.`, `${BRAND.command} publish ${id} --readme-file <your README>`, 2);
    writeJson(baseFile, { head, text: fs.readFileSync(fromFile, 'utf8'), from: 'file' });
  } else if (base !== null) {
    if (mergeReadme(base, fs.readFileSync(path.join(exp, 'README.md'), 'utf8')).how === 'own') {
      throw new ApexError(
        `Not ready to publish: ${where} has no ModJolt markers any more (<!-- modjolt:generated start … --> … <!-- modjolt:generated end … -->), so ModJolt cannot tell its sections from the creator's text and will not overwrite it. Nothing was sent.`,
        `tell the user, and let them choose: (1) restore the markers in the README on GitHub around the sections ModJolt may remake, then ask again; or (2) pull the file (git pull, or https://github.com/${plan0.owner}/${plan0.name}/blob/main/README.md), edit it as they want, and publish with: ${BRAND.command} publish ${id} --readme-file <that file>`,
        2,
      );
    }
    writeJson(baseFile, { head, text: base, from: 'remote' });
  } else {
    writeJson(baseFile, { head, text: null, from: 'none' });
    return { head };
  }
  applyReadme(dir, exp);
  return { head };
}

/** The README of a package made from the kept base: ModJolt's sections remade, everything else as the creator has it. */
function applyReadme(dir, exp) {
  const kept = readJson(path.join(dir, 'readme-base.json'), null);
  if (!kept || typeof kept.text !== 'string') return;
  const fresh = fs.readFileSync(path.join(exp, 'README.md'), 'utf8');
  const m = mergeReadme(kept.text, fresh);
  // a --readme-file without markers is published exactly as the creator wrote it
  fs.writeFileSync(path.join(exp, 'README.md'), m.how === 'own' ? kept.text : m.text);
}

/** The files at a commit of the repository's main (what an update would replace). */
function remoteFiles(repo, head) {
  const r = git(repo, ['ls-tree', '-r', '--name-only', head], { ok: true });
  return r.code === 0 ? r.out.split('\n').filter(Boolean).sort() : [];
}

/** The head of main of a repository ModJolt created, and its README there ({ head, readme } or { error }). */
function remoteMain(dir, full) {
  const repo = path.join(dir, 'repo');
  if (!fs.existsSync(path.join(repo, '.git'))) { fs.mkdirSync(repo, { recursive: true }); git(repo, ['init', '-q', '-b', 'main']); }
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  const ls = git(repo, [...PUSH, 'ls-remote', `https://github.com/${full}.git`, 'refs/heads/main'], { ok: true, env });
  if (ls.code !== 0) return { error: ls.err.trim().split('\n').pop() || 'git ls-remote failed' };
  const head = ls.out.trim().split(/\s+/)[0] || null;
  if (!head) return { head: null, readme: null };
  const f = git(repo, [...PUSH, 'fetch', '-q', `https://github.com/${full}.git`, 'refs/heads/main'], { ok: true, env });
  if (f.code !== 0) return { error: f.err.trim().split('\n').pop() || 'git fetch failed' };
  const r = git(repo, ['show', `${head}:README.md`], { ok: true });
  return { head, readme: r.code === 0 ? r.out : null };
}

/**
 * The user's own yes to one publication plan, typed at their own terminal (never the agent's).
 * Shows everything that would leave the machine and where it goes, then records a yes bound to that plan.
 */
export async function approvePublish(a, out) {
  const root = requireRoot();
  const id = checkId(String(a.publish));
  const saved = readJson(path.join(pubDir(root, id), 'plan.json'), null);
  if (!saved || !saved.plan || !saved.args) throw new ApexError(`There is no publication plan for "${id}" to approve.`, `ask your agent to prepare one (${BRAND.command} publish ${id})`, 2);
  const why = process.env[SIMULATION] === '1' ? (!process.stdin.isTTY || !process.stdout.isTTY ? 'it is not running in a terminal' : null) : agentContext();
  if (why) {
    throw new ApexError(
      `Publishing has to be approved by the user at their own keyboard, and ${why}. ModJolt refuses approvals it can tell come from an agent.`,
      `ask the user to open their own terminal (not the agent's) and run:  cd ${root} && ${process.env.MODJOLT_INVOKE || process.env.APEX_INVOKE || BRAND.command} approve --publish ${id}`,
      2,
    );
  }
  // what is shown is what would be published now, not what an earlier step wrote down
  const p = await prepare({ _: [id], ...saved.args });
  const { plan, acct, exp } = p;
  if (plan.id !== saved.plan.id) throw new ApexError(`The plan for "${id}" changed since your agent prepared it (the mod, the GitHub account, or the files are different now). Nothing was approved.`, `ask your agent to prepare the plan again (${BRAND.command} publish ${argText(id, saved.args)})`, 2);
  const block = blockers(root, plan, p.exportLines, exp).filter((b) => !(plan.licenseChecked && /licence/.test(b)));
  if (block.length) throw new ApexError(`This plan cannot be published as it is: ${block[0]} Nothing was approved.`, 'tell your agent', 2);
  const say = (t = '') => console.log(printable(t));
  say(`Publishing "${id}" sends exactly the following to GitHub. Read it: once public, it can be copied and cannot be taken back.`);
  say('');
  say(`  where:        https://github.com/${plan.owner}/${plan.name}`);
  say(`  visibility:   ${plan.visibility.toUpperCase()}${plan.visibility === 'public' ? ' (anyone can see, copy and find it)' : ' (only people you give access)'}`);
  say(`  account:      ${plan.owner} (GitHub id ${plan.ownerId}), the one gh is signed in with`);
  say(`  commits as:   ${plan.author || plan.owner} <${acct.id}+${acct.login}@users.noreply.github.com>, dates in UTC`);
  say(`  description:  ${plan.description}`);
  say(`  topics:       ${plan.topics.join(', ')}`);
  for (const r of plan.requires) say(`  builds on:    ${r.id}${r.source ? ` from ${r.source}` : ''}${r.hash ? ` (pinned ${String(r.hash).slice(0, 12)})` : ''}`);
  if (plan.licenseChecked) say("  licence:      you said you checked the app's licence allows sharing a modified version");
  say(`  then:         a second commit adds the pinned link to README.md; nothing else changes`);
  if (plan.remoteHead) say(`  on top of:    main at ${plan.remoteHead} as it is on GitHub now; the README keeps the text there outside ModJolt's markers`);
  if (plan.removes.length) say(`  removes:      ${plan.removes.join(', ')} (on GitHub now, not part of the mod's package)`);
  say('');
  say(`  evidence:     ${plan.evidence.length ? `${plan.evidence.length} file(s) the author selected; the page shows these and nothing else` : 'none; the page says "No evidence has been approved."'}`);
  for (const e of plan.evidence) say(`                ${e.path}  ${e.size} bytes  sha256 ${e.sha256}${e.alt ? `  alt: "${e.alt}"` : ''}`);
  say('');
  const ev = new Map(plan.evidence.map((e) => [e.path, e]));
  for (const { f } of plan.files) {
    const buf = fs.readFileSync(path.join(exp, f));
    say(`  --- ${f} (${buf.length} bytes${ev.has(f) ? `, sha256 ${ev.get(f).sha256}` : ''}) ---`);
    if (/\.(png|jpe?g|gif|webp)$/i.test(f)) say(`    (picture: open ${path.join(exp, f)} yourself before saying yes${ev.get(f)?.alt ? `; its alt text: "${ev.get(f).alt}"` : ''})`);
    else say(buf.includes(0) ? '    (binary file: open it yourself before saying yes)' : buf.toString('utf8').split('\n').map((l) => `    ${l}`).join('\n'));
  }
  say('');
  const word = `publish ${plan.owner}/${plan.name}`;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((res) => { rl.on('close', () => res('')); rl.question(`Type "${word}" to approve exactly this, anything else to refuse: `, res); });
  rl.close();
  if (answer.trim() !== word) { out.lines.push('Not approved. Nothing was sent.'); out.code = 1; return; }
  // what was shown is what is approved: the files may not have changed while they were read
  if (JSON.stringify(fileList(exp)) !== JSON.stringify(plan.files)) { out.lines.push('The files changed while they were shown. Nothing was approved.'); out.code = 2; return; }
  recordPublishApproval(plan.digest, { root, mod: id, plan: plan.id, to: `${plan.owner}/${plan.name}`, visibility: plan.visibility });
  out.lines.push(`✓ approved: publish "${id}" to https://github.com/${plan.owner}/${plan.name} (${plan.visibility}), plan ${plan.id}${process.env[SIMULATION] === '1' ? ' (SIMULATED approval: honoured only in this simulation)' : ''}. Tell your agent to carry on; this yes is for this plan only, within 24 hours.`);
}

export async function publish(a, out) {
  const { root, id, author, title, footer, ownLicense, acct, dir, exp, exportLines, plan } = await prepare(a);
  const stateFile = path.join(dir, 'state.json');
  let state = readJson(stateFile, {});
  // a record of a publication to another repository (another name or account) is kept aside, never reused
  if (state.created && (state.owner !== plan.owner || state.name !== plan.name)) {
    const tag = `${state.owner}-${state.name}-${Date.now()}`;
    fs.renameSync(stateFile, path.join(dir, `state-${tag}.json`));
    // its local history belongs to that repository and never goes to another one
    if (fs.existsSync(path.join(dir, 'repo'))) fs.renameSync(path.join(dir, 'repo'), path.join(dir, `repo-${tag}`));
    state = {};
  }
  const ours = !!state.created;
  // ModJolt never changes a repository's visibility, and never sends content into one whose visibility is not the plan's
  const visibilityProblem = () => {
    if (!ours) return null;
    if (state.visibility && state.visibility !== plan.visibility) return `github.com/${plan.owner}/${plan.name} was published ${state.visibility}, and this plan says ${plan.visibility}. ModJolt never changes a repository's visibility: publish under another name (--repo <name>)${state.visibility === 'public' ? ' or keep it public (without --private)' : ' or keep it private (--private)'}.`;
    const live = liveVisibility(plan.owner, plan.name);
    if (live === null) return `github.com/${plan.owner}/${plan.name}, which ModJolt created for this mod, could not be found or read on GitHub now (deleted, renamed or no access). Nothing was sent; publish under another name (--repo <name>) or try again later.`;
    if (live !== plan.visibility) return `github.com/${plan.owner}/${plan.name} is ${live} on GitHub now, and this plan says ${plan.visibility}. ModJolt never changes a repository's visibility and never sends a ${plan.visibility} plan into a ${live} repository: publish under another name (--repo <name>), or change the plan to match.`;
    return null;
  };
  if (!a.confirm) {
    const block = blockers(root, plan, exportLines, exp).filter((b) => !(plan.licenseChecked && /licence/.test(b)));
    if (acct.canCreate === 'no') block.push(`the GitHub login (${acct.login}) cannot create repositories with its current permissions. Ask the user to run in their own terminal: gh auth refresh -s ${plan.visibility === 'public' ? 'public_repo' : 'repo'}`);
    const vis = visibilityProblem();
    if (vis) block.push(vis);
    if (!ours && repoExists(plan.owner, plan.name)) block.push(`github.com/${plan.owner}/${plan.name} already exists, and ModJolt never publishes into a repository it did not create for this mod. Choose another name: --repo <name>`);
    writeJson(path.join(dir, 'plan.json'), { plan, args: pickArgs(a) });
    out.lines.push(`Plan to publish "${id}" (nothing has been sent):`);
    out.lines.push(`  repository:  https://github.com/${plan.owner}/${plan.name}   (${plan.visibility}, created under the user's own GitHub account ${plan.owner})`);
    out.lines.push(`  description: ${plan.description}`);
    out.lines.push(`  topics:      ${plan.topics.join(', ')}${plan.visibility === 'private' ? '   (a private repository is not found by anyone else)' : ''}`);
    out.lines.push(`  author:      ${plan.author || plan.owner}; commits as ${plan.author || plan.owner} <${acct.id}+${acct.login}@users.noreply.github.com> (no personal email)`);
    out.lines.push(`  files:       ${plan.files.map((x) => x.f).join(', ')}`);
    out.lines.push(`  evidence:    ${plan.evidence.length ? `${plan.evidence.length} file(s) selected by the author (a selection, not an approval):` : 'none selected; the page says "No evidence has been approved."'}`);
    for (const e of plan.evidence) out.lines.push(`               ${e.path}  ${e.size} bytes  sha256 ${e.sha256}${e.alt ? `  alt: "${e.alt}"` : ''}`);
    if (plan.remoteHead) out.lines.push(`  on top of:   main at ${plan.remoteHead.slice(0, 12)} on GitHub; the creator's README text outside ModJolt's markers is kept`);
    if (plan.removes.length) out.lines.push(`  ! removes:   ${plan.removes.join(', ')} (on GitHub now, not part of the mod's package; keep a copy if they matter)`);
    out.lines.push(...exportLines.filter((l) => /^  page: |^  a published mod may already/.test(l)).map((l) => l.replace(/^  page: /, '  page:        ')));
    // the same state as status, the page and the description (checks.mjs verification)
    if (!['verified', 'vm-verified'].includes(plan.state)) out.lines.push(`  ! ${statusBanner(recordOf(readJson(path.join(exp, 'mod.json'), {}))).replace(/\*\*/g, '')} Its page says so under its title, and its checks table shows no pass it does not have.`);
    out.lines.push(`  then:        a second commit adds the mod's pinned link to its README; the link printed at the end is pinned to the first commit, so it never changes`);
    out.lines.push(...exportLines.filter((l) => /licen[cs]e|screened|builds on/.test(l)));
    if (block.length) {
      out.lines.push('✋ Not ready to publish:');
      for (const b of block) out.lines.push(`    ! ${b}`);
      out.next = 'tell the user what stops it (in those words) and what they can do; nothing was sent';
      out.code = 2;
      return;
    }
    const again = state.planId === plan.id && !state.done;
    out.lines.push(`  plan id: ${plan.id}${again ? '   (continues a publication of this plan that was interrupted)' : ours ? `   (updates github.com/${plan.owner}/${plan.name}, which ModJolt created for this mod)` : ''}`);
    const invoke = process.env.MODJOLT_INVOKE || process.env.APEX_INVOKE || BRAND.command;
    const have = publishApproval(plan.digest, { root, mod: id, starting: !again });
    out.next = have.ok
      ? `the user already approved exactly this plan in their own terminal; publish it: ${BRAND.command} publish ${argText(id, a)} --confirm ${plan.id}`
      : `show the user this plan and ask them to approve it in their own terminal (not through you), where they see every file that would be sent:  cd ${root} && ${invoke} approve --publish ${id}   Once they say they approved it: ${BRAND.command} publish ${argText(id, a)} --confirm ${plan.id}`;
    return;
  }

  // ---- the user said yes to plan <confirm> --------------------------------------------------------
  const approvedPlan = readJson(path.join(dir, 'plan.json'), null)?.plan;
  if (String(a.confirm) !== plan.id && approvedPlan?.id === String(a.confirm) && (approvedPlan.remoteHead || null) !== (plan.remoteHead || null)) {
    throw new ApexError(
      `Not published: github.com/${plan.owner}/${plan.name} changed since the plan the user approved (main was ${String(approvedPlan.remoteHead).slice(0, 12)}, now ${String(plan.remoteHead).slice(0, 12)}), for example a README edit on GitHub. Nothing was sent; the new text is kept in a new plan.`,
      `show the user the new plan (${BRAND.command} publish ${argText(id, a)}) and ask them to approve that one; or they pull the file, restore the markers, or publish with --readme-file <file>`,
      2,
    );
  }
  if (String(a.confirm) !== plan.id) {
    throw new ApexError(`Not published: the plan the user approved (${a.confirm}) is not the plan now (${plan.id}): the mod, the account, the name, the visibility or the mods it builds on changed.`, `show the user the new plan: ${BRAND.command} publish ${argText(id, a)}`, 2);
  }
  // already finished: nothing is sent again
  if (state.planId === plan.id && state.done && state.pinned) {
    out.lines.push(`✓ already published "${id}" with this plan: https://github.com/${plan.owner}/${plan.name}/tree/${state.pinned}   (nothing was sent again)`);
    out.next = 'give the user the pinned link; nothing else to do';
    return;
  }
  // the user's own yes to exactly this plan; continuing the same plan never needs more than that one yes
  const continuing = state.planId === plan.id;
  const yes = publishApproval(plan.digest, { root, mod: id, starting: !continuing });
  if (!yes.ok) {
    throw new ApexError(`Not published: ${yes.why}. Nothing was sent.`, `ask the user to approve it in their own terminal (not through you):  cd ${root} && ${process.env.MODJOLT_INVOKE || process.env.APEX_INVOKE || BRAND.command} approve --publish ${id}   (after: ${BRAND.command} publish ${argText(id, a)})`, 2);
  }
  const block = blockers(root, plan, exportLines, exp).filter((b) => !(plan.licenseChecked && /licence/.test(b)));
  if (block.length) throw new ApexError(`Not published: ${block[0]}`, 'nothing was sent; tell the user', 2);
  const vis = visibilityProblem();
  if (vis) throw new ApexError(`Not published: ${vis}`, 'nothing was sent; show the user this and ask what they want', 2);
  const save = (patch) => { Object.assign(state, patch); writeJson(stateFile, state); };
  const full = `${plan.owner}/${plan.name}`;
  const remote = `https://github.com/${full}.git`;
  // the repository this mod's earlier plan created stays its home; new content is pushed again
  if (state.planId !== plan.id) save({ planId: plan.id, owner: plan.owner, name: plan.name, visibility: state.visibility || (state.created ? undefined : plan.visibility), created: !!state.created, pinned: null, readme: false, topics: false, done: false });

  // 1. the repository: created once, by this plan; anything already there that this plan did not make is left alone
  if (!state.created && state.creating && repoExists(plan.owner, plan.name)) {
    // interrupted right after GitHub created it: adopted only if it is exactly what that step makes
    const ca = gh(['api', `repos/${full}`, '--jq', '.created_at']);
    const created = ca.code === 0 ? Date.parse(ca.out.trim()) : NaN;
    const empty = git(dir, [...PUSH, 'ls-remote', remote], { ok: true });
    const fresh = !Number.isNaN(created) && created >= Date.parse(state.creating) - 120000;
    if (empty.code === 0 && !empty.out.trim() && liveVisibility(plan.owner, plan.name) === plan.visibility && fresh) {
      save({ created: true, visibility: plan.visibility });
      out.lines.push(`  continued: github.com/${full} was created by the interrupted run and is still empty`);
    }
  }
  if (!state.created) {
    if (repoExists(plan.owner, plan.name)) throw new ApexError(`Not published: github.com/${full} already exists, and ModJolt never publishes into a repository it did not create.`, `choose another name: ${BRAND.command} publish ${id} --repo <name>`, 2);
    save({ creating: new Date().toISOString() });
    const c = gh(['repo', 'create', full, `--${plan.visibility}`, '--description', plan.description, '--disable-wiki']);
    if (c.code !== 0) {
      const why = (c.err || c.out).trim().split('\n').pop();
      throw new ApexError(`Not published: GitHub did not create github.com/${full}: ${why}`, /permission|scope|403|forbidden/i.test(why) ? `the login may lack permission to create repositories; ask the user to run in their own terminal: gh auth refresh -s ${plan.visibility === 'public' ? 'public_repo' : 'repo'}` : 'nothing else was changed; ask again later', 2);
    }
    save({ created: true, visibility: plan.visibility });
    out.lines.push(`  created https://github.com/${full} (${plan.visibility})`);
  }

  // 2. the mod itself: the first commit, which the pinned link names
  const repo = path.join(dir, 'repo');
  // history only for the repository this state created; anything older here is never pushed
  if (!state.pinned && fs.existsSync(repo) && git(repo, ['rev-parse', '-q', '--verify', 'HEAD'], { ok: true }).code === 0) {
    const remoteHead = git(repo, [...PUSH, 'ls-remote', remote, 'refs/heads/main'], { ok: true }).out.trim().split(/\s+/)[0] || '';
    const localHead = git(repo, ['rev-parse', 'HEAD']).out.trim();
    if (remoteHead !== localHead) { fs.renameSync(repo, path.join(dir, `repo-unpublished-${Date.now()}`)); }
  }
  if (!fs.existsSync(path.join(repo, '.git'))) { fs.mkdirSync(repo, { recursive: true }); git(repo, ['init', '-q', '-b', 'main']); }
  // an update goes on top of exactly the head the plan read (with the creator's edits there), never over it
  if (!state.pinned && plan.remoteHead && git(repo, ['rev-parse', '-q', '--verify', 'HEAD'], { ok: true }).out.trim() !== plan.remoteHead) {
    const f = git(repo, [...PUSH, 'fetch', '-q', remote, 'refs/heads/main'], { ok: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    const got = git(repo, ['rev-parse', '-q', '--verify', 'FETCH_HEAD'], { ok: true }).out.trim();
    if (f.code !== 0 || got !== plan.remoteHead) throw new ApexError(`Not published: github.com/${full} changed since the plan the user approved (main is not ${plan.remoteHead.slice(0, 12)} any more). Nothing was sent.`, `show the user the new plan: ${BRAND.command} publish ${argText(id, a)}`, 2);
    git(repo, ['reset', '-q', '--hard', plan.remoteHead]);
  }
  const commitAll = (msg) => {
    const env = isolatedEnv(plan, acct);
    git(repo, ['-c', 'core.autocrlf=false', 'add', '-A'], { env });
    if (git(repo, ['diff', '--cached', '--quiet'], { ok: true, env }).code === 0) return git(repo, ['rev-parse', 'HEAD'], { ok: true }).out.trim();
    git(repo, [...GIT_ID(plan, acct), 'commit', '-q', '-m', msg], { env });
    return git(repo, ['rev-parse', 'HEAD']).out.trim();
  };
  const copyIn = (from) => {
    for (const f of fs.readdirSync(repo)) if (f !== '.git') fs.rmSync(path.join(repo, f), { recursive: true, force: true });
    for (const f of fs.readdirSync(from)) fs.cpSync(path.join(from, f), path.join(repo, f), { recursive: true });
  };
  const push = () => {
    // git never asks for a password: the user's own gh login, or nothing
    const p = git(repo, [...PUSH, 'push', '-q', remote, 'main'], { ok: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    if (p.code !== 0) throw new ApexError(`Not finished: pushing to github.com/${full} failed: ${p.err.trim().split('\n').pop()}`, `the repository exists and is ModJolt's for this mod; run the same command again to continue: ${BRAND.command} publish ${id} --confirm ${plan.id}`, 2);
  };
  if (!state.pinned) {
    copyIn(exp);
    const c1 = commitAll(`${plan.description.slice(0, 70)}`);
    push();
    save({ pinned: c1 });
  }
  const pinnedUrl = `https://github.com/${full}/tree/${state.pinned}`;

  // 3. the README's request names the pinned link (the mod's content is unchanged: same hash)
  if (!state.readme) {
    const exp2 = path.join(dir, 'export-linked');
    await exportInto(id, exp2, { author, title, url: pinnedUrl, footer, ownLicense });
    applyReadme(dir, exp2);
    const now = listFiles(exp2).sort().map((f) => ({ f, sha: sha256(fs.readFileSync(path.join(exp2, f))).slice(0, 16) }));
    const key = (xs) => JSON.stringify(xs.filter((x) => x.f !== 'README.md'));
    if (hashOfDir(exp2) !== plan.hash || key(now) !== key(plan.files) || !now.some((x) => x.f === 'README.md') !== !plan.files.some((x) => x.f === 'README.md')) throw new ApexError('Not finished: the files to publish are no longer exactly the ones in the plan the user approved.', `show the user the new plan: ${BRAND.command} publish ${id}`, 2);
    copyIn(exp2);
    commitAll('Add the pinned link to the README');
    push();
    save({ readme: true });
  }

  // 4. topics: how people find it (public repositories only appear in search)
  if (!state.topics) {
    const t = gh(['repo', 'edit', full, ...plan.topics.flatMap((x) => ['--add-topic', x])]);
    if (t.code !== 0) out.lines.push(`  ! topics could not be added (${(t.err || '').trim().split('\n').pop()}); the link works without them. Run the same command again to retry.`);
    else save({ topics: true });
  }

  // 5. what a stranger gets: exactly this content, with no credentials
  if (plan.visibility === 'public') {
    const tmp = tempDir('modjolt-verify-');
    const anon = ['-c', 'credential.helper=', '-c', 'core.hooksPath=/dev/null'];
    git(tmp, ['init', '-q']);
    const f = git(tmp, [...anon, 'fetch', '-q', '--depth', '1', remote, state.pinned], { ok: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '/usr/bin/false' } });
    let same = false;
    if (f.code === 0) {
      git(tmp, ['checkout', '-q', 'FETCH_HEAD']);
      same = hashOfDir(tmp) === plan.hash;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
    if (!same) out.lines.push(`  ! the pinned link could not be fetched without credentials yet${f.code !== 0 ? ` (${f.err.trim().split('\n').pop()})` : ' (different content)'}; try the link again in a few minutes before sharing it.`);
    else out.lines.push('  checked: fetched without any login, the pinned link gives exactly this mod (same content hash)');
  }
  // what main is after this publication: an update that finds it unchanged builds on it without a new yes for it
  save({ done: true, headAfter: git(repo, ['rev-parse', 'HEAD'], { ok: true }).out.trim() || null });
  markPublishApprovalUsed(plan.digest);
  out.lines.push(`✓ published "${id}": ${pinnedUrl}`);
  out.lines.push(`  page: https://github.com/${full}   (its README has the request for the next person)`);
  if (plan.visibility === 'public') out.lines.push(`  GitHub search can take from minutes to a day to list a new repository under its topics (${plan.topics.join(', ')}). The link works now; ${BRAND.command} find will show it once GitHub has indexed it.`);
  out.next = `give the user the pinned link (${pinnedUrl}) and the page; nothing else to do`;
}
