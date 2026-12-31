#!/bin/bash
# Called by make, on macOS, with a matching architecture. The ad-hoc
# signature is for local testing only. No signing identity is required.
set -euo pipefail

archive=$1
output=$2
name=$3
version=$4
build=$5

# Check cached archives, too, using the published checksums bundled with
# the exact version of Electron installed from package-lock.json.
hash=$(node -p 'require("./node_modules/electron/checksums.json")[process.argv[1]]' "${archive##*/}")
printf '%s  %s\n' "$hash" "$archive" | shasum -a 256 -c -

# Keep the original bundle intact, including framework symlinks.
work=$(mktemp -d "$build/mac.XXXXXX")
trap 'rm -rf "$work"' EXIT
stage="$work/package"
ditto -x -k "$archive" "$stage"
app="$stage/$name.app"
mv "$stage/Electron.app" "$app"
mv "$stage/LICENSE" "$stage/LICENSE.electron"
cp LICENSE "$build/INFO" "$stage/"
resources="$app/Contents/Resources"
rm "$resources/default_app.asar"
cp -R "$build/app.asar" "$build/app.asar.unpacked" "$resources/"

# Electron uses the executable name to distinguish development launches
# from installed applications when parsing command-line arguments.
mv "$app/Contents/MacOS/Electron" "$app/Contents/MacOS/$name"
plist="$app/Contents/Info.plist"
plutil -replace CFBundleExecutable -string "$name" "$plist"
plutil -replace CFBundleIdentifier -string io.github.flynx.ImageGrid "$plist"
plutil -replace CFBundleName -string "$name" "$plist"
plutil -replace CFBundleDisplayName -string "$name" "$plist"
plutil -replace CFBundleShortVersionString -string "${version%%[!0-9.]*}" "$plist"
plutil -replace CFBundleVersion -string "${version%%[!0-9.]*}" "$plist"
plutil -replace LSApplicationCategoryType -string public.app-category.photography "$plist"

# The distribution's plist refers to default_app.asar. Record our own
# header digest instead before sealing the application.
digest=$(node -p 'require("node:crypto").createHash("sha256")
    .update(require("@electron/asar").getRawHeader(process.argv[1]).headerString)
    .digest("hex")' "$resources/app.asar")
plutil -replace ElectronAsarIntegrity -json \
    "{\"Resources/app.asar\":{\"algorithm\":\"SHA256\",\"hash\":\"$digest\"}}" "$plist"
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"

case "$output" in
    "$build/"*.repack.zip)
        ditto -c -k --norsrc --noextattr "$stage" "$work/distribution.zip"
        mv "$work/distribution.zip" "$output"
        ;;
    "$build/"*.unpacked)
        if [[ -e "$output" ]]; then
            # Only replace an unpacked build from this rule.
            [[ ! -L "$output" && -f "$output/INFO" && -d "$output/$name.app" ]]
            mv "$output" "$work/previous"
        fi
        mv "$stage" "$output"
        ;;
    *) echo "Unexpected output path: $output" >&2; exit 1 ;;
esac
