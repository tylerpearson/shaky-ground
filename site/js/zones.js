// The ground: state hazard zones under the buildings, the hatch for ground the state has
// not mapped, and the fault traces. Colors come from era.js; the look is docs/design.md
// section 6. One set of layers serves every zoom.
import { ZONES, HATCH, MAP } from "./era.js";
import { pmtilesSource } from "./tiles.js";

const SOURCE = "zones";
// The citations CGS requires for modified data, and the faults credit, from
// data/raw/zones/sources.json.
const ATTRIBUTION = [
  "Modified from California Geological Survey, Webservice of Official Map of Seismic Hazard Zones (2026)",
  "Modified from California Geological Survey, Web Service of Official Maps of Alquist-Priolo Earthquake Fault Zones (2026)",
  "U.S. Geological Survey and California Geological Survey, Quaternary fault and fold database for the United States",
].join("; ");
const SWITCHED = ZONES.filter((zone) => zone.fill); // liq, sl, ap: the zones with a switch
const NOEVAL = ZONES.find((zone) => !zone.fill);
const FILL_ORDER = ["ap", "liq", "sl"]; // bottom to top: the gray fault-zone wash lies under the two colors
const HATCH_LAYER = "zone-ne-hatch";
// The zoom each outline fades in at. Landslide zones are thousands of slivers on every
// slope: outlined from farther out they turn to mud, and are most of the frame's cost.
const LINE_FROM = { liq: 8, sl: 12, ap: 8 };
const fillId = (zone) => `zone-${zone.layer}-fill`;
const lineId = (zone) => `zone-${zone.layer}-line`;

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

// Fills and hatch go in under `beforeWater`, so the sea and the rivers cut them; outlines
// under `beforeRoads`, so the street grid is cut out of every zone; the fault traces above
// the roads, under the first label.
export function addZoneLayers(gl, { url, beforeWater, beforeRoads }) {
  const beforeLabels = gl.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
  gl.addSource(SOURCE, { type: "vector", url: pmtilesSource(url), attribution: ATTRIBUTION });
  addHatch(gl);
  const layer = (spec, before) => gl.addLayer({ source: SOURCE, ...spec }, before);

  for (const zone of FILL_ORDER.map((key) => SWITCHED.find((z) => z.key === key))) {
    layer({ id: fillId(zone), type: "fill", "source-layer": zone.layer,
      paint: { "fill-color": zone.fill, "fill-opacity": zone.opacity, "fill-antialias": false } }, beforeWater);
  }
  layer({ id: HATCH_LAYER, type: "fill", "source-layer": NOEVAL.layer,
    paint: { "fill-pattern": HATCH.id, "fill-opacity": 0.55 } }, beforeWater);
  for (const zone of SWITCHED) {
    const dashed = zone.key === "ap";
    const from = LINE_FROM[zone.key];
    layer({ id: lineId(zone), type: "line", "source-layer": zone.layer, minzoom: from,
      paint: { "line-color": zone.line, "line-width": dashed ? 1 : 1.25,
        "line-opacity": ["interpolate", ["linear"], ["zoom"], from, 0, from + 0.5, 1],
        ...(dashed && { "line-dasharray": [3, 2] }) } }, beforeRoads);
  }

  // Inferred traces are dashed (their own layer: a dash cannot vary by feature); older
  // Quaternary traces are at half opacity.
  const fault = (id, filter, dash) => layer({ id, type: "line", "source-layer": "faults", filter,
    layout: { "line-cap": dash ? "butt" : "round", "line-join": "round" },
    paint: {
      "line-color": MAP.ink,
      "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 12, 1, 16, 1.6],
      "line-opacity": ["case", [">=", ["coalesce", ["get", "age"], 0], 2], 0.5, 1],
      ...(dash && { "line-dasharray": dash }),
    } }, beforeLabels);
  fault("faults", ["!=", ["get", "inf"], 1]);
  fault("faults-inferred", ["==", ["get", "inf"], 1], [4, 3]);
}

// Shows the zones whose switch is on. The hatch has no switch: unmapped ground always shows.
export function showZones(gl, on) {
  const show = (id, visible) => gl.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
  for (const zone of SWITCHED) {
    show(fillId(zone), !!on[zone.key]);
    show(lineId(zone), !!on[zone.key]);
  }
}
