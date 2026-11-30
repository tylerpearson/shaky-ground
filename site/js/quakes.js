// The quake catalog as typed arrays, and the two things the replay asks of it: the marks on
// the map at a moment, and the seismogram trace of the whole catalog. No DOM, no map.
// Mark formulas: docs/design.md section 7.

const MAX_LIFE = 7; // seconds of wall-clock time the largest mark stays on screen
const MAX_MARKS = 4000; // newest marks kept per frame

const lifeOf = (mag) => Math.min(MAX_LIFE, Math.max(0.6, 0.6 + 1.4 * (mag - 2)));
const radiusOf = (mag) => 2.5 * 1.55 ** (mag - 2);

// columnar JSON { t, lon, lat, mag } (sorted by t) -> typed arrays + precomputed mark terms
export function createCatalog(json) {
  const n = json.t.length;
  const t = Int32Array.from(json.t);
  const lon = Float32Array.from(json.lon);
  const lat = Float32Array.from(json.lat);
  const mag = Float32Array.from(json.mag);
  const life = new Float32Array(n);
  const r0 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    life[i] = lifeOf(mag[i]);
    r0[i] = radiusOf(mag[i]);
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

  // Reused across frames: one feature object per slot, one array, one collection.
  const pool = [];
  const features = [];
  const collection = { type: "FeatureCollection", features };
  const picked = new Int32Array(MAX_MARKS);
  const slot = (k) => (pool[k] ??= {
    type: "Feature", geometry: { type: "Point", coordinates: [0, 0] }, properties: { r: 0, o: 0 },
  });

  return {
    n, t, lon, lat, mag,
    after,

    // The marks on the map when the playhead is at `time` and the clock runs `speed` catalog
    // seconds per wall-clock second. A quake's age is wall-clock seconds since it happened,
    // over its life. The returned collection is the same object every call.
    marks(time, speed, { grow = true } = {}) {
      const hi = after(time);
      const lo = after(time - MAX_LIFE * speed);
      let count = 0;
      for (let i = hi - 1; i >= lo && count < MAX_MARKS; i--) {
        if ((time - t[i]) / speed < life[i]) picked[count++] = i;
      }
      features.length = count;
      for (let k = 0; k < count; k++) {
        const i = picked[count - 1 - k]; // oldest first, so the newest draw on top
        const a = (time - t[i]) / speed / life[i];
        const feature = slot(k);
        feature.geometry.coordinates[0] = lon[i];
        feature.geometry.coordinates[1] = lat[i];
        feature.properties.r = grow ? r0[i] * (1 + 0.8 * a) : r0[i];
        feature.properties.o = (1 - a) * (1 - a);
        features[k] = feature;
      }
      return collection;
    },

    // For each of `columns` equal slices of [start, end), the index of its largest quake, or -1.
    columns(columns, start, end) {
      const out = new Int32Array(columns).fill(-1);
      const scale = columns / (end - start);
      for (let i = 0; i < n; i++) {
        const c = Math.min(columns - 1, Math.max(0, Math.floor((t[i] - start) * scale)));
        if (out[c] < 0 || mag[i] > mag[out[c]]) out[c] = i;
      }
      return out;
    },
  };
}
