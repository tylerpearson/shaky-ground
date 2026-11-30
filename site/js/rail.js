// The rail under the title and search: the headline, By era, the four code milestones, By
// place, and the Method link. Direct children of root only (on the phone root is
// display: contents and each child becomes an item of the page column). Interface:
// docs/site-modules.md. Charts: chart.js.
//
// The unit of every count is a footprint in the county's building outlines (garages and
// sheds included), dated by its parcel's year built, so the words say "footprints".
import { h } from "./dom.js";
import { count, percent } from "./format.js";
import { eraChart, placeTable } from "./chart.js";

export function renderRail(root, meta, milestones) {
  const places = placeTable(meta);
  root.replaceChildren(
    headline(meta),
    section("rail-era", "By era", null, eraChart(meta)),
    section("rail-milestones", "Code milestones", null, milestoneList(milestones)),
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

// The share for the old footprints, and the same share for all of them as its baseline.
function headline({ headline: { share, pre1972 }, buildings, zones }) {
  return h("p", { class: "headline" },
    `Of the ${count(pre1972)} building footprints dated before 1972, `, h("b", {}, percent(share)),
    ` stand in a mapped liquefaction zone. Of all ${count(buildings)} footprints, `,
    h("b", {}, percent(zones.liq / buildings)), " do.");
}

function milestoneList(milestones) {
  return h("ol", { class: "milestones" }, milestones.map((m) => h("li", {},
    h("span", { class: "display milestone-year" }, m.year),
    h("div", {},
      h("h3", {}, m.title),
      h("p", {}, m.text),
      h("a", { class: "small", href: m.source.url, rel: "noopener" }, m.source.name)))));
}
