#!/usr/bin/env bash
# Copy to a private staging directory. Never process an unverified card.
set -e
here=$(cd -- "$(dirname -- "$0")" && pwd -P)
copy=rsync
multi=
last=
interactive=
shoot=
receipts=
base=
resume=
compress=1
while (( $# )); do
	case "$1" in
	-h|-help|--help)
		echo "Usage: sync-flash.sh [-i] [-m] [-l] [-b BASE] [--cp|--rsync] [--no-compress] [--resume DIR] DRIVE [TITLE]"
		echo "  -m, --multi   group cards under one date and title"
		echo "  -l, --last    with --multi, finish an existing open shoot after this card"
		echo "  --resume DIR  retry a pending transfer with the same card and options"
		echo "  --verify      verification is always enabled"
		exit 0 ;;
	-i|--interactive) interactive=yes ;;
	-m|-multi|--multi) multi=yes ;;
	-l|-last|--last) last=yes ;;
	-b|-base|--base) base=${2:?Missing base directory}; shift ;;
	--resume) resume=${2:?Missing staging directory}; shift ;;
	-cp|--cp) copy=cp ;;
	-rsync|--rsync) copy=rsync ;;
	-verify|--verify) : ;;
	-compress|--compress|--no-compress) compress= ;;
	--) shift; break ;;
	-*) echo "Unknown option: $1" >&2; exit 1 ;;
	*) break ;;
	esac
	shift
done
(( $# <= 2 )) || { echo "Too many arguments" >&2; exit 1; }
drive=$1
title=$2
[[ $drive ]] || interactive=yes
while true; do
	if [[ $interactive ]]; then
		read -r -e -p "Card path or mount name [$drive]: " answer
		drive=${answer:-$drive}
		[[ $drive ]] || exit 1
		if [[ ! $shoot ]]; then
			read -r -e -p "Shoot title [$title]: " answer
			title=${answer:-$title}
			read -r -e -p "Multiple cards? [y/N] " answer
			[[ $answer != [yY]* ]] || multi=yes
		fi
	fi
	src=
	if [[ $drive = /* || $drive = ./* || $drive = ../* ]]; then
		src=$drive
	elif [[ $base ]]; then
		src="$base/$drive"
	elif [[ -d $drive ]]; then
		src=$drive
	else
		for mount in /Volumes /cygdrive "/run/media/$USER" /mnt "$HOME/mnt"; do
			if [[ -d "$mount/$drive" ]]; then src="$mount/$drive"; break; fi
		done
	fi
	[[ -d $src ]] || { echo "Card directory not found: $drive" >&2; exit 1; }
	result=$(node "$here/transfer.cjs" "$src" "$copy" "$multi" "$title" "$resume" "$shoot" "$last" "$interactive" "$receipts")
	receipts=${result%%$'\n'*}
	shoot=${result#*$'\n'}
	echo "Verified card in $shoot"
	resume=
	if [[ ! $multi || $last ]]; then break; fi
	if [[ ! $interactive ]]; then exit 0; fi
	read -r -e -p "More cards? [y/N] " answer
	if [[ $answer != [yY]* ]]; then break; fi
	drive=
done

if [[ $multi ]]; then node "$here/transfer.cjs" --finish "$shoot" "$receipts"; fi
args=()
if [[ $multi || $last ]]; then args+=(-c); fi
"$here/process-archive.sh" "${args[@]}" "$shoot"
if [[ $compress ]]; then "$here/compress-archive.sh" "$shoot"; fi
if [[ $(pwd -P) == "$here" && -f ../../../../snapshot.sh ]]; then ../../../../snapshot.sh; fi
echo "Card transfer complete: $shoot"
