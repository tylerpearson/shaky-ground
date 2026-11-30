// The block panel's drawing (docs/design.md section 8): the receipts (the selected building,
// then the oldest and the newest), the street strip "By address" (the row as it stands, with
// its ground lanes) and the years strip "By year built" (the same buildings on a year-built
// axis with the code milestones as rules). A pure view: it knows the block and the milestones, and reports
// what the reader points at through callbacks; block.js decides what that means for the
// map and the store.
import { h, s } from "./dom.js";
import { ERAS, ZONES, UNKNOWN_LABEL, eraColor, eraOf } from "./era.js";
import { builtWords, feet, footprints, zoneWords, retrofitWords } from "./format.js";
import { buildingTip, createTip } from "./tip.js";
import { groundWords, placeName, renderReceipt } from "./card.js";

const FIRST_YEAR = 1880; // the years axis is the same for every block, so the rules never move
const LAST_YEAR = new Date().getFullYear();
const SPAN = LAST_YEAR - FIRST_YEAR + 1;
const DECADES = [1900, 1950, 2000];
// The tallest bar fills the plot and its label (feet) is the scale; a block of sheds still
// tops out at one story, so it does not read as a row of houses.
const MIN_SCALE_M = 4;
const NO_HEIGHT_M = 3; // a building with no height is drawn this tall
const YEAR_STACK = 96; // px: the tallest year bar
const YEAR_UNIT = 16; // px per building, at most
const YEAR_MIN = 6; // px: the shortest year bar
const EDGE_FADE = 20; // px: the street strip's fade at an edge it can scroll past (.slots, block.css)
const OUTLINE_REACH = 3; // px: the selected bar's outline past its slot (2px, 1px out)
const LANES = ZONES.filter((zone) => zone.key !== "ne"); // liquefaction, landslide, fault zone
const NOEVAL = ZONES.find((zone) => zone.key === "ne").bit;
const RETROFITS_HREF = "method.html#retrofits";

const houseNumber = (addr) => parseInt(addr ?? "", 10);
const at = (year) => (Math.min(Math.max(year, FIRST_YEAR), LAST_YEAR + 1) - FIRST_YEAR) / SPAN;
const pct = (share) => `${(share * 100).toFixed(3)}%`;

// "W 7th St, 1201–1281, Los Angeles 90731"
export function blockTitle(block) {
  const numbers = block.buildings.map((b) => houseNumber(b.addr)).filter(Number.isFinite);
  const lo = Math.min(...numbers);
  const hi = Math.max(...numbers);
  const range = numbers.length ? (lo === hi ? String(lo) : `${lo}–${hi}`) : null;
  return placeName({ addr: [block.street, range].filter(Boolean).join(", "), city: block.city, blk: block.key });
}

// What a screen reader hears for one bar.
const spoken = (b) => [b.addr, builtWords(b.yb, { long: true }), feet(b.h), ...zoneWords(b.flags), retrofitWords(b.rt, b.ry)]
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

// A strip under its title; `aside` sits at the end of the title line.
const titled = (title, strip, aside = null) => h("section", { class: "strip-group" },
  h("div", { class: "strip-head" }, h("h3", { class: "strip-title" }, title), aside),
  strip);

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
  const tip = createTip(tipEl, { above: true });
  const heading = h("h2", { class: "panel-title", tabindex: "-1" }, title);
  const root = h("div", { class: "block-panel" });

  // The tooltip stands on the roof line: the top of the highest mark or label in the strip
  // (or of the pointed element outside a strip), at the x of the pointer or of the focused
  // element, in the panel's own pixels. It never covers a bar or the height label.
  let roof = 0;
  const roofLine = (target) => {
    const strip = target.closest(".strip");
    const marks = strip ? strip.querySelectorAll(".bar, .bar-label, .diamond, .ybar, .rule-label") : [target];
    return Math.min(...[...marks].map((m) => m.getBoundingClientRect().top)) - root.getBoundingClientRect().top;
  };
  const xIn = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.type.startsWith("pointer") ? e.clientX : r.left + r.width / 2;
    return x - root.getBoundingClientRect().left;
  };
  // A touch shows no tooltip: the Selected receipt says the same once the bar is picked.
  const point = (ids, content) => (e) => {
    onLight(ids);
    paint(ids);
    if (e.pointerType === "touch") return;
    roof = roofLine(e.currentTarget);
    tip.show(typeof content === "function" ? content() : content, { x: xIn(e), y: roof });
  };
  const leave = () => {
    onLight([]);
    paint([]);
    tip.hide();
  };
  const follow = (e) => {
    if (e.pointerType !== "touch") tip.move({ x: xIn(e), y: roof });
  };

  const street = streetStrip(buildings, { point, leave, follow, onPick });
  const years = yearsStrip(buildings, milestones, { point, leave, follow });
  const receipts = receiptList(buildings, { point, leave, onPick });
  const legend = buildings.some((b) => b.rt) ? h("a", { class: "panel-legend", href: RETROFITS_HREF },
    h("i", { class: "diamond", "aria-hidden": "true" }), "Retrofit permit") : null;

  // The receipts come first: on the phone they stack above the strips, so the tapped
  // building's answer is the first thing under the title; block.css places them beside.
  root.append(
    h("header", { class: "panel-head" }, heading, closeButton(onClose)),
    h("div", { class: "panel-body" },
      receipts.node,
      titled("By address", street.node, legend),
      titled("By year built", years.node)),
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
    select(id) {
      const building = buildings.find((b) => b.id === id) ?? null;
      street.select(building);
      years.select(building);
      receipts.select(building);
    },
    light: (ids) => paint(ids),
    focus: () => heading.focus({ preventScroll: true }),
  };
}

