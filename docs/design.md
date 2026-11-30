# Shaky Ground: visual design

This is the spec for how the site looks and moves. Field names come from
`docs/architecture.md`; colors and labels live in `site/js/era.js` and are repeated as CSS
tokens in section 10. Where this document gives a number, build to the number.

## 1. Concept: the ground line

One horizontal line organizes everything. Above the line is what people built, drawn in
indigo ink whose darkness is its age. Below the line is the ground, drawn in the color of
its mapped zone. Under the ground is a dark band where the earthquakes are recorded.

The same grammar appears at every scale:

| Place | Above the line | Below the line |
|---|---|---|
| Page | map and rail (light) | timeline band (dark, full width) |
| Map | buildings, indigo by era | zone fills, hatch, faults |
| Block panel | one bar per building | three ground lanes under each bar |
| Rail "By era" | one column per era | zone rows under the columns |

Color roles are fixed and never borrowed:

- **Indigo, one hue, five lightness steps:** construction era. Nothing else is indigo.
- **Stippled magenta, pale yellow, ink wash with a dashed edge, hatch:** liquefaction, landslide,
  fault zone, not evaluated.
- **Vermilion (`--signal`):** the replay's color only: the play button, the playhead, the
  lit part of the trace, the Northridge chip and the quake marks. Never a zone, an era or a
  selection.
- **Selection, hover and focus:** ink outlines and rings. In the panels an ink outline; on
  the map the building keeps its era color and wears an ink ring on its roof.
  Nothing is painted white.
- **Ink and tinted grays:** all text. Text never wears an era or zone color.

No red-to-green scale, no "risk" color. A zone color says where a state map draws a line.
An era color says when a building went up.

The theme is light and single (`color-scheme: light`): a printed hazard sheet read on a
laptop or on a phone outdoors. The surface is an off-white tinted toward the indigo, not
cream.

## 2. Layout

### Desktop (wider than 820px and taller than 520px)

```
+----------------+----------------------------------------------+
| rail head 384px| [ key ]  stage: map               [zoom/N]   |
| (title, search)|                                              |
|----------------|                                              |
| rail body      |                                              |
| scrolls inside |                                              |
|                | +------------------------------------------+ |
|                | | block panel (when open): its content's   | |
|                | | height, at most 62% of the stage         | |
+----------------+-+------------------------------------------+-+
| transport 384px| track                                        |   band 96px
+----------------+----------------------------------------------+
```

- `body` is a grid: columns `var(--rail-w) 1fr`, rows `auto 1fr var(--band-h)`, height
  `100dvh`, no page scroll. The band spans both columns; the stage spans the first two rows.
- Rail: `--rail-w` 384px (320px from 821px to 1099px), background `--ground`, a 1px `--rule`
  line on its right edge. It is two grid items in one column: the head (`#rail`: title and
  search, padding 16px all round) stays put, and the body (`#rail-body`: headline to Method,
  padding 0 16px 16px, `overflow-y: auto`) scrolls under it. The head keeps the 16px under
  the search, so scrolled text goes out of sight below the field, not against its border;
  the headline's own top margin is 8px, 24px from the field in all. At rest it reads as one
  column.
- DOM order, and so Tab order: rail head, stage (key, map, drawer), rail body, band. A
  keyboard reader reaches the zone switches right after the search, not after the whole
  rail.
- Stage: the map fills it. The key sits top left, 12px from the edges. MapLibre's zoom
  control, with the compass, sits top right; the attribution is compact, bottom right:
  folded on load on every screen (the (i) button opens it), and lifted above the drawer
  while one is open.
- Block panel: a drawer anchored to the bottom of the stage, full stage width, background
  `--ground`, 1px `--ink` line on top, no radius, shadow `--shadow`. Its height follows its
  content up to 62% of the stage, and it scrolls inside past that. It rises from the band
  (`translateY(100%)` to `0`, 240ms). The single-building card uses the same drawer, sized
  to its content. `drawer.covers()` reports the drawer's live height, so the camera frames
  blocks in the part of the map the drawer leaves clear.
- Band: `--band-h` 96px (110px on the phone, section 7), background `--band`, its top edge
  is the ground line (no border needed; the color change is the line).

Rail content, top to bottom, nothing else:

1. **Title.** `SHAKY` over `GROUND`, display style (section 9), separated by a 1px `--ink`
   hairline that spans the rail's content width. `GROUND` is shifted right by 0.5em: the
   two words are offset along the line like the two sides of a strike-slip fault. This is
   the only decorative gesture on the page.
2. **Search.** One field, 44px tall, 1px `--ink` border, radius 2px, background `--raised`,
   placeholder `Address` in `--ink-3`. Results drop down over the rail (`--z-dropdown`):
   rows 40px, address and city left, year built right with a 10px era swatch. Up to 8 rows.
3. **Headline.** Three sentences at 20px, weight 500, the three percents at weight 700
   (copy in section 11): the share of footprints with a year that were built before 1972,
   the share of those in a liquefaction zone, and the same share for footprints built since.
   Filled from `meta.headline` (`pre1972Share`, `share`, `postShare`) as whole percents.
   "liquefaction zone" links to `method.html#zones`. It is a sentence, not a number tile.
4. **By era** (section 8).
5. **Milestones:** the four entries of `milestones.json`. Each is a two-column row: the
   year in display style at 28px (64px column) over a pair of era swatches (the era that
   ends that year, then the one that begins), then title (14px, 600), the one-sentence text
   (14px, 400, `text-wrap: pretty`) ending in its source label, a linked short name
   (`USGS`, 12px `--ink-2`; section 11, Sources). Rows are separated by 1px `--rule` lines.
6. **By place** (section 8).
7. **Method** link and `Data built YYYY-MM-DD` in 12px `--ink-3`.

Section headings ("By era", "Milestones", "By place") are 14px, weight 600, `--ink`,
sentence case, 32px above and 12px below. No eyebrows, no numbers, no icons. The unit of
every count is `Footprints`.

### Phone (one column; design target 390px)

The one-column layout applies under `(max-width: 820px), (max-height: 520px)` everywhere it
is tested: the stylesheets and `site/js/screen.js` (`PHONE_QUERY`) use that one string, so a
landscape phone, short rather than narrow, is one column too. One column, the page scrolls,
nothing is wider than the viewport. Side gutter 16px.

1. Title on one line at 32px (`SHAKY GROUND`, hairline under `SHAKY` only, `GROUND` dropped
   by 0.12em instead of shifted right).
2. Headline, 18px.
3. Search field.
4. Key: the `Hazard zones` group only, directly above the map (the year ramp rides on the
   map), so the switches sit next to what they change and the map and an open drawer stay
   together below them. The heading row is 28px with `What these mean` at its right (a 44px
   touch target). The three switches sit in one wrapping row, each 44px tall (two and one on
   the narrowest phones); `Not evaluated` is a plain 28px row of its own beneath them. Open,
   the rows stack in one column, each with its sentence (section 6).
5. Map: full bleed, height `64svh`, minimum 360px (or the screen height less 16px, on a
   short landscape screen); `44svh` while the drawer is open.
   `cooperativeGestures: true` so one finger scrolls the page. A compact era ramp (5
   swatches of 28x8px with the four year ticks) sits bottom left on the map on a
   `--ground` plate.
6. Drawer (block panel or card), when open: a normal block in the flow, full width.
   Receipts come first, then the strips (By address, By year built). Opening it scrolls the
   map to the top of the viewport, so the map and the panel show together.
7. Band: full bleed, 110px tall (section 7, Band): the title `Earthquakes` and the date
   readout on one line, the 44px play button beside the trace, the year labels under it.
8. Rail: By era, Milestones, By place, Method.

### Stacking

```
--z-map: 0        map canvas
--z-overlay: 10   key, map controls, attribution
--z-panel: 20     block panel, building card
--z-band: 30      timeline band
--z-dropdown: 40  search results
--z-tooltip: 50   hover tooltips
```

### First load

The first story is the old city on mapped ground. Nothing is animating.

- Camera, desktop: `center [-118.28, 33.97]`, `zoom 10.2`, `pitch 62`, `bearing -14`.
  That is the basin from the bay to East LA seen from the south, with the Hollywood Hills
  and San Gabriels standing up at the top of the frame. Phone: the same center and
  bearing, `zoom 10`, `pitch 50`. `minZoom 8`, `maxZoom 18`, `maxPitch 70`.
