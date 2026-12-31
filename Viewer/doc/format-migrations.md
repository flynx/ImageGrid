# [FORMAT] Reading an older edit

A photographer should be able to inspect a ten-year-old edit without committing to a conversion. The Viewer still writes **3.1** layout data. That number alone says nothing about filenames, sidecars or the order in which files become visible. Here are the separate compatibility decisions.

## Ribbons and sidecars

| Previous representation and reason to keep it | Migration and reason to change | Cost and limits |
| --- | --- | --- |
| Gen1 kept image records in each ribbon. This made a sequence self-contained. Gen3 used compact numeric ribbon positions. | [`formats.updateData(data)`](../imagegrid/formats.js) uses `VERSIONS` to extract Gen1 images, recover sequence order and focus, and map 2.0–2.3 ribbon positions to stable IDs. The base follows the same mapping. 3.0 inline tags acquire the 3.1 wrapper. | Generated ribbon IDs need not match across independent conversions. Compare membership and order. The earlier draft's version check rejected 2.1–2.3. Unknown explicit versions still stop loading to avoid an accidental downgrade. |
| Some data used `varsion`. Loose imports can omit a version. Mark and focus files let a small edit avoid rewriting the layout. | `updateData` accepts that spelling. [`prepareIndexForLoad`](../features/filesystem.js) and its feature handlers combine the layout with separate current, mark and tag files. Use the complete reader for a directory. | Versionless input requires inference. A layout alone cannot recover missing sidecars. |
| `bookmarked.json` stored `[IDs, metadata]`, allowing tools to attach their own notes. Reading only the IDs discarded the second field on a full save. | [`formats.normalizeBookmarks(tuple)`](../imagegrid/formats.js) fills missing tuple members. [Tags](../features/tags.js) and [collections](../features/collections.js) keep the opaque object with its own revision, including unopened collections on recovery. | An unsupported tuple stops loading. Unknown notes may refer to hidden frames. Current-view exports and merges omit the opaque field's contents. Use a single-source recovery snapshot to retain it. |
| Local IDs keep each card independent. Older cropped exports could include tags for excluded IDs. | On multi-index load, [`loadIndex`](../features/filesystem.js) filters each tag set to its own order before [`merge`](../features/base.js). `Data.join` resolves conflicts. `Images.join` applies that mapping to a copy. | A merged view takes memory and cannot infer how to combine source collections. Reopen each source for those. |

[Conversion fixtures](../test/formats.test.js) · [Real directory round trips](../test/storage.test.js) · [ID collisions](../test/merge.test.js)

## History and publication

| Previous representation and reason to keep it | Migration and reason to change | Cost and limits |
| --- | --- | --- |
| Short second-resolution prefixes made history easy to read. Two saves could share one prefix. | [`file.migrateSaveStamp(value)`](../imagegrid/file.js) compares exact digit strings for old and millisecond IDs. Keep `…59` distinct from `…59000`. This preserves existing filenames and comment keys. | Pass the exact string from disk. An unsafe JS number has already lost precision and is rejected. A legacy writer saving in the same second can misorder history. |
| Deltas kept a new named sort small. The very first `sort_order` or `sort_cache` delta sometimes lacked a base. | [`file.migrateSortMap(parts)`](../imagegrid/file.js) applies the latest base and subsequent entries oldest first. Each title replaces one complete sequence. These two optional maps may start empty. [Save](../features/sort.js) writes complete maps. | Extra bytes on a sort change. Other deltas still need a base. Recovering a missing image map by guessing would lose edits. |
| Publishing independent JSON files directly saved temporary space. A crash could leave a new collection and an old layout. | [`file.loadIndex` and `writeIndex`](../imagegrid/file.js) accept a complete legacy directory with no marker. The next save stages files under `.saving-<stamp>`. An interrupted, partly published revision blocks that revision and dependent saves. | More space and I/O. Old readers ignore the marker. There is no trustworthy way to identify every partial write made before markers existed. This is a single-writer protocol. |

[History fixtures](../test/history-format.test.js) · [Save comments](../test/comments.test.js) · [Restore an earlier edit](index-guide.md#recover-an-earlier-edit)

## What is left untouched

- Original paths, available size and modification time are checked before delivery. Missing historical attributes stay unknown. Filling them from today's file could silently bless a replacement.
- [Single-axis flips](revision.md#mirrored-photographs) now render according to EXIF. The stored axes are unchanged. Automatically swapping them would also change genuine EXIF corrections. Compare any manually compensated frames against a reference print before delivery.
- The [drive template](../../Archive/README.md#migration-on-a-working-copy) has three independent adapters. `migrateSourceFile` resolves old ExifTool paths, `migratePreviewLog` handles absent mappings and `migrateLegacyCard` compares one old copy with an available original. A directory cannot tell us how many cards were intended. No adapter fabricates a completed shoot.

## Try the migration

Run this in a prepared `Viewer/` checkout. The tests create their own temporary directories.

```sh
node --test test/formats.test.js test/history-format.test.js test/storage.test.js test/merge.test.js
```

For a real comparison, back up the entire source, including hidden files. On a working copy, use the isolated Viewer console with one source and an unused destination.

```js
await window.ig.loadIndex('/path/to/working-copy')
await window.ig.saveIndex('/path/to/new-index-snapshot')
```

Reopen the snapshot in a fresh session. Compare count, base, current photo, ribbon membership, named orders, marks, bookmarks and at least one previously unopened collection. This copies the index state only. It does not duplicate photos or the complete edit history. For rollback, use the earlier Viewer and its own dependencies with an untouched backup. Keep the newer files separately.
