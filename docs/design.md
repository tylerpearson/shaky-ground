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
- **Teal, ochre, ink wash, hatch:** liquefaction, landslide, fault zone, not evaluated.
- **Vermilion (`--signal`):** the replay's color only: the play button, the playhead, the
  lit part of the trace, the Northridge chip and the quake marks. Never a zone, an era or a
  selection.
- **Selection, hover and focus:** ink outlines in the panels, and a white building
  (`select` `#ffffff`) on the map.
- **Ink and tinted grays:** all text. Text never wears an era or zone color.

No red-to-green scale, no "risk" color. A zone color says where a state map draws a line.
An era color says when a building went up.

The theme is light and single (`color-scheme: light`): a printed hazard sheet read on a
laptop or on a phone outdoors. The surface is an off-white tinted toward the indigo, not
cream.

## 2. Layout

### Desktop (821px and wider)

```
+----------------+----------------------------------------------+
| rail 384px     | stage: map                          [ key ]  |
| scrolls inside |                                              |
|                |                                              |
|                | +------------------------------------------+ |
|                | | block panel (when open), 320px           | |
+----------------+-+------------------------------------------+-+
| transport 384px| track                                        |   band 96px
+----------------+----------------------------------------------+
```

- `body` is a grid: columns `var(--rail-w) 1fr`, rows `1fr var(--band-h)`, height `100dvh`,
  no page scroll. The band spans both columns.
- Rail: `--rail-w` 384px (320px from 821px to 1099px), padding 16px, `overflow-y: auto`,
  background `--ground`, a 1px `--rule` line on its right edge.
- Stage: the map fills it. The key sits top right, 12px from the edges. MapLibre's zoom
  control, with the compass, sits top left; the attribution is compact, bottom right.
- Block panel: a drawer anchored to the bottom of the stage, full stage width, 320px tall,
  background `--ground`, 1px `--ink` line on top, no radius, shadow `--shadow`. It rises
  from the band (`translateY(100%)` to `0`, 240ms). The single-building card uses the same
  drawer at 168px tall.
- Band: `--band-h` 96px, background `--band`, its top edge is the ground line (no border
  needed; the color change is the line).

Rail content, top to bottom, nothing else:

1. **Title.** `SHAKY` over `GROUND`, display style (section 9), separated by a 1px `--ink`
   hairline that spans the rail's content width. `GROUND` is shifted right by 0.5em: the
   two words are offset along the line like the two sides of a strike-slip fault. This is
   the only decorative gesture on the page.
2. **Search.** One field, 44px tall, 1px `--ink` border, radius 2px, background `--raised`,
   placeholder `Address` in `--ink-3`. Results drop down over the rail (`--z-dropdown`):
   rows 40px, address and city left, year built right with a 10px era swatch. Up to 8 rows.
3. **Headline.** Two sentences at 20px, weight 500, numbers at weight 700: the share for
   the old footprints, then the same share for all footprints as its baseline:
   "Of the {pre1972} building footprints dated before 1972, {share}% stand in a mapped
   liquefaction zone. Of all {buildings} footprints, {liq share}% do." Filled from
   `meta.headline`, `meta.buildings` and `meta.zones.liq` (shares as whole percents,
   counts with thousands separators). It is a sentence, not a number tile.
4. **By era** (section 8).
5. **Code milestones:** the four entries of `milestones.json`. Each is a two-column row:
   the year in display style at 28px (64px column), then title (14px, 600), text (14px,
   400, `text-wrap: pretty`) and the source name as a link (12px). Rows are separated by
   1px `--rule` lines.
6. **By place** (section 8).
7. **Method** link and `Data built YYYY-MM-DD` in 12px `--ink-3`.

Section headings ("By era", "Code milestones", "By place") are 14px, weight 600, `--ink`,
sentence case, 32px above and 12px below. No eyebrows, no numbers, no icons. The unit of
every count is `Footprints`.

### Phone (820px and narrower; design target 390px)

One column, the page scrolls, nothing is wider than the viewport. Side gutter 16px.

