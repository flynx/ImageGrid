# Desktop decisions

The goal is to keep a photographer’s existing ribbon editor running on Electron 45. The runtime changes, the isolation design and the distribution policy can be reviewed separately.

## [FIX] Keep Copy and CLI startup working

Electron 37 let the renderer write an image and a path directly through Electron’s clipboard module. That kept the operation in the window that knew the selection. Electron removed the renderer API in 44. [Copy](../features/app.js) now captures the selected path before decoding, renders the oriented image and writes PNG and plain text together through the Web Clipboard API. This preserves the selection if focus moves during decoding. The write is asynchronous and can fail if the window loses clipboard access.

The npm package can now fetch Electron on demand. Loading it unconditionally could turn a CLI operation into a desktop download. The Viewer loads the native API only under Electron. The [runtime notes](revision.md#runtime-migration) list the platform cost, including macOS 13 or later and loss of 32-bit desktop targets.

## [ARCH] Move the application into an isolated preload

The old page could call Node directly. That made it easy to add features using RequireJS and native image libraries, but also gave page scripts filesystem access. [The main process](../e.js) now loads a [generated page](../scripts/desktop-page.cjs) containing markup and styles. The [preload](../preload.js) runs the existing UI and image pipeline in a separate JavaScript context. Window controls accept requests from the main Viewer frame.

This design is a separate choice from the version upgrade. It avoids rewriting every image operation as a message. The preload still has Node privileges, shares the DOM and allows dynamic code generation for existing classes. Use trusted local content. Adding a browser bootstrap script now requires checking the desktop bootstrap too.

The browser registers the [image graph](../lib/components/ig-image-graph.js) as a custom element. The isolated world lacks that registry, so the desktop creates the same component locally and runs its initialization explicitly. That keeps graph code in one world but leaves two initialization paths to test.

## [FIX] Keep Help usable across that boundary

Inline links once called the page’s global editor. The isolated desktop page blocks inline handlers. [Help](../features/ui-widgets.js) now routes clicks through the dialog’s own viewer, limited to feature, action and source views. This adds routing code and keeps the page policy intact. The [packaged check](../scripts/smoke-desktop.cjs) follows all three links.

## [ARCH] [TWEAK] Package the matching native tools

Looking up Electron through the executable allowed local overrides, but could launch a GUI during a headless build. The [Makefile](../Makefile) reads the version from the lockfile and defaults to Node’s platform and architecture. Development runs still accept an override. The 64-bit check applies to desktop targets so [CLI and help targets](../test/desktop.test.js) remain reachable.

[Distribution checks](../scripts/check-dist.js) verify the runtime download and look for the matching sharp and libvips binaries outside ASAR. Keep npm optional dependencies enabled and build on the target architecture. The [Mac packager](../scripts/package-macos.sh) preserves framework links, updates the application identity and signs locally. Public distribution still needs a signing and notarization decision.

## [ARCH] Resolve files consistently in the CLI and the Viewer

Separate glob and cache packages supported older Node versions. Their pattern rules could treat brackets in a real directory name as wildcards. [Index discovery](../imagegrid/file.js) and the [directory browser](../lib/widget/browse-walk.js) now use Node facilities. The CLI uses Node’s compile cache and [storage](../features/store.js) checks for an actual window before choosing browser storage. This reduces the dependency set at the cost of a newer Node baseline. Keep the manifest and lock together. [Dependency notes](revision.md#dependencies) cover both EXIF parsers, sharp and the unused build tools removed here.

## [WORKFLOW] Decide when to build and publish

Manual builds limited runner use. They also uploaded to a fixed release. The proposed [workflow](../../.github/workflows/viewer-build.yml) runs read-only builds on pull requests and manual dispatch, launches each extracted ZIP and retains downloads for 30 days. Only a published release triggers the write-enabled upload to that release. A failed platform blocks that upload. The extra runner time and queue delays are the cost of checking three platforms. This policy is optional. The [local build instructions](build-review.md) work independently.
