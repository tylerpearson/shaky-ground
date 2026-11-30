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

// Year built missing or below MIN_YEAR. A neutral gray: a warm stone reads as a landslide
// zone, and "No year" cells bunch in the same hills as the landslide zones.
export const UNKNOWN = "#a8a8ab";
export const UNKNOWN_LABEL = "No year";

// Hazard zones. `key` is the building/cell property and block-file flag name,
// `layer` the source layer in zones.pmtiles, `bit` the flag bit in block files.
// `fill` at `opacity` is the map fill (zones.js varies the opacity by zoom); `line` is
// the outline and the key swatch border. `ne` has no fill: it is drawn with HATCH.
// `means` is the one-sentence definition the key shows under each zone: what the state's
// zone says could happen ("could", never "will"), never a finding about a building.
export const ZONES = Object.freeze([
  { key: "liq", layer: "liq", bit: 1, label: "Liquefaction", fill: "#c03a92", opacity: 0.26, line: "#8a1f66",
    means: "Ground where loose, wet soil could lose its strength in strong shaking." },
  { key: "sl", layer: "slide", bit: 2, label: "Landslide", fill: "#f7e98c", opacity: 0.7, line: "#a8900f",
    means: "Slopes where strong shaking could send soil or rock sliding." },
  { key: "ap", layer: "ap", bit: 4, label: "Fault zone", fill: "#131426", opacity: 0.1, line: "#131426",
    means: "A band along a fault that has broken the ground surface in the last 11,700 years. The lines are mapped faults." },
  { key: "ne", layer: "noeval", bit: 8, label: "Not evaluated", fill: null, opacity: 1, line: "#65677a",
    means: "The state has not released a liquefaction and landslide map here. That is not a finding that the ground is clear." },
].map(Object.freeze));

// The "not evaluated" hatch: one diagonal stroke per tile, 45 degrees.
export const HATCH = Object.freeze({ id: "hatch-ne", size: 8, width: 1, color: "#65677a" });

// The liquefaction stipple: two staggered dots per 12px tile. `light` is drawn over the dark
// era cells, its dark rim showing where a landslide zone's yellow covers them; `dark` over the
// light ground of building zoom.
export const STIPPLE = Object.freeze({
  size: 12, dots: [[3, 3], [9, 9]],
  light: { id: "stipple-liq-light", r: 0.9, color: "#fbd0ea", alpha: 0.8, rim: { color: "#8a1f66", width: 0.4 } },
  dark: { id: "stipple-liq-dark", r: 0.8, color: "#8a1f66", alpha: 0.38 },
});

// Colors MapLibre paint needs that are not eras or zones.
export const MAP = Object.freeze({
  ground: "#f1f2f6",
  water: "#c3c9d6",
  park: "#e4ece5",
  road: "#fdfdff",
  ink: "#131426",
  signal: "#ed4423", // quake marks
  rim: "#ffffff", // the rim of a quake mark
  context: "#e6e7ee", // every building off the open block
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
