"""Join every building footprint to its parcel, the roll, hazard zones and retrofit permits.

Usage: python3 -I pipeline/join.py [--limit-bbox=W,S,E,N] [--workers N]

Writes data/build/buildings.ndjson (one Feature per building; see docs/architecture.md) and
data/build/join.json (counts and timings for build.py's meta.json).

How it runs, memory-consciously, on every core:
  1. Scan both stores in parallel by key range: each building's centroid, each parcel's bbox.
  2. Cut the county into TILE-degree work tiles. A building belongs to the tile holding its
     centroid; a parcel to every tile its bbox meets.
  3. A forked worker per tile loads just those parcel shapes, finds the parcel holding each
     centroid, reads the roll rows it needs and writes the tile's features to a temp file.
     The zone index and retrofit table are built once, before forking.
  4. The parent picks each parcel's primary building (largest footprint), drops from each
     block face the parcels farther than config.BLOCK_MAX_M from the median of its parcels'
     primary centroids, keeps block keys only for faces still holding blocks.MIN_ADDRESSED
     addressed parcels, strips the parcel-level facts (u, rt, ry) from every footprint but
     the primary, and concatenates.

Parcel choice: the parcel holding the footprint centroid; when several do, the smallest wins
(a lot inside a larger one). Outlines and parcel lines often disagree by a few meters, so a
centroid in no parcel falls back to the parcel holding most of the footprint's vertices, then
to the nearest parcel within NEAR_M. join.json counts each kind of match. Condo units share
one stacked lot polygon; such a stack is one parcel here, its address drops the unit, `u` is
the stack size, `rt` is the OR over the stack's AINs and `ry` the earliest permit issue year
over them. Retrofit counts in join.json run over every AIN of every matched lot.

Footprints under config.TINY_M2 m2 carry "tippecanoe": {"minzoom": 15}. Each line carries a
top-level "x" member that tippecanoe ignores and build.py reads:
{"pid": primary building id of the parcel, "pri": 1 on that building, "st": street,
"hn": house number, "city" (situs city), "juris" (jurisdiction: incorporated city or
"Unincorporated", roll.jurisdiction), "c": [lon, lat] centroid}. join.json "noJurisdiction"
counts the footprints written without a "juris" (unmatched, no roll row, or a blank value).
"""
import argparse
import json
import math
import multiprocessing as mp
import os
import statistics
import sys
import time
from array import array
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import blocks  # noqa: E402
import config  # noqa: E402
import geo  # noqa: E402
import roll  # noqa: E402
import stores  # noqa: E402
import zones  # noqa: E402

TILE = 0.02          # work tile in degrees (~2 km)
CELL = 0.0005        # parcel grid inside a tile (~50 m)
STACK_TOL = 0.005    # parcels within 0.5% of the same area and bbox form a condo stack
NEAR_M = 10.0        # last-resort match: the nearest lot within this many meters
PAD = 0.0002         # parcels join tiles their bbox comes within this many degrees of
COMPACT = {"separators": (",", ":")}
OUT = config.BUILD / "buildings.ndjson"
SUMMARY = config.BUILD / "join.json"
TMP = config.BUILD / "join-tmp"
RT_BITS = {"ss": 1, "ndc": 2}
PARCEL_ONLY = ("u", "rt", "ry")
M_PER_DEG_LON, M_PER_DEG_LAT = 111320.0, 110540.0  # as geo.boundary_distance_m   # parcel facts carried by its primary footprint alone

# Set in the parent before forking; workers read them copy-on-write.
ZONE_INDEX = None
RETRO = None


def log(start, msg):
    print(f"[{time.monotonic() - start:7.1f}s] {msg}", file=sys.stderr, flush=True)


def ranges(lo, hi, n):
    step = max(1, math.ceil((hi + 1 - lo) / n))
    return [(a, min(a + step, hi + 1)) for a in range(lo, hi + 1, step)]


def tile_of(x, y):
    return math.floor(x / TILE), math.floor(y / TILE)


# ---------- 1. scans ----------

def scan_centroids(span):
    """(oids, xs, ys) of building centroids in an oid range."""
    store = stores.Buildings()
    oids, xs, ys = array("q"), array("d"), array("d")
    for oid, rec in store.scan(*span):
        c = geo.centroid(rec["g"])
        if c:
            oids.append(oid)
            xs.append(c[0])
            ys.append(c[1])
    store.close()
    return oids, xs, ys


def scan_parcel_boxes(span):
    """(rowids, boxes as flat w,s,e,n) of parcel shapes in a rowid range."""
    store = stores.Parcels()
    rowids, boxes = array("q"), array("d")
    for rowid, geom in store.scan_shapes(*span):
        b = geo.bbox(geom)
        if b:
            rowids.append(rowid)
            boxes.extend(b)
    store.close()
    return rowids, boxes


