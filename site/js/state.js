// The store, and its mirror in the URL hash. Views subscribe and redraw from the store;
// nothing else holds UI state.
//   camera    { center: [lon, lat], zoom, pitch, bearing }, a mirror of the map's camera
//   zones     { liq, sl, ap } zone switches
//   block     open block key, or null
//   building  selected building id, or null
//   t         the replay playhead, epoch seconds, or null for the start; kept current while it plays
//   playing   the replay is running
//   northridge  the replay is in its Northridge mode
// Who writes which key is in docs/site-modules.md.
export function createStore(initial) {
  let state = { ...initial };
  const subscribers = new Set();
  return {
    get: () => state,
    set(patch) {
      const next = { ...state, ...patch };
      if (Object.keys(next).every((k) => Object.is(next[k], state[k]))) return;
      const prev = state;
      state = next;
      subscribers.forEach((fn) => fn(state, prev));
    },
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
  };
}

// True when any of the named keys changed between two states.
export const changed = (state, prev, ...keys) => !prev || keys.some((k) => !Object.is(state[k], prev[k]));

// ---------- URL hash ----------
// #map=zoom/lat/lon/bearing/pitch&zones=liq,sl,ap&block=<key>&b=<id>&t=<epoch seconds>&replay=northridge
// Every part is optional. parseHash returns only the keys the hash names, so the caller's
// defaults fill the rest.
const ZONE_KEYS = ["liq", "sl", "ap"];
const round = (n, places) => Number(n.toFixed(places));

function parseCamera(text) {
  const [zoom, lat, lon, bearing = 0, pitch = 0] = text.split("/").map(Number);
  const ok = [zoom, lat, lon, bearing, pitch].every(Number.isFinite) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return ok ? { center: [lon, lat], zoom, bearing, pitch } : null;
}

export const formatCamera = ({ center, zoom, bearing, pitch }) =>
  [round(zoom, 2), round(center[1], 5), round(center[0], 5), round(bearing, 1), round(pitch, 1)].join("/");

export function parseHash(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const out = {};
  const camera = params.has("map") && parseCamera(params.get("map"));
  if (camera) out.camera = camera;
  if (params.has("zones")) {
    const on = new Set(params.get("zones").split(","));
    out.zones = Object.fromEntries(ZONE_KEYS.map((k) => [k, on.has(k)]));
  }
  if (params.get("block")) out.block = params.get("block");
  const building = Number(params.get("b"));
  if (params.get("b") && Number.isInteger(building)) out.building = building;
  const t = Number(params.get("t"));
  if (params.get("t") && Number.isFinite(t)) out.t = t;
  if (params.get("replay") === "northridge") out.northridge = true;
  return out;
}

// The hash for a state. Zone switches still at their defaults are left out of the URL.
export function formatHash(state, defaults = {}) {
  const parts = [];
  if (state.camera) parts.push(`map=${formatCamera(state.camera)}`);
  const asDefault = ZONE_KEYS.every((k) => !!state.zones?.[k] === !!defaults.zones?.[k]);
  if (!asDefault) parts.push(`zones=${ZONE_KEYS.filter((k) => state.zones[k]).join(",")}`);
  if (state.block) parts.push(`block=${encodeURIComponent(state.block)}`);
  if (state.building != null) parts.push(`b=${state.building}`);
  if (state.t != null) parts.push(`t=${Math.round(state.t)}`);
  if (state.northridge) parts.push("replay=northridge");
  return parts.length ? `#${parts.join("&")}` : "";
}

// A change that should get its own history entry, so Back undoes it: a different block,
// a different card (a building with no block), a zone switch, or entering or leaving the
// Northridge mode. The camera, the playhead and picks inside the open block only update the
// current entry: they move too often to each be a step.
const navigates = (state, prev) =>
  changed(state, prev, "block", "zones", "northridge") || (state.block == null && changed(state, prev, "building"));

// Keeps the address bar in step with the store: history.pushState for a change that
// navigates, history.replaceState for the rest. Before the push, the entry being left is
// rewritten with the state just before the change, so Back returns to where the reader was
// (the replay keeps `t` current while it plays), not to its last throttled write.
// Returns { quietly(fn) }: what `fn` (awaited) changes came from the URL itself, so it adds
// no history; the hash is then written once, which drops anything in it that named nothing.
// onWrite(hash) is called after each write with the hash now in the address bar, so the
// caller can tell its own writes from the reader's.
export function syncHash(store, defaults, { onWrite } = {}) {
  let timer = null;
  let push = false;
  let quiet = 0;
  const put = (state, how) => {
    const hash = formatHash(state, defaults);
    if (hash !== location.hash) history[how](null, "", hash || location.pathname + location.search);
    onWrite?.(location.hash);
  };
  const write = () => {
    clearTimeout(timer);
    timer = null;
    put(store.get(), push ? "pushState" : "replaceState");
    push = false;
  };
  store.subscribe((state, prev) => {
    if (!changed(state, prev, "camera", "zones", "block", "building", "t", "northridge")) return;
    if (quiet) return;
    if (!push && navigates(state, prev)) {
      put(prev, "replaceState");
      push = true;
    }
    timer ??= setTimeout(write, 200); // Safari throttles replaceState; a drag ends in one write
  });
  return {
    async quietly(fn) {
      quiet++;
      try {
        await fn();
      } finally {
        quiet--;
        if (!quiet) {
          push = false;
          write();
        }
      }
    },
  };
}
