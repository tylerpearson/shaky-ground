#!/usr/bin/env bash
# Deploy to Cloudflare (wrangler.jsonc): https://shakyground.typearson.dev
# The PMTiles archives go to the R2 bucket first (tools/upload_tiles.sh, changed ones only),
# then the Worker and the rest of site/ as static assets.
#
# Usage: tools/deploy.sh [--dry-run]
# Needs `npx wrangler login` once. Refuses to deploy when site/data/ is missing a required
# file or an archive its index names, when any static asset is over Cloudflare's 25 MiB
# limit, or when there are more than 20,000 of them.
set -euo pipefail

ROOT=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
cd "$ROOT"
DATA=site/data
REQUIRED=(meta.json quakes.json cells.pmtiles zones.pmtiles buildings/index.json search/index.json)
MAX_FILE_BYTES=26214400   # 25 MiB
MAX_FILES=20000

die() { echo "deploy: $*" >&2; exit 1; }

for f in "${REQUIRED[@]}"; do
  [ -s "$DATA/$f" ] || die "missing $DATA/$f; run the pipeline first"
done

python3 -I - "$DATA" <<'PY' || die "site/data is incomplete"
import json, sys
from pathlib import Path
data = Path(sys.argv[1])
want = [f"buildings/{a}.pmtiles" for a in json.loads((data / "buildings/index.json").read_text())["archives"]]
want += [f"search/{s}.json" for s in json.loads((data / "search/index.json").read_text())["shards"]]
missing = [w for w in want if not (data / w).is_file()]
for w in missing[:20]:
    print(f"missing {data}/{w}", file=sys.stderr)
sys.exit(1 if missing else 0)
PY

# Static assets: everything but the archives (site/.assetsignore), which R2 holds.
big=$(find site -type f ! -name '*.pmtiles' -size +"$MAX_FILE_BYTES"c)
[ -z "$big" ] || die "files over 25 MiB (Cloudflare asset limit):"$'\n'"$big"
files=$(find site -type f ! -name '*.pmtiles' | wc -l | tr -d ' ')
[ "$files" -le "$MAX_FILES" ] || die "$files files; Cloudflare allows $MAX_FILES"

echo "deploy: $files files, $(du -sh site | cut -f1)" >&2
if [ "${1:-}" = "--dry-run" ]; then
  npx -y wrangler@4 deploy --dry-run
else
  tools/upload_tiles.sh
  npx -y wrangler@4 deploy
fi
