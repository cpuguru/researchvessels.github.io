# Underway sensors Stage A (data and report only)

Audience: shipboard marine technicians. This file is for owner review. Nothing here is wired into vessel pages or Equipment search.

Scope: the 15 ships in `data/fleet_memberships.json` (current U.S. Academic Research Fleet / UNOLS scheduling) and the 15 current NOAA OMAO ships already used in `tests/noaa_test.mjs`. Existing `vessel_id` values only. No new vessel records.

## What the repo already holds

- `data/adcp.json` / `data/adcp.js`: hull ADCP models and UHDAS yes/no from the University of Hawaii current installation table, as of 2026-12-03. Already shown on vessel pages. R2R disagreements stay in notes there.
- `data/equipment/r2r/MV-*.json` plus `search.json`: R2R public underway inventory imported 2026-12-01 (CC0). All 15 UNOLS ships have files. Among NOAA ships, only Okeanos Explorer (1 GNSS row) and Ronald H. Brown (2 historical GNSS rows) have files.
- `data/equipment_capabilities.json`: category flags from MFP, R2R, NOAA OMAO pages, and operator paragraphs (2026-11-30). Used here as a lead, not as a second copy of every model.
- `data/equipment/archive_links.json`: where R2R, NCEI, or SAMOS publicly take underway filesets. Not models.
- `data/sources/specs_curated.json` and `data/vessel_specs.json`: dimensions and ship characteristics, including NOAA characteristics-sheet URLs and SCSShore statistics URLs. Those sheets are reused here when they name sensors.
- `data/manuals.json`: manufacturer manual links by equipment category, not ship installs.
- `tools/import_r2r_equipment.py` and `tools/build_equipment_capabilities.py`: the patterns this inventory follows (https `source_url`, ISO `as_of`, recency, no serials).

Pages checked on 2026-12-05 that added models beyond those files: WHOI Atlantis and Neil Armstrong specification pages, UH Kilo Moana, Miami Walton Smith, Skidaway Savannah, UNOLS MAC ship pages, the LDEO Langseth December 2025 briefing PDF, NOAA OMAO characteristics sheets, SCSShore, and the NOAA library 2024 Okeanos Explorer mapping readiness report.

Not used: distribution-restricted documents.

## Schema

One candidate row is one sourced statement: `vessel_id`, `system_category`, `make`, `model`, `notes`, `status` (current / historical / unknown), `source_url`, `as_of`, `confidence` (high / medium / low). Extra review fields: `id`, `component`, `source_name`. `component` is the instrument class inside a category (for example TSG versus fluorometer inside `underway_seawater`).

Categories: `hull_adcp`, `meteorological_package`, `underway_seawater`, `echosounder` (multibeam, other echosounders, and sub-bottom), `gravimeter`, `magnetometer`, `gnss_attitude`, `data_acquisition`.

Where two public sources disagree, both rows stay in `candidates` and a group is listed in `conflicts`. Unknown models are stored as `unknown`. Models are never guessed.

## Coverage table

sourced = at least one public source names the system. conflict = sources disagree on make or model for that category. unknown = no checked public source named the system.

