// The map view: a light basemap (style/basemap.json), a mosaic of 250 m cells below
// BUILDING_ZOOM, every building extruded to its height from it, both colored by
// construction era, standing on the hazard zones (zones.js), with the Northridge shaking
// contours (shaking.js) and the replay's quake marks on top, and ink rings on the roofs of
// the selected and lit buildings (rings.js). Layer order and paint are docs/design.md
// sections 3, 4 and 7.
//
// createMapView returns the only handle the rest of the app holds (docs/site-modules.md).
// What is drawn follows the store through render(state); what the pointer does leaves as
// events: "hover" (target or null), "point" ({x, y}), "pick" (building or null), "camera".
// The units below: camera (flyTo, reveal), layers (cells, buildings), picking, quake marks,
// and fitting the map to the screen.
import { MAP, eraColorExpression, cellEraColorExpression } from "./era.js";
import { createBus } from "./bus.js";
import { fromTile } from "./data.js";
import { changed } from "./state.js";
import { pmtilesSource, regionalSource, warmRegion } from "./tiles.js";
import { addZoneLayers, showZones } from "./zones.js";
import { addShakingLayers, showShaking } from "./shaking.js";
import { createRoofRings } from "./rings.js";
import { phone } from "./screen.js"; // the one-column layout: app.css stacks the page there

const BASEMAP = "style/basemap.json";
const BUILDINGS = "buildings"; // source id, and its source layer
const BLOCK = "buildings-block";
const BUILDING_LAYERS = [BUILDINGS, BLOCK];
const CELLS = "cells";
// Both sources: the cells are built from the same footprints and years, and carry the
// credit at the zooms where no building is drawn (MapLibre lists identical strings once).
const BUILDINGS_CREDIT = "Buildings: LA County Building Outlines (2020), LA County Assessor";
const QUAKES = "quakes";
const QUAKE_GLOW = "quakes-glow";
export const BUILDING_ZOOM = 14; // buildings rise from here; cells fade out across it
const WARM_FROM = BUILDING_ZOOM - 2;
// Basemap anchors (style/basemap.json): ground layers, then water, roads, labels.
const FIRST_WATER = "water";
const FIRST_LABEL = "water_name_point_label"; // the lines on the ground end here
const FIRST_PLACE_LABEL = "label_neighbourhood"; // street and water names stay under the roofs
const NO_HEIGHT = 0; // a footprint with no recorded height lies flat
const OPACITY = { rest: 1, replay: 0.5 };
const FADE_MS = 480;
const TERRAIN = { source: "terrain", exaggeration: 1.3 };
const GROUND_SLACK_M = 0.5; // the camera's center is on the ground when within this of it

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// tiles: { buildingsDir, cellsUrl, zonesUrl, outsideUrl?, shakingUrl? }. camera: where to start, or null for the
// first-load view. covered(): the pixels of the map that overlays hide, { top, right,
// bottom, left }, so reveal() can frame things in what is left.
export function createMapView(container, { tiles, camera, covered = () => ({}) }) {
  const gl = new maplibregl.Map({
    container, style: BASEMAP, ...(camera ?? firstCamera()),
    minZoom: 8, maxZoom: 18, maxPitch: 70, pixelRatio: Math.min(devicePixelRatio, 2),
    attributionControl: { compact: true }, cooperativeGestures: phone.matches,
  });
  const events = createBus();
  const cam = createCamera(gl, covered);
  const buildings = createBuildingStyle(gl);
  const quakes = createQuakeMarks(gl);
  const rings = createRoofRings(gl, { depth: () => viewDepth(gl), drawn: (h) => drawnHeight(h, gl.getZoom()) });
  let drawn = null; // last state rendered

  const ready = new Promise((resolve) => gl.once("load", () => {
    keepCenterOnGround(gl);
    addLayers(gl, tiles, quakes);
    fitToScreen(gl);
    phone.addEventListener("change", () => fitToScreen(gl));
    foldAttributionLater(gl);
    watchPointer(gl, events, cam.flyTo);
    if (drawn) paint(drawn, null);
    resolve();
  }));
  gl.on("moveend", () => events.emit("camera", cameraOf(gl)));

  function paint(state, prev) {
    if (changed(state, prev, "zones")) showZones(gl, state.zones);
    if (changed(state, prev, "block")) buildings.openBlock(state.block);
    if (changed(state, prev, "playing")) buildings.dim(state.playing);
  }

  return {
    gl,
    ready,
    on: events.on,
    flyTo: cam.flyTo,
    reveal: cam.reveal,
    setQuakeCatalog: quakes.setCatalog,
    setQuakes: quakes.set,
    // The ring on the selected building's roof, { id, lon, lat, h }; null takes it away.
    select: rings.select,
    // Light rings on these buildings' roofs (same records); highlight([]) clears.
    highlight: rings.light,
    // The Northridge shaking contours, faded in or out; nothing when their file is missing.
    setShaking: (on) => showShaking(gl, on),

    // Draws the map for a store state: zone switches, open block, replay.
    render(state) {
      const prev = drawn;
      drawn = state;
      if (gl.getLayer(BUILDINGS)) paint(state, prev);
    },

    // The record of a building in the tiles loaded now, or null.
    buildingById(id) {
      if (!gl.getSource(BUILDINGS)) return null;
      const feature = gl.querySourceFeatures(BUILDINGS, { sourceLayer: BUILDINGS, filter: ["==", ["id"], id] })[0];
      return feature ? fromTile(feature, middleOf(feature)) : null;
    },
  };
}

