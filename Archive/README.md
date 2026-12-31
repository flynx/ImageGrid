# Photo archive template directory

The contents of this are copied to each archive drive root.

```shell
$ cp -R ./media PATH_TO_ARCHIVE_DRIVE
```

The scripts are stored with the archive for generational compatibility,
both building and documenting the structure the archive was created with.

## Reviewing the archive changes

These are templates for **new shoots**. Keep the scripts that came with an
existing drive. Try the new set together in a separate work directory on
copies. None of these helpers has to run to open a Viewer index.

| Label | Previous behaviour and purpose | Change and trade-off |
| --- | --- | --- |
| ARCH | Bash kept the workflow easy to inspect and carry on a drive. | Bash still handles prompts and invokes the tools. Node helpers compare paths and file content, keep transfer records and report failures. This adds a Node runtime requirement and two files to deploy together. |
| WORKFLOW | The interactive menu let the operator toggle verification and continue after a mismatch. | The prompts now ask for the card, title and additional cards. Verification is mandatory. A retry preserves the failed copy, which takes extra time and space. |
| FORMAT | A dated directory identified a card. Its presence alone could not show that the copy finished. | Transfer records and a separate list of expected cards allow verification before indexing. Keep these records with the shoot. Old scripts cannot interpret a pending session. |
| FORMAT | Common previews used hard links to save space. A basename or a suffix did not establish the source of a preview. | New copies have independent bytes. Two append-only logs track source associations. Old files keep their names and creating independent copies can consume more disk space. |
| FIX | ExifTool stored the shoot path as supplied to the shell. A different prefix could make the same RAW appear new. | Recognize the old path and re-extract the preview for comparison. An ambiguous reference or mismatched JPEG stops processing for inspection. |
| TWEAK | A successful copy could appear to include an index even when no RAW previews were found. | Transfer and indexing now report separate results. For a JPEG-only card the copy still succeeds. Use **Load images** on the copied JPEG folder to start a Viewer edit. |

### Migration on a working copy

The adapters can be called from Node in `media/img/my/work`. Loading the
modules does not run an import. They leave existing files intact.

- [`migrateSourceFile(root, src, recorded)`](media/img/my/work/process-archive.cjs)
  maps a known RAW's old ExifTool `SourceFile` such as
  `./shoot/card/DCIM/IMG.ARW` to `card/DCIM/IMG.ARW`. Supply absolute
  shoot and RAW paths. This matches a path only. Normal processing verifies
  an existing JPEG against a temporary extraction, including the old XMP
  command when needed. It leaves the original JSON and JPEG untouched.
- [`migratePreviewLog(log)`](media/img/my/work/process-archive.cjs) reads
  `.imagegrid-previews.jsonl` or `.imagegrid-resizes.jsonl` into a map.
  A missing log yields an empty map. The next gather or resize reserves
  unused names and logs only completed outputs. A repeated run checks
  the recorded hashes. Keep unrecorded previews and backups for comparison.
- [`migrateLegacyCard(copy, source)`](media/img/my/work/transfer.cjs)
  returns a transfer record in memory for one dated card directory only
  after a fresh comparison with the original card. With no source it
  returns `null`. A mismatch, including later additions to the copy,
  stops the comparison. This can only establish a match today. It cannot
  recover the original number of cards or certify a past transfer.
  It writes no receipts and never opens a session. Finish an old shoot
  with its original tools or import the original cards under a fresh title.

For rollback, keep the original drive layout and scripts together. Never
mix old and new scripts during an import or delete pending records to
bypass a failed check.


## Scripts

```
media
├── img
│   └── my
│       └── work
│           ├── sync-flash.sh
│           ├── transfer.cjs
│           ├── process-archive.sh
│           ├── process-archive.cjs
│           ├── compress-archive.sh
│           └── update-exif.sh
├── README.md
└── tree.sh
```

### Prerequisites

For the scripts to function they need the following in path:
- Node.js 24 or later (the Viewer CLI runtime, no additional npm packages)
- rsync (or pass `--cp`), Bash, exiftool and, for low-resolution previews, vips
- btrfs-utils (for the btrfs filesystem support)

And the ImageGrid Viewer CLI (the `ig` utility) either linked or globally 
installed, to do this run the following from the `Viewer/` directory:
```shell
sudo make devel-cli
```
or:
```shell
sudo make cli
```

For additional dependencies run:
```shell
make check
```


### `README.md`

A basic introductory description. This is here to introduce a new user
to the archive structure and basics.



### `sync-flash.sh`

Ingest media into the archive and prepare it for further steps in the 
workflow

This script can be run interactively:
```shell
$ ./sync-flash.sh
```

