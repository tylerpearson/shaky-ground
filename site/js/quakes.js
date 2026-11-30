// The quake catalog as typed arrays, and what the replay asks of it: the points the map
// holds once, the marks on them at a moment, and the seismogram trace over a span of time.
// No DOM, no map. Mark formulas: docs/design.md section 7.

const MAX_LIFE = 8; // seconds of wall-clock time the largest mark stays on screen
export const LONGEST_LIFE = MAX_LIFE; // aged this long, every kept mark has settled
const MAX_MARKS = 4000; // newest marks kept per frame (the Northridge window holds 1,906)
// The residue a kept mark settles to: opacity by magnitude, so the aftershocks build up as
// faint dots while the mainshock stays plain (M4 and below 0.14, M5 0.22, M6 0.36, M6.7 0.5),
// and radius as a share of the base radius (0.4 x base).
const FLOOR_O = 0.14;
const FLOOR_MAG = 4, FLOOR_STEP = 1.6, FLOOR_MAX = 0.5;
const floorOf = (mag) => Math.min(FLOOR_MAX, FLOOR_O * FLOOR_STEP ** Math.max(0, mag - FLOOR_MAG));
const FLOOR_R = 0.4;
// Opacity is 1 - a^2: a mark holds near full strength for most of its life and fades at the
// end, so it can be followed against the dark cells.
const fade = (a) => 1 - a * a;
const GROW = 0.5; // a mark widens by this share of its radius over its life

const lifeOf = (mag) => Math.min(MAX_LIFE, Math.max(1.2, 1.2 + 1.4 * (mag - 2)));
const radiusOf = (mag) => 4.5 * 1.6 ** (mag - 2);

// columnar JSON { t, lon, lat, mag } (sorted by t) -> typed arrays + precomputed mark terms
export function createCatalog(json) {
  const n = json.t.length;
  const t = Int32Array.from(json.t);
  const lon = Float32Array.from(json.lon);
  const lat = Float32Array.from(json.lat);
  const mag = Float32Array.from(json.mag);
  const life = new Float32Array(n);
  const r0 = new Float32Array(n);
  const floor = new Float32Array(n); // a kept mark's residue opacity
  for (let i = 0; i < n; i++) {
    life[i] = lifeOf(mag[i]);
    r0[i] = radiusOf(mag[i]);
    floor[i] = floorOf(mag[i]);
  }

  // First index whose time is > time (upper bound).
  const after = (time) => {
    let lo = 0, hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (t[mid] <= time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  // Reused across frames: the map reads the first `n` entries.
  const marks = {
    n: 0,
    ids: new Int32Array(MAX_MARKS),
    r: new Float32Array(MAX_MARKS),
    o: new Float32Array(MAX_MARKS),
  };

  return {
    n, t, lon, lat, mag,
    after,

    // Every quake as a point; feature id i is the catalog index the marks name.
    points() {
      const features = new Array(n);
      for (let i = 0; i < n; i++) {
        features[i] = { type: "Feature", id: i, geometry: { type: "Point", coordinates: [lon[i], lat[i]] }, properties: {} };
      }
      return { type: "FeatureCollection", features };
    },

    // The marks on the map when the playhead is at `time` and the clock runs `speed` catalog
    // seconds per wall-clock second. A quake's age is wall-clock seconds since it happened,
    // over its life. Oldest first, so the newest draw on top. Same object every call.
    // `keep` ({ start, end } in epoch seconds, or null): quakes in that span do not leave
    // when their life ends but settle at their residue floor, so the sequence builds up.
    // `aged`: wall-clock seconds added to every mark's age, so the marks of a stopped clock
    // can live out their lives (LONGEST_LIFE settles them all).
    marks(time, speed, { grow = true, keep = null, aged = 0 } = {}) {
      const hi = after(time);
      let lo = after(time - Math.max(0, MAX_LIFE - aged) * speed);
      if (keep) lo = Math.min(lo, after(Math.ceil(keep.start) - 1));
      const kept = (i) => keep !== null && t[i] >= keep.start && t[i] < keep.end;
      const ageOf = (i) => ((time - t[i]) / speed + aged) / life[i]; // a share of its life
      let count = 0;
      for (let i = hi - 1; i >= lo && count < MAX_MARKS; i--) {
        if (ageOf(i) < 1 || kept(i)) count++;
      }
      let k = count;
      for (let i = hi - 1; i >= lo && k > 0; i--) {
        const a = ageOf(i);
        const stays = kept(i);
        if (a >= 1 && !stays) continue;
        k--;
        marks.ids[k] = i;
        const r = grow ? r0[i] * (1 + GROW * Math.min(1, a)) : r0[i];
        const o = fade(Math.min(1, a));
        if (!stays || o >= floor[i]) {
          marks.r[k] = r;
          marks.o[k] = o;
        } else {
          // Past the age at which its fade meets its floor, the mark shrinks to the floor's size.
          const settle = Math.sqrt(1 - floor[i]);
          const s = Math.min(1, (a - settle) / (1 - settle));
          const from = grow ? r0[i] * (1 + GROW * settle) : r0[i];
          marks.r[k] = from + (r0[i] * FLOOR_R - from) * s;
          marks.o[k] = floor[i];
        }
      }
      marks.n = count;
      return marks;
    },

    // No marks: the same object, emptied.
    empty() {
      marks.n = 0;
      return marks;
    },

    // For each of `columns` equal slices of [start, end), the index of its largest quake, or -1.
    columns(columns, start, end) {
      const out = new Int32Array(columns).fill(-1);
      const scale = columns / (end - start);
      // t is whole seconds: after(ceil(x) - 1) is the first index with t >= x.
      for (let i = after(Math.ceil(start) - 1), stop = after(Math.ceil(end) - 1); i < stop; i++) {
        const c = Math.min(columns - 1, Math.floor((t[i] - start) * scale));
        if (out[c] < 0 || mag[i] > mag[out[c]]) out[c] = i;
      }
      return out;
    },
  };
}
