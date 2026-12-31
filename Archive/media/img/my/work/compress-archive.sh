#!/usr/bin/env bash
set -e
here=$(cd -- "$(dirname -- "$0")" && pwd -P)
exec node "$here/compress-archive.cjs" "$@"
