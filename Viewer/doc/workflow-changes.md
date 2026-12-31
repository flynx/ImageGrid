# Decisions at the editing desk

[Review map](revision-overview.md) · [Storage and migration](format-migrations.md) · [Desktop](architecture-decisions.md)

The common question is what should still be true when the photographer returns to an edit. These comparisons describe observable behaviour and the practical reasons to keep or change it. Some failures occurred only in intermediate drafts. Each test link gives the concrete case.

## Keep the sequence the photographer chose

| Kind | Earlier approach and why it was useful | Decision and cost | Check |
| --- | --- | --- | --- |
| FIX | A relative move was easy to replay while neighbours stayed put. Moving the last photo out of a ribbon could remove the destination needed by Undo. | Record ribbon identity, original neighbours, base and global order. Restore the removed ribbon beside its neighbour even after another import. More state per entry. | [Moves](../test/editor.test.js) |
| WORKFLOW | One journal could span edits made in a crop and in ALL. A command in a closed crop could then reorder the parent. | Keep moves scoped to their view. Closing the crop discards its local undo entries. Undo older moves without moving a newly imported ribbon. | [Selections](../test/selection.test.js) |
| FIX | Reusing the visible view when adding a ribbon avoided a second layout update. Hidden unsaved frames could disappear on return to ALL. | Add fresh identities to both the collection and ALL. Preserve hidden edits and keep named orders with their collection. More bookkeeping and no implicit deduplication by filename. | [Collections](../test/collections.test.js) · [Sort](../test/sort.test.js) |
| FIX | A common shortcut map shared defaults. Normal key repeat kept navigation simple. A window could change another window’s keys or a held modifier could dispatch twice. | Copy bindings per window. Handle Command, non-Latin keys and changes during repeats. Physical layouts and desktop shortcuts still need testing. | [Keyboard](../test/keyboard.test.js) |
| TWEAK | Looking up the first or last loaded image across every sparse row handled hidden edges uniformly. It was expensive on long edits. | Take a visible global edge directly, with the old lookup for hidden edges. Copy flat merge records cheaply and deep-copy nested ones. Two paths to maintain. | [Measurements](revision.md#measurements) |

## Finish a save before calling it saved

| Kind | Earlier approach and why it was useful | Decision and cost | Check |
| --- | --- | --- | --- |
| FIX | Clearing the dirty flag after writing was simple for one synchronous edit. A second edit or failed write could be overlooked. | Queue saves and clear only the matching state. A later edit can require another Save. Keep an unsaved recovery snapshot across failed loads at a memory cost. | [Storage](../test/storage.test.js) |
| WORKFLOW | Immediate close was convenient for browsing. An empty undo journal did not rule out a new collection, order or comment. | Ask before discarding user edits, including on a fresh import. Background EXIF cache completion alone can wait for the next save. A prompt adds an extra step. | [Desktop check](../scripts/smoke-desktop.cjs) |
| FIX | Deferred reads kept opening history cheap. A later comment or an unopened collection could come from a different revision. | Load comments for the selected date and materialize lazy collections for restores or a new snapshot. Additional reads can reveal a missing collection and stop recovery. | [Comments](../test/comments.test.js) · [Snapshots](../test/storage.test.js) |
| FIX | Metadata and previews could arrive while the user kept working. A late reply could change another photo’s marks or archive. | Bind requests to their source and dialog, await queue inputs and ignore stale results. A replacement view may have to read again. | [Metadata](../test/metadata.test.js) · [Queue](../test/queue.test.js) |

## Combine cards and deliver a selection

| Kind | Earlier approach and why it was useful | Decision and cost | Check |
| --- | --- | --- | --- |
| WORKFLOW | Reusing one source as the save destination avoided copying a combined shoot. Source collections can have the same title and different contents. | Keep merged views separate from each source. Open one card to edit its collections. Use **Export index** to keep a combined edit elsewhere. Requires space. | [Merge](../test/merge.test.js) |
| FIX | Filenames and cached thumbnails made quick imports cheap. Reused names could inherit another photo’s preview, tags or bookmark. | Preserve source paths and drop order. Read browser drops before replacing the view. Isolate nested indexes, retire removed IDs and track case-only renames. More file lookups. | [Drop](../test/drop.test.js) · [Sync](../test/sync.test.js) |
| WORKFLOW | A scan over the current view was convenient. A disconnected disk or a switch of archives during the scan could look like removal. | Synchronize from ALL, tie removal to the initiating archive and stop on inaccessible sources. Removed photos leave saved orders too. Offline cleanup may need another pass. | [Sync](../test/sync.test.js) |
| WORKFLOW | Direct writes into a reusable export folder were economical. Aliases could point back at originals or hidden indexes. | Resolve paths and protect every source. **Clean target** stages a replacement and keeps a hidden backup. Without it, a failed export may leave files. | [Repeat an export](index-guide.md#repeat-an-export) |
| FIX | Reusing existing previews avoided decoding. A wrong size, changed original or failed job could still yield apparent success. | Check available size and mtime, pair each preview with its source and await all output jobs. Timestamp-only changes may block delivery. Equal attributes and offline originals limit detection. | [Export](../test/export.test.js) |
| FIX | Applying a flip in each renderer avoided baking edits into originals. The axes disagreed with EXIF. | Align ribbon CSS, clipboard and resized pixels. Reset orientation on transformed output. Manually compensated edits need review. | [Mirrors](revision.md#mirrored-photographs) |

## Other workflows

| Kind | Earlier approach and why it was useful | Decision and cost | Check |
| --- | --- | --- | --- |
| ARCH, WORKFLOW | Showing the editor to a client kept all tools available. It also exposed editing controls. | A separate [sandboxed window](../review.js) opens a checked selection. Copy a list of picks before closing. Temporary picks disappear on close. This adds a second UI and provides no screen lock. | [Review](index-guide.md#let-someone-review-the-current-selection) |
| WORKFLOW | Shell arguments supported pipes and expansion. A filename could itself become shell input. | [Launch the editor](../features/external-editor.js) with literal arguments. Quotes group words. `$PATH` and `$TARGET` expand to the photo path. Move shell logic into a separately chosen wrapper. | [Editor arguments](../test/external-editor.test.js) |
| WORKFLOW | Reinitializing was a quick way to start over. It could also discard a prior selection in a batch job. | Repeated `init` updates the existing index. `repair --ro` avoids writes. Wait for previews and selected collection exports by title or ID. A failed operation now stops scripts that check exit status. | [CLI](../test/cli.test.js) |
| FIX | The app tracked its own fullscreen and playback commands. The OS could change focus or remove the display independently. | Follow native state, move stranded windows back and resume only an automatic pause. Native focus is asynchronous and needs a real window session for testing. | [Windows](../test/desktop.test.js) · [Playback](../scripts/smoke-desktop.cjs) |
| ARCH, WORKFLOW | Carrying Bash scripts on each drive kept the workflow self-contained. Transfer and preview ownership could be ambiguous across cards. | The [drive template](../../Archive/README.md#reviewing-the-archive-changes) shares its Node implementation with the packaged CLI. Verification and receipts travel with the shoot. Resume requires the original source. Extra copies and hashing cost disk and time. | [Card sessions](../test/card-session.test.js) |
| FIX | Batch compression and EXIF updates worked well with simple filenames and one metadata source. An ambiguous match could affect unrelated files. | Keep inputs during compression and stop on ambiguous EXIF sources. More temporary space and manual inspection may be needed. | [Archive](../test/archive.test.js) |