- At zoom 10 the 250 m cells draw the city as an indigo mosaic, dark in the old core and
  paler outward, stippled magenta on the flats and pale yellow on the slopes, each
  liquefaction zone traced by a light pink edge. Zooming past 14 swaps
  the mosaic for the buildings, which rise from the ground.
- All three zone switches are on. The hatch is always drawn.
- The playhead rests at January 1981. The whole trace is visible in its dim state, no
  quake marks are on the map, and the play button is the only vermilion on the page.
- URL state (camera, zones, block, time) overrides all of this.

## 3. Basemap

Light. Source `https://tiles.openfreemap.org/planet`, glyphs
`https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf`, no sprite. Ship a local style
(`site/style/basemap.json`) adapted from la-city-map's positron-derived file so the layer
ids below are stable; do not load a remote style and patch it at runtime.

Basemap and data layers interleave, bottom to top: `background`, `park`, `hillshade`,
[`cells`, zone fills and stipple, hatch, zone lines and casing, county mask], `water`,
`waterway`, roads, [`faults-casing`, `faults`, `faults-inferred`, `shaking-casing`,
`shaking-line`], street-name labels, [`buildings`, `buildings-block`, `shaking-label`,
`quakes-glow`, `quakes`], place labels (section 4 has
the full list). Water sits over the zone fills, so a zone polygon that runs into the sea or
a reservoir is cut at the shore. Street names sit under the buildings; place names sit over
everything.

| Layer id | Treatment |
|---|---|
| `background` | `--ground` `#f1f2f6` |
| `park` | `#e4ece5` at opacity 0.7 |
| `hillshade` | type `hillshade` on its own `raster-dem` source (same terrarium tiles; a separate source from the terrain one avoids artifacts): shadow `rgba(19,20,38,0.28)`, highlight `rgba(255,255,255,0.6)`, accent `rgba(19,20,38,0.10)`, exaggeration 0.35, illumination direction 315, anchor `map` |
| `water` | `#a3aec5` (oklch 0.75 0.035 265), a calm slate blue-gray: no zone is blue, so the ocean can never be read as a zone, and it is darker than the liquefaction tint, so the magenta cannot be read as water even by a red-green color-blind reader (section 6) |
| `waterway` | line `#a3aec5`, 1px to z13, 2px at z16 |
| `landuse_residential`, `landcover_wood` | remove |
| `tunnel_*`, `aeroway-*`, `road_area_pier`, `road_pier`, `highway_path`, `railway_*`, `boundary_*`, all `*_casing`, `*_subtle` | remove |
| `highway_minor` | `#fdfdff`, opacity 0.6, minzoom 13, width 0.5px at z13 to 3px at z16 |
| `highway_tertiary` | `#fdfdff`, minzoom 12, opacity 0.1 at z12 to 0.8 at z14 |
| `highway_major_inner` | `#fdfdff`, minzoom 10, opacity 0.08 at z10, 0.2 at z12, 0.8 at z14 |
| `highway_motorway_inner`, `highway_motorway_bridge_inner` | `#fdfdff`, width 0.5px at z8, 1px at z12, 2.5px at z14, 8px at z16; opacity 0.25 at z8, 0.4 at z12, 0.9 at z15 |
| `label_city`, `label_city_capital`, `label_town` | Noto Sans Bold, uppercase, letter-spacing 0.12em, 11px to 13px, white `#ffffff` with a dark halo `rgba(19,20,38,0.9)` 1.25px; towns from z11 |
| `label_suburb`, `label_neighbourhood` | Noto Sans Regular, uppercase, letter-spacing 0.1em, 10px, white with the same dark halo, minzoom 12 |
| `highway-name-major` | Noto Sans Regular, 10px, color `#65677a`, halo `#f1f2f6` 1.5px, minzoom 14, under the buildings |
| `highway-name-minor` | same, minzoom 16.5 |
| `water_name_*` | keep the ocean label only, Noto Sans Italic, 11px, `#65677a` |
| `label_village`, `label_state`, `label_country_*`, `waterway_line_label` | remove |

Streets are white gaps in the ground. They sit above the zone fills, so a zone reads as a
tinted district with its street grid cut out of it. Major and tertiary roads fade in with
zoom so the county view is not a road map.

Place labels are white on a dark halo so they read over every era and zone color, and over
the dark buildings at street zoom.

**Terrain.** `raster-dem`, `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`,
`encoding: "terrarium"`. Both DEM sources (terrain and hillshade) stop at z12. Desktop:
`setTerrain` with exaggeration 1.3, and the compass (navigation control with bearing) on.
Phone: no terrain, hillshade only. Terrain stays on for the session; there is no
slow-frame fallback. The camera's center follows the ground under it during a flight and
when terrain tiles arrive (`keepCenterOnGround` in map.js), so a flight uphill ends at the
pitch and zoom it asked for. That hook also writes the ground elevation into MapLibre's
private `_requestedCameraState`, a workaround for the pinned 5.24.1; re-test flights to
Lancaster and Altadena when the pin moves.

**Framing a block.** `map.reveal` flies to pitch 55 at most at zoom 17.5, with the block
across 45% of the clear part of the map (70% on the phone). The tallest roof has to stay
in that part too: a tower's ground is drawn lower and the camera backs off (the US Bank
Tower block opens near zoom 16, not inside the tower).

**Sky and light.** `setSky({"sky-color": "#dee9f5", "horizon-color": "#f6f6f9",
"fog-color": "#f6f6f9", "sky-horizon-blend": 0.9, "horizon-fog-blend": 0.8,
"fog-ground-blend": 0.6, "atmosphere-blend": 0})`.
`setLight({anchor: "map", position: [1.5, 315, 45], color: "#ffffff", intensity: 0.2})`.
The light comes from the northwest, the same side as the hillshade, and is kept weak so
shading never moves a wall across an era step.

## 4. Map layers

Bottom to top. Cells, zone layers and the county mask are inserted before `water`; faults
and the shaking contour lines before the first basemap label; buildings, contour labels and
quake marks before the first place label. The roof rings are not a map layer (see Selection and highlight).

