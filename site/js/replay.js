// The quake replay: the clock and its modes, and the wiring between them, the band
// (timeline.js), the catalog (quakes.js), the map's quake marks, the store and the bus.
// Interface: docs/site-modules.md. Spec: docs/design.md section 7.
import { createCatalog, LONGEST_LIFE } from "./quakes.js";
import { createTimeline, minuteText, dayText } from "./timeline.js";
import { phone } from "./screen.js";

const YEAR = 365.25 * 86400;
const DAY = 86400;
const START = Date.UTC(1981, 0, 1, 8) / 1000; // Jan 1 1981, midnight Pacific
const END = Date.UTC(2026, 0, 1, 8) / 1000 - 60; // the last minute of 2025, Pacific
const MAX_STEP_S = 0.25; // a stalled frame advances the clock at most this much
const END_SLACK_S = 1 / 60; // a playhead within one frame of a mode's end is at its end

// A mode: how fast the clock runs, how the readout reads, the run Play makes, the window
// the track shows, and whether the marks of that window stay as residue (`keep`).
const NORMAL = {
  speed: YEAR / 2, // 1981 to 2025 in 90 seconds
  minute: false,
  from: START,
  until: END,
  window: { start: START, end: END },
  keep: false,
};

// Hand-known: the one quake the page names.
const NORTHRIDGE_WINDOW = { start: Date.UTC(1994, 0, 17, 8) / 1000, end: Date.UTC(1994, 1, 1, 8) / 1000 }; // Jan 17-31
const inNorthridge = (t) => t >= NORTHRIDGE_WINDOW.start && t <= NORTHRIDGE_WINDOW.end;
const NORTHRIDGE = {
  mainshock: Date.UTC(1994, 0, 17, 12, 30, 55) / 1000, // 4:30:55 am Pacific
  hold: 600, // ms the clock rests on the mainshock (not under reduced motion)
  // The valley and its aftershocks. The phone's map is narrow: it stands further back, so
  // the first day's marks have the hills around them instead of filling the map.
  camera: { center: [-118.537, 34.213], zoom: 10.5 },
  phoneZoom: 9.7,
  flight: 1800,
  mode: {
    speed: 12 * 3600, // the mainshock to the end of Jan 31 in 30 seconds
    minute: true,
    from: Date.UTC(1994, 0, 17, 12, 30, 55) / 1000, // the mainshock: the first frame shows it
    until: NORTHRIDGE_WINDOW.end - 60,
    window: NORTHRIDGE_WINDOW,
    keep: true,
  },
};

