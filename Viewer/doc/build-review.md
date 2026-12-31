# Build and test the desktop Viewer

## Try a downloaded build

Open the [review pull request](https://github.com/wotori/ImageGrid/pull/1) for the New Year builds. Select a successful workflow run under **Actions → Viewer build** and scroll to **Artifacts**. Sign in to GitHub to download an artifact. Test archives expire after 30 days. A maintainer can separately publish a release with persistent downloads.

Choose the ZIP for your operating system and CPU. The packaged Viewer includes its own runtime. You can try it without installing Node.js or cloning ImageGrid.

Before extracting the ZIP, compare its SHA-256 with the value beside its filename in the release’s `SHA256SUMS`. For a test build, use the hash shown in the build job summary. From the download directory, run the command for your platform.

| Platform | Command |
| --- | --- |
| macOS | `shasum -a 256 ImageGrid*.zip` |
| Windows PowerShell | `Get-FileHash -Algorithm SHA256 .\ImageGrid*.zip` |
| Linux | `sha256sum ImageGrid*.zip` |

If the values differ, stop and download a fresh copy. Extract the whole ZIP to a new folder. Keep the executable, resources and licenses together.

| Archive suffix | Start the Viewer |
| --- | --- |
| `darwin-arm64.zip` | On Apple Silicon, open `ImageGrid.Viewer.app` in Finder. |
| `win32-x64.zip` | Open `ig.exe` from the extracted directory. |
| `linux-x64.zip` | Run `./ig` in the extracted directory from a graphical session. |

The macOS build uses an ad-hoc signature for local testing. It has no Developer ID signature or Apple notarization. Gatekeeper may block downloaded builds. If that happens, use a local build from a trusted checkout. Leave the system security settings in place.

### A quick manual check

1. Put copies of three JPEGs in an empty folder. Open the Viewer and press **O**. Select the folder and choose **Load images**.
2. Select the middle photo, press **Shift + ↑** to lift it onto a new ribbon and save with **Ctrl + S**.
3. Reopen the saved index. The middle photo should still be alone on the top ribbon.
4. Export the ribbons to an empty folder. Look for three JPEGs in the exported tree, with the selected photo in its own ribbon. Check that the input photos are unchanged.

If a step fails, include the archive filename, the OS version, the contents of the extracted `INFO` file and the failed step in the report.

## Run from source

Use Bash, GNU Make, Git, Node.js 24 and npm. The current build tools require Node.js 22.12 or newer. For a full package, install `wget`, `zip` and Info-ZIP `unzip`. The system `sed` on macOS works. See [BUILD-NOTES](BUILD-NOTES) for platform prerequisites.

From a fresh checkout, run

```sh
cd Viewer
make check
npm ci
make dev
npm test
node ig.js --version
make run
```

Read the output of `make check` for missing tools. The first launch can download an Electron binary. Close the Viewer to return to the shell.

- `npm ci` installs the locked versions. Keep optional dependencies enabled so sharp can install its platform binaries.
- `make dev` generates `version.js` and adjusts the RequireJS loader in `node_modules`. Run it again after reinstalling packages. A checkout without `node_modules` invokes `npm ci` automatically.
- The Makefile reads the Electron version from `package-lock.json`. Make uses the project-local Electron and ASAR tools. To test a different runtime in development, use `make ELECTRON=/path/to/electron run`. The packaged runtime still follows the lockfile.

## Build and check an archive

Build on the target operating system and architecture. Use a fresh checkout for each platform. In `Viewer/`, run

```sh
make dist
node scripts/check-dist.js dist/*.zip
```

`make dist` creates a timestamped desktop archive. `make electron-dist` uses the Viewer version without a timestamp. Run the check on a single new ZIP if `dist/` also contains previous builds or a browser package.

The distribution build downloads the upstream Electron archive to `targets/` and verifies it against the checksums in the installed Electron package before packaging. A mismatch stops the build. Check the version and download source, then retry with a fresh cache. The archive check verifies ZIP integrity, the version in `INFO`, the executable, the licenses, the application archive and the platform-specific sharp and libvips files. Run the packaged app as a separate check.

## Exercise the packaged Viewer

The optional [desktop smoke test](../scripts/smoke-desktop.cjs) uses a temporary profile and synthetic images. Run it from `Viewer/` after extracting the ZIP. Pass the directory that contains `ImageGrid.Viewer.app`, `ig.exe` or `ig`. Install the test driver in a temporary directory, outside the project.

```sh
driver=$(mktemp -d)
npm install --prefix "$driver" --no-save --ignore-scripts --no-audit --no-fund playwright-core@1.66.1
export NODE_PATH="$driver/node_modules"
node scripts/smoke-desktop.cjs "/path/to/extracted/directory"
```

In Git Bash on Windows, set `NODE_PATH` with `export NODE_PATH="$(cygpath -w "$driver/node_modules")"` before running Node. On a headless Linux runner, run the final command under `xvfb-run -a`. The CI launch uses a temporary profile and disables Chromium sandboxing for this test process on Linux. Only run this check on a trusted build in an isolated environment.

The script checks that Electron is running the packaged app, uses its bundled sharp module to generate three JPEGs, uses **Shift + ↑**, **U** and **Shift + U** to move a frame, undo and redo, tags the frame, saves and reloads the index, then verifies three 160 × 120 exports. It repeats undo and redo with the platform shortcuts, cancels a close, then saves via **⌘S** on macOS or **Ctrl + S** on Linux and Windows. It also checks that slideshow pause follows window focus.

The test drops two disk-backed files with the same name alongside a text file. It checks the paths sent to the file manager and compares the exported JPEGs byte for byte after moving the source folder offline. The drop and focus events are synthetic. The test intercepts the shell call to avoid opening a file manager.

On GitHub-hosted runners it checks the PNG and the path in the real clipboard. Local runs leave your clipboard untouched. Any failed assertion exits with a nonzero status.

## Verify the macOS bundle

On macOS, both build modes stage a complete application bundle. To inspect it before compression, use `make electron-unpacked` and look in `build/*.unpacked/`. The following commands assume one newly built macOS ZIP in `dist/`.

```sh
folder="$(mktemp -d)/ImageGrid test"
ditto -x -k dist/*-darwin-*.zip "$folder"
codesign --verify --deep --strict "$folder/ImageGrid.Viewer.app"
open "$folder/ImageGrid.Viewer.app"
```

The Apple Silicon check used Node.js 24.19.0, npm 11.17.0, GNU Make 3.81 and system sed. The same three-photo exercise ran with Electron 37.10.3 and 45.8.3, the latter requiring macOS 13 or later. Each app ran outside the checkout with no external Node binary on its search path.

To repeat the exercise, use paths with spaces and non-ASCII characters. Generate previews, place one image on a second ribbon, add a tag, save and reopen the index. Export to an empty directory with the longest edge set to 160 pixels. Check that three previews and three resized JPEGs exist, the tag and both ribbons survive, and the originals are byte-for-byte unchanged. Close the window and activate the app again to check that it reopens.

## Long navigation run

Set `IG_SOAK_SECONDS=600` when running the desktop test to add a ten-minute
run on a generated 100,000-entry index. Every record references the same
JPEG. The test repeatedly jumps to distant positions, steps forward and
back, checks focus, and logs the image count, DOM size, post-GC JavaScript
heap and renderer RSS. It checks retained heap and DOM growth against the
midpoint of the run. This exercises the editor and metadata queue. Decoding
100,000 different RAW files or measuring physical display frame rate would
require a different workload.
