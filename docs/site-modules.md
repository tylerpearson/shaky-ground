# Site modules: who owns what, and how the pieces talk

The site is static ES modules under `site/`, no build step. `js/main.js` loads the data,
builds the map, and hands every other module the same five things: `map`, `data`, `state`,
`bus` and a DOM root. Modules never import each other's internals and never reach into
another module's DOM.

```
index.html          mount points only
js/main.js          wiring: data -> store -> views; routes selection; URL hash
js/state.js         store (get/set/subscribe) + URL hash parse/format
js/bus.js           event bus for moments (a click, a tick), not facts
js/data.js          JSON loading, building records
js/map.js           the MapLibre view and the map API below
js/zones.js         zone layers, hatch and stipple images, fault lines, county mask; showZones
js/shaking.js       Northridge shaking contours: addShakingLayers, showShaking
js/rings.js         ink rings on the roofs of the selected and lit buildings, over the map
js/tiles.js         map data sources: pmtiles:// and regional:// protocols, GeoJSON files
js/key.js           legend: era ramp, zone switches, the zones' definitions ("What these mean")
js/tip.js           hover tooltip (map; reusable by charts)
js/drawer.js        the drawer's open/close mechanics
js/screen.js        PHONE_QUERY (the one-column layout's media query) and `phone`, its MediaQueryList
js/format.js        every number and every zone/era word on the page
js/dom.js           h() and s() element builders
js/era.js           eras, zones, colors (the only place colors live in JS)

js/replay.js        replay agent     -> #band; the replay's clock and modes
js/timeline.js      replay agent     the band's view: transport, track, chip
js/quakes.js        replay agent     the catalog as typed arrays; mark and trace math
js/block.js         block agent      -> #drawer (through drawer.js); the controller
js/blockview.js     block agent      the block panel's drawing: receipts and the two strips
js/card.js          block agent      the single-building card
js/search.js        search agent     -> #q, #q-list
js/rail.js          rail agent       -> #rail-body
js/chart.js         rail agent       By era and By place
js/method.js        method.html      fills [data-meta] from meta.json
```

## Facts and moments

Two channels, on purpose.

**The store (`state`) holds facts**: what is true now, what the URL should restore. Views
read it and subscribe; they redraw from it and nothing else.

| Key | Type | Written by | Meaning |
|---|---|---|---|
| `camera` | `{center:[lon,lat], zoom, pitch, bearing}` | main (on `moveend`) | Mirror of the map camera, for the URL. Read-only for modules: to move the map call `map.flyTo`. |
| `zones` | `{liq, sl, ap}` booleans | key.js | Which zone switches are on. |
| `block` | block key or `null` | block.js | The open block. The map draws every other building in `context` gray. |
| `building` | building id or `null` | block.js | The selected building. The map keeps its era color and draws a 2.5px ink ring on its roof (`map.select`, called by block.js), never white and never `--signal`. |
| `t` | epoch seconds or `null` | replay.js | The playhead. `null` is the start (Jan 1981). Written on every drawn frame while playing, and on pause, seek end and stop, so the URL and the entry Back returns to hold where the reader was. |
| `playing` | boolean | replay.js | True while the replay runs. The map drops building opacity to 0.5. |
| `northridge` | boolean | replay.js | True while the replay is in Northridge mode; mirrored in the hash as `replay=northridge`. |

```js
state.get()                      // the current object; never mutate it
state.set({ playing: true })     // shallow patch; no-op when nothing changed
const off = state.subscribe((s, prev) => { ... })
import { changed } from "./state.js";   // changed(s, prev, "block", "building")
```

**The bus carries moments**: something just happened and someone may care.

| Event | Payload | Emitted by | Heard by |
|---|---|---|---|
| `select-building` | a building record | map click, search pick, anything listing buildings | main: opens its block (`blk` set) or its card |
| `select-block` | `{ key, focus? }` | anything that names a block | main: `openBlock(key, { focus })` |
| `deselect` | none | map click on empty ground, Escape | main: `close()` |
| `hover-building` | building record or `null` | map, when the hovered building changes | free for the block panel to light its bar |
| `time` | epoch seconds | replay.js, each drawn frame | free for anyone following the playhead |