| Ship | Fleet | hull_adcp | meteorological_package | underway_seawater | echosounder | gravimeter | magnetometer | gnss_attitude | data_acquisition |
|---|---|---|---|---|---|---|---|---|---|
| Atlantic Explorer (`MV-0110`) | UNOLS | conflict | sourced | sourced | sourced | unknown | unknown | sourced | sourced |
| Atlantis (`MV-0112`) | UNOLS | conflict | sourced | sourced | conflict | sourced | sourced | sourced | sourced |
| Blue Heron (`MV-0152`) | UNOLS | conflict | sourced | sourced | conflict | unknown | unknown | sourced | conflict |
| F.G. Walton Smith (`MV-0309`) | UNOLS | conflict | sourced | sourced | sourced | unknown | unknown | sourced | sourced |
| Hugh R. Sharp (`MV-0423`) | UNOLS | conflict | sourced | sourced | sourced | unknown | unknown | sourced | sourced |
| Kilo Moana (`MV-0524`) | UNOLS | sourced | sourced | sourced | conflict | sourced | sourced | sourced | sourced |
| Marcus G Langseth (`MV-0600`) | UNOLS | conflict | sourced | sourced | conflict | sourced | sourced | sourced | sourced |
| Neil Armstrong (`MV-0690`) | UNOLS | sourced | sourced | sourced | conflict | sourced | sourced | sourced | sourced |
| Pelican (`MV-0789`) | UNOLS | sourced | sourced | sourced | sourced | unknown | unknown | sourced | sourced |
| Robert Gordon Sproul (`MV-0890`) | UNOLS | conflict | sourced | sourced | sourced | unknown | unknown | sourced | sourced |
| Roger Revelle (`MV-0893`) | UNOLS | conflict | sourced | sourced | conflict | sourced | sourced | sourced | sourced |
| Sally Ride (`MV-0913`) | UNOLS | sourced | sourced | sourced | conflict | sourced | sourced | sourced | sourced |
| Savannah (`MV-0923`) | UNOLS | conflict | sourced | sourced | sourced | unknown | unknown | sourced | conflict |
| Sikuliaq (`MV-0988`) | UNOLS | conflict | sourced | sourced | conflict | sourced | unknown | sourced | sourced |
| Thomas G. Thompson (`MV-1063`) | UNOLS | conflict | sourced | sourced | conflict | sourced | sourced | sourced | sourced |
| Bell M. Shimada (`MV-0138`) | NOAA OMAO | sourced | unknown | sourced | sourced | unknown | unknown | sourced | sourced |
| Fairweather (`MV-0310`) | NOAA OMAO | unknown | unknown | unknown | sourced | unknown | unknown | unknown | sourced |
| Ferdinand R. Hassler (`MV-0316`) | NOAA OMAO | sourced | unknown | unknown | sourced | unknown | unknown | sourced | sourced |
| Gordon Gunter (`MV-0369`) | NOAA OMAO | sourced | unknown | unknown | unknown | unknown | unknown | sourced | sourced |
| Henry B. Bigelow (`MV-0403`) | NOAA OMAO | conflict | unknown | sourced | sourced | unknown | unknown | sourced | sourced |
| Nancy Foster (`MV-0673`) | NOAA OMAO | sourced | unknown | sourced | sourced | unknown | unknown | sourced | sourced |
| Okeanos Explorer (`MV-0751`) | NOAA OMAO | sourced | unknown | sourced | sourced | unknown | unknown | sourced | sourced |
| Oregon II (`MV-0760`) | NOAA OMAO | unknown | unknown | unknown | unknown | unknown | unknown | unknown | sourced |
| Oscar Dyson (`MV-0763`) | NOAA OMAO | sourced | unknown | unknown | sourced | unknown | unknown | sourced | sourced |
| Oscar Elton Sette (`MV-0764`) | NOAA OMAO | sourced | unknown | sourced | unknown | unknown | unknown | sourced | sourced |
| Pisces (`MV-0803`) | NOAA OMAO | sourced | unknown | unknown | sourced | unknown | unknown | sourced | sourced |
| Rainier (`MV-0876`) | NOAA OMAO | unknown | unknown | unknown | sourced | unknown | unknown | sourced | sourced |
| Reuben Lasker (`MV-0882`) | NOAA OMAO | sourced | sourced | unknown | sourced | unknown | unknown | sourced | sourced |
| Ronald H. Brown (`MV-0894`) | NOAA OMAO | sourced | unknown | sourced | sourced | unknown | unknown | sourced | sourced |
| Thomas Jefferson (`MV-1064`) | NOAA OMAO | sourced | unknown | unknown | sourced | unknown | unknown | sourced | sourced |

### Counts by category

| Category | sourced | conflict | unknown |
|---|---:|---:|---:|
| hull_adcp | 15 | 12 | 3 |
| meteorological_package | 16 | 0 | 14 |
| underway_seawater | 21 | 0 | 9 |
| echosounder | 18 | 9 | 3 |
| gravimeter | 8 | 0 | 22 |
| magnetometer | 7 | 0 | 23 |
| gnss_attitude | 28 | 0 | 2 |
| data_acquisition | 28 | 2 | 0 |

Conflict groups needing a decision: **23**.

## Sources used per ship

### Atlantic Explorer (`MV-0110`)

- <a href="https://www.rvdata.us/search/vessel/Atlantic%20Explorer" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">U.S. Academic Research Fleet public equipment inventory</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Atlantis (`MV-0112`)

- <a href="https://www.rvdata.us/search/vessel/Atlantis" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mac.unols.org/ship/atlantis/" target="_blank" rel="noopener">UNOLS Multibeam Advisory Committee: Atlantis</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>
- <a href="https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/" target="_blank" rel="noopener">WHOI Atlantis specifications</a>

### Blue Heron (`MV-0152`)

- <a href="https://www.rvdata.us/search/vessel/Blue%20Heron" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">U.S. Academic Research Fleet public equipment inventory</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### F.G. Walton Smith (`MV-0309`)