This will:
- Create the directory structure
  (see: [Archive directory structure](#archive-direcotry-structure))
- Copy and verify the contents of 1 or more external media
  to the archive directory
- Prepare the archive for further work via `process-archive.sh`
- Compress the archive via `compress-archive.sh`


Run in the archive work directory. For a two-card shoot, run
`./sync-flash.sh --multi --no-compress /Volumes/CardA Trip`, then
`./sync-flash.sh --multi --last --no-compress /Volumes/CardB Trip`.
Each card is copied to a hidden pending directory. SHA-256 covers all names,
empty directories, hidden files and file bytes before and after the copy.
Links and special files stop import. A failed transfer stops processing.
Keep the card unchanged and repeat the same command with
`--resume "/path/to/.ig-pending-..."` before the drive argument.
The first card is left in place. Each retry starts with an empty copy
directory. Earlier attempts stay under `.previous-*` in the transfer
receipt, so allow space for another full copy.

An open multi-card shoot has a hidden `.ig-multi-open` directory. The same
title continues that shoot across midnight. `--multi --last` requires an
existing open shoot. For a single card, omit both flags. Use a distinct title for
a different shoot. If reading a card failed before a pending directory
existed, retry the same command without `--resume`. Direct processing is
blocked until the last transfer succeeds or the interactive session ends.
Keep the session marker and each hidden `.ig-verified-*` receipt with
the copied cards. Before copying the last card, the script reads the earlier
copies again and compares them with their SHA-256 receipts. Interactive
imports remember the expected receipts between prompts. If a shoot goes
offline or its receipts change, the script stops before adding the next card.
Reconnect the original drive and check the shoot before continuing. After final confirmation,
every card including the last is verified again before indexing. If a copy or receipt
is missing or changed, restore it from a verified backup before retrying.
Keep the cards unchanged until the entire shoot is verified. For a second
shoot on the same day, choose a new title.

If all cards were copied and the final check failed, restore the verified
copies and receipts first. From the archive work directory, recheck the
existing session without importing the last card twice. Substitute your
actual directory name and confirm that all cards are present.

```sh
shoot="./- 20261231 - Trip"
node ./transfer.cjs --finish "$shoot" && ./process-archive.sh -c "$shoot"
```

After a later indexing failure, retry
`process-archive.sh` on the existing shoot instead of copying again.
Compression is enabled where supported unless `--no-compress` is set.
A local snapshot hook still runs after a successful build if present.

### `process-archive.sh`

Process the synchronized data for use with [ImageGrid.Viewer](../Viewer).

```shell
$ ./process-archive.sh [FLAGS] PATH
```

This will:
- Extract previews from RAW files
- Extract metadata
- Build index

Keep the shell wrapper and its .cjs helper together. Pass an absolute or
relative shoot path. With `-c` or `--common-previews relative/folder`, each
card keeps its own files. The combined directory allocates unused names
and records the mapping and content hashes in `.imagegrid-previews.jsonl`
beside it. Keep this log with the archive. Existing previews and legacy
`.~1~` backups are left in place. A changed input gets a new copy.
Low-resolution previews use a separate `.imagegrid-resizes.jsonl` log.
A size conversion reuses a previous output only if both file hashes match.
An old preview without a record keeps its name and a new copy gets a suffix.
New extraction metadata records SHA-256 for the RAW and the extracted
JPEG. A mismatch stops indexing. Check the original and preserve the
existing preview and metadata before reimporting into a fresh directory.
Legacy pairs without hashes are checked against a temporary extraction.
Direct processing stops before indexing when a card transfer is pending.
Run one writer per shoot. A missing embedded JPEG reports the source and
stops indexing. Supply the missing preview or investigate the RAW before
retrying. `--skip-previews` skips resizing and gathering, `--skip-all`
makes no changes.




### `compress-archive.sh`

Compress archived files.

```shell
$ ./compress-archive.sh [FLAGS] PATH
```

This is designed to selectively compress uncompressed raw files (Sony) achiving +/- 2x compression factor.

By default this uses filesystem compression, supporting ntfs (on windows) and btrfs transparent native compression, but can be configured to use various archiving formats. Both gzip and bzip2 keep the input file.



### `update-exif.sh`

Update EXIF from the matching PSD or use `--raw` for ARW in the parent or one level below it. The original JPEG is kept with the suffix `_original`. Missing or ambiguous sources and existing backups stop the update.

```shell
$ ./update-exif.sh [FLAGS] PATH
```


### `tree.sh`

Generte and check arcive file list.

This provides a basic and fast way to check high level tree consistency
against mostly humn-error.



## Archive directory structure


```
media
├── img
│   ├── my
│   │   └── work
│   │       ├── - 20240310 - shoot directory (multi flash card)
│   │       │   ├── 20240310.001
│   │       │   │   ├── ...
│   │       │   │   └── preview (RAW)
│   │       │   ├── 20240310.002
│   │       │   │   ├── ...
│   │       │   │   └── preview (RAW)
│   │       │   ├── ...
│   │       │   └── preview (RAW)
│   │       ├── - 20240310.001 - shoot directory (single flash card)
│   │       │   ├── ...
│   │       │   └── preview (RAW)
│   │       ├── 20240310 - shoot directory (fully sorted)
│   │       │   └── ...
│   │       └── ...
│   └── others
│       └── ...
├── video
│   └── ...
├── ...
└── tree.sh
```

Index root directory (single source media)
```
<date>.<index> - <info>/
```

Index root (multiple source media)
```
<date> - <info>/
```

Each synchronised media is stored in:
```
<date> - <info>/<date>.<index>/
```




Leading `"-"` indicates a not fully sorted shoot. 

```
- <date> - <info>/
```

This is the default as created by `sync-flash.sh`, renaming (removing the leading `"- "`) should be done by the user.


