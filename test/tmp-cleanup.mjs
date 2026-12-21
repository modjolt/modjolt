// Loaded into every test process (npm test passes --import): each temporary folder a test makes in the system temp
// folder is removed when that process ends, so a test run leaves nothing behind (it once left 59 MB a file, 6.9 GB in
// all). MODJOLT_KEEP_TEST_TMP=1 keeps them, to look at after a failure.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

if (process.env.MODJOLT_KEEP_TEST_TMP !== '1') {
  const made = [];
  const base = fs.realpathSync(os.tmpdir());
  const mkdtemp = fs.mkdtempSync;
  fs.mkdtempSync = function mkdtempSyncTracked(prefix, options) {
    const d = mkdtemp.call(fs, prefix, options);
    try { if (fs.realpathSync(d).startsWith(base + path.sep)) made.push(d); } catch { /* gone already */ }
    return d;
  };
  process.on('exit', () => {
    for (const d of made.reverse()) {
      try { fs.rmSync(d, { recursive: true, force: true }); } catch {
        // a test made part of it read-only: give the owner write access back, then remove
        spawnSync('chmod', ['-R', 'u+w', d]);
        try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* left: the system clears its temp folder */ }
      }
    }
  });
}
