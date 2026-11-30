"""Download the state's earthquake hazard zones and USGS fault traces for the county bbox.

CGS layers (hosted FeatureServers) are paged by OBJECTID keyset (`OBJECTID > last`,
ordered) and selected by envelope intersection with config.COUNTY_BBOX; geometry comes
back as EPSG:4326 GeoJSON at 6 decimals. Features are not cut at the bbox edge.

  liq.geojson     CGS Seismic Hazard Zones: liquefaction
  slide.geojson   CGS Seismic Hazard Zones: earthquake-induced landslide
  ap.geojson      CGS Alquist-Priolo Earthquake Fault Zones
  quads.geojson   CGS IW_Regulatory 7.5' quads (CELL_NAME, USGSCode, ZoneType)
  faults.geojson  USGS Quaternary Fault and Fold Database traces (onshore + CA offshore)
  county.geojson  U.S. Census Bureau TIGERweb county 06037 (Los Angeles County), mainland and
                  islands; the boundary runs about three miles offshore

IW_Regulatory lists only quads that have a regulatory map. ZoneType says which kind, as the
quad's popup links show: "ap" links Fault Evaluation Reports only (Alquist-Priolo map),
"ll" links a Seismic Hazard Zone Report only (liquefaction/landslide map), "all" links both.
A quad absent from the layer has no regulatory map at all.

The Qfaults zip is a shapefile set read here with a minimal stdlib .shp/.dbf reader
(polyline records only). Licence and attribution strings go to sources.json.

Usage: python3 -I pipeline/fetch_zones.py [--only=liq,slide,ap,quads,faults,county]
"""
import json
import re
import struct
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config  # noqa: E402

OUT = config.RAW / "zones"
UA = {"User-Agent": "shaky-ground-pipeline/1.0"}
CGS = "https://services2.arcgis.com/zr3KAIbsRSUyARHG/arcgis/rest/services"
LAYERS = {
    "liq": ("CGS_Liquefaction_Zones", ["QUAD_NAME", "RELEASED", "REVISED"]),
    "slide": ("CGS_Landslide_Zones", ["QUAD_NAME", "RELEASED", "REVISED"]),
    "ap": ("CGS_Alquist_Priolo_Fault_Zones", ["QUAD_NAME", "ZN_RELEASED", "ZN_REVISED"]),
    "quads": ("IW_Regulatory", ["CELL_NAME", "USGSCode", "ZoneType"]),
}
PAGE = 500  # landslide polygons are heavy; small pages stay under the transfer limit

QFAULTS_URL = "https://earthquake.usgs.gov/static/lfs/nshm/qfaults/Qfaults_GIS.zip"
QFAULTS_ZIP = OUT / "Qfaults_GIS.zip"
# (shapefile stem, {output prop: dbf field}) for each Qfaults line set.
QFAULT_SETS = (
    ("SHP/Qfaults_US_Database", {"name": "fault_name", "section": "section_na", "fault_id": "fault_id",
                                 "age": "age", "slip_rate": "slip_rate", "slip_sense": "slip_sense",
                                 "location": "linetype", "class": "class", "url": "fault_url"}),
    ("SHP/ca_offshore", {"name": "FAULT_NAME", "section": "SECTION_NA", "fault_id": "FAULT_ID",
                         "age": "FLT_AGE", "slip_rate": "SLIP_RATE", "slip_sense": "SLIP_SENSE",
                         "location": "LINE_TYPE"}),
)
QFAULTS_ATTRIBUTION = ("U.S. Geological Survey and California Geological Survey, Quaternary fault "
                       "and fold database for the United States")
QFAULTS_LICENSE = "Public domain (U.S. Government work)"

COUNTY_URL = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/1"
COUNTY_GEOID = "06037"


# ---------- HTTP ----------

def fetch(url, params=None, data=True):
    body = urllib.parse.urlencode(params).encode() if params is not None else None
    req = urllib.request.Request(url, data=body if data else None, headers=UA)
    for attempt in range(7):
        try:
            with urllib.request.urlopen(req, timeout=300) as resp:
                return resp.read()
        except Exception:
            if attempt == 6:
                raise
            time.sleep(2 ** attempt)


def get_json(url, params=None):
    data = json.loads(fetch(url, params, data=params is not None))
    if isinstance(data, dict) and "error" in data:
        raise RuntimeError(f"{url}: {data['error']}")
    return data


# ---------- CGS FeatureServer layers ----------

def envelope(box):
    w, s, e, n = box
    return json.dumps({"xmin": w, "ymin": s, "xmax": e, "ymax": n, "spatialReference": {"wkid": 4326}})


