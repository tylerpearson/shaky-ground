"""Hazard-zone layers for tiles, and the point lookup join.py uses for building flags.

Reads data/raw/zones/* (pipeline/fetch_zones.py) and writes, one GeoJSON Feature per line,
data/build/zones/:
  liq.ndjson     liquefaction zones           props: q (quad name)
  slide.ndjson   landslide zones              props: q
  ap.ndjson      Alquist-Priolo fault zones   props: q
  noeval.ndjson  7.5' quads not evaluated for liquefaction/landslide   props: code, q (when known)
  faults.ndjson  USGS Quaternary fault traces props: n (name), age, slip, inf

"Not evaluated" means outside every IW_Regulatory quad polygon whose ZoneType is "all" or
"ll" (a Seismic Hazard Zone map was released); "ap" quads have only an Alquist-Priolo map,
and quads absent from IW_Regulatory have no regulatory map. The noeval layer is drawn as
nominal 7.5' quad rectangles, kept only where sampled county building centroids (every
SAMPLE-th outline in data/raw/buildings.sqlite) fall not-evaluated, so empty mountain and
ocean quads are not shaded.

Fault props: age 0 historic, 1 latest Quaternary (<15 ka), 2 late Quaternary (<130 ka),
3 undifferentiated Quaternary (<1.6 Ma); slip (mm/yr) 0 >5, 1 1-5, 2 0.2-1, 3 <0.2, omitted
when unspecified; inf 1 when the trace is inferred or approximately located.

Zone polygons are lightly simplified (Douglas-Peucker, ~1 m) for tiles only; flags use the
raw polygons.

Python API (for join.py):
    idx = zones.load_zone_index()          # ~4 s, ~190 MB; reads data/raw/zones
    mask = idx.flags(lon, lat)             # int: OR of config.LIQ | SLIDE | AP | NOEVAL
                                           # (~5 us per building centroid)
    zones.flag_props(mask)                 # {"liq": 1, "sl": 1, "ap": 1, "ne": 1} subset
A ZoneIndex buckets space into STEP-degree cells. Each cell knows which zones cover it
entirely (no polygon edge enters it); only cells crossed by an edge fall back to an exact
even-odd ray cast against that polygon's edges in the cell's latitude band.

Usage: python3 -I pipeline/zones.py [--limit-bbox=W,S,E,N]
"""
import json
import math
import sqlite3
import sys
import time
import zlib
from array import array
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config  # noqa: E402
import geo  # noqa: E402

RAW = config.RAW / "zones"
OUT = config.BUILD / "zones"
STEP = 0.002          # index cell size in degrees (~200 m)
QUAD = 0.125          # a 7.5' quadrangle in degrees
SHZ_TYPES = ("all", "ll")
SIMPLIFY = 1e-5       # Douglas-Peucker tolerance in degrees for tile output
SAMPLE = 4            # every Nth building outline is used to choose noeval quads
FAULT_PAD = 0.05      # fault traces are cut to COUNTY_BBOX grown by this many degrees

LAYER_BITS = (("liq", config.LIQ), ("slide", config.SLIDE), ("ap", config.AP))
EVAL = 16             # internal bit: inside a quad with a Seismic Hazard Zone map
PROP_OF_BIT = ((config.LIQ, "liq"), (config.SLIDE, "sl"), (config.AP, "ap"), (config.NOEVAL, "ne"))


def read_features(name):
    with open(RAW / f"{name}.geojson") as f:
        return json.load(f)["features"]


def shz_quads(quads):
    return [q for q in quads if q["properties"]["ZoneType"] in SHZ_TYPES]


# ---------- point lookup ----------

