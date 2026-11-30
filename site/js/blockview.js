// The block panel's drawing (docs/design.md section 8): the street strip (the row as it
// stands, with its ground lanes), the years strip (the same buildings on a year-built axis
// with the code milestones as rules) and the receipts (oldest and newest). A pure view: it
// knows the block and the milestones, and reports what the reader points at through
// callbacks; block.js decides what that means for the map and the store.
import { h, s } from "./dom.js";
import { ERAS, ZONES, UNKNOWN_LABEL, eraColor, eraOf } from "./era.js";
import { builtWords, count, feet, retrofitWords, zoneWords } from "./format.js";
import { buildingTip, createTip } from "./tip.js";
import { groundWords, recordsLink, renderReceipt } from "./card.js";

const FIRST_YEAR = 1880; // the years axis is the same for every block, so the rules never move
const LAST_YEAR = new Date().getFullYear();
const SPAN = LAST_YEAR - FIRST_YEAR + 1;
const DECADES = [1900, 1950, 2000];
const PLOT = 120; // px: the tallest bar and the milestone rules
const MIN_SCALE_M = 12; // the height scale never tops out below 12 m
const NO_HEIGHT_M = 3; // a building with no height is drawn this tall, in outline
const YEAR_STACK = 96; // px: the tallest year bar
const YEAR_UNIT = 12; // px per building, at most
const LANES = ZONES.filter((zone) => zone.key !== "ne"); // liquefaction, landslide, fault zone
const NOEVAL = ZONES.find((zone) => zone.key === "ne").bit;

const houseNumber = (addr) => parseInt(addr ?? "", 10);
const at = (year) => (Math.min(Math.max(year, FIRST_YEAR), LAST_YEAR + 1) - FIRST_YEAR) / SPAN;
const pct = (share) => `${(share * 100).toFixed(3)}%`;

// "Lockhaven Ave, 4801–4899, Los Angeles"
export function blockTitle(block) {
  const numbers = block.buildings.map((b) => houseNumber(b.addr)).filter(Number.isFinite);
  const lo = Math.min(...numbers);
  const hi = Math.max(...numbers);
  const range = numbers.length ? (lo === hi ? String(lo) : `${lo}–${hi}`) : null;
  return [block.street, range, block.city].filter(Boolean).join(", ");
}

// What a screen reader hears for one bar.
const spoken = (b) => [b.addr, builtWords(b.yb, { long: true }), feet(b.h), ...zoneWords(b.flags), retrofitWords(b.rt)]
  .filter(Boolean).join(", ");

// The oldest and the newest dated buildings (first in address order on a tie); one entry
// when every dated building went up in the same year.
function extremes(buildings) {
  const dated = buildings.filter((b) => b.yb);
  if (!dated.length) return [];
  const oldest = dated.reduce((a, b) => (b.yb < a.yb ? b : a));
  const newest = dated.reduce((a, b) => (b.yb > a.yb ? b : a));
  return oldest.yb === newest.yb ? [["Oldest and newest", oldest]] : [["Oldest", oldest], ["Newest", newest]];
}

// The map's building tooltip, with the retrofit permit the panel also marks.
function barTip(b) {
  const tip = buildingTip(b);
  tip.lastChild.textContent = groundWords(b).join(" · ");
  return tip;
}

/**
 * renderBlockPanel(block, { milestones, onClose, onPick, onLight })
 *   onPick(building)  a bar or receipt was chosen
 *   onLight(ids)      the reader points at these buildings ([] when they stop)
 * Returns { node, title, select(id), light(ids), focus() }.
 */
