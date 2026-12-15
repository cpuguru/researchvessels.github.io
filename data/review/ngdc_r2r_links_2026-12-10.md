# R2R links flagged on 2026-12-10

Flag only. None of the URLs in this file were removed or rewritten. The 2026-12-10 site check, rechecked from an Azure VM, marked each one as a real failure. There are 46 unique URLs: 28 on www.ngdc.noaa.gov and 18 others. Suggestions below were checked from this environment on 2026-12-11. "Verified" means that exact URL returned HTTP 200 and the page title named the same cruise or expedition. "Unverified" means no such URL was confirmed.

`data/r2r.js` is the committed cruise catalog (`window.RV_R2R`). `tools/fetch_r2r.py` is not in this repo, so that file is the source of record for `project_url` (cruise column `project_url`, index 12). Link files under `data/r2r/links/` use columns `id`, `dep`, `reports`, `awards`, `data`, `chief`.

## ngdc.noaa.gov geosamples API (28)

Each stored URL is `https://www.ngdc.noaa.gov/geosamples-api/api/cruises/name?cruise=CRUISE&cruise_year=YEAR` in the `data` column. The check status is HTTP 404.

NGDC has moved to ncei.noaa.gov. The same path on `https://www.ncei.noaa.gov/geosamples-api/...` and on `https://www.ncei.noaa.gov/access/geosamples-api/...` was requested for cruise AE0801, year 2008. Both returned HTTP 404. There is no verified per-cruise NCEI replacement for these 28 links.

The Index to Marine and Lacustrine Geological Samples dataset still has an ERDDAP info page, and that page returned HTTP 200:

https://www.ncei.noaa.gov/erddap/info/IMLGS_Marine_Geology/index.html

That page is the dataset description. It is not a substitute for one cruise. Mark the per-cruise suggestion unverified. Mark the dataset info page verified only as a catalog page.

| Cruise | Year | Vessel | File |
| --- | --- | --- | --- |
| AE0801 | 2008 | Atlantic Explorer (MV-0110) | data/r2r/links/MV-0110.json |
| AE0802 | 2008 | Atlantic Explorer (MV-0110) | data/r2r/links/MV-0110.json |
| AE0803 | 2008 | Atlantic Explorer (MV-0110) | data/r2r/links/MV-0110.json |
| AE0804 | 2008 | Atlantic Explorer (MV-0110) | data/r2r/links/MV-0110.json |
| AE0805 | 2008 | Atlantic Explorer (MV-0110) | data/r2r/links/MV-0110.json |
| A118-14 | 1987 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A125-22 | 1991 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A125-24 | 1991 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A125-25 | 1991 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A125-38 | 1992 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A127-01 | 1992 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A127-02 | 1992 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A129-06 | 1993 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A131-08 | 1993 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A131-09 | 1994 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A131-11 | 1994 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A131-12 | 1994 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A131-24 | 1994 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| A132-18 | 1995 | Atlantis II (MV-0113) | data/r2r/links/MV-0113.json |
| 981107RR | 1998 | Roger Revelle (MV-0893) | data/r2r/links/MV-0893.json |
| ACLV01RR | 1999 | Roger Revelle (MV-0893) | data/r2r/links/MV-0893.json |
| 7TOW3BWT | 1970 | Thomas Washington (MV-1065) | data/r2r/links/MV-1065.json |
| 7TOW05WT | 1970 | Thomas Washington (MV-1065) | data/r2r/links/MV-1065.json |
| 7TOW06WT | 1970 | Thomas Washington (MV-1065) | data/r2r/links/MV-1065.json |
| 7TOW08WT | 1970 | Thomas Washington (MV-1065) | data/r2r/links/MV-1065.json |
| 7TOW9AWT | 1970 | Thomas Washington (MV-1065) | data/r2r/links/MV-1065.json |
| 7TOW9BWT | 1970 | Thomas Washington (MV-1065) | data/r2r/links/MV-1065.json |
| 7TOW10WT | 1970 | Thomas Washington (MV-1065) | data/r2r/links/MV-1065.json |

## Other R rows

### NOAA Ocean Explorer expeditions (HTTP 404)

These three `project_url` values are on NOAAS Ronald H. Brown (MV-0894) in `data/r2r.js`. The same expeditions already use `archive.oceanexplorer.noaa.gov` for other cruises in that file. The archive URLs below returned HTTP 200 and the titles name the expeditions. Suggestion: verified. Not applied.

| Stored URL | Cruise | Suggested URL |
| --- | --- | --- |
| http://oceanexplorer.noaa.gov/explorations/09lophelia/ | RB0905, Lophelia II 2009 | https://archive.oceanexplorer.noaa.gov/explorations/09lophelia/ |
| http://oceanexplorer.noaa.gov/explorations/10lophelia/ | RB1007, Lophelia II 2010 | https://archive.oceanexplorer.noaa.gov/explorations/10lophelia/ |
| http://oceanexplorer.noaa.gov/explorations/13midatlantic/ | RB1303, Deepwater Canyons 2013 | https://archive.oceanexplorer.noaa.gov/explorations/13midatlantic/ |

### Marine Geoscience Data System seismic field pages (HTTP 404)

