"""Paths, area and classification constants shared by every pipeline step."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Assessor roll + parcel shapes, already downloaded by the sibling project. Read-only.
PARCEL_STORE = Path.home() / "projects/la-city-map/data/raw/county.sqlite"
BUILDING_STORE = ROOT / "data/raw/buildings.sqlite"   # pipeline/fetch_buildings.py
RAW = ROOT / "data/raw"
BUILD = ROOT / "data/build"
SITE_DATA = ROOT / "site/data"

# Bounding box around LA County, used for catalog queries and clipping (W, S, E, N).
COUNTY_BBOX = (-118.95, 33.70, -117.64, 34.83)
# Catalina and San Clemente are in the county too; the catalog bbox covers them.
QUAKE_BBOX = (-119.0, 33.2, -117.6, 34.9)
QUAKE_FROM, QUAKE_TO = 1981, 2025          # inclusive years
QUAKE_MIN_MAG = 2.0

# Era buckets (index = era id). Year built <= 1933 is era 0, and so on.
ERAS = (
    {"id": 0, "label": "Before 1934", "to": 1933},
    {"id": 1, "label": "1934–1971", "to": 1971},
    {"id": 2, "label": "1972–1994", "to": 1994},
    {"id": 3, "label": "1995–2015", "to": 2015},
    {"id": 4, "label": "2016 and later", "to": 9999},
)
MIN_YEAR = 1850  # a YearBuilt below this (or 0) is treated as unknown


def era_of(year):
    if year is None or year < MIN_YEAR:
        return None
    for e in ERAS:
        if year <= e["to"]:
            return e["id"]
    return None


# Hazard flag bits, used in block files and search rows.
LIQ, SLIDE, AP, NOEVAL = 1, 2, 4, 8

# Footprints smaller than this (m²) are dropped below z15 in tiles.
TINY_M2 = 20
