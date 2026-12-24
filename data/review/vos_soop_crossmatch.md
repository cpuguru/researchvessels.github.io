# VOS and SOOP cross-match review (refreshed 2026-12-24)

Tracked in https://github.com/cpuguru/researchvessels.github.io/issues/139

This file records a read-only cross-match of OceanOPS ship metadata (VOS, SOOP/XBT and related ocean programmes) against `data/vessels.json`. It is for owner review. Nothing listed here was written into `data/vessels.json`, and no vessel page or site page changed. Issue 139 first reported this cross-match on 8 December 2026 against `origin/main` at `c49148d` (1,199 registry records). The registry has since grown to 1,560 records, so the cross-match was re-run on 24 December 2026 against `origin/main` at `0cfacd57` with the same scripts and the same OceanOPS snapshot.

## Files

| File | Contents | Rows |
|---|---|---|
| `data/review/vos_soop_registry_overlap.csv` | Registry ships found in OceanOPS ship metadata, with match basis, VOS programme and status, and ocean programmes | 202 rows for 200 registry ships |
| `data/review/vos_soop_candidates_ocean_ranked.csv` | VOS ships not in the registry that have some ocean or research evidence (tiers 1, 2, 3, 3w and 4), ranked by score | 143 |
| `data/review/vos_soop_collisions.csv` | Same call sign with a different vessel (7), and same name as a registry vessel without a call sign or IMO match (41 rows for 24 OceanOPS ships) | 48 |
| `data/review/vos_soop_nonvos_ocean_not_in_registry.csv` | Ships in OceanOPS SOOP/XBT, TSG or GOSUD records that are not in the VOS network and not in the registry | 45 |

The 8,191 VOS ships with no ocean or research evidence in the sources checked are counted only and are not listed.

## Provenance

- OceanOPS platform API snapshot downloaded on 8 December 2026, 17:54Z to 17:56Z (9:54 AM to 9:56 AM PT). Networks: VOS 17,134 platforms, SOOP 171, OceanTraX (XBT) 137, SOOP-TSG 26, GOSUD 26, ASAP 39, FVON 1,226, GO-SHIP 1, 10k Ships 4. SOOP-CO2, SOOP-CPR, SOOP-XCTD and FerryBoxes returned 0 platform records.
- OceanOPS ship records come largely from WMO Pub47 and include errors and stale entries. A ship appearing in OceanOPS is not independent verification of its call sign, IMO or flag, so OceanOPS is not a standalone citable source for vessel identifiers.
- External lists used only as leads: BCO-DMO platforms, CCHDO cruises, JASADCP ship inventory, UHDAS installation list, MGDS platform vocabulary. Their hits are name matches and were not confirmed by IMO or call sign. NCEI was not checked.
- OceanOPS was not downloaded again for the 24 December refresh. Changes on OceanOPS since 8 December 2026 are not reflected.
- Matching: a registry ship counts as found when its call sign (or former call sign) equals an OceanOPS call sign, confirmed by IMO or name, or when the IMO equals and the call sign differs. The same call sign with a different name and IMO is a collision, not a match. 551 of the 1,560 registry records have neither a call sign nor an IMO, so they can only be found by name.

## Counts: 8 December 2026 vs 24 December 2026

| Measure | 8 December (`c49148d`, 1,199 records) | 24 December (`0cfacd57`, 1,560 records) |
|---|---|---|
| OceanOPS VOS platforms | 17,134 (4,025 with no ship record) | 17,134 (same snapshot) |
| Distinct VOS ships | 8,525 (1,359 with an OPERATIONAL VOS platform) | 8,525 (same snapshot) |
| Registry ships found in OceanOPS | 178 (173 in VOS, 5 only in SOOP/XBT, TSG or GO-SHIP) | 200 (195 in VOS, 5 only in SOOP/XBT, TSG or GO-SHIP) |
| Match basis (overlap rows) | 152 call sign + IMO, 10 call sign + name, 4 call sign + similar name, 14 IMO only (180 rows) | 172 call sign + IMO, 10 call sign + name, 3 call sign + similar name, 17 IMO only (202 rows) |
| Matched registry ships with ocean programmes / XBT / TSG or GOSUD / ASAP | 23 / 12 / 11 / 10 | 25 / 14 / 11 / 11 |
| VOS ships not in the registry | 8,356 | 8,334 |
| Tier 1: OceanOPS ocean programme and external hit | 3 | 2 |
| Tier 2: OceanOPS ocean programme only | 69 | 68 |
| Tier 3: external hit, no OceanOPS ocean programme | 14 | 11 |
| Tier 3w: weak name-only external hit on a generic name | 23 | 22 |
| Tier 4: research type only, no ocean sampling evidence found | 52 | 40 |
| Candidates with ocean or research evidence (tiers 1 to 4) | 161 | 143 |
| No ocean or research evidence found (counted only) | 8,195 (1,263 OPERATIONAL) | 8,191 (1,261 OPERATIONAL) |
| Non-VOS ocean ships not in the registry | 45 | 45 |
| Same call sign, different vessel | 5 | 7 |
| Country differs between registry and OceanOPS flag (matched ships) | 10 | 13 |

