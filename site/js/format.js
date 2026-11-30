// Every number and every zone or era word on the page is written here, so the wording
// rules of docs/design.md section 11 hold everywhere: zones and eras, never verdicts.
// "Not evaluated" is its own answer and never reads as "no zone"; a retrofit record is a
// permit and nothing more. Counts of the data's unit are footprints, not buildings.
import { ERAS, ZONES, UNKNOWN_LABEL } from "./era.js";

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const FEET_PER_METER = 3.28084;
const NOEVAL = ZONES.find((zone) => zone.key === "ne").bit;
const ZONE_NAMES = { liq: "Liquefaction zone", sl: "Landslide zone", ap: "Fault zone" };
// Each phrase names a permit and when it was issued, never work done (design.md section 11).
const RETROFITS = {
  1: (year) => `Soft-story retrofit permit issued${year}`,
  2: (year) => `Non-ductile concrete retrofit permit issued${year}`,
  3: (year) => (year ? `Soft-story and non-ductile concrete retrofit permits, first issued${year}` : "Soft-story and non-ductile concrete retrofit permits issued"),
};
// Where the Method page explains each kind of term.
export const METHOD = { zones: "method.html#zones", noeval: "method.html#not-evaluated", retrofits: "method.html#retrofits" };

// 2400529 -> "2,400,529"
export const count = (n) => integer.format(n);

// For chart labels only: 412345 -> "412k", 1742610 -> "1.7M", 950 -> "950".
export function compactCount(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(n);
}

// A share as a whole percent: 0.3686 -> "37%".
export const percent = (share) => `${Math.round(share * 100)}%`;

// n of `of` as a whole percent, without rounding a few footprints away: "<1%", ">99%".
export function share(n, of) {
  if (!of || !n) return "0%";
  const p = n / of;
  if (p < 0.005) return "<1%";
  if (p > 0.995 && n < of) return ">99%";
  return `${Math.round(p * 100)}%`;
}

// Meters to whole feet: 10.4 -> "34 ft". null when there is no height.
export const feet = (meters) => (meters ? `${integer.format(Math.round(meters * FEET_PER_METER))} ft` : null);

// Counts of the data's unit, a building footprint: "1 footprint", "2,400 footprints".
export const footprints = (n) => `${count(n)} ${n === 1 ? "footprint" : "footprints"}`;

// "Built 1926", or what to say when the year is missing: "No year" in keys and charts,
// "Year not recorded" in a card (`long`).
export const builtWords = (yb, { long = false } = {}) =>
  (yb ? `Built ${yb}` : long ? "Year not recorded" : UNKNOWN_LABEL);

// "Built 1926 · 34 ft"
export const builtLine = (building, options) =>
  [builtWords(building.yb, options), feet(building.h)].filter(Boolean).join(" · ");

// The zones a flags bitmask names, in words, in a fixed order. An area with no hazard map
// says "Not evaluated"; "Not in a mapped zone" is only for evaluated ground with no flag.
export function zoneWords(flags) {
  const words = ZONES.filter((zone) => ZONE_NAMES[zone.key] && flags & zone.bit).map((zone) => ZONE_NAMES[zone.key]);
  if (flags & NOEVAL) words.push("Not evaluated");
  return words.length ? words : ["Not in a mapped zone"];
}

// The zones of a group of footprints by share, from its counts ({liq, sl, ap, ne}) and its
// size n: ["71% in a liquefaction zone", "4% not evaluated"]. Zones with no footprint are
// left out; a group in none says "Not in a mapped zone", as zoneWords does.
export function zoneShareWords(counts, n) {
  const words = ZONES.filter((zone) => counts[zone.key] > 0).map((zone) =>
    `${share(counts[zone.key], n)} ${ZONE_NAMES[zone.key] ? `in a ${ZONE_NAMES[zone.key].toLowerCase()}` : "not evaluated"}`);
  return words.length ? words : ["Not in a mapped zone"];
}

// The same words as zoneWords, each with the Method section that defines it:
// [{ text, href }]. Receipts and cards render these as links; tooltips use zoneWords.
export const zoneTerms = (flags) =>
  zoneWords(flags).map((text) => ({ text, href: text === "Not evaluated" ? METHOD.noeval : METHOD.zones }));

// "Soft-story retrofit permit issued 2018" from the kind (rt) and the earliest permit's
// issue year (ry); without a year the words end at "issued". null when there is no permit.
export const retrofitWords = (rt, ry = null) => RETROFITS[rt]?.(ry ? ` ${ry}` : "") ?? null;

// retrofitWords with the Method section on retrofit permits: { text, href }, or null.
export function retrofitTerm(rt, ry = null) {
  const text = retrofitWords(rt, ry);
  return text && { text, href: METHOD.retrofits };
}

// "1934–1971" for an era id, "No year" for none.
export const eraWords = (era) => ERAS[era]?.label ?? UNKNOWN_LABEL;

// The footprints of an era, said after a count: "built before 1934", "built 1934–1971",
// "built 2016 or later"; "with no year on record" for none.
export function builtPhrase(era) {
  const e = ERAS[era];
  if (!e) return "with no year on record";
  if (e.id === 0) return `built before ${ERAS[1].from}`;
  if (e.id === ERAS.length - 1) return `built ${e.from} or later`;
  return `built ${e.label}`;
}
