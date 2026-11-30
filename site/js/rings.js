// Ink rings on the roofs of marked buildings: a heavy one on the selected building, light
// ones on the buildings lit from the panel. They are drawn over the map, not in it: a line
// in the map lies on the ground, where the walls and the neighbours hide it at any pitch
// (and MapLibre drapes it under the buildings when terrain is on). A building keeps its
// color; the ring sits at the middle of its roof and stays there as the camera moves.
//   createRoofRings(gl, { depth, drawn })
//     depth()     camera to the center of the view, in px
//     drawn(h)    the height in meters a building of height h is drawn at now
//   rings.select(building)   { id, lon, lat, h } of the selected building, or null
//   rings.light(buildings)   the lit ones; [] clears
import { h } from "./dom.js";

const RAD = Math.PI / 180;
const M_PER_DEGREE = 111320; // of latitude, and of longitude at the equator
const STEP_M = 10; // the sideways step that measures the scale at a point
const EDGE_PX = 24; // a ring this far outside the map is not drawn

export function createRoofRings(gl, { depth, drawn }) {
  const layer = h("div", { class: "roof-rings", "aria-hidden": "true" });
  gl.getCanvasContainer().append(layer);
  let selected = null;
  let lit = [];
  let rings = []; // { el, building } of every ring drawn

  function place() {
    const box = gl.getContainer();
    for (const { el, building } of rings) {
      const p = roofPoint(gl, building, drawn(building.h ?? 0), depth());
      const inside = p && p.x > -EDGE_PX && p.y > -EDGE_PX && p.x < box.clientWidth + EDGE_PX && p.y < box.clientHeight + EDGE_PX;
      el.hidden = !inside;
      if (inside) el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
  }

  function draw() {
    const ring = (building, kind) => ({ el: h("i", { class: `roof-ring ${kind}` }), building });
    const located = (b) => b?.lon != null && b.lat != null;
    rings = [
      ...lit.filter((b) => located(b) && b.id !== selected?.id).map((b) => ring(b, "lit")),
      ...(located(selected) ? [ring(selected, "selected")] : []),
    ];
    layer.replaceChildren(...rings.map((r) => r.el));
    place();
  }

  gl.on("render", () => rings.length && place());

  return {
    select(building) {
      selected = building ?? null;
      draw();
    },
    light(buildings) {
      if (!buildings.length && !lit.length) return;
      lit = buildings;
      draw();
    },
  };
}

// Where a point `height` meters above the ground at a building falls on the map, in px, or
// null when it is behind the camera. project() knows the ground (and the terrain under it);
// the rise comes from the camera, a pinhole `depth` px from the view's center, looking down
// at the map's pitch.
function roofPoint(gl, { lon, lat }, height, depth) {
  const ground = gl.project([lon, lat]);
  if (!(height > 0)) return ground;
  // Pixels per meter at this point: a step to the camera's right stays at the same depth.
  const right = (gl.getBearing() + 90) * RAD;
  const side = gl.project([
    lon + (STEP_M * Math.sin(right)) / (M_PER_DEGREE * Math.cos(lat * RAD)),
    lat + (STEP_M * Math.cos(right)) / M_PER_DEGREE,
  ]);
  const rise = (height * Math.hypot(side.x - ground.x, side.y - ground.y)) / STEP_M;
  const pitch = gl.getPitch() * RAD;
  const near = depth - rise * Math.cos(pitch); // the roof is nearer the camera than its ground
  if (!(near > 0)) return null;
  const box = gl.getContainer();
  const cx = box.clientWidth / 2;
  const cy = box.clientHeight / 2;
  return {
    x: cx + ((ground.x - cx) * depth) / near,
    y: cy + ((ground.y - cy - rise * Math.sin(pitch)) * depth) / near,
  };
}
