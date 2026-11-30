# Review round 5 (the landslide zone, sheet seams, Back, and the keyboard)

## Summary

Round 5 works through round 4's "Still open" list and one thing the owner saw after it: the landslide zone. As an ochre wash it went muddy over the indigo cells and tan over "No year", and at Palos Verdes a straight line ran through it where two of the state's map sheets meet. This round redrew the zone, removed the sheet seams from its fill and its outline, and closed most of what round 4 left open.

One integration pass then walked the site by eye at 390x844 and 1440x900, fixed four things, and wrote this file. `docs/design.md`, `docs/site-modules.md` and `docs/architecture.md` describe the page as it now is; this file records what changed and what is still open.

- **Landslide** is a pale yellow, opaque while there are era cells under it, a wash with an outline at building zoom.
- **No sheet seams.** The liquefaction and landslide fills are unbroken across the state's map sheets, and neither outline strokes a sheet edge.
- **Back works as a reader expects.** A zone switch and Northridge mode each get a history entry, and Back returns to the moment the reader left.
- **The keyboard reaches the map before the charts.** Tab goes title, search, key, map, then the rail's charts.

## Accepted

- **A. Landslide zone.** `site/js/era.js`: fill `#f7e98c` (was the ochre `#dca81c` at 0.2 to 0.42), line `#a8900f`. `site/js/zones.js`: the fill is at full opacity from z9 through z14.6, while there are cells under it, and thins to 0.7 by z15.2; a see-through yellow over indigo mixes to khaki, and at 0.9 the cells still checkered it. The outline starts at z14.6, where the fill thins: over the cells the fill is its own edge, and outlines on 21,942 slivers turn to mud. The era of a cell under a sliver is hidden at county zoom and comes back on the buildings.
- **B. Fault zone band.** `site/js/zones.js`: from z14 a 10px ink band at 0.3 runs inside the zone's dashed edge (`zone-ap-band`, offset inward) and follows the Fault zone switch. At building zoom the gray wash alone read as pavement. The fill is unchanged at 0.1.
- **C. Where zones overlap.** The liquefaction stipple is drawn above every zone fill and its light dots carry a 0.4px dark rim, so a landslide sliver inside a liquefaction zone keeps the dots on its yellow. Fill order from the bottom: fault zone, liquefaction, landslide.
- **D. Sheet seams, and tests.** `pipeline/zones.py`: `SeamGrid` and `stitch_seams()` move the two sheets' sides of a shared edge to the course midway between them when they face each other at most 10 m apart (a vertex moves at most 5 m; nothing off a seam moves). `edge_features` writes `slide-edge` beside `liq-edge`: the stitched rings with the seam segments left out, in the z13 tiles only. `pipeline/tiles.sh` passes `--detect-shared-borders`. `site/js/zones.js` draws the landslide outline from `slide-edge`. `pipeline/tests/test_zone_edges.py` is the project's first test file: 11 tests on the seam rule, the stitch, and the outline runs. `site/data/zones.pmtiles` rebuilt with seven layers; cells and buildings archives untouched.
- **E. History and Back.** `site/js/state.js`: a change of block, of a zone switch, or of Northridge mode pushes a history entry; camera and time writes still replace. Before a push, the entry being left is rewritten with the state just before the change, and the replay keeps `t` current while it plays, so Back returns to the moment left. This reverses round 4's rejection of a history entry per zone switch: without one, Back after a toggle on a fresh page left the site.
- **F. Northridge, last frame.** `site/js/replay.js`, `site/js/quakes.js`: when the run ends, the marks still alive live out their lives with the playhead at rest and settle to their residue, so the mainshock is the brightest mark left.
- **G. Reduced motion.** Under `prefers-reduced-motion: reduce` the camera jumps instead of flying, the clock does not rest on the mainshock, and the last frame is drawn settled at once (`site/js/map.js`, `replay.js`, `shaking.js`, `drawer.js`, `timeline.js`, and the CSS blocks in `app.css`, `block.css`, `replay.css`).
- **H. By address.** `site/js/blockview.js`: the height scale's floor is 4 m (was 12 m), so a block of one-story houses fills the strip. A block of sheds still tops out at one story.
- **I. By era keyboard.** `site/js/chart.js`: the era columns are one tab stop; the arrows, Home and End move along them, the tooltip follows focus, and Escape puts it away without closing the block panel.
- **J. Search ranking.** `site/js/search.js`: with a house number typed, that number first, then the nearest numbers on the street, each number in the larger place first (footprints in `meta.byCity`); with no number, the larger place, then the lowest number.
- **K. Credits.** `site/js/map.js`: the map credits fold at load on every screen; the (i) button opens them. They stayed open about 6 seconds on the desktop.
- **L. Rail split and Tab order.** `site/index.html`: `#rail-body` is a `section` after `#stage`, no longer inside `#rail`. `site/css/app.css`: the desktop grid has rows `auto minmax(0, 1fr) var(--band-h)`; the rail head (title and search) stays put and the body scrolls under it. On the phone both are `display: contents`, as before.
- **M. Water.** `#a3aec5` (was `#c3c9d6`) in `site/style/basemap.json`, `MAP.water` in `site/js/era.js` and `--map-water` in `site/css/app.css`: darker than the liquefaction tint, so the two separate by lightness under red-green color blindness.
- **Integration pass (fixed here).**
  - `site/css/app.css`: the rail head keeps 16px under the search and the headline's top margin is 8px (24px in all, as before). Scrolled text now goes out of sight 16px below the field; it was clipped against the field's border.
  - `site/css/app.css`: on the phone, a page with no map (`body[data-nomap]`) left a 540px empty frame under its one sentence. The frame is now as tall as the sentence, which lines up with the gutter.
  - `site/js/search.js`: a numbered query with no direction found only the street's direction-less addresses when one had that number: `200 main st` listed `200 Main St, El Segundo` and not `200 N Main St, Los Angeles`. It now takes that number on the street with or without a direction; the nearest other numbers are listed only when the number is nowhere on the street.
  - `docs/design.md`: the By address formula (`max(4, tallest h on the block)`), the rail head's padding, and the paragraph on sheet seams (it still said a hairline could show between two sheets' fills). `docs/site-modules.md`: `slide-edge` beside `liq-edge`, the search matching rule, and the phone frame without WebGL.

