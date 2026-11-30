// A tooltip that follows a point inside its positioned parent, and the two things the map
// says in one: a building, and a 250 m cell. Building it costs DOM work, moving it is one
// transform, so callers show() when the subject changes and move() as the pointer travels.
// `above: true` stands the box on the point's y (centered on its x) instead of beside it,
// for a chart whose marks the box must not cover.
import { ERAS, UNKNOWN, UNKNOWN_LABEL } from "./era.js";
import { h } from "./dom.js";
import { builtLine, count, eraWords, footprints, zoneShareWords, zoneWords } from "./format.js";

const OFFSET = 14; // px between the pointer and the box
const EDGE = 8; // px kept clear of the parent's edges

export function createTip(el, { above = false } = {}) {
  let size = null; // measured once per content, not per move
  let last = { x: 0, y: 0 };
  const beside = (bounds) => {
    const flipX = last.x + OFFSET + size.w + EDGE > bounds.clientWidth;
    const flipY = last.y + OFFSET + size.h + EDGE > bounds.clientHeight;
    return {
      x: Math.max(EDGE, flipX ? last.x - OFFSET - size.w : last.x + OFFSET),
      y: Math.max(EDGE, flipY ? last.y - OFFSET - size.h : last.y + OFFSET),
    };
  };
  const over = (bounds) => ({
    x: Math.max(EDGE, Math.min(last.x - size.w / 2, bounds.clientWidth - size.w - EDGE)),
    y: Math.max(0, last.y - size.h - EDGE / 2),
  });
  const place = () => {
    const bounds = el.offsetParent ?? document.documentElement;
    size ??= { w: el.offsetWidth, h: el.offsetHeight };
    const { x, y } = (above ? over : beside)(bounds);
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };
  return {
    show(content, point = last) {
      el.replaceChildren(content);
      el.hidden = false;
      size = null;
      last = point;
      place();
    },
    move(point) {
      last = point;
      if (!el.hidden) place();
    },
    hide() {
      el.hidden = true;
    },
  };
}

// Address, "Built 1926 · 34 ft", then the zones in words.
export function buildingTip(building) {
  return h("div", {},
    building.addr && h("p", { class: "tip-title" }, building.addr),
    h("p", {}, builtLine(building)),
    h("p", { class: "tip-quiet" }, zoneWords(building.flags).join(" · ")));
}

// The cell's modal era, only when it holds more than half of all the cell's footprints,
// those with no year included; otherwise null.
function majorityEra(cell) {
  const total = Math.max(cell.n ?? 0, ERAS.reduce((sum, era) => sum + (cell[`e${era.id}`] ?? 0), cell.eu ?? 0));
  return cell.era != null && (cell[`e${cell.era}`] ?? 0) * 2 > total ? cell.era : null;
}

// A cell: how many footprints, the era most of them share when most do, the share of them
// in each zone, then the count in each era.
export function cellTip(cell) {
  const row = (color, label, n) => [h("dt", {}, h("i", { class: "swatch", style: `background:${color}` }), h("span", {}, label)),
    h("dd", {}, count(n ?? 0))];
  const major = majorityEra(cell);
  return h("div", {},
    h("p", { class: "tip-title" }, footprints(cell.n ?? 0)),
    major != null && h("p", { class: "tip-quiet" }, `Most built ${lowerFirst(eraWords(major))}`),
    h("p", {}, zoneShareWords(cell, cell.n ?? 0).join(" · ")),
    h("dl", { class: "tip-counts" },
      ERAS.map((era) => row(era.color, era.label, cell[`e${era.id}`])),
      cell.eu ? row(UNKNOWN, UNKNOWN_LABEL, cell.eu) : null));
}

const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);