```js
const off = bus.on("time", (t) => { ... });
bus.emit("select-building", building);
```

Emit `select-building` instead of calling `openBlock` yourself: main owns the routing rule.

## Building record

One shape everywhere (tooltip, card, search pick, bus payloads). Built in `data.js`.

```js
{ id,        // OBJECTID, opaque int; the vector tile feature id
  addr,      // "4817 Lockhaven Ave" or null
  city,      // "Los Angeles" or null (tiles carry no city)
  yb,        // year built or null
  era,       // 0-4 or null
  h,         // height in meters or null
  flags,     // bit OR of LIQ 1 | SLIDE 2 | AP 4 | NOEVAL 8  (era.js ZONES[].bit)
  rt,        // 0, 1 soft-story, 2 non-ductile concrete, 3 both: "a retrofit permit", nothing more
  ry,        // year the (earliest) retrofit permit was issued, or null
  blk,       // block key or null
  u,         // housing units when more than 1, else null
  lon, lat } // a point on the building
```

`u`, `rt` and `ry` are facts of the parcel's primary (largest) footprint: they are set on
that footprint only, and every other footprint of the parcel has `u` null, `rt` 0 and `ry`
null. Year, address and zones apply to every footprint.

`data.js` exports `fromTile(feature, lngLat)`, `fromBlockRow(row, block)` and
`fromSearch(entry)`.

## `data`

```js
data.meta                  // meta.json
data.milestones            // content/milestones.json
data.quakes()              // Promise<{source, minMag, t, lon, lat, mag}> columnar, loaded once (no depth)
data.block(key)            // Promise<{key, street, city, hundred, side, buildings: record[]} | null>
data.searchEntries(text)   // Promise<record[] | null>: every address in the shard `text` falls in;
                           // [] when no shard holds it; null when the text is too short to name
                           // its shard yet (more letters are needed)
```

Search shards: `search/index.json` is `{ shards: [...] }`, each key naming
`search/<key>.json`. Keys are 2 to 4 characters of the normalized street string: a
two-character shard over 400,000 bytes is split by the third character, a three-character
one by the fourth, and an address whose street string is shorter than the split depth stays
in the shard named by its whole string. Lookup takes the longest listed key that is a
prefix of the typed street string (docs/architecture.md).

A block key is `[{dir}-]{street-slug}-{hundred}-{even|odd}-{zip5}`, with the street's
direction as a prefix when the roll has one (`n-spring-st-200-even-90012`), so the N and S
halves of a street are different blocks. The ZIP is always the last part.

`data.js` also exports `TILES` (`{buildingsDir, cellsUrl, zonesUrl, outsideUrl,
shakingUrl}`; `outsideUrl` is `data/outside.json`, `shakingUrl` is
`data/shakemap-northridge.json`), which main passes to `createMapView` as `tiles` so the map
can start on its tiles before any JSON arrives. Either GeoJSON file may be missing; the map
then draws without the county mask or the contours.

## Map API (`map`)

`map` is the object `createMapView` returns, not the raw MapLibre map.

```js
map.gl                              // the maplibregl.Map, for reading (getZoom, project, on("move"))
map.ready                           // Promise, resolved once every layer below exists
map.flyTo({ center, zoom, pitch, bearing }, { duration })
                                    // any subset; jumps under prefers-reduced-motion. Returns a Promise
                                    // that resolves when the camera arrives (at once when nothing moves)
map.reveal(points, { maxZoom })     // frames [lon, lat, height m?][] in the part of the stage the drawer
                                    // and key leave clear, roofs included (a tower moves the camera
                                    // back); leaves the camera alone when the points are all in that
                                    // part already and span a quarter of it; returns flyTo's Promise
map.setQuakeCatalog(fc)             // once: every quake as a Point feature with a numeric top-level id
                                    // and empty properties
map.setQuakes({ n, ids, r, o })     // per frame: the first n entries of ids, r and o are the marks to
                                    // draw now (feature-state `r`, `o`, design.md section 7); every
                                    // other mark is cleared
map.select(building)                // the heavy ink ring on the selected building's roof: a record with
                                    // { id, lon, lat, h }, or null to take it away. block.js calls it
map.highlight(buildings)            // light ink rings on these records' roofs; they keep their era
                                    // color; highlight([]) clears
map.setShaking(on)                  // shows or hides the Northridge shaking contours with a 600 ms fade;
                                    // a no-op when shakemap-northridge.json is missing
map.buildingById(id)                // record from the loaded tiles, or null
map.on(event, fn)                   // pointer and camera events, below; returns an off function
map.render(state)                   // main calls this on every store change; do not call it
```

