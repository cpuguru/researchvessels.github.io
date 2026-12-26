# Review files

`vesselconnect_audit.csv` is the 8 December 2026 inventory of VesselConnect / vesselconnect.org strings in live data files. Rendering no longer shows those strings to users. Replacement of record URLs is a separate data change. Skip `MV-0312` (already on main via PR 144) and the GMSO Cosmo / GMSO-only ids handled elsewhere: `MV-0235`, `MV-0869`, `MV-0868`, `MV-0168`, `MV-0211`, `MV-0546`, `MV-0589`, `MV-0870`, `MV-0872`, `MV-0903`.

`vesselconnect_existing_apply.json` is the replacement of VesselConnect record URLs with operator pages already in the repo (verified HTTP 200, vessel named on the page). Records without a verified operator URL have the VesselConnect URL omitted. Rebuild years that had only an aggregator citation keep the year and are listed. After these replacements, 194 pages would print the same Website URL twice without the generator equality check.

`vesselconnect_researched_apply.json` is 15 operator pages found outside the stored overlays (NIOZ, Ifremer/FOF, WHOI, JAMSTEC), each checked live on 8 December 2026.

`schedule_unmatched.json` is the compiled-schedule review from `tools/build_schedules.py` (6 December 2026). It lists source names that did not uniquely match a directory ship, platform, or van. Those entries keep `asset.id` null. Do not guess. US MFP names that hit more than one directory record stay unmatched unless they are listed in `data/sources/schedules/mfp_us_aliases.json`. Cross-source overlap notes are in `merged`. East Coast Van Pool PDFs are listed as a TODO with no invented rows.

`schedules_intl_excluded.json` lists international MFP rows left out of the import, including a month with no day. `schedules_intl_unmatched.json` lists published ship names with no reviewed MV id. `schedules_intl_refresh.json` lists planned rows that a later snapshot dropped. Those rows stay tentative and are not cancelled. `schedules_intl_translations.md` pairs each imported non-English string with its machine English translation.

`schedules_bsh_ifremer_excluded.json` records the idle-in-port and waiting rows left out of the BSH and Ifremer import, plus the other signed-off exclusions. `schedules_bsh_ifremer_refresh.json` is where a later snapshot lists planned rows that disappeared. Those rows stay tentative and are not deleted or cancelled. `schedules_bsh_ifremer_translations.md` lists the machine title pairs. Note pairs stay on the schedule rows. `schedules_intl_cross_source.json` lists the same vessel on overlapping dates in two sources. Both rows stay. The file does not merge or delete either row.

`unols_unmatched_1991_2007.csv` is the UNOLS 1991-2007 schedule rows that were not applied to `data/cruises.json`.

`specs_conflicts.json` is where two specification sources disagree, or where a sourced length differs from `data/vessels.json` `len` by more than 0.2 m. It is produced by `tools/build_vessel_specs.py` with `data/vessel_specs.json`. Those rows are not copied into `timeline_conflicts.json`, and the directory values were not changed. `specs_coverage.json` is the fill count for the same run.

`specs_quality_audit.json` is the sourced-spec text quality pass (`tools/specs_quality.py`). It lists overlay rows that were dropped or rewritten because the stored cell was truncated, belonged to another ship, stored endurance days as a crew or scientist count, mixed brochure years, or printed a mistyped or superseded call sign. `data/vessel_specs.json` was not changed.

