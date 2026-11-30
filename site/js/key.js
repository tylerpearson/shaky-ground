// The key, in two titled groups: "Year built" (the era ramp with its four boundary years and
// the detached "No year" swatch) and "Hazard zones" (the three zone switches and the "Not
// evaluated" entry). The switches write `zones` in the store; the map and the URL follow
// from there. The Fault zone switch also shows and hides the fault traces, so its swatch
// carries a trace line.
import { ERAS, ZONES, UNKNOWN_LABEL } from "./era.js";
import { h } from "./dom.js";
import { changed } from "./state.js";

const SWITCHED = ZONES.filter((zone) => zone.fill);
const NOEVAL = ZONES.find((zone) => !zone.fill);
const ERA_WORDS = `Darkest oldest: ${ERAS.map((era) => era.label).join(", ")}; ${UNKNOWN_LABEL}`;

const group = (className, title, ...body) =>
  h("div", { class: `key-group ${className}` }, h("h2", { class: "key-title" }, title), body);

// Five joined swatches, each year the last of the era to its left, centered on the joint;
// then "No year" apart from the ramp, its label on the tick line.
function yearBuilt() {
  return group("key-era", "Year built",
    h("div", { class: "ramp", role: "img", "aria-label": ERA_WORDS },
      h("span", { class: "ramp-swatches" }, ERAS.map((era) => h("i", { style: `background:${era.color}` }))),
      h("i", { class: "ramp-none" }),
      h("span", { class: "ramp-ticks axis" }, ERAS.slice(0, -1).map((era, i) => h("span", { style: `--i:${i + 1}` }, era.to))),
      h("span", { class: "ramp-none-label axis" }, UNKNOWN_LABEL)));
}

// The compact year group that sits on the map on the phone, where the key is below the fold.
export function renderRamp(root) {
  root.replaceChildren(yearBuilt());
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

  root.replaceChildren(
    yearBuilt(),
    group("key-zones", "Hazard zones",
      h("ul", { class: "key-rows" },
        switches.map((button) => h("li", {}, button)),
        h("li", {}, h("span", { class: "key-row" }, h("i", { class: "swatch", "data-hatch": true }), NOEVAL.label)))));

  const sync = (state, prev) => {
    if (!changed(state, prev, "zones")) return;
    switches.forEach((button) => button.setAttribute("aria-checked", String(!!state.zones[button.dataset.zone])));
  };
  sync(store.get());
  store.subscribe(sync);
}