# ---------- 2. partition ----------

def partition(pool, workers, limit):
    """{tile: ([building oids], [parcel rowids])}, and how many buildings fell outside."""
    keep = limit or config.COUNTY_BBOX
    tiles = defaultdict(lambda: ([], []))
    outside = 0
    lo, hi = stores.Buildings().oid_range()
    for oids, xs, ys in pool.imap_unordered(scan_centroids, ranges(lo, hi, workers * 4)):
        for oid, x, y in zip(oids, xs, ys):
            if not geo.in_bbox((x, y), keep):
                outside += not geo.in_bbox((x, y), config.COUNTY_BBOX)
                continue
            tiles[tile_of(x, y)][0].append(oid)
    lo, hi = stores.Parcels().shape_rowid_range()
    for rowids, boxes in pool.imap_unordered(scan_parcel_boxes, ranges(lo, hi, workers * 4)):
        for i, rowid in enumerate(rowids):
            w, s, e, n = boxes[4 * i:4 * i + 4]
            tx0, ty0 = tile_of(w - PAD, s - PAD)
            tx1, ty1 = tile_of(e + PAD, n + PAD)
            for tx in range(tx0, tx1 + 1):
                for ty in range(ty0, ty1 + 1):
                    t = tiles.get((tx, ty))
                    if t is not None:
                        t[1].append(rowid)
    return dict(tiles), outside


# ---------- 3. per-tile join ----------

class Lot:
    __slots__ = ("ains", "geom", "box", "area")

    def __init__(self, ain, geom, box):
        self.ains, self.geom, self.box = [ain], geom, box
        self.area = geo.area_m2(geom)

    def stacks_with(self, other):
        tol = max(self.area, 1.0) * STACK_TOL
        return abs(self.area - other.area) <= tol and all(
            abs(a - b) < 2e-6 for a, b in zip(self.box, other.box))


def load_lots(store, rowids, tile):
    """A GridIndex of Lots for a tile, condo stacks merged into one Lot."""
    tx, ty = tile
    tbox = (tx * TILE - PAD, ty * TILE - PAD, (tx + 1) * TILE + PAD, (ty + 1) * TILE + PAD)
    index = geo.GridIndex(CELL)
    for _, ain, geom in store.shapes_by_rowid(rowids):
        b = geo.bbox(geom)
        lot = Lot(ain, geom, b)
        clipped = (max(b[0], tbox[0]), max(b[1], tbox[1]), min(b[2], tbox[2]), min(b[3], tbox[3]))
        twin = next((o for o in index.candidates(clipped[0], clipped[1]) if o.stacks_with(lot)), None)
        if twin:
            twin.ains.append(ain)
        else:
            index.insert(lot, clipped)
    return index


def find_lot(index, x, y):
    """The smallest lot holding the point, or None."""
    best = None
    for lot in index.candidates(x, y):
        if geo.in_bbox((x, y), lot.box) and (best is None or lot.area < best.area) \
                and geo.contains(lot.geom, x, y):
            best = lot
    return best


def nearby_lots(index, x, y):
    """Lots in the 3x3 grid cells around a point (reach >= CELL, so > NEAR_M)."""
    seen = {}
    for dx in (-CELL, 0, CELL):
        for dy in (-CELL, 0, CELL):
            for lot in index.candidates(x + dx, y + dy):
                seen[id(lot)] = lot
    return seen.values()


def match(index, geom, cx, cy):
    """(lot, how): "c" the lot holding the centroid; "v" the lot holding most of the
    footprint's vertices; "n" the nearest lot within NEAR_M; (None, None) otherwise."""
    lot = find_lot(index, cx, cy)
    if lot:
        return lot, "c"
    votes = {}
    for poly in geo.rings_of(geom):
        for x, y in poly[0][:-1]:
            hit = find_lot(index, x, y)
            if hit:
                n, _ = votes.get(id(hit), (0, hit))
                votes[id(hit)] = (n + 1, hit)
    if votes:
        return max(votes.values(), key=lambda v: (v[0], -v[1].area))[1], "v"
    best, dist = None, NEAR_M
    for lot in nearby_lots(index, cx, cy):
        d = geo.boundary_distance_m(lot.geom, cx, cy)
        if d < dist:
            best, dist = lot, d
    return (best, "n") if best else (None, None)


