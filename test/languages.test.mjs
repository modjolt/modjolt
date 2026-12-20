// What `modjolt get` and `modjolt init` suggest for each language in src/languages.mjs. One test per language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { guessCommands, splitInstall } from '../src/project.mjs';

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

test('Swift: Package.swift builds and tests into .apex/swift; Xcode-only apps are ignored', () => {
  const pkg = guessCommands(app('swift-pkg', { 'Package.swift': '// swift-tools-version: 5.9\n' }));
  assert.equal(pkg.install, 'swift package resolve --scratch-path .apex/swift');
  assert.equal(pkg.build, 'swift build --scratch-path .apex/swift');
  assert.equal(pkg.test, 'swift test --scratch-path .apex/swift');
  assert.equal(splitInstall(app('swift-pkg', { 'Package.swift': '// swift-tools-version: 5.9\n' }), pkg.install), null);

  const xcode = guessCommands(app('swift-xcode', { 'App.xcodeproj/project.pbxproj': '' }));
  assert.equal(xcode.install, undefined);
  assert.equal(xcode.build, undefined);
  assert.equal(xcode.test, undefined);
});

test('Dart: pubspec.yaml gives pub get and dart test, with the package cache inside .apex', () => {
  const files = { 'pubspec.yaml': 'name: demo\nenvironment:\n  sdk: ^3.5.0\ndependencies:\n  path: ^1.9.0\n' };
  const dart = guessCommands(app('dart-pkg', files));
  assert.equal(dart.install, 'PUB_CACHE=.apex/pub-cache dart pub get');
  assert.equal(dart.test, 'dart test');
  assert.equal(splitInstall(app('dart-foreign', files), dart.install), null);
});

test('Flutter: flutter under dependencies switches the commands to flutter', () => {
  const flutter = guessCommands(app('flutter-app', {
    'pubspec.yaml': 'name: demo\ndependencies:\n  flutter:\n    sdk: flutter\n  cupertino_icons: ^1.0.8\n',
  }));
  assert.equal(flutter.install, 'PUB_CACHE=.apex/pub-cache flutter pub get');
  assert.equal(flutter.test, 'flutter test');
});

test('a plain Dart package that only mentions flutter_test stays on dart', () => {
  const pkg = guessCommands(app('dart-test-only', {
    'pubspec.yaml': 'name: demo\ndev_dependencies:\n  flutter_test:\n    sdk: flutter\n',
  }));
  assert.equal(pkg.test, 'dart test');
});

test('C/C++ (CMake): configure and build into $MODJOLT_BUILD, and ctest only when the project enables tests', () => {
  const plain = { 'CMakeLists.txt': 'cmake_minimum_required(VERSION 3.20)\nproject(demo CXX)\nadd_executable(demo main.cpp)\n' };
  const cmake = guessCommands(app('cmake-plain', plain));
  // Only builds and checks get $MODJOLT_BUILD, so configuring (which writes the build tree) is in the build.
  assert.equal(cmake.install, undefined, 'no install step: it has no $MODJOLT_BUILD to configure into');
  assert.equal(cmake.build, 'cmake -S . -B "$MODJOLT_BUILD/cmake" -DCMAKE_BUILD_TYPE=Release && cmake --build "$MODJOLT_BUILD/cmake"');
  assert.equal(cmake.test, undefined, 'no tests registered: ctest would exit 8, so nothing is suggested');
  assert.match(cmake.hints[0], /MODJOLT_BUILD\/cmake/);
  assert.equal(splitInstall(app('cmake-foreign', plain), cmake.build), null);

  for (const line of ['enable_testing()', 'include(CTest)', '  include ( CTest )']) {
    const root = app(`cmake-test-${line.trim().replace(/[^a-z]/gi, '')}`, {
      'CMakeLists.txt': `cmake_minimum_required(VERSION 3.20)\nproject(demo CXX)\n${line}\n`,
    });
    assert.equal(guessCommands(root).test, 'ctest --test-dir "$MODJOLT_BUILD/cmake" --output-on-failure', line);
  }

  // enable_testing inside a comment or a string is not the project asking for tests.
  const commented = app('cmake-comment', {
    'CMakeLists.txt': 'cmake_minimum_required(VERSION 3.20)\n# enable_testing() is done by the parent project\n',
  });
  assert.equal(guessCommands(commented).test, undefined);
});
