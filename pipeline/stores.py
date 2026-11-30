"""Read-only access to the building store (fetch_buildings.py) and the parcel store
(config.PARCEL_STORE, written by ~/projects/la-city-map).

Both hold zlib-compressed JSON. Every connection is opened read-only, so a build can run
while a fetch is still writing.
"""
import json
import sqlite3
import zlib

import config

# The county outlines carry HEIGHT in feet (the US Bank Tower, 1,018 ft, reads 1016.83; its
# ELEV is the roof in feet above sea level). Everything downstream is in meters.
FEET = 0.3048


def connect(path):
    return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def unpack(blob):
    return json.loads(zlib.decompress(blob))


class Buildings:
    """b(oid, data): data = {"g": geometry, "h": HEIGHT (ft), "e": ELEV, "a": AREA}."""

    def __init__(self, path=config.BUILDING_STORE):
        self.db = connect(path)

    def count(self):
        return self.db.execute("SELECT count(*) FROM b").fetchone()[0]

    def oid_range(self):
        return self.db.execute("SELECT min(oid), max(oid) FROM b").fetchone()

    def scan(self, lo=None, hi=None):
        """Yield (oid, record) for lo <= oid < hi (all rows when no range is given)."""
        if lo is None:
            rows = self.db.execute("SELECT oid, data FROM b")
        else:
            rows = self.db.execute("SELECT oid, data FROM b WHERE oid >= ? AND oid < ?", (lo, hi))
        for oid, blob in rows:
            yield oid, unpack(blob)

    def get_many(self, oids):
        """Yield (oid, record) for the given oids, in chunks to stay under SQLite's limits."""
        oids = list(oids)
        for i in range(0, len(oids), 900):
            chunk = oids[i:i + 900]
            q = f"SELECT oid, data FROM b WHERE oid IN ({','.join('?' * len(chunk))})"
            for oid, blob in self.db.execute(q, chunk):
                yield oid, unpack(blob)

    def close(self):
        self.db.close()


class Parcels:
    """roll(ain, oid, data) and shapes(ain, oid, data); shapes.data is a GeoJSON geometry."""

    def __init__(self, path=config.PARCEL_STORE):
        self.db = connect(path)

    def counts(self):
        return {t: self.db.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in ("roll", "shapes")}

    def shape_rowid_range(self):
        return self.db.execute("SELECT min(rowid), max(rowid) FROM shapes").fetchone()

    def scan_shapes(self, lo, hi):
        """Yield (rowid, geometry) for lo <= rowid < hi."""
        for rowid, blob in self.db.execute(
                "SELECT rowid, data FROM shapes WHERE rowid >= ? AND rowid < ?", (lo, hi)):
            yield rowid, unpack(blob)

    def shapes_by_rowid(self, rowids):
        """Yield (rowid, ain, geometry)."""
        rowids = list(rowids)
        for i in range(0, len(rowids), 900):
            chunk = rowids[i:i + 900]
            q = f"SELECT rowid, ain, data FROM shapes WHERE rowid IN ({','.join('?' * len(chunk))})"
            for rowid, ain, blob in self.db.execute(q, chunk):
                yield rowid, ain, unpack(blob)

    def roll_by_ain(self, ains):
        """{ain: roll row} for the given AINs that have one."""
        out, ains = {}, list(ains)
        for i in range(0, len(ains), 900):
            chunk = ains[i:i + 900]
            q = f"SELECT ain, data FROM roll WHERE ain IN ({','.join('?' * len(chunk))})"
            for ain, blob in self.db.execute(q, chunk):
                out[ain] = unpack(blob)
        return out

    def close(self):
        self.db.close()