1. Title on one line at 32px (`SHAKY GROUND`, hairline under `SHAKY` only, `GROUND` dropped
   by 0.12em instead of shifted right).
2. Headline, 18px.
3. Search field.
4. Map: full bleed, height `56svh`, minimum 320px; `44svh` while the drawer is open.
   `cooperativeGestures: true` so one finger scrolls the page. A compact era ramp (5
   swatches of 28x8px with the four year ticks) sits bottom left on the map on a
   `--ground` plate.
5. Drawer (block panel or card), when open: a normal block in the flow, full width, strips
   stacked (street, years, receipts). Opening it scrolls the map to the top of the
   viewport, so the map and the panel show together.
6. Key: the zone switches in a 2x2 grid, each 44px tall, the "Not evaluated" row and the
   "No year" swatch.
7. Band: full bleed, two rows: transport (play button 44px, date readout), then the track
   at 56px.
8. Rail: By era, Code milestones, By place, Method.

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
  paler outward, tinted teal on the flats and ochre on the slopes. Zooming past 14 swaps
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
[`cells`, zone fills, hatch], `water`, `waterway`, [zone lines], roads, [`faults`],
street-name labels, [`buildings`, `buildings-block`, `quakes`], place labels. Water sits
over the zone fills, so a zone polygon that runs into the sea or a reservoir is cut at the
shore. Street names sit under the buildings; place names sit over everything.

| Layer id | Treatment |
|---|---|
| `background` | `--ground` `#f1f2f6` |
| `park` | `#e4ece5` at opacity 0.7 |
| `hillshade` | type `hillshade` on its own `raster-dem` source (same terrarium tiles; a separate source from the terrain one avoids artifacts): shadow `rgba(19,20,38,0.28)`, highlight `rgba(255,255,255,0.6)`, accent `rgba(19,20,38,0.10)`, exaggeration 0.35, illumination direction 315, anchor `map` |
| `water` | `#c3c9d6`, a neutral gray-violet, so the ocean can never be read as a teal zone |
| `waterway` | line `#c3c9d6`, 1px to z13, 2px at z16 |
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

Bottom to top. Cells, zone fills and the hatch are inserted before `water`; zone lines
before the first road layer; faults before the first basemap label; buildings and quake
marks before the first place label.

| # | Layer | Type | Zooms | Paint |
|---|---|---|---|---|
| 1 | basemap `background`, `park`, `hillshade` | | | section 3 |
| 2 | `cells` | fill | 8 to 15 | color `cellEraColorExpression()`; no outline, no antialiasing; opacity 1 to z13.6, fading to 0 at z14.4 |
| 3 | `zone-ap-fill` | fill | 8+ | `#131426` at 0.10 |
| 4 | `zone-liq-fill` | fill | 8+ | `#00829e` at 0.32 |
| 5 | `zone-slide-fill` | fill | 8+ | `#dca81c` at 0.42 |
| 6 | `zone-ne-hatch` | fill | 8+ | `fill-pattern: "hatch-ne"`, opacity 0.55; always drawn |
| 7 | basemap `water`, `waterway` | | | section 3 |
| 8 | `zone-liq-line`, `zone-slide-line` | line | liq 8+, slide 12+ | `#03697b` / `#93690d`, 1.25px, full color (fades in over half a zoom) |
| 9 | `zone-ap-line` | line | 8+ | `#131426`, 1px, dash `[3, 2]`, full color |
| 10 | basemap roads | | | section 3 |
| 11 | `faults`, `faults-inferred` | line | 8+ | `#131426`; width 0.6px at z8, 1px at z12, 1.6px at z16; inferred traces dashed `[4, 3]`; `age` 2 or 3 at opacity 0.5, else 1 |
| 12 | basemap street-name labels | symbol | | section 3 |
| 13 | `buildings` | fill-extrusion | 14+ | color `eraColorExpression()`, or `context` `#dcdde6` while a block is open; height `h`, true scale, rising with zoom from 0 at z14 to full at z14.3; no `h`: flat; `fill-extrusion-vertical-gradient: true`; opacity 1, 0.5 during replay |
| 14 | `buildings-block` | fill-extrusion | 14+ | era color, filtered to the open `blk`; opacity 1 |
| 15 | `quakes` | circle | all | section 7 |
| 16 | basemap place labels | symbol | | section 3 |