export function closeButton(onClose) {
  return h("button", { type: "button", class: "panel-close", "aria-label": "Close", onclick: onClose },
    s("svg", { viewBox: "0 0 16 16", width: "16", height: "16", "aria-hidden": "true" },
      s("path", { d: "M3 3l10 10M13 3L3 13", stroke: "currentColor", "stroke-width": "1.5" })));
}

// ---------- receipts ----------
// "Selected" (present only while a building is), then "Oldest" and "Newest", whose address
// buttons pick their building. The selected building is printed once: when it is also the
// oldest or the newest, its receipt carries both labels ("Selected · Oldest").
function receiptList(buildings, { point, leave, onPick }) {
  const ranked = extremes(buildings);
  const node = h("div", { class: "receipts" });

  const pickable = (label, b) => renderReceipt(b, {
    label,
    addressAs: h("button", {
      type: "button", class: "receipt-addr",
      onclick: () => onPick(b), onpointerenter: point([b.id], () => barTip(b)), onpointerleave: leave,
    }, b.addr),
  });

  return {
    node,
    select(building) {
      const hadFocus = node.contains(document.activeElement);
      const also = ranked.filter(([, b]) => b === building).map(([label]) => label);
      const selected = building && renderReceipt(building, { label: ["Selected", ...also].join(" · "), records: true });
      selected?.setAttribute("tabindex", "-1");
      selected?.setAttribute("data-selected", "");
      node.replaceChildren(...[selected, ...ranked.filter(([, b]) => b !== building).map(([label, b]) => pickable(label, b))]
        .filter(Boolean));
      // A picked receipt's button is gone now; focus moves to the receipt that replaced it.
      if (hadFocus && !node.contains(document.activeElement)) (selected ?? node.firstElementChild)?.focus({ preventScroll: true });
    },
  };
}

// ---------- street strip ----------

function streetStrip(buildings, { point, leave, follow, onPick }) {
  const scale = Math.max(MIN_SCALE_M, ...buildings.map((b) => b.h ?? 0));
  const barShare = (b) => (b.h ?? NO_HEIGHT_M) / scale; // of the plot height, block.css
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
      "aria-label": spoken(b), "data-id": b.id,
      style: `--bar:${barShare(b).toFixed(4)};--c:${eraColor(b.era)}`,
      onclick: () => onPick(b),
      onpointerenter: point([b.id], () => barTip(b)), onpointermove: follow, onpointerleave: leave,
      onfocus: point([b.id], () => barTip(b)), onblur: leave,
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
    const next = Math.max(0, Math.min(last, to));
    rove(next);
    slots[next].focus({ preventScroll: true });
  });
  const rove = (i) => {
    slots.forEach((slot, j) => slot.setAttribute("tabindex", j === i ? "0" : "-1"));
    scrollTo(slots[i]);
  };
  // Brings a slot into the row's view by scrolling the row alone, never the page, and clear
  // of the edge fade with its outline.
  const scrollTo = (slot) => {
    const pad = EDGE_FADE + OUTLINE_REACH;
    const left = slot.offsetLeft;
    const right = left + slot.offsetWidth;
    if (left < row.scrollLeft + pad) row.scrollLeft = Math.max(0, left - pad);
    else if (right > row.scrollLeft + row.clientWidth - pad) row.scrollLeft = right - row.clientWidth + pad;
  };
  // Marks the sides the row can still scroll toward (data-more), which block.css fades.
  const markMore = () => {
    const start = row.scrollLeft > 1;
    const end = row.scrollLeft < row.scrollWidth - row.clientWidth - 1;
    const more = start && end ? "both" : start ? "start" : end ? "end" : null;
    if (more) row.dataset.more = more;
    else delete row.dataset.more;
  };
  row.addEventListener("scroll", markMore, { passive: true });
  new ResizeObserver(markMore).observe(row);

  // The three lanes named once, in a gutter that stays put while the row scrolls.
  const names = h("div", { class: "lane-names", "aria-hidden": "true" },
    LANES.map((zone) => h("span", { class: "axis" }, zone.label)));

  return {
    node: h("div", { class: "strip street" }, names, row),
    light(on) {
      for (const slot of slots) slot.toggleAttribute("data-lit", on.has(Number(slot.dataset.id)));
    },
    select(building) {
      const i = slots.findIndex((slot) => Number(slot.dataset.id) === building?.id);
      slots.forEach((slot, j) => slot.setAttribute("aria-pressed", String(j === i)));
      if (i >= 0) requestAnimationFrame(() => rove(i)); // after the drawer has laid out
    },
  };
}

