# Shaky Ground: data contract

This file is the contract between the pipeline (`pipeline/`), the site (`site/`) and hosting.
Field names are exact. The product brief is `docs/plan.md`. The sibling project
`~/projects/la-city-map` solved most plumbing; copy and adapt, never import across repos.

Framing rule for every word on the site: show zones and eras, never verdicts. Never call a
building unsafe; never imply that "not evaluated" means safe.

## Pipeline steps (Python 3.12 stdlib + tippecanoe + pmtiles)

Every step that reads the buildings store accepts `--limit-bbox=W,S,E,N` for quick dev runs;
`build.py` and `tiles.sh` follow whatever `join.py` last wrote.
`pipeline/config.py` holds paths, the county bbox, era buckets and flag bits.
`pipeline/geo.py` holds centroid / bbox / area / point-in-polygon / `GridIndex` / `boundary_distance_m`.
Centroid and area work relative to the ring's first vertex (raw lon×lat products lose tens
of meters to cancellation on building-sized rings).

| Script | Reads | Writes |
|---|---|---|
| `fetch_buildings.py` (done, running) | County Building Outlines 2020 FeatureServer, `CODE='Building'` | `data/raw/buildings.sqlite`: `b(oid INTEGER PK, data BLOB)`, zlib JSON `{"g": geometry, "h": HEIGHT, "e": ELEV, "a": AREA}` |
| `fetch_zones.py` | CGS liquefaction, landslide, Alquist-Priolo FeatureServers; CGS `IW_Regulatory` quads; USGS Qfaults | `data/raw/zones/{liq,slide,ap,quads,faults}.geojson` (EPSG:4326, features whose bbox meets `COUNTY_BBOX`, not cut), `data/raw/zones/sources.json` |
| `fetch_retrofits.py` | LADBS permits `pi9x-tg5x`, `dyxf-7hc4`, `e67z-kt2n` | `data/raw/retrofits.json`: `{apn: [{"y": issueYear, "k": "ss"|"ndc", "p": permitNbr, "s": statusDesc}]}` (apn = 10-digit AIN; a permit matching both kinds appears once per kind; includes pre-2015 voluntary Div. 93/95 retrofits, filter on `y` for the mandatory era). `data/raw/retrofits.meta.json`: inclusion rules, counts by kind/year/status, ordinance citations (Ord. 183893 covers both programs; 183894 is unrelated), City lookup URLs |
| `quakes.py` | SCEDC Hauksson–Yang–Shearer relocated catalog where it covers, USGS ComCat otherwise | `site/data/quakes.json` |
| `zones.py` | `data/raw/zones/*` | `data/build/zones/{liq,slide,ap,noeval,faults}.ndjson` (simplified); `load_zone_index()` for `join.py` |
| `join.py` (+`stores.py`, `roll.py`) | buildings store, parcel store, zones, retrofits | `data/build/buildings.ndjson`, `data/build/join.json` (counts, match kinds, timings) |
| `build.py` (+`grid.py`, `blocks.py`, `search_index.py`, `summaries.py`) | `buildings.ndjson`, `join.json`, `site/data/quakes.json` | `data/build/cells.ndjson`, `site/data/blocks/<zip>.json`, `site/data/search/*`, `site/data/meta.json` |
| `spike.py` | every source | stdout: row counts, fields, HEIGHT unit check, one joined Eagle Rock building |
| `tiles.sh` (+`split_tiles.py`) | `data/build/*` | `site/data/buildings/*.pmtiles`, `cells.pmtiles`, `zones.pmtiles` |

