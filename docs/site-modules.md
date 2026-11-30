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
js/zones.js         zone layers, hatch image, fault lines
js/tiles.js         pmtiles:// and regional:// protocols
js/key.js           legend: era ramp, zone switches
js/tip.js           hover tooltip (map; reusable by charts)
js/drawer.js        the drawer's open/close mechanics
js/format.js        every number and every zone/era word on the page
js/dom.js           h() and s() element builders
js/era.js           eras, zones, colors (the only place colors live in JS)

js/replay.js        replay agent     -> #band
js/block.js         block agent      -> #drawer (through drawer.js)
js/card.js          block agent
js/search.js        search agent     -> #q, #q-list
js/rail.js          rail agent       -> #rail-body
```

`replay.js`, `block.js`, `card.js`, `search.js` and `rail.js` ship as small working stubs.
Replace the file, keep the exports.

## Facts and moments

Two channels, on purpose.

**The store (`state`) holds facts**: what is true now, what the URL should restore. Views
read it and subscribe; they redraw from it and nothing else.

| Key | Type | Written by | Meaning |
|---|---|---|---|
| `camera` | `{center:[lon,lat], zoom, pitch, bearing}` | main (on `moveend`) | Mirror of the map camera, for the URL. Read-only for modules: to move the map call `map.flyTo`. |
| `zones` | `{liq, sl, ap}` booleans | key.js | Which zone switches are on. |
| `block` | block key or `null` | block.js | The open block. The map draws every other building in `context` gray. |
| `building` | building id or `null` | block.js | The selected building. The map draws it white (`select`, feature-state `sel`), not `--signal`. |
| `t` | epoch seconds or `null` | replay.js | Where the playhead rests. `null` is the start (Jan 1981). Write on pause, seek end and stop, not per frame. |
| `playing` | boolean | replay.js | True while the replay runs. The map drops building opacity to 0.5. |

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
data.searchEntries(text)   // Promise<record[]> every address in the shard `text` falls in ([] when none)
```

A block key is `[{dir}-]{street-slug}-{hundred}-{even|odd}-{zip5}`, with the street's
direction as a prefix when the roll has one (`n-spring-st-200-even-90012`), so the N and S
halves of a street are different blocks. The ZIP is always the last part.

`data.js` also exports `TILES` (`{buildingsDir, cellsUrl, zonesUrl}`), which main hands to
the map so it can start on its tiles before any JSON arrives.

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
map.highlight(ids)                  // lights these building ids white (feature-state `lit`); highlight([]) clears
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
  `building` / `playing` in the store, or call `highlight`. Selection (`sel`) and
  highlight (`lit`) are feature-state; the building filters change only when `block`
  changes (both layers in one frame, so one tile reload).
- Hover does no per-frame work beyond one hit test per animation frame. Picking takes the
  nearest building in a 6px box around a mouse pointer, 14px for touch and pen.
- Two replay designs were measured and rejected: `setData` on the `quakes` source every
  frame (about 2 fps under terrain, since each call re-tiles the source and flushes the
  terrain cache), and a per-frame time filter or data-driven paint expression over the
  whole catalog (about 575 ms a frame).

Layer ids, bottom to top, for reference: `background`, `park`, `hillshade`, `cells`,
`zone-ap-fill`, `zone-liq-fill`, `zone-slide-fill`, `zone-ne-hatch`, `water`, `waterway`,
`zone-liq-line`, `zone-slide-line`, `zone-ap-line`, roads, `faults`, `faults-inferred`,
street-name labels, `buildings`, `buildings-block`, `quakes`, place labels. Sources:
`buildings` (regional://, layer `buildings`), `cells`, `zones`, `quakes` (GeoJSON).
Every building is drawn by exactly one of the two building layers (on the open block, or
the rest); there is no `building-selected` layer.

The basemap, hillshade, sky and light are `style/basemap.json`. Terrain is switched on in
`map.js` on screens wider than 820px and stays on; there is no slow-frame fallback. Both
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
  `state.set({ playing: true })`, `bus.emit("time", t)` and `map.setQuakes({ n, ids, r, o })`
  per drawn frame. On pause, seek end or the end of the catalog:
  `state.set({ playing: false, t })`.
- While paused, follow `state.t` when something else changes it (back and forward re-apply
  the URL): move the playhead and redraw the marks for that moment.
- Play resumes the current mode; at the end of the catalog the next Play restarts it.
- Northridge: emit `deselect` (close the open panel), `await map.flyTo({ center:
  [-118.537, 34.213], zoom: 10.5 })`, hold 600 ms on the mainshock, then play, with the
  track zoomed to January 17–31, 1994. The chip is a toggle; pressing it again leaves the
  mode.
- Announce play state in a visually hidden `role="status"` element; update the range's
  `aria-valuetext` only while paused.
- Styles: `css/replay.css`. The band's box (grid cell, height, `--band` background, phone
  order) is in `app.css`; everything inside is yours.

### `js/block.js` and `js/card.js` (block agent)

