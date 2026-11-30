// The block panel and the single-building card: what opens in the drawer when a building is
// picked. This module is the controller: it loads the block, hands the drawing to
// blockview.js / card.js, and keeps the drawer, the map and the store in step. It owns the
// store keys `block` and `building` (docs/site-modules.md).
import { h } from "./dom.js";
import { changed } from "./state.js";
import { renderCard } from "./card.js";
import { closeButton, renderBlockPanel } from "./blockview.js";

let ctx = null; // { drawer, map, data, state, bus }, set once by initBlock
let open = null; // { key, view, buildings } of the open block panel, or { key: null, buildings: [record] } for a card
let ticket = 0; // bumped on every open and close, so a slow block load cannot reopen a closed drawer
let opener = null; // where focus was when the drawer opened
let openedByKey = false; // the drawer was opened from the keyboard
let lastInput = null; // "key" or "pointer": how the reader last acted
const places = new Map(); // building id -> { addr, city } a record of it arrived with

export function initBlock(context) {
  ctx = context;
  const { state, bus } = ctx;
  state.subscribe((s, prev) => {
    if (!changed(s, prev, "building")) return;
    open?.view?.select(s.building);
    ringSelected();
  });
  // The reverse of a bar lighting the map: the building under the map pointer lights its bar.
  bus.on("hover-building", (building) => open?.view?.light(building ? [building.id] : []));
  document.addEventListener("keydown", () => (lastInput = "key"), true);
  document.addEventListener("pointerdown", () => (lastInput = "pointer"), true);
}

// The record of the selected building, from the open block or card, or null.
export function selectedBuilding() {
  const id = ctx?.state.get().building;
  return open?.buildings.find((b) => b.id === id) ?? null;
}

// The map rings the selected building's roof: called when the selection changes, and when
// the record behind an unchanged selection does.
const ringSelected = () => ctx.map.select(selectedBuilding());

// Opens the panel for a block; `focus` is a building id on it. `frame: false` leaves the
// camera where it is. Resolves false, and changes nothing, when no block has that key.
export async function openBlock(key, { focus = null, frame = true } = {}) {
  const { drawer, map, data, state } = ctx;
  const mine = ++ticket;
  const block = await data.block(key);
  if (!block) return false;
  if (mine !== ticket) return true; // something newer was opened or the drawer was closed

  if (open?.key === key && drawer.isOpen) { // another building on the open block, already framed
    state.set({ building: focus });
    return true;
  }

  const view = renderBlockPanel(block, {
    milestones: data.milestones,
    onClose: close,
    onPick: (b) => state.set({ building: b.id }),
    onLight: (ids) => map.highlight(block.buildings.filter((b) => ids.includes(b.id))),
  });
  show("block", view.node, view.title);
  open = { key, view, buildings: block.buildings };
  view.select(focus);
  state.set({ block: key, building: focus });
  ringSelected();
  if (frame) map.reveal(block.buildings.map((b) => [b.lon, b.lat, b.h ?? 0]));
  view.focus();
  return true;
}

// Opens the card for one building record that has no block; `frame` as in openBlock.
export function openBuilding(building, { frame = true } = {}) {
  const { map, state } = ctx;
  const mine = ++ticket;
  building = withPlace(building);
  const draw = (record, { focus }) => {
    const card = renderCard(record);
    show("card", h("div", { class: "card-panel" }, card, closeButton(close)), record.addr ?? "Building");
    open = { key: null, view: null, buildings: [record] };
    if (focus) card.querySelector(".panel-title").focus({ preventScroll: true });
  };
  draw(withTileFacts(building), { focus: true });
  state.set({ block: null, building: building.id });
  ringSelected();
  if (frame && building.lon != null) map.reveal([[building.lon, building.lat, building.h ?? 0]]);

  // A search record carries no height; the tiles do, once the camera has arrived.
  if (building.h == null) {
    map.gl.once("idle", () => {
      const found = withTileFacts(building);
      if (mine !== ticket || found.h == null) return;
      draw(found, { focus: ctx.drawer.el.contains(document.activeElement) });
      ringSelected();
    });
  }
}

// Focus never drops to the page: it goes back to whatever opened the panel when the panel was
// opened or closed from the keyboard, and to the map otherwise.
export function close() {
  const { drawer, map, state } = ctx;
  ticket++;
  const hadFocus = drawer.el.contains(document.activeElement);
  const byKey = openedByKey || lastInput === "key";
  drawer.close();
  map.highlight([]);
  open = null;
  state.set({ block: null, building: null });
  if (hadFocus) {
    const target = byKey && opener?.isConnected ? opener : map.gl.getCanvas(); // the map's own tab stop, in #map
    target.focus({ preventScroll: true });
  }
  opener = null;
}

function show(view, node, label) {
  const { drawer } = ctx;
  const active = document.activeElement;
  if (!drawer.isOpen) {
    opener = active && active !== document.body && !drawer.el.contains(active) ? active : null;
    openedByKey = lastInput === "key";
  }
  drawer.open(view, node, { label });
}

// The record with the address and city an earlier record of the same building carried: a
// search hit has the city, the map tiles that a URL reopens it from do not.
function withPlace(building) {
  const known = places.get(building.id);
  const record = { ...building, addr: building.addr ?? known?.addr, city: building.city ?? known?.city };
  if (record.addr != null || record.city != null) places.set(building.id, { addr: record.addr, city: record.city });
  return record;
}

// The record with the height and units the loaded tiles know and the record does not.
function withTileFacts(building) {
  const tile = ctx.map.buildingById(building.id);
  if (!tile) return building;
  return { ...building, h: building.h ?? tile.h, u: building.u ?? tile.u, ry: building.ry ?? tile.ry };
}