### Zones (`fetch_zones.py`, `zones.py`)
- `IW_Regulatory` lists only quads with a regulatory map. `ZoneType`: `ll` = Seismic Hazard
  Zone map (liquefaction + landslide) only, `ap` = Alquist-Priolo map only, `all` = both
  (evidence: each quad's `PopupInfo` links a "Seismic Hazard Zone Report", "Fault Evaluation
  Report(s)", or both; every liq/slide polygon's `QUAD_NAME` is an `all`/`ll` quad).
- `ne` = centroid outside every `all`/`ll` quad polygon (so `ap`-only and unlisted quads).
  The `noeval` tile layer is nominal 7.5′ quad rectangles holding sampled building centroids
  that test `ne`; props `code` (USGS quad code) and `q` (name, when CGS lists the quad).
- Tile props: `liq`/`slide`/`ap`: `q` (quad name). `faults`: `n` name, `age` 0 historic /
  1 latest Quaternary / 2 late Quaternary / 3 undifferentiated Quaternary, `slip` 0 >5 /
  1 1–5 / 2 0.2–1 / 3 <0.2 mm/yr (omitted if unspecified), `inf` 1 = inferred/approximate.
- API: `zones.load_zone_index().flags(lon, lat)` → bit OR of `config.LIQ|SLIDE|AP|NOEVAL`;
  `zones.flag_props(mask)` → `{"liq":1,"sl":1,"ap":1,"ne":1}` subset. Exact against the raw
  (unsimplified) polygons.
- License: CGS layers are "All rights reserved" with permission to publish in modified form
  citing "Modified from California Geological Survey, …" (exact strings in `sources.json`);
  not CC-BY. Qfaults is USGS public domain.

### Parcel store (read-only)
`~/projects/la-city-map/data/raw/county.sqlite` (`config.PARCEL_STORE`): tables
`roll(ain, oid, data)` and `shapes(ain, oid, data)`, zlib JSON. `roll.data` has
`YearBuilt`, `EffectiveYearBuilt`, `UseType`, `UseCode`, `Units`, `SitusHouseNo`,
`SitusFraction`, `SitusDirection`, `SitusStreet`, `SitusUnit`, `SitusCity`, `SitusZIP5`,
`CENTER_LAT`, `CENTER_LON`. `shapes.data` is a GeoJSON geometry. 2.43M rows each.

### Join rules (`join.py`)
- Footprint centroid → parcel by point-in-polygon; when several parcels hold it, the
  smallest wins. Outlines and parcel lines can disagree by a few meters, so a centroid in no
  parcel falls back to the parcel holding most of the footprint's vertices, then to the
  nearest parcel within 10 m. `join.json` counts each kind (`matchedBy`).
- A parcel can hold several buildings; all get the parcel's year built, address, units and
  `rt`. Its primary building is the largest footprint (ties: lowest id).
- Condo units share one stacked lot polygon (same bbox, area within 0.5%): the stack is one
  parcel, its address drops the unit, `u` = number of stacked AINs, `rt` = OR over them.
- `HEIGHT` is feet (US Bank Tower reads 1016.83; published roof 1,018 ft); `AREA` is ft².
  `h` = HEIGHT × 0.3048; `a` is computed from the geometry.
- `YearBuilt` 0, blank or < `config.MIN_YEAR` → unknown year (no `yb`, no `era`).
- Hazard flags by centroid in zone polygon: `liq`, `sl` (landslide), `ap` (Alquist-Priolo).
- `ne`: the centroid lies in a 7.5′ quad CGS has not released a Seismic Hazard Zone map for
  (liquefaction/landslide not evaluated). Derived from `IW_Regulatory` quads whose
  `ZoneType` covers seismic hazard zones (confirm what `all`/`ll`/`ap` mean).
- `rt`: LADBS retrofit permit on the parcel's APN: 1 soft-story, 2 non-ductile concrete,
  3 both. City of LA only. Means a permit was issued, not that work was done or required.
- Drop footprints whose centroid is outside `COUNTY_BBOX` (this drops Catalina, about 2.6k
  outlines). The outlines are the county's own, so no other land test is applied.

### `data/build/buildings.ndjson`
One GeoJSON Feature per building per line, geometry rounded to 6 decimals, top-level
`"id"` = the outline's OBJECTID (opaque integer; never an AIN). Properties (omit when
false/unknown):

| Prop | Meaning |
|---|---|
| `h` | height in meters, 1 decimal (convert from the source unit; confirm it) |
| `yb` | year built (int) |
| `era` | 0–4 per `config.ERAS` |
| `liq`, `sl`, `ap`, `ne` | 1 when set |
| `rt` | 1, 2 or 3 |
| `addr` | situs address in title case, e.g. `"4817 Lockhaven Ave"` |
| `blk` | block key (below), only when that block file exists |
| `u` | units (int, > 1 only) |
| `a` | footprint area m² (int); not in the tiles |

Footprints under `config.TINY_M2` carry `"tippecanoe": {"minzoom": 15}`. Each line also has
a top-level `"x"` member, which tippecanoe ignores and `build.py` reads: `pid` (the parcel's
primary building id; never an AIN), `pri` 1 on that building, `st` street with direction,
`hn` house number, `city`, `c` [lon, lat] centroid (6 decimals).

### Block key
`{street-slug}-{hundred}-{even|odd}-{zip5}`, as in la-city-map (slug from `SitusStreet`
without direction). A block face is one side of one hundred-block with at least 3 addressed
parcels; `blk` is set on every building of those parcels.

### `site/data/blocks/<zip>.json`
`{ "<blockKey>": { "street": "Lockhaven Ave", "city": "Los Angeles", "hundred": 4800,
"side": "odd", "b": [[id, addr, yb|null, era|null, h, flags, rt|0, lon, lat], ...] } }`
with `b` in address order (house number, then address), one row per parcel (its primary
building), `h` null when unknown, lon/lat the centroid, `flags` = bit OR of
`config.LIQ|SLIDE|AP|NOEVAL`.

### Search
`site/data/search/<shard>.json`: array of `[label, lon, lat, blockKey|null, id, yb|null, flags, rt]`,
trailing nulls and zeros dropped (missing `flags`/`rt` = 0), sorted by label. Label `"{address}, {City}"`. Shard rule exactly as
la-city-map (`search_index.shard_of`). `site/data/search/index.json` = `{"shards": [...]}`.
One row per addressed parcel (its primary building); multi-building parcels list once.