```js
export function initBlock({ drawer, map, data, state, bus })   // once, from main
export async function openBlock(key, { focus } = {})           // focus: a building id on the block;
                                                                // resolves false when the key names no block
export function openBuilding(building)                          // a building record
export function close()
```

- block.js owns the store keys `block` and `building`. `openBlock` sets
  `{ block: key, building: focus ?? null }` once the block has loaded (and leaves the store
  alone and resolves `false` when the key is unknown, so main can fall back to
  `openBuilding`); `openBuilding` sets `{ block: null, building: building.id }`;
  `close` sets both to `null`. Picking a bar inside the panel sets `building`.
- The drawer is a shell service, so the panel and the card share one frame:

  ```js
  drawer.open(view, node, { label })   // view: "block" (320px) or "card" (168px); replaces the content
  drawer.close()
  drawer.el                             // #drawer
  drawer.isOpen
  drawer.covers                         // px of the stage the open drawer hides (0 on the phone)
  ```

  `drawer.open` handles the slide, `inert`, the phone scroll-into-view and the region
  label. The close button is part of your content; it calls `close()`. `drawer.open` does
  not move keyboard focus; if the panel should take it, do that in `openBlock`.
- Camera: `map.reveal(block.buildings.map((b) => [b.lon, b.lat, b.h ?? 0]))` on open; it frames
  the block, roofs included, unless the block is already in view and large enough.
- Lighting a bar's building on the map: `map.highlight([id])`, and `map.highlight([])` on
  leave. `bus.on("hover-building", ...)` gives the reverse direction.
- `drawer.open` sets `body[data-drawer]` to the view (`block` or `card`) while the drawer is
  open; app.css uses it for the phone layout (the map at 44svh).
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
  in; filter and rank them yourself.
- Call `onPick(record)` with the chosen record. main emits `select-building` with it, which
  opens the block or the card and moves the camera.
- `show(text)` puts the selected building's "address, City" in the field (selections made
  elsewhere, such as a map pick); `show(null)` empties it.
- A query with no match lists one row, `No address found`.
- Styles: `css/block.css` owns the dropdown rows; `app.css` styles the field itself and
  positions `#q-list` under it at `--z-dropdown`.

### `js/rail.js` (rail agent)

```js
export function renderRail(root, meta, milestones)
```

- `root` is `#rail-body`. The title and the search field are above it and are not yours.
- Render, as direct children of `root`, in this order: `<p class="headline">` (two
  sentences: the pre-1972 share, then the all-footprints baseline), then one `<section>`
  each for By era, Code milestones, By place, then the Method link and build date. The By
  place toggle sits in that section's heading line. On the phone `root` is `display: contents`: each direct
  child becomes an item of the page column, `app.css` gives it the 16px gutter and moves
  `.headline` above the search field. Do not wrap the children in an extra container.
- `app.css` styles `.headline` and section `h2` (the type roles of design.md section 9);
  the charts, the table and the milestones are yours, in `css/rail.css`.
- `site/method.html` is yours too.

## DOM mount points (`index.html`)

| Selector | Owner | Notes |
|---|---|---|
| `#rail` | shell | The rail column. `display: contents` on the phone. |
| `.title` | shell | `SHAKY / GROUND`. |
| `#search` > `#q`, `#q-list` | shell markup, search agent behavior | |
| `#rail-body` | rail agent | Empty at load. |
| `#stage` | shell | The map column. `display: contents` on the phone. |
| `#map` | shell | MapLibre container. |
| `#map-ramp` | shell (key.js) | Compact era ramp on the map, phone only. |
| `#map-tip` | shell (tip.js) | Map tooltip. |
| `#key` | shell (key.js) | Era key and zone switches. |
| `#drawer` | shell frame, block agent content | Only through `drawer.open` / `drawer.close`. |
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
         zoneWords, zoneTerms, retrofitWords, retrofitTerm } from "./format.js";
import { ERAS, ZONES, eraOf, eraColor, zonesOf, UNKNOWN, UNKNOWN_LABEL } from "./era.js";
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
`{ text, href: "method.html#retrofits" }`. Use them rather than writing the words again.

## URL hash

`#map=zoom/lat/lon/bearing/pitch&zones=liq,sl,ap&block=<key>&b=<id>&t=<epoch seconds>`

Every part is optional; a missing part means the first-load default. Written when the
store changes: `history.pushState` when the open block or card changes (so Back closes
or returns to it), `history.replaceState` for everything else (camera, zones, time).
Read at load, and again on `popstate` and `hashchange`: the camera goes to the map,
`zones` to the key, `block` / `b` to `openBlock` / `openBuilding`, `t` to the replay
(which follows it while paused). A block key that names no block is dropped from the
hash.

## Without WebGL

`main.js` catches a map that cannot start, writes one sentence in `#map`, sets
`body[data-nomap]` and renders only the rail.

When the first data (meta, the search index, the milestones) fails to load, `main.js` sets
`body[data-nodata]` and writes one sentence and a Reload button in `#rail-body`. `initReplay`, `initSearch` and `initBlock`
are not called, and `app.css` hides the search field, the key and the band.
