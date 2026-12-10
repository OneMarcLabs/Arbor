#!/usr/bin/env bash
# Builds a sample repository with merges, tags, a stash and pending edits.
set -euo pipefail
repo="$1"
rm -rf -- "$repo"
mkdir -p "$repo"
cd "$repo"
git init -q --initial-branch=main
git config user.name "E2E"
git config user.email "e2e@example.test"
git config commit.gpgsign false

seq 1 40 | sed 's/^/line /' > app.txt
echo "base" > conflict.txt
git add . && git commit -qm "Initial commit"
git tag -a v0.1 -m "first release"

git switch -qc feature/login
echo "login" > login.txt && git add . && git commit -qm "Add login page"
echo "more" >> login.txt && git add . && git commit -qm "Validate login form"
git switch -q main
echo "readme" > README.md && git add . && git commit -qm "Add readme"
git merge -q --no-ff --no-edit feature/login

git switch -qc feature/conflict
echo "theirs" > conflict.txt && git add . && git commit -qm "Change conflict file on branch"
git switch -q main
echo "ours" > conflict.txt && git add . && git commit -qm "Change conflict file on main"

echo "stashed" >> README.md && git stash push -qm "wip readme"

sed -i 's/^line 2$/line two changed/; s/^line 39$/line thirty-nine changed/' app.txt
echo "new" > "new file.txt"
