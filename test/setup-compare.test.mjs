import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameSetup } from '../src/share.mjs';

test('import: set-up commands that differ only in where Python is are the same set-up', () => {
  const theirs = 'uv venv -q --clear -p /usr/bin/python3 .apex/venv && uv pip install -q -p .apex/venv/bin/python -e .';
  const yours = "uv venv -q --clear -p '/Library/Frameworks/Python.framework/Versions/3.10/bin/python3' .apex/venv && uv pip install -q -p .apex/venv/bin/python -e .";
  assert.ok(sameSetup(theirs, yours));
  assert.ok(!sameSetup(theirs, theirs.replace('-e .', '-e .[dev]')), 'any other difference is still shown');
  assert.ok(!sameSetup(theirs, 'npm ci'));
  assert.ok(!sameSetup(theirs, undefined));
});
