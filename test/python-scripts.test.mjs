import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pythonScripts, guessCommands } from '../src/project.mjs';
import { venvPrograms } from '../src/use.mjs';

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

test('a Python app that ships its command in bin/ (AWS CLI): the installed one named like the app is how the copy starts', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-venvprogs-'));
  try {
    fs.mkdirSync(path.join(d, 'bin'));
    fs.mkdirSync(path.join(d, '.apex', 'venv', 'bin'), { recursive: true });
    for (const n of ['aws_completer', 'aws', 'aws.cmd', 'aws_zsh_completer.sh']) fs.writeFileSync(path.join(d, 'bin', n), '#!/usr/bin/env python\n');
    for (const n of ['python', 'pip', 'aws', 'aws_completer']) fs.writeFileSync(path.join(d, '.apex', 'venv', 'bin', n), '');
    assert.deepEqual(venvPrograms(d, { app: 'aws/aws-cli' }), [path.join(d, '.apex', 'venv', 'bin', 'aws')]);
    // not installed yet: nothing to start
    fs.rmSync(path.join(d, '.apex', 'venv', 'bin', 'aws'));
    assert.deepEqual(venvPrograms(d, { app: 'aws/aws-cli' }), []);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('a Node app with no lock file is installed with the package manager its package.json names (bun, pnpm), else npm', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-pm-'));
  try {
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'x', packageManager: 'bun@1.3.0' }));
    assert.equal(guessCommands(d).install, 'bun install');
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'x' }));
    assert.equal(guessCommands(d).install, 'npm install');
    fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'x', packageManager: 'bun@1.3.0' }));
    fs.writeFileSync(path.join(d, 'package-lock.json'), '{}');
    assert.match(guessCommands(d).install, /^npm ci/, 'a lock file decides first');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
