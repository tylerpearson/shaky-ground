// The band's view: transport (play button, date readout) and the track (seismogram trace,
// axis, playhead, Northridge chip, the range input over it, and its tooltip), plus the
// band's one live region. The track shows a window of time: the whole catalog, or a span of
// days. It draws what it is told and reports what the reader does; it knows nothing of the
// map, the store or the clock. Spec: docs/design.md section 7, "Band".
import { h, s } from "./dom.js";

const DAY = 86400;
const PT = "America/Los_Angeles";
const SNAP_PX = 4; // the tooltip names the largest quake within this many px of the pointer
const TOUCH_TIP_MS = 2500;
const SHORT_SPAN = 60 * DAY; // below this the axis counts days, not years
const WINDOW_MS = 480; // a change of window animates over this long when motion is allowed
const BIG = 5; // stems of this magnitude and up draw last, in full signal
const SMALL_ALPHA = 0.55; // the rest draw at this alpha
const LABEL_GAP = 8; // px: a label closer than this to the one before it is left out

// A stem's share of the trace's half-height: the square keeps M2-3 on the floor and lets
// M5 and up stand out (M3 0.04, M4 0.16, M5 0.36, M6 0.64, M6.7 0.88).
const stem = (mag) => Math.max(0, (mag - 2) / 5) ** 2;

const monthFmt = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: PT });
const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: PT });
const shortDayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: PT });
const longDayFmt = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: PT });
const clockFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: PT });
const hourFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: PT });
const partsFmt = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "numeric", day: "numeric", timeZone: PT });

// "Jan 1981"
export const monthText = (t) => monthFmt.format(t * 1000);
// "Jan 17, 1994, 4:31 am"
export const minuteText = (t) =>
  `${dayFmt.format(t * 1000)}, ${clockFmt.format(t * 1000).replace(/\s?([AP])M$/, (_, x) => ` ${x.toLowerCase()}m`)}`;
// "January 17, 1994"
export const dayText = (t) => longDayFmt.format(t * 1000);

// Calendar step in UTC months; good to a day for a playhead.
function addMonths(t, months) {
  const d = new Date(t * 1000);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.getTime() / 1000;
}

// Pacific midnights in [start, end].
function dayStarts(start, end) {
  const parts = Object.fromEntries(partsFmt.formatToParts(start * 1000).map((p) => [p.type, p.value]));
  const out = [];
  for (let d = Number(parts.day), last = d + Math.ceil((end - start) / DAY) + 1; d <= last; d++) {
    const midnight = [8, 7].map((off) => Date.UTC(parts.year, parts.month - 1, d, off) / 1000)
      .find((c) => Number(hourFmt.format(c * 1000)) === 0);
    if (midnight > end) break;
    if (midnight >= start) out.push(midnight);
  }
  return out;
}

// Axis marks for a window: [{ t, label }], label null for a bare tick.
function axisMarks({ start, end }) {
  if (end - start < SHORT_SPAN) {
    return dayStarts(start, end).map((t, i) => ({ t, label: i % 7 === 0 ? shortDayFmt.format(t * 1000) : null }));
  }
  const marks = [];
  const first = Math.ceil(new Date(start * 1000).getUTCFullYear() / 5) * 5;
  for (let y = first; Date.UTC(y, 0, 1) / 1000 <= end; y += 5) marks.push({ t: Date.UTC(y, 0, 1) / 1000, label: String(y) });
  return marks;
}

const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

