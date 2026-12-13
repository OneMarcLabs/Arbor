#!/usr/bin/env bash
# Runs the end-to-end suites against the built app (frontend/out and frontend/resources/backend),
# each in a fresh, isolated environment: its own data folder, Electron config, global git config
# and a stand-in `code` command, so the real Arbor data and VS Code are never touched.
#
#   e2e/run-all.sh                  run every suite
#   e2e/run-all.sh --build          build the backend and the app first
#   e2e/run-all.sh menu settings    run only the named suites
#
# The suites open real Electron windows: avoid typing while they run.
# REAL_RULES=/path/to/rules.jsonc adds a read-only preview of a real rules file to the rules suite.
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
frontend="$here/../frontend"
export NODE_PATH="$frontend/node_modules"

if [ "${1:-}" = "--build" ]; then
  shift
  (cd "$frontend" && npm run -s build:backend && npx electron-vite build) || exit 1
fi

work="$(mktemp -d "${TMPDIR:-/tmp}/arbor-e2e.XXXXXX")"
trap 'rm -rf -- "$work"' EXIT
# Screenshots go to E2E_SHOTS when it is set; otherwise they are removed with the rest.
shots="${E2E_SHOTS:-$work/shots}"
mkdir -p "$shots" "$work/bin"
# A step that fails keeps a screenshot of the window there, named failed-<suite>-<n>-<step>.png.
export E2E_FAIL_SHOTS="$shots"

# A stand-in for VS Code: records the folder it was asked to open.
cat > "$work/bin/code" <<EOF
#!/bin/sh
printf '%s\n' "\$1" > "$work/code.log"
EOF
chmod +x "$work/bin/code"
printf '[credential]\n\thelper = store --file=%s\n' "$work/creds" > "$work/gitconfig"

# The integrated terminal runs a plain shell, so the suites never depend on your shell's startup files.
export GIT_CONFIG_GLOBAL="$work/gitconfig" PATH="$work/bin:$PATH" ARBOR_DATA_DIR="$work/data" XDG_CONFIG_HOME="$work/xdg" ARBOR_SHELL=/bin/sh

reset() {
  rm -rf -- "$work/data" "$work/xdg" "$work/creds" "$work/code.log"
  mkdir -p "$work/data" "$work/xdg"
}

suite() {
  local name="$1"
  shift
  reset
  case "$name" in
    repository) bash "$here/make-repo.sh" "$work/repo" >/dev/null && node "$here/repository.cjs" "$work/repo" "$shots" ;;
    toasts) bash "$here/make-repo.sh" "$work/repo" >/dev/null && node "$here/toasts.cjs" "$work/repo" ;;
    about) bash "$here/make-repo.sh" "$work/repo" >/dev/null && node "$here/about.cjs" "$work/repo" "$shots" ;;
    changelog) bash "$here/make-repo.sh" "$work/repo" >/dev/null && node "$here/changelog.cjs" "$work/repo" "$shots" ;;
    settings) bash "$here/make-repo.sh" "$work/repo" >/dev/null && node "$here/settings.cjs" "$work/repo" "$work/data" "$shots" ;;
    workspaces) bash "$here/make-ws.sh" "$work/ws" >/dev/null && node "$here/workspaces.cjs" "$work/ws" "$shots" "$work/code.log" "$work/creds" "$work/data" ;;
    keyboard) bash "$here/make-ws.sh" "$work/ws" >/dev/null && node "$here/keyboard.cjs" "$work/ws/repos" "$work/data" "$shots" ;;
    rules) bash "$here/make-ws.sh" "$work/ws" >/dev/null && mkdir -p "$work/rules" && node "$here/rules.cjs" "$work/ws/repos" "$work/data" "$shots" "$work/rules" ;;
    menu) bash "$here/make-ws.sh" "$work/ws" >/dev/null && node "$here/menu.cjs" "$work/ws/repos" "$work/data" "$shots" ;;
    merge-request) node "$here/merge-request.cjs" "$work/mr" "$work/data" "$shots" ;;
    folder) bash "$here/make-ws.sh" "$work/ws" >/dev/null && node "$here/folder.cjs" "$work/ws/repos" "$work/data" "$shots" ;;
    dependencies) bash "$here/make-deps.sh" "$work/deps" >/dev/null && node "$here/dependencies.cjs" "$work/deps/repos" "$shots" ;;
    graphs) bash "$here/make-deps.sh" "$work/deps" >/dev/null && node "$here/graphs.cjs" "$work/deps/repos" "$work/data" "$work/bin" "$shots" ;;
    submodules) bash "$here/make-submodules.sh" "$work/sub" >/dev/null && node "$here/submodules.cjs" "$work/sub/repos" "$shots" ;;
    *) echo "FAIL unknown suite $name"; return 1 ;;
  esac
}

all=(repository toasts workspaces keyboard rules menu folder submodules dependencies graphs merge-request about changelog settings)
if [ $# -gt 0 ]; then selected=("$@"); else selected=("${all[@]}"); fi

failed=0
for name in "${selected[@]}"; do
  output="$(timeout 300 bash -c "$(declare -f reset suite); here='$here' work='$work' shots='$shots' suite '$name'" 2>&1)"
  passes="$(grep -c '^PASS' <<<"$output")"
  fails="$(grep -c '^FAIL' <<<"$output")"
  errors="$(grep -m1 '^console errors:' <<<"$output" || echo 'console errors: unknown')"
  [ "$passes" -eq 0 ] && fails=$((fails + 1))
  printf '%-13s PASS %2s  FAIL %s  | %s\n' "$name" "$passes" "$fails" "$errors"
  grep -E '^FAIL|crashed' <<<"$output" | cut -c1-220 | sed 's/^/    /'
  [ "$fails" -gt 0 ] || [ "$errors" != 'console errors: none' ] && failed=1
done

[ -n "${E2E_SHOTS:-}" ] && echo "Screenshots: $shots"
exit "$failed"
