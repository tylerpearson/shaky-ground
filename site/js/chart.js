// The rail's two charts, drawn from meta.json: building footprints by era with the share of
// each era in the liquefaction and landslide zones, and the zone shares by place. Both use
// one cell: the share as a whole percent on the zone's color, stronger the larger the share
// (design.md section 8). "Not evaluated" is always drawn as the hatch, never as an empty
// (clean-looking) cell. Each chart is one figure for a screen reader: the era chart reads as
// a list, the place table as a table whose column headers sort it.
import { ERAS, ZONES, UNKNOWN, UNKNOWN_LABEL } from "./era.js";
import { h } from "./dom.js";
import { builtPhrase, count, compactCount, share } from "./format.js";
import { createTip } from "./tip.js";

const BAR_MAX = 120; // px, the tallest era column
const PLACE_ROWS = 10;
// Era colors too light to hold 3:1 against the ground; they get the edge line (rail.css).
const LIGHT = new Set([ERAS[ERAS.length - 1].color, UNKNOWN]);
const ZONE_NAMES = { liq: "Liquefaction zone", sl: "Landslide zone", ap: "Fault zone", ne: "Not evaluated" };
const ZONE_ROWS = ZONES.map((zone) => ({ ...zone, name: ZONE_NAMES[zone.key] }));
const byKey = (key) => ZONE_ROWS.find((zone) => zone.key === key);
const NOEVAL = byKey("ne");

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

// Shows the tooltip for whichever [data-i] the pointer is on, at the point `anchor` gives
// for it (the pointer itself when there is none). Pointer only: the same numbers are in the
// figure's text for a screen reader.
function wireTip(figure, tip, contentOf, anchor = null) {
  let current = null;
  const at = (target, e) => {
    const i = target?.closest("[data-i]")?.dataset.i;
    if (i == null) {
      current = null;
      tip.hide();
      return;
    }
    const box = figure.getBoundingClientRect();
    const point = anchor ? anchor(i, box) : { x: e.clientX - box.left, y: e.clientY - box.top };
    if (i !== current) {
      current = i;
      tip.show(contentOf(i), point);
    } else tip.move(point);
  };
  figure.addEventListener("pointermove", (e) => at(e.target, e));
  figure.addEventListener("pointerdown", (e) => at(e.target, e));
  figure.addEventListener("pointerleave", () => at(null));
}

// ---------- By era ----------

// The two zones whose share changes with the era; the fault zone and "Not evaluated" are
// about the same in every era, and their totals are on the Method page.
const ERA_ROWS = [
  { zone: byKey("liq"), label: "In a liquefaction zone", words: "a liquefaction zone" },
  { zone: byKey("sl"), label: "In a landslide zone", words: "a landslide zone" },
];

// "38% of the 1,742,610 footprints built 1934–1971 stand in a liquefaction zone, 1% in a
// landslide zone." Bold figures for the tooltip; the same words, plain, for a screen reader.
function eraSentence(c, figure = (text) => text) {
  const [first, ...rest] = ERA_ROWS.map((row) => share(c[row.zone.key], c.n));
  return [figure(first), ` of the ${count(c.n)} footprints ${builtPhrase(c.era)} stand in ${ERA_ROWS[0].words}`,
    rest.map((p, i) => [", ", figure(p), ` in ${ERA_ROWS[i + 1].words}`]), "."];
}