## Rejected (with reasons)

From the groups' notes in `docs/design.md`, and from this pass.

- **A see-through landslide fill over the cells.** Yellow is the indigo's complement; any tint mixes to khaki or brown. At 0.9 the cells showed through as a checkerboard.
- **Hatch, dash or line textures on the landslide zone.** On slivers a few pixels wide they break up into specks.
- **A landslide outline at county zoom.** Thousands of slivers; the outlines turn to mud.
- **A hue or a heavier fill for the fault zone.** Red or orange would read as a verdict, and a heavier fill hides the buildings in the zone. The band is ink.
- **A lighter water.** No lighter water clears both the liquefaction tint and the bare ground.
- **Stitching sheets that disagree.** Sides more than 10 m apart, a zone with no neighbour across the sheet edge, and a zone's own stair step on a sheet line stay where the state drew them.
- **Reordering the DOM in this pass so the phone's Tab order matches what the eye sees.** The headline and the band would have to move, which changes the desktop order just fixed. Left for a decision; see Still open.

## Owner decisions

- **Water against "No year".** The darker water is close to the gray of a "No year" cell (ΔE 3.6, was 10.4) and nearer the lightest era (9.2, was 16.8). They meet only along the shore at county zoom. Say so if the harbor should read more clearly.
- **Publish the data with the code.** `site/js/zones.js` draws the landslide outline from `slide-edge`, which is only in the rebuilt `site/data/zones.pmtiles`. Without the archive the live map draws no landslide outline at building zoom.
- **Nothing is committed.** All round 5 changes are in the working tree.
- **`docs/screens/`** was not retaken. The captures predate the darker water and the rail split, and most predate the yellow landslide zone.
- **CGS written permission.** Carried from rounds 1 to 4.

## Verification

Served with `tools/serve.py` on port 5523; gstack headless browser at device pixel ratio 2; 390x844 and 1440x900. Judged from screenshots viewed at full size, and by driving the page with the keyboard.

### Verified

