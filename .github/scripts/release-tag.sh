#!/usr/bin/env bash
# Checks that REF, from the environment, is a tag vX.Y.Z on main with the version of the code.
set -euo pipefail

fail() {
  echo "::error::$1"
  exit 1
}

number='(0|[1-9][0-9]*)'
prerelease='(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?'
if [[ ! "$REF" =~ ^refs/tags/v($number\.$number\.$number$prerelease)$ ]]; then
  fail "'$REF' is not a release tag vX.Y.Z."
fi
version="${BASH_REMATCH[1]}"

current=$(sed -nE 's/^  "version": "([^"]+)",?$/\1/p' web/package.json)
if [[ "$current" != "$version" ]]; then
  fail "The tag is for version $version, but web/package.json has $current."
fi
if ! git merge-base --is-ancestor HEAD origin/main; then
  fail "The tagged commit is not on main."
fi
echo "Version $version."
