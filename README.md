# Arbor

**A Git client for platforms made of many repositories.** Arbor organises hundreds of repositories into workspaces and groups, shows the state of all of them at a glance and runs Git actions on as many as you select, safely.

[![Latest release](https://img.shields.io/github/v/release/OneMarcLabs/arbor)](https://github.com/OneMarcLabs/arbor/releases/latest) [![CI](https://github.com/OneMarcLabs/arbor/actions/workflows/ci.yml/badge.svg)](https://github.com/OneMarcLabs/arbor/actions/workflows/ci.yml) [![Licence](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE) [![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-support-yellow?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/fmarcelino)

![A workspace with its groups: branch, sync state and pending changes of every repository](docs/screenshots/workspaces.png)

## Why Arbor

Most Git clients are built around one repository at a time, and they are good at it. My daily work is different: a platform split into several hundred repositories, where one component is a handful of repositories (one per layer) and a single change often touches several of them. The questions I ask every morning are not about one repository:

- Which repositories are behind, and which have work I have not pushed?
- What branch is each repository of this component on?
- Can I pull all of them now without breaking the ones I am working on?

Answering that with a one-repository client means opening tabs one by one; answering it with shell loops means losing the overview. Arbor is the tool I wanted in between: the overview of a whole platform, the safety of a graphical client and, when one repository needs attention, a full client for it one click away.

## What makes it different

- **Workspaces and groups.** A workspace is a set of repositories, organised in groups that mirror how the platform is built: one group per service, one for documentation, one for tools. Each row shows the branch, how far it is ahead or behind, and the pending changes; filters cut the list to what is behind, ahead, changed or failing.
- **Batch actions that are safe by default.** Fetch, pull, push, switch branch, create a branch, stash and pop on every repository you select. Every batch shows a preview first and checks each repository again just before running: pull is fast-forward only, nothing is force pushed, and repositories with uncommitted work are skipped where the action would be risky.
- **Workspace rules.** A small rules file describes how the folders of a checkout map to workspaces and groups. Apply it and hundreds of repositories are organised in one step; apply it again when repositories are added. The file is plain JSON, so a team can version it and share one layout. See [Workspace rules](#workspace-rules).
- **A full client for each repository.** Commit graph, staging by file or by hunk, branches, tags, stashes, worktrees, merge conflicts, the reflog and an integrated terminal, with **Open in VS Code** and **Open in the browser** next to them.
- **From commit to merge request.** After a commit, Arbor offers to push and to open the merge request on the server's own page, using the link GitLab or GitHub returns. See [Merge requests](#merge-requests).
- **Built on the Git you already have.** Arbor runs the Git CLI, so hooks, configuration, credentials and SSH agents behave exactly as in a terminal, and tokens are stored by Git Credential Manager, never by Arbor.

| Batch preview | One repository |
|---|---|
| ![The preview of a batch pull: which repositories will run and which are skipped, with the reason](docs/screenshots/batch.png) | ![The commit graph, branches, tags and pending changes of one repository](docs/screenshots/repository.png) |

## Status

Arbor is young: it is what I use every day on Linux, and it is still below 1.0. Bugs are expected and the plans are in the [roadmap](ROADMAP.md). Changes between versions are in the [changelog](CHANGELOG.md), and bug reports, ideas and code are welcome: see [contributing](CONTRIBUTING.md).

| Platform | Status |
|---|---|
| Linux | Built and tested (RHEL 9, x64) |
| Windows | Installer built by every release, not tested on a Windows machine yet |
| macOS | Not packaged yet; expected to work from source, not tested |

## Install

Release packages bundle the .NET backend, so the only requirement on the target machine is Git (and VS Code on `PATH` for the VS Code button).

| Package | Platform | Updates |
|---|---|---|
| `Arbor-<version>-linux-x86_64.AppImage` | Any x64 Linux. Needs FUSE 2 (`fuse-libs` on RHEL, `libfuse2` on Ubuntu) | Updates itself |
| `Arbor-<version>-linux-x86_64.rpm` | RHEL, Fedora | By hand: install the new package |
| `Arbor-<version>-linux-amd64.deb` | Debian, Ubuntu | By hand: install the new package |
| `Arbor-<version>-win-x64.exe` | Windows 10 and 11, x64. Installs per user, no administrator rights needed | Updates itself |

There is no `dnf` or `apt` repository for Arbor yet, so the package manager installs the `.rpm` and `.deb` files but does not find new versions by itself; package repositories are on the [roadmap](ROADMAP.md). The installers are not code signed, so Windows SmartScreen asks for confirmation the first time.

Copies that update themselves check the release feed once at startup, download a newer version in the background and install it when Arbor closes. Set `ARBOR_DISABLE_UPDATES=1` to turn this off. Two settings control where updates come from:

- **Update channel**: **Stable** follows the releases, and **Develop** follows the build of every change merged into `develop`, which comes first and may be unstable. A copy starts on the channel it was installed from. Arbor never installs an older version, so a develop build that moves back to Stable stays as it is until the next release.
- **Update feed**: an address that replaces the feed the build was published with, for example a mirror. It is used for either channel, and leaving it empty goes back to the built-in feed.

Both apply as soon as they are saved.

### Running an installed copy

| Package | From the desktop | From a terminal |
|---|---|---|
| AppImage | **Arbor** in the applications menu after the first start (see below) | `~/Applications/Arbor.AppImage` (wherever you saved it) |
| `.rpm` or `.deb` | **Arbor** in the applications menu | `arbor` (a link in `/usr/bin` to `/opt/Arbor/arbor`) |
| Windows installer | **Arbor** in the Start menu or on the desktop | `& "$env:LOCALAPPDATA\Programs\Arbor\Arbor.exe"` in PowerShell, unless another folder was chosen during installation |

Add `--repo=<path>` to open a repository directly, for example `arbor --repo=/work/platform/Billing` or `Arbor.exe --repo=C:\work\platform\Billing`.

Started from a terminal, Arbor keeps it busy until it closes. To start it in the background on Linux:

```bash
~/Applications/Arbor.AppImage &>/dev/null & disown
```

On its first start, the AppImage adds itself to the applications menu: it writes `~/.local/share/applications/arbor.desktop` (under `$XDG_DATA_HOME` when set) and the icon next to it. When the file is moved, the next start fixes the entry. Arbor only changes entries it wrote itself, marked with `X-Arbor-Managed=true`: remove that line to keep a customised entry as it is, or set `ARBOR_NO_DESKTOP_ENTRY=1` to turn this off.

An installed copy uses the same data folder as a copy run from source (see [Data and credentials](#data-and-credentials)), so existing workspaces and accounts carry over. Git must be on `PATH`, and `code` too for the VS Code button.

### Installing a release

Releases are published on [GitHub Releases](https://github.com/OneMarcLabs/arbor/releases). The update feeds `latest-linux.yml` and `latest.yml` of the latest release always name the newest packages, so the commands below install the latest version.

Before installing, make sure Git is installed and, on Linux, Git Credential Manager (see [Git Credential Manager](#git-credential-manager)).

**Linux, AppImage (recommended, updates itself):**

```bash
base=https://github.com/OneMarcLabs/arbor/releases/latest/download
file=$(curl -fsSL "$base/latest-linux.yml" | sed -n 's/^path: //p')
mkdir -p ~/Applications && curl -fL -o ~/Applications/Arbor.AppImage "$base/$file"
chmod +x ~/Applications/Arbor.AppImage
~/Applications/Arbor.AppImage
```

On RHEL 9 the AppImage needs `sudo dnf install fuse-libs`; on Ubuntu, `sudo apt install libfuse2`. Keep the file in the same place: updates replace it in place.

**Linux, RHEL or Fedora package:**

```bash
base=https://github.com/OneMarcLabs/arbor/releases/latest/download
version=$(curl -fsSL "$base/latest-linux.yml" | sed -n 's/^version: //p')
sudo dnf install "$base/Arbor-$version-linux-x86_64.rpm"
```

**Linux, Debian or Ubuntu package:**

```bash
base=https://github.com/OneMarcLabs/arbor/releases/latest/download
version=$(curl -fsSL "$base/latest-linux.yml" | sed -n 's/^version: //p')
curl -fLO "$base/Arbor-$version-linux-amd64.deb" && sudo apt install "./Arbor-$version-linux-amd64.deb"
```

The `.rpm` and `.deb` packages do not update themselves: run the same commands again for a new version.

**Windows (PowerShell, no administrator rights needed):**

```powershell
$base = 'https://github.com/OneMarcLabs/arbor/releases/latest/download'
Invoke-WebRequest "$base/latest.yml" -OutFile "$env:TEMP\arbor-latest.yml"
$file = ([regex]::Match((Get-Content "$env:TEMP\arbor-latest.yml" -Raw), '(?m)^path: (.+)$')).Groups[1].Value.Trim()
Invoke-WebRequest "$base/$file" -OutFile "$env:TEMP\$file"
Start-Process "$env:TEMP\$file"
```

SmartScreen warns that the installer is not signed: choose **More info** and **Run anyway**. Install Git for Windows first (`winget install Git.Git`), which includes Git Credential Manager.

**First steps:**

1. To work with a GitLab server over HTTPS, open **Accounts** and add it with a Personal Access Token with the `read_api` and `write_repository` scopes.
2. Open a repository, or build your workspaces from a rules file: **Workspaces**, **Apply rules...**, and pick the file. See [Workspace rules](#workspace-rules).

The rest of this document is about running Arbor from source.

## Requirements

| Tool | Version | Notes |
|---|---|---|
| .NET SDK | 10.0.114 or newer 10.0.x | Pinned in `backend/global.json` |
| Node.js and npm | 20.19 or newer 20.x, or 22.12 or newer | Required by Vite and electron-vite. Tested with Node.js 25 |
| Git | 2.23 or newer | Must be on `PATH`. Arbor uses `git switch` and `git restore`. Tested with Git 2.52 |
| Python | 3.9 or newer | Needed by node-gyp to compile `node-pty`. Tested with Python 3.9 |
| C++ toolchain | | Needed to compile `node-pty`, used by the integrated terminal |
| Git Credential Manager | Optional | Needed for the Accounts page and for HTTPS remotes without another credential helper |
| VS Code | Optional | The `code` command must be on `PATH` |

### Linux

Fedora, RHEL and compatible distributions:

```bash
sudo dnf install dotnet-sdk-10.0 nodejs npm git python3 gcc-c++ make
```

Debian, Ubuntu and compatible distributions:

```bash
sudo apt install git python3 build-essential
```

On Debian and Ubuntu, install the .NET 10 SDK by following the [Microsoft instructions](https://learn.microsoft.com/dotnet/core/install/linux) and install a current Node.js, for example with [nvm](https://github.com/nvm-sh/nvm). Distribution packages can be older than the versions above.

### macOS

```bash
xcode-select --install
brew install --cask dotnet-sdk
brew install node git python
```

### Windows

Run in PowerShell:

```powershell
winget install Microsoft.DotNet.SDK.10
winget install OpenJS.NodeJS.LTS
winget install Git.Git
winget install Python.Python.3.12
winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --add Microsoft.VisualStudio.Component.VC.Runtimes.x86.x64.Spectre --includeRecommended"
```

Open a new terminal afterwards so that `PATH` is updated.

### Git Credential Manager

Git for Windows already includes it. On macOS:

```bash
brew install --cask git-credential-manager
```

On Linux:

```bash
dotnet tool install -g git-credential-manager
git-credential-manager configure
git config --global credential.credentialStore secretservice
```

The `secretservice` store needs a desktop keyring such as GNOME Keyring or KWallet.

## Build

The commands are the same on every platform and run from the repository root.

```bash
cd frontend
npm install
npm run rebuild:native
npm run build:all
```

| Command | What it does |
|---|---|
| `npm install` | Installs the frontend dependencies |
| `npm run rebuild:native` | Compiles `node-pty` for Electron. Run it again after changing the Electron version or reinstalling dependencies |
| `npm run build:all` | Publishes the .NET backend to `frontend/resources/backend` and builds the Electron app to `frontend/out` |

After changing only the frontend, `npm run build` is enough. After changing only the backend, use `npm run build:backend`.

### Packages

```bash
cd frontend
ARBOR_UPDATE_URL=https://example.com/arbor/ npm run package:linux
ARBOR_UPDATE_URL=https://example.com/arbor/ npm run package:win
```

Both publish a self-contained backend to `frontend/build/backend/<os>-<arch>` and write the packages to `frontend/dist`. `ARBOR_UPDATE_URL` is the folder the packages and the update feeds (`latest.yml`, `latest-linux.yml`) are served from: installed copies check it for updates. The Linux packages need `rpmbuild` for the `.rpm`. The Windows installer can be built on Linux with Wine, for example in the `electronuserland/builder:wine` image:

```bash
podman run --rm -v "$PWD:/project:Z" -w /project -e ARBOR_UPDATE_URL docker.io/electronuserland/builder:wine npx electron-builder --win --publish never
```

### Releases

Work goes from feature branches into `develop`, and from `develop` into `main`, through pull requests. The GitHub Actions workflows in `.github/workflows` treat each kind of ref differently:

| Ref | Build and tests | Packages | Published |
|---|---|---|---|
| Pull request | Yes | No | No |
| `develop` | Yes | Yes | On the `develop` update channel, as `X.Y.(Z+1)-develop.<run>` |
| Tag `vX.Y.Z` on a commit of `main` | Yes | Yes | On the stable channel, as `X.Y.Z` |

`X.Y.Z` is the version in `frontend/package.json`, so a develop build is always newer than the last release. Everything is published to GitHub Releases, and installed copies read their updates from there:

- A release is a GitHub release named after its tag. Installed copies follow the latest one through `releases/latest/download/`, where `latest.yml` and `latest-linux.yml` name its packages.
- Develop builds go to one rolling pre-release, `develop-channel`, with their own feeds (`develop.yml`, `develop-linux.yml`): stable installations never receive them, and an installed develop build updates itself to each new develop build. Only the three newest develop builds are kept.

A release is a tag `vX.Y.Z` on a commit of `main` whose `frontend/package.json` has version `X.Y.Z`; the workflow rejects any other tag. The release is created as a draft and published once every package and feed is uploaded, and on the develop channel the feeds are uploaded last, so no installed copy sees a version before its packages exist. `ci/release-version.sh` holds the version rules.

## Run

From the `frontend` directory:

```bash
npx electron .
```

To open a repository directly:

```bash
npx electron . --repo=/path/to/repository
```

On Windows, use a Windows path:

```powershell
npx electron . --repo=C:\path\to\repository
```

Start Arbor from a terminal. It needs `dotnet`, `git` and `code` on `PATH`, and on macOS an app launched from Finder does not inherit the `PATH` of your shell.

The first run downloads the Electron binary if it is not present yet.

## Tests

From the repository root:

```bash
dotnet test backend
npm --prefix frontend test
npm --prefix frontend run typecheck
```

### End-to-end tests

The suites in `e2e/` drive the built app with Playwright, through real Electron windows, against Git repositories they create:

```bash
e2e/run-all.sh --build          # build the backend and the app, then run every suite
e2e/run-all.sh menu settings    # run only some suites, against the current build
```

| Suite | What it covers |
|---|---|
| `repository` | One repository: graph, sidebar, staging a hunk and committing, merge conflicts, branches from a commit, the terminal and the reflog |
| `toasts` | Informational toasts expire and never pile up |
| `workspaces` | Workspaces, groups, import, filters, batch actions, accounts and persistence |
| `keyboard` | Keyboard navigation and range selection in workspaces |
| `rules` | Workspace rules: preview, apply, re-apply and errors |
| `menu` | The repository context menu, multiple selection and the group submenu |
| `folder` | The folder under each repository and opening it in the file manager |
| `merge-request` | Commit & push, the offer to push and open a merge request after a commit, and the links GitLab prints |
| `about`, `changelog`, `settings` | About, What's new and the settings, including the update feed |

Each suite runs in a fresh, isolated environment: its own data folder, Electron configuration, global Git configuration and a stand-in `code` command. Your Arbor data, credentials and editors are never touched, and the file manager is never opened. Set `E2E_SHOTS=<folder>` to keep the screenshots. The windows take keyboard focus, so avoid typing while the suites run. `e2e/packaged.cjs` checks a packaged build: `node e2e/packaged.cjs <executable> <repository> <screenshot>`.

## Data and credentials

Workspaces, settings and account metadata are JSON files. Set `ARBOR_DATA_DIR` to use another folder.

| Platform | Default folder |
|---|---|
| Linux | `~/.config/arbor` |
| macOS | `~/Library/Application Support/arbor` |
| Windows | `%APPDATA%\arbor` |

Access tokens are handed to `git credential approve`, so Git Credential Manager stores them in the system credential store and Arbor never writes them to its own files. Background Git commands never prompt, so remotes need a stored credential or an SSH agent.

GitLab Personal Access Tokens need the `read_api` and `write_repository` scopes.

### Data files

| File | Content |
|---|---|
| `workspaces.json` | Workspaces, their groups and the repository paths in each group |
| `settings.json` | Application settings, such as how many repositories a batch processes at once |
| `accounts.json` | Server URL and username of each account. Tokens are never stored here |

Arbor reads the files on every request and replaces them atomically on every change, so they are safe to back up or copy at any time. They are strict JSON (no comments).

`workspaces.json` is a list of workspaces:

```json
[
  {
    "id": "6f1c0d2a9b8e4f7a8c3d2e1f0a9b8c7d",
    "name": "Platform - Code",
    "groups": [
      {
        "id": "0a9b8c7d6f1c0d2a9b8e4f7a8c3d2e1f",
        "name": "Services - Billing",
        "repositories": ["/work/platform/Services/Billing/Domain/Billing Domain"]
      }
    ],
    "rulesFile": "/work/arbor-config/platform.arbor-rules.jsonc"
  }
]
```

| Field | Meaning |
|---|---|
| `id` | Unique id of the workspace or group. Arbor creates it; any unique text works when editing by hand |
| `name` | Name shown in Arbor |
| `groups[].repositories` | Absolute paths of the repositories, in the format of the operating system |
| `rulesFile` | Rules file the workspace was built from, or `null` for a workspace managed by hand. See [Workspace rules](#workspace-rules) |

Repository paths are absolute, so the file only works on machines where the repositories are at the same paths. To share a layout between people or machines, share a rules file instead and let each person apply it. To edit `workspaces.json` by hand, close Arbor first: a change made in Arbor while the file is open in an editor replaces the edits.

## Known limitations

- **Windows:** the installer has not been tested on a Windows machine yet. The integrated terminal starts PowerShell (set `ARBOR_SHELL` to use another shell) and the VS Code button runs `code` through `cmd.exe`.
- **Accounts:** only GitLab servers are supported.

## Workspace rules

A rules file describes how the repositories under a folder are organised into workspaces and groups, so a checkout of hundreds of repositories can be organised in one step and kept organised as repositories are added. The file is plain JSON (comments and trailing commas are allowed), so it can be versioned and shared with a team.

```jsonc
{
  "root": "/work/platform",
  "unmatched": { "workspace": "Platform - Code", "group": "Unsorted" },
  "rules": [
    { "match": "Services/Services CI", "workspace": "Platform - Code", "group": "Services - CI" },
    { "match": "Services/*/**", "workspace": "Platform - Code", "group": "Services - {1}" },
    { "match": ["Docs/*", "Tools/* - Wiki"], "workspace": "Platform - Documentation", "group": "Documentation" }
  ]
}
```

With this file, `Services/Billing/Domain/Billing Domain` lands in the group `Services - Billing` of the workspace `Platform - Code`. A complete example is in [`examples/layered-platform.arbor-rules.jsonc`](examples/layered-platform.arbor-rules.jsonc).

| Field | Meaning |
|---|---|
| `root` | Folder scanned for repositories, up to 10 levels deep. A relative path is resolved against the folder of the rules file |
| `rules` | Ordered list; the first rule whose pattern matches a repository decides where it goes |
| `rules[].match` | A pattern or a list of patterns, relative to `root`. `*` matches within one folder name, a `**` folder matches any number of folders, and everything else is literal and case-sensitive |
| `rules[].workspace` | Name of the workspace the repository goes to |
| `rules[].group` | Name of the group. `{1}`, `{2}`... are replaced by the text matched by the first, second... `*` of the pattern |
| `unmatched` | Optional `workspace` and `group` for repositories that match no rule. Without it, they are left out and listed in the preview |

### Sharing rules with a team

A rules file is meant to live in a shared repository, but `root` is a path on one machine. Two ways to keep one file for everyone:

- Put the rules file in the folder that holds the repositories and set `"root": "."`: a relative `root` is resolved against the folder of the rules file, so it works wherever the checkout is.
- Keep the file in a separate repository with an absolute `root` that matches the usual checkout path, and agree on that path in the team. Anyone with a different path changes `root` in their local copy.

### Applying and re-applying

In Workspaces, **Apply rules...** asks for a rules file and shows a preview: each workspace it creates or changes, its groups, and how many repositories are added, moved or removed. Nothing is written until you apply, and applying scans again so the result matches the disk at that moment.

Workspaces built from a rules file show the file in their toolbar and a **Re-apply rules** button. They are rebuilt on every apply: a repository moved by hand inside them returns to the group its rule gives. Workspace and group ids are kept by name, so collapsed groups stay collapsed. Workspaces that the file does not name are never touched.

## Architecture

```
frontend/
  src/main       window, native dialogs, backend process, terminal (node-pty)
  src/preload    the only bridge exposed to the renderer
  src/renderer   features: repository, workspaces, accounts, settings, palette
backend/
  src/Arbor.Domain          entities, value objects, graph layout
  src/Arbor.Application     one use case per class and segregated ports
  src/Arbor.Infrastructure  Git CLI, JSON storage, credentials, editor launcher
  src/Arbor.Host.JsonRpc    composition root and JSON-RPC over stdio
  tests/Arbor.Tests         unit, integration and architecture tests
```

Dependencies only point inwards, and `ArchitectureTests` fails the test run if a layer breaks that rule.

The renderer calls `invoke(useCaseName, input)`. The name is the input record's type name, and use cases are discovered by reflection, so adding one needs no change in the host. A new batch action is one new `IBatchOperation` class.

The terminal stays in the Electron process because it is UI-bound and depends on `node-pty`.

## Merge requests

After a commit on a work branch (anything but `main`, `master`, `develop`, `development`, `trunk`, `release` and `hotfix`), a message offers **Push** and **Push and open merge request**. **Commit & push** in the commit box does both steps at once. An amended commit is never pushed from there, because it replaces a commit the server may already have; use force push on the branch.

Arbor does not create merge requests itself and needs no token for them: it opens the server's own page, where templates, reviewers and approvals apply. After a push, GitLab prints either a link to create the merge request or one to the merge request already open, and Arbor uses that link, so none is created twice. GitHub's link to create a pull request works the same way. When the server prints no link, the page is built from the remote's address. **Open merge request** is also in the branch's context menu and in the command palette.

The offer after a commit can be turned off in Settings.

## Batch safety

Every batch shows a preview and re-evaluates each repository just before running. Pull is fast-forward only, there is no force push, and repositories with uncommitted changes or an operation in progress are skipped where the action would be risky. One failure does not stop the others.

A batch runs in a dialog that can be sent to the background; its progress stays in the status bar, which brings it back with a click. A batch that finishes cleanly closes itself with a summary toast, and one with failures stays open with the failures first.

The number of repositories processed in parallel is an application setting (Settings page, stored in `settings.json`). It defaults to 6 and cannot exceed 12.

## Support

Arbor is free and open source, built in my own time. If it saves you some, you can [buy me a coffee](https://buymeacoffee.com/fmarcelino). Bug reports and pull requests help just as much.

## Licence

[Apache License 2.0](LICENSE). Copyright 2026 Filipe Marcelino.