| # | Layer | Type | Zooms | Paint |
|---|---|---|---|---|
| 1 | basemap `background`, `park`, `hillshade` | | | section 3 |
| 2 | `cells` | fill | 8 to 15 | color `cellEraColorExpression()`; no outline, no antialiasing; opacity 1 through z14, fading to 0 by z14.6 |
| 3 | `zone-ap-fill` | fill | 8+ | `#131426` at 0.10 |
| 4 | `zone-liq-fill` | fill | 8+ | `#c03a92`; opacity 0.3 from z9 through z12, 0.26 from z14 |
| 5 | `zone-slide-fill` | fill | 8+ | `#f7e98c`; opacity 1 from z9 through z14.6 (while there are cells under it), 0.7 from z15.2 |
| 6 | `zone-liq-stipple` | fill | 8+ | `fill-pattern`: `stipple-liq-light` below z14.3, `stipple-liq-dark` from z14.3 (section 6); source layer `liq`; over both fills, so a landslide zone inside a liquefaction zone keeps its dots |
| 7 | `zone-ne-hatch` | fill | 8+ | `fill-pattern: "hatch-ne"`, opacity 0.8; always drawn |
| 8 | `zone-liq-line` | line | 8+ | source layer `liq-edge` (the outline without the state's map-sheet seams); 1.25px; `#f6a9d8` through z14, turning to `#8a1f66` by z14.6; fades in over half a zoom |
| 9 | `zone-slide-line` | line | 14.6+ | source layer `slide-edge` (likewise; z13 tiles only); `#a8900f`, 1px, full color (fades in over half a zoom) |
| 10 | `zone-ap-band` | line | 14+ | `#131426`, 10px, offset 5px into the zone; opacity 0 at z14 to 0.3 at z14.6; round joins |
| 11 | `zone-ap-casing` | line | 8+ | `#f1f2f6` (the ground), 3.25px, at 0.85, round joins |
| 12 | `zone-ap-line` | line | 8+ | `#131426`, 1.25px, dash `[3, 2]`, full color |
| 13 | `outside-fill` | fill | 8+ | `#f1f2f6` (the ground) at 0.82 through z12, fading to 0 at z14 |
| 14 | `outside-line` | line | 8+ | `#131426`, 1px, at 0.3 through z12, fading to 0 at z14 |
| 15 | basemap `water`, `waterway` | | | section 3 |
| 16 | basemap roads | | | section 3 |
| 17 | `faults-casing` | line | 8+ | `#f1f2f6` (the ground); width 2.6px at z8, 3px at z12, 3.6px at z16; opacity 0.75, 0.4 for `age` 2 or 3; round caps and joins |
| 18 | `faults`, `faults-inferred` | line | 8+ | `#131426`; width 0.6px at z8, 1px at z12, 1.6px at z16; inferred traces dashed `[4, 3]`; `age` 2 or 3 at opacity 0.5, else 1 |
| 19 | `shaking-casing`, `shaking-line` | line | all | section 7; Northridge mode only |
| 20 | basemap street-name labels | symbol | | section 3 |
| 21 | `buildings` | fill-extrusion | 14+ | color `eraColorExpression()`, or `context` `#e6e7ee` while a block is open; height `h`, true scale, rising with zoom from 0 at z14 to full at z14.3; no `h`: flat; `fill-extrusion-vertical-gradient: true`; opacity 1, 0.5 during replay |
| 22 | `buildings-block` | fill-extrusion | 14+ | era color, filtered to the open `blk`; opacity 1 |
| 23 | `shaking-label` | symbol | all | section 7; Northridge mode only |
| 24 | `quakes-glow`, `quakes` | circle | all | section 7 |
| 25 | basemap place labels | symbol | | section 3 |

The Fault zone switch shows and hides layers 3, 10, 11, 12, 17 and 18 together; the
Liquefaction switch, layers 4, 6 and 8. The casings (11, 17) are ground-colored lines under
the dashed outline and the traces, so both read over the dark era cells at county zoom.

- **Cells.** Flat, never extruded: a height means nothing at 250 m. The grid is 250 m from
  z10 (about 1 km below). A cell wears the count-weighted average of its footprints'
  eras, interpolated through the ramp in Lab, so the basin grades from dark core to pale
  edge instead of washing out in the one modal era. Opacity is 1 at every density: era is
  never faded by how many footprints a cell holds. Cells meet edge to edge, with no grout.
  Hovering a cell shows its footprint count, `Most built {era}` only when one era holds
  more than half of them, one line with the share of its footprints in each zone (or `Not
  in a mapped zone`), then its five era counts and its "No year" count.
- **The county mask.** `outside.json` is everything outside the county: the world box with
  the county's rings as holes. At county zoom it lays the ground color over the zones
  beyond the county line, where the map has no buildings, so the zones read only where the
  footprints are; it fades out by z14, where the view is inside the county anyway.
- **Zones over cells, under buildings.** One set of zone layers works at every zoom. Below
  z14 the fills tint the mosaic (era keeps the lightness, the zone adds the hue). From z14
  the buildings stand on the fills, which show in the streets and yards. Water is drawn
  over the fills and cells.
- **Buildings.** Two layers, `buildings` and `buildings-block`; every building is drawn by
  exactly one of them. They rise with zoom from z14 to z14.3; there is no timed growth.
  When a block is open, `buildings` turns `context` `#e6e7ee` at opacity 1 (the rest of the
  city is drawn in a pale gray, not dimmed) and `buildings-block` keeps the era colors.
  During replay `buildings` drops to 0.5 so the marks read over dark roofs.
- **Selection and highlight** are rings on roofs, drawn over the map by `rings.js`, not in
  it: a line layer lies on the ground, where walls and neighbours hide it at the working
  pitch, and with terrain on MapLibre drapes it under every building. Neither changes a
  building's color. The selected building wears a 22px ring, 2.5px ink (`#131426`) with a
  1.5px `--ground` casing inside and out, at the middle of its roof; buildings lit from
  the panel wear a 14px, 1.25px ink ring. A ring follows its roof on every map render
  (the ground point from `project()`, the rise from the camera) and is hidden when its
  roof leaves the map. Nothing is painted white. Filters change only when `block` changes.
- **Hover** (desktop): pointer cursor and a tooltip; the building's color does not change.
- **Picking** takes the nearest building within a 6px box around a mouse pointer, or 14px
  for touch and pen.

## 5. Eras

Era is ordinal, so it gets one hue and a monotone lightness ramp. Old is dark.

| id | Label | Years | Color | OKLCH |
|---|---|---|---|---|
| 0 | Before 1934 | 1850 to 1933 | `#121337` | 0.21 0.07 278 |
| 1 | 1934–1971 | 1934 to 1971 | `#2a2776` | 0.33 0.13 278 |
| 2 | 1972–1994 | 1972 to 1994 | `#4543ae` | 0.45 0.165 278 |
| 3 | 1995–2015 | 1995 to 2015 | `#666cc8` | 0.57 0.14 278 |
| 4 | 2016 and later | 2016 on | `#8c95dc` | 0.69 0.105 278 |
| | No year | missing or before 1850 | `#a8a8ab` | 0.73 0.00 — |

Why old is dark:

- On a light surface the dark end has the most contrast, and the buildings put up before
  1972 are the subject. They should be the first thing the eye lands on.
- Dark to light reads as "more years to fewer years", the direction readers expect from a
  sequential scale on a light ground.
- Dark indigo is only darker ink. It carries no alarm, which a red or orange "old" end
  would, and no reassurance, which a green "new" end would.
- The newest buildings are the fewest and the least relevant to the story, so they recede.

Why indigo: red and orange read as a verdict, green reads as safe, and magenta and yellow
are taken by the zones. Indigo sits between the two zone hues without touching either: the
magenta is pushed toward pink, clear of violet, and carries a stipple, so no zone reads as
an era step.

"No year" is a neutral gray with no hue, clearly not a step on the ramp. It always has its own
key entry. (It was a warm stone gray until 2026-11-30; that read as a landslide zone, and
"No year" cells bunch in the same hills as the landslide zones, so turning Landslide off
looked like it did nothing.)

**The era key is a joined ramp with year ticks.** Five swatches with no gaps, and the four
boundary years printed at the joints: `1933 · 1971 · 1994 · 2015`. Those are the four code
milestones, so the legend, the block panel's rules and the rail's history all use the same
four numbers and no era needs a long label.

**Validation.** Run against the actual surface, `--ground`, which is the map's land color
and the background of every chart:

```
$ node <dataviz skill>/scripts/validate_palette.js "#121337,#2a2776,#4543ae,#666cc8,#8c95dc" --ordinal --mode light --surface "#f1f2f6"

Palette (light, surface #f1f2f6, ordinal ramp): 5 slots
  [PASS] Lightness monotone     steps read light→dark
  [PASS] Adjacent ΔL            all gaps >= 0.06
  [PASS] Light-end contrast     #8c95dc at 2.52:1 vs surface
  [PASS] Single hue             hue spread 1°

  → ALL CHECKS PASS  (ordinal: one hue, monotone L, visible step gaps, light end clears surface)
```

Further checks made with the same script's functions (OKLab ΔE x 100, listed as
normal / protan / deutan / tritan):

| Pair | ΔE |
|---|---|
| adjacent era steps, worst pair | 12.3 / 11.6 / 11.6 / 11.8 |
| No year vs 2016 and later | 14.1 / 13.2 / 14.8 / 10.4 |
| No year vs ground | 20.3 / 20.9 / 20.1 / 20.2 (contrast 1.92:1) |
| signal vs nearest era | 27.9 / 23.9 / 23.5 / 31.0 |

Era contrast against the landslide wash at building zoom (`#f5ecac`, section 6), darkest
era to lightest: 14.89, 10.59, 6.55, 3.85, 2.35:1, and 1.97:1 for "No year" (against the
bare ground: 15.99 down to 2.52, and 2.12). Against the liquefaction tint: to be re-run
against the tint in section 6; the figures recorded before were measured at fill opacity
0.45 and no longer hold. The newest era is the weakest on the magenta tint; its 3D form and
the building tooltip carry it there.

## 6. Zones, hatch, faults

| Zone | Key | Fill | Opacity | Tint on ground | Outline |
|---|---|---|---|---|---|
| Liquefaction | `liq` | `#c03a92` plus stipple | 0.3 from z9 through z12, 0.26 from z14 | `#e4c2dc` at 0.26 | 1.25px from z8, drawn from `liq-edge`: `#f6a9d8` over the era cells, turning to `#8a1f66` by z14.6 over the ground |
| Landslide | `sl` | `#f7e98c` | 1 from z9 through z14.6, 0.7 from z15.2 | `#f5ecac` at 0.7 | `#a8900f`, 1px, solid, from z14.6, drawn from `slide-edge` |
| Fault zone (Alquist-Priolo) | `ap` | `#131426` | 0.10 | `#dbdce1` | `#131426`, 1.25px, dashed `[3, 2]`, from z8, over a 3.25px ground casing at 0.85; from building zoom, a 10px ink band at 0.3 inside the edge |
| Not evaluated | `ne` | hatch | 0.8 | | none |

