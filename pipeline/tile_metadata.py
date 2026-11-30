"""Strip local paths from PMTiles metadata before the archives are published.

Usage: python3 -I pipeline/tile_metadata.py ARCHIVE.pmtiles [...]
tippecanoe records its command line (generator_options, with absolute --output and
--temporary-directory) and defaults name and description to the output path. For each
archive this drops generator_options and description, sets name to the archive's path under
site/data without the extension (cells, zones, buildings/174-407), keeps every other key,
and applies the result with `pmtiles edit --metadata`. It then fails if any metadata value
still holds the home directory or the repo root, or if `pmtiles verify` fails. Idempotent.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config  # noqa: E402

DROPPED = ("generator_options", "description")
LOCAL_PATHS = (str(Path.home()), str(config.ROOT))


def read_metadata(archive):
    out = subprocess.run(["pmtiles", "show", "--metadata", str(archive)],
                         check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def archive_name(archive):
    """The archive's path under site/data without the extension."""
    return archive.resolve().relative_to(config.SITE_DATA).with_suffix("").as_posix()


def clean(archive):
    metadata = {k: v for k, v in read_metadata(archive).items() if k not in DROPPED}
    metadata["name"] = archive_name(archive)
    with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
        json.dump(metadata, f, separators=(",", ":"))
        f.flush()
        subprocess.run(["pmtiles", "edit", "--quiet", str(archive), f"--metadata={f.name}"],
                       check=True)


def check(archive):
    """Problems left in the archive: local paths in its metadata, or a failed verify."""
    text = json.dumps(read_metadata(archive))
    problems = [f"metadata contains {p}" for p in LOCAL_PATHS if p in text]
    verify = subprocess.run(["pmtiles", "verify", str(archive)], capture_output=True, text=True)
    if verify.returncode != 0:
        problems.append(f"pmtiles verify failed: {(verify.stderr or verify.stdout).strip()}")
    return problems


def main(paths):
    if not paths:
        sys.exit(__doc__)
    archives = [Path(p) for p in paths]
    outside = [str(a) for a in archives if not a.resolve().is_relative_to(config.SITE_DATA)]
    if outside:
        sys.exit(f"error: not under {config.SITE_DATA}: {', '.join(outside)}")
    failed = False
    for archive in archives:
        clean(archive)
        for problem in check(archive):
            print(f"error: {archive}: {problem}", file=sys.stderr)
            failed = True
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main(sys.argv[1:])
