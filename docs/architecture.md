# Shaky Ground: data contract

This file is the contract between the pipeline (`pipeline/`), the site (`site/`) and hosting.
Field names are exact. The product brief is `docs/plan.md`. The sibling project
`~/projects/la-city-map` solved most plumbing; copy and adapt, never import across repos.

Framing rule for every word on the site: show zones and eras, never verdicts. Never call a
building unsafe; never imply that "not evaluated" means safe.

## Pipeline steps (Python 3.12 stdlib + tippecanoe + pmtiles)

Every step that reads the buildings store accepts `--limit-bbox=W,S,E,N` for quick dev runs;
`build.py` and `tiles.sh` follow whatever `join.py` last wrote.
`pipeline/config.py` holds paths, the county bbox, era buckets, flag bits, `BLOCK_MAX_M`,
`OUTLINE_YEAR`, the quake window and `today()`: the Pacific calendar date
(America/Los_Angeles) used for every `built`/`fetched` stamp.
`pipeline/geo.py` holds centroid / bbox / area / point-in-polygon / `GridIndex` / `boundary_distance_m`.
Centroid and area work relative to the ring's first vertex (raw lon×lat products lose tens
of meters to cancellation on building-sized rings).

| Script | Reads | Writes |
|---|---|---|
| `fetch_buildings.py` (done, running) | County Building Outlines 2020 FeatureServer, `CODE='Building'` | `data/raw/buildings.sqlite`: `b(oid INTEGER PK, data BLOB)`, zlib JSON `{"g": geometry, "h": HEIGHT, "e": ELEV, "a": AREA}` |
| `fetch_zones.py` | CGS liquefaction, landslide, Alquist-Priolo FeatureServers; CGS `IW_Regulatory` quads; USGS Qfaults; U.S. Census TIGERweb `State_County/MapServer/1` (county `GEOID='06037'`) | `data/raw/zones/{liq,slide,ap,quads,faults}.geojson` (EPSG:4326, features whose bbox meets `COUNTY_BBOX`, not cut), `data/raw/zones/county.geojson` (the county outline as returned: one MultiPolygon, mainland plus Santa Catalina and San Clemente, 5 decimals), `data/raw/zones/sources.json` |
| `fetch_retrofits.py` | LADBS permits `pi9x-tg5x`, `dyxf-7hc4`, `e67z-kt2n` | `data/raw/retrofits.json`: `{apn: [{"y": issueYear, "k": "ss"|"ndc", "p": permitNbr, "s": statusDesc}]}` (apn = 10-digit AIN; a permit matching both kinds appears once per kind; includes pre-2015 voluntary Div. 93/95 retrofits, filter on `y` for the mandatory era). `data/raw/retrofits.meta.json`: inclusion rules, counts by kind/year/status, ordinance citations (Ord. 183893 covers both programs; 183894 is unrelated), City lookup URLs, and `program`: counts from the City's own program lists (below) |
| `shakemap.py` (`--refresh` re-downloads) | USGS ShakeMap Atlas MMI contours for Northridge (`ci3144585`), cached at `data/raw/shakemap/cont_mmi.json` | `site/data/shakemap-northridge.json` (below); fails if the download's shape differs or the output is over 30 KB |
| `quakes.py` (`--offline`: cached downloads only) | SCEDC Hauksson–Yang–Shearer relocated catalog where it covers, USGS ComCat otherwise | `site/data/quakes.json` |
| `zones.py` | `data/raw/zones/*` | `data/build/zones/{liq,liq-edge,slide,slide-edge,ap,noeval,faults}.ndjson` (simplified; `liq`/`slide` stitched at sheet seams, `liq-edge`/`slide-edge` below); `site/data/outside.json` (below); `load_zone_index()` for `join.py` |
| `join.py` (+`stores.py`, `roll.py`) | buildings store, parcel store, zones, retrofits | `data/build/buildings.ndjson`, `data/build/join.json` (counts, match kinds, timings) |
| `build.py` (+`grid.py`, `blocks.py`, `search_index.py`, `summaries.py`) | `buildings.ndjson`, `join.json`, `site/data/quakes.json`, `data/raw/retrofits.meta.json` | `data/build/cells.ndjson`, `site/data/blocks/<zip>.json`, `site/data/search/*`, `site/data/meta.json`; fails if a block face spans more than 1 km corner to corner, `join.retroParcels` ≠ `meta.retro.buildings`, or the `byCity` `n` sum plus `join.noJurisdiction` ≠ `meta.buildings` |
| `spike.py` | every source | stdout: row counts, fields, HEIGHT unit check, one joined Eagle Rock building |
| `tiles.sh [all\|cells\|zones\|buildings]` (+`split_tiles.py`, `tile_metadata.py`) | `data/build/*` | `site/data/buildings/*.pmtiles`, `cells.pmtiles`, `zones.pmtiles`; metadata stripped of local paths (below). Default `all`; one target rebuilds only that archive (`zones` skips the long buildings step) |