| `map.on` event | Payload | When |
|---|---|---|
| `hover` | `{type: "building", building}`, `{type: "cell", cell}` or `null` | The thing under the pointer changed. |
| `point` | `{x, y}` in map pixels | The pointer moved (once per animation frame). |
| `pick` | building record or `null` | A click on a building, or on bare ground. A click on a cell flies in to building zoom instead. |
| `camera` | `{center, zoom, pitch, bearing}` | `moveend`. |

main already turns these into the tooltip and the bus events; modules normally listen on
the bus, not here.

Rules:

- Do not add or remove style layers from a module. The layer order is the design
  (design.md section 4) and lives in `map.js` and `zones.js`. The `quakes` circle layer and
  its paint already exist; replay hands it the catalog once with `setQuakeCatalog` and then
  only writes feature-state with `setQuakes`, every animation frame, with no throttle.
- Do not call `gl.setFilter` / `setPaintProperty` on the building layers: set `block` /
  `building` / `playing` in the store, or call `highlight`. Selection and highlight are ink
  rings on roofs (2.5px selected, 1.25px lit), DOM elements that rings.js places over the
  map on every render: a line layer lies on the ground, behind the walls, and under terrain
  MapLibre drapes it beneath every building. Neither changes a building's color and era.js
  has no `MAP.select`. The building filters change only when `block` changes (both layers
  in one frame, so one tile reload).
- Zone switches: `showZones(gl, zones)` (zones.js) sets the visibility of each switched
  zone's fill and outline and the layers that go with it: `liq` also `zone-liq-stipple`;
  `ap` also `zone-ap-casing`, `faults-casing`, `faults` and `faults-inferred`. The hatch has
  no switch. The liquefaction and landslide outlines (`zone-liq-line`, `zone-slide-line`) are
  drawn from the `liq-edge` and `slide-edge` source layers (the `liq` and `slide` rings
  without the state's map-sheet seams, docs/architecture.md; `slide-edge` is in the z13
  tiles only, and its outline starts at z14.6), the fills and the stipple from `liq` and
  `slide`; zones.js keeps that mapping in `LINE_LAYER`. `zone-ap-casing`
  and `faults-casing` are ground-colored lines under the dashed outline and the traces, so
  they read over the dark era cells.
- Shaking contours: `addShakingLayers(gl, { url, beforeLabels, before })` (shaking.js) adds
  the source and `shaking-casing` / `shaking-line` (under `beforeLabels`, with the fault
  traces) and `shaking-label` (under `before`), hidden; `showShaking(gl, on)` fades them.
  Keep the lines below the buildings: a line layer above a fill-extrusion layer is a second
  terrain pass on every frame (3 to 4 fps in Northridge mode when it sat there). The county mask and the contours are GeoJSON files loaded by
  `addGeoJSONSource` (tiles.js); a missing file leaves its layers empty. Only
  `map.setShaking` calls it, and only the replay calls `map.setShaking`.
- Hover does no per-frame work beyond one hit test per animation frame. Picking takes the
  nearest building in a 6px box around a mouse pointer, 14px for touch and pen.
- Two replay designs were measured and rejected: `setData` on the `quakes` source every
  frame (about 2 fps under terrain, since each call re-tiles the source and flushes the
  terrain cache), and a per-frame time filter or data-driven paint expression over the
  whole catalog (about 575 ms a frame).

