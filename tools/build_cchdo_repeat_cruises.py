#!/usr/bin/env python3
"""Build the CCHDO repeat hydrography overlay used on ship pages.

Reads the compact CCHDO snapshot of the 71 new primary cruises. Links a
cruise only when the ship match is reviewed. Unknown dates and lines stay
unknown. 35CO cruises never link to MV-1205. Xiang Yang Hong 16 cruises
stay unlinked while MV-1154 is unconfirmed as CCHDO code 76AD.

    python3 tools/build_cchdo_repeat_cruises.py
    python3 tools/build_cchdo_repeat_cruises.py --self-test
    python3 tools/build_cchdo_repeat_cruises.py --check

--check validates the committed overlay and does not use the network.
Standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SNAP_PATH = ROOT / "data" / "sources" / "cchdo_repeat_snapshot.json"
OUT_JSON = ROOT / "data" / "cchdo_repeat" / "cruises.json"
OUT_JS = ROOT / "data" / "cchdo_repeat" / "cruises.js"
VESSELS_PATH = ROOT / "data" / "vessels.json"

SCHEMA = "rv-cchdo-repeat-cruises/1"
SNAP_SCHEMA = "rv-cchdo-repeat-snapshot/1"
CRUISE_PAGE = "https://cchdo.ucsd.edu/cruise/"
JS_HEADER = (
    "/* Generated from data/cchdo_repeat/cruises.json by tools/build_cchdo_repeat_cruises.py. "
    "Do not edit. CCHDO repeat hydrography cruise rows for ship pages. */\n"
)
DASHES = ("\u2013", "\u2014")
EXPO_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$")
VID_RE = re.compile(r"^MV-\d{4}$")
DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
LINE_RE = re.compile(r"^[A-Za-z0-9?][A-Za-z0-9?_./+, -]{0,40}$")
CONFIDENCE = frozenset({"high", "probable"})

# Reviewed matches for the 71 new cruises. A missing ship leaves the cruise unlinked.
MATCHES = {
    "49RY": {"id": "MV-1561", "ices": "49RY", "confidence": "high"},
    "35LU": {"id": "MV-0562", "ices": "35LU", "confidence": "high"},
    "316N": {"id": "MV-0527", "ices": "316N", "confidence": "high"},
    "06AQ": {"id": "MV-0822", "ices": "06AQ", "confidence": "high"},
    "09FA": {"id": "MV-0334", "ices": "09FA", "confidence": "high"},
    "35CO": {"id": "MV-1574", "ices": "35CO", "confidence": "high"},
}
CIROLANA = {"id": "MV-0210", "ices": "74CZ", "confidence": "high"}
CINDY_NOTE = (
    "CCHDO names this cruise CINDY ELIZABETH and lists alias 18CZ19880621. "
    "The expocode prefix 74CZ and country GB match Cirolana MV-0210. The names differ."
)
MARION_NOTE = (
    "CCHDO code 35MF covers two Marion Dufresne hulls. "
    "The 1989 start is before the 1995 hull MV-0605."
)
XYH_REASON = (
    "Xiang Yang Hong 16 identity is not confirmed on this site. "
    "MV-1154 uses that name with ICES placeholder STAT and a South China Sea operator. "
    "CCHDO code 76AD is not stored."
)
CORIOLIS_MISSING = "Historic Coriolis MV-1574 is not in the registry"


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump_json(doc: dict) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def js_text(doc: dict) -> str:
    return JS_HEADER + "window.RV_CCHDO_REPEAT_CRUISES=" + json.dumps(
        doc, ensure_ascii=False, separators=(",", ":")
    ) + ";\n"


def dash_free(text: str, where: str) -> None:
    for ch in DASHES:
        if ch in text:
            raise SystemExit("refusing to write a dash character in " + where)


def cruise_url(expocode: str) -> str:
    if not EXPO_RE.fullmatch(expocode or ""):
        return ""
    url = CRUISE_PAGE + expocode
    if "?" in url or "#" in url or "@" in url:
        return ""
    return url


def day_or_none(value):
    if value in (None, ""):
        return None
    text = str(value)
    if DAY_RE.fullmatch(text):
        return text
    return None


def lines_or_none(value):
    if value in (None, "", []):
        return None
    if not isinstance(value, list):
        return None
    out = []
    for item in value:
        text = str(item)
        if text.strip() == "":
            continue
        if not LINE_RE.fullmatch(text):
            raise SystemExit("unexpected line label: " + text)
        out.append(text)
    return out or None


def built_year(value) -> int | None:
    text = str(value or "")
    if len(text) >= 4 and text[:4].isdigit():
        year = int(text[:4])
        if 1800 <= year <= 2100:
            return year
    return None


def registry() -> dict:
    vessels = load_json(VESSELS_PATH)
    out = {}
    for row in vessels:
        if isinstance(row, dict) and row.get("id"):
            out[row["id"]] = row
    return out


def ship_ok(ships: dict, vid: str, ices: str | None) -> bool:
    row = ships.get(vid)
    if not isinstance(row, dict):
        return False
    if ices and row.get("ices") != ices:
        return False
    return True


def year_ok(ships: dict, vid: str, start) -> bool:
    year = built_year((ships.get(vid) or {}).get("built"))
    if year is None or not isinstance(start, str) or len(start) < 4 or not start[:4].isdigit():
        return True
    return int(start[:4]) >= year


def match_row(row: dict, ships: dict) -> tuple[dict | None, str]:
    expo = str(row.get("expocode") or "")
    ship_name = row.get("ship")
    code = expo[:4]
    start = day_or_none(row.get("start"))
    if code == "35CO":
        if ships.get("MV-1205", {}).get("ices") == "35CO":
            raise SystemExit("MV-1205 must not carry ICES 35CO")
        rule = MATCHES["35CO"]
        if not ship_ok(ships, rule["id"], rule["ices"]):
            return None, CORIOLIS_MISSING
        if ships[rule["id"]].get("name") == ships.get("MV-1205", {}).get("name"):
            raise SystemExit("historic Coriolis must keep a distinct display name")
        if not year_ok(ships, rule["id"], start):
            return None, "cruise start is before the vessel build year"
        return {
            "vessel_id": rule["id"],
            "confidence": "high",
            "match_note": None,
        }, ""
    if code == "76AD":
        return None, XYH_REASON
    if expo == "74CZ88_6":
        if str(ship_name or "") != "CINDY ELIZABETH":
            return None, "74CZ88_6 ship name is not CINDY ELIZABETH"
        if not ship_ok(ships, CIROLANA["id"], CIROLANA["ices"]):
            return None, "Cirolana MV-0210 is missing or ICES 74CZ does not match"
        if not year_ok(ships, CIROLANA["id"], start):
            return None, "cruise start is before the vessel build year"
        return {
            "vessel_id": CIROLANA["id"],
            "confidence": "probable",
            "match_note": CINDY_NOTE,
        }, ""
    if expo == "74CZ89_6":
        if str(ship_name or "") != "CIROLANA":
            return None, "74CZ89_6 ship name is not CIROLANA"
        if not ship_ok(ships, CIROLANA["id"], CIROLANA["ices"]):
            return None, "Cirolana MV-0210 is missing or ICES 74CZ does not match"
        return {"vessel_id": CIROLANA["id"], "confidence": "high", "match_note": None}, ""
    if expo == "35MF62JADE_1":
        if not ship_ok(ships, "MV-1567", "35M1"):
            return None, "Marion Dufresne (1972) MV-1567 is missing"
        if ships.get("MV-0605", {}).get("built") != "1995":
            return None, "Marion Dufresne MV-0605 build year is not 1995"
        if start and start[:4] >= "1995":
            return None, "Marion Dufresne cruise start is not before 1995"
        return {
            "vessel_id": "MV-1567",
            "confidence": "probable",
            "match_note": MARION_NOTE,
        }, ""
    rule = MATCHES.get(code)
    if not rule:
        return None, "no reviewed ship match"
    if not ship_ok(ships, rule["id"], rule["ices"]):
        return None, "reviewed ship is missing or ICES code does not match"
    if not year_ok(ships, rule["id"], start):
        return None, "cruise start is before the vessel build year"
    return {
        "vessel_id": rule["id"],
        "confidence": rule["confidence"],
        "match_note": None,
    }, ""


def build_doc(snapshot: dict, ships: dict) -> dict:
    if snapshot.get("schema") != SNAP_SCHEMA:
        raise SystemExit("CCHDO repeat snapshot schema is wrong")
    rows = snapshot.get("cruises")
    if not isinstance(rows, list) or len(rows) != 71:
        raise SystemExit("CCHDO repeat snapshot must contain 71 cruises")
    vessels: dict[str, dict] = {}
    unlinked = []
    high = 0
    probable = 0
    seen = set()
    for row in rows:
        if not isinstance(row, dict):
            raise SystemExit("snapshot cruise is not an object")
        expo = str(row.get("expocode") or "")
        if not EXPO_RE.fullmatch(expo):
            raise SystemExit("unusable expocode")
        if expo in seen:
            raise SystemExit("duplicate expocode " + expo)
        seen.add(expo)
        url = cruise_url(expo)
        if not url:
            raise SystemExit("could not build a CCHDO URL for " + expo)
        start = day_or_none(row.get("start"))
        end = day_or_none(row.get("end"))
        lines = lines_or_none(row.get("lines"))
        link, reason = match_row(row, ships)
        cruise = {
            "expocode": expo,
            "start": start,
            "end": end,
            "lines": lines,
            "display_ship_name": row.get("ship"),
            "url": url,
        }
        if not link:
            unlinked.append({
                "expocode": expo,
                "ship": row.get("ship"),
                "reason": reason,
            })
            continue
        vid = link["vessel_id"]
        if vid == "MV-1205" or not VID_RE.fullmatch(vid) or vid not in ships:
            raise SystemExit("refusing vessel id " + vid + " for " + expo)
        cruise["confidence"] = link["confidence"]
        cruise["probable_ship_label"] = "probable ship" if link["confidence"] == "probable" else None
        cruise["match_note"] = link["match_note"]
        cruise["vessel_id"] = vid
        bucket = vessels.setdefault(vid, {"display_ship_names": [], "cruises": []})
        name = row.get("ship")
        if name and name not in bucket["display_ship_names"]:
            bucket["display_ship_names"].append(name)
        bucket["cruises"].append(cruise)
        if link["confidence"] == "high":
            high += 1
        else:
            probable += 1
    for bucket in vessels.values():
        bucket["display_ship_names"].sort()
        bucket["cruises"].sort(key=lambda item: (item.get("start") or "", item["expocode"]))
    unlinked.sort(key=lambda item: item["expocode"])
    linked = high + probable
    return {
        "schema": SCHEMA,
        "license": "CC BY 4.0",
        "attribution": "Data compiled by Doug White / researchvessels.org",
        "source": "CCHDO cruise list",
        "source_url": snapshot.get("source_url"),
        "cruise_page_prefix": CRUISE_PAGE,
        "retrieved": snapshot.get("retrieved"),
        "source_sha256": snapshot.get("source_sha256"),
        "note": (
            "CCHDO repeat hydrography cruises that are absent from the WOCE cruise index. "
            "Each expocode links to its CCHDO cruise page. "
            "Unknown dates and lines stay unknown. "
            "Probable matches are labeled probable. "
            "Historic Coriolis 35CO cruises stay off the 2024 Coriolis record."
        ),
        "counts": {
            "snapshot_cruises": len(rows),
            "linked": linked,
            "unlinked": len(unlinked),
            "high": high,
            "probable": probable,
            "ships": len(vessels),
        },
        "vessels": {vid: vessels[vid] for vid in sorted(vessels)},
        "unlinked": unlinked,
    }


def validate_doc(doc: dict, ships: dict) -> list[str]:
    fails = []
    if not isinstance(doc, dict) or doc.get("schema") != SCHEMA:
        return ["schema"]
    vessels = doc.get("vessels")
    unlinked = doc.get("unlinked")
    counts = doc.get("counts")
    if not isinstance(vessels, dict) or not isinstance(unlinked, list) or not isinstance(counts, dict):
        return ["shape"]
    seen = set()
    high = 0
    probable = 0
    linked = 0
    for vid, bucket in vessels.items():
        if vid not in ships:
            fails.append("vessel not live " + vid)
        if vid == "MV-1205":
            fails.append("35CO linked to MV-1205")
        for cruise in bucket.get("cruises") or []:
            expo = cruise.get("expocode")
            if expo in seen:
                fails.append("duplicate " + str(expo))
            seen.add(expo)
            if cruise.get("url") != cruise_url(str(expo or "")):
                fails.append("url " + str(expo))
            if cruise.get("confidence") not in CONFIDENCE:
                fails.append("confidence " + str(expo))
            if cruise.get("vessel_id") != vid:
                fails.append("vessel id " + str(expo))
            if cruise.get("confidence") == "probable":
                probable += 1
                if not cruise.get("probable_ship_label"):
                    fails.append("probable label " + str(expo))
            else:
                high += 1
            linked += 1
            if str(expo).startswith("35CO") and vid != "MV-1574":
                fails.append("35CO ship " + str(expo))
    for row in unlinked:
        expo = row.get("expocode")
        if expo in seen:
            fails.append("unlinked also linked " + str(expo))
        seen.add(expo)
        if str(expo).startswith("76AD") and row.get("vessel_id"):
            fails.append("76AD linked through unlinked row")
    if counts.get("linked") != linked:
        fails.append("linked count")
    if counts.get("high") != high:
        fails.append("high count")
    if counts.get("probable") != probable:
        fails.append("probable count")
    if counts.get("ships") != len(vessels):
        fails.append("ship count")
    if counts.get("unlinked") != len(unlinked):
        fails.append("unlinked count")
    if counts.get("snapshot_cruises") != linked + len(unlinked):
        fails.append("snapshot count")
    blob = json.dumps(doc, ensure_ascii=False)
    if any(ch in blob for ch in DASHES):
        fails.append("dash")
    if "MV-1205" in (doc.get("vessels") or {}):
        fails.append("MV-1205 present")
    return fails


def write_out(doc: dict) -> None:
    text = dump_json(doc)
    js = js_text(doc)
    dash_free(text, str(OUT_JSON))
    dash_free(js, str(OUT_JS))
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(text, encoding="utf-8")
    OUT_JS.write_text(js, encoding="utf-8")


def check_committed() -> int:
    ships = registry()
    if not OUT_JSON.exists() or not OUT_JS.exists():
        print("CHECK FAILED: committed CCHDO repeat overlay is missing")
        return 1
    snapshot = load_json(SNAP_PATH)
    expected = build_doc(snapshot, ships)
    doc = load_json(OUT_JSON)
    fails = validate_doc(doc, ships)
    if doc != expected:
        fails.append("overlay stale")
    js = OUT_JS.read_text(encoding="utf-8")
    if not js.startswith(JS_HEADER) or "window.RV_CCHDO_REPEAT_CRUISES=" not in js:
        fails.append("js header")
    else:
        payload = js.split("window.RV_CCHDO_REPEAT_CRUISES=", 1)[1].strip()
        if payload.endswith(";"):
            payload = payload[:-1]
        try:
            parsed = json.loads(payload)
        except json.JSONDecodeError:
            parsed = None
        if parsed != doc:
            fails.append("js twin")
    if fails:
        print("CHECK FAILED: " + ", ".join(fails))
        return 1
    print("CHECK OK")
    counts = doc["counts"]
    print("ships", counts["ships"])
    print("linked", counts["linked"])
    print("high", counts["high"])
    print("probable", counts["probable"])
    print("unlinked", counts["unlinked"])
    return 0


def self_test() -> int:
    fails = []

    def check_case(name, cond):
        if not cond:
            fails.append(name)
        print(("ok " if cond else "FAIL ") + name)

    ships = {
        "MV-1561": {"id": "MV-1561", "ices": "49RY", "built": "1966", "name": "Ryofu Maru (1966)"},
        "MV-1574": {"id": "MV-1574", "ices": "35CO", "built": "1963", "name": "Coriolis (1964)"},
        "MV-1205": {"id": "MV-1205", "ices": "06FT", "built": "2024", "name": "CORIOLIS"},
        "MV-0210": {"id": "MV-0210", "ices": "74CZ", "built": "1970", "name": "Cirolana"},
        "MV-1567": {"id": "MV-1567", "ices": "35M1", "built": "1972", "name": "Marion Dufresne (1972)"},
        "MV-0605": {"id": "MV-0605", "ices": "35MV", "built": "1995", "name": "Marion Dufresne"},
        "MV-1154": {"id": "MV-1154", "ices": "STAT", "name": "Xiang Yang Hong No. 16"},
        "MV-0562": {"id": "MV-0562", "ices": "35LU", "built": "1975", "name": "Le Suroit"},
        "MV-0527": {"id": "MV-0527", "ices": "316N", "built": "1970", "name": "Knorr"},
        "MV-0822": {"id": "MV-0822", "ices": "06AQ", "built": "1982", "name": "Polarstern"},
        "MV-0334": {"id": "MV-0334", "ices": "09FA", "built": "1985", "name": "Franklin"},
    }
    snapshot = {
        "schema": SNAP_SCHEMA,
        "source_url": "https://cchdo.ucsd.edu/api/v1/cruise/all",
        "retrieved": "2027-01-01",
        "source_sha256": "abc",
        "cruises": [],
    }
    # pad to 71 with reviewed rows plus the held Xiang Yang Hong 16 set
    base = [
        {"expocode": "49RY67_1", "ship": "RYOFU MARU", "start": "1967-01-11", "end": "1967-01-23", "lines": ["PR02"]},
        {"expocode": "35COPREFIL_4", "ship": "CORIOLIS", "start": "1983-01-24", "end": "1983-02-08", "lines": ["PR15"]},
        {"expocode": "74CZ88_6", "ship": "CINDY ELIZABETH", "start": "1988-06-21", "end": "1988-07-09", "lines": ["AR25"]},
        {"expocode": "74CZ89_6", "ship": "CIROLANA", "start": "1989-06-21", "end": "1989-07-20", "lines": ["AR25"]},
        {"expocode": "35MF62JADE_1", "ship": "MARION DUFRESNE", "start": "1989-07-30", "end": "1989-09-09", "lines": ["IR06"]},
        {"expocode": "76ADPR17", "ship": "XIANG YANG HONG 16", "start": None, "end": None, "lines": ["PR17"]},
        {"expocode": "35LUSURTPAC_12", "ship": "LE SUROIT", "start": "1989-06-28", "end": "1989-07-28", "lines": ["PR15"]},
        {"expocode": "316N19831007", "ship": "KNORR", "start": "1983-10-07", "end": "1983-11-05", "lines": ["A13"]},
        {"expocode": "06AQANTVIII_2", "ship": "Polarstern", "start": "1989-09-06", "end": "1989-10-30", "lines": ["SR02"]},
        {"expocode": "09FA1089_1", "ship": "Franklin", "start": "1989-08-15", "end": "1989-09-27", "lines": ["PR11"]},
    ]
    while len(base) < 71:
        n = len(base)
        base.append({
            "expocode": "49RYT%02d_1" % (n,),
            "ship": "RYOFU MARU",
            "start": None,
            "end": None,
            "lines": ["PR02"],
        })
    snapshot["cruises"] = base
    doc = build_doc(snapshot, ships)
    check_case("fixture links historic Coriolis and not MV-1205",
               "MV-1574" in doc["vessels"] and "MV-1205" not in doc["vessels"]
               and any(c["expocode"] == "35COPREFIL_4" for c in doc["vessels"]["MV-1574"]["cruises"]))
    cindy = next(c for c in doc["vessels"]["MV-0210"]["cruises"] if c["expocode"] == "74CZ88_6")
    check_case("Cindy Elizabeth stays probable", cindy["confidence"] == "probable" and "CINDY ELIZABETH" in (cindy.get("match_note") or ""))
    marion = doc["vessels"]["MV-1567"]["cruises"][0]
    check_case("Marion Dufresne 1989 stays probable", marion["confidence"] == "probable")
    check_case("Xiang Yang Hong 16 stays unlinked",
               any(row["expocode"] == "76ADPR17" for row in doc["unlinked"])
               and "MV-1154" not in doc["vessels"])
    unknown = next(c for c in doc["vessels"]["MV-1561"]["cruises"] if c["start"] is None)
    check_case("unknown dates stay unknown", unknown["start"] is None and unknown["end"] is None)
    check_case("CCHDO URL uses the expocode",
               doc["vessels"]["MV-1574"]["cruises"][0]["url"] == "https://cchdo.ucsd.edu/cruise/35COPREFIL_4")
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Build the CCHDO repeat hydrography overlay")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.check:
        return check_committed()
    snapshot = load_json(SNAP_PATH)
    doc = build_doc(snapshot, registry())
    write_out(doc)
    counts = doc["counts"]
    print("ships", counts["ships"])
    print("linked", counts["linked"])
    print("high", counts["high"])
    print("probable", counts["probable"])
    print("unlinked", counts["unlinked"])
    print("wrote", OUT_JSON.relative_to(ROOT), "and", OUT_JS.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
