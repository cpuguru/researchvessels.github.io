#!/usr/bin/env python3
"""Apply stage-3 FORMAT/NOISE resolutions and Doug's REAL conflict decisions.

Writes data/sources/specs_curated.json and data/specs_curated.js. Does not
change data/vessel_specs.json. kind=replace records previous_value. REAL
conflict fields, the 17 FORMAT replacements, and Savannah loa_m carry
needs_operator_confirmation plus alternates for the fillable operator form.

    python3 tools/apply_specs_stage3.py
"""
from __future__ import annotations

import csv
import json
import re
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
import specs_curated as SC  # noqa: E402
import vessel_spec_fields as SF  # noqa: E402
import vessel_specs_units as U  # noqa: E402

ROOT = SC.ROOT
STORE = Path("/cursor/stores/bot/rvspecs")
RESOLVED_CSV = STORE / "stage3_resolved.csv"
VESSELS_PATH = ROOT / "data/vessels.json"
SKIP_PATH = ROOT / "data/review/specs_curated_stage3_skipped.json"

UNOLS_2015 = "https://www.unols.org/sites/default/files/VesselSpecs_18Aug15.pdf"
UNOLS_2002 = "https://www.unols.org/sites/default/files/specs.pdf"
WHOI_ATL = "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/"
OMAO_OKEANOS = "https://www.omao.noaa.gov/marine-operations/ships/okeanos-explorer"
OMAO_SETTE = "https://www.omao.noaa.gov/marine-operations/ships/oscar-elton-sette"
OMAO_BIGELOW_PAGE = "https://www.omao.noaa.gov/marine-operations/ships/henry-b-bigelow"
OMAO_BIGELOW_SHEET = "https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf"
USM_POINT_SUR = "https://www.usm.edu/vessels/rv-point-sur.php"
SCRIPPS_SPROUL = "https://scripps.ucsd.edu/ships/sproul/specifications"
SCRIPPS_REVELLE = "https://scripps.ucsd.edu/ships/revelle/handbook/section-4-ships-and-scientific-equipment-description"
SKIO_SAVANNAH = "https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/"
SKIO_MANUAL = "https://www.skio.uga.edu/wp-content/uploads/2026/04/RV-Savannah-CruisePlanningManual_v4.0_FINAL.pdf"
UH_KILO = "https://www.soest.hawaii.edu/UHMC/KiloMoana.php"
SIK_PROP = "https://ops.sikuliaq.alaska.edu/cruise-planning/propulsion-system-and-power-plant"
SIK_FLYER = "https://www.uaf.edu/cfos/files/about-us/publications/CFOS-Sikuliaq-Flyer-4-2026.pdf"
LUMCON = "https://lumcon.edu/wp-content/uploads/2020/02/cruise-planning-manual.pdf"
BIOS = "https://bios.asu.edu/sites/default/files/imported-bios/cruise_manual.pdf"
FALKOR_SPECS = "https://schmidtocean.org/rv-falkor/ship-specifications/"
FALKOR_TOO_SPECS = "https://schmidtocean.org/falkortoo_specifications/"
FALKOR_STORY = "https://schmidtocean.org/about/our-story/"
FALKOR_NEWS = "https://schmidtocean.org/57-new-marine-species-submarine-canyons/"
SCS_SHIMADA = "https://scsshore.noaa.gov/FSDB/ShipStats?shipName=Bell%20M.%20Shimada"
SCS_RAINIER = "https://scsshore.noaa.gov/FSDB/ShipStats?shipName=Rainier"
SCS_OKEANOS = "https://scsshore.noaa.gov/FSDB/ShipStats?shipName=Okeanos+Explorer"
SCS_SETTE = "https://scsshore.noaa.gov/FSDB/ShipStats?shipName=Oscar+Elton+Sette"
R2R_FALKOR = "https://www.rvdata.us/search/vessel/Falkor"
R2R_SPROUL = "https://www.rvdata.us/search/vessel/Robert%20Gordon%20Sproul"
R2R_POINT_SUR = "https://www.rvdata.us/search/vessel/Point%20Sur"
UNOLS_CP = "https://www.unols.org/vessel-schedules/cruise-planning-information/us-academic-research-fleet-cruise-planning-websites"
SHIMADA_SHEET = "https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf"
RAINIER_SHEET = "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Rainier%20-%20Final.pdf"
BLUE_HERON_DOC = "https://drive.google.com/file/d/1ZpqoR-enZqhJzZ00E9h1H0gAWfPaRd_d/view"

