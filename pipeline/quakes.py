"""Build site/data/quakes.json: earthquakes around LA County, 1981 to 2025, for the replay.

The window is Pacific calendar years (config.quake_window()): 1981-01-01 00:00 PST up to
2026-01-01 00:00 PST.

Locations come from the SCEDC Hauksson-Yang-Shearer relocated catalog (GrowClust /
3D / 1D solutions) for the span it covers; USGS ComCat fills any later days. ComCat is
also fetched for every year as a cross-check (unmatched events, magnitude agreement) and
for place names in the report. Downloads are cached under data/raw/quakes/.

Usage: python3 -I pipeline/quakes.py [--refresh | --offline]
  --offline uses cached downloads only; a ComCat year that is not cached is skipped, with a
  warning, so its days after the HYS file ends stay empty.
"""
import bisect
import csv
import json
import math
import statistics
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config  # noqa: E402
from geo import in_bbox  # noqa: E402

RAW = config.RAW / "quakes"
HYS_URL = ("https://service.scedc.caltech.edu/ftp/catalogs/hauksson/Socal_DD/"
           "sc_1981_2025_1d_3d_gc_soda_noqb_10_1_SCSN.gc")
HYS_FILE = RAW / "hys_1981_2025.gc"
COMCAT_URL = "https://earthquake.usgs.gov/fdsnws/event/1/query"
OUT = config.SITE_DATA / "quakes.json"
SPLIT_BYTES = 10_000_000

SOURCE_HYS = ("Relocated catalog: Hauksson, Yang & Shearer (2012) and updates, SCSN/SCEDC "
              "(doi:10.7914/SN/CI, doi:10.7909/C3WD3XH1)")
SOURCE_COMCAT = "USGS ComCat"

# Cross-check matching tolerances between the two catalogs.
MATCH_SECONDS = 5.0
MATCH_KM = 25.0

UTC = timezone.utc


# ---------- downloads ----------

def download(url, dest, refresh=False, offline=False):
    """Fetch url to dest (atomic rename); reuse an existing file unless refresh. Offline, a
    missing file is None."""
    if dest.exists() and not refresh:
        return dest
    if offline:
        return None
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "shaky-ground-pipeline/1.0"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=300) as resp, open(tmp, "wb") as f:
                while chunk := resp.read(1 << 20):
                    f.write(chunk)
            tmp.replace(dest)
            return dest
        except OSError as e:
            if attempt == 3:
                raise
            print(f"  retry {url}: {e}", file=sys.stderr)
            time.sleep(5 * (attempt + 1))


def comcat_year(year, refresh=False, offline=False):
    """ComCat CSV for one UTC calendar year inside QUAKE_BBOX at QUAKE_MIN_MAG and above."""
    w, s, e, n = config.QUAKE_BBOX
    params = {
        "format": "csv", "eventtype": "earthquake", "orderby": "time-asc",
        "starttime": f"{year}-01-01", "endtime": f"{year + 1}-01-01",
        "minlatitude": s, "maxlatitude": n, "minlongitude": w, "maxlongitude": e,
        "minmagnitude": config.QUAKE_MIN_MAG,
    }
    return download(f"{COMCAT_URL}?{urllib.parse.urlencode(params)}",
                    RAW / "comcat" / f"{year}.csv", refresh, offline)


# ---------- parsing ----------

def _epoch(y, mo, d, h, mi, sec):
    return datetime(y, mo, d, h, mi, tzinfo=UTC).timestamp() + sec


def parse_hys(path):
    """Yield (events, last_time) over the whole file; events are in-bbox, in-range, M >= floor.

    Lines start with: year month day hour min sec id lat lon depth mag. GrowClust lines
    (29 fields) end with 'le|re|qb  magtype  gc  box'; 1d/3d lines end with 'le|re  1d|3d'.
    Only local earthquakes ('le') are kept.
    """
    events, last, types = [], None, Counter()
    with open(path, encoding="ascii", errors="replace") as f:
        for line in f:
            p = line.split()
            if len(p) < 13:
                continue
            t = _epoch(int(p[0]), int(p[1]), int(p[2]), int(p[3]), int(p[4]), float(p[5]))
            last = t if last is None or t > last else last
            gc = p[-2] == "gc"
            etype = p[-4] if gc else p[-2]
            if etype != "le":
                types[etype] += 1
                continue
            lat, lon, depth, mag = float(p[7]), float(p[8]), float(p[9]), float(p[10])
            if mag < config.QUAKE_MIN_MAG or not in_bbox((lon, lat), config.QUAKE_BBOX):
                continue
            events.append({"t": t, "lat": lat, "lon": lon, "depth": depth, "mag": mag,
                           "mt": p[-3] if gc else None, "sol": p[-2] if gc else p[-1],
                           "id": p[6], "src": "hys"})
    if types:
        print(f"  HYS skipped non-local events (whole file): {dict(types)}")
    return events, last


