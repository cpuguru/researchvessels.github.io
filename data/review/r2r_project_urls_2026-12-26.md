# R2R project_url updates on 2026-12-26

Applied. This note records every original `project_url` from the 2026-12-10 R2R flag list that still used a legacy HTTP URL, and the replacement or disposition written into `data/r2r.js` on 2026-12-26. `tools/fetch_r2r.py` is not in this repo, so `data/r2r.js` is the source of record for `project_url` (cruise column `project_url`, index 12). Cruise names were kept in every case. `vessel.html` renders a non-empty `project_url` as "project site".

The earlier flag-only list is `data/review/ngdc_r2r_links_2026-12-10.md`. Checks below were repeated from this environment on 2026-12-26. "Verified" means the replacement URL returned HTTP 200 and the page named the same program, expedition, or project. Wayback Machine replay URLs were opened as a visitor would open them. For captures whose public replay uses the Wayback toolbar, the framed capture was also read to confirm the archived page body.

## Live replacements

The three NOAA Ocean Explorer HTTP URLs returned HTTP 404 on 2026-12-26. The archive URLs returned HTTP 200 and the titles name the expeditions. `https://usclivar.org/` returned HTTP 200 and the title is the US CLIVAR program page. `http://www.usclivar.org/` returned HTTP 404.

| Original URL | Cruise | Vessel | Replacement |
| --- | --- | --- | --- |
| http://oceanexplorer.noaa.gov/explorations/09lophelia/ | RB0905, Lophelia II 2009 | NOAAS Ronald H. Brown (MV-0894) | https://archive.oceanexplorer.noaa.gov/explorations/09lophelia/ |
| http://oceanexplorer.noaa.gov/explorations/10lophelia/ | RB1007, Lophelia II 2010 | NOAAS Ronald H. Brown (MV-0894) | https://archive.oceanexplorer.noaa.gov/explorations/10lophelia/ |
| http://oceanexplorer.noaa.gov/explorations/13midatlantic/ | RB1303, Deepwater Canyons 2013 | NOAAS Ronald H. Brown (MV-0894) | https://archive.oceanexplorer.noaa.gov/explorations/13midatlantic/ |
| http://www.usclivar.org/ | AT20; RB0801, RB1002, RB1102, RB1304, RB1307, RB1503 | RV Atlantis (MV-0112); NOAAS Ronald H. Brown (MV-0894) | https://usclivar.org/ |

## Wayback captures

Each capture below returned HTTP 200. The framed or inline page body is the named project page, not an empty Wayback wrapper.

| Original URL | Cruise | Vessel | Replacement | Capture check |
| --- | --- | --- | --- | --- |
| http://continentalshelf.gov/missions/12missions/12atlanticsurvey.html | RB1202, U.S. Extended Continental Shelf (ECS) Survey: Atlantic Margin | NOAAS Ronald H. Brown (MV-0894) | https://web.archive.org/web/20141122192415/http://continentalshelf.gov:80/missions/12missions/12atlanticsurvey.html | Title: Extended Continental Shelf Project. Body names the 2012 ECS Atlantic Mission. |
| http://habcam.whoi.edu/ | HRS080621CB, HRS080720CB, HRS090509CB, HRS090621CB, HRS100511CB, HRS100608CB, HRS100622CB, HRS110511CB, HRS110607CB, HRS110620CB, HRS120601CB, HRS120615CB, HRS120627CB, HRS1308, HRS1309, HRS1310, HRS1411, HRS1413, HRS1417, HRS1506, HRS1507, HRS1508, HRS1606 | RV Hugh R. Sharp (MV-0423) | https://web.archive.org/web/20230601150438/https://habcam.whoi.edu/ | Title: HabCam, Habitat Mapping Camera System. HabCam homepage. |
| http://saga.pmel.noaa.gov/Field/WACS/ | RB1204, Western Atlantic Climate Study (WACS) | NOAAS Ronald H. Brown (MV-0894) | https://web.archive.org/web/20130518121105/http://saga.pmel.noaa.gov/Field/WACS/index.html | Body heading: WACS 2012: Western Atlantic Climate Study. |
| http://www.darkenergybiosphere.org/research-activities/major-field-sites/juan-de-fuca/ | AT15-66, AT18-07, AT26-03, AT26-18 | RV Atlantis (MV-0112) | https://web.archive.org/web/20250906132455/https://www.darkenergybiosphere.org/research-activities/major-field-sites/juan-de-fuca/ | Title names the Eastern Flank of the Juan de Fuca Ridge and C-DEBI. |
| http://www.esrl.noaa.gov/psd/calwater/ | RB1501, CalWater2/ARM Cloud Aerosol Precipitation Experiment (ACAPEX) | NOAAS Ronald H. Brown (MV-0894) | https://web.archive.org/web/20191014010358/http://www.esrl.noaa.gov/psd/calwater/ | Public replay HTTP 200. Framed capture title: ESRL : PSD : CalWater. Body is the CalWater project page. Live `https://psl.noaa.gov/calwater/` returned HTTP 404. |

## Cleared, cruise name kept

`http://www.virusecology.org/MOVE/` had no Wayback CDX capture for `www.virusecology.org/MOVE/`, `virusecology.org/MOVE/`, or `www.virusecology.org/MOVE` on 2026-12-26. The live host closed the connection. `project_url` is now an empty string on the five Hugh R. Sharp cruises. The cruise names still read `Microbial Observatory for Virioplankton Ecology (MOVE)`. This matches the globec.org disposition in PR 178.

| Original URL | Cruise | Vessel | Disposition |
| --- | --- | --- | --- |
| http://www.virusecology.org/MOVE/ | HRS060329EW, HRS060610EW, HRS060714EW, HRS061107EW, HRS070216EW | RV Hugh R. Sharp (MV-0423) | Cleared to empty string. Cruise names kept. |

## Counts

| Action | Unique URLs | Cruise cells |
| --- | --- | --- |
| Replaced with a live https URL | 4 | 10 |
| Replaced with a verified Wayback capture | 5 | 30 |
| Cleared, cruise name kept | 1 | 5 |