Landslide zones are 21,942 slivers on the slopes, and yellow is the indigo's complement: a
see-through yellow over the era cells mixes to khaki and brown (until 2026-11-30 the zone
was an ochre wash, `#dca81c` at 0.2 to 0.42, that went muddy over the cells and tan over
"No year"). So the landslide fill is not a tint while there are cells under it. It is a
pale yellow at full opacity, the same yellow as the key swatch on every era step, on "No year"
and on the bare ground between cells (at 0.9 the cells and the ground showed through as a
checkerboard of lighter and darker yellows, ΔE 6.6 between the darkest era and the ground),
and it hides the era of the cell under the sliver; the era comes back at building zoom, on
the buildings. Once the cells are gone (z14.6) it thins to a 0.7 wash that lets the terrain
through, and only then gets its outline: over the cells the fill is its own edge, and
outlines on that many slivers turn to mud. Hatch, dash and
line textures were tried and dropped: on slivers a few pixels wide they break up into
specks. Liquefaction
zones are a few hundred broad areas: over the dark era cells a tint alone does not read
(until 2026-11-30 the liquefaction zone was a teal wash that vanished into dark indigo at
county zoom), so liquefaction carries three cues from county zoom on: the magenta fill, a
light stipple and a light pink edge. At building zoom, over the light ground, the stipple
and the edge turn dark.

Magenta for ground that can turn liquid, pale yellow for slopes that can slide, a gray wash with a
dashed edge for the regulatory strip along a fault. At building zoom the fault zone's wash
alone reads as pavement, so from z14 a 10px ink band at 0.3 runs inside its dashed edge
(`zone-ap-band`, offset inward: the tiles wind outer rings clockwise), the way a zoning map
marks a district. It stays ink, with no hue: red or orange would be a verdict, and the band
and the dash carry the zone without a heavier fill that would hide the buildings in it.

**Where zones overlap.** Landslide slivers lie inside liquefaction zones in canyon mouths,
gravel pits and river banks (Irwindale, the Sepulveda Basin edges). Over the cells the
landslide fill is opaque, so it hides the magenta under it; the stipple is drawn above both
fills, so the yellow keeps the liquefaction dots, and the light dots carry a thin dark rim
that shows on the yellow. At building zoom the yellow wash over the magenta tint is a
slightly warmer yellow with the dark dots on it. Magenta cannot be read as water (the
water is a darker slate blue-gray and no zone is blue), as an era (the indigo ramp has no pink in it, and
the stipple is a texture no era has), or as a verdict color (it is not red, orange or
green). The yellow is pale and greenish-lemon, clear of the orange of a verdict color.
Magenta and yellow differ in lightness as well as hue, so they stay apart under red-green
color blindness.

**Outlines without sheet seams.** The state publishes liquefaction and landslide zones one
7.5′ map sheet at a time, so a zone that crosses a sheet edge arrives as two polygons, and
an outline drawn from them runs a straight line through the zone along the sheet edge (at
Palos Verdes, a 1.3 km line through the landslide zone). The outlines are therefore drawn
from tile layers `liq-edge` and `slide-edge`, the same rings with those seam segments
removed (`pipeline/zones.py`, `edge_features`; tested by `pipeline/tests`;
docs/architecture.md). `slide-edge` is as large as the landslide polygons and its outline is
drawn only from z14.6, so it is in the z13 tiles only. Where a zone stops at a sheet whose
neighbour was not evaluated, that straight edge is a sheet edge too and has no outline; the
fill still ends there against the hatch. The two sheets drew their shared edge up to a few
metres apart, which left a hairline of ground between the two fills; the pipeline stitches
the two sides to one course (`stitch_seams`, sides up to 10 m apart), so the fill is
unbroken across a sheet edge. Where the two sheets disagree about the zone itself (one maps
a slope the other does not, as in the Santa Monica Mountains near 34.125, -118.426), the
fill ends on the sheet line in a straight edge with no outline.

**Liquefaction stipple** (`zone-liq-stipple`, above every zone fill, source layer `liq`): two
dots per 12px tile, at (3, 3) and (9, 9), from `STIPPLE` in `era.js`, drawn at pixel ratio
2. Light, `#fbd0ea` with a 0.4px `#8a1f66` rim, radius 0.9px, alpha 0.8, below z14.3 (over
the dark cells; the rim is what shows on the landslide yellow); dark, `#8a1f66`, radius
0.8px, alpha 0.38, from z14.3 (over the light ground, midway through the cells fading
out).

Zone checks, 2026-11-30, with the functions of the dataviz skill's `validate_palette.js`
(OKLab ΔE x 100, normal / protan / deutan / tritan; WCAG contrast), on the colors as drawn:
each fill composited over what is under it at its current opacity.

| Pair | ΔE | Contrast |
|---|---|---|
| **County zoom, over the cells** | | |
| landslide vs a cell, darkest era to lightest | 73.8 / 72.4 / 75.0 / 72.0 to 32.2 / 30.8 / 33.2 / 25.5 | 14.47 to 2.28:1 |
| landslide vs a No year cell | 22.7 / 22.0 / 23.2 / 19.5 | 1.92:1 |
| landslide vs liquefaction (0.3) over a cell, worst (No year) | 30.0 / 30.3 / 29.3 / 25.4 | 2.49:1 |
| liquefaction (0.3) over a cell vs the bare cell, darkest era / middle era / No year | 12.5 / 8.5 / 11.1 / 13.6; 6.4 / 1.4 / 3.2 / 8.6; 8.6 / 8.5 / 6.4 / 8.3 | 1.34, 1.09, 1.30:1 |
| fault zone (0.1) over a cell vs the bare cell, worst to best | 0.4 to 4.8, all four | 1.00 to 1.20:1 |
| light stipple rim (0.8) on landslide yellow | 44.5 / 46.7 / 41.9 / 41.0 | 4.69:1 |
| light liquefaction outline on landslide yellow | 21.7 / 21.0 / 17.5 / 12.2 | 1.47:1 |
| landslide vs water | 23.1 / 22.0 / 23.8 / 18.7 | 1.80:1 |
| liquefaction (0.3) on bare ground vs water | 10.3 / 6.2 / 8.9 / 11.5 | 1.31:1 |
| water vs the lightest era / No year | 9.2 / 9.0 / 9.6 / 6.7; 3.6 / 3.8 / 3.5 / 3.0 | 1.26, 1.06:1 |
| **Building zoom, over the ground** | | |
| liquefaction tint `#e4c2dc` vs ground / park / water | 12.1 / 12.8 / 11.1 / 11.9; 10.6 / 10.8 / 8.8 / 9.9; 11.3 / 8.1 / 10.5 / 12.3 | 1.44, 1.34, 1.39:1 |
| landslide wash `#f5ecac` vs ground / park / water | 9.1 / 9.5 / 8.8 / 4.3; 7.4 / 7.6 / 7.5 / 4.1; 21.9 / 20.9 / 22.6 / 19.8 | 1.07, 1.00, 1.86:1 |
| fault zone tint `#dbdce1` vs ground / park / water | 6.6, 4.4, 14.8 (all four within 0.5) | 1.22, 1.14, 1.63:1 |
| fault zone band `#9fa0a9` vs ground / park / its own tint | 25.4, 22.9, 18.8 (all four) | 2.32, 2.16, 1.90:1 |
| liquefaction tint vs landslide wash / fault tint; landslide wash vs fault tint | 14.7 / 14.5 / 13.4 / 8.9; 6.5 / 6.3 / 4.6 / 6.3; 9.8 / 9.6 / 9.8 / 5.5 | |
| landslide over liquefaction `#f1dda4` vs landslide alone / liquefaction alone | 3.8 / 4.0 / 3.5 / 3.7; 12.0 / 11.8 / 11.1 / 5.5 | |
| dark stipple dot on that overlap vs the overlap | 19.6 / 20.5 / 18.7 / 18.7 | 1.91:1 |
| landslide outline `#a8900f` vs its wash; liquefaction outline `#8a1f66` vs its tint | 28.4 / 29.3 / 28.1 / 27.9; 42.5 / 46.1 / 40.7 / 42.4 | 2.62, 5.29:1 |
| newest era vs liquefaction tint / fault tint; No year vs liquefaction tint | 18.3 / 15.6 / 19.0 / 18.9; 22.7 / 21.9 / 23.5 / 21.4; 12.8 / 10.7 / 11.9 / 12.7 | 1.75, 2.06, 1.47:1 |

