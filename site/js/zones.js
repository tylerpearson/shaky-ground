// The ground: state hazard zones under the buildings, the hatch for ground the state has
// not mapped, the fault traces, and the mask over everything outside the county. Colors
// come from era.js; the look is docs/design.md section 6. One set of layers serves every zoom.
import { ZONES, HATCH, MAP } from "./era.js";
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
const FAULT_LAYERS = { ap: ["faults", "faults-inferred"] }; // the traces follow the Fault zone switch
// Fill opacity by zoom, thinner at county zoom so the era cells stay the loudest thing; from
// FULL_AT on, each zone is at its ZONES opacity (the key swatches and CSS tokens use that one).
const FULL_AT = 14;
const FILL_STOPS = { liq: [[9, 0.28], [12, 0.3]], sl: [[9, 0.2], [12, 0.34]] };
// The zoom each outline fades in at. Landslide zones are thousands of slivers on every
// slope: outlined from farther out they turn to mud, and are most of the frame's cost.
// Liquefaction zones are a few hundred broad areas, outlined from county zoom: over the dark
// era cells a tint alone does not read, so the edge carries them there.
const LINE_FROM = { liq: 8, sl: 13, ap: 8 };
// Over the dark cells (below BUILDING zoom) an outline needs a light color; over the light
// ground of building zoom, the zone's own dark line.
const LINE_LIGHT = { liq: "#6fd3e6" };
const CELLS_GONE = 14.6;
// The mask over the rest of the world: the county line is drawn from a three-mile-offshore
// boundary that is only right at county zoom, so the mask is gone by MASK_GONE.
const MASK = { opacity: 0.82, line: 0.3, held: 12, gone: 14 };
const fillId = (zone) => `zone-${zone.layer}-fill`;
const lineId = (zone) => `zone-${zone.layer}-line`;
const byZoom = (stops) => ["interpolate", ["linear"], ["zoom"], ...stops.flat()];

function fillOpacity(zone) {
  const stops = FILL_STOPS[zone.key];
  return stops ? byZoom([...stops, [FULL_AT, zone.opacity]]) : zone.opacity;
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

function addHatch(gl) {
  const add = () => gl.hasImage(HATCH.id) || gl.addImage(HATCH.id, hatchImage(HATCH), { pixelRatio: 2 });
  add();
  gl.on("styleimagemissing", (e) => e.id === HATCH.id && add());
}

// Every zone layer and the outside mask go in under `before` (the first water layer), so the
// sea and the rivers cut them; the fault traces above the roads, under `beforeLabels` (the
// first label). The mask (from `outsideUrl`, optional) lies over every zone layer.
export function addZoneLayers(gl, { url, outsideUrl, before, beforeLabels }) {
  gl.addSource(SOURCE, { type: "vector", url: pmtilesSource(url), attribution: ATTRIBUTION });
  addHatch(gl);
  const layer = (spec, at = before) => gl.addLayer({ source: SOURCE, ...spec }, at);

  for (const zone of FILL_ORDER.map((key) => SWITCHED.find((z) => z.key === key))) {
    layer({ id: fillId(zone), type: "fill", "source-layer": zone.layer,
      paint: { "fill-color": zone.fill, "fill-opacity": fillOpacity(zone), "fill-antialias": false } });
  }
  layer({ id: HATCH_LAYER, type: "fill", "source-layer": NOEVAL.layer,
    paint: { "fill-pattern": HATCH.id, "fill-opacity": 0.55 } });
  for (const zone of SWITCHED) {
    const dashed = zone.key === "ap";
    const from = LINE_FROM[zone.key];
    layer({ id: lineId(zone), type: "line", "source-layer": zone.layer, minzoom: from,
      paint: { "line-color": LINE_LIGHT[zone.key] ? byZoom([[FULL_AT, LINE_LIGHT[zone.key]], [CELLS_GONE, zone.line]]) : zone.line,
        "line-width": dashed ? 1 : 1.25,
        "line-opacity": byZoom([[from, 0], [from + 0.5, 1]]),
        ...(dashed && { "line-dasharray": [3, 2] }) } });
  }
  if (outsideUrl) addOutside(gl, outsideUrl, before);

  // Inferred traces are dashed (their own layer: a dash cannot vary by feature); older
  // Quaternary traces are at half opacity.
  const fault = (id, filter, dash) => layer({ id, type: "line", "source-layer": "faults", filter,
    layout: { "line-cap": dash ? "butt" : "round", "line-join": "round" },
    paint: {
      "line-color": MAP.ink,
      "line-width": byZoom([[8, 0.6], [12, 1], [16, 1.6]]),
      "line-opacity": ["case", [">=", ["coalesce", ["get", "age"], 0], 2], 0.5, 1],
      ...(dash && { "line-dasharray": dash }),
    } }, beforeLabels);
  const [traces, inferred] = FAULT_LAYERS.ap;
  fault(traces, ["!=", ["get", "inf"], 1]);
  fault(inferred, ["==", ["get", "inf"], 1], [4, 3]);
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

// Shows the zones whose switch is on, and the fault traces with the fault zones. The hatch
// has no switch: unmapped ground always shows.
export function showZones(gl, on) {
  const show = (id, visible) => gl.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  for (const zone of SWITCHED) {
    show(fillId(zone), !!on[zone.key]);
    show(lineId(zone), !!on[zone.key]);
    for (const id of FAULT_LAYERS[zone.key] ?? []) show(id, !!on[zone.key]);
  }
}
