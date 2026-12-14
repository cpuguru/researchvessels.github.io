# Cruise and van schedules (`rv-schedules/0.1-draft`)

Schema id: `rv-schedules/0.1-draft`. Compiled 6 December 2026 from public R2R cruise APIs, Marine Facilities Planning programme HTML (UNOLS and NOAA), the West Coast Van Pool public iCal feed, and East Coast Van Pool PDF signals.

This is a draft. Field names may still change. `ais_link`, `visibility`, and `booking` are documented placeholders and are not populated. Equipment and aircraft are valid asset types with no entries in this ingest.

`data/schedules.json` is the index (`window.RV_SCHEDULES` in `data/schedules.js`). Year shards live in `data/schedules/YYYY.json` and `data/schedules/YYYY.js` (`window.RV_SCHEDULES_Y{year}`). Staging files from each importer stay under `data/sources/schedules/`. Cheap fetch signals live in `data/sources/schedule_state.json`. Unmatched names stay in `data/review/schedule_unmatched.json`.

International MFP rows are not in those US files. They live in `data/schedules/intl/index.json` (`window.RV_SCHEDULES_INTL`) and `data/schedules/intl/YYYY.json` (`window.RV_SCHEDULES_INTL_Y{year}`). `schedule.html` loads them when Show international cruises is on, or when the ship in the URL has a country other than United States. The checkbox starts checked. A URL with no `intl` parameter uses that default. `intl=1` keeps it on, and `intl=0` (or any other value) turns it off. The choice is kept in the URL, not in localStorage. A blank country does not count as foreign. A foreign ship still turns the checkbox on.

The index stores `preview_as_of` (UTC calendar date). Ship and van `next` / `recent` lists are the first six entries on or after that date, and the first six before it. A write sets `preview_as_of` to today. `tools/build_schedules.py --check` rebuilds those lists against the committed `preview_as_of` so a later day does not count as a data change. Year shards do not depend on that date.

The compilation is CC BY 4.0. Attribution: "Data compiled by Doug White / researchvessels.org". Upstream licences still apply. R2R schedule ingest is credited and is not treated as CC0.

## Asset types

| `asset.type` | Meaning | This ingest |
| --- | --- | --- |
| `ship` | Directory vessel (`MV-####`) | R2R and MFP |
| `platform` | Directory platform; optional `parent_entry_id` / `ship_id` | none uniquely matched |
| `van` | Directory van (`gp-1`, `r-4`, ...) | West Coast Van Pool |
| `equipment` | Shared-use gear | empty |
| `aircraft` | Aircraft named in a source | skipped (not stored as entries) |

Unmatched names keep `asset.id` null and `asset.name_as_published` as printed. Matching is by IMO / MMSI / call sign / ICES / stored `r2r_id` for R2R, by unique directory name for US MFP (plus the reviewed table `data/sources/schedules/mfp_us_aliases.json` when a printed name hits more than one directory record), and by van unit ids. DataCite also reads `data/sources/schedules/datacite_aliases.json` after that MFP table. The DataCite table does not change MFP matching. Names are never guessed.

## Entry kinds

`cruise`, `transit`, `port_period`, `mobilization`, `shipyard`, `maintenance`, `standby`, `van_transport`, `van_storage`, `deployment`.

Shipyard and port period are kinds, not asset types. They appear on the Schedules page when a source row has dates.

## Statuses

`planned`, `tentative`, `confirmed`, `completed`, `cancelled`.

A future entry that disappears from a source is kept with `status` `cancelled` and a `status_basis` note. It is never silently deleted. Past rows that leave a source are dropped from that source's staging file.

Overlapping same-asset US rows from different sources are merged only when they describe the same kind of event. A `shipyard`, `maintenance`, `standby`, `port_period`, or `mobilization` row is not merged into a `cruise`, `transit`, or `deployment` row. When two rows do merge, a port `id` is copied only if the published `raw` names match, or if the kept port is empty. `id` and `raw` stay a pair.

## Entry fields

