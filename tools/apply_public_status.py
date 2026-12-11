#!/usr/bin/env python3
"""Copy reviewed ship status onto the public vessel downloads.

Reads data/vessels.json and data/vessel_status.json. On each vessel record:

- legacy_status keeps the previous public status value (active, out of
  service, under construction, or null). A missing status key is null.
- status is the reviewed label shown on the site. An overlay row wins.
  With no overlay, the value is the same mapping as RV.normStatus in
  assets/app.js (legacy active and Unknown become Unconfirmed, never Active).
- status_date and status_source are copied from the overlay, including a
  null and a year-only date. They are null when the overlay has no row.

Record ids, order, and every other field stay as they are. The script
rewrites data/vessels.json and data/vessels.js. Run tools/build_api_v1.py
afterwards so api/v1/vessels.json stays a byte copy.

    python3 tools/apply_public_status.py
    python3 tools/apply_public_status.py --check
    python3 tools/apply_public_status.py --self-test

Stdlib only. Not a site build step.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VESSELS_JSON = ROOT / "data" / "vessels.json"
VESSELS_JS = ROOT / "data" / "vessels.js"
STATUS_JSON = ROOT / "data" / "vessel_status.json"

JS_HEADER = (
    "/* Generated from data/vessels.json so pages work when opened from disk (file://).\n"
    "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org.\n"
    "   vessels.json is a bare array (no top-level license key) so existing page scripts keep working. */\n"
)
JS_ASSIGN = "window.RV_VESSELS="

# Same list and same fallback as assets/app.js normStatus.
STATUS_LEVELS = (
    "Active",
    "Listed",
    "Probable",
    "Dormant",
    "Unconfirmed",
    "Under Construction",
    "Retired",
)
PUBLIC_KEYS = ("legacy_status", "status", "status_date", "status_source")
# Six registry ids have no overlay row. All six are platform aliases whose
# vessel pages redirect. Their download status is norm_status of the legacy
# value (active -> Unconfirmed), not the platform page's own status.
NO_OVERLAY_IDS = (
    "MV-0054",
    "MV-0280",
    "MV-0462",
    "MV-0974",
    "MV-1092",
    "MV-1099",
)


def norm_status(value) -> str:
    text = "" if value is None else str(value).strip()
    if text in STATUS_LEVELS:
        return text
    low = text.lower()
    if low in ("out of service", "retired", "scrapped", "lost"):
        return "Retired"
    if low in ("under construction", "in construction", "building"):
        return "Under Construction"
    return "Unconfirmed"


def legacy_value(rec: dict):
    """Previous public status. Prefer legacy_status so a second run is stable."""
    if "legacy_status" in rec:
        return rec.get("legacy_status")
    if "status" in rec:
        return rec.get("status")
    return None


def reviewed_status(legacy, overlay) -> str:
    if isinstance(overlay, dict) and overlay.get("status") is not None:
        return norm_status(overlay.get("status"))
    return norm_status(legacy)


def copy_field(overlay, key):
    if not isinstance(overlay, dict) or key not in overlay:
        return None
    value = overlay.get(key)
    if value is None or isinstance(value, str):
        return value
    return None


def apply_record(rec: dict, overlay) -> dict:
    if not isinstance(rec, dict):
        raise ValueError("vessel record is not an object")
    legacy = legacy_value(rec)
    reviewed = reviewed_status(legacy, overlay)
    date = copy_field(overlay, "status_date")
    source = copy_field(overlay, "status_source")
    out = {}
    placed = False

    def place() -> None:
        nonlocal placed
        if placed:
            return
        out["legacy_status"] = legacy
        out["status"] = reviewed
        out["status_date"] = date
        out["status_source"] = source
        placed = True

    for key, value in rec.items():
        if key in PUBLIC_KEYS:
            place()
            continue
        if key == "type" and not placed:
            place()
        out[key] = value
    place()
    return out


def apply_vessels(vessels: list, status_doc: dict) -> list:
    if not isinstance(vessels, list):
        raise ValueError("vessels.json must be a JSON array")
    overlay_map = {}
    if isinstance(status_doc, dict):
        raw = status_doc.get("vessels")
        if isinstance(raw, dict):
            overlay_map = raw
    out = []
    seen = set()
    for rec in vessels:
        if not isinstance(rec, dict) or not isinstance(rec.get("id"), str):
            raise ValueError("vessel record is missing an id")
        vid = rec["id"]
        if vid in seen:
            raise ValueError("duplicate vessel id " + vid)
        seen.add(vid)
        out.append(apply_record(rec, overlay_map.get(vid)))
    return out


def dumps_vessels(vessels: list) -> str:
    return json.dumps(vessels, ensure_ascii=False, separators=(",", ":")) + "\n"


def js_text(payload: str) -> str:
    return JS_HEADER + JS_ASSIGN + payload


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def build_outputs(root: Path) -> tuple[str, str]:
    vessels = load_json(root / "data" / "vessels.json")
    status_doc = load_json(root / "data" / "vessel_status.json")
    updated = apply_vessels(vessels, status_doc)
    payload = dumps_vessels(updated)
    return payload, js_text(payload)


def write_outputs(root: Path, payload: str, js: str) -> None:
    (root / "data" / "vessels.json").write_text(payload, encoding="utf-8")
    (root / "data" / "vessels.js").write_text(js, encoding="utf-8")


def check_outputs(root: Path, payload: str, js: str) -> int:
    vpath = root / "data" / "vessels.json"
    jpath = root / "data" / "vessels.js"
    have_v = vpath.read_text(encoding="utf-8") if vpath.is_file() else ""
    have_j = jpath.read_text(encoding="utf-8") if jpath.is_file() else ""
    if have_v == payload and have_j == js:
        print("apply_public_status: no change")
        return 0
    print("apply_public_status: changed")
    return 1


def self_test() -> int:
    fails = []

    def check(name: str, ok: bool) -> None:
        if not ok:
            fails.append(name)
        print(("ok " if ok else "FAIL ") + name)

    overlay = {
        "status": "Listed",
        "legacy_status": "out of service",
        "status_date": "2026-11-18",
        "status_source": "operator-supplied ship page",
        "status_basis": "not copied",
        "status_url": "https://example.test/ship",
    }
    rec = {
        "id": "MV-0004",
        "name": "Abate Molina",
        "country": "Chile",
        "status": "active",
        "type": "Vessel",
        "len": 44.2,
    }
    out = apply_record(rec, overlay)
    check("overlay status wins and legacy stays the public value",
          out["status"] == "Listed" and out["legacy_status"] == "active")
    check("date and source are copied and basis is not",
          out["status_date"] == "2026-11-18"
          and out["status_source"] == "operator-supplied ship page"
          and "status_basis" not in out
          and "status_url" not in out)
    check("other fields and order stay",
          list(out.keys()) == [
              "id", "name", "country", "legacy_status", "status",
              "status_date", "status_source", "type", "len",
          ]
          and out["len"] == 44.2 and out["name"] == "Abate Molina")

    year = apply_record(
        {"id": "MV-0334", "status": "out of service", "type": "Vessel"},
        {"status": "Retired", "status_date": "2002", "status_source": None},
    )
    check("year-only date and null source are copied",
          year["status"] == "Retired"
          and year["legacy_status"] == "out of service"
          and year["status_date"] == "2002"
          and year["status_source"] is None)

    bare = apply_record(
        {"id": "MV-0054", "name": "Alvin (DSV)", "status": "active", "type": "Vessel"},
        None,
    )
    check("no overlay uses the ship mapping, active becomes Unconfirmed",
          bare["status"] == "Unconfirmed"
          and bare["legacy_status"] == "active"
          and bare["status_date"] is None
          and bare["status_source"] is None)
    check("legacy Unknown becomes Unconfirmed", norm_status("Unknown") == "Unconfirmed")
    check("legacy null becomes Unconfirmed", norm_status(None) == "Unconfirmed")
    check("under construction maps", norm_status("under construction") == "Under Construction")

    missing_key = apply_record(
        {"id": "MV-0168", "name": "Example", "type": "Vessel"},
        {"status": "Listed", "status_date": "2026-12-08", "status_source": "owner page"},
    )
    check("missing status key is null legacy and fields sit before type",
          missing_key["legacy_status"] is None
          and missing_key["status"] == "Listed"
          and list(missing_key.keys()) == [
              "id", "name", "legacy_status", "status", "status_date",
              "status_source", "type",
          ])

    again = apply_record(out, overlay)
    check("second run does not rewrite legacy from the reviewed status",
          again == out and again["legacy_status"] == "active")

    rows = apply_vessels(
        [
            {"id": "MV-0001", "status": "out of service", "type": "Vessel"},
            {"id": "MV-0423", "status": "active", "type": "Vessel"},
        ],
        {"vessels": {
            "MV-0001": {"status": "Retired", "status_date": None, "status_source": None},
            "MV-0423": {
                "status": "Active",
                "status_date": "2026-11-27",
                "status_source": "R2R cruise catalog (CC0)",
            },
        }},
    )
    check("ids stay in order", [r["id"] for r in rows] == ["MV-0001", "MV-0423"])
    check("Sharp sample",
          rows[1]["status"] == "Active"
          and rows[1]["legacy_status"] == "active"
          and rows[1]["status_date"] == "2026-11-27"
          and rows[1]["status_source"] == "R2R cruise catalog (CC0)")
    payload = dumps_vessels(rows)
    check("js wrapper matches the json payload",
          js_text(payload).endswith(JS_ASSIGN + payload)
          and payload.endswith("\n")
          and json.loads(payload)[1]["status"] == "Active")

    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Publish reviewed ship status on the vessel downloads")
    parser.add_argument("--check", action="store_true", help="exit 1 when a committed file would change")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    payload, js = build_outputs(ROOT)
    if args.check:
        return check_outputs(ROOT, payload, js)
    write_outputs(ROOT, payload, js)
    vessels = json.loads(payload)
    counts = {}
    legacy_counts = {}
    for rec in vessels:
        counts[rec["status"]] = counts.get(rec["status"], 0) + 1
        key = "null" if rec["legacy_status"] is None else str(rec["legacy_status"])
        legacy_counts[key] = legacy_counts.get(key, 0) + 1
    print(json.dumps({
        "records": len(vessels),
        "status": counts,
        "legacy_status": legacy_counts,
        "no_overlay_ids": list(NO_OVERLAY_IDS),
    }, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
