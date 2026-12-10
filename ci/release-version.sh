#!/bin/sh
# Prints the version a build packages, or fails when the ref must not be published.
#   RELEASE_TAG=vX.Y.Z on a commit of main  ->  X.Y.Z (frontend/package.json must say X.Y.Z)
#   RELEASE_BRANCH=develop                  ->  X.Y.(Z+1)-develop.<BUILD_NUMBER>
# A develop build is always newer than the release in package.json, and its "develop" pre-release
# tag puts it on its own update channel, so stable installations never receive it.
# The caller maps its own variables to RELEASE_TAG, RELEASE_BRANCH and BUILD_NUMBER, and makes
# sure origin/main is fetched before a tag is checked.
set -eu

# Releases come from main, whatever the default branch of the repository is.
release_branch=main

version="$(sed -n 's/^  "version": "\(.*\)",$/\1/p' frontend/package.json)"

if [ -n "${RELEASE_TAG:-}" ]; then
  if [ "v$version" != "$RELEASE_TAG" ]; then
    echo "Tag $RELEASE_TAG does not match the version $version in frontend/package.json." >&2
    exit 1
  fi
  if ! git merge-base --is-ancestor HEAD "origin/$release_branch"; then
    echo "Tag $RELEASE_TAG is not on $release_branch: releases come from $release_branch only." >&2
    exit 1
  fi
  echo "$version"
elif [ "${RELEASE_BRANCH:-}" = "develop" ]; then
  major_minor="${version%.*}"
  patch="${version##*.}"
  echo "$major_minor.$((patch + 1))-develop.${BUILD_NUMBER:?}"
else
  echo "Only version tags and develop are packaged." >&2
  exit 1
fi