| Field | Notes |
| --- | --- |
| `id` | Stable per source. `r2r:{cruise_id}`, `mfp:{programme}:{application id}` for a numeric MFP application id, `mfp:{programme}:{date or title}:{vessel}:{kind}` for other rows so a date or title is unique per ship, `wcvp:{uid}` |
| `entry_kind` | Controlled list above |
| `asset` | `{type, id, name_as_published}` |
| `start`, `end` | ISO date or datetime. iCal `DTEND` date values are exclusive and stored as the last included day. International MFP rows store the nested voyage dates here |
| `request_window` | Optional `{start, end}`. International MFP ISO application window. Absent on US rows |
| `precision` | `date` or `datetime` |
| `tz` | `UTC` unless a source states otherwise |
| `source` | `{url, type, doc_date, retrieved, ingest_method}`. Optional `sha256` and `last_seen` on international rows |
| `license_note` | Per-source reuse note |
| `status`, `status_basis` | Controlled status plus why, when cancelled |
| `scheduler_id` | Optional. International rows use ids such as `uk.noc`, `nl.nioz`, `no.imr`, `no.npi`, `es.ieo`, `es.csic`, `ie.marine`, `fi.syke`, `se.gu`, `au.csiro`, `au.aims`, `uk.bas`, `nl.rws` |
| `confidence` | Optional. `machine`, `parsed`, `ocr_verified`, or `spot-checked`. MFP rows are `machine`. The 20 BSH and Ifremer rows checked against the saved pages are `spot-checked` |
| `review` | Optional `{who, when}` |
| `title_en`, `purpose_en`, `project_en`, `kind_label`, `kind_label_en`, `notes`, `notes_en` | Optional. Original text stays in `title`, `area_text`, `project`, and `kind_label`. English is added beside it |
| `translation` | Optional. Either `{method, lang, reviewed}` or one such object per field. `method` is `machine` or `manual`. `lang` is the source ISO 639-1 code. `reviewed` is false until a person checks it |
| `chief_scientist` | A string, or `{name, institution}` only. Phone and email are not stored |
| `institution_id` | Directory institution when uniquely matched |
| `ports` | `{depart, arrive, via[]}` each `{id, raw}`. `id` is a World Port Index number when uniquely matched; otherwise null |
| `title`, `project`, `funding`, `chief_scientist`, `pi` | As published, contact details stripped |
| `cruise_id`, `r2r_cruise_id`, `leg` | Source identifiers |
| `bbox` | `[west, south, east, north]` when R2R supplies it |
| `parent_entry_id`, `ship_id` | Optional on platform rows. `ship_id` is also set on van rows when the host ship uniquely matched |

West Coast Van Pool `DESCRIPTION` values (and phone numbers) are discarded before storage.

## Sources

| Source | Importer | Notes |
| --- | --- | --- |
| R2R `/api/cruise/` plus `/api/cruise/vessel/{shortname}` | `tools/import_schedule_r2r.py` | Bulk URL is an id index. Full records are per vessel. License not stated by R2R; source credited |
| DataCite R2R cruise DOIs (`prefix:10.7284`, Event / Field_expedition) | `tools/import_schedule_datacite.py` | Cruises missing from the R2R schedule ingest and `data/r2r/cruises/`. Same license note. Live R2R rows win on DOI or cruise id. The same ship and identical dates also skip a likely or ambiguous duplicate, including a future row that would otherwise stay cancelled. Reviewed names in `data/sources/schedules/datacite_aliases.json` link only this import. Reviewed DOIs in `data/sources/schedules/datacite_excludes.json` stay off the schedule and are listed as skipped |
| MFP UNOLS `https://www.mfp.us/programme/gridtimeline` | `tools/import_schedule_mfp.py` | Embedded CruiseApplicationViewModel JSON. Colliding printed names use `data/sources/schedules/mfp_us_aliases.json` |
| MFP NOAA `https://moms.omao.noaa.gov/programme/gridtimeline` | same | Aircraft names skipped |
| West Coast Van Pool public iCal | `tools/import_schedule_wcvp.py` | Page: `https://marineops.oregonstate.edu/west-coast-van-pool` |
| East Coast Van Pool PDFs | `tools/import_schedule_ecvp.py` | Gantt PDFs. Signals stored. No entries invented |
| MFP Europe, CSIRO, AIMS | `tools/import_schedule_mfp_intl.py` | Separate intl shards. See below |
| BSH Fahrtplanung and Ifremer fleet calendars | `tools/import_schedule_bsh_ifremer.py` | Same intl shards. See below |

