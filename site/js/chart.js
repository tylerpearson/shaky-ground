// The rail's two charts, drawn from meta.json: building footprints by era with the share of
// each era in each zone, and the zone shares by place (the assessor's situs city). Both use
// one cell: the share as a whole percent on the zone's color, stronger the larger the share
// (design.md section 8). "Not evaluated" is always drawn as the hatch, never as an empty
// (clean-looking) cell. Each chart is one figure for a screen reader: the era chart reads as
// a list, the place table as a table; neither is a row of tab stops.
import { ERAS, ZONES, UNKNOWN, UNKNOWN_LABEL } from "./era.js";
import { h } from "./dom.js";
import { count, compactCount } from "./format.js";
import { createTip } from "./tip.js";

const BAR_MAX = 120; // px, the tallest era column
const PLACE_ROWS = 10;
const PLACE_SCALE_MIN = 1000; // places smaller than this do not set a column's color scale
// Era colors too light to hold 3:1 against the ground; they get the edge line (rail.css).
const LIGHT = new Set([ERAS[ERAS.length - 1].color, UNKNOWN]);
// `label` heads a chart row or column; `name` is the zone said as a place, for tooltips.
const ZONE_NAMES = { liq: "Liquefaction zone", sl: "Landslide zone", ap: "Fault zone", ne: "Not evaluated" };
const ZONE_ROWS = ZONES.map((zone) => ({ ...zone, name: ZONE_NAMES[zone.key] }));
const NOEVAL = ZONES.find((zone) => zone.key === "ne");

// A share as a whole percent, without rounding a few buildings away: "<1%", ">99%".
export function share(n, of) {
  if (!of || !n) return "0%";
  const p = n / of;
  if (p < 0.005) return "<1%";
  if (p > 0.995 && n < of) return ">99%";
  return `${Math.round(p * 100)}%`;
}

const ratio = (n, of) => (of ? n / of : 0);

// One tinted cell. `strength` is 0..1 of the largest share around it. `spoken`, when given,
// replaces the visible number for a screen reader as one run of text.
function zoneCell(tag, zone, n, of, strength, { place = "", spoken, ...extra } = {}) {
  const hatch = zone.key === "ne";
  const alpha = hatch ? 1 : zone.opacity * (0.25 + 0.75 * Math.min(strength, 1));
  return h(tag, { class: "zc", "data-zone": zone.key, style: `--a:${alpha.toFixed(3)};${place}`, ...extra },
    h("span", { "aria-hidden": spoken ? "true" : null }, share(n, of)),
    spoken && h("span", { class: "sr-only" }, spoken));
}

// Exact numbers for one group of buildings, for the tooltip.
function detail(title, n, zones) {
  return h("div", {},
    h("p", { class: "tip-title" }, title),
    h("p", {}, `${count(n)} building footprints`),
    h("dl", { class: "tip-counts rail-tip-counts" },
      ZONE_ROWS.map((zone) => [
        h("dt", {}, h("i", { class: "swatch", "data-zone": zone.key, "data-hatch": zone.key === "ne" || null }), h("span", {}, zone.name)),
        h("dd", {}, `${count(zones[zone.key])} · ${share(zones[zone.key], n)}`)])));
}

// Words for a screen reader, the same numbers as the tooltip.
const summary = (title, n, zones) =>
  `${title}: ${count(n)} building footprints. ${ZONE_ROWS.map((zone) => `${zone.name} ${share(zones[zone.key], n)}`).join(", ")}.`;

