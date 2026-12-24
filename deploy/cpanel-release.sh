#!/usr/bin/env bash
set -euo pipefail
umask 077

source_repo=/home/n66cb45/repositories/fireman-source
runtime=/home/n66cb45/fireman-deploy
private_dir=/home/n66cb45/.fireman-operations
node=/home/n66cb45/nodevenv/fireman-deploy/16/bin/node
mode="${1:---deploy}"

test "$(realpath "$source_repo")" = "$source_repo"
test "$(realpath "$runtime")" = "$runtime"
test "$(realpath "$private_dir")" = "$private_dir"
test "$(stat -c %a "$private_dir")" = 700
test -x "$node"
test -d "$runtime/node_modules"
test -f "$runtime/index.js" && test ! -L "$runtime/index.js"
test -z "$(git -C "$source_repo" status --porcelain)"
case "$mode" in
  --check)
    [[ "${2:-}" =~ ^[0-9a-f]{40}$ ]]
    revision=$(git -C "$source_repo" rev-parse --verify "$2^{commit}")
    ;;
  --deploy)
    test "$(git -C "$source_repo" branch --show-current)" = master
    revision=$(git -C "$source_repo" rev-parse HEAD)
    test "$revision" = "$(git -C "$source_repo" rev-parse refs/remotes/origin/master)"
    ;;
  *) printf 'Usage: %s [--check COMMIT | --deploy]\n' "$0" >&2; exit 2 ;;
esac

exec 9>"$private_dir/deploy.lock"
flock -n 9
health="$source_repo/deploy/check-fireman.cjs"
if [ "$mode" = --deploy ] && "$node" "$health" "$revision"; then
  printf 'Fireman is already serving %s\n' "$revision"
  exit 0
fi
trusted_packages=dd1dd11174f28f17997684acdb06148e712ccf7a
git -C "$source_repo" diff --quiet "$trusted_packages" "$revision" -- server/package.json server/package-lock.json
staged=$(mktemp -d "$private_dir/release.XXXXXXXX")
git -C "$source_repo" archive "$revision:server" index.js build controlers models operations routes services | tar -x -C "$staged"
test -f "$staged/build/index.html"
# Refuse to deploy an old management bundle after changing the auth contract.
# Rebuild client and commit server/build in the same release as the MCP changes.
grep -Rql --include='*.js' 'Unexpected management API URL' "$staged/build/static/js" || {
  printf 'Rebuild the React management client before deploying MCP changes\n' >&2
  exit 1
}
ln -s "$runtime/node_modules" "$staged/node_modules"

find "$staged" -path "$staged/build" -prune -o -type f -name '*.js' -print0 |
  xargs -0 -r -n 1 "$node" --check
"$node" - "$staged" <<'NODE'
const assert = require('assert/strict');
const mounts = [];
require(process.argv[2] + '/operations/contentRollout')({ use: path => mounts.push(path) });
assert.deepEqual(mounts, ['/api/operations', '/api/site-content']);
NODE

candidate="$staged/index.next.js"
test "$(stat -c %d "$staged")" = "$(stat -c %d "$runtime")"
"$node" - "$candidate" "$runtime" "$staged" "$revision" <<'NODE'
const fs = require('fs');
const [candidate, runtime, staged, revision] = process.argv.slice(2);
fs.writeFileSync(candidate, [
  "'use strict';",
  'process.chdir(' + JSON.stringify(runtime) + ');',
  'process.env.FIREMAN_RELEASE_SHA = ' + JSON.stringify(revision) + ';',
  'require(' + JSON.stringify(staged + '/index.js') + ');',
  '',
].join('\n'));
NODE
"$node" --check "$candidate"

if [ "$mode" = --check ]; then
  printf 'Fireman preflight passed for %s\n' "$revision"
  exit 0
fi

cp -p "$runtime/index.js" "$staged/index.before.js"
chmod --reference="$runtime/index.js" "$candidate"
mkdir -p "$runtime/tmp"

rollback() {
  local restore="$staged/index.restore.js"
  cp -p "$staged/index.before.js" "$restore"
  mv -f "$restore" "$runtime/index.js"
  touch "$runtime/tmp/restart.txt"
  printf 'Fireman reverted to the previous startup file\n' >&2
}
trap rollback EXIT
trap 'exit 1' HUP INT TERM
mv -f "$candidate" "$runtime/index.js"
touch "$runtime/tmp/restart.txt"
for attempt in {1..12}; do
  if "$node" "$health" "$revision"; then
    trap - EXIT HUP INT TERM
    printf '%s\n' "$revision" > "$staged/revision"
    printf 'Fireman deployed %s\n' "$revision"
    exit 0
  fi
  sleep 2
done
exit 1