Layer ids, bottom to top, for reference: `background`, `park`, `hillshade`, `cells`,
`zone-ap-fill`, `zone-liq-fill`, `zone-liq-stipple`, `zone-slide-fill`, `zone-ne-hatch`,
`zone-liq-line`, `zone-slide-line`, `zone-ap-casing`, `zone-ap-line`, `outside-fill`,
`outside-line`, `water`, `waterway`, roads, `faults-casing`, `faults`, `faults-inferred`,
`shaking-casing`, `shaking-line`, street-name labels, `buildings`, `buildings-block`,
`shaking-label`, `quakes-glow`, `quakes`, place labels. Sources:
`buildings` (regional://, layer `buildings`), `cells`, `zones` (layers `liq`, `liq-edge`,
`slide`, `slide-edge`, `ap`, `noeval`, `faults`), `outside` (GeoJSON),
`shaking` (GeoJSON), `quakes` (GeoJSON). Every building is drawn by exactly one of the two
building layers (on the open block, or the rest); the rings are not a layer.

The basemap, hillshade, sky and light are `style/basemap.json`. Terrain is switched on in
`map.js` outside the one-column layout (`phone` from screen.js) and stays on; there is no slow-frame fallback. Both
DEM sources stop at z12 (design.md section 3).

## Module interfaces

### `js/replay.js` (replay agent)

```js
export function initReplay({ map, root, data, state, bus })
```

- `root` is `#band`, empty. Build the transport and the track inside it. On desktop the
  transport column is `var(--rail-w)` wide so it sits under the rail.
- Read `state.get().t` once for the resting playhead (URL restore); `null` is Jan 1981.
- Load the catalog once: `map.setQuakeCatalog(fc)` from `data.quakes()`. While playing:
  `state.set({ playing: true })`, then `bus.emit("time", t)`, `map.setQuakes({ n, ids, r, o })`
  and `state.set({ t })` per drawn frame (the store's subscribers only compare keys, and the
  hash writes stay throttled). On pause, seek end or the end of the catalog:
  `state.set({ playing: false, t })`.
- While paused, follow `state.t` when something else changes it (back and forward re-apply
  the URL): move the playhead and redraw the marks for that moment.
- Play resumes the current mode; at the end of the catalog the next Play restarts it.
- Northridge: stop a running clock where it is (so the entry being left holds that moment),
  emit `deselect` (close the open panel), then write the mode and its playhead (the
  mainshock) in one `state.set`: the store never names Northridge with a playhead outside
  its window, because the replay's own subscriber ends the mode when it does. Then `await map.flyTo({ center: [-118.537, 34.213], zoom: 10.5 })` (zoom 9.7 when
  `phone.matches`, screen.js), hold 600 ms on the mainshock, call
  `map.setShaking(true)`, then play, with the track zoomed to January 17–31, 1994. Marks
  that finish their life stay at a low floor (design.md section 7) until the mode is left,
  and the last frame stays when the window ends. At the end the marks still alive live out
  their lives with the playhead at rest (`catalog.marks(..., { aged })`), so the last frame
  is every mark at its residue and the mainshock is the brightest; a page that opens at the
  end draws it settled. The chip is a toggle; pressing it again,
  or any return to the whole catalog, leaves the mode: clear every mark and call
  `map.setShaking(false)`.
- The band shows a visible title, `Earthquakes`.
- Under `prefers-reduced-motion: reduce`: nothing plays until the reader presses Play or
  the chip; the camera jumps instead of flying (`map.flyTo`); marks do not grow; there is
  no hold on the mainshock and no settling at the end (drawn settled at once); the track's
  window changes at once; the shaking contours appear without a fade.
- Announce play state in a visually hidden `role="status"` element; update the range's
  `aria-valuetext` only while paused.
- Styles: `css/replay.css`. The band's box (grid cell, height, `--band` background, phone
  order) is in `app.css`; everything inside is yours.

### `js/block.js` and `js/card.js` (block agent)

```js
export function initBlock({ drawer, map, data, state, bus })   // once, from main
export async function openBlock(key, { focus, frame = true } = {}) // focus: a building id on the block;
                                                                // frame: false leaves the camera alone;
                                                                // resolves false when the key names no block
export function openBuilding(building, { frame = true } = {})   // a building record
export function close()
```