NUM = re.compile(r"-?\d+(?:\.\d+)?")


def fold(text) -> str:
    return SC.fold_dashes(text or "")


def alt(value, unit, source_url, published_text, as_of) -> dict:
    return {
        "value": value,
        "unit": unit,
        "source_url": source_url,
        "published_text": fold(published_text),
        "as_of": as_of,
    }


def pub_unit_from_text(text: str, field: str, csv_unit: str):
    low = (text or "").lower()
    if "sq. ft" in low or "sq ft" in low or "square feet" in low:
        return "ft2"
    if "nautical mile" in low or re.search(r"\bnm\b", low):
        return "nm"
    if "gallon" in low:
        return "gal"
    if "knot" in low or re.search(r"\bkts?\b", low):
        return "kn"
    if "feet" in low or re.search(r"\bft\b", low) or "'" in (text or ""):
        return "ft"
    if "meter" in low or re.search(r"\bm\b", low):
        return csv_unit or "m"
    if "hp" in low:
        return "hp"
    if "day" in low:
        return "day"
    if csv_unit in {"ft", "kn", "nm", "hp", "day", "gal", "m", "m2", "km"}:
        return csv_unit
    if field in SC.NUMERIC_UNITS:
        return None
    return csv_unit or None


def first_number(text):
    if not text:
        return None
    compact = str(text).replace(",", "")
    match = NUM.search(compact)
    if not match:
        return None
    return SC.parse_number(match.group(0))


def as_of_basis(as_of: str) -> str | None:
    if not as_of:
        return None
    if as_of.startswith("2026-12"):
        return "retrieval_date"
    return "document_date"


def make_entry(field: str, value, unit, source_url, published_text, as_of, kind, catalog, extra=None) -> dict:
    text = fold(published_text)
    pub_num = first_number(text) if value not in (None, "") else None
    pub_unit = pub_unit_from_text(text, field, unit or "") if pub_num is not None else None
    basis = as_of_basis(as_of)
    entry = {
        "value": value,
        "unit": unit,
        "source_url": (source_url or "").strip(),
        "published_text": text,
        "published": {"text": text, "number": pub_num, "unit": pub_unit},
        "as_of": as_of,
        "as_of_basis": basis,
        "basis": basis,
        "kind": kind,
    }
    if extra:
        entry.update(extra)
    return entry


def flag(entry: dict, alternates: list) -> dict:
    entry = dict(entry)
    entry["needs_operator_confirmation"] = True
    entry["alternates"] = list(alternates)
    return entry


def put(overlay: dict, vid: str, name: str, field: str, entry: dict) -> None:
    vessels = overlay.setdefault("vessels", {})
    rec = vessels.setdefault(vid, {"name": name or vid, "fields": {}})
    if name and not rec.get("name"):
        rec["name"] = name
    rec["fields"][field] = entry


def vessel_name(vid: str, names: dict, fallback: str) -> str:
    return names.get(vid) or fallback or vid


def fill_kind(vid: str, field: str, base: dict, foreign: set) -> str:
    if vid not in base:
        return "no_spec_row"
    if field in foreign:
        return "new_field"
    return "fill_empty"


def unique_resolved(rows: list) -> list:
    seen = {}
    for row in rows:
        key = ((row.get("vessel_id") or "").strip(), (row.get("field") or "").strip())
        if not key[0] or not key[1]:
            continue
        if key not in seen:
            seen[key] = row
            continue
        cur = seen[key]
        if len(fold(row.get("published_text"))) > len(fold(cur.get("published_text"))):
            seen[key] = row
    return list(seen.values())


def recount(overlay: dict) -> dict:
    counts = {"fill_empty": 0, "no_spec_row": 0, "new_field": 0, "confirms": 0, "replace": 0}
    for rec in (overlay.get("vessels") or {}).values():
        for entry in (rec.get("fields") or {}).values():
            kind = entry.get("kind")
            if kind in counts:
                counts[kind] += 1
            else:
                counts[kind] = counts.get(kind, 0) + 1
    overlay["counts"] = counts
    return counts


