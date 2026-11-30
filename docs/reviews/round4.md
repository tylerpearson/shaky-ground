# Review round 4 (what the owner saw on a phone)

## Summary

Round 4 starts from the owner, not from a reviewer. On their phone the owner found what three rounds had passed: the hazard key sat below the earthquake band, the map was short, the liquefaction zone was a faint teal wash that vanished into the dark cells at county zoom, the Landslide switch looked broken because No-year cells were a beige close to the landslide color, and the quake marks were too faint. Those were fixed before this round. The owner then asked for three more things: a shorter earthquake band on the phone, a liquefaction color that is not light blue, and an explanation on the site of what each zone means.

This round did those three and fixed what a second look at the screen turned up. Five groups made the changes. One integration pass then walked the whole site by eye at 390x844, 375x667 and 1440x900 (and 844x390 for the sideways phone), fixed five things the groups left between them, retook `docs/screens/`, and wrote this file.

- **Liquefaction** is magenta, with a light outline and a dot pattern, at every zoom. It is not mistaken for water, for an era, or for the landslide ochre.
- **What the zones mean** is on the page: "What these mean" in the key opens one lead sentence, one sentence per zone, and a link to Method. It is closed by default.
- **The phone band** is 110px, down from about 152px. The desktop band is 96px, unchanged.

## Why rounds 1 to 3 missed these

- **The reviews checked the page against `docs/design.md`.** The spec was the standard, and the spec was the problem: it named the teal, the beige No-year color, the tall phone band, the key's place under the band, and a key with no definitions. A page that matched it passed.
- **Colors were checked as values, not in place.** The liquefaction fill was correct in the stylesheet and in the key swatch. Nobody looked at it at low opacity over the darkest era cells at the opening zoom, where it disappeared.
- **The phone was a conformance stop.** Reviews took the first phone view, confirmed the parts were there, and went back to 1440x900. Nobody scrolled the phone page the way a reader does, so nobody saw that the key was a screen below the map it explains.
- **Switches were tested by state, not by sight.** The Landslide switch changed `aria-checked`, the layer and the URL, so it passed. On screen little changed, because the No-year cells around the zone were nearly the same color.
- **"No helper text" was applied as a rule.** Reviewers flagged missing definitions as a non-issue because the rule forbade them. The owner has now made zone definitions the one exception.

What changed in how this round was run: the spec was not a standard. Every check was a screenshot at device pixel ratio 2, looked at full size, at phone sizes first. `docs/design.md` was rewritten from the code afterwards.

## Accepted

