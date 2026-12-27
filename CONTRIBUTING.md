# Contributing

Bug reports, corrections and new radios are welcome, through
[issues](https://github.com/sardylan/webcps/issues) and pull requests on GitHub.

- **Reporting a problem with a radio:** say the model, the browser, and what the radio showed. Do not
  attach your radio's memory to a public issue: it holds your callsign and may hold your position.
- **Changing the code:** [`DEVELOP.md`](DEVELOP.md) says how to run and check it. Code, comments and
  documents are in English.
- **Translating:** [`TRANSLATE.md`](TRANSLATE.md) says how to correct a text or add a language.
- **Licence:** contributions are published under the project's licence, AGPL-3.0-or-later.

## Changelog

A change that users will notice goes in [`CHANGELOG.md`](CHANGELOG.md), under *Unreleased*, in the same
pull request and in words a user understands.

## Branches

Branches follow Gitflow, and changes arrive through pull requests:

| Branch | From | Pull request to |
|--------|------|-----------------|
| `feature/<name>` | `develop` | `develop` |
| `release/<version>` | `develop` | `main`, then back to `develop` |
| `hotfix/<version>` | `main` | `main`, then back to `develop` |

Work on a radio has a branch of its own, `feature/radio-<brand>-<name>`: the rules are in
[`doc/guidelines/radio.md`](doc/guidelines/radio.md).

`main` holds the released code and `develop` the next release. Neither is pushed to directly, unless
the owner decides so.

The steps of a release (a hotfix is the same, from `main`):

1. Create `release/<version>` from `develop`, and raise the version in a commit of its own:
   `cd web && npm version --no-git-tag-version <version>`. In the same commit, give the *Unreleased*
   part of `CHANGELOG.md` the version and the date, as `## [<version>] - <YYYY-MM-DD>`, and leave an
   empty *Unreleased* above it. A test checks that the two versions match.
2. Open a pull request to `main` and merge it.
3. Tag the merge commit on `main` with `v<version>` and push the tag. This publishes the site on
   https://webcps.net, unless the version is a pre-release (`1.2.0-rc.1`).
4. Open a pull request from the same branch to `develop` and merge it, then delete the branch.

## Checks

GitHub runs these by itself, and a pull request to `main` or `develop` cannot be merged until both
pass:

- **Tests**, also on every commit to `main` and `develop`: lint, unit tests, type check and build.
- **Gitflow**: the branches above, the commit messages, and for `main` the version, which must be
  the one in the branch's name and not released yet.

## Commits

Messages follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/):
`type(scope): description`, in the imperative.

- **Types:** `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `build`, `ci`, `chore`.
- **Scope**, optional: `ft70d`, `ftm100d`, `ui`, `serial`.
- An incompatible change has `!` before the colon and a `BREAKING CHANGE:` footer.

## Versions

Versions follow [Semantic Versioning 2.0.0](https://semver.org), the same in `web/package.json` and
`web/package-lock.json`. A release is a tag `vMAJOR.MINOR.PATCH` on `main`; a published tag is never
moved.
