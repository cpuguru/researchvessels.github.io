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

## Disposition of every held group (issue 141 review)

Reviewed against origin/main at 704c1bb and applied with the owner decision on issue 141. Later fleet PRs for issue 140 (#145, #154, #157, #163, #164, #166) and the legacy European fill (#159) had already stored many held codes. "Stored" below means the SHIPC code is now the `ices` or an `ices_former` value of a registry record.

### Applied in this PR

- MV-0563 Lee: `ices` 314J (SAMUEL P. LEE) and `ices_former` 572N (ANTARES, Mexico). IMO 8428466 and call sign NDXA match 314J, and both SHIPC entries share that IMO.
- MV-0051 Alpha Crucis: `ices_former` 14AI. Same IMO 7319008 and call sign PQ3082, previous name Moana Wave.
- MV-0390 Hakon Mosby: `ices_former` 58B4 (ACC MOSBY). Same IMO 7922233 and call sign LJIT.
- MV-0814 Polar Duke: `ices_former` 58PD and 18PK. Both carry IMO 8200838; 18PK is the Canadian flag charter of 1984 to 1988.
- MV-0218 Clupea (Germany): `ices` 06JR and `ices_former` 06JS. Call sign DBFN and built 1949 match, and SHIPC says 06JS is the same ship.
- MV-0262 Discoverer (NOAA, Under Construction): `ices` 39DD and IMO 9928293. The IMO was not used by any other record.
- MV-0651 Mt Mitchell: `ices_former` 31M7, the earlier NOAA code for the same IMO 6710932. MV-0772 Oyarvide is unchanged.

### Removed from #159 fills

- MV-0880 Researcher (Philippines, built 1966): removed `ices` 3175. SHIPC 3175 is the US Researcher, later Malcolm Baldrige (built 1968, call sign WTER). MV-0594 Malcolm Baldrige has no IMO, call sign, or built year, so it is not an exact match and 3175 was not moved there. 3175 stays unstored.
- MV-0305 Explorer (Philippines, built 1984): removed `ices` 74EX. SHIPC 74EX is the UK DAFS Explorer, in service 1966 to 1984.
- `tools/fill_legacy_european.py` now holds both codes, and `data/sources/legacy_european/applied.json` records them under `later_removed`, so the legacy pass does not write them again.

### Step 1: exact-match fills that were not applied

- Dual extra codes 18FH (MV-0335), 18M3 (MV-0610), 318L (MV-0318): already resolved by #142, stored as `ices_former`.
- Samuel P. Lee / Antares 314J and 572N vs MV-0563: applied in this PR (see above).
- Ocean Starr 32I1 vs MV-0247 David Starr Jordan: parked. Same IMO 7333195, but the SHIPC call sign WDG2073 differs from registry WTDK. Needs an owner decision before 32I1 is stored as `ices_former`.
- Mt. Mitchell 31M7 vs MV-0772 Oyarvide: applied in this PR on MV-0651 Mt Mitchell instead. MV-0772 is unchanged.
- Franklin 77FK vs MV-0708 Northern Franklin: parked. IMO 8301797 is now also on MV-0334 Franklin (Australia, `ices` 09FA) since #157, and the SHIPC call sign SEIN differs from registry OZIH2.
- Name spelling rows already stored before #142 (for example 06G2 Fugro Gauss, 18OL Coriolis II, RUAV Lavrentiev): no change needed.
- Call sign and built year differences on exact matches (34 rows) and the registry ICES check (23 rows): parked for record by record review. Existing values are unchanged.

### Ambiguous matches (171)

- identifier_conflict (72): 41 stored. Settled by #142 as `ices_former` on the same hull or by later issue 140 and #159 records, plus 58B4, 58PD, and 18PK applied in this PR. 31 remain parked: deprecated "Multiple hulls" placeholders (06AK, 06KM, 34AR, 35MF, 58DR, 58GD, 58GS, 58JH, 58MS, 64TD, 74SC), the A. V. Humboldt code 06VH (07AL is on MV-0001 while MV-0680 keeps SV16, so the hull mapping needs a decision), 11ZW Zeeleeuw (MV-0655 already keeps ORBB as `cs_former`), Polar Queen 58PQ (IMO shared by MV-0302 and MV-0559), medium confidence name matches whose call sign differs (32K0, 33L3, 33SZ, 33VM, 35SB, 35UC, 68AR, 74PS), and reused names with different years (Maury 315M and 31MU, Bluefin 331I, Chinook 335L, Pathfinder 33JC, Osprey 33Z0, Kotaka Maru 49KX and 49NX, Planet 06PL).
- different_hull_same_name (51): 12 stored as their own records by #142 or the issue 140 PRs (06A5, 06K2, 06ME, 18HU, 26D3, 34A2, 49OS, 49OZ, 49UJ, 49ZS, 61TN, 74EQ). 39 remain parked as separate earlier hulls. They are only candidates for new records after each hull is confirmed. Three of them have their IMO on a record under a later name added by #142: 06MT Meteor (MV-1382 RAPUHIA), 58G3 G.O. SARS (MV-1375 SARSEN), 64T0 TRIDENS (MV-1383 TRIDENS 1). 3175 is unstored again after this PR. IMO conflicts stay parked: RUCI Professor Khromov (SHIPC 8010350 vs registry 8726325, crosswalk conflict 134), 33SGDK W. T. HOGARTH, 08LM MAR ARGENTINO, 495X KUROSHIO.
- country_differs (30): 13 stored by later issue 140 records or #159 fills. 17 remain parked, mostly separate ships that share a name, including 74EX, which is unstored again after this PR. 90CI Professor Khromov is the same IMO conflict as RUCI.
- multiple_candidates (18): 12 stored, including 06JR, 06JS, and 39DD applied in this PR. 6 remain parked: 06A3 ATAIR (deprecated placeholder), 33MW Malcolm Baldrige, 49BE, 49Q1 and 49XK KAIYO, and 73IS Istros.

### Class 31 without IMO (347)

116 are stored, mostly as records added by the issue 140 fleet PRs. The other 231 stay parked: name only rows are not enough to add a directory ship.

### New ship count: 239 SHIPC rows vs 220 registry records

Resolved by #142. All 239 codes are stored on the 220 added hulls (extra codes on `ices_former`).

### Classes 34 and 3D

Parked. No class 34 code (86 unmatched) or class 3D code (17 unmatched) was imported. Class 34 mixes light vessels, weather ships, and fixed stations; class 3D entries are commercial drillships.

### Keyword hints (49)

Parked. These are keyword matches in SHIPC text, not a confirmed class. 90A1 (ALEKSANDR KOVALEVSKY, USSR, 1925 to 1935) is on MV-0015 Aiaks (built 1972) from the #159 legacy fill and looks questionable; it is flagged for review and not changed here.

### Deprecated research scope entries (25)

Parked, except 18FH and 18M3, which #142 stored as `ices_former` on MV-0335 and MV-0610. The rest, including "Multiple hulls" placeholders, are not imported.

### Named collisions left unchanged

- Alkor, Meteor, Komet / Meerkatze / Clupea successive hulls: earlier Alkor (MV-1429), Komet (MV-1431), Meteor (MV-1433), and Atair (MV-1430) hulls exist as their own records. Clupea 06JR and 06JS are applied in this PR on MV-0218. Other Meerkatze and earlier Clupea codes stay parked.
- Atair: 067I is on MV-0108 and 06A8 on MV-1430. MV-0107 keeps 06A7. No change.
- Sonne / Austral, Explora / OGS Explora, Valdivia / Kommandor Jack: unchanged.
- A. V. Humboldt 06VH / 07AL vs MV-0680: parked, see identifier_conflict above.
- Registry IMO pairs MV-0099/0100, 0121/1003, 0177/0178, 0302/0559, 0311/0345, 0552/0899, 0651/0772, 0657/0658: parked for an owner decision on each pair. A new pair, MV-0334/0708 (IMO 8301797), appeared after #157.
- Call sign mismatches: Moana Wave / Alpha Crucis (14AI applied in this PR as `ices_former`; current call sign PQ3082 unchanged), Ocean Starr and Mt. Mitchell (see Step 1), Nathaniel B. Palmer (WPB3210 vs WBP3210), Zeeleeuw / Mtafiti (ORBB kept as `cs_former` on MV-0655). Parked.

### SHIPC quality notes

Informational. No data change.

### Platforms (ROV, HOV, gliders)

Parked as a separate optional `platforms.json` change. Only ud_134 (33X9) and ud_275 (33K7) carry `ices_c17` today. Nothing was written to `platforms.json`.