## International MFP

The shared European page is `https://mi.marinefacilitiesplanning.com/programme/gridtimeline`. The nerc, nioz, and csic programme pages repeat those rows and are not imported again. CSIRO is `https://mfp.csiro.au/programme/gridtimeline`. AIMS is `https://mfp.aims.gov.au/programme/gridtimeline`. Names match only through `data/sources/schedules/mfp_intl_aliases.json`. An unlisted name keeps `asset.id` null. No MV id is created.

`start` and `end` are the nested voyage dates. Actual instants are used before planned dates. The cruise block is read before the in-port block. The ISO application window is the optional `request_window` object `{start, end}` and is not stored as the voyage date. Status is computed from the voyage dates. A numeric date is day-first or month-first only when the same page contains an unambiguous value (a day over 12). Ambiguous dates are not guessed. A voyage date that is only a month, or is missing, is excluded and written to `data/review/schedules_intl_excluded.json`. No day is invented, and the request window is not used to fill that gap. The US importer still prefers its ISO start and end. US shards are separate.

Entry kinds on these pages: Science, NL Science, Science@Sea, EU Science, Research, Voyage, Monitoring, FEAS, EMFAF, ORE, INFOMAR, Shiptime Funded, Barter, Charter, Trial, and Trials map to `cruise`. Passage, Transit, and Logistics map to `transit`. Alongside, Break, Crew Change, Mannskapsbytte, PR Day, and Reprovisioning map to `port_period`. Mobilisation maps to `mobilization`. Maintenance, Planned Maintenance, and ReCert map to `maintenance`. Refit maps to `shipyard`. A blank event type is imported as `cruise`. An unknown type is excluded. Third Party Ship and Third Party Vessel rows are skipped. Text that says proposed, unscheduled, or not scheduled is `tentative`, never `confirmed`.

A planned, tentative, or confirmed row that is missing from a later snapshot stays, with status `tentative`, and is not cancelled. `source.last_seen` stays at the previous snapshot. The row is listed in `data/review/schedules_intl_refresh.json`. Completed and already cancelled rows that leave a snapshot are not kept. The US importer still marks a removed future row `cancelled`. That US rule is unchanged.

Non-English free text keeps the original and adds English in `title_en`, `purpose_en`, `project_en`, or `kind_label_en`, with `translation.method` `machine` and `translation.reviewed` false. Vessel names, personal names, and institution or programme names are not translated. The pairs are in `data/review/schedules_intl_translations.md`. Port values in this snapshot are place names and are not translated.

`license_note` is `No reuse terms stated by <operator>; source credited with link` unless a page states a licence. These pages did not.

## BSH and Ifremer

BSH ship pages and the Ifremer fleet calendars are imported by `tools/import_schedule_bsh_ifremer.py` into the same `data/schedules/intl/` year files as MFP. The site build does not fetch those pages and does not call a language model. Translations are the machine strings stored in `data/sources/schedules/bsh_ifremer_phrases.json`.

Cruise `start` and `end` are sea days. Mobilization and demobilization days are not part of the cruise span. Transit, maintenance, and shipyard rows are not trimmed. Idle in port and waiting rows are not imported. A date that is only a month is not given a day. Status is `completed` when the end date is before the import date, otherwise `planned`.

Shipyard rows stay in the year files and are shown on the schedule page and on vessel pages. `map.html` drops `entry_kind` `shipyard` in `scheduleCruiseCandidate` before a schedule row can become a cruise track.