// The middle of a tile feature's footprint (of its bounding box), as { lng, lat }.
function middleOf(feature) {
  const points = feature.geometry.coordinates.flat(feature.geometry.type === "MultiPolygon" ? 2 : 1);
  const mid = (i) => (Math.min(...points.map((p) => p[i])) + Math.max(...points.map((p) => p[i]))) / 2;
  return { lng: mid(0), lat: mid(1) };
}

// ---------------------------------------------------------------------------- camera

const FIRST_CAMERA = {
  desktop: { center: [-118.28, 33.97], zoom: 10.2, pitch: 62, bearing: -14 },
  phone: { center: [-118.28, 33.97], zoom: 10, pitch: 50, bearing: -14 },
};
export const firstCamera = () => (phone.matches ? FIRST_CAMERA.phone : FIRST_CAMERA.desktop);

const REVEAL = { pitch: 55, duration: 900, span: 0.45, phoneSpan: 0.7, enough: 0.25 };
const revealSpan = () => (phone.matches ? REVEAL.phoneSpan : REVEAL.span); // the phone's map is narrow
const easeOut = (t) => 1 - Math.pow(1 - t, 4);

const cameraOf = (gl) => {
  const { lng, lat } = gl.getCenter();
  return { center: [lng, lat], zoom: gl.getZoom(), pitch: gl.getPitch(), bearing: gl.getBearing() };
};

