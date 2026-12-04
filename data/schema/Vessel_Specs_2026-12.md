# Vessel specifications, proposal (December 2026)

Schema id `rv-vessel-specs/2026-12`. Status: proposal, written 2026-12-04.

This file and `data/schema/vessel_specs_sample.json` are a field design. They do not change `data/vessels.json`, `data/vessel_extra.json`, `data/vessel_status.json`, or any page. No ship record was updated from these sources.

The populated sample is R/V Atlantis, directory id `MV-0112`. Every converted number in the sample is recomputed by `tests/vessel_specs_test.mjs` from the factors below.

## Big Kahuna

Big Kahuna is the fictitious Core profile demo. Its id is `DEMO-KAHUNA` in `assets/core_profile_demo.js`. The operator page and `embed-demo.html` describe it as demo data. It has no row in `data/vessels.json`. None of its demo numbers are used here.

Atlantis is a real directory ship and is named in both UNOLS specification PDFs, in the UNOLS cruise-planning table, and in the R2R vessel API.

## Patterns already in the repository

`data/vessels.json` stores a short directory record. On Atlantis the relevant values, read from that file on 2026-12-04, are `len` 83.5 (a JSON number, metres), `gt` `"3200"` (a string), `berths` `"37"` (a string), `hull` `"AGOR-25"`, `cs` `"KAQP"`, and `built` `"1997"`. `vessel.html` prints those in the Identity and specs card: length with an `m` suffix, gross tonnage, and science berths.

`data/vessel_extra.json` stores longer facts as `specs` entries `{label, value, source_url}` and an optional `note`. `vessel.html` prints that list under More specifications, with the source link beside the value. Atlantis already has two of those rows, Max speed and Max draft, both cited to the R2R vessel page.

The Core profile (`data/schema/Core_Profile_2026-11-30.md`, `assets/core_profile.js`) uses snake_case names with a unit suffix: `loa_m`, `beam_m`, `draft_m`, `displacement_t`, `gross_tonnage_itc`, `speed_cruise_kn`, `speed_max_kn`, `range_nm`, `endurance_days`, `science_berths`, `crew_berths`, `bow_thruster_hp`, `shaft_hp`. The form stores one number already in that unit. `assets/core_profile.js` also has `ice_class`. The 2026-11-30 markdown table does not list `ice_class`.

`data/schema/Vans_2026-12.md` keeps the published words when a conversion would be a guess, and uses null when the page is silent. `data/schema/Registry_Field_Updates_2026-11-27.md` keeps two sourced figures when they disagree.

This proposal uses the same snake_case names where the meaning matches a Core key. It adds a `readings` list so the published number and unit sit beside the converted value. That is the extra-spec triple (label, value, source URL) plus the unit and the factor.

## How a value is stored

A reading has `source`, `source_url`, `label`, and `published_text`. A numeric reading also has `published_number`, `published_unit`, `factor`, `si_value`, and `si_unit`. Counts and speeds that are already in knots have no factor. A cell that is a dash is `blank: true`. A dash is an empty cell. It is stored as a dash and it is not stored as zero.

`si_value` on the field is filled only when every usable reading is a whole-ship figure, none is marked `assumed`, none has a `part`, and the converted values are identical. Fridge and freezer areas share a field and stay on their own readings. Two crane ranges stay on their own readings. A `10K` winch length is marked `assumed` and does not become the field value.

Converted quantities are JSON strings of decimal digits. Counts that come through as whole numbers are the same kind of string (`"60"`, `"3304"`) so the test compares them without binary floats.

## Factors and rounding

| Quantity | Factor stored on the sample | Notes |
| --- | --- | --- |
| foot to metre | `0.3048` | International foot. 1 inch = `0.0254` m |
| square foot to square metre | `0.09290304` | `0.3048` squared |
| cubic foot to cubic metre | `0.028316846592` | `0.3048` cubed |
| long ton to metric tonne | `1.0160469` | The factor named for this proposal |
| nautical mile to kilometre | `1.852` | International nautical mile |
| US liquid gallon to cubic metre | `0.003785411784` | 231 cubic inches |
| pound mass to kilogram | `0.45359237` | Avoirdupois pound |
| pound-force to kilonewton | `0.0044482216152605` | `4.4482216152605` N, divided by 1000 |
| mechanical horsepower to kilowatt | `0.74569987158227022` | `550 * 0.3048 * 4.4482216152605 / 1000` |
| metre per second to knot | `3600/1852` | 1 knot = 1852 m / 3600 s |

Rounding is half up (away from zero on a tie). Places: metres 3, square metres 2, cubic metres and cubic metres per day 3, tonnes 3, kilometres 2, knots converted from m/s 2, kilowatts 3, kilonewtons 3, kilograms 3.

A factor of `1` is copied as published. Knots that a sheet already prints in knots stay in knots. Speed is kept in knots because that is the unit on the UNOLS sheets, the NOAA fliers, the NOAA ship pages, and the Core profile.

Gross tonnage (ITC) is dimensionless. Footnote 1 on the 2015 UNOLS sheet says ITC is the International Tonnage Convention. It is a separate field from displacement.

## What each source publishes

### UNOLS `specs.pdf`

<https://www.unols.org/sites/default/files/specs.pdf>

One page, titled UNOLS SHIP SPECIFICATIONS. The page prints no date. The PDF `CreationDate` is 5 July 2002 (`D:20020705100735`). The file was produced from `specs.xls`.

Columns, in order:

| Column | Unit |
| --- | --- |
| LOA | ft |
| DRAFT | ft |
| SCIENCE BERTHS | count |
| RANGE | nm |
| Endurance | days |
| SPEED | knots |
| LAB SPACE | sq ft |
| WORK DECK AREA | sq ft |

The Atlantis row has one number in each of those columns, in that order: 274, 17, 37, 11300, 60, 12, 3890, 3500. The sample uses that row.

Other rows on the same page omit cells. Knorr's row ends after the lab figure. Kilo Moana's remaining numbers are one text run, so a missing cell would shift the rest. Those rows are not used.

The 2002 sheet has a single SPEED column and a single DRAFT column. It does not say cruise, maximum, amidships, or maximum draft. Those numbers have their own fields: `speed_unlabeled_kn` and `draft_unlabeled_m`.

### UNOLS `VesselSpecs_18Aug15.pdf`

<https://www.unols.org/sites/default/files/VesselSpecs_18Aug15.pdf>

