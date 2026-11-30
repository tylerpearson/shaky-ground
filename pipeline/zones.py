"""Hazard-zone layers for tiles, and the point lookup join.py uses for building flags.

Reads data/raw/zones/* (pipeline/fetch_zones.py) and writes, one GeoJSON Feature per line,
data/build/zones/:
  liq.ndjson     liquefaction zones           props: q (quad name)
  liq-edge.ndjson  the liquefaction outline: LineStrings of the liq rings less map-sheet seams
                 (below); no props
  slide.ndjson   landslide zones              props: q
  slide-edge.ndjson  the landslide outline, the same way
  ap.ndjson      Alquist-Priolo fault zones   props: q
  noeval.ndjson  7.5' quads not evaluated for liquefaction/landslide   props: code, q (when known)
  faults.ndjson  USGS Quaternary fault traces props: n (name), age, slip, inf

"Not evaluated" means outside every IW_Regulatory quad polygon whose ZoneType is "all" or
"ll" (a Seismic Hazard Zone map was released) and in no liquefaction or landslide zone; "ap"
quads have only an Alquist-Priolo map, and quads absent from IW_Regulatory have no
regulatory map. The noeval layer covers all unmapped ground, built or not: every nominal 7.5'
quad cell meeting the clip box, less the parts the (axis-aligned rectangular) "all"/"ll" quad
polygons cover. The map draws water above it.

It also writes site/data/outside.json, everything outside the county for the map's mask: one
GeoJSON Feature whose Polygon has the world box (WORLD) as ring 0 and every ring of the
TIGERweb county outline (data/raw/zones/county.geojson: mainland and islands, about three
miles offshore) after it, wound the other way, at 5 decimals.

Fault props: age 0 historic, 1 latest Quaternary (<15 ka), 2 late Quaternary (<130 ka),
3 undifferentiated Quaternary (<1.6 Ma); slip (mm/yr) 0 >5, 1 1-5, 2 0.2-1, 3 <0.2, omitted
when unspecified; inf 1 when the trace is inferred or approximately located.

Zone polygons are lightly simplified (Douglas-Peucker, ~1 m) for tiles only; flags use the
raw polygons.

Sheet seams (liq, slide): the state releases liquefaction and landslide zones one 7.5' map
sheet at a time, so a zone that crosses a sheet edge is two polygons. A seam is a ring segment
that is only a sheet edge (axis-aligned, on the sheet grid; see seam_axis()). Neighbouring
sheets drew their shared edge a few metres apart, which leaves a hairline of map between the
fills, so after simplification every seam is moved onto one shared course and both sides get
the same vertices along it (SeamGrid); seam vertices move by half the sheets' disagreement
at most.
liq-edge, slide-edge: stroking the rings would draw the sheet edge straight through the zone.
An edge layer is the stitched rings (outer and holes) split at their seam segments, one
LineString per remaining run; a ring with no seam stays closed. The map draws each zone's
outline from its edge layer and the fill from the polygons.

Python API (for join.py):
    idx = zones.load_zone_index()          # ~4 s, ~190 MB; reads data/raw/zones
    mask = idx.flags(lon, lat)             # int: OR of config.LIQ | SLIDE | AP | NOEVAL
                                           # (~5 us per building centroid)
    zones.flag_props(mask)                 # {"liq": 1, "sl": 1, "ap": 1, "ne": 1} subset
A ZoneIndex buckets space into STEP-degree cells. Each cell knows which zones cover it
entirely (no polygon edge enters it); only cells crossed by an edge fall back to an exact
even-odd ray cast against that polygon's edges in the cell's latitude band.

Usage: python3 -I pipeline/zones.py [--limit-bbox=W,S,E,N]
       (writes all seven layers and outside.json; prints feature counts)
"""
import json
import math
import sys
import time
from array import array
from bisect import bisect_left, bisect_right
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
FAULT_PAD = 0.05      # fault traces are cut to COUNTY_BBOX grown by this many degrees
OUTSIDE = config.SITE_DATA / "outside.json"
M_PER_DEG = math.pi * 6371008.8 / 180   # metres per degree of latitude (mean earth radius)