function createCamera(gl, covered) {
  // Resolves when the move ends: at once under reduced motion or when nothing would move.
  function flyTo(to, { duration = 1600 } = {}) {
    if (!moves(gl, to)) return Promise.resolve();
    const ended = new Promise((resolve) => gl.once("moveend", () => resolve()));
    if (reducedMotion()) gl.jumpTo(to);
    else gl.flyTo({ ...to, duration, easing: easeOut });
    return ended;
  }

  // Frames [lon, lat, height in meters] points (the height is optional) in the part of the map
  // no overlay covers, so that they span about revealSpan() of its width and their roofs stay in
  // it. Leaves the camera alone when they are all there already, centred in the middle half of
  // it, and span at least REVEAL.enough of it (or the camera cannot come any closer).
  function reveal(points, { maxZoom = 17.5 } = {}) {
    if (!points.length) return Promise.resolve();
    gl.resize(); // on the phone the page may just have reflowed around the map
    const clear = clearArea(gl, covered());
    const width = clear.x1 - clear.x0;
    const height = clear.y1 - clear.y0;
    const px = points.map((p) => gl.project(p));
    const inView = px.every(({ x, y }) => x >= clear.x0 && x <= clear.x1 && y >= clear.y0 && y <= clear.y1);
    const xs = px.map((p) => p.x);
    const ys = px.map((p) => p.y);
    const spans = Math.max((Math.max(...xs) - Math.min(...xs)) / width, (Math.max(...ys) - Math.min(...ys)) / height);
    const nearMiddle = (lo, hi, from, size) => Math.abs((lo + hi) / 2 - (from + size / 2)) <= size / 4;
    const centred = nearMiddle(Math.min(...xs), Math.max(...xs), clear.x0, width) && nearMiddle(Math.min(...ys), Math.max(...ys), clear.y0, height);
    if (inView && centred && (spans >= REVEAL.enough || gl.getZoom() >= maxZoom - 0.01)) return Promise.resolve();

    const bearing = gl.getBearing();
    const { middle, across, ahead } = groundExtent(points, bearing);
    // World pixels per mercator unit at zoom 0 is 512; the pitch foreshortens the depth.
    const fit = (span, room) => (span > 0 ? Math.log2((revealSpan() * room) / (span * 512)) : Infinity);
    const foreshortened = ahead * Math.cos((REVEAL.pitch * Math.PI) / 180);
    const onGround = Math.min(maxZoom, fit(across, width), fit(foreshortened, height));
    const roof = maplibregl.MercatorCoordinate.fromLngLat(middle, Math.max(0, ...points.map((p) => p[2] ?? 0))).z;
    const under = underRoof(gl, clear, { zoom: onGround, roof });
    const zoom = Math.max(gl.getMinZoom(), under.zoom);
    const at = { x: (clear.x0 + clear.x1) / 2, y: under.y };
    const center = centerPlacing(gl, middle, at, { zoom, pitch: REVEAL.pitch, bearing });
    return flyTo({ center, zoom, pitch: REVEAL.pitch, bearing }, { duration: REVEAL.duration });
  }

  return { flyTo, reveal };
}

// Whether a camera move to `to` (any subset of center, zoom, pitch, bearing) changes anything.
function moves(gl, to) {
  const now = cameraOf(gl);
  const off = (a, b, eps) => a != null && Math.abs(a - b) > eps;
  if (off(to.zoom, now.zoom, 1e-3) || off(to.pitch, now.pitch, 0.05)) return true;
  if (to.bearing != null && Math.abs(((to.bearing - now.bearing + 540) % 360) - 180) > 0.05) return true;
  if (!to.center) return false;
  const a = gl.project(to.center);
  const b = gl.project(now.center);
  return Math.hypot(a.x - b.x, a.y - b.y) > 0.5;
}

function clearArea(gl, { top = 0, right = 0, bottom = 0, left = 0 }) {
  const margin = phone.matches ? 24 : 56;
  const box = gl.getContainer();
  return { x0: left + margin, y0: top + margin, x1: box.clientWidth - right - margin, y1: box.clientHeight - bottom - margin };
}

// The points' extent on the ground, in mercator units, along the screen's axes at `bearing`
// (across: left to right; ahead: away from the camera), and the middle of it.
function groundExtent(points, bearing) {
  const b = (bearing * Math.PI) / 180;
  const cos = Math.cos(b);
  const sin = Math.sin(b);
  const merc = points.map((p) => maplibregl.MercatorCoordinate.fromLngLat(p));
  // Mercator y grows southward: right is (cos, sin), ahead is (sin, -cos).
  const frame = merc.map(({ x, y }) => ({ r: x * cos + y * sin, f: x * sin - y * cos }));
  const range = (key) => [Math.min(...frame.map((p) => p[key])), Math.max(...frame.map((p) => p[key]))];
  const [r0, r1] = range("r");
  const [f0, f1] = range("f");
  const r = (r0 + r1) / 2;
  const f = (f0 + f1) / 2;
  const middle = new maplibregl.MercatorCoordinate(r * cos + f * sin, r * sin - f * cos).toLngLat();
  return { middle, across: r1 - r0, ahead: f1 - f0 };
}

