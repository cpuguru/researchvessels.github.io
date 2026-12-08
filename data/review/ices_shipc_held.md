# ICES SHIPC items held for review (2026-12-08)

Tracked in https://github.com/cpuguru/researchvessels.github.io/issues/141

This file is the review list for the 8 December 2026 ICES SHIPC pass. Applied rows are in `data/review/ices_shipc_applied.json`. Historic class 31 hulls that passed the IMO check and did not collide with a registry IMO were added on purpose so scientists can match published data to the ship that collected it. Everything below was not written into `data/vessels.json`.

Fetch: ICES vocabulary API, 2026-12-08 17:45Z to 17:55Z. Code type SHIPC guid `7f9a91e1-fb57-464a-8eb0-697e4b0235b5`. Per-code attributes came from CodeDetail. Apply script: `tools/apply_ices_shipc.py`.

## Step 1: exact-match fills that were not applied

The analysis listed 25 exact-match rows whose registry ICES was empty, 11 whose IMO was empty, and 4 whose call sign was empty. Applied: 17 current ICES codes, 9 IMOs, 3 call signs, 1 former call sign, and 31 `ices_former` codes (including dual-code same-hull pairs).

Not applied from those 25 ICES rows:

- Dual extra codes stored as `ices_former` rather than a second current code: Frederick G. Creed `18FH` on MV-0335, Matthew `18M3` on MV-0610, Ferrel `318L` on MV-0318 (current codes `18FC`, `18MH`, `33WW`).
- Named collisions, IMO plus name did not match, left empty: Samuel P. Lee / Antares `314J` and `572N` vs MV-0563 Lee; Ocean Starr `32I1` vs MV-0247 David Starr Jordan (Jordan did receive name-matching `31JD`); Mt. Mitchell `31M7` vs MV-0772 Oyarvide; Franklin `77FK` vs MV-0708 Northern Franklin.

IMO row count 11 vs 9 unique because Creed and Matthew each appeared twice. Call sign row count 4 vs 3 unique current fills plus Ferrel former call sign `WTEZ`.

Existing non-empty values were never overwritten. Call-sign and built-year differences on otherwise exact matches (34 rows) stay in the analysis diffs. Registry ICES check (23 rows: 20 call-sign differs, 2 IMO differs, 1 ICES code not in SHIPC) was not applied.

## Ambiguous matches (171)

Left unmatched. Subtypes: identifier_conflict 72, different_hull_same_name 51, country_differs 30, multiple_candidates 18.

The 51 reused-name hulls are separate ships that share a name with a registry record (different IMO or two or more identifiers disagree). They are not former names of the current hull. A later pass can add them as their own records once each hull is confirmed.

## Class 31 without IMO (347)

Class 31 research vessels that are not in the registry and have no IMO. Name-only rows are not enough to add a directory ship.

## New-ship count: 239 SHIPC rows vs 220 registry records

Class 31, not deprecated, IMO passes the 7-digit check digit, IMO not already in the registry: 239 SHIPC rows (148 with no Decommissioned date, 91 historic). Same-IMO SHIPC pairs (USSR successor codes, hull renames) were collapsed to one hull with extra codes on `ices_former`, matching the Lavrentiev `RUAV` / `90LA` pattern. That is 220 unique IMOs: 147 Listed and 73 Retired. The 19 extra rows are the merged codes (18 historic, 1 with no end date).

No-end-date ships are Listed, not Active. A missing Decommissioned date is a weak signal, especially when Built or Commissioned is before 1985 or dates are absent.

## Classes 34 and 3D

Class 34 (86 unmatched): light vessels, weather ships, and named fixed stations. Not bulk-imported as research vessels.

Class 3D (17 unmatched): commercial drillships, not research drillships.

## Keyword hints (49)

Entries with no class, or class 30/0, whose SHIPC title or Notes mention research, survey, oceanographic, hydrographic, fisheries research, weather ship, or drillship. Keyword filtering of SHIPC text, not a confirmed class. 37 of them sit in the missing files; the rest matched or were ambiguous. Not imported.

## Deprecated research-scope entries (25)

23 class 31 and 2 class 34, including "Multiple hulls" placeholders. Listed in the analysis `deprecated_research_type.csv`. Not imported.

## Named collisions left unchanged

Do not change these without a hull-by-hull decision:

- Alkor (06A5 1966-1990 vs 06A6 current vs MV-0046)
- Meteor (06ME 1924-1946, 06MT 1964-1985, current MV-0622 06M3)
- Komet / Meerkatze / Clupea successive hulls
- Atair (067I 2020, 06A7 1987-2021, 06A8 1962-1987 vs MV-0107 and MV-0108)
- Sonne / Austral (06BE and 082G, same IMO 6909777, already two registry records MV-1003 and MV-0121)
- Explora / OGS Explora (06EX and 48AZ)
- Valdivia / Kommandor Jack (06AZ and BHGO)
- A. V. Humboldt 06VH / 07AL vs MV-0680 (ICES SV16)
- Eight registry IMO pairs (MV-0099/0100, 0121/1003, 0177/0178, 0302/0559, 0311/0345, 0552/0899, 0651/0772, 0657/0658)
- Call-sign mismatches: Moana Wave / Alpha Crucis (32MW WUS9293 vs MV-0051 PQ3082; 14AI not stored as former), Ocean Starr, Mt. Mitchell, Nathaniel B. Palmer (WPB3210 vs WBP3210), Zeeleeuw / Mtafiti (11ZW ORBB vs MV-0655 KEMT 5ZZI)

## SHIPC quality notes

- 52.4% of SHIPC (7,173 entries) have no platform class. Real research vessels sit in that set (example: 3250 THOMAS G. THOMPSON).
- "Operational" in the analysis means only "no Decommissioned date". 98 of the 456 missing no-end-date rows have no dates at all; 66 started before 1985 with no end date.
- Non-standard keys exist (lowercase, 6-character). Only 4-character `[0-9A-Z]` codes were stored.
- Date formats vary (YYYY, YYYY-MM, YYYY-MM-DD, and a few broken values). Years extracted from those strings are sourced as ICES service years, not as a registry status.
- Call sign is free text on a few entries. Only 3-7 character alphanumeric signs with a letter were stored.
- Countries include historical names (USSR, Yugoslavia, German Democratic Republic). Those are not mapped to successor states.
- ICES codes are unique per SHIPC entry. Names and call signs are reused across hulls.

## Platforms (ROV, HOV, gliders)

42 SHIPC entries share a name with `data/platforms.json` (name only, unverified): ALVIN, Nereus, JASON, Victor 6000, Shinkai 6500, KAIKO, ROPOS, Pisces IV/V, Sea Cliff, Tiburon, Nautile, Rutgers RU gliders, and others. SHIPC classifies these as submersible or glider platforms. They belong on `platforms.json` as an ICES external id, not in `vessels.json`.
