# Review round 2

## Summary

Round 2 took the reviewers' numbered findings (1 to 73), accepted the ones below across the same six groups as round 1, rejected the rest with reasons, and ended with one integration pass over the whole site at 1440x900, 1280x720 and 390x844. Nothing from round 1's rejected list was re-opened.

Accuracy and framing: the headline now rests each share on a stated base (of the 2,983,968 footprints with a year on record, 2,400,529 were built before 1972; 36.86% of those stand in a liquefaction zone, against 24.47% of the ones built since); By place counts by tax-rate-area jurisdiction (87 cities plus Unincorporated) and not by mailing city; the 1971 and 2015 milestones are corrected; the City's soft-story and concrete program counts are on Method as counts only; "not available" replaces every statement that implied the permit join shows program status.

Biggest product fixes: the selected building keeps its era color and gets an ink ring on its roof; hazard zones weigh less at county zoom and the ground outside the county is masked; fault traces follow the Fault zone switch; the Northridge replay leaves its marks on the map, shows the USGS shaking contours in words, and ends on its last frame; the key is two titled groups with switch-like zone controls; the drawer is as tall as its content; the phone runs title, headline, search, map, drawer, earthquakes, key, rail.

## Accepted

- **pipeline-data.** Headline fields for both sides of 1972; By place from the roll's tax-rate-area city (addresses keep the situs city); program counts from the City's two compliance lists (soft-story 12,379 listed, 10,543 certified; concrete 992 listed, 140 completed); a county outline for the outside mask; `pipeline/shakemap.py` for the Northridge ShakeMap contours at intensity 6, 7 and 8; search shards with 2 to 4 character keys under 400 KB; rebuild, size checks, architecture.md.
- **map-rendering.** Selection as a ring, nothing painted white; lighter zone fills below z12; outside mask fading out by z14; fault traces on the Fault zone switch; exact CGS citations in the attribution; shaking contours; quake marks with a white rim; cells opaque through z14 and gone by z14.6; reveal centres the block in the clear part of the map; zoom control top right; 1.5 px label halo.
- **replay.** Band titled "Earthquakes"; a trace with a low floor and clear spikes; Northridge marks settle to a residue and stay; the set piece ends on its last frame and a second tap on the chip clears it; contours fade in after the camera lands; axis labels inset; the phone band sits under the map.
- **panel-search-wiring.** Strips titled "By address" and "By year built"; receipts without repeats; strip defects (clipped outline, lane text, "No year" bar only when needed); phone receipts before strips; 44 px search rows; one place formatter; drawer height follows content up to 62% of the stage; longest-prefix shard lookup.
- **rail-key-shell.** The headline; By era with two zone rows (liquefaction, landslide); Milestones in one sentence each with era swatch pairs; By place with sortable headers; the key in two groups; phone order; cell tooltip zone line; "built" for "dated"; a fallback when the data fails to load.
- **method-content-docs.** The 1971 hospital act and the 2015 ordinance scope; the Northridge Meadows build year sourced (NIST IR 5396, which cites a newspaper report; no permit record was checked); retrofit sources corrected; exact citations; a plain-language pass; the three-row permit status table; contours and the fault switch described under Earthquakes; a back-to-map link.

## Rejected (with reasons)

