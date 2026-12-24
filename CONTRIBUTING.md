# Contributing

Bug reports, corrections and new radios are welcome, through
[issues](https://github.com/sardylan/webcps/issues) and pull requests on GitHub.

- **Reporting a problem with a radio:** say the model, the browser, and what the radio showed. Do not
  attach your radio's memory to a public issue: it holds your callsign and may hold your position.
- **Changing the code:** [`DEVELOP.md`](DEVELOP.md) says how to run and check it. Code, comments and
  documents are in English.
- **Licence:** contributions are published under the project's licence, AGPL-3.0-or-later.

## Branches

Branches follow Gitflow, and changes arrive through pull requests:

| Branch | From | Pull request to |
|--------|------|-----------------|
| `feature/<name>` | `develop` | `develop` |
| `release/<version>` | `develop` | `main`, then back to `develop` |
| `hotfix/<version>` | `main` | `main`, then back to `develop` |

`main` holds the released code and `develop` the next release. Neither is pushed to directly, unless
the owner decides so.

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