Cached downloads (`quakes.py`, `shakemap.py`) go through `download.py`
(`download(url, dest, refresh, offline)`: atomic, cached, one generic User-Agent).

### Zones (`fetch_zones.py`, `zones.py`)
- `IW_Regulatory` lists only quads with a regulatory map. `ZoneType`: `ll` = Seismic Hazard
  Zone map (liquefaction + landslide) only, `ap` = Alquist-Priolo map only, `all` = both
  (evidence: each quad's `PopupInfo` links a "Seismic Hazard Zone Report", "Fault Evaluation
  Report(s)", or both; every liq/slide polygon's `QUAD_NAME` is an `all`/`ll` quad).
- `ne` = centroid outside every `all`/`ll` quad polygon (so `ap`-only and unlisted quads) and
  in no liquefaction or landslide zone (a `liq`/`sl` hit is an evaluation and clears `ne`).
  The `noeval` tile layer covers all unmapped ground, built or not: every nominal 7.5′ quad
  cell meeting `COUNTY_BBOX`, less the parts the `all`/`ll` quad polygons cover (they are
  axis-aligned rectangles; two cells off Palos Verdes and Long Beach are partly mapped). Props
  `code` (USGS quad code) and `q` (name, when CGS lists the quad with an `ap`-only map). The
  map draws water above this layer.
- Tile props: `liq`/`slide`/`ap`: `q` (quad name); `liq-edge`/`slide-edge`: none. `faults`: `n` name, `age` 0 historic /
  1 latest Quaternary / 2 late Quaternary / 3 undifferentiated Quaternary, `slip` 0 >5 /
  1 1–5 / 2 0.2–1 / 3 <0.2 mm/yr (omitted if unspecified), `inf` 1 = inferred/approximate.
- Sheet seams (`liq`, `slide`). CGS publishes liquefaction and landslide zones one 7.5′ map
  sheet at a time, so a zone that crosses a sheet edge is two polygons. A seam is a ring
  segment (after simplification) that is axis-aligned (ends under `SEAM_SKEW_M` 3 m apart
  across the axis, or `SEAM_SLOPE` 0.5% of its length), at least `SEAM_MIN_M` 5 m long, with
  both ends in the seam band of the same grid line: meridians −92.5 to −72.5 m from the
  nominal 0.125° longitude, parallels −5 to +10 m from the nominal latitude. Measured on the
  county's rings: liquefaction (10,561 km) has 552 km of seams, 319 km on meridians 83–89 m
  west of nominal (NAD27 sheet corners in NAD83 data) and 233 km on parallels 1–6 m north, and
  no other offset gathers more than 3 km; landslide (37,893 km, stair-stepped from a raster)
  has 347 km, 202 and 145, over a floor of real stair steps, so a few short steps that lie on
  a sheet line count as seams.
- Seam rule, fill: the two sheets drew their shared edge up to a few metres apart (4.7 m at
  Palos Verdes, −118.376), which left a hairline of map between the two fills at every zoom.
  `zones.SeamGrid` stitches them: at every along-axis vertex position (knot) of any seam
  segment on a grid line, the closest pair of seam segments facing each other across it (zone
  on the west/south side against zone on the east/north side, from ring winding), at most
  `SEAM_PAIR_M` 10 m apart, both move to the course midway between them, and each paired
  segment takes every knot where it is paired, so both polygons carry identical vertices along
  the seam. A seam vertex moves at most 5 m (p99 2 m for liquefaction, 4.3 m for landslide);
  nothing off a seam moves; a zone with no neighbour across the sheet edge, and a zone's own
  stair step lying on the sheet line beside a seam, stay put. `tiles.sh` passes
  `--detect-shared-borders` so tippecanoe simplifies those shared vertices alike below z13.
  The flags (`load_zone_index`) still use the raw polygons.
- Seam rule, outline: `liq-edge` and `slide-edge` are the outlines the map strokes (stroking
  the polygon rings would draw the straight sheet edge through the zone). Each is the stitched
  rings (outer and holes) as LineStrings with the seam segments left out; no props. A ring is
  split at its seams and each remaining run is one LineString (a ring with no seam stays
  closed): `liq-edge` 1,623 features, 10,009 km; `slide-edge` 32,497 features, 37,547 km,
  tiled at z13 only (the map strokes it from z14.6). Where a zone stops at a sheet whose
  neighbour was not evaluated, that straight edge is a seam too and is not stroked; the fill
  still ends there against the hatch.
- API: `zones.load_zone_index().flags(lon, lat)` → bit OR of `config.LIQ|SLIDE|AP|NOEVAL`;
  `zones.flag_props(mask)` → `{"liq":1,"sl":1,"ap":1,"ne":1}` subset. Exact against the raw
  (unsimplified) polygons.
- License: CGS layers are "All rights reserved" with permission to publish in modified form
  citing "Modified from California Geological Survey, …" (exact strings in `sources.json`);
  not CC-BY. Qfaults is USGS public domain. The TIGERweb county outline is U.S. Census Bureau
  public domain (`sources.json` `county`).
- `site/data/outside.json`: everything outside the county, for the map's mask. One GeoJSON
  Feature, geometry Polygon: ring 0 is the world box
  `[[-180,-85],[180,-85],[180,85],[-180,85],[-180,-85]]` (counterclockwise), every further
  ring is one ring of `county.geojson` (mainland and the two islands; TIGERweb runs about
  three miles offshore), wound clockwise, 5 decimals. `zones.py` writes it on every run; the
  zone layers and `zones.pmtiles` do not depend on it.

### Parcel store (read-only)
`~/projects/la-city-map/data/raw/county.sqlite` (`config.PARCEL_STORE`): tables
`roll(ain, oid, data)` and `shapes(ain, oid, data)`, zlib JSON. `roll.data` has
`YearBuilt`, `EffectiveYearBuilt`, `UseType`, `UseCode`, `Units`, `SitusHouseNo`,
`SitusFraction`, `SitusDirection`, `SitusStreet`, `SitusUnit`, `SitusCity`, `SitusZIP5`,
`TaxRateArea`, `TaxRateArea_CITY`, `CENTER_LAT`, `CENTER_LON`. `shapes.data` is a GeoJSON geometry. 2.43M rows each.

### Join rules (`join.py`)
- Footprint centroid → parcel by point-in-polygon; when several parcels hold it, the
  smallest wins. Outlines and parcel lines can disagree by a few meters, so a centroid in no
  parcel falls back to the parcel holding most of the footprint's vertices, then to the
  nearest parcel within 10 m. `join.json` counts each kind (`matchedBy`).
- A parcel can hold several buildings; all get the parcel's year built and address. Its
  primary building is the largest footprint (ties: lowest id), and only the primary carries
  the parcel's `u`, `rt` and `ry` (a garage does not claim the parcel's units or permit).