def apply_resolved(overlay, base, catalog, foreign, names, skipped):
    rows = unique_resolved(list(csv.DictReader(RESOLVED_CSV.open(encoding="utf-8", newline=""))))
    applied = {"confirm": 0, "fill": 0, "replace": 0, "drop": 0}
    for row in rows:
        action = (row.get("action") or "").strip()
        vid = (row.get("vessel_id") or "").strip()
        field = (row.get("field") or "").strip()
        name = vessel_name(vid, names, (row.get("name") or "").strip())
        if action == "drop":
            applied["drop"] += 1
            continue
        url = (row.get("source_url") or "").strip()
        published = fold(row.get("published_text") or "")
        as_of = (row.get("as_of") or "").strip()
        if not url.startswith(("https://", "http://")) or not published:
            skipped.append({"vessel_id": vid, "field": field, "action": action, "reason": "missing source_url or published_text"})
            continue
        if not SC.ISO_DATE.match(as_of):
            skipped.append({"vessel_id": vid, "field": field, "action": action, "reason": "as_of is not an ISO date"})
            continue
        value = SC.parse_csv_value(field, row.get("resolved_value"), catalog)
        unit = SC.spec_unit(field, catalog, row.get("unit") or "")
        current = ((base.get(vid) or {}).get("fields") or {}).get(field)
        if action == "confirm":
            kind = "confirms"
        elif action == "fill":
            kind = fill_kind(vid, field, base, foreign)
        elif action == "replace":
            kind = "replace"
        else:
            skipped.append({"vessel_id": vid, "field": field, "action": action, "reason": "unknown action"})
            continue
        extra = {}
        if kind == "replace":
            extra["previous_value"] = SC.base_value(current)
        entry = make_entry(field, value, unit, url, published, as_of, kind, catalog, extra)
        put(overlay, vid, name, field, entry)
        applied[action] += 1
    return applied