What the low pairs mean, and what carries them:

- **Liquefaction over the middle eras** (1.4 protan, 3.2 deutan) and **the fault zone over any
  cell** (under 5) do not read as a tint. The liquefaction zone is carried there by its dots
  and its light outline, the fault zone by its cased dashed outline and its cased traces.
- **Water vs No year** (3.6, all four): the water was darkened (2026-11-30, from `#c3c9d6`)
  so it separates from the liquefaction tint by lightness under red-green color blindness
  (it was 1.1 protan, 1.7 deutan), and that puts it near the gray of "No year". They meet
  only along the shore at county zoom, where the water's hue and the coastline's shape
  carry it, and the cells are gone by building zoom. No lighter water clears the
  liquefaction tint and the bare ground at once.
- **Landslide over liquefaction vs landslide alone** (3.8): the overlap is the landslide
  color by design; the liquefaction dots say it is in both zones.
- **The landslide wash and the fault tint on the ground and the park** (4 to 10): pale on
  pale. The landslide outline and the fault zone's band carry them.

Each zone also has a second cue besides hue: its outline style, its place (flats, slopes,
strips along a fault line), its key entry, and its name in words in every tooltip, card
and receipt.

**Not evaluated.** The `noeval` layer is hatched: thin gray diagonals, no fill. It says
"no map here" and must not look like a pale version of a zone or like clean ground. It
covers every 7.5′ quadrangle in the map's extent that has no Seismic Hazard Zone map,
built on or not. It is not a switch and is not tied to the switches: it is always drawn,
and its key entry is always listed.

Hatch image, built once in `zones.js` from `HATCH` in `era.js`:

```js
function hatchImage({ size, width, color }, ratio = 2) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * ratio;
  const g = canvas.getContext("2d");
  g.scale(ratio, ratio);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "square";
  g.beginPath();
  // one diagonal, plus the two corner pieces that make the tile seamless
  g.moveTo(0, size); g.lineTo(size, 0);
  g.moveTo(-1, 1); g.lineTo(1, -1);
  g.moveTo(size - 1, size + 1); g.lineTo(size + 1, size - 1);
  g.stroke();
  return g.getImageData(0, 0, size * ratio, size * ratio);
}
map.addImage(HATCH.id, hatchImage(HATCH), { pixelRatio: 2 });
```

Add it before the layer, and again on `styleimagemissing`. The layer is a plain `fill` with
`"fill-pattern": HATCH.id`. The same hatch in CSS, for the key swatch and the panels, is
the `--hatch` token (section 10): the same 8px tile as an SVG image, the same stroke at the
layer's 0.8, so the key swatch looks like the map. (Until 2026-11-30 it was a 1px repeating
gradient, which antialiased to a fainter, broken hatch than the map's.)

**Faults** are ink lines, thin, above the roads and below the buildings, each over a
ground-colored casing (`faults-casing`: 2.6px at z8, 3px at z12, 3.6px at z16, opacity
0.75, 0.4 for older traces) so they read over the dark cells. Inferred traces are dashed;
older Quaternary traces are at half opacity. They belong to the Fault zone switch: turning
it off hides the zone fill, its casing and outline, and the three fault layers
(`faults-casing`, `faults`, `faults-inferred`).

**The key** (desktop: top left of the stage, as wide as its content, 296px while the
definitions are open; `--ground` background, 1px `--rule` border, radius 2px, padding 12px).
Two titled groups:

```
Year built                               group title, 12px, 600
[■■■■|■■■■|■■■■|■■■■|■■■■]   [■]         5 joined swatches 32x10px; No year 20x10px apart
     1933 1971 1994 2015      No year    11px, tabular, --ink-2, centered on the joints

Hazard zones           What these mean ⌄ group title; the disclosure, 12px --ink-2
[■] Liquefaction                         switches, one column, rows 28px
[■] Landslide
[▒] Fault zone
 ▨  Not evaluated                        plain legend row
```

