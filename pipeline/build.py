"""Turn data/build/buildings.ndjson (join.py) into the site's data files.

Usage: python3 -I pipeline/build.py

Writes (see docs/architecture.md):
  data/build/cells.ndjson        grid cells for z8-13, tiled by tiles.sh
  site/data/blocks/<zip>.json    block faces, one file per ZIP
  site/data/search/<shard>.json  address index, one file per street-name prefix
  site/data/search/index.json    the shard list
  site/data/meta.json            county-wide summaries (+ the quake summary when
                                 site/data/quakes.json exists)
A --limit-bbox run of join.py gives a bbox-sized build here too.

The build fails (exit 1) when a check below does not hold: no block face spans more than
MAX_FACE_M corner to corner, join.json's retroParcels equals meta.json retro.buildings, and
every footprint is either in a meta.json byCity row or counted in join.json noJurisdiction.
"""
import json
import math
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import blocks  # noqa: E402
import config  # noqa: E402
import grid  # noqa: E402
import search_index  # noqa: E402
import summaries  # noqa: E402

COMPACT = {"separators": (",", ":")}
BUILDINGS = config.BUILD / "buildings.ndjson"
MAX_FACE_M = 1000


def face_span_m(face):
    """Diagonal of the bbox of a face's row centroids, in meters."""
    lons, lats = [r[7] for r in face["b"]], [r[8] for r in face["b"]]
    kx = 111320.0 * math.cos(math.radians((min(lats) + max(lats)) / 2))
    return math.hypot((max(lons) - min(lons)) * kx, (max(lats) - min(lats)) * 110540.0)


def check(join_summary, faces, meta):
    """Error messages for every build check that fails (empty when all pass)."""
    errors = []
    spans = ((face_span_m(f), k) for k, f in faces.items())
    wide = sorted(((m, k) for m, k in spans if m > MAX_FACE_M), reverse=True)
    if wide:
        errors.append(f"{len(wide)} block faces span more than {MAX_FACE_M} m, e.g. "
                      + ", ".join(f"{k} ({m:,.0f} m)" for m, k in wide[:5]))
    if join_summary.get("retroParcels") != meta["retro"]["buildings"]:
        errors.append(f"join.json retroParcels {join_summary.get('retroParcels')} != "
                      f"meta.json retro.buildings {meta['retro']['buildings']}")
    grouped = sum(row["n"] for row in meta["byCity"])
    if grouped + join_summary.get("noJurisdiction", 0) != meta["buildings"]:
        errors.append(f"byCity n {grouped} + join.json noJurisdiction "
                      f"{join_summary.get('noJurisdiction')} != buildings {meta['buildings']}")
    return errors


def log(start, msg):
    print(f"[{time.monotonic() - start:7.1f}s] {msg}", file=sys.stderr, flush=True)


def read_buildings(path):
    """Yield each feature without its geometry (nothing here needs it)."""
    with path.open() as f:
        for line in f:
            feat = json.loads(line)
            del feat["geometry"]
            yield feat


def write_ndjson(path, features):
    with path.open("w") as out:
        for f in features:
            out.write(json.dumps(f, **COMPACT) + "\n")


def write_json_dir(directory, files):
    """Replace every .json in directory with files ({name: data})."""
    directory.mkdir(parents=True, exist_ok=True)
    for old in directory.glob("*.json"):
        old.unlink()
    for name, data in files.items():
        (directory / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, **COMPACT))


def main():
    start = time.monotonic()
    cells, faces, shards, meta = grid.Cells(), blocks.Faces(), search_index.Shards(), summaries.Meta()
    for feat in read_buildings(BUILDINGS):
        for sink in (cells, faces, shards, meta):
            sink.add(feat)
    log(start, f"read {meta.all.n:,} buildings")

    write_ndjson(config.BUILD / "cells.ndjson", cells.features())
    log(start, "cells.ndjson")

    done = faces.faces()
    write_json_dir(config.SITE_DATA / "blocks", blocks.by_zip(done))
    log(start, f"blocks: {len(done):,} faces")

    out = shards.shards()
    write_json_dir(config.SITE_DATA / "search", out)
    (config.SITE_DATA / "search/index.json").write_text(json.dumps({"shards": sorted(out)}, **COMPACT))
    log(start, f"search: {sum(map(len, out.values())):,} addresses in {len(out)} shards")

    join_summary = json.loads((config.BUILD / "join.json").read_text())
    result = meta.result(join_summary, config.SITE_DATA / "quakes.json",
                         config.RAW / "retrofits.meta.json")
    (config.SITE_DATA / "meta.json").write_text(json.dumps(result, ensure_ascii=False, indent=1))
    log(start, "meta.json")
    print(json.dumps({k: result[k] for k in ("buildings", "matchRate", "headline", "retro")}), file=sys.stderr)
    errors = check(join_summary, done, result)
    for e in errors:
        print(f"error: {e}", file=sys.stderr)
    if errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