// ---------- years strip ----------

function yearsStrip(buildings, milestones, { point, leave, follow }) {
  const byYear = new Map();
  for (const b of buildings) {
    const key = b.yb ?? null;
    if (!byYear.has(key)) byYear.set(key, []);
    byYear.get(key).push(b);
  }
  const largest = Math.max(...[...byYear.values()].map((list) => list.length));
  const unit = Math.min(YEAR_UNIT, YEAR_STACK / largest);
  const stack = (n) => Math.max(YEAR_MIN, n * unit);
  const bars = []; // [element, ids]

  const yearTip = (label, list) => () => h("div", {},
    h("p", { class: "tip-title" }, label),
    h("p", {}, list.length === 1 ? list[0].addr : footprints(list.length)));
  const bar = (list, label, attrs) => {
    const ids = list.map((b) => b.id);
    const el = h("i", {
      ...attrs, "aria-hidden": "true",
      onpointerenter: point(ids, yearTip(label, list)), onpointermove: follow, onpointerleave: leave,
    });
    el.style.setProperty("--y", `${stack(list.length).toFixed(1)}px`);
    bars.push([el, ids]);
    return el;
  };

  const yearBars = [...byYear].filter(([year]) => year != null).map(([year, list]) =>
    bar(list, builtWords(year), { class: "ybar", style: `left:${pct(at(year))};--c:${eraColor(eraOf(year))}` }));
  const undated = byYear.get(null);

  const ruleTip = (m) => () => h("p", { class: "tip-title" }, m.title);
  const rules = milestones.map((m) => h("span", { class: "rule", style: `left:${pct(at(m.year + 1))}` },
    h("span", {
      class: "axis rule-label", tabindex: "0", role: "img", "aria-label": `${m.year}, ${m.title}`,
      onpointerenter: point([], ruleTip(m)), onpointerleave: leave,
      onfocus: point([], ruleTip(m)), onblur: leave,
    }, String(m.year))));

  const eraBand = ERAS.map((era) => {
    const from = at(era.from);
    const to = at(era.to + 1);
    return to > from ? h("i", { style: `left:${pct(from)};width:${pct(to - from)};background:${era.color}` }) : null;
  });
  const decades = DECADES.map((d) => h("span", { class: "axis", style: `left:${pct(at(d))}` }, String(d)));

  const node = h("div", { class: "strip years", role: "group", "aria-label": "Year built, with the code milestones" },
    h("div", { class: "years-plot", style: `--span:${SPAN}` },
      h("div", { class: "roof" }, rules, yearBars),
      h("div", { class: "era-band", "aria-hidden": "true" }, eraBand),
      h("div", { class: "decades", "aria-hidden": "true" }, decades)),
    undated && h("div", { class: "years-none" },
      h("div", { class: "roof" }, bar(undated, UNKNOWN_LABEL, { class: "ybar none" })),
      h("span", { class: "axis", "aria-hidden": "true" }, UNKNOWN_LABEL)));

  return {
    node,
    light(on) {
      for (const [el, ids] of bars) el.toggleAttribute("data-lit", ids.some((id) => on.has(id)));
    },
    select(building) {
      for (const [el, ids] of bars) el.toggleAttribute("data-selected", ids.includes(building?.id));
    },
  };
}
