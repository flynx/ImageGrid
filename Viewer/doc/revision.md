# Reviewing the desktop revision

Start with the [three-photo exercise](build-review.md#a-quick-manual-check) on a copy. See [saving and recovery](index-guide.md) before opening an existing archive. The reference checkout is [fe8d8b1d](https://github.com/flynx/ImageGrid/tree/fe8d8b1d11816c80d56d6ff7675986b9b2486553).

## What to check first

| Reproduction on the reference checkout | Expected result in this revision | Regression tests |
| --- | --- | --- |
| Merge two cards with the same image ID. Mark one and bookmark the other. The bookmark can move to the wrong photo. | Both photos retain their own tags, paths and previews. Source data stays reusable. Open individual cards to edit named collections. Export the combined edit to a separate destination. | [Merge](../test/merge.test.js), [collections](../test/collections.test.js) |
| Block a save destination or truncate an image delta. A failure can still report success or leave a pending load. | An error identifies the failed file. Later edits stay dirty. A failed load attempts to restore the previous session. | [Storage](../test/storage.test.js), [disconnected drives](../test/sync.test.js) |
| Export with originals disabled or request a small preview. The wrong file can be copied. | No original or hard-linked alias is copied in preview-only mode. Resizing finishes before success. A failure leaves existing output recoverable. | [Export](../test/export.test.js) |
| Crop, jump to either end, move the only photo off a ribbon and undo. Focus can disappear and ribbon order can change. | Focus stays visible. Undo and redo retain the base ribbon, global order and named sorts. A move at the limit leaves undo history alone. | [Editor](../test/editor.test.js), [sorts](../test/sort.test.js) |
| Mark a frame, open metadata, then change focus while the read is pending. | The marks stay on the original. A readable XMP sidecar overrides matching embedded fields. A broken sidecar leaves embedded data usable. A failed full read preserves the partial cache. | [Metadata](../test/metadata.test.js) |
| Ask the CLI for help, list nested indexes and update an existing shoot twice. | Help is read-only. Errors set the exit status. Repeated updates keep the original selection and add new files once. | [CLI](../test/cli.test.js) |

## Mirrored photographs

Earlier builds displayed and exported a horizontal flip as a vertical one and vice versa. The Viewer, clipboard and resized ribbon exports now agree with EXIF mirroring. This changes how an existing single-axis flip looks. Check photographs that were manually flipped to compensate. The index values and original file bytes are unchanged. Resized ribbon exports that bake a transform into the pixels reset the output orientation to 1. The [pixel test](../test/export.test.js) covers all eight EXIF orientations.

## Disk compatibility and rollback

[Format tests](../test/formats.test.js) cover the 147-photo Gen1 sample, 1.0, numeric 2.0 ribbons, 3.0 tags, 3.1, the historical `varsion` spelling and loose image lists. An explicit unknown version fails before conversion. This remains a 3.1 writer. These fixtures cannot establish compatibility with every historical archive.

A save stages its files in `.saving-<timestamp>`. The reader detects interrupted publication. A normal write failure rolls back the files published by that attempt. This does not guarantee recovery from hardware failure. A previous Viewer cannot detect the staging marker. Restoring a dirty in-memory session also requires room for a copy of that session.

Two generated shoots were opened by both versions in fresh Node processes. The checks compared tags, bookmarks, order, ribbons, focus, rotation, historical states and source bytes. New filenames include milliseconds. Old software can sort its own later edit before the new base if both programs write in the same second. Use one writer and a verified backup. To roll back, start the original checkout with its own locked dependencies and open an untouched copy. Keep the complete newer index separately.

## Runtime migration

The reference lock selected Electron 37.10.3. The new lock selects 45.8.3. The [upstream change list](https://github.com/electron/electron/blob/v45.8.3/docs/breaking-changes.md) informed this review. Execution checks used the endpoints, with intermediate versions reviewed from the API changes.

| Electron | Impact on this Viewer |
| --- | --- |
| 38 | macOS 11 support ended. The launcher does not use the removed Ozone or original desktop environment variables. |
| 39 | No desktop capture, shared textures or host rules in the main window. The Viewer uses its own dialogs. |
| 40 | Renderer clipboard access was deprecated. [Copy](../features/app.js) writes one PNG and its path through the Web Clipboard API. |
| 41 | The in-app directory browser handles hidden files. There is no dependency on the PDF or cookie event changes. |
| 42 | The npm package downloads Electron on demand. A CLI-only invocation avoids loading the desktop runtime. Packaging verifies the runtime archive against its pinned checksums. |
| 43 | The Viewer uses a frameless window and its own file picker. Copy encodes a canvas PNG without relying on `NativeImage.toBitmap()`. |
| 44 | The renderer clipboard module is gone. The hosted test reads back the new async main-process clipboard. macOS 13 or later is required. Windows ia32 and Linux armv7l are no longer targets. |
| 45 | The main window has no sandboxed preload or subframe worker dependency. Native sharp binaries live outside ASAR. Verify the unpacked bundle and its actual launch. |

### Dependencies

- `sharp` 0.34.5 → 0.35.6 handles image processing. The ZIP check matches its versioned native module and libvips. `exif-reader` 1.2.0 remains the active parser. `exifreader` 4.33.1 → 4.60.1 is checked separately against the same rotated JPEG.
- Node provides directory matching and the CLI compile cache. This removes direct `glob`, `wildglob` and `v8-compile-cache` dependencies. Directory names with brackets are literal. The build tool `@electron/asar` 3.4.1 still brings older development-only packages, including glob 7.
- `fs-extra` 11.3.2 → 11.4.1 handles file operations. Existing `ig-*` packages and RequireJS use bounded ranges, with exact installs from the lock. Keep the RequireJS shebang patch in `make dev`.
- The build uses platform binaries supplied by sharp. Neither `@electron/rebuild` nor `rcedit` was called by the packaging rules. Restore the matching manifest and lock together if reverting dependency changes.

## Measurements

Run `node scripts/benchmark.cjs /path/to/old/Viewer /path/to/new/Viewer` after setting up both checkouts. On macOS arm64 with Node 24.19.0, each cell below is the median of three fresh processes in milliseconds for 100,000 synthetic records. These measurements exclude image decoding.

| Operation | Reference | Revision |
| --- | ---: | ---: |
| Decode a synthetic index | 178.691 | 160.153 |
| 1,000 adjacent navigation actions | 8.119 | 8.909 |
| Jump to one visible endpoint | 0.887 | 0.038 |
| Merge two halves | 70.523 | 73.133 |

Endpoint jumps now use the visible ribbon edges. The merge copies nested photo information so later preview edits cannot change the source. It costs a little more time. In a separate Electron test, 1,000 and 10,000 copies of a single JPEG both settled at 70 rendered photo elements after navigation. That checks viewport rendering only.

## Remaining work

A review of the reference tree counted 46 `BUG` and six `ASAP` lines among 2,657 marked lines in the Viewer, build, archive and utility sources. Many are questions or ideas. The table groups those 52 priority lines by their original files. The [feature sets](../features/meta.js) matter here. [ui.js](../ui.js) starts the testing, demo and experimental features, while [ig.js](../ig.js) starts the command-line set. Some renderers and examples have separate entry points.

| Reference area | Decision |
| --- | --- |
| `app.js`, `base.js`, `ui.js`, `file.js` | Cover startup, native fullscreen, undo, focus and glob completion. Keep crop insertion order, animation, configuration shadowing and repeat acceleration as separate reproductions. Physical multi-monitor switching and GNOME focus transitions need manual testing. |
| `filesystem.js`, `sharp.js`, `metadata.js` | Cover save results, preview selection, copy limits, resize failures and marks. Review export preset history, transforming copied previews and backup retention separately. |
| `images.js`, `ribbons.js`, `tags.js` | Keep explicit tests for orientation, remapping and tag reload. Clearing arbitrary orientations and replacing an existing rendered ID need dedicated fixtures. |
| `layout.css`, `ribbons.css`, `ig-image-graph.js` | Preserve the layout workarounds. The optional graph needs EXIF-oriented pixel comparisons. |
| `examples.js`, `ui-legacy.js`, Preact and VDOM renderers | Defer debug dialogs, panning, clickable conflicts and bounds indicators to those specific renderers. |
| `transform.js`, `browse-walk.js`, `browse.html`, `browse2.js` | Native directory enumeration is covered by CLI and desktop exercises. Alias clearing, nested dialogs, traversability and multi-mode widget behavior need isolated widget tests. |
| `process-archive.sh` | The duplicate-name warning is reproducible. See the [archive checks](#archive-checks) below before using those scripts. |

### Isolation and feature decisions

The desktop page has no Node integration. [Preload](../preload.js) runs the existing UI and native image pipeline in Electron’s isolated world. No JavaScript API is exposed to the page. A generated desktop document excludes browser scripts. Its policy blocks script elements and event attributes. The legacy object constructor still needs string compilation. Navigation, new windows and embedded webviews are blocked. The preload is **unsandboxed** and shares the DOM. Keep using trusted local material. [The main process](../e.js) now checks the requesting window and main frame for window controls and the discard confirmation. The latter is a small example of a fixed operation whose text and buttons belong to the main process. It passes a boolean back and accepts no command or file path.

| Operation today | Boundary and further hardening |
| --- | --- |
| [Window controls, splash and developer tools](../e.js) use main-process listeners. | Keep one method per operation. Reject other windows and child frames. [Window tests](../test/desktop.test.js) cover the sender checks and stale splash callbacks. |
| [Drop](../features/ui-drag-n-drop.js) resolves local files in the renderer. [Reveal and copy](../features/app.js) use the shell and clipboard. | Resolve a dropped file in preload and return a handle. Reveal the associated file by handle. Keep clipboard writes tied to a user action. |
| [Index reads and writes](../imagegrid/file.js) use Node filesystem access. | Scope a session to a selected directory. Expose history, load and save separately. Preserve staging, dated reads, retry and offline-drive errors. |
| [Resize and preview](../features/sharp.js) load a native module. | Give a worker the selected source and output handles, with explicit size and orientation options. Verify the resulting pixels and error propagation. |
| [External editors](../features/external-editor.js) interpolate a path into a configured shell command. | Use an approved editor and an argument array in the main process. Review existing command templates before changing profile compatibility. |

The [packaged test](../scripts/smoke-desktop.cjs) asserts isolation in the page, then drives the editor through a test-only main-process handle. To isolate the entire renderer process in a sandbox, the filesystem, CLI and native image modules would have to move to separate processes.

### Which features would help an editor?

| Workflow | Available today | Gap and suggested check |
| --- | --- | --- |
| Return to three picks from a shoot | [Save a collection](../features/collections.js) from the current view, a crop or the base. | Reuse that action. A saved shortlist should reopen with its original three frames even when the main sequence changes. |
| Compare two sequences of the same picks | [Named orders](../features/sort.js) store image IDs. Loading an order skips removed frames and appends new ones. | Make the existing actions easier to find. Test switching between print and web sequences after adding one frame. |
| Hand a laptop to a client | [The preview feature set](../features/meta.js) disables editing and collections. Cropping and temporary marks need their own policy. | Let the client browse, narrow the selection and mark picks. Check the archive is byte-identical after closing the session. |
| Keep a left-handed keyboard layout | [Bindings](../features/keyboard.js) can be edited and reset within a session. | Decide how to store per-profile overrides. A restart should preserve the custom keys and still pick up new defaults. |
| Compare cards by folder | [File drop](../features/ui-drag-n-drop.js) loads an ordered list of photos. | Define how nested folders and empty directories map to ribbons. Test two cards with duplicate filenames and a stable order on reopen. |
| Compare camera settings | [Metadata](../features/metadata.js) already uses `metadata-field-order`. | Try a preset putting shutter speed, aperture and ISO first. Verify missing fields and unlisted tags remain accessible. |

**First question for the maintainer** — should temporary client picks disappear on close, or should the client be able to export a list to a separate file? This decision determines how a read-only review session can work without changing the source archive.

## Archive checks

The archive scripts travel with each drive. These checks cover the templates at `fe8d8b1d`. They ran in an isolated macOS directory using generated files, Bash 3.2 and ExifTool 13.55. All eight shell scripts passed `bash -n`. The archive tools are unchanged.

| Scenario | Observation | Suggested acceptance test |
| --- | --- | --- |
| [Two cards, separate indexes](https://github.com/flynx/ImageGrid/blob/fe8d8b1d11816c80d56d6ff7675986b9b2486553/Archive/media/img/my/work/process-archive.sh#L329-L349) | Each card had a different generated `IMG_0001.jpg` under `preview (RAW)`. With extraction and resizing skipped, the script called the revised `ig init`. `ig info` read one image per card. Both JPEGs stayed byte-identical. | Repeat with an edited selection and verify a second import preserves the edit. |
| [Working directory](https://github.com/flynx/ImageGrid/blob/fe8d8b1d11816c80d56d6ff7675986b9b2486553/Archive/media/img/my/work/process-archive.sh#L268) | A relative root worked. For an absolute root the script prefixed `./`, failed to change directories, then called a logging stand-in for `ig` in the caller’s directory and returned 0. | Resolve the requested root once. A missing root must stop processing before any write. |
| [Shared preview names](https://github.com/flynx/ImageGrid/blob/fe8d8b1d11816c80d56d6ff7675986b9b2486553/Archive/media/img/my/work/process-archive.sh#L279-L325) | macOS `cp` rejected `--backup=t`. The script still returned 0. In a separate fixture with `IMG.jpg`, `IMG.jpg.~1~` and an existing `IMG_1.jpg`, the rename loop replaced the third file. Combining `--skip-all` with `--common-previews` still ran this step. | Stop after copy errors. Preserve all three files and their source associations across two runs. Check GNU and BSD tools separately. |
| [Missing embedded preview](https://github.com/flynx/ImageGrid/blob/fe8d8b1d11816c80d56d6ff7675986b9b2486553/Archive/media/img/my/work/process-archive.sh#L134-L164) | A generated TIFF containing a JPEG preview produced both JPEG and JSON. An uncompressed TIFF with neither preview tag produced only JSON. ExifTool reported the missing JPEG and the script returned 0. These TIFFs exercise the extraction branches only. | Report missing previews by source file, distinguish partial success, then test a representative camera RAW before choosing a fallback. |
| [Interrupted transfer](https://github.com/flynx/ImageGrid/blob/fe8d8b1d11816c80d56d6ff7675986b9b2486553/Archive/media/img/my/work/sync-flash.sh#L319-L394) | Source review only. The copy step prints completion without testing the copy exit code. Verification defaults to off. A resumable log remains a [TODO](https://github.com/flynx/ImageGrid/blob/fe8d8b1d11816c80d56d6ff7675986b9b2486553/Archive/media/img/my/work/sync-flash.sh#L3-L7). | Simulate a failed second card. Delay downstream processing until the copy is verified. Resume into the same shoot without duplicating the first card. |

The [README example](https://github.com/flynx/ImageGrid/blob/fe8d8b1d11816c80d56d6ff7675986b9b2486553/Archive/README.md#L57-L73) calls `sync-archive.sh`. The shipped file is `sync-flash.sh`. The [EXIF updater](https://github.com/flynx/ImageGrid/blob/fe8d8b1d11816c80d56d6ff7675986b9b2486553/Archive/media/img/my/work/update-exif.sh#L67-L79) also uses `exiv2`. The [PSD lookup](https://github.com/flynx/ImageGrid/blob/fe8d8b1d11816c80d56d6ff7675986b9b2486553/misc/scripts/getpsdpaths#L3-L8) assumes a specific mount root. [img2anim](https://github.com/flynx/ImageGrid/blob/fe8d8b1d11816c80d56d6ff7675986b9b2486553/misc/scripts/img2anim#L8-L13) printed the planned commands with `DRY_RUN=1`, left the test palette untouched and exited 1.

The checks used no real media. We did not run the transfer, compression, snapshot, EXIF updater or PSD lookup scripts, or encode any video. Linux filesystem behavior, interrupted transfers and camera RAW decoding remain untested.
