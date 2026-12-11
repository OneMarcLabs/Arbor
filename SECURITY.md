# Security policy

## Supported versions

Arbor is below 1.0 and only the latest release receives fixes. Installed copies of the AppImage and of the Windows installer update themselves; the `.rpm` and `.deb` packages are updated by hand.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately instead: on the repository's **Security** tab, choose **Report a vulnerability**, or use [this link](https://github.com/OneMarcLabs/arbor/security/advisories/new).

Say what you found, the version of Arbor and the operating system, and how to reproduce it. Never include real tokens or passwords: Arbor does not show them, but Git output and screenshots sometimes carry remote addresses with credentials.

You can expect a first answer within a week. Arbor is maintained by one person in their own time, so a fix can take longer than that; you will be told what is planned, and credited in the release notes if you wish.

## What is in scope

- Arbor running Git or another program with arguments an attacker controls, for example through a repository's contents, branch names or remote addresses.
- Credentials leaving the system credential store, or reaching logs, the clipboard, the browser or files written by Arbor.
- The update mechanism installing something other than a release published in this repository.

Vulnerabilities in Git, Electron, .NET or Git Credential Manager themselves belong to those projects, but a report is welcome when Arbor makes one of them easier to reach.