A zone switch is a `button role="switch"`: a 14px swatch and the name at 12px. The
Liquefaction swatch is the tint `--zone-liq-tint` with a 1px `--zone-liq-line` border and a
small dot grid in the line color (6px grid, staggered: the map's stipple at key size). The
Landslide swatch is its fill, solid, with a 1px border in its line color. The Fault zone swatch has a
1px dashed ink border, a 2px inset band (`--zone-ap-band`, the map's band), and a 1px ink
line across the tint, the fault trace it switches with the zone. Off: the swatch is an empty box with a 1px `--ink-3` border and the name is
`--ink-3`. "Not evaluated" and "No year" are plain rows, not buttons, and the hatch row does
not change with the switches.

**What these mean.** The `Hazard zones` title row carries a disclosure button, `What these
mean`, with a small chevron; closed by default (`aria-expanded`, `aria-controls` the list).
Open, the key widens to 296px and shows, in 12px `--ink-2` under the title row, a lead in
`--ink`, then under each row its zone's sentence (indented to the name), then a link:

- Lead: `The state draws these zones. Inside one, the law requires a study of the ground
  before most new building is approved. A zone is not a finding about any building.`
- Liquefaction: `Ground where loose, wet soil could lose its strength in strong shaking.`
- Landslide: `Slopes where strong shaking could send soil or rock sliding.`
- Fault zone: `A band along a fault that has broken the ground surface in the last 11,700
  years. The lines are mapped faults.`
- Not evaluated: `The state has not released a liquefaction and landslide map here. That is
  not a finding that the ground is clear.`
- Link: `More in Method`, to `method.html#zones`.

The sentences live in `era.js` (`ZONES[].means`); each switch is `aria-describedby` its
sentence. They say what the state's zone says could happen ("could", never "will") and are
never a finding about a building. This is the one deliberate exception to the rule against
helper text (section 11): a reader who meets four unfamiliar zone names on a map cannot get
their meaning from the layout, and the owner asked for it. It is closed by default so the
key stays a legend.

Phone: the `Hazard zones` group only (section 2). The switches sit in one wrapping row at
44px; `Not evaluated` is its own 28px row beneath; open, the rows stack in one column,
each with its sentence, at full width.

## 7. Quake replay

### Marks

Two `circle` layers (a blurred halo under the mark) on one GeoJSON source that holds every quake in the catalog, loaded
once. A frame writes only feature-state; it never calls `setData` and is not throttled.
All quakes are `--signal`; depth is not encoded.

`replay.js` gives each visible quake two feature-state values per frame, from its
magnitude `M` and its age `a` (0 at the moment it happens, 1 when it disappears); a quake
not on screen has neither and draws nothing:

```
life = clamp(1.2 + 1.4 * (M - 2), 1.2, 8)        seconds of wall-clock time
r    = 4.5 * 1.6 ** (M - 2) * (1 + 0.5 * a)       px before the zoom factor
o    = 1 - a ** 2
```

Radius by magnitude before growth: M2 4.5px, M3 7.2px, M4 11.5px, M5 18.4px, M6 29.5px,
M6.7 41.6px. Each whole magnitude is 2.6 times the area. Small quakes stay for over a
second; Northridge stays for eight. (Until 2026-11-30 marks were 2.5 * 1.55 ** (M - 2),
lived 0.6 s at M2 and faded as (1 - a) ** 2 (dimming from the first frame) with no halo; the owner found them too faint
to follow during play.)

```js
const R = ["coalesce", ["feature-state", "r"], 0];
const O = ["coalesce", ["feature-state", "o"], 0];
const radius = (k) => ["interpolate", ["linear"], ["zoom"], 8, ["*", 1.4 * k, R], 14, ["*", 2.6 * k, R]];
// the halo: 2.6 times the mark, but never more than GLOW_REACH (28px) past its edge
const capped = (k) => ["interpolate", ["linear"], ["zoom"],
  8, ["min", ["*", 1.4 * k, R], ["+", ["*", 1.4, R], 28]],
  14, ["min", ["*", 2.6 * k, R], ["+", ["*", 2.6, R], 28]]];
// quakes-glow, under the mark
paint: { "circle-radius": capped(2.6), "circle-color": "#ed4423", "circle-opacity": ["*", 0.6, O, O],
  "circle-blur": 1, "circle-pitch-alignment": "map" }
// quakes
paint: {
  "circle-radius": radius(1),
  "circle-color": "#ed4423",
  "circle-opacity": ["*", 0.95, O],
  "circle-stroke-color": "#ffffff",
  "circle-stroke-width": 1.5,
  "circle-stroke-opacity": ["*", O, O],
  "circle-pitch-alignment": "map",
}
```

The rim (opacity `o * o`) and the halo (`0.6 * o * o`) fade ahead of the disc, so old marks
do not pile up into white rings, and a large quake's halo stays a halo instead of washing
over the neighbourhood.

The circles lie on the ground like ripples, and are drawn above the buildings. The white
rim separates overlapping marks and lifts them off dark roofs. With reduced motion, drop
the growth term (`r` without `1 + 0.5 * a`) and keep the fade.

**Northridge residue.** In Northridge mode a mark that has finished its life does not
vanish: it settles at a floor until the mode is left, so the aftershock sequence builds up
on the map. The floor's `o` is by magnitude: 0.14 for M4 and below, times 1.6 per magnitude
above that, capped at 0.5 (M5 0.22, M6 0.36, M6.7 0.5); its radius is 0.4 times the base
radius. Past the age at which its fade meets its floor, the mark shrinks to that size. When the Northridge window
finishes, the marks still alive live out their lives with the playhead at rest, and the
last frame stays on the map with every mark at its floor, so the mainshock is the brightest
mark left (with reduced motion, and on a page opened at the end, it is drawn settled at once). Leaving Northridge mode (a second press on the
chip, or any return to the whole catalog) clears every mark and hides the contours.

**Shaking contours.** The contours are shown whenever Northridge mode is on, the camera is
not flying, and the playhead is at or past the mainshock (after the 600 ms hold when the
chip starts the mode), including a page opened paused from a `replay=northridge` link: the
replay calls `map.setShaking(true)` and the USGS ShakeMap intensity contours for the
mainshock at MMI 6, 7 and 8 (`shakemap-northridge.json`) fade in over 600 ms.
`shaking-line` is a 2px `--ink` line over `shaking-casing`, a 5.5px `--ground` line at 0.9
that keeps it legible across dark cells; `shaking-label` sets the USGS
perceived-shaking word along each line, about once per half screen of line, 12px Noto Sans
Regular, `--ink` with a 1.5px `--ground` halo, upright to the reader: `Strong shaking`,
`Very strong shaking`, `Severe shaking`. Hidden contours leave the layout, so their labels
never push a street or place name aside. The two lines lie on the ground with the fault
traces, under the street names and the buildings: MapLibre draws lines into the terrain's
textures, and a line layer above the buildings makes it draw every terrain tile twice on
each frame of the replay (measured: 3 to 4 frames a second, against about 30 with the lines
on the ground). Leaving the
mode calls `setShaking(false)` (600 ms fade out). They are modeled shaking for one
earthquake, ink not vermilion, because they are a map of that event, not a mark in the
replay.

### Band

Background `--band`. A visible title, `Earthquakes`, in the rail's section-heading type
(14px, weight 600) in `--band-ink`, above the transport. Two parts on desktop, 96px tall:
transport (the 384px under the rail) and track.

**Phone band: 110px.** A grid of a 44px column and the track, rows 28px, 44px and 26px under
12px of top padding, 16px gutters. Row 1: the title at the left and the date readout (20px
role, 18px on the phone) at the right, both on a 24px line. Row 2: the 44px play button,
beside the trace (which sits on that row). Row 3: the ticks and year labels. The track spans
all three rows of its column, the Northridge chip on row 1. While the chip is pressed the
title is hidden (`visibility`), so the chip has the row. Axis labels on every screen skip
any label that would come within 8px of the one before it (its tick stays).

**Transport.** A 40px square button, background `--signal`, glyph `--on-signal` (play
triangle or pause bars, inline SVG, `aria-label` "Play" / "Pause"), then the date readout
24px to its right: display style at 28px, `--band-ink`, tabular. It reads `Jan 1981` to
month precision during normal play and `Jan 17, 1994, 4:31 am` in Northridge mode (Pacific
time). Give it a fixed width so it does not jitter.

**Track.** It is a seismogram of the whole 45 years, not a count histogram. A monthly
count would be one spike in January 1994 and a flat line everywhere else; the largest
magnitude per slice is what readers recognize.

- For each pixel column, take the largest magnitude in that slice of time and draw a 1px
  vertical bar centered on the track's midline, half-height
  `max(1, ((M - 2) / 5) ** 2 * (midline - 2px))`. The square keeps the many M2 to M3
  columns low and lets the large quakes stand out. Columns with no quake are empty.
- Columns left of the playhead are `--signal` (the lit trace); columns to the right are
  `--band-trace`.
- Year labels every five years (1985 to 2025) under the trace: 11px, tabular,
  `--band-ink-2`, with 4px ticks in `--band-rule`.
- Playhead: a 1px `--band-ink` line from the top of the band to the foot of the trace, so
  it never strikes through a year label, with a 10px `--signal` dot on the midline ringed by
  2px of `--band`.
- Control: a native `input type="range"` laid over the track, transparent, step one day,
  `aria-valuetext` the date. Hit height 44px. Arrow keys move a month.

**Northridge chip.** A button that sits on the track directly above the spike at
January 17, 1994, joined to it by a 1px `--signal` leader: text `Northridge`, 12px, weight
600, `--on-signal` on `--signal`, 24px tall, radius 2px. Its place on the timeline is its
explanation. Pressing it closes the open panel, moves the playhead to the mainshock (4:30:55 am that
day), flies the camera to `[-118.537, 34.213]` at zoom 10.5 (9.7 in the one-column layout,
where the map is narrow and the first day's marks would otherwise fill it) and waits for the
camera to arrive, holds 600 ms on the mainshock, then plays to the end of January 31 at 12 hours per
second (about 30 seconds) and pauses. In this mode the track zooms to January 17–31, 1994,
with day ticks; the columns are re-sliced to that window, bar height still by magnitude.
The chip is a toggle (`aria-pressed`): while pressed it wears a 1px `--on-signal` inset ring
and an 8px close mark (×) after its name, in its text color, and a second press returns to
all years (the whole catalog). On the phone its touch target is 44px tall.

**Play.** Play resumes the current mode: the whole catalog, or Northridge while that mode
is on. At the end of the catalog the replay stops; the next Play restarts it from
January 1981. A visually hidden status element (`role="status"`) announces play state:
"Playing", "Paused" with the date, "End of catalog". The range's `aria-valuetext` is updated only while paused, so a screen reader
is not flooded during play.

**Speed.** Normal play covers 1981 to 2025 in 90 seconds (half a year per second). There
is no speed control.

## 8. Charts and panels

All chart text is `--ink` or `--ink-2`; marks carry the color. Fills that touch have a 2px
`--ground` gap. Every chart has a hover or tap tooltip with the exact numbers.

### Block panel

Title, one line, 16px weight 600: `W 7th St, 1201–1281, Los Angeles 90731` (street, the
lowest and highest house number in `b` joined by an en dash, the roll's mailing city, ZIP).
The search field echoes a pick in the same format: `1245 W 7th St, Los Angeles 90731`. A
32px close button at the right.

Below it, three columns, the two strips titled `By address` and `By year built` (12px,
weight 600): `minmax(0, 3fr) minmax(0, 2fr) 272px`, gap 32px, padding
16px 24px. The first two share one baseline: a 1px `--ink` ground line at the same height
in both.

**Street strip (`By address`): the row as it stands.**

- One slot per building, in the order of `b`. Slot width `clamp(6px, available / N, 44px)`;
  bar = slot minus a gap of 2px (1px when the slot is under 10px). The row is left-aligned.
- Bar height is linear in `h`: `max(3px, h / max(4, tallest h on the block) * 120px)`.
  Top corners 2px, square on the baseline. Fill is the era color, or `--era-none`.
  A building with no recorded height is a filled bar in its era color at the fixed short
  height of 3 m, like any other bar (no outline-only boxes).
- Only the tallest bar is labeled, with its height in feet (`34 ft`, 11px, `--ink-2`,
  above the bar). That one label is the scale.
- A retrofit permit (`rt`) is a 5px `--ink` diamond 3px above the roof. When any bar has
  one, a single line under the panel title reads `◆ Retrofit permit`.
- Under the baseline, the ground: three lanes of 8px with 2px gaps, always in the same
  order, each named in a left gutter: `Liquefaction`, `Landslide`, `Fault zone` (11px,
  `--ink-2`). A lane cell is the zone's solid color when the flag is set and `--wash` when
  it is not. A building flagged not evaluated gets `--hatch` across the liquefaction and
  landslide lanes.
- The selected building's bar keeps its era color and wears a 2px `--ink` outline.
- Phone: the street strip scrolls sideways inside the panel, with 28px slots, instead of
  squeezing the row to the screen.
- An edge of the street strip with more buildings past it fades over 20px; an edge at its
  limit does not.
- Under the lanes: the first house number at the left end and the last at the right, 11px
  tabular `--ink-2`. No other number labels.

**Years strip (`By year built`): the same buildings on a year-built axis.**

- x is year built from 1880 to the current year, the same domain for every block, so the
  four milestone rules never move. Earlier years clamp to the left edge.
- One bar per year, width `max(4px, px per year - 1px)`, height
  `count * min(12px, 96px / largest count)`, in that year's era color, standing on the
  shared baseline.
- Milestone rules: 1px `--ink` vertical lines, the full 120px, at the end of 1933, 1971,
  1994 and 2015, each labeled with its year above the plot (11px, tabular, `--ink`).
  Hover or focus on a rule shows the milestone's title.
- Under the baseline, a 4px band colored by era across its years, then decade labels at
  1900, 1950 and 2000 (11px `--ink-2`).
- Buildings with no year: one bar in `--era-none` after a 12px break at the right end,
  labeled `No year`.

Hovering a street bar outlines it and its year bar in `--ink` and shows the tooltip;
hovering a year bar lights every building from that year. On the map the same buildings
keep their era color and wear a light ink ring on the roof (section 4).

**Receipts.** First `Selected`, the picked building in words, then `Oldest` and `Newest`
(12px, weight 600), each:

```
[■] 1926   4817 Lockhaven Ave          era swatch 10px, year 20px weight 700, address 14px
    Liquefaction zone · Soft-story retrofit permit issued 2018      12px --ink-2
```

Zone lines use the wording in section 11; zone and retrofit terms link to the Method page. A term
stays whole on its line; one longer than the column wraps inside it. The dot is drawn only
between two terms that share a line. Phone: the three columns stack, receipts first, then
By address and By year built. There the Selected receipt takes a full row, and so does the
one receipt left over when the selected building is also the oldest or the newest; Oldest
and Newest otherwise share a row. An address too long for its column wraps under the year,
in line with it (the swatch hangs in the margin).

### Building card and tooltip

The card (a searched address with no block, or a clicked building) uses the receipt
layout once, in the drawer. Tooltip: `--raised`, radius 2px, `--shadow`, padding 8px 12px:
address (14px, 600), `Built 1926 · 34 ft` (12px), then the zone words (12px `--ink-2`).

### Rail: By era

One list (`ol`), read as one item per era; it is not six tab stops. Columns standing on
the ground. Content width 352px: an 84px label gutter, then five era
columns of 44px with 2px gaps, a 12px break, and a 28px "No year" column.

- Columns: height linear in `byEra[i]` (and `eraUnknown`), tallest 120px, era color, 2px
  top corners. The count sits above each column (`412k`, 11px, tabular, `--ink-2`).
- A 1px `--ink` ground line under the columns, with the four boundary years at the joints
  (`1933`, `1971`, `1994`, `2015`) and `No year` under the last column.
- Below it, two rows of 20px, labeled in the gutter: `In a liquefaction zone`, `In a
  landslide zone` (11px, `--ink-2`). Each cell holds the share of that era's footprints in
  that zone (`21%`, 12px, tabular, `--ink`) from `eraZones`. The cell background is the
  zone's color at `opacity * (0.25 + 0.75 * share / largest share in the row)`. The tooltip
  on each column says it in a sentence: `38% of the 1,742,610 footprints built 1934–1971
  stand in a liquefaction zone, 1% in a landslide zone.` Fault zone and Not evaluated
  totals are on the Method page.

### Rail: Milestones

One row per entry of `milestones.json` (section 2). Under the year, two 20x8px swatches
joined edge to edge: the era that ends that year, then the era that begins the year after
(1933: Before 1934 into 1934–1971; 2015: 1995–2015 into 2016 and later). The pair is the
joint in the era ramp, so the milestone reads as the line between two colors on the map.

### Rail: By place

A table: `Place`, `Footprints`, `Liquefaction`, `Landslide`, `Fault zone`. Columns
`1fr 60px 56px 56px 56px`, row height 28px, headers 11px weight 600 in the tight width.
Zone cells are the same tinted cells as above (share of the place's footprints); where a
place has unmapped ground, the liquefaction and landslide cells also wear the hatch. Every
column header is a button that sorts the table: the first press orders a column largest
first (Place A to Z), a second press reverses it; `aria-sort` marks the column. It opens
sorted by Footprints, largest first. Ten rows. The toggle sits in the section's heading
line, right of `By place`: `All {N} places` (N = `byCity.length`) shows the rest in the
current order, `Top 10` hides them again. A place is the city that taxes the parcel on the
assessor's roll (an incorporated city, or `Unincorporated`); the city in an address is the
roll's mailing name and can differ (Method, Year built).

## 9. Typography

One family: **Archivo** variable (width 62 to 125, weight 100 to 900), from Google Fonts:

```html
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&display=swap">
```

Contrast comes from the width axis, not from a second face: a condensed, heavy display cut
against a normal-width text cut. Map labels are Noto Sans, because those are the glyphs
OpenFreeMap serves.

| Role | Size / line | Width | Weight | Notes |
|---|---|---|---|---|
| Title | 56 / 0.88 (phone 32) | 62% | 800 | uppercase, letter-spacing 0 |
| Readout, milestone year | 28 / 1 | 62% | 700 | tabular |
| Headline sentence | 20 / 1.3 (phone 18) | 100% | 500 | numbers 700, `text-wrap: balance` |
| Panel title | 16 / 1.25 | 100% | 600 | |
| Section heading | 14 / 1.2 | 100% | 600 | |
| Body | 14 / 1.45 | 100% | 400 | at most 65ch |
| Small | 12 / 1.35 | 100% | 400 or 600 | key, receipts, chip |
| Axis and table header | 11 / 1.2 | 80% | 500 | tabular |

Every number is `font-variant-numeric: tabular-nums`. If the loaded Archivo cut does not
ship tabular figures, set the date readout in fixed-width slots (each character in an
`inline-block` 0.6em wide) so it does not shake while playing. Nothing is smaller than
11px. No monospace.

**Spacing.** A 4px base: 4, 8, 12, 16, 24, 32, 48, 64. Rail and panel padding 16px or 24px;
32px above a section heading; 12px between a heading and its content. Spacing varies with
meaning; do not even it out.

**Shape.** Radius 2px on everything that has one. No pills, no cards inside cards. Lines
are 1px. One shadow, used only by the drawer, dropdown and tooltip.

**Motion.** 120ms for hover and press, 240ms for the drawer and dropdown, 480ms for
camera-linked fades. One curve, `cubic-bezier(0.22, 1, 0.36, 1)`. Animate `transform` and
`opacity` only. Under `prefers-reduced-motion: reduce`: the drawer and dropdown appear
without sliding, camera moves use `duration: 0`, buildings do not grow, quake marks do not
expand.

**Focus.** 2px `--ink` outline, 2px offset, on every interactive element; on the band
the ring is `--band-ink`. Vermilion is never a focus or selection color.

## 10. Tokens

The hex values for eras, zones and map colors must match `site/js/era.js`. Removed in
round 2: `--map-select` (selection is an ink ring, MAP.select is gone from era.js) and
`--panel-h` / `--card-h` (the drawer is as tall as its content, up to 62% of the stage).

```css
:root {
  color-scheme: light;

  /* surfaces and ink */
  --ground: #f1f2f6;      /* oklch(0.962 0.006 280): page, rail, map land, chart surface */
  --raised: #fafafc;      /* inputs, dropdown, tooltip */
  --wash: #e7e7ed;        /* empty lane, hover row */
  --rule: #d3d4db;        /* hairlines */
  --ink: #131426;         /* text, baselines, faults: 16.2:1 on ground */
  --ink-2: #494b60;       /* secondary text: 7.6:1 */
  --ink-3: #65677a;       /* placeholder, footer, hatch: 4.97:1 */

  /* the band */
  --band: #131426;
  --band-ink: #eaebf1;    /* 15.3:1 on band */
  --band-ink-2: #a2a3b1;  /* 7.3:1 */
  --band-rule: #353647;
  --band-trace: #65677a;  /* the part of the trace not yet played */

  /* now */
  --signal: #ed4423;      /* the replay only: play button, playhead, lit trace, chip, quake marks */
  --on-signal: #131426;   /* 4.72:1 on signal */

  /* eras */
  --era-0: #121337;
  --era-1: #2a2776;
  --era-2: #4543ae;
  --era-3: #666cc8;
  --era-4: #8c95dc;
  --era-none: #a8a8ab;

  /* zones: solid color, map opacity, the tint that results on ground (liquefaction, fault zone), outline */
  --zone-liq: #c03a92;
  --zone-liq-opacity: 0.26;   /* the map's opacity from z14; 0.3 at county zoom (section 6) */
  --zone-liq-tint: #e4c2dc;
  --zone-liq-line: #8a1f66;
  --zone-slide: #f7e98c;
  --zone-slide-opacity: 0.7;  /* the map's opacity from z15.2; 1 over the era cells (section 6) */
  --zone-slide-line: #a8900f;
  --zone-ap: #131426;
  --zone-ap-opacity: 0.1;
  --zone-ap-tint: #dbdce1;
  --zone-ap-line: #131426;
  --zone-ap-band: rgb(19 20 38 / 0.3);  /* the band inside the zone's edge at building zoom */
  --hatch: url("data:image/svg+xml,...") 0 0 / 8px 8px;  /* the map's 8px hatch tile, 1px --ink-3 at 0.8 */

  /* map colors, for reference; MapLibre reads them from era.js */
  --map-water: #a3aec5;
  --map-park: #e4ece5;
  --map-road: #fdfdff;
  --map-context: #e6e7ee; /* every building off the open block (era.js MAP.context) */

  /* type */
  --font: "Archivo", "Helvetica Neue", Arial, sans-serif;
  --wdth-display: 62%;
  --wdth-tight: 80%;
  --wdth-text: 100%;
  --t-11: 0.6875rem;
  --t-12: 0.75rem;
  --t-14: 0.875rem;
  --t-16: 1rem;
  --t-20: 1.25rem;
  --t-28: 1.75rem;
  --t-40: 2.5rem;
  --t-56: 3.5rem;

  /* space */
  --s-1: 4px;
  --s-2: 8px;
  --s-3: 12px;
  --s-4: 16px;
  --s-5: 24px;
  --s-6: 32px;
  --s-7: 48px;
  --s-8: 64px;

  /* shape and motion */
  --radius: 2px;
  --shadow: 0 8px 24px rgb(19 20 38 / 0.14);
  --ease: cubic-bezier(0.22, 1, 0.36, 1);
  --t-fast: 120ms;
  --t-move: 240ms;
  --t-slow: 480ms;

  /* layout */
  --rail-w: 384px;
  --band-h: 96px;         /* desktop; the phone band is its own 110px grid (section 7) */
  --gutter: 16px;

  /* stacking */
  --z-map: 0;
  --z-overlay: 10;
  --z-panel: 20;
  --z-band: 30;
  --z-dropdown: 40;
  --z-tooltip: 50;
}

@media (min-width: 821px) and (max-width: 1099px) {
  :root { --rail-w: 320px; }
}

@media (max-width: 820px), (max-height: 520px) {
  :root { --t-56: 2rem; --t-20: 1.125rem; }
}
```

## 11. Copy

Plain and factual. The site reports two things about a building: when the assessor says it
was built, and which mapped zones it stands in. It never says what will happen to it.

- A zone is a place, stated as a place: `Liquefaction zone`, `Landslide zone`,
  `Fault zone`. A building with none of them: `Not in a mapped zone`.
- Not evaluated is its own answer and never a clean one: `Not evaluated`. Do not write
  "no hazard", "clear" or "outside the zones" for these buildings.
- An era is a span of years: `Built 1926`, `Before 1934`, `1934–1971`. A missing year:
  `No year` in keys and charts, `Year not recorded` in a card.
- A retrofit permit is a permit, named with the year it was issued:
  `Soft-story retrofit permit issued 2018`, `Non-ductile concrete retrofit permit issued
  2019`, `Soft-story and non-ductile concrete retrofit permits, first issued 2017`.
  Never "retrofitted", never "needs retrofit".
- Zone and retrofit terms in receipts and cards link to the Method page:
  `method.html#zones` for a zone or `Not in a mapped zone`, `method.html#not-evaluated`
  for `Not evaluated`, `method.html#retrofits` for a retrofit permit.
- Counts are of footprints, and say so: `Footprints`, `2,400,529 footprints`. The places
  table is `By place`.
- Headline (K1): `80% of Los Angeles County building footprints with a year on record were
  built before 1972. 37% of them stand in a mapped liquefaction zone. Of those built since,
  24% do.` The three percents are bold and come from `meta.headline` (`pre1972Share`,
  `share`, `postShare`); `liquefaction zone` links to `method.html#zones`.
- Key (K2): group titles `Year built` and `Hazard zones`; entries `No year`, `Liquefaction`,
  `Landslide`, `Fault zone`, `Not evaluated`; the disclosure `What these mean`, its lead,
  the four zone definitions and `More in Method` (section 6, the key). The definitions say
  what a zone marks and what could happen there, never what will happen to a building.
- Rail sections (K3): `By era`, `Milestones`, `By place`. By era's zone rows: `In a
  liquefaction zone`, `In a landslide zone`.
- Band (K4): the title `Earthquakes`.
- Block panel (K5): strips `By address` and `By year built`; receipts `Selected`, `Oldest`,
  `Newest`. The block title and the search field's echo of a pick share one format with the
  ZIP: `W 7th St, 1201–1281, Los Angeles 90731` (en dash in the range) and
  `1245 W 7th St, Los Angeles 90731`.
- Shaking contours (K6): `Strong shaking`, `Very strong shaking`, `Severe shaking`, the USGS
  perceived-shaking words for MMI 6, 7 and 8.
- A search with no match: `No address found`.
- Never: safe, unsafe, at risk, vulnerable, dangerous, doomed, will collapse, score, grade.
- Milestones (K7) say what happened and what rule followed, in one sentence of at most
  about 170 characters, ending in its source label; the long account and every figure are
  on Method #eras. A rule's scope names who it leaves out (the 2015 entry says detached houses and
  duplexes are exempt).
- Numbers: whole percents, thousands separators, heights in whole feet, counts shortened
  only inside charts (`412k`).
- Sources never get a sentence of their own in running text. Three forms, all visible
  without hover:
  - A dataset named in Method prose is a link on its own name (`LA County Assessor's 2026
    roll`, `relocated catalog`) to its row in Method #sources (`#src-...`); the row takes
    the `--wash` ground while it is the target, and links out.
  - A history or legal claim ends in a source label (`.src`): the publisher's short name
    as a link to the document, 12px `--ink-2`, after the sentence's full stop (`USGS`,
    `CGS`, `NIST`, `LA City Clerk`; several are comma-separated). Used by the rail
    milestones and the events list on Method #eras. A statute is cited by linked section
    number.
  - Method #sources is one row per source, in groups set apart by space alone (no group
    headings): what the site took from it (`--ink-2`, a 9.5em column; a 12px label above
    the row on the phone), then the linked name, publisher, dates and license word. Text a
    license requires verbatim (the CGS `Modified from ...` citations, copyright lines and
    disclaimer, the catalog's paper) sits under its row at 12px `--ink-2` and is never
    shortened; the basemap credit is a row of its own.
- Sentence case everywhere except the title. No exclamation marks, no questions as
  headings, no second line under a heading explaining the first. The one deliberate
  exception is the key's zone definitions, behind `What these mean` (section 6).
- Controls are named by what they are: `Play`, `Pause`, `Northridge`, `Address`,
  `Liquefaction`, `Method`, `All {N} places`, `Top 10`.
