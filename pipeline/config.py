"""Paths, area and classification constants shared by every pipeline step."""
import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent

# Assessor roll + parcel shapes, already downloaded by the sibling project. Read-only.
PARCEL_STORE = Path.home() / "projects/la-city-map/data/raw/county.sqlite"
BUILDING_STORE = ROOT / "data/raw/buildings.sqlite"   # pipeline/fetch_buildings.py
RAW = ROOT / "data/raw"
BUILD = ROOT / "data/build"
SITE_DATA = ROOT / "site/data"

# Bounding box around LA County, used for catalog queries and clipping (W, S, E, N).
COUNTY_BBOX = (-118.95, 33.70, -117.64, 34.83)
# The catalog box covers the mainland county, Santa Catalina Island and the nearby coast. It
# does not reach San Clemente Island (32.80-33.03 N), which is also in the county.
QUAKE_BBOX = (-119.0, 33.2, -117.6, 34.9)
QUAKE_FROM, QUAKE_TO = 1981, 2025          # inclusive years, Pacific time
QUAKE_MIN_MAG = 2.0

# Calendar dates (stamps, the quake window) are Pacific, the county's own clock.
PACIFIC = ZoneInfo("America/Los_Angeles")


def today():
    """Today's Pacific calendar date, "YYYY-MM-DD"; every built/fetched stamp uses it."""
    return datetime.datetime.now(PACIFIC).date().isoformat()


def quake_window():
    """(start, end) epoch seconds: QUAKE_FROM-01-01 00:00 Pacific <= t < (QUAKE_TO + 1)-01-01."""
    def jan1(year):
        return int(datetime.datetime(year, 1, 1, tzinfo=PACIFIC).timestamp())
    return jan1(QUAKE_FROM), jan1(QUAKE_TO + 1)


def pacific_year(t):
    return datetime.datetime.fromtimestamp(t, PACIFIC).year


# The building outlines are the county's 2020 vintage; a roll year built after it is kept.
OUTLINE_YEAR = 2020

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

# A block-face member parcel farther than this from the median of the face's parcel
# centroids leaves the face (the same situs address on a far-away lot).
BLOCK_MAX_M = 400