# A seam is a zone ring segment that is only the edge of a map sheet, not a zone boundary:
# the state's sheets cut a zone that crosses one into two polygons along the 7.5' grid. On the
# county's rings, axis-aligned segments on that grid gather in the same two tight clusters for
# both zones: on meridians 83-89 m WEST of the nominal 0.125-degree longitudes (NAD27 sheet
# corners in NAD83 data), and on parallels 1-6 m NORTH of the nominal latitudes. The bands are
# wider than the clusters because a long seam is slightly skewed: its two ends sit a few metres
# apart across its axis. Liquefaction (10,561 km of rings): 552 km of seams, 319 on meridians
# and 233 on parallels; no other offset gathers more than 3 km. Landslide (37,893 km of rings,
# stair-stepped from a raster): 347 km of seams, 202 and 145, over a floor of real stair steps
# of about 1-2 km per metre of offset, so a few short steps that lie on a sheet line are
# dropped with the seams.
# A segment is a seam when it is at least SEAM_MIN_M long, its ends differ across its axis by
# under SEAM_SKEW_M or SEAM_SLOPE of its length (a sheet edge 1.3 km long at Palos Verdes is
# 4.4 m out), and both ends lie in the seam band of the same grid line.
# Where a zone stops at a sheet whose neighbour was not evaluated, that straight edge is a
# seam too and is not drawn: it is a sheet edge, not a zone boundary; the fill still ends
# there against the not-evaluated hatch.
SEAM_SKEW_M = 3.0
SEAM_SLOPE = 0.005
SEAM_MIN_M = 5.0
SEAM_LON_BAND_M = (-92.5, -72.5)   # offset from the nominal meridian, metres east
SEAM_LAT_BAND_M = (-5.0, 10.0)     # offset from the nominal parallel, metres north
SEAM_PAIR_M = 10.0                 # farthest apart two sheets' sides of a seam are stitched (SeamGrid)
SEAM_LAYERS = ("liq", "slide")     # zone layers cut by sheet seams: stitched, plus a seam-free outline "<name>-edge"
WORLD = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]  # counterclockwise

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
        """OR of config.LIQ, SLIDE, AP and NOEVAL for a lon/lat point. A liquefaction or
        landslide zone is an evaluation, so it clears NOEVAL."""
        bits = self.raw_bits(lon, lat)
        evaluated = bits & (EVAL | config.LIQ | config.SLIDE)
        return (bits & ~EVAL) | (0 if evaluated else config.NOEVAL)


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


# ---------- sheet seams: stitched fills, seam-free outlines ----------

def grid_line(v, m_per_deg, band):
    """Index of the QUAD grid line whose seam band (metres from the nominal line) holds
    coordinate `v`, or None."""
    line = round(v / QUAD)
    off = (v - line * QUAD) * m_per_deg
    return line if band[0] <= off <= band[1] else None


def along_axis(across, along):
    """True when a segment `along` metres long and `across` metres out of line is straight
    enough to be a seam."""
    return along >= SEAM_MIN_M and across < max(SEAM_SKEW_M, SEAM_SLOPE * along)


def seam_axis(p, q):
    """'lon' or 'lat' when segment p-q is a sheet seam along a meridian or a parallel, else None."""
    mx = M_PER_DEG * math.cos(math.radians((p[1] + q[1]) / 2))
    dx, dy = abs(q[0] - p[0]) * mx, abs(q[1] - p[1]) * M_PER_DEG
    if along_axis(dx, dy):
        a = grid_line(p[0], mx, SEAM_LON_BAND_M)
        if a is not None and a == grid_line(q[0], mx, SEAM_LON_BAND_M):
            return "lon"
    if along_axis(dy, dx):
        a = grid_line(p[1], M_PER_DEG, SEAM_LAT_BAND_M)
        if a is not None and a == grid_line(q[1], M_PER_DEG, SEAM_LAT_BAND_M):
            return "lat"
    return None


