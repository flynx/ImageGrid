#!/bin/bash
# Called by make dist. Keep framework symlinks intact across both ZIP operations.
set -eu
archive=$1 output=$2 build=$3 name=$4 version=$5
work=$(mktemp -d "$build/mac.XXXXXX")
trap 'rm -rf "$work"' EXIT
stage="$work/package"
ditto -x -k "$archive" "$stage"
mv "$stage/LICENSE" "$stage/LICENSE.electron"
cp LICENSE "$build/INFO" "$stage/"

app="$stage/$name.app"
contents="$app/Contents"
mv "$stage/Electron.app" "$app"
rm "$stage/version" "$contents/Resources/default_app.asar"
cp -R "$build/app.asar" "$build/app.asar.unpacked" "$contents/Resources/"

# Electron uses the executable name to decide whether the app is packaged.
mv "$contents/MacOS/Electron" "$contents/MacOS/$name"
plist="$contents/Info.plist"
for key in CFBundleExecutable CFBundleName CFBundleDisplayName; do
	plutil -replace "$key" -string "$name" "$plist"
done
plutil -replace CFBundleIdentifier -string io.github.flynx.ImageGrid "$plist"
for key in CFBundleVersion CFBundleShortVersionString; do
	plutil -replace "$key" -string "${version%%[!0-9.]*}" "$plist"
done

# Replace the digest of default_app.asar before signing the modified bundle.
digest=$(node -p 'require("crypto").createHash("sha256")
	.update(require("@electron/asar").getRawHeader(process.argv[1]).headerString)
	.digest("hex")' "$build/app.asar")
plutil -replace ElectronAsarIntegrity -json \
	"{\"Resources/app.asar\":{\"algorithm\":\"SHA256\",\"hash\":\"$digest\"}}" "$plist"

# Ad-hoc signing for local testing, without a Developer ID.
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
ditto -c -k --norsrc --noextattr "$stage" "$work/dist.zip"
mv "$work/dist.zip" "$output"
