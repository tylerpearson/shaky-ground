// The map view: a light basemap (style/basemap.json), a mosaic of 250 m cells below
// BUILDING_ZOOM, every building extruded to its height from it, both colored by
// construction era, standing on the hazard zones (zones.js), with the replay's quake
// marks on top. Layer order and paint are docs/design.md sections 3, 4 and 7.
//
// createMapView returns the only handle the rest of the app holds (docs/site-modules.md).
// What is drawn follows the store through render(state); what the pointer does leaves as
// events: "hover" (target or null), "point" ({x, y}), "pick" (building or null), "camera".
import { MAP, eraColorExpression, cellEraColorExpression } from "./era.js";
import { createBus } from "./bus.js";
import { fromTile } from "./data.js";
import { changed } from "./state.js";
import { pmtilesSource, regionalSource, warmRegion } from "./tiles.js";
import { addZoneLayers, showZones } from "./zones.js";

const BASEMAP = "style/basemap.json";
const BUILDINGS = "buildings"; // source id, and its source layer
const CELLS = "cells";
const QUAKES = "quakes";
export const BUILDING_ZOOM = 14; // buildings draw from here; cells below
const WARM_FROM = BUILDING_ZOOM - 2;
const FIRST_ROAD = "highway_minor";
const BUILDING_LAYERS = ["buildings", "buildings-block", "building-selected"];
const NO_HEIGHT = 4; // meters, for a building with no height on record
const OPACITY = { rest: 0.9, replay: 0.5, aroundBlock: 0.3 };
const FADE_MS = 480;
const GROW_MS = 1200;
const GROW_STEP_MS = 80; // each step re-evaluates the height expressions, so keep them few
const TERRAIN = { source: "terrain", exaggeration: 1.3 };
const SLOW_FRAME_MS = 24;

const phone = matchMedia("(max-width: 820px)"); // app.css stacks the page into one column here
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const FIRST_CAMERA = {
  desktop: { center: [-118.3, 34.0], zoom: 11.1, pitch: 52, bearing: -14 },
  phone: { center: [-118.28, 34.03], zoom: 11, pitch: 40, bearing: -14 },
};
export const firstCamera = () => (phone.matches ? FIRST_CAMERA.phone : FIRST_CAMERA.desktop);

// Cell opacity carries density, so sparse desert cells fade out; the mosaic gives way to
// the buildings at BUILDING_ZOOM.
const density = (full) => ["+", 0.3, ["*", 0.7, ["min", ["/", ["coalesce", ["get", "n"], 0], full], 1]]];
const CELL_OPACITY = ["interpolate", ["linear"], ["zoom"],
  8, density(240), 10.99, density(240), 11, density(15), 13, density(15), BUILDING_ZOOM, 0];

const QUAKE_PAINT = {
  "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, ["*", 0.7, ["get", "r"]], 14, ["*", 1.8, ["get", "r"]]],
  "circle-color": MAP.signal,
  "circle-opacity": ["*", 0.35, ["get", "o"]],
  "circle-stroke-color": MAP.signal,
  "circle-stroke-width": 1.5,
  "circle-stroke-opacity": ["get", "o"],
  "circle-pitch-alignment": "map",
};

const noQuakes = () => ({ type: "FeatureCollection", features: [] });
const firstSymbolLayer = (gl) => gl.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
const cameraOf = (gl) => {
  const { lng, lat } = gl.getCenter();
  return { center: [lng, lat], zoom: gl.getZoom(), pitch: gl.getPitch(), bearing: gl.getBearing() };
};

// Where the camera has to center for `lngLat` to draw at the map pixel `at`, at `zoom` and
// the current pitch and bearing. cameraForBounds pads on the ground, which a pitched camera
// foreshortens, so its own center leaves a framed block low, against the drawer.
function centerPlacing(gl, lngLat, at, zoom) {
  const box = gl.getContainer();
  const rad = Math.PI / 180;
  const pitch = gl.getPitch() * rad;
  const bearing = gl.getBearing() * rad;
  const depth = box.clientHeight / 2 / Math.tan((gl.getVerticalFieldOfView() * rad) / 2); // camera to center, px
  const up = box.clientHeight / 2 - at.y;
  const across = at.x - box.clientWidth / 2;
  // Ground pixels from the center to the point, away from the camera and to its right.
  const ahead = (up * depth) / (depth * Math.cos(pitch) - up * Math.sin(pitch));
  const right = (across * (depth + ahead * Math.sin(pitch))) / depth;
  const world = 512 * 2 ** zoom; // pixels across the mercator square
  const point = maplibregl.MercatorCoordinate.fromLngLat(lngLat);
  return new maplibregl.MercatorCoordinate(
    point.x - (ahead * Math.sin(bearing) + right * Math.cos(bearing)) / world,
    point.y - (right * Math.sin(bearing) - ahead * Math.cos(bearing)) / world,
  ).toLngLat();
}

