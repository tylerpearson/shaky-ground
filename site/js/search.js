// Address search over the sharded index (docs/architecture.md, Search). The field is an ARIA
// combobox (index.html): focus stays in the input while the arrow keys move the active
// option, which screen readers follow through aria-activedescendant. Enter picks, Escape
// closes the list, and a visually hidden status beside the list says how many addresses it
// holds. The pick goes to onPick as a building record. The field also mirrors the selection
// made elsewhere (show).
import { h } from "./dom.js";
import { UNKNOWN_LABEL, eraColor } from "./era.js";
import { placeName } from "./card.js";

const LIMIT = 8;
const MIN_CHARS = 2;
const NONE = "No address found";

// Spelled-out words to the assessor's abbreviations, so "100 North Brand Boulevard" finds
// "100 N Brand Blvd". A direction is only the first word of the street with more after it
// ("North" alone may be the start of "Northstar"); a suffix is never the first word
// ("Avenue A" is a street name).
const DIRECTION = { north: "n", south: "s", east: "e", west: "w" };
const SUFFIX = {
  avenue: "ave", boulevard: "blvd", street: "st", drive: "dr", road: "rd", place: "pl", lane: "ln",
  court: "ct", circle: "cir", terrace: "ter", parkway: "pkwy", highway: "hwy",
};

