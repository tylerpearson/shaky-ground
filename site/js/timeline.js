// The band's view: transport (play button, date readout) and the track (seismogram trace,
// year axis, playhead, Northridge chip, the range input over it, and its tooltip). It draws
// what it is told and reports what the reader does; it knows nothing of the map, the store
// or the clock. Spec: docs/design.md section 7, "Band".
import { h, s } from "./dom.js";

const DAY = 86400;
const PT = "America/Los_Angeles";
const SNAP_PX = 4; // the tooltip names the largest quake within this many px of the pointer
const TOUCH_TIP_MS = 2500;

const monthFmt = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: PT });
const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: PT });
const longDayFmt = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: PT });
const clockFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: PT });

// "Jan 1981"
export const monthText = (t) => monthFmt.format(t * 1000);
// "Jan 17, 1994, 4:31 am"
export const minuteText = (t) =>
  `${dayFmt.format(t * 1000)}, ${clockFmt.format(t * 1000).replace(/\s?([AP])M$/, (_, x) => ` ${x.toLowerCase()}m`)}`;
const longDayText = (t) => longDayFmt.format(t * 1000);

// Calendar step in UTC months; good to a day for a playhead.
function addMonths(t, months) {
  const d = new Date(t * 1000);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.getTime() / 1000;
}

