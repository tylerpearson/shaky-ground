// The ground: state hazard zones under the buildings, the hatch for ground the state has
// not mapped, the fault traces, and the mask over everything outside the county. Colors
// come from era.js; the look is docs/design.md section 6. One set of layers serves every zoom.
import { ZONES, HATCH, STIPPLE, MAP } from "./era.js";
import { addGeoJSONSource, pmtilesSource } from "./tiles.js";

const SOURCE = "zones";
const OUTSIDE = "outside";
// The citations CGS requires for modified data, and the faults credit, from
// data/raw/zones/sources.json.
const ATTRIBUTION = [
  "Modified from California Geological Survey, Webservice of Official Map of Seismic Hazard Zones (2026)",
  "Modified from California Geological Survey, Web Service of Official Maps of Alquist-Priolo Earthquake Fault Zones",
  "Modified from Earthquake Zones of Required Investigation Maps and Reports, California Geological Survey, California Department of Conservation, 2025-11-19, California Geological Survey",
  "U.S. Geological Survey and California Geological Survey, Quaternary fault and fold database for the United States",
].join("; ");
const SWITCHED = ZONES.filter((zone) => zone.fill); // liq, sl, ap: the zones with a switch
const NOEVAL = ZONES.find((zone) => !zone.fill);
const FILL_ORDER = ["ap", "liq", "sl"]; // bottom to top: the gray fault-zone wash lies under the two colors
const HATCH_LAYER = "zone-ne-hatch";
const HATCH_OPACITY = 0.8;
// Liquefaction carries a stipple, so it never reads as water or as an era: light dots with a
// dark rim over the dark cells, dark dots over the light ground of building zoom, swapping at
// STIPPLE_SWAP (midway through the cells fading out).
const STIPPLE_LAYER = "zone-liq-stipple";
const STIPPLE_SWAP = 14.3;
// Pattern layers, drawn over every zone fill: where a landslide zone lies inside a
// liquefaction zone, its opaque yellow hides the magenta, and the dots (the rim on the yellow)
// still say the ground is in both.
const OVERLAY = { liq: { id: STIPPLE_LAYER, pattern: ["step", ["zoom"], STIPPLE.light.id, STIPPLE_SWAP, STIPPLE.dark.id] } };
// The fault traces (inferred ones on their own layer: a dash cannot vary by feature), and a
// ground-colored casing under them so they read over the dark era cells.
const FAULTS = { traces: "faults", inferred: "faults-inferred", casing: "faults-casing" };
// Solid ground-colored lines under a zone's outline, for the same reason.
const LINE_CASING = { ap: { id: "zone-ap-casing", width: 3.25, opacity: 0.85 } };
// The era cells are opaque up to FULL_AT and faded out by CELLS_GONE: under them the zones lie
// on dark indigo, past them on the light ground of building zoom.
const FULL_AT = 14;
const CELLS_GONE = 14.6;
// A band inside a zone's edge, fading in as the cells fade out. At building zoom the fault
// zone's gray wash alone reads as pavement; the band marks the strip the way a zoning map
// marks a district, in ink, with no hue. Offset inward: tiles wind outer rings clockwise.
const LINE_BAND = { ap: { id: "zone-ap-band", width: 10, opacity: 0.3 } };
// Layers that follow a zone's switch besides its fill and outline.
const EXTRA_LAYERS = {
  liq: [STIPPLE_LAYER],
  ap: [LINE_BAND.ap.id, LINE_CASING.ap.id, FAULTS.casing, FAULTS.traces, FAULTS.inferred],
};
// Fill opacity by zoom: `stops`, then the zone's ZONES opacity (the one the CSS tokens use)
// from `settled` on. Liquefaction is a tint at every zoom. Landslide cannot be: yellow is the
// indigo's complement, so a see-through yellow over the cells turns khaki. It is opaque for
// as long as there are cells under it (at 0.9 the cells checkered it) and thins to a wash
// over the ground.
const FILL_BY_ZOOM = {
  liq: { stops: [[9, 0.3], [12, 0.3]], settled: FULL_AT },
  sl: { stops: [[9, 1], [CELLS_GONE, 1]], settled: 15.2 },
};
// The zoom each outline fades in at. Liquefaction zones are a few hundred broad areas,
// outlined from county zoom: over the dark era cells a tint alone does not read, so the edge
// carries them there. Landslide zones are thousands of slivers on every slope: over the cells
// the opaque fill is its own edge, and outlines there turn to mud. Its outline starts
// where its fill thins.
const LINE_FROM = { liq: 8, sl: CELLS_GONE, ap: 8 };
// The source layer an outline is drawn from when it is not the zone's polygons: the
// liquefaction and landslide polygons are cut along the state's quadrangle sheets, so
// outlining them draws straight seams across each zone; the edge layers are the same edges
// with those seams removed (pipeline/zones.py). `slide-edge` is in the z13 tiles only.
const LINE_LAYER = { liq: "liq-edge", sl: "slide-edge" };
const LINE_WIDTH = { sl: 1 }; // the rest are 1.25px
const LINE_DASH = { ap: [3, 2] };
// Over the dark cells (below BUILDING zoom) an outline needs a light color; over the light
// ground of building zoom, the zone's own dark line.
const LINE_LIGHT = { liq: "#f6a9d8" };
// The mask over the rest of the world: the county line is drawn from a three-mile-offshore
// boundary that is only right at county zoom, so the mask is gone by MASK_GONE.
const MASK = { opacity: 0.82, line: 0.3, held: 12, gone: 14 };
const fillId = (zone) => `zone-${zone.layer}-fill`;
const lineId = (zone) => `zone-${zone.layer}-line`;
const byZoom = (stops) => ["interpolate", ["linear"], ["zoom"], ...stops.flat()];

