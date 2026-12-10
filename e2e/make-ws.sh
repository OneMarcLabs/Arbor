#!/usr/bin/env bash
# Builds three clones with distinct states: behind, dirty and ahead of upstream.
set -euo pipefail
root="$1"
rm -rf -- "$root"
mkdir -p "$root/repos/nested" "$root/remotes" "$root/seeds"

configure() {
  git -C "$1" config user.name E2E
  git -C "$1" config user.email e2e@example.test
  git -C "$1" config commit.gpgsign false
}

create() {
  local name="$1" target="$2"
  git init -q --bare --initial-branch=main "$root/remotes/$name.git"
  git init -q --initial-branch=main "$root/seeds/$name"
  configure "$root/seeds/$name"
  echo base > "$root/seeds/$name/f.txt"
  git -C "$root/seeds/$name" add .
  git -C "$root/seeds/$name" commit -qm base
  git -C "$root/seeds/$name" push -q "$root/remotes/$name.git" main
  git clone -q "$root/remotes/$name.git" "$target"
  configure "$target"
}

create alpha "$root/repos/alpha"
create beta "$root/repos/beta"
create gamma "$root/repos/nested/gamma"

# alpha is one commit behind.
echo upstream > "$root/seeds/alpha/g.txt"
git -C "$root/seeds/alpha" add .
git -C "$root/seeds/alpha" commit -qm upstream
git -C "$root/seeds/alpha" push -q "$root/remotes/alpha.git" main
git -C "$root/repos/alpha" fetch -q

# beta has an uncommitted edit.
echo edit >> "$root/repos/beta/f.txt"

# gamma is one commit ahead.
git -C "$root/repos/nested/gamma" commit -q --allow-empty -m local