Between `c49148d` and `0cfacd57`, 362 registry ids were added and 1 was removed (MV-0869 R/V Cosmo, merged into MV-0235). No overlap pair from 8 December was lost. The registry status vocabulary also changed in that period (now Active, Listed, Unconfirmed, Retired, Under Construction, Dormant). The 200 matched registry ships are now 88 Listed, 74 Unconfirmed, 22 Retired and 16 Active.

## VOS ships that entered the registry since 8 December

22 VOS ships that were not in the registry on 8 December now match a registry record. All 22 match records added since 8 December. 18 of them were among the 161 candidates, and 4 had no ocean or research evidence (Arkona, Meerkatze DBFX, Scharhoern, and Plastic Odyssey).

| Registry id | Registry name | Registry status | OceanOPS name | OceanOPS call sign | IMO | 8 December tier |
|---|---|---|---|---|---|---|
| MV-1256 | ALFRED MERLIN | Listed | ALFRED MERLIN | FMOQ | 9908188 | 4 |
| MV-1211 | ARKONA | Listed | ARKONA | DBBU | 9285811 | no evidence |
| MV-1234 | Cabo de Hornos | Listed | CABO DE HORNOS | CCCH | 9495351 | 4 |
| MV-1424 | Discovery | Listed | DISCOVERY | 2FGX5 | 9588029 | 3 |
| MV-1276 | ESPERANZA | Listed | ESPERANZA | PD6464 | 8404599 | 4 |
| MV-1284 | HORYZONT II | Listed | HORYZONT II | SPGN | 9231925 | 4 |
| MV-1270 | Helmer Hanssen | Listed | Helmer Hanssen | LAHV | 8716655 | 3 |
| MV-1285 | Kommandor Iona | Listed | KOMMANDOR IONA | GAAK | 8401999 | 4 |
| MV-1208 | Meerkatze | Listed | MEERKATZE | DBFX | 9421245 | no evidence |
| MV-1264 | Minerva Uno | Listed | MINERVA UNO | IZVM | 9262077 | 4 |
| MV-1560 | Oshoro Maru (1983) | Retired | OSHORO MARU | JDVA | 8401365 | 3w |
| MV-1353 | VICTOR HENSEN | Retired | PLASTIC ODYSSEY | FLXO | 7360655 | no evidence (IMO-only match, see flags) |
| MV-1378 | POLARBJOERN | Retired | POLARBJOERN | LARY5 | 9233997 | 4 |
| MV-1418 | POLARCUS ALIMA | Retired | POLARCUS ALIMA | C6XK4 | 9538139 | 4 |
| MV-1322 | POLARFRONT | Listed | POLARFRONT | FJYK | 7608708 | 4 (IMO-only match, see flags) |
| MV-1311 | S. A. Agulhas II | Listed | S.A. AGULHAS II | ZSNO | 9577135 | 1 |
| MV-1257 | SAGAR MANJUSHA | Listed | SAGAR MANJUSHA | AUKJ | 9342920 | 4 |
| MV-1210 | SCHARHOERN | Listed | SCHARHOERN | DGOQ | 7349455 | no evidence |
| MV-1321 | Sir David Attenborough | Listed | SIR DAVID ATTENBOROUGH | ZDLQ3 | 9798222 | 3 |
| MV-1251 | NORSEMAN | Listed | STEADFAST | WDK8035 | 7942001 | 4 (IMO-only match, see flags) |
| MV-1266 | WAKATAKE MARU | Listed | WAKATAKE MARU | 7JXZ | 9799472 | 2 |
| MV-1336 | WESTERN PATRIOT | Listed | WESTERN PATRIOT | HP7161 | 9050448 | 4 |

## Scope decisions

- Merchant, cargo, ferry and passenger ships that host SOOP instruments (tier 2, and the 45 non-VOS ocean ships) stay out of the research vessel registry. Of the 68 tier 2 candidates, 49 are container ships, and only 1 (YWAM LIBERTY) is typed as a research vessel in OceanOPS. Of the 45 non-VOS ocean ships, 18 are container ships and none is typed as a research vessel.
- VOS status (OPERATIONAL, REGISTERED, CONFIRMED, PROBABLE, INACTIVE, CLOSED) is the best OceanOPS platform status across the ship's VOS platforms. It is a programme status only and says nothing about whether the ship is in service. It is not a registry status.
- Name-only hits in the external lists are leads only. Tier 3w hits on generic names are weak.
- The remaining research-typed candidates are held for possible future additions, each of which would need a primary source and a separate review.

