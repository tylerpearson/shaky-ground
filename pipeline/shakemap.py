"""Northridge shaking contours for the replay: site/data/shakemap-northridge.json.

Source: USGS ShakeMap Atlas, event ci3144585 (M 6.7 Northridge, 1994-01-17), the atlas
product's MMI contour file (cont_mmi.json). USGS data, public domain (U.S. Government work).
The raw file is cached at data/raw/shakemap/cont_mmi.json.

The contours at MMI 6, 7 and 8 are kept, each named with the USGS perceived-shaking word
(SHAKING). Each is a single closed ring of a few dozen points, too coarse to draw as is, so
every ring is resampled with a closed centripetal Catmull-Rom spline that passes through
every USGS point (SAMPLES points per span) and rounded to DECIMALS places.

Output: a FeatureCollection with top-level "event" and "source", one MultiLineString
Feature per level, properties {"mmi": 6|7|8, "shaking": "Strong"|"Very strong"|"Severe"}.
The step fails (exit 1) when the download does not have the shape described here or the
output exceeds MAX_BYTES.

Usage: python3 -I pipeline/shakemap.py [--refresh]
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config  # noqa: E402
from download import download  # noqa: E402

EVENT = "ci3144585"
URL = f"https://earthquake.usgs.gov/product/shakemap/{EVENT}/atlas/1594159786829/download/cont_mmi.json"
RAW = config.RAW / "shakemap" / "cont_mmi.json"
OUT = config.SITE_DATA / "shakemap-northridge.json"
SOURCE = "USGS ShakeMap Atlas, M 6.7 Northridge, 1994-01-17"
SHAKING = {6: "Strong", 7: "Very strong", 8: "Severe"}  # USGS perceived-shaking words
SAMPLES = 8
DECIMALS = 4
MAX_BYTES = 30_000


class ShapeError(ValueError):
    pass


def contour_rings(collection):
    """{mmi: [ring]} for the SHAKING levels; ShapeError when the file is not a FeatureCollection
    of MultiLineString features with an mmi "value" whose kept levels are single closed rings."""
    if collection.get("type") != "FeatureCollection":
        raise ShapeError("not a FeatureCollection")
    out = {}
    for f in collection.get("features") or []:
        p, g = f.get("properties") or {}, f.get("geometry") or {}
        if g.get("type") != "MultiLineString" or p.get("units") != "mmi":
            raise ShapeError(f"unexpected feature: {g.get('type')}, units {p.get('units')!r}")
        value = float(p["value"])
        if value.is_integer() and int(value) in SHAKING:
            rings = g["coordinates"]
            if len(rings) != 1 or len(rings[0]) < 4 or rings[0][0] != rings[0][-1]:
                raise ShapeError(f"MMI {value}: not a single closed ring")
            out[int(value)] = rings
    missing = set(SHAKING) - set(out)
    if missing:
        raise ShapeError(f"no contour at MMI {sorted(missing)}")
    return out


def _knot(t, a, b):
    return t + max(math.dist(a, b) ** 0.5, 1e-12)


def _segment(p0, p1, p2, p3, n):
    """n points from p1 (included) towards p2 (excluded) on the centripetal Catmull-Rom
    spline through p0..p3 (Barry-Goldman evaluation)."""
    t0 = 0.0
    t1 = _knot(t0, p0, p1)
    t2 = _knot(t1, p1, p2)
    t3 = _knot(t2, p2, p3)

    def lerp(a, b, ta, tb, t):
        wa, wb = (tb - t) / (tb - ta), (t - ta) / (tb - ta)
        return (wa * a[0] + wb * b[0], wa * a[1] + wb * b[1])

    out = []
    for k in range(n):
        t = t1 + (t2 - t1) * k / n
        a1, a2, a3 = lerp(p0, p1, t0, t1, t), lerp(p1, p2, t1, t2, t), lerp(p2, p3, t2, t3, t)
        b1, b2 = lerp(a1, a2, t0, t2, t), lerp(a2, a3, t1, t3, t)
        out.append(lerp(b1, b2, t1, t2, t))
    return out


def smooth_ring(ring, samples=SAMPLES, decimals=DECIMALS):
    """A closed ring resampled through every one of its points; closed again at the end."""
    pts = [tuple(p[:2]) for p in ring[:-1]]
    pts = [p for i, p in enumerate(pts) if p != pts[i - 1]]  # drop repeats (and a closing one)
    n = len(pts)
    out = []
    for i in range(n):
        out += _segment(pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n], samples)
    out = [[round(x, decimals), round(y, decimals)] for x, y in out]
    out = [p for i, p in enumerate(out) if i == 0 or p != out[i - 1]]
    return out + [out[0]]


def collection(rings_by_mmi):
    return {"type": "FeatureCollection", "event": EVENT, "source": SOURCE,
            "features": [{"type": "Feature",
                          "properties": {"mmi": mmi, "shaking": SHAKING[mmi]},
                          "geometry": {"type": "MultiLineString",
                                       "coordinates": [smooth_ring(r) for r in rings_by_mmi[mmi]]}}
                         for mmi in sorted(SHAKING)]}


def main(refresh=False):
    path = download(URL, RAW, refresh=refresh)
    try:
        rings = contour_rings(json.loads(path.read_text()))
    except (ShapeError, KeyError, ValueError, TypeError) as e:
        sys.exit(f"error: {path}: {e}")
    text = json.dumps(collection(rings), separators=(",", ":"))
    if len(text) > MAX_BYTES:
        sys.exit(f"error: {OUT.name} would be {len(text):,} bytes (limit {MAX_BYTES:,})")
    OUT.write_text(text)
    print(f"{OUT.relative_to(config.ROOT)}: {len(text):,} bytes; points per level " + ", ".join(
        f"MMI {m} {sum(map(len, rings[m]))}" for m in sorted(rings)), file=sys.stderr)


if __name__ == "__main__":
    main(refresh="--refresh" in sys.argv[1:])
