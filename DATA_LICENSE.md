# Data license

The compiled ResearchVessels.org vessel registry and related data files
(for example `data/vessels.json`, `data/cruises.json`, and the other
curated JSON/JS data files in `data/`) are licensed under

**[Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/)**

You may copy, share, and build on this compiled data, including for
commercial use, if you give credit.

## Required attribution

Use this wording (or a close equivalent that remains clear):

> Data compiled by Doug White / researchvessels.org

Suggested citation:

> White, D. (2026). ResearchVessels.org research vessel registry.
> https://researchvessels.org/. CC BY 4.0.
>
> This is the single-maintainer public compilation of that registry.

Where a record already names an original source, please credit that
source as well.

## Upstream licences still apply

Some files include data that is already public under a different licence.
Those terms are not replaced by CC BY 4.0:

| Source | Licence | Notes |
| --- | --- | --- |
| Rolling Deck to Repository (R2R), [rvdata.us](https://www.rvdata.us/) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Cruise, equipment, and navigation used on vessel pages and the track map. The link snapshot in `data/r2r/links/` keeps report, NSF award, and data-repository links, plus chief scientist name and institution on cruises that have a kept link. Cruises that had none of those links are also listed from `data/r2r/cruises` (cruise list as of 2026-12-04) with the departure date and the cruise DOI when that file has one. No chief scientist is stored on those added rows. Each link file keeps its snapshot as-of date. The separate schedule ingest in `data/sources/schedules/r2r_entries.json` is not covered by this CC0 row. |
| CCHDO hydrographic cruises, [cchdo.ucsd.edu](https://cchdo.ucsd.edu/) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) overall. A cruise that names another licence keeps that licence on its row in `data/sources/cchdo_links.json`. | Cruise page links for GO-SHIP R2R cruises matched by exact R2R cruise id or exact R2R DOI. The file stores the cruise page URL, the per-cruise licence, and a check date. Track lines and download URLs are not included. |
| R2R schedule ingest (`tools/import_schedule_r2r.py`) | license not stated by R2R; source credited | Do not treat this ingest as CC0. |
| R2R DataCite cruise backfill (`tools/import_schedule_datacite.py`) | license not stated by R2R; source credited | DataCite records for R2R cruises (prefix 10.7284) that are not already in the R2R schedule ingest. Same credit as that ingest. Do not treat this ingest as CC0. |
| Marine Facilities Planning (mfp.us and NOAA OMAO) | No reuse terms stated; source credited | Programme HTML used for compiled schedules. |
| West Coast Van Pool public iCal | No reuse terms stated; source credited | Descriptions and phone numbers are stripped and not stored. |
| East Coast Van Pool PDFs | No reuse terms stated; source credited | Signals only in this ingest; no invented entries. |
| NOAA NCEI and Ocean Exploration | U.S. Government work, public domain | Including Okeanos Explorer tracks and expeditions. |
| JASADCP shipboard ADCP inventory (UH Sea Level Center, 1985 to 2020) and NCEI collection DOI 10.25921/g961-ya97 | Not one licence for the whole set. NCEI says: "Some of the data in this dataset has been dedicated to the public domain under the Creative Commons CC0 1.0 Universal (CC0 1.0) Public Domain Dedication." | Cruise tracks in `data/jasadcp_tracks/` copy that sentence onto each cruise. This import does not treat the whole set as CC0. Post-2020 NCEI accessions are not included. |
| AIS vessel tracks, 2015-2025 (U.S. waters) | Display copy in this site: CC BY 4.0. Upstream AIS archive: U.S. Government work, public domain | AIS data: U.S. Bureau of Ocean Energy Management and NOAA Office for Coastal Management, MarineCadastre.gov. Positions are thinned for display (about 1 point per hour when stationary, Douglas-Peucker 0.5 nm underway). Coverage is U.S. waters only. `data/ais/all_years.json` is a further simplified copy (Douglas-Peucker 0.05 degrees) used when the map year is All years. |
| AIS position tracks, 2021 to 2025 | CC BY 4.0. Owned by ResearchVessels.org | Simplified tracks in `data/ais_tracks/`, including `daily.json` for the home page globe and the full-page globe. Source: AIS position data. Positions are about hourly and are thinned for display. |
| World Port Index (Pub. 150), National Geospatial-Intelligence Agency | U.S. Government work, public domain (17 U.S.C. § 105) | Port locations and characteristics. Lewes, Delaware is not in the WPI and is not given an invented WPI number. |
| Marine Institute (Ireland) | CC BY 4.0, where that licence is confirmed | Materials used on Celtic Voyager / Moses Appaqaq pages. The Tom Crean track licence is still unconfirmed and is not republished here. |
| Photographs | As stated in each caption | Wikimedia Commons CC BY or CC BY-SA, or U.S. Government public domain. Do not treat photos as CC BY 4.0 unless the caption says so. |
| GEBCO_2026 Grid, GEBCO Compilation Group (2026) | See [GEBCO](https://www.gebco.net/) terms | Bathymetry imagery on the home page globe and the full-page globe; not for navigation. |
| OpenFreeMap / OpenStreetMap | © OpenStreetMap contributors | Map tiles. |

The dataset descends from the University of Delaware OCEANIC research
vessel database, which was exported around 2007 for the
[POGO](https://pogo-ocean.org/)/[EurOcean](https://www.eurocean.org/)
vessel directory. The historical cruise schedules and vessel list also
draw on the original researchvessels.org database and on public sources
including GMSO, Wikipedia/Wikidata, and Sailwx.info (Hal Mueller). The
ResearchVessels.org database was exported to GMSO and later became the
basis for a Greenwater Foundation vessel directory. The POGO/EurOcean
directory remains a related public resource.

## File-level fields

Object-shaped data files carry a top-level `"license"` and
`"attribution"` field for this compiled-data licence. Files that already
had an upstream `"license"` (World Port Index, R2R) keep that field and
add `"compilation_license"` and `"compilation_attribution"` instead.

`data/vessels.json` is a bare JSON array, because the site scripts treat
it as a list of vessels. Wrapping it in an object would break those
pages. The matching `data/vessels.js` file states the licence in its
header comment instead.

## The site code is separate

The pages, scripts, and tools are all rights reserved. See `LICENSE`.