def seam_lines(ring):
    """Per segment of a closed ring: the (axis, grid line) of the sheet seam it lies on, or None."""
    out = []
    for p, q in zip(ring, ring[1:]):
        axis = seam_axis(p, q)
        out.append(axis and (axis, round((p[0] if axis == "lon" else p[1]) / QUAD)))
    return out


def _along_across(axis, pt):
    return (pt[1], pt[0]) if axis == "lon" else (pt[0], pt[1])


def _point(axis, along, across):
    return [across, along] if axis == "lon" else [along, across]


def _seam_segment(axis, p, q, zone_left):
    """A seam segment as (t0, t1, a0, a1, low): along-axis ends t0 < t1, the across coordinate
    at each, and whether the zone lies on the low side (west of a meridian, south of a
    parallel). `zone_left`: the zone is on the left going from p to q."""
    (t0, a0), (t1, a1) = _along_across(axis, p), _along_across(axis, q)
    # Going north the left is west; going east the left is north.
    low = zone_left == (t1 > t0) if axis == "lon" else zone_left != (t1 > t0)
    return (t0, t1, a0, a1, low) if t0 < t1 else (t1, t0, a1, a0, low)


def _zone_left(ring, hole):
    """True when the zone lies left of a ring's direction of travel."""
    return (signed_area(ring) > 0) != hole


class SeamGrid:
    """One shared course for each sheet seam, so the two sheets' fills meet exactly.

    Neighbouring sheets digitised their common edge a few metres apart (4 m at Palos Verdes),
    which leaves a hairline of map between the two fills. Every seam segment of a layer is
    gathered by grid line, with the side of it its zone lies on. At every along-axis position
    where any of them has a vertex (a knot), the closest pair of segments that face each other
    across the line (a zone on the low side, one on the high side), no more than SEAM_PAIR_M
    apart, both take the course midway between them there. Each paired segment is redrawn
    through every knot where it is paired, so the two sides of a seam carry the same vertices
    and the tiles meet edge to edge. A seam with a zone on one side only, and a stair step of a
    zone's own edge that lies on the sheet line beside a seam, are not moved."""

    def __init__(self, rings):
        """`rings`: (ring, seam_lines(ring), zone_left) for every ring of the layer."""
        segs = defaultdict(set)           # (axis, line) -> {segment}
        for ring, lines, left in rings:
            for i, key in enumerate(lines):
                if key:
                    segs[key].add(_seam_segment(key[0], ring[i], ring[i + 1], left))
        self.course = defaultdict(dict)   # (key, segment) -> {knot: across} where paired
        for key, ss in segs.items():
            self._pair(key, sorted(ss))
        self.knots = {k: sorted(c) for k, c in self.course.items()}

    def _pair(self, key, segs):
        knots = sorted({t for s in segs for t in s[:2]})
        active, nxt = [], 0
        for t in knots:
            while nxt < len(segs) and segs[nxt][0] <= t:
                active.append(segs[nxt])
                nxt += 1
            active = [s for s in active if s[1] >= t]
            m_per_deg = M_PER_DEG if key[0] == "lat" else M_PER_DEG * math.cos(math.radians(t))
            at = [(s[2] + (s[3] - s[2]) * (t - s[0]) / (s[1] - s[0]), s) for s in active]
            pairs = [(abs(al - ah), (al + ah) / 2, sl, sh)
                     for al, sl in at if sl[4] for ah, sh in at if not sh[4]]
            if pairs:
                gap, mid, sl, sh = min(pairs)
                if gap * m_per_deg <= SEAM_PAIR_M:
                    self.course[(key, sl)][t] = self.course[(key, sh)][t] = mid

    def stitch(self, ring, lines, left):
        """`ring` with each paired seam segment on its shared course through every knot where
        it is paired, and the ring's per-segment seam flags."""
        n = len(lines)
        segs = [key and (key, _seam_segment(key[0], ring[i], ring[i + 1], left)) for i, key in enumerate(lines)]
        pts = [list(p) for p in ring[:n]]
        for i, ks in enumerate(segs):
            course = ks and self.course.get(ks)
            if course:
                across = 0 if ks[0][0] == "lon" else 1
                for j in (i, (i + 1) % n):
                    t = ring[j][1 - across]
                    if t in course:
                        pts[j][across] = course[t]
        out, flags = [], []
        for i, ks in enumerate(segs):
            out.append(pts[i])
            if ks:
                (axis, _), (t0, t1, *_rest) = ks
                knots = self.knots.get(ks, [])
                between = knots[bisect_right(knots, t0):bisect_left(knots, t1)]
                if _along_across(axis, ring[i])[0] > _along_across(axis, ring[i + 1])[0]:
                    between.reverse()
                out += [_point(axis, t, self.course[ks][t]) for t in between]
                flags += [True] * (len(between) + 1)
            else:
                flags.append(False)
        out.append(pts[0])
        return out, flags


