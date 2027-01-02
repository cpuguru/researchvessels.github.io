#!/usr/bin/env python3
"""Build the WOCE cruise overlay used on researchvessels.org ship pages.

Reads the oceandata.org WOCE cruise index and keeps only the vessel link
fields already stored there. A cruise with no vessel id stays unlinked.
An index id that is an alias on this site is stored as the canonical ship id.
Unknown dates and lines stay unknown. Documented corrections are applied
after the index is read. This script does not invent other matches.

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
STALE_IDS = frozenset({"MV-0850", "MV-0852"})
BIOS_EXCEPTION = "BIOS19930309"
BIOS_EXCEPTION_NOTE = "Cape Hatteras relieved Weatherbird II in early 1993."
# Doug decided 18DD20020630 uses the Line P section dates everywhere.
TULLY_EXPO = "18DD20020630"
TULLY_SHIP = "MV-0476"
TULLY_START = "2002-06-30"
TULLY_CCHDO_END = "2002-06-07"
TULLY_LINEP_END = "2002-07-07"
TULLY_NOTE = (
    "Line P section dates are 2002-06-30 to 2002-07-07. "
    "CCHDO lists the interval reversed, 2002-06-30 to 2002-06-07."
)
BELGICA_EXPO = "11BG20220517"
BELGICA_ALIAS = "11BU20220517"
BELGICA_OLD = "MV-1442"
BELGICA_NEW = "MV-1215"
# WOCE-index cruises whose ships are now on this site. These links apply only
# when the live index still leaves the row unlinked. A live vessel id is kept.
# Sogen Maru 49GD9101_1 is never invented here.
WOCE_SITE_LINKS = (
    {"expocode": "18EN9105_1", "vessel_id": "MV-1571", "ices": "18EN", "confidence": "high"},
    {"expocode": "18EN9202_1", "vessel_id": "MV-1571", "ices": "18EN", "confidence": "high"},
    {"expocode": "35LLCOARE156_2", "vessel_id": "MV-1569", "ices": "35LL", "confidence": "high"},
    {"expocode": "35LLCOARE156_3", "vessel_id": "MV-1569", "ices": "35LL", "confidence": "high"},
    {"expocode": "35LLETAMBOT1_1", "vessel_id": "MV-1569", "ices": "35LL", "confidence": "high"},
    {"expocode": "35LLSURTPAC_14", "vessel_id": "MV-1569", "ices": "35LL", "confidence": "high"},
    {"expocode": "35LLSURTPAC_15", "vessel_id": "MV-1569", "ices": "35LL", "confidence": "high"},
    {"expocode": "35LLSURTPAC_16", "vessel_id": "MV-1569", "ices": "35LL", "confidence": "high"},
    {"expocode": "35LLSURTPAC_17", "vessel_id": "MV-1569", "ices": "35LL", "confidence": "high"},
    {"expocode": "492S9110_1", "vessel_id": "MV-1568", "ices": "492S", "confidence": "high"},
    {"expocode": "492S9208_1", "vessel_id": "MV-1568", "ices": "492S", "confidence": "high"},
    {"expocode": "492SSY9411_1", "vessel_id": "MV-1568", "ices": "492S", "confidence": "high"},
    {"expocode": "61AAKIWI_1", "vessel_id": "MV-1572", "ices": "61AA", "confidence": "high"},
    {"expocode": "61AAKIWI_2", "vessel_id": "MV-1572", "ices": "61AA", "confidence": "high"},
    {
        "expocode": "35MF71JADE_1",
        "vessel_id": "MV-1567",
        "ices": "35M1",
        "confidence": "probable",
        "match_note": "CCHDO code 35MF covers two Marion Dufresne hulls. The 1992 start is before the 1995 hull MV-0605.",
    },
)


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


def built_year(value) -> int | None:
    text = str(value or "")
    if len(text) >= 4 and text[:4].isdigit():
        year = int(text[:4])
        if 1800 <= year <= 2100:
            return year
    return None


def registry() -> tuple[set, dict, dict, dict]:
    vessels = load_json(VESSELS_PATH)
    ids = set()
    built = {}
    meta = {}
    for row in vessels:
        if not isinstance(row, dict) or not row.get("id"):
            continue
        vid = row["id"]
        ids.add(vid)
        year = built_year(row.get("built"))
        if year is not None:
            built[vid] = year
        meta[vid] = {
            "name": row.get("name"),
            "built": year,
            "ices": row.get("ices"),
        }
    extra = load_json(EXTRA_PATH)
    aliases = extra.get("aliases") or {}
    if not isinstance(aliases, dict):
        aliases = {}
    return ids, {str(k): str(v) for k, v in aliases.items()}, built, meta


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


def alias_values(row: dict) -> list[str]:
    out = []
    for item in row.get("aliases") or []:
        if isinstance(item, dict) and item.get("value"):
            out.append(str(item["value"]))
        elif isinstance(item, str) and item:
            out.append(item)
    return out


def find_cruise(doc: dict, expocode: str) -> tuple[str, dict] | tuple[None, None]:
    for vid, bucket in (doc.get("vessels") or {}).items():
        for cruise in bucket.get("cruises") or []:
            if isinstance(cruise, dict) and cruise.get("expocode") == expocode:
                return vid, cruise
    return None, None


def apply_site_links(doc: dict, rows: list, live_ids: set, meta: dict) -> None:
    by_expo = {str(row.get("expocode")): row for row in rows if isinstance(row, dict) and row.get("expocode")}
    unlinked = [row for row in (doc.get("unlinked") or []) if isinstance(row, dict)]
    kept = []
    moved = {row["expocode"] for row in WOCE_SITE_LINKS}
    for item in unlinked:
        expo = str(item.get("expocode") or "")
        rule = next((link for link in WOCE_SITE_LINKS if link["expocode"] == expo), None)
        if not rule:
            kept.append(item)
            continue
        vid = rule["vessel_id"]
        ship = meta.get(vid) or {}
        src = by_expo.get(expo) or {}
        if vid not in live_ids or ship.get("ices") != rule["ices"]:
            kept.append(item)
            continue
        start = day_or_none(src.get("start"))
        year = built_year(ship.get("built"))
        if year is not None and isinstance(start, str) and start[:4].isdigit() and int(start[:4]) < year:
            raise SystemExit("site link refused: " + expo + " starts before the vessel build year")
        url = cruise_url(expo)
        if not url:
            raise SystemExit("could not build a cruise page URL for " + expo)
        confidence = rule["confidence"]
        cruise = {
            "expocode": expo,
            "start": start,
            "end": day_or_none(src.get("end")),
            "lines": lines_or_none(src.get("woce_lines")),
            "confidence": confidence,
            "display_ship_name": src.get("display_ship_name") or src.get("ship") or item.get("display_ship_name"),
            "probable_ship_label": "probable ship" if confidence == "probable" else None,
            "url": url,
            "index_vessel_id": vid,
        }
        if rule.get("match_note"):
            cruise["match_note"] = rule["match_note"]
        bucket = doc["vessels"].setdefault(vid, {"display_ship_names": [], "cruises": []})
        name = cruise.get("display_ship_name")
        if name and name not in bucket["display_ship_names"]:
            bucket["display_ship_names"].append(name)
            bucket["display_ship_names"].sort()
        bucket["cruises"].append(cruise)
        bucket["cruises"].sort(key=lambda row: (row.get("start") or "", row["expocode"]))
    doc["unlinked"] = kept
    doc["site_links"] = [
        {
            "expocode": rule["expocode"],
            "vessel_id": rule["vessel_id"],
            "confidence": rule["confidence"],
        }
        for rule in WOCE_SITE_LINKS
        if rule["expocode"] in moved
    ]


def apply_corrections(doc: dict, rows: list, live_ids: set, meta: dict) -> None:
    by_expo = {str(row.get("expocode")): row for row in rows if isinstance(row, dict) and row.get("expocode")}
    src = by_expo.get(BELGICA_EXPO)
    if src:
        old_meta = meta.get(BELGICA_OLD) or {}
        new_meta = meta.get(BELGICA_NEW) or {}
        alias_ok = BELGICA_ALIAS in alias_values(src)
        years_ok = old_meta.get("built") == 1884 and new_meta.get("built") == 2020
        codes_ok = old_meta.get("ices") == "11BG" and new_meta.get("ices") == "11BU"
        if not (alias_ok and years_ok and codes_ok and BELGICA_NEW in live_ids):
            raise SystemExit(
                "Belgica correction refused: alias, build years, or ICES codes do not match the records"
            )
        current, cruise = find_cruise(doc, BELGICA_EXPO)
        if cruise and current == BELGICA_OLD:
            bucket = doc["vessels"][BELGICA_OLD]
            bucket["cruises"] = [row for row in bucket["cruises"] if row.get("expocode") != BELGICA_EXPO]
            if not bucket["cruises"]:
                del doc["vessels"][BELGICA_OLD]
            cruise["index_vessel_id"] = BELGICA_NEW
            cruise["correction"] = (
                "Moved from MV-1442 Belgica (1884) to MV-1215 Belgica built 2020. "
                "The cruise alias 11BU20220517 matches ICES 11BU."
            )
            dest = doc["vessels"].setdefault(BELGICA_NEW, {"display_ship_names": [], "cruises": []})
            name = cruise.get("display_ship_name")
            if name and name not in dest["display_ship_names"]:
                dest["display_ship_names"].append(name)
                dest["display_ship_names"].sort()
            dest["cruises"].append(cruise)
            dest["cruises"].sort(key=lambda item: (item.get("start") or "", item["expocode"]))
        elif cruise and current == BELGICA_NEW and not cruise.get("correction"):
            cruise["correction"] = (
                "Moved from MV-1442 Belgica (1884) to MV-1215 Belgica built 2020. "
                "The cruise alias 11BU20220517 matches ICES 11BU."
            )
        elif cruise and current != BELGICA_NEW:
            raise SystemExit("Belgica cruise is linked to an unexpected ship: " + str(current))

    current, cruise = find_cruise(doc, BIOS_EXCEPTION)
    if cruise and current == "MV-0177":
        cruise["match_note"] = BIOS_EXCEPTION_NOTE

    src = by_expo.get(TULLY_EXPO)
    current, cruise = find_cruise(doc, TULLY_EXPO)
    if src or cruise:
        if not src or not cruise:
            raise SystemExit("18DD20020630 is missing from the WOCE overlay")
        if current != TULLY_SHIP:
            raise SystemExit("18DD20020630 is linked to an unexpected ship: " + str(current))
        if day_or_none(src.get("start")) != TULLY_START or day_or_none(src.get("end")) != TULLY_CCHDO_END:
            raise SystemExit("18DD20020630 WOCE index interval changed")
        cruise["start"] = TULLY_START
        cruise["end"] = TULLY_LINEP_END
        cruise["match_note"] = TULLY_NOTE

    apply_site_links(doc, rows, live_ids, meta)

    for vid, bucket in list(doc["vessels"].items()):
        for cruise in bucket.get("cruises") or []:
            cruise["index_vessel_id"] = vid
        if not bucket.get("cruises"):
            del doc["vessels"][vid]

    high = 0
    probable = 0
    for bucket in doc["vessels"].values():
        for cruise in bucket.get("cruises") or []:
            if cruise.get("confidence") == "probable":
                probable += 1
            elif cruise.get("confidence") == "high":
                high += 1
    doc["counts"]["ships"] = len(doc["vessels"])
    doc["counts"]["linked"] = sum(len(bucket.get("cruises") or []) for bucket in doc["vessels"].values())
    doc["counts"]["high"] = high
    doc["counts"]["probable"] = probable
    doc["counts"]["unlinked"] = len(doc.get("unlinked") or [])
    doc["alias_resolutions"] = []
    doc["corrections"] = [
        {
            "expocode": BELGICA_EXPO,
            "from": BELGICA_OLD,
            "to": BELGICA_NEW,
            "reason": (
                "CCHDO alias 11BU20220517 points to the Belgica built in 2020, "
                "ICES 11BU. MV-1442 is Belgica (1884), ICES 11BG."
            ),
        },
        {
            "expocode": BIOS_EXCEPTION,
            "vessel_id": "MV-0177",
            "reason": BIOS_EXCEPTION_NOTE,
        },
        {
            "expocode": TULLY_EXPO,
            "vessel_id": TULLY_SHIP,
            "reason": TULLY_NOTE,
        },
    ]


def build_year_flags(doc: dict, built: dict, meta: dict) -> list[dict]:
    flags = []
    for vid, bucket in (doc.get("vessels") or {}).items():
        year = built.get(vid)
        if year is None:
            continue
        ship = (meta.get(vid) or {}).get("name")
        for cruise in bucket.get("cruises") or []:
            start = cruise.get("start")
            if not isinstance(start, str) or len(start) < 4 or not start[:4].isdigit():
                continue
            start_year = int(start[:4])
            reasons = []
            if start_year < year:
                reasons.append("start before build year")
            if start_year > year + 45:
                reasons.append("start more than 45 years after build year")
            if not reasons:
                continue
            flags.append({
                "expocode": cruise.get("expocode"),
                "ship": cruise.get("display_ship_name") or ship,
                "start": start,
                "vessel_id": vid,
                "vessel_name": ship,
                "built": year,
                "reasons": reasons,
            })
    flags.sort(key=lambda item: (item.get("start") or "", item.get("expocode") or ""))
    return flags


def build_doc(rows: list, retrieved: str, live_ids: set, aliases: dict, built: dict | None = None, meta: dict | None = None) -> dict:
    if not rows:
        raise SystemExit("WOCE cruise index is empty")
    vessels: dict[str, dict] = {}
    unlinked = []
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
            "index_vessel_id": canonical,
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
    for vid, bucket in vessels.items():
        bucket["display_ship_names"].sort()
        bucket["cruises"].sort(key=lambda item: (item.get("start") or "", item["expocode"]))

    unlinked.sort(key=lambda item: item["expocode"])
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
            "An alias id is stored as the canonical ship id. "
            "Unknown dates and lines stay unknown. "
            "A cruise with no vessel link stays unlinked. "
            "Documented corrections are applied after the index is read."
        ),
        "counts": {
            "index_cruises": len(rows),
            "linked": linked,
            "unlinked": len(unlinked),
            "high": high,
            "probable": probable,
            "ships": len(vessels),
        },
        "alias_resolutions": [],
        "vessels": {vid: vessels[vid] for vid in sorted(vessels)},
        "unlinked": unlinked,
    }
    apply_corrections(doc, rows, live_ids, meta or {})
    doc["build_year_flags"] = build_year_flags(doc, built or {}, meta or {})
    doc["vessels"] = {vid: doc["vessels"][vid] for vid in sorted(doc["vessels"])}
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
            if index_id != vid:
                fails.append("index id " + str(expo))
            if index_id in STALE_IDS or vid in STALE_IDS:
                fails.append("stale id " + str(expo))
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
    sogen_vid, sogen = find_cruise(doc, "49GD9101_1")
    if sogen and sogen_vid != "MV-1573":
        fails.append("49GD9101_1 linked to " + str(sogen_vid))
    if sogen and sogen.get("confidence") != "high":
        fails.append("49GD9101_1 confidence")
    blob = json.dumps(doc, ensure_ascii=False)
    if any(ch in blob for ch in DASHES):
        fails.append("dash")
    if "MV-0850" in blob or "MV-0852" in blob:
        fails.append("stale merged id")
    current, cruise = find_cruise(doc, BELGICA_EXPO)
    if cruise and current != BELGICA_NEW:
        fails.append("belgica ship")
    current, cruise = find_cruise(doc, BIOS_EXCEPTION)
    if cruise and (current != "MV-0177" or cruise.get("match_note") != BIOS_EXCEPTION_NOTE):
        fails.append("bios exception")
    current, cruise = find_cruise(doc, TULLY_EXPO)
    if cruise and (
        current != TULLY_SHIP
        or cruise.get("start") != TULLY_START
        or cruise.get("end") != TULLY_LINEP_END
        or cruise.get("match_note") != TULLY_NOTE
    ):
        fails.append("tully line p dates")
    flags = doc.get("build_year_flags")
    if not isinstance(flags, list):
        fails.append("build year flags")
    else:
        for flag in flags:
            if not isinstance(flag, dict):
                fails.append("build year flag row")
                continue
            if "start before build year" in (flag.get("reasons") or []):
                fails.append("start before build " + str(flag.get("expocode")))
    return fails


def print_build_year_flags(doc: dict) -> None:
    flags = doc.get("build_year_flags") or []
    print("build year flags", len(flags))
    for flag in flags:
        print(
            " ",
            flag.get("expocode"),
            flag.get("ship"),
            flag.get("start"),
            flag.get("vessel_id"),
            flag.get("built"),
            "; ".join(flag.get("reasons") or []),
        )


def check_committed() -> int:
    live_ids, aliases, built, meta = registry()
    if not OUT_JSON.exists() or not OUT_JS.exists():
        print("CHECK FAILED: committed WOCE overlay is missing")
        return 1
    doc = load_json(OUT_JSON)
    fails = validate_doc(doc, live_ids, aliases)
    expected_flags = build_year_flags(doc, built, meta)
    if doc.get("build_year_flags") != expected_flags:
        fails.append("build year flags stale")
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
    current, cruise = find_cruise(doc, TULLY_EXPO)
    if (
        current != TULLY_SHIP
        or not cruise
        or cruise.get("start") != TULLY_START
        or cruise.get("end") != TULLY_LINEP_END
        or cruise.get("match_note") != TULLY_NOTE
    ):
        fails.append("tully line p dates")
    if fails:
        print("CHECK FAILED: " + ", ".join(fails))
        return 1
    print("CHECK OK")
    print("ships", doc["counts"]["ships"])
    print("linked", doc["counts"]["linked"])
    print("high", doc["counts"]["high"])
    print("probable", doc["counts"]["probable"])
    print("unlinked", doc["counts"]["unlinked"])
    print_build_year_flags(doc)
    return 0


def self_test() -> int:
    fails = []

    def check_case(name, cond):
        if not cond:
            fails.append(name)
        print(("ok " if cond else "FAIL ") + name)

    live_ids = {"MV-0051", "MV-0851", "MV-1133", "MV-0112", "MV-0177", "MV-1442", "MV-1215"}
    aliases = {"MV-0850": "MV-0851"}
    built = {"MV-0051": 1974, "MV-0851": 1983, "MV-1133": 1982, "MV-0177": 1981, "MV-1442": 1884, "MV-1215": 2020}
    meta = {
        "MV-1442": {"name": "Belgica (1884)", "built": 1884, "ices": "11BG"},
        "MV-1215": {"name": "BELGICA", "built": 2020, "ices": "11BU"},
        "MV-0177": {"name": "Cape Hatteras", "built": 1981, "ices": "32KZ"},
        "MV-0263": {"name": "Discovery", "built": 1962, "ices": "74E3"},
    }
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
        {
            "expocode": "11BG20220517",
            "aliases": [{"organization": "CCHDO", "value": "11BU20220517"}],
            "start": "2022-05-17",
            "end": "2022-05-26",
            "woce_lines": None,
            "display_ship_name": "BELGICA",
            "vessel": {"id": "MV-1442", "name": "BELGICA", "confidence": "high"},
        },
        {
            "expocode": "BIOS19930309",
            "start": "1993-03-09",
            "end": "1993-03-13",
            "woce_lines": ["ARS01"],
            "display_ship_name": "Cape Hatteras",
            "probable_ship_label": "probable ship",
            "vessel": {
                "id": "MV-0177",
                "name": "Cape Hatteras",
                "confidence": "probable",
                "probable_ship_label": "probable ship",
            },
        },
        {
            "expocode": "74DI20080820",
            "start": "2008-08-20",
            "end": "2008-09-01",
            "woce_lines": ["A05"],
            "display_ship_name": "DISCOVERY",
            "vessel": {"id": "MV-0263", "name": "DISCOVERY", "confidence": "high"},
        },
    ]
    live_ids.add("MV-0263")
    built["MV-0263"] = 1962
    doc = build_doc(rows, "2027-01-01", live_ids, aliases, built, meta)
    check_case("schema", doc["schema"] == SCHEMA)
    check_case("linked known ships", doc["counts"]["linked"] == 7)
    check_case("unlinked sogen and unknown id", doc["counts"]["unlinked"] == 2)
    check_case("high and probable", doc["counts"]["high"] == 5 and doc["counts"]["probable"] == 2)
    check_case("ships after alias and Belgica move", doc["counts"]["ships"] == 6)
    moana = doc["vessels"]["MV-0051"]["cruises"]
    check_case("moana wave name", moana[0]["display_ship_name"] == "Moana Wave")
    check_case("moana url", moana[0]["url"] == CRUISE_PAGE + "32MW013_1/")
    unknown = next(item for item in moana if item["expocode"] == "32MW080_1")
    check_case("unknown end and lines stay unknown", unknown["end"] is None and unknown["lines"] is None)
    bird = doc["vessels"]["MV-1133"]["cruises"][0]
    check_case("probable label", bird["confidence"] == "probable" and bird["probable_ship_label"] == "probable ship")
    alias_row = doc["vessels"]["MV-0851"]["cruises"][0]
    check_case("alias stored as canonical ship id", alias_row["index_vessel_id"] == "MV-0851")
    check_case("stale merged ids absent", "MV-0850" not in json.dumps(doc) and "MV-0852" not in json.dumps(doc))
    belg_vid, belg = find_cruise(doc, "11BG20220517")
    check_case("Belgica 2022 cruise lands on MV-1215", belg_vid == "MV-1215" and belg and belg.get("index_vessel_id") == "MV-1215")
    check_case("Belgica 1884 page has no 2022 cruise", "MV-1442" not in doc["vessels"])
    bios_vid, bios = find_cruise(doc, "BIOS19930309")
    check_case("BIOS exception stays on Cape Hatteras", bios_vid == "MV-0177" and bios.get("match_note") == BIOS_EXCEPTION_NOTE)
    tully_rows = [
        {
            "expocode": TULLY_EXPO,
            "start": TULLY_START,
            "end": TULLY_CCHDO_END,
            "woce_lines": None,
            "display_ship_name": "JOHN P. TULLY",
            "vessel": {"id": TULLY_SHIP, "name": "JOHN P. TULLY", "confidence": "high"},
        }
    ]
    live_ids.add(TULLY_SHIP)
    tully_doc = build_doc(tully_rows, "2027-01-01", live_ids, aliases, built, meta)
    tully_vid, tully = find_cruise(tully_doc, TULLY_EXPO)
    check_case(
        "Tully 18DD20020630 uses Line P dates",
        tully_vid == TULLY_SHIP
        and tully
        and tully.get("start") == TULLY_START
        and tully.get("end") == TULLY_LINEP_END
        and tully.get("match_note") == TULLY_NOTE,
    )
    flags = doc.get("build_year_flags") or []
    check_case(
        "45 year flag recorded and not rewritten",
        len(flags) == 1
        and flags[0]["expocode"] == "74DI20080820"
        and flags[0]["vessel_id"] == "MV-0263"
        and "MV-0263" in doc["vessels"],
    )
    sogen = next(item for item in doc["unlinked"] if item["expocode"] == "49GD9101_1")
    check_case("sogen stays unlinked", sogen["ship"] == "SOGEN MARU" and "MV-0851" not in json.dumps(sogen))
    check_case("validate fixture", validate_doc(doc, live_ids, aliases) == [])
    linked_rows = [dict(row) for row in rows]
    for row in linked_rows:
        if row.get("expocode") == "49GD9101_1":
            row["vessel"] = {
                "id": "MV-1573",
                "name": "SOGEN MARU",
                "confidence": "high",
            }
            row["vessel_link_confidence"] = "high"
    live_ids.add("MV-1573")
    linked_doc = build_doc(linked_rows, "2027-01-01", live_ids, aliases, built, meta)
    sogen_vid, sogen_cruise = find_cruise(linked_doc, "49GD9101_1")
    check_case(
        "sogen links only when the index names MV-1573",
        sogen_vid == "MV-1573"
        and sogen_cruise
        and sogen_cruise.get("confidence") == "high"
        and not any(item.get("expocode") == "49GD9101_1" for item in linked_doc["unlinked"]),
    )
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
    print_build_year_flags(doc)
    sogen_vid, sogen = find_cruise(doc, "49GD9101_1")
    if sogen:
        print("linked 49GD9101_1", sogen_vid, sogen.get("confidence"))
    else:
        unlinked_sogen = [row for row in doc["unlinked"] if row.get("expocode") == "49GD9101_1"]
        if unlinked_sogen:
            print("unlinked 49GD9101_1", unlinked_sogen[0].get("ship") or unlinked_sogen[0].get("display_ship_name"))
    belg_vid, _ = find_cruise(doc, BELGICA_EXPO)
    print("Belgica", BELGICA_EXPO, belg_vid)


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
    live_ids, aliases, built, meta = registry()
    doc = build_doc(rows, retrieved, live_ids, aliases, built, meta)
    refuse_drop(committed_linked_count(), doc["counts"]["linked"], args.allow_drop)
    write_out(doc)
    summarize(doc)
    print("wrote", OUT_JSON.relative_to(ROOT), "and", OUT_JS.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
