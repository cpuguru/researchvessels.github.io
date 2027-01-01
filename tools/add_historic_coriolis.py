#!/usr/bin/env python3
"""Add the historic French Coriolis as MV-1574.

The 2024 German CORIOLIS is MV-1205, ICES 06FT. This script does not change
that record except to add a related-hull note. Xiang Yang Hong 16 is not
added: MV-1154 already uses that name, and the stored operator and ICES
placeholder do not confirm CCHDO code 76AD.

    python3 tools/add_historic_coriolis.py
    python3 tools/add_historic_coriolis.py --check

Standard library only.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VID = "MV-1574"
OTHER = "MV-1205"
DASHES = ("\u2013", "\u2014")

VESSEL = {
    "id": VID,
    "name": "Coriolis (1964)",
    "country": "France",
    "legacy_status": "out of service",
    "status": "Retired",
    "status_date": "2027-01-01",
    "status_source": "NERC C17 35CO",
    "type": "Vessel",
    "operator": "ORSTOM",
    "len": 37.5,
    "built": "1963",
    "url": "https://vocab.nerc.ac.uk/collection/C17/current/35CO/",
    "ices": "35CO",
    "cs": "FNMZ",
    "wod": "4111",
    "name_variants": ["CORIOLIS", "Coriolis"],
    "src": "NERC C17 35CO; NCEI platform list; Ifremer 1987 cruise recueil",
    "autonomy": "crewed",
    "autonomy_basis": "Default for vessel-directory ships (type Vessel).",
    "vehicle_class": "ship",
}

STATUS = {
    "legacy_status": "out of service",
    "status": "Retired",
    "status_basis": "NERC C17 35CO records the French research vessel Coriolis as decommissioned in 1990. Call sign FNMZ. Built in Dieppe in 1963 and commissioned in 1964.",
    "status_date": "2027-01-01",
    "status_source": "NERC C17 35CO",
    "status_url": "https://vocab.nerc.ac.uk/collection/C17/current/35CO/",
}

EXTRA = {
    "identifiers": [
        {
            "label": "ICES platform code",
            "value": "35CO",
            "source_url": "https://vocab.nerc.ac.uk/collection/C17/current/35CO/",
            "note": "NERC C17 35CO is the French research vessel Coriolis.",
        },
        {
            "label": "Call sign",
            "value": "FNMZ",
            "source_url": "https://vocab.nerc.ac.uk/collection/C17/current/35CO/",
        },
        {
            "label": "WOD platform code",
            "value": "4111",
            "source_url": "https://www.ncei.noaa.gov/data/oceans/nodc/codelists/platformlist.txt",
            "note": "NCEI platform list: 35CO 4111 FNMZ CORIOLIS.",
        },
    ],
    "specs": [
        {
            "label": "Built",
            "value": "Dieppe, 1963",
            "source_url": "https://vocab.nerc.ac.uk/collection/C17/current/35CO/",
            "note": "NERC C17 notes: Research vessel built in Dieppe in 1963. Length 37.5 m.",
        },
        {
            "label": "Commissioned",
            "value": "1964",
            "source_url": "https://vocab.nerc.ac.uk/collection/C17/current/35CO/",
        },
        {
            "label": "Delivered",
            "value": "31 January 1964",
            "source_url": "https://penobscotmarinemuseum.historyit.com/items/view/digital-collection/262483/gallery",
            "note": "National Fisherman Collection caption: delivered January 31, 1964, built by Ateliers et Chantiers de la Manche for ORSTOM.",
        },
        {
            "label": "Length",
            "value": "37.5 m",
            "source_url": "https://vocab.nerc.ac.uk/collection/C17/current/35CO/",
        },
        {
            "label": "Decommissioned",
            "value": "1990",
            "source_url": "https://vocab.nerc.ac.uk/collection/C17/current/35CO/",
        },
    ],
    "relations": [
        {
            "rel": "related",
            "id": OTHER,
            "text": "Different hull from CORIOLIS MV-1205 (IMO 1029144, ICES 06FT, built 2024, Germany).",
            "note": "Different hulls with the same published name. Do not merge. CCHDO code 35CO stays on this record.",
        }
    ],
    "status_note": {
        "text": "This is the French ORSTOM research vessel Coriolis, ICES 35CO, call sign FNMZ. It is a different hull from CORIOLIS MV-1205. NERC C17 records decommissioning in 1990. No IMO number is stored: the sources used here do not give one.",
        "sources": [
            {
                "title": "NERC C17 35CO Coriolis",
                "url": "https://vocab.nerc.ac.uk/collection/C17/current/35CO/",
            },
            {
                "title": "NCEI platform list",
                "url": "https://www.ncei.noaa.gov/data/oceans/nodc/codelists/platformlist.txt",
            },
            {
                "title": "Ifremer 1987 French oceanographic cruise recueil",
                "url": "https://archimer.ifremer.fr/doc/00716/82847/87669.pdf",
            },
        ],
    },
    "sources": [
        {
            "title": "NERC C17 35CO Coriolis",
            "url": "https://vocab.nerc.ac.uk/collection/C17/current/35CO/",
        },
        {
            "title": "NCEI platform list",
            "url": "https://www.ncei.noaa.gov/data/oceans/nodc/codelists/platformlist.txt",
        },
        {
            "title": "GTSPP platform codes",
            "url": "https://www.nodc.noaa.gov/gtspp/document/codetbls/shipcode/csgn_A-J.html",
        },
        {
            "title": "Ifremer 1987 French oceanographic cruise recueil",
            "url": "https://archimer.ifremer.fr/doc/00716/82847/87669.pdf",
        },
        {
            "title": "Penobscot Marine Museum, Coriolis delivery caption",
            "url": "https://penobscotmarinemuseum.historyit.com/items/view/digital-collection/262483/gallery",
        },
        {
            "title": "NOAA NCEI TOGA platform note, Coriolis 1964-1990",
            "url": "https://www.ncei.noaa.gov/access/metadata/landing-page/bin/iso?id=gov.noaa.nodc:WCRP-TOGA",
        },
    ],
}

OTHER_RELATION = {
    "rel": "related",
    "id": VID,
    "text": "Different hull from Coriolis (1964) MV-1574 (ICES 35CO, call sign FNMZ, France).",
    "note": "Different hulls with the same published name. Do not merge. CCHDO code 35CO is not this record.",
}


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


def apply(vessels, extra, status) -> None:
    ids = [row.get("id") for row in vessels]
    if VID in ids:
        current = next(row for row in vessels if row.get("id") == VID)
        for key, value in VESSEL.items():
            current[key] = value
    else:
        if "MV-1573" not in ids:
            raise SystemExit("MV-1573 Sogen Maru is missing; recheck the next free id")
        if any(int(str(vid).split("-")[1]) >= 1574 for vid in ids if isinstance(vid, str) and vid.startswith("MV-")):
            raise SystemExit("an id at or after MV-1574 is already present")
        vessels.append(dict(VESSEL))
    vessels.sort(key=lambda row: row.get("id") or "")
    extra_vessels = extra.setdefault("vessels", {})
    extra_vessels[VID] = json.loads(json.dumps(EXTRA))
    other = extra_vessels.setdefault(OTHER, {})
    relations = [row for row in (other.get("relations") or []) if row.get("id") != VID]
    relations.append(dict(OTHER_RELATION))
    other["relations"] = relations
    status.setdefault("vessels", {})[VID] = dict(STATUS)
    names = [row.get("name") for row in vessels]
    if names.count("Coriolis (1964)") != 1:
        raise SystemExit("Coriolis (1964) name is not unique")
    if any(row.get("id") == OTHER and row.get("ices") != "06FT" for row in vessels):
        raise SystemExit("MV-1205 ICES code changed")
    if any(row.get("ices") == "35CO" and row.get("id") != VID for row in vessels):
        raise SystemExit("ICES 35CO is stored on another record")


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
    dash_free(json.dumps(VESSEL, ensure_ascii=False), "Coriolis vessel record")
    dash_free(json.dumps(EXTRA, ensure_ascii=False), "Coriolis extra record")
    dash_free(json.dumps(STATUS, ensure_ascii=False), "Coriolis status record")
    dash_free(json.dumps(OTHER_RELATION, ensure_ascii=False), "CORIOLIS related note")
    return files


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Add historic Coriolis MV-1574")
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
    print("wrote", VID, "Coriolis (1964)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
