# Roadmap

Where Arbor is heading. This is a list of intentions, not of promises or dates: the order can change with what I learn from using it and from the issues people open. To propose something or to argue for a priority, open a [feature issue](https://github.com/fmarcelinoPT/arbor/issues/new/choose).

## Next

- **Merge requests across repositories.** A change that touches several repositories of a group should be opened, followed and merged as one unit: the same branch, linked merge requests and one view of their state.
- **GitHub accounts and pull requests.** Accounts are GitLab only for now. GitHub should get the same treatment: accounts, **Open in GitHub** and, later, pull requests on a par with merge requests.

## Later

- **Review help from a small language model.** A small model that runs on your own machine to support the review of a merge request: a summary of what changed, the places that deserve a careful look, and a draft of the description. Optional, off by default, and built so that no code leaves the machine unless you point it at a server yourself.
- **Package repositories.** `dnf` and `apt` repositories so the `.rpm` and `.deb` packages update with the system, and `winget` for Windows. Until then those packages are updated by hand, and only the AppImage and the Windows installer update themselves.
- **macOS packages.** Built by the release workflow, like the others.
- **Signed installers.** Code signing for Windows and macOS, so the system does not warn on installation.
- **More for workspaces.** Search across the repositories of a workspace, saved selections, and richer rules (for example by remote address or by content).

## Done recently

See the [changelog](CHANGELOG.md).
