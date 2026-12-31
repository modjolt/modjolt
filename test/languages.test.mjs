// What `modjolt get` and `modjolt init` suggest for each language in src/languages.mjs. One test per language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEPENDENCY_FILE as LANG_DEP_FILE, DEPENDENCY_FILE_NAME, LANGUAGES } from '../src/languages.mjs';
import { DEPENDENCY_FILE, guessCommands, splitInstall } from '../src/project.mjs';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'modjolt-languages-'));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

/** A folder with these files: { 'name': 'content' }. */
function app(name, files) {
  const root = path.join(TMP, name);
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), text);
  }
  return root;
}

test('Ruby: gems go into .apex, and the tests the app has are suggested', () => {
  const gemfile = 'source "https://rubygems.org"\n';
  const rake = guessCommands(app('ruby-rake', { Gemfile: gemfile, Rakefile: 'require "rake/testtask"\nRake::TestTask.new\n' }));
  assert.equal(rake.install, 'BUNDLE_PATH=.apex/bundle bundle install');
  assert.equal(rake.test, 'BUNDLE_PATH=.apex/bundle bundle exec rake test');
  assert.equal(guessCommands(app('ruby-rspec', { Gemfile: gemfile, 'spec/a_spec.rb': '' })).test, 'BUNDLE_PATH=.apex/bundle bundle exec rspec');
  assert.equal(guessCommands(app('ruby-plain', { Gemfile: gemfile })).test, undefined, 'no tests found: nothing is suggested');
});

test('a language here never replaces what package.json, Python, Go or Rust already gives', () => {
  const root = app('rails', { Gemfile: '', 'package.json': '{"scripts":{"test":"x"}}', 'package-lock.json': '{}' });
  assert.match(guessCommands(root).install, /^npm ci/);
});

test('a suggested install in a new language is not an isolated one: someone else\'s mod is still refused', () => {
  const root = app('ruby-foreign', { Gemfile: '' });
  assert.equal(splitInstall(root, guessCommands(root).install), null);
});

test('Swift: Package.swift builds and tests into .apex/cache/swift; Xcode-only apps are ignored', () => {
  const pkg = guessCommands(app('swift-pkg', { 'Package.swift': '// swift-tools-version: 5.9\n' }));
  assert.equal(pkg.install, 'swift package resolve --scratch-path .apex/cache/swift');
  assert.equal(pkg.build, 'swift build --scratch-path .apex/cache/swift');
  assert.equal(pkg.test, 'swift test --scratch-path .apex/cache/swift');
  assert.equal(splitInstall(app('swift-pkg', { 'Package.swift': '// swift-tools-version: 5.9\n' }), pkg.install), null);

  const xcode = guessCommands(app('swift-xcode', { 'App.xcodeproj/project.pbxproj': '' }));
  assert.equal(xcode.install, undefined);
  assert.equal(xcode.build, undefined);
  assert.equal(xcode.test, undefined);
});

test('Dart: pubspec.yaml gives pub get and dart test, with the package cache inside .apex', () => {
  const files = { 'pubspec.yaml': 'name: demo\nenvironment:\n  sdk: ^3.5.0\ndependencies:\n  path: ^1.9.0\n' };
  const dart = guessCommands(app('dart-pkg', files));
  assert.equal(dart.install, 'PUB_CACHE=.apex/cache/pub dart pub get');
  assert.equal(dart.test, 'dart test');
  assert.equal(splitInstall(app('dart-foreign', files), dart.install), null);
});

test('Flutter: flutter under dependencies switches the commands to flutter', () => {
  const flutter = guessCommands(app('flutter-app', {
    'pubspec.yaml': 'name: demo\ndependencies:\n  flutter:\n    sdk: flutter\n  cupertino_icons: ^1.0.8\n',
  }));
  assert.equal(flutter.install, 'PUB_CACHE=.apex/cache/pub flutter pub get');
  assert.equal(flutter.test, 'flutter test');
});

test('a plain Dart package that only mentions flutter_test stays on dart', () => {
  const pkg = guessCommands(app('dart-test-only', {
    'pubspec.yaml': 'name: demo\ndev_dependencies:\n  flutter_test:\n    sdk: flutter\n',
  }));
  assert.equal(pkg.test, 'dart test');
});


