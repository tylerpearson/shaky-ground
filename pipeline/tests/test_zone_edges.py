"""The seam-free zone outline (zones.edge_features): sheet seams go, zone edges stay.

Run from the repo root: python3 -m unittest discover pipeline/tests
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


def segments(lines):
    return {(tuple(p), tuple(q)) for line in lines for p, q in zip(line, line[1:])}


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


class EdgeFeatures(unittest.TestCase):
    def test_ring_without_seams_stays_closed(self):
        r = ring((-300, 100), (-200, 100), (-200, 300), (-300, 300))
        self.assertEqual(zones.seam_free_runs(r), [r])

    def test_zone_cut_by_two_sheets(self):
        # One zone across the meridian seam, released as two polygons, one per sheet.
        west = ring((-300, 100), (SEAM_X, 100), (SEAM_X, 400), (-300, 400))
        east = ring((SEAM_X, 100), (200, 120), (200, 380), (SEAM_X, 400))
        polygons = [{"type": "Feature", "properties": {}, "geometry": {"type": "Polygon", "coordinates": [g]}}
                    for g in (west, east)]
        lines = [f["geometry"]["coordinates"] for f in zones.edge_features(polygons)]
        drawn = segments(lines)
        seam = {(tuple(at(SEAM_X, 100)), tuple(at(SEAM_X, 400))), (tuple(at(SEAM_X, 400)), tuple(at(SEAM_X, 100)))}
        self.assertFalse(drawn & seam, "the sheet seam is drawn")
        self.assertEqual(drawn, segments([west, east]) - seam, "a zone edge is missing")
        self.assertEqual(len(lines), 2)
        self.assertTrue(all(line[0] != line[-1] for line in lines))

    def test_hole_and_parallel_seam(self):
        # A zone whose south side is a parallel seam, with a hole in it: the hole stays whole.
        outer = ring((-300, SEAM_Y), (-100, SEAM_Y), (-100, 300), (-300, 300))
        hole = ring((-250, 100), (-250, 200), (-150, 200), (-150, 100))
        feature = {"type": "Feature", "properties": {}, "geometry": {"type": "Polygon", "coordinates": [outer, hole]}}
        lines = [f["geometry"]["coordinates"] for f in zones.edge_features([feature])]
        self.assertIn(hole, lines)
        self.assertEqual(segments(lines), segments([outer, hole]) - {(tuple(outer[0]), tuple(outer[1]))})


if __name__ == "__main__":
    unittest.main()
