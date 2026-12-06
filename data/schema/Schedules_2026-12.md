# Cruise and van schedules (`rv-schedules/0.1-draft`)

Schema id: `rv-schedules/0.1-draft`. Compiled 6 December 2026 from public R2R cruise APIs, Marine Facilities Planning programme HTML (UNOLS and NOAA), the West Coast Van Pool public iCal feed, and East Coast Van Pool PDF signals.

This is a draft. Field names may still change. `ais_link`, `visibility`, and `booking` are documented placeholders and are not populated. Equipment and aircraft are valid asset types with no entries in this ingest.

`data/schedules.json` is the index (`window.RV_SCHEDULES` in `data/schedules.js`). Year shards live in `data/schedules/YYYY.json` and `data/schedules/YYYY.js` (`window.RV_SCHEDULES_Y{year}`). Staging files from each importer stay under `data/sources/schedules/`. Cheap fetch signals live in `data/sources/schedule_state.json`. Unmatched names stay in `data/review/schedule_unmatched.json`.

The compilation is CC BY 4.0. Attribution: "Data compiled by Doug White / researchvessels.org". Upstream licences still apply. R2R schedule ingest is credited and is not treated as CC0.

## Asset types

| `asset.type` | Meaning | This ingest |
| --- | --- | --- |
| `ship` | Directory vessel (`MV-####`) | R2R and MFP |
| `platform` | Directory platform; optional `parent_entry_id` / `ship_id` | none uniquely matched |
| `van` | Directory van (`gp-1`, `r-4`, ...) | West Coast Van Pool |
| `equipment` | Shared-use gear | empty |
| `aircraft` | Aircraft named in a source | skipped (not stored as entries) |

Unmatched names keep `asset.id` null and `asset.name_as_published` as printed. Matching is by IMO / MMSI / call sign / ICES / stored `r2r_id` for R2R, and by unique directory name for MFP and van unit ids. Names are never guessed.

## Entry kinds

`cruise`, `transit`, `port_period`, `mobilization`, `shipyard`, `maintenance`, `standby`, `van_transport`, `van_storage`, `deployment`.

Shipyard and port period are kinds, not asset types. They appear on the Schedules page when a source row has dates.

## Statuses

`planned`, `tentative`, `confirmed`, `completed`, `cancelled`.

A future entry that disappears from a source is kept with `status` `cancelled` and a `status_basis` note. It is never silently deleted. Past rows that leave a source are dropped from that source's staging file.

## Entry fields

| Field | Notes |
| --- | --- |
| `id` | Stable per source. `r2r:{cruise_id}`, `mfp:{programme}:{application id}`, `wcvp:{uid}` |
| `entry_kind` | Controlled list above |
| `asset` | `{type, id, name_as_published}` |
| `start`, `end` | ISO date or datetime. iCal `DTEND` date values are exclusive and stored as the last included day |
| `precision` | `date` or `datetime` |
| `tz` | `UTC` unless a source states otherwise |
| `source` | `{url, type, doc_date, retrieved, ingest_method}` |
| `license_note` | Per-source reuse note |
| `status`, `status_basis` | Controlled status plus why, when cancelled |
| `institution_id` | Directory institution when uniquely matched |
| `ports` | `{depart, arrive, via[]}` each `{id, raw}`. `id` is a World Port Index number when uniquely matched; otherwise null |
| `title`, `project`, `funding`, `chief_scientist`, `pi` | As published, contact details stripped |
| `cruise_id`, `r2r_cruise_id`, `leg` | Source identifiers |
| `bbox` | `[west, south, east, north]` when R2R supplies it |
| `parent_entry_id`, `ship_id` | Optional on platform rows |

West Coast Van Pool `DESCRIPTION` values (and phone numbers) are discarded before storage.

## Sources

| Source | Importer | Notes |
| --- | --- | --- |
| R2R `/api/cruise/` plus `/api/cruise/vessel/{shortname}` | `tools/import_schedule_r2r.py` | Bulk URL is an id index. Full records are per vessel. License not stated by R2R; source credited |
| MFP UNOLS `https://www.mfp.us/programme/gridtimeline` | `tools/import_schedule_mfp.py` | Embedded CruiseApplicationViewModel JSON |
| MFP NOAA `https://moms.omao.noaa.gov/programme/gridtimeline` | same | Aircraft names skipped |
| West Coast Van Pool public iCal | `tools/import_schedule_wcvp.py` | Page: `https://marineops.oregonstate.edu/west-coast-van-pool` |
| East Coast Van Pool PDFs | `tools/import_schedule_ecvp.py` | Gantt PDFs. Signals stored. No entries invented |

## Change detection

Every importer accepts `--check`. That mode fetches the source, compares cheap signals (ETag, Last-Modified plus byte length, SHA-256 of the raw payload, PDF CreationDate / ModDate) in `data/sources/schedule_state.json`, and if the payload changed, emits an entry-level diff: added, changed (dates, ports, status, title), removed. `--check` does not write site data or the state file.

Exit codes: `0` no entry-level change, `10` changed, other nonzero is an error. `tools/check_schedules.py` runs every importer plus `tools/build_schedules.py --check`. Stdlib Python, Windows and Linux. Not a CI step and not a scheduled workflow.

## Pages

`schedule.html` loads the index, then one year shard. Filters hide empty asset types. A `?ship=MV-####` link prefills Free text with the registry display name and still filters by ship id. The Year menu lists years from the index for that ship (or the current asset type), and defaults to the browser's current year, or the next upcoming year with entries, else the most recent past year. `?year=` overrides that default. The results table sorts by Dates (start, then end, then asset name), Asset, Title / ports, or Source. Click a heading for ascending, click again for descending. Default is start date ascending. The choice stays in the URL as `sort` and `dir` and is kept when the year or filters change. The top nav lists Schedules after Map/Tracks. For scientists lists Cruise schedules after Get ship time. Ship pages always include a Schedule section with a link to `schedule.html?ship=MV-####`. `vans.html` links to `schedule.html?asset=van`. Each index year includes `by_asset_type` counts so the page does not load shards to build the year menu.
