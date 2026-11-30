"""Sheet seams (zones.stitch_seams, zones.edge_features): the fills of two sheets meet exactly,
and the outline drops the seam while every zone edge stays.

Run from the repo root: python3 -m unittest discover -s pipeline/tests
"""
import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import zones  # noqa: E402

LAT = 34.0     # a 7.5' grid parallel
LON = -118.25  # a 7.5' grid meridian
M_LAT = zones.M_PER_DEG
M_LON = zones.M_PER_DEG * math.cos(math.radians(LAT))


def at(east_m, north_m):
    """A point east_m east and north_m north of the grid corner (LON, LAT)."""
    return [LON + east_m / M_LON, LAT + north_m / M_LAT]


def ring(*points):
    return [at(*p) for p in points] + [at(*points[0])]


def feature(*rings):
    return {"type": "Feature", "properties": {"q": "Sheet"}, "geometry": {"type": "Polygon", "coordinates": list(rings)}}


def segments(lines):
    return {(tuple(p), tuple(q)) for line in lines for p, q in zip(line, line[1:])}


def undirected(segs):
    return {tuple(sorted(s)) for s in segs}


def outline(seamed):
    return [f["geometry"]["coordinates"] for f in zones.edge_features(seamed)]


def seam_points(stitched_ring, flags):
    """The vertices of a ring's seam segments, in order along the ring."""
    pts = []
    for i, seam in enumerate(flags):
        if seam:
            for p in stitched_ring[i:i + 2]:
                if not pts or pts[-1] != p:
                    pts.append(p)
    return pts


# Where the state's sheets put a seam: 85 m west of the nominal meridian, 3 m north of the
# nominal parallel.
SEAM_X, SEAM_Y = -85.0, 3.0


class SeamAxis(unittest.TestCase):
    def test_sheet_seams(self):
        self.assertEqual(zones.seam_axis(at(SEAM_X, 100), at(SEAM_X, 400)), "lon")
        self.assertEqual(zones.seam_axis(at(-300, SEAM_Y), at(-100, SEAM_Y)), "lat")
        self.assertEqual(zones.seam_axis(at(SEAM_X, 100), at(SEAM_X + 1.5, 900)), "lon")  # slightly skewed
        self.assertEqual(zones.seam_axis(at(-89, 0), at(-84.6, 1269)), "lon")  # long and 4.4 m out (Palos Verdes)

    def test_real_edges(self):
        self.assertIsNone(zones.seam_axis(at(-40, 100), at(-40, 400)))        # off the seam band
        self.assertIsNone(zones.seam_axis(at(SEAM_X, 100), at(SEAM_X, 103)))  # too short
        self.assertIsNone(zones.seam_axis(at(SEAM_X, 100), at(SEAM_X + 20, 400)))  # not on the axis
        self.assertIsNone(zones.seam_axis(at(-90, 100), at(-86, 200)))       # short and 4 m out
        self.assertIsNone(zones.seam_axis(at(-300, 200), at(-100, 200)))      # parallel, off the grid


