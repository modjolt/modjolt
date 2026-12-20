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


test('.NET: one project or solution at the top gives restore, build and test', () => {
  const csproj = guessCommands(app('dotnet-csproj', { 'App.csproj': '<Project Sdk="Microsoft.NET.Sdk" />\n' }));
  assert.equal(csproj.install, 'dotnet restore');
  assert.equal(csproj.build, 'dotnet build --no-restore');
  assert.equal(csproj.test, 'dotnet test --no-restore');
  assert.match(csproj.hints[0], /bin\/ and obj\//);

  const sln = guessCommands(app('dotnet-sln', { 'App.sln': 'Microsoft Visual Studio Solution File\n' }));
  assert.equal(sln.test, 'dotnet test --no-restore');

  const slnx = guessCommands(app('dotnet-slnx', { 'App.slnx': '<Solution />\n' }));
  assert.equal(slnx.build, 'dotnet build --no-restore');

  // Two projects at the top: nothing is suggested rather than guessing which one is the app.
  const two = guessCommands(app('dotnet-two', { 'App.csproj': '<Project />\n', 'Lib.csproj': '<Project />\n' }));
  assert.equal(two.install, undefined);
  assert.equal(two.build, undefined);
  assert.equal(two.test, undefined);
});
