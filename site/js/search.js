// Address search over the sharded index (docs/architecture.md, Search). The field is an ARIA
// combobox (index.html): focus stays in the input while the arrow keys move the active
// option, which screen readers follow through aria-activedescendant. Enter picks, Escape
// closes the list. The pick goes to onPick as a building record.
import { h } from "./dom.js";
import { UNKNOWN_LABEL, eraColor } from "./era.js";

const LIMIT = 8;
const MIN_CHARS = 2;

// Spelled-out words to the assessor's abbreviations, so "100 North Brand Boulevard" finds
// "100 N Brand Blvd". A direction is only the first word of the street with more after it
// ("North" alone may be the start of "Northstar"); a suffix is never the first word
// ("Avenue A" is a street name).
const DIRECTION = { north: "n", south: "s", east: "e", west: "w" };
const SUFFIX = {
  avenue: "ave", boulevard: "blvd", street: "st", drive: "dr", road: "rd", place: "pl", lane: "ln",
  court: "ct", circle: "cir", terrace: "ter", parkway: "pkwy", highway: "hwy",
};

const fold = (text) => text.toLowerCase().replace(/#.*$/, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

function normalize(text) {
  const words = fold(text).split(" ");
  let first = 0; // the street's first word, after the house number
  while (first < words.length - 1 && /^\d+$/.test(words[first])) first++;
  return words.map((w, i) => {
    if (i === first && i < words.length - 1) return DIRECTION[w] ?? w;
    return i > first ? SUFFIX[w] ?? w : w;
  }).join(" ");
}

// Folded "{address} {city}" per record, built once per shard.
const keys = new WeakMap();
function keysOf(records) {
  if (!keys.has(records)) keys.set(records, records.map((r) => fold(`${r.addr} ${r.city ?? ""}`)));
  return keys.get(records);
}

// Addresses that start with the query first; then, from three characters, ones that have it
// at the start of a word ("colorado blvd" finds every house on it).
function match(records, q) {
  const all = keysOf(records);
  const found = [];
  for (let i = 0; i < all.length && found.length < LIMIT; i++) if (all[i].startsWith(q)) found.push(records[i]);
  if (q.length >= 3) {
    const inner = ` ${q}`;
    for (let i = 0; i < all.length && found.length < LIMIT; i++) {
      if (!all[i].startsWith(q) && all[i].includes(inner)) found.push(records[i]);
    }
  }
  return found;
}

// The query as typed and with its words abbreviated: the roll mostly abbreviates
// ("Colorado Blvd") but not always ("1000 Lake Street"), so both are tried, typed first.
async function lookup(text, data) {
  const queries = [...new Set([fold(text), normalize(text)])].filter((q) => q.length >= MIN_CHARS);
  const found = [];
  for (const q of queries) {
    const records = await data.searchEntries(q).catch(() => []);
    for (const r of match(records, q)) if (found.length < LIMIT && !found.includes(r)) found.push(r);
  }
  return found;
}

export function initSearch({ input, list, onPick, data }) {
  let matches = [];
  let active = -1;
  let latest = 0; // only the newest query's results are shown

  const optionId = (i) => `${list.id}-${i}`;
  const setOpen = (isOpen) => {
    list.hidden = !isOpen;
    input.setAttribute("aria-expanded", String(isOpen));
    if (isOpen && active >= 0) input.setAttribute("aria-activedescendant", optionId(active));
    else input.removeAttribute("aria-activedescendant");
  };
  // Closing also drops a query still loading, so its results cannot reopen the list.
  const close = () => {
    latest++;
    active = -1;
    setOpen(false);
  };

  const row = (record, i) => h("li", {
    id: optionId(i), role: "option", "aria-selected": String(i === active), class: i === active ? "active" : null,
    onmousedown: (e) => {
      e.preventDefault(); // keep focus in the input
      pick(i);
    },
    onmousemove: () => {
      if (active !== i) {
        active = i;
        render();
      }
    },
  },
  h("span", { class: "q-place" }, record.addr, record.city && h("span", { class: "q-city" }, `, ${record.city}`)),
  h("span", { class: "q-year" },
    h("i", { class: "swatch", style: `background:${eraColor(record.era)}`, "aria-hidden": "true" }),
    record.yb ?? UNKNOWN_LABEL));

  const render = () => {
    list.replaceChildren(...matches.map(row));
    setOpen(matches.length > 0);
    list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  };

  const pick = (i) => {
    const record = matches[i];
    if (!record) return;
    input.value = [record.addr, record.city].filter(Boolean).join(", ");
    matches = [];
    close();
    onPick(record);
  };

  input.addEventListener("input", async () => {
    const ticket = ++latest;
    const found = await lookup(input.value, data);
    if (ticket !== latest) return;
    matches = found;
    active = matches.length ? 0 : -1;
    render();
  });

  input.addEventListener("keydown", (e) => {
    if (list.hidden) {
      if (e.key === "ArrowDown" && matches.length) {
        e.preventDefault();
        active = 0;
        render();
      }
      return;
    }
    const last = matches.length - 1;
    const moves = { ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0) };
    if (e.key in moves) {
      e.preventDefault();
      active = moves[e.key];
      render();
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(active);
    } else if (e.key === "Escape") {
      e.preventDefault(); // the list closes; the drawer stays (main.js checks this)
      close();
    }
  });

  input.addEventListener("blur", close);
}
