# Saving and recovering an ImageGrid archive

The hidden `.ImageGrid` folder holds your edit history, including ribbon order, tags, marks, bookmarks and collections. Some saves contain only changes since an earlier save. Keep the whole folder together with the original photographs and any sidecars.

## Save a session

Use **File → Save** (⌘S on macOS, Ctrl+S on Windows and Linux) and wait for the save to finish before closing the window or ejecting a drive. If you made more edits during the save, save again. If a save fails, keep the window open, check free space, permissions and the drive connection, then retry. **File → Save with comment…** helps you find a particular edit later.

Reading EXIF in the background can finish after a save. The Viewer includes that cache in your next save or reads it again when needed. You can close the window without saving the cache. A new comment, rotation or other edit still needs its own save.

When a folder already has an index, use **Load index** to resume editing. A fresh **Load images** scan cannot replace a saved selection. Use **Export index** to keep an alternative edit in a new folder.

The Viewer asks before discarding an edited selection on close. Changing folders and switching history entries can replace the active selection. Save first.

Use one writer at a time, including the command line. If your local clock is behind the latest saved edit, ImageGrid refuses to record a new edit under an earlier date. Check the date and time zone or export to a fresh folder. Older versions timestamp saves to the second. New saves include milliseconds. If you switch back to an older version, work on a copy or wait until the next second before saving. An older save made in the same second can sort before its own starting point.

## Add photos and check replacements

Use **Load index** and return to the full archive before synchronizing the directory. Leave crops and collections first. When a missing photo is removed, synchronization also removes it from saved collections and named orders. A later addition with the same filename gets a new identity. The old preview files remain available to earlier revisions.

**Load images** starts a fresh edit. It ignores the existing index’s previews so an old thumbnail cannot identify an unrelated photo. This may take longer on a large folder.

**Load images to new ribbon above / below** also starts with fresh photo IDs. If you add a ribbon inside a collection, its photos appear in both that collection and **ALL**. Photos outside the collection keep their positions in **ALL**. Undoing an earlier horizontal move leaves the imported ribbon in place.

After combining folders, return to **ALL** and leave any crops to include the full selection. Use **Export index** in a new folder. Exporting a collection alone includes only the visible selection. **Clean target** cannot replace the original folders or their index directories.

**Client review** checks the available originals before opening the client window. If the selection changes during the check, open it again.

Before exporting a client collection, check the selected full-size frames. The original-file check applies to resized output, original copies, previews and index exports. You can still copy an available preview if the original drive is offline. Reconnect the drive to check the original before delivery.

If you see **Original changed since indexing**, stop and check the full-resolution photo against your backup. The file size or modification time differs from the saved record. Even a timestamp change alone can trigger this warning. Keep both versions. For a different photo, give it a new filename and restore the original from a backup with its timestamps intact before synchronizing again. For an intentional edit, keep it under a distinct filename alongside the original. Work on a copy if you need to rebuild the index.

These checks cannot establish identity if both size and modification time are unchanged, if old records lack the corresponding fields, or if the original is offline. Verify full-resolution photos before delivery.

## Back up and restore

For scripts, `saveIndex(otherFolder)` writes a complete index snapshot to a new destination. It leaves the active folder and its pending changes in place. The snapshot contains index records only. Use **Export index** for a separate copy with photos.

Close ImageGrid and copy each source folder to a separate drive. Include hidden files. Back up any linked originals outside those folders separately. On macOS or Linux, choose a new destination outside the source tree.

```sh
photos="/Volumes/Photos/June"
backup="/Volumes/Backup/June-01"
test ! -e "$backup" && cp -Rp "$photos" "$backup" &&
    diff -qr "$photos" "$backup" && echo "Backup verified"
```

Look for `Backup verified` before relying on the copy. To restore, keep the backup intact and use a new working directory.

```sh
copy="/Volumes/Photos/June-restored"
test ! -e "$copy" && cp -Rp "$backup" "$copy" && echo "Working copy ready"
```

Open the copy. Check the image count, ribbons, tags, marks and a few full-resolution originals. A cached preview can still appear when its original is offline.

## Recover an earlier edit

If a save stopped after publishing some files, history hides that revision and later edits that may depend on it. ImageGrid also blocks new saves to that damaged index. Opening an earlier revision uses the same date for its collections. A leftover staging directory with no published files does not block recovery.

* **The index opens.** On a working copy, choose **File → Edit history…** and select the last good save. Check the result. **File → Save (full)** records the restored state as a new revision.
* **The index fails to open.** Keep the error message and preserve the entire directory, including any `.saving-…` folder. Restore a verified backup first. Avoid deleting individual JSON files or rebuilding the damaged index in place.
* **Only a damaged copy is available.** In a fresh Viewer session, advanced users can open an earlier save from the developer console. Select the Electron Isolated Context in the console context menu. Use the absolute path of a working copy and the exact numeric prefix of an earlier JSON filename.

```js
await window.ig.loadIndex('/Volumes/Photos/June-recovery', '20260606112233040')
```

If it opens, inspect the result and use **File → Export index…** to a new folder. Reopen that export to verify it. Export captures the current view and can use resized photos or previews. Keep the original archive for its full history.

## Check a copy from the command line

Run these commands from a built `Viewer/` directory with Node.js 24 and all source drives connected.

```sh
node ig.js ls="$copy"
node ig.js info="$copy"
node ig.js repair="$copy" --ro
```

`--ro` reports proposed repairs without saving them. Review missing paths carefully. Running `repair` without `--ro` can remove references and save the changes. It cannot reconstruct missing files. Use `init` for a new folder. Repeating `init` on an existing index runs an incremental update and preserves earlier edits. Both commands operate on the specified photo folder. Run them separately for each card. To add new photos to an existing index or export resized images to a fresh destination, run the appropriate command.

```sh
node ig.js --no-progress update="$copy"
node ig.js --no-progress export from="$copy" to="/Volumes/Photos/June-proof" --image-size=1200
```

**Merged views** combine multiple source indexes. Open each source separately to access its named collections or save changes there. Direct saves from a merged view are blocked. To keep the combined arrangement, use **File → Export index…** to a fresh folder outside all sources. CLI `export` produces images only.

## Repeat an export

For a portable selection, use **File → Export index…**. Dropped files and external previews can have absolute paths. The export copies these under local filenames, resolving collisions, so you can reopen the result with the source drives disconnected. Check both the full images and their previews before handing it over.

* With **Clean target** enabled, ImageGrid prepares the new export separately. It moves the previous destination to a hidden sibling such as `.Picks.20270101120000001` before putting the new folder in place. Keep that backup until you have checked the result. Choose a destination clear of source indexes, originals and previews.
* With **Clean target** disabled, ImageGrid writes into the existing folder. Export index stops before copying if the destination already contains an index. A link inside the output path or an image name collision also stops the export. Files already copied during that attempt can remain. Choose a fresh folder if you need to keep the previous export intact.

### Export a named collection

Run `ig collections=card --full` for the ID and title. Give either one to
`ig export from=card "collection=Short list" to=./proofs`. A missing or
unreadable collection stops the export. Open each card separately when
working with multiple indexes.

### Let someone review the current selection

Choose **File → Client review** in the desktop app. The separate window
uses the visible local photographs in sequence, starting at the current
frame. Use **←** and **→** to browse, **Space** to pick or remove a photo
and **Picks only** to narrow the view. **Copy list** places the original
sequence numbers and filenames on the clipboard. **Esc** discards all
temporary picks. The review window cannot save to the index. This is a
courtesy viewing mode, not a way to lock the computer or protect a session
after the window is closed.