function fillOpacity(zone) {
  const fade = FILL_BY_ZOOM[zone.key];
  return fade ? byZoom([...fade.stops, [fade.settled, zone.opacity]]) : zone.opacity;
}

// One diagonal per tile, plus the two corner pieces that make the tile seamless.
function hatchImage({ size, width, color }, ratio = 2) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * ratio;
  const g = canvas.getContext("2d");
  g.scale(ratio, ratio);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = "square";
  g.beginPath();
  g.moveTo(0, size); g.lineTo(size, 0);
  g.moveTo(-1, 1); g.lineTo(1, -1);
  g.moveTo(size - 1, size + 1); g.lineTo(size + 1, size - 1);
  g.stroke();
  return g.getImageData(0, 0, size * ratio, size * ratio);
}

// Dots on a square tile, drawn at `ratio` for a sharp pattern on high-density screens.
// A `rim` is a ring around each dot, so it reads over a light ground as well as a dark one.
function stippleImage({ size, dots }, { r, color, alpha, rim }, ratio = 2) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * ratio;
  const g = canvas.getContext("2d");
  g.scale(ratio, ratio);
  g.globalAlpha = alpha;
  for (const [x, y] of dots) {
    g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI);
    g.fillStyle = color; g.fill();
    if (rim) { g.lineWidth = rim.width; g.strokeStyle = rim.color; g.stroke(); }
  }
  return g.getImageData(0, 0, size * ratio, size * ratio);
}

// Every fill pattern the zone layers use, by image id.
const PATTERNS = {
  [HATCH.id]: () => hatchImage(HATCH),
  [STIPPLE.light.id]: () => stippleImage(STIPPLE, STIPPLE.light),
  [STIPPLE.dark.id]: () => stippleImage(STIPPLE, STIPPLE.dark),
};

function addPatterns(gl) {
  const add = (id) => PATTERNS[id] && !gl.hasImage(id) && gl.addImage(id, PATTERNS[id](), { pixelRatio: 2 });
  Object.keys(PATTERNS).forEach(add);
  gl.on("styleimagemissing", (e) => add(e.id));
}