export function renderBlockPanel(block, { milestones, onClose, onPick, onLight }) {
  const { buildings } = block;
  const title = blockTitle(block);
  const tipEl = h("div", { class: "tip", hidden: true, "aria-hidden": "true" });
  const tip = createTip(tipEl);
  const heading = h("h2", { class: "panel-title", tabindex: "-1" }, title);
  const root = h("div", { class: "block-panel" });

  // Where a pointer or a focused element is, in the panel's own pixels, for the tooltip.
  const pointIn = (e) => {
    const box = root.getBoundingClientRect();
    if (e.clientX != null) return { x: e.clientX - box.left, y: e.clientY - box.top };
    const r = e.target.getBoundingClientRect();
    return { x: r.left + r.width / 2 - box.left, y: r.top - box.top };
  };
  const point = (ids, content) => (e) => {
    onLight(ids);
    paint(ids);
    tip.show(content, pointIn(e));
  };
  const leave = () => {
    onLight([]);
    paint([]);
    tip.hide();
  };
  const follow = (e) => tip.move(pointIn(e));

  const street = streetStrip(buildings, { point, leave, follow, onPick });
  const years = yearsStrip(buildings, milestones, { point, leave, follow, tip, pointIn });
  const receipts = h("div", { class: "receipts" }, extremes(buildings).map(([label, b]) => renderReceipt(b, {
    label,
    addressAs: h("button", {
      type: "button", class: "receipt-addr",
      onclick: () => onPick(b), onpointerenter: point([b.id], barTip(b)), onpointerleave: leave,
      onfocus: point([b.id], barTip(b)), onblur: leave,
    }, b.addr),
  })), buildings.some((b) => b.rt) && recordsLink());

  root.append(
    h("header", { class: "panel-head" },
      h("div", { class: "panel-heading" },
        heading,
        buildings.some((b) => b.rt) && h("p", { class: "panel-legend" },
          h("i", { class: "diamond", "aria-hidden": "true" }), "Retrofit permit")),
      closeButton(onClose)),
    h("div", { class: "panel-body" }, street.node, years.node, receipts),
    tipEl);

  // Lights bars for these ids (the reader's pointer here or on the map).
  function paint(ids) {
    const on = new Set(ids);
    street.light(on);
    years.light(on);
  }

  return {
    node: root,
    title,
    select: (id) => street.select(id),
    light: (ids) => paint(ids),
    focus: () => heading.focus({ preventScroll: true }),
  };
}

export function closeButton(onClose) {
  return h("button", { type: "button", class: "panel-close", "aria-label": "Close", onclick: onClose },
    s("svg", { viewBox: "0 0 16 16", width: "16", height: "16", "aria-hidden": "true" },
      s("path", { d: "M3 3l10 10M13 3L3 13", stroke: "currentColor", "stroke-width": "1.5" })));
}

// ---------- street strip ----------

function streetStrip(buildings, { point, leave, follow, onPick }) {
  const scale = Math.max(MIN_SCALE_M, ...buildings.map((b) => b.h ?? 0));
  const barPx = (b) => Math.max(3, ((b.h ?? NO_HEIGHT_M) / scale) * PLOT);
  const tallest = buildings.reduce((top, b) => (b.h && (!top || b.h > top.h) ? b : top), null);
  const last = buildings.length - 1;

  const slots = buildings.map((b, i) => {
    const lanes = LANES.map((zone) => h("i", {
      class: "lane", "data-zone": zone.key,
      "data-on": b.flags & zone.bit ? "" : null,
      "data-ne": b.flags & NOEVAL && zone.key !== "ap" ? "" : null,
    }));
    const n = houseNumber(b.addr);
    return h("button", {
      type: "button", class: "slot", tabindex: i === 0 ? "0" : "-1", "aria-pressed": "false",
      "aria-label": spoken(b), "data-id": b.id, "data-nh": b.h ? null : "",
      style: `--bar:${barPx(b).toFixed(1)}px;--c:${eraColor(b.era)}`,
      onclick: () => onPick(b),
      onpointerenter: point([b.id], barTip(b)), onpointermove: follow, onpointerleave: leave,
      onfocus: point([b.id], barTip(b)), onblur: leave,
    },
    h("span", { class: "roof" },
      b === tallest && h("span", { class: "axis bar-label" }, feet(b.h)),
      b.rt ? h("i", { class: "diamond" }) : null,
      h("i", { class: "bar" })),
    h("span", { class: "lanes" }, lanes),
    (i === 0 || i === last) && Number.isFinite(n) && h("span", { class: `axis num ${i === 0 ? "first" : "last"}` }, String(n)));
  });

  // One tab stop for the row; arrows move along it (roving tabindex).
  const row = h("div", { class: "slots", role: "group", "aria-label": "Buildings in address order", style: `--n:${buildings.length}` }, slots);
  row.addEventListener("keydown", (e) => {
    const i = slots.indexOf(document.activeElement);
    if (i < 0) return;
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: last }[e.key];
    if (to == null) return;
    e.preventDefault();
    move(Math.max(0, Math.min(last, to)));
  });
  const move = (i) => {
    slots.forEach((slot, j) => slot.setAttribute("tabindex", j === i ? "0" : "-1"));
    slots[i].focus();
    slots[i].scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  return {
    node: h("div", { class: "strip street" }, row),
    light(on) {
      for (const slot of slots) slot.toggleAttribute("data-lit", on.has(Number(slot.dataset.id)));
    },
    select(id) {
      slots.forEach((slot, j) => {
        const mine = Number(slot.dataset.id) === id;
        slot.setAttribute("aria-pressed", String(mine));
        if (mine) slots.forEach((other, k) => other.setAttribute("tabindex", k === j ? "0" : "-1"));
      });
    },
  };
}

