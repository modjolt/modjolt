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
 * commands  { install, build, test, run, hints }: only what is certain. Leave out what you would have to guess.
 *           Packages go inside .apex, where they are never part of the app or of a mod.
 */
export const LANGUAGES = [
  {
    name: 'Ruby',
    found: (root) => has(root, 'Gemfile'),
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
    commands: () => ({
      install: 'swift package resolve --scratch-path .apex/swift',
      build: 'swift build --scratch-path .apex/swift',
      test: 'swift test --scratch-path .apex/swift',
    }),
  },
  {
    name: 'Dart',
    found: (root) => has(root, 'pubspec.yaml'),
    commands: (root) => {
      // PUB_CACHE keeps the downloaded packages in .apex, like the other languages' package folders.
      const tool = pubspecTool(root);
      return { install: `PUB_CACHE=.apex/pub-cache ${tool} pub get`, test: `${tool} test` };
    },
  },
  {
    name: 'Java/Kotlin',
    found: (root) => has(root, 'pom.xml') || has(root, 'build.gradle') || has(root, 'build.gradle.kts'),
    commands: (root) => {
      if (has(root, 'pom.xml')) {
        // The app's own wrapper first: it pins the Maven version the app was built with.
        const mvn = has(root, 'mvnw') ? './mvnw' : 'mvn';
        // The local repository goes inside .apex, like the other languages' package folders.
        const cache = '-Dmaven.repo.local=.apex/m2';
        return {
          build: `${mvn} -q ${cache} -DskipTests package`,
          test: `${mvn} -q ${cache} test`,
        };
      }
      const gradle = has(root, 'gradlew') ? './gradlew' : 'gradle';
      return {
        build: `GRADLE_USER_HOME=.apex/gradle ${gradle} build -x test`,
        test: `GRADLE_USER_HOME=.apex/gradle ${gradle} test`,
      };
    },
  },
];

/** The suggested commands of the first language that matches, or {} when none does. */
export function languageCommands(root) {
  const l = LANGUAGES.find((x) => x.found(root));
  return l ? l.commands(root) : {};
}
