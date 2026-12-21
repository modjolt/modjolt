import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pythonScripts, guessCommands } from '../src/project.mjs';

test('a Python app: its own commands are read (pyproject, setup.cfg, setup.py), and the first one is how the copy starts', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-pyscripts-'));
  try {
    fs.writeFileSync(path.join(d, 'setup.cfg'), '[options.entry_points]\nconsole_scripts =\n    http = httpie.__main__:main\n    https = httpie.__main__:main\n\n[options.extras_require]\ndev =\n    pytest\n');
    fs.writeFileSync(path.join(d, 'setup.py'), 'from setuptools import setup\nsetup()\n');
    assert.deepEqual(pythonScripts(d), ['http', 'https']);
    assert.equal(guessCommands(d).run, path.join(d, '.apex', 'venv', 'bin', 'http'));
    fs.rmSync(path.join(d, 'setup.cfg'));
    fs.writeFileSync(path.join(d, 'pyproject.toml'), '[project]\nname = "x"\n\n[project.scripts]\nmytool = "x.cli:main"\n"other-tool" = "x.cli:other"\n\n[tool.ruff]\nline-length = 100\n');
    assert.deepEqual(pythonScripts(d), ['mytool', 'other-tool']);
    fs.writeFileSync(path.join(d, 'pyproject.toml'), '[project]\nname = "x"\n');
    fs.writeFileSync(path.join(d, 'setup.py'), "setup(entry_points={'console_scripts': ['tool = pkg.main:run']})\n");
    assert.deepEqual(pythonScripts(d), ['tool']);
    fs.rmSync(path.join(d, 'setup.py'));
    assert.deepEqual(pythonScripts(d), []);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
