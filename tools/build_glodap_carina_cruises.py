#!/usr/bin/env python3
"""Build the GLODAP and CARINA cruise overlay for the 12 verified ships.

Links a cruise only when the ship match is reviewed. Unknown dates stay
unknown. Arctic Ivik, Madornina, and the 2006-2007 Hokko Maru rows stay
unlinked. Stage 4 time-series linking is not done here.

    python3 tools/build_glodap_carina_cruises.py
    python3 tools/build_glodap_carina_cruises.py --self-test
    python3 tools/build_glodap_carina_cruises.py --check

Standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SNAP_PATH = ROOT / "data" / "sources" / "glodap_carina_snapshot.json"
OUT_JSON = ROOT / "data" / "glodap_carina" / "cruises.json"
OUT_JS = ROOT / "data" / "glodap_carina" / "cruises.js"
VESSELS_PATH = ROOT / "data" / "vessels.json"

SCHEMA = "rv-glodap-carina-cruises/1"
SNAP_SCHEMA = "rv-glodap-carina-snapshot/1"
JS_HEADER = (
    "/* Generated from data/glodap_carina/cruises.json by tools/build_glodap_carina_cruises.py. "
    "Do not edit. GLODAP and CARINA cruise rows for ship pages. */\n"
)
DASHES = ("\u2013", "\u2014")
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_ ./:-]{0,60}$")
VID_RE = re.compile(r"^MV-\d{4}$")
DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
CONFIDENCE = frozenset({"high", "probable"})
ALLOWED_URLS = (
    "https://cchdo.ucsd.edu/cruise/",
    "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/GLODAPv2/cruise_table.html",
    "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/CARINA/Carina_table.html",
)

KEYS = {
    "hakurei": "MV-1575",
    "hokko": "MV-1576",
    "larsen": "MV-1577",
    "thompson": "MV-1578",
    "theta": "MV-1579",
    "pogy": "MV-1580",
    "keifu": "MV-1581",
    "stena": "MV-1582",
    "siedlecki": "MV-1583",
    "ymer": "MV-1584",
    "moulay": "MV-1585",
    "arni": "MV-1586",
}


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump_json(doc: dict) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def js_text(doc: dict) -> str:
    return JS_HEADER + "window.RV_GLODAP_CARINA_CRUISES=" + json.dumps(
        doc, ensure_ascii=False, separators=(",", ":")
    ) + ";\n"


def dash_free(text: str, where: str) -> None:
    for ch in DASHES:
        if ch in text:
            raise SystemExit("refusing to write a dash character in " + where)


def allowed_url(url: str) -> bool:
    if url in ALLOWED_URLS[1:]:
        return True
    return url.startswith(ALLOWED_URLS[0]) and ID_RE.match(url[len(ALLOWED_URLS[0]) :] or "")


def build_doc() -> dict:
    snap = load_json(SNAP_PATH)
    if snap.get("schema") != SNAP_SCHEMA:
        raise SystemExit("snapshot schema mismatch")
    vessels = {row["id"]: row for row in load_json(VESSELS_PATH)}
    for vid in KEYS.values():
        if vid not in vessels:
            raise SystemExit(vid + " is missing")
    if vessels["MV-0101"].get("built") != "2003":
        raise SystemExit("MV-0101 build year changed")
    buckets = {}
    unlinked = []
    high = probable = 0
    for raw in snap.get("cruises") or []:
        cruise_id = str(raw.get("cruise_id") or "")
        if not ID_RE.match(cruise_id):
            raise SystemExit("bad cruise id " + cruise_id)
        url = str(raw.get("url") or "")
        if not allowed_url(url):
            raise SystemExit("bad cruise url for " + cruise_id)
        start = raw.get("start")
        end = raw.get("end")
        if start is not None and not DAY_RE.match(str(start)):
            raise SystemExit("bad start for " + cruise_id)
        if end is not None and not DAY_RE.match(str(end)):
            raise SystemExit("bad end for " + cruise_id)
        key = raw.get("vessel_key")
        confidence = raw.get("confidence")
        if not key:
            unlinked.append({
                "cruise_id": cruise_id,
                "display_ship_name": raw.get("display_ship_name"),
                "reason": raw.get("match_note") or "unlinked",
            })
            continue
        if key not in KEYS:
            raise SystemExit("unknown vessel key " + str(key))
        if confidence not in CONFIDENCE:
            raise SystemExit("bad confidence for " + cruise_id)
        vid = KEYS[key]
        if cruise_id.startswith("49H5") and str(start or "") >= "2004-08-31":
            raise SystemExit("post-2004 Hokko cruise must stay unlinked")
        if "Madornina" in str(raw.get("display_ship_name") or "") or "IVIK" in str(raw.get("display_ship_name") or "").upper():
            raise SystemExit("held ship cruise was linked")
        bucket = buckets.setdefault(vid, {"display_ship_names": [], "cruises": []})
        name = str(raw.get("display_ship_name") or "")
        if name and name not in bucket["display_ship_names"]:
            bucket["display_ship_names"].append(name)
        bucket["cruises"].append({
            "cruise_id": cruise_id,
            "start": start,
            "end": end,
            "program": raw.get("program"),
            "display_ship_name": name,
            "url": url,
            "confidence": confidence,
            "match_note": raw.get("match_note"),
            "lines": raw.get("lines") or [],
            "aliases": raw.get("aliases") or [],
            "vessel_id": vid,
        })
        if confidence == "high":
            high += 1
        else:
            probable += 1
    for bucket in buckets.values():
        bucket["cruises"].sort(key=lambda row: (row.get("start") or "9999", row.get("cruise_id") or ""))
    doc = {
        "schema": SCHEMA,
        "license": "CC BY 4.0",
        "attribution": "Data compiled by Doug White / researchvessels.org",
        "source": "GLODAP and CARINA cruise tables, with CCHDO dates where the expocode is in the CCHDO list",
        "source_url": "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/GLODAPv2/cruise_table.html",
        "retrieved": snap.get("retrieved"),
        "note": "GLODAP and CARINA cruises linked to the 12 verified ships. Unknown dates stay unknown. Probable matches are labeled probable. Arctic Ivik, Madornina, and 2006-2007 Hokko Maru rows stay unlinked. Stage 4 time-series linking is not included.",
        "counts": {
            "snapshot_cruises": len(snap.get("cruises") or []),
            "linked": high + probable,
            "unlinked": len(unlinked),
            "high": high,
            "probable": probable,
            "ships": len(buckets),
        },
        "vessels": {vid: buckets[vid] for vid in sorted(buckets)},
        "unlinked": unlinked,
    }
    dash_free(json.dumps(doc, ensure_ascii=False), "GLODAP CARINA overlay")
    return doc


def self_test() -> int:
    doc = build_doc()
    fails = []
    def check(name, ok):
        if not ok:
            fails.append(name)
    check("12 ships", doc["counts"]["ships"] == 12)
    check("thompson 1985", any(c["cruise_id"] == "31TTTPS24_2" and "325019850504" in (c.get("aliases") or []) for c in doc["vessels"]["MV-1578"]["cruises"]))
    check("keifu may 2000", any(c["cruise_id"] == "49FA20000509" for c in doc["vessels"]["MV-1581"]["cruises"]))
    check("hokko 2006 unlinked", any(row["cruise_id"] == "49H520060510" for row in doc["unlinked"]))
    check("arctic ivik unlinked", any(row["cruise_id"] == "18AW19860910" for row in doc["unlinked"]))
    check("arni probable", any(c["confidence"] == "probable" for c in doc["vessels"]["MV-1586"]["cruises"]))
    check("stena 77OP note", any("77OP" in str(c.get("match_note") or "") for c in doc["vessels"]["MV-1582"]["cruises"]))
    check("no MV-1063", "MV-1063" not in doc["vessels"])
    check("no MV-0101", "MV-0101" not in doc["vessels"])
    check("no MV-0414", "MV-0414" not in doc["vessels"])
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Build GLODAP and CARINA cruise overlay")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    doc = build_doc()
    json_text = dump_json(doc)
    js = js_text(doc)
    if args.check:
        stale = []
        if not OUT_JSON.exists() or OUT_JSON.read_text(encoding="utf-8") != json_text:
            stale.append(str(OUT_JSON.relative_to(ROOT)))
        if not OUT_JS.exists() or OUT_JS.read_text(encoding="utf-8") != js:
            stale.append(str(OUT_JS.relative_to(ROOT)))
        if stale:
            print("CHECK FAILED: " + ", ".join(stale))
            return 1
        print("CHECK OK")
        return 0
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json_text, encoding="utf-8")
    OUT_JS.write_text(js, encoding="utf-8")
    print("wrote", doc["counts"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
