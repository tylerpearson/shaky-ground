// The rail under the title and search: the headline sentence, By era, By city, the four
// code milestones, and the Method link. Direct children of root only (on the phone root is
// display: contents and each child becomes an item of the page column). Interface:
// docs/site-modules.md. Charts: chart.js.
import { h } from "./dom.js";
import { count, percent } from "./format.js";
import { eraChart, cityTable } from "./chart.js";

export function renderRail(root, meta, milestones) {
  root.replaceChildren(
    headline(meta.headline),
    h("section", { class: "rail-section", "aria-labelledby": "rail-era" }, h("h2", { id: "rail-era" }, "By era"), eraChart(meta)),
    h("section", { class: "rail-section", "aria-labelledby": "rail-city" }, h("h2", { id: "rail-city" }, "By city"), cityTable(meta)),
    h("section", { class: "rail-section", "aria-labelledby": "rail-milestones" },
      h("h2", { id: "rail-milestones" }, "Code milestones"), milestoneList(milestones)),
    h("p", { class: "rail-foot small" }, h("a", { href: "method.html" }, "Method"), h("span", {}, `Data built ${meta.built}`)));
}

// Counts are of footprints in the county's building outlines (garages and sheds included),
// and a footprint's year is its parcel's, so the sentence says "building footprints dated".
function headline({ share, pre1972 }) {
  return h("p", { class: "headline" },
    h("b", {}, percent(share)), " of the ", h("b", {}, count(pre1972)),
    " building footprints dated before 1972 stand in a liquefaction zone.");
}

function milestoneList(milestones) {
  return h("ol", { class: "milestones" }, milestones.map((m) => h("li", {},
    h("span", { class: "display milestone-year" }, m.year),
    h("div", {},
      h("h3", {}, m.title),
      h("p", {}, m.text),
      h("a", { class: "small", href: m.source.url, rel: "noopener" }, m.source.name)))));
}
