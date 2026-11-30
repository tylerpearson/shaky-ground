// One building in words, in the receipt layout of docs/design.md section 8: era swatch, year
// built, address; then the zones it stands in and a retrofit permit when one is on record.
// The block panel uses a receipt twice (oldest, newest); the single-building card uses it
// once. Pure renderers: no map, store or bus. Wording comes from format.js, so the framing
// rule holds (zones and eras, never verdicts; a retrofit record is only a permit).
import { h } from "./dom.js";
import { eraColor } from "./era.js";
import { builtWords, count, feet, retrofitWords, zoneWords } from "./format.js";

// The City's own records, which are where a permit's status lives (data/raw/retrofits.meta.json,
// lookup.propertyActivityReport). Only LADBS permits are joined, so only City of LA buildings
// carry `rt`.
const LADBS_RECORDS = "https://www.ladbsservices2.lacity.org/OnlineServices/?service=plr";

// "Liquefaction zone · Retrofit permit (soft-story)", each phrase kept whole when the line wraps.
export const groundWords = (building) => [...zoneWords(building.flags), retrofitWords(building.rt)].filter(Boolean);
const groundLine = (building) => groundWords(building).flatMap((words, i) => [i ? " · " : null, h("span", {}, words)]);

// The year as the receipt prints it: "1926", or the words for a missing year.
const yearText = (building, long) => (building.yb ? String(building.yb) : builtWords(null, { long }));

// The City's records, where a permit's status and every other permit on a parcel live.
export function recordsLink() {
  return h("a", { class: "receipt-link", href: LADBS_RECORDS, target: "_blank", rel: "noopener" }, "LADBS property records");
}

// label: "Oldest" / "Newest" or none. long: say "Year not recorded" for a missing year.
// addressAs: a ready node for the address (a button in the block panel, a heading in the card).
export function renderReceipt(building, { label = null, long = false, addressAs = null } = {}) {
  const address = addressAs ?? h("span", { class: "receipt-addr" }, building.addr ?? "Address not recorded");
  return h("div", { class: "receipt", "data-noyear": building.yb ? null : "" },
    label && h("p", { class: "receipt-label" }, label),
    h("p", { class: "receipt-main" },
      h("i", { class: "swatch", style: `background:${eraColor(building.era)}`, "aria-hidden": "true" }),
      h("b", { class: "receipt-year" }, yearText(building, long)),
      address),
    h("p", { class: "receipt-ground" }, groundLine(building)));
}

// "34 ft · 12 units", or null when neither is known.
const factsLine = (building) =>
  [feet(building.h), building.u > 1 && `${count(building.u)} units`].filter(Boolean).join(" · ") || null;

// The single-building card: a searched address with no block, or a clicked building outside
// any block.
export function renderCard(building) {
  const place = [building.addr ?? "Address not recorded", building.city].filter(Boolean).join(", ");
  const receipt = renderReceipt(building, {
    long: true,
    addressAs: h("h2", { class: "receipt-addr panel-title", tabindex: "-1" }, place),
  });
  const facts = factsLine(building);
  if (facts) receipt.insertBefore(h("p", { class: "receipt-facts" }, facts), receipt.lastChild);
  return h("div", { class: "card" }, receipt, building.rt ? recordsLink() : null);
}