- **Cells.** Flat, never extruded: a height means nothing at 250 m. The grid is 250 m from
  z10 (about 1 km below). A cell wears the count-weighted average of its dated footprints'
  eras, interpolated through the ramp in Lab, so the basin grades from dark core to pale
  edge instead of washing out in the one modal era. Opacity is 1 at every density: era is
  never faded by how many footprints a cell holds. Cells meet edge to edge, with no grout.
  Hovering a cell lists its five era counts and its "No year" count.
- **Zones over cells, under buildings.** One set of zone layers works at every zoom. Below
  z14 the fills tint the mosaic (era keeps the lightness, the zone adds the hue). From z14
  the buildings stand on the fills, which show in the streets and yards. Water is drawn
  over the fills and cells.
- **Buildings.** Two layers, `buildings` and `buildings-block`; every building is drawn by
  exactly one of them. They rise with zoom from z14 to z14.3; there is no timed growth.
  When a block is open, `buildings` turns `context` `#dcdde6` at opacity 1 (the rest of the
  city is drawn in a pale gray, not dimmed) and `buildings-block` keeps the era colors.
  During replay `buildings` drops to 0.5 so the marks read over dark roofs.
- **Selection and highlight** are feature-state on the building source, `sel` (the selected
  building) and `lit` (buildings lit from the panels), and both are painted `select`
  `#ffffff`. Filters change only when `block` changes.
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
| | No year | missing or before 1850 | `#baafa4` | 0.76 0.02 70 |

Why old is dark:

- On a light surface the dark end has the most contrast, and the buildings put up before
  1972 are the subject. They should be the first thing the eye lands on.
- Dark to light reads as "more years to fewer years", the direction readers expect from a
  sequential scale on a light ground.
- Dark indigo is only darker ink. It carries no alarm, which a red or orange "old" end
  would, and no reassurance, which a green "new" end would.
- The newest buildings are the fewest and the least relevant to the story, so they recede.

Why indigo: red and orange read as a verdict, green reads as safe, and teal and ochre are
taken by the zones. Indigo is as far from both zone hues as the wheel allows.

"No year" is a warm stone gray: lighter than every era, opposite in temperature, clearly
not a step on the ramp. It always has its own key entry.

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

Era contrast against the two zone tints (liquefaction / landslide): to be re-run against
the tints in section 6. The figures recorded before were measured at fill opacities 0.45
and 0.55 and no longer hold. The newest era is the weakest on teal ground; its 3D form and
the building tooltip carry it there.

## 6. Zones, hatch, faults

| Zone | Key | Fill | Opacity | Tint on ground | Outline |
|---|---|---|---|---|---|
| Liquefaction | `liq` | `#00829e` | 0.32 | `#a4ceda` | `#03697b`, solid |
| Landslide | `sl` | `#dca81c` | 0.42 | `#e8d39a` | `#93690d`, solid |
| Fault zone (Alquist-Priolo) | `ap` | `#131426` | 0.10 | `#dbdce1` | `#131426`, dashed |
| Not evaluated | `ne` | hatch | 0.55 | | none |

Teal for ground that can turn liquid, ochre for slopes that can slide, a gray wash with a
dashed edge for the regulatory strip along a fault. Blue and yellow are the pair that
survives red-green color blindness.

The ΔE checks of the tints (liquefaction vs landslide, each vs ground, liquefaction vs
water) are to be re-run: the values recorded before were for fill opacities 0.45 and 0.55
and water `#d5d9e1`, and no longer hold.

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
the `--hatch` token (section 10).

**Faults** are ink lines, thin, above the roads and below the buildings. Inferred traces
are dashed; older Quaternary traces are at half opacity.

**The key** (desktop: 232px wide, `--ground` background, 1px `--rule` border, radius 2px,
padding 12px):

