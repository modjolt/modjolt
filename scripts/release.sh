#!/bin/sh
# Builds the release archive and its checksum, locally. Publishing is a separate,
# human decision: this script never uploads anything.
#   sh scripts/release.sh [output folder]   (default: ./dist)
set -eu
cd "$(dirname "$0")/.."
VERSION=$(node -p 'require("./package.json").version')
OUT="${1:-dist}"
NAME="modjolt-$VERSION"
[ -z "$(git status --porcelain)" ] || { echo "✗ uncommitted changes: commit first, so the archive is exactly a commit" >&2; exit 1; }
sh scripts/gen-plugin.sh --check >&2 || exit 1
node scripts/check-release-docs.mjs >&2 || exit 1
COMMIT=$(git rev-parse HEAD)
STAGE=$(mktemp -d)
mkdir "$STAGE/$NAME"
EXTRA=""
for f in LICENSE NOTICE SECURITY.md CHANGELOG.md CONTRIBUTING.md; do
  if git cat-file -e "$COMMIT:$f" 2>/dev/null; then EXTRA="$EXTRA $f"; fi
done
# shellcheck disable=SC2086
git archive "$COMMIT" .claude-plugin skills commands hooks bin src skill examples spec docs catalog.json package.json README.md install.sh $EXTRA | tar -x -C "$STAGE/$NAME"
printf '%s\n' "$COMMIT" > "$STAGE/$NAME/COMMIT"
mkdir -p "$OUT"
# the same commit gives the same bytes: fixed owner, order and times
(
  cd "$STAGE"
  find "$NAME" -exec touch -h -t 202601010000 {} +
  LC_ALL=C find "$NAME" -type f | LC_ALL=C sort > files.txt
  tar --uid 0 --gid 0 --uname root --gname root -cf "$NAME.tar" -T files.txt
  gzip -n -9 -c "$NAME.tar" > "$OUT/$NAME.tar.gz"
)
( cd "$OUT" && shasum -a 256 "$NAME.tar.gz" > "$NAME.tar.gz.sha256" && cat "$NAME.tar.gz.sha256" )
rm -rf "$STAGE"
echo "✓ $OUT/$NAME.tar.gz (from commit $COMMIT); nothing was published"
