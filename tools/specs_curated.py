#!/usr/bin/env python3
"""Curated vessel-spec overlay: build, merge, and check.

The overlay lives in data/sources/specs_curated.json and is merged over
data/vessel_specs.json at page generation and in the browser. Removing the
overlay file (and its JS twin) backs the batch out. This module does not
write data/vessel_specs.json.

    python3 tools/specs_curated.py --self-test
    python3 tools/specs_curated.py --write --csv PATH --excluded PATH
"""
from __future__ import annotations

import argparse
import csv
import json
import re
from decimal import Decimal, InvalidOperation
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JSON_PATH = ROOT / "data/sources/specs_curated.json"
JS_PATH = ROOT / "data/specs_curated.js"
EXCLUDED_PATH = ROOT / "data/review/specs_curated_excluded.json"
SAMPLE_PATH = ROOT / "data/schema/vessel_specs_sample.json"
CATALOG_PATH = ROOT / "data/schema/vessel_spec_fields.json"
BASE_SPECS_PATH = ROOT / "data/vessel_specs.json"

DASH_CHARS = "\u2010\u2011\u2012\u2013\u2014\u2015\u2212"
ISO_DATE = re.compile(r"^\d{4}(-\d{2}){0,2}$")
LIST_FIELDS = {"capability_tags"}
NUMERIC_UNITS = {
    "loa_m": "m",
    "lwl_m": "m",
    "length_m": "m",
    "beam_m": "m",
    "draft_amidships_m": "m",
    "draft_max_m": "m",
    "draft_m": "m",
    "hull_depth_m": "m",
    "depth_to_main_deck_m": "m",
    "freeboard_m": "m",
    "side_rail_m": "m",
    "lab_main_m2": "m2",
    "lab_wet_m2": "m2",
    "lab_additional_m2": "m2",
    "lab_library_m2": "m2",
    "lab_temperature_controlled_m2": "m2",
    "lab_space_m2": "m2",
    "science_storage_m2": "m2",
    "hazmat_storage_m2": "m2",
    "hazmat_storage_m3": "m3",
    "aft_deck_m2": "m2",
    "work_deck_m2": "m2",
    "ctd_staging_hangar_m2": "m2",
    "displacement_t": "t",
    "displacement_tons": "tons",
    "max_science_load_t": "t",
    "speed_cruise_kn": "kn",
    "speed_max_kn": "kn",
    "speed_emergency_kn": "kn",
    "speed_kn": "kn",
    "range_km": "km",
    "endurance_days": "day",
    "fuel_capacity_l": "L",
    "fuel_consumption_l_per_day": "L/day",
    "bow_thruster_hp": "hp",
    "propulsion_hp": "hp",
    "moon_pool_length_m": "m",
    "moon_pool_width_m": "m",
    "fuel_capacity_m3": "m3",
    "fresh_water_capacity_m3": "m3",
    "installed_power_kw": "kW",
    "helideck_d_value_m": "m",
}
INTEGER_FIELDS = {
    "science_berths",
    "science_marine_tech_berths",
    "crew_berths",
    "crew_count",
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
    "van_locations_20ft",
    "persons_on_board_max",
    "helicopter_hangar_capacity",
    "launched",
    "delivered",
    "commissioned",
    "gross_tonnage_itc",
}
YEAR_FIELDS = {"launched", "delivered", "commissioned"}
KINDS = {"fill_empty", "no_spec_row", "new_field", "confirms", "replace"}
CONFIRM_LABEL = "Sources differ; operator confirmation requested"


def fold_dashes(text: str) -> str:
    out = str(text)
    for ch in DASH_CHARS:
        out = out.replace(ch, "-")
    return out


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def field_keys() -> list:
    return list(load_json(SAMPLE_PATH)["fields"])


_CATALOG = None


def load_catalog() -> dict:
    global _CATALOG
    if _CATALOG is None:
        _CATALOG = load_json(CATALOG_PATH)
    return _CATALOG


def load_overlay() -> dict:
    if not JSON_PATH.exists():
        return {"vessels": {}}
    return load_json(JSON_PATH)


def load_base_specs() -> dict:
    return load_json(BASE_SPECS_PATH).get("vessels") or {}


def value_occupied(field) -> bool:
    """True when the stored .value is occupied. Published-only cells stay blank."""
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
    return False


def field_has_value(field) -> bool:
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
    published = field.get("published") or {}
    return bool(str(published.get("text") or field.get("published_text") or "").strip())