def parcel_props(lot, rows):
    """(props, internal) shared by every building on a lot."""
    ains = sorted(a for a in lot.ains if a in rows)
    if not ains:
        return {}, {}
    row = rows[ains[0]]
    stacked = len(lot.ains) > 1
    props, x = {}, {}
    yb = roll.year_built(row)
    if yb:
        props["yb"] = yb
        props["era"] = config.era_of(yb)
    addr = roll.address(row, with_unit=not stacked)
    if addr:
        props["addr"] = addr
        x["st"], x["hn"] = roll.street(row), roll.house_no(row)
        key = roll.block_key(row)
        if key:
            props["blk"] = key
    rt, years = 0, []
    for ain in lot.ains:
        for rec in RETRO.get(ain, ()):
            rt |= RT_BITS.get(rec["k"], 0)
            years.append(rec["y"])
    if rt:
        props["rt"] = rt
        props["ry"] = min(years)
    u = len(lot.ains) if stacked else roll.units(row)
    if u and u > 1:
        props["u"] = u
    c = roll.city(row)
    if c:
        x["city"] = c
    j = roll.jurisdiction(row)
    if j:
        x["juris"] = j
    x["ain"] = ains[0]  # replaced by an opaque id in the parent; never leaves data/build
    return props, x


def join_tile(job):
    """Write one tile's features to TMP/<tile>.ndjson; return its parcel table rows
    [(ain, oid, area, blk, has_addr, lon, lat)], match counts, {ain: [retrofit AINs of its
    lot]} and the roll's address-rule counts."""
    tile, oids, rowids = job
    roll.STATS.clear()
    pstore, bstore = stores.Parcels(), stores.Buildings()
    index = load_lots(pstore, rowids, tile)
    found = []
    for oid, rec in bstore.get_many(oids):
        cx, cy = geo.centroid(rec["g"])
        found.append((oid, rec, cx, cy, *match(index, rec["g"], cx, cy)))
    ains = {a for *_, lot, _ in found if lot for a in lot.ains}
    rows = pstore.roll_by_ain(ains)
    pstore.close()
    bstore.close()

    shared = {}
    table, matched, retro = [], Counter(), {}
    path = TMP / f"{tile[0]}_{tile[1]}.ndjson"
    with path.open("w") as out:
        for oid, rec, cx, cy, lot, how in found:
            g, props = rec["g"], {}
            h = rec.get("h")
            if h and h > 0:
                props["h"] = round(h * stores.FEET, 1)
            x = {"c": [round(cx, 6), round(cy, 6)]}
            if lot:
                if id(lot) not in shared:
                    shared[id(lot)] = parcel_props(lot, rows)
                pp, px = shared[id(lot)]
                props.update(pp)
                x.update(px)
                if "ain" in px:
                    matched[how] += 1
                    hits = [a for a in lot.ains if a in RETRO]
                    if hits:
                        retro[px["ain"]] = hits
            props.update(zones.flag_props(ZONE_INDEX.flags(cx, cy)))
            area = round(geo.area_m2(g))
            props["a"] = area
            if "ain" in x:
                table.append((x["ain"], oid, area, props.get("blk"), "addr" in props, cx, cy))
            feat = {"type": "Feature", "id": oid, "geometry": g, "properties": props, "x": x}
            if area < config.TINY_M2:
                feat["tippecanoe"] = {"minzoom": 15}
            out.write(json.dumps(feat, **COMPACT) + "\n")
    return tile, len(found), matched, table, retro, Counter(roll.STATS)


# ---------- 4. merge ----------

def parcel_table(tables):
    """{ain: primary oid} (largest footprint, then lowest id), the set of block keys that make
    a face, and the set of AINs dropped from their face for lying too far from it."""
    primary = {}
    for table in tables:
        for ain, oid, area, _, has_addr, lon, lat in table:
            cur = primary.get(ain)
            if cur is None or (area, -oid) > (cur[1], -cur[0]):
                primary[ain] = (oid, area, lon, lat)
    members = defaultdict(set)
    for table in tables:
        for ain, _, _, blk, has_addr, _, _ in table:
            if blk and has_addr:
                members[blk].add(ain)
    faces, far = set(), set()
    for key, ains in members.items():
        near = near_members(ains, primary)
        far |= ains - near
        if len(near) >= blocks.MIN_ADDRESSED:
            faces.add(key)
    return {ain: v[0] for ain, v in primary.items()}, faces, far


def near_members(ains, primary):
    """The AINs whose primary centroid lies within config.BLOCK_MAX_M of the median of all
    of them (one footprint with the same situs address can sit kilometres away)."""
    pts = {a: primary[a][2:] for a in ains}
    mx = statistics.median(p[0] for p in pts.values())
    my = statistics.median(p[1] for p in pts.values())
    kx = M_PER_DEG_LON * math.cos(math.radians(my))
    return {a for a, (x, y) in pts.items()
            if math.hypot((x - mx) * kx, (y - my) * M_PER_DEG_LAT) <= config.BLOCK_MAX_M}