- Condo units share one stacked lot polygon (same bbox, area within 0.5%): the stack is one
  parcel, its address drops the unit, `u` = number of stacked AINs, `rt` = OR over them,
  `ry` = earliest issue year over them.
- `HEIGHT` is feet (US Bank Tower reads 1016.83; published roof 1,018 ft); `AREA` is ft².
  `h` = HEIGHT × 0.3048; `a` is computed from the geometry.
- `YearBuilt` 0, blank or < `config.MIN_YEAR` → unknown year (no `yb`, no `era`).
- Hazard flags by centroid in zone polygon: `liq`, `sl` (landslide), `ap` (Alquist-Priolo).
- `ne`: the centroid lies in a 7.5′ quad CGS has not released a Seismic Hazard Zone map for
  (liquefaction/landslide not evaluated) and in no liquefaction or landslide zone. Derived
  from `IW_Regulatory` quads whose `ZoneType` is `all` or `ll` (Zones above).
- `rt`: LADBS retrofit permit on the parcel's APN: 1 soft-story, 2 non-ductile concrete,
  3 both. City of LA only. Means a permit was issued, not that work was done or required.
  `ry`: the earliest issue year (`y` in `retrofits.json`) among those permits.
- `join.json` retro counts run over every AIN of every matched lot (all stacked AINs):
  `retroPermits` = distinct permit numbers, `retroParcels` = parcels with any permit.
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
| `ry` | earliest retrofit permit issue year (int), with `rt` |
| `addr` | situs address (rules below), e.g. `"4817 Lockhaven Ave"`, `"123 E 1st St #A"` |
| `blk` | block key (below), only when that block file exists |
| `u` | units (int, > 1 only) |
| `a` | footprint area m² (int); not in the tiles |

