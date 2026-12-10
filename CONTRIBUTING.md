# Contributing to Arbor

Arbor is young: bugs are expected and many improvements are still to come. Reports, ideas and code are all welcome.

## Reporting bugs and asking for features

Open an issue and pick the **Bug** or **Feature** template. For a bug, the version (shown in **About Arbor** and in the status bar), the operating system and the steps to reproduce make the difference between a quick fix and a long guess. Never paste tokens or passwords: Arbor never shows them, but Git output sometimes includes remote URLs.

## Changing the code

1. Read the [README](README.md) for the requirements, the build and the architecture.
2. Create a branch from `develop` named after the change, for example `fix/tab-close-on-windows` or `feat/update-indicator`.
3. Keep each pull request to one change, and add or update tests with it.
4. Before pushing, run the checks the CI workflow runs:

   ```bash
   dotnet build backend/Arbor.slnx
   dotnet format backend/Arbor.slnx --verify-no-changes
   dotnet test backend
   npm --prefix frontend run typecheck
   npm --prefix frontend test
   e2e/run-all.sh --build
   ```

   The end-to-end suites open real Electron windows, and in CI they do not block a merge yet: run them before opening the pull request, and add or update a suite when a change is visible in the app.

5. Open a pull request into `develop`. A maintainer reviews it, and the checks must be green. Every merge into `develop` publishes a develop build (see [Releases in the README](README.md#releases)), so testers get the change within minutes.

## Conventions

- Everything in the repository is in English: code, comments, commit messages, logs and documentation.
- Commit messages say what changed and why, in the imperative: "Close tabs with the middle mouse button".
- Markdown files keep one line per paragraph, so diffs show only what changed.
- User-visible changes get a line in the `Unreleased` section of the [changelog](CHANGELOG.md).
- The backend follows the layers described in the README (Domain, Application, Infrastructure, Host). The architecture tests fail when a layer depends on one it should not.

## Releases

Maintainers release by merging `develop` into `main`, raising the version in `frontend/package.json`, `frontend/package-lock.json` and `backend/Directory.Build.props`, dating the changelog section and pushing a `vX.Y.Z` tag on `main`. The release workflow builds the packages and publishes them to GitHub Releases, and installed copies update themselves.
