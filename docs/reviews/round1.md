# Review round 1

## Summary

150 findings reduced to about 70 distinct issues; roughly 55 accepted across six groups with disjoint files, the rest rejected with reasons.

Must-fix accuracy and framing (all verified in code): block keys drop the street direction and merge N/S halves; 2,920 blocks hold a far-away stray footprint; address casing and unit junk; units and retrofit permits copied onto garages and sheds; ne set together with liq/sl; hatch missing on unbuilt unmapped ground and hidden when two switches are off; a 1980 quake in a 1981-2025 catalog; retrofit counts that disagree (10,632 vs 10,646); cell opacity confounding era lightness; 'Most built' without a majority; made-up 4 m height for footprints with none; 'buildings' vs footprints; headline with no baseline; retrofit label readable as completed work (now 'permit issued <year>'); selection painted earthquake red (now white on the map, ink in panels); Method and milestone copy (vintage and fire losses, situs city, eras framing, site-investigation exemption, fault age class, CGS citation, quake box, nested retrofit figures, Riley Act / steel / ordinance scope).

Biggest product fixes: replay marks move to feature-state (was about 2 fps under terrain); selection no longer re-parses tiles; the selected building is stated in words as the first receipt; phone keeps map and panel together; Northridge waits for the camera and gets a zoomed track; Back/Forward work; search handles pasted addresses, numeric order and an empty state; first camera, roads, labels and water retuned.

Groups: (1) pipeline-data owns pipeline/ and docs/architecture.md and rebuilds (zones, join, quakes, build, tiles) with size checks; (2) map-rendering; (3) replay; (4) panel-search-wiring; (5) rail-key-shell; (6) method-content-docs, which also writes design.md and site-modules.md from the shared contract. Seams (map API, data shapes, tokens, body attributes) are stated identically in each brief; site code tolerates the old data until the rebuild lands.

Follow-ups outside the groups: after the rebuild, refresh the numbers written into method.html from meta.json and join.json (the pipeline group reports them) and confirm the docs match what the map and replay groups shipped; the changed zone opacities need the palette validation re-run; CGS's license asks for written permission beyond the required citation, which is the owner's call. Nothing was edited or committed in this planning step.

## Rejected (with reasons)

- Stronger light and a buildings-shadow layer: design.md keeps light weak so shading never moves a wall across an era step, and a shadow fill adds a second bucket for 3M footprints; opacity 1 and the grey-context block view fix the ghostliness.
- Shift liquefaction teal toward green, cool-grey No year, re-space the two oldest era colors: taste against a validated palette; warm grey is deliberately off the ramp (a cool light grey would read as a newer era).
- Inner 4 px zone glow line, dusk layer for Northridge, M5.5+ shock rings, sky recolor, Northridge camera retune: drama or taste; lighter fills, full-color outlines and stronger marks cover legibility.
- Flat footprints from z12 and keeping cells to z16 under buildings: needs z12-13 building tiles (size) or puts dark cells under the zone tints at building zoom; a short z13.6-14.4 crossfade replaces the hard cut.
- Cells colored by modal era: would paint most of the basin one color; the mean is kept, disclosed on Method, and the tooltip stops claiming a 'most' without a majority.
- Dissolving zone polygons per type in zones.py: no geometry library in the stdlib pipeline; maxzoom 13 plus low-zoom simplification gets the size down.
- --no-tiny-polygon-reduction on zone tiles: grows the archive for sub-pixel polygons; the doc claim is corrected instead.
- Integer block index in tiles / dropping addr at z14: unmeasured estimate that changes the tile contract; revisit only if an archive nears 90 MB.
- Clipped county DEM archive: future pipeline work, not needed once both DEM sources stop at z12.
- Lazy quake fetch and histogram in meta.json: the band needs the catalog for its first paint; dropping depth is the saving.
- modulepreload list: hand-maintained list with no build step drifts; defer and preconnect taken.
- Re-sharding search (5.7 MB shards): reviewer said measure first; no numbers yet. Dedupe shrinks them somewhat.
- Canvas-overlay quake layer and per-frame time filter: slower or more code than feature-state marks; recorded in site-modules.md.
- Reclassifying pre-2015 Division 93 permits (needs re-fetch): Division 93 was the voluntary soft-story chapter before 2015 and foundation wording is already excluded; the issue year is now shown and Method states pre-ordinance permits are voluntary.
- Blanking roll years later than 2020: cards would say the year is not recorded when the roll has one; disclosed with a count instead.
- Point-in-polygon city jurisdictions: no boundary source in the pipeline; table renamed By place and Method states situs city is not jurisdiction.
- Moving era edges to code dates or dropping the 2016 era: the brief fixes these buckets; framing corrected on Method (spans of years, 2016 break is a city retrofit program).
- Era joint labels as 1934/1972/1995/2016: joints carry the milestone year that ends the era; every tooltip, card and chart label spells the span.
- Adding a fifth milestone for the 1981 URM ordinance: milestones are the four era joints; noted on Method as not tracked.
- Rewording 'Not in a mapped zone' to 'No liquefaction, landslide or fault zone': reads more like an all-clear; kept, linked to its definition on Method.
- Per-building 'City of LA only' coverage line and LADBS link on every LA block: jurisdiction is not in the data (situs 'Los Angeles' includes unincorporated areas); coverage is stated on Method and linked from retrofit terms.
- LADBS deep link by APN: the contract keeps AINs out of site data and URLs.
- Permit status on each record: 'permit issued <year>' is true for every status; status counts go on Method.
- Magnitude size legend and M6.7 map label: secondary labels; magnitude is in the milestone text and Method.
- Stem-style full track and one-row 72 px phone band: taste; the seismogram band is a feature to protect.
- Key as a bare ramp strip with chips, numerals-plus-bar rail cells, taller era chart, 28 px headline, condensed 32 px panel title: taste.
- Method page two-column redesign and one-row phone contents: current layout already has a sticky contents rail and a 65ch column.
- Home button and county/building toggle: new chrome; the title now links to the first view and the compass is on.
- Keyboard crosshair pick on the map: search and the bar strip are the keyboard path to any building.
- Street search collapsed to block rows and zone words in search rows: new result type and row clutter; the Selected receipt states the zones.
- Prev/next block, odd/even toggle, era isolate, per-ZIP rail: new features outside the brief.
- Extending the catalog past 2025: the relocated catalog ends 2025-12-31 and Method says so.
- Hiding the band while a block is open and a sticky phone map: the drawer now sits directly under a shortened map instead.
- Restoring the focus outline on the panel title: it is a programmatic focus target, not a control.
- Extrusions from z15 on phones / pitch cap below z15 / setSourceTileLodParams: unmeasured after the other perf fixes; revisit with numbers.
- Hover picking, quake magnitudes and times, retrofit hedge wording: checked, correct, no change.
