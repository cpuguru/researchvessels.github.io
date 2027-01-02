#!/usr/bin/env python3
"""Add the three Canadian Line P weather ships as MV-1587 through MV-1589.

Vancouver, Quadra, and St Catharines only. Build years stay blank where
sources conflict, and the extra record marks those years UNCONFIRMED.
IMO numbers stay blank. MV-1132 keeps its current identity fields and
gains a probable first Weatherbird note. Arctic Ivik, Madornina, and
Shoyo Maru III are not added. MV-0101 is not changed.

    python3 tools/add_linep_ships.py
    python3 tools/add_linep_ships.py --check

Standard library only.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DASHES = ("\u2013", "\u2014")
FIRST_ID = 1587
LAST_ID = 1589
HOLD_NAMES = ("Arctic Ivik", "Madornina", "Shoyo Maru III")

C17 = "https://vocab.nerc.ac.uk/collection/C17/current/"
NAUTICA_VAN = "https://www.nauticapedia.ca/vessel.php?id=18662"
NAUTICA_QUA = "https://nauticapedia.ca/vessel.php?id=21690"
NAUTICA_STC = "https://www.nauticapedia.ca/vessel.php?id=27396"
GTSPP = "https://www.nodc.noaa.gov/gtspp/document/codetbls/shipcode/csgn_A-J.html"
NAVY_STC = "https://www.canada.ca/en/navy/services/history/ships-histories/st-catharines.html"
WX_HIST = "https://www.waterproperties.ca/osd_data_archive/Cruise_Data/Documents/Weathership%20History/Weather_Ships_History_02.pdf"
CCHDO = "https://cchdo.ucsd.edu/api/v1/cruise/all"

WEATHERBIRD_SOURCES = [
    {"title": "BBSR history, former Whitefoot", "url": "https://www.bios.asu.edu/sites/g/files/litvpz726/files/imported-bios/biosbook-sm.pdf#page=97"},
    {"title": "1983 station description", "url": "https://www.vliz.be/imisdocs/publications/ocrd/270202.pdf#page=36"},
    {"title": "BCO-DMO first Weatherbird service", "url": "https://www.bco-dmo.org/dataset/859990/description"},
    {"title": "US statute, Weatherbird official number 527918", "url": "https://www.govinfo.gov/content/pkg/STATUTE-104/pdf/STATUTE-104-Pg2979.pdf#page=4"},
    {"title": "Halter Lockport hull 281", "url": "https://www.shipbuildinghistory.com/shipyards/small/halter-lockport.htm"},
    {"title": "Federal survey, Beaufort Weatherbird work", "url": "https://espis.boem.gov/final%20reports/4167.pdf#page=150"},
]


def vessel(**kwargs):
    row = {
        "type": "Vessel",
        "autonomy": "crewed",
        "autonomy_basis": "Default for vessel-directory ships (type Vessel).",
        "vehicle_class": "ship",
        "status_date": "2027-01-02",
        "country": "Canada",
        "legacy_status": "out of service",
        "status": "Retired",
    }
    row.update(kwargs)
    return row


SHIPS = [
    {
        "vessel": vessel(
            id="MV-1587",
            name="Vancouver",
            status_source="NERC C17 18VV, decommissioned 1981",
            operator="Canadian Coast Guard",
            url=C17 + "18VV/",
            ices="18VV",
            cs="CGBR",
            name_variants=["VANCOUVER", "CCGS Vancouver", "CGS Vancouver"],
            src="NERC C17 18VV and 18VC; Nauticapedia; GTSPP call sign table; CCHDO Line P cruises",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "NERC C17 18VV lists CCGS Vancouver as decommissioned in 1981. Nauticapedia says the ship was laid up in 1982. Those end years are not reconciled here.",
            "status_date": "2027-01-02",
            "status_source": "NERC C17 18VV, decommissioned 1981",
            "status_url": C17 + "18VV/",
        },
        "extra": {
            "identifiers": [
                {"label": "ICES platform code", "value": "18VV", "source_url": C17 + "18VV/", "note": "Accepted C17 code for this CCGS Vancouver hull."},
                {"label": "CCHDO expocode prefix", "value": "18VC", "source_url": CCHDO, "note": "All 42 CCHDO Vancouver Line P expocodes use 18VC. C17 18VC is deprecated and covers multiple hulls. The conflict is recorded, not resolved."},
                {"label": "Call sign", "value": "CGBR", "source_url": GTSPP, "note": "GTSPP maps CGBR to platform code 18VC and name VANCOUVER."},
                {"label": "Canadian official number", "value": "320965", "source_url": NAUTICA_VAN},
            ],
            "specs": [
                {"label": "Build year", "value": "UNCONFIRMED", "source_url": C17 + "18VV/", "note": "NERC C17 18VV gives built 1965 and commissioned 1967. Nauticapedia gives built 1966 and service 1966 to 1982. The directory build year stays blank."},
                {"label": "Builder", "value": "Burrard Drydock, North Vancouver", "source_url": NAUTICA_VAN},
                {"label": "Length", "value": "UNCONFIRMED", "source_url": C17 + "18VV/", "note": "NERC C17 18VV gives 123.2 m. Nauticapedia gives 126.2 m. The directory length stays blank."},
                {"label": "Gross tonnage", "value": "5537 gross", "source_url": NAUTICA_VAN},
            ],
            "relations": [
                {"rel": "related", "id": "MV-1588", "text": "Sister weather ship Quadra MV-1588. Different hull.", "note": "Sister ships. Do not merge."},
            ],
            "status_note": {
                "text": "This is the Canadian Coast Guard weather ship Vancouver that occupied Line P and Station P. CCHDO expocodes use 18VC. C17 lists 18VV for this hull and deprecated 18VC for multiple hulls. IMO is unconfirmed. Build year is UNCONFIRMED.",
                "sources": [
                    {"title": "NERC C17 18VV", "url": C17 + "18VV/"},
                    {"title": "NERC C17 18VC", "url": C17 + "18VC/"},
                    {"title": "Nauticapedia Vancouver", "url": NAUTICA_VAN},
                    {"title": "GTSPP call sign table", "url": GTSPP},
                ],
            },
            "sources": [
                {"title": "NERC C17 18VV", "url": C17 + "18VV/"},
                {"title": "NERC C17 18VC", "url": C17 + "18VC/"},
                {"title": "Nauticapedia Vancouver", "url": NAUTICA_VAN},
                {"title": "GTSPP call sign table", "url": GTSPP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1588",
            name="Quadra",
            status_source="NERC C17 18QA, decommissioned 1982",
            operator="Canadian Coast Guard",
            url=C17 + "18QA/",
            ices="18QA",
            name_variants=["QUADRA", "CCGS Quadra"],
            src="NERC C17 18QA; Nauticapedia; CCHDO Line P cruises",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "NERC C17 18QA lists CCGS Quadra as decommissioned in 1982. Nauticapedia says weather ship service ran 1967 to 1983 and that the ship was sold out of service in 1983. Those end years are not reconciled here.",
            "status_date": "2027-01-02",
            "status_source": "NERC C17 18QA, decommissioned 1982",
            "status_url": C17 + "18QA/",
        },
        "extra": {
            "identifiers": [
                {"label": "ICES platform code", "value": "18QA", "source_url": C17 + "18QA/"},
                {"label": "Call sign", "value": "VE0MP", "source_url": C17 + "18QA/", "note": "NERC C17 18QA lists VE0MP."},
                {"label": "Call sign", "value": "CGDN or 4YP", "source_url": NAUTICA_QUA, "note": "Nauticapedia lists CGDN, or 4YP when on Station Papa. The directory call sign stays blank because the sources differ."},
                {"label": "Canadian official number", "value": "328071", "source_url": NAUTICA_QUA},
            ],
            "specs": [
                {"label": "Build year", "value": "UNCONFIRMED", "source_url": C17 + "18QA/", "note": "NERC C17 18QA gives built 1966 and commissioned 1966. Nauticapedia gives built 1967 and service 1967 to 1983. The directory build year stays blank."},
                {"label": "Builder", "value": "Burrard Drydock, North Vancouver", "source_url": NAUTICA_QUA},
                {"label": "Length", "value": "UNCONFIRMED", "source_url": C17 + "18QA/", "note": "NERC C17 18QA gives 126.2 m. Nauticapedia gives 404.2 ft. The directory length stays blank."},
                {"label": "Gross tonnage", "value": "5536 gross", "source_url": NAUTICA_QUA},
            ],
            "relations": [
                {"rel": "related", "id": "MV-1587", "text": "Sister weather ship Vancouver MV-1587. Different hull.", "note": "Sister ships. Do not merge."},
            ],
            "status_note": {
                "text": "This is the Canadian Coast Guard weather ship Quadra, CCHDO and C17 code 18QA. IMO is unconfirmed. Build year is UNCONFIRMED. Call signs VE0MP, CGDN, and 4YP are recorded from their sources and are not collapsed into one directory value.",
                "sources": [
                    {"title": "NERC C17 18QA", "url": C17 + "18QA/"},
                    {"title": "Nauticapedia Quadra", "url": NAUTICA_QUA},
                ],
            },
            "sources": [
                {"title": "NERC C17 18QA", "url": C17 + "18QA/"},
                {"title": "Nauticapedia Quadra", "url": NAUTICA_QUA},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1589",
            name="St Catharines",
            status_source="NERC C17 18SC, broken up 1968",
            operator="Canadian Coast Guard",
            len=91.9,
            built="1943",
            url=C17 + "18SC/",
            ices="18SC",
            cs="CGGQ",
            name_variants=["ST CATHARINES", "St. Catharines", "HMCS St. Catharines", "CCGS St. Catharines", "CGS St. Catharines"],
            src="NERC C17 18SC; Canada.ca HMCS St. Catharines history; Nauticapedia; CCHDO Line P cruises",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "NERC C17 18SC says the weather ship was broken up in Japan in 1968. Canada.ca says it was replaced in March 1967 and broken up in Japan in 1968.",
            "status_date": "2027-01-02",
            "status_source": "NERC C17 18SC, broken up 1968",
            "status_url": C17 + "18SC/",
        },
        "extra": {
            "identifiers": [
                {"label": "ICES platform code", "value": "18SC", "source_url": C17 + "18SC/"},
                {"label": "Call sign", "value": "CGGQ", "source_url": C17 + "18SC/"},
                {"label": "Canadian official number", "value": "192760", "source_url": NAUTICA_STC},
                {"label": "Naval pennant", "value": "K325", "source_url": NAVY_STC},
            ],
            "specs": [
                {"label": "Builder", "value": "Yarrows, Esquimalt", "source_url": NAVY_STC},
                {"label": "Length", "value": "91.9 m", "source_url": C17 + "18SC/"},
                {"label": "Built", "value": "1943", "source_url": C17 + "18SC/"},
                {"label": "Weather service", "value": "1950 to 1967", "source_url": C17 + "18SC/"},
            ],
            "former_names": ["HMCS St. Catharines"],
            "status_note": {
                "text": "This is the River-class frigate HMCS St. Catharines, later the Station P weather ship. CCHDO and C17 code 18SC. IMO is unconfirmed. Call sign CGGQ is from C17 and the weather ship history.",
                "sources": [
                    {"title": "NERC C17 18SC", "url": C17 + "18SC/"},
                    {"title": "Canada.ca HMCS St. Catharines", "url": NAVY_STC},
                    {"title": "Nauticapedia St. Catharines", "url": NAUTICA_STC},
                    {"title": "Weather ship history", "url": WX_HIST},
                ],
            },
            "sources": [
                {"title": "NERC C17 18SC", "url": C17 + "18SC/"},
                {"title": "Canada.ca HMCS St. Catharines", "url": NAVY_STC},
                {"title": "Nauticapedia St. Catharines", "url": NAUTICA_STC},
                {"title": "Weather ship history", "url": WX_HIST},
            ],
        },
    },
]


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump_pretty(doc) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def dump_compact(doc) -> str:
    return json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"


def dash_free(text: str, where: str) -> None:
    for ch in DASHES:
        if ch in text:
            raise SystemExit("refusing to write a dash character in " + where)


def extra_js(doc: dict) -> str:
    return (
        "/* Generated from data/vessel_extra.json (curated). */\n"
        "window.RV_EXTRA="
        + json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
        + "\n"
    )


def status_js(doc: dict) -> str:
    header = (
        "/* Generated from data/vessel_status.json so pages work when opened from disk (file://).\n"
        "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n"
    )
    return header + "window.RV_VSTATUS=" + json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"


def vessels_js(payload: str) -> str:
    header = (
        "/* Generated from data/vessels.json so pages work when opened from disk (file://).\n"
        "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org.\n"
        "   vessels.json is a bare array (no top-level license key) so existing page scripts keep working. */\n"
    )
    return header + "window.RV_VESSELS=" + payload


def weatherbird_extra(current: dict) -> dict:
    extra = json.loads(json.dumps(current or {}))
    extra["status_note"] = {
        "text": "Probable identification: MV-1132 is the first BBSR Weatherbird, former Whitefoot, 65 ft, Halter Lockport hull 281, built 1970, official number 527918. No inspected document ties call sign WCX7264 directly to 527918. IMO is unconfirmed and is not stored. WOCE platform table 320G is used for both Weatherbird generations and is not unique proof.",
        "sources": WEATHERBIRD_SOURCES,
    }
    sources = list(extra.get("sources") or [])
    for row in WEATHERBIRD_SOURCES:
        if row not in sources:
            sources.append(dict(row))
    extra["sources"] = sources
    identifiers = list(extra.get("identifiers") or [])
    if not any(row.get("label") == "Official number" and row.get("value") == "527918" for row in identifiers):
        identifiers.append({
            "label": "Official number",
            "value": "527918",
            "source_url": "https://www.govinfo.gov/content/pkg/STATUTE-104/pdf/STATUTE-104-Pg2979.pdf#page=4",
            "note": "Probable. The statute lists Weatherbird as 527918. Direct connection from WCX7264 to 527918 is unconfirmed.",
        })
    extra["identifiers"] = identifiers
    specs = list(extra.get("specs") or [])
    if not any(row.get("label") == "Hull identification" for row in specs):
        specs.append({
            "label": "Hull identification",
            "value": "Probable first BBSR Weatherbird, former Whitefoot, Halter Lockport hull 281",
            "source_url": "https://www.shipbuildinghistory.com/shipyards/small/halter-lockport.htm",
            "note": "Probable. IMO unconfirmed.",
        })
    extra["specs"] = specs
    return extra


def apply(vessels, extra, status) -> None:
    ids = [row.get("id") for row in vessels]
    if "MV-1586" not in ids:
        raise SystemExit("MV-1586 is missing; recheck the next free id")
    if "MV-1575" not in ids:
        raise SystemExit("MV-1575 is missing")
    wanted = [ship["vessel"]["id"] for ship in SHIPS]
    if wanted != [f"MV-{n}" for n in range(FIRST_ID, LAST_ID + 1)]:
        raise SystemExit("ship id block is not MV-1587 through MV-1589")
    for ship in SHIPS:
        vid = ship["vessel"]["id"]
        if vid in ids:
            current = next(row for row in vessels if row.get("id") == vid)
            for key, value in ship["vessel"].items():
                current[key] = value
            for blank in ("imo", "built", "len", "gt", "cs"):
                if blank not in ship["vessel"] and blank in current and vid != "MV-1589":
                    current.pop(blank, None)
        else:
            taken = [
                item for item in ids
                if isinstance(item, str) and item.startswith("MV-") and item[3:].isdigit() and int(item.split("-")[1]) >= FIRST_ID
            ]
            unexpected = [item for item in taken if item not in wanted]
            if unexpected:
                raise SystemExit("an unexpected id at or after MV-1587 is already present")
            vessels.append(dict(ship["vessel"]))
            ids.append(vid)
        extra.setdefault("vessels", {})[vid] = json.loads(json.dumps(ship["extra"]))
        status.setdefault("vessels", {})[vid] = dict(ship["status"])
    vessels.sort(key=lambda row: row.get("id") or "")
    extra_vessels = extra.setdefault("vessels", {})
    extra_vessels["MV-1132"] = weatherbird_extra(extra_vessels.get("MV-1132") or {})
    names = [row.get("name") for row in vessels]
    for ship in SHIPS:
        if names.count(ship["vessel"]["name"]) != 1:
            raise SystemExit(ship["vessel"]["name"] + " name is not unique")
    for held in HOLD_NAMES:
        if any(held.lower() in str(name).lower() for name in names):
            raise SystemExit("held ship was added: " + held)
    arni = next(row for row in vessels if row.get("id") == "MV-0101")
    if arni.get("built") != "2003":
        raise SystemExit("MV-0101 build year changed")
    weatherbird = next(row for row in vessels if row.get("id") == "MV-1132")
    if weatherbird.get("imo"):
        raise SystemExit("MV-1132 IMO must stay blank")
    for vid in ("MV-1587", "MV-1588", "MV-1589"):
        row = next(item for item in vessels if item.get("id") == vid)
        if row.get("imo"):
            raise SystemExit(vid + " IMO must stay blank")
    vancouver = next(row for row in vessels if row.get("id") == "MV-1587")
    quadra = next(row for row in vessels if row.get("id") == "MV-1588")
    if vancouver.get("built") or quadra.get("built"):
        raise SystemExit("conflicted Line P build years must stay blank")
    if vancouver.get("ices") != "18VV" or vancouver.get("ices") == "18VC":
        raise SystemExit("Vancouver current ICES code must stay 18VV")


def planned() -> dict:
    vessels = load(ROOT / "data" / "vessels.json")
    extra = load(ROOT / "data" / "vessel_extra.json")
    status = load(ROOT / "data" / "vessel_status.json")
    apply(vessels, extra, status)
    vessels_text = dump_compact(vessels)
    extra_text = dump_pretty(extra)
    status_text = dump_pretty(status)
    files = {
        ROOT / "data" / "vessels.json": vessels_text,
        ROOT / "data" / "vessels.js": vessels_js(vessels_text),
        ROOT / "data" / "vessel_extra.json": extra_text,
        ROOT / "data" / "vessel_extra.js": extra_js(extra),
        ROOT / "data" / "vessel_status.json": status_text,
        ROOT / "data" / "vessel_status.js": status_js(status),
    }
    dash_free(json.dumps(SHIPS, ensure_ascii=False), "Line P ship records")
    dash_free(json.dumps(WEATHERBIRD_SOURCES, ensure_ascii=False), "Weatherbird sources")
    return files


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Add three Canadian Line P ships")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    files = planned()
    stale = [str(path.relative_to(ROOT)) for path, text in files.items() if path.read_text(encoding="utf-8") != text]
    if args.check:
        if stale:
            print("CHECK FAILED: " + ", ".join(stale))
            return 1
        print("CHECK OK")
        return 0
    for path, text in files.items():
        path.write_text(text, encoding="utf-8")
    print("wrote", FIRST_ID, "through", LAST_ID)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