def tag_list(field) -> list:
    if not isinstance(field, dict):
        return []
    value = field.get("value")
    if isinstance(value, list):
        return [str(item) for item in value if item not in (None, "")]
    if isinstance(value, str) and value.strip():
        return [value.strip()]
    return []


def parse_number(raw):
    if raw is None:
        return None
    text = str(raw).strip().replace(",", "")
    if not text:
        return None
    try:
        num = Decimal(text)
    except (InvalidOperation, ValueError):
        return None
    if num == num.to_integral_value():
        return int(num)
    return float(num)


def parse_bool(raw):
    text = str(raw).strip().lower()
    if text in {"true", "t", "yes", "y", "1"}:
        return True
    if text in {"false", "f", "no", "n", "0"}:
        return False
    return None


def values_equal(key: str, left, right, catalog: dict) -> bool:
    spec = (catalog.get("fields") or {}).get(key) or {}
    kind = spec.get("type")
    if kind == "tags" or key in LIST_FIELDS:
        return set(tag_list({"value": left})) == set(tag_list({"value": right}))
    if isinstance(left, bool) or isinstance(right, bool) or kind == "boolean":
        return left is right
    if isinstance(left, (int, float)) and isinstance(right, (int, float)) and not isinstance(left, bool) and not isinstance(right, bool):
        return abs(float(left) - float(right)) < 1e-6
    if left is None or right is None:
        return left is right
    return fold_dashes(str(left)).strip() == fold_dashes(str(right)).strip()


def base_value(field):
    if not isinstance(field, dict):
        return None
    return field.get("value")


def parse_csv_value(key: str, raw, catalog: dict):
    spec = (catalog.get("fields") or {}).get(key) or {}
    kind = spec.get("type")
    if kind == "boolean":
        return parse_bool(raw)
    if kind == "enum" and spec.get("enum") == "dp_imo_class":
        num = parse_number(raw)
        return num
    if kind == "tags" or key in LIST_FIELDS:
        text = fold_dashes(str(raw or "")).strip()
        return text or None
    if kind in {"number", "integer"} or key in INTEGER_FIELDS or key in NUMERIC_UNITS:
        if key in INTEGER_FIELDS or kind == "integer":
            num = parse_number(raw)
            if num is None:
                return fold_dashes(str(raw)).strip() if raw not in (None, "") else None
            return int(num) if not isinstance(num, bool) else num
        return parse_number(raw)
    if raw is None:
        return None
    text = fold_dashes(str(raw)).strip()
    return text or None


def spec_unit(key: str, catalog: dict, csv_unit: str):
    spec = (catalog.get("fields") or {}).get(key) or {}
    if spec.get("unit") is not None:
        return spec["unit"]
    if key in NUMERIC_UNITS:
        return NUMERIC_UNITS[key]
    if key == "gross_tonnage_itc":
        return None
    unit = (csv_unit or "").strip()
    return unit or None


def enum_ok(key: str, value, catalog: dict) -> bool:
    spec = (catalog.get("fields") or {}).get(key) or {}
    if spec.get("type") != "enum" and spec.get("type") != "tags":
        return True
    enum_name = spec.get("enum")
    allowed = [(item.get("value")) for item in (catalog.get("enums") or {}).get(enum_name) or []]
    if spec.get("type") == "tags":
        tags = value if isinstance(value, list) else [value]
        return all(tag in allowed for tag in tags)
    return value in allowed


