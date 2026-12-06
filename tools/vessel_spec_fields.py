#!/usr/bin/env python3
"""Tier 1 and Tier 2 spec field catalog helpers.

Loads data/schema/vessel_spec_fields.json. Used by tools/build_vessel_pages.py
to label, group and format sourced values. Does not read data/vessels.json.

    python3 tools/vessel_spec_fields.py --self-test
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG_PATH = ROOT / "data/schema/vessel_spec_fields.json"
FOREIGN_SAMPLE_PATH = ROOT / "data/schema/vessel_specs_foreign_sample.json"
JS_PATH = ROOT / "data/vessel_spec_fields.js"


def write_js(catalog: dict | None = None) -> None:
    cat = catalog or load_catalog()
    body = json.dumps(cat, ensure_ascii=False, separators=(",", ":"))
    body = body.replace("</", "<\\/")
    JS_PATH.write_text(
        "/* Twin of data/schema/vessel_spec_fields.json. Do not edit. */\nwindow.RV_VESSEL_SPEC_FIELDS="
        + body
        + "\n",
        encoding="utf-8",
    )

ISO_DATE = re.compile(r"^\d{4}(-\d{2}){0,2}$")


def load_catalog() -> dict:
    return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))


def catalog_keys(catalog: dict | None = None) -> list:
    cat = catalog or load_catalog()
    return list(cat["fields"])


def grouped_keys(catalog: dict | None = None) -> set:
    cat = catalog or load_catalog()
    keys = set()
    for group in cat["groups"]:
        keys.update(group["keys"])
    return keys


def labels(catalog: dict | None = None) -> dict:
    cat = catalog or load_catalog()
    return {key: spec["label"] for key, spec in cat["fields"].items()}


def enum_label(catalog: dict, enum_name: str, value) -> str:
    for item in catalog.get("enums", {}).get(enum_name) or []:
        if item.get("value") == value or str(item.get("value")) == str(value):
            return str(item.get("label") or value)
    return "" if value is None else str(value)


def field_has_value(field) -> bool:
    """True when a sourced spec object should be shown.

    Null is unknown and is omitted. Boolean false and integer 0 are values.
    An empty list is omitted. Published text can stand in when value is null
    (the UNOLS pattern for a cell that must not be forced into one number).
    """
    if not isinstance(field, dict):
        return False
    value = field.get("value")
    if isinstance(value, bool):
        return True
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return True
    if isinstance(value, str) and value.strip():
        return True
    if isinstance(value, list) and value:
        return True
    if field.get("needs_operator_confirmation"):
        return True
    published = field.get("published") or {}
    text = str(published.get("text") or "").strip()
    return bool(text)


def num_text(value) -> str:
    if isinstance(value, bool) or value is None:
        return ""
    if isinstance(value, float):
        if value.is_integer():
            return str(int(value))
        return format(value, "f").rstrip("0").rstrip(".")
    if isinstance(value, int):
        return str(value)
    return str(value)


UNIT_SUFFIX = {
    "m": " m",
    "m2": " m2",
    "m3": " m3",
    "t": " t",
    "km": " km",
    "kn": " kn",
    "day": " days",
    "L": " L",
    "L/day": " L/day",
    "hp": " hp",
    "kW": " kW",
    "tons": " tons",
    "mm": " mm",
    "person": "",
    "aircraft": "",
}


def lifting_row_text(row: dict, catalog: dict) -> str:
    kind = enum_label(catalog, "lifting_gear_type", row.get("type")) or str(row.get("type") or "")
    bits = [kind] if kind else []
    if row.get("location"):
        bits.append(str(row["location"]))
    if row.get("swl_t") is not None:
        bits.append(num_text(row["swl_t"]) + " t SWL")
    if row.get("outreach_m") is not None:
        bits.append("outreach " + num_text(row["outreach_m"]) + " m")
    if row.get("radius_m") is not None:
        bits.append("at " + num_text(row["radius_m"]) + " m radius")
    if row.get("note"):
        bits.append(str(row["note"]))
    return ", ".join(bits)


def winch_row_text(row: dict) -> str:
    bits = []
    if row.get("purpose"):
        bits.append(str(row["purpose"]))
    if row.get("cable_type"):
        bits.append(str(row["cable_type"]))
    if row.get("diameter_mm") is not None:
        bits.append(num_text(row["diameter_mm"]) + " mm")
    if row.get("length_m") is not None:
        bits.append(num_text(row["length_m"]) + " m")
    if row.get("swl_t") is not None:
        bits.append(num_text(row["swl_t"]) + " t SWL")
    if row.get("breaking_load_t") is not None:
        bits.append(num_text(row["breaking_load_t"]) + " t breaking")
    if row.get("heave_compensated") is True:
        bits.append("heave compensated")
    elif row.get("heave_compensated") is False:
        bits.append("not heave compensated")
    if row.get("note"):
        bits.append(str(row["note"]))
    return ", ".join(bits)


def published_adds_information(key: str, value, formatted: str, published: str) -> bool:
    """False when published text only restates the stored value or field label."""
    import specs_quality as SQ  # noqa: WPS433

    return SQ.published_adds_information(key, value, formatted, published)


def format_spec_value(key: str, field: dict, catalog: dict | None = None) -> str:
    cat = catalog or load_catalog()
    spec = (cat.get("fields") or {}).get(key) or {}
    value = field.get("value")
    unit = field.get("unit") if field.get("unit") is not None else spec.get("unit")
    kind = spec.get("type")
    text = ""
    if kind == "boolean":
        if value is True:
            text = "yes"
        elif value is False:
            text = "no"
    elif kind == "enum":
        text = enum_label(cat, spec.get("enum"), value) or (str(value) if value is not None else "")
    elif kind == "tags":
        tags = value if isinstance(value, list) else []
        labels_out = [enum_label(cat, spec.get("enum"), item) or str(item) for item in tags if item]
        text = "; ".join(labels_out)
    elif kind == "array" and spec.get("row") == "lifting_gear":
        rows = value if isinstance(value, list) else []
        text = "; ".join(lifting_row_text(row, cat) for row in rows if isinstance(row, dict))
    elif kind == "array" and spec.get("row") == "winches":
        rows = value if isinstance(value, list) else []
        text = "; ".join(winch_row_text(row) for row in rows if isinstance(row, dict))
    elif isinstance(value, str) and value.strip():
        text = value.strip()
    elif isinstance(value, (int, float)) and not isinstance(value, bool):
        text = num_text(value) + UNIT_SUFFIX.get(unit or "", "")
    occupied = value is True or value is False or (
        isinstance(value, (int, float)) and not isinstance(value, bool)
    ) or (isinstance(value, str) and value.strip()) or (isinstance(value, list) and value)
    flagged_blank = bool(field.get("needs_operator_confirmation")) and not occupied
    if not text:
        if flagged_blank:
            text = ""
        else:
            published = field.get("published") or {}
            text = str(published.get("text") or "").strip()
    published = field.get("published") or {}
    pub = str(published.get("text") or "").strip()
    if not flagged_blank and pub and published_adds_information(key, value, text, pub):
        text = text + " (published " + pub + ")"
    if field.get("note"):
        text = text + " (" + str(field["note"]) + ")"
    return text.replace("\u2014", "-").replace("\u2013", "-")


def group_filled(spec_fields: dict, catalog: dict | None = None) -> list:
    cat = catalog or load_catalog()
    out = []
    for group in cat["groups"]:
        rows = []
        for key in group["keys"]:
            field = spec_fields.get(key) if isinstance(spec_fields, dict) else None
            if field_has_value(field):
                rows.append((key, cat["fields"][key]["label"], field))
        if rows:
            out.append((group["id"], group["label"], rows))
    return out


# Display groups for the sourced-specifications section. Names follow the Core
# profile accordion where they fit, then the foreign catalog groups, then a
# leftover More specifications bucket for extra rows that do not match.
DISPLAY_GROUPS = [
    {
        "id": "identity",
        "label": "Identity and registry",
        "keys": [
            "hull_number",
            "call_sign",
            "builder",
            "designer",
            "launched",
            "delivered",
            "commissioned",
            "hull_description",
            "ship_type",
            "class_society",
            "class_notation",
            "official_registry_number",
        ],
    },
    {
        "id": "dimensions",
        "label": "Dimensions",
        "keys": [
            "loa_m",
            "lwl_m",
            "length_m",
            "beam_m",
            "draft_amidships_m",
            "draft_max_m",
            "draft_m",
            "hull_depth_m",
            "depth_to_main_deck_m",
            "freeboard_m",
            "side_rail_m",
        ],
    },
    {
        "id": "tonnage",
        "label": "Tonnage",
        "keys": [
            "gross_tonnage_itc",
            "displacement_t",
            "displacement_tons",
            "max_science_load_t",
        ],
    },
    {
        "id": "speed",
        "label": "Speed and endurance",
        "keys": [
            "speed_cruise_kn",
            "speed_max_kn",
            "speed_emergency_kn",
            "speed_kn",
            "range_km",
            "endurance_days",
            "endurance_limited_by",
            "fuel_capacity_l",
            "fuel_consumption_l_per_day",
        ],
    },
    {
        "id": "propulsion",
        "label": "Hull, propulsion and dynamic positioning",
        "keys": [
            "bow_thruster_type",
            "bow_thruster_hp",
            "propulsion_type",
            "propulsion_hp",
            "urn_below_ices_209",
            "ice_class",
            "ice_class_system",
            "dp_class",
            "dp_imo_class",
            "dp_notation",
        ],
    },
    {
        "id": "acoustics",
        "label": "Acoustics",
        "keys": ["noise_standard"],
    },
    {
        "id": "accommodation",
        "label": "Berths and crew counts",
        "keys": [
            "science_berths",
            "science_marine_tech_berths",
            "crew_berths",
            "crew_count",
            "mobility_impaired",
            "berthing_van",
            "total_berths",
            "scientists_max",
            "officers_commissioned",
            "officers_licensed_deck",
            "engineers_licensed",
            "engineers_unlicensed",
            "complement_deck",
            "complement_survey",
            "complement_stewards",
            "complement_electronic_technicians",
            "complement_medical_officer",
            "staterooms_single",
            "staterooms_double",
            "staterooms_other",
            "persons_on_board_max",
        ],
    },
    {
        "id": "labs",
        "label": "Laboratories",
        "keys": [
            "lab_main_m2",
            "lab_wet_m2",
            "lab_additional_m2",
            "lab_library_m2",
            "lab_temperature_controlled_m2",
            "lab_space_m2",
            "science_storage_m2",
            "hazmat_storage_m2",
            "hazmat_storage_m3",
        ],
    },
    {
        "id": "decks",
        "label": "Working decks",
        "keys": [
            "aft_deck_m2",
            "work_deck_m2",
            "ctd_staging_hangar_m2",
            "van_locations_20ft",
            "stern_ramp",
            "removable_bulwarks",
        ],
    },
    {
        "id": "science_support",
        "label": "Science support",
        "keys": [
            "has_moon_pool",
            "moon_pool_length_m",
            "moon_pool_width_m",
            "supports_rov",
            "supports_auv",
            "supports_hov",
            "capability_tags",
        ],
    },
    {
        "id": "lifting_gear",
        "label": "Lifting gear",
        "keys": ["lifting_gear"],
    },
    {
        "id": "winches",
        "label": "Winches",
        "keys": ["winches"],
    },
    {
        "id": "tanks",
        "label": "Tanks and power",
        "keys": ["fuel_capacity_m3", "fresh_water_capacity_m3", "installed_power_kw"],
    },
    {
        "id": "helideck",
        "label": "Helideck",
        "keys": ["has_helideck", "helideck_d_value_m", "helicopter_hangar_capacity"],
    },
    {
        "id": "operating_area",
        "label": "Operating area",
        "keys": ["area_of_operations", "home_port", "normal_operating_area"],
    },
]
MORE_GROUP = {"id": "more", "label": "More specifications", "keys": []}

EXTRA_GROUP_RULES = (
    (re.compile(r"laborator", re.I), "labs"),
    (
        re.compile(
            r"accommodation|complement|science berth|science party|\bberths\b|"
            r"scientists \(maximum",
            re.I,
        ),
        "accommodation",
    ),
    (
        re.compile(
            r"propulsion|main engine|\bengine\b|thruster|ice class|icebreak|"
            r"dynamic positioning|hull type|\bnoise\b",
            re.I,
        ),
        "propulsion",
    ),
    (re.compile(r"speed|range|endurance|sea days|voyage|fuel|cruis", re.I), "speed"),
    (re.compile(r"gross tonnage|displacement|uscg tonnage|maximum load", re.I), "tonnage"),
    (re.compile(r"length|beam|draft|draught|hull length", re.I), "dimensions"),
    (re.compile(r"homeport|operating area|port of registry", re.I), "operating_area"),
    (
        re.compile(
            r"built|builder|launch|deliver|commission|keel|completed|design|"
            r"pennant|type of ship|hull designation|unols class|\bclass\b|"
            r"place of build|acquisition|donation|original owner|\bowner\b|"
            r"\boperator\b|manager|managed|service window|mnf service|"
            r"stri use|\bservice\b|name in the directory|\bhull\b",
            re.I,
        ),
        "identity",
    ),
)


def display_grouped_keys() -> set:
    keys = set()
    for group in DISPLAY_GROUPS:
        keys.update(group["keys"])
    return keys


def extra_group_id(label: str, labels: dict | None = None) -> str:
    """Map an extra-spec label onto a display group. Unknown labels go to more."""
    text = "" if label is None else str(label).strip()
    if not text:
        return MORE_GROUP["id"]
    folded = text.casefold()
    labels = labels or {}
    for group in DISPLAY_GROUPS:
        for key in group["keys"]:
            flabel = labels.get(key)
            if flabel and str(flabel).casefold() == folded:
                return group["id"]
    for pattern, gid in EXTRA_GROUP_RULES:
        if pattern.search(text):
            return gid
    return MORE_GROUP["id"]


def assemble_display_groups(keyed_rows: dict, extra_rows: list, labels: dict | None = None) -> list:
    """Build filled display groups. Empty groups are omitted.

    keyed_rows maps a spec key to (label, html). extra_rows is a list of
    (label, html) from vessel_extra specs. Neither list is filtered here:
    callers decide what is visible. Leftover keyed rows and unmatched extra
    rows land in More specifications so nothing is dropped.
    """
    used_keys = set()
    extra_used = set()
    out = []
    for group in DISPLAY_GROUPS:
        rows = []
        for key in group["keys"]:
            if key in keyed_rows:
                rows.append(keyed_rows[key])
                used_keys.add(key)
        for i, item in enumerate(extra_rows):
            if i in extra_used:
                continue
            label = item[0] if item else ""
            if extra_group_id(label, labels) == group["id"]:
                rows.append(item)
                extra_used.add(i)
        if rows:
            out.append((group["id"], group["label"], rows))
    leftover = []
    for key, item in keyed_rows.items():
        if key not in used_keys:
            leftover.append(item)
    for i, item in enumerate(extra_rows):
        if i not in extra_used:
            leftover.append(item)
    if leftover:
        out.append((MORE_GROUP["id"], MORE_GROUP["label"], leftover))
    return out


def self_test() -> int:
    checks = []

    def ok(name, cond, info=None):
        checks.append((name, bool(cond), info))
        print(("ok " if cond else "FAIL ") + name)

    cat = load_catalog()
    keys = catalog_keys(cat)
    ok("catalog has 24 new fields", len(keys) == 24, len(keys))
    grouped = grouped_keys(cat)
    ok("every field is in a group", set(keys) == grouped, sorted(set(keys) ^ grouped))
    display_keys = display_grouped_keys()
    ok("every catalog field is in a display group", set(keys) <= display_keys, sorted(set(keys) - display_keys))
    display_ids = [g["id"] for g in DISPLAY_GROUPS]
    ok("display group ids unique", len(display_ids) == len(set(display_ids)), display_ids)
    flat = []
    for group in DISPLAY_GROUPS:
        ok(group["id"] + " has a label", bool(group["label"]) and "\u2013" not in group["label"] and "\u2014" not in group["label"])
        for key in group["keys"]:
            flat.append(key)
    ok("display group keys unique", len(flat) == len(set(flat)), [k for k in flat if flat.count(k) > 1])
    extra_labels = []
    extra_path = ROOT / "data/vessel_extra.json"
    if extra_path.exists():
        extra_doc = json.loads(extra_path.read_text(encoding="utf-8"))
        seen = set()
        for rec in (extra_doc.get("vessels") or {}).values():
            for row in rec.get("specs") or []:
                if isinstance(row, dict) and row.get("label"):
                    lab = str(row["label"])
                    if lab not in seen:
                        seen.add(lab)
                        extra_labels.append(lab)
    cat_labels = labels(cat)
    known_gids = {g["id"] for g in DISPLAY_GROUPS} | {MORE_GROUP["id"]}
    mapped = [extra_group_id(lab, cat_labels) for lab in extra_labels]
    ok(
        "extra labels map to a known group",
        extra_labels and all(gid in known_gids for gid in mapped),
        len(extra_labels),
    )
    ok(
        "assemble omits empty groups",
        assemble_display_groups({}, []) == []
        and assemble_display_groups({"loa_m": ("Length overall", "1 m")}, [])[0][0] == "dimensions",
    )
    leftover = assemble_display_groups({"unknown_key": ("Mystery", "x")}, [("Cost", "1")])
    ok(
        "unknown keyed rows and extras land in more",
        leftover == [(MORE_GROUP["id"], MORE_GROUP["label"], [("Mystery", "x"), ("Cost", "1")])],
        leftover,
    )
    blob = CATALOG_PATH.read_text(encoding="utf-8")
    ok("catalog has no em or en dash", "\u2014" not in blob and "\u2013" not in blob)
    ok("unknown is JSON null", "JSON null" in (cat.get("unknown") or ""))
    for enum_name, items in cat["enums"].items():
        values = [i["value"] for i in items]
        ok(enum_name + " values unique", len(values) == len(set(map(str, values))))
    sample = json.loads(FOREIGN_SAMPLE_PATH.read_text(encoding="utf-8"))
    ok("foreign sample is fictitious", sample.get("example_vessel_id") == "DEMO-FOREIGN-SPECS")
    vessels = json.loads((ROOT / "data/vessels.json").read_text(encoding="utf-8").replace(":NaN", ":null"))
    ids = {v["id"] for v in vessels}
    ok("fictitious id is not in the directory", sample["example_vessel_id"] not in ids)
    ok("fictitious name is not a directory ship", not any(v.get("name") == sample.get("example_name") for v in vessels))
    specs = json.loads((ROOT / "data/vessel_specs.json").read_text(encoding="utf-8"))
    filled = 0
    for rec in specs["vessels"].values():
        for key in keys:
            if rec["fields"].get(key) is not None:
                filled += 1
    ok("live vessel_specs values for new keys stay null", filled == 0, filled)
    fields = sample["fields"]
    ok(
        "year restatement is not echoed",
        format_spec_value("launched", {"value": 2004, "published": {"text": "Launched in 2004"}}, cat) == "2004",
    )
    ok(
        "converted feet stay as published",
        "published 274" in format_spec_value("loa_m", {"value": 83.515, "unit": "m", "published": {"text": "274'"}}, cat),
    )
    ok(
        "truncated published text is not echoed",
        "(published" not in format_spec_value(
            "class_notation",
            {"value": "ABS A1 AMS", "published": {"text": "Classification | American Bureau of Shipping as A1 AMS Research Vessel. U.S. Coa"}},
            cat,
        ),
    )
    ok(
        "designed and built by is not echoed",
        format_spec_value(
            "builder",
            {"value": "Halter Marine of Pascagoula, Mississippi", "published": {"text": "designed and built by Halter Marine of Pascagoula, Mississippi"}},
            cat,
        )
        == "Halter Marine of Pascagoula, Mississippi",
    )
    ok("boolean yes", format_spec_value("has_moon_pool", fields["has_moon_pool"], cat).startswith("yes"))
    ok("boolean no", format_spec_value("supports_hov", fields["supports_hov"], cat).startswith("no"))
    ok("dp class 1 labelled", "IMO equipment class 1" in format_spec_value("dp_imo_class", fields["dp_imo_class"], cat))
    ok("tags listed", "Deep multibeam" in format_spec_value("capability_tags", fields["capability_tags"], cat))
    ok("lifting rows", "A-frame" in format_spec_value("lifting_gear", fields["lifting_gear"], cat) and "13 m radius" in format_spec_value("lifting_gear", fields["lifting_gear"], cat))
    ok("winch AHC", "heave compensated" in format_spec_value("winches", fields["winches"], cat))
    ok("null omitted", field_has_value(None) is False and field_has_value({"value": None}) is False)
    ok("false is a value", field_has_value({"value": False}) is True)
    ok("zero is a value", field_has_value({"value": 0}) is True)
    ok("empty list omitted", field_has_value({"value": []}) is False)
    groups = group_filled(fields, cat)
    ids_out = [g[0] for g in groups]
    ok("fixture fills every group", ids_out == [g["id"] for g in cat["groups"]], ids_out)
    empty = group_filled({k: None for k in keys}, cat)
    ok("all-null groups omit the section", empty == [])
    foreign_blob = FOREIGN_SAMPLE_PATH.read_text(encoding="utf-8")
    ok("foreign sample has no em or en dash", "\u2014" not in foreign_blob and "\u2013" not in foreign_blob)
    js_raw = JS_PATH.read_text(encoding="utf-8")
    expected = (
        "/* Twin of data/schema/vessel_spec_fields.json. Do not edit. */\nwindow.RV_VESSEL_SPEC_FIELDS="
        + json.dumps(cat, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
        + "\n"
    )
    ok("js twin matches the catalog", js_raw == expected)
    failed = [c[0] for c in checks if not c[1]]
    print("vessel_spec_fields SUMMARY: %d/%d passed" % (len(checks) - len(failed), len(checks)))
    return 1 if failed else 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Vessel spec field catalog")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.write:
        write_js()
        print("wrote data/vessel_spec_fields.js")
        return 0
    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
