// The app's own test suite is a comparison, never a gate: popular apps often
// fail some of their own tests on a clean copy. `modjolt test` runs the suite on
// the untouched release once (remembered per release), then on your modded
// copy, and reports only failures your mods introduced.

import fs from 'node:fs';
import path from 'node:path';
import { ApexError, execLogged, git, readJson, secs, tail, writeJson } from './util.mjs';
import { adir, atState, hasThirdParty, loadCfg, LIVE, offLive, requireRoot, saveCfg, snapshot, treeSha } from './project.mjs';
import { requireClean, requireNoOp } from './stack.mjs';
import { markUntrusted, safeEnv, sandboxed, unsandboxed } from './sandbox.mjs';
import { executionBlocked } from './checks.mjs';

const FAIL_LINE = /^\s*(not ok\b.*|\d+\) .*|FAIL(ED)?\b.*|[✗✖×✘]\s.*|--- FAIL: .*|.*\.\.\. (FAILED|ERROR)\s*$|.*\bfailed\b.*\btest\b.*|test .* \.\.\. FAILED)/;

// What kind of failure a failing line stands for, read from what the runner printed after it:
//   snapshot  - recorded output differs (may be the intended change; accepted only with a reason)
//   assertion - the test asserts something else (the old behaviour, or a real regression)
//   error     - the code threw or crashed: never accepted as intended
//   unknown   - the output does not say
const SNAP = /Snapshot name:|Snapshot `[^`]*` mismatched|^\s*- Snapshot\s|snapshots? (failed|mismatched)/im;
const ASSERT = /expect\(received\)|AssertionError|^\s*Expected:|^\s*Received:|^\s*- Expected\b|^\s*\+ Received\b|\bassert(ion)? failed\b/m;
const THROWN = /^\s*(\w*Error|\w*Exception)(:|\s*$)|Traceback \(most recent call last\)|^panic: |Unexpected (token|optionType)|is not a function|Cannot read propert/m;
export function failureKind(logText, key) {
  const lines = logText.replace(/\x1b\[[0-9;]*m/g, '').split('\n');
  const needle = key.replace(/^(not ok \d+ - |\d+\) |FAIL(ED)? |[✗✖×✘] |--- FAIL: )/, '').replace(/\s*<tmp>.*$/, '').trim().slice(0, 60);
  if (needle.length < 4) return 'unknown';
  let block = '';
  lines.forEach((l, i) => {
    if (!l.replace(/\s+/g, ' ').includes(needle)) return;
    for (let j = i + 1; j < Math.min(lines.length, i + 80); j++) {
      if (/^\s*(PASS|FAIL)\s/.test(lines[j]) && j > i + 1) break;
      block += lines[j] + '\n';
    }
  });
  // one failing file can hold several failing tests: each is read on its own, the worst one counts
  const subs = block.split(/^\s*(?=●|⎯{3,}|\d+\) )/m);
  const kindOf = (b) => (SNAP.test(b) ? 'snapshot' : ASSERT.test(b) ? 'assertion' : THROWN.test(b) ? 'error' : 'unknown');
  const found = new Set(subs.map(kindOf));
  for (const k of ['error', 'assertion', 'snapshot']) if (found.has(k)) return k;
  return 'unknown';
}

function failingLines(logFile) {
  const text = fs.readFileSync(logFile, 'utf8').replace(/\x1b\[[0-9;]*m/g, '');
  const set = new Set();
  for (const raw of text.split('\n')) {
    if (!FAIL_LINE.test(raw) || /failing tests?:?\s*$/i.test(raw)) continue;
    // drop what differs from run to run: timings, counters, temp paths
    set.add(raw.trim().replace(/\(?\b\d+(\.\d+)?\s?(ms|s|sec|seconds)\b\)?/g, '').replace(/\/(tmp|var)\/\S+/g, '<tmp>').replace(/\s+/g, ' ').trim().slice(0, 200)); // the same failure has the same key whether or not a duration was printed
  }
  return [...set].sort();
}

async function runSuite(root, cmd, label, timeoutMs) {
  const logFile = path.join(adir(root), 'logs', `app-tests-${label}.log`);
  const argv = sandboxed(cmd, { root, net: false }) || unsandboxed(root, cmd);
  let said = 0;
  const r = await execLogged(argv[0], argv.slice(1), {
    cwd: root, env: safeEnv({ CI: '1', APEX_ROOT: root, APEX_BUILD: path.join(adir(root), 'build') }), logFile, timeoutMs,
    idleMs: IDLE_MS,
    beat: (ms, quiet) => {
      if (ms - said < 30000) return;
      said = ms;
      process.stderr.write(`  … the app's tests are still running (${secs(ms)}${quiet > 60000 ? `, no output for ${secs(quiet)}` : ''})\n`);
    },
  });
  const text = fs.readFileSync(logFile, 'utf8');
  // a runner that stops at the first failure compares only part of the suite
  const early = (text.match(/^.*(fail-?fast|bail(ed)? out|test files? (were )?skipped|stopping (early|at first)|--maxfail|stopped after \d+ failures?).*$/im) || [])[0];
  return { code: r.code, timedOut: r.timedOut, hung: r.idle, ms: r.ms, fails: failingLines(logFile), log: logFile, early: early ? early.trim().slice(0, 160) : null };
}

