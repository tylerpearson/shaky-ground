// The rail under the title and search: the headline, By era, the milestones, By place, and
// the Method link. Direct children of root only (on the phone root is display: contents and
// each child becomes an item of the page column). Interface: docs/site-modules.md. Charts:
// chart.js.
//
// The unit of every count is a footprint in the county's building outlines (garages and
// sheds included), placed in an era by its parcel's year built, so the words say "footprints".
import { h } from "./dom.js";
import { percent } from "./format.js";
import { ERAS } from "./era.js";
import { eraChart, placeTable } from "./chart.js";

export function renderRail(root, meta, milestones) {
  const places = placeTable(meta);
  root.replaceChildren(
    headline(meta.headline),
    section("rail-era", "By era", null, eraChart(meta)),
    section("rail-milestones", "Milestones", null, milestoneList(milestones)),
    section("rail-place", "By place", places.toggle, places.table),
    h("p", { class: "rail-foot small" }, h("a", { href: "method.html" }, "Method"), h("span", {}, `Data built ${meta.built}`)));
}

// A titled section. `action`, when given, sits at the end of the heading line.
function section(id, title, action, ...body) {
  const heading = h("h2", { id }, title);
  return h("section", { class: "rail-section", "aria-labelledby": id },
    action ? h("div", { class: "rail-head" }, heading, action) : heading,
    body);
}

// Three sentences, each resting on the one before: the pre-1972 share of the footprints with
// a year, the share of those in a liquefaction zone, and the same share for those built
// since. A sentence whose figure the data does not carry ends the paragraph there.
function headline({ pre1972Share, share, postShare }) {
  const zone = h("a", { href: "method.html#zones" }, "liquefaction zone");
  const sentences = [
    [pre1972Share, (p) => [p, " of Los Angeles County building footprints with a year on record were built before 1972."]],
    [share, (p) => [" ", p, " of them stand in a mapped ", zone, "."]],
    [postShare, (p) => [" Of those built since, ", p, " do."]],
  ];
  const missing = sentences.findIndex(([figure]) => !Number.isFinite(figure));
  const shown = missing < 0 ? sentences : sentences.slice(0, missing);
  return h("p", { class: "headline", hidden: !shown.length },
    shown.map(([figure, words]) => words(h("b", {}, percent(figure)))));
}

// A milestone's source: the publisher's short name, linked, at the end of the sentence.
const source = ({ name, url }) => h("a", { class: "src", href: url, rel: "noopener", "aria-label": `Source: ${name}` }, name);

// Each milestone stands at the joint of two eras: the one that ends in its year and the one
// after it, drawn as two joined swatches under the year.
function milestoneList(milestones) {
  return h("ol", { class: "milestones" }, milestones.map((m) => {
    const before = ERAS.findIndex((era) => era.to === m.year);
    const pair = ERAS.slice(before, before + 2);
    return h("li", {},
      h("div", { class: "milestone-when" },
        h("span", { class: "display milestone-year" }, m.year),
        before >= 0 && pair.length === 2 && h("span", { class: "era-pair", role: "img", "aria-label": `${pair[0].label}, then ${pair[1].label}` },
          pair.map((era) => h("i", { style: `background:${era.color}` })))),
      h("div", {},
        h("h3", {}, m.title),
        h("p", {}, m.text, " ", source(m.source))));
  }));
}