`u`, `rt` and `ry` are on the parcel's primary footprint only. Footprints under `config.TINY_M2` carry `"tippecanoe": {"minzoom": 15}`. Each line also has
a top-level `"x"` member, which tippecanoe ignores and `build.py` reads: `pid` (the parcel's
primary building id; never an AIN), `pri` 1 on that building, `st` street with direction,
`hn` house number, `city` (situs city), `juris` (jurisdiction, below), `c` [lon, lat]
centroid (6 decimals). `x` never reaches tiles, block files or search.
`join.json` `noJurisdiction` counts footprints written without `juris` (unmatched, no roll
row, or a blank `TaxRateArea_CITY`).

### Address text (`roll.py`)
Fixed once, at the source, so tiles, block files and search print the same words:
- Casing: title case, except ordinal suffixes stay lower case (`20th`, `1st`, `22nd`), a
  leading `Mc` capitalises the next letter (`McDonald`), a possessive is `'s`, and
  single-letter directions stay upper case.
- Numbered streets: bare digits (leading zeros or not) before a street suffix become
  ordinals (`001 ST` → `1st St`, `2 ST` → `2nd St`, `14 TH ST` → `14th St`). The roll's own
  suffix abbreviations stay (`Bl` is not expanded).
- Units: leading `#`, `UNIT`, `APT`, `NO`, `STE`, `SUITE` and extra spaces are stripped and
  the rest prints as `#A` / `#1`; nothing left, no unit.
- Places: `SitusCity` drops trailing state words and punctuation (`WHITTIER/CA`,
  `LOS ANGELES,CA.`), then `roll.CITY_ALIASES`, an explicit hand-made table, maps a
  misspelling or truncation to the place the roll also spells in full (`Whitier` →
  `Whittier`, `La Canada Flt` → `La Canada Flintridge`). No fuzzy matching; a name that could
  mean two places is left alone. `join.json` `cityAliases` = aliased names seen. This
  mailing place is what addresses, block files and search labels print.
- Jurisdiction (`roll.jurisdiction`): `TaxRateArea_CITY`, the city whose tax-rate area holds
  the parcel, or `UNINCORPORATED` for county land. The roll has 88 incorporated cities plus
  `UNINCORPORATED` (some padded with spaces). Proper-cased, then `roll.JURISDICTION_ALIASES`
  fixes the roll's spellings that differ from the city's name (`Industry` → `City of
  Industry`, `La Canada-Flintridge` → `La Canada Flintridge`, `West Lake Village` →
  `Westlake Village`); the county value is exactly `Unincorporated`. A blank or non-name value
  is no jurisdiction; none is guessed.

### Block key
`[{dir}-]{street-slug}-{hundred}-{even|odd}-{zip5}`, e.g. `n-spring-st-200-even-90012`,
`hayworth-ave-100-odd-90048`. `dir` is the lower-cased `SitusDirection` (n, s, e, w) when the
roll has one, so the N and S halves of a street are separate blocks; the slug is the
normalised street name (numbered rule above). The ZIP is always the last part, hundred and
side the two before it. A block face is one side of one hundred-block with at least 3
addressed parcels; `blk` is set on every building of those parcels. A member parcel whose
primary centroid lies more than `config.BLOCK_MAX_M` (400 m) from the median of the face's
primary centroids loses `blk` (it opens a card); a face left with fewer than 3 addressed
parcels is not a face. `join.json` records `farMembers` (parcels dropped) and `faces`.

