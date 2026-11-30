"""Download LA County Building Outlines (2020) into data/raw/buildings.sqlite.

Pages the county FeatureServer by OBJECTID in parallel stripes (keyset paging). Progress is
saved with every page, so an interrupted run resumes where it stopped. Only CODE='Building'
is kept (courtyards and free-standing solar structures are dropped). Geometry comes back in
EPSG:4326 at 6 decimals.

Table b(oid INTEGER PRIMARY KEY, data BLOB): data is zlib JSON
{"g": geometry, "h": HEIGHT, "e": ELEV, "a": AREA}.

Usage: python3 -I pipeline/fetch_buildings.py [--workers N] [--limit-bbox W,S,E,N]
"""
import json
import shutil
import sqlite3
import sys
import threading
import time
import urllib.parse
import urllib.request
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STORE = ROOT / "data/raw/buildings.sqlite"
URL = ("https://services.arcgis.com/RmCCgQtiZLDCtblq/arcgis/rest/services/"
       "Countywide_Building_Outlines_(2020)/FeatureServer/0/query")
WHERE = "CODE = 'Building'"
FIELDS = ["OBJECTID", "HEIGHT", "ELEV", "AREA"]
PAGE = 2000
MIN_FREE_BYTES = 4e9


def get_json(params):
    body = urllib.parse.urlencode(params).encode()
    req = urllib.request.Request(URL, data=body, headers={"User-Agent": "shaky-ground-pipeline/1.0"})
    for attempt in range(7):
        try:
            with urllib.request.urlopen(req, timeout=180) as resp:
                data = json.load(resp)
            if "error" in data:
                raise RuntimeError(data["error"])
            return data
        except Exception:
            if attempt == 6:
                raise
            time.sleep(2 ** attempt)


def objectid_range():
    stats = json.dumps([{"statisticType": t, "onStatisticField": "OBJECTID", "outStatisticFieldName": n}
                        for t, n in (("min", "lo"), ("max", "hi"))])
    a = get_json({"where": "1=1", "outStatistics": stats, "f": "json"})["features"][0]["attributes"]
    return a["lo"], a["hi"]


def open_store():
    STORE.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(STORE, check_same_thread=False, isolation_level=None, timeout=120)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("CREATE TABLE IF NOT EXISTS b (oid INTEGER PRIMARY KEY, data BLOB)")
    db.execute("CREATE TABLE IF NOT EXISTS progress (stripe INTEGER PRIMARY KEY, hi INTEGER, last INTEGER,"
               " done INTEGER DEFAULT 0)")
    return db


def stripes(db, workers):
    rows = db.execute("SELECT stripe, hi, last, done FROM progress ORDER BY stripe").fetchall()
    if rows:
        return rows
    lo, hi = objectid_range()
    step = (hi - lo + workers) // workers
    rows = [(i, min(hi, lo - 1 + step * (i + 1)), lo - 1 + step * i, 0) for i in range(workers)]
    db.executemany("INSERT INTO progress (stripe, hi, last, done) VALUES (?, ?, ?, ?)", rows)
    return rows


def run_stripe(db, lock, stripe, hi, last, counter, bbox):
    while True:
        if shutil.disk_usage(STORE.parent).free < MIN_FREE_BYTES:
            raise SystemExit("Less than 4 GB of disk free; stopping. Free space and run again to resume.")
        params = {"where": f"{WHERE} AND OBJECTID > {last} AND OBJECTID <= {hi}",
                  "outFields": ",".join(FIELDS), "orderByFields": "OBJECTID",
                  "resultRecordCount": PAGE, "returnGeometry": "true", "outSR": 4326,
                  "geometryPrecision": 6, "f": "geojson"}
        if bbox:
            params.update(geometry=",".join(map(str, bbox)), geometryType="esriGeometryEnvelope",
                          inSR=4326, spatialRel="esriSpatialRelIntersects")
        feats = get_json(params)["features"]
        rows = []
        for f in feats:
            p, g = f["properties"], f.get("geometry")
            if g:
                body = {"g": g, "h": p.get("HEIGHT"), "e": p.get("ELEV"), "a": p.get("AREA")}
                rows.append((p["OBJECTID"], zlib.compress(json.dumps(body, separators=(",", ":")).encode())))
        # Keyset paging: the server may return fewer than PAGE rows only at the stripe's end.
        if feats:
            last = max(f["properties"]["OBJECTID"] for f in feats)
        done = len(feats) < PAGE
        with lock:
            db.execute("BEGIN")
            db.executemany("INSERT OR REPLACE INTO b (oid, data) VALUES (?, ?)", rows)
            db.execute("UPDATE progress SET last=?, done=? WHERE stripe=?", (last, int(done), stripe))
            db.execute("COMMIT")
            counter["n"] += len(rows)
        if done:
            return


def main(workers=8, bbox=None):
    db = open_store()
    lock = threading.Lock()
    counter = {"n": 0}
    with ThreadPoolExecutor(max_workers=workers) as pool:
        jobs = [pool.submit(run_stripe, db, lock, s, hi, last, counter, bbox)
                for s, hi, last, done in stripes(db, workers) if not done]
        while any(not j.done() for j in jobs):
            time.sleep(15)
            print(f"buildings +{counter['n']:,}", file=sys.stderr, flush=True)
        for j in jobs:
            j.result()
    n = db.execute("SELECT COUNT(*) FROM b").fetchone()[0]
    print(f"buildings: {n:,} in {STORE.relative_to(ROOT)}", file=sys.stderr)


if __name__ == "__main__":
    a = sys.argv[1:]
    main(int(a[a.index("--workers") + 1]) if "--workers" in a else 8,
         [float(x) for x in a[a.index("--limit-bbox") + 1].split(",")] if "--limit-bbox" in a else None)
