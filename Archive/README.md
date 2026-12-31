# Photo archive template directory

The contents of this are copied to each archive drive root.

```shell
$ cp -R ./media PATH_TO_ARCHIVE_DRIVE
```

The scripts are stored with the archive for generational compatibility,
both building and documenting the structure the archive was created with.

## Using the packaged Viewer

The executable in the desktop ZIP can import a card, verify an untouched
copy, index camera JPEG folders, resize previews with sharp, compress
files with gzip and compare directory listings. These operations need no
separate installation of Bash, Node, rsync or the ImageGrid CLI. Open a
terminal in the extracted ZIP directory. On Windows, use PowerShell.

| Platform | Command |
| --- | --- |
| Windows | `.\ig.exe archive --help` |
| macOS | `./ImageGrid.Viewer.app/Contents/MacOS/ImageGrid.Viewer archive --help` |
| Linux | `./ig archive --help` |
| Prepared source checkout, from Viewer/ | `node ig.js archive --help` |

### First copy

Start with a disposable card folder. Create an empty destination on a
separate drive. The examples below assume that `D:\Shoots` already exists.

```powershell
.\ig.exe archive import --copy-only --to D:\Shoots E:\DCIM --title Trip
```

This copies the selected folder, including hidden files and empty
directories. Use `E:\` for the whole card if every entry can be read.
A protected system folder, a link or an unreadable file stops the copy.
Always check which drive and folder you selected. Keep the original media
and a separate backup. The commands below use the shoot path printed by
the importer. Substitute your actual path, including the leading dash.

```powershell
.\ig.exe archive verify "D:\Shoots\- 20261231.001 - Trip"
.\ig.exe archive process --jpeg "D:\Shoots\- 20261231.001 - Trip"
```

**Verify before indexing.** Each receipt covers the original directory
tree, names and file bytes. A new index, a preview, an edited file or
a new hidden file inside the copy changes that tree. For later checks
keep an unprocessed copy. Receipts cannot prove that a missing card and
its own receipt were both removed after a session closed.

For a working copy, `import --jpeg` combines verified copying and camera
folder indexing. Each folder with visible JPEGs gets its own normal
Viewer index, which may include other supported images in the folder.
The camera remains unchanged. Open the copied folder with **Load index**.
Without either mode, import looks for embedded RAW previews. That step
and `archive exif` require **ExifTool** on PATH. If processing fails
after a successful copy, fix the cause and run `archive process SHOOT`
on the existing shoot. Keep the command output and the card.

### Several cards and recovery

These examples use the installed `ig` command. The executable paths above
work with the same arguments. Use one writer per destination.

```sh
ig archive import --to ./shoots --copy-only --multi ./A --title Trip
ig archive import --to ./shoots --copy-only --multi --last ./B --title Trip
ig archive verify "./shoots/- 20261231 - Trip"
```

- A second card requires the same title and destination. Use the same
  processing flags each time. The closing command selects the processing
  mode for the whole shoot. `--interactive` offers prompts in a terminal.
- If a transfer stops, keep the source unchanged. Use the printed pending
  directory and repeat the original options with
  `ig archive resume PENDING --to ./shoots --copy-only --multi --last ./B --title Trip`.
  Earlier attempts are preserved. Have room for another full copy.
- If all cards are present and only final confirmation was interrupted,
  `ig archive finish SHOOT` rechecks the recorded cards and closes the
  open session. This command never adds a card or starts indexing.
- `ig archive process -c SHOOT` gathers common RAW previews.
  `archive previews` is an alias for `archive process`.
  `-l` also makes smaller previews. Neither option applies to `--jpeg`.

### Maintenance

| Command | Scope and cost |
| --- | --- |
| `ig archive check --snapshot DIR` | Record a dated listing and rotate `.tree/CURRENT` to `LAST`. Inspect differences first. |
| `ig archive check DIR` | Compare names and sizes without writing. A missing baseline or changed listing gives a nonzero exit. This cannot detect a same-size replacement. |
| `ig archive compress --gzip SHOOT` | Create separate gzip copies of ARW files. Keep the originals and refuse occupied output names. Use `--ext EXT` for another extension. |
| `ig archive compress SHOOT` | Request filesystem compression where supported. Uses compact.exe on Windows or btrfs on Linux. `--bzip2` requires the external bzip2 executable. |
| `ig archive exif --raw DIR` | Copy EXIF to matching preview JPEGs and retain backups. Use `--psd` for PSD sources. Resolve ambiguous matches before retrying. |


## Reviewing the archive changes

These are templates for **new shoots**. Keep the scripts that came with an
existing drive. Try the new set together in a separate work directory on
copies. None of these helpers has to run to open a Viewer index.

| Label | Previous behaviour and purpose | Change and trade-off |
| --- | --- | --- |
| ARCH | Bash kept the workflow easy to inspect and carry on a drive. | The [CLI](../Viewer/archive.js) and shell entry points share Node helpers for prompts, copying and verification. The shipped app already has Node. A standalone drive needs Node 24 and the complete helper set. The native copier keeps bytes and times. Use the old tools when preserving filesystem-specific attributes matters. |
| WORKFLOW | The interactive menu let the operator toggle verification and continue after a mismatch. | The prompts now ask for the card, title and additional cards. Verification is mandatory. A retry preserves the failed copy, which takes extra time and space. |
| FORMAT | A dated directory identified a card. Its presence alone could not show that the copy finished. | Transfer records and a separate list of expected cards allow verification before indexing. Keep these records with the shoot. Old scripts cannot interpret a pending session. |
| FORMAT | Common previews used hard links to save space. A basename or a suffix did not establish the source of a preview. | New copies have independent bytes. Two append-only logs track source associations. Old files keep their names and creating independent copies can consume more disk space. |
| FIX | ExifTool stored the shoot path as supplied to the shell. A different prefix could make the same RAW appear new. | Recognize the old path and re-extract the preview for comparison. An ambiguous reference or mismatched JPEG stops processing for inspection. |
| TWEAK | A successful copy could appear to include an index even when no RAW previews were found. | Transfer and indexing now report separate results. For a JPEG-only card the copy still succeeds. Use `--jpeg` to build indexes on the copies. This creates files that change the original transfer fingerprint. |
| ARCH | Command-line vips and a system-wide ig were easy to swap. Windows users had to install each tool. | The packaged CLI uses its own sharp and starts a fresh bundled indexer for each folder. No separate CLI setup. A fresh process costs time and resized JPEG bytes may differ between encoders. |
| WORKFLOW | rsync and compression were useful defaults on a configured Unix workstation. | The new command copies through Node and leaves compression off by default. The shell entry keeps its Unix defaults and optional snapshot hook. The native copy omits ACLs and other platform-specific metadata guarantees. |
| FORMAT | Paths in transfer hashes, preview logs and ExifTool records previously followed the host OS. | Use forward slashes for new records. [Receipt comparisons](media/img/my/work/transfer.cjs) also accept an older Windows digest on Windows. The extra comparison can read a card twice. No records are rewritten on read. |
| FIX | Setting the hidden attribute kept index files out of the way in Explorer. A missing attrib tool could crash a successful save. | [Folder hiding](../Viewer/imagegrid/file.js) uses the system directory and warns on failure. The index remains usable and may be visible. |
| TWEAK | Refreshing .tree with every check was convenient for keeping snapshots. | A read-only check leaves the baseline intact until the operator explicitly records a snapshot. The wrapper still records one. |

### Migration on a working copy

The first three adapters can be called from Node in `media/img/my/work`.
Loading the modules does not run an import. They leave existing files intact.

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

- [`matches(root, expected)`](media/img/my/work/transfer.cjs) checks the
  canonical receipt hash and falls back to the old Windows calculation on
  that OS. Verify old Windows receipts there before moving a shoot. Keep
  pending sessions with the original importer. A hash cannot be converted
  to a new path representation without rereading the files.
- [Tree checks](media/tree.cjs) read existing text listings, normalizing
  CRLF when comparing. Filesystem directory sizes, name sorting and
  output from other tree versions can differ. Keep the old listing
  and review differences before taking a new snapshot.

For rollback, keep the original drive layout and scripts together. Never
mix old and new scripts during an import or delete pending records to
bypass a failed check.


See the [multi-card test](../Viewer/test/portable-transfer.test.js),
[preview cases](../Viewer/test/portable-previews.test.js),
[maintenance checks](../Viewer/test/portable-maintenance.test.js) and
[package check](../Viewer/scripts/check-archive.cjs) for reproducible examples.

## Scripts

```
media
├── img/my/work/
│   ├── sync-flash.sh
│   ├── sync-flash.cjs
│   ├── transfer.cjs
│   ├── process-archive.sh
│   ├── process-archive.cjs
│   ├── compress-archive.sh
│   ├── compress-archive.cjs
│   ├── update-exif.sh
│   └── update-exif.cjs
├── README.md
├── tree.cjs
└── tree.sh
```

### Prerequisites

These requirements apply to the **standalone drive wrappers**. Copy
the complete media directory. Use Bash, Node.js 24+ and rsync on Unix
(or `--cp`). Processing uses ExifTool for RAW extraction, vips for
standalone resizing and the installed `ig` command for indexing.
The [optional Btrfs snapshot hook](snapshot.sh) remains Linux-specific
and is invoked only by the drive wrapper. Filesystem compression also
requires the corresponding local tools. Run `make devel-cli` in a prepared Viewer/
checkout to link the CLI. The packaged commands above do not require
the template on your archive drive.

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
  (see: [Archive directory structure](#archive-directory-structure))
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

Record a new inventory and show a sample of differences from the
previous one. The wrapper invokes `tree.cjs --snapshot`. Use the
read-only `archive check` command to compare before accepting changes.
The .tree folder may be visible in Explorer.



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