### `site/data/blocks/<zip>.json`
`{ "<blockKey>": { "street": "Lockhaven Ave", "city": "Los Angeles", "hundred": 4800,
"side": "odd", "b": [[id, addr, yb|null, era|null, h, flags, rt|0, lon, lat, ry|0], ...] } }`
with `b` in address order (house number, then address), one row per parcel (its primary
building), `h` null when unknown, lon/lat the centroid, `flags` = bit OR of
`config.LIQ|SLIDE|AP|NOEVAL`.

### Search
`site/data/search/<shard>.json`: array of `[label, lon, lat, blockKey|null, id, yb|null, flags, rt, ry]`,
trailing nulls and zeros dropped (missing `flags`/`rt`/`ry` = 0). Label `"{address}, {City}"` (situs city).
Shard keys are 2 to 4 characters of the street string (`search_index.street_key`, the
la-city-map normalisation): the address with its leading house number and fraction removed,
then a single-letter direction (N, S, E, W) when more words follow, lower-cased, letters and
digits only (`1234 1/2 N Figueroa St #5` → `figueroast`). A shard starts as the first two
characters. One whose encoded file is over `SHARD_MAX_BYTES` (400,000) splits by the third
character of the street string, all or nothing, and a three-character shard over the limit by
the fourth; a street string no longer than the shard key stays in the shard named by it (so
`ca` can hold the street `Ca` while `cab`, `cal`, … hold the rest). Splitting stops at 4.
Lookup: the longest listed key that is a prefix of the typed street string; a typed string
whose prefix has no listed key has no matches.
`site/data/search/index.json` = `{"shards": [...]}`, every key; `build.py` removes every old
shard file before writing. One row per addressed parcel (its
primary building); multi-building parcels list once. Exact duplicates are dropped: entries
with the same label and the same block key (or, both without a block, centroids within
100 m) keep one row, the one with a year built. Each shard is sorted by street text (with
direction), then house number numerically, then label, so `633 …` comes before `1205 …`.

### `site/data/meta.json`
```
{ "built": "YYYY-MM-DD",
  "buildings": N, "matched": N, "matchRate": 0.xx, "yearAfterOutline": n,
  "byEra": [n0..n4], "eraUnknown": n,
  "zones": {"liq": n, "sl": n, "ap": n, "ne": n},
  "eraZones": [{"era": 0, "n": n, "liq": n, "sl": n, "ap": n, "ne": n}, ...],
  "headline": {"pre1972": n, "pre1972Liq": n, "share": 0.xx, "dated": n, "pre1972Share": 0.xx,
               "post1972": n, "post1972Liq": n, "postShare": 0.xx},
  "byCity": [{"city": "Los Angeles", "n": n, "liq": n, "sl": n, "ap": n, "ne": n, "pre1972": n}, ...],
  "retro": {"permits": n, "buildings": n, "ss": n, "ndc": n},
  "retroProgram": {"asOf": "YYYY-MM-DD", "softStory": {"listed": n, "certified": n},
                   "concrete": {"listed": n, "completed": n}},
  "quakes": {"n": n, "minMag": 2.0, "from": 1981, "to": 2025, "source": "..."} }
```
`built` is the Pacific calendar date (`config.today()`). `matched` counts buildings joined
to a roll row (any match kind). `yearAfterOutline` counts footprints whose roll year built is
later than the outline vintage (`config.OUTLINE_YEAR` = 2020); they keep their year. Every
count is of buildings except `retro`: `permits` = distinct retrofit permits on any AIN of a
matched lot (stacked AINs included); `buildings`, `ss`, `ndc` count parcels (primary
buildings) with any / soft-story / non-ductile permits.
Headline (`summaries.PRE1972_ERAS` = eras 0 and 1, built 1971 or earlier, is the one
definition of pre-1972): `dated` = footprints with a year built (the sum of `byEra`);
`pre1972` of them in eras 0–1, `pre1972Liq` of those in a liquefaction zone, `share` =
pre1972Liq / pre1972, `pre1972Share` = pre1972 / dated; `post1972` = dated − pre1972,
`post1972Liq` of those in a liquefaction zone, `postShare` = post1972Liq / post1972.
`retroProgram` is copied from `retrofits.meta.json` `program` and omitted when that is
missing: the City of Los Angeles's own program lists on data.lacity.org, read for counts only
by `fetch_retrofits.py` (`asOf` is the fetch date). `softStory` from `dqq4-799r` "Building
and Safety - Soft-Story Compliance (P)": `listed` rows, `certified` rows with a
certificate-of-compliance date (`cofc_issued`). `concrete` from `ke3z-xgni` "Building and
Safety - NDC Building Level (P)": `listed` rows, `completed` rows with a work-completion date
(`work_completion`). One row is one building (a complex lists each building at its shared
address). Neither dataset states a license (attribution "TSB"). The permit join (`rt`, `ry`,
`retro`) does not use these lists. Shown on the Method page only. `quakes` is omitted when
`site/data/quakes.json` is missing; its `from`/`to` are Pacific years.
`byCity` groups footprints by `x.juris` (jurisdiction above): one row per incorporated city
plus one row `Unincorporated`, sorted by `n` descending (ties by name); a footprint without a
jurisdiction is in no row (`join.noJurisdiction`).