// a suite that "passes" because it contains nothing that runs here is not a pass
function ranNothing(logFile) {
  const text = fs.readFileSync(logFile, 'utf8');
  if (/^(ok|---? ?(PASS|FAIL))\b/m.test(text) || /\b[1-9]\d* (passed|passing|tests? passed|pass\b)/i.test(text) || /^test result: ok\. [1-9]/m.test(text)) return null;
  const m = text.match(/^.*(\[no test files\]|no tests? (found|ran|to run|collected)|collected 0 items|\b0 passing\b|Tests:\s+0 total|running 0 tests|# tests 0\b).*$/im);
  return m ? m[0].trim().slice(0, 120) : null;
}

// a suite whose tests could not start (the runner could not launch its browser, for one) passed and failed nothing:
// its failing lines are about the launch, never about the mods (E44: Playwright's switches refused by the browser
// for checks; each run named a new temporary profile folder, so every line looked new)
const NOT_STARTED = /browserType\.launch|Failed to launch (the )?browser|the browser for checks does not allow|no browser is available to isolated checks|the browser could not be started|no browser for checks on macOS|Could not find (the )?(expected browser|Chrome|Chromium)|Executable doesn't exist at/i;
export function startedNothing(text) {
  const t = text.replace(/\x1b\[[0-9;]*m/g, '');
  if (/^\s*(ok|PASS)\b/m.test(t) || /\b[1-9]\d* (passed|passing|tests? passed)\b/i.test(t) || /^test result: ok\. [1-9]/m.test(t) || /^\s*[✓✔]\s/m.test(t)) return null;
  const m = t.match(new RegExp(`^.*(${NOT_STARTED.source}).*$`, 'im'));
  return m ? m[0].trim().slice(0, 160) : null;
}

const IDLE_MS = Number(process.env.APEX_TEST_IDLE || 300) * 1000;

export async function appTest(a, out) {
  const root = requireRoot();
  requireNoOp(root);
  const off = offLive(root);
  if (off) throw new ApexError(`The app's tests were not run: this copy is not where your mods are (${off}), so a result here would not be your mods'.`, `git checkout ${LIVE}   (or run any modjolt command that changes the project: it puts back a copy an interrupted command left elsewhere), then: modjolt test`, 2);
  requireClean(root);
  const cfg = loadCfg(root);
  const blocked = executionBlocked(root, cfg);
  if (blocked) throw new ApexError(`The app's tests were not run: ${blocked}.`, 'modjolt status', 2);
  if (hasThirdParty(root, cfg)) markUntrusted(root);
  const cmd = cfg.commands.test;
  if (!cmd) throw new ApexError("The app's test command is not recorded.", 'modjolt config test "<command>"   then: modjolt test');
  const timeoutMs = (Number(a.timeout) || 1800) * 1000;
  const baseFile = path.join(adir(root), 'logs', `app-tests-base-${cfg.base.sha.slice(0, 12)}.json`);
  let base = a.fresh ? null : readJson(baseFile, null);
  // remembered by an earlier version, before failing lines were trimmed: the same keys as now
  const norm = (k) => k.replace(/\s+/g, ' ').trim();
  if (base?.fails) base.fails = [...new Set(base.fails.map(norm))];
  // what the last install put in place: tests on the untouched version from before a new install are no answer now
  let installed = '';
  try { installed = fs.readFileSync(path.join(adir(root), 'installed'), 'utf8').trim(); } catch { /* never installed */ }
  const reinstalled = !!base && base.cmd === cmd && (base.installed || '') !== installed;
  const ranBase = !base || base.cmd !== cmd || reinstalled;
  if (ranBase) {
    if (reinstalled) out.lines.push('  the dependencies changed since the untouched version was last tested: testing it again');
    out.lines.push(`running the app's own tests on the untouched ${cfg.base.ref} first (once per version)…`);
    base = await atState(root, cfg.base.sha, async () => ({ cmd, installed, ...(await runSuite(root, cmd, 'base', timeoutMs)) }));
    if (base.hung || base.timedOut) {
      // nothing to compare against: do not spend the same time again with the mods
      out.lines.push(`? cannot compare: on the untouched ${cfg.base.ref} the app's tests were ${base.hung ? `stopped after ${secs(base.ms)}, having printed nothing for ${IDLE_MS / 1000}s (a hung test)` : `stopped at the time limit (${timeoutMs / 1000}s)`}. Your mods were not involved.`);
      out.lines.push(...tail(fs.readFileSync(base.log, 'utf8'), 6).split('\n').map((l) => `    ${l.slice(0, 200)}`));
      out.lines.push("  Nothing is known yet about the app's tests with your mods.");
      out.next = 'leave the hanging test out or make the suite end (modjolt config test "<command>"), then: modjolt test   (a longer limit: --timeout <seconds>)';
      out.code = 2;
      return;
    }
    writeJson(baseFile, base);
  }
  // Accepting is a decision about a result already seen: when the code and the
  // command are the same as in the last run, that result is used, not produced again.
  const lastFile = path.join(adir(root), 'logs', 'app-tests-last.json');
  const tree = treeSha(root);
  const last = readJson(lastFile, null);
  const reuse = a.accept && last && last.tree === tree && last.cmd === cmd && fs.existsSync(last.mine.log);
  let mine = reuse ? last.mine : await runSuite(root, cmd, 'mods', timeoutMs);
  if (reuse) out.lines.push('  (using the result of the run just made on this same code; nothing was run again)');
  // no test could start (with the mods, or already on the untouched version): nothing to compare, no mod to blame
  const read = (f) => (f && fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
  const notStarted = startedNothing(read(mine.log)) || (ranBase ? startedNothing(read(base.log)) : null);
  if (notStarted) {
    fs.rmSync(baseFile, { force: true });
    out.lines.push(`? no test ran: the app's tests could not start here ("${notStarted}"). Nothing is known about the app's own tests with your mods, and no mod is blamed.`);
    out.lines.push(`  full output: ${mine.log}`);
    if (/browser|Chrom/i.test(notStarted)) out.lines.push("  The browser for isolated tests allows only some launch switches (Playwright's are not all among them): suites that start a browser this way cannot run under modjolt test yet. See docs/PLATFORMS.md.");
    out.next = 'tell the user the app\'s own tests could not run here (no comparison, no mod blamed); a suite that needs no browser can be set with: modjolt config test "<command>"';
    out.code = 2;
    cfg.testedOn = `${cfg.base.sha}:${cfg.order.join(',')}`;
    cfg.testedResult = { on: cfg.testedOn, text: "no test ran: the app's tests could not start here" };
    saveCfg(root, cfg);
    return;
  }
  // Before blaming the mods: failures that are not on the untouched version must
  // show up twice. Test suites that race for ports or time fail differently each run.
  let flaky = [];
  const after = [];
  let firstCut = null;
  let firstMs = 0;
  // records written before keys were trimmed still match
  if (cfg.acceptedTests) cfg.acceptedTests = Object.fromEntries(Object.entries(cfg.acceptedTests).map(([k, v]) => [k.replace(/\s+/g, ' ').trim(), v]));
  if (reuse) flaky = last.flaky || [];
  else if (mine.fails.some((f) => !base.fails.includes(f) && !(cfg.acceptedTests || {})[f])) {
    out.lines.push('  new failures appeared; running once more to rule out flaky tests…');
    firstMs = mine.ms;
    if (mine.hung || mine.timedOut) firstCut = mine.hung ? `stopped after ${secs(mine.ms)} without output (a hung test)` : 'stopped at the time limit';
    const again = await runSuite(root, cmd, 'mods', timeoutMs);
    flaky = [...mine.fails.filter((f) => !again.fails.includes(f)), ...again.fails.filter((f) => !mine.fails.includes(f))].filter((f) => !base.fails.includes(f));
    mine = { ...again, fails: again.fails.filter((f) => mine.fails.includes(f) || base.fails.includes(f)) };
  }
  if (!reuse) writeJson(lastFile, { tree, cmd, mine, flaky });
  const caused = mine.fails.filter((f) => !base.fails.includes(f));
  // Failures the user's change causes on purpose (the app's test asserts the old
  // behaviour) can be put on the record with a reason; they stay visible.
  cfg.acceptedTests ||= {};
  const logText = fs.readFileSync(mine.log, 'utf8');
  const kinds = Object.fromEntries(caused.map((f) => [f, failureKind(logText, f)]));
  if (a.accept) {
    const reason = typeof a.reason === 'string' ? a.reason.trim() : '';
    if (!reason) throw new ApexError('Say why these failures are intended.', 'modjolt test --accept --reason "<why the app\'s tests are now out of date>"');
    // an exception is breakage, not an out-of-date expectation: it is fixed, never accepted
    const thrown = caused.filter((f) => !cfg.acceptedTests[f] && kinds[f] === 'error');
    if (thrown.length) {
      throw new ApexError(`Not accepted: ${thrown.length} of these failures are errors the code throws with your mods, not a test expecting the old behaviour:\n${thrown.slice(0, 10).map((f) => `    ${f}`).join('\n')}\n  full output: ${mine.log}`, 'find which mod causes the error and fix its code (or its checks miss it: add one that runs the failing path), then: modjolt test', 1);
    }
    for (const f of caused) cfg.acceptedTests[f] ||= reason;
    snapshot(root, cfg, `app tests accepted: ${reason}`);
  }
  // an error accepted earlier (before failures were told apart) is not honoured: it is breakage
  const revoked = caused.filter((f) => cfg.acceptedTests[f] && kinds[f] === 'error');
  const fresh = caused.filter((f) => !cfg.acceptedTests[f] || revoked.includes(f));
  const known = caused.filter((f) => cfg.acceptedTests[f] && !revoked.includes(f));
  if (revoked.length) out.lines.push(`  ! ${revoked.length} failure(s) accepted earlier are errors the code throws, not changed expectations; the acceptance no longer counts.`);
  const cut = (r) => (r.hung ? `stopped after ${secs(r.ms)}: it printed nothing for ${IDLE_MS / 1000}s (a hung test)` : r.timedOut ? `stopped at the time limit (${timeoutMs / 1000}s)` : null);
  const partial = [];
  if (cut(base)) partial.push(`on the untouched version the run was ${cut(base)}`);
  if (cut(mine)) partial.push(`with your mods the run was ${cut(mine)}`);
  if (firstCut) partial.push(`the first run with your mods was ${firstCut}`);
  for (const [who, r] of [['on the untouched version', base], ['with your mods', mine]]) {
    if (r.early) partial.push(`${who} the test runner stopped early or skipped tests: "${r.early}"`);
  }
  if (cut(base)) fs.rmSync(baseFile, { force: true });
  const line = (r) => `${cut(r) ? 'cut short' : r.code === 0 ? 'pass' : `fail (exit ${r.code})`}, ${r.fails.length} failing line(s), ${secs(r.ms)}`;
  out.lines.push(`  untouched ${cfg.base.ref}: ${line(base)}${ranBase ? '' : '   (remembered from the earlier run on this version)'}`);
  cfg.testedOn = `${cfg.base.sha}:${cfg.order.join(',')}`;
  saveCfg(root, cfg); // a note, not a step in the history
  out.lines.push(`  with your mods:   ${line(mine)}`);
  if (base.code !== 0 && !base.fails.length) {
    // failing with no recognisable test failure usually means the command itself is wrong
    out.lines.push('? cannot compare: the test command fails on the untouched version without any recognisable test failure:');
    out.lines.push(...tail(fs.readFileSync(base.log, 'utf8'), 8).split('\n').map((l) => `    ${l.slice(0, 200)}`));
    if (/EPERM|Operation not permitted|Read-only file system|EACCES/.test(fs.readFileSync(base.log, 'utf8'))) {
      out.lines.push('  The output shows a refused write. ModJolt runs tests isolated: nothing outside the app folder and the usual caches can be written. Point the test tool\'s temporary or cache folder inside the app folder (an environment variable in the command usually does it).');
    }
    out.next = 'correct the command: modjolt config test "<command>"   then: modjolt test';
    out.code = 2;
    fs.rmSync(baseFile, { force: true });
  } else if (fresh.length) {
    const label = { snapshot: 'snapshot differs', assertion: 'assertion', error: 'ERROR thrown', unknown: 'failure' };
    out.lines.push(`✗ ${fresh.length} failure(s) appear only with your mods:`, ...fresh.slice(0, 20).map((f) => `    [${label[kinds[f]]}] ${f}`));
    if (fresh.some((f) => kinds[f] === 'error')) out.lines.push('  An ERROR means the code throws with your mods: that is breakage to fix, and cannot be accepted as intended.');
    out.lines.push(`  full output: ${mine.log}`);
    out.next = 'find which mod causes these and fix its code. Only if the app\'s test asserts the old behaviour that the user asked to change: modjolt test --accept --reason "<why>"   and tell the user';
    out.code = 1;
  } else if (known.length) {
    out.lines.push(`${base.code === 0 ? '✓' : '~'} no unexpected failures${base.code === 0 ? '' : ' among the tests that ran'}. ${known.length} app test(s) fail because of your mods and were accepted as intended:`);
    if (base.code !== 0) after.push(`  This is a partial answer: ${base.fails.length} of the app's tests already fail on the untouched version here, so those could not be compared.`);
    for (const r of [...new Set(known.map((f) => cfg.acceptedTests[f]))]) out.lines.push(`    ${known.filter((f) => cfg.acceptedTests[f] === r).length} × "${r}"`);
    if (a.accept) out.next = 'tell the user which of the app\'s own tests no longer pass, and why';
  } else if (mine.code !== 0 && base.code === 0 && flaky.length) {
    out.lines.push(`~ no repeatable new failure. The app's tests failed with your mods in two runs, but each time on different tests (${flaky.slice(0, 4).join(' | ')}), which points at flaky tests (ports, timing), not at the mods. This is not a clean pass.`);
    out.next = 'run it again, or make the suite run one test at a time (modjolt config test "<command>") and: modjolt test';
  } else if (mine.code !== 0 && base.code === 0) {
    out.lines.push(`✗ the app's tests pass on the untouched version and fail with your mods (no single failing line could be picked out). See ${mine.log}`);
    out.code = 1;
  } else if (base.code !== 0) {
    out.lines.push(`~ no new failures among the tests that ran. This is a partial answer: the app's own tests already fail on the untouched version here (${base.fails.length} failing line(s), exit ${base.code}), so some of them may have stopped early or never started, with and without your mods.`);
    out.lines.push(`  What ran: ${base.log}. To compare more, make the suite run fully on the untouched version (a narrower command, or suites separated by ";" instead of "&&").`);
    out.next = 'tell the user: no new failures in the part of the app\'s tests that runs here, and that the rest could not be compared';
  } else if (ranNothing(mine.log)) {
    out.lines.push(`? the test command ended without error, but no test ran here ("${ranNothing(mine.log)}"). Nothing is known about the app's own tests with your mods.`);
    out.next = 'tell the user the app has no tests that run on this machine (or correct the command: modjolt config test "<command>")';
    out.code = 2;
  } else out.lines.push("✓ the app's own tests pass with your mods.");
  out.lines.push(...after);
  if (partial.length) {
    // whatever was concluded above covers only part of the suite: say so, and never as a tick
    out.lines = out.lines.map((l) => (l.startsWith('✓') ? l.replace('✓', '~') : l));
    out.lines.push('! This is a partial answer, not a clean result:');
    for (const p_ of partial) out.lines.push(`    ${p_}`);
    out.lines.push('  Make the suite run to the end on the untouched version (switch off fail-fast or bail, leave out the hanging test), then: modjolt test');
    if (out.code === 0) out.next = 'tell the user the comparison is partial and why; better: fix the test command (modjolt config test "<command>") and run modjolt test again';
  }
  if (firstMs) out.lines.push(`  (two runs with your mods: ${secs(firstMs)} and ${secs(mine.ms)})`);
  if (flaky.length && out.code === 0 && !out.next) out.lines.push(`  note: ${flaky.length} failure(s) appeared in one run and not in the next (flaky tests, not counted). If the suite races for ports, run it one file at a time.`);
  if (out.code === 0 && !out.next) out.next = 'tell the user the result';
  // what an export says about the app's own tests: the outcome of this run, for this version and these mods
  const verdict = out.lines.find((l) => /^[✓~✗?] /.test(l));
  if (verdict) { cfg.testedResult = { on: cfg.testedOn, text: verdict.slice(2).replace(/[.:]\s*$/, '').slice(0, 200) }; saveCfg(root, cfg); }
}
