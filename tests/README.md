# Tests (developer-only)

These are browser tests for the static site. They are not part of the site: no page links to `tests/`, there are no HTML files in it, `robots.txt` disallows it, and it is not in the sitemap. The site itself has no build step. Note that GitHub Pages publishes every file in the repo, so these files can still be fetched as plain text at `/tests/…`. They contain no secrets.

## Requirements

- python3 (to serve the site and build the hostile-data copy)
- Node 18 or newer (uses built-in `fetch` and `WebSocket`)
- `axe-core` for `a11y_test.mjs` only. It is a dev dependency in `tests/package.json` (`npm install` inside `tests/`). `run_all.sh` installs it if `tests/node_modules/axe-core` is missing. It is not loaded by any site page.
- google-chrome (run headless through the DevTools protocol)

## Run everything

```
bash tests/run_all.sh [tag]
```

The runner picks two free local ports. It serves the repo on one, and on the other it serves a temporary copy with hostile data injected (`tests/tools/inject_*.py`, under `/tmp`, removed afterwards). It then runs each suite and writes `tests/out/<tag>_status.txt`, one log per suite, and screenshots under `tests/out/shots/`. `tests/out/` is git-ignored. A full run takes about 45 minutes.

Chrome DevTools ports are also chosen at run time (`free_port()` in `lib.mjs`, used by `start()` and the phase1 suites) so two suites or two `run_all.sh` processes cannot collide on a hardcoded port.

## Suites