def apply_real_and_flags(overlay, base, catalog, names):
    """Doug's REAL decisions, the 17 replacements, and Savannah loa_m."""

    def rec(vid):
        return overlay.setdefault("vessels", {}).setdefault(vid, {"name": names.get(vid) or vid, "fields": {}})

    def fields(vid):
        return rec(vid)["fields"]

    def base_field(vid, field):
        return ((base.get(vid) or {}).get("fields") or {}).get(field)

    def set_replace(vid, field, value, unit, url, published, as_of, alternates, note=None, extra=None):
        current = base_field(vid, field)
        payload = extra or {}
        payload["previous_value"] = SC.base_value(current)
        if note:
            payload["note"] = fold(note)
        entry = flag(make_entry(field, value, unit, url, published, as_of, "replace", catalog, payload), alternates)
        put(overlay, vid, names.get(vid) or vid, field, entry)

    def set_confirm(vid, field, value, unit, url, published, as_of, alternates, note=None, extra=None):
        payload = extra or {}
        if note:
            payload["note"] = fold(note)
        entry = flag(make_entry(field, value, unit, url, published, as_of, "confirms", catalog, payload), alternates)
        put(overlay, vid, names.get(vid) or vid, field, entry)

    def set_fill(vid, field, value, unit, url, published, as_of, alternates, kind, note=None, extra=None):
        payload = extra or {}
        if note:
            payload["note"] = fold(note)
        entry = flag(make_entry(field, value, unit, url, published, as_of, kind, catalog, payload), alternates)
        put(overlay, vid, names.get(vid) or vid, field, entry)

    def patch_existing(vid, field, alternates, note=None):
        entry = dict(fields(vid).get(field) or {})
        if not entry:
            return False
        if note and not entry.get("note"):
            entry["note"] = fold(note)
        fields(vid)[field] = flag(entry, alternates)
        return True

    # --- REAL conflict decisions ---
    set_replace(
        "MV-0112",
        "lab_space_m2",
        U.ft2_to_m2(3517),
        "m2",
        WHOI_ATL,
        "Laboratories: 3,517 sq. ft.",
        "2026-12-05",
        [alt(361.39, "m2", UNOLS_2002, "3890", "2002-07-05")],
    )
    set_confirm(
        "MV-0112",
        "gross_tonnage_itc",
        3304,
        None,
        UNOLS_2015,
        "3,304",
        "2015-08-18",
        [alt(3200, None, WHOI_ATL, "Gross Tons: 3,200 T", "2026-12-05")],
    )
    set_confirm(
        "MV-0112",
        "speed_kn",
        12,
        "kn",
        UNOLS_2002,
        "12",
        "2002-07-05",
        [alt(11, "kn", WHOI_ATL, "Speed: 11.0 kts. cruising", "2026-12-05")],
    )
    set_confirm(
        "MV-0138",
        "area_of_operations",
        "West Coast",
        None,
        SCS_SHIMADA,
        "West Coast",
        "2026-12-04",
        [alt("Pacific", None, SHIMADA_SHEET, "Regular Area of Operations Pacific", "2026-12-05")],
    )
    set_replace(
        "MV-0311",
        "speed_max_kn",
        17,
        "kn",
        FALKOR_SPECS,
        "Maximum Speed 17 knots",
        "2026-12-05",
        [alt(19.8, "kn", R2R_FALKOR, "10.185 m/s", "2026-12-04")],
    )
    set_confirm(
        "MV-0311",
        "launched",
        None,
        None,
        FALKOR_STORY,
        "launched December, 2015",
        "2026-12-05",
        [alt(2015, None, FALKOR_STORY, "launched December, 2015", "2026-12-05")],
        note="No launched year stored.",
    )
    set_confirm(
        "MV-0312",
        "draft_m",
        None,
        "m",
        FALKOR_TOO_SPECS,
        "Draft (gondola) 8.5 meters",
        "2026-12-05",
        [alt(8.5, "m", FALKOR_TOO_SPECS, "Draft (gondola) 8.5 meters", "2026-12-05")],
        note="Draft left blank. Gondola draft is listed under other published figures.",
    )
    set_confirm(
        "MV-0312",
        "launched",
        None,
        None,
        FALKOR_NEWS,
        "Launched in April 2023",
        "2026-12-05",
        [alt(2023, None, FALKOR_NEWS, "Launched in April 2023", "2026-12-05")],
        note="No launched year stored pending operator review.",
    )
    set_replace(
        "MV-0403",
        "range_km",
        U.nm_to_km(12000),
        "km",
        OMAO_BIGELOW_SHEET,
        "Range (nm): 12000",
        "2026-12-05",
        [alt(2222.4, "km", OMAO_BIGELOW_PAGE, "1200", "2026-12-04")],
    )
    set_replace(
        "MV-0751",
        "home_port",
        "Newport, RI",
        None,
        OMAO_OKEANOS,
        "Homeport: Newport , RI",
        "2026-12-05",
        [alt("North Kingstown", None, SCS_OKEANOS, "Home Port | North Kingstown", "2026-12-05")],
    )
    set_confirm(
        "MV-0764",
        "range_km",
        32385.924,
        "km",
        OMAO_SETTE,
        "Range: 17487 nautical miles",
        "2026-12-05",
        [alt(10186, "km", SCS_SETTE, "Range NM | 5500", "2026-12-05")],
    )
    set_confirm(
        "MV-0764",
        "endurance_days",
        60,
        "day",
        OMAO_SETTE,
        "Endurance: 60 days",
        "2026-12-05",
        [alt(30, "day", SCS_SETTE, "Endurance Days | 30", "2026-12-05")],
    )
    set_replace(
        "MV-0812",
        "range_km",
        U.nm_to_km(6800),
        "km",
        USM_POINT_SUR,
        "RANGE: 6,800 NM at 10 Knots",
        "2026-12-05",
        [alt(14223.36, "km", UNOLS_2002, "7680", "2002-07-05")],
        extra={"speed_kn": 10},
    )
    set_confirm(
        "MV-0812",
        "draft_m",
        3.048,
        "m",
        UNOLS_2002,
        "10",
        "2002-07-05",
        [alt(2.743, "m", USM_POINT_SUR, "DRAFT (max): 9 feet", "2026-12-05")],
    )
    set_confirm(
        "MV-0812",
        "speed_kn",
        9,
        "kn",
        UNOLS_2002,
        "9",
        "2002-07-05",
        [alt(9.5, "kn", USM_POINT_SUR, "CRUISING: 9.5 knots", "2026-12-05")],
    )
    if not patch_existing(
        "MV-0812",
        "speed_cruise_kn",
        [alt(9, "kn", UNOLS_2002, "9", "2002-07-05")],
    ):
        set_fill(
            "MV-0812",
            "speed_cruise_kn",
            9.5,
            "kn",
            USM_POINT_SUR,
            "CRUISING: 9.5 knots",
            "2026-12-05",
            [alt(9, "kn", UNOLS_2002, "9", "2002-07-05")],
            "fill_empty",
        )
    set_confirm(
        "MV-0876",
        "area_of_operations",
        "Alaska",
        None,
        SCS_RAINIER,
        "Alaska",
        "2026-12-04",
        [alt("Pacific", None, RAINIER_SHEET, "Regular Area of Operations Pacific", "2026-12-05")],
    )
    set_replace(
        "MV-0890",
        "draft_max_m",
        U.ft_to_m(9.5),
        "m",
        SCRIPPS_SPROUL,
        "Draft (maximum): 9.5 feet",
        "2026-12-05",
        [alt(2.5, "m", R2R_SPROUL, "2.5", "2026-12-04")],
    )
    set_confirm(
        "MV-0890",
        "gross_tonnage_itc",
        355,
        None,
        UNOLS_2015,
        "355",
        "2015-08-18",
        [alt(85, None, SCRIPPS_SPROUL, "Gross tonnage: 85 tons (Registered)", "2026-12-05")],
    )
    set_replace(
        "MV-0890",
        "speed_cruise_kn",
        8,
        "kn",
        SCRIPPS_SPROUL,
        "Speed, cruising: 8.0 knots (use for planning transits)",
        "2026-12-05",
        [alt(8.5, "kn", UNOLS_2015, "8.5", "2015-08-18")],
    )
    sproul_endurance_note = "14 days at max RPM (limited by fuel); 21 days limited by provisions"
    set_confirm(
        "MV-0890",
        "endurance_days",
        14,
        "day",
        SCRIPPS_SPROUL,
        "Endurance: 14 days @ max RPM (limited by fuel)",
        "2026-12-05",
        [alt(21, "day", SCRIPPS_SPROUL, "Endurance: 21 days (limited by provisions)", "2026-12-05")],
        note=sproul_endurance_note,
    )
    set_fill(
        "MV-0890",
        "endurance_limited_by",
        sproul_endurance_note,
        None,
        SCRIPPS_SPROUL,
        "Endurance: 21 days (limited by provisions); Endurance: 14 days @ max RPM (limited by fuel)",
        "2026-12-05",
        [alt(21, "day", SCRIPPS_SPROUL, "Endurance: 21 days (limited by provisions)", "2026-12-05")],
        "fill_empty",
        note="Numeric endurance_days stores the fuel-limited 14 days.",
    )
    set_replace(
        "MV-0890",
        "fuel_consumption_l_per_day",
        U.us_gal_to_l(840),
        "L/day",
        SCRIPPS_SPROUL,
        "Fuel consumption: 840 gallons / day (average)",
        "2026-12-05",
        [
            alt(3218, "L/day", UNOLS_2015, "850", "2015-08-18"),
            alt(5110, "L/day", SCRIPPS_SPROUL, "Fuel consumption: 1,350 gallons / day (max RPM)", "2026-12-05"),
        ],
    )
    set_replace(
        "MV-0890",
        "freeboard_m",
        U.ft_to_m(1),
        "m",
        SCRIPPS_SPROUL,
        "Freeboard: 1 foot",
        "2026-12-05",
        [alt(0.61, "m", UNOLS_2015, "2", "2015-08-18")],
    )
    set_confirm(
        "MV-0890",
        "speed_kn",
        9,
        "kn",
        UNOLS_2002,
        "9",
        "2002-07-05",
        [alt(8, "kn", SCRIPPS_SPROUL, "Speed, cruising: 8.0 knots", "2026-12-05")],
    )
    set_replace(
        "MV-0890",
        "propulsion_type",
        "Dual fixed-pitch propellers",
        None,
        SCRIPPS_SPROUL,
        "Propulsion: Dual fixed-pitch propellers",
        "2026-12-05",
        [alt("direct-drive, conventional single screw", None, UNOLS_2015, "direct-drive, conventional single screw", "2015-08-18")],
    )
    set_replace(
        "MV-0110",
        "endurance_days",
        28,
        "day",
        BIOS,
        "Endurance 28 days (4 hrs hove to for science for every 6 hrs underway)",
        "2026-12-05",
        [alt(30, "day", UNOLS_2015, "30", "2015-08-18")],
        note="4 hrs hove to for science for every 6 hrs underway",
    )
    set_replace(
        "MV-0524",
        "speed_cruise_kn",
        12,
        "kn",
        UH_KILO,
        "cruising speed is 12 kt.",
        "2026-12-05",
        [alt(11, "kn", UNOLS_2015, "11", "2015-08-18")],
    )
    set_confirm(
        "MV-0524",
        "speed_kn",
        12,
        "kn",
        UNOLS_2002,
        "12",
        "2002-07-05",
        [alt(15, "kn", "https://www.soest.hawaii.edu/SOEST_News/PressReleases/KMblessing.htm", "15 kts max; 12 kts survey", "2026-12-05")],
    )
    set_confirm(
        "MV-0789",
        "speed_kn",
        10,
        "kn",
        UNOLS_2002,
        "10",
        "2002-07-05",
        [alt(9.2, "kn", LUMCON, "Maximum sustained speed 9.2 knots", "2026-12-05")],
    )
    set_confirm(
        "MV-0789",
        "speed_max_kn",
        9.2,
        "kn",
        LUMCON,
        "Maximum sustained speed 9.2 knots",
        "2026-12-05",
        [alt(10, "kn", UNOLS_2002, "10", "2002-07-05")],
    )
    set_confirm(
        "MV-0789",
        "propulsion_type",
        "direct-drive, conventional single screw",
        None,
        UNOLS_2015,
        "direct-drive, conventional single screw",
        "2015-08-18",
        [alt("2x 3412 Caterpillar Diesel Engines", None, LUMCON, "Propulsion 2x 3412 Caterpillar Diesel Engines", "2026-12-05")],
    )
    set_replace(
        "MV-0923",
        "speed_cruise_kn",
        9,
        "kn",
        SKIO_SAVANNAH,
        "Cruising Speed: 9.0 knots",
        "2026-12-05",
        [
            alt(8, "kn", UNOLS_2015, "8", "2015-08-18"),
            alt(9.5, "kn", SKIO_MANUAL, "Cruise Speed: 9.5 kts.", "2026-12-05"),
        ],
        note="April 2026 cruise-planning manual says Cruise Speed 9.5 kts.",
    )
    set_replace(
        "MV-0988",
        "bow_thruster_hp",
        1150,
        "hp",
        SIK_PROP,
        "bow thruster powered by a 1150 hp A/C motor",
        "2026-12-05",
        [alt(920, "hp", UNOLS_2015, "920", "2015-08-18")],
    )
    set_replace(
        "MV-0988",
        "speed_cruise_kn",
        10,
        "kn",
        SIK_FLYER,
        "Cruising speed 10 knots",
        "2026-12-05",
        [alt(11, "kn", UNOLS_2015, "11", "2015-08-18")],
    )
    set_confirm(
        "MV-0152",
        "propulsion_type",
        "direct-drive, conventional single screw",
        None,
        UNOLS_2015,
        "direct-drive, conventional single screw",
        "2015-08-18",
        [alt("One Caterpillar 3508TA diesel, 775", None, BLUE_HERON_DOC, "Propulsion: One Caterpillar 3508TA diesel, 775", "2026-12-05")],
    )

    # Savannah LOA (additional REAL finding)
    set_replace(
        "MV-0923",
        "loa_m",
        U.ft_to_m(104),
        "m",
        SKIO_SAVANNAH,
        "Length - 104' (overall)",
        "2026-12-05",
        [
            alt(28.042, "m", UNOLS_CP, "92", "2026-12-04"),
            alt(U.ft_to_m(103.6), "m", SKIO_MANUAL, "Length overall: 103.6 feet", "2026-12-05"),
        ],
        note="April 2026 cruise-planning manual lists Length overall 103.6 feet.",
    )

    # FORMAT replacements that are not already flagged above get the flag
    # and the previous base value as the alternate. apply_resolved already
    # wrote the replace entries.
    format_replaces = [
        ("MV-0138", "home_port", "Newport", None, "Newport"),
        ("MV-0138", "ship_type", "Fisheries", None, "Fisheries"),
        ("MV-0310", "home_port", "Ketchikan", None, "Ketchikan"),
        ("MV-0316", "home_port", "New Castle", None, "New Castle"),
        ("MV-0369", "home_port", "Pascagoula", None, "Pascagoula"),
        ("MV-0403", "home_port", "Newport", None, "Newport"),
        ("MV-0763", "home_port", "Kodiak", None, "Kodiak"),
        ("MV-0764", "home_port", "Honolulu", None, "Honolulu"),
        ("MV-0812", "draft_max_m", 2.7, "m", "2.7"),
        ("MV-0876", "home_port", "Newport", None, "Newport"),
        ("MV-0882", "home_port", "San Diego", None, "San Diego"),
        ("MV-0893", "propulsion_type", "diesel-electric, azimuthing stern thrusters", None, "diesel-electric, azimuthing stern thrusters"),
        ("MV-0894", "home_port", "Charleston", None, "Charleston"),
        ("MV-1064", "home_port", "Norfolk", None, "Norfolk"),
        ("MV-0673", "home_port", "Charleston", None, "Charleston"),
        ("MV-0760", "home_port", "Pascagoula", None, "Pascagoula"),
        ("MV-0803", "home_port", "Pascagoula", None, "Pascagoula"),
    ]
    for vid, field, old, unit, old_pub in format_replaces:
        entry = fields(vid).get(field)
        if not entry:
            continue
        current = base_field(vid, field)
        url = (current or {}).get("source_url") or entry.get("source_url")
        as_of = (current or {}).get("as_of") or "2026-12-04"
        published = ((current or {}).get("published") or {}).get("text") or old_pub
        fields(vid)[field] = flag(entry, [alt(old, unit, url, published, as_of)])

    # Revelle complete operator-handbook quote (CSV extract was truncated)
    revelle = fields("MV-0893").get("propulsion_type")
    if revelle:
        revelle["published_text"] = fold('PROPULSION - Roger Revelle is equipped with twin "Z" drive propellers aft, trainable 360 degrees.')
        revelle["published"]["text"] = revelle["published_text"]
        revelle["source_url"] = SCRIPPS_REVELLE