def merge(tiles, primary, faces, far):
    """Concatenate the tile files into OUT; return how many footprints carry no "juris"."""
    no_juris = 0
    with OUT.open("w") as out:
        for tile in tiles:
            path = TMP / f"{tile[0]}_{tile[1]}.ndjson"
            with path.open() as f:
                for line in f:
                    feat = json.loads(line)
                    props, x = feat["properties"], feat["x"]
                    ain = x.pop("ain", None)
                    if ain is not None:
                        x["pid"] = primary[ain]
                        if primary[ain] == feat["id"]:
                            x["pri"] = 1
                    if not x.get("pri"):
                        for k in PARCEL_ONLY:
                            props.pop(k, None)
                    if props.get("blk") not in faces or ain in far:
                        props.pop("blk", None)
                    no_juris += "juris" not in x
                    out.write(json.dumps(feat, **COMPACT) + "\n")
            path.unlink()
    return no_juris


def load_retrofits():
    path = config.RAW / "retrofits.json"
    return json.loads(path.read_text()) if path.exists() else {}


# ---------- main ----------

def parse_args(argv):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--limit-bbox", metavar="W,S,E,N",
                    type=lambda s: tuple(float(v) for v in s.split(",")))
    ap.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) - 2))
    args = ap.parse_args(argv)
    if args.limit_bbox and len(args.limit_bbox) != 4:
        ap.error("--limit-bbox takes four numbers: W,S,E,N")
    return args


def main(argv=None):
    global ZONE_INDEX, RETRO
    args = parse_args(argv)
    start = time.monotonic()
    timings = {}
    ZONE_INDEX = zones.load_zone_index()
    RETRO = load_retrofits()
    timings["zones"] = round(time.monotonic() - start, 1)
    log(start, f"zone index; {len(RETRO):,} retrofit APNs")

    TMP.mkdir(parents=True, exist_ok=True)
    for old in TMP.glob("*.ndjson"):
        old.unlink()
    ctx = mp.get_context("fork")
    with ctx.Pool(args.workers) as pool:
        t = time.monotonic()
        tiles, outside = partition(pool, args.workers, args.limit_bbox)
        timings["scan"] = round(time.monotonic() - t, 1)
        n_oids = sum(len(v[0]) for v in tiles.values())
        log(start, f"scan: {n_oids:,} buildings in {len(tiles):,} tiles, {outside:,} outside the county bbox")

        t = time.monotonic()
        jobs = sorted(((k, v[0], v[1]) for k, v in tiles.items()), key=lambda j: -len(j[1]))
        del tiles
        done, total, matched, tables, retro, rules = [], 0, Counter(), [], {}, Counter()
        for tile, n, m, table, r, stats in pool.imap_unordered(join_tile, jobs, chunksize=1):
            done.append(tile)
            total += n
            matched += m
            tables.append(table)
            retro.update(r)
            rules += stats
            if len(done) % 250 == 0:
                log(start, f"join: {len(done):,}/{len(jobs):,} tiles, {total:,} buildings")
        timings["join"] = round(time.monotonic() - t, 1)
    n_matched = sum(matched.values())
    log(start, f"join: {total:,} buildings, {n_matched:,} matched ({n_matched / max(total, 1):.1%}), "
               f"by centroid {matched['c']:,}, vertices {matched['v']:,}, nearest {matched['n']:,}")

    t = time.monotonic()
    primary, faces, far = parcel_table(tables)
    permits = {rec["p"] for ains in retro.values() for a in set(ains) for rec in RETRO[a]}
    del tables
    no_juris = merge(sorted(done), primary, faces, far)
    TMP.rmdir()
    timings["merge"] = round(time.monotonic() - t, 1)
    timings["total"] = round(time.monotonic() - start, 1)
    aliases = sorted(k.split(":", 1)[1] for k in rules if k.startswith("city:"))
    log(start, "address rules (lots changed): " + ", ".join(
        f"{k} {rules[k]:,}" for k in ("ordinal", "mc", "possessive", "numbered", "unit")))
    log(start, f"city aliases: {len(aliases)} names, {sum(rules['city:' + a] for a in aliases):,} lots")
    log(start, f"faces: {len(faces):,}; {len(far):,} far members dropped")

    summary = {"limitBbox": args.limit_bbox, "buildings": total, "matched": n_matched,
               "matchRate": round(n_matched / max(total, 1), 4),
               "matchedBy": {"centroid": matched["c"], "vertices": matched["v"], "nearest": matched["n"]},
               "outsideBbox": outside,
               "parcels": len(primary), "faces": len(faces), "farMembers": len(far),
               "cityAliases": len(aliases), "noJurisdiction": no_juris,
               "retroPermits": len(permits), "retroParcels": len(retro), "timings": timings}
    SUMMARY.write_text(json.dumps(summary, indent=1))
    log(start, f"{OUT.relative_to(config.ROOT)}: {json.dumps(summary)}")


if __name__ == "__main__":
    main()