`radio_identity_applied.json` is the 6 December 2026 radio-identity review from FCC ULS license pages, the FCC ULS ship file `l_ship.zip`, and ITU MARS, plus F.G. Walton Smith (`MV-0309`) on 8 December 2026 from the same ULS ship file, plus Hugh R. Sharp (`MV-0423`) on 19 December 2026 from FCC ULS ship files (weekly file 13 December 2026 plus daily updates through 19 December 2026) and ITU MARS. Current call signs and MMSIs were written onto `data/vessels.json`. Real superseded signs were kept on `cs_former` / `mmsi_former`. Operator-page overlay values WDH2987 and WDI6566 were dropped so they cannot be shown. Walton Smith `cs` is `WDL9255` (`WCZ6292` in `cs_former`): active license issued 2021-01-13, expires 2031-01-13; expired license ended 2020-03-21; same MMSI 367020910, official ship number 1091050, and licensee University of Miami on both licenses. The 2021-2025 worldwide AIS set and the NCEI platform list also give WDL9255. Hugh R. Sharp `cs` is `WDL9840` (`WDC6908` in `cs_former`): active license key 4390161 granted 2021-02-17, expires 2031-02-17; expired license key 2742371 ended 2015-08-19; same MMSI 367063060 and licensee University of Delaware on both licenses. ITU MARS also lists WDL9840. WDC9608 was a transposed-digit error and is not stored.

`jasadcp_r2r_near.json` is the JASADCP and R2R proximity review from `tools/import_jasadcp_tracks.py`. Each pair is the same ship with dates within 7 days and no explicit tie. Those pairs are not linked on the site. Explicit ties live in `data/jasadcp_tracks/ties.json`.

`jasadcp_missing_cru.json` is the JASADCP cruises left without a track because the navigation file was HTTP 404 or empty. Those 187 SAC ids are not drawn. The same rows are stored on `data/jasadcp_tracks/dropped.json` under `missing_cru`.

`r2r_cruise_unmatched.json` is the stage 1 R2R cruise-list review from `tools/import_r2r_cruises.py` (2026-12-04). It lists stored R2R vessel ids that are not in the current R2R vessel catalog, and identifier notes for ships that did get a cruise file under `data/r2r/cruises/`. It is not a join to `data/cruises.json`. `r2r_cruise_join.json` is the stage 2 review from `tools/join_r2r_cruises.py`. It lists legacy cruises and R2R cruises that overlapped more than one partner, cruise-id text that did not select a row, and the stage 1 ships that stayed unmatched. Those were not linked. `id_crosswalk_conflicts.json` is the identifier crosswalk and is separate. The link snapshot review is `data/r2r/review/unmatched_vessels.json` from `tools/import_r2r_links.py`. It lists unmatched and ambiguous R2R vessels and ships matched outside the R2R vessel catalog. It does not add MV ids. On 2026-12-08 Doug assigned the Cape Hatteras R2R cruise list to MV-0177, the record that matches the current R2R identifiers (IMO 8023541, MMSI 366929330, call sign WRZ8934, ICES 32KZ). Those cruise-list entries were moved from MV-0178 to MV-0177. MV-0178 keeps its vessel record and no longer stores r2r_id Cape Hatteras. The link file is `data/r2r/links/MV-0177.json`.

`legacy_pi_review.json` is the 8 December 2026 shipsdb.mdb PI backfill review from `tools/fill_legacy_pi.py`. Empty `chief_scientist` cells were filled from `ship_sched` PI only when one PI matched the cruise. Existing UNOLS values were not overwritten. Conflicts (34) list the stored name beside the legacy PI. Year-long and other multi-PI rows stayed empty. After this fill, R2R cruise-id text matching reports one extra unmatched token (`WHG` on MV-0789) because that string now appears in a PI cell; no R2R links were added or removed.

