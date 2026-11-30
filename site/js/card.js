// One building in words, in the receipt layout of docs/design.md section 8: era swatch, year
// built, address; then the zones it stands in and a retrofit permit when one is on record,
// each linked to the Method section that defines it. The block panel uses a receipt for the
// selected building and for the oldest and newest; the single-building card uses it once.
// Pure renderers: no map, store or bus. Wording comes from format.js, so the framing rule
// holds (zones and eras, never verdicts; a retrofit record is only a permit).
import { h } from "./dom.js";
import { eraColor } from "./era.js";
import { builtWords, count, feet, retrofitTerm, retrofitWords, zoneTerms, zoneWords } from "./format.js";
import { zipOf } from "./data.js";

// The City's own records, which are where a permit's status lives (data/raw/retrofits.meta.json,
// lookup.propertyActivityReport). Only LADBS permits are joined, so only City of LA buildings
// carry `rt`.
const LADBS_RECORDS = "https://www.ladbsservices2.lacity.org/OnlineServices/?service=plr";

// "1245 W 7th St, Los Angeles 90731": an address and its situs city with the ZIP of its block,
// so two same-named streets in one city read apart. No ZIP without a block key; any part may
// be missing.
export function placeName({ addr = null, city = null, blk = null }) {
  const where = [city, blk && zipOf(blk)].filter(Boolean).join(" ");
  return [addr, where].filter(Boolean).join(", ");
}

// "Liquefaction zone", "Soft-story retrofit permit issued 2018": the plain words, for
// tooltips and spoken labels.
export const groundWords = (building) =>
  [...zoneWords(building.flags), retrofitWords(building.rt, building.ry)].filter(Boolean);

// The same words as links. block.css keeps each phrase whole when the line wraps and draws the
// dot between two phrases on one line.
const groundLine = (building) => [...zoneTerms(building.flags), retrofitTerm(building.rt, building.ry)]
  .filter(Boolean)
  .map(({ text, href }) => h("a", { class: "term", href }, text));

// The year as the receipt prints it: "1926", or the words for a missing year.
const yearText = (building, long) => (building.yb ? String(building.yb) : builtWords(null, { long }));

// "34 ft · 12 units", or null when neither is known. Units only where the record has them
// (a parcel's primary footprint).
const factsLine = (building) =>
  [feet(building.h), building.u > 1 && `${count(building.u)} units`].filter(Boolean).join(" · ") || null;

/**
 * renderReceipt(building, options)
 *   label      "Selected", "Oldest", "Newest" or none
 *   long       say "Year not recorded" for a missing year
 *   addressAs  a ready node for the address (a button in the block panel, a heading in the card)
 *   facts      add the height and units line
 *   records    add the LADBS records link when the building has a retrofit permit
 */
export function renderReceipt(building, { label = null, long = false, addressAs = null, facts = false, records = false } = {}) {
  const address = addressAs ?? h("span", { class: "receipt-addr" }, building.addr ?? "Address not recorded");
  const factText = facts && factsLine(building);
  return h("div", { class: "receipt", "data-noyear": building.yb ? null : "" },
    label && h("p", { class: "receipt-label" }, label),
    h("p", { class: "receipt-main" },
      h("i", { class: "swatch", style: `background:${eraColor(building.era)}`, "aria-hidden": "true" }),
      h("b", { class: "receipt-year" }, yearText(building, long)),
      address),
    factText && h("p", { class: "receipt-facts" }, factText),
    h("p", { class: "receipt-ground" }, groundLine(building)),
    records && building.rt ? h("p", { class: "receipt-link" },
      h("a", { href: LADBS_RECORDS, target: "_blank", rel: "noopener" }, "LADBS property records")) : null);
}

// The single-building card: a searched address with no block, or a clicked building outside
// any block.
export function renderCard(building) {
  const place = placeName({ ...building, addr: building.addr ?? "Address not recorded" });
  return h("div", { class: "card" }, renderReceipt(building, {
    long: true, facts: true, records: true,
    addressAs: h("h2", { class: "receipt-addr panel-title", tabindex: "-1" }, place),
  }));
}