// ---------- years strip ----------

function yearsStrip(buildings, milestones, { point, leave, follow, tip, pointIn }) {
  const byYear = new Map();
  for (const b of buildings) {
    const key = b.yb ?? null;
    if (!byYear.has(key)) byYear.set(key, []);
    byYear.get(key).push(b);
  }
  const largest = Math.max(...[...byYear.values()].map((list) => list.length));
  const unit = Math.min(YEAR_UNIT, YEAR_STACK / largest);
  const lit = []; // [element, ids]

  const yearTip = (label, list) => h("div", {},
    h("p", { class: "tip-title" }, label),
    h("p", {}, list.length === 1 ? list[0].addr : `${count(list.length)} buildings`));
  const bar = (list, label, attrs) => {
    const ids = list.map((b) => b.id);
    const el = h("i", {
      ...attrs, "aria-hidden": "true",
      onpointerenter: point(ids, yearTip(label, list)), onpointermove: follow, onpointerleave: leave,
    });
    el.style.setProperty("--y", `${(list.length * unit).toFixed(1)}px`);
    lit.push([el, ids]);
    return el;
  };

  const yearBars = [...byYear].filter(([year]) => year != null).map(([year, list]) =>
    bar(list, builtWords(year), { class: "ybar", style: `left:${pct(at(year))};--c:${eraColor(eraOf(year))}` }));
  const undated = byYear.get(null);

  const rules = milestones.map((m) => {
    const label = h("span", {
      class: "axis rule-label", tabindex: "0", "aria-label": `${m.year}: ${m.title}`,
      onpointerenter: (e) => tip.show(h("p", { class: "tip-title" }, m.title), pointIn(e)),
      onpointerleave: () => tip.hide(),
      onfocus: (e) => tip.show(h("p", { class: "tip-title" }, m.title), pointIn(e)),
      onblur: () => tip.hide(),
    }, String(m.year));
    return h("span", { class: "rule", style: `left:${pct(at(m.year + 1))}` }, label);
  });

  const eraBand = ERAS.map((era) => {
    const from = at(era.from);
    const to = at(era.to + 1);
    return to > from ? h("i", { style: `left:${pct(from)};width:${pct(to - from)};background:${era.color}` }) : null;
  });
  const decades = DECADES.map((d) => h("span", { class: "axis", style: `left:${pct(at(d))}` }, String(d)));

  const node = h("div", { class: "strip years", role: "group", "aria-label": "Year built, with the code milestones" },
    h("div", { class: "years-plot", style: `--span:${SPAN}` },
      h("div", { class: "roof" }, rules, yearBars),
      h("div", { class: "era-band" }, eraBand),
      h("div", { class: "decades" }, decades)),
    h("div", { class: "years-none" },
      h("div", { class: "roof" }, undated && bar(undated, UNKNOWN_LABEL, { class: "ybar none" })),
      undated && h("span", { class: "axis" }, UNKNOWN_LABEL)));

  return {
    node,
    light(on) {
      for (const [el, ids] of lit) el.toggleAttribute("data-lit", ids.some((id) => on.has(id)));
    },
  };
}