```
[■■■■■|■■■■■|■■■■■|■■■■■|■■■■■]      5 joined swatches, 40x10px each
     1933  1971  1994  2015          11px, tabular, --ink-2, centered on the joints
[■] No year
[■] Liquefaction     [■] Landslide
[▒] Fault zone       [▨] Not evaluated
```

A zone switch is a `button role="switch"`: a 14px swatch (the tint, with a 1px border in
the outline color) and the name at 12px. Off: the swatch is an empty box with a 1px
`--ink-3` border and the name is `--ink-3`. "Not evaluated" and "No year" are plain rows,
not buttons, and the hatch row does not change with the switches.

## 7. Quake replay

### Marks

One `circle` layer on one GeoJSON source that holds every quake in the catalog, loaded
once. A frame writes only feature-state; it never calls `setData` and is not throttled.
All quakes are `--signal`; depth is not encoded.

`replay.js` gives each visible quake two feature-state values per frame, from its
magnitude `M` and its age `a` (0 at the moment it happens, 1 when it disappears); a quake
not on screen has neither and draws nothing:

```
life = clamp(0.6 + 1.4 * (M - 2), 0.6, 7)        seconds of wall-clock time
r    = 2.5 * 1.55 ** (M - 2) * (1 + 0.8 * a)      px at zoom 8 scale
o    = (1 - a) ** 2
```

Radius by magnitude before growth: M2 2.5px, M3 3.9px, M4 6.0px, M5 9.3px, M6 14.4px,
M6.7 19.6px. Each whole magnitude is 2.4 times the area. Small quakes flicker for half a
second; Northridge stays for seven.

```js
const R = ["coalesce", ["feature-state", "r"], 0];
const O = ["coalesce", ["feature-state", "o"], 0];
paint: {
  "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, ["*", 1.1, R], 14, ["*", 2.4, R]],
  "circle-color": "#ed4423",
  "circle-opacity": ["*", 0.55, O],
  "circle-stroke-color": "#ed4423",
  "circle-stroke-width": 1.5,
  "circle-stroke-opacity": O,
  "circle-pitch-alignment": "map",
}
```

The circles lie on the ground like ripples, and are drawn above the buildings. With
reduced motion, drop the growth term (`r` without `1 + 0.8 * a`) and keep the fade.

### Band

Background `--band`. Two parts on desktop: transport (the 384px under the rail) and track.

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
  `max(1, (M - 2) / 5 * 28)` px. Columns with no quake are empty.
- Columns left of the playhead are `--signal` (the lit trace); columns to the right are
  `--band-trace`.
- Year labels every five years (1985 to 2025) under the trace: 11px, tabular,
  `--band-ink-2`, with 4px ticks in `--band-rule`.
- Playhead: a 1px `--band-ink` line the full height of the band, with a 10px `--signal`
  dot on the midline ringed by 2px of `--band`.
- Control: a native `input type="range"` laid over the track, transparent, step one day,
  `aria-valuetext` the date. Hit height 44px. Arrow keys move a month.

**Northridge chip.** A button that sits on the track directly above the spike at
January 17, 1994, joined to it by a 1px `--signal` leader: text `Northridge`, 12px, weight
600, `--on-signal` on `--signal`, 24px tall, radius 2px. Its place on the timeline is its
explanation. Pressing it closes the open panel, moves the playhead to 4:30 am that day,
flies the camera to `[-118.537, 34.213]` at zoom 10.5 and waits for the camera to arrive,
holds 600 ms on the mainshock, then plays 14 days at 12 hours per second (28 seconds) and
pauses. In this mode the track zooms to January 17–31, 1994, with day ticks. The chip is a
toggle (`aria-pressed`): pressing it again leaves the mode and the track returns to the
whole catalog.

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

Title, one line, 16px weight 600: `Lockhaven Ave, 4801–4899, Los Angeles` (street, the
lowest and highest house number in `b`, city). A 32px close button at the right.

Below it, three columns: `minmax(0, 3fr) minmax(0, 2fr) 272px`, gap 32px, padding
16px 24px. The first two share one baseline: a 1px `--ink` ground line at the same height
in both.

**Street strip: the row as it stands.**

