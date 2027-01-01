#!/usr/bin/env python3
"""Build the WOCE cruise overlay used on researchvessels.org ship pages.

Reads the oceandata.org WOCE cruise index and keeps only the vessel link
fields already stored there. A cruise with no vessel id stays unlinked.
An index id that is an alias on this site is stored on the canonical ship.
Unknown dates and lines stay unknown. This script does not invent matches.

    python3 tools/build_woce_cruises.py
    python3 tools/build_woce_cruises.py --offline /path/to/cruises.json
    python3 tools/build_woce_cruises.py --self-test
    python3 tools/build_woce_cruises.py --check

--check validates the committed overlay and does not use the network.
Standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
import tempfile
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_JSON = ROOT / "data" / "woce" / "cruises.json"
OUT_JS = ROOT / "data" / "woce" / "cruises.js"
VESSELS_PATH = ROOT / "data" / "vessels.json"
EXTRA_PATH = ROOT / "data" / "vessel_extra.json"

SOURCE_URL = "https://www.oceandata.org/data/woce/cruises.json"
CRUISE_PAGE = "https://www.oceandata.org/woce-data/cruise/"
UA = "researchvessels-data-batch/1.0 (ships@oceandata.org)"
SCHEMA = "rv-woce-cruises/1"
JS_HEADER = (
    "/* Generated from data/woce/cruises.json by tools/build_woce_cruises.py. "
    "Do not edit. WOCE cruise rows for ship pages. */\n"
)
DASHES = ("\u2013", "\u2014")
EXPO_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$")
VID_RE = re.compile(r"^MV-\d{4}$")
DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
LINE_RE = re.compile(r"^[A-Za-z0-9?][A-Za-z0-9?_./+, -]{0,40}$")
CONFIDENCE = frozenset({"high", "probable"})


def today_utc() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def dash_free(text: str, where: str) -> None:
    for ch in DASHES:
        if ch in text:
            raise SystemExit("refusing to write a dash character in " + where)


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump_json(doc: dict) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def js_text(doc: dict) -> str:
    return JS_HEADER + "window.RV_WOCE_CRUISES=" + json.dumps(
        doc, ensure_ascii=False, separators=(",", ":")
    ) + ";\n"


def cruise_url(expocode: str) -> str:
    if not EXPO_RE.fullmatch(expocode or ""):
        return ""
    url = CRUISE_PAGE + expocode + "/"
    if "?" in url or "#" in url or "@" in url:
        return ""
    return url


def as_list(payload):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in ("cruises", "data", "results"):
            if isinstance(payload.get(key), list):
                return payload[key]
    raise SystemExit("WOCE cruise index is not a list")


def fetch_index() -> list:
    req = urllib.request.Request(SOURCE_URL, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as resp:
        raw = resp.read()
    return as_list(json.loads(raw.decode("utf-8")))


def load_offline(path: Path) -> list:
    return as_list(load_json(path))


def registry() -> tuple[set, dict]:
    vessels = load_json(VESSELS_PATH)
    ids = {row["id"] for row in vessels if isinstance(row, dict) and row.get("id")}
    extra = load_json(EXTRA_PATH)
    aliases = extra.get("aliases") or {}
    if not isinstance(aliases, dict):
        aliases = {}
    return ids, {str(k): str(v) for k, v in aliases.items()}


def resolve_id(vid: str, live_ids: set, aliases: dict) -> str:
    seen = set()
    current = vid
    while current in aliases and current not in seen:
        seen.add(current)
        current = aliases[current]
    if current in live_ids:
        return current
    return ""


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
            raise SystemExit("unexpected WOCE line label: " + text)
        out.append(text)
    return out or None


def vessel_link(row: dict):
    vessel = row.get("vessel")
    if not isinstance(vessel, dict):
        return None
    vid = vessel.get("id")
    if not isinstance(vid, str) or not VID_RE.fullmatch(vid):
        return None
    confidence = vessel.get("confidence") or vessel.get("vessel_link_confidence") or row.get("vessel_link_confidence")
    if confidence not in CONFIDENCE:
        return None
    name = vessel.get("name") or row.get("display_ship_name")
    if name in (None, ""):
        name = None
    else:
        name = str(name)
    probable = None
    if confidence == "probable":
        probable = vessel.get("probable_ship_label") or row.get("probable_ship_label") or "probable ship"
        probable = str(probable)
    return {
        "index_vessel_id": vid,
        "confidence": confidence,
        "display_ship_name": name,
        "probable_ship_label": probable,
    }


def build_doc(rows: list, retrieved: str, live_ids: set, aliases: dict) -> dict:
    if not rows:
        raise SystemExit("WOCE cruise index is empty")
    vessels: dict[str, dict] = {}
    unlinked = []
    alias_resolutions: dict[tuple[str, str], int] = {}
    high = 0
    probable = 0
    linked = 0
    seen_expo = set()
    for row in rows:
        if not isinstance(row, dict):
            raise SystemExit("WOCE cruise index row is not an object")
        expocode = str(row.get("expocode") or "")
        if not EXPO_RE.fullmatch(expocode):
            raise SystemExit("WOCE cruise index has an unusable expocode")
        if expocode in seen_expo:
            raise SystemExit("duplicate expocode in the WOCE cruise index: " + expocode)
        seen_expo.add(expocode)
        start = day_or_none(row.get("start"))
        end = day_or_none(row.get("end"))
        lines = lines_or_none(row.get("woce_lines"))
        url = cruise_url(expocode)
        if not url:
            raise SystemExit("could not build a cruise page URL for " + expocode)
        link = vessel_link(row)
        if not link:
            unlinked.append({
                "expocode": expocode,
                "ship": row.get("ship") if row.get("ship") not in ("",) else None,
                "display_ship_name": row.get("display_ship_name") if row.get("display_ship_name") not in ("",) else None,
                "ship_code": row.get("ship_code") if row.get("ship_code") not in ("",) else None,
                "reason": "no vessel link in the oceandata.org WOCE cruise index",
            })
            continue
        canonical = resolve_id(link["index_vessel_id"], live_ids, aliases)
        if not canonical:
            unlinked.append({
                "expocode": expocode,
                "ship": row.get("ship") if row.get("ship") not in ("",) else None,
                "display_ship_name": link["display_ship_name"],
                "ship_code": row.get("ship_code") if row.get("ship_code") not in ("",) else None,
                "index_vessel_id": link["index_vessel_id"],
                "reason": "index vessel id is not a live ship on this site",
            })
            continue
        cruise = {
            "expocode": expocode,
            "start": start,
            "end": end,
            "lines": lines,
            "confidence": link["confidence"],
            "display_ship_name": link["display_ship_name"],
            "probable_ship_label": link["probable_ship_label"],
            "url": url,
            "index_vessel_id": link["index_vessel_id"],
        }
        bucket = vessels.setdefault(canonical, {
            "display_ship_names": [],
            "cruises": [],
        })
        if link["display_ship_name"] and link["display_ship_name"] not in bucket["display_ship_names"]:
            bucket["display_ship_names"].append(link["display_ship_name"])
        bucket["cruises"].append(cruise)
        linked += 1
        if link["confidence"] == "high":
            high += 1
        else:
            probable += 1
        if canonical != link["index_vessel_id"]:
            key = (link["index_vessel_id"], canonical)
            alias_resolutions[key] = alias_resolutions.get(key, 0) + 1

    for vid, bucket in vessels.items():
        bucket["display_ship_names"].sort()
        bucket["cruises"].sort(key=lambda item: (item.get("start") or "", item["expocode"]))

    unlinked.sort(key=lambda item: item["expocode"])
    resolutions = [
        {"from": src, "to": dest, "cruises": n}
        for (src, dest), n in sorted(alias_resolutions.items())
    ]
    doc = {
        "schema": SCHEMA,
        "license": "CC BY 4.0",
        "attribution": "Data compiled by Doug White / researchvessels.org",
        "source": "oceandata.org WOCE cruise index",
        "source_url": SOURCE_URL,
        "cruise_page_prefix": CRUISE_PAGE,
        "retrieved": retrieved,
        "note": (
            "Cruise rows come from the oceandata.org WOCE cruise index. "
            "Vessel ids are the link fields already stored in that index. "
            "An alias id is stored on the canonical ship. "
            "Unknown dates and lines stay unknown. "
            "A cruise with no vessel link stays unlinked."
        ),
        "counts": {
            "index_cruises": len(rows),
            "linked": linked,
            "unlinked": len(unlinked),
            "high": high,
            "probable": probable,
            "ships": len(vessels),
        },
        "alias_resolutions": resolutions,
        "vessels": {vid: vessels[vid] for vid in sorted(vessels)},
        "unlinked": unlinked,
    }
    return doc


def refuse_unusable(rows: list) -> None:
    if len(rows) < 1:
        raise SystemExit("WOCE cruise index has no cruise records")
    expos = [row.get("expocode") for row in rows if isinstance(row, dict)]
    if not any(expos):
        raise SystemExit("WOCE cruise index has no expocodes")


def refuse_drop(previous: int | None, current: int, allow: bool) -> None:
    if previous is None:
        return
    if current == 0:
        raise SystemExit("linked cruise count dropped to 0 from " + str(previous))
    if current * 2 < previous and not allow:
        raise SystemExit(
            "linked cruise count dropped from " + str(previous) + " to " + str(current)
        )


def committed_linked_count() -> int | None:
    if not OUT_JSON.exists():
        return None
    try:
        doc = load_json(OUT_JSON)
    except (OSError, json.JSONDecodeError):
        return None
    counts = doc.get("counts") if isinstance(doc, dict) else None
    if isinstance(counts, dict) and isinstance(counts.get("linked"), int):
        return counts["linked"]
    return None


def write_out(doc: dict) -> None:
    text = dump_json(doc)
    js = js_text(doc)
    dash_free(text, str(OUT_JSON))
    dash_free(js, str(OUT_JS))
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(text, encoding="utf-8")
    OUT_JS.write_text(js, encoding="utf-8")


def validate_doc(doc: dict, live_ids: set, aliases: dict) -> list[str]:
    fails = []
    if not isinstance(doc, dict) or doc.get("schema") != SCHEMA:
        return ["schema"]
    if doc.get("source_url") != SOURCE_URL:
        fails.append("source_url")
    if doc.get("cruise_page_prefix") != CRUISE_PAGE:
        fails.append("cruise_page_prefix")
    vessels = doc.get("vessels")
    unlinked = doc.get("unlinked")
    counts = doc.get("counts")
    if not isinstance(vessels, dict) or not isinstance(unlinked, list) or not isinstance(counts, dict):
        return fails + ["shape"]
    linked = 0
    high = 0
    probable = 0
    seen = set()
    for vid, bucket in vessels.items():
        if vid not in live_ids:
            fails.append("vessel not live " + vid)
        if vid in aliases:
            fails.append("alias used as ship " + vid)
        if not isinstance(bucket, dict) or not isinstance(bucket.get("cruises"), list):
            fails.append("bucket " + vid)
            continue
        for cruise in bucket["cruises"]:
            if not isinstance(cruise, dict):
                fails.append("cruise object " + vid)
                continue
            expo = cruise.get("expocode")
            if expo in seen:
                fails.append("duplicate " + str(expo))
            seen.add(expo)
            if cruise.get("url") != cruise_url(str(expo or "")):
                fails.append("url " + str(expo))
            if cruise.get("confidence") not in CONFIDENCE:
                fails.append("confidence " + str(expo))
            index_id = cruise.get("index_vessel_id")
            if not isinstance(index_id, str) or resolve_id(index_id, live_ids, aliases) != vid:
                fails.append("index id " + str(expo))
            if cruise.get("confidence") == "probable" and not cruise.get("probable_ship_label"):
                fails.append("probable label " + str(expo))
            if cruise.get("start") not in (None,) and not DAY_RE.fullmatch(str(cruise.get("start") or "")):
                fails.append("start " + str(expo))
            if cruise.get("end") not in (None,) and not DAY_RE.fullmatch(str(cruise.get("end") or "")):
                fails.append("end " + str(expo))
            linked += 1
            if cruise.get("confidence") == "high":
                high += 1
            else:
                probable += 1
    for row in unlinked:
        if not isinstance(row, dict) or not row.get("expocode"):
            fails.append("unlinked row")
            continue
        if row["expocode"] in seen:
            fails.append("unlinked also linked " + row["expocode"])
        seen.add(row["expocode"])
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
    if counts.get("index_cruises") != linked + len(unlinked):
        fails.append("index count")
    blob = json.dumps(doc, ensure_ascii=False)
    if any(ch in blob for ch in DASHES):
        fails.append("dash")
    return fails


def check_committed() -> int:
    live_ids, aliases = registry()
    if not OUT_JSON.exists() or not OUT_JS.exists():
        print("CHECK FAILED: committed WOCE overlay is missing")
        return 1
    doc = load_json(OUT_JSON)
    fails = validate_doc(doc, live_ids, aliases)
    js = OUT_JS.read_text(encoding="utf-8")
    if not js.startswith(JS_HEADER) or "window.RV_WOCE_CRUISES=" not in js:
        fails.append("js header")
    else:
        payload = js.split("window.RV_WOCE_CRUISES=", 1)[1].strip()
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
    print("ships", doc["counts"]["ships"])
    print("linked", doc["counts"]["linked"])
    print("high", doc["counts"]["high"])
    print("probable", doc["counts"]["probable"])
    print("unlinked", doc["counts"]["unlinked"])
    return 0


def self_test() -> int:
    fails = []

    def check_case(name, cond):
        if not cond:
            fails.append(name)
        print(("ok " if cond else "FAIL ") + name)

    live_ids = {"MV-0051", "MV-0851", "MV-1133", "MV-0112"}
    aliases = {"MV-0850": "MV-0851"}
    rows = [
        {
            "expocode": "32MW013_1",
            "start": "1990-01-03",
            "end": "1990-01-07",
            "woce_lines": ["PRS02"],
            "ship": "MOANA WAVE",
            "display_ship_name": "Moana Wave",
            "vessel_link_confidence": "high",
            "vessel": {
                "id": "MV-0051",
                "name": "Moana Wave",
                "confidence": "high",
                "vessel_link_confidence": "high",
                "probable_ship_label": None,
            },
        },
        {
            "expocode": "32MW080_1",
            "start": "1997-02-16",
            "end": None,
            "woce_lines": None,
            "display_ship_name": "Moana Wave",
            "vessel": {
                "id": "MV-0051",
                "name": "Moana Wave",
                "confidence": "high",
            },
        },
        {
            "expocode": "BIOS19900108",
            "start": "1990-01-08",
            "end": "1990-01-08",
            "woce_lines": ["ARS01"],
            "display_ship_name": "Weatherbird II",
            "probable_ship_label": "probable ship",
            "vessel": {
                "id": "MV-1133",
                "name": "Weatherbird II",
                "confidence": "probable",
                "probable_ship_label": "probable ship",
            },
        },
        {
            "expocode": "90VM9210",
            "start": "1992-10-01",
            "end": "1992-10-20",
            "woce_lines": ["A01W"],
            "display_ship_name": "PROFESSOR MULTANOVSKYI",
            "vessel": {
                "id": "MV-0850",
                "name": "PROFESSOR MULTANOVSKYI",
                "confidence": "high",
            },
        },
        {
            "expocode": "49GD9101_1",
            "start": "1991-01-04",
            "end": "1991-01-12",
            "woce_lines": ["PR01"],
            "ship": "SOGEN MARU",
            "display_ship_name": "SOGEN MARU",
            "ship_code": "49GD",
            "vessel": None,
            "vessel_link_confidence": None,
        },
        {
            "expocode": "XXXX19900101",
            "start": "1990-01-01",
            "end": "1990-01-02",
            "woce_lines": ["A01"],
            "vessel": {"id": "MV-9999", "name": "Unknown", "confidence": "high"},
        },
    ]
    doc = build_doc(rows, "2027-01-01", live_ids, aliases)
    check_case("schema", doc["schema"] == SCHEMA)
    check_case("linked four known ships", doc["counts"]["linked"] == 4)
    check_case("unlinked sogen and unknown id", doc["counts"]["unlinked"] == 2)
    check_case("high and probable", doc["counts"]["high"] == 3 and doc["counts"]["probable"] == 1)
    check_case("ships after alias", doc["counts"]["ships"] == 3)
    moana = doc["vessels"]["MV-0051"]["cruises"]
    check_case("moana wave name", moana[0]["display_ship_name"] == "Moana Wave")
    check_case("moana url", moana[0]["url"] == CRUISE_PAGE + "32MW013_1/")
    unknown = next(item for item in moana if item["expocode"] == "32MW080_1")
    check_case("unknown end and lines stay unknown", unknown["end"] is None and unknown["lines"] is None)
    bird = doc["vessels"]["MV-1133"]["cruises"][0]
    check_case("probable label", bird["confidence"] == "probable" and bird["probable_ship_label"] == "probable ship")
    alias_row = doc["vessels"]["MV-0851"]["cruises"][0]
    check_case("alias stored on canonical ship", alias_row["index_vessel_id"] == "MV-0850")
    check_case("alias resolution recorded", doc["alias_resolutions"] == [{"from": "MV-0850", "to": "MV-0851", "cruises": 1}])
    sogen = next(item for item in doc["unlinked"] if item["expocode"] == "49GD9101_1")
    check_case("sogen stays unlinked", sogen["ship"] == "SOGEN MARU" and "MV-0851" not in json.dumps(sogen))
    check_case("validate fixture", validate_doc(doc, live_ids, aliases) == [])
    check_case("atlantis absent", "MV-0112" not in doc["vessels"])

    refused = False
    try:
        refuse_unusable([])
    except SystemExit:
        refused = True
    check_case("empty index refused", refused)
    refused = False
    try:
        refuse_drop(10, 0, False)
    except SystemExit:
        refused = True
    check_case("drop to zero refused", refused)
    kept = True
    try:
        refuse_drop(10, 6, False)
        refuse_drop(10, 4, True)
        refuse_drop(None, 0, False)
    except SystemExit:
        kept = False
    check_case("half or allow-drop kept", kept)

    before_json = OUT_JSON.read_bytes() if OUT_JSON.exists() else None
    before_js = OUT_JS.read_bytes() if OUT_JS.exists() else None
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "empty.json"
        path.write_text("[]\n", encoding="utf-8")
        refused = False
        try:
            refuse_unusable(load_offline(path))
        except SystemExit:
            refused = True
        check_case("offline empty refused", refused)
    after_json = OUT_JSON.read_bytes() if OUT_JSON.exists() else None
    after_js = OUT_JS.read_bytes() if OUT_JS.exists() else None
    check_case("self-test leaves committed files unchanged", before_json == after_json and before_js == after_js)

    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def summarize(doc: dict) -> None:
    counts = doc["counts"]
    print("retrieved", doc["retrieved"])
    print("index", counts["index_cruises"])
    print("ships", counts["ships"])
    print("linked", counts["linked"])
    print("high", counts["high"])
    print("probable", counts["probable"])
    print("unlinked", counts["unlinked"])
    for item in doc.get("alias_resolutions") or []:
        print("alias", item["from"], "->", item["to"], item["cruises"])
    sogen = [row for row in doc["unlinked"] if row.get("expocode") == "49GD9101_1"]
    if sogen:
        print("unlinked 49GD9101_1", sogen[0].get("ship") or sogen[0].get("display_ship_name"))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build the WOCE cruise overlay for ship pages.")
    parser.add_argument("--self-test", action="store_true", help="run fixture checks and do not write files or use the network")
    parser.add_argument("--check", action="store_true", help="validate the committed overlay and do not use the network")
    parser.add_argument("--offline", type=Path, help="read a saved WOCE cruise index instead of fetching")
    parser.add_argument(
        "--allow-drop",
        action="store_true",
        help="write even when the linked count falls to 0 or under half the committed overlay",
    )
    parser.add_argument("--retrieved", help="override the retrieved date, YYYY-MM-DD")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.check:
        return check_committed()
    retrieved = args.retrieved or today_utc()
    if not DAY_RE.fullmatch(retrieved):
        raise SystemExit("retrieved date must be YYYY-MM-DD")
    rows = load_offline(args.offline) if args.offline else fetch_index()
    refuse_unusable(rows)
    live_ids, aliases = registry()
    doc = build_doc(rows, retrieved, live_ids, aliases)
    refuse_drop(committed_linked_count(), doc["counts"]["linked"], args.allow_drop)
    write_out(doc)
    summarize(doc)
    print("wrote", OUT_JSON.relative_to(ROOT), "and", OUT_JS.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