| File | What it checks |
|---|---|
| `where_test.mjs` | "Where were ships?" (`map.html`): no Sailwx, cruise tracks off until `?tracks=on` or `?layer=tracks`, `?tracks=off`, year filter, presets, hostile track data, 1280/375 px screenshots |
| `review_test.mjs` / `review_xss.mjs` | 2026-11-27 review fixes: statuses, merged records, equipment, sticky menu, counts, display names, institutions, governance, noopener; plus XSS on the new fields |
| `phase2_test.mjs` / `phase2_xss.mjs` | Uncrewed pages, the deployments map layer, the vehicle form, and their XSS cases |
| `phase1/inst_test.mjs`, `phase1/xss_test.mjs`, `phase1/resources_smoke.mjs` | Platform registry, institution pages, nav, Resources links. The platforms list is grouped by institution by default; `?group=none` (or `group=0`) turns grouping off, and `?group=1` or `?group=institution` keeps it on |
| `noaa_test.mjs` (+ `tools/inject_noaa.py`) | 2026-11-28 NOAA fleet cleanup: Under Construction status, Pisces merge and legacy shipIDs, Ronald H. Brown tracks/profile/photos, OMAO hull numbers and links, Shimada/Hassler names and search, NOAA institutions, counts; plus XSS on hull, name_variants and status notes |
| `au_nz_test.mjs` (+ `tools/inject_au_nz.py`) | 2026-11-28 Australia / New Zealand fleet (P1): Nuyina (MV-1182), Investigator with CSIRO Marine National Facility and the old CSIRO operator alias, AIMS vessels and Townsville, Earth Sciences New Zealand with the NIWA alias, retired ships and their cited notes, Franklin "Tiger" fix, the four new Resources links, a source URL on every new profile value, no imported tracks or NIWA DataHub data, the six Offshore Unlimited boats unchanged; plus XSS on the new vessel, status, extra, institution, source and resource fields |
| `japan_test.mjs` (+ `tools/inject_japan.py`) | 2026-11-28 Japan fleet (P1): Chikyu and Kaimei identifiers, Shoyo Maru IMO dropped, Kaiyo Maru 2023, Heiyo, Koyo (JCG), Mirai II (Under Construction), Kotaka Maru and Toyoshio Maru, 15 retirements (JAMSTEC, JMA, universities) and Seifu Maru's JMA identity, Shirase under the JMSDF with NIPR as science user, 22 new institutions with ROR IDs, the four new Resources links, a source URL on every new or changed profile value, no tracks imported, hostile values in every new field (XSS clone) |
| `moorings_test.mjs` (+ `tools/inject_moorings.py`) | 2026-11-28 moorings (P1): the `mooring` class everywhere classes render, the SOTS collection with SOFS and SAZ47 children (`part_of` / Components), four Retired IMOS Deep Water Arrays with dated, sourced status, the Bureau of Meteorology institution, operator links and institution counts, licences and the IMOS acknowledgement, no imported data and no NRS or New Zealand records, no condition form for moorings, the Investigator page, sitemap; plus XSS on every new field |
| `vessels_sort_test.mjs` | 2026-11-29 Vessel directory (`vessels.html`): clickable column headings, default Name ascending, toggle direction, aria-sort, keyboard Enter/Space, coexistence with filters, URL `sort`/`dir` (default omitted), hostile params ignored, 1280/375 px screenshots |
| `a11y_test.mjs` | Security and accessibility regression: CDN Subresource Integrity, referrer policy and CSP meta tags, skip link, map region, fleet chart buttons, table headers, axe-core WCAG 2.2 AA on the main pages, 320 px reflow |
| `ais_test.mjs` | AIS display tracks, 2015-2025 (`data/ais/`): index paths, All years overview on first load, one-year fetch when a year is chosen, year picker, vessel page section, a vessel with no AIS, file:// hides the controls, axe on the map (AIS on) and on a vessel page |
| `ais_tracks_test.mjs` | AIS position tracks, 2021 to 2025 (`data/ais_tracks/`): manifest and filename checks for 26 vessels including S.A. Agulhas (MV-0013), loader rejection of bad paths, fetch retry, polar clipping, vessel-page map beside any cruise tracks, fleet map worldwide layer on with All years, Sikuliaq MMSI, file:// leaves the section hidden |
| `globe_anim_test.mjs` | Daily AIS globe on the home page and `globe-anim.html` (full-page view, not in the nav): `tools/build_globe_anim.py --self-test`, daily frame file, labelled playback, 30 day trails, ship icon heading, name labels, month box clear of the Great Lakes and the Gulf, home page lazy-loads MapLibre and the daily file, home default speed 1 day per second (full page stays 4), reduced motion stays paused, axe-core WCAG 2.2 AA |
| `video_page_test.mjs` | Unlisted movement video (`video/index.html`, noindex, not in the nav, footer, or sitemap, same exemption as `globe-anim.html`): file size and sha256, poster, caption, HTML5 player, axe-core WCAG 2.2 AA, 320 px reflow |
| `nav_test.mjs` | Top nav: Home, Ships dropdown, Map/Tracks, For scientists dropdown, For operators dropdown (Operator profiles, Uncrewed Vehicle Condition Form), About dropdown; unique dropdown ids; structure and active/aria-current on every shared-nav page; Enter/Space open and Escape closes (desktop and mobile), 1280/375 px screenshots |
| `ship_time_test.mjs` | How to get ship time (`ship-time.html`): VesselConnect card immediately above UNOLS, matching card markup, source link `target="_blank"` `rel="noopener"`, old related-resource one-liner gone, 14 cards, no em or en dash. No browser |
| `vcf_picker_test.mjs` | Uncrewed Vehicle Condition Form type-ahead and Add a vehicle: labelled combobox, Sentry match, Alvin/SOFS omitted, Enter and click prefill via fillFromId, confirm on switch after edit, suggestion mailto encoding, javascript: URL dropped, https + noopener, JSON download |
| `fleet_filter_test.mjs` (+ `tools/inject_fleet.py`) | 2026-11-29 Fleet dashboards: default Organization is All organizations (explicit `?org=` still wins); clickable Ships column headings (default Vessel name ascending, toggle, aria-sort, keyboard); clicking or pressing Enter/Space on a year bar filters the ship list; Escape or Clear date filter resets it; From year / To year / Clear date filter; matching cruise counts; Cruises per year follows the organization (combined counts on All); organization or funder ANDed with the year range; URL `from=` / `to=` params; zero-cruise ships hidden; All organizations (`?org=all`) with an Organization column, paging, and list filter; Fleet membership (`?fleet=unols`, from `data/fleet_memberships.json`; choosing a fleet or opening `?fleet=` with no organization switches to All organizations, an explicit organization is kept, the fleet list is A to Z by ship name with the Organization column still shown; summary cards and the year chart follow the selection); plus XSS on hostile owner, operator, agency, vessel names, and fleet labels |
| `equipment_filter_test.mjs` | Equipment search: one fieldset and legend per category group, labelled checkboxes with counts, AND across categories, free text (EM124 still finds Atlantis; OS-150 finds Blue Heron in the R2R index; WETStar still finds the compiled Celtic Voyager record), vessel menu (same ships as the result list plus the R2R index, AND with free text, `?vessel=MV-0988`), More filters collapse (open on a wide screen with no vessel, closed when a vessel is chosen or the screen is narrow, Hugh R. Sharp results above the fold at 1280x800), R2R device-type AND, legacy badge, clear filters, vessel links, hostile make, model, and vessel name stay text, and the vessel page category list with external source links. Mapped categories show the R2R device type name; CTD rosette and winch rows do not |
| `r2r_device_type_test.mjs` | Optional `r2r_device_type` on `data/equipment_categories.json`: every value is an official R2R device type name, exact and close matches are stored (including XBT as Expendable Probe and Wave Radar as Wave Radar), partial and none matches plus CTD rosette and the winch classes omit the field, and the generated `.js` matches the JSON. No browser |
| `manuals_test.mjs` | Manuals and calibration (`data/manuals.json`): schema, category keys match `equipment_categories.json`, every URL is https, and the generated `.js` matches the JSON. No browser |
| `data_standards_test.mjs` | Data standards and tools (`data/data_standards.json`): schema, one-line descriptions, every URL is https, the generated `.js` matches the JSON, and the page is linked from the About menu, footer, Resources page, and sitemap. No browser |
| `vessel_specs_schema_test.mjs` | Vessel spec schema proposal (`data/schema/Vessel_Specs_2026-12.md`): conversion factors and rounding, Atlantis sample from the 2015 UNOLS sheet, null where that sheet is silent, no em or en dash, `data/vessels.json` unchanged. No browser |
| `vessel_specs_data_test.mjs` | Mined specifications (`data/vessel_specs.json`): schema shape, units, an https source and as-of date on every stored value, fleet coverage, the generated `.js` twin, conflicts kept in `data/review/specs_conflicts.json`, and no em or en dash. No browser |
| `vessel_specs_foreign_test.mjs` | Tier 1 and Tier 2 foreign spec fields: catalog enums, grouping, fictitious `DEMO-FOREIGN-SPECS` fixture kept out of live data, live `vessel_specs.json` values for the new keys stay null, Core and spec schema docs, no em or en dash. No browser |
| `timeline_fleet_test.mjs` | Ownership and operator timelines for the current UNOLS fleet (`data/fleet_memberships.json`) and the 15 current NOAA ships (`tests/noaa_test.mjs`): every ship that lacked a timeline now has one, every new event has a year and an https source, the generated `vessel_extra.js` matches the JSON, Navy AGOR ships stay Navy or ONR owned, Healy keeps a UNOLS schedule link and is not a fleet member, Point Sur is off the fleet tag, Knorr is Retired, and the new text plus `data/review/timeline_conflicts.json` have no em or en dash. No browser |
| `vans_test.mjs` | Portable laboratory vans (`vans.html`): both UNOLS pools, every van link, length power and weight only where stated, scheduling links, no availability, sitemap and Explore entry, and parity with `data/vans.json` / `data/vans.js` |
| `cf_beacon_test.mjs` | Cloudflare Web Analytics: exactly one beacon tag, with the site token, just before `</body>` on every public HTML page, and the page CSP allows it. No browser |
| `tools/build_vessel_pages.py` | Static vessel pages (`vessels/MV-*.html`) and alias stubs. `--self-test` checks escaping, Armstrong, Sikuliaq, and Oregon II pages, and stage 3 JSON-LD (Atlantis, a sparse page, non-ship additionalType, stubs without JSON-LD, conflict-omitted science berths, and `</script>` escaping). `--check` fails when committed HTML, `data/vessel_pages_meta.json`, or the sitemap vessel URLs would change. No browser |
| `r2r_batch_test.mjs` | 2026-11-30 R2R batch 1: `tools/r2r_import.py --self-test` (IMO check digit, MMSI, no overwrite, ambiguous joins), Healy and Rachel Carson fills, blanked IMOs, Mtafiti aliases still resolve, axe-core WCAG 2.2 AA on those two vessel pages |
| `id_crosswalk_test.mjs` | Identifier crosswalk: `tools/id_crosswalk.py --self-test` (no name-only match, no overwrite, disagreeing candidates left unfilled), Wikipedia URLs and Wikidata Q-ids split out of `wiki`, ICES / WOD / Q-id shape checks, `data/id_sources.json` and `data/review/id_crosswalk_conflicts.json`, and the Agulhas, Aegaeo and Hugh R. Sharp vessel pages |
| `r2r_equipment_test.mjs` | R2R underway equipment import: `tools/import_r2r_equipment.py --self-test`, per-vessel JSON (no serials, recency flags), Atlantis and Cape Hatteras vessel pages, operator-portal inventory, hostile text stays text |
| `archive_links_test.mjs` | Underway archive links (`data/equipment/archive_links.json`): device type to R2R, NCEI, or SAMOS only where a cited page states it, Academic Research Fleet scope matches the UNOLS membership, Atlantis, Hugh R. Sharp, Falkor (too), and Cape Hatteras vessel pages, hostile archive text stays text |
| `r2r_cruises_test.mjs` | R2R cruise lists (`data/r2r/cruises/`): `tools/import_r2r_cruises.py --self-test` (no name-only match, ambiguous identifiers left unmatched, call sign disagreement does not veto a unique IMO), cruise id on every row with as-of and source URL, review file for stored ids that are not in the catalog. No browser |
| `r2r_cruise_join_test.mjs` | R2R cruise join onto `data/cruises.json`: `tools/join_r2r_cruises.py --self-test` (unique date overlap links, two partners stay unlinked, a shared arrival and departure day does not link, cruise id text without overlapping dates does not link), review file for ambiguous rows, R2R link on the legacy cruise table (`target="_blank"` `rel="noopener"`), and the seven unmatched ships stay unmatched |
| `core_profile_test.mjs` (+ `tools/inject_core.py`) | Operator Core profile: one Update a vessel form, prefill, changed fields, no do-not-publish opt-out, inspection and drydock dates in the public profile, equipment submission download, no upcoming-cruise section, SCF note, CPU Guru LLC links, XSS on `core` |

