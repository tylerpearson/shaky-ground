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
// The pipeline title-cases street names word by word, which leaves ordinals as "5Th" and
// "22Nd". Every address and street name passes through here on its way in.
const streetCase = (text) => text?.replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, (_, n, suffix) => n + suffix.toLowerCase()) ?? null;

const record = (fields) => ({
  id: null, city: null, yb: null, era: null, h: null, flags: 0, rt: 0, blk: null, u: null,
  lon: null, lat: null, ...fields, addr: streetCase(fields.addr),
});

// From a `buildings` vector tile feature; lngLat is where the pointer hit it.
export function fromTile(feature, lngLat) {
  const p = feature.properties;
  const flags = ZONES.reduce((bits, zone) => (p[zone.key] ? bits | zone.bit : bits), 0);
  return record({
    id: feature.id, addr: p.addr ?? null, yb: p.yb ?? null, era: p.era ?? null, h: p.h ?? null, flags,
    rt: p.rt ?? 0, blk: p.blk ?? null, u: p.u ?? null, lon: lngLat?.lng ?? null, lat: lngLat?.lat ?? null,
  });
}

// From a row of data/blocks/<zip>.json: [id, addr, yb, era, h, flags, rt, lon, lat].
export function fromBlockRow([id, addr, yb, era, h, flags, rt, lon, lat], block) {
  return record({ id, addr, city: block.city, yb, era, h: h || null, flags, rt: rt || 0, blk: block.key, lon, lat });
}

// From a search entry: [label, lon, lat, blockKey, id, yb, flags, rt], trailing blanks dropped.
// The label is "{address}, {City}".
export function fromSearch([label, lon, lat, blk = null, id = null, yb = null, flags = 0, rt = 0]) {
  const cut = label.lastIndexOf(", ");
  return record({
    id, addr: cut < 0 ? label : label.slice(0, cut), city: cut < 0 ? null : label.slice(cut + 2),
    yb, era: eraOf(yb), flags, rt, blk, lon, lat,
  });
}

// ---------- search shards ----------
// The shard for an address or typed query, as the pipeline assigns it: drop the house number
// (and fraction), then a single-letter direction when more follows, and take the next two
// letters or digits.
const DIRECTIONS = new Set(["n", "s", "e", "w"]);
export function searchShard(text) {
  const words = text.split("#")[0].toLowerCase().split(/\s+/).filter(Boolean);
  while (words.length && /^[0-9/]+$/.test(words[0])) words.shift();
  if (words.length > 1 && DIRECTIONS.has(words[0])) words.shift();
  return words.join("").replace(/[^a-z0-9]/g, "").slice(0, 2) || null;
}

const zipOf = (blockKey) => blockKey.slice(blockKey.lastIndexOf("-") + 1);

const dataDir = "data"; // pipeline outputs (docs/architecture.md)
const contentDir = "content"; // hand-built, cited content

// Where the map's tile archives live. The map can start on these before any JSON arrives.
export const TILES = {
  buildingsDir: `${dataDir}/buildings`, cellsUrl: `${dataDir}/cells.pmtiles`, zonesUrl: `${dataDir}/zones.pmtiles`,
};

export async function loadData() {
  const [meta, searchIndex, milestones] = await Promise.all([
    getJSON(`${dataDir}/meta.json`),
    getJSON(`${dataDir}/search/index.json`),
    getJSON(`${contentDir}/milestones.json`),
  ]);
  const shards = new Set(searchIndex.shards);

  const zipBlocks = cached((zip) => getJSON(`${dataDir}/blocks/${zip}.json`));
  const shardRecords = cached((shard) => getJSON(`${dataDir}/search/${shard}.json`).then((rows) => rows.map(fromSearch)));
  const quakes = cached(() => getJSON(`${dataDir}/quakes.json`));

  return {
    meta,
    milestones,

    // The quake catalog, columnar: { source, minMag, t, lon, lat, depth, mag }.
    quakes: () => quakes("all"),

    // One side of one hundred-block with its buildings as records, or null when the key
    // names none (or its ZIP file won't load).
    async block(key) {
      if (!key) return null;
      const found = await zipBlocks(zipOf(key)).then((blocks) => blocks[key], () => null);
      if (!found) return null;
      const { b, ...block } = { key, ...found, street: streetCase(found.street) };
      return { ...block, buildings: b.map((row) => fromBlockRow(row, block)) };
    },

    // Every address record in the shard `text` falls in, or [] when no shard does.
    searchEntries(text) {
      const shard = searchShard(text);
      return shard && shards.has(shard) ? shardRecords(shard) : Promise.resolve([]);
    },
  };
}
