#!/usr/bin/env bash
# Match each JPEG to exactly one source. ExifTool retains the original JPEG.
set -eo pipefail
raw=
case "$1" in
	-h|--help) echo "Usage: update-exif.sh [-p|--psd|-r|--raw] [PATH]"; exit ;;
	-p|--psd) shift ;;
	-r|--raw) raw=1; shift ;;
esac
[[ $# -le 1 ]] || exit 1
cd -- "${1:-.}"
find . -type d -name '.ig-pending-*' -prune -o -type d -name preview -print0 |
	while IFS= read -r -d '' dir; do
		parent=${dir%/*}
		[[ ! -L "$parent/hi-res" ]] || exit 1
		for image in "$dir"/*.jpg "$parent"/hi-res/*.jpg; do
			[[ -f $image && ! -L $image ]] || continue
			name=${image##*/}
			stem=${name%.jpg}
			if [[ $raw ]]; then
				candidates=("$parent/$stem".{ARW,arw} "$parent"/*/"$stem".{ARW,arw})
			else
				candidates=("$parent/$stem".{psd,PSD})
			fi
			sources=()
			for candidate in "${candidates[@]}"; do
				[[ -f $candidate && ! -L $candidate ]] || continue
				if [[ ${#sources[@]} == 0 || ! $candidate -ef ${sources[0]} ]]; then
					sources+=("$candidate")
				fi
			done
			if [[ ${#sources[@]} != 1 || -e ${image}_original || -L ${image}_original ]]; then
				echo "Missing or ambiguous source, or existing backup: $image" >&2
				exit 1
			fi
			exiftool -P -tagsFromFile "${sources[0]}" -EXIF:all "$image" </dev/null
		done
	done