def csv_rows(path: Path) -> list:
    with path.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def excluded_pairs(path: Path) -> set:
    pairs = set()
    with path.open(encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            vid = (row.get("vessel_id") or "").strip()
            field = (row.get("field") or "").strip()
            if vid and field:
                pairs.add((vid, field))
    return pairs


def make_entry(row: dict, value, unit, catalog: dict) -> dict:
    pub_num = parse_number(row.get("published_number"))
    pub_unit = (row.get("published_unit") or "").strip() or None
    published_text = fold_dashes(row.get("published_text") or "")
    as_of = (row.get("as_of") or "").strip()
    basis = (row.get("as_of_basis") or "").strip() or None
    entry = {
        "value": value,
        "unit": unit,
        "source_url": (row.get("source_url") or "").strip(),
        "published_text": published_text,
        "published": {"text": published_text, "number": pub_num, "unit": pub_unit},
        "as_of": as_of,
        "as_of_basis": basis,
        "basis": basis,
        "kind": (row.get("kind") or "").strip(),
        "confidence": (row.get("confidence") or "").strip() or None,
        "source_sha256": (row.get("source_sha256") or "").strip() or None,
    }
    return entry


def build_overlay(approved_csv: Path, excluded_csv: Path) -> tuple[dict, list, dict]:
    catalog = load_catalog()
    keys = set(field_keys())
    excluded = excluded_pairs(excluded_csv)
    base = load_base_specs()
    skipped = []
    grouped = {}
    for row in csv_rows(approved_csv):
        vid = (row.get("vessel_id") or "").strip()
        field = (row.get("field") or "").strip()
        kind = (row.get("kind") or "").strip()
        name = (row.get("name") or "").strip()
        if not vid or not field:
            skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "missing vessel_id or field"})
            continue
        if (vid, field) in excluded:
            skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "listed in excluded conflicts"})
            continue
        if field not in keys:
            skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "field not in schema"})
            continue
        if kind not in KINDS:
            skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "unknown kind"})
            continue
        url = (row.get("source_url") or "").strip()
        published_text = fold_dashes(row.get("published_text") or "").strip()
        if not url.startswith(("https://", "http://")) or not published_text:
            skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "missing source_url or published_text"})
            continue
        if not ISO_DATE.match((row.get("as_of") or "").strip()):
            skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "as_of is not an ISO date"})
            continue
        value = parse_csv_value(field, row.get("value"), catalog)
        unit = spec_unit(field, catalog, row.get("unit") or "")
        spec = (catalog.get("fields") or {}).get(field) or {}
        if spec.get("type") in {"enum", "tags"} and not enum_ok(field, [value] if spec.get("type") == "tags" else value, catalog):
            skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "value not in schema enum", "value": row.get("value")})
            continue
        csv_unit = (row.get("unit") or "").strip()
        if field in NUMERIC_UNITS and csv_unit and csv_unit != NUMERIC_UNITS[field]:
            skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "unit does not match schema", "unit": csv_unit})
            continue
        if spec.get("unit") and csv_unit and csv_unit != spec["unit"]:
            skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "unit does not match schema", "unit": csv_unit})
            continue
        rec = grouped.setdefault(vid, {"name": name, "fields": {}})
        if not rec.get("name") and name:
            rec["name"] = name
        entry = make_entry(row, value, unit, catalog)
        if field in LIST_FIELDS:
            existing = rec["fields"].get(field)
            tags = tag_list(existing) if existing else []
            if value and value not in tags:
                tags.append(value)
            if existing:
                existing["value"] = tags
                if existing.get("kind") != "new_field" and kind == "new_field":
                    existing["kind"] = kind
            else:
                entry["value"] = tags
                rec["fields"][field] = entry
            continue
        if field in rec["fields"]:
            skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "duplicate field in batch"})
            continue
        rec["fields"][field] = entry

    applied = {"fill_empty": 0, "no_spec_row": 0, "new_field": 0, "confirms": 0, "replace": 0}
    vessels_out = {}
    for vid in sorted(grouped):
        rec = grouped[vid]
        base_fields = (base.get(vid) or {}).get("fields") or {}
        fields_out = {}
        for field, entry in rec["fields"].items():
            kind = entry.get("kind")
            current = base_fields.get(field)
            if field in LIST_FIELDS:
                if field_has_value(current) and kind != "confirms":
                    current_tags = tag_list(current)
                    extra = [tag for tag in tag_list(entry) if tag not in current_tags]
                    if extra:
                        entry = dict(entry)
                        entry["value"] = extra
                        fields_out[field] = entry
                        applied[kind] = applied.get(kind, 0) + 1
                    else:
                        skipped.append({"vessel_id": vid, "field": field, "kind": kind, "reason": "capability tags already present"})
                    continue
            elif field_has_value(current):
                if values_equal(field, base_value(current), entry.get("value"), catalog):
                    if kind != "confirms":
                        entry = dict(entry)
                        entry["kind"] = "confirms"
                        entry["applied_as"] = "confirms_existing_equal"
                    fields_out[field] = entry
                    applied["confirms"] += 1
                    continue
                if kind == "replace":
                    entry = dict(entry)
                    entry["previous_value"] = base_value(current)
                    fields_out[field] = entry
                    applied["replace"] = applied.get("replace", 0) + 1
                    continue
                if kind == "confirms":
                    skipped.append(
                        {
                            "vessel_id": vid,
                            "field": field,
                            "kind": kind,
                            "reason": "confirm no longer matches base value",
                            "base": base_value(current),
                            "overlay": entry.get("value"),
                        }
                    )
                    continue
                reason = (
                    "base already stores a published cell (value left blank)"
                    if not value_occupied(current)
                    else "base now has a different non-empty value"
                )
                skipped.append(
                    {
                        "vessel_id": vid,
                        "field": field,
                        "kind": kind,
                        "reason": reason,
                        "base": base_value(current),
                        "overlay": entry.get("value"),
                    }
                )
                continue
            fields_out[field] = entry
            applied[kind] = applied.get(kind, 0) + 1
        if fields_out:
            vessels_out[vid] = {"name": rec.get("name") or vid, "fields": fields_out}

    doc = {
        "schema": "rv-specs-curated/2026-12",
        "license": "CC BY 4.0",
        "attribution": "Data compiled by Doug White / researchvessels.org",
        "extracted": "2026-12-05",
        "note": "Curated overlay of sourced specification values. Merged over data/vessel_specs.json at load and page generation. Remove this file and data/specs_curated.js to back out the batch. This file does not change data/vessel_specs.json or data/vessels.json.",
        "counts": applied,
        "vessels": vessels_out,
    }
    excluded_doc = {
        "note": "Vessel and field pairs from the stage-2 excluded-conflicts list. The curated overlay must not include these pairs.",
        "pairs": [{"vessel_id": vid, "field": field} for vid, field in sorted(excluded)],
    }
    return doc, skipped, excluded_doc


