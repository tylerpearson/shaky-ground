"""Small stdlib geometry helpers: centroids, bboxes, point-in-polygon and a grid index."""
import math
from collections import defaultdict


def rings_of(geom):
    """Yield each polygon (a list of rings) of a Polygon or MultiPolygon geometry."""
    if geom["type"] == "Polygon":
        yield geom["coordinates"]
    elif geom["type"] == "MultiPolygon":
        yield from geom["coordinates"]


def bbox(geom):
    xs, ys = [], []
    for poly in rings_of(geom):
        for x, y in poly[0]:
            xs.append(x)
            ys.append(y)
    return (min(xs), min(ys), max(xs), max(ys)) if xs else None


def centroid(geom):
    """Area-weighted centroid of the outer rings; falls back to the bbox center.
    Coordinates are taken relative to the first vertex: raw lon x lat products cancel
    catastrophically for building-sized rings (tens of meters of error)."""
    a_sum = cx = cy = 0.0
    origin = None
    for poly in rings_of(geom):
        ring = poly[0]
        if not ring:
            continue
        if origin is None:
            origin = ring[0]
        ox, oy = origin
        for (x0, y0), (x1, y1) in zip(ring, ring[1:]):
            x0, y0, x1, y1 = x0 - ox, y0 - oy, x1 - ox, y1 - oy
            c = x0 * y1 - x1 * y0
            a_sum += c
            cx += (x0 + x1) * c
            cy += (y0 + y1) * c
    if origin is None or abs(a_sum) < 1e-18:
        b = bbox(geom)
        return ((b[0] + b[2]) / 2, (b[1] + b[3]) / 2) if b else None
    return (origin[0] + cx / (3 * a_sum), origin[1] + cy / (3 * a_sum))


def area_m2(geom):
    """Approximate planar area in square meters (equirectangular at the ring's latitude)."""
    total = 0.0
    for poly in rings_of(geom):
        for i, ring in enumerate(poly):
            if not ring:
                continue
            ox, oy = ring[0]
            kx = 111320.0 * math.cos(math.radians(oy))
            ky = 110540.0
            s = 0.0
            for (x0, y0), (x1, y1) in zip(ring, ring[1:]):
                s += ((x0 - ox) * kx) * ((y1 - oy) * ky) - ((x1 - ox) * kx) * ((y0 - oy) * ky)
            total += abs(s) / 2 * (1 if i == 0 else -1)
    return total


def _in_ring(x, y, ring):
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def contains(geom, x, y):
    for poly in rings_of(geom):
        if _in_ring(x, y, poly[0]) and not any(_in_ring(x, y, hole) for hole in poly[1:]):
            return True
    return False


class GridIndex:
    """Bucket items by bbox into a fixed lon/lat grid; query candidates for a point."""

    def __init__(self, step=0.01):
        self.step = step
        self.cells = defaultdict(list)

    def insert(self, item, box):
        s = self.step
        for gx in range(math.floor(box[0] / s), math.floor(box[2] / s) + 1):
            for gy in range(math.floor(box[1] / s), math.floor(box[3] / s) + 1):
                self.cells[(gx, gy)].append(item)

    def candidates(self, x, y):
        return self.cells.get((math.floor(x / self.step), math.floor(y / self.step)), ())


def in_bbox(pt, box):
    return box[0] <= pt[0] <= box[2] and box[1] <= pt[1] <= box[3]


def boundary_distance_m(geom, x, y):
    """Approximate distance in meters from a point to the nearest edge of a polygon geometry."""
    kx, ky = 111320.0 * math.cos(math.radians(y)), 110540.0
    best = math.inf
    for poly in rings_of(geom):
        for ring in poly:
            for (x0, y0), (x1, y1) in zip(ring, ring[1:]):
                ax, ay = (x0 - x) * kx, (y0 - y) * ky
                dx, dy = (x1 - x0) * kx, (y1 - y0) * ky
                d2 = dx * dx + dy * dy
                t = 0.0 if d2 == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / d2))
                best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best