// Camera to the center of the view, in px.
const viewDepth = (gl) => gl.getContainer().clientHeight / 2 / Math.tan((gl.getVerticalFieldOfView() * Math.PI) / 360);

// How close a REVEAL camera may come, and the y at which to draw the middle of the ground, so
// that a roof `roof` (mercator units) above that middle stays inside `clear`. Most blocks keep
// the middle of the area and the zoom that fits their ground. A tower's ground moves down, as
// far as leaves the block itself clear, and the camera then backs off until the roof fits:
// at REVEAL's zoom it would stand inside the tower.
function underRoof(gl, clear, { zoom, roof }) {
  const p = (REVEAL.pitch * Math.PI) / 180;
  const depth = viewDepth(gl);
  const half = gl.getContainer().clientHeight / 2;
  const top = half - clear.y0; // px from the center of the view up to the clear area's edge
  // The tallest roof, in px, that stays under that edge over ground drawn at `y`.
  const room = (y) => {
    const ahead = ((half - y) * depth) / (depth * Math.cos(p) - (half - y) * Math.sin(p));
    return (top * (depth + ahead * Math.sin(p)) - depth * ahead * Math.cos(p)) / (depth * Math.sin(p) + top * Math.cos(p));
  };
  const middle = (clear.y0 + clear.y1) / 2;
  if (roof * 512 * 2 ** zoom <= room(middle)) return { zoom, y: middle };
  const low = middle + ((1 - revealSpan()) / 2) * (clear.y1 - clear.y0);
  return { zoom: Math.min(zoom, Math.log2(room(low) / (roof * 512))), y: low };
}

// Where the camera has to center for `lngLat` to draw at the map pixel `at`, for a camera
// at `zoom`, `pitch` and `bearing`. cameraForBounds pads on the ground, which a pitched
// camera foreshortens, so its own center leaves a framed block low, against the drawer.
function centerPlacing(gl, lngLat, at, { zoom, pitch, bearing }) {
  const box = gl.getContainer();
  const rad = Math.PI / 180;
  const p = pitch * rad;
  const b = bearing * rad;
  const depth = viewDepth(gl);
  const up = box.clientHeight / 2 - at.y;
  const across = at.x - box.clientWidth / 2;
  // Ground pixels from the center to the point, away from the camera and to its right.
  const ahead = (up * depth) / (depth * Math.cos(p) - up * Math.sin(p));
  const right = (across * (depth + ahead * Math.sin(p))) / depth;
  const world = 512 * 2 ** zoom; // pixels across the mercator square
  const point = maplibregl.MercatorCoordinate.fromLngLat(lngLat);
  return new maplibregl.MercatorCoordinate(
    point.x - (ahead * Math.sin(b) + right * Math.cos(b)) / world,
    point.y - (right * Math.sin(b) - ahead * Math.cos(b)) / world,
  ).toLngLat();
}

// ---------------------------------------------------------------------------- layers

// Cells keep the era color at full strength (their color is the average era) until the
// buildings begin at BUILDING_ZOOM, and give way to them as those rise.
const CELL_OPACITY = ["interpolate", ["linear"], ["zoom"], BUILDING_ZOOM, 1, BUILDING_ZOOM + 0.6, 0];
// True height in meters, rising from the ground over the first RISE of a zoom.
const RISE = 0.3;
const HEIGHT = ["interpolate", ["linear"], ["zoom"], BUILDING_ZOOM, 0, BUILDING_ZOOM + RISE, ["coalesce", ["get", "h"], NO_HEIGHT]];
// The same in numbers: how tall a building of height h is drawn at a zoom.
const drawnHeight = (h, zoom) => h * Math.min(1, Math.max(0, (zoom - BUILDING_ZOOM) / RISE));
const NO_BLOCK = ["==", ["get", "blk"], ""]; // matches no building

