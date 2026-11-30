// A tooltip that follows a point inside its positioned parent, and the two things the map
// says in one: a building, and a 250 m cell. Building it costs DOM work, moving it is one
// transform, so callers show() when the subject changes and move() as the pointer travels.
import { ERAS, UNKNOWN, UNKNOWN_LABEL } from "./era.js";
import { h } from "./dom.js";
import { builtLine, count, eraWords, zoneWords } from "./format.js";

const OFFSET = 14; // px between the pointer and the box
const EDGE = 8; // px kept clear of the parent's edges

export function createTip(el) {
  let size = null; // measured once per content, not per move
  let last = { x: 0, y: 0 };
  const place = () => {
    const bounds = el.offsetParent ?? document.documentElement;
    size ??= { w: el.offsetWidth, h: el.offsetHeight };
    const flipX = last.x + OFFSET + size.w + EDGE > bounds.clientWidth;
    const flipY = last.y + OFFSET + size.h + EDGE > bounds.clientHeight;
    const x = Math.max(EDGE, flipX ? last.x - OFFSET - size.w : last.x + OFFSET);
    const y = Math.max(EDGE, flipY ? last.y - OFFSET - size.h : last.y + OFFSET);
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

// A cell: how many buildings, the era most of them share, then the count in each era.
export function cellTip(cell) {
  const row = (color, label, n) => [h("dt", {}, h("i", { class: "swatch", style: `background:${color}` }), h("span", {}, label)),
    h("dd", {}, count(n ?? 0))];
  return h("div", {},
    h("p", { class: "tip-title" }, `${count(cell.n ?? 0)} buildings`),
    cell.era != null && h("p", { class: "tip-quiet" }, `Most built ${lowerFirst(eraWords(cell.era))}`),
    h("dl", { class: "tip-counts" },
      ERAS.map((era) => row(era.color, era.label, cell[`e${era.id}`])),
      cell.eu ? row(UNKNOWN, UNKNOWN_LABEL, cell.eu) : null));
}

const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);