- <a href="https://www.rvdata.us/search/vessel/F.G.%20Walton%20Smith" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">U.S. Academic Research Fleet public equipment inventory</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>
- <a href="https://www.earth.miami.edu/about-us/administration/marine-operations/f-g-walton-smith-vessel/index.html" target="_blank" rel="noopener">University of Miami: F.G. Walton Smith</a>

### Hugh R. Sharp (`MV-0423`)

- <a href="https://www.rvdata.us/search/vessel/Hugh%20R.%20Sharp" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">U.S. Academic Research Fleet public equipment inventory</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Kilo Moana (`MV-0524`)

- <a href="https://www.rvdata.us/search/vessel/Kilo%20Moana" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mac.unols.org/ship/kilo-moana/" target="_blank" rel="noopener">UNOLS Multibeam Advisory Committee: Kilo Moana</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>
- <a href="https://www.soest.hawaii.edu/UHMC/KiloMoana.php" target="_blank" rel="noopener">University of Hawaii: Kilo Moana</a>

### Marcus G Langseth (`MV-0600`)

- <a href="https://www.unols.org/sites/default/files/2026-01/2025_msroc_early_career_workshop_-_ldeo_office_of_marine_operations_-_rv_marcus_g._langseth_1.pdf" target="_blank" rel="noopener">LDEO Office of Marine Operations Langseth briefing (Dec 2025)</a>
- <a href="https://mac.unols.org/reports/2023-r-v-langseth-em122-qat-report/" target="_blank" rel="noopener">MAC 2023 Langseth EM122 QAT report</a>
- <a href="https://www.rvdata.us/search/vessel/Marcus%20G.%20Langseth" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mac.unols.org/ship/marcus-g-langseth/" target="_blank" rel="noopener">UNOLS Multibeam Advisory Committee: Marcus G. Langseth</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Neil Armstrong (`MV-0690`)

- <a href="https://www.rvdata.us/search/vessel/Neil%20Armstrong" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mac.unols.org/ship/neil-armstrong/" target="_blank" rel="noopener">UNOLS Multibeam Advisory Committee: Neil Armstrong</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>
- <a href="https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/" target="_blank" rel="noopener">WHOI Neil Armstrong specifications</a>

### Pelican (`MV-0789`)

- <a href="https://www.rvdata.us/search/vessel/Pelican" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Robert Gordon Sproul (`MV-0890`)

- <a href="https://www.rvdata.us/search/vessel/Robert%20Gordon%20Sproul" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Roger Revelle (`MV-0893`)

- <a href="https://www.rvdata.us/search/vessel/Roger%20Revelle" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://scripps.ucsd.edu/ships/revelle" target="_blank" rel="noopener">Scripps: Roger Revelle</a>
- <a href="https://mac.unols.org/ship/roger-revelle/" target="_blank" rel="noopener">UNOLS Multibeam Advisory Committee: Roger Revelle</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Sally Ride (`MV-0913`)

- <a href="https://www.rvdata.us/search/vessel/Sally%20Ride" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mac.unols.org/ship/sally-ride/" target="_blank" rel="noopener">UNOLS Multibeam Advisory Committee: Sally Ride</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Savannah (`MV-0923`)

- <a href="https://www.skio.uga.edu/wp-content/uploads/2026/04/RV-Savannah-CruisePlanningManual_v4.0_FINAL.pdf" target="_blank" rel="noopener">R/V Savannah Cruise Planning Manual v4.0</a>
- <a href="https://www.rvdata.us/search/vessel/Savannah" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/" target="_blank" rel="noopener">Skidaway: R/V Savannah</a>
- <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">U.S. Academic Research Fleet public equipment inventory</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Sikuliaq (`MV-0988`)

- <a href="https://www.rvdata.us/search/vessel/Sikuliaq" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mac.unols.org/ship/sikuliaq/" target="_blank" rel="noopener">UNOLS Multibeam Advisory Committee: Sikuliaq</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Thomas G. Thompson (`MV-1063`)