### Grid cells (`cells.ndjson`, z8–13)
Two resolutions as in la-city-map's `grid.py` (about 1 km at z8–9, about 250 m at z10–13),
each feature tagged with its `tippecanoe` zoom range, counted by building centroid. Props:
`n`, `e0`..`e4` (counts by era), `eu` (unknown era), `era` (modal known era; omitted when
none, ties go to the older era), `liq`, `sl`, `ap`, `ne` (counts), `h` (median height m,
omitted when no building has one).

### `site/data/quakes.json`
Columnar, sorted by time:
`{"source": "...", "minMag": 2.0, "t": [epoch seconds], "lon": [..], "lat": [..], "mag": [..]}`
`t` is integer epoch seconds (UTC, floored); lon/lat 4 decimals, mag 1 decimal. The window is
Pacific calendar years: `config.quake_window()` keeps 1981-01-01 00:00 PST ≤ t <
2026-01-01 00:00 PST (347184000 ≤ t < 1767254400).
`minMag` filters the catalog's unrounded magnitude (a 1.97 is dropped, not shown as 2.0).
Split by decade (`quakes-1980.json`, …) only if over ~10 MB.
The HYS file `sc_1981_2025_…_SCSN.gc` runs through 2025-12-31 UTC, so every event currently comes
from it; the window's last 8 hours (2026-01-01 00:00–08:00 UTC) need ComCat's 2026 file, which
an `--offline` run skips when it is not cached (local earthquakes, `le`, only); ComCat would fill days after the HYS file ends and is
otherwise a cross-check. `mag` is the SCSN preferred magnitude HYS carries (mixed ML/Mc/Mh/Mw,
as in ComCat; matched events agree to median 0.00).

### `site/data/shakemap-northridge.json`
`{"type": "FeatureCollection", "event": "ci3144585", "source": "USGS ShakeMap Atlas, M 6.7
Northridge, 1994-01-17", "features": [...]}`: three MultiLineString features, the ShakeMap
Atlas MMI contours (`cont_mmi.json`) at MMI 6, 7 and 8, properties `{"mmi": 6|7|8,
"shaking": "Strong"|"Very strong"|"Severe"}` (the USGS perceived-shaking words). Each USGS
contour is one closed ring of 34, 20 and 12 points; `shakemap.py` resamples it with a closed
centripetal Catmull-Rom spline through every USGS point (8 samples per span) and rounds to 4
decimals. USGS data, public domain.

