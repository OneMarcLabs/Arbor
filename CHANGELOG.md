# Changelog

All notable changes to Arbor are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## Unreleased

### Added

- A setting builds a code graph again after a Git action in Arbor moves its repository to another commit: a commit, a pull, a checkout, a batch action. It only touches graphs that already exist, works in the background, and is off by default.

## 0.0.15 - 2026-12-13

### Added

- Dependencies of a workspace: a map of which repositories use the packages others publish, read from .NET project files and package.json files. It opens from the workspace toolbar or from the menu of a repository, shows what a repository depends on and what uses it, and selects a repository together with its related ones for a batch action.
- Code graphs: a workspace can build a graph of the code of each of its repositories with graphify, a separate tool that you install. The graphs are kept in Arbor's data folder, never in a repository; a graph is marked stale when its repository moves to another commit, and only the missing and stale ones are built. A new Code graphs section in Settings shows whether graphify is installed and how to install it, and sets its command, how many repositories it works on at once, and whether it runs without the credentials of cloud services (on by default).
- A code graph opens in a window of its own, from **View code graph** in the menu of a repository. Its page is made the first time it is opened, which takes some seconds. The window is isolated from the app and may only load the page and the drawing library it needs. Repositories with a graph are marked in the workspace list, in another colour when the graph is stale, and the menus of a repository and of a group build the graphs of just those.
- **What a change affects**, in the menu of a repository that has a code graph: give the name of a type, a function or a file and see what depends on it inside the repository, grouped by file. Below, the other repositories of the workspace that use its packages, with a button to select them all for a batch action.
- A setting builds the code graphs of repositories as they are imported. It is off by default.

### Fixed

- graphify is found when Arbor is started from the desktop menu, where the PATH is often shorter than in a terminal: besides the PATH, Arbor looks where pip and pipx install programs for one user. A build started from the menu of a repository or of a group now says how it went, instead of failing in silence.

## 0.0.14 - 2026-12-12

### Added

- A button in the workspace view collapses or expands every group at once.
- Repositories imported into a workspace that already has some go to a "Recently imported" group unless another is chosen, and the list shows them selected right after.
- The terminal panel has tabs: several shells per repository, each closed on its own, with a button to clear the screen. Shells keep running while the panel is hidden or another repository is open, and end with their tab or their repository.
- A terminal can start any shell found on the computer, from a menu beside the new terminal button: the shells of `/etc/shells` on Linux and macOS, and PowerShell, Windows PowerShell, Command Prompt, Git Bash and WSL on Windows. Settings choose the default shell, or a command of your own, and the terminal font.
- Git submodules are found when importing a folder, and they open in their own tab from the Submodules section of the repository view. In the import dialog they are marked and left unselected, and workspace rules leave them out.

### Changed

- Settings are grouped in sections that open and close: Workspaces, Commits, Terminal and Updates. Each section saves on its own and shows its own errors, so a problem in one no longer blocks the others.

### Fixed

- The integrated terminal shows the icons and separators of prompts such as powerlevel10k when a patched (Nerd) font is installed, starts at the size of its panel, no longer shows a second scrollbar or uneven margins, and uses colours that stay readable in the light theme.
- Branch and tag names are no longer cut off unseen in the graph: a commit with several refs shows the first one and a +N count, with all of them in its tooltip.

## 0.0.13 - 2026-12-12

### Changed

- Importing a folder only offers the repositories that the workspace does not have yet, and says how many it left out.

### Fixed

- The integrated terminal no longer opens blank now and then: the first output of the shell could arrive before the terminal was ready to show it.

## 0.0.12 - 2026-12-11

### Fixed

- Updates download only what changed between two versions instead of the whole package. It takes effect on updates made from this version on.

### Changed

- The end-to-end suites wait for the state they check instead of a fixed time, and a failed step keeps a screenshot.

## 0.0.11 - 2026-12-11

### Changed

- A newer `minimatch` in the build tools, with fixes for the vulnerabilities reported in it.
- Small reliability fixes reported by code scanning; an operation in progress is now found by an explicit path in linked worktrees.

## 0.0.10 - 2026-12-11

### Added

