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
- **Workspace rules.** A small rules file describes how the folders of a checkout map to workspaces and groups. Apply it and hundreds of repositories are organised in one step; apply it again when repositories are added. The file is plain JSON, so a team can version it and share one layout. See [Workspace rules](https://github.com/OneMarcLabs/arbor/wiki/Workspace-rules).
- **A full client for each repository.** Commit graph, staging by file or by hunk, branches, tags, stashes, worktrees, merge conflicts, the reflog and an integrated terminal with tabs, with **Open in VS Code** and **Open in the browser** next to them.
- **From commit to merge request.** After a commit, Arbor offers to push and to open the merge request on the server's own page, using the link GitLab or GitHub returns. See [Repository view](https://github.com/OneMarcLabs/arbor/wiki/Repository-view#merge-requests).
- **How the repositories relate.** A dependency map shows which repositories use the packages others publish, read from .NET project files and `package.json` files. With [graphify](https://github.com/Graphify-Labs/graphify) installed, each repository gets a code graph that answers what a change affects. See [Dependencies](https://github.com/OneMarcLabs/arbor/wiki/Dependencies) and [Code graphs](https://github.com/OneMarcLabs/arbor/wiki/Code-graphs).
- **Built on the Git you already have.** Arbor runs the Git CLI, so hooks, configuration, credentials and SSH agents behave exactly as in a terminal, and tokens are stored by Git Credential Manager, never by Arbor.

| Batch preview | One repository |
|---|---|
| ![The preview of a batch pull: which repositories will run and which are skipped, with the reason](docs/screenshots/batch.png) | ![The commit graph, branches, tags and pending changes of one repository](docs/screenshots/repository.png) |

## Status

Arbor is young: it is what I use every day on Linux, and it is still below 1.0. Bugs are expected and the plans are in the [roadmap](ROADMAP.md). Changes between versions are in the [changelog](CHANGELOG.md).

| Platform | Status |
|---|---|
| Linux | Built and tested (RHEL 9, x64) |
| Windows | Installer built by every release, tested less |
| macOS | Not packaged yet; expected to work from source, not tested |

## Install

Packages are on [GitHub Releases](https://github.com/OneMarcLabs/arbor/releases/latest): an AppImage, `.rpm` and `.deb` for Linux, and an installer for Windows. They bundle everything except Git. The AppImage and the Windows installer update themselves.

On Linux, the AppImage:

```bash
base=https://github.com/OneMarcLabs/arbor/releases/latest/download
file=$(curl -fsSL "$base/latest-linux.yml" | sed -n 's/^path: //p')
mkdir -p ~/Applications && curl -fL -o ~/Applications/Arbor.AppImage "$base/$file"
chmod +x ~/Applications/Arbor.AppImage
~/Applications/Arbor.AppImage
```

The other packages, Windows, what to install first and how updates work are in [Installing and updating](https://github.com/OneMarcLabs/arbor/wiki/Installing-and-updating).

## Documentation

The [wiki](https://github.com/OneMarcLabs/arbor/wiki) describes every feature and is the place to look first:

- [Workspaces](https://github.com/OneMarcLabs/arbor/wiki/Workspaces), [Batch actions](https://github.com/OneMarcLabs/arbor/wiki/Batch-actions) and [Workspace rules](https://github.com/OneMarcLabs/arbor/wiki/Workspace-rules)
- [Repository view](https://github.com/OneMarcLabs/arbor/wiki/Repository-view) and [Terminal](https://github.com/OneMarcLabs/arbor/wiki/Terminal)
- [Dependencies](https://github.com/OneMarcLabs/arbor/wiki/Dependencies) and [Code graphs](https://github.com/OneMarcLabs/arbor/wiki/Code-graphs)
- [Settings](https://github.com/OneMarcLabs/arbor/wiki/Settings) and [Troubleshooting](https://github.com/OneMarcLabs/arbor/wiki/Troubleshooting), which also says where Arbor keeps its data and credentials

An example rules file is in [`examples/layered-platform.arbor-rules.jsonc`](examples/layered-platform.arbor-rules.jsonc).

## Building from source

Arbor is an Electron and React frontend on a .NET 10 backend. With the .NET SDK, Node.js, Git, Python and a C++ toolchain installed:

```bash
cd frontend
npm install
npm run rebuild:native
npm run build:all
npx electron .
```

Versions, the steps for each system, tests and packages are in [Building from source](https://github.com/OneMarcLabs/arbor/wiki/Building-from-source); how the code is organised and how releases are made is in [Architecture and releases](https://github.com/OneMarcLabs/arbor/wiki/Architecture-and-releases).

## Contributing

Bug reports, ideas and code are welcome: see [contributing](CONTRIBUTING.md).

## Support

Arbor is free and open source, built in my own time. If it saves you some, you can [buy me a coffee](https://buymeacoffee.com/fmarcelino). Bug reports and pull requests help just as much.

## Licence

[Apache License 2.0](LICENSE). Copyright 2026 Filipe Marcelino.
