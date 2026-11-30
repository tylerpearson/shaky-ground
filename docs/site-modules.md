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
| `block` | block key or `null` | block.js | The open block. The map dims everything else. |
| `building` | building id or `null` | block.js | The selected building. The map paints it `--signal`. |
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
  blk,       // block key or null
  u,         // housing units when more than 1, else null
  lon, lat } // a point on the building
```

`data.js` exports `fromTile(feature, lngLat)`, `fromBlockRow(row, block)` and
`fromSearch(entry)`.

## `data`

```js
data.meta                  // meta.json
data.milestones            // content/milestones.json
data.quakes()              // Promise<{source, minMag, t, lon, lat, depth, mag}> columnar, loaded once
data.block(key)            // Promise<{key, street, city, hundred, side, buildings: record[]} | null>
data.searchEntries(text)   // Promise<record[]> every address in the shard `text` falls in ([] when none)
```

`data.js` also exports `TILES` (`{buildingsDir, cellsUrl, zonesUrl}`), which main hands to
the map so it can start on its tiles before any JSON arrives.

## Map API (`map`)

`map` is the object `createMapView` returns, not the raw MapLibre map.

```js
map.gl                              // the maplibregl.Map, for reading (getZoom, project, on("move"))
map.ready                           // Promise, resolved once every layer below exists
map.flyTo({ center, zoom, pitch, bearing }, { duration })
                                    // any subset; jumps under prefers-reduced-motion
map.reveal(points, { maxZoom })     // frames [lon,lat][] in the part of the stage the drawer and key
                                    // leave clear; does nothing when they are all already in view
map.setQuakes(featureCollection)    // replaces the data of the `quakes` source (Point features with
                                    // numeric props `r` and `o`, design.md section 7)
map.highlight(ids)                  // lights these building ids in --signal; highlight([]) clears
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
  its paint already exist; replay only feeds it data with `setQuakes`, at most 30 times a
  second.
- Do not call `gl.setFilter` / `setPaintProperty` on the building layers: set `block` /
  `building` / `playing` in the store, or call `highlight`.
- Hover does no per-frame work beyond one hit test per animation frame; highlights are
  feature-state (`lit`).

Layer ids, bottom to top, for reference: basemap ground, `cells`, `zone-ap-fill`,
`zone-liq-fill`, `zone-slide-fill`, `zone-ne-hatch`, `zone-liq-line`, `zone-slide-line`,
`zone-ap-line`, roads, `faults`, `faults-inferred`, `buildings`, `buildings-block`,
`building-selected`, `quakes`, labels. Sources: `buildings` (regional://, layer
`buildings`), `cells`, `zones`, `quakes` (GeoJSON). Every building is drawn by exactly one
of the three building layers (selected, on the open block, the rest).

The basemap, hillshade, sky and light are `style/basemap.json`. Terrain is switched on in
`map.js` on screens wider than 820px and taken off for good if camera moves among the
buildings run slower than 24 ms a frame. Two things differ from design.md section 3: the
terrain DEM source stops at z14, not 15 (MapLibre cannot drape vector tiles whose source
maxzoom is below the DEM's), and major road widths interpolate exponentially between the
design's two endpoints so the freeway mesh stays thin at county zoom.

## Module interfaces

### `js/replay.js` (replay agent)

```js
export function initReplay({ map, root, data, state, bus })
```

- `root` is `#band`, empty. Build the transport and the track inside it. On desktop the
  transport column is `var(--rail-w)` wide so it sits under the rail.
- Read `state.get().t` once for the resting playhead (URL restore); `null` is Jan 1981.
- While playing: `state.set({ playing: true })`, `bus.emit("time", t)` per drawn frame,
  `map.setQuakes(...)`. On pause, seek end or the end of the catalog:
  `state.set({ playing: false, t })`.
- Northridge: `map.flyTo({ center: [-118.537, 34.213], zoom: 10.5 })`.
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
  drawer.open(view, node, { label })   // view: "block" (304px) or "card" (168px); replaces the content
  drawer.close()
  drawer.el                             // #drawer
  drawer.isOpen
  drawer.covers                         // px of the stage the open drawer hides (0 on the phone)
  ```

  `drawer.open` handles the slide, `inert`, the phone scroll-into-view and the region
  label. The close button is part of your content; it calls `close()`. `drawer.open` does
  not move keyboard focus; if the panel should take it, do that in `openBlock`.
- Camera: `map.reveal(block.buildings.map((b) => [b.lon, b.lat]))` on open.
- Lighting a bar's building on the map: `map.highlight([id])`, and `map.highlight([])` on
  leave. `bus.on("hover-building", ...)` gives the reverse direction.
- `card.js` exports the pure renderer for one building (`renderCard(building) -> Node`),
  used by `openBuilding`.
- Styles: `css/block.css` (everything inside `#drawer`). The drawer's position, size,
  border, shadow and motion are in `app.css`.

### `js/search.js` (search agent)

```js
export function initSearch({ input, list, onPick, data })
```

- `input` is `#q` (already a labelled combobox pointing at `#q-list`); `list` is `#q-list`
  (`role="listbox"`, `hidden`).
- `data.searchEntries(text)` returns the building records of the one shard the text falls
  in; filter and rank them yourself.
- Call `onPick(record)` with the chosen record. main emits `select-building` with it, which
  opens the block or the card and moves the camera.
- Styles: `css/rail.css` owns the dropdown rows; `app.css` styles the field itself and
  positions `#q-list` under it at `--z-dropdown`.

### `js/rail.js` (rail agent)

```js
export function renderRail(root, meta, milestones)
```

- `root` is `#rail-body`. The title and the search field are above it and are not yours.
- Render, as direct children of `root`, in this order: `<p class="headline">` (the one
  sentence), then one `<section>` each for By era, By city, Code milestones, then the
  Method link and build date. On the phone `root` is `display: contents`: each direct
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
| `css/block.css` | block agent | Everything inside `#drawer`. |
| `css/rail.css` | rail agent + search agent | Everything inside `#rail-body`; the rows of `#q-list`. |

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
import { count, compactCount, percent, feet, builtWords, builtLine, eraWords,
         zoneWords, retrofitWords } from "./format.js";
import { ERAS, ZONES, eraOf, eraColor, zonesOf, UNKNOWN, UNKNOWN_LABEL } from "./era.js";
import { createTip } from "./tip.js";       // const tip = createTip(el); tip.show(node); tip.move({x, y}); tip.hide()
```

`format.js` is where the framing rule is enforced in words: `zoneWords(flags)` returns
`["Liquefaction zone", ...]`, `["Not evaluated"]` when the area has no map, and
`["Not in a mapped zone"]` only when the area was evaluated and no flag is set.
`retrofitWords(rt)` returns `"Retrofit permit (soft-story)"` and its siblings. Use them
rather than writing the words again.

## URL hash

`#map=zoom/lat/lon/bearing/pitch&zones=liq,sl,ap&block=<key>&b=<id>&t=<epoch seconds>`

Every part is optional; a missing part means the first-load default. Written with
`history.replaceState` when the store changes. Read once at load: the camera goes to the
map, `zones` to the key, `block` / `b` to `openBlock` / `openBuilding`, `t` to the replay.

## Without WebGL

`main.js` catches a map that cannot start, writes one sentence in `#map`, sets
`body[data-nomap]` and renders only the rail. `initReplay`, `initSearch` and `initBlock`
are not called, and `app.css` hides the search field, the key and the band.