- **Update channel** in Settings moves a copy between the stable releases and the develop builds. A copy starts on the channel it was installed from, and the custom update feed works with either channel.

### Changed

- Electron 45.6 and newer build tools, with fixes for the vulnerabilities reported in them.

## 0.0.9 - 2026-12-11

### Changed

- Arbor lives at [OneMarcLabs/arbor](https://github.com/OneMarcLabs/arbor) on GitHub, and this version reads its updates from there.
- The README explains what Arbor is for and what makes it different, and there is a [roadmap](ROADMAP.md).
- The `.rpm` and `.deb` packages are documented as updated by hand until there are package repositories.

## 0.0.8 - 2026-12-10

### Added

- **Source code** and **Support Arbor** links in About.

### Changed

- Arbor moved to [GitHub](https://github.com/OneMarcLabs/arbor). Releases and develop builds are published on GitHub Releases, and installed copies read their updates from there. A copy installed from an earlier feed updates itself to this version one last time and follows GitHub from then on.
- The packages are built and published by GitHub Actions.

## 0.0.7 - 2026-12-10

### Added

- **Commit & push** next to Commit pushes the new commit at once, setting the upstream the first time.
- After a commit on a work branch, a message offers **Push** and **Push and open merge request**. Arbor opens GitLab's own page with the link GitLab prints after the push, and when a merge request is already open it offers that one instead. Without a link from the server, the page is built from the remote's address. It can be turned off in Settings.
- **Open merge request** and **Push and open merge request** in the branch's context menu and in the command palette.
- Messages can carry buttons, for example to open the merge request after a push.

## 0.0.6 - 2026-12-04

### Added

- Workspaces show, under each repository name, the folder it is in, with the full path in the tooltip. Branch, sync state, changes and actions line up on the right, so the name and folder get the free space.
- **Open in file manager** (Explorer on Windows, Finder on macOS) on each repository row, in its context menu and in the command palette. Only existing folders are opened.
- The end-to-end suites live in `e2e/` and run with `e2e/run-all.sh`, each in an isolated environment.

### Changed

- Batch actions (fetch, pull, push and the others) open in a dialog instead of a panel docked on the right. A running batch can go to the background with **Run in background**; the status bar shows its progress and brings it back with a click. A batch that finishes without failures closes itself and leaves a summary toast; one with failures, or that was stopped, stays open (or comes back) with the failures first.

## 0.0.5 - 2026-11-18

### Added

- The context menu of a repository in Workspaces has the toolbar actions (fetch, pull, push, switch branch, new branch, stash and pop) plus open, open in VS Code, open in GitLab and copy path. A right click on a repository that is part of a multiple selection acts on the whole selection.
- **Move to group** is a submenu that scrolls and has a filter when the workspace has many groups, and moves every selected repository at once.
- **Update feed** in Settings replaces the feed a build was published with, for example to use a mirror. It keeps the build's update channel and applies as soon as it is saved; empty means the built-in feed.
- **What's new**: the version in the status bar, a button in About and the command palette open the changelog bundled with the app, with the installed release highlighted.
- Develop builds: every merge into `develop` publishes a pre-release `X.Y.(Z+1)-develop.<n>` on its own update channel, separate from releases. Only the three newest are kept.

### Changed

- Sorting a workspace by name also orders its groups by name, and names sort naturally ("Component 2" before "Component 10") and ignore case. Sorting by what needs attention keeps the stored group order.
- Releases are published only for `vX.Y.Z` tags on commits of `main`, and feature branches only build and test.
- The hovered item of a context menu uses the selection colours, so it stands out in both themes. Submenus and menus opened near the window edge stay inside the window.

## 0.0.4 - 2026-11-17

### Added

- The middle mouse button closes a repository tab.
- **About Arbor**, from the help button in the top bar or the command palette: version, author and licence.
- New application icon: several repositories converging into one trunk. The source and the concepts considered are in `resources/branding`.
- The AppImage adds itself to the Linux applications menu on its first start and fixes the entry when the file is moved. Entries made by hand are left alone, and `ARBOR_NO_DESKTOP_ENTRY=1` turns this off.

## 0.0.3 - 2026-11-17

### Added

- Workspace rules: a JSON file maps repository paths to workspaces and groups, with `*` and `**` patterns and `{1}` placeholders in group names. **Apply rules...** previews the workspaces and groups it creates or changes, with added, moved and removed counts, and writes nothing until applied. Workspaces built from rules show their file and can be re-applied when repositories are added.
- `examples/layered-platform.arbor-rules.jsonc`, a rules file for a platform split into many repositories.
- Apache License 2.0.
- Packages for Linux (AppImage, `.rpm`, `.deb`) and Windows (installer), with the .NET backend bundled so no runtime has to be installed.
- Automatic updates for the AppImage and the Windows installer, from a release feed set at build time. `ARBOR_DISABLE_UPDATES=1` turns them off.
- Application icon.
- Continuous integration: build, format check and tests on every push, packages published for version tags.

### Fixed

- Windows: the integrated terminal starts PowerShell instead of `/bin/bash` (`ARBOR_SHELL` chooses another shell), and the VS Code button runs `code`, a `.cmd` script on Windows, through `cmd.exe`.
- Long paths cut at the start, in the command palette and the rules dialog, kept their leading slash at the end of the text.

## 0.0.2 - 2026-11-11

### Added

- Command palette, opened with Ctrl+K or a double Shift, to find repositories, branches and actions.
- Search, filters (changes, behind, ahead, no upstream, errors) and sorting by name or by what needs attention in workspaces.
- Collapsible workspace groups.
- Keyboard navigation in workspaces, following the VS Code tree: arrows, Home, End, Page Up and Page Down move the focus, Space selects, Enter opens a repository or expands a group, Left and Right collapse, expand and move between a group and its repositories, Ctrl+A selects every visible repository and Escape clears the selection.
- Range selection with Shift+click and with Shift and the navigation keys, growing and shrinking from the anchor row like VS Code.
- Open in GitLab from the repository toolbar, the workspace rows, their context menu and the command palette. Credentials in remote URLs are never passed to the browser.
- Status bar with the current repository, branch, ahead and behind counts, changes, running activity and the application version.
- Docked batch panel that keeps the rest of the application usable while a batch runs.
- Resizable panels whose sizes persist, and open repository tabs that are restored on the next start.
- Toast notifications for completed actions, with at most three informational toasts at a time, each disappearing after four seconds.
- Build, run and test instructions for Linux, macOS and Windows in the README.

### Changed

- Colours now follow the VS Code Dark Modern and Light Modern themes: neutral greys, a blue accent and blue selection. Success states (ahead, staged, added files, finished batch items) keep a separate green, and the commit graph lanes use the same palette.
- The integrated terminal follows the light and dark theme.
- Repositories in a workspace group are indented under the group name, with an indent guide.
- A click anywhere on a workspace row toggles its selection. A double click still opens the repository and leaves the selection unchanged.
- The README requirements state the minimum versions actually needed: Git 2.23, Node.js 20.19 or 22.12, and Python 3.9.

### Fixed

- Dialogs could discard what was typed right after they opened and briefly showed the values of the previous dialog, such as a rejected token.
- A Shift+click between two Shift presses no longer counts as a double Shift and does not open the command palette.
- The integrated terminal no longer shows a black frame around its content.

## 0.0.1 - 2026-11-10

### Added

- Repository view with the commit graph, branches, remotes, tags, stashes, worktrees and submodules, staging of single hunks, commits, merge conflict resolution, branch creation from any commit, the reflog and an integrated terminal.
- Workspaces that group repositories, with recursive import of a folder.
- Batch actions on selected repositories: fetch, pull (fast-forward only), push, switch branch, new branch, stash and stash pop. Every batch shows a preview, re-checks each repository before running and skips unsafe ones, such as repositories with uncommitted changes.
- Batch concurrency setting on a new Settings page, defaulting to 6 and capped at 12.
- GitLab accounts whose tokens are verified and handed to Git Credential Manager, never stored by Arbor.
- Opening a repository in VS Code.
- Dark theme by default, with a light theme.
- Select-all toggle in the import dialog.

### Changed

- Large workspaces stay responsive with virtualized lists and coalesced batch progress.
- Concurrent Git processes are bounded, and background Git commands avoid optional index locks.
- Failed batch items show the complete error, with failures listed first.
