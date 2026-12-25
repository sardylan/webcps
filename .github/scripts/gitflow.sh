#!/usr/bin/env bash
# Checks a pull request against CONTRIBUTING.md. Input, from the environment: BASE and HEAD (branch
# names), BASE_SHA and HEAD_SHA (their commits). Reports every problem, then fails.
set -euo pipefail

failed=0
error() {
  echo "::error::$1"
  failed=1
}

number='(0|[1-9][0-9]*)'
prerelease='(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?'
semver="$number\.$number\.$number$prerelease"

# Branches
case "$BASE" in
  main) allowed="^(release|hotfix)/$semver$" expected='release/<version> or hotfix/<version>' ;;
  develop) allowed="^(feature/.+|(release|hotfix)/$semver)$" expected='feature/<name>, release/<version> or hotfix/<version>' ;;
  *) allowed='' expected='' ;; # a pull request onto another working branch
esac
if [[ -n "$allowed" && ! "$HEAD" =~ $allowed ]]; then
  error "A pull request to $BASE comes from $expected, not from '$HEAD'."
fi

# Commit messages; merge commits are left out
conventional='^(feat|fix|docs|refactor|test|perf|build|ci|chore)(\([a-z0-9-]+\))?!?: [^ ]'
while IFS=$'\t' read -r hash subject; do
  if [[ -n "$hash" && ! "$subject" =~ $conventional ]]; then
    error "Commit $hash does not follow Conventional Commits (type(scope): description): $subject"
  fi
done < <(git log --no-merges --format='%h%x09%s' "$BASE_SHA..$HEAD_SHA")

# Version: what goes to main is released with the version its branch names
if [[ "$BASE" == main && "$HEAD" =~ ^(release|hotfix)/(.+)$ ]]; then
  version="${BASH_REMATCH[2]}"
  current=$(git show "$HEAD_SHA:web/package.json" | sed -nE 's/^  "version": "([^"]+)",?$/\1/p')
  if [[ "$current" != "$version" ]]; then
    error "The branch is for version $version, but web/package.json has $current. Run: cd web && npm version --no-git-tag-version $version"
  fi
  if git rev-parse -q --verify "refs/tags/v$version" >/dev/null; then
    error "Version $version is already released (tag v$version). Choose a new one."
  fi
fi

if [[ "$failed" == 0 ]]; then
  echo "The pull request follows CONTRIBUTING.md."
fi
exit "$failed"