def page_layer(service, fields):
    """Yield GeoJSON features of a layer intersecting the county bbox, keyset-paged by OBJECTID."""
    url = f"{CGS}/{service}/FeatureServer/0/query"
    last = -1
    while True:
        page = get_json(url, {
            "where": f"OBJECTID > {last}", "orderByFields": "OBJECTID",
            "geometry": envelope(config.COUNTY_BBOX), "geometryType": "esriGeometryEnvelope",
            "inSR": 4326, "spatialRel": "esriSpatialRelEnvelopeIntersects",
            "outFields": ",".join(["OBJECTID", *fields]), "outSR": 4326, "geometryPrecision": 6,
            "resultRecordCount": PAGE, "f": "geojson",
        })
        feats = page.get("features") or []
        if not feats:
            return
        for f in feats:
            yield f
        last = max(f["properties"]["OBJECTID"] for f in feats)


def write_collection(path, features):
    tmp = path.with_suffix(".tmp")
    n = 0
    with open(tmp, "w") as out:
        out.write('{"type":"FeatureCollection","features":[\n')
        for f in features:
            out.write(("," if n else "") + json.dumps(f, separators=(",", ":")) + "\n")
            n += 1
        out.write("]}\n")
    tmp.replace(path)
    return n


def strip_html(s):
    s = re.sub(r"<[^>]+>", " ", s or "").replace("&nbsp;", " ").replace("&quot;", '"').replace("&amp;", "&")
    return re.sub(r"\s+", " ", s).strip()


def item_meta(service):
    """Title, attribution, licence and last-modified date of a service's ArcGIS item."""
    svc = get_json(f"{CGS}/{service}/FeatureServer?f=json")
    item = get_json(f"https://www.arcgis.com/sharing/rest/content/items/{svc['serviceItemId']}?f=json")
    modified = datetime.fromtimestamp(item["modified"] / 1000, timezone.utc).date().isoformat()
    return {"title": item.get("title"), "url": f"{CGS}/{service}/FeatureServer/0",
            "item": f"https://www.arcgis.com/home/item.html?id={svc['serviceItemId']}",
            "attribution": strip_html(item.get("accessInformation")),
            "license": strip_html(item.get("licenseInfo")), "modified": modified}


def released_dates(features):
    """Per-quad release date (and revised flag) from the zone polygons' attributes."""
    out = {}
    for f in features:
        p = f["properties"]
        q = p.get("QUAD_NAME")
        rel = p.get("RELEASED") or p.get("ZN_RELEASED")
        if q and rel:
            out.setdefault(q, {"released": rel, "revised": p.get("REVISED") or p.get("ZN_REVISED")})
    return dict(sorted(out.items()))


def fetch_cgs(name):
    service, fields = LAYERS[name]
    feats = list(page_layer(service, fields))
    n = write_collection(OUT / f"{name}.geojson", feats)
    meta = item_meta(service) | {"count": n}
    if name == "quads":
        meta["zoneTypes"] = {
            "all": "Alquist-Priolo and Seismic Hazard Zone (liquefaction/landslide) maps released",
            "ll": "Seismic Hazard Zone (liquefaction/landslide) map released; no Alquist-Priolo map",
            "ap": "Alquist-Priolo map only; liquefaction/landslide not evaluated",
            "(absent)": "no regulatory map; not evaluated",
        }
        meta["counts"] = {}
        for f in feats:
            z = f["properties"]["ZoneType"]
            meta["counts"][z] = meta["counts"].get(z, 0) + 1
    else:
        meta["released"] = released_dates(feats)
    return meta


# ---------- USGS Qfaults shapefile ----------