class Stitch(unittest.TestCase):
    # One zone across the meridian seam, released as two polygons, one per sheet. The west
    # sheet drew the seam 4 m west of the east sheet's, with a kink; the east sheet's seam is
    # two segments (its corner at 250 m).
    WEST = ring((-300, 100), (SEAM_X - 4, 100), (SEAM_X - 3, 260), (SEAM_X - 4, 400), (-300, 400))
    EAST = ring((SEAM_X, 100), (200, 120), (200, 380), (SEAM_X, 400), (SEAM_X, 250))

    def stitched(self):
        return zones.stitch_seams([feature(self.WEST), feature(self.EAST)])

    def test_sheets_share_the_seam(self):
        (west, wf), (east, ef) = self.stitched()
        w = seam_points(west["geometry"]["coordinates"][0], wf[0][0])
        e = seam_points(east["geometry"]["coordinates"][0], ef[0][0])
        self.assertEqual(len(w), 4)   # both sheets' vertices along the seam: 100, 250, 260, 400 m
        self.assertEqual(sorted(w), sorted(e), "the two fills do not meet exactly")

    def test_seam_moves_halfway_and_nothing_else_moves(self):
        (west, _), (east, _) = self.stitched()
        w, e = west["geometry"]["coordinates"][0], east["geometry"]["coordinates"][0]
        self.assertAlmostEqual((w[1][0] - LON) * M_LON, SEAM_X - 2, places=6)  # midway at 100 m
        self.assertEqual(w[0], self.WEST[0])
        self.assertEqual(e[1:3], self.EAST[1:3])
        self.assertEqual(west["properties"], {"q": "Sheet"})

    def test_lone_sheet_edge_stays(self):
        # A zone that stops at a sheet whose neighbour has none: its seam is its own course.
        (f, flags), = zones.stitch_seams([feature(self.EAST)])
        self.assertEqual(f["geometry"]["coordinates"][0], self.EAST)
        self.assertEqual(flags, [[[False, False, False, True, True]]])

    def test_stair_step_beside_the_seam_stays(self):
        # A small zone of the east sheet whose west edge lies on the sheet line 8 m east of the
        # seam: it neither moves nor pulls the seam toward it.
        step = ring((SEAM_X + 8, 150), (60, 150), (60, 200), (SEAM_X + 8, 200))
        (west, wf), (east, ef), (s, _) = zones.stitch_seams([feature(self.WEST), feature(self.EAST), feature(step)])
        self.assertEqual(s["geometry"]["coordinates"][0], step)
        self.assertEqual(sorted(seam_points(west["geometry"]["coordinates"][0], wf[0][0])),
                         sorted(seam_points(east["geometry"]["coordinates"][0], ef[0][0])))

    def test_sides_too_far_apart_stay(self):
        west = ring((-300, 100), (-92, 100), (-92, 400), (-300, 400))
        east = ring((-75, 100), (200, 100), (200, 400), (-75, 400))
        seamed = zones.stitch_seams([feature(west), feature(east)])
        self.assertEqual([f["geometry"]["coordinates"][0] for f, _ in seamed], [west, east])

    def test_parallel_seam(self):
        south = ring((-300, SEAM_Y - 2), (-300, -200), (-100, -200), (-100, SEAM_Y - 2))
        north = ring((-300, SEAM_Y + 1), (-100, SEAM_Y + 1), (-100, 300), (-300, 300))
        (s, sf), (n, nf) = zones.stitch_seams([feature(south), feature(north)])
        self.assertEqual(sorted(seam_points(s["geometry"]["coordinates"][0], sf[0][0])),
                         sorted(seam_points(n["geometry"]["coordinates"][0], nf[0][0])))
        self.assertAlmostEqual((s["geometry"]["coordinates"][0][0][1] - LAT) * M_LAT, SEAM_Y - 0.5, places=6)


class EdgeFeatures(unittest.TestCase):
    def test_ring_without_seams_stays_closed(self):
        r = ring((-300, 100), (-200, 100), (-200, 300), (-300, 300))
        self.assertEqual(outline(zones.stitch_seams([feature(r)])), [r])

    def test_zone_cut_by_two_sheets(self):
        seamed = zones.stitch_seams([feature(Stitch.WEST), feature(Stitch.EAST)])
        lines = outline(seamed)
        rings = [f["geometry"]["coordinates"][0] for f, _ in seamed]
        seam = {(tuple(p), tuple(q)) for r, (_, flags) in zip(rings, seamed)
                for p, q, flag in zip(r, r[1:], flags[0][0]) if flag}
        self.assertTrue(seam)
        self.assertFalse(undirected(segments(lines)) & undirected(seam), "the sheet seam is drawn")
        self.assertEqual(segments(lines), segments(rings) - seam, "a zone edge is missing")
        self.assertEqual(len(lines), 2)
        self.assertTrue(all(line[0] != line[-1] for line in lines))

    def test_hole_and_parallel_seam(self):
        # A zone whose south side is a parallel seam, with a hole in it: the hole stays whole.
        outer = ring((-300, SEAM_Y), (-100, SEAM_Y), (-100, 300), (-300, 300))
        hole = ring((-250, 100), (-250, 200), (-150, 200), (-150, 100))
        lines = outline(zones.stitch_seams([feature(outer, hole)]))
        self.assertIn(hole, lines)
        self.assertEqual(segments(lines), segments([outer, hole]) - {(tuple(outer[0]), tuple(outer[1]))})


if __name__ == "__main__":
    unittest.main()
