# ImageGrid

ImageGrid is a digital contact sheet for selecting and sequencing photographs.
Each row is a **ribbon**. Lift a frame onto the ribbon above to try it in your
edit. It keeps its place in the full sequence, with the alternatives still in view.

![ImageGrid showing three ribbons of photographs, with five boys framed in red on the middle ribbon](Viewer/doc/naples-ribbons.jpg)

*Naples, 1944. [Photographs by Wayne Miller, U.S. Navy](https://commons.wikimedia.org/wiki/Category:Historical_images_of_Naples_by_Wayne_Miller).*

Which picture fits between the two on the top ribbon? With the five boys in
the middle, notice the arms around shoulders. Swap in the laughing boy and
the smile in the last frame stands out.

## Try it

[Linux and Windows test builds](https://github.com/flynx/ImageGrid/releases/tag/release-latest) · [Build notes](Viewer/doc/BUILD-NOTES)

To run from source, open [Viewer](Viewer/) in a terminal and run `npm ci`,
then `make run`. The [Makefile](Viewer/Makefile) uses Bash and GNU sed (`gsed` on macOS).

1. Press `O`, choose a folder of JPEGs and select **Load images**.
2. Browse with `←` and `→`. Lift a few frames with `Shift+↑`.
3. Press `↑` to enter the new ribbon, then `F2` to see it alone. Press `Esc` to return.
4. Save with `Ctrl+S`. To resume, open the same folder and select **Load index**.

---

20220125:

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