def copy_confirmation(out, overlay_field):
    """Copy operator-confirmation metadata onto a merged field."""
    if not isinstance(overlay_field, dict):
        return out
    flagged = bool(overlay_field.get("needs_operator_confirmation"))
    alts = overlay_field.get("alternates")
    note = overlay_field.get("note")
    if not flagged and not alts and not note:
        return out
    result = dict(out) if isinstance(out, dict) else {}
    if flagged:
        result["needs_operator_confirmation"] = True
    if alts:
        result["alternates"] = alts
    if note and not result.get("note"):
        result["note"] = note
    return result


def merge_field(key: str, base_field, overlay_field) -> dict | None:
    if overlay_field is None:
        return base_field if isinstance(base_field, dict) or base_field is None else base_field
    kind = (overlay_field or {}).get("kind")
    if key in LIST_FIELDS:
        base_tags = tag_list(base_field)
        overlay_tags = tag_list(overlay_field)
        merged_tags = list(base_tags)
        for tag in overlay_tags:
            if tag not in merged_tags:
                merged_tags.append(tag)
        if not merged_tags:
            return base_field if field_has_value(base_field) else overlay_field
        if field_has_value(base_field) and isinstance(base_field, dict):
            out = dict(base_field)
            out["value"] = merged_tags
            if not out.get("source_url"):
                out["source_url"] = overlay_field.get("source_url")
            return copy_confirmation(out, overlay_field)
        out = dict(overlay_field)
        out["value"] = merged_tags
        return out
    if kind == "replace":
        return overlay_field
    if field_has_value(base_field):
        if kind == "confirms" or values_equal(key, base_value(base_field), overlay_field.get("value"), load_catalog()):
            out = base_field if isinstance(base_field, dict) else {}
            if isinstance(base_field, dict) and not base_field.get("source_url") and overlay_field.get("source_url"):
                out = dict(base_field)
                out["source_url"] = overlay_field.get("source_url")
                if not out.get("as_of"):
                    out["as_of"] = overlay_field.get("as_of")
            return copy_confirmation(out, overlay_field)
        return base_field
    return overlay_field


def merge_fields(base_fields: dict | None, overlay_fields: dict | None) -> dict:
    out = dict(base_fields or {})
    for key, overlay_field in (overlay_fields or {}).items():
        out[key] = merge_field(key, out.get(key), overlay_field)
    return out


def merge_specs_map(base_vessels: dict | None, overlay: dict | None = None) -> dict:
    overlay = overlay if overlay is not None else load_overlay()
    overlay_vessels = overlay.get("vessels") or {}
    merged = {}
    for vid, rec in (base_vessels or {}).items():
        fields = rec.get("fields") if isinstance(rec, dict) else None
        ov = (overlay_vessels.get(vid) or {}).get("fields")
        merged[vid] = dict(rec)
        merged[vid]["fields"] = merge_fields(fields or {}, ov)
    for vid, rec in overlay_vessels.items():
        if vid in merged:
            continue
        merged[vid] = {
            "name": rec.get("name") or vid,
            "fields": merge_fields({}, rec.get("fields") or {}),
        }
    return merged


