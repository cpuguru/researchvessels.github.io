# Core profile keys (`vessels.json`)

Optional object `core` on a vessel record. The vessel page renders it when it is present and skips the section when it is absent or empty. Pages read only the keys listed here. A scalar is a string or number. A `{ "value": "..." }` wrapper is read as that value. There is no per-field opt-out.

Never store personnel names, phone numbers, email addresses, serial numbers, deficiencies, problem text or condition ratings in `core`.

## Scalar fields

| Key | Meaning | Units / notes |
| --- | --- | --- |
| `builder` | Builder | text |
| `year_built` | Year built | year. The registry field `built` remains the directory value |
| `loa_m` | Length overall | metres. Directory field `len` remains |
| `beam_m` | Beam | metres |
| `draft_m` | Navigational draft | metres |
| `displacement_t` | Full-load displacement | tonnes |
| `gross_tonnage_itc` | Gross tonnage, ITC | number. Directory field `gt` remains |
| `speed_cruise_kn` | Cruise speed | knots |
| `speed_max_kn` | Maximum speed | knots |
| `range_nm` | Range at cruise speed | nautical miles |
| `endurance_days` | Endurance | days |
| `endurance_limited_by` | What usually limits endurance | text, for example fuel, water, stores |
| `science_berths` | Science berths | count. Directory field `berths` remains |
| `crew_berths` | Crew berths | count |
| `crew` | Normal crew count | count, not names |
| `technicians` | Normal technician count | count, not names |
| `persons_on_board_max` | Certified persons on board | count. Not a sum of berths |
| `hull_type` | Hull type | text |
| `propulsion_type` | Propulsion type | text |
| `shaft_hp` | Shaft horsepower | horsepower |
| `bow_thruster_type` | Bow thruster | text, or none |
| `bow_thruster_hp` | Bow thruster horsepower | horsepower |
| `stern_thruster_type` | Stern thruster | text, or none |
| `stern_thruster_hp` | Stern thruster horsepower | horsepower |
| `ice_class` | Ice class as published | text, for example ICE-1C or none |
| `ice_class_system` | Ice class rule system | `polar_class`, `finnish_swedish`, `class_society`, `canadian_arctic`, or `other` |
| `class_society` | Classification society | `LR`, `DNV`, `BV`, `ABS`, `GL`, `RINA`, `NK`, `CCS`, or `other` |
| `class_notation` | Full class string | text, as published |
| `dp_class` | Dynamic positioning class | optional text, for example DP-1 or none |
| `dp_imo_class` | IMO DP equipment class | 0 = none, 1, 2, 3. Empty means unknown |
| `dp_notation` | Class society DP notation | text, for example DYNAPOS AM/AT R |
| `noise_standard` | Named radiated-noise standard | text, for example ICES CRR 209 or DNV Silent-R |
| `has_moon_pool` | Moon pool | yes or no. Not a drop keel or gondola |
| `moon_pool_length_m` | Moon pool length | metres |
| `moon_pool_width_m` | Moon pool width | metres |
| `supports_rov` | ROV launch and recovery support | yes or no |
| `supports_auv` | AUV launch and recovery support | yes or no |
| `supports_hov` | HOV launch and recovery support | yes or no |
| `fuel_capacity_m3` | Fuel capacity | cubic metres |
| `fresh_water_capacity_m3` | Fresh water capacity | cubic metres |
| `installed_power_kw` | Total installed power | kilowatts |
| `has_helideck` | Helideck | yes or no |
| `helideck_d_value_m` | Helideck D-value | metres |
| `helicopter_hangar_capacity` | Helicopter hangar capacity | count of aircraft |
| `capability_tags` | What the ship is suitable for | array of controlled strings (see `data/schema/vessel_spec_fields.json`) |
| `normal_operating_area` | Normal operating area | text |
| `official_registry_number` | Official registry number | text |
| `last_conversion` | Last major conversion or refit | text. Directory fields `rebuilt_year` and `rebuilt_note` remain |
| `inspection_date` | Inspection date | date, public |
| `last_overhaul` | Last overhaul | date, public |
| `last_drydock` | Last drydock | date, public |
| `primary_voltage` | Ship-service voltage | text |
| `underway_data_system` | Underway data system | text |
| `internet` | Internet service | text |
| `van_positions` | Van positions | count |
| `van_power` | Power at the van positions | text |
| `van_sea_water` | Seawater at the van positions | yes, no, or a short note |

Identity values that already have directory fields (`name`, `operator`, `owner`, `homeport`, `imo`, `cs`) stay on those fields. The suggestion can still update them. They are not copied into `core`.

## Equipment cards

Each value is an array of objects. Unknown keys on a card (including `serial`, `serial_number`, contacts, deficiencies and condition ratings) are not shown.

| Key | Fields |
| --- | --- |
| `labs` | `description`, `use`, `area_m2`, `air_conditioned` |
| `work_decks` | `description`, `area_m2`, `deck_load_kg_m2`, `tie_down_spacing` |
| `winches` | `description`, `manufacturer`, `model`, `purpose`, `wire_type`, `diameter_mm`, `wire_length_m`, `swl_t`, `breaking_load_t`, `max_line_pull_kn`, `slip_ring`, `heave_compensated` |
| `handling` | `description`, `kind`, `location`, `swl_kg`, `swl_t`, `outreach_m`, `radius_m`, `max_clearance_m` |
| `cargo_cranes` | `description`, `manufacturer`, `max_reach_m`, `swl_max_reach_kg`, `swl_t`, `radius_m` |
| `instruments` | `description`, `manufacturer`, `model`, `kind`, `rating` |
| `science_power` | `description`, `source`, `ac_voltage`, `ac_kw` |
| `comms` | `description`, `manufacturer`, `model` |

`rating` is a short frequency, range or depth note, not a condition score.

Sourced spec tables `lifting_gear` and `winches` in `data/vessel_specs.json` are not Core keys. Do not copy them onto these cards.

## Suggestion shape

The operator page does not write `vessels.json`. Preview produces one JSON suggestion:

- `changes`, `status: "pending_review"` (the existing registry suggestion). The suggestion does not include `new_cruise`; the form no longer collects an upcoming cruise.
- `core_profile` (public keys above, only for sections the operator included, including inspection, overhaul and drydock dates)
- `equipment_submission` when there is a spec or equipment change and a work email: schema `rv-equipment-change/1`, same download and mailto path as the old equipment editor (`ships@oceandata.org`)
