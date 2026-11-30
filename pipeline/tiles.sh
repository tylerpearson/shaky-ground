#!/usr/bin/env bash
# Tile the build output (pipeline/join.py, build.py, zones.py) for the map:
#   site/data/buildings/<x>-<y>.pmtiles  z14-16 footprints, one archive per z12 region,
#                                        layer "buildings"; join.py tags footprints under
#                                        config.TINY_M2 m2 to start at z15; the "a" (area)
#                                        prop is left out of the tiles
#   site/data/buildings/index.json       which regional archives exist
#   site/data/cells.pmtiles              z8-13 grid cells, layer "cells" (each cell carries its
#                                        own zoom range: ~1 km at z8-9, ~250 m at z10-13)
#   site/data/zones.pmtiles              z8-13 layers liq, liq-edge (the liquefaction outline
#                                        without map-sheet seams), slide, slide-edge (the
#                                        landslide outline, the same way; z13 only), ap,
#                                        noeval, faults; the map overzooms z13 (full detail)
#                                        beyond it
#                                        (skipped, with a warning, when data/build/zones is missing)
# The metadata of every archive built is then stripped of local paths
# (pipeline/tile_metadata.py). Every file must stay under 25 MiB (Cloudflare static assets) and site/ under 1 GB.
# Needs tippecanoe and pmtiles (with the `edit` subcommand).
# Usage: pipeline/tiles.sh [all|cells|zones|buildings]   (default all; one target skips the
#        others, e.g. `zones` rebuilds zones.pmtiles without the long buildings step)
set -euo pipefail
cd "$(dirname "$0")/.."

usage() { echo "usage: pipeline/tiles.sh [all|cells|zones|buildings]" >&2; exit 2; }
(( $# <= 1 )) || usage
TARGET=${1:-all}
case "$TARGET" in all|cells|zones|buildings) ;; *) usage ;; esac

BUILD=data/build
OUT=site/data
TMP="$PWD/$BUILD/tiles-tmp"  # absolute: tippecanoe requires it
MAX_ARCHIVE_BYTES=26000000   # under Cloudflare's 25 MiB (26,214,400-byte) static-asset file limit
MAX_SITE_BYTES=1000000000    # GitHub Pages limit

rm -rf "$TMP"
mkdir -p "$TMP/regions" "$OUT/buildings"
trap 'rm -rf "$TMP"' EXIT

# Keep every feature at every zoom; spill to the temp dir so cleanup covers it.
KEEP_ALL=(--temporary-directory="$TMP" --drop-rate=1 --no-feature-limit --no-tile-size-limit)

# Coordinate grid per tile: 2^11 at z16 (~0.3 m), 2^10 at z14-15 (~2.4 m / ~1.2 m), all
# below a screen pixel. Tippecanoe's default (2^12) put central LA (region 175-408, 880k
# footprints) at 103 MB; this brings it to ~84 MB.
BUILDING_DETAIL=(--full-detail=11 --low-detail=10)

# Zones: z13's tile grid (~1 m) already matches zones.py's ~1 m simplification, so z13 holds
# full detail and MapLibre overzooms it. Below z13 polygons are simplified to about a screen
# pixel, and polygons smaller than a pixel merge into pixel marks (tippecanoe's tiny-polygon
# reduction); features are still never dropped. zones.py gives the two sheets' polygons along
# a seam the same vertices, and shared borders are simplified alike so they still meet.
ZONE_DETAIL=(--maximum-zoom=13 --simplification=8 --simplify-only-low-zooms --detect-shared-borders)
# The map strokes the landslide outline only from z14.6, out of z13 tiles, so slide-edge (as
# large as the landslide polygons) is kept out of the lower zooms.
ZONE_FILTER='{"slide-edge": [">=", "$zoom", 13]}'

size_of() { stat -f %z "$1" 2>/dev/null || stat -c %s "$1"; }
check_size() {
  local size; size=$(size_of "$1")
  if (( size >= MAX_ARCHIVE_BYTES )); then
    echo "error: $1 is $size bytes (limit $MAX_ARCHIVE_BYTES)" >&2
    exit 1
  fi
}

archives=()   # what this run built, for the metadata scrub

build_cells() {
  echo "cells.pmtiles" >&2
  tippecanoe --output="$OUT/cells.pmtiles" --force --quiet --read-parallel \
    --layer=cells --minimum-zoom=8 --maximum-zoom=13 "${KEEP_ALL[@]}" --no-tiny-polygon-reduction \
    "$BUILD/cells.ndjson"
  check_size "$OUT/cells.pmtiles"
  archives+=("$OUT/cells.pmtiles")
}

build_zones() {
  if [[ -d "$BUILD/zones" ]]; then
    echo "zones.pmtiles" >&2
    local name layers=()
    for name in liq liq-edge slide slide-edge ap noeval faults; do
      layers+=(--named-layer="$name:$BUILD/zones/$name.ndjson")
    done
    tippecanoe --output="$OUT/zones.pmtiles" --force --quiet --read-parallel \
      --minimum-zoom=8 "${ZONE_DETAIL[@]}" --feature-filter="$ZONE_FILTER" "${KEEP_ALL[@]}" "${layers[@]}"
    check_size "$OUT/zones.pmtiles"
    archives+=("$OUT/zones.pmtiles")
  else
    echo "warning: $BUILD/zones missing (run pipeline/zones.py); zones.pmtiles skipped" >&2
  fi
}

build_buildings() {
  echo "buildings: tiling" >&2
  tippecanoe --output="$TMP/buildings.mbtiles" --force --quiet --read-parallel \
    --layer=buildings --minimum-zoom=14 --maximum-zoom=16 "${KEEP_ALL[@]}" \
    --no-tiny-polygon-reduction --hilbert --exclude=a "${BUILDING_DETAIL[@]}" \
    "$BUILD/buildings.ndjson"

  echo "buildings: splitting by z12 region" >&2
  python3 -I pipeline/split_tiles.py "$TMP/buildings.mbtiles" "$TMP/regions"
  rm "$TMP/buildings.mbtiles"

  rm -f "$OUT"/buildings/*.pmtiles "$OUT/buildings/index.json"
  for src in "$TMP"/regions/*.mbtiles; do
    dest="$OUT/buildings/$(basename "$src" .mbtiles).pmtiles"
    pmtiles convert --quiet --tmpdir="$TMP" "$src" "$dest"
    rm "$src"
    check_size "$dest"
  done
  mv "$TMP/regions/index.json" "$OUT/buildings/index.json"
  archives+=("$OUT"/buildings/*.pmtiles)
}

case "$TARGET" in
  all) build_cells; build_zones; build_buildings ;;
  cells) build_cells ;;
  zones) build_zones ;;
  buildings) build_buildings ;;
esac

# tippecanoe records its command line and paths in the metadata; nothing published should carry them.
if (( ${#archives[@]} )); then
  python3 -I pipeline/tile_metadata.py "${archives[@]}"
fi

total=$(du -sk site | cut -f1)
if (( total * 1024 >= MAX_SITE_BYTES )); then
  echo "error: site/ is ${total} KB (limit $MAX_SITE_BYTES bytes)" >&2
  exit 1
fi
ls -lh "$OUT/cells.pmtiles" "$OUT/zones.pmtiles" 2>/dev/null >&2 || true
du -sh "$OUT/buildings" site >&2
