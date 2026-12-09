# Verification of legacy shipsdb.mdb export

Compared with the 18 November 2026 old-site review and with the repo file data/cruises.json (origin/main da90b62, 2026-12-08).

## 1. Row counts vs the 18 November review

| Item | Review | This export | Result |
|---|---:|---:|---|
| ship_sched rows | 25,246 | 25,246 | match |
| ship_sched distinct ships (by shipID) | 192 | 192 | match |
| ship_sched distinct shipname strings | 192 | 201 | 10 shipIDs carry two spellings of the name (for example L'Atalamte/L'Atalante, Sentry/Sikuliaq), which is why name strings exceed shipIDs |
| old_Ship_sched rows | 3,746 | 3,746 | match |
| Cruise plan FY2002 rows | 166 | 166 | match |
| ship_info rows | 950 | 950 | match |
| ship_info countries | 63 | 62 after trimming | 63 raw values, but 'UK' and 'UK ' (trailing space) are the same country, so 62 distinct |
| ship_sched depdate range | 1990-12 to 2015-12 | 1990-12-18 to 2015-12-30 | match (3 rows have no depdate) |
| busiest year | 2000 (3,635) | 2000 (3,635) | match |

## 2. Fill rates of the ship_sched columns left out of data/cruises.json

Filled means not NULL and not blank/whitespace.

| Column | Filled | Rows | Fill rate | In repo cruises.json? |
|---|---:|---:|---:|---|
| schedID | 25,246 | 25,246 | 100.0% | no |
| shipID | 25,246 | 25,246 | 100.0% | no |
| LastUpdated | 21,383 | 25,246 | 84.7% | no |
| depdate | 25,243 | 25,246 | 100.0% | yes (start) |
| arrdate | 25,243 | 25,246 | 100.0% | yes (end) |
| durration | 5,812 | 25,246 | 23.0% | no |
| depport | 24,366 | 25,246 | 96.5% | yes (from) |
| arrport | 24,244 | 25,246 | 96.0% | yes (to) |
| specarea | 10,287 | 25,246 | 40.7% | yes (detail) |
| genarea | 17,729 | 25,246 | 70.2% | yes (area) |
| grid | 18,063 | 25,246 | 71.5% | no |
| Discipline | 12,593 | 25,246 | 49.9% | yes (discipline) |
| Experiment | 22,594 | 25,246 | 89.5% | no |
| pi | 20,336 | 25,246 | 80.6% | partly (chief_scientist, 1,806 rows from UNOLS archive matches) |
| Agency | 19,046 | 25,246 | 75.4% | yes (agency) |
| PropNum | 12,026 | 25,246 | 47.6% | no |
| Project | 3,619 | 25,246 | 14.3% | yes (project) |
| notes | 11,032 | 25,246 | 43.7% | no |

schedID is unique: True (range 1 to 651824).

old_Ship_sched fill rates: LastUpdated 1,604/3,746, durration 1,345/3,746, grid 2,833/3,746, Discipline 3,524/3,746, Experiment 3,206/3,746, pi 3,285/3,746, notes 117/3,746.
old_Ship_sched overlap: 3,118 of its 3,746 rows share (shipname, depdate) with a ship_sched row; depdate range 1998-01-01 to 2002-03-14, 91 ship names.

## 3. ship_sched vs repo data/cruises.json

- Repo cruises.json: 25,214 rows across 188 MV ids. The review said 25,217 mapped rows; the repo file has held 25,214 since it was first imported (commit 232d374, 2026-11-22).
- ship_sched uses 192 distinct shipIDs. 5 of them have no entry in data/legacy_shipids.js:
    - shipID 0 'Tully': 5 cruise rows; present in ship_info: no
    - shipID 6 'Smith': 19 cruise rows; present in ship_info: no
    - shipID 256 'Herwig': 2 cruise rows; present in ship_info: no
    - shipID 337 'Kaiyo Maru': 3 cruise rows; present in ship_info: no
    - shipID 456 'Sea Surveyor': 2 cruise rows; present in ship_info: yes
- shipID 456 Sea Surveyor is one of the four legacy ships missing from the master list, but its 2 cruises ARE in cruises.json under MV-0499 (Kairos, legacy shipID 968). Sea Surveyor (456) and Kairos (968) share call sign HP7358 and build year 1974, so they look like the same hull under two legacy records. Worth confirming with Doug.
- Row-level match on (ship, depdate, arrdate, depport, arrport), with port placeholders N/A/None treated as blank: rows only in the mdb = 32, rows only in the repo = 0.

The 32 rows in the mdb but not in cruises.json:

| Cause | shipID | Ship | Rows |
|---|---|---|---:|
| shipID not in ship_info and not mapped | 6 | Smith | 19 |
| shipID not in ship_info and not mapped | 0 | Tully | 5 |
| shipID not in ship_info and not mapped | 337 | Kaiyo Maru | 3 |
| shipID not in ship_info and not mapped | 256 | Herwig | 2 |
| row has no departure or arrival date | 76 | Clifford A. Barnes (MV-0215) | 2 |
| row has no departure or arrival date | 78 | Oceanus (MV-0741) | 1 |
| Total | | | 32 |

Check: 25,246 minus 32 = 25,214, equal to the repo's 25,214.
- Undated rows: schedID 650525 and 650526 (Clifford A. Barnes, Puget Sound, PI Virginia Armbrust, UW Academic) and schedID 651140 (Oceanus, almost empty).
- Earlier mismatches on 23 Cape Henlopen, 2 Cape Hatteras, 1 Walton Smith and 1 Maurice Ewing rows (27 rows) were only the text 'N/A' or 'None' in a port field in the mdb, which the repo export turned into blank. Those rows match.

## 4. PI

- mdb ship_sched pi filled: 20,336 of 25,246 (80.6%).
- repo cruises.json chief_scientist filled: 1,806.
- Doug says the legacy PI information is public.

## 5. European contact columns (not committed)

The original European dump had 127 columns. The committed `European.json.gz` has 122: contact_email, Contact, Phone, Fax, and Email were removed. JSON SHA-256 in `MANIFEST.md` is the stripped file. Two Operator_Add3 cells that stored only a telephone number were cleared. Phone numbers remaining in free-text fields were replaced with `[phone removed]`. Those five columns are not in this folder or in any other committed file.