function addLayers(gl, tiles, quakes) {
  gl.addSource(CELLS, { type: "vector", url: pmtilesSource(tiles.cellsUrl), attribution: BUILDINGS_CREDIT });
  gl.addSource(BUILDINGS, { type: "vector", url: regionalSource(BUILDINGS, tiles.buildingsDir), attribution: BUILDINGS_CREDIT });
  warmBuildingsNear(gl);

  // No outline and no antialiased edge: cells meet edge to edge. Under the water, so the
  // sea and the rivers cut the mosaic.
  gl.addLayer({ id: CELLS, type: "fill", source: CELLS, "source-layer": CELLS, maxzoom: 15,
    paint: { "fill-color": cellEraColorExpression(), "fill-antialias": false, "fill-opacity": CELL_OPACITY } },
  FIRST_WATER);
  addZoneLayers(gl, { url: tiles.zonesUrl, outsideUrl: tiles.outsideUrl, before: FIRST_WATER, beforeLabels: FIRST_LABEL });

  // Every building is drawn by one of the two: the open block, or the rest.
  const building = (id, filter, paint) => gl.addLayer({
    id, type: "fill-extrusion", source: BUILDINGS, "source-layer": BUILDINGS, minzoom: BUILDING_ZOOM, ...(filter && { filter }),
    paint: { "fill-extrusion-height": HEIGHT, "fill-extrusion-vertical-gradient": true, ...paint },
  }, FIRST_PLACE_LABEL);
  building(BUILDINGS, null, { "fill-extrusion-color": eraColorExpression(),
    "fill-extrusion-opacity": OPACITY.rest,
    "fill-extrusion-opacity-transition": { duration: reducedMotion() ? 0 : FADE_MS } });
  building(BLOCK, NO_BLOCK, { "fill-extrusion-color": eraColorExpression(), "fill-extrusion-opacity": 1 });

  addShakingLayers(gl, { url: tiles.shakingUrl, beforeLabels: FIRST_LABEL, before: FIRST_PLACE_LABEL });
  quakes.addLayer(FIRST_PLACE_LABEL);
}

// What the store changes on the building layers. Opening a block refilters both layers in
// one frame, so one tile reload.
function createBuildingStyle(gl) {
  return {
    openBlock(block) {
      gl.setFilter(BUILDINGS, block ? ["!=", ["get", "blk"], block] : null);
      gl.setFilter(BLOCK, block ? ["==", ["get", "blk"], block] : NO_BLOCK);
      gl.setPaintProperty(BUILDINGS, "fill-extrusion-color", block ? MAP.context : eraColorExpression());
    },
    dim(playing) {
      gl.setPaintProperty(BUILDINGS, "fill-extrusion-opacity", playing ? OPACITY.replay : OPACITY.rest);
    },
  };
}

// ---------------------------------------------------------------------------- picking

const NEAR_PX = { mouse: 6, touch: 14, pen: 14 }; // how far a near miss may land