def update_excluded(overlay) -> dict:
    excluded = SC.load_json(SC.EXCLUDED_PATH) if SC.EXCLUDED_PATH.exists() else {"pairs": []}
    present = set()
    for vid, rec in (overlay.get("vessels") or {}).items():
        for field in (rec.get("fields") or {}):
            present.add((vid, field))
    kept = []
    for pair in excluded.get("pairs") or []:
        key = (pair.get("vessel_id"), pair.get("field"))
        if key in present:
            continue
        kept.append(pair)
    excluded["note"] = (
        "Vessel and field pairs from the stage-2 excluded-conflicts list that "
        "are still not in the curated overlay. Applied stage-3 confirm/fill/"
        "replace rows and REAL conflict decisions were removed from this list."
    )
    excluded["pairs"] = kept
    return excluded


def main() -> int:
    overlay = SC.load_overlay()
    base = SC.load_base_specs()
    catalog = SC.load_catalog()
    foreign = SF.grouped_keys(catalog)
    vessels = {row["id"]: row.get("name") or row["id"] for row in json.loads(VESSELS_PATH.read_text(encoding="utf-8"))}
    skipped = []
    resolved_counts = apply_resolved(overlay, base, catalog, foreign, vessels, skipped)
    apply_real_and_flags(overlay, base, catalog, vessels)
    counts = recount(overlay)
    overlay["extracted"] = "2026-12-05"
    overlay["note"] = (
        "Curated overlay of sourced specification values. Merged over "
        "data/vessel_specs.json at load and page generation. Remove this file "
        "and data/specs_curated.js to back out the batch. This file does not "
        "change data/vessel_specs.json or data/vessels.json. kind replace "
        "overrides a non-empty base value and records previous_value. Fields "
        "with needs_operator_confirmation and an alternates list are for the "
        "operator data-entry form; discrepancies wait on operator review."
    )
    import specs_quality as SQ  # noqa: WPS433

    overlay, _changes, _flagged = SQ.clean_overlay(overlay)
    counts = recount(overlay)
    excluded_doc = update_excluded(overlay)
    SC.write_overlay(overlay, excluded_doc)
    SC.dump_json(
        SKIP_PATH,
        {
            "note": "Stage-3 rows not applied to the overlay. Base files were not changed.",
            "count": len(skipped),
            "rows": skipped,
            "resolved_row_fate": resolved_counts,
        },
    )
    flagged = 0
    replaces = 0
    for rec in (overlay.get("vessels") or {}).values():
        for entry in (rec.get("fields") or {}).values():
            if entry.get("needs_operator_confirmation"):
                flagged += 1
            if entry.get("kind") == "replace":
                replaces += 1
    print("wrote", SC.JSON_PATH)
    print("counts", json.dumps(counts))
    print("replace entries", replaces)
    print("flagged", flagged)
    print("skipped", len(skipped))
    print("excluded remaining", len(excluded_doc.get("pairs") or []))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
