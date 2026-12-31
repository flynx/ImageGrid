#!/usr/bin/env bash
# Never interpolate a filename into a command or discard the uncompressed RAW.
set -eo pipefail
ext=ARW
mode=fs
while (( $# )); do
	case "$1" in
	-h|--help) echo "Usage: compress-archive.sh [-bz|--bzip2|-gz|--gzip|-fs] [--ext EXT] [PATH]"; exit ;;
	-bz|--bzip2) mode=bzip2 ;;
	-gz|--gzip) mode=gzip ;;
	-fs) mode=fs ;;
	-ext|--ext) ext=${2:?Missing extension}; shift ;;
	--) shift; break ;;
	"- "*) break ;;
	-*) echo "Unknown option: $1" >&2; exit 1 ;;
	*) break ;;
	esac
	shift
done
[[ $# -le 1 && $ext =~ ^[a-zA-Z0-9]+$ ]] || exit 1
cd -- "${1:-.}"
if [[ $mode == fs ]]; then
	case "$(uname -s)" in
	Linux*) command=(btrfs filesystem defragment -czstd -vf) ;;
	CYGWIN*|MSYS*|MINGW*) command=(compact /c /exe:lzx) ;;
	*) echo "Filesystem compression unavailable on this system. Originals retained." >&2; exit 0 ;;
	esac
else
	command=("$mode" -k)
fi
find . -type d \( -name '.ig-pending-*' -o -name '.ig-verified-*' \) -prune -o -type f -name "*.$ext" -print0 |
	while IFS= read -r -d '' file; do
		"${command[@]}" "$file" </dev/null
	done
