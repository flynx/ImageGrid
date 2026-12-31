#!/usr/bin/env bash
# Keep the historical command line and use the same Node runtime as ig.
set -e
here=$(cd -- "$(dirname -- "$0")" && pwd -P)
exec node "$here/process-archive.cjs" "$@"
