// Loads the site's JSON and turns every row into one building record shape (documented in
// docs/site-modules.md), whichever file or tile it came from. meta, the milestones and the
// search index load up front; blocks load one ZIP file at a time, search one shard at a
// time and the quake catalog on first use, each cached. Shapes stream as tiles in the map.
import { ZONES, eraOf } from "./era.js";

const getJSON = (url) => fetch(url).then((r) => {
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
});

// Memoizes an async loader by key; a failed load is forgotten so it can be retried.
function cached(load) {
  const cache = new Map();
  return (key) => {
    if (!cache.has(key)) cache.set(key, load(key).catch((err) => {
      cache.delete(key);
      throw err;
    }));
    return cache.get(key);
  };
}

// ---------- building records ----------
// `u`, `rt` and `ry` are only on a parcel's primary footprint; every other footprint of the
// parcel carries none of them.
const record = (fields) => ({
  id: null, addr: null, city: null, yb: null, era: null, h: null, flags: 0, rt: 0, ry: null, blk: null, u: null,
  lon: null, lat: null, ...fields,
});

// From a `buildings` vector tile feature; lngLat is the middle of its footprint.
export function fromTile(feature, lngLat) {
  const p = feature.properties;
  const flags = ZONES.reduce((bits, zone) => (p[zone.key] ? bits | zone.bit : bits), 0);
  return record({
    id: feature.id, addr: p.addr ?? null, yb: p.yb ?? null, era: p.era ?? null, h: p.h ?? null, flags,
    rt: p.rt ?? 0, ry: p.ry ?? null, blk: p.blk ?? null, u: p.u ?? null, lon: lngLat?.lng ?? null, lat: lngLat?.lat ?? null,
  });
}

// From a row of data/blocks/<zip>.json: [id, addr, yb, era, h, flags, rt, lon, lat, ry].
export function fromBlockRow([id, addr, yb, era, h, flags, rt, lon, lat, ry], block) {
  return record({ id, addr, city: block.city, yb, era, h: h || null, flags, rt: rt || 0, ry: ry || null, blk: block.key, lon, lat });
}

// From a search entry: [label, lon, lat, blockKey, id, yb, flags, rt, ry], trailing blanks
// dropped. The label is "{address}, {City}".
export function fromSearch([label, lon, lat, blk = null, id = null, yb = null, flags = 0, rt = 0, ry = null]) {
  const cut = label.lastIndexOf(", ");
  return record({
    id, addr: cut < 0 ? label : label.slice(0, cut), city: cut < 0 ? null : label.slice(cut + 2),
    yb, era: eraOf(yb), flags, rt: rt || 0, ry: ry || null, blk, lon, lat,
  });
}

// ---------- search shards ----------
// The street string of an address or typed query, as the pipeline shards it: drop the house
// number (and fraction), then a single-letter direction when more follows, and keep the
// letters and digits of the rest. Its shard is the longest listed key (2 to 4 characters)
// that is a prefix of it (docs/architecture.md, Search).
const DIRECTIONS = new Set(["n", "s", "e", "w"]);
const SHARD_KEY = { min: 2, max: 4 };
export function streetKey(text) {
  const words = text.split("#")[0].toLowerCase().split(/\s+/).filter(Boolean);
  while (words.length && /^[0-9/]+$/.test(words[0])) words.shift();
  if (words.length > 1 && DIRECTIONS.has(words[0])) words.shift();
  return words.join("").replace(/[^a-z0-9]/g, "");
}

const pending = Symbol("pending");

// The shard for a street string: the listed key, or `pending` when no listed key is a prefix
// of it yet but longer listed keys start with it (another letter will name one), or null.
function shardOf(street, keys, starts) {
  for (let n = Math.min(SHARD_KEY.max, street.length); n >= SHARD_KEY.min; n--) {
    if (keys.has(street.slice(0, n))) return street.slice(0, n);
  }
  return starts.has(street) ? pending : null;
}

// Every proper prefix of a listed key, the empty string included (a house number alone).
function prefixesOf(keys) {
  const starts = new Set();
  for (const key of keys) for (let n = 0; n < key.length; n++) starts.add(key.slice(0, n));
  return starts;
}

// The ZIP a block key ends in: "n-spring-st-200-even-90012" -> "90012".
export const zipOf = (blockKey) => blockKey.slice(blockKey.lastIndexOf("-") + 1);

const dataDir = "data"; // pipeline outputs (docs/architecture.md)
const contentDir = "content"; // hand-built, cited content

// Where the map's tile archives live. The map can start on these before any JSON arrives.
export const TILES = {
  buildingsDir: `${dataDir}/buildings`, cellsUrl: `${dataDir}/cells.pmtiles`, zonesUrl: `${dataDir}/zones.pmtiles`,
  outsideUrl: `${dataDir}/outside.json`, shakingUrl: `${dataDir}/shakemap-northridge.json`,
};

export async function loadData() {
  const [meta, searchIndex, milestones] = await Promise.all([
    getJSON(`${dataDir}/meta.json`),
    getJSON(`${dataDir}/search/index.json`),
    getJSON(`${contentDir}/milestones.json`),
  ]);
  const shards = new Set(searchIndex.shards);
  const shardStarts = prefixesOf(shards);

  const zipBlocks = cached((zip) => getJSON(`${dataDir}/blocks/${zip}.json`));
  const shardRecords = cached((shard) => getJSON(`${dataDir}/search/${shard}.json`).then((rows) => rows.map(fromSearch)));
  const quakes = cached(() => getJSON(`${dataDir}/quakes.json`));

  return {
    meta,
    milestones,

    // The quake catalog, columnar: { source, minMag, t, lon, lat, mag }.
    quakes: () => quakes("all"),

    // One side of one hundred-block with its buildings as records, or null when the key
    // names none (or its ZIP file won't load).
    async block(key) {
      if (!key) return null;
      const found = await zipBlocks(zipOf(key)).then((blocks) => blocks[key], () => null);
      if (!found) return null;
      const { b, ...block } = { key, ...found };
      return { ...block, buildings: b.map((row) => fromBlockRow(row, block)) };
    },

    // Every address record in the shard `text` falls in; [] when no shard holds it; null when
    // the text is too short to name its shard yet.
    searchEntries(text) {
      const shard = shardOf(streetKey(text), shards, shardStarts);
      if (shard === pending) return Promise.resolve(null);
      return shard ? shardRecords(shard) : Promise.resolve([]);
    },
  };
}