// One hit test per animation frame at most, and none while the camera is moving. The
// hovered building keeps its color; only the cursor and the tooltip answer.
function watchPointer(gl, events, flyTo) {
  const canvas = gl.getCanvas();
  let pointerType = "mouse"; // of the last press, for the size of a near miss
  let point = null; // latest pointer position waiting for its frame
  let frame = 0;
  let hovered = null; // key of the thing under the pointer

  canvas.addEventListener("pointerdown", (e) => { pointerType = e.pointerType || "mouse"; });

  // A building under the point, else the first one near it; a cell only under the point.
  const targetAt = (at, near) => {
    const box = [[at.x - near, at.y - near], [at.x + near, at.y + near]];
    const hit = gl.queryRenderedFeatures(at, { layers: [...BUILDING_LAYERS, CELLS] })[0];
    const building = hit && hit.layer.id !== CELLS ? hit : gl.queryRenderedFeatures(box, { layers: BUILDING_LAYERS })[0];
    if (building) return { type: "building", key: `building:${building.id}`, building: fromTile(building, middleOf(building)) };
    if (hit) return { type: "cell", key: `cell:${JSON.stringify(hit.properties)}`, cell: hit.properties };
    return null;
  };
  const hover = (target) => {
    if ((target?.key ?? null) === hovered) return;
    hovered = target?.key ?? null;
    canvas.style.cursor = !target ? "" : target.type === "building" ? "pointer" : "zoom-in";
    events.emit("hover", target);
  };
  const test = () => {
    frame = 0;
    if (!point || gl.isMoving()) return;
    events.emit("point", point);
    hover(targetAt(point, NEAR_PX.mouse));
  };
  gl.on("mousemove", (e) => {
    point = e.point;
    frame ||= requestAnimationFrame(test);
  });
  const leave = () => {
    point = null;
    hover(null);
  };
  gl.on("mouseout", leave);
  gl.on("movestart", leave);

  // A building selects it, a cell zooms in to its buildings, anything else deselects.
  gl.on("click", (e) => {
    const target = targetAt(e.point, NEAR_PX[pointerType] ?? NEAR_PX.touch);
    if (target?.type === "cell") flyTo({ center: [e.lngLat.lng, e.lngLat.lat], zoom: BUILDING_ZOOM + 1 }, { duration: 1200 });
    else events.emit("pick", target?.building ?? null);
  });
}

// ---------------------------------------------------------------------------- quake marks

const GLOW_REACH = 28; // px: the furthest a quake's halo reaches past its mark

// The catalog is set once; each frame only writes feature-state, so the replay never
// re-tiles the source (and never flushes the terrain cache).
function createQuakeMarks(gl) {
  const R = ["coalesce", ["feature-state", "r"], 0];
  const O = ["coalesce", ["feature-state", "o"], 0];
  const radius = (k) => ["interpolate", ["linear"], ["zoom"], 8, ["*", 1.4 * k, R], 14, ["*", 2.6 * k, R]];
  // The halo: k times the mark's radius, but never more than GLOW_REACH px past its edge, so
  // a large quake's halo stays a halo instead of washing over the neighbourhood.
  const capped = (k) => ["interpolate", ["linear"], ["zoom"],
    8, ["min", ["*", 1.4 * k, R], ["+", ["*", 1.4, R], GLOW_REACH]],
    14, ["min", ["*", 2.6 * k, R], ["+", ["*", 2.6, R], GLOW_REACH]]];
  const PAINT = {
    "circle-radius": radius(1),
    "circle-color": MAP.signal,
    "circle-opacity": ["*", 0.95, O],
    "circle-stroke-color": MAP.rim,
    "circle-stroke-width": 1.5,
    "circle-stroke-opacity": ["*", O, O], // the rim fades before the disc, so old marks do not pile up into rings
    "circle-pitch-alignment": "map",
  };
  // A soft halo under each mark, so a small quake still reads over dark cells and roofs.
  const GLOW = {
    "circle-radius": capped(2.6),
    "circle-color": MAP.signal,
    "circle-opacity": ["*", 0.6, O, O], // and so does the halo
    "circle-blur": 1,
    "circle-pitch-alignment": "map",
  };
  let catalog = { type: "FeatureCollection", features: [] }; // kept if set before the source exists
  let live = new Set();
  const mark = (id) => ({ source: QUAKES, id });

  return {
    addLayer(before) {
      gl.addSource(QUAKES, { type: "geojson", data: catalog, buffer: 32, tolerance: 0 });
      gl.addLayer({ id: QUAKE_GLOW, type: "circle", source: QUAKES, paint: GLOW }, before);
      gl.addLayer({ id: QUAKES, type: "circle", source: QUAKES, paint: PAINT }, before);
    },
    // Point features with numeric top-level ids and empty properties.
    setCatalog(featureCollection) {
      catalog = featureCollection;
      gl.getSource(QUAKES)?.setData(catalog);
    },
    // The first n entries of ids, r and o are the marks to draw now.
    set({ n = 0, ids, r, o } = {}) {
      if (!gl.getSource(QUAKES)) return;
      const now = new Set();
      for (let i = 0; i < n; i++) {
        const id = ids[i];
        now.add(id);
        gl.setFeatureState(mark(id), { r: r[i], o: o[i] });
      }
      live.forEach((id) => now.has(id) || gl.removeFeatureState(mark(id)));
      live = now;
    },
  };
}