export function eraChart(meta) {
  // The No year column: every footprint minus those with a year, zone by zone.
  const withYear = (key) => meta.eraZones.reduce((sum, row) => sum + row[key], 0);
  const columns = [
    ...meta.eraZones.map((row) => ({ ...row, label: ERAS[row.era].label, color: ERAS[row.era].color })),
    {
      era: null, n: meta.eraUnknown, label: UNKNOWN_LABEL, color: UNKNOWN, unknown: true,
      ...Object.fromEntries(ZONES.map((zone) => [zone.key, meta.zones[zone.key] - withYear(zone.key)])),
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

  const rows = ERA_ROWS.map(({ zone, label }, r) => {
    const shares = columns.map((c) => ratio(c[zone.key], c.n));
    const largest = Math.max(...shares) || 1;
    return [
      h("span", { class: "axis era-row-label", style: `grid-area:${r + 3}/1` }, label),
      columns.map((c, i) => zoneCell("div", zone, c[zone.key], c.n, shares[i] / largest,
        { place: `grid-area:${r + 3}/${col(i)}`, "data-i": i })),
    ];
  });

  const tipEl = h("div", { class: "tip", hidden: true, "aria-hidden": "true" });
  // The grid is drawn for the eye; a screen reader gets the same numbers as one list.
  const figure = h("figure", { class: "chart era-chart" },
    h("ul", { class: "sr-only" }, columns.map((c) => h("li", {}, eraSentence(c)))),
    h("div", { class: "era-grid", "aria-hidden": "true" }, bars, axis, rows),
    tipEl);
  // The box stands on the column's count, over the plot's empty top, clear of the rows.
  const top = (i, box) => {
    const mark = bars[i].firstChild.getBoundingClientRect();
    return { x: mark.left + mark.width / 2 - box.left, y: mark.top - box.top };
  };
  wireTip(figure, createTip(tipEl, { above: true }),
    (i) => h("p", { class: "era-tip" }, eraSentence(columns[i], (p) => h("b", {}, p))), top);
  return figure;
}

// ---------- By place ----------

// Exact numbers for one place, for the tooltip.
function placeDetail(place) {
  return h("div", {},
    h("p", { class: "tip-title" }, place.city),
    h("p", {}, `${count(place.n)} footprints`),
    h("dl", { class: "tip-counts rail-tip-counts" },
      ZONE_ROWS.map((zone) => [
        h("dt", {}, h("i", { class: "swatch", "data-zone": zone.key, "data-hatch": zone.key === "ne" || null }), h("span", {}, zone.name)),
        h("dd", {}, `${count(place[zone.key])} · ${share(place[zone.key], place.n)}`)])));
}

// The table, and the button that shows every place or the top ten of the current order.
// The button belongs in the section's heading line (rail.js) so it can be reached with the
// list open or closed. Every column header sorts the table: the first press orders a column
// largest first (a name A to Z), a second press reverses it.
export function placeTable(meta) {
  const places = meta.byCity;
  const shown = ZONE_ROWS.filter((zone) => zone.key !== "ne");
  // The darkest cell in a column is the largest share in it.
  const scale = Object.fromEntries(shown.map((zone) =>
    [zone.key, Math.max(...places.map((p) => ratio(p[zone.key], p.n)), 0) || 1]));

  const columns = [
    { label: "Place", value: (p) => p.city, text: true },
    { label: "Footprints", value: (p) => p.n },
    ...shown.map((zone) => ({ label: zone.label, value: (p) => ratio(p[zone.key], p.n) })),
  ];
  const order = { column: columns[1], descending: true };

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
  const rows = new Map(); // place index -> its row, built on first show
  const rowOf = (i) => rows.get(i) ?? rows.set(i, row(places[i], i)).get(i);

  const body = h("tbody", { id: "place-rows" });
  const headers = columns.map((column) => h("th", { scope: "col" },
    h("button", { type: "button", class: "sort", onclick: () => sortBy(column) }, column.label)));
  let open = false;

  const render = () => {
    const { column, descending } = order;
    const sign = descending ? -1 : 1;
    const sorted = places.map((p, i) => i).sort((a, b) => {
      const x = column.value(places[a]);
      const y = column.value(places[b]);
      const by = column.text ? x.localeCompare(y) : x - y;
      return sign * by || places[b].n - places[a].n;
    });
    body.replaceChildren(...(open ? sorted : sorted.slice(0, PLACE_ROWS)).map(rowOf));
    headers.forEach((th, i) => {
      if (columns[i] === column) th.setAttribute("aria-sort", descending ? "descending" : "ascending");
      else th.removeAttribute("aria-sort");
    });
  };
  const sortBy = (column) => {
    order.descending = order.column === column ? !order.descending : !column.text;
    order.column = column;
    render();
  };

  const label = () => (open ? `Top ${PLACE_ROWS}` : `All ${count(places.length)} places`);
  const toggle = places.length > PLACE_ROWS ? h("button", {
    type: "button", class: "place-more small", "aria-expanded": "false", "aria-controls": "place-rows",
    onclick: () => {
      open = !open;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.textContent = label();
      render();
    },
  }, label()) : null;
  render();

  const tipEl = h("div", { class: "tip", hidden: true, "aria-hidden": "true" });
  const figure = h("figure", { class: "chart place-chart" },
    h("table", { class: "place-table" },
      h("colgroup", {}, h("col", {}), h("col", { class: "c-n" }), shown.map(() => h("col", { class: "c-z" }))),
      h("thead", {}, h("tr", { class: "axis" }, headers)),
      body),
    tipEl);
  wireTip(figure, createTip(tipEl), (i) => placeDetail(places[i]));
  return { table: figure, toggle };
}