const PLAY_GLYPH = () => s("svg", { viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true" },
  s("path", { d: "M4 2.5v11l9.5-5.5z" }));
const PAUSE_GLYPH = () => s("svg", { viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true" },
  s("path", { d: "M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" }));

// root: #band. start/end: the full track in epoch seconds, the first window. chipAt: epoch
// seconds of the Northridge spike. callbacks: onToggle(), onSeek(t, { final }),
// onNorthridge(), describe(index) -> { title, line } for the tooltip.
export function createTimeline(root, { start, end, chipAt, onToggle, onSeek, onNorthridge, describe }) {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");

  // ---------- transport ----------
  const play = h("button", { type: "button", class: "replay-play", "aria-label": "Play", onclick: () => onToggle() },
    PLAY_GLYPH());
  const readout = h("output", { class: "replay-readout display", "aria-hidden": "true" });
  // #band already carries the region's name: the visible title is not read a second time.
  const title = h("p", { class: "replay-title", "aria-hidden": "true" }, "Earthquakes");
  const transport = h("div", { class: "replay-transport" }, title, play, readout);

  // ---------- track ----------
  const dim = h("canvas", { class: "replay-trace", "aria-hidden": "true" });
  const lit = h("canvas", { class: "replay-trace replay-trace-lit", "aria-hidden": "true" });
  const axis = h("div", { class: "replay-axis", "aria-hidden": "true" });
  const head = h("div", { class: "replay-head", "aria-hidden": "true" }, h("i"));
  const leader = h("i", { class: "replay-leader", "aria-hidden": "true" });
  const chip = h("button", { type: "button", class: "replay-chip small", "aria-pressed": "false", onclick: () => onNorthridge() },
    "Northridge");
  const chipBox = h("div", { class: "replay-chip-box" }, chip, leader);
  const range = h("input", { type: "range", class: "replay-range", "aria-label": "Date" });
  const tip = h("div", { class: "tip replay-tip", hidden: true });
  const track = h("div", { class: "replay-track" }, dim, lit, axis, chipBox, head, range, tip);
  const status = h("p", { class: "sr-only", role: "status" });

  root.replaceChildren(transport, track, status);

  // ---------- state ----------
  let width = 0; // track width in CSS px
  let catalog = null;
  let columns = null; // Int32Array: largest quake index per px column of the view, or -1
  let now = start;
  let playing = false;
  let target = { start, end }; // the window asked for
  let view = { start, end }; // the window drawn (differs from target while animating)
  let ticks = []; // [{ t, tick, label }]: label null for a bare tick
  let anim = 0;

  const frac = (t) => (t - view.start) / (view.end - view.start);
  const short = () => target.end - target.start < SHORT_SPAN;

  // ---------- drawing ----------
  const tokens = () => {
    const css = getComputedStyle(root);
    return { signal: css.getPropertyValue("--signal").trim(), trace: css.getPropertyValue("--band-trace").trim() };
  };

  function sizeCanvases() {
    const dpr = window.devicePixelRatio || 1;
    for (const canvas of [dim, lit]) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(dim.clientHeight * dpr);
      canvas.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  // One pass per canvas: the small stems at reduced alpha, then the M5+ stems over them in
  // full signal, so the large events read the same on both sides of the playhead.
  function paintTrace() {
    if (!catalog || !width) return;
    const height = dim.clientHeight;
    const mid = height / 2;
    const maxHalf = mid - 2;
    columns = catalog.columns(Math.round(width), view.start, view.end);
    const colors = tokens();
    const bar = (ctx, c) => {
      const half = Math.max(1, stem(catalog.mag[columns[c]]) * maxHalf);
      ctx.fillRect(c, mid - half, 1, half * 2);
    };
    for (const [canvas, color] of [[dim, colors.trace], [lit, colors.signal]]) {
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, width, height);
      ctx.globalAlpha = SMALL_ALPHA;
      ctx.fillStyle = color;
      for (let c = 0; c < columns.length; c++) if (columns[c] >= 0 && catalog.mag[columns[c]] < BIG) bar(ctx, c);
      ctx.globalAlpha = 1;
      ctx.fillStyle = colors.signal;
      for (let c = 0; c < columns.length; c++) if (columns[c] >= 0 && catalog.mag[columns[c]] >= BIG) bar(ctx, c);
    }
  }

  function placeHead() {
    const x = Math.min(1, Math.max(0, frac(now))) * width;
    head.style.transform = `translateX(${x.toFixed(1)}px)`;
    lit.style.clipPath = `inset(0 ${Math.max(0, width - x).toFixed(1)}px 0 0)`;
  }

  // The leader stays on the chip's date; the chip slides to stay inside the track.
  function placeChip() {
    const x = frac(chipAt) * width;
    chipBox.hidden = x < 0 || x > width;
    if (chipBox.hidden) return;
    const w = chip.offsetWidth;
    const left = Math.min(width - w, Math.max(0, x - w / 2));
    chipBox.style.transform = `translateX(${x.toFixed(1)}px)`;
    chip.style.transform = `translateX(${(left - x).toFixed(1)}px)`;
  }

  function buildAxis() {
    ticks = axisMarks(target).map(({ t, label }) => ({
      t, tick: h("span", { class: "replay-tick" }), label: label ? h("span", { class: "axis" }, label) : null,
    }));
    axis.replaceChildren(...ticks.flatMap(({ tick, label }) => (label ? [tick, label] : [tick])));
  }

  // A tick stands on its date; its label centers on it but stays inside the track, so the
  // first and last labels align to the track's ends instead of overhanging them. A label
  // that would come closer than LABEL_GAP to the one before it is left out; its tick stays.
  function placeAxis() {
    let edge = -Infinity; // the right edge of the last label shown
    for (const { t, tick, label } of ticks) {
      const x = frac(t) * width;
      const out = x < 0 || x > width;
      tick.hidden = out;
      tick.style.transform = `translateX(${x.toFixed(1)}px)`;
      if (!label) continue;
      label.hidden = false; // measured shown
      const w = label.offsetWidth;
      const left = Math.min(width - w, Math.max(0, x - w / 2));
      label.hidden = out || left < edge + LABEL_GAP;
      if (label.hidden) continue;
      edge = left + w;
      label.style.transform = `translateX(${left.toFixed(1)}px)`;
    }
  }

  function render() {
    if (!width) return;
    paintTrace();
    placeHead();
    placeChip();
    placeAxis();
  }

  new ResizeObserver(([entry]) => {
    const next = entry.contentRect.width;
    if (Math.abs(next - width) < 0.5) return;
    width = next;
    sizeCanvases();
    render();
  }).observe(track);

  // ---------- the window ----------
  function applyRange() {
    range.min = target.start;
    range.max = target.end;
    range.step = short() ? 60 : DAY;
    range.value = now;
  }

  // Zooms about the middle of the narrower window, in log span, so neither end jumps.
  function animateTo(from, to) {
    const s0 = from.end - from.start;
    const s1 = to.end - to.start;
    const narrow = s1 < s0 ? to : from;
    const c = (narrow.start + narrow.end) / 2;
    const f0 = (c - from.start) / s0;
    const f1 = (c - to.start) / s1;
    const t0 = performance.now();
    const step = (time) => {
      const k = Math.min(1, (time - t0) / WINDOW_MS);
      const e = easeInOut(k);
      const span = Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * e);
      const left = c - (f0 + (f1 - f0) * e) * span;
      view = k < 1 ? { start: left, end: left + span } : { ...to };
      render();
      if (k < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }

  // ---------- reader input ----------
  function setValueText() {
    range.setAttribute("aria-valuetext", short() ? minuteText(now) : dayText(now));
  }
  const seek = (t, final) => {
    onSeek(Math.min(target.end, Math.max(target.start, t)), { final });
    setValueText();
  };
  range.addEventListener("input", () => seek(Number(range.value), false));
  range.addEventListener("change", () => seek(Number(range.value), true));
  range.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -12, PageUp: 12 }[e.key];
    let t = null;
    if (step) t = short() ? now + Math.sign(step) * (Math.abs(step) === 1 ? DAY : 7 * DAY) : addMonths(now, step);
    else if (e.key === "Home") t = target.start;
    else if (e.key === "End") t = target.end;
    if (t == null) return;
    e.preventDefault();
    seek(t, true);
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
    const c0 = Math.round(e.clientX - box.left);
    let best = -1;
    for (let c = Math.max(0, c0 - SNAP_PX); c <= Math.min(columns.length - 1, c0 + SNAP_PX); c++) {
      const i = columns[c];
      if (i >= 0 && (best < 0 || catalog.mag[i] > catalog.mag[best])) best = i;
    }
    if (best < 0) return hideTip();
    const { title, line } = describe(best);
    tip.replaceChildren(h("p", { class: "tip-title" }, title), h("p", { class: "tip-quiet" }, line));
    tip.hidden = false;
    const qx = frac(catalog.t[best]) * width;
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

  buildAxis();
  applyRange();
  setValueText();

  // ---------- what the controller tells it ----------
  let readoutText = "";
  return {
    setCatalog(next) {
      catalog = next;
      render();
    },
    // `minute` reads to the minute (Northridge), otherwise to the month.
    setTime(t, { minute = false } = {}) {
      now = t;
      const text = minute ? minuteText(t) : monthText(t);
      if (text !== readoutText) readout.textContent = readoutText = text;
      range.value = t;
      if (!playing) setValueText();
      if (width) placeHead();
    },
    setPlaying(on) {
      playing = on;
      play.setAttribute("aria-label", on ? "Pause" : "Play");
      play.replaceChildren(on ? PAUSE_GLYPH() : PLAY_GLYPH());
      root.toggleAttribute("data-playing", on);
      if (!on) setValueText();
    },
    // The span of time the track shows; the trace, playhead, chip, axis and range follow it.
    setWindow(next) {
      if (next.start === target.start && next.end === target.end) return;
      const from = { ...view };
      target = { start: next.start, end: next.end };
      cancelAnimationFrame(anim);
      buildAxis();
      applyRange();
      if (!playing) setValueText();
      if (motion.matches || !width) {
        view = { ...target };
        render();
      } else animateTo(from, target);
    },
    setChip(pressed) {
      chip.setAttribute("aria-pressed", String(pressed));
      if (width) placeChip(); // pressed, the chip is wider by its x and must stay inside the track
    },
    announce(text) {
      status.textContent = text;
    },
  };
}
