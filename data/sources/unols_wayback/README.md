# UNOLS schedules recovered from the Wayback Machine (1991-2007)

`schedules.csv.gz` holds 11,605 deduplicated cruise rows parsed from UNOLS ship-schedule PDFs for 1991 through 2007.

The year index pages on unols.org (for example the 1991 through 2007 "unols-ship-schedules" pages) returned Access Denied as of 1 December 2026. Those pages were still public in Wayback Machine captures (first captures 23-25 August 2019, latest captures into March 2026, all HTTP 200). PDFs were saved from the Wayback `id_` capture when needed, and from the public `unols.org` file URL when that URL still returned the same PDF. Each row keeps `source_capture_url`, `source_timestamp`, `source_file`, and `fetch_source`.

`tools/merge_unols_wayback.py` (Python standard library only) reads this CSV and `data/cruises.json`. It does not add cruises.

## Matching rules

1. Normalize the ship name: uppercase, `&` to `AND`, punctuation to spaces, collapse spaces, drop a leading `RV` / `R V` / `ORV`.
2. Apply the alias table below when the normalized name is listed. Otherwise require an exact normalized match to a vessel name in `data/vessels.json`.
3. If several vessels share that name, keep the match only when exactly one of them has legacy cruise rows.
4. The recovered start date must be a real `YYYY-MM-DD` and must equal the legacy cruise start date.
5. If several legacy cruises share that ship and start date, keep the one whose end date equals the recovered end date, and only when exactly one does. The end date is not written back.
6. Never overwrite a non-empty cell. Never change start, end, from, to, area, detail, discipline, or project.

## Alias table

- `ALPHA HELIX SCHEDULE` -> Alpha Helix. Title leftover on the 2002 Alpha Helix schedule. Same cruise rows as the 'Alpha Hlix' file.
- `ALPHA HELIX SHIP` -> Alpha Helix. Title leftover on alpha_helix_95.pdf.
- `ALPHA HLIX SCHEDULE` -> Alpha Helix. Typo in the file name '2002 Alpha Hlix Schedule.pdf'. Row for row the same cruises as ALPHA HELIX SCHEDULE.
- `BLUE FIN` -> Blue Fin (Replaced by RV Savannah). Registry name is 'Blue Fin (Replaced by RV Savannah)' (MV-0151). Not the later ship Savannah.
- `BLUE FIN 99 1` -> Blue Fin (Replaced by RV Savannah). Stem of blue_fin_99_1.pdf. Same hull as Blue Fin.
- `BLUE HERON 99 1` -> Blue Heron. Stem of blue_heron_99_1.pdf.
- `BLUE HERON BLUE HERON` -> Blue Heron. Doubled name in Blue_Heron_Blue_Heron_03.pdf.
- `CAPE HENLOPEN 0` -> Cape Henlopen. Stem of 'cape henlopen_0.pdf'.
- `EDWIN LINK 99 1` -> Edwin Link. Stem of edwin_link_99_1.pdf.
- `HATTERAS 0` -> Cape Hatteras. Stem of hatteras_0.pdf. Cape Hatteras, not a second ship. Two registry rows share that name; only MV-0177 (Duke/UNC) has legacy cruises.
- `ISELIN` -> Columbus Iselin. columbus_91.pdf and columbus_92.pdf use the shortened header ISELIN. Columbus Iselin.
- `MAURICE EWING OPS` -> Maurice Ewing. Header on ewing_95.pdf reads MAURICE EWING OPS.
- `NEW HORIZON 1` -> New Horizon. Stem of 'new horizon_1.pdf'.
- `SEA DIVER 99 1` -> Sea Diver. Stem of sea_diver_99_1.pdf.
- `SEWARD JOHNSON 99 1` -> Seward Johnson. Stem of seward_johnson_99_1.pdf. Seward Johnson, not Seward Johnson II.
- `THOMAS THOMPSON` -> Thomas G. Thompson. thomas_thompson_01.pdf. Thomas G. Thompson, not Thomas Washington.
- `WEATHERBIRD` -> Weatherbird II. UNOLS files named weatherbird are the USF/BBSR ship. 428 of 430 start dates hit Weatherbird II (MV-1133). The separate Beaufort Oceanics vessel MV-1132 has no legacy cruises, so this short name is not attached to that hull.

Jason (ROV) is not aliased. Legacy Jason II / Medea cruises start in 2011, and the generic `ROV` vessel is a different record.

Same-name registry rows resolved by rule 3 include Cape Hatteras (MV-0177 has the cruises; MV-0178 does not), Gyre (MV-0384), and Moana Wave (MV-0643).

## What gets filled

- `chief_scientist`, a new column. Names stay as published (`PURDY M` is not rewritten to `M. Purdy`). A value is kept only when it is a surname plus one or two initials, with an optional particle (Van, Von, De, Del, Di, Da, La, Le, St). A trailing `et al.` is removed. Three sources are accepted, in this order: the chief cell when the whole cell is a person; a lone initial in the chief cell joined to the single surname in `/ Surname, purpose` in the area note (stored as `Wilmot D`); the institution cell when that whole cell is a person and the chief cell is not, which is the early-file column shift that put `SMITH C` in institution and a place in the chief cell. Place names, agency codes, instrument codes, and column-bleed such as `SAN DIEGO 32 NSF/F` or `BAHAMAS YOUNG` are left blank.
- `agency`, only when the legacy cell is empty. A trailing `/F`, `/P`, `/N`, or `/C` status flag is removed (`NSF/F` becomes `NSF`) and the token must already occur as an agency spelling in the legacy file. The most common existing spelling is used.
- Institution is not a cruise field, so it is not copied.

## Provenance and checks

- `provenance.json` maps each updated cruise (vessel id and row index) to the source URL, timestamp, and file.
- `legacy_digest.json` is the pre-merge fingerprint. `python3 tools/merge_unols_wayback.py --check` reloads `cruises.json` and checks that it is valid JSON, the row count is still 25214, immutable fields match the digest, and agencies that were already non-empty are unchanged.
- Rows that do not match, and rows that matched one cruise but disagreed with each other, are in `data/review/unols_unmatched_1991_2007.csv`.

## Known gaps

- 2007 is short. Nine ships on that year page link to STRS (`diu_schedule_view.aspx`) and had no Wayback captures: Atlantic Explorer, Blue Heron, Cape Hatteras, Endeavor, Hugh R. Sharp, Marcus G. Langseth, Pelican, Savannah, and Walton Smith.
- `pelican_93.pdf` was linked from the 1993 year page, later dropped, and was not found on the live site or in the Wayback CDX index.
- 2008 and later (STRS, then Marine Facilities Planning) are out of scope.
- Fixed-width PDF parsing is imperfect. This merge leaves unclean cells blank instead of guessing.