### `site/data/meta.json`
```
{ "built": "YYYY-MM-DD",
  "buildings": N, "matched": N, "matchRate": 0.xx,
  "byEra": [n0..n4], "eraUnknown": n,
  "zones": {"liq": n, "sl": n, "ap": n, "ne": n},
  "eraZones": [{"era": 0, "n": n, "liq": n, "sl": n, "ap": n, "ne": n}, ...],
  "headline": {"pre1972": n, "pre1972Liq": n, "share": 0.xx},
  "byCity": [{"city": "Los Angeles", "n": n, "liq": n, "sl": n, "ap": n, "ne": n, "pre1972": n}, ...],
  "retro": {"permits": n, "buildings": n, "ss": n, "ndc": n},
  "quakes": {"n": n, "minMag": 2.0, "from": 1981, "to": 2025, "source": "..."} }
```
`matched` counts buildings joined to a roll row (any match kind). Every count is of
buildings except `retro`: `permits` = retrofit permits on matched parcels' APNs; `buildings`,
`ss`, `ndc` count parcels (primary buildings) with any / soft-story / non-ductile permits.
`headline.share` = pre1972Liq / pre1972 (era 0 or 1). `quakes` is omitted when
`site/data/quakes.json` is missing.
`byCity` uses `SitusCity` (title case, unincorporated places included as the roll names them),
sorted by `n` descending.

### Grid cells (`cells.ndjson`, z8–13)
Two resolutions as in la-city-map's `grid.py` (about 1 km at z8–10, about 250 m at z11–13),
each feature tagged with its `tippecanoe` zoom range, counted by building centroid. Props:
`n`, `e0`..`e4` (counts by era), `eu` (unknown era), `era` (modal known era; omitted when
none, ties go to the older era), `liq`, `sl`, `ap`, `ne` (counts), `h` (median height m,
omitted when no building has one).

### `site/data/quakes.json`
Columnar, sorted by time:
`{"source": "...", "minMag": 2.0, "t": [epoch seconds], "lon": [..], "lat": [..], "depth": [km], "mag": [..]}`
`t` is integer epoch seconds (UTC, floored); lon/lat 4 decimals, depth and mag 1 decimal.
`minMag` filters the catalog's unrounded magnitude (a 1.97 is dropped, not shown as 2.0).
Split by decade (`quakes-1980.json`, …) only if over ~10 MB.
The HYS file `sc_1981_2025_…_SCSN.gc` runs through 2025-12-31, so every event currently comes
from it (local earthquakes, `le`, only); ComCat would fill days after the HYS file ends and is
otherwise a cross-check. `mag` is the SCSN preferred magnitude HYS carries (mixed ML/Mc/Mh/Mw,
as in ComCat; matched events agree to median 0.00).

### Tiles
| Archive | Zooms | Layers |
|---|---|---|
| `site/data/buildings/<z10x>-<z10y>.pmtiles` + `buildings/index.json` | z14–16 | `buildings`; footprints under `config.TINY_M2` dropped below z15 |
| `site/data/cells.pmtiles` | z8–13 | `cells` |
| `site/data/zones.pmtiles` | z8–16 | `liq`, `slide`, `ap`, `noeval`, `faults` |

`buildings/index.json` = `{"zoom": 10, "minzoom": 14, "maxzoom": 16, "bounds": [w,s,e,n], "archives": ["<x>-<y>", ...]}`.
Every archive < 90 MB; all of `site/` < 1 GB.
Building tiles leave out `a` and use a coarser coordinate grid than tippecanoe's default
(`--full-detail=11 --low-detail=10`: ~0.3 m at z16, ~1.2 m at z15, ~2.4 m at z14, all under
a screen pixel); at the default, central LA (`175-408`) was 103 MB. The two central archives
are ~84 MB, so the next lever, if the data grows, is dropping `addr` from the tiles (−10%) and
reading it from the block file. `tiles.sh` fails rather than ship an archive ≥ 90 MB or a
`site/` ≥ 1 GB. Zones keep every feature at every zoom (no dropping), with tippecanoe's
default simplification.

### Hand-built content (tracked)
`site/content/milestones.json`: `[{year, date, title, text, source: {name, url}}]` for 1933,
1971, 1994, 2015, each verified against a primary source. `date` is the local (Pacific) ISO
date of the quake or, for 2015, of council adoption. Claims and caveats are in
`docs/milestones-sources.md`.

## Site

Static ES modules, no build step, MapLibre GL 5 + pmtiles from jsDelivr with SRI, as in
la-city-map. Basemap OpenFreeMap + AWS terrarium terrain. `site/data/` is generated and
git-ignored on `main`; it is published on the orphan branch `site-data`.

Modules (`site/js/`): `main.js` (wiring + URL state), `data.js` (fetch + caches), `tiles.js`
(`regional://` protocol), `map.js` (sources/layers/camera/pick), `era.js` (palette, labels: `ERAS`, `UNKNOWN`, `ZONES`, `HATCH`, `MAP`, `eraOf`, `eraColor`, `zonesOf`, `eraColorExpression`, `cellEraColorExpression`; spec in `docs/design.md`),
`zones.js` (zone layers + toggles + hatch), `replay.js` (quake slider, typed arrays, one
GeoJSON source), `block.js` (row panel), `search.js`, `rail.js`, `card.js` (single building),
`format.js`, `dom.js`.
