#!/usr/bin/env bash
# Builds four repositories tied by the packages they publish and use: api needs core (NuGet) and
# ui (npm), and plain has no project file at all.
set -euo pipefail
root="$1"
rm -rf -- "$root"
mkdir -p "$root/repos"

repository() {
  local name="$1"
  git init -q --initial-branch=main "$root/repos/$name"
  git -C "$root/repos/$name" config user.name E2E
  git -C "$root/repos/$name" config user.email e2e@example.test
  git -C "$root/repos/$name" config commit.gpgsign false
}

commit() {
  git -C "$root/repos/$1" add .
  git -C "$root/repos/$1" commit -q --allow-empty -m "Start $1"
}

repository core
mkdir -p "$root/repos/core/src/Core.Domain"
echo '<Project Sdk="Microsoft.NET.Sdk" />' > "$root/repos/core/src/Core.Domain/Core.Domain.csproj"
commit core

repository ui
echo '{ "name": "@acme/ui", "version": "1.0.0" }' > "$root/repos/ui/package.json"
commit ui

repository api
echo '<Project Sdk="Microsoft.NET.Sdk"><ItemGroup><PackageReference Include="Core.Domain" Version="1.0.0" /></ItemGroup></Project>' > "$root/repos/api/Api.csproj"
mkdir -p "$root/repos/api/web"
echo '{ "name": "@acme/api-client", "dependencies": { "@acme/ui": "^1.0.0" } }' > "$root/repos/api/web/package.json"
commit api

repository plain
commit plain
