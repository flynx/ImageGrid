# Changelog

[Current revision](#current-revision) · [Version history](#version-history) · [Project timeline](#project-timeline)

This is a selection of changes from Git history. Dates follow the author date of the linked commit. A version marks a change in the Viewer package. Several features can land between version changes, and only some builds were published.

## Current revision

### Unreleased · Archive and selection fixes · 2026-12-31

These fixes follow the `v4.0.16a` review build. Use the commit in the ZIP’s `INFO` file to identify a build. The earlier tagged ZIPs lack the fixes below.

- Restore a ribbon emptied by a vertical move next to its original neighbour. Redo returns the photo to its intended ribbon even after an import. [`c6253b5e`](https://github.com/wotori/ImageGrid/commit/c6253b5e3cba5ef83cadfc6a1f7040dbc11b8079)
- Keep the expected card receipts across interactive prompts. Stop if an open shoot disappears or another shoot replaces it. [`0909c916`](https://github.com/wotori/ImageGrid/commit/0909c9161813e34793dbc5351be0e2bebdfd35cb)
- Add imported frames to the active collection and ALL without replacing hidden edits. Protect every source index from Clean target. [`8e18a31c`](https://github.com/wotori/ImageGrid/commit/8e18a31cb05ae2855542f0e42f94210424cc8037)
- Keep newly imported ribbons in place when undoing and replaying earlier horizontal moves. [`a437771c`](https://github.com/wotori/ImageGrid/commit/a437771cefced152df2376fd385438e7f71a66f1)
- Report a blocked Client review to scripts as well as the photographer. [`3203602a`](https://github.com/wotori/ImageGrid/commit/3203602a7cbb74f1ca0340946754166844d3253f)
- Let background EXIF reads finish after Save without asking to discard an unchanged edit. Cache each photo once per concurrent read and keep full sidecar metadata. [`8886210b`](https://github.com/wotori/ImageGrid/commit/8886210baf3c288e3eb406650e32efd570517eb1)
- Pause playback when the native window is already inactive and resume on activation. Respect the pause-on-blur setting. [`6553a8c1`](https://github.com/wotori/ImageGrid/commit/6553a8c10f3d2c8b96927032c696aa9aabfe4f8a)
- Check the originals before starting Client review and preserve the original file attributes when refreshing older metadata. [`a356341d`](https://github.com/wotori/ImageGrid/commit/a356341d48649546aaff38cb6a4b0bfcc8f7d0e7)
- Keep recovery snapshots separate from the active edit and retain changes made by save listeners. [`2a8cbdf3`](https://github.com/wotori/ImageGrid/commit/2a8cbdf324f65f9e03d05e10614ec4a3ce6c480b)
- Check the indexed original before resizing, copying or exporting a selection, including photos without previews. Keep the existing ID for a case-only rename when both names resolve to the same file. [`d856c835`](https://github.com/wotori/ImageGrid/commit/d856c8353d6fa01de078a1f895d11e9e8474149c)
- Give photos added above or below the current ribbon their own IDs. Frames from different cards can share a filename without sharing a tag or preview. [`2680aede`](https://github.com/wotori/ImageGrid/commit/2680aede67daf3cea35ef92b8c3499441d779277)
- Verify every card after the last interactive confirmation. A missing shoot stops `--multi --last` before it can create a partial archive. [`3a0173db`](https://github.com/wotori/ImageGrid/commit/3a0173dbc6c44da3638460560d9c87d04c5a56cb)
- Keep ribbon moves, order reversals and base ribbon changes inside their crop when undoing or redoing an edit. [`a1b5132b`](https://github.com/wotori/ImageGrid/commit/a1b5132bac9489c6a51945a4560fbb271d821009)
- Keep newly added files separate from the previews and client selections of removed photos, even when the filenames match. Directory sync checks saved collections before removing entries. [`2a2a0f3c`](https://github.com/wotori/ImageGrid/commit/2a2a0f3c6487a6604b7065a0adca28e58e056247)
- Verify earlier card copies and receipts before accepting the last card. [`8010456a`](https://github.com/wotori/ImageGrid/commit/8010456ac7e91961e12f3a40a363432e1e2d086a)
- Check the original’s saved size and modification time before reusing a cached preview during sync, export or clipboard copy. See [how to handle a changed original](Viewer/doc/index-guide.md#add-photos-and-check-replacements).
- Export a selection without passing hidden photos’ tags, marks or bookmarks to another card. Rescanning previews keeps the original path, even when a nested shoot uses the same filenames. Directory synchronization keeps named sorts and removes obsolete tag assignments. [`dbf2842b`](https://github.com/wotori/ImageGrid/commit/dbf2842bec04d8247bb22cbaa53d344beac1a4ae)
- Keep Undo and Redo within their ribbon views. Save named and manual orders in their own collections. Restoring an earlier edit clears collections and orders that were added later. [`bcbecc6a`](https://github.com/wotori/ImageGrid/commit/bcbecc6ab0dea0e2c31a6f2dad9955a032967313) [`f1329580`](https://github.com/wotori/ImageGrid/commit/f1329580a96cb8f70146176956be6d9900b4d360)
- Preserve a multi-card shoot across midnight, block indexing during an incomplete transfer and keep interrupted copies separate on retry. Check embedded previews against the source before reusing them. See the [transfer and recovery instructions](Archive/README.md). [`b28a4554`](https://github.com/wotori/ImageGrid/commit/b28a4554d5b417e4a909084bbe9b0de555eaec75)
- Wait for generated previews before saving a CLI index and prevent automatic preview creation during `ig repair --ro`. [`14834a2f`](https://github.com/wotori/ImageGrid/commit/14834a2f87cf1cb7f1076d914da6002847e8b613)
- Copy the correct pixels for filenames containing `%` and `#`. Warn before discarding a new sort or photo comment, even with no undo history. [`8d80b012`](https://github.com/wotori/ImageGrid/commit/8d80b01236adedca0cac3105d62134c649f18aae)

### 4.0.16a · 2026-12-31 · In review

[Review the changes](https://github.com/wotori/ImageGrid/pull/1) · [Build the Viewer](Viewer/doc/build-review.md) · [Back up and recover an index](Viewer/doc/index-guide.md)

**Try this build on a copy of a shoot.** The index format stays at `3.1`. Keep the original cards and a separate backup. Use one writer at a time.

#### Added

- Open **File → Client review** to let someone pick frames with Space and copy a list of filenames. Closing the review clears the temporary picks and leaves the edit intact. [`f7b5112b`](https://github.com/wotori/ImageGrid/commit/f7b5112b9f5d9e94229b3b9c0abcdfa5e199a086)
- Use Command on macOS to save, undo, redo and copy. [`f5443f62`](https://github.com/wotori/ImageGrid/commit/f5443f62ab723171dbbf10ac7f9bb7cafe4100bf)
- Build and test the packaged app for macOS on Apple Silicon, Windows x64 and Linux x64. The macOS review build has an ad hoc signature and no notarization. [`270762e8`](https://github.com/wotori/ImageGrid/commit/270762e8659250bd72c99aa476ee227e36a3d2fe) [`61296ca8`](https://github.com/wotori/ImageGrid/commit/61296ca88a7fed4c1d0a790651914cd12ef46435)

#### Changed

- Moved the desktop app from Electron 37 to 45.8.3 and isolated page scripts from Node and native image access. [`1618efd1`](https://github.com/wotori/ImageGrid/commit/1618efd14c5ed8148797ccc067313ce08dd72542) [`3883865d`](https://github.com/wotori/ImageGrid/commit/3883865da980a3e337940966bc40baddfcd87187)
- The [archive scripts](Archive/README.md) verify card transfers before processing. Interrupted transfers can resume. Keep the preview logs with the shoot so two photos with the same filename can have distinct previews. [`89885541`](https://github.com/wotori/ImageGrid/commit/89885541d2c4f32f0c7a2563f990139af6d84350) [`8270b407`](https://github.com/wotori/ImageGrid/commit/8270b407234893df8835be8ed6ad7eb92d31db30)
- The CLI opens the existing index on update, waits for collection exports and accepts a collection title or ID. [`4d167b98`](https://github.com/wotori/ImageGrid/commit/4d167b980e5d4d28c1e8e0cce848ac96cf76062a) [`2d835d52`](https://github.com/wotori/ImageGrid/commit/2d835d528d9db3102e72d0001007bd2780255720)

#### Fixed

- Move a frame horizontally, save and reopen without losing the order. The reader also accepts older indexes whose first named sort order was saved as a delta. [`e1110ede`](https://github.com/wotori/ImageGrid/commit/e1110ede53f7a510d1ad13ee3b8734458f8407cd)
- Recover pending edits after a failed load. Restore unopened collections at the selected point in history and wait for an initial save before saving again. Closing the app checks for unsaved collections and named orders. [`547c7fef`](https://github.com/wotori/ImageGrid/commit/547c7fefdb4646fb5b7e51a504fa6748d3bc3a4a) [`236d76bc`](https://github.com/wotori/ImageGrid/commit/236d76bc685122fc8a60b17433332df1d26d597a) [`d185da28`](https://github.com/wotori/ImageGrid/commit/d185da28e85db56b4b281a4de6250beaf814ea18)
- Keep the correct photo, tags and previews together when two cards use the same image ID. Stop a scan if the active archive changes. [`0153a2b8`](https://github.com/wotori/ImageGrid/commit/0153a2b862779615026d9dc28739d4778d31e739) [`52db5c0f`](https://github.com/wotori/ImageGrid/commit/52db5c0fe0ebe5dd415cd25dfc5bdc0f444e7376)
- Protect source and working folders during clean export, including case aliases. Check preview dimensions against the size limit and interrupt the export if the edit changes. [`e9f8f0c2`](https://github.com/wotori/ImageGrid/commit/e9f8f0c21da92c60e858dadfe0ba0f31e1d8a24a)
- Restore sequence, ribbon and focus on undo. Keep files with matching names distinct after drag and drop. [`9f534513`](https://github.com/wotori/ImageGrid/commit/9f534513aa8cb862b69e1fddf00372e0a9c34344) [`ea54993d`](https://github.com/wotori/ImageGrid/commit/ea54993d489cd63c1cb16216acc41caeae8bd579) [`eb7375cb`](https://github.com/wotori/ImageGrid/commit/eb7375cb393b5f269fff907d98ba949501d4bb92)

## Version history

### Counting from the Gen4 prototype

The first [Gen4 UI prototype](https://github.com/flynx/ImageGrid/commit/a458b592e7fa7fabf59139ec3cbb5bab1a87acce) appeared on 20 July 2014. By the [review build](https://github.com/wotori/ImageGrid/commit/1116387fa0c3623a8c8541f5a830c40f88ec31ab), the repository had accumulated **4,000 commits** since that prototype, including the prototype itself. Another 1,279 commits predate it.

To reproduce the count in a full clone, include the prototype by starting at its parent. The count includes work on archive scripts, documentation and merged branches. Pair the count with a commit ID to identify a specific build.

```sh
git rev-list --count 'a458b592^..1116387f'
```

### Viewer package numbers

The early desktop prototype used `0.0.1`. The fourth-generation Viewer adopted `4.0.0a` in 2016. Each version incremented the final number and kept the `a` suffix, so `4.0.16a` follows `4.0.15a`. The app version comes from [Viewer/package.json](Viewer/package.json). The [index format](Viewer/imagegrid/data.js) has its own version.

### How much changed between version numbers?

The first numbered Gen4 period spans **2,648 commits**, including the change that set `4.0.0a` and the 2,647 commits before `4.0.1a`. During that stretch, ImageGrid gained an Electron runtime, persistent collections, tag queries and the ability to turn camera ratings into ribbons.

The **Commits** column counts all repository changes from the version commit through the parent of the next one, including merges. For the last upstream version it stops at [`fe8d8b1d`](https://github.com/flynx/ImageGrid/commit/fe8d8b1d11816c80d56d6ff7675986b9b2486553). The early `0.0.1` prototype predates this series.

| Version | Date | Commits | Change at the version commit | Git |
| --- | --- | ---: | --- | --- |
| 4.0.15a | 2026-10-11 | 3 | Reworked index loading and merging to handle duplicate image IDs. | [`23d43318`](https://github.com/flynx/ImageGrid/commit/23d4331881481f3988db18c47ae5f0aaca0a23e5) |
| 4.0.14a | 2026-10-11 | 1 | Corrected duplicate removal in lists that contain empty positions. | [`054c5a2d`](https://github.com/flynx/ImageGrid/commit/054c5a2d2e3fadf7c42e380c2e8a345a3e3babc3) |
| 4.0.13a | 2025-04-07 | 80 | Kept export history entries unique. | [`06244ddb`](https://github.com/flynx/ImageGrid/commit/06244ddbbea4d9a396183cfbfe607fc4a678257a) |
| 4.0.12a | 2025-04-07 | 1 | Added an option to export the current photograph. | [`42ead168`](https://github.com/flynx/ImageGrid/commit/42ead16808fdd000f220c505686374610bb39c6f) |
| 4.0.11a | 2024-06-27 | 28 | Read XMP sidecar files when loading full metadata. | [`ebb6d282`](https://github.com/flynx/ImageGrid/commit/ebb6d282f133341d8c21e071eca736ea45692617) |
| 4.0.10a | 2023-08-29 | 50 | Corrected extension detection when formatting a nonempty filename. | [`b8f46586`](https://github.com/flynx/ImageGrid/commit/b8f46586b5ed6c56dbfaa76d829e8dfa2351aea5) |
| 4.0.9a | 2023-08-29 | 1 | Fixed the list of index files used to group changes by date. | [`94794f07`](https://github.com/flynx/ImageGrid/commit/94794f0743467ee23e3be5797b77c941ae326dbf) |
| 4.0.8a | 2023-05-12 | 49 | Updated theme colors for the Viewer and its dialogs. | [`bc77ed03`](https://github.com/flynx/ImageGrid/commit/bc77ed039f1aa8ef008c08cfb36e78b756e7ff21) |
| 4.0.7a | 2023-05-08 | 9 | Completed the migration to the newer glob file matcher. | [`3fd43123`](https://github.com/flynx/ImageGrid/commit/3fd43123ba32cbb2762c2ef9f3cab490128c6f2a) |
| 4.0.6a | 2023-01-29 | 17 | Improved scripting support in the `ig` interactive shell. | [`cdd6689f`](https://github.com/flynx/ImageGrid/commit/cdd6689f22fb28bac7c309254d92aff2eb483fff) |
| 4.0.5a | 2023-01-28 | 3 | Updated the version after the CLI gained collection support. | [`bcf3cf27`](https://github.com/flynx/ImageGrid/commit/bcf3cf2741bd968b06216ff947bc7788d86762ed) |
| 4.0.4a | 2022-02-17 | 94 | Reworked the action journal behind undo and redo. | [`17ca0513`](https://github.com/flynx/ImageGrid/commit/17ca051367da83b81f18172182d8663d2900aa98) |
| 4.0.3a | 2022-02-07 | 19 | Updated the version after changes to the journal. | [`a3ccb3a6`](https://github.com/flynx/ImageGrid/commit/a3ccb3a65a18fcb01289011d486b626bc5c022f1) |
| 4.0.2a | 2022-01-31 | 18 | Adjusted crop and collection buttons in single-image and slideshow views. | [`85a382df`](https://github.com/flynx/ImageGrid/commit/85a382dfafd816def26af5cdfe8860ba934257f9) |
| 4.0.1a | 2022-01-28 | 7 | Made the package version flow through to generated files. | [`1ef85957`](https://github.com/flynx/ImageGrid/commit/1ef859573e08be7c87f12037bd5187e6a991672a) |
| 4.0.0a | 2016-05-29 | 2,648 | Adopted the fourth-generation Viewer version in the former `ui (gen4)` directory. | [`803cbb84`](https://github.com/flynx/ImageGrid/commit/803cbb84a54d821ef4bdf5952369fe078c0a978e) |
| 0.0.1 | 2013-06-08 | — | Added early node-webkit support to the desktop viewer. | [`c3cb62f9`](https://github.com/flynx/ImageGrid/commit/c3cb62f9befbdee4a4f46a673200b971f1852107) |

## Project timeline

The table counts repository commits by author year through [`1116387f`](https://github.com/wotori/ImageGrid/commit/1116387fa0c3623a8c8541f5a830c40f88ec31ab), including merges. Follow a year to see selected changes with their exact dates. An early prototype can precede its equivalent in the current Viewer by several years.

| Year | Commits | Selected changes |
| --- | ---: | --- |
| [2011](#2011) | 40 | Tags and indexing |
| [2012](#2012) | 310 | The first ribbons |
| [2013](#2013) | 730 | Marking, slideshows and archive import |
| [2014](#2014) | 445 | The Gen4 prototype |
| [2015](#2015) | 290 | Actions and multiple indexes |
| [2016](#2016) | 578 | Save history and preview limits |
| [2017](#2017) | 717 | Collections and Electron |
| [2018](#2018) | 451 | Tag queries and index format 3.1 |
| [2019](#2019) | 722 | Export patterns and virtual blocks |
| [2020](#2020) | 408 | Ratings, sorting and the new repository layout |
| [2021](#2021) | 108 | Index checks and metadata |
| [2022](#2022) | 130 | Undo and desktop integration |
| [2023](#2023) | 104 | Command-line workflows |
| [2024](#2024) | 56 | Card verification and XMP |
| [2025](#2025) | 97 | Single-photo export and packaging |
| [2026](#2026) | 93 | Merging archives and reviewing selections |

### 2011

| Date | Milestone | Git |
| --- | --- | --- |
| 2011-09-23 | Started the repository. | [`3a75276f`](https://github.com/flynx/ImageGrid/commit/3a75276f0aec1a00d668b83fa2dc22e67d8f3bc5) |
| 2011-10-04 | Added related-tag lookup to the Python tag model. | [`48574cee`](https://github.com/flynx/ImageGrid/commit/48574cee03a8f6cc26441122eaef0b0ee0dba40c) |
| 2011-11-03 | Began work on indexing. | [`ebd2865f`](https://github.com/flynx/ImageGrid/commit/ebd2865fed9f5172c95d3535ff2a0f6b2cdf8564) |
| 2011-12-13 | Added a 20,000-item test case and an index with variable depth. | [`ce698aa3`](https://github.com/flynx/ImageGrid/commit/ce698aa3498ea52b9bfe51189ef7b08e5c0a939c) |

### 2012

| Date | Milestone | Git |
| --- | --- | --- |
| 2012-06-06 | Introduced single-image and ribbon views. | [`59e40352`](https://github.com/flynx/ImageGrid/commit/59e40352917efdae69998568cd041f20b399dfc2) |
| 2012-06-08 | Added an image loader to the ribbon viewer. | [`5a4a7ceb`](https://github.com/flynx/ImageGrid/commit/5a4a7ceb0557c2ac175f07a39a50411fd18563bd) |
| 2012-07-31 | Aligned adjacent ribbons to follow a sequence. | [`d51f567a`](https://github.com/flynx/ImageGrid/commit/d51f567a15600cbd8ece1e9972b36f6fcb78e7f0) |
| 2012-08-29 | Added an undo action. | [`73a9c6f2`](https://github.com/flynx/ImageGrid/commit/73a9c6f2daf08b06f7272d4a180f53ac5c5e7219) |
| 2012-08-30 | Added automatic saving of viewer state. | [`7db1d325`](https://github.com/flynx/ImageGrid/commit/7db1d3257045d223a7f38cb062006fed1aa96626) |
| 2012-09-04 | Loaded images as needed. | [`85a959e8`](https://github.com/flynx/ImageGrid/commit/85a959e87ebf5fb75df45af8f538e0df477abbb0) |
| 2012-10-04 | Saved viewer state to disk in the CEF build. | [`12aba7b1`](https://github.com/flynx/ImageGrid/commit/12aba7b102470ab55dc4e4667ce0e766991b36cb) |

### 2013

| Date | Milestone | Git |
| --- | --- | --- |
| 2013-04-26 | Introduced the third-generation UI. | [`00151937`](https://github.com/flynx/ImageGrid/commit/00151937ffa3ccb67c95cff4a9749982a325b419) |
| 2013-04-29 | Added marking by ribbon or block. | [`06219a44`](https://github.com/flynx/ImageGrid/commit/06219a44cf00fb15f6ffb1cddaa10ba128f197a1) |
| 2013-06-01 | Added slideshow mode. | [`cf0b7ad7`](https://github.com/flynx/ImageGrid/commit/cf0b7ad7fc803e80a7bcc07dda59995830b180b1) |
| 2013-06-13 | Began loading RAW directories and saving their state. | [`fa72c0b4`](https://github.com/flynx/ImageGrid/commit/fa72c0b46616395b7ec38d358a03c0c94488fe8e) |
| 2013-06-21 | Added a visual export interface. | [`154802c3`](https://github.com/flynx/ImageGrid/commit/154802c314dc4edb64910c2c28ea4ef4b1ef85d9) |
| 2013-06-28 | Added the archive directory generator in `process-archive.sh`. | [`f590f4f5`](https://github.com/flynx/ImageGrid/commit/f590f4f54f9b2768206c2a316c6cd91c1896dbeb) |
| 2013-11-07 | Let the export dialog write just the visible photograph in single-image view. | [`8bc1076a`](https://github.com/flynx/ImageGrid/commit/8bc1076a03e662533e21245113ad799a62728dae) |
| 2013-11-25 | Saved browsing history locally and exposed it in the UI. | [`c9d0a17f`](https://github.com/flynx/ImageGrid/commit/c9d0a17f431aa8316d73a23cf63867b76f02b3cc) |
| 2013-12-13 | Made bookmarks available in the crop dialog. | [`f4536cb5`](https://github.com/flynx/ImageGrid/commit/f4536cb584c788d30817065f649e31a999927e6c) |

### 2014

| Date | Milestone | Git |
| --- | --- | --- |
| 2014-01-13 | Added a filter dialog. | [`d2cff759`](https://github.com/flynx/ImageGrid/commit/d2cff759ac70ac820444b251fd827e5d1d40d325) |
| 2014-02-03 | Kept marks, bookmarks and tags when image identifiers changed. | [`285c40ff`](https://github.com/flynx/ImageGrid/commit/285c40ff0661c1fef9a57e514838ccdb5c973290) |
| 2014-03-19 | Introduced the fourth-generation data model. | [`f4edf858`](https://github.com/flynx/ImageGrid/commit/f4edf858e95121ae10d029f41e06a60658367db7) |
| 2014-06-14 | Added crops that operate on ribbons. | [`3c29e957`](https://github.com/flynx/ImageGrid/commit/3c29e95798b2068f6ad1f55015625a0b79f0e056) |
| 2014-07-20 | Added the fourth-generation UI prototype. | [`a458b592`](https://github.com/flynx/ImageGrid/commit/a458b592e7fa7fabf59139ec3cbb5bab1a87acce) |
| 2014-11-19 | Enabled navigation by tags, marks and bookmarks. | [`22f90336`](https://github.com/flynx/ImageGrid/commit/22f90336ee81e62efd15d176bd3d69bc303eae96) |
| 2014-11-24 | Supported expanded and collapsed groups in image and ribbon lookup. | [`3c5521de`](https://github.com/flynx/ImageGrid/commit/3c5521decec9d7c0579920d0f41efb3a99eb2d3b) |
| 2014-12-07 | Added bulk transfer of tags between the data model and image records. | [`4e44480c`](https://github.com/flynx/ImageGrid/commit/4e44480c1fcb70d8c6e8dde1225faed51a9fdbe1) |

### 2015

| Date | Milestone | Git |
| --- | --- | --- |
| 2015-02-12 | Added keyboard handling to the fourth-generation UI. | [`9ab65ee8`](https://github.com/flynx/ImageGrid/commit/9ab65ee8b60b5393f66ba15e538e6e1be261c270) |
| 2015-05-21 | Began recording actions in a journal. | [`8a22749b`](https://github.com/flynx/ImageGrid/commit/8a22749b18bbca820ed0078395cf3b42884a6890) |
| 2015-11-28 | Began combining multiple indexes when opening a shoot. | [`de083ab8`](https://github.com/flynx/ImageGrid/commit/de083ab8e2eb11524ba9ed58b4a5cd8148de9971) |
| 2015-12-11 | Remembered the selected theme between sessions. | [`39346b52`](https://github.com/flynx/ImageGrid/commit/39346b52783526131aa2bc9a22013c106a3b63e1) |
| 2015-12-29 | Unified loading behind one entry point and tracked the current frame in the location. | [`c9400b83`](https://github.com/flynx/ImageGrid/commit/c9400b83a07e203981da811aeead7933e97838f3) |
| 2015-12-31 | Reworked the Viewer to run from the command line. | [`8480c042`](https://github.com/flynx/ImageGrid/commit/8480c0425cbeae5c3b176c4adbdc11fe392ef89e) |

### 2016

| Date | Milestone | Git |
| --- | --- | --- |
| 2016-04-07 | Added a full save action. | [`5f580f69`](https://github.com/flynx/ImageGrid/commit/5f580f698c089df11a7dc63bfcede7edecd1546d) |
| 2016-04-16 | Added the fourth-generation export dialog. | [`e4897d5c`](https://github.com/flynx/ImageGrid/commit/e4897d5c31581ab5005528fee620cad7d8414c4b) |
| 2016-05-04 | Added a dialog for browsing save history. | [`7a5d694f`](https://github.com/flynx/ImageGrid/commit/7a5d694f9486e27418a554e1f044cd78e1dab795) |
| 2016-05-05 | Introduced comments on individual saves. | [`f94a3025`](https://github.com/flynx/ImageGrid/commit/f94a3025fef660d9d36f58363169c48707de9c1f) |
| 2016-06-03 | Read orientation through Sharp when loading photographs. | [`fa7f6487`](https://github.com/flynx/ImageGrid/commit/fa7f64871f1ddf8f5c243f98cab7b4bfd1d36106) |
| 2016-06-04 | Added recovery after a failed load. | [`9ba18f33`](https://github.com/flynx/ImageGrid/commit/9ba18f33aebb30f3c7ba69f691e733ef8868e62a) |
| 2016-06-08 | Added a preview size limit to index exports. | [`daa46218`](https://github.com/flynx/ImageGrid/commit/daa462184b7f2c74d02842631c242f630b0a49d4) |
| 2016-11-20 | Added a workspace mode for focusing on a ribbon. | [`f0f597e5`](https://github.com/flynx/ImageGrid/commit/f0f597e5f259c0ebae3ab6cd07a321b3993f39a6) |

### 2017

| Date | Milestone | Git |
| --- | --- | --- |
| 2017-03-30 | Extended undo to marks and bookmarks. | [`804fe630`](https://github.com/flynx/ImageGrid/commit/804fe63040980aaf9c8164199fdea6eef276fe11) |
| 2017-06-17 | Prototyped dropping photographs into the Viewer. | [`82fa9d29`](https://github.com/flynx/ImageGrid/commit/82fa9d290b16997a547862a8095cbbc660b7d896) |
| 2017-08-15 | Began work on named collections. | [`4f6ec238`](https://github.com/flynx/ImageGrid/commit/4f6ec238d7ec0eecc304a1564d7e20f6510caed0) |
| 2017-08-26 | Added control over the order of collections. | [`595e3499`](https://github.com/flynx/ImageGrid/commit/595e3499feb5c3a232ee64d6cca603ebcfda6757) |
| 2017-10-02 | Stored collections in the on-disk index. | [`ec748636`](https://github.com/flynx/ImageGrid/commit/ec748636f255389f2e6d328804d35a2abf180e29) |
| 2017-10-04 | Began work on the Electron runtime. | [`70b65d03`](https://github.com/flynx/ImageGrid/commit/70b65d034f6792c7830776c5b86a38304a546d88) |
| 2017-11-26 | Added a pause control to slideshows. | [`904abeed`](https://github.com/flynx/ImageGrid/commit/904abeed68ad0fae023da27ca561728547bfa6ff) |
| 2017-12-02 | Saved collections in the index and loaded them on demand. | [`b37daed8`](https://github.com/flynx/ImageGrid/commit/b37daed8bee7b0fbe37f5a5d8fa8cfe162496857) |

### 2018

| Date | Milestone | Git |
| --- | --- | --- |
| 2018-01-09 | Adapted Electron builds for Windows and Linux. | [`25dbde80`](https://github.com/flynx/ImageGrid/commit/25dbde80ad44ff3e5cb5482b1185d7e5a6b65187) |
| 2018-03-09 | Added editing to the keyboard binding viewer. | [`f6d999b0`](https://github.com/flynx/ImageGrid/commit/f6d999b09ebcd0a3f3b3cb4285a5e0052076e7c2) |
| 2018-09-01 | Kept pinned locations when trimming browsing history. | [`ac20bb95`](https://github.com/flynx/ImageGrid/commit/ac20bb957efe752dee08ecacd7e96444f17382cd) |
| 2018-11-10 | Added an edge detection filter. | [`50dbb406`](https://github.com/flynx/ImageGrid/commit/50dbb406ea9327b82aad5f2639a623f7306074e8) |
| 2018-11-15 | Added a dialog for narrowing the view by tags. | [`9cb7bd58`](https://github.com/flynx/ImageGrid/commit/9cb7bd589abc259f2123e44ec5935e81bf0142eb) |
| 2018-11-30 | Introduced tag queries. | [`cad5d216`](https://github.com/flynx/ImageGrid/commit/cad5d2169733adac9293fcb70945182332414780) |
| 2018-12-06 | Moved tag storage to index format `3.1`. | [`3eecbd64`](https://github.com/flynx/ImageGrid/commit/3eecbd6484a674134583eeab17cca8d33473358f) |
| 2018-12-13 | Added tag editing. | [`15f8f12b`](https://github.com/flynx/ImageGrid/commit/15f8f12b90fa160435f0d660cb7e61a5d42b6ae4) |
| 2018-12-31 | Made comments editable in the changes dialog. | [`1e238e8e`](https://github.com/flynx/ImageGrid/commit/1e238e8efeb176a684abef27f3dbae1005ff5688) |

### 2019

| Date | Milestone | Git |
| --- | --- | --- |
| 2019-01-17 | Launched the graphical Viewer from the command line. | [`eb800f9c`](https://github.com/flynx/ImageGrid/commit/eb800f9c7030f870264bb03b6fbebd9be3e8a9da) |
| 2019-05-16 | Made ribbon numbers available in export path patterns. | [`a2a475cb`](https://github.com/flynx/ImageGrid/commit/a2a475cbad53fd71cdfc45b63429028e3ca2d0f7) |
| 2019-06-19 | Added copy and paste for item paths. | [`ccd141ef`](https://github.com/flynx/ImageGrid/commit/ccd141efef7e8e72d200b38b5fcd977f8efcbae5) |
| 2019-10-10 | Reworked the metadata interface. | [`dfd96f89`](https://github.com/flynx/ImageGrid/commit/dfd96f892bccc70b8add664d26dc4d5f3cc8efd3) |
| 2019-10-13 | Added virtual block export and backup of the export target. | [`e44d2573`](https://github.com/flynx/ImageGrid/commit/e44d2573cc3e0715dc07cebf26b8729ec08692a2) |
| 2019-12-29 | Prototyped merging ribbons. | [`77842b8a`](https://github.com/flynx/ImageGrid/commit/77842b8a04016a4e92d28cc4c65ef614c8564205) |

### 2020

| Date | Milestone | Git |
| --- | --- | --- |
| 2020-03-30 | Added crops before or after a frame. | [`718c7460`](https://github.com/flynx/ImageGrid/commit/718c746068720a7bf08bccfda59ff5ba505c7114) |
| 2020-08-28 | Moved the active app into `Viewer/` and set earlier generations aside in `legacy/`. | [`5f47d6da`](https://github.com/flynx/ImageGrid/commit/5f47d6da7b7a18dfab39995340ad86929cdc3a41) |
| 2020-10-19 | Turned XMP star ratings into ribbons. | [`67bbf58e`](https://github.com/flynx/ImageGrid/commit/67bbf58ec2746b99f751b53e837bc8861d981618) |
| 2020-10-23 | Added sorting based on another collection. | [`32bc16c9`](https://github.com/flynx/ImageGrid/commit/32bc16c9dad001c9bc33b71404d498a0f56ad203) |
| 2020-10-30 | Added image resizing to export. | [`a3459106`](https://github.com/flynx/ImageGrid/commit/a34591065ad76d20fb21286277e1de5df858b03b) |
| 2020-12-09 | Added command-line progress reporting. | [`8e139a80`](https://github.com/flynx/ImageGrid/commit/8e139a80e1eb954226714de9e75246ba1f4addc9) |

### 2021

| Date | Milestone | Git |
| --- | --- | --- |
| 2021-01-22 | Fixed a load issue that could leave inconsistent index versions. | [`835fc049`](https://github.com/flynx/ImageGrid/commit/835fc0492d599fccd65dadad1ed6efd25b85c4f0) |
| 2021-02-09 | Reworked index checks. | [`10df4160`](https://github.com/flynx/ImageGrid/commit/10df416043f5b015d1c851dcf7fb158fd704be1e) |
| 2021-02-25 | Put new collections at the top of the list by default. | [`3e3cd766`](https://github.com/flynx/ImageGrid/commit/3e3cd7665f8acf36b5a1ffdb5795dd4bc50170e2) |
| 2021-03-26 | Added ExifReader. | [`cfe1882d`](https://github.com/flynx/ImageGrid/commit/cfe1882df56beaa9c7906c7d0ff885f65f1dd03d) |

### 2022

| Date | Milestone | Git |
| --- | --- | --- |
| 2022-01-26 | Began the move to Electron 14. | [`6f77e611`](https://github.com/flynx/ImageGrid/commit/6f77e6116b4b555175858c73c2471029130b8ea8) |
| 2022-02-07 | Updated action journaling. | [`48551ba3`](https://github.com/flynx/ImageGrid/commit/48551ba39a483d6867aca23550e08cf124f529c3) |
| 2022-02-17 | Recorded save points in the action journal. | [`4cfd21c4`](https://github.com/flynx/ImageGrid/commit/4cfd21c4a3c478a75e17a58b2b1c7fc249a1a74e) |
| 2022-02-24 | Prototyped nested undo. | [`71849ae9`](https://github.com/flynx/ImageGrid/commit/71849ae9b33f00c97e588c256a41b1a3fd7a0435) |
| 2022-06-30 | Added support for Linux desktop entry files. | [`678aef78`](https://github.com/flynx/ImageGrid/commit/678aef7809e6f872dfab451b6e27ee83d5b661c2) |
| 2022-08-12 | Exposed preview list updates in the menu. | [`0ad024d8`](https://github.com/flynx/ImageGrid/commit/0ad024d8bbcaf6a47f830a29a3e11a6b62c44495) |

### 2023

| Date | Milestone | Git |
| --- | --- | --- |
| 2023-01-17 | Switched archive processing to `ig` by default. | [`f74fb589`](https://github.com/flynx/ImageGrid/commit/f74fb5893b7d2950378b25dea0ed46891181c8ec) |
| 2023-01-17 | Added collection handling to the CLI. | [`321a4345`](https://github.com/flynx/ImageGrid/commit/321a434554e9e2faf6c143edbbf05f9f9aeff8bd) |
| 2023-05-08 | Migrated file matching to the newer glob implementation. | [`3fd43123`](https://github.com/flynx/ImageGrid/commit/3fd43123ba32cbb2762c2ef9f3cab490128c6f2a) |
| 2023-08-20 | Added a Makefile target for installing the CLI. | [`516ca931`](https://github.com/flynx/ImageGrid/commit/516ca931c48b8e95ca10e41aaf57625f4ca01d19) |

### 2024

| Date | Milestone | Git |
| --- | --- | --- |
| 2024-02-16 | Corrected an image copy issue. | [`7046e88a`](https://github.com/flynx/ImageGrid/commit/7046e88ad8334d19b0425bcc1177508af84f5d38) |
| 2024-03-03 | Added Btrfs compression support to the archive scripts. | [`9264d265`](https://github.com/flynx/ImageGrid/commit/9264d265985650badbcffcfc1e80fdc1383c5423) |
| 2024-03-08 | Made card copy verification optional and kept it enabled by default. | [`77677ea1`](https://github.com/flynx/ImageGrid/commit/77677ea1ddbcf3c7f7deeb41a3cf884b68ff9dd8) |
| 2024-04-01 | Added a RAW source option to the EXIF update script. | [`8e3be4cf`](https://github.com/flynx/ImageGrid/commit/8e3be4cfc5c7ece067a2ea0bc1b1f8c7e5278560) |
| 2024-06-27 | Added XMP sidecar support. | [`ebb6d282`](https://github.com/flynx/ImageGrid/commit/ebb6d282f133341d8c21e071eca736ea45692617) |

### 2025

| Date | Milestone | Git |
| --- | --- | --- |
| 2025-04-07 | Added single-photo export to the current Viewer. | [`42ead168`](https://github.com/flynx/ImageGrid/commit/42ead16808fdd000f220c505686374610bb39c6f) |
| 2025-04-07 | Prevented duplicate export history entries. | [`06244ddb`](https://github.com/flynx/ImageGrid/commit/06244ddbbea4d9a396183cfbfe607fc4a678257a) |
| 2025-08-24 | Set Electron 37 as the desktop dependency. | [`b5ff27b7`](https://github.com/flynx/ImageGrid/commit/b5ff27b7d3477cf93b675ef7f310f992ec2bc985) |
| 2025-10-16 | Added multiple targets to the build workflow. | [`40943b10`](https://github.com/flynx/ImageGrid/commit/40943b10151f9ce847c4669cef24a5c2b9760048) |
| 2025-10-16 | Recorded the snapshot used for the [upstream release](https://github.com/flynx/ImageGrid/releases/tag/release-latest) with Viewer version `4.0.13a`. | [`2d5d81b9`](https://github.com/flynx/ImageGrid/commit/2d5d81b9d6cf91a9d355851943366ba874242ab9) |
| 2025-10-17 | Prepared the build workflow to recognize version tags starting with `v`. | [`fd52cba3`](https://github.com/flynx/ImageGrid/commit/fd52cba3d50919ae3bc33304db0430e2a5afd58b) |
| 2025-10-18 | Began work on macOS builds. | [`3fe668ea`](https://github.com/flynx/ImageGrid/commit/3fe668ea1da8c9e11cc7325c74c51d19f067b62d) |

### 2026

| Date | Milestone | Git |
| --- | --- | --- |
| 2026-10-11 | Corrected duplicate removal in sparse lists. | [`054c5a2d`](https://github.com/flynx/ImageGrid/commit/054c5a2d2e3fadf7c42e380c2e8a345a3e3babc3) |
| 2026-10-11 | Reworked how images from separate indexes are combined. | [`23d43318`](https://github.com/flynx/ImageGrid/commit/23d4331881481f3988db18c47ae5f0aaca0a23e5) |
| 2026-12-31 | Added a separate client selection window with temporary picks. | [`f7b5112b`](https://github.com/wotori/ImageGrid/commit/f7b5112b9f5d9e94229b3b9c0abcdfa5e199a086) |
| 2026-12-31 | Fixed reopening after a horizontal move and recovered older initial sort deltas. | [`e1110ede`](https://github.com/wotori/ImageGrid/commit/e1110ede53f7a510d1ad13ee3b8734458f8407cd) |
| 2026-12-31 | Protected source folders and kept merged previews with their photos. | [`e9f8f0c2`](https://github.com/wotori/ImageGrid/commit/e9f8f0c21da92c60e858dadfe0ba0f31e1d8a24a) |
| 2026-12-31 | Blocked unfinished transfers from indexing and separated low-resolution previews with colliding names. | [`8270b407`](https://github.com/wotori/ImageGrid/commit/8270b407234893df8835be8ed6ad7eb92d31db30) |