test('Gleam: gleam.toml gives deps download and gleam test, with the Hex cache inside .apex/cache/gleam', () => {
  const erlang = guessCommands(app('gleam-erlang', { 'gleam.toml': 'name = "demo"\nversion = "1.0.0"\n' }));
  assert.equal(erlang.install, 'XDG_CACHE_HOME="$PWD/.apex/cache/gleam" gleam deps download');
  assert.equal(erlang.test, 'XDG_CACHE_HOME="$PWD/.apex/cache/gleam" gleam test');
  assert.match(erlang.hints[0], /Erlang/);
  assert.equal(splitInstall(app('gleam-foreign', { 'gleam.toml': 'name = "demo"\n' }), erlang.install), null);

  const js = guessCommands(app('gleam-js', { 'gleam.toml': 'name = "demo"\ntarget = "javascript"\n\n[javascript]\nruntime = "deno"\n' }));
  assert.equal(js.test, 'XDG_CACHE_HOME="$PWD/.apex/cache/gleam" gleam test');
  assert.match(js.hints[0], /deno/);
});

test('PHP: composer.json gives composer install with a local cache, and the test the app declares', () => {
  const script = guessCommands(app('php-script', { 'composer.json': '{"scripts":{"test":"phpunit"}}' }));
  assert.equal(script.install, 'COMPOSER_CACHE_DIR=.apex/composer-cache composer install');
  assert.equal(script.test, 'composer test');
  const array = guessCommands(app('php-array', { 'composer.json': '{"scripts":{"test":["@phpcs","phpunit"]}}' }));
  assert.equal(array.test, 'composer test', 'a test script array is also a declared test');
  const phpunit = guessCommands(app('php-phpunit', { 'composer.json': '{}', 'phpunit.xml.dist': '' }));
  assert.equal(phpunit.test, 'vendor/bin/phpunit');
  const plain = guessCommands(app('php-plain', { 'composer.json': '{}' }));
  assert.equal(plain.test, undefined, 'no tests found: nothing is suggested');
});

test('one shared dependency file list covers built-in ecosystems and every language entry (including Dart and Swift)', () => {
  assert.equal(DEPENDENCY_FILE, LANG_DEP_FILE);
  for (const f of [
    'pubspec.yaml', 'pubspec.lock', 'packages/app/pubspec.lock',
    'Package.swift', 'Package.resolved', 'ios/Package.resolved',
    'Gemfile', 'Gemfile.lock', 'composer.json', 'composer.lock',
    'gleam.toml', 'manifest.toml',
    'pdm.lock', 'pylock.toml', 'pylock.dev.toml', 'poetry.lock', 'uv.lock', 'pyproject.toml', 'requirements-dev.txt', 'Pipfile.lock',
    'package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb',
    'go.mod', 'go.sum', 'Cargo.toml', 'Cargo.lock',
  ]) {
    assert.equal(DEPENDENCY_FILE.test(f), true, `${f} should match DEPENDENCY_FILE`);
    const base = path.posix.basename(f);
    assert.equal(DEPENDENCY_FILE_NAME.test(base.toLowerCase()), true, `${base} should match DEPENDENCY_FILE_NAME case-insensitively`);
  }
  for (const lang of LANGUAGES) {
    assert.ok(Array.isArray(lang.deps) && lang.deps.length > 0, `${lang.name} should declare deps`);
    for (const dep of lang.deps) assert.equal(DEPENDENCY_FILE.test(dep), true, `${lang.name} dep ${dep}`);
  }
  for (const f of ['README.md', 'src/index.js', 'my-pubspec.lock', 'not-Package.resolved', 'pubspec.lock.bak']) {
    assert.equal(DEPENDENCY_FILE.test(f), false, `${f} should not match DEPENDENCY_FILE`);
    assert.equal(DEPENDENCY_FILE_NAME.test(path.posix.basename(f)), false, `${f} should not match DEPENDENCY_FILE_NAME`);
  }
});