- **Tab order, desktop.** Skip to map, title, search, "What these mean", the three zone switches, the map, zoom and compass, credits, then the rail body (headline link, era columns, milestone links, All 88 places, the sort buttons, Method), then Play.
- **Rail scroll, desktop.** The title and search stay put; the body scrolls under them and clips 16px below the field.
- **Layout otherwise unchanged.** Home, the search dropdown, an open block with a selected building, Northridge (mid-run, late, last frame), and Method, at both sizes. No sideways scroll.
- **Water against liquefaction.** Port of Los Angeles at z13, Marina del Rey at z14, Long Beach at z16: slate blue water, pink dotted ground with a magenta edge. Not confused.
- **Landslide fill across sheets.** Palos Verdes (33.75, -118.3759) at z13 and z15.5 and the Santa Monica Mountains (34.125, -118.426) at z13, z15.5 and z16: no gap and no line along the sheet edge, at both sizes.
- **Liquefaction across sheets.** (34.250, -118.599) and (33.875, -117.9446) at z13 and z15.5: no gap in the fill.
- **Zones match the key.** Each switch removes its fill, outline and extras (the stipple; the band, the casings and the fault traces), empties its swatch and writes `zones=` to the URL. All on writes nothing.
- **Back.** After a zone toggle on a fresh page, Back restores the switch and stays on the page. Leaving Northridge mid-run for an address and going Back returns to Northridge paused at the minute it was left.
- **By era with the keyboard.** The arrows and End move a visible focus ring along the columns and the tooltip follows.
- **Reduced motion**, emulated through the browser's `Emulation.setEmulatedMedia`: the Northridge camera is in place at once, the clock starts with no hold, and the last frame is settled with the mainshock plain.
- **Without data, without a map.** Both states were set up in the page the way `main.js` sets them (not by breaking WebGL or the network). Search, key and band are hidden; the sentence and the Reload button sit in the rail.
- **Search.** `200 main st`, `500 main st`, `100 n main st`, `915 coronado`, `1234 colorado blvd`, `colorado blvd` and `200 North Main Street` list what the rule says, the larger place first.
- **Tests.** `python3 -m unittest discover -s pipeline/tests`: 11 pass. `node --check` passes on every file in `site/js`.
- **Console.** No errors on a clean load. (`ERR_CONNECTION_RESET` entries come from the local server dropping requests under load.)

### Measured

- `site/data/zones.pmtiles`: 10,197,316 bytes (was 9,061,168). Layers `ap`, `faults`, `liq`, `liq-edge`, `noeval`, `slide`, `slide-edge`.
- `liq-edge` 1,623 lines, 10,009 km; `slide-edge` 32,497 lines, 37,547 km (from `docs/architecture.md`).
- Seam stitch: a vertex moves at most 5 m; 99 in 100 move under 2 m (liquefaction) and 4.3 m (landslide).
- Desktop rail: 384px; search to headline 24px. Phone map frame 540px, about 89px with no map.

### Still open

- **Phone cell seams need a real phone.** Hairlines between era cells on a phone's GPU cannot be judged in a headless browser.
- **No real phone at all.** Every phone check is a headless browser at 390x844.
- **The By era tooltip covers the top of the tallest column** and its count when that column or its neighbour has focus or the pointer.
- **Phone focus order.** On the phone the headline is drawn above the search and the band above By era, but both come later in the DOM. Tab goes search, key, map, then jumps up to the headline link, and after Method jumps up to Play. Fixing it means a different DOM order for the phone or the desktop.
- **A landslide zone can end on a sheet line in a straight edge with no outline** where the two sheets disagree about the zone (34.125, -118.426 at z15.5 and closer). The state's data, drawn as published.
- **A short liquefaction outline runs along the sheet line at Lassen St** (34.250, -118.599, z15.5): a real edge that lies on the line, or a seam the rule missed.
- **Building flags use the raw polygons** (`load_zone_index`), not the stitched ones, so within a few metres of a sheet edge a flag can differ from the fill drawn.
- **Water against "No year"** (Owner decisions).
- **Northridge mid-run.** Before the last frame settles, late aftershocks at full strength are brighter than the mainshock's residue. By design, but it is what a paused frame shows.
- **A link with both `map=` and `block=`** keeps the `map=` camera, so a county-zoom link with a block opens the panel without going to the block.
- **A place label is clipped at the left edge of the desktop stage** at the opening view.
- **Without WebGL and without data** were checked by setting the state in the page, not by a browser with WebGL off or a failed download.
- **The "Not evaluated" swatch in the key is faint**, as in round 4.
- **`docs/screens/` is a round behind** (Owner decisions).
- Carried and unchanged: contour lines pass under buildings at z14 and closer; frame rates are from a headless browser only.