### Tiles
| Archive | Zooms | Layers |
|---|---|---|
| `site/data/buildings/<z12x>-<z12y>.pmtiles` + `buildings/index.json` | z14–16 | `buildings`; footprints under `config.TINY_M2` dropped below z15 |
| `site/data/cells.pmtiles` | z8–13 | `cells` |
| `site/data/zones.pmtiles` | z8–13 (overzoomed beyond) | `liq`, `liq-edge`, `slide`, `slide-edge` (z13 only), `ap`, `noeval`, `faults` |

`buildings/index.json` = `{"zoom": 12, "minzoom": 14, "maxzoom": 16, "bounds": [w,s,e,n], "archives": ["<x>-<y>", ...]}`.
Every file < 25 MiB (Cloudflare's static-asset limit; archives are split by z12 tile for it:
by z10 the central ones were ~84 MB, by z11 one was 28 MB); all of `site/` < 1 GB.
Building tiles leave out `a` and use a coarser coordinate grid than tippecanoe's default
(`--full-detail=11 --low-detail=10`: ~0.3 m at z16, ~1.2 m at z15, ~2.4 m at z14, all under
a screen pixel); at the default, central LA as one z10 archive was 103 MB. `tiles.sh` fails
rather than ship an archive ≥ 26,000,000 bytes or a `site/` ≥ 1 GB. It also strips tippecanoe's recorded command line and path-based
name/description from every archive (`pipeline/tile_metadata.py`) and fails if a local path
remains. Zones (`--maximum-zoom=13 --simplification=8 --simplify-only-low-zooms
--detect-shared-borders`, drop rate 1, no feature limit) never drop a feature, but below z13
polygons are simplified to about a screen pixel (shared borders, such as stitched sheet seams,
alike on both sides) and polygons smaller than a pixel merge into pixel marks (tippecanoe's
tiny-polygon reduction). z13 (a tile unit is about 1 m, the precision `zones.py` simplifies
to) holds full detail and MapLibre overzooms it.

### Hand-built content (tracked)
`site/content/milestones.json`: `[{year, date, title, text, source: {name, url}}]` for 1933,
1971, 1994, 2015, each verified against a primary source. `source.name` is the publisher's
short name (`USGS`, `CGS`, `NIST`, `LA City Clerk`), shown as the link text. `date` is the local (Pacific) ISO
date of the quake or, for 2015, of council adoption. Claims and caveats are in
`docs/milestones-sources.md`.

## Site

Static ES modules, no build step, MapLibre GL 5 + pmtiles from jsDelivr with SRI, as in
la-city-map. Basemap OpenFreeMap + AWS terrarium terrain. `site/data/` is generated and
git-ignored on `main`.

## Hosting (Cloudflare)

`wrangler.jsonc`: one Worker, `shaky-ground`, at `shakyground.typearson.dev`.
- `site/` is served as static assets, except the PMTiles archives (`site/.assetsignore`).
- The archives live in the R2 bucket `shaky-ground-data`, keyed by their path under `data/`
  (`cells.pmtiles`, `zones.pmtiles`, `buildings/<x>-<y>.pmtiles`). `*.pmtiles` paths run the
  Worker first (`run_worker_first`); `worker/index.js` answers from R2 with byte ranges (206),
  because static assets answer a Range request with the whole file.
- `tools/deploy.sh` checks `site/data/`, uploads changed archives (`tools/upload_tiles.sh`,
  tracked in `data/build/r2-uploaded.txt`), then runs `wrangler deploy`.

Modules (`site/js/`): `main.js` (wiring + URL state), `data.js` (fetch + caches), `tiles.js`
(`regional://` protocol), `map.js` (sources/layers/camera/pick), `era.js` (palette, labels: `ERAS`, `UNKNOWN`, `ZONES`, `HATCH`, `STIPPLE`, `MAP`, `eraOf`, `eraColor`, `zonesOf`, `eraColorExpression`, `cellEraColorExpression`; spec in `docs/design.md`),
`zones.js` (zone layers + toggles + hatch and stipple; the liquefaction and landslide outlines from `liq-edge` and `slide-edge`), `screen.js` (`PHONE_QUERY`, `phone`: the one-column layout's media query), `replay.js` (quake slider, typed arrays, one
GeoJSON source), `block.js` (row panel), `search.js`, `rail.js`, `card.js` (single building),
`format.js`, `dom.js`.