def dump_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def write_js(doc: dict) -> None:
    body = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    JS_PATH.write_text(
        "/* Twin of data/sources/specs_curated.json. Do not edit. */\nwindow.RV_SPECS_CURATED="
        + body
        + "\n",
        encoding="utf-8",
    )


def write_overlay(doc: dict, excluded_doc: dict) -> None:
    dump_json(JSON_PATH, doc)
    dump_json(EXCLUDED_PATH, excluded_doc)
    write_js(doc)


def overlay_js_matches(doc: dict) -> bool:
    if not JS_PATH.exists():
        return False
    raw = JS_PATH.read_text(encoding="utf-8")
    body = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    expected = "/* Twin of data/sources/specs_curated.json. Do not edit. */\nwindow.RV_SPECS_CURATED=" + body + "\n"
    return raw == expected


def self_test() -> int:
    checks = []

    def ok(name, cond, info=None):
        checks.append((name, bool(cond), info))
        print(("ok " if cond else "FAIL ") + name + ("" if cond or info is None else " " + str(info)))

    catalog = load_catalog()
    base = {"speed_cruise_kn": {"value": 11, "unit": "kn", "source_url": "https://example.org/a"}}
    overlay = {
        "speed_cruise_kn": {
            "value": 12,
            "unit": "kn",
            "kind": "fill_empty",
            "source_url": "https://example.org/b",
            "published_text": "12 kn",
        }
    }
    merged = merge_fields(base, overlay)
    ok("fill_empty does not overwrite a different base value", merged["speed_cruise_kn"]["value"] == 11)
    tags_base = {"capability_tags": {"value": ["rov_support"], "source_url": "https://example.org/a"}}
    tags_ov = {"capability_tags": {"value": ["hov_support", "rov_support"], "kind": "new_field", "source_url": "https://example.org/b", "published_text": "ROV"}}
    tag_merged = merge_fields(tags_base, tags_ov)
    ok("capability_tags append", tag_merged["capability_tags"]["value"] == ["rov_support", "hov_support"])
    empty_base = {"supports_rov": None}
    fill = {"supports_rov": {"value": True, "kind": "fill_empty", "source_url": "https://example.org/c", "published_text": "ROV"}}
    ok("empty base is filled", merge_fields(empty_base, fill)["supports_rov"]["value"] is True)
    confirm = {"speed_cruise_kn": {"value": 11, "kind": "confirms", "source_url": "https://example.org/d", "published_text": "11"}}
    confirmed = merge_fields(base, confirm)
    ok("confirms keeps the base value", confirmed["speed_cruise_kn"]["value"] == 11 and confirmed["speed_cruise_kn"]["source_url"] == "https://example.org/a")
    replace = {
        "speed_cruise_kn": {
            "value": 12,
            "unit": "kn",
            "kind": "replace",
            "previous_value": 11,
            "source_url": "https://example.org/e",
            "published_text": "12 kn",
            "needs_operator_confirmation": True,
            "alternates": [{"value": 11, "unit": "kn", "source_url": "https://example.org/a", "published_text": "11", "as_of": "2015-08-18"}],
        }
    }
    replaced = merge_fields(base, replace)
    ok(
        "replace overwrites a different base value",
        replaced["speed_cruise_kn"]["value"] == 12 and replaced["speed_cruise_kn"].get("previous_value") == 11,
    )
    ok(
        "replace keeps operator confirmation metadata",
        replaced["speed_cruise_kn"].get("needs_operator_confirmation") is True
        and len(replaced["speed_cruise_kn"].get("alternates") or []) == 1,
    )
    confirm_flag = {
        "speed_cruise_kn": {
            "value": 11,
            "kind": "confirms",
            "source_url": "https://example.org/d",
            "published_text": "11",
            "needs_operator_confirmation": True,
            "alternates": [{"value": 12, "unit": "kn", "source_url": "https://example.org/b", "published_text": "12 kn", "as_of": "2026-12-05"}],
        }
    }
    flagged = merge_fields(base, confirm_flag)
    ok(
        "confirms with a flag keeps the base value and copies alternates",
        flagged["speed_cruise_kn"]["value"] == 11
        and flagged["speed_cruise_kn"].get("needs_operator_confirmation") is True
        and flagged["speed_cruise_kn"]["alternates"][0]["value"] == 12,
    )
    ok("boolean parse", parse_csv_value("has_moon_pool", "True", catalog) is True)
    ok("enum parse", parse_csv_value("class_society", "DNV", catalog) == "DNV")
    ok("fold dashes", fold_dashes("a\u2013b") == "a-b")

    if JSON_PATH.exists():
        doc = load_overlay()
        excluded = load_json(EXCLUDED_PATH) if EXCLUDED_PATH.exists() else {"pairs": []}
        pairs = {(row["vessel_id"], row["field"]) for row in excluded.get("pairs") or []}
        base_map = load_base_specs()
        bad_over = False
        missing_src = False
        dash = False
        blob = JSON_PATH.read_text(encoding="utf-8")
        dash = "\u2013" in blob or "\u2014" in blob
        for vid, rec in (doc.get("vessels") or {}).items():
            for key, entry in (rec.get("fields") or {}).items():
                if (vid, key) in pairs:
                    bad_over = True
                url = entry.get("source_url") or ""
                if (not url.startswith("https://") and not url.startswith("http://")) or not str(entry.get("published_text") or "").strip():
                    missing_src = True
                base_field = ((base_map.get(vid) or {}).get("fields") or {}).get(key)
                kind = entry.get("kind")
                if kind == "replace":
                    if "previous_value" not in entry:
                        bad_over = True
                elif kind != "confirms" and key not in LIST_FIELDS and field_has_value(base_field):
                    if not values_equal(key, base_value(base_field), entry.get("value"), catalog):
                        bad_over = True
                if entry.get("needs_operator_confirmation"):
                    alts = entry.get("alternates")
                    if not isinstance(alts, list) or not alts:
                        missing_src = True
                    else:
                        for alt in alts:
                            url = (alt or {}).get("source_url") or ""
                            if (not url.startswith("https://") and not url.startswith("http://")) or not str((alt or {}).get("published_text") or "").strip():
                                missing_src = True
        ok("committed overlay has sources", not missing_src)
        ok("committed overlay avoids excluded pairs and overwrites", not bad_over)
        ok("overlay json has no em or en dash", not dash)
        ok("js twin matches json", overlay_js_matches(doc))
        ok("base spec file still has null foreign keys on Atlantis", ((base_map.get("MV-0112") or {}).get("fields") or {}).get("supports_rov") is None)

    failed = [c[0] for c in checks if not c[1]]
    print("specs_curated SUMMARY: %d/%d passed" % (len(checks) - len(failed), len(checks)))
    return 1 if failed else 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Curated vessel spec overlay")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--csv", type=Path, default=None)
    parser.add_argument("--excluded", type=Path, default=None)
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.write:
        csv_path = args.csv
        excluded_path = args.excluded
        if csv_path is None:
            for candidate in (
                Path("/cursor/stores/bot/rvspecs/stage2_approved.csv"),
                Path("/cursor/stores/store-8409e590-81ff-486a-b3e2-50837e78545f/rvspecs/stage2_approved.csv"),
            ):
                if candidate.exists():
                    csv_path = candidate
                    break
        if excluded_path is None:
            for candidate in (
                Path("/cursor/stores/bot/rvspecs/stage2_conflicts_excluded.csv"),
                Path("/cursor/stores/store-8409e590-81ff-486a-b3e2-50837e78545f/rvspecs/stage2_conflicts_excluded.csv"),
            ):
                if candidate.exists():
                    excluded_path = candidate
                    break
        if csv_path is None or excluded_path is None or not csv_path.exists() or not excluded_path.exists():
            raise SystemExit("approved CSV and excluded CSV are required for --write")
        doc, skipped, excluded_doc = build_overlay(csv_path, excluded_path)
        skip_path = ROOT / "data/review/specs_curated_skipped.json"
        dump_json(
            skip_path,
            {
                "note": "Approved CSV rows not applied to the overlay. Base files were not changed.",
                "count": len(skipped),
                "rows": skipped,
            },
        )
        import specs_quality as SQ  # noqa: WPS433

        doc, _changes, _flagged = SQ.clean_overlay(doc)
        write_overlay(doc, excluded_doc)
        print("wrote", JSON_PATH)
        print("applied", json.dumps(doc.get("counts")))
        print("skipped", len(skipped))
        return 0
    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
