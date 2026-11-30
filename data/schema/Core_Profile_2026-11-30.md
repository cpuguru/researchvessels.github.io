# Core profile keys (`vessels.json`)

Optional object `core` on a vessel record. The vessel page renders it when it is present and skips the section when it is absent or empty. Pages read only the keys listed here. A scalar may be a string or number, or `{ "value": "...", "publish": false }`. `publish: false` (or `do_not_publish: true`) is not shown.

Do **not** put these in `vessels.json`. They are collected only in the operator suggestion under `private`, and the public page never renders them even if they appear:

- `inspection_date`
- `last_overhaul`
- `last_drydock`

Also never store personnel names, phone numbers, email addresses, serial numbers, deficiencies, problem text or condition ratings in `core`.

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
| `hull_type` | Hull type | text |
| `propulsion_type` | Propulsion type | text |
| `shaft_hp` | Shaft horsepower | horsepower |
| `bow_thruster_type` | Bow thruster | text, or none |
| `bow_thruster_hp` | Bow thruster horsepower | horsepower |
| `stern_thruster_type` | Stern thruster | text, or none |
| `stern_thruster_hp` | Stern thruster horsepower | horsepower |
| `dp_class` | Dynamic positioning class | optional text, for example DP-1 or none |
| `last_conversion` | Last major conversion or refit | text. Directory fields `rebuilt_year` and `rebuilt_note` remain |
| `primary_voltage` | Ship-service voltage | text |
| `underway_data_system` | Underway data system | text |
| `internet` | Internet service | text |
| `van_positions` | Van positions | count |
| `van_power` | Power at the van positions | text |
| `van_sea_water` | Seawater at the van positions | yes, no, or a short note |

Identity values that already have directory fields (`name`, `operator`, `owner`, `homeport`, `imo`, `cs`) stay on those fields. The suggestion can still update them. They are not copied into `core`.

## Equipment cards

Each value is an array of objects. A card with `publish: false` is not shown. Unknown keys on a card (including `serial`, `serial_number`, contacts, deficiencies and condition ratings) are not shown.

| Key | Fields |
| --- | --- |
| `labs` | `description`, `use`, `area_m2`, `air_conditioned` |
| `work_decks` | `description`, `area_m2`, `deck_load_kg_m2`, `tie_down_spacing` |
| `winches` | `description`, `manufacturer`, `model`, `wire_type`, `wire_length_m`, `max_line_pull_kn`, `slip_ring` |
| `handling` | `description`, `kind`, `location`, `swl_kg`, `max_clearance_m` |
| `cargo_cranes` | `description`, `manufacturer`, `max_reach_m`, `swl_max_reach_kg` |
| `instruments` | `description`, `manufacturer`, `model`, `kind`, `rating` |
| `science_power` | `description`, `source`, `ac_voltage`, `ac_kw` |
| `comms` | `description`, `manufacturer`, `model` |

`rating` is a short frequency, range or depth note, not a condition score.

## Suggestion shape

The operator page does not write `vessels.json`. Preview produces one JSON suggestion:

- `changes`, `status: "pending_review"` (the existing registry suggestion). The suggestion does not include `new_cruise`; the form no longer collects an upcoming cruise.
- `core_profile` (public keys above, only for sections the operator included, excluding anything marked do not publish)
- `withheld` (do-not-publish fields and cards)
- `private` (inspection, overhaul and drydock dates only)
- `equipment_submission` when there is a spec or equipment change and a work email: schema `rv-equipment-change/1`, same download and mailto path as the old equipment editor (`ships@oceandata.org`)
