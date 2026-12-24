# R2R cruise content Phase 2 review (issue 136)

Recorded 2026-12-24. Flag only. No cruise record, link, DOI, or bounding box was changed by this note.

## Chief scientist coverage

Phase 1 (PR 162) stored the chief scientist name and institution only on cruises that also had a report, award, or repository link: 4,037 of the 9,307 cruises that name a chief. Phase 2 stores the chief on every listed cruise that R2R names one for.

`tools/import_r2r_links.py --fill-chiefs --offline DIR` filled 5,269 empty chief cells from the R2R bulk cruise list (`/api/cruise/?limit=0`) and the bulk chief list (`/api/person/roletype_id/Scientist, Chief`), both read on 2026-12-24. Chiefs already stored from the 2026-12-08 snapshot were left as they were. Links, rows, the snapshot as-of date (2026-12-08), the CC0 label, and the reviewed NGDC corrections from PR 234 are unchanged.

Na'Ina (MV-1193) had one cruise, HOT-048 (1993-07-24, DOI 10.7284/907017, chief Tupas, Luis, Hawaii), that the snapshot counted but did not list. It had no report, award, or repository link, and Na'Ina has no file in `data/r2r/cruises/`, so the PR 233 cruise fill could not add it. It is now listed with its DOI and chief.

After Phase 2, 9,307 of 9,307 named chiefs are stored across the 50 matched vessels, on 10,335 listed cruises. 245 stored chiefs have no institution in R2R and keep a null institution. 1,028 listed cruises name no chief in R2R and stay empty.

Only the name and the institution are stored. No person ids, ORCID ids, profile URLs, or other roles are stored. Chief names appear on the interactive vessel page only. The static vessel pages are unchanged and keep counts and links only.

Fourteen cruises have a chief stored on 2026-12-08 that differs from the R2R bulk lists read on 2026-12-24, mostly Falkor (too) cruises where R2R listed "SOI Data Manager" before. The stored values were kept.

The R2R bulk cruise list read on 2026-12-24 also has 25 cruises from 2026 that are not in the snapshot (21 Blue Heron, FKt261104, HRS2605, NA182, PS2709). Adding new cruises is a snapshot refresh, not part of Phase 2, so they were not added.

## Mirrored bounding boxes

The issue 136 proposal noted a mirrored longitude bounding box on Sharp cruise HRS1713. In the R2R bulk cruise list read on 2026-12-24, three listed cruises have a longitude range that is nearly symmetric around 0 degrees and does not reach the date line:

| Cruise | Vessel | Departed | Longitude min | Longitude max | Latitude min | Latitude max | R2R nav |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HRS1713 | Hugh R. Sharp (MV-0423) | 2017-08-25 | -76.340827 | 76.340612 | 0.05 | 38.665668 | no |
| LMG9902 | Laurence M. Gould (MV-0560) | 1999-02-22 | -70.906167 | 70.906167 | -64.889167 | 70.906167 | yes |
| LMG9903 | Laurence M. Gould (MV-0560) | 1999-03-21 | -70.907667 | 70.906167 | -65.132833 | 70.906167 | yes |

HRS1713 departed and arrived at Lewes, Delaware, so a box reaching 76 degrees east looks like a sign error. The two Gould cruises departed and arrived at Punta Arenas and worked in Antarctic waters, so their longitudes look mirrored as well. On LMG9902 and LMG9903 the latitude maximum equals the longitude maximum, which is also suspect.

Other boxes with longitude min greater than longitude max (144 cruises) cross the date line, and other boxes near -180 to 180 span the globe. Those are not treated as mirrored.

Bounding boxes are not stored in `data/r2r/links/` and are not shown on the site, so nothing was corrected. If a later phase stores bounding boxes, these three should be checked against the R2R cruise pages first.

## Cruises without a DOI

76 listed cruises have no cruise DOI in the R2R bulk cruise list read on 2026-12-24. This matches the 76 counted in the issue 136 proposal.

| Vessel | Cruises without a DOI | Years | Cruise ids |
| --- | --- | --- | --- |
| Ronald H. Brown (MV-0894) | 40 | 2008 to 2015 | all 40 listed Brown cruises |
| Okeanos Explorer (MV-0751) | 31 | 2012 to 2015 | all 31 listed Okeanos cruises |
| Nathaniel B. Palmer (MV-0677) | 3 | 2009 | NBP0903, NBP0905, NBP0906 |
| Endeavor (MV-0295) | 1 | 2018 | EN613 |
| Marcus G. Langseth (MV-0600) | 1 | 2020 | MGL2001 |

No DOI is shown for these cruises, and none is invented. Their R2R cruise page link is still shown.

## Ports and later phases

Departure and arrival ports are already shown for each cruise in the cruise summaries published by PR 237 (49 vessels, 8,480 cruises). The three vessels in `data/r2r.js` also show ports in the interactive cruise table. A separate ports sidecar for every vessel was not built.

Still deferred from the issue 136 proposal: Phase 3 (a per vessel Dataset node in the static page JSON-LD, and NERC L05 links), Phase 4 (fileset summary counts by vessel and year), and Phase 5 (SAMOS cruise flags, only if SAMOS confirms a deep link and license).