export function initReplay({ map, root, data, state, bus }) {
  let catalog = null;
  let onMap = false; // the map holds the catalog's points
  let t = clamp(state.get().t ?? START);
  let mode = NORMAL;
  let playing = false; // what the reader sees: true from Play (or the chip) until a pause
  let run = 0; // bumped by every stop, so a camera flight that ends late starts nothing
  let frame = 0;
  let lastFrame = 0;
  let holdUntil = 0;
  let flying = false; // the camera is on its way to Northridge: no marks yet
  let shaking = false; // the Northridge shaking contours are shown
  let aged = LONGEST_LIFE; // wall-clock seconds the last frame of a kept run has aged: its marks settle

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
    onNorthridge: () => (mode === NORTHRIDGE.mode ? leaveNorthridge() : northridge()),
    describe,
  });
  // A link into Northridge mode reopens it where it rests, under the camera the link names.
  const opened = state.get();
  if (opened.northridge && inNorthridge(t) && opened.block == null) setMode(NORTHRIDGE.mode);
  else if (opened.northridge) state.set({ northridge: false });
  timeline.setTime(t, mode);

  data.quakes().then((json) => {
    catalog = createCatalog(json);
    timeline.setCatalog(catalog);
    return map.ready;
  }).then(() => {
    if (!map.setQuakeCatalog) return; // the map does not take a catalog yet: no marks
    map.setQuakeCatalog(catalog.points());
    onMap = true;
    if (state.get().t != null) draw();
  });

  document.addEventListener("visibilitychange", () => document.hidden && playing && pause());

  // Back and forward re-apply the URL: follow the mode it names and a resting playhead moved
  // from outside. A block opening ends Northridge (the camera goes to the block); the URL
  // may name the mode before its block closes, and the mode then waits for the close.
  state.subscribe((next, prev) => {
    if (mode === NORTHRIDGE.mode && next.block != null && !Object.is(next.block, prev.block)) {
      leaveNorthridge();
      return;
    }
    const named = !!next.northridge && next.block == null;
    if (playing && named === (mode === NORTHRIDGE.mode)) return; // the running clock owns t
    const to = clamp(next.t ?? START);
    if (next.northridge && !inNorthridge(to)) {
      state.set({ northridge: false }); // a playhead outside the window ends the mode; that call follows it
      return;
    }
    const want = named ? NORTHRIDGE.mode : NORMAL;
    if (want === mode && to === t) return;
    t = to;
    setMode(want); // stops a running clock when the mode changes
    draw();
  });

  // ---------- drawing ----------
  function draw() {
    timeline.setTime(t, mode);
    if (onMap) {
      const keep = mode.keep ? mode.window : null;
      const age = mode.keep && t >= mode.until ? aged : 0; // the end of a kept run settles
      map.setQuakes(flying ? catalog.empty() : catalog.marks(t, mode.speed, { grow, keep, aged: age }));
    }
    syncShaking();
    bus.emit("time", t);
  }

  function clearMarks() {
    if (onMap) map.setQuakes(catalog.empty());
  }

  // The mainshock's shaking contours: on in Northridge mode once the camera has landed, the
  // clock has reached the mainshock and the hold on it has passed.
  function syncShaking() {
    const on = mode === NORTHRIDGE.mode && !flying && t >= NORTHRIDGE.mainshock && performance.now() >= holdUntil;
    if (on === shaking) return;
    shaking = on;
    map.setShaking?.(on);
  }

  function tick(now) {
    const dt = Math.min(MAX_STEP_S, (now - lastFrame) / 1000);
    lastFrame = now;
    if (now >= holdUntil) {
      const next = Math.min(mode.until, t + dt * mode.speed);
      if (mode === NORTHRIDGE.mode && grow && t < NORTHRIDGE.mainshock && next >= NORTHRIDGE.mainshock) {
        t = NORTHRIDGE.mainshock;
        holdUntil = now + NORTHRIDGE.hold;
      } else t = next;
    }
    draw();
    state.set({ t }); // Back and the address bar return to this moment, not to where Play was pressed
    if (t >= mode.until) return finish();
    frame = requestAnimationFrame(tick);
  }

  // ---------- modes ----------
  // Leaving a mode stops its clock and clears its marks and contours; the next draw paints
  // the new mode's. The store (and so the URL) names the mode, with its playhead in the same
  // write: the store never names Northridge with a playhead outside its window (the
  // subscriber above ends the mode when it does).
  function setMode(next) {
    if (next === mode) return;
    if (playing) {
      stop();
      show(false);
    }
    mode = next;
    clearMarks();
    syncShaking();
    timeline.setWindow(next.window);
    timeline.setChip(next === NORTHRIDGE.mode);
    state.set(next === NORTHRIDGE.mode ? { northridge: true, t } : { northridge: false });
  }

  // ---------- transport ----------
  // Plays the current mode from the playhead to its end; from its start when already there.
  function play() {
    if (playing) return;
    if (t >= mode.until - mode.speed * END_SLACK_S) t = mode.from;
    show(true);
    start();
    timeline.announce("Playing");
  }

  function start() {
    cancelAnimationFrame(frame); // a settle still running
    lastFrame = performance.now();
    aged = 0;
    const atMainshock = mode === NORTHRIDGE.mode && grow && t === NORTHRIDGE.mainshock;
    holdUntil = atMainshock ? lastFrame + NORTHRIDGE.hold : 0;
    frame = requestAnimationFrame(tick);
  }

  // Stops the clock and cancels a start still waiting on the camera.
  function stop() {
    cancelAnimationFrame(frame);
    run++;
    flying = false;
    holdUntil = 0;
    aged = LONGEST_LIFE;
  }

  // What the button, the band and the store say.
  function show(on) {
    playing = on;
    timeline.setPlaying(on);
    state.set(on ? { playing: true } : { playing: false, t });
  }

  function pause() {
    stop();
    show(false);
    timeline.announce(`Paused, ${dayText(t)}`);
  }

  // The end of a mode's run: the window stays; the marks go, unless the mode keeps them,
  // and then the last frame stays until the mode is left, its marks settled to their
  // residue, so the mainshock is the brightest mark left.
  function finish() {
    stop();
    show(false);
    if (!mode.keep) clearMarks();
    else settle();
    timeline.announce(mode === NORMAL ? "End of catalog" : `Paused, ${dayText(t)}`);
  }

  // The marks still alive at the end of a kept run live out their lives with the playhead at
  // rest; under reduced motion they are drawn settled at once.
  function settle() {
    if (!grow) return draw();
    const from = performance.now();
    aged = 0;
    const step = (now) => {
      aged = Math.min(LONGEST_LIFE, (now - from) / 1000);
      draw();
      if (aged < LONGEST_LIFE) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  // A drag pauses the replay; a keyboard step keeps it running. A seek stays in the
  // window shown, so it keeps the mode.
  function seek(next, { final }) {
    if (playing && !final) pause();
    else if (!playing) stop(); // ends a settle still running
    t = clamp(next);
    draw();
    if (final) state.set({ t });
  }

  // The button reads Pause through the camera's flight; the clock starts when it lands.
  // The view being left is written first (a running clock stops where it is), so Back
  // returns to it.
  async function northridge() {
    stop();
    if (playing) show(false);
    bus.emit("deselect"); // the block panel would cover the valley
    t = NORTHRIDGE.mode.from;
    setMode(NORTHRIDGE.mode); // the URL names the mode while it plays
    flying = true;
    draw();
    show(true);
    timeline.announce("Northridge, January 17, 1994");
    const id = run;
    await map.flyTo(northridgeCamera(), { duration: NORTHRIDGE.flight });
    if (id !== run) return;
    flying = false;
    start();
  }

  // Back to the whole catalog on a clean map, the playhead where it was.
  function leaveNorthridge() {
    pause();
    setMode(NORMAL);
    timeline.setTime(t, mode);
  }

  // Tooltip words for one quake: a magnitude and a date. Only Northridge has a name.
  function describe(i) {
    const mag = catalog.mag[i];
    const named = mag >= 6.5 && Math.abs(catalog.t[i] - NORTHRIDGE.mainshock) < 120;
    return { title: `${named ? "Northridge, " : ""}M${mag.toFixed(1)}`, line: minuteText(catalog.t[i]) };
  }
}

const clamp = (t) => Math.min(END, Math.max(START, t));
const northridgeCamera = () => (phone.matches ? { ...NORTHRIDGE.camera, zoom: NORTHRIDGE.phoneZoom } : NORTHRIDGE.camera);