## Data quality flags for future cleanup

Nothing below was changed in the registry.

### IMO-only matches on records added since 8 December

| Registry id | Registry record | OceanOPS ship | Note |
|---|---|---|---|
| MV-1353 | VICTOR HENSEN, DBAW, IMO 7360655, Germany, Retired, source ICES SHIPC | PLASTIC ODYSSEY, FLXO, IMO 7360655, France | Names differ. The IMO may be wrong on one side. |
| MV-1251 | NORSEMAN, WDC6817, IMO 7942001, United States, Listed, source ICES SHIPC | STEADFAST, WDK8035, IMO 7942001, United States | Names differ. Could be a rename, not verified. |
| MV-1322 | POLARFRONT, OZ2092, IMO 7608708, Faroe Islands, Listed, source ICES SHIPC | POLARFRONT, FJYK, IMO 7608708, France | Same name, different call sign and flag. Could be a reflag, not verified. |

The 14 IMO-only matches listed in issue 139 on older records are unchanged.

### Same call sign, different vessel (7)

| Call sign | OceanOPS ship (IMO, flag) | Registry vessel (IMO) | Registry field |
|---|---|---|---|
| WTED | BELL M. SHIMADA (9349069, United States) | MV-0199 Chapman (7907051) | cs |
| DBFM | MEERKATZE (7600574, Germany) | MV-0217 Clupea (9573359) | cs |
| DILS | SAMARIA (9182643, Germany) | MV-0923 Savannah (8992651) | cs_former |
| YJQA8 | RUBIN PEARL (9104158, Vanuatu) | MV-0679 Nautilus (9223708) | cs |
| WBN6512 | STALWART (7507382, United States) | MV-0341 Fulmar (no IMO) | cs |
| DBBA | DENEB (9079470, Germany) | MV-1430 Atair (1962) (no IMO) | cs |
| PCDE | ADMIRALENGRACHT (8811924, Netherlands) | MV-1274 SEAZIP FIX (8019409) | cs |

The last two involve records added since 8 December. MV-1208 Meerkatze (DBFX, IMO 9421245) is a different hull from the OceanOPS MEERKATZE (DBFM, IMO 7600574).

### Possible duplicates: same name and country, registry lacks the identifiers to confirm (5 on the candidate list)

| OceanOPS ship | Registry vessel |
|---|---|
| ANITA CONTI (FOZL, France) | MV-0061 Anita Conti |
| KAIUNMARU (7JVI, IMO 9755830, Japan) | MV-0500 Kaiun Maru |
| SAGAR PURVI (VWFQ, IMO 9123829, India) | MV-0909 Sagar Purvi |
| CHALLENGER (WDJ9412, IMO 9824227, United States) | MV-0197 Challenger |
| XUE LONG (BNSK, IMO 8877899, China) | MV-1159 XueLong |

Nine more unmatched VOS ships with no ocean or research evidence carry the same flag: BLUE FIN (MV-0151), CALYPSO (MV-1197), FISH HAWK (MV-0320), INDEPENDENCE (MV-0434), NIPPON MARU (two OceanOPS ships, both MV-0701), SEA HAWK (MV-0943), SENTRY (MV-0956 and MV-1092), and YAIZU (MV-1160).

## Historical VOS context already in the repo

- `ship_info.xml` has a legacy "VOS Participant" flag. It is set on 45 of 950 legacy records, and all 45 map to current registry ids through `rvorg`. 37 of the 45 are in the OceanOPS overlap. The other 8 are MV-0456 James Clark Ross, MV-0457 James Cook (New Zealand), MV-0476 John P. Tully, MV-0572 Limnos, MV-0667 Naalak Nappaaluk, MV-0801 Pisces, MV-1071 Tiglax and MV-1124 W. E. Ricker. The UK James Cook is a separate record, MV-0458, which is in the overlap.
- `data/positions.json` holds historical Sailwx.info positions from 2008 to 2014. 91 vessels have positions marked as VOS weather reports, and 77 of them are in the OceanOPS overlap.
- These legacy flags and positions were not reconciled with the OceanOPS overlap in this pass.

## Remaining research-typed candidates (37)

These 37 candidates are typed as Research Vessels in OceanOPS and are not in the registry by call sign or IMO. 36 are tier 4 (research type only, no ocean sampling evidence found) and 1 is tier 2 (YWAM LIBERTY, OceanTraX and SOOP). By VOS status: 6 OPERATIONAL, 9 REGISTERED, 6 INACTIVE, 16 CLOSED. They are held for possible future additions, which would each need a primary source. Being typed as a research vessel in OceanOPS is not itself confirmation.

