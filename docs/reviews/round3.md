# Review round 3 (final gate)

## Summary

Round 3 is the gate before deploy. It took only verified defects: wrong or too-broad statements, license credits a reader could not see or reach, a strip that hid buildings, a local path in the published archives, and a missing favicon and link preview. Five groups fixed them, and one verification pass checked every fix in a browser at 1440x900 and 390x844 and against the data. The pass found nothing that blocks deploy and changed no site code.

Accuracy: the 1933 account no longer reads as people dying inside collapsed schools, and no longer says California had no earthquake requirements before 1933 (Santa Barbara wrote its own after 1925). By place says why Avalon has no row.

Credits: the map credits are open at load and fold after 6 seconds or on the first drag; LA County is credited at the opening zoom; on desktop the credits button stays above an open drawer.

Product: the By address strip fades an edge that has more buildings past it. The page has a favicon and a link preview.

Deploy: the 21 published archives no longer carry a local home path. The Pages workflow writes an absolute og:image URL. README has a Deploy section.

## Accepted

- **content-method.** `site/method.html` 1933 paragraph: deaths "almost all of them by the collapse of unreinforced masonry buildings; about two-thirds were struck by falling debris as they ran outside"; "About 120 schools were damaged, 70 of them destroyed; the earthquake came at 5:54 pm, after school hours"; and "Before then California had no statewide earthquake requirement for buildings; a few cities, beginning with Santa Barbara after its 1925 earthquake, had written their own." Two more 1933 source links (CGS Long Beach page, Stanford "Evolution of codes"). `site/content/milestones.json` 1933 text: "most as masonry buildings collapsed". By place: a sentence that Avalon has no row because Santa Catalina Island's outlines are left out, and that the table lists the other 87 cities and Unincorporated. Favicon link on Method. `docs/milestones-sources.md` rows 13 and 17 updated.
- **map-attribution.** `site/js/map.js`: credits stay open at load and fold once, 6000 ms after load (`foldAttributionLater`); a click on the control cancels the timer; MapLibre's own fold on the first drag is kept. One `BUILDINGS_CREDIT` string on both the cells and buildings sources, so LA County is credited at the opening zoom. `site/js/drawer.js` publishes `--drawer-covers` on the stage and `site/css/app.css` lifts the bottom-right control corner by it. `docs/site-modules.md` records the contract.
- **block-strip.** `site/js/blockview.js` marks the By address row with `data-more` (start, end, both, or absent) on scroll and resize; `site/css/block.css` fades a marked edge over 20px. A selected or focused bar is scrolled 23px clear of the edge (fade plus outline). `docs/design.md` updated for the strip and the attribution.
- **pipeline-tiles.** New `pipeline/tile_metadata.py`, run by `pipeline/tiles.sh` over every archive: drops `generator_options` and `description`, sets `name` to the path under site/data, then fails if a home or repo path remains or `pmtiles verify` fails. Applied in place to `cells.pmtiles`, `zones.pmtiles` and the 19 `buildings/*.pmtiles`. Tile data untouched. `docs/architecture.md` updated.
- **deploy-shell.** `site/favicon.svg` (four rising bars in the era ramp), `site/og.jpg` (1200x630, the real first view), icon, Open Graph and twitter:card tags in `site/index.html`. `.github/workflows/pages.yml`: `id: pages` on configure-pages and an "Absolute og:image" step that rewrites `og.jpg` to the public URL and fails the job if the result is not https. `README.md`: a Deploy section, and the pmtiles `edit` requirement.

## Rejected (with reasons)

- Restyling or enlarging the attribution button: still rejected (round 2, finding 72). The button is the third-party MapLibre control. This round fixed when the credits show and where the button sits, not how it looks.
- The suggested school wording "Seventy schools were destroyed and 120 more were damaged": not used. It adds up to 190 schools; the CGS page says 120 schools were damaged, of which 70 were destroyed. The shipped sentence follows the source.
- Re-tiling to remove the local path: not done. The tiles match the current build inputs, so the fix is a metadata rewrite in place.
- Cropping `docs/screens/desktop-overview.png` for the link preview: not needed; the page lays out well at 1200x630, so the preview is a direct capture.
- A design hook's flag that the page uses one font family: that is the design (Archivo at several widths), settled in round 1.
- Nothing from rounds 1 or 2 was re-raised.

## Owner decisions

- **Publish the data again.** `site/data/` is published from the orphan `site-data` branch, not from main. The cleaned archives are only on this machine until `tools/publish_data.sh` is run. It replaces the branch with a force-push, so it was not run here.
- **Pages source.** Set the repository's Pages Source to "GitHub Actions" once. The workflow fails until the `site-data` branch exists on the remote, and by design it fails if the Pages URL is not https.
- **Nothing is committed.** All round 3 changes are in the working tree.
- **CGS written permission.** CGS's license asks for written permission beyond the required citation. Carried from rounds 1 and 2.

## Verification

Served with `tools/serve.py` on port 5299; gstack headless browser; desktop 1440x900 and phone 390x844. No site code was changed in this pass.