- block.js owns the store keys `block` and `building`. `openBlock` sets
  `{ block: key, building: focus ?? null }` once the block has loaded (and leaves the store
  alone and resolves `false` when the key is unknown, so main can fall back to
  `openBuilding`); `openBuilding` sets `{ block: null, building: building.id }`;
  `close` sets both to `null`. Picking a bar inside the panel sets `building`.
- The drawer is a shell service, so the panel and the card share one frame:

  ```js
  drawer.open(view, node, { label })   // view: "block" or "card"; replaces the content
  drawer.close()
  drawer.el                             // #drawer
  drawer.isOpen
  drawer.covers                         // px of the stage the open drawer hides, measured live
                                        // (0 on the phone); read it after the content is in
  ```

  The drawer publishes the same number as `--drawer-covers` (px) on the stage; app.css uses it
  to keep MapLibre's bottom-right controls (the credits) above the drawer.

  The drawer is as tall as its content, up to 62% of the stage (there is no `--panel-h` or
  `--card-h`), and scrolls inside past that. `drawer.open` handles the slide, `inert`, the
  phone scroll-into-view and the region label. The close button is part of your content; it calls `close()`. `drawer.open` does
  not move keyboard focus; if the panel should take it, do that in `openBlock`.
- Camera: `map.reveal(block.buildings.map((b) => [b.lon, b.lat, b.h ?? 0]))` on open; it frames
  the block, roofs included, unless the block is already in view and large enough. A URL that
  names a camera opens with `frame: false`, so a shared link lands on the view it names.
- Lighting a bar's building on the map: `map.highlight([record])`, and `map.highlight([])` on
  leave. `bus.on("hover-building", ...)` gives the reverse direction.
- `drawer.open` sets `body[data-drawer]` to the view (`block` or `card`) while the drawer is
  open; app.css uses it for the phone layout (the map at 44svh).
- The panel title is `W 7th St, 1201–1281, Los Angeles 90731`: street, the lowest and
  highest house number joined by an en dash, the roll's mailing city, ZIP. The strips are
  titled `By address` and `By year built`; on the phone the receipts come before them.
- `card.js` exports the pure renderer for one building (`renderCard(building) -> Node`),
  used by `openBuilding`.
- Styles: `css/block.css` (everything inside `#drawer`). The drawer's position, size,
  border, shadow and motion are in `app.css`.

### `js/search.js` (search agent)

```js
export function initSearch({ input, list, onPick, data })   // -> { show(text | null) }
```

- `input` is `#q` (already a labelled combobox pointing at `#q-list`); `list` is `#q-list`
  (`role="listbox"`, `hidden`).
- `data.searchEntries(text)` returns the building records of the one shard the text falls
  in (the longest listed key that prefixes the street string), `[]` when none does, or
  `null` when more letters are needed to name the shard; filter and rank them yourself.
- Call `onPick(record)` with the chosen record. main emits `select-building` with it, which
  opens the block or the card and moves the camera.
- `show(text)` puts the selected building's address in the field in the block title's
  format, `1245 W 7th St, Los Angeles 90731` (selections made elsewhere, such as a map
  pick); `show(null)` empties it.
- Matching: a typed house number finds that number on the street with or without a
  direction (`200 main st` lists `200 N Main St, Los Angeles` and `200 Main St, El Segundo`);
  only when the number is nowhere on the street are the street's other numbers listed.
- Ranking: with a house number typed, that number first, then the nearest numbers on the
  street; each number in the larger place first (footprints in `meta.byCity`, so the City
  of Los Angeles before Pomona; a mailing name that is no incorporated place counts as
  small). With no number, the larger place first, then the lowest number. Eight rows.
- A query with no match lists one row, `No address found`.
- Styles: `css/block.css` owns the dropdown rows; `app.css` styles the field itself and
  positions `#q-list` under it at `--z-dropdown`.

### `js/rail.js` (rail agent)

```js
export function renderRail(root, meta, milestones)
```

