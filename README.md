# ImageGrid

**A digital contact sheet for photographers.** Move left and right through a shoot. Lift the frames you want to see again into the row above. On the next pass, start there.

[Download a test build for macOS, Windows or Linux](https://github.com/wotori/ImageGrid/pull/1) · [Open the ZIP](Viewer/doc/build-review.md) · [Save and recover an edit](Viewer/doc/index-guide.md)

![ImageGrid showing thirteen street photographs on three ribbons. A red frame surrounds five boys in the middle row.](Viewer/doc/images/naples-ribbons.jpg)

*Naples, 1944. Photographs by [Wayne Miller](https://www.magnumphotos.com/photographer/wayne-miller/), U.S. Navy. [Image sources](#photographs)*

## Which picture comes next?

Start with the five boys in the red frame. There are two ways to move forward.

- Press <kbd>→</kbd> to see the laughing boy, the next photograph on this **ribbon**.
- Press <kbd>)</kbd> from the same starting point to see the girl in the headscarf, the next photograph in the **full sequence**. She’s on the ribbon below.

Each ribbon is a row you can browse on its own. Moving a photograph up or down keeps its place in the sequence. You can compare two picks that were a hundred frames apart, then go back to the moment just before either one.

## From thirteen frames to three

Look at the two photographs on the top ribbon. In each, one child holds another. Now look at the boys’ arms in the middle row.

Press <kbd>Shift</kbd> + <kbd>↑</kbd> to lift that group portrait. It slips between the two pictures above. Move up to their ribbon with <kbd>↑</kbd> and press <kbd>F2</kbd> to see it alone.

![The top ribbon in isolation. Two children walking arm in arm, five boys with arms around each other, and a girl holding a baby.](Viewer/doc/images/naples-selection.jpg)

The same gesture now runs through all three photographs. Press <kbd>Esc</kbd> to bring the rest of the shoot back.

You decide what each ribbon means. On the first pass, ask *Would I look at this again?* On the next, try *Which three belong together?* You can make that first choice long before you know what the finished series will look like.

## Try it on a shoot

Press <kbd>O</kbd>, pick a folder and choose **Load images**. Start with a handful of photographs you know well. The first time you lift a frame, ImageGrid creates a new ribbon for it. After saving, open the same folder and choose **Load index** to return to your edit.

| To do this | Press |
| --- | --- |
| Browse the current ribbon | <kbd>←</kbd> / <kbd>→</kbd> |
| Switch ribbons | <kbd>↑</kbd> / <kbd>↓</kbd> |
| Lift a frame or move it down | <kbd>Shift</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> |
| Follow the full sequence across ribbons | <kbd>(</kbd> / <kbd>)</kbd> |
| Isolate a ribbon, then return | <kbd>F2</kbd>, then <kbd>Esc</kbd> |
| Undo or redo a move | <kbd>U</kbd> / <kbd>Shift</kbd> + <kbd>U</kbd> |
| Save the index | <kbd>Ctrl</kbd> + <kbd>S</kbd> |
| Show keyboard bindings or the Help menu | <kbd>?</kbd> / <kbd>F1</kbd> |

On macOS you can also use **⌘S** to save, **⌘Z** to undo, **⇧⌘Z** to redo and **⌘C** to copy the current picture and its path.

A **crop** in ImageGrid temporarily narrows the set of photographs on view. You can crop again inside it and step back one level at a time. Save a selection as a **collection** to try a different sequence for a book, a portfolio or a client.

### A second pair of eyes

Choose **File → Client review** to hand someone the current selection. They can step through it with **←** and **→**, press **Space** to pick frames, and switch to **Picks only**. **Copy list** gives you the filenames and their positions in the sequence. Closing the review clears the picks and leaves your edit untouched.

### Where the edit lives

ImageGrid saves your arrangement in a local `.ImageGrid` index. Moving a frame between ribbons leaves the original file in place. The index also keeps tags, bookmarks and save history. You can export ribbons as directories when you’re ready to share the edit.

## Run the Viewer from source

Use Node.js 24 with npm, Bash and GNU Make. See the [build and test guide](Viewer/doc/build-review.md) for platform tools. From a checkout of this repository, run

```sh
cd Viewer
npm ci
make run
```

For a list of CLI commands, run `node ig.js -h` from `Viewer/`. The Help menu in the app includes **Action help**.

The [Viewer](Viewer/) contains the Electron app and the `ig` command line. The separate [archive scripts](Archive/) import cards and generate RAW previews. They verify card contents before processing and allocate separate names for conflicting previews. Try a copy first and keep the original cards until you have checked your backup. For a tour of the code, start with the [project layout](Viewer/doc/PROJECT-LAYOUT) and the [ribbon data model](Viewer/imagegrid/data.js).

## Photographs

The screenshots show an example edit of Wayne Miller’s [Naples photographs](https://commons.wikimedia.org/wiki/Category:Historical_images_of_Naples_by_Wayne_Miller), made in 1944 for the U.S. Navy and held by the U.S. National Archives. The sequence and selections are for this demonstration.

<details>
<summary>Source records for all 13 frames</summary>

Wikimedia Commons identifies these U.S. government photographs as public domain in the United States. The links follow the first screenshot from left to right.

- **Top** · [Crossing the street](https://commons.wikimedia.org/?curid=70782815) · [Brother and sister](https://commons.wikimedia.org/?curid=48465429)
- **Middle** · [Cart](https://commons.wikimedia.org/?curid=48465275) · [At work](https://commons.wikimedia.org/?curid=49237510) · [Five boys](https://commons.wikimedia.org/?curid=48465274) · [Fruit](https://commons.wikimedia.org/?curid=48465276) · [Street game](https://commons.wikimedia.org/?curid=49237503)
- **Bottom** · [Doorway](https://commons.wikimedia.org/?curid=48465428) · [Newspapers](https://commons.wikimedia.org/?curid=49237516) · [Laundry](https://commons.wikimedia.org/?curid=49237509) · [Headscarf](https://commons.wikimedia.org/?curid=49237501) · [Waterfront](https://commons.wikimedia.org/?curid=49237498) · [Mother at work](https://commons.wikimedia.org/?curid=70782830)

</details>

<details>
<summary>Maintainer’s note · 25 January 2022</summary>

About a year ago the project reached a stable state for most of my use-cases
thus development stagnated a bit and went into "if something goes wrong
write it down and continue on" mode.

During this period we've accumulated:
- quite a list of known bugs (mostly minor)
- quite a backlog of breaking updates of upstream software (electron)

In addition to this and a couple of other events I had trouble finding
motivation to dig in.

It is about time to schedule a big revision run to fix the accumulated
set of issues and implement several planned features.

</details>
