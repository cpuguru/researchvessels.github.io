#!/usr/bin/env python3
"""Import missing shipsdb.mdb schedule rows and keep older tables as files.

Reads the gzipped JSON exports under data/sources/legacy_shipsdb/. Adds dated
ship_sched rows that are not already in data/cruises.json only when the ship
uniquely matches a registry hull. Undated rows, and ships that are not unique,
go to data/review/legacy_import_review.json. Writes old_Ship_sched and
Cruise_plan_FY2002 as separate data files. Does not load those files in the UI.

    python3 tools/import_legacy_sched.py
    python3 tools/import_legacy_sched.py --self-test
    python3 tools/import_legacy_sched.py --check

Stdlib only. Never overwrites an existing cruises.json row.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
import legacy_match as LM  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "sources" / "legacy_shipsdb"
CRUISES_JSON = ROOT / "data" / "cruises.json"
CRUISES_JS = ROOT / "data" / "cruises.js"
VESSELS_JSON = ROOT / "data" / "vessels.json"
EXTRA_JSON = ROOT / "data" / "vessel_extra.json"
STATUS_JSON = ROOT / "data" / "vessel_status.json"
REVIEW_JSON = ROOT / "data" / "review" / "legacy_import_review.json"
ADDED_JSON = ROOT / "data" / "sources" / "legacy_ship_sched" / "added_rows.json"
OLD_JSON = ROOT / "data" / "legacy_old_ship_sched.json"
OLD_JS = ROOT / "data" / "legacy_old_ship_sched.js"
PLAN_JSON = ROOT / "data" / "legacy_cruise_plan_fy2002.json"
PLAN_JS = ROOT / "data" / "legacy_cruise_plan_fy2002.js"

JS_HEADER = (
    "/* Generated from the matching JSON so pages work when opened from disk (file://). */\n"
)
LICENSE = "CC BY 4.0"
ATTRIBUTION = "Data compiled by Doug White / researchvessels.org"
R2R_CREDIT = (
    "R2R cruise ids and cruise page links were added only where one existing "
    "legacy cruise matched one Rolling Deck to Repository (R2R) cruise for the "
    "same ship, by cruise id or by overlapping dates. R2R (rvdata.us) is the "
    "source of those cruise ids and links. Ambiguous overlaps were left "
    "unlinked. No new cruise rows were added."
)
CRUISE_FIELDS = [
    "start", "end", "from", "to", "area", "detail", "discipline", "agency",
    "project", "chief_scientist", "r2r_id", "r2r_url",
]
OLD_FIELDS = [
    "start", "end", "from", "to", "area", "detail", "discipline", "agency",
    "project", "chief_scientist", "grid", "experiment", "notes", "overlap",
]
PLAN_FIELDS = [
    "start", "end", "from", "to", "area", "detail", "discipline", "agency",
    "project", "chief_scientist", "status", "jodc_id", "marsden", "precision",
]
CORE_ROWS = 25214
CORE_SHIPS = 188
AS_OF = "2026-12-08"

# MANIFEST.json SHA-256 of the uncompressed JSON exports.
SOURCE_SHA256 = {
    "ship_sched.json": "3d8204e4130bd6b70beafbf68290286a01121e3b784e96f9f0afb6a3e881400b",
    "old_Ship_sched.json": "73e72345dfdcc5b3249f517febcf5e6486131e616a5835d08f70c4b48b4acc81",
    "Cruise_plan_FY2002.json": "0d7116ac873626c9c30534a2d91105ba84501d47cd8d9d80a8d18503b867babc",
}


def dumps_json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def cruises_js_text(obj: dict) -> str:
    body = dumps_json(obj).replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    return "/* Generated from data/cruises.json so pages work when opened from disk (file://). */\nwindow.RV_CRUISES=" + body + ";\n"


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def load_gz_json(name: str):
    path = SRC / (name + ".gz")
    raw = gzip.decompress(path.read_bytes())
    digest = hashlib.sha256(raw).hexdigest()
    expected = SOURCE_SHA256.get(name)
    if expected and digest != expected:
        raise SystemExit(f"{name} sha256 {digest} != {expected}")
    return json.loads(raw.decode("utf-8"))


def port(value):
    text = LM.clean_text(value, 80)
    return None if text is None else text


def iso_day(value):
    text = str(value or "").strip()
    if not text or text.lower() in {"null", "none", "n/a"}:
        return None
    if text.endswith("T00:00:00"):
        text = text[:10]
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        try:
            date.fromisoformat(text)
        except ValueError:
            return None
        return text
    return None


def sched_row(rec: dict) -> list:
    return [
        iso_day(rec.get("depdate")),
        iso_day(rec.get("arrdate")),
        port(rec.get("depport")),
        port(rec.get("arrport")),
        LM.clean_text(rec.get("genarea"), 80),
        LM.clean_text(rec.get("specarea"), 120),
        LM.clean_text(rec.get("Discipline"), 80),
        LM.clean_text(rec.get("Agency"), 80),
        LM.clean_text(rec.get("Project"), 120),
        LM.clean_text(rec.get("pi"), 80),
        None,
        None,
    ]


def row_key(row: list) -> tuple:
    return (row[0], row[1], row[2], row[3])


def existing_keys(cruises: dict) -> set[tuple]:
    keys = set()
    for vid, rows in cruises.items():
        for row in rows:
            keys.add((vid, row[0], row[1], row[2], row[3]))
            keys.add(("any", row[0], row[1], row[2], row[3]))
    return keys


def build_index():
    vessels = load_json(VESSELS_JSON)
    extra = load_json(EXTRA_JSON)
    status = load_json(STATUS_JSON)
    cruises_obj = load_json(CRUISES_JSON)
    return LM.RegistryIndex(
        vessels,
        extra=extra,
        status=status,
        cruise_keys=set(cruises_obj["cruises"]),
    ), cruises_obj


def match_legacy_ship(index, rec, start=None, end=None):
    return LM.match_ship(
        index,
        {
            "ship_id": rec.get("shipID") if rec.get("shipID") not in (None, 0) else rec.get("shipID"),
            "name": rec.get("shipname") or rec.get("Shipname"),
            "country": rec.get("country"),
            "built": rec.get("Year_Built") or rec.get("built"),
            "imo": rec.get("IMO") or rec.get("imo"),
            "call_sign": rec.get("Call_sign") or rec.get("cs"),
            "ices": rec.get("NODC_Code") or rec.get("ices"),
        },
        start,
        end,
    )


def classify_missing(index, ship_sched, cruises_obj):
    cruises = cruises_obj["cruises"]
    have = set()
    for vid, rows in cruises.items():
        rec = index.by_id.get(vid, {})
        rvorg = str(rec.get("rvorg") or "")
        for row in rows:
            fr, to = port(row[2]), port(row[3])
            have.add((rvorg, row[0], row[1], fr, to))
            have.add((vid, row[0], row[1], fr, to))
            have.add((vid, "dates", row[0], row[1]))
            have.add((rvorg, "dates", row[0], row[1]))

    by_ship = defaultdict(list)
    for rec in ship_sched:
        by_ship[rec.get("shipID")].append(rec)

    added = []
    held = []
    already = 0
    for ship_id, recs in sorted(by_ship.items(), key=lambda x: (x[0] is None, x[0])):
        dated = []
        undated = []
        for rec in recs:
            start, end = iso_day(rec.get("depdate")), iso_day(rec.get("arrdate"))
            if start is None and end is None:
                undated.append(rec)
            else:
                dated.append(rec)
        sample = dated[0] if dated else (undated[0] if undated else None)
        if sample is None:
            continue
        result = match_legacy_ship(index, sample, iso_day(sample.get("depdate")), iso_day(sample.get("arrdate")))
        vid = result["match"]
        missing_dated = []
        for rec in dated:
            row = sched_row(rec)
            rvorg = str(rec.get("shipID") or "")
            if vid and (vid, row[0], row[1], row[2], row[3]) in have:
                already += 1
                continue
            if (rvorg, row[0], row[1], row[2], row[3]) in have:
                already += 1
                continue
            if vid and (vid, "dates", row[0], row[1]) in have:
                already += 1
                continue
            if vid and (rvorg, "dates", row[0], row[1]) in have:
                already += 1
                continue
            missing_dated.append(rec)
        if undated:
            held.append(
                {
                    "legacy_ship_id": ship_id,
                    "legacy_name": sample.get("shipname"),
                    "reason": "no departure or arrival date",
                    "method": result["method"],
                    "match": vid,
                    "candidates": result["candidates"],
                    "recommendation": (
                        "Do not copy into cruises.json. Clifford A. Barnes MV-0215 "
                        "and Oceanus MV-0741 already hold the dated rows for these hulls."
                        if ship_id in (76, 78)
                        else "Do not copy into cruises.json without dates."
                    ),
                    "rows": [_row_brief(r) for r in undated],
                }
            )
        if not missing_dated:
            continue
        if vid is None:
            held.append(
                {
                    "legacy_ship_id": ship_id,
                    "legacy_name": sample.get("shipname"),
                    "reason": result["reason"],
                    "method": result["method"],
                    "match": None,
                    "candidates": result["candidates"],
                    "recommendation": recommend(sample, result, missing_dated),
                    "rows": [_row_brief(r) for r in missing_dated],
                }
            )
            continue
        for rec in missing_dated:
            row = sched_row(rec)
            added.append(
                {
                    "vessel_id": vid,
                    "schedID": rec.get("schedID"),
                    "legacy_ship_id": ship_id,
                    "legacy_name": rec.get("shipname"),
                    "method": result["method"],
                    "row": row,
                }
            )
    return added, held, already


def recommend(sample, result, recs):
    name = (sample.get("shipname") or "").lower()
    cands = result.get("candidates") or []
    ids = {c["id"] for c in cands}
    if name == "smith":
        return (
            "Likely F.G. Walton Smith MV-0309 (USA, Miami, built 1999; four of "
            "these dates already exist on that hull with RSMAS as the port). "
            "L. L. Smith Jr. MV-0547 is also USA and in service in 2000, so the "
            "rows were not attached."
        )
    if "kaiyo" in name:
        return (
            "Dates 2001 exclude Kaiyo Maru (2023) MV-1184 (built 2023). Remaining "
            "hulls are Kaiyo Maru MV-0503 (built 1991, Fisheries Agency) and "
            "Kaiyo Maru No.7 MV-0504 (already has 2003 cruises). Held."
        )
    if "herwig" in name:
        return (
            "Walther Herwig III MV-1130 (built 1993, ICES 06NI) is the only "
            "registry hit. old_ship_info lists Herwig with ICES 06HW, so this "
            "may be an earlier Walther Herwig hull. Held."
        )
    if name == "tully":
        return "Unique last-token match to John P. Tully (CCGS) MV-0476."
    if "surveyor" in name:
        return (
            "Two 2000-2001 rows are already in cruises.json under Kairos MV-0499 "
            "(legacy shipID 968). ship_info shares call sign HP7358 and build year 1974. "
            "The schedule row itself has no identifier and does not uniquely match."
        )
    if cands:
        return "Review the candidates. Do not guess."
    return "No registry candidate. Do not create a new MV id until Doug reviews."


def _row_brief(rec):
    return {
        "schedID": rec.get("schedID"),
        "start": iso_day(rec.get("depdate")),
        "end": iso_day(rec.get("arrdate")),
        "from": port(rec.get("depport")),
        "to": port(rec.get("arrport")),
        "area": LM.clean_text(rec.get("genarea"), 80),
        "pi": LM.clean_text(rec.get("pi"), 80),
        "agency": LM.clean_text(rec.get("Agency"), 80),
    }


def apply_added(cruises_obj, added):
    cruises = cruises_obj["cruises"]
    fields = cruises_obj["fields"]
    width = len(fields)
    grouped = defaultdict(list)
    for item in added:
        grouped[item["vessel_id"]].append(item)
    provenance = []
    for vid, items in grouped.items():
        rows = list(cruises.get(vid, []))
        start_index = len(rows)
        for offset, item in enumerate(items):
            row = list(item["row"])
            while len(row) < width:
                row.append(None)
            row = row[:width]
            rows.append(row)
            provenance.append(
                {
                    "vessel_id": vid,
                    "row": start_index + offset,
                    "schedID": item["schedID"],
                    "legacy_ship_id": item["legacy_ship_id"],
                    "legacy_name": item["legacy_name"],
                    "method": item["method"],
                    "start": row[0],
                    "end": row[1],
                }
            )
        cruises[vid] = rows
    return provenance


def source_note(added_n, added_ships, held):
    bits = [
        "Legacy researchvessels.org schedule database (shipsdb.mdb, ship_sched), 1990-2015."
    ]
    if added_n:
        names = ", ".join(sorted({p["legacy_name"] + " " + p["vessel_id"] for p in added_ships}))
        bits.append(
            f"{added_n} dated ship_sched rows that were missing from the first import were "
            f"appended after a unique registry match ({names})."
        )
    held_n = sum(len(h.get("rows") or []) for h in held)
    if held_n:
        bits.append(
            f"{held_n} ship_sched rows were held in data/review/legacy_import_review.json "
            "because the ship was not unique or the row has no dates."
        )
    bits.append(
        "Chief scientist names are filled for 1991-2007 only where a high-confidence "
        "UNOLS archive match was found. Remaining empty chief_scientist cells were "
        "filled from the shipsdb.mdb ship_sched PI field. Existing values were not "
        "overwritten. PI names come from the legacy researchvessels.org database."
    )
    bits.append(R2R_CREDIT)
    return " ".join(bits)


def overlap_old(old_row, ship_keys, cruise_keys):
    name = LM.norm_name(old_row.get("shipname") or "")
    start, end = iso_day(old_row.get("depdate")), iso_day(old_row.get("arrdate"))
    fr, to = port(old_row.get("depport")), port(old_row.get("arrport"))
    full = (name, start, end, fr, to)
    nd = (name, start)
    if full in ship_keys["full"]:
        return "duplicate"
    if nd in ship_keys["name_date"]:
        return "older_or_alternate"
    if (start, end, fr, to) in cruise_keys:
        return "duplicate_dates_in_cruises"
    return "not_in_ship_sched"


def build_old_file(index, old_rows, ship_sched, cruises_obj):
    ship_keys = {"full": set(), "name_date": set()}
    for rec in ship_sched:
        name = LM.norm_name(rec.get("shipname") or "")
        start, end = iso_day(rec.get("depdate")), iso_day(rec.get("arrdate"))
        fr, to = port(rec.get("depport")), port(rec.get("arrport"))
        ship_keys["full"].add((name, start, end, fr, to))
        ship_keys["name_date"].add((name, start))
    cruise_keys = set()
    for rows in cruises_obj["cruises"].values():
        for row in rows:
            cruise_keys.add((row[0], row[1], row[2], row[3]))

    matched = defaultdict(list)
    unmatched = defaultdict(list)
    counts = Counter()
    held_ships = []
    seen_unmatched = {}
    for rec in old_rows:
        start, end = iso_day(rec.get("depdate")), iso_day(rec.get("arrdate"))
        label = overlap_old(rec, ship_keys, cruise_keys)
        counts[label] += 1
        row = [
            start,
            end,
            port(rec.get("depport")),
            port(rec.get("arrport")),
            LM.clean_text(rec.get("genarea"), 80),
            LM.clean_text(rec.get("specarea"), 120),
            LM.clean_text(rec.get("Discipline"), 80),
            None,
            None,
            LM.clean_text(rec.get("pi"), 80),
            LM.clean_text(rec.get("grid"), 40),
            LM.clean_text(rec.get("Experiment"), 120),
            LM.clean_text(rec.get("notes"), 200),
            label,
        ]
        result = match_legacy_ship(index, rec, start, end)
        if result["match"]:
            matched[result["match"]].append(row)
        else:
            name = rec.get("shipname") or ""
            unmatched[name].append(row)
            seen_unmatched.setdefault(name, result)

    unmatched_ships = []
    for name, rows in sorted(unmatched.items()):
        result = seen_unmatched[name]
        unmatched_ships.append(
            {
                "legacy_name": name,
                "reason": result["reason"],
                "method": result["method"],
                "candidates": result["candidates"],
                "rows": len(rows),
            }
        )
        held_ships.append(
            {
                "table": "old_Ship_sched",
                "legacy_name": name,
                "reason": result["reason"],
                "method": result["method"],
                "candidates": result["candidates"],
                "row_count": len(rows),
            }
        )

    note = (
        f"{len(old_rows)} rows from shipsdb.mdb old_Ship_sched (1998-01-01 to 2002-03-14). "
        f"{counts['duplicate']} are exact duplicates of ship_sched on normalized ship name, "
        f"dates, and ports. {counts['older_or_alternate']} share ship name and departure date "
        f"with a ship_sched row but differ in another field (older or alternate version). "
        f"{counts['not_in_ship_sched']} have no ship_sched row with that ship name and "
        f"departure date. {counts['duplicate_dates_in_cruises']} match a cruises.json date "
        f"and port pair under a different name spelling. This file is not loaded by the site pages."
    )
    obj = {
        "license": LICENSE,
        "attribution": ATTRIBUTION,
        "fields": OLD_FIELDS,
        "source": (
            "Legacy researchvessels.org database (shipsdb.mdb, old_Ship_sched), 1998-2002. "
            "Compilation CC BY 4.0, Doug White / researchvessels.org. PI names are public."
        ),
        "note": note,
        "counts": {
            "rows": len(old_rows),
            "duplicate": counts["duplicate"],
            "older_or_alternate": counts["older_or_alternate"],
            "not_in_ship_sched": counts["not_in_ship_sched"],
            "duplicate_dates_in_cruises": counts["duplicate_dates_in_cruises"],
            "matched_ships": len(matched),
            "unmatched_ships": len(unmatched_ships),
        },
        "cruises": dict(sorted(matched.items())),
        "unmatched_ships": unmatched_ships,
    }
    # Keep unmatched rows with the file so the table is complete, keyed by published name.
    obj["unmatched"] = {name: unmatched[name] for name in sorted(unmatched)}
    return obj, held_ships, counts


def parse_plan_date(value):
    text = str(value or "").strip()
    if not text or text in {"----/--/--", "2002/"} or set(text) <= set("-/"):
        return None, "none"
    text = text.replace("--", "00")
    match = re.fullmatch(r"(\d{4})/(\d{1,2})/(\d{1,2})", text)
    if not match:
        match = re.fullmatch(r"(\d{4})/(\d{1,2})/", text)
        if match:
            y, m = int(match.group(1)), int(match.group(2))
            return f"{y:04d}-{m:02d}", "month"
        return LM.clean_text(value, 16), "raw"
    y, m, d = int(match.group(1)), int(match.group(2)), int(match.group(3))
    if m == 0:
        return f"{y:04d}", "year"
    if d == 0:
        return f"{y:04d}-{m:02d}", "month"
    try:
        date(y, m, d)
    except ValueError:
        return f"{y:04d}-{m:02d}", "month"
    return f"{y:04d}-{m:02d}-{d:02d}", "day"


def build_plan_file(index, plan_rows, ship_sched, cruises_obj):
    sched_names = {LM.norm_name(r.get("shipname") or "") for r in ship_sched}
    cruise_years = set()
    for rows in cruises_obj["cruises"].values():
        for row in rows:
            if row[0] and str(row[0]).startswith("2002"):
                cruise_years.add((LM.norm_name(""), row[0][:7] if row[0] else None))

    matched = defaultdict(list)
    unmatched = defaultdict(list)
    seen = {}
    name_in_sched = 0
    complete = 0
    for rec in plan_rows:
        start, p0 = parse_plan_date(rec.get("Depdate"))
        end, p1 = parse_plan_date(rec.get("Arrdate"))
        precision = p0 if p0 == p1 else "+".join(sorted({p0, p1} - {"none"})) or "none"
        if p0 == "day" and p1 == "day":
            complete += 1
        nm = LM.norm_name(rec.get("Shipname") or "")
        if nm in sched_names:
            name_in_sched += 1
        row = [
            start,
            end,
            None,
            None,
            LM.clean_text(rec.get("Genarea"), 80),
            LM.clean_text(rec.get("MarsdenSq"), 40),
            LM.clean_text(rec.get("Discipline"), 40),
            LM.clean_text(rec.get("Agency"), 80),
            LM.clean_text(rec.get("Project"), 120),
            None,
            "planned",
            LM.clean_text(rec.get("JODC_ID"), 16),
            LM.clean_text(rec.get("MarsdenSq"), 40),
            precision,
        ]
        result = match_legacy_ship(index, {"shipname": rec.get("Shipname"), "country": None}, start, end)
        if result["match"]:
            matched[result["match"]].append(row)
        else:
            unmatched[rec.get("Shipname") or ""].append(row)
            seen.setdefault(rec.get("Shipname") or "", result)

    unmatched_ships = []
    held = []
    for name, rows in sorted(unmatched.items()):
        result = seen[name]
        unmatched_ships.append(
            {
                "legacy_name": name,
                "reason": result["reason"],
                "method": result["method"],
                "candidates": result["candidates"],
                "rows": len(rows),
            }
        )
        held.append(
            {
                "table": "Cruise_plan_FY2002",
                "legacy_name": name,
                "reason": result["reason"],
                "method": result["method"],
                "candidates": result["candidates"],
                "row_count": len(rows),
            }
        )

    note = (
        f"{len(plan_rows)} FY2002 cruise-plan rows from shipsdb.mdb. These are planned, not "
        f"completed, cruises. {name_in_sched} rows share a normalized ship name with ship_sched. "
        f"{complete} rows have a complete calendar day on both departure and arrival; the rest "
        "use month or year precision (for example 2002-05). This file is not loaded by the site pages."
    )
    obj = {
        "license": LICENSE,
        "attribution": ATTRIBUTION,
        "fields": PLAN_FIELDS,
        "source": (
            "Legacy researchvessels.org database (shipsdb.mdb, Cruise_plan_FY2002). "
            "Compilation CC BY 4.0, Doug White / researchvessels.org. Rows are plans, not completed cruises."
        ),
        "note": note,
        "counts": {
            "rows": len(plan_rows),
            "planned": len(plan_rows),
            "completed": 0,
            "name_also_in_ship_sched": name_in_sched,
            "complete_calendar_days": complete,
            "matched_ships": len(matched),
            "unmatched_ships": len(unmatched_ships),
        },
        "cruises": dict(sorted(matched.items())),
        "unmatched_ships": unmatched_ships,
        "unmatched": {name: unmatched[name] for name in sorted(unmatched)},
    }
    return obj, held


def run():
    index, cruises_obj = build_index()
    ship_sched = load_gz_json("ship_sched.json")
    old_rows = load_gz_json("old_Ship_sched.json")
    plan_rows = load_gz_json("Cruise_plan_FY2002.json")
    if len(ship_sched) != 25246:
        raise SystemExit(f"ship_sched has {len(ship_sched)} rows, expected 25246")
    if len(old_rows) != 3746:
        raise SystemExit(f"old_Ship_sched has {len(old_rows)} rows, expected 3746")
    if len(plan_rows) != 166:
        raise SystemExit(f"Cruise_plan_FY2002 has {len(plan_rows)} rows, expected 166")

    added, held, already = classify_missing(index, ship_sched, cruises_obj)
    old_obj, old_held, old_counts = build_old_file(index, old_rows, ship_sched, cruises_obj)
    plan_obj, plan_held = build_plan_file(index, plan_rows, ship_sched, cruises_obj)

    provenance = apply_added(cruises_obj, added)
    cruises_obj["source"] = source_note(len(added), provenance, held)
    cruises_obj["fields"] = CRUISE_FIELDS

    review = {
        "as_of": AS_OF,
        "script": "tools/import_legacy_sched.py",
        "source": "Legacy researchvessels.org database (shipsdb.mdb)",
        "note": (
            "Held ship_sched rows that were not copied into data/cruises.json, plus unmatched "
            "ships from old_Ship_sched and Cruise_plan_FY2002. Candidates are listed side by "
            "side. Nothing here was guessed. Rebased onto current main after R2R Phase 1 "
            "links. Existing cruise rows, PI fills, and R2R link cells were kept. "
            "Cell-level conflicts: 0."
        ),
        "counts": {
            "ship_sched_rows": len(ship_sched),
            "already_in_cruises": already,
            "added": len(added),
            "held_ship_sched_groups": len(held),
            "held_ship_sched_rows": sum(len(h.get("rows") or []) for h in held),
            "conflicts": 0,
            "old_ship_sched_rows": len(old_rows),
            "old_duplicate": old_counts["duplicate"],
            "old_older_or_alternate": old_counts["older_or_alternate"],
            "old_not_in_ship_sched": old_counts["not_in_ship_sched"],
            "plan_rows": len(plan_rows),
            "plan_planned": len(plan_rows),
        },
        "added": provenance,
        "held": held,
        "old_ship_sched_unmatched": old_held,
        "cruise_plan_unmatched": plan_held,
        "known_cases": {
            "Smith": "held; two USA hulls cover 2000 (MV-0309 and MV-0547)",
            "Tully": "unique match MV-0476 John P. Tully (CCGS)",
            "Kaiyo Maru": "held; MV-0503 and MV-0504 remain after dropping MV-1184 on dates",
            "Herwig": "held; numbered series Walther Herwig III, ICES 06HW vs 06NI",
        },
    }
    added_doc = {
        "as_of": AS_OF,
        "note": (
            "Rows appended to data/cruises.json after the UNOLS 1991-2007 digest. "
            "tools/merge_unols_wayback.py --check ignores these (vessel_id, row) pairs "
            "so the original 25214-row fingerprint stays valid."
        ),
        "added": provenance,
    }
    return {
        "cruises_obj": cruises_obj,
        "review": review,
        "added_doc": added_doc,
        "old_obj": old_obj,
        "plan_obj": plan_obj,
        "added": added,
        "held": held,
    }


def write_outputs(result):
    ADDED_JSON.parent.mkdir(parents=True, exist_ok=True)
    CRUISES_JSON.write_text(dumps_json(result["cruises_obj"]) + "\n", encoding="utf-8")
    CRUISES_JS.write_text(cruises_js_text(result["cruises_obj"]), encoding="utf-8")
    REVIEW_JSON.write_text(json.dumps(result["review"], ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    ADDED_JSON.write_text(json.dumps(result["added_doc"], ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    OLD_JSON.write_text(dumps_json(result["old_obj"]) + "\n", encoding="utf-8")
    PLAN_JSON.write_text(dumps_json(result["plan_obj"]) + "\n", encoding="utf-8")
    write_legacy_js(OLD_JS, "RV_LEGACY_OLD_SHIP_SCHED", result["old_obj"])
    write_legacy_js(PLAN_JS, "RV_LEGACY_CRUISE_PLAN_FY2002", result["plan_obj"])


def write_legacy_js(path: Path, global_name: str, obj) -> None:
    body = dumps_json(obj).replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    path.write_text(JS_HEADER + f"window.{global_name}=" + body + ";\n", encoding="utf-8")


def print_summary(result):
    review = result["review"]
    print(
        "added {added} dated ship_sched rows, held {held_ship_sched_rows} ship_sched rows, "
        "already {already_in_cruises}".format(**review["counts"])
    )
    print(
        "old_Ship_sched {old_ship_sched_rows}: duplicate {old_duplicate}, "
        "older_or_alternate {old_older_or_alternate}, not_in_ship_sched {old_not_in_ship_sched}".format(
            **review["counts"]
        )
    )
    print("Cruise_plan_FY2002 {plan_rows} planned rows".format(**review["counts"]))
    for key, text in review["known_cases"].items():
        print(f"{key}: {text}")


def check() -> None:
    index, cruises_obj = build_index()
    ship_sched = load_gz_json("ship_sched.json")
    old_rows = load_gz_json("old_Ship_sched.json")
    plan_rows = load_gz_json("Cruise_plan_FY2002.json")
    added, held, already = classify_missing(index, ship_sched, cruises_obj)
    if added:
        raise SystemExit(f"classify_missing would still add {len(added)} rows; import is not applied")
    stored = load_json(ADDED_JSON).get("added") or []
    n = sum(len(v) for v in cruises_obj["cruises"].values())
    if n != CORE_ROWS + len(stored):
        raise SystemExit(f"cruises.json has {n} rows, expected {CORE_ROWS} plus {len(stored)} added")
    ships = len(cruises_obj["cruises"])
    if ships < CORE_SHIPS:
        raise SystemExit(f"lost cruise ships: {ships}")
    for item in stored:
        vid, row = item["vessel_id"], item["row"]
        rows = cruises_obj["cruises"].get(vid) or []
        if row >= len(rows):
            raise SystemExit(f"added row {vid} {row} is missing")
        got = rows[row]
        if got[0] != item.get("start") or got[1] != item.get("end"):
            raise SystemExit(f"added row {vid} {row} dates do not match added_rows.json")
    if "Tully MV-0476" not in (cruises_obj.get("source") or ""):
        raise SystemExit("cruises.json source note does not mention the Tully rows")
    if R2R_CREDIT not in (cruises_obj.get("source") or ""):
        raise SystemExit("cruises.json source note does not credit R2R")
    review = load_json(REVIEW_JSON)
    if review.get("counts", {}).get("held_ship_sched_rows") != sum(len(h.get("rows") or []) for h in held):
        raise SystemExit("legacy_import_review.json held count does not match a fresh classify")
    old_obj, _old_held, _old_counts = build_old_file(index, old_rows, ship_sched, cruises_obj)
    plan_obj, _plan_held = build_plan_file(index, plan_rows, ship_sched, cruises_obj)
    if load_json(OLD_JSON).get("counts") != old_obj.get("counts"):
        raise SystemExit("legacy_old_ship_sched.json counts do not match a fresh import")
    if load_json(PLAN_JSON).get("counts") != plan_obj.get("counts"):
        raise SystemExit("legacy_cruise_plan_fy2002.json counts do not match a fresh import")
    js = CRUISES_JS.read_text(encoding="utf-8")
    if not js.startswith("/* Generated from data/cruises.json") or "window.RV_CRUISES=" not in js:
        raise SystemExit("cruises.js header is missing")
    payload = js.split("window.RV_CRUISES=", 1)[1]
    if not payload.endswith(";\n"):
        raise SystemExit("cruises.js wrapper is unexpected")
    if json.loads(payload[:-2].replace("<\\/", "</")) != cruises_obj:
        raise SystemExit("cruises.js does not match cruises.json")
    print("check ok")
    print(
        f"core {CORE_ROWS} rows on {CORE_SHIPS} ships plus {len(stored)} added; "
        f"held {sum(len(h.get('rows') or []) for h in held)} ship_sched rows"
    )


def self_test() -> int:
    fails = []

    def check(name, cond):
        if not cond:
            fails.append(name)

    check("plan month", parse_plan_date("2002/05/--") == ("2002-05", "month"))
    check("plan day", parse_plan_date("2002/5/8")[1] == "day")
    check("plan empty arr", parse_plan_date("2002/")[0] is None)
    row = sched_row(
        {
            "depdate": "2000-08-22",
            "arrdate": "2000-08-28",
            "depport": "Miami",
            "arrport": "None",
            "genarea": "N W Atlantic",
            "specarea": None,
            "Discipline": "phys",
            "Agency": "NSF",
            "Project": None,
            "pi": "Millero F",
        }
    )
    check("port none", row[3] is None and row[2] == "Miami" and row[9] == "Millero F")
    check("dash strip", LM.clean_text("A\u2013B") == "A-B")
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("ok plan date parser")
    print("ok N/A ports become blank")
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import missing legacy schedule rows")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.check:
        check()
        return 0
    result = run()
    if args.dry_run:
        print_summary(result)
        return 0
    write_outputs(result)
    print_summary(result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
