# Vessel specifications (`rv-vessel-specs/2026-12`)

Proposal only. This note does not change `data/vessels.json`, `data/vessel_extra.json`, or any page. The worked example is `data/schema/vessel_specs_sample.json`. Conversions are `tools/vessel_specs_units.py`.

Big Kahuna is a fictitious demonstration vessel (`DEMO-KAHUNA` in `assets/core_profile_demo.js`). It is not in `data/vessels.json`. The example ship is RV Atlantis, `MV-0112`, which the 18 August 2015 UNOLS sheet prints in full.

Names follow the Core profile where the quantity is the same one: `loa_m`, `beam_m`, `displacement_t`, `gross_tonnage_itc`, `speed_cruise_kn`, `speed_max_kn`, `endurance_days`, `endurance_limited_by`, `science_berths`, `crew_berths`, `crew` (stored here as `crew_count`), `bow_thruster_type`, `bow_thruster_hp`, `propulsion_type`, `dp_class`, `builder`. Directory fields stay where they are: `len`, `gt`, `berths`, `hull`, `cs`, `homeport`, `built`. This schema records a sourced figure beside them. It does not overwrite them.

`data/vessel_extra.json` specs are display rows, `{label, value, source_url}`. A structured value here keeps the published text and the converted number in one object, which those rows cannot do without hiding the original unit.

## Sources checked 4 December 2026

