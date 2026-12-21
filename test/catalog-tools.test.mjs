import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingTools } from '../src/catalog.mjs';

const mod = (buildNote) => ({ environments: { buildNote } });

test('catalog: build tools a mod needs that this machine lacks are named, read from its build note', () => {
  const none = () => false;
  const all = () => true;
  assert.deepEqual(missingTools(mod('Builds with autotools (autoconf, automake, libtool) and a C compiler.'), (c) => c === 'cc').map((t) => t.name), ['libtool', 'autoconf', 'automake']);
  assert.deepEqual(missingTools(mod('Builds with autotools (autoconf, automake, libtool).'), (c) => c === 'glibtoolize' || c === 'autoconf' || c === 'automake'), [], 'glibtoolize counts as libtool');
  assert.deepEqual(missingTools(mod('Builds fd with Cargo (Rust toolchain needed).'), none).map((t) => t.name), ['Rust (cargo)']);
  assert.deepEqual(missingTools(mod('Needs Go 1.27 or newer.'), none).map((t) => t.name), ['Go']);
  assert.deepEqual(missingTools(mod('Node.js 24 and pnpm 12.25.1 (the install command puts pnpm inside .apex).'), none), [], 'a tool the install brings itself');
  assert.deepEqual(missingTools(mod('Node.js 22. Builds the app before its checks.'), none), [], 'no known tool named: no line');
  assert.deepEqual(missingTools(mod('Needs Go 1.27 or newer.'), all), []);
});
