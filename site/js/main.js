// Wiring. Loads the data, builds the store, the bus and the map, hands each module its
// root, and holds the two rules that belong to no single module: how a picked building
// becomes an open panel, and how the URL restores a view. Interfaces: docs/site-modules.md.
import { createBus } from "./bus.js";
import { createStore, parseHash, syncHash } from "./state.js";
import { loadData, TILES } from "./data.js";
import { createMapView } from "./map.js";
import { createDrawer } from "./drawer.js";
import { renderKey, renderRamp } from "./key.js";
import { createTip, buildingTip, cellTip } from "./tip.js";
import { initReplay } from "./replay.js";
import { initBlock, openBlock, openBuilding, close } from "./block.js";
import { initSearch } from "./search.js";
import { renderRail } from "./rail.js";
import { h } from "./dom.js";

const DEFAULTS = {
  camera: null,
  zones: { liq: true, sl: true, ap: true },
  block: null,
  building: null,
  t: null,
  playing: false,
};
const $ = (selector) => document.querySelector(selector);

async function start() {
  const url = parseHash(location.hash);
  const state = createStore({ ...DEFAULTS, ...(url.zones && { zones: url.zones }), ...(url.t != null && { t: url.t }) });
  const bus = createBus();
  const drawer = createDrawer($("#drawer"));
  const loading = loadData();

  // The map starts on its tiles while the JSON loads.
  const map = openMap($("#map"), {
    tiles: TILES, camera: url.camera, covered: () => ({ bottom: drawer.covers }),
  });
  if (!map) return loading.then((data) => renderRail($("#rail-body"), data.meta, data.milestones));
  map.render(state.get());
  state.subscribe((s) => map.render(s));
  map.on("camera", (camera) => state.set({ camera }));
  syncHash(state, DEFAULTS);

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

  const data = await loading;

  // A building with a block opens the block around it; one without opens its own card.
  initBlock({ drawer, map, data, state, bus });
  const select = async (building) => {
    if (building.blk && await openBlock(building.blk, { focus: building.id })) return;
    openBuilding(building);
  };
  bus.on("select-building", select);
  bus.on("select-block", ({ key, focus }) => openBlock(key, { focus }));
  bus.on("deselect", close);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && drawer.isOpen && !e.defaultPrevented) bus.emit("deselect");
  });

  initSearch({ input: $("#q"), list: $("#q-list"), data, onPick: (building) => bus.emit("select-building", building) });
  renderRail($("#rail-body"), data.meta, data.milestones);
  initReplay({ map, root: $("#band"), data, state, bus });

  restoreSelection(url, map);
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

// The block or building the URL names. A building outside any block is only in the tiles,
// so it waits for the map to finish drawing the view the URL also named.
async function restoreSelection({ block, building }, map) {
  if (block && await openBlock(block, { focus: building })) return;
  if (building == null) return;
  await map.ready;
  await map.gl.once("idle");
  const found = map.buildingById(building);
  if (found) openBuilding(found);
}

start();