- One slot per building, in the order of `b`. Slot width `clamp(6px, available / N, 44px)`;
  bar = slot minus a gap of 2px (1px when the slot is under 10px). The row is left-aligned.
- Bar height is linear in `h`: `max(3px, h / max(12, tallest h on the block) * 120px)`.
  Top corners 2px, square on the baseline. Fill is the era color, or `--era-none`.
  A building with no height is drawn 3 m tall as a 1px outline with no fill.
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
- Under the lanes: the first house number at the left end and the last at the right, 11px
  tabular `--ink-2`. No other number labels.

**Years strip: the same buildings on a year-built axis.**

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
hovering a year bar lights every building from that year. The same buildings turn white on
the map.

**Receipts.** First `Selected`, the picked building in words, then `Oldest` and `Newest`
(12px, weight 600), each:

```
[■] 1926   4817 Lockhaven Ave          era swatch 10px, year 20px weight 700, address 14px
    Liquefaction zone · Soft-story retrofit permit issued 2018      12px --ink-2
```

Zone lines use the wording in section 11; zone and retrofit terms link to the Method page. A term
stays whole on its line; one longer than the column wraps inside it. The dot is drawn only
between two terms that share a line. Phone: the three columns stack, in that order.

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
- Below it, four rows of 20px, labeled in the gutter: `Liquefaction`, `Landslide`,
  `Fault zone`, `Not evaluated` (11px, `--ink-2`). Each cell holds the share of that era's
  buildings in that zone (`21%`, 12px, tabular, `--ink`) from `eraZones`. The cell
  background is the zone's color at `opacity * (0.25 + 0.75 * share / largest share in the
  row)`; the Not evaluated row uses `--hatch` at a fixed strength.

### Rail: By place

A table: `Place`, `Footprints`, `Liquefaction`, `Landslide`, `Fault zone`. Columns
`1fr 60px 56px 56px 56px`, row height 28px, headers 11px weight 600 in the tight width.
Zone cells are the same tinted cells as above (share of the place's footprints); where a
place has unmapped ground, the liquefaction and landslide cells also wear the hatch. Sorted
by `n` as delivered. Ten rows. The toggle sits in the section's heading line, right of
`By place`: `All {N} places` (N = `byCity.length`) shows the rest in place, `Top 10` hides
them again. A place is the assessor's situs city (Method, Year built).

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

The hex values for eras, zones and map colors must match `site/js/era.js`.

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
  --era-none: #baafa4;

  /* zones: solid color, map opacity, the tint that results on ground, outline */
  --zone-liq: #00829e;
  --zone-liq-opacity: 0.32;
  --zone-liq-tint: #a4ceda;
  --zone-liq-line: #03697b;
  --zone-slide: #dca81c;
  --zone-slide-opacity: 0.42;
  --zone-slide-tint: #e8d39a;
  --zone-slide-line: #93690d;
  --zone-ap: #131426;
  --zone-ap-opacity: 0.1;
  --zone-ap-tint: #dbdce1;
  --zone-ap-line: #131426;
  --hatch: repeating-linear-gradient(135deg, var(--ink-3) 0 1px, transparent 1px 5.66px);

  /* map colors, for reference; MapLibre reads them from era.js */
  --map-water: #c3c9d6;
  --map-park: #e4ece5;
  --map-road: #fdfdff;
  --map-select: #ffffff;  /* the selected or lit building (era.js MAP.select) */
  --map-context: #dcdde6; /* every building off the open block (era.js MAP.context) */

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
  --band-h: 96px;
  --panel-h: 320px;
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

@media (max-width: 820px) {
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
- A search with no match: `No address found`.
- Never: safe, unsafe, at risk, vulnerable, dangerous, doomed, will collapse, score, grade.
- Milestones say what happened and what rule followed, with the source.
- Numbers: whole percents, thousands separators, heights in whole feet, counts shortened
  only inside charts (`412k`).
- Sentence case everywhere except the title. No exclamation marks, no questions as
  headings, no second line under a heading explaining the first.
- Controls are named by what they are: `Play`, `Pause`, `Northridge`, `Address`,
  `Liquefaction`, `Method`, `All {N} places`, `Top 10`.
