#!/usr/bin/env bash
# Builds a superproject with one initialised and one uninitialised submodule, next to a plain repository.
set -euo pipefail
root="$1"
rm -rf -- "$root"
mkdir -p "$root/repos" "$root/remotes" "$root/seeds"

configure() {
  git -C "$1" config user.name E2E
  git -C "$1" config user.email e2e@example.test
  git -C "$1" config commit.gpgsign false
}

remote() {
  local name="$1"
  git init -q --initial-branch=main "$root/seeds/$name"
  configure "$root/seeds/$name"
  echo "$name" > "$root/seeds/$name/README.md"
  git -C "$root/seeds/$name" add .
  git -C "$root/seeds/$name" commit -qm "Start $name"
  git clone -q --bare "$root/seeds/$name" "$root/remotes/$name.git"
}

remote core
remote web

git init -q --initial-branch=main "$root/repos/plain"
configure "$root/repos/plain"
git -C "$root/repos/plain" commit -q --allow-empty -m "Start plain"

platform="$root/repos/platform"
git init -q --initial-branch=main "$platform"
configure "$platform"
# Local paths as submodule URLs need the file transport, which recent Git versions only allow when asked.
git -C "$platform" -c protocol.file.allow=always submodule --quiet add "$root/remotes/core.git" libs/core
git -C "$platform" -c protocol.file.allow=always submodule --quiet add "$root/remotes/web.git" web
git -C "$platform" commit -qm "Add submodules"
# web stays declared but not initialised, as in a clone made without --recurse-submodules.
git -C "$platform" submodule --quiet deinit -f web
