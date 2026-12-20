// More languages: what `modjolt get` and `modjolt init` suggest for an app ModJolt does not know from package.json, Python, Go or Rust.
// One entry per language, read only when none of those matched. To add a language, copy the Ruby entry and its
// test in test/languages.test.mjs.
//
// This is for the user's own mods, which install with the app's own package manager. Someone else's mod needs
// more: an install in two isolated steps (PROFILES in project.mjs). Until a language has that, such an install
// is refused, and an entry here does not change it.

import fs from 'node:fs';
import path from 'node:path';

const has = (root, f) => fs.existsSync(path.join(root, f));
const read = (root, f) => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return ''; } };

/**
 * 'flutter' when pubspec.yaml lists flutter under dependencies, 'dart' otherwise (a plain package).
 * Indented lines belong to the section opened by the last top-level key; comments and blanks are skipped.
 */
const pubspecTool = (root) => {
  let inDependencies = false;
  for (const line of read(root, 'pubspec.yaml').split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (/^\S/.test(line)) inDependencies = /^dependencies:\s*$/.test(line.trim());
    else if (inDependencies && /^\s+flutter\s*:/.test(line)) return 'flutter';
  }
  return 'dart';
};

/**
 * name      what a person calls it
 * found     is the app written in it? Look for its manifest at the top of the app.
 * deps      dependency manifests and lockfiles (exact basenames, included in DEPENDENCY_FILE).
 * commands  { install, build, test, run, hints }: only what is certain. Leave out what you would have to guess.
 *           Packages go inside .apex, where they are never part of the app or of a mod.
 */
export const LANGUAGES = [
  {
    name: 'Ruby',
    found: (root) => has(root, 'Gemfile'),
    deps: ['Gemfile', 'Gemfile.lock'],
    commands: (root) => {
      const bundle = 'BUNDLE_PATH=.apex/bundle bundle';
      const c = { install: `${bundle} install`, hints: [`Ruby runs with the app's own gems: ${bundle} exec ruby <file>`] };
      if (has(root, '.rspec') || has(root, 'spec')) c.test = `${bundle} exec rspec`;
      else if (/Rake::TestTask|\btask\s*\(?\s*:?["']?test\b/.test(read(root, 'Rakefile'))) c.test = `${bundle} exec rake test`;
      return c;
    },
  },
  {
    name: 'Swift',
    found: (root) => has(root, 'Package.swift'),
    deps: ['Package.swift', 'Package.resolved'],
    commands: () => ({
      install: 'swift package resolve --scratch-path .apex/cache/swift',
      build: 'swift build --scratch-path .apex/cache/swift',
      test: 'swift test --scratch-path .apex/cache/swift',
    }),
  },
  {
    name: 'Gleam',
    found: (root) => has(root, 'gleam.toml'),
    deps: ['gleam.toml', 'manifest.toml'],
    commands: (root) => {
      // Gleam caches Hex tarballs in the user's cache folder (~/.cache/gleam on Linux).
      // XDG_CACHE_HOME moves that cache under .apex/cache/gleam, the one folder in .apex an
      // isolated step may write (like Swift's .apex/cache/swift); Gleam appends gleam/hex/…
      // below it. It must be absolute, so $PWD, not a path a subprocess could resolve elsewhere.
      // Gleam has no build-folder flag for deps download or test, so packages and compiled
      // output stay in the project's own build/ (build/packages, build/dev/…), never
      // $MODJOLT_BUILD, which only the build step receives.
      const env = 'XDG_CACHE_HOME="$PWD/.apex/cache/gleam"';
      // target is a top-level key (erlang unless it says javascript); runtime sits in [javascript].
      let section = '', target = 'erlang', runtime = 'node';
      for (const line of read(root, 'gleam.toml').split('\n')) {
        const table = line.match(/^\s*\[([^\]]+)\]/);
        if (table) section = table[1].trim();
        else if (!section && /^\s*target\s*=\s*["']javascript["']/.test(line)) target = 'javascript';
        else if (section === 'javascript') runtime = (line.match(/^\s*runtime\s*=\s*["'](node|deno|bun)["']/) || [])[1] || runtime;
      }
      const needs = target === 'javascript'
        ? `gleam.toml targets JavaScript, so gleam test needs ${runtime === 'node' ? 'Node.js' : runtime} installed`
        : 'gleam.toml targets Erlang (the default), so gleam test needs Erlang/OTP installed';
      return { install: `${env} gleam deps download`, test: `${env} gleam test`, hints: [needs] };
    },
  },
  {
    name: 'PHP',
    found: (root) => has(root, 'composer.json'),
    deps: ['composer.json', 'composer.lock'],
    commands: (root) => {
      const c = { install: 'COMPOSER_CACHE_DIR=.apex/composer-cache composer install' };
      let pkg = {};
      try { pkg = JSON.parse(read(root, 'composer.json')); } catch { /* broken json: keep only install */ }
      if (pkg.scripts && pkg.scripts.test !== undefined) c.test = 'composer test';
      else if (has(root, 'phpunit.xml') || has(root, 'phpunit.xml.dist')) c.test = 'vendor/bin/phpunit';
      return c;
    },
  },

  {
    name: 'Dart',
    found: (root) => has(root, 'pubspec.yaml'),
    deps: ['pubspec.yaml', 'pubspec.lock'],
    commands: (root) => {
      // PUB_CACHE keeps the downloaded packages in .apex, like the other languages' package folders.
      const tool = pubspecTool(root);
      return { install: `PUB_CACHE=.apex/cache/pub ${tool} pub get`, test: `${tool} test` };
    },
  },
];

// Built-in ecosystems (Node, Python, Go, Rust) plus every language entry's `deps` above.
const BUILTIN_DEPENDENCY_PATTERNS = [
  'package\\.json', 'package-lock\\.json', 'npm-shrinkwrap\\.json', 'pnpm-lock\\.yaml', 'yarn\\.lock', 'bun\\.lockb?',
  'requirements[\\w.-]*\\.txt', 'pyproject\\.toml', 'poetry\\.lock', 'pdm\\.lock', 'pylock(\\.[\\w-]+)?\\.toml', 'uv\\.lock', 'Pipfile(\\.lock)?',
  'go\\.mod', 'go\\.sum',
  'Cargo\\.toml', 'Cargo\\.lock',
];
const escapeRx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const DEPENDENCY_PATTERNS = [
  ...BUILTIN_DEPENDENCY_PATTERNS,
  ...LANGUAGES.flatMap((l) => (l.deps || []).map(escapeRx)),
];
/** Matches a repository-relative path whose basename declares or pins dependencies (all ecosystems). */
export const DEPENDENCY_FILE = new RegExp(`(^|/)(${DEPENDENCY_PATTERNS.join('|')})$`);
/** Matches a dependency filename, case-insensitive (for sandbox write-refusal explanations). */
export const DEPENDENCY_FILE_NAME = new RegExp(`^(${DEPENDENCY_PATTERNS.join('|')})$`, 'i');

/** The suggested commands of the first language that matches, or {} when none does. */
export function languageCommands(root) {
  const l = LANGUAGES.find((x) => x.found(root));
  return l ? l.commands(root) : {};
}
