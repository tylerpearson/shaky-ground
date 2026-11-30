// Every number and every zone or era word on the page is written here, so the wording
// rules of docs/design.md section 11 hold everywhere: zones and eras, never verdicts.
// "Not evaluated" is its own answer and never reads as "no zone"; a retrofit record is a
// permit and nothing more.
import { ERAS, ZONES, UNKNOWN_LABEL } from "./era.js";

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const FEET_PER_METER = 3.28084;
const NOEVAL = ZONES.find((zone) => zone.key === "ne").bit;
const ZONE_NAMES = { liq: "Liquefaction zone", sl: "Landslide zone", ap: "Fault zone" };
const RETROFITS = {
  1: "Retrofit permit (soft-story)",
  2: "Retrofit permit (non-ductile concrete)",
  3: "Retrofit permits (soft-story, non-ductile concrete)",
};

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

// Meters to whole feet: 10.4 -> "34 ft". null when there is no height.
export const feet = (meters) => (meters ? `${integer.format(Math.round(meters * FEET_PER_METER))} ft` : null);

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

// "Retrofit permit (soft-story)", or null when there is none on record.
export const retrofitWords = (rt) => RETROFITS[rt] ?? null;

// "1934–1971" for an era id, "No year" for none.
export const eraWords = (era) => ERAS[era]?.label ?? UNKNOWN_LABEL;