def stitch_seams(features):
    """Zone polygon Features with their sheet seams stitched (SeamGrid), each with its
    per-ring seam flags: a list of (feature, [[flag per segment] per ring] per polygon)."""
    features = list(features)
    rings = [[[(r, seam_lines(r), _zone_left(r, i > 0)) for i, r in enumerate(poly)]
              for poly in geo.rings_of(f["geometry"])] for f in features]
    grid = SeamGrid(r for fr in rings for pr in fr for r in pr)
    out = []
    for f, fr in zip(features, rings):
        polys, flags = [], []
        for pr in fr:
            stitched = [grid.stitch(*r) for r in pr]
            polys.append([r for r, _ in stitched])
            flags.append([s for _, s in stitched])
        geom = ({"type": "Polygon", "coordinates": polys[0]} if len(polys) == 1
                else {"type": "MultiPolygon", "coordinates": polys})
        out.append(({**f, "geometry": geom}, flags))
    return out


def seam_free_runs(ring, seams):
    """A closed ring split at its seam segments (`seams`: one flag per segment): the ring
    itself when it has none, else the runs between seams (the run crossing the ring's start
    joined), each of at least 2 points."""
    nseg = len(ring) - 1
    first = next((i for i in range(nseg) if seams[i]), None)
    if first is None:
        return [ring]
    runs, cur = [], []
    for k in range(1, nseg + 1):        # start just after a seam, so no run wraps
        i = (first + k) % nseg
        if seams[i]:
            if len(cur) >= 2:
                runs.append(cur)
            cur = []
        else:
            cur = cur or [ring[i]]
            cur.append(ring[i + 1])
    if len(cur) >= 2:
        runs.append(cur)
    return runs


def edge_features(seamed):
    """The outline of stitch_seams() output without its sheet seams: one LineString Feature
    per seam-free run, no props."""
    for f, flags in seamed:
        for poly, pflags in zip(geo.rings_of(f["geometry"]), flags):
            for ring, seams in zip(poly, pflags):
                for run in seam_free_runs(ring, seams):
                    yield {"type": "Feature", "properties": {},
                           "geometry": {"type": "LineString", "coordinates": run}}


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


def quad_box(code):
    """(w, s, e, n) of a nominal 7.5' quad cell."""
    lat_deg, lon_deg = int(code[:2]), int(code[2:5])
    s = lat_deg + "ABCDEFGH".index(code[5]) * QUAD
    e = -(lon_deg + (int(code[6]) - 1) * QUAD)
    return (e - QUAD, s, e, s + QUAD)


def subtract_box(box, cut):
    """The parts of rectangle `box` outside rectangle `cut`, as up to four rectangles."""
    w, s, e, n = box
    cw, cs, ce, cn = cut
    if cw >= e or ce <= w or cs >= n or cn <= s:
        return [box]
    out = []
    if cs > s:
        out.append((w, s, e, cs))
    if cn < n:
        out.append((w, cn, e, n))
    lo, hi = max(s, cs), min(n, cn)
    if cw > w:
        out.append((w, lo, cw, hi))
    if ce < e:
        out.append((ce, lo, e, hi))
    return out