def dbf_header(f):
    """Return (n_records, header_len, record_len, [(name, offset, length)]) of a .dbf stream."""
    head = f.read(32)
    n, hlen, rlen = struct.unpack("<IHH", head[4:12])
    fields, off = [], 1  # byte 0 of each record is the deletion flag
    for _ in range((hlen - 33) // 32):
        d = f.read(32)
        name = d[:11].split(b"\0")[0].decode("ascii")
        fields.append((name, off, d[16]))
        off += d[16]
    f.read(hlen - 32 - 32 * len(fields))
    return n, rlen, fields


def dbf_records(f, wanted):
    """Yield (index, {field: str}) for record indexes in `wanted`, streaming the file once."""
    n, rlen, fields = dbf_header(f)
    for i in range(n):
        rec = f.read(rlen)
        if i in wanted:
            yield i, {name: rec[off:off + ln].decode("utf-8", "replace").strip() for name, off, ln in fields}


def shp_polylines(buf):
    """Yield (index, bbox, [part coords]) for each polyline record of a .shp byte string."""
    pos, i = 100, 0
    while pos + 8 <= len(buf):
        clen = struct.unpack(">i", buf[pos + 4:pos + 8])[0] * 2
        rec = buf[pos + 8:pos + 8 + clen]
        pos += 8 + clen
        if struct.unpack("<i", rec[:4])[0] in (3, 13, 23):
            box = struct.unpack("<4d", rec[4:36])
            nparts, npts = struct.unpack("<2i", rec[36:44])
            starts = list(struct.unpack(f"<{nparts}i", rec[44:44 + 4 * nparts])) + [npts]
            xy = struct.unpack(f"<{2 * npts}d", rec[44 + 4 * nparts:44 + 4 * nparts + 16 * npts])
            parts = [[[round(xy[2 * k], 6), round(xy[2 * k + 1], 6)] for k in range(a, b)]
                     for a, b in zip(starts, starts[1:])]
            yield i, box, parts
        i += 1


def boxes_overlap(a, b):
    return a[0] <= b[2] and b[0] <= a[2] and a[1] <= b[3] and b[1] <= a[3]


def qfault_features(z, stem, props):
    lines = {i: parts for i, box, parts in shp_polylines(z.read(stem + ".shp"))
             if boxes_overlap(box, config.COUNTY_BBOX)}
    with z.open(stem + ".dbf") as f:
        for i, rec in dbf_records(f, lines):
            parts = [p for p in lines[i] if len(p) >= 2]
            if not parts:
                continue
            geom = ({"type": "LineString", "coordinates": parts[0]} if len(parts) == 1
                    else {"type": "MultiLineString", "coordinates": parts})
            yield {"type": "Feature", "geometry": geom,
                   "properties": {k: rec[v] for k, v in props.items() if rec.get(v)}}


def fetch_faults():
    if not QFAULTS_ZIP.exists():
        QFAULTS_ZIP.write_bytes(fetch(QFAULTS_URL, data=False))
    with zipfile.ZipFile(QFAULTS_ZIP) as z:
        feats = [f for stem, props in QFAULT_SETS for f in qfault_features(z, stem, props)]
        stamp = max(z.getinfo(stem + ".shp").date_time for stem, _ in QFAULT_SETS)
    n = write_collection(OUT / "faults.geojson", feats)
    return {"title": "Quaternary Fault and Fold Database of the United States", "url": QFAULTS_URL,
            "attribution": QFAULTS_ATTRIBUTION, "license": QFAULTS_LICENSE,
            "modified": "%04d-%02d-%02d" % stamp[:3], "count": n}


# ---------- U.S. Census TIGERweb county outline ----------

def fetch_county():
    """The county polygon (GEOID 06037) as returned, one MultiPolygon or Polygon Feature."""
    data = get_json(f"{COUNTY_URL}/query", {
        "where": f"GEOID='{COUNTY_GEOID}'", "outFields": "GEOID,NAME", "outSR": 4326,
        "geometryPrecision": 5, "f": "geojson"})
    feats = data.get("features") or []
    if (len(feats) != 1 or feats[0]["properties"].get("GEOID") != COUNTY_GEOID
            or feats[0]["geometry"]["type"] not in ("Polygon", "MultiPolygon")):
        raise RuntimeError(f"{COUNTY_URL}: expected one polygon feature for GEOID {COUNTY_GEOID}")
    n = write_collection(OUT / "county.geojson", feats)
    return {"title": f"TIGERweb Counties: {feats[0]['properties'].get('NAME')}", "url": COUNTY_URL,
            "attribution": "U.S. Census Bureau, TIGERweb",
            "license": "Public domain (U.S. Government work)", "count": n}


# ---------- main ----------

def main(only=None):
    OUT.mkdir(parents=True, exist_ok=True)
    src_path = OUT / "sources.json"
    sources = json.loads(src_path.read_text()) if src_path.exists() else {}
    special = {"faults": fetch_faults, "county": fetch_county}
    for name in only or [*LAYERS, *special]:
        t = time.time()
        sources[name] = special[name]() if name in special else fetch_cgs(name)
        sources[name]["fetched"] = config.today()
        print(f"{name}: {sources[name]['count']:,} features ({time.time() - t:.0f}s)", flush=True)
        src_path.write_text(json.dumps(sources, indent=1) + "\n")


if __name__ == "__main__":
    only = None
    for arg in sys.argv[1:]:
        if arg.startswith("--only="):
            only = arg.split("=", 1)[1].split(",")
    main(only)
