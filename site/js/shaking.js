// The shaking the 1994 Northridge mainshock brought: the USGS ShakeMap intensity contours
// (docs/architecture.md, shakemap-northridge.json), labelled along the lines in the USGS
// perceived-shaking words. Hidden until the replay's Northridge mode shows them. The lines
// lie on the ground with the fault traces; their labels sit under the quake marks. The look
// is docs/design.md section 7.
import { MAP } from "./era.js";
import { addGeoJSONSource } from "./tiles.js";

const SOURCE = "shaking";
const CASING = "shaking-casing"; // the ground color under the ink line, so it reads over dark cells
const LINE = "shaking-line";
const LABEL = "shaking-label";
const CASING_OPACITY = 0.9;
const FADE_MS = 600;
const SPACING_PX = 520; // one label for about every half screen of line
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// A missing `url` adds nothing; a missing file leaves the layers empty. The lines go in
// under `beforeLabels` (the first label), the labels under `before`. A line is drawn into
// the terrain's own textures, and one above the buildings would make MapLibre draw those a
// second time on every frame of the replay.
export function addShakingLayers(gl, { url, beforeLabels, before }) {
  if (!url) return;
  addGeoJSONSource(gl, SOURCE, url, "USGS ShakeMap");
  const fade = { duration: reducedMotion() ? 0 : FADE_MS, delay: 0 };
  const line = (id, color, width) => gl.addLayer({ id, type: "line", source: SOURCE,
    layout: { visibility: "none", "line-join": "round", "line-cap": "round" },
    paint: { "line-color": color, "line-width": width, "line-opacity": 0, "line-opacity-transition": fade } }, beforeLabels);
  line(CASING, MAP.ground, 5.5);
  line(LINE, MAP.ink, 2);
  gl.addLayer({ id: LABEL, type: "symbol", source: SOURCE,
    layout: {
      visibility: "none",
      "symbol-placement": "line",
      "symbol-spacing": SPACING_PX,
      "text-field": ["concat", ["get", "shaking"], " shaking"],
      "text-font": ["Noto Sans Regular"],
      "text-size": 12,
      "text-max-angle": 30,
      "text-pitch-alignment": "viewport", // upright to the reader under the replay's pitched camera
      "text-padding": 8,
    },
    paint: {
      "text-color": MAP.ink, "text-halo-color": MAP.ground, "text-halo-width": 1.5,
      "text-opacity": 0, "text-opacity-transition": fade,
    } }, before);
  if (wanted) showShaking(gl, true); // asked for before the layers were here
}

// Fades the contours in or out. Hidden contours leave the layout too, so their labels never
// push a street or place name aside. Asked before the layers are added, the wish is kept and
// addShakingLayers applies it.
let hiding = 0;
let wanted = false;
export function showShaking(gl, on) {
  wanted = on;
  if (!gl.getLayer(LINE)) return;
  clearTimeout(hiding);
  const layers = [[CASING, "line-opacity", CASING_OPACITY], [LINE, "line-opacity", 1], [LABEL, "text-opacity", 1]];
  if (on) {
    for (const [id, opacity, shown] of layers) {
      gl.setLayoutProperty(id, "visibility", "visible");
      gl.setPaintProperty(id, opacity, shown);
    }
    return;
  }
  for (const [id, opacity] of layers) gl.setPaintProperty(id, opacity, 0);
  hiding = setTimeout(() => layers.forEach(([id]) => gl.setLayoutProperty(id, "visibility", "none")),
    reducedMotion() ? 0 : FADE_MS);
}