// Every zone layer and the outside mask go in under `before` (the first water layer), so the
// sea and the rivers cut them; the fault traces above the roads, under `beforeLabels` (the
// first label). The mask (from `outsideUrl`, optional) lies over every zone layer.
export function addZoneLayers(gl, { url, outsideUrl, before, beforeLabels }) {
  gl.addSource(SOURCE, { type: "vector", url: pmtilesSource(url), attribution: ATTRIBUTION });
  addPatterns(gl);
  const layer = (spec, at = before) => gl.addLayer({ source: SOURCE, ...spec }, at);

  const filled = FILL_ORDER.map((key) => SWITCHED.find((z) => z.key === key));
  for (const zone of filled) {
    layer({ id: fillId(zone), type: "fill", "source-layer": zone.layer,
      paint: { "fill-color": zone.fill, "fill-opacity": fillOpacity(zone), "fill-antialias": false } });
  }
  for (const zone of filled.filter((z) => OVERLAY[z.key])) {
    const { id, pattern } = OVERLAY[zone.key];
    layer({ id, type: "fill", "source-layer": zone.layer, paint: { "fill-pattern": pattern } });
  }
  layer({ id: HATCH_LAYER, type: "fill", "source-layer": NOEVAL.layer,
    paint: { "fill-pattern": HATCH.id, "fill-opacity": HATCH_OPACITY } });
  for (const zone of SWITCHED) {
    const from = LINE_FROM[zone.key];
    const sourceLayer = LINE_LAYER[zone.key] ?? zone.layer;
    const band = LINE_BAND[zone.key];
    if (band) layer({ id: band.id, type: "line", "source-layer": sourceLayer, minzoom: FULL_AT,
      layout: { "line-join": "round" },
      paint: { "line-color": zone.line, "line-width": band.width, "line-offset": band.width / 2,
        "line-opacity": byZoom([[FULL_AT, 0], [CELLS_GONE, band.opacity]]) } });
    const casing = LINE_CASING[zone.key];
    if (casing) layer({ id: casing.id, type: "line", "source-layer": sourceLayer, minzoom: from,
      layout: { "line-join": "round" },
      paint: { "line-color": MAP.ground, "line-width": casing.width, "line-opacity": byZoom([[from, 0], [from + 0.5, casing.opacity]]) } });
    layer({ id: lineId(zone), type: "line", "source-layer": sourceLayer, minzoom: from,
      paint: { "line-color": LINE_LIGHT[zone.key] ? byZoom([[FULL_AT, LINE_LIGHT[zone.key]], [CELLS_GONE, zone.line]]) : zone.line,
        "line-width": LINE_WIDTH[zone.key] ?? 1.25,
        "line-opacity": byZoom([[from, 0], [from + 0.5, 1]]),
        ...(LINE_DASH[zone.key] && { "line-dasharray": LINE_DASH[zone.key] }) } });
  }
  if (outsideUrl) addOutside(gl, outsideUrl, before);

  // Older Quaternary traces are at lower opacity, casing and line alike.
  const older = (old, young) => ["case", [">=", ["coalesce", ["get", "age"], 0], 2], old, young];
  layer({ id: FAULTS.casing, type: "line", "source-layer": "faults",
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": MAP.ground, "line-width": byZoom([[8, 2.6], [12, 3], [16, 3.6]]), "line-opacity": older(0.4, 0.75) } },
  beforeLabels);
  const fault = (id, filter, dash) => layer({ id, type: "line", "source-layer": "faults", filter,
    layout: { "line-cap": dash ? "butt" : "round", "line-join": "round" },
    paint: {
      "line-color": MAP.ink,
      "line-width": byZoom([[8, 0.6], [12, 1], [16, 1.6]]),
      "line-opacity": older(0.5, 1),
      ...(dash && { "line-dasharray": dash }),
    } }, beforeLabels);
  fault(FAULTS.traces, ["!=", ["get", "inf"], 1]);
  fault(FAULTS.inferred, ["==", ["get", "inf"], 1], [4, 3]);
}

// Everything outside the county, in the ground color: the zones stop at the county line,
// as the buildings do.
function addOutside(gl, url, before) {
  addGeoJSONSource(gl, OUTSIDE, url);
  const fade = (value) => byZoom([[MASK.held, value], [MASK.gone, 0]]);
  gl.addLayer({ id: "outside-fill", type: "fill", source: OUTSIDE, maxzoom: MASK.gone,
    paint: { "fill-color": MAP.ground, "fill-opacity": fade(MASK.opacity), "fill-antialias": false } }, before);
  gl.addLayer({ id: "outside-line", type: "line", source: OUTSIDE, maxzoom: MASK.gone,
    layout: { "line-join": "round" },
    paint: { "line-color": MAP.ink, "line-width": 1, "line-opacity": fade(MASK.line) } }, before);
}

// Shows the zones whose switch is on, with their EXTRA_LAYERS (the stipple, the casings and the
// fault traces). The hatch has no switch: unmapped ground always shows.
export function showZones(gl, on) {
  const show = (id, visible) => gl.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  for (const zone of SWITCHED) {
    show(fillId(zone), !!on[zone.key]);
    show(lineId(zone), !!on[zone.key]);
    for (const id of EXTRA_LAYERS[zone.key] ?? []) show(id, !!on[zone.key]);
  }
}