// Shows the tooltip for whichever [data-i] the pointer is on. Pointer only: the same numbers
// are in the figure's text for a screen reader.
function wireTip(figure, tipEl, contentOf) {
  const tip = createTip(tipEl);
  let current = null;
  const at = (target, point) => {
    const i = target?.closest("[data-i]")?.dataset.i;
    if (i == null) {
      current = null;
      tip.hide();
      return;
    }
    if (i !== current) {
      current = i;
      tip.show(contentOf(i), point);
    } else tip.move(point);
  };
  const local = (e) => {
    const box = figure.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  figure.addEventListener("pointermove", (e) => at(e.target, local(e)));
  figure.addEventListener("pointerdown", (e) => at(e.target, local(e)));
  figure.addEventListener("pointerleave", () => at(null));
}

// ---------- By era ----------

export function eraChart(meta) {
  // The No year column: every building minus the dated ones, zone by zone.
  const dated = (key) => meta.eraZones.reduce((sum, row) => sum + row[key], 0);
  const columns = [
    ...meta.eraZones.map((row) => ({ ...row, label: ERAS[row.era].label, color: ERAS[row.era].color })),
    {
      n: meta.eraUnknown, label: UNKNOWN_LABEL, color: UNKNOWN, unknown: true,
      ...Object.fromEntries(ZONES.map((zone) => [zone.key, meta.zones[zone.key] - dated(zone.key)])),
    },
  ];
  const tallest = Math.max(...columns.map((c) => c.n));
  // Grid columns: 1 the row labels, 2-6 the eras, 7 the break, 8 No year.
  const col = (i) => (columns[i].unknown ? "8" : String(i + 2));

  const bars = columns.map((c, i) => h("div", { class: "era-col", "data-i": i, style: `grid-area:1/${col(i)}` },
    h("span", { class: "axis era-count" }, compactCount(c.n)),
    h("i", {
      class: "era-bar", "data-light": LIGHT.has(c.color) || null,
      style: `height:${Math.max(1, Math.round((c.n / tallest) * BAR_MAX))}px;background:${c.color}`,
    })));

  // The ground line, with each boundary year at the joint to the right of its era.
  const axis = columns.map((c, i) => h("div", { class: "era-axis axis", style: `grid-area:2/${col(i)}` },
    c.unknown ? h("span", { class: "era-none-label" }, UNKNOWN_LABEL)
      : i < ERAS.length - 1 ? h("span", { class: "era-tick" }, ERAS[i].to) : null));

  const rows = ZONE_ROWS.map((zone, r) => {
    const shares = columns.map((c) => ratio(c[zone.key], c.n));
    const largest = Math.max(...shares) || 1;
    return [
      h("span", { class: "axis era-row-label", style: `grid-area:${r + 3}/1` }, zone.label),
      columns.map((c, i) => zoneCell("div", zone, c[zone.key], c.n, shares[i] / largest,
        { place: `grid-area:${r + 3}/${col(i)}`, "data-i": i })),
    ];
  });

  const tipEl = h("div", { class: "tip", hidden: true, "aria-hidden": "true" });
  // The grid is drawn for the eye; a screen reader gets the same numbers as one list.
  const figure = h("figure", { class: "chart era-chart" },
    h("ul", { class: "sr-only" }, columns.map((c) => h("li", {}, summary(c.label, c.n, c)))),
    h("div", { class: "era-grid", "aria-hidden": "true" }, bars, axis, rows),
    tipEl);
  wireTip(figure, tipEl, (i) => detail(columns[i].label, columns[i].n, columns[i]));
  return figure;
}

// ---------- By place ----------

// The table, and the button that shows every place or the top ten. The button belongs in
// the section's heading line (rail.js) so it can be reached with the list open or closed.
export function placeTable(meta) {
  const places = meta.byCity;
  const scale = Object.fromEntries(ZONES.map((zone) => {
    const big = places.filter((p) => p.n >= PLACE_SCALE_MIN).map((p) => ratio(p[zone.key], p.n));
    return [zone.key, Math.max(...big, 0) || 1];
  }));
  const shown = ZONE_ROWS.filter((zone) => zone.key !== "ne");

  const row = (place, i) => {
    const ne = ratio(place.ne, place.n);
    return h("tr", { "data-i": i },
      h("th", { scope: "row", class: "place-name" }, place.city),
      h("td", { class: "place-n" },
        h("span", { "aria-hidden": "true" }, compactCount(place.n)), h("span", { class: "sr-only" }, count(place.n))),
      shown.map((zone) => {
        // Where CGS has no liquefaction or landslide map, those cells wear the hatch over
        // whatever share is mapped, so an unmapped place cannot read as clean ground.
        const unmapped = ne > 0 && zone.key !== "ap";
        const cell = zoneCell("td", zone, place[zone.key], place.n, ratio(place[zone.key], place.n) / scale[zone.key], {
          spoken: unmapped && `${share(place[zone.key], place.n)}, ${share(place.ne, place.n)} ${NOEVAL.label.toLowerCase()}`,
        });
        if (unmapped) {
          cell.dataset.ne = "";
          cell.style.setProperty("--ne", (0.35 + 0.65 * ne).toFixed(3));
        }
        return cell;
      }));
  };

  const body = h("tbody", { id: "place-rows" }, places.slice(0, PLACE_ROWS).map(row));
  let rest = null;
  const label = (open) => (open ? `Top ${PLACE_ROWS}` : `All ${count(places.length)} places`);
  const toggle = places.length > PLACE_ROWS ? h("button", {
    type: "button", class: "place-more small", "aria-expanded": "false", "aria-controls": "place-rows",
    onclick: () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      rest ??= places.slice(PLACE_ROWS).map((p, i) => row(p, i + PLACE_ROWS));
      if (open) body.append(...rest);
      else rest.forEach((tr) => tr.remove());
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = label(open);
    },
  }, label(false)) : null;

  const tipEl = h("div", { class: "tip", hidden: true, "aria-hidden": "true" });
  const figure = h("figure", { class: "chart place-chart" },
    h("table", { class: "place-table" },
      h("colgroup", {}, h("col", {}), h("col", { class: "c-n" }), shown.map(() => h("col", { class: "c-z" }))),
      h("thead", {}, h("tr", { class: "axis" },
        h("th", { scope: "col" }, "Place"),
        h("th", { scope: "col" }, "Footprints"),
        shown.map((zone) => h("th", { scope: "col" }, zone.label)))),
      body),
    tipEl);
  wireTip(figure, tipEl, (i) => detail(places[i].city, places[i].n, places[i]));
  return { table: figure, toggle };
}