| Code | Document | What it actually prints |
| --- | --- | --- |
| VS | [VesselSpecs, updated 18 August 2015](https://www.unols.org/sites/default/files/VesselSpecs_18Aug15.pdf) | The row list below. PDF title says the workbook is VesselSpecs 18Aug15.xlsx. Ships on the sheet: Atlantis, Langseth, Revelle, Sikuliaq, Thompson, Atlantic Explorer, Endeavor, Kilo Moana, Oceanus, an OCRV design column, Hugh R. Sharp, an RCRV design column, Clifford A. Barnes, Blue Heron, Pelican, Savannah, Robert Gordon Sproul, F.G. Walton Smith. |
| SP | [specs.pdf](https://www.unols.org/sites/default/files/specs.pdf) | One page, made from specs.xls on 5 July 2002 (PDF creation date). The page itself has no printed date. Columns: LOA (ft), draft (ft), science berths, range (nm), endurance (days), speed (knots), lab space (sq ft), work deck area (sq ft). |
| CP | [US Academic Research Fleet cruise planning websites](https://www.unols.org/vessel-schedules/cruise-planning-information/us-academic-research-fleet-cruise-planning-websites) | One column, LENGTH (ft), plus operating institution, ship, and owner. No printed as-of date on the page fetched 4 December 2026. |
| NF | NOAA characteristics sheet. Verified on the [Oscar Elton Sette sheet, file dated 25 February 2014, page header updated 6 December 2013](https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Oscar%20Elton%20Sette%20-%20Final%2025FEB2014.pdf) | Hull number, call sign, home port, area of operations, classification, designer, builder, launched, delivered, commissioned, LOA ft, breadth moulded ft, maximum draft ft, depth to main deck ft, hull description, displacement in "tons", emergency speed, cruising speed, range nm, endurance days, endurance constraint, complement counts, stateroom counts, total berths, scientists. Phone numbers, email, and mailing address are on the sheet and are not fields here. |
| NP | Current OMAO ship page. Verified on [Oscar Elton Sette](https://www.omao.noaa.gov/marine-operations/ships/oscar-elton-sette) | Type of ship, hull number, length ft, range in nautical miles, endurance days, speed knots. The page does not label that speed as cruising or maximum. |
| NS | [SCSShore ship stats](https://scsshore.noaa.gov/FSDB/ShipStats?shipName=Oscar+Elton+Sette), fetched 4 December 2026. The OMAO page links SCSShore as "Additional Specs". | LOA feet, beam feet, draft feet, displacement tons, cruising speed knots, range nm, endurance days, commissioned officers, licensed deck officers, licensed engineers, crew, scientists. Also identity fields already on the directory (call letters, hull, IMO, MMSI, home port). The page prints no as-of date. Licensed deck officers is blank for Sette. |
| TC | [NOAA ships and planes trading cards, 1 February 2023](https://www.noaa.gov/sites/default/files/2023-02/Ships-And-Planes-Trading-Cards-Home-Print.pdf) | Ship cards print a role line, home port, commission date, length, and areas of operation, plus a fun-fact sentence. The fun fact is not a field. The file is a paper-capture scan. Lengths in the text layer are garbled, so they are not transcribed. `noaa.gov/ships-planes-cards` returned 403 on 4 December 2026, so the HTML version was not used. |
| R2 | [R2R vessel metadata](https://www.rvdata.us/about/technical-details/metadata) and `https://service.rvdata.us/api/vessel/` | Length (m), max speed (m/s), max draft (m). The catalog fetched 4 December 2026 has 45 vessels. The attribute is "Length", not "LOA". |

## Dropped from the expected list

These were expected and the documents do not print them as their own fields.

| Expected | What the documents do instead |
| --- | --- |
| Marine technician berths, separate from science berths | VS prints one count, "Science + Mar Techs". SP prints "SCIENCE BERTHS" and no marine-tech count. |
| Hangar, separate from CTD staging | VS prints one area, "CTD Staging Hanger" (the sheet's spelling). |
| One speed, used for every source | VS prints cruise and max. NF prints emergency and cruising. NP and SP print one unlabeled speed. Those stay separate. |

## Added because a checked document prints them

Library / conference / lounge area, total berths, fuel capacity, fuel consumption, bow thruster type and horsepower, main propulsion type and horsepower, URN below ICES 209, ice class, dynamic positioning certification, NOAA emergency speed, endurance constraint, depth to main deck, hull description, designer, launched, delivered, commissioned, complement breakdown, stateroom counts, SCSShore licensed deck officers, the 2002 combined lab space and work deck, and the three R2R measures.

Winches, wires, cranes, A-frames, ADCPs, echosounders, multibeam, met sensors, boats, fume hoods, seawater piping, air compressors, and satellite bands are on VS. Those UNOLS free-text cells stay in the equipment records (`data/schema/R2R_Equipment_2026-12-01.md` and `data/equipment.json`). Foreign operator sheets publish structured lifting-gear and winch tables; those live in the sourced `lifting_gear` and `winches` fields below. Core profile handling, cargo crane and winch cards stay the operator inventory path and are not overwritten from those tables.

## Units, factors, rounding

Stored units are metres, square metres, cubic metres, metric tonnes, kilometres, days, litres, kilowatts, and knots. Gross tonnage is a bare number. Counts are integers. Yes/no and notes stay text. Force ratings on lifting gear and winches are metric tonnes; convert kilonewtons at 1 t = 9.80665 kN. Fuel volume for the foreign fields is cubic metres (litres divide by 1,000). `fuel_capacity_l` is unchanged.

| From | Factor | To |
| --- | --- | --- |
| international foot | 0.3048 | metre |
| square foot | 0.3048 squared (0.09290304) | square metre |
| cubic foot | 0.3048 cubed | cubic metre |
| long ton (LT) | 1.0160469 | metric tonne |
| nautical mile | 1.852 | kilometre |
| US gallon | 3.785411784 | litre |
| litre | 0.001 | cubic metre |
| kilonewton | 1/9.80665 | metric tonne |
| metre per second | 3600/1852 | knot |

Knots printed as knots are stored as printed. They are not run back through the metres-per-second conversion. Horsepower stays horsepower, matching `shaft_hp` and `bow_thruster_hp` on the Core profile. A NOAA figure whose unit is only "tons" is stored as `displacement_tons` and is not converted.

Rounding is half away from zero (not banker's rounding):

| Unit | Decimal places |
| --- | --- |
| metre | 3 |
| square metre, cubic metre, tonne | 2 |
| kilometre | 3, so 1 nautical mile stays 1.852 |
| litre and litres per day | 0 |
| knot converted from m/s | 1, the same place `tools/r2r_import.py` already uses |

A cell that is blank, a dash, or "TBD" does not become a number. "TBD" can be kept as published text with `value` null. A dash is null, and the dash character is not copied into the file. Two printed areas, such as Atlantis "63 (fridge)" and "63 (freezer)", stay in `components`. They are not added into a total the sheet does not print. "2 x 3,000" horsepower is not multiplied.

## Value object

A missing value is JSON `null`. A present value is:

| Key | Meaning |
| --- | --- |
| `value` | Converted number, or the canonical text, or null when the cell is text that must not be forced into one number |
| `unit` | `m`, `m2`, `m3`, `t`, `km`, `kn`, `day`, `L`, `L/day`, `hp`, `kW`, or null |
| `basis` | Which kind of measure, when the sources use different words for a similar quantity. Omitted when the field name already says it |
| `published.text` | The cell, commas and foot marks kept |
| `published.number` | The number used in the conversion, or null |
| `published.unit` | The unit the document printed |
| `source_url` | https URL of the document |
| `as_of` | `YYYY-MM-DD` printed on the document, or the fetch date when the page prints none |
| `speed_kn` | On `range_km` only. The speed the range was quoted at, or null |
| `components` | Optional parts when the cell is more than one quantity |
| `note` | Optional. Why a total was not computed, or how a wrapped cell was read |

## Fields

| Field | Type | Unit | Definition | Sources | Maps to |
| --- | --- | --- | --- | --- | --- |
| `loa_m` | number | m | Length overall. CP LENGTH (ft) is stored here only because, on ships that are also on VS, the column matches Length (overall) and not waterline. | VS, NF, CP | Core `loa_m`. Directory `len` |
| `lwl_m` | number | m | Length on the waterline | VS | none |
| `length_m` | number | m | Length where the source does not say overall or waterline | NP, R2, TC when the text layer is readable | Directory `len`. Not renamed LOA |
| `beam_m` | number | m | Beam. NOAA calls the same measure breadth (moulded). The published label stays in `published.text` | VS, NF, NS | Core `beam_m` |
| `draft_amidships_m` | number | m | Draft at amidships | VS | Related to Core `draft_m`. Not the same label |
| `draft_max_m` | number | m | Maximum draft | NF, R2 | Related to Core `draft_m` |
| `draft_m` | number | m | Draft with no amidships or maximum label. `basis` is `unstated` | SP, NS | Related to Core `draft_m` |
| `hull_depth_m` | number | m | Hull depth at amidships | VS | none |
| `depth_to_main_deck_m` | number | m | Depth to the main deck | NF | none. Not hull depth |
| `freeboard_m` | number | m | Freeboard | VS | none |
| `side_rail_m` | number | m | Side rail length | VS | none |
| `lab_main_m2` | number | m2 | Main lab | VS | Core `labs` area, only if a card is the main lab |
| `lab_wet_m2` | number | m2 | Wet lab | VS | Core `labs` area |
| `lab_additional_m2` | number | m2 | Additional labs, one figure | VS | none |
| `lab_library_m2` | number | m2 | Library, conference room, and lounge | VS | none |
| `lab_temperature_controlled_m2` | number or components | m2 | Temperature controlled lab. Parts kept when the sheet splits fridge and freezer | VS | none |
| `lab_space_m2` | number | m2 | Single lab-space figure from the 2002 page. Not a sum of the later lab rows | SP | none |
| `science_storage_m2` | number | m2 | Science storage | VS | none |
| `hazmat_storage_m2` | number | m2 | Science hazmat area when the cell gives square feet | VS | none |
| `hazmat_storage_m3` | number | m3 | Science hazmat volume when the same cell gives cubic feet | VS | none |
| `aft_deck_m2` | number | m2 | Aft deck area | VS | Core `work_decks` only when a card is that deck |
| `work_deck_m2` | number | m2 | Work deck area from the 2002 page. Not the same label as aft deck | SP | none |
| `ctd_staging_hangar_m2` | number | m2 | CTD staging and hangar, one row. Sheet spelling is Hanger | VS | none |
| `gross_tonnage_itc` | number | none | ITC gross tonnage. Footnote on VS: International Tonnage Convention. Not a weight | VS | Core `gross_tonnage_itc`. Directory `gt` |
| `displacement_t` | number | t | Full-load displacement converted from long tons, or from metric tonnes if a source says that | VS | Core `displacement_t` |
| `displacement_tons` | number | tons | Displacement whose ton convention is not stated. Not converted | NF, NS | none |
| `max_science_load_t` | number | t | Maximum scientific load, from long tons | VS | none |
| `speed_cruise_kn` | number | kn | Cruise or cruising speed | VS, NF, NS | Core `speed_cruise_kn` |
| `speed_max_kn` | number | kn | Maximum speed. R2R publishes m/s and the knots value is converted | VS, R2 | Core `speed_max_kn` |
| `speed_emergency_kn` | number | kn | Emergency speed | NF | none |
| `speed_kn` | number | kn | Speed with no cruise, max, or emergency label | SP, NP | none. Not copied into the labeled speed fields |
| `range_km` | number | km | Range. `speed_kn` is set only when the cell names the speed, as in "15,000@12kts" | VS, SP, NF, NP, NS | Core `range_nm` is the same kind of fact in nautical miles. This file does not write `range_nm` |
| `endurance_days` | number | day | Endurance | VS, SP, NF, NP, NS | Core `endurance_days` |
| `endurance_limited_by` | text | none | What the source says limits endurance, such as food or fuel | VS, NF | Core `endurance_limited_by` |
| `fuel_capacity_l` | number | L | Fuel capacity. US gallons assumed for UNOLS sheets | VS | none |
| `fuel_consumption_l_per_day` | number | L/day | Average estimated fuel consumption. US gallons assumed | VS | none |
| `bow_thruster_type` | text | none | Bow thruster type | VS | Core `bow_thruster_type` |
| `bow_thruster_hp` | number | hp | Bow thruster horsepower, only when one figure is printed | VS | Core `bow_thruster_hp` |
| `propulsion_type` | text | none | Main propulsion type | VS | Core `propulsion_type` |
| `propulsion_hp` | number or null | hp | Main propulsion horsepower. A "2 x" cell keeps the text and a null number | VS | Related to Core `shaft_hp`. The sheet does not say shaft |
| `urn_below_ices_209` | text | none | Whether underwater radiated noise is below ICES 209. yes, no, or TBD | VS | none |
| `ice_class` | text | none | Ice class as printed | VS | Operator form `ice_class`. That key is not in the Core profile scalar table |
| `dp_class` | text | none | Dynamic positioning certification, such as DP-0 | VS | Core `dp_class` |
| `science_berths` | number | berth | Science berths, only when the source uses that label | SP | Core `science_berths`. Directory `berths` |
| `science_marine_tech_berths` | number | berth | Science plus marine technicians, one count | VS | none. Not directory `berths` |
| `crew_berths` | number | berth | Crew figure printed under Berths | VS | Core `crew_berths` |
| `crew_count` | number | person | Total crew headcount | NF, NS | Core `crew` |
| `mobility_impaired` | text | none | Mobility-impaired accessible berthing, as printed (no, yes/2) | VS | none |
| `berthing_van` | text | none | Berthing van option, as printed (no, yes/1) | VS | none |
| `total_berths` | number | berth | Total berths | VS, NF | none |
| `scientists_max` | number | person | Scientists on the maximum complement | NF, NS | none. Not science berths |
| `officers_commissioned` | number | person | Commissioned officers, or officers and mates when that is the label | NF, NS | none |
| `officers_licensed_deck` | number | person | Licensed deck officers | NS | none |
| `engineers_licensed` | number | person | Licensed engineers | NF, NS | none |
| `engineers_unlicensed` | number | person | Unlicensed engineers | NF | none |
| `complement_deck` | number | person | Deck department on the maximum complement | NF | none |
| `complement_survey` | number | person | Survey billet on that complement | NF | none |
| `complement_stewards` | number | person | Stewards on that complement | NF | none |
| `complement_electronic_technicians` | number | person | Electronic technicians on that complement | NF | none |
| `complement_medical_officer` | number | person | USPHS medical officer count | NF | none. Not a name |
| `staterooms_single` | number | room | Single staterooms | NF | none |
| `staterooms_double` | number | room | Double staterooms | NF | none |
| `staterooms_other` | text | none | Other staterooms as printed, such as "1 four, 1 six" | NF | none |
| `van_locations_20ft` | number | location | 20 ft van locations | VS | Related to Core `van_positions`. The labels differ |
| `stern_ramp` | text | none | yes or no | VS | none |
| `removable_bulwarks` | text | none | As printed, such as 100% or partial. The sheet spells the row Removeable | VS | none |
| `hull_number` | text | none | Hull number | NF, NP, NS | Directory `hull` |
| `call_sign` | text | none | Call sign or call letters | NF, NS | Directory `cs` |
| `builder` | text | none | Builder | NF | Core `builder` |
| `designer` | text | none | Designer | NF | none |
| `launched` | text | none | Launch date as printed | NF | none. Not directory `built` |
| `delivered` | text | none | Delivery date as printed | NF | none. Not directory `built` |
| `commissioned` | text | none | Commission date as printed | NF, TC | none. Not directory `built` |
| `hull_description` | text | none | Hull description, such as welded steel | NF | Related to Core `hull_type`. Different wording |
| `ship_type` | text | none | Classification or type of ship | NF, NP, TC | none. Directory `type` is the registry class, usually Vessel |
| `area_of_operations` | text | none | Regular area of operations | NF, NS, TC | none |
| `home_port` | text | none | Home port as printed on the spec sheet | NF, NS, TC | Directory `homeport` |
| `class_society` | enum | none | Classification society code: `LR`, `DNV`, `BV`, `ABS`, `GL`, `RINA`, `NK`, `CCS`, `other` | operator / class string | Core `class_society` |
| `class_notation` | text | none | Full class string as published | operator / class string | Core `class_notation` |
| `ice_class_system` | enum | none | Rule system for `ice_class`: `polar_class`, `finnish_swedish`, `class_society`, `canadian_arctic`, `other` | operator / class string | Core `ice_class_system` |
| `dp_imo_class` | integer | none | IMO MSC.1/Circ.645 equipment class: 0 = none, 1, 2, 3. Null = unknown. Existing `dp_class` stays the verbatim UNOLS/operator text | operator / class string | Core `dp_imo_class` |
| `dp_notation` | text | none | Verbatim class society DP notation | operator / class string | Core `dp_notation` |
| `noise_standard` | text | none | Named noise standard, for example ICES CRR 209 or DNV Silent-R. Not a boolean. Existing `urn_below_ices_209` stays the UNOLS yes/no/TBD cell | operator / class string | Core `noise_standard` |
| `has_moon_pool` | boolean | none | Shaft through the hull. Drop keels and gondolas are not moon pools. Null = unknown, false = published no | operator | Core `has_moon_pool` |
| `moon_pool_length_m` | number | m | Moon pool opening length | operator | Core `moon_pool_length_m` |
| `moon_pool_width_m` | number | m | Moon pool opening width | operator | Core `moon_pool_width_m` |
| `supports_rov` | boolean | none | Published launch and recovery support for an ROV | operator | Core `supports_rov` |
| `supports_auv` | boolean | none | Published launch and recovery support for an AUV | operator | Core `supports_auv` |
| `supports_hov` | boolean | none | Published launch and recovery support for an HOV | operator | Core `supports_hov` |
| `persons_on_board_max` | integer | person | Certified total complement. Do not derive from berths | operator | Core `persons_on_board_max` |
| `lifting_gear` | array | t, m | Rows: `type` (`a_frame`, `j_frame`, `crane`, `gantry`, `sliding_beam`, `boom`), `location`, `swl_t`, `outreach_m`, `radius_m` | operator | Related to Core `handling` and `cargo_cranes`. Not copied onto those cards |
| `winches` | array | mm, m, t | Rows: `purpose`, `cable_type`, `diameter_mm`, `length_m`, `swl_t`, `breaking_load_t`, `heave_compensated`. Distinct from Core winch cards | operator | Related to Core `winches`. Not copied onto those cards |
| `fuel_capacity_m3` | number | m3 | Fuel tank capacity in cubic metres. Distinct from `fuel_capacity_l` | operator, EurOcean | Core `fuel_capacity_m3` |
| `fresh_water_capacity_m3` | number | m3 | Fresh water tank capacity | operator | Core `fresh_water_capacity_m3` |
| `installed_power_kw` | number | kW | Total installed power. Say in a note what the number covers | operator | Core `installed_power_kw` |
| `has_helideck` | boolean | none | Published helicopter deck | operator | Core `has_helideck` |
| `helideck_d_value_m` | number | m | Helideck D-value | operator | Core `helideck_d_value_m` |
| `helicopter_hangar_capacity` | integer | aircraft | How many helicopters the hangar is published as holding | operator | Core `helicopter_hangar_capacity` |
| `capability_tags` | tags | none | Controlled strings: `seismic_2d`, `seismic_3d`, `trawl`, `fisheries_acoustics`, `coring_piston`, `multibeam_deep`, `rov_support`, `auv_support`, `hov_support`, `mooring_ops`, `ice_operations`, `drilling`, `clean_chemistry` | operator | Core `capability_tags` |
| `normal_operating_area` | text | none | Operator description of where the ship normally works. Distinct from NOAA `area_of_operations` | operator, Eurofleets | Core `normal_operating_area` |
| `official_registry_number` | text | none | National registry or official number | operator | Core `official_registry_number` |

Allowed enum values, row object keys, unknown versus none, and group labels are in `data/schema/vessel_spec_fields.json`. A fictitious filled example is `data/schema/vessel_specs_foreign_sample.json` (`DEMO-FOREIGN-SPECS`, not a registry ship). Live `data/vessel_specs.json` rows have these keys as null until a sourced population pass.

## Conflicts

Do not average. Do not copy one quantity into a different field. Keep the preferred value on the field and write the other value, both URLs, and both dates to the conflict record.

Preference, highest first:

1. A current OMAO ship page, for a field that page itself prints.
2. A current operator page that prints the field and is newer than 18 August 2015.
3. SCSShore, for a field the OMAO page does not print.
4. A dated NOAA characteristics sheet.
5. The cruise planning LENGTH column, for `loa_m` only.
6. VesselSpecs, 18 August 2015.
7. specs.pdf, 5 July 2002.
8. R2R length, max draft, and max speed, and only when that field is still empty.

The 2015 sheet loses to a newer operator or NOAA page when they differ. The difference is logged. SCSShore is not treated as a more detailed copy of the OMAO page: on Sette the page and the 2014 sheet agree with each other, and SCSShore does not.

| Conflict | Handling |
| --- | --- |
| Displacement and gross tonnage | Different quantities. GT/ITC is never converted into tonnes and never fills `displacement_t`. `gt` on the directory stays the directory figure. |
| NOAA "tons" | `displacement_tons` keeps the published number and the unit word "tons". `displacement_t` stays null until a source says long tons or metric tonnes. Two different ton numbers are a conflict. They are still not converted. Sette: the 2014 sheet says 2,014 tons and SCSShore says 2,301 tons. |
| Breadth and beam | One field, `beam_m`. The published label records which word the source used. A difference larger than rounding is a conflict. |
| Max scientists and science berths | `scientists_max` is a complement. `science_berths` and `science_marine_tech_berths` are berth counts. None of them is copied onto directory `berths`. |
| Crew count and crew berths | `crew_count` is people (NOAA total crew). `crew_berths` is the UNOLS Berths / Crew row. Sette already shows the split: the 2014 sheet says total crew 22, and SCSShore says crew 13. |
| Cruise, max, emergency, and unlabeled speed | Four fields. An unlabeled speed stays in `speed_kn`. Sette's page says 10.00 knots, the 2014 sheet says cruising 10 and emergency 11, and SCSShore says cruising 10.5. The page can support `speed_cruise_kn` only when a labeled source gives the same number. It does not fill `speed_max_kn`. |
| Range and the speed it belongs to | `range_km.speed_kn` is null unless the cell names the speed. VS footnote 2 says range depends on speed. That footnote is not a speed. Sette: the page and the 2014 sheet say 17,487 nm, and SCSShore says 5,500 nm. The page wins, and 5,500 is logged. |
| LOA differs by source | Keep the higher preference value. Log the other. Worked example already visible: cruise planning lists Marcus G. Langseth at 235 ft, and VesselSpecs prints 237 ft 3 in. Atlantis is 274 ft on both, so that pair is not a conflict. Do not replace directory `len` from either figure in this proposal. |

A difference within the rounding step (0.001 m, 0.01 t, 0.001 km, 0.1 kn) is the same figure, not a conflict.

## Sample

`data/schema/vessel_specs_sample.json` is Atlantis from VesselSpecs only. Fields that sheet does not print are null, including the Tier 1 and Tier 2 foreign fields. The cold rooms are two components. The propulsion horsepower stays "2 x 3,000".

`data/schema/vessel_specs_foreign_sample.json` is a fictitious ship used only to show the new field shapes. It is not fleet data.

## Assumptions

- UNOLS and NOAA feet are international feet (0.3048 m), including feet and inches.
- UNOLS "gallons" are US gallons.
- Cruise planning LENGTH (ft) is length overall. Checked for Atlantis, Thompson, Revelle (274 ft) and Sikuliaq (261 ft) against VesselSpecs Length (overall). Not checked ship by ship for vessels that are only on the cruise planning page.
- R2R "Length (m)" is not called LOA. It is `length_m`.
- R2R "Max Draft (m)" is `draft_max_m`. R2R "Max Speed (m/s)" is `speed_max_kn`.
- The superscript 3 on the VS displacement row is not the acoustics sentence in note 3. The unit column already says LT.
- A superscript o after a bow-thruster "360" is degrees.
- SCSShore outranks a 2014 characteristics sheet for fields the live OMAO page does not print, even though SCSShore and that sheet disagree. This is a preference rule, not a claim that SCSShore is right.
- Personnel names, phone numbers, and email addresses on the NOAA sheets are out of scope, same rule as the Core profile.
- Trading-card lengths are out of scope until a readable text source exists. The scan's text layer is not that source.
- Equipment rows on VesselSpecs stay in the equipment inventory rather than in this field list.
- Existing `dp_class` stays verbatim text (for example DP-0). The IMO integer class is a new field, `dp_imo_class`, so live UNOLS values are not retagged.
- Existing `ice_class` stays verbatim text. `ice_class_system` names the rule system. Systems are not ranked against each other.
- Existing `urn_below_ices_209` stays the UNOLS yes/no/TBD cell. `noise_standard` stores the named standard, not a boolean.
- Existing `fuel_capacity_l` stays litres from US gallons. `fuel_capacity_m3` is a separate cubic-metre field. They are not auto-converted.
- Existing NOAA `area_of_operations` stays. `normal_operating_area` is the operator/Eurofleets wording.
- `lifting_gear` and spec `winches` are sourced tables. Core profile `handling`, `cargo_cranes` and `winches` cards stay the operator inventory path and are not overwritten from these tables.
- Boolean false means the source published no. JSON null means unknown. `dp_imo_class` 0 means published none or IMO class 0.
- Moon pool excludes drop keels and gondolas.
- `persons_on_board_max` is never derived by adding berth or complement fields.
- Kilonewton load ratings convert at 1 t = 9.80665 kN. Horsepower is not converted to kilowatts unless the source names metric or mechanical horsepower.
- Do not bulk import from EurOcean or Eurofleets. Prefer the operator page, with URL and retrieval date.
- Trade-press silent or ice claims stay unconfirmed until an operator or class source says it.
