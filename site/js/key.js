// The key: the era ramp with its four boundary years, "No year", and the zone switches.
// The switches write `zones` in the store; the map and the URL follow from there.
import { ERAS, ZONES, UNKNOWN_LABEL } from "./era.js";
import { h } from "./dom.js";
import { changed } from "./state.js";

const SWITCHED = ZONES.filter((zone) => zone.fill);
const NOEVAL = ZONES.find((zone) => !zone.fill);
const ERA_WORDS = `Buildings by year built, darkest oldest: ${ERAS.map((era) => era.label).join(", ")}`;

// Five joined swatches; each year is the last of the era to its left, centered on the joint.
function ramp() {
  return h("div", { class: "ramp", role: "img", "aria-label": ERA_WORDS },
    h("span", { class: "ramp-swatches" }, ERAS.map((era) => h("i", { style: `background:${era.color}` }))),
    h("span", { class: "ramp-ticks axis" }, ERAS.slice(0, -1).map((era, i) => h("span", { style: `--i:${i + 1}` }, era.to))));
}

// The compact ramp that sits on the map on the phone, where the key is below the fold.
export function renderRamp(root) {
  root.replaceChildren(ramp());
}

export function renderKey(root, store) {
  const zoneSwitch = (zone) => h("button", {
    type: "button", role: "switch", class: "key-row zone-switch", "data-zone": zone.key,
    onclick: () => {
      const zones = store.get().zones;
      store.set({ zones: { ...zones, [zone.key]: !zones[zone.key] } });
    },
  }, h("i", { class: "swatch", "data-zone": zone.key }), zone.label);
  const switches = SWITCHED.map(zoneSwitch);
  const plain = (swatch, label, wide) => h("li", { class: wide && "wide" }, h("span", { class: "key-row" }, swatch, label));

  root.replaceChildren(
    ramp(),
    h("ul", { class: "key-rows" },
      plain(h("i", { class: "swatch", "data-zone": "none" }), UNKNOWN_LABEL, true),
      switches.map((button) => h("li", {}, button)),
      plain(h("i", { class: "swatch", "data-hatch": true }), NOEVAL.label)));

  const sync = (state, prev) => {
    if (!changed(state, prev, "zones")) return;
    switches.forEach((button) => button.setAttribute("aria-checked", String(!!state.zones[button.dataset.zone])));
  };
  sync(store.get());
  store.subscribe(sync);
}