class ZoneIndex:
    """Exact point-in-zone flags with a per-cell cache of fully covered cells."""

    def __init__(self, step=STEP):
        self.step = step
        self.full = defaultdict(int)      # cell -> bits of zones covering the whole cell
        self.mixed = defaultdict(list)    # cell -> [(bit, pid)] polygons with an edge in the cell
        self.bands = {}                   # (pid, row) -> array of x0,y0,x1,y1 edges in that row
        self.npoly = 0

    def add_layer(self, bit, geoms):
        """Index every polygon of an iterable of Polygon/MultiPolygon geometries under `bit`."""
        for g in geoms:
            for poly in geo.rings_of(g):
                self._add(bit, self.npoly, poly)
                self.npoly += 1

    def _add(self, bit, pid, rings):
        s = self.step
        edges = [(x0, y0, x1, y1) for ring in rings for (x0, y0), (x1, y1) in zip(ring, ring[1:])
                 if (x0, y0) != (x1, y1)]
        boundary = set()
        crossings = defaultdict(list)     # row -> x where edges cross the row's center line
        for x0, y0, x1, y1 in edges:
            gx0, gx1 = math.floor(min(x0, x1) / s), math.floor(max(x0, x1) / s)
            gy0, gy1 = math.floor(min(y0, y1) / s), math.floor(max(y0, y1) / s)
            for gy in range(gy0, gy1 + 1):
                band = self.bands.get((pid, gy))
                if band is None:
                    band = self.bands[(pid, gy)] = array("d")
                band.extend((x0, y0, x1, y1))
                for gx in range(gx0, gx1 + 1):
                    boundary.add((gx, gy))
                yc = (gy + 0.5) * s
                if (y0 > yc) != (y1 > yc):
                    crossings[gy].append(x0 + (yc - y0) * (x1 - x0) / (y1 - y0))
        for cell in boundary:
            self.mixed[cell].append((bit, pid))
        # Scanline fill: cells no edge touches are wholly inside or outside; the even-odd
        # parity at the cell's center row decides which.
        for gy, xs in crossings.items():
            xs.sort()
            for a, b in zip(xs[::2], xs[1::2]):
                for gx in range(math.ceil(a / s - 0.5), math.floor(b / s - 0.5) + 1):
                    if (gx, gy) not in boundary:
                        self.full[(gx, gy)] |= bit

    def _inside(self, pid, gy, x, y):
        e = self.bands[(pid, gy)]
        inside = False
        for i in range(0, len(e), 4):
            x0, y0, x1, y1 = e[i], e[i + 1], e[i + 2], e[i + 3]
            if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
                inside = not inside
        return inside

    def raw_bits(self, lon, lat):
        gx, gy = math.floor(lon / self.step), math.floor(lat / self.step)
        bits = self.full.get((gx, gy), 0)
        for bit, pid in self.mixed.get((gx, gy), ()):
            if not bits & bit and self._inside(pid, gy, lon, lat):
                bits |= bit
        return bits

    def flags(self, lon, lat):
        """OR of config.LIQ, SLIDE, AP and NOEVAL for a lon/lat point."""
        bits = self.raw_bits(lon, lat)
        return (bits & ~EVAL) | (0 if bits & EVAL else config.NOEVAL)


def load_zone_index(step=STEP):
    """Build a ZoneIndex from data/raw/zones (liq, slide, ap zones + SHZ-mapped quads)."""
    idx = ZoneIndex(step)
    for name, bit in LAYER_BITS:      # one layer in memory at a time
        idx.add_layer(bit, (f["geometry"] for f in read_features(name)))
    idx.add_layer(EVAL, (f["geometry"] for f in shz_quads(read_features("quads"))))
    return idx


def flag_props(mask):
    """Building properties for a flags() mask, e.g. {"liq": 1, "ne": 1}."""
    return {name: 1 for bit, name in PROP_OF_BIT if mask & bit}


# ---------- tile layers ----------

def _dp(pts, tol):
    """Douglas-Peucker on an open polyline; keeps both endpoints."""
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    tol2 = tol * tol
    while stack:
        a, b = stack.pop()
        (ax, ay), (bx, by) = pts[a], pts[b]
        dx, dy = bx - ax, by - ay
        dd = dx * dx + dy * dy
        best, at = tol2, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            if dd:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / dd))
                qx, qy = ax + t * dx - px, ay + t * dy - py
            else:
                qx, qy = ax - px, ay - py
            d = qx * qx + qy * qy
            if d > best:
                best, at = d, i
        if at >= 0:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, k in zip(pts, keep) if k]


def simplify_polygon(geom, tol=SIMPLIFY):
    polys = []
    for poly in geo.rings_of(geom):
        rings = []
        for i, ring in enumerate(poly):
            r = _dp(ring, tol) if len(ring) > 4 else ring
            if len(r) < 4:
                if i:
                    continue      # drop a collapsed hole
                r = ring          # never lose an outer ring
            rings.append(r)
        polys.append(rings)
    return ({"type": "Polygon", "coordinates": polys[0]} if len(polys) == 1
            else {"type": "MultiPolygon", "coordinates": polys})


def boxes_overlap(a, b):
    return a[0] <= b[2] and b[0] <= a[2] and a[1] <= b[3] and b[1] <= a[3]


def write_ndjson(name, features):
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = OUT / f"{name}.ndjson.tmp"
    n = 0
    with open(tmp, "w") as out:
        for f in features:
            out.write(json.dumps(f, separators=(",", ":")) + "\n")
            n += 1
    tmp.replace(OUT / f"{name}.ndjson")
    return n


def zone_features(name, clip):
    for f in read_features(name):
        g = f["geometry"]
        if g and boxes_overlap(geo.bbox(g), clip):
            q = f["properties"].get("QUAD_NAME")
            yield {"type": "Feature", "properties": {"q": q} if q else {}, "geometry": simplify_polygon(g)}