const PLAY_GLYPH = () => s("svg", { viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true" },
  s("path", { d: "M4 2.5v11l9.5-5.5z" }));
const PAUSE_GLYPH = () => s("svg", { viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true" },
  s("path", { d: "M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" }));

// root: #band. start/end: the track's domain in epoch seconds. chipAt: epoch seconds of the
// Northridge spike. callbacks: onToggle(), onSeek(t, { final }), onNorthridge(),
// describe(index) -> { title, line } for the tooltip.
export function createTimeline(root, { start, end, chipAt, onToggle, onSeek, onNorthridge, describe }) {
  const span = end - start;
  const days = Math.floor(span / DAY);

  // ---------- transport ----------
  const play = h("button", { type: "button", class: "replay-play", "aria-label": "Play", onclick: () => onToggle() },
    PLAY_GLYPH());
  const readout = h("output", { class: "replay-readout display", "aria-hidden": "true" });
  const transport = h("div", { class: "replay-transport" }, play, readout);

  // ---------- track ----------
  const dim = h("canvas", { class: "replay-trace", "aria-hidden": "true" });
  const lit = h("canvas", { class: "replay-trace replay-trace-lit", "aria-hidden": "true" });
  const years = [];
  for (let y = 1985; y <= 2025; y += 5) years.push(y);
  const axis = h("div", { class: "replay-axis", "aria-hidden": "true" },
    years.map((y) => h("span", { class: "axis", style: `left:${pct(Date.UTC(y, 0, 1) / 1000)}%` }, String(y))));
  const head = h("div", { class: "replay-head", "aria-hidden": "true" }, h("i"));
  const leader = h("i", { class: "replay-leader", "aria-hidden": "true" });
  const chip = h("button", { type: "button", class: "replay-chip small", onclick: () => onNorthridge() }, "Northridge");
  const chipBox = h("div", { class: "replay-chip-box", style: `left:${pct(chipAt)}%` }, chip, leader);
  const range = h("input", {
    type: "range", class: "replay-range", min: 0, max: days, step: 1, value: 0,
    "aria-label": "Date",
  });
  const tip = h("div", { class: "tip replay-tip", role: "status", hidden: true });
  const track = h("div", { class: "replay-track" }, dim, lit, axis, chipBox, head, range, tip);

  root.replaceChildren(transport, track);

  function pct(t) {
    return Math.min(100, Math.max(0, ((t - start) / span) * 100));
  }

  // ---------- geometry and trace ----------
  let width = 0; // track width in CSS px
  let columns = null; // Int32Array: largest quake index per px column, or -1
  let catalog = null;
  let now = start;

  const tokens = () => {
    const css = getComputedStyle(root);
    return { signal: css.getPropertyValue("--signal").trim(), trace: css.getPropertyValue("--band-trace").trim() };
  };

  function drawTrace() {
    if (!catalog || !width) return;
    const height = dim.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    const mid = height / 2;
    const maxHalf = mid - 2;
    columns = catalog.columns(Math.round(width), start, end);
    const colors = tokens();
    for (const [canvas, color] of [[dim, colors.trace], [lit, colors.signal]]) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = color;
      for (let c = 0; c < columns.length; c++) {
        if (columns[c] < 0) continue;
        const half = Math.max(1, ((catalog.mag[columns[c]] - 2) / 5) * maxHalf);
        ctx.fillRect(c, mid - half, 1, half * 2);
      }
    }
    placeHead();
  }

  function placeHead() {
    const x = (pct(now) / 100) * width;
    head.style.transform = `translateX(${x.toFixed(1)}px)`;
    lit.style.clipPath = `inset(0 ${Math.max(0, width - x).toFixed(1)}px 0 0)`;
  }

  new ResizeObserver(([entry]) => {
    const next = entry.contentRect.width;
    if (Math.abs(next - width) < 0.5) return;
    width = next;
    drawTrace();
  }).observe(track);

  // ---------- reader input ----------
  const timeOfValue = () => start + Number(range.value) * DAY;
  range.addEventListener("input", () => onSeek(timeOfValue(), { final: false }));
  range.addEventListener("change", () => onSeek(timeOfValue(), { final: true }));
  range.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -12, PageUp: 12 }[e.key];
    let t = null;
    if (step) t = addMonths(now, step);
    else if (e.key === "Home") t = start;
    else if (e.key === "End") t = end;
    if (t == null) return;
    e.preventDefault();
    onSeek(Math.min(end, Math.max(start, t)), { final: true });
  });
  // Space plays and pauses anywhere in the band; a focused button keeps its own Space.
  root.addEventListener("keydown", (e) => {
    if (e.key !== " " || e.target.closest("button")) return;
    e.preventDefault();
    onToggle();
  });

  // Tooltip: the largest quake near the pointer.
  let tipTimer = 0;
  function showTip(e) {
    if (!columns) return;
    const box = track.getBoundingClientRect();
    const x = e.clientX - box.left;
    const c0 = Math.round(x);
    let best = -1;
    for (let c = Math.max(0, c0 - SNAP_PX); c <= Math.min(columns.length - 1, c0 + SNAP_PX); c++) {
      const i = columns[c];
      if (i >= 0 && (best < 0 || catalog.mag[i] > catalog.mag[best])) best = i;
    }
    if (best < 0) return hideTip();
    const { title, line } = describe(best);
    tip.replaceChildren(h("p", { class: "tip-title" }, title), h("p", { class: "tip-quiet" }, line));
    tip.hidden = false;
    const qx = (pct(catalog.t[best]) / 100) * width;
    const left = Math.min(width - tip.offsetWidth, Math.max(0, qx - tip.offsetWidth / 2));
    tip.style.transform = `translate(${left.toFixed(0)}px, ${-tip.offsetHeight - 8}px)`;
  }
  function hideTip() {
    clearTimeout(tipTimer);
    tip.hidden = true;
  }
  range.addEventListener("pointermove", (e) => e.pointerType === "mouse" && showTip(e));
  range.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && hideTip());
  range.addEventListener("pointerdown", (e) => {
    showTip(e);
    if (e.pointerType !== "mouse") {
      clearTimeout(tipTimer);
      tipTimer = setTimeout(hideTip, TOUCH_TIP_MS);
    }
  });
  range.addEventListener("blur", hideTip);

  // ---------- what the controller tells it ----------
  let readoutText = "";
  let rangeDay = -1;
  return {
    setCatalog(next) {
      catalog = next;
      drawTrace();
    },
    // mode "minute" reads to the minute (Northridge), otherwise to the month.
    setTime(t, { minute = false } = {}) {
      now = t;
      const text = minute ? minuteText(t) : monthText(t);
      if (text !== readoutText) readout.textContent = readoutText = text;
      const day = Math.min(days, Math.max(0, Math.floor((t - start) / DAY)));
      if (day !== rangeDay) {
        rangeDay = day;
        range.value = day;
        range.setAttribute("aria-valuetext", longDayText(t));
      }
      if (width) placeHead();
    },
    setPlaying(on) {
      play.setAttribute("aria-label", on ? "Pause" : "Play");
      play.replaceChildren(on ? PAUSE_GLYPH() : PLAY_GLYPH());
      root.toggleAttribute("data-playing", on);
    },
  };
}