// tiles: { buildingsDir, cellsUrl, zonesUrl }. camera: where to start, or null for the
// first-load view. covered(): the pixels of the map that overlays hide, { top, right,
// bottom, left }, so reveal() can frame things in what is left.
export function createMapView(container, { tiles, camera, covered = () => ({}) }) {
  const gl = new maplibregl.Map({
    container, style: BASEMAP, ...(camera ?? firstCamera()),
    minZoom: 8, maxZoom: 18, maxPitch: 70,
    attributionControl: { compact: true }, cooperativeGestures: phone.matches,
  });
  const events = createBus();
  let drawn = null; // last state rendered
  let growth = reducedMotion() ? 1 : 0; // 0 -> 1 while the buildings rise
  let lit = new Set(); // building ids lit by highlight()
  let quakes = noQuakes(); // kept so data set before the layers exist is not lost

  const ready = new Promise((resolve) => gl.once("load", () => {
    keepCenterOnGround(gl);
    addLayers();
    fitToScreen(gl);
    phone.addEventListener("change", () => fitToScreen(gl));
    foldAttribution(gl);
    watchPointer();
    growOnce();
    if (drawn) paint(drawn, null);
    resolve();
  }));
  gl.on("moveend", () => events.emit("camera", cameraOf(gl)));

  function addLayers() {
    const beforeRoads = FIRST_ROAD;
    const beforeLabels = firstSymbolLayer(gl);
    gl.addSource(CELLS, { type: "vector", url: pmtilesSource(tiles.cellsUrl) });
    gl.addSource(BUILDINGS, { type: "vector", url: regionalSource(BUILDINGS, tiles.buildingsDir),
      attribution: "Buildings: LA County Building Outlines (2020), LA County Assessor" });
    gl.addSource(QUAKES, { type: "geojson", data: quakes });
    warmBuildingsNear(gl);

    // No outline and no antialiased edge: cells meet edge to edge. An outline draws only
    // without terrain, where it is a bright grid over 8px cells that drowns the eras, and
    // antialiasing two translucent neighbors leaves a seam between them.
    gl.addLayer({ id: "cells", type: "fill", source: CELLS, "source-layer": CELLS, maxzoom: BUILDING_ZOOM,
      paint: { "fill-color": cellEraColorExpression(), "fill-antialias": false, "fill-opacity": CELL_OPACITY } },
    beforeRoads);
    addZoneLayers(gl, { url: tiles.zonesUrl, beforeRoads, beforeLabels });

    const building = (id, paintProps, filter) => gl.addLayer({
      id, type: "fill-extrusion", source: BUILDINGS, "source-layer": BUILDINGS, minzoom: BUILDING_ZOOM, filter,
      paint: { "fill-extrusion-height": height(), "fill-extrusion-vertical-gradient": true, ...paintProps },
    }, beforeLabels);
    // A lit building (highlight) wears the signal color in place of its era.
    const color = ["case", ["boolean", ["feature-state", "lit"], false], MAP.signal, eraColorExpression()];
    building("buildings", { "fill-extrusion-color": color, "fill-extrusion-opacity": OPACITY.rest,
      "fill-extrusion-opacity-transition": { duration: reducedMotion() ? 0 : FADE_MS } }, filters({}).rest);
    building("buildings-block", { "fill-extrusion-color": color, "fill-extrusion-opacity": 1 }, filters({}).block);
    building("building-selected", { "fill-extrusion-color": MAP.signal, "fill-extrusion-opacity": 1 }, filters({}).selected);

    gl.addLayer({ id: QUAKES, type: "circle", source: QUAKES, paint: QUAKE_PAINT }, beforeLabels);
  }

  // True height in meters, scaled by the rise animation.
  const height = () => ["*", growth, ["coalesce", ["get", "h"], NO_HEIGHT]];

  // Each building is drawn by exactly one of the three layers: the selected one, the open
  // block, or the rest.
  function filters({ block, building }) {
    const onBlock = ["==", ["get", "blk"], block || ""];
    const selected = ["==", ["id"], building ?? -1];
    return {
      rest: ["all", ["!", onBlock], ["!", selected]],
      block: ["all", onBlock, ["!", selected]],
      selected,
    };
  }

  function paint(state, prev) {
    if (changed(state, prev, "zones")) showZones(gl, state.zones);
    if (changed(state, prev, "block", "building")) {
      const f = filters(state);
      gl.setFilter("buildings", f.rest);
      gl.setFilter("buildings-block", f.block);
      gl.setFilter("building-selected", f.selected);
    }
    if (changed(state, prev, "block", "playing")) {
      const opacity = state.block ? OPACITY.aroundBlock : state.playing ? OPACITY.replay : OPACITY.rest;
      gl.setPaintProperty("buildings", "fill-extrusion-opacity", opacity);
    }
  }

  // The buildings rise from the ground the first time the camera reaches them.
  function growOnce() {
    if (growth === 1) return;
    const start = () => {
      if (gl.getZoom() < BUILDING_ZOOM) return;
      gl.off("zoom", start);
      const began = performance.now();
      const step = () => {
        const t = Math.min(1, (performance.now() - began) / GROW_MS);
        growth = 1 - (1 - t) ** 3;
        BUILDING_LAYERS.forEach((id) => gl.setPaintProperty(id, "fill-extrusion-height", height()));
        if (t < 1) setTimeout(step, GROW_STEP_MS);
      };
      step();
    };
    gl.on("zoom", start);
    start();
  }

  // One hit test per animation frame at most, and none while the camera is moving. The
  // hovered building keeps its color; only the cursor and the tooltip answer.
  function watchPointer() {
    const canvas = gl.getCanvas();
    let point = null; // latest pointer position waiting for its frame
    let frame = 0;
    let hovered = null; // key of the thing under the pointer

    const targetAt = (at) => {
      const feature = gl.queryRenderedFeatures(at, { layers: [...BUILDING_LAYERS, "cells"] })[0];
      if (!feature) return null;
      if (feature.layer.id === "cells") return { type: "cell", key: `cell:${JSON.stringify(feature.properties)}`, cell: feature.properties };
      return { type: "building", key: `building:${feature.id}`, building: fromTile(feature, gl.unproject(at)) };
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
      hover(targetAt(point));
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

    // A building selects it, a cell zooms in to its buildings, bare ground deselects.
    gl.on("click", (e) => {
      const target = targetAt(e.point);
      if (target?.type === "cell") flyTo({ center: [e.lngLat.lng, e.lngLat.lat], zoom: BUILDING_ZOOM + 1 }, { duration: 1200 });
      else events.emit("pick", target?.building ?? null);
    });
  }

  // With reduced motion MapLibre turns a flight into a jump by itself.
  function flyTo(to, { duration = 1600 } = {}) {
    gl.flyTo({ ...to, duration });
  }

  return {
    gl,
    ready,
    on: events.on,
    flyTo,

    // Draws the map for a store state: zone switches, open block, selected building, replay.
    render(state) {
      const prev = drawn;
      drawn = state;
      if (gl.getLayer("buildings")) paint(state, prev);
    },

    // Frames [lon, lat] points in the part of the map no overlay covers. Leaves the camera
    // alone when they are all already there, at building zoom.
    reveal(points, { maxZoom = 16.5 } = {}) {
      if (!points.length) return;
      gl.resize(); // on the phone the page may just have reflowed around the map
      const margin = phone.matches ? 24 : 56;
      const { top = 0, right = 0, bottom = 0, left = 0 } = covered();
      const box = gl.getContainer();
      const clear = { x0: left + margin, y0: top + margin, x1: box.clientWidth - right - margin, y1: box.clientHeight - bottom - margin };
      const inView = (p) => {
        const { x, y } = gl.project(p);
        return x >= clear.x0 && x <= clear.x1 && y >= clear.y0 && y <= clear.y1;
      };
      if (gl.getZoom() >= BUILDING_ZOOM && points.every(inView)) return;
      const bounds = points.reduce((b, p) => b.extend(p), new maplibregl.LngLatBounds(points[0], points[0]));
      const fit = gl.cameraForBounds(bounds, {
        padding: { top: top + margin, right: right + margin, bottom: bottom + margin, left: left + margin },
        maxZoom: Math.max(maxZoom, Math.min(gl.getZoom(), gl.getMaxZoom())), bearing: gl.getBearing(),
      });
      if (!fit) return;
      const middle = { x: (clear.x0 + clear.x1) / 2, y: (clear.y0 + clear.y1) / 2 };
      flyTo({ center: centerPlacing(gl, bounds.getCenter(), middle, fit.zoom), zoom: fit.zoom }, { duration: 900 });
    },

    // Point features with numeric `r` and `o` (design.md section 7).
    setQuakes(featureCollection) {
      quakes = featureCollection ?? noQuakes();
      gl.getSource(QUAKES)?.setData(quakes);
    },

    // Lights these buildings in the signal color; highlight([]) clears.
    highlight(ids) {
      const next = new Set(ids);
      const mark = (id, on) => gl.setFeatureState({ source: BUILDINGS, sourceLayer: BUILDINGS, id }, { lit: on });
      if (!gl.getSource(BUILDINGS)) return;
      lit.forEach((id) => next.has(id) || mark(id, false));
      next.forEach((id) => lit.has(id) || mark(id, true));
      lit = next;
    },

    // The record of a building in the tiles loaded now, or null.
    buildingById(id) {
      if (!gl.getSource(BUILDINGS)) return null;
      const feature = gl.querySourceFeatures(BUILDINGS, { sourceLayer: BUILDINGS, filter: ["==", ["id"], id] })[0];
      if (!feature) return null;
      const [lng, lat] = firstPoint(feature.geometry.coordinates);
      return fromTile(feature, { lng, lat });
    },
  };
}

const firstPoint = (coords) => (typeof coords[0] === "number" ? coords : firstPoint(coords[0]));

// Compact attribution opens expanded; fold it to its (i) button as soon as it has content.
function foldAttribution(gl) {
  const fold = () => gl.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
  fold();
  gl.once("idle", fold);
}

// Phones pinch to zoom and pan with two fingers, so one finger scrolls the page past the
// map; they get no zoom buttons and no 3D terrain (the hillshade carries the relief).
// Larger screens get the buttons at the top left, and terrain for as long as it draws fast.
let zoomButtons = null;
let terrainTooSlow = false;
function fitToScreen(gl) {
  zoomButtons ??= new maplibregl.NavigationControl({ showCompass: false });
  if (phone.matches) {
    gl.cooperativeGestures.enable();
    if (gl.hasControl(zoomButtons)) gl.removeControl(zoomButtons);
    gl.setTerrain(null);
  } else {
    gl.cooperativeGestures.disable();
    if (!gl.hasControl(zoomButtons)) gl.addControl(zoomButtons, "top-left");
    if (!terrainTooSlow) {
      gl.setTerrain(TERRAIN);
      dropTerrainIfSlow(gl);
    }
  }
}

// With terrain on, MapLibre 5.24 animates a copy of the camera and writes the copy's center
// elevation back every frame, so a flight ends at the elevation it began with: the ground
// where it lands draws too high or too low, and too near or too far, by the difference.
// This puts the center back on the ground for each frame of an animated move.
function keepCenterOnGround(gl) {
  gl.transformCameraUpdate = (next) => {
    const ground = gl.isEasing() ? gl.queryTerrainElevation(next.center) : null;
    return ground == null ? {} : { elevation: ground };
  };
}

// Terrain is the one optional cost in the scene. Time the frames of camera moves among
// the buildings; if the typical one is over budget, take terrain off for good.
function dropTerrainIfSlow(gl) {
  const SAMPLES = 40;
  const gaps = [];
  let last = 0;
  const stop = () => gl.off("render", sample);
  function sample() {
    if (!gl.getTerrain()) return stop();
    const now = performance.now();
    const gap = now - last;
    last = now;
    if (!gl.isMoving() || gl.getZoom() < BUILDING_ZOOM || gap > 250) return; // idle gaps are not frames
    gaps.push(gap);
    if (gaps.length < SAMPLES) return;
    stop();
    terrainTooSlow = gaps.sort((a, b) => a - b)[SAMPLES >> 1] > SLOW_FRAME_MS;
    if (terrainTooSlow) gl.setTerrain(null);
  }
  gl.on("render", sample);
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