`legacy_import_review.json` is the shipsdb.mdb schedule import review from `tools/import_legacy_sched.py`. Five Tully rows were appended to John P. Tully MV-0476. 29 other missing `ship_sched` rows were held (Smith, Kaiyo Maru, Herwig, Sea Surveyor, undated Barnes and Oceanus). Rebased onto main after R2R Phase 1 links (#162, e490aefd). Existing cruise rows and PI fills were kept. Cell-level conflicts: 0.

`legacy_european_candidates.json` is the shipsdb.mdb European review from `tools/fill_legacy_european.py`. Rebased onto main after the schedule import (#158, 78b82da9). 166 empty ICES cells were filled from `NODC_Code` on uniquely matched ships. Existing identifiers were not overwritten (202 conflicts logged, including El Austral 08AH vs European 08EA). Livonia `NODC_Code` ESLW, Lee `NODC_Code` 314J, and Professor Khromov `NODC_Code` 90CI were held. Four unmatched rows (Lavrentyev, Vantuna, Sea Surveyor, John H. Martin) stay in this file. contact_email, Contact, Phone, Fax, and Email are not in the committed European dump. Free-text phone numbers were replaced with `[phone removed]`.

`legacy_translation_pairs.json` is the scan of non-English free-text in European and `data/cruises.json`. Vessel names, people names, and institution names were not translated. Originals stay as recorded.

The other CSV and JSON files (`r2r_conflicts.csv`, `r2r_fill_rates.json`, `r2r_join.json`, `batch1_review.csv`) are from earlier reviews and are unchanged.

`linkcheck_2026-12-10.tsv` is the legacy (section L) input for `tools/null_ship_info_dead_urls.py` and `tools/apply_ship_info_archive.py`. `wayback_dead_domains_2026-12-10.json` is the 2026-12-11 Wayback availability result for moc.noaa.gov, marine.gov.uk, jamstec.go.jp, w3.jamstec.go.jp, and msc.navy.mil, plus the 13 vocab.nerc.ac.uk concept URLs that had no snapshot. `wayback_ship_info_2026-12-11.json` is the full availability, CDX, and replay cache for the legacy ship_info URLs. The applied swap is recorded in `docs/proposals/ship_info_dead_urls_2026-12-10.md`. `ngdc_r2r_links_2026-12-10.md` lists the R2R cruise links from the same check, including the 28 ngdc.noaa.gov rows. On 2026-12-15 those 28 links were edited: 7TOW05WT and 7TOW06WT now point at NCEI IMLGS tables, and the other 26 were removed. The note at the end of that file records the check. `r2r_project_urls_2026-12-26.md` records the 2026-12-26 `project_url` edits in `data/r2r.js`: four live https replacements, five Wayback captures, and the MOVE URL cleared with the cruise names kept.

## Underway sensors Stage A, 5 December 2026

`underway_sensors_candidates.json` is the owner-review inventory of hull ADCP, meteorological, flow-through seawater, echosounder, gravimeter, magnetometer, GNSS/heading, and data-acquisition systems for the current UNOLS Academic Research Fleet and the 15 NOAA OMAO ships already in site data. `underway_sensors_report.md` is the coverage table, conflict list, and Stage B display proposal. Those review files stay as provenance and are not loaded by the site.

Stage B (owner decisions 5 December 2026) promotes accepted rows to `data/underway_sensors.json`, which the vessel pages load. UH UHDAS, operator, and MAC models are current. R2R and MFP extra or predecessor models are historical. Unknown categories are omitted. Magnetometers stay off the page unless a source says permanently installed. Rebuild with `python3 tools/build_underway_sensors.py`.

## Identifier crosswalk, 4 December 2026

`id_crosswalk_applied.json` is the reviewed high and medium confidence rows that were written into `data/vessels.json`. `id_crosswalk_conflicts.json` is what remains: low confidence rows, rows marked needs human check, and the IMO rows, which were not changed. `id_crosswalk_duplicates.json` lists Arne Tiselius (MV-0099 and MV-0100) and Muikku (MV-0657 and MV-0658). Those records were not merged.

## ICES SHIPC, 8 December 2026

`ices_shipc_applied.json` is the exact-match identifier fills and the class 31 ships added from the 2026-12-08 ICES SHIPC dump (`tools/apply_ices_shipc.py`). `ices_shipc_held.md` is what was not applied: ambiguous matches, class 31 without IMO, class 34 and 3D, keyword hints, deprecated entries, named collisions, and platform-name hits. Historic class 31 hulls with a valid IMO were added on purpose so scientists can match published data to the ship that collected it. The 2026-12-04 `id_sources.json` snapshot was not rewritten.

## Provenance

These rows come from UNOLS ship-schedule PDFs for 1991 through 2007. The year index pages on unols.org are behind an Access Denied wall (confirmed 1 December 2026). The PDFs were recovered from Wayback Machine captures of those year pages, using the `id_` capture URL, and from the public PDF URL when unols.org still returned the file. Nothing here was taken from a logged-in session.

Every row keeps the recovery columns:

- `source_capture_url`: the capture or file URL the PDF was read from
- `source_timestamp`: the Wayback capture timestamp when one was recorded (for example `20260315053905`)
- `source_file`: the path on unols.org, such as `/sites/default/files/atlantis_2_91.pdf`
- `fetch_source`: `cached` when a local copy of that public PDF was used, or the Wayback fetch note recorded by the recovery

The parser and the coverage notes live with the CSV in `data/sources/unols_wayback/README.md`. `tools/merge_unols_wayback.py` is the program that produced this file.

## How to review

1. Read `reason` and `reason_detail`.
2. Compare `ship` and `start_date` with the cruises for that vessel in `data/cruises.json`. Ship name variants that are safe to use are already in the alias table. Do not assume a near name is the same hull (Atlantis and Atlantis II are different ships; Seward Johnson and Seward Johnson II are different ships).
3. Treat ports, chief scientist, institution, and funding agency as untrusted parse output. A value such as `SAN DIEGO 32 NSF/F` is column bleed from a fixed-width PDF, not a port.
4. Do not bulk-import this file. A row belongs in the live data only after the ship and the dates are confirmed against the legacy cruise, and only into empty cells.

## Counts from the merge

Recovered rows: 11605. Matched to one legacy cruise: 9776. Chief scientists added: 1806. Funding agencies added: 1418. Institutions added: 0 (the cruise schema has no institution field). Rows in this file: 1837.

- `no_ship_match`: 55 rows. The ship name did not resolve through the alias table to one cruise-bearing vessel.
- `ambiguous_ship`: 0 rows. More than one cruise-bearing vessel shared the name.
- `bad_date`: 0 rows. The start date was missing or not a real calendar date.
- `no_cruise_on_start_date`: 1183 rows. The ship matched, and no legacy cruise starts on that date.
- `multiple_candidates`: 591 rows. Several legacy cruises share the ship and start date, and the end date did not select exactly one.
- `conflicting_values`: 8 rows. Those rows did match one cruise, but the recovered chief scientist or funding agency disagreed, so the conflicting field was not written. They are listed here so the disagreement is not dropped.

## Known gaps in the recovery

- 2007 has nine ships that linked to STRS with no captures: Atlantic Explorer, Blue Heron, Cape Hatteras, Endeavor, Hugh R. Sharp, Marcus G. Langseth, Pelican, Savannah, and Walton Smith. That is why 2007 has fewer rows.
- `pelican_93.pdf` was linked from the August 2019 capture of the 1993 page, was plain text with no link on the 15 March 2026 capture, returned 404 on the live site, and has no Wayback CDX record.
- 2008 and later schedules (STRS, then Marine Facilities Planning) were not part of this recovery.

`r2r_phase2_review.md` is the 2026-12-24 review note for R2R cruise content Phase 2 (issue 136). It records the chief scientist fill for every named cruise on the 50 matched vessels (4,037 stored before, 9,307 after), the Na'Ina cruise HOT-048 that was counted but not listed, three bounding boxes with mirrored longitudes (HRS1713, LMG9902, LMG9903), and the 76 listed cruises with no DOI. It also notes that departure and arrival ports are shown in the PR 237 cruise summaries and that Phases 3 to 5 stay deferred. Nothing in it was corrected in the data.