Twenty pages. The page header says Updated 08/18/15. The PDF title is `VesselSpecs 18Aug15.xlsx`. The same row labels repeat for each class group. Page 1 names Atlantis, Langseth, Revelle, Sikuliaq, and Thompson under Globals.

| Label on the sheet | Unit cell |
| --- | --- |
| Length (overall) | ft |
| Length (waterline) | ft |
| Beam | ft |
| Draft @ amidships | ft |
| Hull Depth @ amidships | ft |
| Regulatory Tonnage | GT ITC |
| Displacement (Full Load) | LT |
| Main Lab | ft2 |
| Wet Lab | ft2 |
| Additional Labs | ft2 |
| Library/Conf Rm/Lounge | ft2 |
| Temperature controlled lab space | ft2 |
| Science Storage | ft2 |
| Sci Hazmat/chemical storage | ft2 |
| Aft Deck Areas | ft2 |
| CTD Staging Hanger | ft2 |
| Side Rail | ft |
| Freeboard | ft |
| Maximum Scientific Load | LT |
| 20ft Van Locations | number |
| Stern Ramp | yes/no |
| Removeable Bulwarks | none |
| Science + Mar Techs | # |
| Mobility impaired accessible | yes/no/#bunks |
| Crew | # |
| Berthing Van Option | # |
| Total | # |
| Cruise Speed | kts |
| Max Speed | kts |
| Range | nm |
| Endurance | days |
| Fuel Capacity | gallons |
| Fuel Consumption (avg est) | gal/day |
| Bow Thruster- type | type |
| Bow Thruster | hp |
| Main Propulsion - type | type |
| Main Propulsion | hp |
| URN: Below ICES 209 limits? | yes/no |
| Ice Class | class |
| Dynamic Positioning Certification | rating |
| A-frame Dimensions | H(ft) x W(ft) |
| A-frame Rating | SWT (lbf) |
| Starboard A-frame/J-frame | H(ft) x W(ft) |
| Rating (that frame) | SWT (lbf) |
| Aft Crane Reach | ft |
| Aft Crane(s) Lift | SWT (lbm) |
| Foredeck Crane | SWT (lbm) |
| Permanent Winches | # |
| Winch Wire type and length (four rows) | type, L (m) |
| Load Handling System (LHS) | yes/no |
| Met Instrumentation | text |
| Met Tower | yes/no |
| Retractable Centerboard | yes/no |
| ADCP(s) | kHz |
| Multibeam sonar | KHz |
| Echosounder(s) | kHz |
| Open Transducer well locations | yes/no/# |
| Work/Rescue boats | #/# |
| Fume Hoods | # |
| Science seawater system | pipe type |
| Seismic Air Compressors | #/scfm |
| Satellite Band | text |
| Telecommunications center | text |

Footnotes printed on the sheet:

1. ITC is "International Tonnage Convention".
2. Dependent on vessel speed. This footnote sits on the Range row.
3. Includes Fisheries Accoustics and Sub-bottom profilers. The sheet spells Accoustics. This sentence matches the Echosounder(s) row, which carries the same superscript 3.

The Displacement (Full Load) label also carries a superscript 3. The sheet does not give a second sentence for that mark. The echosounder sentence is not copied onto displacement. See assumptions.

The sheet spells Hanger and Removeable. The field names use `hangar` and `removable`. The stored label keeps the sheet spelling.

Science berths and marine-technician berths are one row, Science + Mar Techs. CTD staging and a hangar are one row, CTD Staging Hanger. The sample does not split either row.

Handling, winch, and science-fit rows are included so the sheet is complete. A later load can copy them onto the Core cards (`handling`, `cargo_cranes`, `winches`, `instruments`, `comms`). They are not new `vessels.json` columns.

### UNOLS cruise-planning table

<https://www.unols.org/vessel-schedules/cruise-planning-information/us-academic-research-fleet-cruise-planning-websites>

Fetched 2026-12-04. The page prints no date. The table columns are OPERATING INSTITUTION, SHIP, OWNER, and LENGTH (ft). Class headings are GLOBAL CLASS SHIPS, OCEAN/INTERMEDIATE CLASS SHIPS, REGIONAL CLASS SHIPS, and COASTAL/LOCAL CLASS SHIPS. There is no draft, berth, speed, or tonnage column.

Atlantis is in the global class. The length cell is 274. The owner cell is Navy. The operating institution is Woods Hole Oceanographic Institution.

### NOAA OMAO fliers

Six Characteristics and Capabilities fliers were read from the text layer:

| Ship | URL | Date printed on the flier |
| --- | --- | --- |
| Oscar Elton Sette | <https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Oscar%20Elton%20Sette%20-%20Final%2025FEB2014.pdf> | 12/6/2013 |
| Ronald H. Brown | <https://www.omao.noaa.gov/sites/default/files/documents/RB_Specifications_4-16-2015.pdf> | 4/16/2015 |
| Reuben Lasker | <https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Reuben%20Lasker%20-%20Final.pdf> | 1/31/2014 |
| Henry B. Bigelow | <https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf> | 3/14/2015 in the page text. The file name says 02JUL2018. The running header says NOAA Ship Bell M. Shimada. The ship block says Henry B. Bigelow, hull R225. |
| Ferdinand R. Hassler | <https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Ferdinand%20Hassler%20-%20Final%2010Jan2014.pdf> | 1/10/2014 |
| Oscar Dyson | <https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Oscar%20Dyson%20-%20Final.pdf> | 12/6/2013 |

Labels present on these fliers:

| Label | Unit as printed |
| --- | --- |
| Hull Number | text, for example R335 or S-250 |
| Call Sign | text |
| Home Port | text |
| Marine Operations Center | text |
| Port Office | text |
| Regular Area of Operations | text |
| General Classification | text |
| Designer | text |
| Builder | text |
| Launched | date as printed |
| Delivered | date as printed |
| Commissioned | date as printed |
| Length (LOA) | ft. Brown also prints metres in parentheses |
| Breadth (moulded) | ft. Brown also prints metres |
| Draft, Maximum | ft. Dyson and Bigelow also print a centreboard draft |
| Depth to Main Deck | ft. The Dyson text layer has the label and no number beside it |
| Hull Description | text |
| Displacement | tons, metric tons, or Met. Tons. The word changes by ship |
| Emergency Speed | knots, KTS, or knots |
| Cruising Speed | knots, KTS, or knots |
| Range | nm or NM |
| Endurance | days |
| Endurance Constraint | text, for example Food |
| Compliment - Maximum | the flier spelling |
| Commissioned Officers/Mates | count |
| Engineers, Licensed | count |
| Engineer, Unlicensed | count |
| Deck | count |
| Survey | count |
| Stewards | count |
| Electronic Technicians | count |
| USPHS Medical Officer | count. Absent from the Hassler text layer |
| Physical Scientist | count. Present on the Hassler flier only, among these six |
| Total Crew | count |
| Scientists | count |
| Single Staterooms | count |
| Double Staterooms | count |
| Other Staterooms | text. Sette prints "1 four, 1 six" |
| Total Berths | count |
| Medical Facilities | sentence |
| Food Service Seating Capacity | counts by mess room. Room names differ |

