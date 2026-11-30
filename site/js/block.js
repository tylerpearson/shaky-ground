// The block panel and the single-building card: what opens in the drawer when a building is
// picked. This module is the controller: it loads the block, hands the drawing to
// blockview.js / card.js, and keeps the drawer, the map and the store in step. It owns the
// store keys `block` and `building` (docs/site-modules.md).
import { h } from "./dom.js";
import { changed } from "./state.js";
import { renderCard } from "./card.js";
import { closeButton, renderBlockPanel } from "./blockview.js";

let ctx = null; // { drawer, map, data, state, bus }, set once by initBlock
let open = null; // { key, view } of the open block panel, or { key: null } for a card
let ticket = 0; // bumped on every open and close, so a slow block load cannot reopen a closed drawer
let returnFocus = null; // where focus was before the drawer took it

export function initBlock(context) {
  ctx = context;
  const { state, bus } = ctx;
  state.subscribe((s, prev) => {
    if (changed(s, prev, "building")) open?.view?.select(s.building);
  });
  // The reverse of a bar lighting the map: the building under the map pointer lights its bar.
  bus.on("hover-building", (building) => open?.view?.light(building ? [building.id] : []));
}

// Opens the panel for a block; `focus` is a building id on it. Resolves false, and changes
// nothing, when no block has that key.
export async function openBlock(key, { focus = null } = {}) {
  const { drawer, map, data, state } = ctx;
  const mine = ++ticket;
  const block = await data.block(key);
  if (!block) return false;
  if (mine !== ticket) return true; // something newer was opened or the drawer was closed

  if (open?.key === key && drawer.isOpen) { // another building on the open block
    state.set({ building: focus });
    const b = block.buildings.find((x) => x.id === focus);
    if (b) map.reveal([[b.lon, b.lat]]);
    return true;
  }

  const view = renderBlockPanel(block, {
    milestones: data.milestones,
    onClose: close,
    onPick: (b) => {
      state.set({ building: b.id });
      map.reveal([[b.lon, b.lat]]);
    },
    onLight: (ids) => map.highlight(ids),
  });
  show("block", view.node, view.title);
  open = { key, view };
  view.select(focus);
  state.set({ block: key, building: focus });
  map.reveal(block.buildings.map((b) => [b.lon, b.lat]));
  view.focus();
  return true;
}

// Opens the card for one building record that has no block.
export function openBuilding(building) {
  const { map, state } = ctx;
  const mine = ++ticket;
  const draw = (record, { focus }) => {
    const card = renderCard(record);
    show("card", h("div", { class: "card-panel" }, card, closeButton(close)), record.addr ?? "Building");
    open = { key: null, view: null };
    if (focus) card.querySelector(".panel-title").focus({ preventScroll: true });
  };
  draw(withTileFacts(building), { focus: true });
  state.set({ block: null, building: building.id });
  if (building.lon != null) map.reveal([[building.lon, building.lat]]);

  // A search record carries no height; the tiles do, once the camera has arrived.
  if (building.h == null) {
    map.gl.once("idle", () => {
      const found = withTileFacts(building);
      if (mine !== ticket || found.h == null) return;
      draw(found, { focus: ctx.drawer.el.contains(document.activeElement) });
    });
  }
}

export function close() {
  const { drawer, map, state } = ctx;
  ticket++;
  const hadFocus = drawer.el.contains(document.activeElement);
  drawer.close();
  map.highlight([]);
  open = null;
  state.set({ block: null, building: null });
  if (hadFocus && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  returnFocus = null;
}

function show(view, node, label) {
  const { drawer } = ctx;
  const active = document.activeElement;
  if (!drawer.el.contains(active) && active !== document.body) returnFocus = active;
  drawer.open(view, node, { label });
}

// The record with the height and units the loaded tiles know and the record does not.
function withTileFacts(building) {
  const tile = ctx.map.buildingById(building.id);
  if (!tile) return building;
  return { ...building, h: building.h ?? tile.h, u: building.u ?? tile.u };
}