Run one suite by hand against a server you started yourself, for example:

```
python3 tests/tools/ghp_server.py . 8899 &
BASE=http://127.0.0.1:8899/ node tests/where_test.mjs
```

Its hostile-data checks also need `XBASE` (a server for the injected copy). `SITE`, `SHOTS`, `OUT` and `RV_OUT` override the default paths.

## Waiting for cruise tracks and home-page data

`where_test.mjs` polls until all three tracked ships appear in the recent-cruise list (and reloads once if a load finished short). `map.html` retries a dropped track-file fetch twice. Those files are large, and a single fixed sleep after the first page load was not reliable.

`waitEv` in `lib.mjs` polls a page expression until it evaluates without error to a defined, non-null value (15s default, 250ms interval). The home-page vessel and platform count checks in `noaa_test`, `au_nz_test`, `japan_test`, `review_test` and `moorings_test` use it, as do the Fleet dashboards checks in `fleet_filter_test` (they wait for the year bars to render), so a slow first paint cannot crash the suite (the old failure was `TypeError` on `toLocaleString` when `RV` was not loaded yet). A timeout is recorded as a failed check, not an uncaught exception.

## Known noise on a sandboxed machine

Map tiles come from tiles.openfreemap.org, and the gliders layer calls the IOOS Glider DAC. Without a reliable network these produce "Failed to fetch" or WebGL errors in the map checks. The click-grid popup check in `phase2_xss.mjs` is timing-dependent. Re-run before treating these as real failures.
