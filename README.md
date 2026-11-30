# Shaky Ground

Every building in LA County in 3D, colored by construction era, over the state's earthquake
hazard zones, with 45 years of quakes replayable.

## Build the data

```bash
python3 -I pipeline/fetch_buildings.py   # county building outlines -> data/raw/buildings.sqlite (resumable)
python3 -I pipeline/fetch_zones.py       # CGS zones, quads, USGS faults -> data/raw/zones/
python3 -I pipeline/fetch_retrofits.py   # LADBS retrofit permits -> data/raw/retrofits.json
python3 -I pipeline/quakes.py            # -> site/data/quakes.json
python3 -I pipeline/zones.py             # -> data/build/zones/*.ndjson
python3 -I pipeline/join.py              # buildings x parcels x zones x permits -> data/build/buildings.ndjson
python3 -I pipeline/build.py             # cells, blocks, search, meta -> data/build/, site/data/
pipeline/tiles.sh                        # site/data/{buildings/*,cells,zones}.pmtiles
```

`python3 -I pipeline/spike.py` prints every source's row counts and fields, the HEIGHT unit
check and one joined Eagle Rock building.

For a quick dev run, pass a box to `join.py` (the later steps follow it):
`python3 -I pipeline/join.py --limit-bbox=-118.24,34.12,-118.19,34.16`.

Parcels and the assessor roll are read from `~/projects/la-city-map/data/raw/county.sqlite`
(`pipeline/config.py`). `tiles.sh` needs `tippecanoe` and `pmtiles` (with the `edit` subcommand) on the path and fails
when an archive reaches 90 MB or `site/` reaches 1 GB. `docs/architecture.md` describes every
output file.

## Run the site

```bash
python3 tools/serve.py
```

Then open http://localhost:5174.

## Deploy

`.github/workflows/pages.yml` publishes `site/` to GitHub Pages. Once, in the repository
settings, set Pages > Build and deployment > Source to "GitHub Actions".

`site/data/` is not in `main`. After every data build, publish it:

```bash
tools/publish_data.sh [remote]   # remote defaults to origin
```

This replaces the orphan branch `site-data` on the remote with a single commit of `site/data/`
by force-push, and fails when a file is over 100 MB or `site/` is over 1 GB.

The workflow runs on every push to `main` and checks `site-data` out into `site/data/`. After a
data-only publish, run it by hand with `gh workflow run pages.yml`. It fails until `site-data`
exists on the remote.