- **A. Zones and key.** `site/js/era.js`: liquefaction fill `#c03a92` at 0.26, line `#8a1f66`, a `STIPPLE` dot pattern, and a one-sentence `means` on each zone; context buildings off an open block `#e6e7ee`, so they no longer read as No-year gray. `site/js/key.js`: the "What these mean" disclosure, a lead sentence, each zone's definition under its row, "More in Method" (`method.html#zones`), and each switch described by its definition. `site/js/format.js` exports `METHOD`. `site/js/zones.js`: a pattern registry; tables for overlays, line casings and fault traces; the liquefaction outline drawn from `liq-edge`; fault zone and fault traces cased in the ground color so they read over dark cells, all following the Fault zone switch; not-evaluated hatch 0.55 to 0.8. `site/css/app.css`: tokens, swatches, key layout, a border on the phone year ramp, the shared one-column query, a minimum height on the map frame.
- **B. Replay band and Northridge.** `site/css/replay.css`: the phone band is a 110px grid (a 44px column and the track; rows 28, 44, 26); the playhead ends at the foot of the trace; the pressed Northridge chip shows a close mark. `site/js/timeline.js`: axis labels skip any label within 8px of the last one. `site/js/replay.js`: Northridge mode lives in the store and the URL (`&replay=northridge`), survives a reload, follows Back and Forward, and ends when a block opens. `site/js/shaking.js`: contours show on a page opened paused in Northridge mode; casing 5.5px at 0.9 under a 2px line. `site/js/quakes.js`: the residue a kept mark settles to depends on magnitude (0.14 for M4 and below, up to 0.5 for the mainshock) at 0.4 of the base radius, so the aftershocks no longer blanket the valley.
- **C. Map, URL and screen query.** New `site/js/screen.js` (`PHONE_QUERY`, `phone`): the one string the stylesheets and the scripts share, `(max-width: 820px), (max-height: 520px)`, so a phone held sideways gets the one-column layout. `site/js/state.js` reads and writes `replay=northridge`. `site/js/main.js` applies a hash once on Back and Forward (it was applied twice, which cancelled camera flights). `site/js/map.js`: credits start folded on the phone, where they covered the bottom third of the map; quake rims and glow fade faster than the disc and the glow reaches at most 28px past the mark. `site/js/drawer.js` uses `phone`.
- **D. Block panel and rail.** `site/css/block.css`, `site/js/blockview.js`: a building with no recorded height is a filled bar in its era color, not an empty outlined box. `site/js/block.js` remembers the city a building arrived with, so the card keeps it after Back. `site/css/rail.css`: the shared query.
- **E. Liquefaction edge layer and docs.** `pipeline/zones.py` writes `liq-edge`: the liquefaction zone edges with the straight map-sheet seams removed (10,561 km of rings, 542 km of seams dropped, 1,624 lines). `pipeline/tiles.sh` takes a target (`all`, `cells`, `zones`, `buildings`). `site/data/zones.pmtiles` rebuilt with six layers, 9.1 MB; cells and buildings archives untouched. `docs/design.md`, `docs/site-modules.md` and `docs/architecture.md` rewritten from the code.
- **Integration pass (fixed here).**
  - `site/js/replay.js`: pressing the Northridge chip fell straight back to all years. The mode was written to the store before the playhead, and the replay's own subscriber ends the mode when the playhead is outside its window. The playhead is now written first.
  - `site/js/replay.js`: on the phone the Northridge camera stands back (zoom 9.7, was 10.5), so the first day's marks have the hills around them and do not fill the narrow map.
  - `site/css/block.css`: on the phone the Selected receipt takes a full row, and a long address wraps under its year in line with it. It was breaking "915 Coronado / Dr" across two lines in a half-width column.
  - `site/css/app.css`: a stray 12px gap above the zones group in the phone key (116px tall, was 128px).
  - `site/css/method.css`: the Method page now uses the shared one-column query.
  - `docs/design.md`, `docs/site-modules.md`: the phone Northridge camera, the phone receipts, and the order of the two store writes.

## Rejected (with reasons)

- **A phone band shorter than 110px.** The 44px play button and a readable date are the floor: 28px for the title and date, 44px for the button and trace, 26px for the year labels. Going lower drops the labels or the touch target.
- **Definitions always open in the key.** Open, the phone key is taller than the map above it. One tap opens them; the switches also carry them for screen readers.
- **Keeping teal at a higher opacity.** Teal reads as water beside the coast and the harbor, and it sits too close to the indigo ramp once it is strong enough to see. Magenta is the one hue the page did not use.
- **A lighter context color (`#ecedf2`).** `#e6e7ee` already reads clearly paler than No-year gray on roofs and walls.
- **Map-size dots in the key's liquefaction swatch.** At 12px spacing a 16px swatch holds one dot. The swatch uses a 6px grid.
- **A history entry for every zone switch.** Zone, time and camera writes replace the current entry by design; Back would otherwise step through every toggle.
- **A stronger fault-zone fill.** The zone is a regulatory band, not a hazard gradient. Its dashed, cased edge and the cased traces carry it; a heavier fill hides the buildings inside it.
- **Debug globals** (`window.__map`) to make checking easier: not added.
- **Re-tiling cells or buildings.** Only the zones archive changed.
- Nothing from rounds 1 to 3 was re-raised, except where the owner's request overrides it (zone definitions).

## Owner decisions

- **Publish the data with the code.** The new `site/data/zones.pmtiles` exists only on this machine. `site/js/zones.js` draws the liquefaction outline from its `liq-edge` layer. If the code ships without the archive, the live map draws the magenta fill and dots but no outline. `tools/publish_data.sh` force-pushes the `site-data` branch, so it was not run here.
- **Nothing is committed.** All round 4 changes are in the working tree.
- **`shots/` in the project root.** Two untracked captures (`nr-click5.png`, `nr-click11.png`, 8 MB) left by one of the groups. Delete them or leave them out of the commit.
- **Fault zone at building zoom.** It is the quietest of the three zones up close (see Still open). Say so if it should be louder.
- **CGS written permission.** Carried from rounds 1 to 3.

## Verification

Served with `tools/serve.py` on port 5420; gstack headless browser at device pixel ratio 2; 390x844, 375x667, 1440x900, and 844x390 as a spot check. Judged from screenshots viewed at full size.