- `root` is `#rail-body`. The title and the search field are above it and are not yours.
- Render, as direct children of `root`, in this order: `<p class="headline">` (three
  sentences, design.md section 11: the pre-1972 share of footprints with a year, the share
  of those in a liquefaction zone, the share of those built since), then one `<section>`
  each for By era, Milestones, By place, then the Method link and build date. The By
  place toggle sits in that section's heading line. On the phone `root` is `display: contents`: each direct
  child becomes an item of the page column, `app.css` gives it the 16px gutter and moves
  `.headline` above the search field. Do not wrap the children in an extra container.
- `app.css` styles `.headline` and section `h2` (the type roles of design.md section 9);
  the charts, the table and the milestones are yours, in `css/rail.css`.
- By era is one list (`ol.era-cols`, `display: contents` in the grid) whose items are the
  columns, each carrying its sentence for a screen reader. It is one tab stop: the arrows,
  Home and End move along the columns, focus shows the column's tooltip, Escape puts it
  away. The axis and the zone rows are `aria-hidden` (they repeat the sentences).
- A milestone's source is `<a class="src">` with `source.name` as its text, appended to the
  sentence's `<p>` (not a line of its own); its `aria-label` is `Source: {name}`.
- `site/method.html`, `js/method.js` and `css/method.css` belong to the Method page;
  `method.js` fills `[data-meta]` spans from meta.json and, when the tab came from the map,
  turns links back to the map into a history step so the reader's block is still open.

## DOM mount points (`index.html`)