- Finding 2, quake circles in the key: a key entry for marks that only exist during replay is a secondary label, and round 1 rejected the magnitude legend; the band's visible title "Earthquakes" beside the same red play button carries it. The fault-trace half is accepted.
- Finding 3 beyond the opacity change: a translucent zone tint over era cells will always mix; lighter county-zoom fills (finding 38) reduce it, and re-encoding zones as texture is a redesign with no evidence it reads better.
- Finding 8, "footprints" to "buildings": round 1 fixed the unit as an accuracy matter (garages and sheds are counted). "dated" to "built" and a plain liquefaction definition are taken.
- Findings 18 and 28, wording variants ("four in five", "three in four ... before the San Fernando earthquake"): merged into one headline with explicit denominators; printed percents instead of word fractions so the pipeline value is shown as is.
- Finding 19, a 5,000-footprint floor for a share sort: not needed once By place rows are real jurisdictions; sortable headers serve it.
- Finding 20, cap or split the 2016+ era at the 2020 outline year: round 1 rejected blanking and disclosed the 6,525 count; zone membership follows the parcel's location, so era-by-zone shares are unaffected.
- Finding 21, new construction on hazard ground: the reviewer asked for no feature; the landslide row kept in By era shows it.
- Finding 22, Northridge share of the catalog, a counter: the reviewer asked for no change; a counter is extra.
- Finding 27, spot-check record: all numbers verified, nothing to change.
- Finding 29, Roman numerals on the contours: a normal reader cannot decode VII; the USGS perceived-shaking words are used instead.
- Finding 30, per-building program status and re-basing the join on nc44-6znn: round 1 rejected per-record status; the compliance lists carry no parcel number; replacing the permit join is unproven. Program counts on Method and the corrected "not available" statements are taken.
- Finding 31, remove By place: kept; it becomes jurisdiction-based and sortable, which is where the south-east county liquefaction story (finding 19) lives.
- Finding 32, liquefaction row only: the landslide row is kept because its share climbs from under 1% to 6% across eras; the flat Fault zone and Not evaluated rows go.
- Finding 33, a new "short" field in milestones.json: the text itself is cut to one sentence and the long account stays on Method, so no unused field is left behind.
- Finding 35, county year-built distribution behind the block years strip: new data for a low-value comparison.
- Finding 36, share link, 1971/1987 chips, rail-to-map filters, guided tour: the reviewer's own do-not-add list; agreed.
- Finding 37, red tags, URM inventory, tsunami, Harp and Jibson landslides, ground-failure product: the reviewer's own not-worth-including list; agreed.
- Findings 40 and 6, Northridge camera retune: rejected in round 1 as taste, no new evidence; the mark rim, residue and contours are taken.
- Finding 41, a tile mask layer from the Census cartographic shapefile: taken as a small GeoJSON from TIGERweb instead (no shapefile parser, no change to zones.pmtiles), fading out by z14 because it is only county-zoom accurate.
- Finding 42, a 125 m cell level or gutter lines: size and taste; round 1 settled the cell design. The crossfade shift is taken in a narrower form (opaque through z14, gone by z14.6).
- Finding 45, key at the bottom left: the drawer opens from the bottom at a content-driven height; the key goes top left and the zoom control top right.
- Finding 46, phone ramp plate to the top left and three-column key rows: no defect shown for the plate, and three columns do not fit 14 px labels at 390 px. Band-under-map and the shorter map frame are taken.
- Finding 49, title lockup on one line at 44 px: taste; the one-sentence milestones are taken.
- Finding 54, label halo blur 1.25: taste; the wider 1.5 px halo is taken for legibility over dark cells.
- Finding 55, rewrite-only fix: superseded by building By place from the roll's tax-rate-area city.
- Finding 61, scroll the map into view on play: the band now sits directly under the map, which is the fix; scripted scrolling is extra.
- Finding 67, split block ZIP files: one measured file, one cached fetch per ZIP, and it changes the block-file contract; revisit with numbers.
- Finding 68, defer quakes.json on phones: lazy quake fetch was rejected in round 1; the band needs the catalog for its first paint and the file is 307 KB.
- Finding 72, larger attribution button: third-party MapLibre control; the 44 px search rows are taken.
- Finding 73, phone ramp ticks instead of a caption: the plate already carries the four boundary years; it gains the "Year built" title from the shared ramp renderer.

## Integration pass

### Fixed here

