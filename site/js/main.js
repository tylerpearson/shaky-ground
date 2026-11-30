// Wiring. Loads the data, builds the store, the bus and the map, hands each module its
// root, and holds the rules that belong to no single module: how a picked building becomes
// an open panel, and how the URL restores a view, on load and on Back and Forward.
// Interfaces: docs/site-modules.md.
import { createBus } from "./bus.js";
import { changed, createStore, formatCamera, parseHash, syncHash } from "./state.js";
import { loadData, TILES } from "./data.js";
import { createMapView, firstCamera } from "./map.js";
import { createDrawer } from "./drawer.js";
import { renderKey, renderRamp } from "./key.js";
import { createTip, buildingTip, cellTip } from "./tip.js";
import { initReplay } from "./replay.js";
import { initBlock, openBlock, openBuilding, close, selectedBuilding } from "./block.js";
import { initSearch } from "./search.js";
import { placeName } from "./card.js";
import { renderRail } from "./rail.js";
import { h } from "./dom.js";

const DEFAULTS = {
  camera: null,
  zones: { liq: true, sl: true, ap: true },
  block: null,
  building: null,
  t: null,
  playing: false,
  northridge: false,
};
const $ = (selector) => document.querySelector(selector);

// The px an overlay takes from the left of a frame: none when it does not lie over it (the
// key sits over the map's corner on the desktop and under the map on the phone).
function overlapFromLeft(overlay, frame) {
  const o = overlay.getBoundingClientRect();
  const f = frame.getBoundingClientRect();
  const over = o.bottom > f.top && o.top < f.bottom && o.right > f.left && o.left < f.right;
  return over ? o.right - f.left : 0;
}

async function start() {
  const url = parseHash(location.hash);
  const state = createStore({
    ...DEFAULTS, camera: url.camera ?? null, ...(url.zones && { zones: url.zones }), ...(url.t != null && { t: url.t }),
    northridge: !!url.northridge,
  });
  const bus = createBus();
  const drawer = createDrawer($("#drawer"), { frame: $(".map-frame") });
  const loading = loadData();

  // The map starts on its tiles while the JSON loads.
  const map = openMap($("#map"), {
    tiles: TILES, camera: url.camera, covered: () => ({ bottom: drawer.covers, left: overlapFromLeft($("#key"), $("#map")) }),
  });
  if (!map) {
    loading.then((data) => renderRail($("#rail-body"), data.meta, data.milestones), noData);
    return;
  }
  map.render(state.get());
  state.subscribe((s) => map.render(s));
  map.on("camera", (camera) => state.set({ camera }));
  // The hash the page last applied or wrote itself; see follow below.
  let applied = location.hash;
  const hash = syncHash(state, DEFAULTS, { onWrite: (written) => (applied = written) });

  renderKey($("#key"), state);
  renderRamp($("#map-ramp"));

  const tip = createTip($("#map-tip"));
  map.on("point", (point) => tip.move(point));
  map.on("hover", (target) => {
    if (!target) tip.hide();
    else tip.show(target.type === "building" ? buildingTip(target.building) : cellTip(target.cell));
    bus.emit("hover-building", target?.building ?? null);
  });
  map.on("pick", (building) => (building ? bus.emit("select-building", building) : bus.emit("deselect")));

  let data;
  try {
    data = await loading;
  } catch {
    noData();
    return;
  }

  initBlock({ drawer, map, data, state, bus });
  bus.on("select-building", openSelection);
  bus.on("select-block", ({ key, focus }) => openBlock(key, { focus }));
  bus.on("deselect", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && drawer.isOpen && !e.defaultPrevented) bus.emit("deselect");
  });

  // The field mirrors the selection, however it was made.
  const search = initSearch({ input: $("#q"), list: $("#q-list"), data, onPick: (building) => bus.emit("select-building", building) });
  state.subscribe((s, prev) => {
    if (!changed(s, prev, "building")) return;
    const b = selectedBuilding();
    search.show(b?.addr ? placeName(b) : null);
  });

  renderRail($("#rail-body"), data.meta, data.milestones);
  initReplay({ map, root: $("#band"), data, state, bus });

  // The URL is navigable: Back and Forward (and an edited hash) re-apply it. A traversal
  // fires both popstate and hashchange, and applying the hash a second time would snap the
  // camera back and cancel the flight the first started, so a hash is applied once: only
  // when it differs from the one the page last applied or wrote. A hash that names an
  // element (the skip link's #map) is a jump within the page, not a view to restore.
  const follow = () => {
    if (location.hash === applied || document.getElementById(location.hash.slice(1))) return;
    applied = location.hash;
    hash.quietly(() => applyUrl(parseHash(applied), { map, state }));
  };
  addEventListener("popstate", follow);
  addEventListener("hashchange", follow);
  hash.quietly(() => restoreSelection(url, map));
}

// A browser without WebGL cannot draw the map. The rail's numbers stand without it; the
// search, the key and the replay only act on the map, so app.css takes them away.
function openMap(container, options) {
  try {
    return createMapView(container, options);
  } catch {
    container.replaceChildren(h("p", { class: "map-off" }, "This map needs WebGL, which this browser has turned off."));
    document.body.dataset.nomap = "";
    return null;
  }
}

// Without its first data (meta, the search index, the milestones) the page has nothing to say
// beside the map: one sentence and a way to try again.
function noData() {
  document.body.dataset.nodata = "";
  $("#rail-body").replaceChildren(
    h("p", {}, "The building data did not load.",
      h("button", { type: "button", onclick: () => location.reload() }, "Reload")));
}

// A building with a block opens the block around it; one without opens its own card.
// `frame: false` leaves the camera where it is.
async function openSelection(building, { frame = true } = {}) {
  if (building.blk && await openBlock(building.blk, { focus: building.id, frame })) return;
  openBuilding(building, { frame });
}

// The block or building the URL names; true when it opened one. A URL that names a camera
// lands on it: the panel opens without framing its buildings. A building the named block
// does not hold (a block key from an older build, or none) is looked up in the tiles, so it
// waits for the map to finish drawing the view the URL also named. A map that has nothing
// left to draw (Back to an entry with the same camera) never goes idle again: no wait then.
async function restoreSelection({ camera, block, building }, map) {
  const frame = !camera;
  if (block && await openBlock(block, { focus: building ?? null, frame })) return true;
  if (building == null) return false;
  await map.ready;
  if (!map.gl.loaded()) await map.gl.once("idle");
  const found = map.buildingById(building);
  if (found) await openSelection(found, { frame });
  return !!found;
}

// A hash reached by Back, Forward or an edit: the camera jumps (when the URL's view, the
// first-load one when it names none, is not the one shown), the zones, the playhead and the
// Northridge mode follow, and the drawer opens, changes or closes to match.
async function applyUrl(url, { map, state }) {
  const here = state.get().camera;
  const camera = url.camera ?? firstCamera();
  if (!here || formatCamera(camera) !== formatCamera(here)) map.flyTo(camera, { duration: 0 });
  state.set({ zones: url.zones ?? DEFAULTS.zones, t: url.t ?? null, northridge: !!url.northridge });
  const { block, building } = state.get();
  if ((url.block ?? null) === block && (url.building ?? null) === building) return;
  if (!(await restoreSelection(url, map))) close();
}

start();