File-level credit lives on `sources[]` in `data/schedules/intl/index.json`. BSH and Ifremer items add `credit` (the publisher sentence) and `scheduler_ids` (the scheduling organisations covered by that publisher). `url` is the link back. `assets/schedule.js` prints the credit and a Source page link.

`title_en` and `notes_en` are machine translations with `translation.reviewed` false. The schedule page shows them beside the original and marks them unreviewed. The same `(unreviewed)` mark is used for every machine English field on an international row, including MFP `title_en`, `purpose_en`, and `kind_label_en`, when the translation language is not English and the English differs from the original. Original English is not marked. Ifremer `notes` keep both `Theme:` (short theme) and `Work:` (long description). Vessel names, personal names, and institution names are not translated. Chief scientist values are the printed name and institution only. `confidence` value `spot-checked` is stored on the 20 rows checked against the saved pages. The schedule page does not display that value.

A later refresh must not delete a planned, tentative, or confirmed row that the new snapshot omits. The importer keeps that row, sets status to `tentative`, and does not cancel it. `source.last_seen` stays at the previous snapshot. The row is listed in `data/review/schedules_bsh_ifremer_refresh.json`. Completed and already cancelled rows that leave a snapshot are not kept. The first import has an empty missing list.

Vessel ids come only from `data/sources/schedules/bsh_ifremer_aliases.json`. The fetch hashes for the signed-off snapshot are in `data/sources/schedules/bsh_ifremer_manifest.json`. Raw HTML is not stored.

`--check` on this importer compares the prepared rows with the committed staging file. It does not fetch. `--fetch` is the only mode that uses the network, and it writes into a directory you pass, not into the repo. `tools/check_schedules.py` does not run this importer, so an offline MFP check does not need the BSH or Ifremer pages.

## Change detection

Every importer accepts `--check`. That mode fetches the source, compares cheap signals (ETag, Last-Modified plus byte length, SHA-256 of the raw payload, PDF CreationDate / ModDate) in `data/sources/schedule_state.json`, and if the payload changed, emits an entry-level diff: added, changed (dates, ports, status, title), removed. `--check` does not write site data or the state file.

Exit codes: `0` no entry-level change, `10` changed, other nonzero is an error. `tools/check_schedules.py` runs every importer plus `tools/build_schedules.py --check`. The builder `--check` compares year shards and the index against a rebuild from staging files, using the committed `preview_as_of` for next/recent. Stdlib Python, Windows and Linux. Not a CI step and not a scheduled workflow.

## Pages

`schedule.html` loads the index, then one year shard. Bootstrap tabs list each asset type that has entries (Ships, Vans, Equipment, Aircraft, Platforms) with the entry count. Empty types stay hidden. Default tab is Ships. `?kind=ship|van|equipment|aircraft|platform` selects the tab and is kept in the URL when the tab changes. `?asset=` is still accepted as an alias for `kind` when it names an asset type. A `?ship=MV-####` link opens the Ships tab, prefills Free text with the registry display name, and still filters by ship id. A van id in `?ship=` opens the Vans tab. The Year menu lists years from the index for the current tab (or that ship or van), and defaults to the browser's current year, or the next upcoming year with entries, else the most recent past year. `?year=` overrides that default. Each tab keeps its own filters and sort. Ship rows keep Dates, Asset, Title / ports, and Source. Van rows show Van, Host ship (vessel page plus a link to that ship's schedule entry when dates overlap a compiled cruise; otherwise Not listed), Dates, and Source. Overlapping van rows are all shown. The results table sorts by the visible headings. Click a heading for ascending, click again for descending. Default is start date ascending. The choice stays in the URL as `sort` and `dir` and is kept when the year or filters change. The top nav lists Schedules after Map/Tracks. For scientists lists Cruise schedules after Get ship time. Ship pages always include a Schedule section with a link to `schedule.html?kind=ship&ship=MV-####`. `vans.html` links to `schedule.html?kind=van`. Each index year includes `by_asset_type` counts so the page does not load shards to build the year menu. The index also has a `vans` map (same preview shape as `ships`, plus `name`) so a van deep link can pick years without loading shards.