- <a href="https://www.rvdata.us/search/vessel/Thomas%20G.%20Thompson" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://mac.unols.org/ship/thomas-g-thompson/" target="_blank" rel="noopener">UNOLS Multibeam Advisory Committee: Thomas G. Thompson</a>
- <a href="https://mac.unols.org/ship/thomas-g-thompson/" target="_blank" rel="noopener">UNOLS Multibeam Advisory Committee: Thomas G. Thompson EM124 SAT 2025</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Bell M. Shimada (`MV-0138`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/bell-m-shimada" target="_blank" rel="noopener">NOAA OMAO: Bell M. Shimada</a>
- <a href="https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf" target="_blank" rel="noopener">NOAA Ship Bell M. Shimada characteristics sheet</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Fairweather (`MV-0310`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/fairweather" target="_blank" rel="noopener">NOAA OMAO: Fairweather</a>
- <a href="https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Fairweather%20-%20Final%206Dec2013.pdf" target="_blank" rel="noopener">NOAA Ship Fairweather characteristics sheet (6 Dec 2013)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Ferdinand R. Hassler (`MV-0316`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/ferdinand-r-hassler" target="_blank" rel="noopener">NOAA OMAO ship page (SCSShore link)</a>
- <a href="https://www.omao.noaa.gov/marine-operations/ships/ferdinand-r-hassler" target="_blank" rel="noopener">NOAA OMAO: Ferdinand R. Hassler</a>
- <a href="https://scsshore.noaa.gov/" target="_blank" rel="noopener">NOAA Scientific Computer System (SCSShore)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Gordon Gunter (`MV-0369`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/gordon-gunter" target="_blank" rel="noopener">NOAA OMAO ship page (SCSShore link)</a>
- <a href="https://scsshore.noaa.gov/" target="_blank" rel="noopener">NOAA Scientific Computer System (SCSShore)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Henry B. Bigelow (`MV-0403`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/henry-b-bigelow" target="_blank" rel="noopener">NOAA OMAO: Henry B. Bigelow</a>
- <a href="https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf" target="_blank" rel="noopener">NOAA Ship Henry B. Bigelow characteristics sheet (2 Jul 2018)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Nancy Foster (`MV-0673`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/nancy-foster" target="_blank" rel="noopener">NOAA OMAO ship page (SCSShore link)</a>
- <a href="https://www.omao.noaa.gov/marine-operations/ships/nancy-foster" target="_blank" rel="noopener">NOAA OMAO: Nancy Foster</a>
- <a href="https://scsshore.noaa.gov/" target="_blank" rel="noopener">NOAA Scientific Computer System (SCSShore)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Okeanos Explorer (`MV-0751`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/okeanos-explorer" target="_blank" rel="noopener">NOAA OMAO: Okeanos Explorer</a>
- <a href="https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf" target="_blank" rel="noopener">NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024</a>
- <a href="https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Okeanos%20Explorer%20-%20Final%2014Jan2014.pdf" target="_blank" rel="noopener">NOAA Ship Okeanos Explorer characteristics sheet (14 Jan 2014)</a>
- <a href="https://www.rvdata.us/search/vessel/Okeanos%20Explorer" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Oregon II (`MV-0760`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/oregon-ii" target="_blank" rel="noopener">NOAA OMAO ship page (SCSShore link)</a>
- <a href="https://scsshore.noaa.gov/" target="_blank" rel="noopener">NOAA Scientific Computer System (SCSShore)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Oscar Dyson (`MV-0763`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/oscar-dyson" target="_blank" rel="noopener">NOAA OMAO ship page (SCSShore link)</a>
- <a href="https://www.omao.noaa.gov/marine-operations/ships/oscar-dyson" target="_blank" rel="noopener">NOAA OMAO: Oscar Dyson</a>
- <a href="https://scsshore.noaa.gov/" target="_blank" rel="noopener">NOAA Scientific Computer System (SCSShore)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Oscar Elton Sette (`MV-0764`)

- <a href="https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Oscar%20Elton%20Sette%20-%20Final%2025FEB2014.pdf" target="_blank" rel="noopener">NOAA Ship Oscar Elton Sette characteristics sheet (25 Feb 2014)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Pisces (`MV-0803`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/pisces" target="_blank" rel="noopener">NOAA OMAO ship page (SCSShore link)</a>
- <a href="https://www.omao.noaa.gov/marine-operations/ships/pisces" target="_blank" rel="noopener">NOAA OMAO: Pisces</a>
- <a href="https://scsshore.noaa.gov/" target="_blank" rel="noopener">NOAA Scientific Computer System (SCSShore)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Rainier (`MV-0876`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/rainier" target="_blank" rel="noopener">NOAA OMAO: Rainier</a>
- <a href="https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Rainier%20-%20Final.pdf" target="_blank" rel="noopener">NOAA Ship Rainier characteristics sheet</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Reuben Lasker (`MV-0882`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/reuben-lasker" target="_blank" rel="noopener">NOAA OMAO ship page (SCSShore link)</a>
- <a href="https://www.omao.noaa.gov/marine-operations/ships/reuben-lasker" target="_blank" rel="noopener">NOAA OMAO: Reuben Lasker</a>
- <a href="https://scsshore.noaa.gov/" target="_blank" rel="noopener">NOAA Scientific Computer System (SCSShore)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Ronald H. Brown (`MV-0894`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/ronald-h-brown" target="_blank" rel="noopener">NOAA OMAO: Ronald H. Brown</a>
- <a href="https://www.omao.noaa.gov/sites/default/files/documents/RB_Specifications_4-16-2015.pdf" target="_blank" rel="noopener">NOAA Ship Ronald H. Brown characteristics sheet (16 Apr 2015)</a>
- <a href="https://www.rvdata.us/search/vessel/Ronald%20H.%20Brown" target="_blank" rel="noopener">R2R vessel underway inventory</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

### Thomas Jefferson (`MV-1064`)

- <a href="https://www.omao.noaa.gov/marine-operations/ships/thomas-jefferson" target="_blank" rel="noopener">NOAA OMAO ship page (SCSShore link)</a>
- <a href="https://www.omao.noaa.gov/marine-operations/ships/thomas-jefferson" target="_blank" rel="noopener">NOAA OMAO: Thomas Jefferson</a>
- <a href="https://scsshore.noaa.gov/" target="_blank" rel="noopener">NOAA Scientific Computer System (SCSShore)</a>
- <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">University of Hawaii UHDAS installation table</a>

## Conflicts needing the owner's decision

### 1. Atlantic Explorer (`MV-0110`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.

- `uw-0541` Teledyne RDI OS75 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0002` RDI WM-300 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Atlantic%20Explorer" target="_blank" rel="noopener">source</a>
- `uw-0704` unknown Sentinel V100 (unknown, as of 2026-11-30) <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">source</a>

### 2. Atlantis (`MV-0112`) / echosounder

Operator or MAC current multibeam list does not include every R2R multibeam model still flagged recent. R2R recency is by device type, not by model.

- `uw-0646` Kongsberg EM124 (current, as of 2026-12-05) <a href="https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/" target="_blank" rel="noopener">source</a>
- `uw-0652` Kongsberg EM124 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/atlantis/" target="_blank" rel="noopener">source</a>
- `uw-0065` Kongsberg EM122 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Atlantis" target="_blank" rel="noopener">source</a>
- `uw-0067` SeaBeam 2112 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Atlantis" target="_blank" rel="noopener">source</a>

### 3. Atlantis (`MV-0112`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.

- `uw-0544` Teledyne RDI WH300 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0545` Teledyne RDI OS75 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0036` RDI OS-150 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Atlantis" target="_blank" rel="noopener">source</a>
- `uw-0037` RDI OS-38 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Atlantis" target="_blank" rel="noopener">source</a>
- `uw-0039` RDI VM-150 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Atlantis" target="_blank" rel="noopener">source</a>

### 4. Blue Heron (`MV-0152`) / data_acquisition

Blue Heron: MFP lists NOAA SCS and UHDAS. Confirm whether SCS is current, historical, or a dual-logger setup.

- `uw-0706` NOAA SCS (current, as of 2026-11-30) <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">source</a>
- `uw-0082` Hawaii UHDAS (unknown, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Blue%20Heron" target="_blank" rel="noopener">source</a>
- `uw-0552` University of Hawaii UHDAS (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>

### 5. Blue Heron (`MV-0152`) / echosounder

Blue Heron: MFP lists SeaBat 7101 and R2R lists SeaBat 8101.

- `uw-0707` Teledyne Reson SeaBat 7101 (unknown, as of 2026-11-30) <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">source</a>
- `uw-0089` RESON SeaBat 8101 (unknown, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Blue%20Heron" target="_blank" rel="noopener">source</a>

### 6. Blue Heron (`MV-0152`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.

- `uw-0551` Teledyne RDI OS150 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0081` RDI VM-150 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Blue%20Heron" target="_blank" rel="noopener">source</a>
- `uw-0705` Teledyne RDI Sentinel V RT SV500 (unknown, as of 2026-11-30) <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">source</a>

### 7. F.G. Walton Smith (`MV-0309`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.

- `uw-0554` Teledyne RDI WH600 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0555` Teledyne RDI OS75 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0096` RDI BB-600 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/F.G.%20Walton%20Smith" target="_blank" rel="noopener">source</a>
- `uw-0708` Teledyne RDI WM-1200 (unknown, as of 2026-11-30) <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">source</a>

### 8. Henry B. Bigelow (`MV-0403`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current. Henry B. Bigelow: 2018 OMAO sheet lists Ocean Surveyor 75 kHz; UH table lists OS150.

- `uw-0565` Teledyne RDI OS150 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0739` Teledyne RDI Ocean Surveyor 75 kHz (current, as of 2026-12-05) <a href="https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf" target="_blank" rel="noopener">source</a>

### 9. Hugh R. Sharp (`MV-0423`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.

- `uw-0568` Teledyne RDI WH300 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0121` RDI WRG-600 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Hugh%20R.%20Sharp" target="_blank" rel="noopener">source</a>
- `uw-0709` Teledyne RDI WM-600 (unknown, as of 2026-11-30) <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">source</a>

### 10. Kilo Moana (`MV-0524`) / echosounder

Operator or MAC current multibeam list does not include every R2R multibeam model still flagged recent. R2R recency is by device type, not by model.

- `uw-0673` Kongsberg EM122 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/kilo-moana/" target="_blank" rel="noopener">source</a>
- `uw-0674` Kongsberg EM710 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/kilo-moana/" target="_blank" rel="noopener">source</a>
- `uw-0172` Kongsberg EM1002 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Kilo%20Moana" target="_blank" rel="noopener">source</a>
- `uw-0173` Kongsberg EM120 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Kilo%20Moana" target="_blank" rel="noopener">source</a>

### 11. Marcus G Langseth (`MV-0600`) / echosounder

Operator or MAC current multibeam list does not include every R2R multibeam model still flagged recent. R2R recency is by device type, not by model.

- `uw-0695` Kongsberg EM122 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/marcus-g-langseth/" target="_blank" rel="noopener">source</a>
- `uw-0206` Kongsberg EM120 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Marcus%20G.%20Langseth" target="_blank" rel="noopener">source</a>

### 12. Marcus G Langseth (`MV-0600`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.

- `uw-0575` Teledyne RDI OS75 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0191` RDI VM-150 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Marcus%20G.%20Langseth" target="_blank" rel="noopener">source</a>
- `uw-0696` Teledyne RDI 75 kHz (current, as of 2026-12-05) <a href="https://www.unols.org/sites/default/files/2026-01/2025_msroc_early_career_workshop_-_ldeo_office_of_marine_operations_-_rv_marcus_g._langseth_1.pdf" target="_blank" rel="noopener">source</a>

### 13. Neil Armstrong (`MV-0690`) / echosounder

Operator or MAC current multibeam list does not include every R2R multibeam model still flagged recent. R2R recency is by device type, not by model.

- `uw-0656` Kongsberg EM124 (current, as of 2026-12-05) <a href="https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/" target="_blank" rel="noopener">source</a>
- `uw-0657` Kongsberg EM712 (current, as of 2026-12-05) <a href="https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/" target="_blank" rel="noopener">source</a>
- `uw-0664` Kongsberg EM124 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/neil-armstrong/" target="_blank" rel="noopener">source</a>
- `uw-0665` Kongsberg EM712 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/neil-armstrong/" target="_blank" rel="noopener">source</a>
- `uw-0236` Kongsberg EM122 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Neil%20Armstrong" target="_blank" rel="noopener">source</a>
- `uw-0238` Kongsberg EM710 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Neil%20Armstrong" target="_blank" rel="noopener">source</a>

### 14. Robert Gordon Sproul (`MV-0890`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.

- `uw-0610` Teledyne RDI NB300 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0287` RDI VM-150 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Robert%20Gordon%20Sproul" target="_blank" rel="noopener">source</a>
- `uw-0288` RDI VM-300 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Robert%20Gordon%20Sproul" target="_blank" rel="noopener">source</a>

### 15. Roger Revelle (`MV-0893`) / echosounder

Operator or MAC current multibeam list does not include every R2R multibeam model still flagged recent. R2R recency is by device type, not by model.

- `uw-0678` Kongsberg EM124 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/roger-revelle/" target="_blank" rel="noopener">source</a>
- `uw-0679` Kongsberg EM712 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/roger-revelle/" target="_blank" rel="noopener">source</a>
- `uw-0349` Kongsberg EM120 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Roger%20Revelle" target="_blank" rel="noopener">source</a>
- `uw-0350` Kongsberg EM122 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Roger%20Revelle" target="_blank" rel="noopener">source</a>
- `uw-0353` SeaBeam 2112 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Roger%20Revelle" target="_blank" rel="noopener">source</a>

### 16. Roger Revelle (`MV-0893`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.

- `uw-0613` Teledyne RDI OS150 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0614` Teledyne RDI OS75 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0314` RDI VM-150 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Roger%20Revelle" target="_blank" rel="noopener">source</a>

### 17. Sally Ride (`MV-0913`) / echosounder

Operator or MAC current multibeam list does not include every R2R multibeam model still flagged recent. R2R recency is by device type, not by model.

- `uw-0681` Kongsberg EM124 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/sally-ride/" target="_blank" rel="noopener">source</a>
- `uw-0682` Kongsberg EM712 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/sally-ride/" target="_blank" rel="noopener">source</a>
- `uw-0398` Kongsberg EM122 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Sally%20Ride" target="_blank" rel="noopener">source</a>

### 18. Savannah (`MV-0923`) / data_acquisition

Savannah NOAA SCS version strings disagree (operator page has no version, manual 4.6, MFP 4.9.1.4369).

- `uw-0690` NOAA SCS (current, as of 2026-12-05) <a href="https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/" target="_blank" rel="noopener">source</a>
- `uw-0693` NOAA SCS 4.6 (current, as of 2026-12-05) <a href="https://www.skio.uga.edu/wp-content/uploads/2026/04/RV-Savannah-CruisePlanningManual_v4.0_FINAL.pdf" target="_blank" rel="noopener">source</a>
- `uw-0711` NOAA SCS 4.9.1.4369 (current, as of 2026-11-30) <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">source</a>

### 19. Savannah (`MV-0923`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current. Savannah ADCP frequencies disagree across UH (WH1200 with secondary WH300), the operator page (300 and 1200 kHz), MFP (WH300 and WH600), and the cruise-planning manual (300 or 600 kHz in the well).

- `uw-0629` Teledyne RDI WH1200 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0630` Teledyne RDI WH300 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0418` RDI VM-300 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Savannah" target="_blank" rel="noopener">source</a>
- `uw-0687` Teledyne RDI 300 kHz (current, as of 2026-12-05) <a href="https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/" target="_blank" rel="noopener">source</a>
- `uw-0688` Teledyne RDI 1200 kHz (current, as of 2026-12-05) <a href="https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/" target="_blank" rel="noopener">source</a>
- `uw-0710` Teledyne RDI WH600 (unknown, as of 2026-11-30) <a href="https://mfp.us/framework/public/equipmentinventory" target="_blank" rel="noopener">source</a>
- `uw-0419` RDI WM-300 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Savannah" target="_blank" rel="noopener">source</a>
- `uw-0694` Teledyne RDI Workhorse 300 or 600 kHz (unknown, as of 2026-12-05) <a href="https://www.skio.uga.edu/wp-content/uploads/2026/04/RV-Savannah-CruisePlanningManual_v4.0_FINAL.pdf" target="_blank" rel="noopener">source</a>

### 20. Sikuliaq (`MV-0988`) / echosounder

Operator or MAC current multibeam list does not include every R2R multibeam model still flagged recent. R2R recency is by device type, not by model.

- `uw-0700` Kongsberg EM304 MKII (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/sikuliaq/" target="_blank" rel="noopener">source</a>
- `uw-0701` Kongsberg EM710 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/sikuliaq/" target="_blank" rel="noopener">source</a>
- `uw-0469` Kongsberg EM2042 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Sikuliaq" target="_blank" rel="noopener">source</a>
- `uw-0470` Kongsberg EM302 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Sikuliaq" target="_blank" rel="noopener">source</a>

### 21. Sikuliaq (`MV-0988`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.

- `uw-0633` Teledyne RDI OS150 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0634` Teledyne RDI OS75 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0447` RDI OS-38 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Sikuliaq" target="_blank" rel="noopener">source</a>
- `uw-0449` RDI WM-300 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Sikuliaq" target="_blank" rel="noopener">source</a>

### 22. Thomas G. Thompson (`MV-1063`) / echosounder

Thomas G. Thompson: MAC sonar field still lists EM302 while the December 2025 SAT report describes a new EM124. Operator or MAC current multibeam list does not include every R2R multibeam model still flagged recent. R2R recency is by device type, not by model.

- `uw-0523` Kongsberg EM302 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Thomas%20G.%20Thompson" target="_blank" rel="noopener">source</a>
- `uw-0702` Kongsberg EM302 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/thomas-g-thompson/" target="_blank" rel="noopener">source</a>
- `uw-0521` Kongsberg EM124 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Thomas%20G.%20Thompson" target="_blank" rel="noopener">source</a>
- `uw-0703` Kongsberg EM124 (current, as of 2026-12-05) <a href="https://mac.unols.org/ship/thomas-g-thompson/" target="_blank" rel="noopener">source</a>
- `uw-0520` Atlas Hydrosweep DS (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Thomas%20G.%20Thompson" target="_blank" rel="noopener">source</a>
- `uw-0522` Kongsberg EM300 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Thomas%20G.%20Thompson" target="_blank" rel="noopener">source</a>

### 23. Thomas G. Thompson (`MV-1063`) / hull_adcp

UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.

- `uw-0637` Teledyne RDI OS75 (current, as of 2026-12-03) <a href="https://currents.soest.hawaii.edu/uhdas_fromships_static.html" target="_blank" rel="noopener">source</a>
- `uw-0492` RDI OS-150 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Thomas%20G.%20Thompson" target="_blank" rel="noopener">source</a>
- `uw-0494` RDI WM-300 (current, as of 2026-12-01) <a href="https://www.rvdata.us/search/vessel/Thomas%20G.%20Thompson" target="_blank" rel="noopener">source</a>

## Assumptions to confirm

1. Current fleet membership is `data/fleet_memberships.json` (15 UNOLS-scheduled Academic Research Fleet ships) plus the 15 NOAA OMAO ships in the 2026-11-28 NOAA cleanup. Healy, Taani, Rachel Carson (UW), Point Sur, and retired UNOLS hulls are out of this stage.
2. R2R `last_seen` / `recency` is the year of the device type, not of that make and model. A historical transducer can stay `recent` if any ADCP fileset exists in 2023 or later. That is why many R2R extra models are in the conflict list rather than treated as current.
3. UH table codes WH300 / OS75 are treated as the same family as R2R WM-300 / OS-75. NB300 versus VM-300 is not merged.
4. Magnetometers in R2R (SeaSPY, G-882) are listed with permanence unconfirmed. Stage B should show them only if the owner wants towed or portable units, or if a source says permanently installed.
5. NOAA SCS is recorded when a characteristics sheet names SCS, or when the OMAO page links SCSShore. Version strings are copied when printed and are not assumed current.
6. OpenRVDAS is documented at <a href="https://openrvdas.org/" target="_blank" rel="noopener">openrvdas.org</a> but that site does not name these ships. It is not assigned to Scripps or any other operator in this file.
7. WHOI Calliope / Athena / dsLogCsv, BIOS METOC, Miami VIDS, and similar R2R `acqsys` rows are kept as data-acquisition candidates. They can coexist with UHDAS.
8. Rainier Reson 7125 rows are launch systems on the characteristics sheet. Confirm before showing them as hull sensors.
9. Dated NOAA sheets (2013-2018) are kept as sourced evidence with medium or low confidence. They are not treated as 2026 installs.
10. LDEO operator pages returned 404 on 2026-12-05. Langseth sensors come from MAC, R2R, and the December 2025 UNOLS workshop PDF.
11. The LUMCON Pelican operator page returned HTTP 403 on 2026-12-05. Pelican sensors in this file are UH, R2R, and earlier capability notes only.

## Proposed Stage B display

Keep this review file out of the live pages until the owner accepts rows. Then:

1. **Vessel page: Underway systems.** A new section below the existing Equipment block (or as the first Equipment card), using Bootstrap 5.3 body tokens so Light/Dark follow `data-bs-theme`: `bg-body`, `text-body`, `text-body-secondary`, `border`, `table`, `table-striped`. No custom colors. Heading: Underway systems. One subsection per category that has a current accepted row. Each instrument is a definition list or a compact table: system, make, model, notes, as-of, source link with `target="_blank"` `rel="noopener"`. Unknown stays the word Unknown. Do not print a hyphen in place of a missing model.
2. **Historical.** A short Historical line, the same pattern as the hull ADCP historical note, only when `status` is historical.
3. **Conflicts.** Until the owner picks a value, Stage B should not guess. Either hide the category or show both sourced lines under a Needs review note on an internal preview, not on the public page.
4. **Hull ADCP.** Stage B can keep the existing `#eq-adcp` UH-first block and add the other underway categories beside it, or fold ADCP into the new section. Do not fork two ADCP truths.
5. **Equipment search.** Optional filter chips that reuse existing category keys (`adcp`, `met_package`, `underway_seawater`, `multibeam`, `gravimeter`, `magnetometer`) plus a new `data_acquisition` key if the owner wants SCS/UHDAS/OpenRVDAS as a filter. AND across categories, same as today. Do not infer a CTD rosette from a TSG.
6. **Theme.** Use Bootstrap CSS variables (`--bs-body-color`, `--bs-border-color`, `--bs-tertiary-bg`) rather than hex. The existing theme tests already require sourced-spec contrast on Atlantis; the new section should pass the same Light/Dark check.

Stage A does not implement any of that.

