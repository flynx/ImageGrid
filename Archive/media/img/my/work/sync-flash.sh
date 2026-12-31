#!/usr/bin/env bash
# Keep the original command and its rsync and snapshot defaults on Unix.
set -e
here=$(cd -- "$(dirname -- "$0")" && pwd -P)
exec node "$here/sync-flash.cjs" --from-shell "$@"
