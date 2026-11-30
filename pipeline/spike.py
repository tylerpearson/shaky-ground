"""Data spike: row counts and fields for every source, the HEIGHT unit check, and one fully
joined Eagle Rock building, printed to stdout.

Usage: python3 -I pipeline/spike.py [--at=LAT,LON]

The joined sample goes through join.py's own code (partition, lot index, match, roll, zones,
retrofits), so it shows exactly what the full join writes.
"""
import argparse
import json
import multiprocessing as mp
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config  # noqa: E402
import geo  # noqa: E402
import join  # noqa: E402
import roll  # noqa: E402
import stores  # noqa: E402
import zones  # noqa: E402

EAGLE_ROCK = (34.139, -118.212)
US_BANK_TOWER = (34.0510, -118.2545, 1018)  # lat, lon, height in ft (310 m)
BOX = 0.002


def head(title):
    print(f"\n== {title}")


def show_sources():
    b = stores.Buildings()
    oid, rec = next(b.scan())
    head(f"buildings store {config.BUILDING_STORE.name}")
    print(f"rows {b.count():,}; oid range {b.oid_range()}; record keys {sorted(rec)}; "
          f"geometry {rec['g']['type']}")
    p = stores.Parcels()
    head(f"parcel store {config.PARCEL_STORE}")
    print("rows", {k: f"{v:,}" for k, v in p.counts().items()})
    row = next(iter(p.roll_by_ain([p.db.execute("SELECT ain FROM roll LIMIT 1").fetchone()[0]]).values()))
    print("roll fields", sorted(row))
    head("zones")
    for name in ("liq", "slide", "ap", "quads", "faults"):
        path = config.RAW / "zones" / f"{name}.geojson"
        if path.exists():
            feats = json.loads(path.read_text())["features"]
            print(f"raw {name}: {len(feats):,} features; props {sorted(feats[0]['properties'])}")
    for path in sorted((config.BUILD / "zones").glob("*.ndjson")):
        with path.open() as f:
            n, first = 0, None
            for line in f:
                n += 1
                first = first or json.loads(line)["properties"]
        print(f"build {path.name}: {n:,} features; props {sorted(first or {})}")
    head("retrofits")
    retro = join.load_retrofits()
    recs = [r for v in retro.values() for r in v]
    print(f"{len(retro):,} APNs, {len(recs):,} permits; record keys {sorted(recs[0]) if recs else []}")
    head("quakes")
    path = config.SITE_DATA / "quakes.json"
    if path.exists():
        q = json.loads(path.read_text())
        print(f"{len(q['t']):,} events; keys {sorted(q)}; minMag {q['minMag']}")
    else:
        print("site/data/quakes.json not built yet")


def lots_near(pool, workers, lat, lon):
    """(tile, lot index, building oids) around a point, through join.py's partition."""
    box = (lon - BOX, lat - BOX, lon + BOX, lat + BOX)
    tiles, _ = join.partition(pool, workers, box)
    tile = join.tile_of(lon, lat)
    oids, rowids = tiles[tile]
    return join.load_lots(stores.Parcels(), rowids, tile), oids


def nearest_building(oids, lat, lon, containing=False):
    best = None
    for oid, rec in stores.Buildings().get_many(oids):
        if containing and not geo.contains(rec["g"], lon, lat):
            continue
        cx, cy = geo.centroid(rec["g"])
        d = (cx - lon) ** 2 + (cy - lat) ** 2
        if best is None or d < best[0]:
            best = (d, oid, rec, cx, cy)
    return best


def show_height(pool, workers):
    lat, lon, feet = US_BANK_TOWER
    head("HEIGHT unit")
    _, oids = lots_near(pool, workers, lat, lon)
    _, oid, rec, *_ = nearest_building(oids, lat, lon, containing=True)
    print(f"US Bank Tower footprint {oid}: HEIGHT {rec['h']}, ELEV {rec['e']}, AREA {rec['a']:.0f}")
    print(f"  published roof height {feet} ft = {feet * stores.FEET:.0f} m -> HEIGHT is feet "
          f"(stored as {rec['h'] * stores.FEET:.1f} m)")
    print(f"  ELEV - HEIGHT = {rec['e'] - rec['h']:.0f}, the ground elevation in ft; AREA "
          f"{rec['a']:.0f} vs {geo.area_m2(rec['g']):.0f} m2 computed -> AREA is ft2")


def show_sample(pool, workers, lat, lon):
    head(f"joined sample near {lat},{lon}")
    index, oids = lots_near(pool, workers, lat, lon)
    _, oid, rec, cx, cy = nearest_building(oids, lat, lon)
    lot, how = join.match(index, rec["g"], cx, cy)
    print(f"building {oid}: centroid {cx:.6f},{cy:.6f}; HEIGHT {rec['h']} ft; area {geo.area_m2(rec['g']):.0f} m2")
    if not lot:
        print("no parcel")
        return
    rows = stores.Parcels().roll_by_ain(lot.ains)
    row = rows[sorted(lot.ains)[0]]
    print(f"parcel matched by {how}; {len(lot.ains)} AIN(s) on the lot")
    print("roll:", {k: row.get(k) for k in ("YearBuilt", "EffectiveYearBuilt", "UseType", "UseCode", "Units",
                                             "SitusCity", "SitusZIP5")})
    print(f"address {roll.address(row)!r}; block key {roll.block_key(row)!r}")
    mask = zones.load_zone_index().flags(cx, cy)
    print("zone flags", zones.flag_props(mask) or "none")
    join.RETRO = join.load_retrofits()
    props, x = join.parcel_props(lot, rows)
    x.pop("ain", None)
    print("feature props", {**props, **zones.flag_props(mask), "h": round(rec["h"] * stores.FEET, 1)})


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--at", type=lambda s: tuple(float(v) for v in s.split(",")), default=EAGLE_ROCK)
    args = ap.parse_args()
    workers = max(1, (os.cpu_count() or 2) - 2)
    # Fork before any SQLite connection is open in this process; open ones don't survive fork.
    with mp.get_context("fork").Pool(workers) as pool:
        show_sources()
        show_height(pool, workers)
        show_sample(pool, workers, *args.at)


if __name__ == "__main__":
    main()