def parse_comcat(path):
    out = []
    with open(path, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if not r["mag"] or not r["latitude"]:
                continue
            t = datetime.fromisoformat(r["time"].replace("Z", "+00:00")).timestamp()
            out.append({"t": t, "lat": float(r["latitude"]), "lon": float(r["longitude"]),
                        "depth": float(r["depth"] or 0), "mag": float(r["mag"]),
                        "mt": r["magType"], "id": r["id"], "place": r["place"],
                        "src": "comcat"})
    return out


# ---------- merge + cross-check ----------

def km(a, b):
    dy = (a["lat"] - b["lat"]) * 111.2
    dx = (a["lon"] - b["lon"]) * 111.2 * math.cos(math.radians(a["lat"]))
    return math.hypot(dx, dy)


def match(hys, comcat):
    """Pair ComCat events with HYS events: by SCSN id ('ci' + cuspid) first, then by the
    nearest unclaimed HYS event within MATCH_SECONDS and MATCH_KM."""
    hys = sorted(hys, key=lambda e: e["t"])
    times = [e["t"] for e in hys]
    by_id = {"ci" + h["id"]: i for i, h in enumerate(hys)}
    claimed, pairs, rest = set(), [], []
    for c in comcat:
        i = by_id.get(c["id"])
        if i is None:
            rest.append(c)
        else:
            claimed.add(i)
            pairs.append((hys[i], c))
    lone = []
    for c in rest:
        i = bisect.bisect_left(times, c["t"] - MATCH_SECONDS)
        best = None
        while i < len(hys) and times[i] <= c["t"] + MATCH_SECONDS:
            if i not in claimed and km(hys[i], c) <= MATCH_KM:
                score = abs(times[i] - c["t"]) + abs(hys[i]["mag"] - c["mag"])
                if best is None or score < best[0]:
                    best = (score, i)
            i += 1
        if best:
            claimed.add(best[1])
            pairs.append((hys[best[1]], c))
        else:
            lone.append(c)
    return pairs, lone, [h for i, h in enumerate(hys) if i not in claimed]


def seam_of(last_hys):
    """First UTC midnight after the last HYS origin time: HYS before, ComCat from here on."""
    d = datetime.fromtimestamp(last_hys, UTC).date() + timedelta(days=1)
    return datetime(d.year, d.month, d.day, tzinfo=UTC).timestamp()


def iso(t):
    return datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%d %H:%M:%S")


def report(events, pairs, lone_cc, lone_hys, seam, place_of):
    print(f"\nEvents: {len(events)}  (HYS {sum(e['src'] == 'hys' for e in events)}, "
          f"ComCat {sum(e['src'] == 'comcat' for e in events)}); seam {iso(seam)} UTC")

    print("\nCross-check vs ComCat over the HYS span:")
    print(f"  matched {len(pairs)}, ComCat-only {len(lone_cc)}, HYS-only {len(lone_hys)}")
    diffs = [h["mag"] - c["mag"] for h, c in pairs]
    if diffs:
        print(f"  mag HYS-ComCat: mean {statistics.mean(diffs):+.3f}, "
              f"median {statistics.median(diffs):+.3f}, "
              f"|d|>0.2: {sum(abs(d) > 0.2 for d in diffs)}")
    big = [c for c in lone_cc if c["mag"] >= 3.0]
    for c in sorted(big, key=lambda e: -e["mag"])[:10]:
        print(f"  ComCat-only M{c['mag']:.1f} {iso(c['t'])} {c['place']}")

    bands = Counter(min(int(e["mag"]), 6) for e in events)
    print("\nBy magnitude band: " + ", ".join(
        f"M{b}{'+' if b == 6 else ''}: {bands[b]}" for b in sorted(bands)))
    years = Counter(config.pacific_year(e["t"]) for e in events)
    print("By year (Pacific): " + ", ".join(f"{y}:{years[y]}" for y in sorted(years)))

    ms = [e for e in events if iso(e["t"]).startswith("1994-01-17 12:30")
          and e["mag"] >= 6.5]
    if ms:
        m = ms[0]
        after = [e for e in events if m["t"] < e["t"] <= m["t"] + 30 * 86400
                 and km(e, m) <= 50]
        print(f"\nNorthridge: {iso(m['t'])} M{m['mag']:.2f} {m['lat']:.4f},{m['lon']:.4f} "
              f"depth {m['depth']:.1f} km; {len(after)} events M>={config.QUAKE_MIN_MAG} "
              f"within 50 km in the next 30 days")
    else:
        print("\nNorthridge mainshock NOT FOUND")

    print("\nTop 10:")
    for e in sorted(events, key=lambda e: -e["mag"])[:10]:
        print(f"  {iso(e['t'])}  M{e['mag']:.2f}  {e['lat']:.3f},{e['lon']:.3f}  "
              f"{place_of.get(id(e), '')}")


# ---------- output ----------

def source_of(events):
    srcs = {e["src"] for e in events}
    if srcs == {"comcat"}:
        return SOURCE_COMCAT
    return SOURCE_HYS + ("; later events: " + SOURCE_COMCAT if "comcat" in srcs else "")


def columns(events, source):
    return {
        "source": source, "minMag": config.QUAKE_MIN_MAG,
        "t": [int(e["t"]) for e in events],
        "lon": [round(e["lon"], 4) for e in events],
        "lat": [round(e["lat"], 4) for e in events],
        "mag": [round(e["mag"], 1) for e in events],
    }


def write(events):
    config.SITE_DATA.mkdir(parents=True, exist_ok=True)
    source = source_of(events)
    body = json.dumps(columns(events, source), separators=(",", ":"))
    if len(body) <= SPLIT_BYTES:
        OUT.write_text(body)
        print(f"\nWrote {OUT} ({len(body):,} bytes)")
        return
    by_decade = {}
    for e in events:
        by_decade.setdefault(config.pacific_year(e["t"]) // 10 * 10, []).append(e)
    for dec, evs in sorted(by_decade.items()):
        path = config.SITE_DATA / f"quakes-{dec}.json"
        path.write_text(json.dumps(columns(evs, source), separators=(",", ":")))
        print(f"Wrote {path}")


def main(refresh=False, offline=False):
    start, end = config.quake_window()

    print("HYS relocated catalog ...")
    path = download(HYS_URL, HYS_FILE, refresh, offline)
    if path is None:
        sys.exit(f"error: {HYS_FILE} is not cached (run without --offline)")
    hys, last = parse_hys(path)
    seam = min(seam_of(last), end)
    hys = [e for e in hys if start <= e["t"] < seam]

    print("ComCat by year ...")
    comcat = []
    first, final = (datetime.fromtimestamp(t, UTC).year for t in (start, end - 1))
    for y in range(first, final + 1):     # UTC years spanning the Pacific window
        path = comcat_year(y, refresh, offline)
        if path is None:
            print(f"  warning: ComCat {y} not cached; skipped (--offline)")
            continue
        comcat += parse_comcat(path)
    comcat = [e for e in comcat if start <= e["t"] < end]

    events = sorted(hys + [c for c in comcat if c["t"] >= seam], key=lambda e: e["t"])

    pairs, lone_cc, lone_hys = match(hys, [c for c in comcat if c["t"] < seam])
    place_of = {id(h): c["place"] for h, c in pairs}
    place_of.update({id(c): c["place"] for c in events if c["src"] == "comcat"})
    report(events, pairs, lone_cc, lone_hys, seam, place_of)
    write(events)


if __name__ == "__main__":
    main(refresh="--refresh" in sys.argv[1:], offline="--offline" in sys.argv[1:])
