// The Method page. Two small jobs:
// 1. Numbers. The page ships with the values of the last build written in, so it reads
//    without scripts; this replaces each [data-meta] with the live meta.json value, so the
//    page and the map can never disagree.
// 2. The way back. When this tab came here from the map, a link back to the map steps back
//    through history instead of loading a fresh map, so the reader's block is still open.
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

// ---------- back to the map ----------

const MAP = new URL("./", location.href);
const isMap = (url) => url.origin === MAP.origin && (url.pathname === MAP.pathname || url.pathname === `${MAP.pathname}index.html`);

function cameFromMap() {
  try { return document.referrer !== "" && isMap(new URL(document.referrer)); } catch { return false; }
}

// Contents links add same-page history entries; each entry records how many steps it sits
// past the page's first, so one history.go() lands on the map whatever the reader clicked.
const depth = () => history.state?.methodDepth ?? 0;

function trackDepth() {
  let current = depth();
  if (history.state?.methodDepth == null) history.replaceState({ ...history.state, methodDepth: 0 }, "");
  const settle = () => {
    if (history.state?.methodDepth == null) history.replaceState({ ...history.state, methodDepth: current + 1 }, "");
    current = depth();
  };
  addEventListener("popstate", settle);
  addEventListener("hashchange", settle);
}

function linkBack() {
  if (!cameFromMap()) return; // the links work as written
  trackDepth();
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.("a[href]");
    if (!a || !isMap(new URL(a.href)) || new URL(a.href).hash) return;
    e.preventDefault();
    history.go(-(depth() + 1));
  });
}

linkBack();
fill().catch(() => {}); // the written-in values stand