// What an address copied from elsewhere carries that the index does not: a unit with its
// value anywhere, and a trailing state, country and ZIP.
const UNIT = /(?:#|\b(?:apt|unit|ste|suite)\b\.?)\s*#?\s*[a-z0-9-]*/g;
const TAIL = /^(?:\d{5}(?:-\d{4})?|ca|california|usa)$/;

function clean(text) {
  const words = text.toLowerCase().replace(UNIT, " ").split(/[\s,]+/).filter(Boolean);
  while (words.length > 1 && TAIL.test(words.at(-1).replace(/\./g, ""))) words.pop();
  return words.join(" ");
}

const fold = (text) => text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

function normalize(folded) {
  const words = folded.split(" ");
  let first = 0; // the street's first word, after the house number
  while (first < words.length - 1 && /^\d+$/.test(words[first])) first++;
  return words.map((w, i) => {
    if (i === first && i < words.length - 1) return DIRECTION[w] ?? w;
    return i > first ? SUFFIX[w] ?? w : w;
  }).join(" ");
}

const houseNumber = (addr) => parseInt(addr ?? "", 10);
// "address, City": what a row says, and what two rows must not share without their ZIPs.
const labelOf = ({ addr, city }) => placeName({ addr, city });

// Folded "{address} {city}" per record, without the unit, built once per shard.
const keys = new WeakMap();
function keysOf(records) {
  if (!keys.has(records)) {
    keys.set(records, records.map((r) => fold(`${(r.addr ?? "").replace(/\s*#\s*\S+/, "")} ${r.city ?? ""}`)));
  }
  return keys.get(records);
}

// Every record whose address starts with the query, or, from three characters, has it at
// the start of a word ("colorado blvd" finds every house on it). A "<number> <street>"
// query also takes that number on the street with a direction ("200 main st" finds
// "200 N Main St" beside "200 Main St"); when the number is nowhere on the street, it lists
// the street's other numbers instead (rank puts the nearest first).
function match(records, q) {
  const all = keysOf(records);
  const found = [];
  for (let i = 0; i < all.length; i++) {
    if (all[i].startsWith(q) || (q.length >= 3 && all[i].includes(` ${q}`))) found.push(records[i]);
  }
  const numbered = q.match(/^(\d+) (\D.*)$/);
  if (!numbered) return found;
  const [, number, street] = numbered;
  const onStreet = []; // every numbered record on the street, whatever its direction
  for (let i = 0; i < all.length; i++) {
    const rest = all[i].replace(/^[\d ]+(?=\D)/, ""); // the street and city, with any direction
    const named = rest.startsWith(street) || rest.replace(/^[nsew] /, "").startsWith(street);
    if (named && Number.isFinite(houseNumber(records[i].addr))) onStreet.push(records[i]);
  }
  const exact = [...found, ...onStreet].filter((r) => houseNumber(r.addr) === Number(number));
  return exact.length ? [...new Set([...found, ...exact])] : onStreet;
}

// One record per label and block.
function unique(records) {
  const seen = new Set();
  return records.filter((r) => {
    const id = `${labelOf(r)}|${r.blk}`;
    return !seen.has(id) && seen.add(id);
  });
}

// The likelier address first. With a house number typed: that number, then the nearest
// numbers to it, each number in the larger place first (`sizeOf`, footprints: the City of
// Los Angeles before Pomona). With none: the larger place, then the lowest number. Then
// the label; one row per label and block.
function rank(records, q, sizeOf) {
  const wanted = parseInt(q, 10);
  const numbered = Number.isFinite(wanted);
  const distance = (r) => {
    const n = houseNumber(r.addr);
    if (!Number.isFinite(n)) return Infinity;
    return numbered ? Math.abs(n - wanted) : n;
  };
  const sorted = records
    .map((r) => ({ r, d: distance(r), size: sizeOf(r.city), label: labelOf(r) }))
    .sort((a, b) => (numbered ? a.d - b.d || b.size - a.size : b.size - a.size || a.d - b.d)
      || a.label.localeCompare(b.label))
    .map(({ r }) => r);
  return unique(sorted).slice(0, LIMIT);
}

// The query as typed and with its words abbreviated: the roll mostly abbreviates
// ("Colorado Blvd") but not always ("1000 Lake Street"), so both are tried. null, for no
// list at all, while the text is too short to search or to name its shard.
async function lookup(text, data, sizeOf) {
  const typed = fold(clean(text));
  const queries = [...new Set([typed, normalize(typed)])].filter((q) => q.length >= MIN_CHARS);
  const found = new Set();
  let searched = false;
  for (const q of queries) {
    const records = await data.searchEntries(q).catch(() => []);
    if (!records) continue;
    searched = true;
    for (const r of match(records, q)) found.add(r);
  }
  return searched ? rank([...found], typed, sizeOf) : null;
}

/**
 * initSearch({ input, list, onPick, data }) -> { show(text) }
 *   show(text)  puts the selected building's place (card.js placeName) in the field, or
 *               empties it (null), without searching
 */
export function initSearch({ input, list, onPick, data }) {
  let matches = [];
  let active = -1;
  let latest = 0; // only the newest query's results are shown
  // A mailing name that is not an incorporated place (San Pedro, Altadena) counts as small.
  const sizes = new Map((data.meta?.byCity ?? []).map((place) => [place.city, place.n]));
  const sizeOf = (city) => sizes.get(city) ?? 0;
  const status = h("p", { class: "sr-only", role: "status" });
  list.after(status);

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

  const row = (record, i, withZip) => {
    const city = placeName({ city: record.city, blk: withZip ? record.blk : null });
    const built = record.yb ? `built ${record.yb}` : "year not recorded";
    return h("li", {
      id: optionId(i), role: "option", "aria-selected": String(i === active), class: i === active ? "active" : null,
      "aria-label": [record.addr, city, built].filter(Boolean).join(", "),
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
    h("span", { class: "q-place" }, record.addr, city && h("span", { class: "q-city" }, `, ${city}`)),
    h("span", { class: "q-year", "aria-hidden": "true" },
      h("i", { class: "swatch", style: `background:${eraColor(record.era)}` }),
      record.yb ?? UNKNOWN_LABEL));
  };

  const render = () => {
    const labels = matches.map(labelOf);
    const shared = (i) => labels.indexOf(labels[i]) !== labels.lastIndexOf(labels[i]);
    list.replaceChildren(...(matches.length
      ? matches.map((record, i) => row(record, i, shared(i)))
      : [h("li", { class: "q-none", role: "none" }, NONE)]));
    setOpen(true);
    list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  };
  const announce = () => {
    status.textContent = !matches.length ? NONE : matches.length === 1 ? "1 address" : `${matches.length} addresses`;
  };

  const pick = (i) => {
    const record = matches[i];
    if (!record) return;
    input.value = placeName(record);
    matches = [];
    close();
    onPick(record);
  };

  input.addEventListener("input", async () => {
    const ticket = ++latest;
    const found = await lookup(input.value, data, sizeOf);
    if (ticket !== latest) return;
    matches = found ?? [];
    active = matches.length ? 0 : -1;
    if (!found) {
      status.textContent = "";
      setOpen(false);
      return;
    }
    render();
    announce();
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
      if (!matches.length) return;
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

  return {
    show(text) {
      input.value = text ?? "";
      matches = [];
      status.textContent = "";
      close();
    },
  };
}