| Selector | Owner | Notes |
|---|---|---|
| `#rail` | shell | The rail head: title and search. First in the DOM. `display: contents` on the phone. |
| `.title` | shell | `SHAKY / GROUND`. |
| `#search` > `#q`, `#q-list` | shell markup, search agent behavior | |
| `#stage` | shell | The map column. `display: contents` on the phone. |
| `#map` | shell | MapLibre container. |
| `#map-ramp` | shell (key.js) | Compact era ramp on the map, phone only. |
| `#map-tip` | shell (tip.js) | Map tooltip. |
| `#key` | shell (key.js) | Before the map frame in `#stage`, so Tab reaches it before the map. Two groups: `Year built` (era ramp, No year) and `Hazard zones` (switches, Not evaluated, and the `What these mean` disclosure with each zone's definition). Top left of the stage on desktop; on the phone the `Hazard zones` group only, directly above the map. |
| `#drawer` | shell frame, block agent content | Only through `drawer.open` / `drawer.close`. |
| `#rail-body` | rail agent | Empty at load. A sibling of `#rail` after `#stage` (a `section` labelled "Los Angeles County"), so Tab reaches the key and the map before the rail's charts. On desktop it sits under the rail head in the left column and scrolls; `display: contents` on the phone. |
| `#band` | replay agent | Empty at load. |

## CSS ownership

| File | Owner | Holds |
|---|---|---|
| `css/app.css` | shell | Tokens (`:root`), base type roles, page grid and phone order, title, search field, key, tooltip, drawer frame, MapLibre control overrides, focus ring, reduced motion. |
| `css/replay.css` | replay agent | Everything inside `#band`. |
| `css/block.css` | block agent + search agent | Everything inside `#drawer`; the rows of `#q-list`. |
| `css/rail.css` | rail agent | Everything inside `#rail-body`. |

Use the tokens; do not redeclare colors. Shared classes from `app.css` any module may use:

| Class | What |
|---|---|
| `.display` | Condensed heavy numerals (readout, milestone year): 28/1, width 62%, weight 700. |
| `.small` | 12/1.35. |
| `.axis` | 11/1.2, width 80%, weight 500, tabular. |
| `.src` | A source label after a claim: 12px `--ink-2`, no wrap inside a name. On the link, or on a span holding several links (design.md section 11). |
| `.swatch` | A 10px square; set `background`. `.swatch[data-hatch]` draws the hatch. |
| `.tip` | The tooltip box (see `tip.js`). |
| `.sr-only` | Visually hidden. |

`app.css` also gives every `button` a base: transparent, 1px `currentColor` outline, the
shared radius, so it reads on the rail and on the dark band alike. Override it in your own
stylesheet.

## Shared helpers

```js
import { h, s } from "./dom.js";            // h("p", { class: "x" }, "text"), s("rect", {...})
import { count, compactCount, percent, footprints, feet, builtWords, builtLine, eraWords,
         zoneWords, zoneTerms, retrofitWords, retrofitTerm, METHOD } from "./format.js";
import { ERAS, ZONES, eraOf, eraColor, zonesOf, UNKNOWN, UNKNOWN_LABEL } from "./era.js";
import { PHONE_QUERY, phone } from "./screen.js"; // phone.matches: the one-column layout
import { createTip } from "./tip.js";       // const tip = createTip(el); tip.show(node); tip.move({x, y}); tip.hide()
```

`format.js` is where the framing rule is enforced in words: `zoneWords(flags)` returns
`["Liquefaction zone", ...]`, `["Not evaluated"]` when the area has no map, and
`["Not in a mapped zone"]` only when the area was evaluated and no flag is set.
`zoneTerms(flags)` returns the same words as `[{ text, href }]`, each linked to the Method
section that defines it (`method.html#zones`, `#not-evaluated`). `retrofitWords(rt, ry)`
returns `"Soft-story retrofit permit issued 2018"`, `"Non-ductile concrete retrofit permit
issued 2019"` or `"Soft-story and non-ductile concrete retrofit permits, first issued
2017"` (ending at "issued" when there is no year), and `retrofitTerm(rt, ry)` the same as
`{ text, href: "method.html#retrofits" }`. `METHOD` holds those three links
(`zones`, `noeval`, `retrofits`). Use them rather than writing the words or links again.

Each `ZONES` entry (era.js) carries `means`, the one-sentence definition the key shows under
that zone when `What these mean` is open: what the state's zone says could happen, never a
finding about a building. `screen.js`'s `PHONE_QUERY` is the same string as the stylesheets'
one-column media query, `(max-width: 820px), (max-height: 520px)`; map.js and drawer.js read
`phone` from it rather than testing a width of their own.

## URL hash

`#map=zoom/lat/lon/bearing/pitch&zones=liq,sl,ap&block=<key>&b=<id>&t=<epoch seconds>&replay=northridge`

Every part is optional; a missing part means the first-load default. Written when the
store changes: `history.pushState` for a change the reader would undo with Back (the open
block or card, a zone switch, entering or leaving Northridge), `history.replaceState` for
the rest (camera, time, a pick inside the open block), which move too often to each be a
step. Before a push, the entry being left is rewritten with the state just before the
change, so Back returns to the camera and the moment the reader left (the replay keeps `t`
current while it plays). A fresh page therefore never leaves on the first Back after a
zone switch or a block.
Read at load, and again on `popstate` and `hashchange`: the camera goes to the map,
`zones` to the key, `block` / `b` to `openBlock` / `openBuilding`, `t` to the replay
(which follows it while paused), `replay=northridge` to the replay's Northridge mode (a page
opened from such a link rests paused in that mode, contours shown once the playhead is at
or past the mainshock). A block key that names no block is dropped from the hash. A hash
with no `map=` reached by Back or Forward returns the camera to the first-load view. A hash
that names an element (the skip link's `#map`) is a jump within the page and is not read. A hash
that names a camera lands on it: main opens the named block or card with
`{ frame: false }`, so the panel does not re-frame the camera the link chose.

`syncHash(store, defaults, { onWrite })` (state.js) does the writing and returns
`{ quietly(fn) }`. `onWrite(hash)` is called after each write with the hash now in the
address bar, so main can tell its own writes from the reader's edits when `hashchange`
fires.

## Without WebGL

`main.js` catches a map that cannot start, writes one sentence in `#map`, sets
`body[data-nomap]` and renders only the rail. On the phone the map frame is then as tall
as that sentence.

When the first data (meta, the search index, the milestones) fails to load, `main.js` sets
`body[data-nodata]` and writes one sentence and a Reload button in `#rail-body`. `initReplay`, `initSearch` and `initBlock`
are not called, and `app.css` hides the search field, the key and the band.