| Rank | Tier | Name | Call sign | IMO | Flag | VOS status | Registry name note |
|---|---|---|---|---|---|---|---|
| 28 | 4 | EUGEN SEIBOLD | CRA7241 | | Portugal | OPERATIONAL | |
| 29 | 4 | GEO RESOLUTION | V7IE2 | 8835243 | Marshall Islands | OPERATIONAL | |
| 31 | 4 | L'ESTURIAL | FL8430 | | France | OPERATIONAL | |
| 40 | 4 | OCEAN INVINCIBLE | C6ZI6 | 9386550 | Bahamas | OPERATIONAL | |
| 44 | 4 | TARA POLAR STATION | FNWP | 1090064 | France | OPERATIONAL | |
| 47 | 4 | ULLA RINMAN | LKTQ | | Norway | OPERATIONAL | |
| 48 | 2 | YWAM LIBERTY | E5U3281 | 8418198 | Cook Islands | CLOSED | |
| 49 | 4 | ANITA CONTI | FOZL | | France | REGISTERED | possible duplicate of MV-0061 |
| 50 | 4 | CARRASCO | OBMT | 9770464 | Peru | REGISTERED | |
| 52 | 4 | GEOQUIP SPEER | V7VK4 | 9546021 | Marshall Islands | REGISTERED | |
| 54 | 4 | KAIUNMARU | 7JVI | 9755830 | Japan | REGISTERED | possible duplicate of MV-0500 |
| 55 | 4 | MGS SAGAR | YJUP4 | 8501074 | Vanuatu | REGISTERED | |
| 62 | 4 | SAGAR PURVI | VWFQ | 9123829 | India | REGISTERED | possible duplicate of MV-0909 |
| 63 | 4 | SEEFALKE | DB5108 | | Germany | REGISTERED | former name of MV-0311 Falkor, unverified |
| 66 | 4 | TRITON | DBHK | 9123025 | Germany | REGISTERED | same name as MV-1087 and MV-1088, different hull likely |
| 67 | 4 | VIKTOR BUINITSKY | UAJX | 8422448 | Russian Federation | REGISTERED | |
| 70 | 4 | ALDEBARAN | DH2020 | | Germany | INACTIVE | same name as MV-0039, MV-0040 and MV-1524 |
| 74 | 4 | BOLD EXPLORER | YJWN3 | 8835085 | United States | INACTIVE | |
| 81 | 4 | DAGMAR AAEN | DIXX | | Germany | INACTIVE | |
| 97 | 4 | PACIFIC TRACKER | WQVZ | 6507921 | United States | INACTIVE | |
| 101 | 4 | SAMUDRA KAUSTUBH | VWSM | 8316778 | India | INACTIVE | |
| 109 | 4 | XUE LONG | BNSK | 8877899 | China | INACTIVE | possible duplicate of MV-1159 |
| 112 | 4 | ALASKA PROVIDER | WDE7478 | 8213225 | United States | CLOSED | |
| 113 | 4 | ARCTIC SEAL | WDH5747 | 7716945 | United States | CLOSED | |
| 114 | 4 | BRUNO ILLING | DBMI | 6818617 | Germany | CLOSED | |
| 117 | 4 | DENNY TIDE | WZH2523 | 7121140 | United States | CLOSED | |
| 119 | 4 | HICKORY | NXZJ | 9259965 | United States | CLOSED | |
| 120 | 4 | MEERKATZE | DBFM | 7600574 | Germany | CLOSED | same name as MV-1208 Meerkatze, different hull |
| 121 | 4 | OCEAN PIONEER | WDC9491 | 7366477 | United States | CLOSED | |
| 123 | 4 | PACIFIC COLLECTOR | KVWA | 7738474 | United States | CLOSED | |
| 125 | 4 | RIDLEY THOMAS | V7JK2 | 8112744 | Marshall Islands | CLOSED | |
| 126 | 4 | SALSABIL | SSDL | 8815138 | Egypt | CLOSED | |
| 127 | 4 | SAMUDRA RATNAKAR | AVWP | 9639581 | India | CLOSED | |
| 128 | 4 | SAMUDRA SHAUDHIKAMA | VWSK | 8316766 | India | CLOSED | |
| 129 | 4 | SATSUMASEIUN MARU | JIQR | 9258258 | Japan | CLOSED | same name as MV-0920, different IMO |
| 130 | 4 | SEA STORM | WDC7865 | 8103042 | United States | CLOSED | |
| 133 | 4 | YU KUN | BQHZ | 9378137 | China | CLOSED | |

The other 106 remaining candidates are not typed as Research Vessels in OceanOPS. They are listed in `data/review/vos_soop_candidates_ocean_ranked.csv`.
