"""Low-zoom grid: buildings summarized into square cells for zooms below the building tiles.

Adapted from ~/projects/la-city-map/pipeline/grid.py. Two resolutions go into one tile layer,
each tagged with the zooms it draws at: about 1 km cells at z8-10, about 250 m at z11-13
(buildings from z14). Cells are counted by building centroid.
"""
import math
import statistics
from collections import defaultdict
from dataclasses import dataclass

N_ERAS = 5
ZONES = ("liq", "sl", "ap", "ne")


@dataclass(frozen=True)
class Grid:
    lon_step: float
    lat_step: float
    minzoom: int
    maxzoom: int


# Steps are about square at LA's latitude (cos 34° ≈ 0.83).
GRIDS = (
    Grid(0.01, 0.009, 8, 10),       # about 920 m x 1000 m
    Grid(0.0025, 0.00225, 11, 13),  # about 230 m x 250 m
)


class _Cell:
    __slots__ = ("eras", "unknown", "zones", "heights")

    def __init__(self):
        self.eras, self.unknown, self.zones, self.heights = [0] * N_ERAS, 0, [0] * len(ZONES), []

    def add(self, props):
        era = props.get("era")
        if era is None:
            self.unknown += 1
        else:
            self.eras[era] += 1
        for i, z in enumerate(ZONES):
            if props.get(z):
                self.zones[i] += 1
        if "h" in props:
            self.heights.append(props["h"])

    def summary(self):
        out = {"n": sum(self.eras) + self.unknown}
        out.update({f"e{i}": n for i, n in enumerate(self.eras)})
        out["eu"] = self.unknown
        if any(self.eras):
            out["era"] = max(range(N_ERAS), key=lambda i: (self.eras[i], -i))
        out.update(zip(ZONES, self.zones))
        if self.heights:
            out["h"] = round(statistics.median(self.heights), 1)
        return out


class Cells:
    def __init__(self, grids=GRIDS):
        self.grids = grids
        self.cells = [defaultdict(_Cell) for _ in grids]

    def add(self, feat):
        lon, lat = feat["x"]["c"]
        for grid, cells in zip(self.grids, self.cells):
            cells[(math.floor(lon / grid.lon_step), math.floor(lat / grid.lat_step))].add(feat["properties"])

    def features(self):
        """One GeoJSON Feature per cell, per grid, holding at least one building."""
        for grid, cells in zip(self.grids, self.cells):
            zooms = {"minzoom": grid.minzoom, "maxzoom": grid.maxzoom}
            for (x, y), cell in sorted(cells.items()):
                yield {"type": "Feature", "tippecanoe": zooms, "geometry": _square(x, y, grid),
                       "properties": cell.summary()}


def _square(x, y, grid):
    w, s = round(x * grid.lon_step, 6), round(y * grid.lat_step, 6)
    e, n = round((x + 1) * grid.lon_step, 6), round((y + 1) * grid.lat_step, 6)
    return {"type": "Polygon", "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]]}
