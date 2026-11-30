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
"""
import json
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
    result = meta.result(join_summary, config.SITE_DATA / "quakes.json")
    (config.SITE_DATA / "meta.json").write_text(json.dumps(result, ensure_ascii=False, indent=1))
    log(start, "meta.json")
    print(json.dumps({k: result[k] for k in ("buildings", "matchRate", "headline", "retro")}), file=sys.stderr)


if __name__ == "__main__":
    main()
