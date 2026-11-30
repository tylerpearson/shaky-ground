// Palette and labels: construction eras, hazard zones, and the map-side colors.
//
// Eras mirror pipeline/config.py ERAS (ids, labels, upper bounds) and MIN_YEAR.
// Colors are specified in docs/design.md; the CSS tokens in :root repeat the same
// hex values for the rail, key and panels. MapLibre paint reads them from here.

export const MIN_YEAR = 1850;

// One hue (indigo, OKLCH h 278), lightness falling with age: oldest is darkest.
export const ERAS = Object.freeze([
  { id: 0, label: "Before 1934", short: "Pre-1934", from: MIN_YEAR, to: 1933, color: "#121337" },
  { id: 1, label: "1934–1971", short: "1934–71", from: 1934, to: 1971, color: "#2a2776" },
  { id: 2, label: "1972–1994", short: "1972–94", from: 1972, to: 1994, color: "#4543ae" },
  { id: 3, label: "1995–2015", short: "1995–2015", from: 1995, to: 2015, color: "#666cc8" },
  { id: 4, label: "2016 and later", short: "2016+", from: 2016, to: 9999, color: "#8c95dc" },
].map(Object.freeze));

// Year built missing or below MIN_YEAR. A neutral gray: a warm stone read as the landslide
// ochre, and "No year" cells bunch in the same hills as the landslide zones.
export const UNKNOWN = "#a8a8ab";
export const UNKNOWN_LABEL = "No year";

// Hazard zones. `key` is the building/cell property and block-file flag name,
// `layer` the source layer in zones.pmtiles, `bit` the flag bit in block files.
// `fill` at `opacity` is the map fill; `line` is the outline and the key swatch
// border. `ne` has no fill: it is drawn with HATCH.
export const ZONES = Object.freeze([
  { key: "liq", layer: "liq", bit: 1, label: "Liquefaction", fill: "#00829e", opacity: 0.32, line: "#03697b" },
  { key: "sl", layer: "slide", bit: 2, label: "Landslide", fill: "#dca81c", opacity: 0.42, line: "#93690d" },
  { key: "ap", layer: "ap", bit: 4, label: "Fault zone", fill: "#131426", opacity: 0.1, line: "#131426" },
  { key: "ne", layer: "noeval", bit: 8, label: "Not evaluated", fill: null, opacity: 1, line: "#65677a" },
].map(Object.freeze));

// The "not evaluated" hatch: one diagonal stroke per tile, 45 degrees.
export const HATCH = Object.freeze({ id: "hatch-ne", size: 8, width: 1, color: "#65677a" });

// Colors MapLibre paint needs that are not eras or zones.
export const MAP = Object.freeze({
  ground: "#f1f2f6",
  water: "#c3c9d6",
  park: "#e4ece5",
  road: "#fdfdff",
  ink: "#131426",
  signal: "#ed4423", // quake marks
  rim: "#ffffff", // the rim of a quake mark
  context: "#dcdde6", // every building off the open block
});

/** Era id for a year built, or null when the year is unknown. Same rule as config.era_of. */
export function eraOf(year) {
  if (year == null || year < MIN_YEAR) return null;
  const era = ERAS.find((e) => year <= e.to);
  return era ? era.id : null;
}

/** Color for an era id; anything that is not an era id gets UNKNOWN. */
export function eraColor(id) {
  return ERAS[id]?.color ?? UNKNOWN;
}

/** The zones whose bit is set in a block-file flags mask, in ZONES order. */
export function zonesOf(flags) {
  return ZONES.filter((z) => flags & z.bit);
}

/** MapLibre color expression for a building, from its `era` property. */
export function eraColorExpression() {
  const expr = ["match", ["coalesce", ["get", "era"], -1]];
  for (const e of ERAS) expr.push(e.id, e.color);
  expr.push(UNKNOWN);
  return expr;
}

/**
 * MapLibre color expression for a grid cell: the count-weighted mean era of its
 * dated buildings (`e0`..`e4`), interpolated through the ramp. A cell with no
 * dated building gets UNKNOWN.
 */
export function cellEraColorExpression() {
  const count = (e) => ["coalesce", ["get", `e${e.id}`], 0];
  const dated = ["+", ...ERAS.map(count)];
  const weighted = ["+", ...ERAS.map((e) => ["*", e.id, count(e)])];
  const ramp = ["interpolate-lab", ["linear"], ["/", weighted, dated]];
  for (const e of ERAS) ramp.push(e.id, e.color);
  return ["case", [">", dated, 0], ramp, UNKNOWN];
}
