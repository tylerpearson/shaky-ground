// The Method page's numbers. The page ships with the values of the last build written in,
// so it reads without scripts; this replaces each [data-meta] with the live meta.json value,
// so the page and the map can never disagree.
import { count, percent } from "./format.js";

const FORMATS = {
  count: (v) => count(v),
  pct: (v) => percent(v),
  pct2: (v) => `${(v * 100).toFixed(2)}%`,
  mag: (v) => v.toFixed(1),
  raw: (v) => String(v),
};

// Values the page names that are sums or differences of meta fields.
const derived = (meta) => ({ unmatched: meta.buildings - meta.matched });

const lookup = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);

async function fill() {
  const meta = await fetch("data/meta.json").then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
  const values = { ...meta, ...derived(meta) };
  for (const el of document.querySelectorAll("[data-meta]")) {
    const value = lookup(values, el.dataset.meta);
    if (value == null) continue;
    el.textContent = typeof value === "number" ? FORMATS[el.dataset.fmt ?? "count"](value) : String(value);
  }
}

fill().catch(() => {}); // the written-in values stand