// ---------------------------------------------------------------------------- screen

// MapLibre opens the compact credits at load. On larger screens they stay open until the
// first drag (MapLibre folds them then) or FOLD_AFTER, whichever comes first; a reader who
// uses the (i) button before then keeps what they chose. On the phone the open box would
// cover the bottom of the map and the year ramp, and a one-finger drag never pans, so they
// fold at once; the (i) button opens them.
const FOLD_AFTER = 6000; // ms after load
function foldAttributionLater(gl) {
  const attrib = gl.getContainer().querySelector(".maplibregl-ctrl-attrib");
  if (!attrib) return;
  if (phone.matches) {
    attrib.classList.remove("maplibregl-compact-show");
    return;
  }
  const timer = setTimeout(() => attrib.classList.remove("maplibregl-compact-show"), FOLD_AFTER);
  attrib.addEventListener("click", () => clearTimeout(timer), { once: true });
}

// Phones pinch to zoom and pan with two fingers, so one finger scrolls the page past the
// map; they get no controls and no 3D terrain (the hillshade carries the relief). Larger
// screens get zoom buttons and a compass at the top right (the key has the top left), and terrain.
let navigation = null;
function fitToScreen(gl) {
  navigation ??= new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true });
  if (phone.matches) {
    gl.cooperativeGestures.enable();
    if (gl.hasControl(navigation)) gl.removeControl(navigation);
    gl.setTerrain(null);
  } else {
    gl.cooperativeGestures.disable();
    if (!gl.hasControl(navigation)) gl.addControl(navigation, "top-right");
    gl.setTerrain(TERRAIN);
  }
}

// With terrain on, MapLibre 5.24 animates a copy of the camera and writes the copy's center
// elevation back every frame, so a flight ends at the elevation it began with: the ground
// where it lands draws too high or too low, and too near or too far, by the difference.
// This puts the center back on the ground for each frame of an animated move.
//
// MapLibre tests that copy against the terrain too, before this runs. With the elevation
// the flight began with, a flight to higher ground reads as a camera inside the hill, and
// MapLibre flattens the pitch and backs the zoom off to lift it out: a flight to Lancaster
// asked for pitch 55 and landed at 21. So the ground goes on the copy as well. The copy is
// the private `_requestedCameraState` of the pinned maplibre-gl (index.html); without it
// the flight still lands on the ground, at the pitch and zoom MapLibre chose.
//
// MapLibre also stops following the terrain once a flight has run, so terrain that loads
// after the landing (a link that opens on a block, a long flight) would leave the camera
// too near or too far for good. At rest the center goes back on the ground whenever the
// terrain under it changes.
function keepCenterOnGround(gl) {
  gl.transformCameraUpdate = (next) => {
    const ground = gl.isEasing() ? gl.queryTerrainElevation(next.center) : null;
    if (ground == null) return {};
    gl._requestedCameraState?.setElevation(ground);
    return { elevation: ground };
  };
  const settle = () => {
    if (gl.isMoving()) return;
    const ground = gl.queryTerrainElevation(gl.getCenter());
    if (ground != null && Math.abs(ground - gl.getCameraTargetElevation()) > GROUND_SLACK_M) gl.jumpTo({ elevation: ground });
  };
  gl.on("moveend", settle);
  gl.on("sourcedata", (e) => e.sourceId === TERRAIN.source && e.tile && settle());
}

// Two zooms before buildings draw, start reading the headers of the building archives in
// view, so the first building tiles arrive in one round trip.
function warmBuildingsNear(gl) {
  const warm = () => {
    if (gl.getZoom() < WARM_FROM) return;
    const b = gl.getBounds();
    warmRegion(BUILDINGS, [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
  };
  gl.on("moveend", warm);
  warm();
}
