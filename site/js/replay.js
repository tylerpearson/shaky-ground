// The quake replay: the clock, and the wiring between it, the band (timeline.js), the
// catalog (quakes.js), the map's `quakes` source, the store and the bus.
// Interface: docs/site-modules.md. Spec: docs/design.md section 7.
import { createCatalog } from "./quakes.js";
import { createTimeline, minuteText } from "./timeline.js";

const YEAR = 365.25 * 86400;
const DAY = 86400;
const START = Date.UTC(1981, 0, 1, 8) / 1000; // Jan 1 1981, midnight Pacific
const END = Date.UTC(2026, 0, 1, 8) / 1000 - 60; // the last minute of 2025, Pacific
const NORMAL = { speed: YEAR / 2, minute: false }; // 1981 to 2025 in 90 seconds
const MARKS_MS = 1000 / 30; // map source and "time" events at most 30 times a second
const MAX_STEP_S = 0.25; // a stalled frame advances the clock at most this much

// Hand-known: the one quake the page names.
const NORTHRIDGE = {
  at: Date.UTC(1994, 0, 17, 12, 30) / 1000, // 4:30 am Pacific, a minute before the mainshock
  mainshock: Date.UTC(1994, 0, 17, 12, 30, 55) / 1000,
  days: 14,
  mode: { speed: 12 * 3600, minute: true }, // 14 days in 28 seconds
  camera: { center: [-118.537, 34.213], zoom: 10.5 },
};

export function initReplay({ map, root, data, state, bus }) {
  let catalog = null;
  let t = clamp(state.get().t ?? START);
  let mode = NORMAL;
  let stopAt = END;
  let playing = false;
  let frame = 0;
  let lastFrame = 0;
  let lastMarks = 0;
  let marksShown = false;

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let grow = !motion.matches;
  motion.addEventListener("change", () => {
    grow = !motion.matches;
    if (!playing) draw();
  });

  const timeline = createTimeline(root, {
    start: START,
    end: END,
    chipAt: NORTHRIDGE.mainshock,
    onToggle: () => (playing ? pause() : play()),
    onSeek: seek,
    onNorthridge: northridge,
    describe,
  });
  timeline.setTime(t);

  data.quakes().then((json) => {
    catalog = createCatalog(json);
    timeline.setCatalog(catalog);
    if (state.get().t != null) draw();
  });

  document.addEventListener("visibilitychange", () => document.hidden && playing && pause());

  // ---------- drawing ----------
  function draw() {
    timeline.setTime(t, mode);
    if (!catalog) return;
    const marks = catalog.marks(t, mode.speed, { grow });
    if (marks.features.length || marksShown) map.setQuakes(marks);
    marksShown = marks.features.length > 0;
    bus.emit("time", t);
  }

  function tick(now) {
    const dt = Math.min(MAX_STEP_S, (now - lastFrame) / 1000);
    lastFrame = now;
    t = Math.min(stopAt, t + dt * mode.speed);
    if (t >= stopAt) {
      draw();
      return pause();
    }
    if (now - lastMarks >= MARKS_MS) {
      lastMarks = now;
      draw();
    } else {
      timeline.setTime(t, mode); // the playhead moves every frame; the marks at 30 fps
    }
    frame = requestAnimationFrame(tick);
  }

  // ---------- transport ----------
  // Plays from the playhead to `until` (the start again when it is already there).
  function play({ until = END, as = NORMAL } = {}) {
    if (playing) return;
    if (t >= until - DAY) t = START; // the slider's last day counts as the end
    mode = as;
    stopAt = until;
    playing = true;
    timeline.setPlaying(true);
    state.set({ playing: true });
    lastFrame = lastMarks = performance.now();
    frame = requestAnimationFrame(tick);
  }

  // Stops the clock without telling anyone; pause() and northridge() decide what follows.
  function halt() {
    cancelAnimationFrame(frame);
    playing = false;
  }

  function pause() {
    halt();
    timeline.setPlaying(false);
    state.set({ playing: false, t });
  }

  // A drag pauses the replay; a keyboard step keeps it running.
  function seek(next, { final }) {
    if (playing && !final) pause();
    t = clamp(next);
    mode = NORMAL;
    if (playing) stopAt = END;
    draw();
    if (final) state.set({ t });
  }

  function northridge() {
    halt(); // the store stays `playing` through the jump
    map.flyTo(NORTHRIDGE.camera, { duration: 2400 });
    t = NORTHRIDGE.at;
    mode = NORTHRIDGE.mode;
    draw();
    play({ until: NORTHRIDGE.at + NORTHRIDGE.days * DAY, as: NORTHRIDGE.mode });
  }

  // Tooltip words for one quake: a magnitude and a date. Only Northridge has a name.
  function describe(i) {
    const mag = catalog.mag[i];
    const named = mag >= 6.5 && Math.abs(catalog.t[i] - NORTHRIDGE.mainshock) < 120;
    return { title: `${named ? "Northridge, " : ""}M${mag.toFixed(1)}`, line: minuteText(catalog.t[i]) };
  }
}

const clamp = (t) => Math.min(END, Math.max(START, t));