### Verified

- **Zones at county zoom.** Liquefaction is a magenta wash with a pink outline and dots over the dark cells of South LA, Long Beach and the San Gabriel Valley. Landslide is ochre in the hills. The two stay distinct where they meet (Malibu, Hollywood Hills). No straight sheet seams in the outline around Compton, South Gate and Norwalk.
- **Zones at building zoom.** Liquefaction is pink ground with dark dots and a dark line; landslide ochre; the fault zone a dashed, cased band with its traces.
- **Switches.** Each one removes its layer with its pattern and casings. Landslide off removes the ochre and writes `#zones=liq,ap`. No-year cells are gray and are not confused with it.
- **Zone definitions.** Present in the key, closed by default, tidy open and closed at all three sizes. The four sentences agree with Method's Hazard zones section. Not evaluated reads as "not a finding that the ground is clear". Keyboard focus shows on "What these mean" and on the switches.
- **Phone layout.** The year ramp and the key are with the map, above the band. Credits are folded on load. The band is 110px and nothing overlaps in it.
- **Replay.** Play, pause, scrub. Northridge on the phone and the desktop: the chip shows its close mark, the contours appear after the flight, the aftershocks settle to faint dots with the mainshock still plain, a second press returns to all years.
- **Block panel.** Phone and desktop, a block and a single building card. No empty boxes in By address.
- **Method page** at 375 wide and at 844x390.
- **No sideways scroll.** `scrollWidth` equals the viewport on the map page and Method at 375, 390, 844 and 1440.
- **Console.** No errors on a clean load. (Entries reading `ERR_CONNECTION_RESET` appear only when the test harness navigates away mid-load.)
- **Archive.** `pmtiles show site/data/zones.pmtiles` lists `ap`, `faults`, `liq`, `liq-edge`, `noeval`, `slide`.
- **Screens.** `docs/screens/desktop-overview.png`, `desktop-block.png`, `desktop-northridge.png` (1440x900) and `phone-overview.png`, `phone-block.png` (390x844 at 2x) were retaken. Two were added: `phone-map.png` (the map, the year ramp and the band at rest) and `phone-northridge.png` (Northridge mid-run).

### Measured

- Phone band 110px (about 152px before: a 56px transport row over the 96px track). Desktop band 96px.
- Phone key, closed: 116px. Desktop key: 230x236 closed, 322x514 open.
- Northridge camera: zoom 10.5 on the desktop, 9.7 in the one-column layout.
- `site/data/zones.pmtiles`: 9,061,168 bytes (was 8,786,223).

### Still open

Round 5 closed the items marked below; its own list is in `docs/reviews/round5.md`.

- **Fault zone fill at building zoom is subtle.** A gray fill, a dashed edge and thin traces. It is visible, but it is the quietest of the three. (Round 5, B: a band inside the edge.)
- **The "Not evaluated" swatch in the key is faint**, fainter than the hatch on the map.
- **Desktop credits stay open for about 6 seconds after load** (round 3's decision). On the phone they start folded. (Closed in round 5, K.)
- **A link with both `map=` and `block=` re-frames the camera slightly** when the block opens.
- **By address leaves blank space above short bars.** The height scale has a 12 m floor, so a block of one-story houses fills the bottom of the strip only. (Closed in round 5, H.)
- **Northridge, last frame.** A few late aftershocks are still mid-life when the run ends and are brighter than the mainshock's residue. (Closed in round 5, F.)
- **Back returns to Northridge at its resting time**, not the moment the reader left it. Playing does not write the time to history. (Closed in round 5, E.)
- **Back after a zone toggle on a fresh page leaves the page**, because zone, time and camera writes replace the history entry. (Closed in round 5, E.)
- **On the desktop, Tab reaches the key after the whole rail.** (Closed in round 5, L.)
- **Reduced motion was not checked in a browser.** The browser used cannot emulate it; no reduced-motion code changed. (Checked in round 5, G.)
- **No real phone.** All phone checks are a headless browser at phone sizes. The owner's own phone is the check that found this round's issues.
- **No pipeline tests exist**, so the `liq-edge` step is covered only by its own self-check (0 written segments still match the seam rule). (Closed in round 5, D.)
- Carried from round 3 and unchanged: the By era tooltip is pointer-only (closed in round 5, I); contour lines pass under buildings at z14 and closer; frame rates are from a headless browser only.
