# Changelog

[Current revision](#current-revision) · [Version history](#version-history) · [Project timeline](#project-timeline)

This is a selection of changes from Git history. Dates follow the author date of the linked commit. A version marks a change in the Viewer package. Several features can land between version changes, and only some builds were published.

## Current revision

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

The early desktop prototype used `0.0.1`. The fourth-generation Viewer started at `4.0.0a` in 2016. Each version incremented the final number and kept the `a` suffix, so `4.0.16a` follows `4.0.15a`. The app version comes from [Viewer/package.json](Viewer/package.json). The [index format](Viewer/imagegrid/data.js) has its own version.

| Version | Date | Change at the version commit | Git |
| --- | --- | --- | --- |
| 4.0.15a | 2026-10-11 | Reworked index loading and merging to handle duplicate image IDs. | [`23d43318`](https://github.com/flynx/ImageGrid/commit/23d4331881481f3988db18c47ae5f0aaca0a23e5) |
| 4.0.14a | 2026-10-11 | Corrected duplicate removal in lists that contain empty positions. | [`054c5a2d`](https://github.com/flynx/ImageGrid/commit/054c5a2d2e3fadf7c42e380c2e8a345a3e3babc3) |
| 4.0.13a | 2025-04-07 | Kept export history entries unique. | [`06244ddb`](https://github.com/flynx/ImageGrid/commit/06244ddbbea4d9a396183cfbfe607fc4a678257a) |
| 4.0.12a | 2025-04-07 | Added an option to export the current photograph. | [`42ead168`](https://github.com/flynx/ImageGrid/commit/42ead16808fdd000f220c505686374610bb39c6f) |
| 4.0.11a | 2024-06-27 | Read XMP sidecar files when loading full metadata. | [`ebb6d282`](https://github.com/flynx/ImageGrid/commit/ebb6d282f133341d8c21e071eca736ea45692617) |
| 4.0.10a | 2023-08-29 | Corrected extension detection when formatting a nonempty filename. | [`b8f46586`](https://github.com/flynx/ImageGrid/commit/b8f46586b5ed6c56dbfaa76d829e8dfa2351aea5) |
| 4.0.9a | 2023-08-29 | Fixed the list of index files used to group changes by date. | [`94794f07`](https://github.com/flynx/ImageGrid/commit/94794f0743467ee23e3be5797b77c941ae326dbf) |
| 4.0.8a | 2023-05-12 | Updated theme colors for the Viewer and its dialogs. | [`bc77ed03`](https://github.com/flynx/ImageGrid/commit/bc77ed039f1aa8ef008c08cfb36e78b756e7ff21) |
| 4.0.7a | 2023-05-08 | Completed the migration to the newer glob file matcher. | [`3fd43123`](https://github.com/flynx/ImageGrid/commit/3fd43123ba32cbb2762c2ef9f3cab490128c6f2a) |
| 4.0.6a | 2023-01-29 | Improved scripting support in the `ig` interactive shell. | [`cdd6689f`](https://github.com/flynx/ImageGrid/commit/cdd6689f22fb28bac7c309254d92aff2eb483fff) |
| 4.0.5a | 2023-01-28 | Updated the version after the CLI gained collection support. | [`bcf3cf27`](https://github.com/flynx/ImageGrid/commit/bcf3cf2741bd968b06216ff947bc7788d86762ed) |
| 4.0.4a | 2022-02-17 | Reworked the action journal behind undo and redo. | [`17ca0513`](https://github.com/flynx/ImageGrid/commit/17ca051367da83b81f18172182d8663d2900aa98) |
| 4.0.3a | 2022-02-07 | Updated the version after changes to the journal. | [`a3ccb3a6`](https://github.com/flynx/ImageGrid/commit/a3ccb3a65a18fcb01289011d486b626bc5c022f1) |
| 4.0.2a | 2022-01-31 | Adjusted crop and collection buttons in single-image and slideshow views. | [`85a382df`](https://github.com/flynx/ImageGrid/commit/85a382dfafd816def26af5cdfe8860ba934257f9) |
| 4.0.1a | 2022-01-28 | Made the package version flow through to generated files. | [`1ef85957`](https://github.com/flynx/ImageGrid/commit/1ef859573e08be7c87f12037bd5187e6a991672a) |
| 4.0.0a | 2016-05-29 | Adopted the fourth-generation Viewer version in the former `ui (gen4)` directory. | [`803cbb84`](https://github.com/flynx/ImageGrid/commit/803cbb84a54d821ef4bdf5952369fe078c0a978e) |
| 0.0.1 | 2013-06-08 | Added early node-webkit support to the desktop viewer. | [`c3cb62f9`](https://github.com/flynx/ImageGrid/commit/c3cb62f9befbdee4a4f46a673200b971f1852107) |

## Project timeline

Follow a feature back to the generation where it appeared. Some early implementations were replaced as the Viewer evolved.

### 2011–2013 · From tags to ribbons

| Date | Milestone | Git |
| --- | --- | --- |
| 2011-09-23 | Started the repository. | [`3a75276f`](https://github.com/flynx/ImageGrid/commit/3a75276f0aec1a00d668b83fa2dc22e67d8f3bc5) |
| 2011-10-04 | Added related-tag lookup to the Python tag model. | [`48574cee`](https://github.com/flynx/ImageGrid/commit/48574cee03a8f6cc26441122eaef0b0ee0dba40c) |
| 2011-11-03 | Began work on indexing. | [`ebd2865f`](https://github.com/flynx/ImageGrid/commit/ebd2865fed9f5172c95d3535ff2a0f6b2cdf8564) |
| 2012-06-06 | Introduced single-image and ribbon views. | [`59e40352`](https://github.com/flynx/ImageGrid/commit/59e40352917efdae69998568cd041f20b399dfc2) |
| 2012-07-31 | Aligned adjacent ribbons to follow a sequence. | [`d51f567a`](https://github.com/flynx/ImageGrid/commit/d51f567a15600cbd8ece1e9972b36f6fcb78e7f0) |
| 2012-08-29 | Added an undo action. | [`73a9c6f2`](https://github.com/flynx/ImageGrid/commit/73a9c6f2daf08b06f7272d4a180f53ac5c5e7219) |
| 2012-10-04 | Saved viewer state to disk in the CEF build. | [`12aba7b1`](https://github.com/flynx/ImageGrid/commit/12aba7b102470ab55dc4e4667ce0e766991b36cb) |
| 2013-04-26 | Introduced the third-generation UI. | [`00151937`](https://github.com/flynx/ImageGrid/commit/00151937ffa3ccb67c95cff4a9749982a325b419) |
| 2013-04-29 | Added marking by ribbon or block. | [`06219a44`](https://github.com/flynx/ImageGrid/commit/06219a44cf00fb15f6ffb1cddaa10ba128f197a1) |
| 2013-06-01 | Added slideshow mode. | [`cf0b7ad7`](https://github.com/flynx/ImageGrid/commit/cf0b7ad7fc803e80a7bcc07dda59995830b180b1) |
| 2013-06-21 | Added a visual export interface. | [`154802c3`](https://github.com/flynx/ImageGrid/commit/154802c314dc4edb64910c2c28ea4ef4b1ef85d9) |
| 2013-06-28 | Added the archive directory generator in `process-archive.sh`. | [`f590f4f5`](https://github.com/flynx/ImageGrid/commit/f590f4f54f9b2768206c2a316c6cd91c1896dbeb) |
| 2013-11-25 | Saved browsing history locally and exposed it in the UI. | [`c9d0a17f`](https://github.com/flynx/ImageGrid/commit/c9d0a17f431aa8316d73a23cf63867b76f02b3cc) |
| 2013-12-13 | Made bookmarks available in the crop dialog. | [`f4536cb5`](https://github.com/flynx/ImageGrid/commit/f4536cb584c788d30817065f649e31a999927e6c) |

### 2014–2017 · A new Viewer and persistent collections

| Date | Milestone | Git |
| --- | --- | --- |
| 2014-03-19 | Introduced the fourth-generation data model. | [`f4edf858`](https://github.com/flynx/ImageGrid/commit/f4edf858e95121ae10d029f41e06a60658367db7) |
| 2014-07-20 | Added the fourth-generation UI prototype. | [`a458b592`](https://github.com/flynx/ImageGrid/commit/a458b592e7fa7fabf59139ec3cbb5bab1a87acce) |
| 2014-11-19 | Enabled navigation by tags, marks and bookmarks. | [`22f90336`](https://github.com/flynx/ImageGrid/commit/22f90336ee81e62efd15d176bd3d69bc303eae96) |
| 2015-05-21 | Began recording actions in a journal. | [`8a22749b`](https://github.com/flynx/ImageGrid/commit/8a22749b18bbca820ed0078395cf3b42884a6890) |
| 2015-12-31 | Reworked the Viewer to run from the command line. | [`8480c042`](https://github.com/flynx/ImageGrid/commit/8480c0425cbeae5c3b176c4adbdc11fe392ef89e) |
| 2016-04-16 | Added the fourth-generation export dialog. | [`e4897d5c`](https://github.com/flynx/ImageGrid/commit/e4897d5c31581ab5005528fee620cad7d8414c4b) |
| 2017-03-30 | Extended undo to marks and bookmarks. | [`804fe630`](https://github.com/flynx/ImageGrid/commit/804fe63040980aaf9c8164199fdea6eef276fe11) |
| 2017-06-17 | Prototyped dropping photographs into the Viewer. | [`82fa9d29`](https://github.com/flynx/ImageGrid/commit/82fa9d290b16997a547862a8095cbbc660b7d896) |
| 2017-08-26 | Added control over the order of collections. | [`595e3499`](https://github.com/flynx/ImageGrid/commit/595e3499feb5c3a232ee64d6cca603ebcfda6757) |
| 2017-10-04 | Began work on the Electron runtime. | [`70b65d03`](https://github.com/flynx/ImageGrid/commit/70b65d034f6792c7830776c5b86a38304a546d88) |
| 2017-12-02 | Saved collections in the index and loaded them on demand. | [`b37daed8`](https://github.com/flynx/ImageGrid/commit/b37daed8bee7b0fbe37f5a5d8fa8cfe162496857) |

### 2018–2021 · Tags, metadata and archive maintenance

| Date | Milestone | Git |
| --- | --- | --- |
| 2018-01-09 | Adapted Electron builds for Windows and Linux. | [`25dbde80`](https://github.com/flynx/ImageGrid/commit/25dbde80ad44ff3e5cb5482b1185d7e5a6b65187) |
| 2018-11-15 | Added a dialog for narrowing the view by tags. | [`9cb7bd58`](https://github.com/flynx/ImageGrid/commit/9cb7bd589abc259f2123e44ec5935e81bf0142eb) |
| 2018-12-06 | Moved tag storage to index format `3.1`. | [`3eecbd64`](https://github.com/flynx/ImageGrid/commit/3eecbd6484a674134583eeab17cca8d33473358f) |
| 2018-12-13 | Added tag editing. | [`15f8f12b`](https://github.com/flynx/ImageGrid/commit/15f8f12b90fa160435f0d660cb7e61a5d42b6ae4) |
| 2019-05-16 | Made ribbon numbers available in export path patterns. | [`a2a475cb`](https://github.com/flynx/ImageGrid/commit/a2a475cbad53fd71cdfc45b63429028e3ca2d0f7) |
| 2019-10-10 | Reworked the metadata interface. | [`dfd96f89`](https://github.com/flynx/ImageGrid/commit/dfd96f892bccc70b8add664d26dc4d5f3cc8efd3) |
| 2019-10-13 | Added virtual block export and backup of the export target. | [`e44d2573`](https://github.com/flynx/ImageGrid/commit/e44d2573cc3e0715dc07cebf26b8729ec08692a2) |
| 2020-03-30 | Added crops before or after a frame. | [`718c7460`](https://github.com/flynx/ImageGrid/commit/718c746068720a7bf08bccfda59ff5ba505c7114) |
| 2020-08-28 | Moved the active app into `Viewer/` and set earlier generations aside in `legacy/`. | [`5f47d6da`](https://github.com/flynx/ImageGrid/commit/5f47d6da7b7a18dfab39995340ad86929cdc3a41) |
| 2020-12-09 | Added command-line progress reporting. | [`8e139a80`](https://github.com/flynx/ImageGrid/commit/8e139a80e1eb954226714de9e75246ba1f4addc9) |
| 2021-01-22 | Fixed a load issue that could leave inconsistent index versions. | [`835fc049`](https://github.com/flynx/ImageGrid/commit/835fc0492d599fccd65dadad1ed6efd25b85c4f0) |
| 2021-02-09 | Reworked index checks. | [`10df4160`](https://github.com/flynx/ImageGrid/commit/10df416043f5b015d1c851dcf7fb158fd704be1e) |
| 2021-03-26 | Added ExifReader. | [`cfe1882d`](https://github.com/flynx/ImageGrid/commit/cfe1882df56beaa9c7906c7d0ff885f65f1dd03d) |

### 2022–2026 · Desktop updates and the archive CLI

| Date | Milestone | Git |
| --- | --- | --- |
| 2022-01-26 | Began the move to Electron 14. | [`6f77e611`](https://github.com/flynx/ImageGrid/commit/6f77e6116b4b555175858c73c2471029130b8ea8) |
| 2022-02-07 | Updated action journaling. | [`48551ba3`](https://github.com/flynx/ImageGrid/commit/48551ba39a483d6867aca23550e08cf124f529c3) |
| 2022-08-12 | Exposed preview list updates in the menu. | [`0ad024d8`](https://github.com/flynx/ImageGrid/commit/0ad024d8bbcaf6a47f830a29a3e11a6b62c44495) |
| 2023-01-17 | Added collection handling to the CLI. | [`321a4345`](https://github.com/flynx/ImageGrid/commit/321a434554e9e2faf6c143edbbf05f9f9aeff8bd) |
| 2023-01-17 | Switched archive processing to `ig` by default. | [`f74fb589`](https://github.com/flynx/ImageGrid/commit/f74fb5893b7d2950378b25dea0ed46891181c8ec) |
| 2023-08-20 | Added a Makefile target for installing the CLI. | [`516ca931`](https://github.com/flynx/ImageGrid/commit/516ca931c48b8e95ca10e41aaf57625f4ca01d19) |
| 2024-06-27 | Added XMP sidecar support. | [`ebb6d282`](https://github.com/flynx/ImageGrid/commit/ebb6d282f133341d8c21e071eca736ea45692617) |
| 2025-04-07 | Added single-photo export to the current Viewer. | [`42ead168`](https://github.com/flynx/ImageGrid/commit/42ead16808fdd000f220c505686374610bb39c6f) |
| 2025-08-24 | Set Electron 37 as the desktop dependency. | [`b5ff27b7`](https://github.com/flynx/ImageGrid/commit/b5ff27b7d3477cf93b675ef7f310f992ec2bc985) |
| 2025-10-16 | Recorded the snapshot used for the [upstream release](https://github.com/flynx/ImageGrid/releases/tag/release-latest) with Viewer version `4.0.13a`. | [`2d5d81b9`](https://github.com/flynx/ImageGrid/commit/2d5d81b9d6cf91a9d355851943366ba874242ab9) |
| 2025-10-18 | Began work on macOS builds. | [`3fe668ea`](https://github.com/flynx/ImageGrid/commit/3fe668ea1da8c9e11cc7325c74c51d19f067b62d) |
| 2026-10-11 | Reworked how images from separate indexes are combined. | [`23d43318`](https://github.com/flynx/ImageGrid/commit/23d4331881481f3988db18c47ae5f0aaca0a23e5) |

The [current revision](#current-revision) builds on the October 2026 merge work. It adds client review, updates Electron and covers the path from importing cards through saving, reopening and exporting a selection.