def mapped_boxes(quads):
    """Bboxes of the "all"/"ll" quad polygons, which must be axis-aligned rectangles, snapped
    to whole arc-seconds (CGS corners sit a few micro-degrees off the nominal grid)."""
    boxes = []
    for q in shz_quads(quads):
        b = geo.bbox(q["geometry"])
        ring = next(geo.rings_of(q["geometry"]))[0]
        if any(x not in (b[0], b[2]) and y not in (b[1], b[3]) for x, y in ring):
            raise ValueError(f"quad {q['properties']['USGSCode']} is not a rectangle")
        boxes.append(tuple(round(v * 3600) / 3600 for v in b))
    return boxes


def _rect(b):
    w, s, e, n = (round(v, 6) for v in b)
    return [[[w, s], [e, s], [e, n], [w, n], [w, s]]]


def noeval_features(clip):
    """Every nominal quad cell meeting `clip`, less its SHZ-mapped parts; props code, q."""
    quads = read_features("quads")
    names = {q["properties"]["USGSCode"]: q["properties"]["CELL_NAME"]
             for q in quads if q["properties"]["ZoneType"] not in SHZ_TYPES}
    mapped = mapped_boxes(quads)
    w, s, e, n = clip
    for gx in range(math.floor(w / QUAD), math.ceil(e / QUAD)):
        for gy in range(math.floor(s / QUAD), math.ceil(n / QUAD)):
            code = quad_code((gx + 0.5) * QUAD, (gy + 0.5) * QUAD)
            parts = [quad_box(code)]
            for cut in mapped:
                parts = [p for part in parts for p in subtract_box(part, cut)]
            if not parts:
                continue
            props = {"code": code, "q": names[code]} if code in names else {"code": code}
            geom = ({"type": "Polygon", "coordinates": _rect(parts[0])} if len(parts) == 1
                    else {"type": "MultiPolygon", "coordinates": [_rect(p) for p in parts]})
            yield {"type": "Feature", "properties": props, "geometry": geom}


# ---------- outside the county ----------

def signed_area(ring):
    """Shoelace area in square degrees; positive when counterclockwise."""
    return sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:])) / 2


def outside_feature(county):
    """The world box with every county ring cut out of it (see the module docstring). The
    county polygons have no holes; one with a hole would need nested rings, so it fails."""
    rings = [WORLD]
    for poly in geo.rings_of(county):
        if len(poly) != 1:
            raise ValueError("county polygon with a hole")
        ring = [[round(x, 5), round(y, 5)] for x, y, *_ in poly[0]]
        ring = [pt for i, pt in enumerate(ring) if i == 0 or pt != ring[i - 1]]
        if signed_area(ring) > 0:
            ring.reverse()
        rings.append(ring)
    return {"type": "Feature", "properties": {}, "geometry": {"type": "Polygon", "coordinates": rings}}


def write_outside():
    feat = outside_feature(read_features("county")[0]["geometry"])
    OUTSIDE.write_text(json.dumps(feat, separators=(",", ":")))
    return len(feat["geometry"]["coordinates"]) - 1


def main(clip=config.COUNTY_BBOX):
    layers = []
    for name, _ in LAYER_BITS:
        if name in SEAM_LAYERS:
            seamed = stitch_seams(zone_features(name, clip))
            layers += [(name, (f for f, _ in seamed)), (f"{name}-edge", edge_features(seamed))]
        else:
            layers.append((name, zone_features(name, clip)))
    layers += [("faults", fault_features(clip)), ("noeval", noeval_features(clip))]
    for name, feats in layers:
        t = time.time()
        print(f"{name}: {write_ndjson(name, feats):,} features ({time.time() - t:.1f}s)", flush=True)
    print(f"outside: world box less {write_outside()} county rings", flush=True)


if __name__ == "__main__":
    box = config.COUNTY_BBOX
    for arg in sys.argv[1:]:
        if arg.startswith("--limit-bbox="):
            box = tuple(float(v) for v in arg.split("=", 1)[1].split(","))
    main(box)