AGE = {"historic": 0, "latest Quaternary": 1, "late Quaternary": 2, "undifferentiated Quaternary": 3}
SLIP = {"Greater than 5.0 mm/yr": 0, "Between 1.0 and 5.0 mm/yr": 1, "1-5": 1,
        "Between 0.2 and 1.0 mm/yr": 2, "0.2-1.0": 2, "Less than 0.2 mm/yr": 3, "<0.2": 3}
INFERRED = ("Inferred", "Approximately Located")


def clip_line(coords, box):
    """Split a line into runs of segments whose bbox touches `box`."""
    runs, cur = [], []
    for p, q in zip(coords, coords[1:]):
        if boxes_overlap((min(p[0], q[0]), min(p[1], q[1]), max(p[0], q[0]), max(p[1], q[1])), box):
            if not cur:
                cur = [p]
            cur.append(q)
        elif cur:
            runs.append(cur)
            cur = []
    if cur:
        runs.append(cur)
    return runs


def fault_features(clip):
    box = (clip[0] - FAULT_PAD, clip[1] - FAULT_PAD, clip[2] + FAULT_PAD, clip[3] + FAULT_PAD)
    for f in read_features("faults"):
        g, p = f["geometry"], f["properties"]
        lines = [g["coordinates"]] if g["type"] == "LineString" else g["coordinates"]
        runs = [_dp(r, SIMPLIFY) for line in lines for r in clip_line(line, box)]
        if not runs:
            continue
        props = {"n": p.get("name") or "Unnamed fault"}
        if p.get("age") in AGE:
            props["age"] = AGE[p["age"]]
        if p.get("slip_rate") in SLIP:
            props["slip"] = SLIP[p["slip_rate"]]
        if p.get("location") in INFERRED:
            props["inf"] = 1
        geom = ({"type": "LineString", "coordinates": runs[0]} if len(runs) == 1
                else {"type": "MultiLineString", "coordinates": runs})
        yield {"type": "Feature", "properties": props, "geometry": geom}


def quad_code(lon, lat):
    """USGS 7.5' quad code (e.g. 34118A2) of the quad holding a western-hemisphere point."""
    lat_deg, west = math.floor(lat), -lon
    lon_deg = math.floor(west)
    row = math.floor((lat - lat_deg) / QUAD)
    col = math.floor((west - lon_deg) / QUAD)
    return f"{lat_deg}{lon_deg}{'ABCDEFGH'[row]}{col + 1}"


def quad_rect(code):
    lat_deg, lon_deg = int(code[:2]), int(code[2:5])
    s = lat_deg + "ABCDEFGH".index(code[5]) * QUAD
    e = -(lon_deg + (int(code[6]) - 1) * QUAD)
    w = e - QUAD
    return [[[w, s], [e, s], [e, s + QUAD], [w, s + QUAD], [w, s]]]


def sample_buildings(clip):
    """Yield one vertex of every SAMPLE-th building outline inside `clip`."""
    if not config.BUILDING_STORE.exists():
        return
    db = sqlite3.connect(f"file:{config.BUILDING_STORE}?mode=ro", uri=True)
    for (blob,) in db.execute("SELECT data FROM b WHERE oid % ? = 0", (SAMPLE,)):
        g = json.loads(zlib.decompress(blob))["g"]
        x, y = next(geo.rings_of(g))[0][0]
        if geo.in_bbox((x, y), clip):
            yield x, y
    db.close()


def noeval_features(idx, clip):
    names = {q["properties"]["USGSCode"]: q["properties"]["CELL_NAME"] for q in read_features("quads")}
    counts = defaultdict(int)
    for x, y in sample_buildings(clip):
        if idx.flags(x, y) & config.NOEVAL:
            counts[quad_code(x, y)] += 1
    for code in sorted(counts):
        props = {"code": code, "q": names[code]} if code in names else {"code": code}
        yield {"type": "Feature", "properties": props,
               "geometry": {"type": "Polygon", "coordinates": quad_rect(code)}}


def main(clip=config.COUNTY_BBOX):
    t = time.time()
    idx = load_zone_index()
    print(f"zone index: {len(idx.full):,} full cells, {len(idx.mixed):,} edge cells "
          f"({time.time() - t:.1f}s)", flush=True)
    for name, feats in (("liq", zone_features("liq", clip)), ("slide", zone_features("slide", clip)),
                        ("ap", zone_features("ap", clip)), ("faults", fault_features(clip)),
                        ("noeval", noeval_features(idx, clip))):
        t = time.time()
        print(f"{name}: {write_ndjson(name, feats):,} features ({time.time() - t:.1f}s)", flush=True)


if __name__ == "__main__":
    box = config.COUNTY_BBOX
    for arg in sys.argv[1:]:
        if arg.startswith("--limit-bbox="):
            box = tuple(float(v) for v in arg.split("=", 1)[1].split(","))
    main(box)