Stored in the `data` column. `SeismicField.php` redirects to a DataSets URL that 404s. `entry.php?id=CRUISE` returned HTTP 200 and the title is the cruise id. Suggestion: verified. Not applied. Other `SeismicField.php` links in the repo were not in this failure list and are not listed here.

| Cruise | Vessel | File | Suggested URL |
| --- | --- | --- | --- |
| EN555 | Endeavor (MV-0295) | data/r2r/links/MV-0295.json | https://www.marine-geo.org/tools/search/entry.php?id=EN555 |
| MGL2514 | Marcus G Langseth (MV-0600) | data/r2r/links/MV-0600.json | https://www.marine-geo.org/tools/search/entry.php?id=MGL2514 |
| NBP1402 | Nathaniel B. Palmer (MV-0677) | data/r2r/links/MV-0677.json | https://www.marine-geo.org/tools/search/entry.php?id=NBP1402 |
| SKQ202418S | Sikuliaq (MV-0988) | data/r2r/links/MV-0988.json | https://www.marine-geo.org/tools/search/entry.php?id=SKQ202418S |

### Cruise report PDFs with a doubled `/data/` (HTTP 404)

Stored in the `reports` column. The single-slash form (one `/data/` instead of `/data//data/`) was requested on 2026-12-11 for all four and returned HTTP 404, as did the stored LMG2003 URL. No verified replacement.

| Cruise | Vessel | File |
| --- | --- | --- |
| FK200802 | Falkor (MV-0311) | data/r2r/links/MV-0311.json |
| LMG2003 | Laurence M. Gould (MV-0560) | data/r2r/links/MV-0560.json |
| LMG2010 | Laurence M. Gould (MV-0560) | data/r2r/links/MV-0560.json |
| NBP1504 | Nathaniel B. Palmer (MV-0677) | data/r2r/links/MV-0677.json |

Stored URL pattern: `https://service.rvdata.us/data//data/r2r/cruise/CRUISE/doc/FILE`. NBP1504 uses `1504DATA.pdf`. The other three use `CRUISE_CruiseReport.pdf` except FK200802, which uses `FK20080230dayPostCruiseReport.pdf`.

### project_url values with no verified replacement

All of these are in `data/r2r.js`. They were not sent to the Wayback availability API. No current page was confirmed as the same resource.

| Status | URL | Where |
| --- | --- | --- |
| dns | http://www.virusecology.org/MOVE/ | MV-0423 Hugh R. Sharp: HRS060329EW, HRS060610EW, HRS060714EW, HRS061107EW, HRS070216EW |
| dns | http://habcam.whoi.edu/ | MV-0423 Hugh R. Sharp: HRS080621CB, HRS080720CB, HRS090509CB, HRS090621CB, HRS100511CB, HRS100608CB, HRS100622CB, HRS110511CB, HRS110607CB, HRS110620CB, HRS120601CB, HRS120615CB, HRS120627CB, HRS1308, HRS1309, HRS1310, HRS1411, HRS1413, HRS1417, HRS1506, HRS1507, HRS1508, HRS1606 |
| HTTP 404 | http://www.darkenergybiosphere.org/research-activities/major-field-sites/juan-de-fuca/ | MV-0112 Atlantis: AT15-66, AT18-07, AT26-03, AT26-18 |
| HTTP 404 | http://www.usclivar.org/ | MV-0112 Atlantis AT20; MV-0894 Ronald H. Brown RB0801, RB1002, RB1102, RB1304, RB1307, RB1503 |
| dns | http://continentalshelf.gov/missions/12missions/12atlanticsurvey.html | MV-0894 Ronald H. Brown RB1202 |
| dns | http://saga.pmel.noaa.gov/Field/WACS/ | MV-0894 Ronald H. Brown RB1204 |
| HTTP 404 | http://www.esrl.noaa.gov/psd/calwater/ | MV-0894 Ronald H. Brown RB1501 |

`https://psl.noaa.gov/calwater/` was checked because ESRL PSD moved to PSL. It returned HTTP 404, so it is not a verified replacement for the CalWater row.

## Applied 2026-12-15

All 28 `www.ngdc.noaa.gov/geosamples-api/` links in the table above returned HTTP 404 on 2026-12-15. Two were replaced by exact cruise-ID matched NCEI IMLGS tables. 26 were removed because replacements were only plausible (Atlantis II prefix ambiguity) or dataset-level. AE0801 to AE0805 now have no data link. Every other link on these cruises was left as stored.

| Cruise | Action | URL |
| --- | --- | --- |
| 7TOW05WT | Replaced. Label: IMLGS sample records for this cruise. | https://www.ncei.noaa.gov/erddap/tabledap/IMLGS_Marine_Geology.htmlTable?CRUISE_NAME,PLATFORM,SAMPLE,BEGIN_DATE,DEVICE,latitude,longitude&CRUISE_NAME=%227-TOW%22&SAMPLE=~%227TOW05WT-.*%22 |
| 7TOW06WT | Replaced. Label: IMLGS sample records for this cruise. | https://www.ncei.noaa.gov/erddap/tabledap/IMLGS_Marine_Geology.htmlTable?CRUISE_NAME,PLATFORM,SAMPLE,BEGIN_DATE,DEVICE,latitude,longitude&CRUISE_NAME=%227-TOW%22&SAMPLE=~%227TOW06WT-.*%22 |
| The other 26 | Removed. | |