### Fixed here

- Nothing needed fixing. `docs/screens/*.png` were retaken (below).

### Verified

- **Method numbers.** All 33 `data-meta` values written into `site/method.html` equal `site/data/meta.json` (0 mismatches), and the page fills all 33 at run time. Static numbers match their sources: `join.json` matchedBy 3,078,845 / 1,147 / 677, outsideBbox 2,567, parcels 1,866,429, noJurisdiction 32,731 (the unmatched count); `retrofits.meta.json` permits 12,184 in groups 11,000 / 1,080 / 104 and program counts 12,379 / 10,543 / 992 / 140; `sources.json` quads 79 = 39 + 33 + 7.
- **Avalon sentence.** `meta.byCity` has 88 rows: 87 cities and Unincorporated, none of them Avalon. A pass over `buildings.ndjson` (3,113,400 rows) finds 0 Avalon rows.
- **1933 copy against sources.** The CGS Long Beach page (HTTP 200) gives 120 schools damaged of which 70 were destroyed, two-thirds of deaths from falling debris as people ran out, and 5:54 pm. The Stanford page (HTTP 200) gives Santa Barbara 1925 and Palo Alto 1926. The page and the rail text match.
- **Credits at load.** Desktop: open at about 2.5 s with OpenFreeMap, OpenMapTiles, OpenStreetMap, the CGS citations, the USGS and CGS fault database, and "Buildings: LA County Building Outlines (2020), LA County Assessor"; folded to the button by about 8 s; folds on the first drag. Phone: open at load (370x179 over a 439 px map), folded by about 7.5 s.
- **Credits with a drawer open (desktop).** Kling St block: `--drawer-covers` 301px, button bottom at y493, drawer top at y503, the point under the button is the control, and a click opens the credits above the drawer. Escape returns it to the corner (0px). Building card (34555 Pacific Coast Hwy): 93px, button bottom y701, drawer top y711. At 1100x650 the button is still above the drawer and the page does not scroll sideways. Phone: 0px, nothing moves.
- **By address strip.** Phone, Kling St (14 slots of 28 px, 398 px of content in 290 px): "end" on open with the right edge fading, "both" in the middle, "start" at the end with 10875 in view and no fade on the right. Selecting the last bar, the first bar and a bar under the fade leaves each one 3 px from an edge at its limit or 23 px from a fading edge. Desktop, Santa Fe Ave 3500 odd (137 slots): "end", "both", "start". Kling St on desktop fits and has no mask.
- **Northridge set piece** plays with contours and labels; no errors.
- **Method page.** New 1933 paragraph, the Avalon sentence, three 1933 links, favicon link; no sideways scroll at either size.
- **Favicon and preview.** `/favicon.svg` and `/og.jpg` return 200; the browser made no `/favicon.ico` request; `og.jpg` matches the current first view.
- **Console and network.** No console errors on the map or Method at either size (only WebGL "GPU stall" performance warnings from the headless browser). No 4xx or 5xx in the server log.
- **Archives.** For all 21: `pmtiles show --metadata` has no home path, repo path or `generator_options`; a raw-byte search for the home directory name finds nothing; `pmtiles verify` passes. `bash -n pipeline/tiles.sh` passes. No file under site, docs, tools, pipeline or .github contains the home path.
- **Workflow.** The YAML parses; steps run in the order checkout, checkout site-data, Check site size, configure-pages (`id: pages`), Absolute og:image, upload-pages-artifact, deploy-pages. The same sed and grep on a scratch copy of `index.html` with an https base URL give an absolute `og:image` and pass.
- **Screens.** `docs/screens/desktop-overview.png`, `desktop-block.png`, `desktop-northridge.png` (1440x900) and `phone-overview.png`, `phone-block.png` (390x844 at 2x) were retaken after the credits fold. The desktop ones changed (1933 rail text; the credits button above the drawer); `phone-block.png` changed (edge fade); `phone-overview.png` came out identical.

### Measured

- Largest archive: `buildings/175-409.pmtiles`, 83,638,445 bytes (limit 100 MB per file). `site/` is 616 MB (limit 1 GB).
- `site/favicon.svg` 348 bytes; `site/og.jpg` 258 KB, 1200x630.

### Still open

- On long desktop blocks the slots are 6 px wide, so the 20px edge fade covers about three bars and the outermost reads lighter. It follows the spec; on the phone the fade is narrower than one bar.
- Reduced motion was not emulated. The stylesheet's reduced-motion rule does include the lifted control.
- The "Absolute og:image" step has only run locally, with the sed output written to a copy; the workflow uses GNU `sed -i` on the runner.
- The building-card check used one card; other card heights were not sampled.
- Carried from round 2 and unchanged: the By era tooltip is pointer-only; a card opened from search can grow by one line; palette contrast not re-run at the round 2 zone opacities; contour lines pass under buildings at z14 and closer; "1245 w 7th" lists Pomona before Los Angeles; frame rates are from a headless browser only.