The fliers also publish navigational equipment, scientific systems, a scientific computer feed, deck machinery, and a boats table. Room-by-room laboratory areas appear on some ships (Lasker and Dyson print ft2 for named rooms) and the room names are not a shared list. Those blocks belong on Core equipment cards when they are copied. This proposal does not add a NOAA `lab_main_m2`.

The fliers publish a contact block: phones, ship email, and in-port and at-sea numbers. The ship pages name a commanding officer. Those are left out of this field set. The Core profile already excludes personnel names, phone numbers, and email addresses.

The label on the flier is Call Sign. These six fliers do not use the label Call Letters.

### NOAA ship pages

Fetched 2026-12-04. The Specifications block on these pages is the same set of labels:

| Page | Type of Ship | Hull Number | Length | Range | Endurance | Speed |
| --- | --- | --- | --- | --- | --- | --- |
| [Oscar Elton Sette](https://www.omao.noaa.gov/marine-operations/ships/oscar-elton-sette) | Oceanographic | R335 | 224.00 ft | 17487 nautical miles | 60 days | 10.00 knots |
| [Ronald H. Brown](https://www.omao.noaa.gov/marine-operations/ships/ronald-h-brown) | Oceanographic | R104 | 274.00 ft | 11300 nautical miles | 60 days | 11.00 knots |
| [Reuben Lasker](https://www.omao.noaa.gov/marine-operations/ships/reuben-lasker) | Fisheries | R228 | 208.70 ft | 12000 nautical miles | 40 days | 12.00 knots |
| [Okeanos Explorer](https://www.omao.noaa.gov/marine-operations/ships/okeanos-explorer) | Oceanographic | R337 | 224.00 ft | 9600 nautical miles | 40 days | 10.00 knots |

Each block ends with Additional Specs: SCSShore. The block does not include breadth, draft, displacement, call sign, builder, or complement.

On these four pages, Speed matches the flier's Cruising Speed (Sette 10, Brown 11, Lasker 12) and does not match Emergency Speed (Sette 11, Brown 15, Lasker 14). A ship-page Speed reading belongs on `speed_cruise_kn`, with the page's own label kept on the reading. The four speeds are in the table above. They are not copied onto Atlantis. Okeanos Explorer was checked for the page shape only. Its flier was not part of this set, so its Speed is not given a cruise reading here.

The Sette flier says General Classification: Fishery Research Vessel. The Sette page says Type of Ship: Oceanographic. Both strings are kept when that ship is filled in. The sample does not pick one.

The Sette About paragraph says the ship was built by VT Halter Marine, Inc. and commissioned on January 23, 2003. The flier says Builder: Halter Marine, Inc., Moss Point, MS, Delivered: June 5, 1992, and Commissioned: Jan 23, 2003. The paragraph and the labeled lines stay separate readings.

### R2R

Metadata requirements, fetched 2026-12-04: <https://www.rvdata.us/about/technical-details/metadata>

Vessel attributes on that page:

| Attribute | Example on that page | Unit in the Notes column |
| --- | --- | --- |
| Name | Neil Armstrong | |
| Type | R/V | controlled vocabulary |
| Prefix | AR | cruise ids |
| Operator | WHOI | |
| Owner | ONR | |
| ICES Code | 33VB | |
| Designation | AGOR-27 | typically military-owned vessels |
| MMSI# | 338767000 | |
| Radio Sign | WARL | |
| IMO# | 9688946 | |
| Length | 72.5 | m |
| Max Speed | 7.0 | m/s |
| Max Draft | 4.6 | m |

The vessel API is <https://service.rvdata.us/api/vessel/>. The response on 2026-12-04 had status 200 and 45 vessel objects. Besides the metadata attributes, each object can include `unols_class`, `unols_code`, `unols_id`, `is_active`, operator and owner ids, and a keyword blob. `unols_class` is not in the metadata table. The sample keeps it because the API publishes it and `data/vessel_status.json` already has `unols_class` (Atlantis is `G`, which matches the API).

The Atlantis page <https://www.rvdata.us/search/vessel/Atlantis> is a cruise list. It does not print length, draft, or speed. The numbers come from the API, and the units come from the metadata page. The existing Atlantis extra rows cite the vessel page and note "R2R max speed 7.7 m/s" and "R2R max draft, metres". This proposal cites the API for the number and the metadata page for the unit.

The metadata table does not contain a licence sentence. `tools/r2r_import.py` describes this catalog as CC0. That licence text was not opened again for this proposal.

Atlantis API values used here: `length` 83.5, `max_draft` 5, `max_speed` 7.7, `designation` AGOR-25, `call_sign` KAQP, `unols_class` G. The same object has `owner_id` `mil.navy` and `owner_name` "Woods Hole Oceanographic Institution". Those two owner fields disagree. Neither is stored as a spec value.

Identity fields that already live on the directory (`imo`, `mmsi`, `cs`, operator, owner) are mapped and are not given a second copy, except `call_sign` and `designation`, because the NOAA and R2R labels are part of the spec cards.

## Field list

| Field | Type | Unit | Definition | Published by | Maps to |
| --- | --- | --- | --- | --- | --- |
| `loa_m` | decimal | m | Length overall. UNOLS 2015 label Length (overall), in feet and inches. UNOLS 2002 column LOA (ft). Cruise-planning column LENGTH (ft). NOAA flier label Length (LOA), in feet; some fliers also print metres. R2R metadata attribute Length (m). | UNOLS, NOAA, R2R | vessels.json len; core loa_m; vessel_extra labels Length and Length overall |
| `lwl_m` | decimal | m | Length on the waterline. UNOLS 2015 label Length (waterline), in feet and inches. Not on the 2002 sheet, the cruise-planning table, the NOAA fliers, or the R2R vessel metadata. | UNOLS | none |
| `beam_m` | decimal | m | Beam as printed by UNOLS 2015, label Beam, in feet and inches. The sheet does not say moulded or maximum. Not the NOAA breadth field. | UNOLS | core beam_m |
| `breadth_moulded_m` | decimal | m | NOAA flier label Breadth (moulded), in feet. Moulded breadth, not a synonym of the UNOLS beam cell. | NOAA | none |
| `draft_amidships_m` | decimal | m | UNOLS 2015 label Draft @ amidships, in feet and inches. Not filled from a column that only says Draft, and not filled from a maximum draft. | UNOLS | candidate for core draft_m (core calls that navigational draft); not automatic |
| `draft_unlabeled_m` | decimal | m | UNOLS 2002 column DRAFT (ft). The header does not say amidships or maximum. | UNOLS | candidate for core draft_m; not automatic, and not the same cell as Draft @ amidships |
| `draft_max_m` | decimal | m | Maximum draft. NOAA flier label Draft, Maximum, in feet (some fliers also print a centreboard draft). R2R metadata attribute Max Draft (m). | NOAA, R2R | vessel_extra label Max draft; candidate for core draft_m only when the source says navigational draft |
| `hull_depth_m` | decimal | m | UNOLS 2015 label Hull Depth @ amidships, in feet and inches. | UNOLS | none |
| `depth_main_deck_m` | decimal | m | NOAA flier label Depth to Main Deck, in feet. Not the same label as UNOLS hull depth. | NOAA | none |
| `freeboard_m` | decimal | m | UNOLS 2015 label Freeboard, in feet. | UNOLS | none |
| `side_rail_m` | decimal | m | UNOLS 2015 label Side Rail, in feet. | UNOLS | none |
| `gross_tonnage_itc` | integer | none | ITC gross tonnage. UNOLS 2015 unit cell GT ITC. Footnote 1: ITC is International Tonnage Convention. Dimensionless. Not a mass, and not displacement. | UNOLS | vessels.json gt; core gross_tonnage_itc. Do not overwrite gt when the stored figure differs. |
| `displacement_t` | decimal | t | Full-load displacement in metric tonnes. UNOLS 2015 label Displacement (Full Load), unit LT (long tons). NOAA fliers print Displacement in tons, metric tons, or Met. Tons. Convert long tons with 1.0160469. Convert an explicit metric figure with factor 1. Do not convert a bare tons figure. | UNOLS, NOAA | core displacement_t. Never copy this into vessels.json gt. |
| `max_science_load_t` | decimal | t | UNOLS 2015 label Maximum Scientific Load, unit LT. | UNOLS | none |
| `lab_main_m2` | decimal | m2 | UNOLS 2015 label Main Lab, unit ft2. | UNOLS | core labs card area_m2, one card, not a directory column |
| `lab_wet_m2` | decimal | m2 | UNOLS 2015 label Wet Lab, unit ft2. | UNOLS | core labs card area_m2 |
| `lab_additional_m2` | decimal | m2 | UNOLS 2015 label Additional Labs, unit ft2. The sheet does not name the rooms inside this total. | UNOLS | core labs cards only if a later source names the rooms |
| `lab_library_m2` | decimal | m2 | UNOLS 2015 label Library/Conf Rm/Lounge, unit ft2. | UNOLS | none |
| `lab_temperature_controlled_m2` | decimal | m2 | UNOLS 2015 label Temperature controlled lab space, unit ft2. A cell can list a fridge and a freezer. Parts are not summed. | UNOLS | core labs cards if a later source describes the rooms |
| `lab_space_m2` | decimal | m2 | UNOLS 2002 column LAB SPACE (sq ft). One number for the ship. Not the sum of the 2015 room rows. | UNOLS | none |
| `science_storage_m2` | decimal | m2 | UNOLS 2015 label Science Storage, unit ft2. Some ships print words instead of a number; only a number is converted. | UNOLS | none |
| `hazmat_storage_m2` | decimal | m2 | Area portion of UNOLS 2015 Sci Hazmat/chemical storage. The unit cell is ft2. The Atlantis cell also prints a cubic-foot volume, stored on hazmat_storage_m3. | UNOLS | none |
| `hazmat_storage_m3` | decimal | m3 | Volume printed in parentheses in the UNOLS 2015 hazmat cell, unit ft3, when the cell includes one. | UNOLS | none |
| `aft_deck_m2` | decimal | m2 | UNOLS 2015 label Aft Deck Areas, unit ft2. | UNOLS | core work_decks card area_m2 |
| `work_deck_m2` | decimal | m2 | UNOLS 2002 column WORK DECK AREA (sq ft). Not treated as the same cell as Aft Deck Areas. | UNOLS | core work_decks card area_m2 only as its own card, not merged with aft_deck_m2 |
| `ctd_staging_hangar_m2` | decimal | m2 | UNOLS 2015 label CTD Staging Hanger, unit ft2. One cell. The sheet spells Hanger. It does not publish a separate CTD staging area and a separate hangar area. | UNOLS | none |
| `van_locations_20ft` | integer | count | UNOLS 2015 label 20ft Van Locations, unit number. A range such as 2-4 stays text and is not converted to one count. | UNOLS | candidate for core van_positions |
| `stern_ramp` | string | none | UNOLS 2015 label Stern Ramp, unit yes/no. | UNOLS | none |
| `removable_bulwarks` | string | none | UNOLS 2015 label Removeable Bulwarks (sheet spelling). Free text, for example 100% or a side description. No unit cell. | UNOLS | none |
| `science_berths` | integer | count | UNOLS 2002 column SCIENCE BERTHS. The 2015 sheet does not publish a science-only berth count. | UNOLS | vessels.json berths; core science_berths |
| `berths_science_martech` | integer | count | UNOLS 2015 label Science + Mar Techs, under Berths. Science berths and marine-technician berths are one count. Not a NOAA scientist complement. | UNOLS | none. Do not copy into vessels.json berths. |
| `crew_berths` | integer | count | UNOLS 2015 label Crew, under Berths, unit #. A berth count, not a NOAA crew complement. | UNOLS | core crew_berths |
| `berths_accessible` | string | none | UNOLS 2015 label Mobility impaired accessible, unit yes/no/#bunks. | UNOLS | none |
| `berthing_van` | string | none | UNOLS 2015 label Berthing Van Option. Values on the sheet include no and yes/1. The unit cell is #. | UNOLS | none |
| `berths_total` | integer | count | Total berths. UNOLS 2015 label Total, under Berths. NOAA flier label Total Berths. Same words, separate readings, no silent merge when both exist. | UNOLS, NOAA | none |
| `staterooms_single` | integer | count | NOAA flier label Single Staterooms, under Berthing. | NOAA | none |
| `staterooms_double` | integer | count | NOAA flier label Double Staterooms, under Berthing. | NOAA | none |
| `staterooms_other` | string | none | NOAA flier label Other Staterooms. The Sette flier prints 1 four, 1 six, so this stays text. | NOAA | none |
| `officers_mates` | integer | count | NOAA flier label Commissioned Officers/Mates, under Compliment - Maximum (flier spelling). | NOAA | none |
| `engineers_licensed` | integer | count | NOAA flier label Engineers, Licensed. | NOAA | none |
| `engineers_unlicensed` | integer | count | NOAA flier label Engineer, Unlicensed. | NOAA | none |
| `complement_deck` | integer | count | NOAA flier label Deck, under the maximum complement block. | NOAA | none |
| `complement_survey` | integer | count | NOAA flier label Survey, under the maximum complement block. | NOAA | none |
| `complement_stewards` | integer | count | NOAA flier label Stewards, under the maximum complement block. | NOAA | none |
| `complement_et` | integer | count | NOAA flier label Electronic Technicians, under the maximum complement block. | NOAA | none |
| `complement_usphs` | integer | count | NOAA flier label USPHS Medical Officer. Present on the Sette, Brown, Lasker, Dyson, and Bigelow text layers. Not present on the Hassler text layer. | NOAA | none |
| `complement_physical_scientist` | integer | count | NOAA flier label Physical Scientist. Printed on the Hassler flier. Not a line on the other five fliers checked. | NOAA | none |
| `crew_complement` | integer | count | NOAA flier label Total Crew, under Compliment - Maximum. A person count, not UNOLS crew berths. | NOAA | candidate for core crew; not core crew_berths |
| `scientists_max` | integer | count | NOAA flier label Scientists, under Compliment - Maximum. Not UNOLS science berths and not Science + Mar Techs. | NOAA | none. Do not copy into vessels.json berths. |
| `speed_cruise_kn` | decimal | kn | Cruising speed in knots. UNOLS 2015 label Cruise Speed, unit kts. NOAA flier label Cruising Speed. The NOAA ship page label is Speed; on the four pages checked it matched Cruising Speed and not Emergency Speed. Knots are kept. | UNOLS, NOAA | core speed_cruise_kn |
| `speed_max_kn` | decimal | kn | Maximum speed in knots. UNOLS 2015 label Max Speed, unit kts. R2R metadata attribute Max Speed (m/s), converted with 3600/1852. NOAA publishes Emergency Speed, which is a different field. | UNOLS, R2R | core speed_max_kn; vessel_extra label Max speed |
| `speed_emergency_kn` | decimal | kn | NOAA flier label Emergency Speed. Not used as maximum speed. | NOAA | none |
| `speed_unlabeled_kn` | decimal | kn | UNOLS 2002 column SPEED (knots). The header does not say cruise, maximum, or emergency. | UNOLS | none. Do not copy into speed_cruise_kn or speed_max_kn. |
| `range_km` | decimal | km | Range in kilometres. UNOLS 2015 label Range, unit nm, footnote 2 Dependent on vessel speed. Some 2015 cells also print a speed in the cell. UNOLS 2002 column RANGE (nm). NOAA flier label Range (nm). The NOAA ship page says nautical miles and does not name a speed. | UNOLS, NOAA | core range_nm, which stays in nautical miles until a later change. This proposal's stored unit is km. |
| `range_condition` | string | none | Speed or other limit printed for the range. For Atlantis the 2015 cell has no speed; the sheet footnote is stored so the limit is not invented as cruise speed. | UNOLS, NOAA | none |
| `endurance_days` | decimal | days | Endurance in days. UNOLS 2015 label Endurance. UNOLS 2002 column Endurance (days). NOAA flier label Endurance (days). NOAA ship page label Endurance. | UNOLS, NOAA | core endurance_days |
| `endurance_limited_by` | string | none | What limits endurance, when a source says so. UNOLS 2015 writes it in the Endurance cell for some ships. NOAA flier label Endurance Constraint. Core key endurance_limited_by. | UNOLS, NOAA | core endurance_limited_by |
| `fuel_capacity_m3` | decimal | m3 | UNOLS 2015 label Fuel Capacity, unit gallons. Read as US liquid gallons. | UNOLS | none |
| `fuel_use_m3_per_day` | decimal | m3/day | UNOLS 2015 label Fuel Consumption (avg est), unit gal/day. Read as US liquid gallons per day. | UNOLS | none |
| `bow_thruster_type` | string | none | UNOLS 2015 label Bow Thruster- type (sheet hyphenation), unit type. | UNOLS | core bow_thruster_type |
| `bow_thruster_kw` | decimal | kW | UNOLS 2015 label Bow Thruster, unit hp. Converted as mechanical horsepower, 550 ft-lbf/s. | UNOLS | core bow_thruster_hp, which stores horsepower. The published horsepower stays on the reading. |
| `propulsion_type` | string | none | UNOLS 2015 label Main Propulsion - type, unit type. | UNOLS | core propulsion_type |
| `propulsion_power_kw` | decimal | kW | UNOLS 2015 label Main Propulsion, unit hp. Atlantis prints 2 x 3,000. Each figure is converted. No combined total is stored, because the sheet does not print one. | UNOLS | not core shaft_hp. That core field is one shaft figure, and this cell is two thrusters. |
| `below_ices_209` | string | none | UNOLS 2015 label URN: Below ICES 209 limits?, unit yes/no. | UNOLS | none |
| `ice_class` | string | none | UNOLS 2015 label Ice Class, unit class. NOAA FSV fliers add an ABS ice-class note on a later page; that note is not a shared scalar on every flier. | UNOLS | core ice_class in assets/core_profile.js. The Core_Profile_2026-11-30.md scalar table does not list ice_class. |
| `dp_class` | string | none | UNOLS 2015 label Dynamic Positioning Certification, unit rating. Example value DP-0. | UNOLS | core dp_class |
| `hull_number` | string | none | NOAA flier and NOAA ship page label Hull Number. Examples R335, R104, S-250. | NOAA | vessels.json hull. That directory field also holds Navy designations such as AGOR-25, so the two schemes stay in separate proposal fields. |
| `designation` | string | none | R2R metadata attribute Designation, described there as typically for military-owned vessels. API field designation. | R2R | vessels.json hull when the stored hull is this designation |
| `call_sign` | string | none | Call sign. NOAA flier label Call Sign. R2R metadata attribute Radio Sign, API field call_sign. The fliers checked do not use the label Call Letters. | NOAA, R2R | vessels.json cs |
| `unols_class` | string | none | R2R API field unols_class. A single letter on this payload. The R2R metadata requirements table does not list this attribute. | R2R | vessel_status.json unols_class |
| `designer` | string | none | NOAA flier label Designer. | NOAA | none |
| `builder` | string | none | Builder. NOAA flier label Builder. The NOAA ship page states a builder in the About paragraph, which is a separate reading from the flier label. | NOAA | core builder |
| `launched` | string | none | NOAA flier label Launched. A date as printed, not a converted year. | NOAA | none. Do not write this into vessels.json built without a review. |
| `delivered` | string | none | NOAA flier label Delivered. Distinct from Launched and Commissioned. | NOAA | candidate year for core year_built and vessels.json built, only after a review picks which date |
| `commissioned` | string | none | NOAA flier label Commissioned. The ship page About paragraph also states a commissioned date. | NOAA | none. Not an automatic fill for vessels.json built. |
| `hull_description` | string | none | NOAA flier label Hull Description. Examples include Welded steel and SWATH. | NOAA | candidate for core hull_type |
| `general_classification` | string | none | NOAA flier label General Classification. The ship page label Type of Ship is a different reading and can disagree. | NOAA | none |
| `home_port` | string | none | NOAA flier label Home Port. The ship page label is Homeport and the place names can differ in wording. | NOAA | vessels.json homeport, only when the reading is the port itself and not a mailing address |
| `marine_operations_center` | string | none | NOAA flier label Marine Operations Center. | NOAA | none |
| `port_office` | string | none | NOAA flier label Port Office. | NOAA | none |
| `area_of_operations` | string | none | NOAA flier label Regular Area of Operations. | NOAA | none |
| `a_frame_height_m` | decimal | m | Height from the UNOLS 2015 A-frame Dimensions cell, unit H(ft) x W(ft). | UNOLS | core handling card max_clearance_m |
| `a_frame_width_m` | decimal | m | Width from the UNOLS 2015 A-frame Dimensions cell, unit H(ft) x W(ft). | UNOLS | core handling card |
| `a_frame_swl_kn` | decimal | kN | UNOLS 2015 label A-frame Rating, unit SWT (lbf). The Atlantis cell includes a factor-of-safety note, which is kept. | UNOLS | core handling card swl_kg is a mass. This cell is a force in lbf, so it does not map onto swl_kg. |
| `starboard_frame` | string | none | UNOLS 2015 label Starboard A-frame/J-frame, unit H(ft) x W(ft), and the following Rating row, unit SWT (lbf). | UNOLS | core handling card |
| `aft_crane_reach_m` | decimal | m | UNOLS 2015 label Aft Crane Reach, unit ft. | UNOLS | core cargo_cranes card max_reach_m |
| `aft_crane_lift_kg` | decimal | kg | UNOLS 2015 label Aft Crane(s) Lift, unit SWT (lbm). Atlantis has two ranges in the cell. Endpoints are converted. No single lift is chosen. | UNOLS | core cargo_cranes card swl_max_reach_kg, only when one figure is a single safe working load. These ranges are not that. |
| `foredeck_crane` | string | none | UNOLS 2015 label Foredeck Crane, unit SWT (lbm). | UNOLS | core cargo_cranes card |
| `permanent_winches` | integer | count | UNOLS 2015 label Permanent Winches, unit #. | UNOLS | count of core winches cards, not a capacity |
| `winch_wire_length_m` | decimal | m | Length token in the UNOLS 2015 rows Winch Wire type and length through length 4. The unit cell says type, L (m). 10K is read as 10000 under that unit. The cable description is not converted. | UNOLS | core winches card wire_length_m and wire_type |
| `load_handling_system` | string | none | UNOLS 2015 label Load Handling System (LHS), unit yes/no. | UNOLS | none |
| `met_instrumentation` | string | none | UNOLS 2015 label Met Instrumentation. Free text. | UNOLS | core instruments cards |
| `met_tower` | string | none | UNOLS 2015 label Met Tower, unit yes/no. | UNOLS | none |
| `retractable_centerboard` | string | none | UNOLS 2015 label Retractable Centerboard, unit yes/no. | UNOLS | none |
| `adcp_khz` | decimal | kHz | UNOLS 2015 label ADCP(s), unit kHz. Already a frequency. | UNOLS | core instruments card rating |
| `multibeam` | string | none | UNOLS 2015 label Multibeam sonar, unit KHz. Atlantis cell is not a single clean number. | UNOLS | core instruments card |
| `echosounders` | string | none | UNOLS 2015 label Echosounder(s), unit kHz. Footnote 3: Includes Fisheries Accoustics and Sub-bottom profilers (sheet spelling Accoustics). | UNOLS | core instruments cards |
| `transducer_wells` | string | none | UNOLS 2015 label Open Transducer well locations, unit yes/no/#. | UNOLS | none |
| `work_boats` | integer | count | UNOLS 2015 label Work/Rescue boats, unit #/#. Atlantis cell is the single number 2. | UNOLS | none |
| `fume_hoods` | integer | count | UNOLS 2015 label Fume Hoods, unit #. | UNOLS | none |
| `science_seawater` | string | none | UNOLS 2015 label Science seawater system, unit pipe type. | UNOLS | core van_sea_water is about van positions, not this pipe |
| `seismic_compressors` | string | none | UNOLS 2015 label Seismic Air Compressors, unit #/scfm. | UNOLS | none |
| `satellite_band` | string | none | UNOLS 2015 label Satellite Band. | UNOLS | core comms cards and core internet |
| `telecom_center` | string | none | UNOLS 2015 label Telecommunications center. | UNOLS | none |
| `medical_facilities` | string | none | NOAA flier label Medical Facilities. A sentence, not a count, on the fliers checked. | NOAA | none |
| `food_seating` | string | none | NOAA flier label Food Service Seating Capacity. Room names differ by ship, so the value stays text. | NOAA | none |

## Atlantis sample

`data/schema/vessel_specs_sample.json` holds one reading for every published Atlantis cell used above, and an empty reading list for every NOAA-only field. NOAA fields stay null because the fliers and ship pages checked do not list Atlantis.

A few whole-ship results after the value rule:

| Field | Published | Converted | Field `si_value` |
| --- | --- | --- | --- |
| `loa_m` | 274 ft from all three UNOLS sources; R2R 83.5 m | 83.515 m from the feet; 83.5 m from R2R | null, the two differ |
| `lwl_m` | 252 ft 6 in | 76.962 m | 76.962 |
| `beam_m` | 52 ft 6 in | 16.002 m | 16.002 |
| `draft_amidships_m` | 19 ft (2015) | 5.791 m | 5.791 |
| `draft_unlabeled_m` | 17 ft (2002) | 5.182 m | 5.182 |
| `draft_max_m` | R2R 5 m | 5 m | 5 |
| `gross_tonnage_itc` | 3304 GT ITC | none | 3304 |
| `displacement_t` | 3512 LT | 3568.357 t | 3568.357 |
| `lab_main_m2` | 1676 ft2 | 155.71 m2 | 155.71 |
| `lab_temperature_controlled_m2` | 63 ft2 fridge and 63 ft2 freezer | 5.85 m2 each | null, two parts |
| `range_km` | 17280 nm (2015) and 11300 nm (2002) | 32002.56 km and 20927.60 km | null |
| `endurance_days` | 60 and 60 | 60 days | 60 |
| `speed_cruise_kn` | 11 kn | 11 kn | 11 |
| `speed_max_kn` | 15 kn, and R2R 7.7 m/s | 15 kn and 14.97 kn | null |
| `speed_unlabeled_kn` | 12 kn (2002) | 12 kn | 12 |
| `science_berths` | 37 (2002) | 37 | 37 |
| `berths_science_martech` | 38 (2015) | 38 | 38 |
| `bow_thruster_kw` | 1180 hp | 879.926 kW | 879.926 |
| `a_frame_swl_kn` | 50,000 lbf with the cell text "w/2:1 FS" | 222.411 kN | 222.411 |

The worked examples in the same JSON are other ships. They are there so the NOAA tonnage rule and the other LOA pairs can be checked. They are not Atlantis readings.

## Conflicts and the proposed handling

**Displacement and gross tonnage.** Displacement is a mass, in metric tonnes, from long tons or from an explicit metric figure. ITC gross tonnage stays a bare number on `gross_tonnage_itc`. The two are never written into each other. Atlantis shows the split: ITC 3304, full-load displacement 3512 long tons (3568.357 t). The directory `gt` is the string `3200`.

**NOAA "tons".** Sette prints "2,014 tons". Brown prints "3,250 tons". Bigelow prints "2479 tons". Those readings have `convert: false` and `si_value` null. Lasker prints "2524 metric tons" and Hassler prints "744.40 metric tons". Those use factor 1 and stay in tonnes. Dyson prints "2479 Met. Tons". That abbreviation is marked `assumed` and the field value stays null. A later review can accept Met. as metric and drop the flag.

**Directory `gt` and a NOAA displacement figure.** On 2026-12-04, `MV-0764` Oscar Elton Sette has `gt` `"2014"`, and the Sette flier displacement is 2,014 tons. `MV-0894` Ronald H. Brown has `gt` `"3250"`, and the Brown flier displacement is 3,250 tons. The proposal leaves both directory strings as they are. It does not treat `gt` as a mass, and it does not fill `displacement_t` from an unqualified tons figure.

**Breadth and beam.** UNOLS Beam (Atlantis 52 ft 6 in, 16.002 m) is `beam_m`. NOAA Breadth (moulded) is `breadth_moulded_m`. A moulded breadth is a defined naval-architecture measure. The UNOLS header does not say moulded. They stay in separate fields until a source says they are the same measurement on that hull.

**Scientists and science berths.** The 2002 column SCIENCE BERTHS is `science_berths` and is the existing map for `vessels.json` `berths` and Core `science_berths`. The 2015 count is `berths_science_martech` (Atlantis 38) and is a different cell from the 2002 science-berth count (Atlantis 37). NOAA Scientists, under the maximum complement, is `scientists_max`. The three are not copied onto one number.

**Crew complement and crew berths.** UNOLS Crew under Berths is `crew_berths` (Atlantis 22). NOAA Total Crew is `crew_complement`. The flier also splits Deck, Survey, Stewards, engineers, and officers. Those counts stay on their own fields. Core `crew` ("normal crew count") can take `crew_complement` later. It does not take `crew_berths`.

**Speeds.** `speed_cruise_kn` is the 2015 Cruise Speed and the NOAA Cruising Speed. `speed_max_kn` is the 2015 Max Speed and the R2R max speed after conversion from m/s. `speed_emergency_kn` is the NOAA Emergency Speed. `speed_unlabeled_kn` is the 2002 SPEED column. Atlantis is 11 kn cruise, 15 kn maximum, 12 kn on the 2002 sheet, and 14.97 kn from R2R 7.7 m/s. The field value for maximum speed stays null because 15 and 14.97 differ at two decimal places.

**Range and the speed it belongs to.** Range is stored in kilometres. The 2015 footnote says the range depends on vessel speed. The Atlantis cell is 17,280 nm and does not name a speed, so `range_condition` holds the footnote and does not invent "at cruise speed". On the same page, Revelle's cell is `15,000@12kts`, Sikuliaq's is `9,700@11kts`, and Thompson's is `12,000@15kts`. Those speeds belong in `range_condition` for those ships. The 2002 Atlantis range is 11,300 nm, with no speed. Both Atlantis ranges are kept, and `range_km` has no single field value. NOAA range cells checked here do not name a speed. Core `range_nm` remains the directory-side field until a review chooses which range to convert back into nautical miles.

**Length overall.** A length is stored in metres. Each published figure keeps its own reading. Atlantis agrees across the three UNOLS sources at 274 ft (83.515 m). R2R publishes 83.5 m. The field value stays null because 83.515 and 83.5 differ at three decimal places. The directory `len` is 83.5, which matches R2R and matches 83.515 rounded to one decimal.

Other hulls, checked the same way and stored as worked examples:

| Ship | 2015 sheet | 2002 sheet | Cruise-planning LENGTH (ft) | R2R length | Directory `len` |
| --- | --- | --- | --- | --- | --- |
| Marcus G. Langseth (`MV-0600`) | 237 ft 3 in = 72.314 m | | 235 ft = 71.628 m | 71.6 m | 71.0 |
| Roger Revelle (`MV-0893`) | 273 ft 2 in = 83.261 m | 274 ft = 83.515 m | 274 ft = 83.515 m | 84.4 m | 83.0 |
| Sikuliaq (`MV-0988`) | 261 ft = 79.553 m | | 261 ft = 79.553 m | 80 m | 79.2 |

No one of those figures replaces the others. Directory `len` stays as stored.

**Draft.** `draft_amidships_m` is only the 2015 label Draft @ amidships (Atlantis 19 ft, 5.791 m). `draft_unlabeled_m` is the 2002 DRAFT column (Atlantis 17 ft, 5.182 m). `draft_max_m` is NOAA Draft, Maximum and R2R Max Draft (Atlantis 5 m from R2R). Core `draft_m` is described as navigational draft. None of these three labels uses that phrase, so none of them fills `draft_m` on its own.

**Laboratory area.** The 2002 LAB SPACE for Atlantis is 3,890 ft2 (361.39 m2) on `lab_space_m2`. The 2015 sheet splits Main, Wet, Additional, Library, and temperature-controlled rooms. Those sums are not assumed to equal 3,890, and the rooms are not added together to invent a total. NOAA room lists stay off this scalar set until the room names are shared.

**Working deck.** The 2002 WORK DECK AREA is `work_deck_m2` (Atlantis 3,500 ft2, 325.16 m2). The 2015 Aft Deck Areas figure is `aft_deck_m2` (3,732 ft2, 346.71 m2). They stay separate.

**Hull depth and depth to main deck.** UNOLS Hull Depth @ amidships is `hull_depth_m` (Atlantis 28 ft, 8.534 m). NOAA Depth to Main Deck is `depth_main_deck_m`. The labels are both depths and they are different words, so they are different fields.

**NOAA printed metres.** Brown prints "274 ft (83.5 m)". The foot conversion is 83.515 m. The parenthetical 83.5 m is a second reading with factor 1. The field value stays null. The printed metres are kept as NOAA wrote them.

**Type of Ship and General Classification.** The flier label and the ship-page label are two readings on `general_classification`. Sette's pair (Fishery Research Vessel, Oceanographic) would leave the field value null.

**R2R owner fields.** On Atlantis the API `owner_id` is `mil.navy` and `owner_name` is Woods Hole Oceanographic Institution. The directory owner is "US Navy" and the operator is "Woods Hole Oceanographic Institution (WHOI)". The proposal does not write `owner_name` into `owner`.

**Bigelow flier header.** Numbers in that file are used as Bigelow, hull R225, because that is what the ship block says. They are not used as Shimada. The header mismatch is recorded on the worked example.

**Dates and `built`.** NOAA prints Launched, Delivered, and Commissioned as three dates. `vessels.json` `built` is one year. Sette's directory year is 1988. The flier says launched 23 Sep 1987, delivered 5 June 1992, and commissioned 23 Jan 2003. The proposal leaves `built` alone until a review picks which date it should follow.

**Winch "10K".** The unit cell says `type, L (m)`. The sample reads 10K as 10000 m and marks the reading `assumed`. The cable description (0.322EM, 1/4 inch, 9/16 inch, 0.681EO) is not converted. If 10K is feet, the reading is wrong and the flag is there so it is not promoted.

**Footnote 3 on displacement.** Recorded in the displacement note. No extra conversion or definition is taken from the echosounder footnote.

## Assumptions for Doug

1. Big Kahuna is fictitious, so the sample ship is Atlantis (`MV-0112`).
2. The international foot is 0.3048 m. The UNOLS sheets say ft and do not say which foot.
3. UNOLS "gallons" are US liquid gallons (231 in3). The sheet does not say US or imperial.
4. UNOLS "hp" is mechanical horsepower, 550 ft-lbf/s. The sheet does not say metric horsepower or electrical kilowatts.
5. Long tons use 1.0160469 t, the factor named for this proposal. 2240 times 0.45359237 kg is 1.0160469088 t. The shorter factor is the one in the sample. On 3512 long tons the difference is about 0.003 t.
6. The international nautical mile is 1852 m, and 1 knot is 1852/3600 m/s. Speed stays in knots.
7. ITC gross tonnage is dimensionless and stays off the mass fields.
8. A dash in a UNOLS cell is an empty cell. It is not zero.
9. The 2002 Atlantis row is read in header order because it has one number per column. Other rows on that page are unused because omitted cells make the column unclear.
10. The 2002 PDF date is the file CreationDate. The page itself prints no date.
11. The cruise-planning page prints no date. It was fetched on 2026-12-04.
12. The R2R API response that day contained 45 vessels. The metadata page does not state a licence in the vessel table. The CC0 note in `tools/r2r_import.py` was not re-checked against a policy page.
13. "Met. Tons" on the Dyson flier is only tentatively metric. The reading is marked assumed.
14. Bare NOAA "tons" are not converted. Long tons, short tons, and metric tonnes are different masses, and the flier does not say which.
15. NOAA printed parentheses in metres are a published figure. They are kept even when the foot conversion differs at three decimal places.
16. Science + Mar Techs is one count. It is not split into science berths and technician berths.
17. CTD Staging Hanger is one area. It is not split into a staging bay and a hangar.
18. Fridge and freezer areas are not summed. The two aft-crane ranges are not averaged. "2 x 3,000 hp" is converted per unit and not multiplied out to a total the sheet does not print.
19. 10K on the winch rows is read as 10000 m because the unit cell says L (m). That reading is marked assumed.
20. The superscript o after 360 on the Atlantis bow thruster is stored as the letter o (`360o azimuthing jet`). It is not rewritten as a degree sign.
21. The Open Transducer well cell for Atlantis extracted as `no/`. No count was taken from the slash.
22. The Dyson depth-to-main-deck label had no number in the text layer. No number was filled in.
23. The Bigelow running header names Shimada. The ship block names Bigelow. Only the ship block is used.
24. Contact names, phones, and emails on the NOAA pages are out of this field set, following the Core profile rule.
25. NOAA laboratory tables with ship-specific room names are not given scalar fields. They can become Core `labs` cards later.
26. A field `si_value` is set only when the usable readings agree exactly after rounding. There is no tolerance that would treat 83.5 m and 83.515 m as the same stored value.
27. This proposal does not change live data. Directory values cited above are a snapshot in the sample so the test can see that they still match `data/vessels.json`.

## Files

- `data/schema/Vessel_Specs_2026-12.md` (this note)
- `data/schema/vessel_specs_sample.json` (Atlantis readings, NOAA-null fields, and worked examples)
- `tests/vessel_specs_test.mjs` (factors, rounding, directory snapshot, no em or en dashes)