- **Northridge mode ran at 3 to 4 frames a second.** The contour lines sat above the buildings. With terrain on, MapLibre draws line layers into the terrain's own textures, and a second group of such layers above the extrusions made it redraw every terrain tile on every frame. The casing and line now go in with the fault traces, before the first basemap label; the contour labels stay under the quake marks. After: 28 to 37 frames a second, same picture at the set piece's zoom.
- **The selection ring was hidden by walls and neighbours.** A line layer lies on the ground and, with terrain on, under the buildings. `site/js/rings.js` draws the rings over the map at the roof of each marked building and keeps them in place as the camera moves. `map.select(building)` and `map.highlight(records)` replace the paint-based versions.
- **A revealed block could land under the key.** `reveal` now takes the key's overlap from the left as well as the drawer from the bottom.
- **Phone sort headers were 24 px targets.** They are 44 px (a larger hit area, same type).
- Contours gained a 4.5 px ground-colored casing so they read over dark cells. The on-map TIGERweb credit for the county outline was removed (it is credited on Method). `addGeoJSONSource` moved to `tiles.js`; `map.js` owns the basemap anchors that `zones.js` and `shaking.js` insert before. design.md and site-modules.md match what shipped (layer order, residue floor 0.22, the ring overlay); a stale line about modules shipping as stubs is gone.

Layer order as shipped: `... roads, faults, faults-inferred, shaking-casing, shaking-line, street-name labels, buildings, buildings-block, shaking-label, quakes, place labels`.

### Verified

- **1440x900.** First view: headline with the meta.json numbers, key top left, zoom control top right, outside mask, "Earthquakes" band with the Northridge chip, rail sections By era, Milestones, By place. Cell tooltip with its zone line. Cells at z12.5 and the handoff at z14.25. Search to a block and to a building with no block. Roof rings on the selected and lit buildings. Each zone switch, with the fault traces following Fault zone. The Northridge set piece from start to finish: camera, marks with rim, residue, contours and their labels, last frame held at Jan 31, 1994 with the button back to Play, second tap clearing marks and contours and restoring the 1981 to 2025 track. Attribution strings.
- **1280x720.** Overview, block panel, Escape, Back, Forward, Northridge mode; no horizontal scroll. At 1024x768 the revealed block clears the key.
- **390x844.** The phone order; no horizontal scroll (page width 390); terrain off; cooperative gestures; block panel with map and drawer together; receipts before strips; 44 px targets; Northridge mode with contours and labels at 28 to 34 frames a second.
- **Method.** All 33 filled-in numbers equal meta.json. The numbers written into the text match meta.json, join.json, the retrofit and zone source records. Anchors `#zones` and `#m2015` exist. No sentence reads as a verdict; "not evaluated" is never presented as clear ground; a permit is described only as a permit issued.
- **Console.** No errors from the site's own code in any run. One "connection reset" line came from a request cut off by a page change during testing.
- **Screens.** `docs/screens/desktop-overview.png`, `desktop-block.png`, `desktop-northridge.png` (1440x900) and `phone-overview.png`, `phone-block.png` (390x844 at 2x) are replaced.

### Measured

Headless Chromium with GPU, local server, 1440x900; the same machine idles at 120 frames a second. Not measured on real hardware or a real phone.

| | frames a second |
|---|---|
| Replay, first view | 33 to 38 |
| Northridge mode, before the layer fix | 3 to 4 |
| Northridge mode, after | 28 to 37 |
| The flight into Northridge, first 3 s | 7 to 13 |
| Northridge mode at 390x844 | 28 to 34 |

First view: 102 requests, about 1.9 MB.

### Still open

- The By era tooltip is pointer-only; a keyboard reader gets the cell values but not the tooltip's count line.
- A card opened from search can grow by one line when the tiles supply the building's height after the camera arrives.
- The palette contrast checks were not re-run at the new zone opacity stops.
- With contours on and the map zoomed to z14 or closer, the contour lines pass under the buildings; their labels stay above.
- Searching "1245 w 7th" lists a Pomona address before the Los Angeles one. Both open correctly; the order is by shard position, not by city size.
- Frame rates are from a headless browser only.
- CGS's license asks for written permission beyond the required citation. Owner's call, carried from round 1.
