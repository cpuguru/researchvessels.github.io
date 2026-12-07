#!/usr/bin/env python3
"""Apply Stage 3 (retired, lost, dormant, optional retired, Rutgers) to the platform registry.

Adds the 9 retired_adds, 4 optional_retired_adds, and the owner-approved Rutgers
records (REMUS, WasteShark, Yuco). Jaiabot is omitted: the page does not state a
class and the schema has no unknown/other class. Does not add new public pages
or nav entries.

Writes JSON plus the compact .js twins used for file:// pages (same pattern as
tools/apply_platform_stage_2.py). Run with --validate to check manufacturer_id
references, platform_aliases integrity, Stage 3 ids, statuses/classes, lineage
targets, and that every stored spec/affiliation/depth value on Stage 3 records
has a source_id.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAT_PATH = ROOT / "data" / "platforms.json"
INST_PATH = ROOT / "data" / "institutions.json"
MFR_PATH = ROOT / "data" / "manufacturers.json"
VES_PATH = ROOT / "data" / "vessels.json"
EXTRA_PATH = ROOT / "data" / "vessel_extra.json"
SITEMAP_PATH = ROOT / "sitemap.xml"
TODAY = "2026-12-07"
ACCESSED = "2026-12-06"

STAGE3_IDS = [
    "whoi-nereus",
    "whoi-abe",
    "geomar-jago",
    "marum-quest4000",
    "jamstec-shinkai2000",
    "hurl-pisces-iv",
    "hurl-pisces-v",
    "hurl-rcv150",
    "mbari-tiburon",
    "jamstec-kaiko-original",
    "usn-nr1",
    "usn-sea-cliff",
    "usn-turtle",
    "rutgers-remus",
    "rutgers-wasteshark",
    "rutgers-yuco",
]

LOST_IDS = {"whoi-nereus", "whoi-abe", "jamstec-kaiko-original"}
DORMANT_IDS = {"hurl-pisces-iv"}

AUTONOMY = {
    "HOV": (
        "crewed",
        "Human-occupied vehicle: a person is on board during the dive.",
    ),
    "ROV": (
        "remotely operated",
        "Remotely operated vehicle, piloted from a support ship or from shore.",
    ),
    "HROV": (
        "remotely operated",
        "Hybrid ROV/AUV: typically ship-piloted, with a documented autonomous mode. Recorded as remotely operated, the usual working mode.",
    ),
    "AUV": (
        "supervised autonomous",
        "Autonomous underwater vehicle: typically pre-programmed and supervised during the mission.",
    ),
    "USV": (
        "supervised autonomous",
        "Uncrewed surface vehicle: typically supervised from shore or a support ship.",
    ),
}

ALIASES_ADD = {
    "MV-1069": "mbari-tiburon",
    "MV-0973": "jamstec-shinkai2000",
    "MV-0878": "hurl-rcv150",
}

ALIAS_NOTES = {
    "MV-1069": (
        "Maps to the Stage 3 mbari-tiburon record. Old links to "
        "vessel.html?id=MV-1069 open the platform page."
    ),
    "MV-0973": (
        "Maps to the Stage 3 jamstec-shinkai2000 record. Old links to "
        "vessel.html?id=MV-0973 open the platform page."
    ),
    "MV-0878": (
        "Maps to the Stage 3 hurl-rcv150 record. Old links to "
        "vessel.html?id=MV-0878 open the platform page."
    ),
}


def load_json(path: Path):
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def dump_json(path: Path, obj, pretty: bool) -> None:
    if pretty:
        text = json.dumps(obj, ensure_ascii=False, indent=1) + "\n"
    else:
        text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
    path.write_text(text, encoding="utf-8")


def write_js(path: Path, header: str, assign: str, obj, semicolon: bool = True) -> None:
    body = (
        json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
        .replace("</", "<\\/")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )
    path.write_text(header + assign + body + (";\n" if semicolon else "\n"), encoding="utf-8")


def add_source(plat: dict, src: dict) -> None:
    sid = src["source_id"]
    if sid not in plat["sources"]:
        plat["sources"][sid] = src
        return
    existing = plat["sources"][sid]
    for k, v in src.items():
        if existing.get(k) in (None, "") and v not in (None, ""):
            existing[k] = v


def src_rec(sid: str, title: str, url: str, publisher: str, stype: str = "operator_page", published=None) -> dict:
    rec = {
        "source_id": sid,
        "title": title,
        "url": url,
        "publisher": publisher,
        "source_type": stype,
        "published": published,
        "accessed": ACCESSED,
    }
    return rec


def sources_add() -> list:
    # Same titles/URLs/types as pass 2 section 8. Publishers match Stage 1 entries.
    return [
        src_rec("whoi-nereus-lost", "Nereus lost at sea (WHOI news release)", "https://www.whoi.edu/press-room/news-release/nereus-lost/", "Woods Hole Oceanographic Institution"),
        src_rec("whoi-abe-lost", "Pioneering deep-sea robot lost at sea (WHOI news release)", "https://www.whoi.edu/press-room/news-release/pioneering-deep-sea-robot-lost-at-sea/", "Woods Hole Oceanographic Institution"),
        src_rec("whoi-abe-rip", "R.I.P. A.B.E. (Oceanus feature)", "https://www.whoi.edu/oceanus/feature/rip-abe/", "Woods Hole Oceanographic Institution"),
        src_rec("whoi-seacliff-1998", "U.S. Navy Gives Woods Hole Oceanographic Institution Deep Diving Submarine", "https://www.whoi.edu/press-room/news-release/u-s-navy-gives-woods-hole-oceanographic-institution-deep-diving-submarine/", "Woods Hole Oceanographic Institution", published="1998-07-31"),
        src_rec("geomar-jago-spec", "HOV JAGO specifications and logistics", "https://www.geomar.de/en/st/jago/specifications-logistics", "GEOMAR"),
        src_rec("marum-quest4000", "ROV MARUM-QUEST 4000 (2003 - 2024)", "https://www.marum.de/en/ROV-MARUM-QUEST-4000.html", "MARUM, University of Bremen"),
        src_rec("marum-schedule", "MARUM expedition schedule (QUEST 4000 retired 2024 note)", "https://www.marum.de/en/Schedule.html", "MARUM, University of Bremen"),
        src_rec("jamstec-mare3-vehicles", "JAMSTEC MARE3 deep sea vehicles overview", "https://www.jamstec.go.jp/mare3/e/ships/deep_sea/index.html", "JAMSTEC"),
        src_rec("hurl-subops", "HURL submersible operations (Pisces IV and V)", "https://www.soest.hawaii.edu/HURL/subops.php", "Hawaii Undersea Research Laboratory, UH Manoa"),
        src_rec("hurl-rov", "HURL RCV-150 ROV", "https://www.soest.hawaii.edu/HURL/rov.php", "Hawaii Undersea Research Laboratory, UH Manoa"),
        src_rec("uh-pisces-v-bishop", "Pisces V at Bishop Museum (SOEST news)", "https://www.soest.hawaii.edu/soestwp/announce/news/pisces-v-at-bishop-museum/", "SOEST, UH Manoa", published="2026-10-20"),
        src_rec("mbari-tiburon-legacy", "ROV Tiburon (1996-2008), MBARI legacy page", "https://www3.mbari.org/expeditions/vessels_vehicles/tiburon_legacy.html", "MBARI"),
        src_rec("jst-fkd-kaiko", "Loss of the deep sea ROV KAIKOU (Failure Knowledge Database)", "https://www.shippai.org/fkd/en/cfen/CA1000625.html", "Japan Science and Technology Agency, Failure Knowledge Database", "official_database"),
        src_rec("dvids-nr1-inactivation", "Submarine's Inactivation Ceremony (NR-1), DVIDS image caption", "https://www.dvidshub.net/image/131885/submarines-inactivation-ceremony", "DVIDS (U.S. Department of Defense)", "official_media", published="2008-11-21"),
        src_rec("rucool-robotics", "Ocean Robotics (RUCOOL)", "https://rucool.marine.rutgers.edu/integrated-ocean-technology/ocean-robotics/", "Rutgers Center for Ocean Observing Leadership"),
    ]


def recompute_counts(institutions: list, platforms: list) -> None:
    counts = {i["institution_id"]: 0 for i in institutions}
    for p in platforms:
        seen = set()
        for a in p.get("affiliations") or []:
            iid = a.get("institution_id")
            if iid in counts and iid not in seen:
                counts[iid] += 1
                seen.add(iid)
    for i in institutions:
        i["platform_count_direct"] = counts.get(i["institution_id"], 0)


def with_as_of(obj):
    if not isinstance(obj, dict):
        return obj
    out = dict(obj)
    out.setdefault("as_of", ACCESSED)
    return out


def mfr_name(mfr: dict, mid: str | None) -> str | None:
    if not mid:
        return None
    for row in mfr["manufacturers"]:
        if row["manufacturer_id"] == mid:
            return row["name"]
    return None


def year_or_text(value):
    if isinstance(value, int):
        return value
    if isinstance(value, str) and value.isdigit() and len(value) == 4:
        return int(value)
    return value


def blank_record(
    platform_id: str,
    name: str,
    platform_class: str,
    status: str,
    *,
    manufacturer_id=None,
    manufacturer=None,
    manufacturer_basis=None,
    manufacturer_note=None,
    model=None,
    quantity=1,
    quantity_note=None,
    collection: str,
    countries: list,
    data_completeness="limited",
    status_date=None,
    status_basis=None,
    display_name=None,
) -> dict:
    auto, auto_basis = AUTONOMY[platform_class]
    rec = {
        "platform_id": platform_id,
        "name": name,
        "display_name": display_name or name,
        "aliases": [],
        "distinct_from": [],
        "platform_class": platform_class,
        "model": model,
        "model_note": None,
        "manufacturer": manufacturer,
        "manufacturer_id": manufacturer_id,
        "serial_number": None,
        "quantity": quantity,
        "quantity_note": quantity_note,
        "external_ids": {},
        "ownership_type": "unknown",
        "ownership_note": None,
        "contacts": [],
        "home_site": None,
        "status": status,
        "status_date": status_date if status_date is not None else ACCESSED,
        "status_basis": status_basis,
        "specs": [],
        "sensors": [],
        "applications": [],
        "deployments": [],
        "data_endpoints": [],
        "photos": [],
        "notes": [],
        "source_ids": [],
        "affiliations": [],
        "commissioned": None,
        "lineage": None,
        "access": None,
        "support_vessels": [],
        "vessel_id": None,
        "data_completeness": data_completeness,
        "collection": collection,
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": [],
        },
        "countries": list(countries),
        "autonomy": auto,
        "autonomy_basis": auto_basis,
        "other_specs": [],
        "depth_rating_m": None,
        "endurance": None,
        "survey_speed_kn": None,
    }
    if manufacturer_basis:
        rec["manufacturer_basis"] = manufacturer_basis
    if manufacturer_note:
        rec["manufacturer_note"] = manufacturer_note
    return rec


def apply_body(rec: dict, body: dict) -> dict:
    rec["affiliations"] = [dict(a) for a in (body.get("affiliations") or [])]
    rec["source_ids"] = list(body.get("source_ids") or [])
    rec["specs"] = [with_as_of(s) for s in (body.get("specs") or [])]
    depth = body.get("depth_rating_m")
    rec["depth_rating_m"] = with_as_of(depth) if isinstance(depth, dict) else None
    if "commissioned" in body:
        rec["commissioned"] = year_or_text(body.get("commissioned"))
    if body.get("manufacturer_note"):
        rec["manufacturer_note"] = body["manufacturer_note"]
    extra_urls = body.get("extra_urls") or []
    if extra_urls:
        rec["extra_urls"] = list(extra_urls)
    prov = body.get("provenance") or {}
    rec["provenance"] = {
        "record_status": prov.get("record_status") or "draft",
        "last_verified": prov.get("last_verified") or ACCESSED,
        "verified_by": prov.get("verified_by") or "Grok Bot (research pass 2)",
        "gaps": list(prov.get("gaps") or []),
    }
    # Stage A dropped provenance.confidence; do not restore it.
    if body.get("lineage"):
        rec["lineage"] = {
            "replaces": list(body["lineage"].get("replaces") or []),
            "replaced_by": list(body["lineage"].get("replaced_by") or []),
            "note": body["lineage"].get("note"),
        }
    rec["status_date"] = body.get("status_date") if body.get("status_date") is not None else rec["status_date"]
    rec["status_basis"] = body.get("status_basis")
    return rec


def build_records(mfr: dict) -> tuple[list[dict], list[dict]]:
    skipped = []
    out = []

    def add(rec: dict) -> None:
        out.append(rec)

    schilling = mfr_name(mfr, "schilling-robotics")

    p = blank_record(
        "whoi-nereus", "Nereus", "HROV", "Lost",
        collection="WHOI", countries=["US"], data_completeness="limited",
    )
    apply_body(p, {
        "status_date": "2014-05-10",
        "status_basis": "Lost at sea 10 May 2014 at 9,990 m in the Kermadec Trench on dive 76; debris pointed to implosion (WHOI news release).",
        "affiliations": [{"institution_id": "whoi", "role": "operator", "source_id": "whoi-nereus-lost", "note": None}],
        "specs": [{
            "label": "Depth reached when lost",
            "value": 9990,
            "unit": "m",
            "basis": "operator_published",
            "source_id": "whoi-nereus-lost",
            "comment": "Observed, not a rating. Do not enter as depth_rating_m.",
            "canon": None,
        }],
        "source_ids": ["whoi-nereus-lost"],
        "extra_urls": ["https://archives.whoi.edu/nereus/main/nereus.html"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["No depth rating entered", "Build year not captured"],
        },
    })
    add(p)

    p = blank_record(
        "whoi-abe", "ABE (Autonomous Benthic Explorer)", "AUV", "Lost",
        collection="WHOI", countries=["US"], data_completeness="limited",
    )
    apply_body(p, {
        "status_date": "2010-03-05",
        "status_basis": "Lost on 5 March 2010 off Chile at the start of its 222nd research dive; implosion suspected (WHOI news release and Oceanus feature).",
        "affiliations": [{"institution_id": "whoi", "role": "operator", "source_id": "whoi-abe-lost", "note": None}],
        "source_ids": ["whoi-abe-lost", "whoi-abe-rip"],
        "extra_urls": ["https://archives.whoi.edu/ABE/main/ABE.html"],
        "lineage": {
            "replaces": [],
            "replaced_by": ["whoi-sentry"],
            "note": "Existing whoi-sentry record already lists ABE under lineage.replaces.",
        },
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": [
                "No depth rating, dimensions or build year captured. WHOI release text names implosion at 3,000 m only as a pressure example, not a rating."
            ],
        },
    })
    add(p)

    p = blank_record(
        "geomar-jago", "JAGO", "HOV", "Retired",
        collection="International", countries=["DE"], data_completeness="partial",
    )
    apply_body(p, {
        "status_date": "2021",
        "status_basis": "GEOMAR: 'Germany's only manned research submersible was in service at GEOMAR from 2006 to 2021.' Only the year is stated.",
        "affiliations": [{"institution_id": "geomar-st", "role": "operator", "source_id": "geomar-jago-spec", "note": None}],
        "commissioned": "2006",
        "depth_rating_m": {
            "value": 400,
            "unit": "m",
            "basis": "operator_published",
            "source_id": "geomar-jago-spec",
            "comment": "Operating depth",
            "kind": "rated",
        },
        "specs": [
            {"label": "Length", "value": 3.0, "unit": "m", "basis": "operator_published", "source_id": "geomar-jago-spec", "comment": None, "canon": "length"},
            {"label": "Width", "value": 2.0, "unit": "m", "basis": "operator_published", "source_id": "geomar-jago-spec", "comment": None, "canon": "beam"},
            {"label": "Height", "value": 2.5, "unit": "m", "basis": "operator_published", "source_id": "geomar-jago-spec", "comment": None, "canon": "height"},
            {"label": "Mass in air", "value": 3000, "unit": "kg", "basis": "operator_published", "source_id": "geomar-jago-spec", "comment": None, "canon": "mass_in_air"},
            {"label": "Crew", "value": 2, "unit": "people", "basis": "operator_published", "source_id": "geomar-jago-spec", "comment": "1 pilot and 1 observer.", "canon": "crew"},
            {"label": "Life support", "value": 96, "unit": "man-hours", "basis": "operator_published", "source_id": "geomar-jago-spec", "comment": None, "canon": None},
        ],
        "source_ids": ["geomar-jago-spec"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["Builder not stated"],
        },
    })
    add(p)

    p = blank_record(
        "marum-quest4000", "MARUM-QUEST 4000", "ROV", "Retired",
        manufacturer_id="schilling-robotics", manufacturer=schilling,
        manufacturer_basis="operator_page",
        collection="International", countries=["DE"], data_completeness="partial",
    )
    apply_body(p, {
        "status_date": "2024",
        "status_basis": "MARUM: 'MARUM-QUEST 4000 (2003 - 2024)'; schedule page: 'QUEST 4000 has retired in 2024. It was transferred to Deutsches Meeresmuseum, Stralsund, for public display (2026/27).'",
        "manufacturer_note": "MARUM: 'originally developed as a commercial robotic vehicle by Schilling Robotics, Davis, USA'; adapted at MARUM for science.",
        "affiliations": [{"institution_id": "marum", "role": "operator", "source_id": "marum-quest4000", "note": None}],
        "commissioned": "2003",
        "lineage": {
            "replaces": [],
            "replaced_by": ["marum-quest5000"],
            "note": "Existing marum-quest5000 record already lists QUEST 4000 under lineage.replaces.",
        },
        "depth_rating_m": {
            "value": 4000,
            "unit": "m",
            "basis": "operator_published",
            "source_id": "marum-quest4000",
            "comment": "'water depths down to 4000 meter'",
            "kind": "rated",
        },
        "specs": [
            {"label": "Scientific dives", "value": 490, "unit": "dives", "basis": "operator_published", "source_id": "marum-quest4000", "comment": "Between 2003 and 2024, over 40 expeditions.", "canon": None},
            {"label": "Transport", "value": "4 x 20 ft ISO container", "unit": None, "basis": "operator_published", "source_id": "marum-quest4000", "comment": None, "canon": None},
            {"label": "Gross weight", "value": 45, "unit": "t", "basis": "operator_published", "source_id": "marum-quest4000", "comment": "Listed under General Data on the page (system gross weight, as stated).", "canon": None},
        ],
        "source_ids": ["marum-quest4000", "marum-schedule"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["First deployment: expedition M58-3, June 2003 (page text)"],
        },
    })
    add(p)

    p = blank_record(
        "jamstec-shinkai2000", "SHINKAI 2000", "HOV", "Retired",
        collection="International", countries=["JP"], data_completeness="partial",
    )
    apply_body(p, {
        "status_date": "2004-03",
        "status_basis": "JAMSTEC MARE3 page: 'Built 1981 (retired March 2004)'.",
        "affiliations": [{"institution_id": "jamstec", "role": "operator", "source_id": "jamstec-mare3-vehicles", "note": None}],
        "commissioned": "1981",
        "lineage": {
            "replaces": [],
            "replaced_by": [],
            "note": "Existing jamstec-shinkai6500 record already lists SHINKAI 2000 (retired) under lineage.replaces.",
        },
        "depth_rating_m": {
            "value": 2000,
            "unit": "m",
            "basis": "operator_published",
            "source_id": "jamstec-mare3-vehicles",
            "comment": "'Maximum operating depth 2,000 m'",
            "kind": "rated",
        },
        "specs": [
            {"label": "Length", "value": 9.3, "unit": "m", "basis": "operator_published", "source_id": "jamstec-mare3-vehicles", "comment": None, "canon": "length"},
            {"label": "Beam", "value": 3.0, "unit": "m", "basis": "operator_published", "source_id": "jamstec-mare3-vehicles", "comment": None, "canon": "beam"},
            {"label": "Height", "value": 2.9, "unit": "m", "basis": "operator_published", "source_id": "jamstec-mare3-vehicles", "comment": None, "canon": "height"},
            {"label": "Mass in air", "value": 24, "unit": "t", "basis": "operator_published", "source_id": "jamstec-mare3-vehicles", "comment": "'Approx. 24 tons'", "canon": "mass_in_air"},
            {"label": "Speed", "value": 3.0, "unit": "kn", "basis": "operator_published", "source_id": "jamstec-mare3-vehicles", "comment": "maximum", "canon": "speed"},
            {"label": "Crew", "value": 3, "unit": "people", "basis": "operator_published", "source_id": "jamstec-mare3-vehicles", "comment": None, "canon": "crew"},
            {"label": "Normal dive duration", "value": 7, "unit": "h", "basis": "operator_published", "source_id": "jamstec-mare3-vehicles", "comment": None, "canon": "endurance"},
        ],
        "source_ids": ["jamstec-mare3-vehicles"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["Builder not stated"],
        },
    })
    add(p)

    p = blank_record(
        "hurl-pisces-iv", "Pisces IV", "HOV", "Dormant",
        collection="International", countries=["US"], data_completeness="limited",
    )
    apply_body(p, {
        "status_date": "2026-10-20",
        "status_basis": "UH news (20 Oct 2026): Pisces V donated to Bishop Museum; Pisces IV remains in storage. HURL: submersible operations suspended until further notice after the support ship was decommissioned in 2018. No source calls Pisces IV retired, so Dormant, not Retired.",
        "affiliations": [
            {"institution_id": "hurl", "role": "operator", "source_id": "hurl-subops", "note": None},
            {"institution_id": "uh-manoa", "role": "owner", "source_id": "hurl-subops", "note": None},
        ],
        "depth_rating_m": {
            "value": 2000,
            "unit": "m",
            "basis": "operator_published",
            "source_id": "hurl-subops",
            "comment": "'maximum operating depth of 2000 m (6,280 ft)', stated for Pisces IV and V",
            "kind": "rated",
        },
        "specs": [
            {"label": "Crew", "value": 3, "unit": "people", "basis": "operator_published", "source_id": "hurl-subops", "comment": "'three-person, battery-powered, one-atmosphere submersibles'", "canon": "crew"},
        ],
        "source_ids": ["hurl-subops", "uh-pisces-v-bishop"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": [
                "Owner affiliation to UH is implied by HURL being a UH unit; confirm before entering",
                "Build year not captured",
            ],
        },
    })
    add(p)

    p = blank_record(
        "hurl-pisces-v", "Pisces V", "HOV", "Retired",
        collection="International", countries=["US"], data_completeness="limited",
    )
    apply_body(p, {
        "status_date": "2026-10-20",
        "status_basis": "UH Manoa SOEST news dated 20 Oct 2026: donated to the Bishop Museum after years in storage with no federal funding prospect.",
        "affiliations": [{"institution_id": "hurl", "role": "operator", "source_id": "hurl-subops", "note": None}],
        "commissioned": None,
        "depth_rating_m": {
            "value": 2000,
            "unit": "m",
            "basis": "operator_published",
            "source_id": "hurl-subops",
            "comment": "'maximum operating depth of 2000 m (6,280 ft)'. The SOEST news item says 'up to 6,500 feet' (about 1,980 m).",
            "kind": "rated",
        },
        "specs": [
            {"label": "Crew", "value": 3, "unit": "people", "basis": "operator_published", "source_id": "hurl-subops", "comment": None, "canon": "crew"},
        ],
        "source_ids": ["hurl-subops", "uh-pisces-v-bishop"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["UH acquired Pisces V in 1985 (SOEST news item); build year not stated"],
        },
    })
    add(p)

    p = blank_record(
        "hurl-rcv150", "RCV-150", "ROV", "Retired",
        collection="International", countries=["US"], data_completeness="limited",
    )
    apply_body(p, {
        "status_date": "2011",
        "status_basis": "HURL: 'operated by HURL between 1998 and 2011'. Only years are stated.",
        "affiliations": [{"institution_id": "hurl", "role": "operator", "source_id": "hurl-rov", "note": None}],
        "commissioned": "1998",
        "depth_rating_m": {
            "value": 914,
            "unit": "m",
            "basis": "operator_published",
            "source_id": "hurl-rov",
            "comment": "3,000 ft as stated on the HURL page",
            "kind": "rated",
        },
        "source_ids": ["hurl-rov"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["Manufacturer not named on the page read"],
        },
    })
    add(p)

    p = blank_record(
        "mbari-tiburon", "ROV Tiburon", "ROV", "Retired",
        collection="International", countries=["US"], data_completeness="limited",
    )
    apply_body(p, {
        "status_date": "2008",
        "status_basis": "MBARI legacy page title '(1996-2008)': developed at MBARI, completed 1996; 'In 2008, ROV Tiburon was replaced by a newer, more powerful ROV, the Doc Ricketts'.",
        "affiliations": [
            {"institution_id": "mbari", "role": "developer", "source_id": "mbari-tiburon-legacy", "note": None},
            {"institution_id": "mbari", "role": "operator", "source_id": "mbari-tiburon-legacy", "note": None},
        ],
        "commissioned": "1996",
        "lineage": {
            "replaces": [],
            "replaced_by": ["mbari-doc-ricketts"],
            "note": None,
        },
        "source_ids": ["mbari-tiburon-legacy"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": [
                "Depth rating not stated on the legacy page (a search excerpt said 4,000 m; not entered)",
                "Vessel directory MV-1069; page says it worked from R/V Western Flyer",
            ],
        },
    })
    add(p)

    p = blank_record(
        "jamstec-kaiko-original", "KAIKO (original vehicle, 10,000 m class)", "ROV", "Lost",
        collection="International", countries=["JP"], data_completeness="limited",
    )
    apply_body(p, {
        "status_date": "2003-05-29",
        "status_basis": "Failure Knowledge Database (Japan Science and Technology Agency): on 29 May 2003, after an Nankai Trough survey, the KAIKOU, 'a 10,000m class deep sea ROV owned by JAMSTEC', drifted away when the secondary cable severed and was never found.",
        "affiliations": [{"institution_id": "jamstec", "role": "owner", "source_id": "jst-fkd-kaiko", "note": None}],
        "source_ids": ["jst-fkd-kaiko"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": [
                "Source is a government failure database, not a JAMSTEC page; no JAMSTEC page for the loss was read",
                "Existing jamstec-kaiko is the 2013 Mk-IV vehicle; consider only adding lineage text to it instead of a new record",
            ],
        },
    })
    add(p)

    p = blank_record(
        "usn-nr1", "NR-1", "HOV", "Retired",
        collection="Navy", countries=["US"], data_completeness="limited",
    )
    apply_body(p, {
        "status_date": "2008-11-21",
        "status_basis": "DVIDS caption for a U.S. Navy photo dated 2008-11-21: inactivation ceremony at Submarine Base New London; 'NR-1 is being retired after almost 40 years of service'.",
        "affiliations": [{"institution_id": "usn", "role": "owner", "source_id": "dvids-nr1-inactivation", "note": None}],
        "source_ids": ["dvids-nr1-inactivation"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": [
                "Only a photo caption was read directly; Navy history and NAVSEA pages return HTTP 403 to curl",
                "Class is a nuclear-powered research submarine, not an HOV in the registry sense; class choice needs Doug",
            ],
        },
    })
    add(p)

    p = blank_record(
        "usn-sea-cliff", "Sea Cliff", "HOV", "Retired",
        collection="Navy", countries=["US"], data_completeness="limited",
    )
    apply_body(p, {
        "status_date": "1998",
        "status_basis": "WHOI release dated 31 July 1998: the Navy transferred custody of Sea Cliff to WHOI; 'Sea Cliff ... and Turtle ... have both been decommissioned and retired from service.' No exact retirement date stated.",
        "affiliations": [
            {"institution_id": "usn", "role": "owner", "source_id": "whoi-seacliff-1998", "note": None},
            {"institution_id": "whoi-ndsf", "role": "operator", "source_id": "whoi-seacliff-1998", "note": "Custody transferred to WHOI in 1998."},
        ],
        "commissioned": "1968",
        "source_ids": ["whoi-seacliff-1998"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["Release says built in 1968 and capable of 20,000 ft; later use at WHOI not researched"],
        },
    })
    add(p)

    p = blank_record(
        "usn-turtle", "Turtle", "HOV", "Retired",
        collection="Navy", countries=["US"], data_completeness="limited",
    )
    apply_body(p, {
        "status_date": "1998",
        "status_basis": "Same WHOI release (31 July 1998): decommissioned and retired from service; built 1968; 10,000-foot capability.",
        "affiliations": [{"institution_id": "usn", "role": "owner", "source_id": "whoi-seacliff-1998", "note": None}],
        "commissioned": "1968",
        "source_ids": ["whoi-seacliff-1998"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["No exact date; 'by July 1998'"],
        },
    })
    add(p)

    p = blank_record(
        "rutgers-remus", "REMUS AUV", "AUV", "Unknown",
        quantity=None, quantity_note="class record",
        collection="Rutgers", countries=["US"], data_completeness="limited",
        status_basis=(
            "RUCOOL Ocean Robotics page (checked 2026-12-06): 'Remote Environmental "
            "Monitoring Units have been used in the coastal ocean off NJ since 2004', "
            "propeller driven, side scan sonar. Count, model and manufacturer not stated. "
            "No dated use confirmed."
        ),
    )
    apply_body(p, {
        "status_date": ACCESSED,
        "status_basis": p["status_basis"],
        "affiliations": [{"institution_id": "rutgers", "role": "operator", "source_id": "rucool-robotics", "note": None}],
        "source_ids": ["rucool-robotics"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["Count, model and manufacturer not stated on the page"],
        },
    })
    add(p)

    p = blank_record(
        "rutgers-wasteshark", "WasteShark", "USV", "Unknown",
        quantity=None,
        collection="Rutgers", countries=["US"], data_completeness="limited",
        status_basis=(
            "RUCOOL Ocean Robotics page (checked 2026-12-06): 'Our Masters of Operational "
            "Oceanography students work with the WasteShark to clean up floatable waste'; "
            "added a temperature and salinity instrument. Maker not stated. No dated use confirmed."
        ),
    )
    apply_body(p, {
        "status_date": ACCESSED,
        "status_basis": p["status_basis"],
        "affiliations": [{"institution_id": "rutgers", "role": "operator", "source_id": "rucool-robotics", "note": None}],
        "source_ids": ["rucool-robotics"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["Maker, model and count not stated on the page"],
        },
    })
    add(p)

    p = blank_record(
        "rutgers-yuco", "Yuco", "AUV", "Unknown",
        quantity=None,
        collection="Rutgers", countries=["US"], data_completeness="limited",
        status_basis=(
            "RUCOOL Ocean Robotics page (checked 2026-12-06): 'small, lightweight propeller "
            "driven vehicle', swims a few hours, side scan sonar, used for seafloor and river "
            "floor mapping. Class stored as AUV from the page wording that it swims with side "
            "scan sonar. Maker not stated. No dated use confirmed."
        ),
    )
    apply_body(p, {
        "status_date": ACCESSED,
        "status_basis": p["status_basis"],
        "affiliations": [{"institution_id": "rutgers", "role": "operator", "source_id": "rucool-robotics", "note": None}],
        "source_ids": ["rucool-robotics"],
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (research pass 2)",
            "gaps": ["Maker, model and count not stated; page does not name the class"],
        },
    })
    add(p)

    skipped.append({"platform_id": "rutgers-jaiabot", "what": "record", "why": "page does not state a class; schema has no unknown/other class; owner override: leave Jaiabot out"})
    skipped.append({"platform_id": None, "what": "unnamed Autonomous Surface Vehicle", "why": "HOLD: no make, model or count; owner override: do not add"})
    skipped.append({"platform_id": "rucool-uas", "what": "status change to Listed/Unknown", "why": "owner override: do not change rucool-uas status"})
    skipped.append({"platform_id": None, "what": "Slocum glider fleet restructure", "why": "owner override: stage B fleet restructure; no change in this batch"})
    skipped.append({"platform_id": None, "what": "provenance.confidence on Stage 3 records", "why": "Stage A dropped provenance.confidence; do not restore it"})
    skipped.append({"platform_id": None, "what": "Argo II (MV-0094) and other vessel-directory submersibles without an operator source", "why": "owner override: leave MV-0094 as is; no operator source found"})
    skipped.append({"platform_id": None, "what": "new public pages or nav entries", "why": "owner override: do not add"})
    skipped.append({"platform_id": "mbari-tiburon", "what": "depth rating 4000 m", "why": "search excerpt only; not entered"})
    skipped.append({"platform_id": "whoi-nereus", "what": "9990 m as depth_rating_m", "why": "observed when lost, not a rating; stored as a spec only"})

    ids = [r["platform_id"] for r in out]
    if ids != STAGE3_IDS:
        raise RuntimeError("Stage 3 record order/ids drifted: " + ",".join(ids))
    return out, skipped


def apply_aliases(plat: dict, extra: dict, vessels: list, inst: dict) -> None:
    aliases = extra.setdefault("platform_aliases", {})
    notes = extra.setdefault("platform_alias_notes", {})
    by_p = {p["platform_id"]: p for p in plat["platforms"]}
    by_v = {v["id"]: v for v in vessels}
    for vid, pid in ALIASES_ADD.items():
        aliases[vid] = pid
        notes[vid] = ALIAS_NOTES[vid]
        rec = by_p[pid]
        ves = by_v[vid]
        rec["vessel_id"] = vid
        legacy = rec.get("legacy_ids") or []
        rvorg = ves.get("rvorg")
        extra_ids = [vid]
        if rvorg:
            extra_ids.append("researchvessels.org shipID " + str(rvorg))
        for x in extra_ids:
            if x not in legacy:
                legacy.append(x)
        rec["legacy_ids"] = legacy
        url = ves.get("url")
        src = ves.get("src")
        if not (isinstance(url, str) and "researchvessels.org" in url.lower()):
            url = None
        if isinstance(src, str) and "researchvessels.org" in src.lower():
            src = "ResearchVessels.org"
        else:
            src = None
        rec["legacy_vessel_record"] = {
            "id": ves.get("id"),
            "name": ves.get("name"),
            "type": ves.get("type"),
            "owner": ves.get("owner"),
            "operator": ves.get("operator"),
            "country": ves.get("country"),
            "rvorg": ves.get("rvorg"),
            "url": url,
            "src": src,
        }
        rec.setdefault("notes", [])
        merge_note = (
            "The vessel directory used to list this as " + vid
            + ". That entry was merged into this record; old links open this page."
        )
        if merge_note not in rec["notes"]:
            rec["notes"].append(merge_note)
    extra["updated"] = TODAY
    aliased = set(ALIASES_ADD)
    for i in inst["institutions"]:
        vids = i.get("vessel_ids") or []
        if any(v in aliased for v in vids):
            i["vessel_ids"] = [v for v in vids if v not in aliased]


def apply(plat: dict, inst: dict, mfr: dict, extra: dict, vessels: list) -> dict:
    for src in sources_add():
        add_source(plat, src)

    have = {p["platform_id"] for p in plat["platforms"]}
    records, skipped = build_records(mfr)
    added = []
    replaced = []
    by_index = {p["platform_id"]: i for i, p in enumerate(plat["platforms"])}
    for rec in records:
        pid = rec["platform_id"]
        if pid in have:
            old = plat["platforms"][by_index[pid]]
            if old.get("vessel_id"):
                rec["vessel_id"] = old.get("vessel_id")
            if old.get("legacy_ids"):
                rec["legacy_ids"] = old.get("legacy_ids")
            if old.get("legacy_vessel_record"):
                rec["legacy_vessel_record"] = old.get("legacy_vessel_record")
            merge_notes = [n for n in (old.get("notes") or []) if "vessel directory used to list this" in n]
            if merge_notes:
                rec.setdefault("notes", [])
                for n in merge_notes:
                    if n not in rec["notes"]:
                        rec["notes"].append(n)
            plat["platforms"][by_index[pid]] = rec
            replaced.append(pid)
            continue
        plat["platforms"].append(rec)
        have.add(pid)
        by_index[pid] = len(plat["platforms"]) - 1
        added.append(pid)

    apply_aliases(plat, extra, vessels, inst)
    recompute_counts(inst["institutions"], plat["platforms"])

    plat["generated"] = TODAY
    note = plat.get("note") or ""
    extra_note = (
        " Schema 0.5-draft (2026-12-07, Stage 3): added retired, lost and dormant "
        "batch 1 vehicles plus Rutgers student platforms. Lost is used for Nereus, "
        "ABE and the original KAIKO. See data/schema/Platform_Stage_3_2026-12-07.md."
    )
    if "Stage 3" not in note:
        plat["note"] = note.rstrip() + extra_note
    inst["generated"] = TODAY

    return {
        "added_platforms": added,
        "replaced_platforms": replaced,
        "n_platforms": len(plat["platforms"]),
        "n_sources": len(plat["sources"]),
        "aliases": dict(ALIASES_ADD),
        "skipped": skipped,
    }


def stage3_value_source_errors(p: dict, sources: dict) -> list[str]:
    errors = []
    pid = p["platform_id"]

    def need(sid, where):
        if not sid:
            errors.append(f"{pid} {where} has no source_id")
        elif sid not in sources:
            errors.append(f"{pid} {where} source_id {sid} is missing")

    for a in p.get("affiliations") or []:
        need(a.get("source_id"), f"affiliation {a.get('institution_id')}/{a.get('role')}")
    for s in p.get("specs") or []:
        if s.get("value") is not None or s.get("comment"):
            need(s.get("source_id"), f"spec {s.get('label')}")
    d = p.get("depth_rating_m")
    if isinstance(d, dict):
        if d.get("value") is not None:
            need(d.get("source_id"), "depth_rating_m")
        om = d.get("observed_max")
        if isinstance(om, dict) and om.get("value") is not None:
            need(om.get("source_id"), "depth_rating_m.observed_max")
    for sv in p.get("support_vessels") or []:
        if isinstance(sv, dict):
            need(sv.get("source_id"), "support_vessel")
    return errors


def lineage_values(ln) -> list:
    if not isinstance(ln, dict):
        return []
    out = []
    for key in ("replaces", "replaced_by"):
        val = ln.get(key)
        if isinstance(val, list):
            out.extend(val)
        elif val:
            out.append(val)
    return out


def lineage_target_exists(token, by_id: dict, by_name: dict) -> bool:
    if token in by_id:
        return True
    if token in by_name:
        return True
    return False


def validate(plat: dict, inst: dict, mfr: dict, extra: dict, vessels: list) -> list[str]:
    errors = []
    mids = {m["manufacturer_id"] for m in mfr["manufacturers"]}
    pids = {p["platform_id"] for p in plat["platforms"]}
    by_id = {p["platform_id"]: p for p in plat["platforms"]}
    by_name = {}
    for p in plat["platforms"]:
        by_name[p.get("name")] = p
        if p.get("display_name"):
            by_name[p.get("display_name")] = p
    labels = plat.get("status_labels") or {}
    classes = set(plat.get("vehicle_classes") or [])
    iids = {i["institution_id"] for i in inst["institutions"]}
    for pid in STAGE3_IDS:
        if pid not in pids:
            errors.append(f"missing Stage 3 platform {pid}")
    if "rutgers-jaiabot" in pids:
        errors.append("rutgers-jaiabot was added; class was not stated")
    for p in plat["platforms"]:
        if p["platform_id"] not in STAGE3_IDS:
            continue
        if p.get("status") not in labels:
            errors.append(f"{p['platform_id']} status {p.get('status')!r} not in status_labels")
        if p.get("status") == "Listed":
            errors.append(f"{p['platform_id']} still uses Listed")
        if p["platform_id"] in LOST_IDS and p.get("status") != "Lost":
            errors.append(f"{p['platform_id']} should be Lost, got {p.get('status')!r}")
        if p["platform_id"] in DORMANT_IDS and p.get("status") != "Dormant":
            errors.append(f"{p['platform_id']} should be Dormant, got {p.get('status')!r}")
        if p.get("provenance") and "confidence" in p["provenance"]:
            errors.append(f"{p['platform_id']} still has provenance.confidence")
        pc = p.get("platform_class")
        if pc and pc not in classes:
            errors.append(f"{p['platform_id']} platform_class {pc!r} not in vehicle_classes")
        mid = p.get("manufacturer_id")
        if mid is not None and mid not in mids:
            errors.append(f"{p['platform_id']} manufacturer_id {mid} is missing")
        for a in p.get("affiliations") or []:
            if a.get("institution_id") not in iids:
                errors.append(f"{p['platform_id']} affiliation {a.get('institution_id')} is missing")
        errors.extend(stage3_value_source_errors(p, plat["sources"]))
        for tok in lineage_values(p.get("lineage")):
            if tok and not lineage_target_exists(tok, by_id, by_name):
                errors.append(f"{p['platform_id']} lineage target {tok!r} does not exist")
    vidset = {v["id"] for v in vessels}
    aliases = extra.get("platform_aliases") or {}
    for k, v in aliases.items():
        if k not in vidset:
            errors.append(f"platform_aliases key {k} is not in vessels.json")
        if v not in pids:
            errors.append(f"platform_aliases value {v} (from {k}) is not in platforms.json")
    for k, v in ALIASES_ADD.items():
        if aliases.get(k) != v:
            errors.append(f"expected platform_aliases[{k}]={v}, got {aliases.get(k)!r}")
    if aliases.get("MV-0094"):
        errors.append("MV-0094 (Argo II) should stay unaliased")
    return errors


def patch_sitemap(platform_ids: list[str]) -> None:
    text = SITEMAP_PATH.read_text(encoding="utf-8")
    block = ""
    for pid in platform_ids:
        loc = f"platform.html?id={pid}"
        if loc not in text:
            block += f"  <url><loc>https://researchvessels.org/{loc}</loc><lastmod>{TODAY}</lastmod></url>\n"
    if block:
        marker = "  <url><loc>https://researchvessels.org/platform.html?id=cssf-ropos</loc><lastmod>2026-12-07</lastmod></url>\n"
        if marker in text:
            text = text.replace(marker, marker + block, 1)
        else:
            text = text.replace("</urlset>", block + "</urlset>", 1)
    SITEMAP_PATH.write_text(text, encoding="utf-8")


def dash_scan(obj, path="$") -> list[str]:
    hits = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            hits.extend(dash_scan(v, path + "." + str(k)))
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            hits.extend(dash_scan(v, path + f"[{i}]"))
    elif isinstance(obj, str) and ("\u2013" in obj or "\u2014" in obj):
        hits.append(path)
    return hits


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--validate", action="store_true")
    args = ap.parse_args(argv)
    plat = load_json(PLAT_PATH)
    inst = load_json(INST_PATH)
    mfr = load_json(MFR_PATH)
    extra = load_json(EXTRA_PATH)
    vessels = load_json(VES_PATH)
    if args.validate:
        errs = validate(plat, inst, mfr, extra, vessels)
        print(json.dumps({"ok": not errs, "errors": errs}, indent=1))
        return 0 if not errs else 1

    stats = apply(plat, inst, mfr, extra, vessels)
    dump_json(PLAT_PATH, plat, True)
    dump_json(INST_PATH, inst, True)
    dump_json(EXTRA_PATH, extra, True)
    write_js(
        ROOT / "data" / "platforms.js",
        "/* Generated from data/platforms.json so pages work when opened from disk (file://).\n"
        "   DRAFT, unverified. License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n",
        "window.RV_PLATFORMS=",
        plat,
    )
    write_js(
        ROOT / "data" / "institutions.js",
        "/* Generated from data/institutions.json so pages work when opened from disk (file://).\n"
        "   DRAFT, unverified. License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n",
        "window.RV_INSTITUTIONS=",
        inst,
    )
    write_js(
        ROOT / "data" / "vessel_extra.js",
        "/* Generated from data/vessel_extra.json (curated). */\n",
        "window.RV_EXTRA=",
        extra,
        semicolon=False,
    )
    patch_sitemap(stats["added_platforms"])
    errs = validate(plat, inst, mfr, extra, vessels)
    by_p = {p["platform_id"]: p for p in plat["platforms"]}
    dash_hits = []
    for pid in STAGE3_IDS:
        dash_hits.extend(dash_scan(by_p.get(pid), pid))
    for src in sources_add():
        dash_hits.extend(dash_scan(src, "source:" + src["source_id"]))
    stats["validate_errors"] = errs
    stats["em_en_dash_hits"] = dash_hits
    print(json.dumps(stats, indent=1))
    if dash_hits:
        print("em/en dash hits: " + ", ".join(dash_hits), file=sys.stderr)
        return 1
    return 0 if not errs else 1


if __name__ == "__main__":
    sys.exit(main())
