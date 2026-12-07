#!/usr/bin/env python3
"""Apply Stage 2 (30 new platform records) to the platform registry.

Adds the batch 1 Stage 2 platforms, their operator-page sources, affiliations,
and the three vessel-directory aliases listed in platform_aliases_add_for_stage2.
Does not add retired/lost/optional/Rutgers/hold records (Stage 3). Does not add
new public pages or nav entries.

Writes JSON plus the compact .js twins used for file:// pages (same pattern as
tools/apply_platform_stage_1.py). Run with --validate to check manufacturer_id
references, platform_aliases integrity, Stage 2 ids, and that every stored
spec/affiliation/depth value on Stage 2 records has a source_id.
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

STAGE2_IDS = [
    "whoi-deepsea-challenger",
    "whoi-deep-see",
    "whoi-stingray-isiis",
    "whoi-seasoar",
    "mbari-ventana",
    "mbari-doc-ricketts",
    "mbari-minirov",
    "mbari-mapping-auv",
    "mbari-i2map",
    "mbari-gulper",
    "mbari-lrauv",
    "mbari-mola-auv",
    "mbari-benthic-rover",
    "oet-hercules",
    "oet-argus",
    "oet-little-hercules",
    "soi-subastian",
    "geomar-anton-luise",
    "marum-mebo70",
    "marum-mebo200",
    "jamstec-hyper-dolphin",
    "jamstec-deep-tow",
    "imr-aglantha",
    "niwa-dtis",
    "ndsc-jiaolong",
    "idsse-shenhaiyongshi",
    "idsse-fendouzhe",
    "niot-rosub6000",
    "niot-matsya6000",
    "cssf-ropos",
]

# Spec status "Listed" is not in the platform vocabulary (Stage A replaced it
# with Unknown). Owner override: use only the existing vocabulary.
LISTED_TO_UNKNOWN = "Unknown"

UNKNOWN_BASIS = (
    "No dated use confirmed. Named as a current vehicle on the operator's own "
    "pages (checked 2026-12-06); no dated use was checked for this record."
)
PROBABLE_BASIS = (
    "Spec status Probable. Operator pages checked 2026-12-06; dated use was not "
    "independently confirmed for this record."
)
UC_BASIS = (
    "Being built or fitted out; not yet delivered or in service. PIB press "
    "release checked 2026-12-06."
)

AUTONOMY = {
    "HOV": (
        "crewed",
        "Human-occupied vehicle: a person is on board during the dive.",
    ),
    "ROV": (
        "remotely operated",
        "Remotely operated vehicle, piloted from a support ship or from shore.",
    ),
    "AUV": (
        "supervised autonomous",
        "Autonomous underwater vehicle: typically pre-programmed and supervised during the mission.",
    ),
    "towed": (
        "remotely operated",
        "Towed vehicle or sled, controlled from the towing ship.",
    ),
    "drill": (
        "unknown",
        "Autonomy not stated on the sourced operator pages.",
    ),
}

PROVENANCE = {
    "record_status": "draft",
    "last_verified": ACCESSED,
    "verified_by": "Compiled from public pages of the operator (see Sources); not checked by the operator.",
    "gaps": [],
}

ALIASES_ADD = {
    "MV-1110": "mbari-ventana",
    "MV-0896": "cssf-ropos",
    "MV-0430": "jamstec-hyper-dolphin",
}

ALIAS_NOTES = {
    "MV-1110": (
        "Maps to the Stage 2 mbari-ventana record. Old links to "
        "vessel.html?id=MV-1110 open the platform page."
    ),
    "MV-0896": (
        "Maps to the Stage 2 cssf-ropos record. Old links to "
        "vessel.html?id=MV-0896 open the platform page."
    ),
    "MV-0430": (
        "Maps to the Stage 2 jamstec-hyper-dolphin record. Old links to "
        "vessel.html?id=MV-0430 open the platform page."
    ),
}

PLACEHOLDER_URL_IDS = {
    "niwa-dtis",
    "ndsc-jiaolong",
    "idsse-shenhaiyongshi",
    "idsse-fendouzhe",
    "niot-rosub6000",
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


def ensure_source_id(p: dict, sid: str) -> None:
    ids = p.setdefault("source_ids", [])
    if sid not in ids:
        ids.append(sid)


def src_rec(sid: str, title: str, url: str, publisher: str, stype: str = "operator_page", published=None) -> dict:
    return {
        "source_id": sid,
        "title": title,
        "url": url,
        "publisher": publisher,
        "source_type": stype,
        "published": published,
        "accessed": ACCESSED,
    }


def sources_add() -> list:
    return [
        src_rec("whoi-deep-see", "Deep-See (WHOI)", "https://www.whoi.edu/what-we-do/explore/underwater-vehicles/towed-vehicles/deep-see/", "Woods Hole Oceanographic Institution"),
        src_rec("whoi-stingray", "Stingray sled with ISIIS (WHOI)", "https://www.whoi.edu/what-we-do/explore/underwater-vehicles/towed-vehicles/stingray-2/", "Woods Hole Oceanographic Institution"),
        src_rec("mbari-ventana", "ROV Ventana (MBARI)", "https://www.mbari.org/technology/rov-ventana/", "MBARI"),
        src_rec("mbari-doc-ricketts", "ROV Doc Ricketts (MBARI)", "https://www.mbari.org/technology/rov-doc-ricketts/", "MBARI"),
        src_rec("mbari-minirov", "MiniROV (MBARI)", "https://www.mbari.org/technology/minirov/", "MBARI"),
        src_rec("mbari-mapping-auv", "Seafloor Mapping AUV (MBARI)", "https://www.mbari.org/technology/seafloor-mapping-auv/", "MBARI"),
        src_rec("mbari-i2map", "i2MAP (MBARI)", "https://www.mbari.org/technology/i2map/", "MBARI"),
        src_rec("mbari-gulper", "Gulper (MBARI)", "https://www.mbari.org/technology/gulper/", "MBARI"),
        src_rec("mbari-lrauv", "Long-range AUV (LRAUV), Tethys class (MBARI)", "https://www.mbari.org/technology/long-range-auv-lrauv/", "MBARI"),
        src_rec("mbari-mola-auv", "MOLA AUV (MBARI)", "https://www.mbari.org/technology/mola-auv/", "MBARI"),
        src_rec("mbari-benthic-rover", "Benthic Rover (MBARI)", "https://www.mbari.org/technology/benthic-rover/", "MBARI"),
        src_rec("oet-hercules", "ROV Hercules (Ocean Exploration Trust)", "https://nautiluslive.org/tech/rov-hercules", "Ocean Exploration Trust"),
        src_rec("oet-argus", "ROV Argus (Ocean Exploration Trust)", "https://nautiluslive.org/tech/rov-argus", "Ocean Exploration Trust"),
        src_rec("oet-little-hercules", "ROV Little Hercules (Ocean Exploration Trust)", "https://nautiluslive.org/tech/rov-little-hercules", "Ocean Exploration Trust"),
        src_rec("soi-subastian", "ROV SuBastian (Schmidt Ocean Institute)", "https://schmidtocean.org/technology/robotic-platforms/4500-m-remotely-operated-vehicle-rov/", "Schmidt Ocean Institute"),
        src_rec("marum-mebo70", "MARUM-MeBo70 drill rig", "https://www.marum.de/en/MARUM-MeBo70-drill-rig.html", "MARUM, University of Bremen"),
        src_rec("uib-gosars-archive", "G.O. Sars / Aglantha (University of Bergen, National Library of Norway archive)", "https://nettarkivet.nb.no/search/20221027103108mp_/http:/www.uib.no/gosars/en", "University of Bergen / National Library of Norway"),
        src_rec("pib-matsya6000", "MATSYA-6000 (Press Information Bureau, Government of India)", "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2104039&lang=1&reg=3", "Press Information Bureau, Government of India", "official"),
        src_rec("cssf-ropos-spec", "ROPOS specifications (CSSF)", "https://ropos.com/index.php/ropos-rov/ropos-specifications", "Canadian Scientific Submersible Facility"),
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


def spec(label: str, value, unit, source_id: str, canon: str, comment=None) -> dict:
    return {
        "label": label,
        "value": value,
        "unit": unit,
        "basis": "operator_published",
        "source_id": source_id,
        "comment": comment,
        "canon": canon,
        "as_of": ACCESSED,
    }


def depth_rated(value, source_id: str, comment=None, kind="rated") -> dict:
    return {
        "value": value,
        "unit": "m",
        "basis": "operator_published",
        "source_id": source_id,
        "kind": kind,
        "comment": comment,
        "as_of": ACCESSED,
    }


def depth_observed_only(value, source_id: str, comment: str) -> dict:
    return {
        "value": None,
        "unit": "m",
        "basis": None,
        "source_id": source_id,
        "kind": None,
        "comment": "No rated depth. Observed maximum is stored in observed_max.",
        "observed_max": {
            "value": value,
            "unit": "m",
            "kind": "observed_max",
            "basis": "operator_published",
            "source_id": source_id,
            "comment": comment,
            "as_of": ACCESSED,
        },
    }


def blank_record(
    platform_id: str,
    name: str,
    platform_class: str,
    status: str,
    source_id: str | None,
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
    status_basis=None,
    display_name=None,
) -> dict:
    auto, auto_basis = AUTONOMY[platform_class]
    if status == "Listed":
        status = LISTED_TO_UNKNOWN
        status_basis = status_basis or UNKNOWN_BASIS
    elif status == "Probable":
        status_basis = status_basis or PROBABLE_BASIS
    elif status == "Under Construction":
        status_basis = status_basis or UC_BASIS
    elif status == "Unknown":
        status_basis = status_basis or UNKNOWN_BASIS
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
        "status_date": ACCESSED,
        "status_basis": status_basis,
        "specs": [],
        "sensors": [],
        "applications": [],
        "deployments": [],
        "data_endpoints": [],
        "photos": [],
        "notes": [],
        "source_ids": [source_id] if source_id else [],
        "affiliations": [],
        "commissioned": None,
        "lineage": None,
        "access": None,
        "support_vessels": [],
        "vessel_id": None,
        "data_completeness": data_completeness,
        "collection": collection,
        "provenance": dict(PROVENANCE),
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


def aff(institution_id: str, role: str, source_id: str, note=None) -> dict:
    return {
        "institution_id": institution_id,
        "role": role,
        "source_id": source_id,
        "note": note,
    }


def mfr_name(mfr: dict, mid: str | None) -> str | None:
    if not mid:
        return None
    for row in mfr["manufacturers"]:
        if row["manufacturer_id"] == mid:
            return row["name"]
    return None


def build_records(mfr: dict) -> tuple[list[dict], list[dict]]:
    skipped = []
    out = []

    def add(rec: dict) -> None:
        out.append(rec)

    an = mfr_name(mfr, "acheron-project")
    p = blank_record(
        "whoi-deepsea-challenger", "DEEPSEA CHALLENGER", "HOV", "Unknown",
        "whoi-deepseachallenger", manufacturer_id="acheron-project", manufacturer=an,
        manufacturer_basis="operator_page", collection="WHOI", countries=["US"],
        data_completeness="limited",
    )
    p["affiliations"] = [
        aff("whoi", "owner", "whoi-deepseachallenger", "Transferred to WHOI March 2013"),
        aff("whoi", "operator", "whoi-deepseachallenger", None),
    ]
    skipped.append({"platform_id": "whoi-deepsea-challenger", "what": "rated depth", "why": "spec: no rated depth entered"})
    add(p)

    p = blank_record(
        "whoi-deep-see", "Deep-See", "towed", "Unknown",
        "whoi-deep-see", collection="WHOI", countries=["US"],
    )
    p["affiliations"] = [aff("whoi", "developer", "whoi-deep-see", "in house")]
    add(p)

    p = blank_record(
        "whoi-stingray-isiis", "Stingray sled with ISIIS", "towed", "Unknown",
        "whoi-stingray", collection="WHOI", countries=["US"],
    )
    p["affiliations"] = [aff("whoi", "operator", "whoi-stingray", None)]
    p["notes"] = ["Source prints '500 lbs (2.26 kg)'; weight not entered because the printed conversion is inconsistent."]
    skipped.append({"platform_id": "whoi-stingray-isiis", "what": "mass", "why": "source prints '500 lbs (2.26 kg)'; spec: no weight entered"})
    add(p)

    ch = mfr_name(mfr, "chelsea-instruments")
    p = blank_record(
        "whoi-seasoar", "SeaSoar", "towed", "Unknown",
        "whoi-seasoar", manufacturer_id="chelsea-instruments", manufacturer=ch,
        manufacturer_basis="operator_page", collection="WHOI", countries=["US"],
    )
    p["affiliations"] = [aff("whoi", "operator", "whoi-seasoar", None)]
    add(p)

    ise = mfr_name(mfr, "ise")
    p = blank_record(
        "mbari-ventana", "ROV Ventana", "ROV", "Listed",
        "mbari-ventana", manufacturer_id="ise", manufacturer=ise,
        manufacturer_basis="operator_page", collection="International", countries=["US"],
        data_completeness="partial",
    )
    ensure_source_id(p, "mbari-news-ventana")
    ensure_source_id(p, "ise-ventana")
    p["affiliations"] = [aff("mbari", "operator", "mbari-ventana", None)]
    p["commissioned"] = 1988
    p["depth_rating_m"] = depth_rated(
        1850, "mbari-ventana",
        "Manufacturer-stated design depth (rated). Operator page also states 1800 m operating depth.",
    )
    p["specs"] = [
        spec("Depth rating", 1850, "m", "mbari-ventana", "depth_rating",
             "Manufacturer-stated design depth (rated). Operator page also states 1800 m operating depth."),
    ]
    add(p)

    p = blank_record(
        "mbari-doc-ricketts", "ROV Doc Ricketts", "ROV", "Listed",
        "mbari-doc-ricketts", collection="International", countries=["US"],
        data_completeness="partial",
    )
    ensure_source_id(p, "mbari-tiburon-legacy")
    p["affiliations"] = [aff("mbari", "operator", "mbari-doc-ricketts", None)]
    p["depth_rating_m"] = depth_rated(4000, "mbari-doc-ricketts")
    p["specs"] = [spec("Depth rating", 4000, "m", "mbari-doc-ricketts", "depth_rating")]
    p["notes"] = [
        "MBARI: Doc Ricketts replaces Tiburon (1996-2008)."
    ]
    p["support_vessels"] = [{
        "vessel_id": None,
        "name": "R/V Western Flyer",
        "role": "usual ship",
        "source_id": "mbari-doc-ricketts",
        "date": ACCESSED,
        "evidence_period": None,
        "evidence": None,
        "verified": False,
        "note": "Host named on the MBARI Doc Ricketts page. vessel_id not set: three Western Flyer rows exist in the vessel directory.",
    }]
    skipped.append({"platform_id": "mbari-doc-ricketts", "what": "support_vessels.vessel_id for R/V Western Flyer", "why": "three Western Flyer rows (MV-1137, MV-1138, MV-1139); not inferred"})
    add(p)

    p = blank_record(
        "mbari-minirov", "MiniROV", "ROV", "Listed",
        "mbari-minirov", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("mbari", "operator", "mbari-minirov", None)]
    p["depth_rating_m"] = depth_rated(1500, "mbari-minirov")
    p["specs"] = [spec("Depth rating", 1500, "m", "mbari-minirov", "depth_rating")]
    add(p)

    p = blank_record(
        "mbari-mapping-auv", "Seafloor Mapping AUV (Dorado class)", "AUV", "Listed",
        "mbari-mapping-auv", quantity=2, quantity_note="class record",
        collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [
        aff("mbari", "developer", "mbari-mapping-auv", "designed and built by MBARI"),
        aff("mbari", "operator", "mbari-mapping-auv", None),
    ]
    p["depth_rating_m"] = depth_rated(6000, "mbari-mapping-auv")
    p["specs"] = [spec("Depth rating", 6000, "m", "mbari-mapping-auv", "depth_rating")]
    add(p)

    p = blank_record(
        "mbari-i2map", "i2MAP", "AUV", "Listed",
        "mbari-i2map", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("mbari", "operator", "mbari-i2map", None)]
    p["depth_rating_m"] = depth_rated(1500, "mbari-i2map")
    p["specs"] = [spec("Depth rating", 1500, "m", "mbari-i2map", "depth_rating")]
    skipped.append({"platform_id": "mbari-i2map", "what": "mass", "why": "spec: leave the blank mass field out"})
    add(p)

    p = blank_record(
        "mbari-gulper", "Gulper", "AUV", "Listed",
        "mbari-gulper", collection="International", countries=["US"],
        data_completeness="limited",
    )
    p["affiliations"] = [aff("mbari", "operator", "mbari-gulper", None)]
    add(p)

    p = blank_record(
        "mbari-lrauv", "Long-range AUV (LRAUV), Tethys class", "AUV", "Listed",
        "mbari-lrauv", quantity=None, quantity_note="class record",
        collection="International", countries=["US"],
        data_completeness="limited",
    )
    p["affiliations"] = [aff("mbari", "operator", "mbari-lrauv", None)]
    add(p)

    p = blank_record(
        "mbari-mola-auv", "MOLA AUV", "AUV", "Listed",
        "mbari-mola-auv", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("mbari", "operator", "mbari-mola-auv", None)]
    p["specs"] = [
        spec("Length", 0.72, "m", "mbari-mola-auv", "length"),
        spec("Mass in air", 30, "kg", "mbari-mola-auv", "mass_in_air"),
    ]
    add(p)

    p = blank_record(
        "mbari-benthic-rover", "Benthic Rover", "AUV", "Listed",
        "mbari-benthic-rover", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("mbari", "operator", "mbari-benthic-rover", None)]
    p["depth_rating_m"] = depth_observed_only(
        891, "mbari-benthic-rover",
        "Observed deployment depth only; not a published rating.",
    )
    p["notes"] = ["891 m is an observed deployment depth only, not a published rating."]
    add(p)

    p = blank_record(
        "oet-hercules", "ROV Hercules", "ROV", "Probable",
        "oet-hercules", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("oet", "operator", "oet-hercules", None)]
    p["specs"] = [
        spec("Mass in air", 2500, "kg", "oet-hercules", "mass_in_air",
             "OET At-a-Glance value 2500 kg. A 2450 kg figure also appears; not entered as a second value."),
    ]
    add(p)

    p = blank_record(
        "oet-argus", "ROV Argus", "ROV", "Probable",
        "oet-argus", collection="International", countries=["US"],
        data_completeness="limited",
    )
    p["affiliations"] = [aff("oet", "operator", "oet-argus", None)]
    p["notes"] = [
        "Cable 7000 m vs 4200 m conflict; neither entered as a spec.",
    ]
    skipped.append({"platform_id": "oet-argus", "what": "cable/tether length", "why": "7000 m vs 4200 m conflict; spec: enter neither as a spec"})
    add(p)

    p = blank_record(
        "oet-little-hercules", "ROV Little Hercules", "ROV", "Probable",
        "oet-little-hercules", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("oet", "operator", "oet-little-hercules", None)]
    p["depth_rating_m"] = depth_rated(6000, "oet-little-hercules", "After 2019 refit.")
    p["specs"] = [spec("Depth rating", 6000, "m", "oet-little-hercules", "depth_rating", "After 2019 refit.")]
    skipped.append({"platform_id": "oet-little-hercules", "what": "length", "why": "1.4 m vs 2.16 m conflict; spec: enter no length"})
    add(p)

    p = blank_record(
        "soi-subastian", "ROV SuBastian", "ROV", "Listed",
        "soi-subastian", collection="International", countries=["US"],
        data_completeness="limited",
    )
    p["affiliations"] = [aff("soi", "developer", "soi-subastian", "in house")]
    skipped.append({"platform_id": "soi-subastian", "what": "width", "why": "2.2 m vs 1.8 m conflict; spec: enter no width"})
    add(p)

    iq = mfr_name(mfr, "iqua-robotics")
    p = blank_record(
        "geomar-anton-luise", "AUV Anton and Luise", "AUV", "Listed",
        "geomar-anton-luise-spec", manufacturer_id="iqua-robotics", manufacturer=iq,
        manufacturer_basis="operator_page", model="Girona 500", quantity=2,
        collection="International", countries=["DE"], data_completeness="limited",
    )
    p["affiliations"] = [aff("geomar", "operator", "geomar-anton-luise-spec", None)]
    add(p)

    p = blank_record(
        "marum-mebo70", "MARUM-MeBo70", "drill", "Listed",
        "marum-mebo70", manufacturer_id=None, manufacturer=None,
        manufacturer_note="several companies unnamed",
        collection="International", countries=["DE"], data_completeness="partial",
    )
    p["affiliations"] = [aff("marum", "operator", "marum-mebo70", None)]
    p["depth_rating_m"] = depth_rated(2000, "marum-mebo70", "Maximum operation depth.")
    p["specs"] = [spec("Depth rating", 2000, "m", "marum-mebo70", "depth_rating", "Maximum operation depth.")]
    add(p)

    ba = mfr_name(mfr, "bauer-maschinen")
    p = blank_record(
        "marum-mebo200", "MARUM-MeBo200", "drill", "Listed",
        "marum-mebo200", manufacturer_id="bauer-maschinen", manufacturer=ba,
        manufacturer_basis="operator_page",
        manufacturer_note="co-developer with MARUM",
        collection="International", countries=["DE"], data_completeness="limited",
    )
    p["affiliations"] = [aff("marum", "operator", "marum-mebo200", None)]
    add(p)

    p = blank_record(
        "jamstec-hyper-dolphin", "Hyper-Dolphin", "ROV", "Listed",
        "jamstec-mare3-vehicles", collection="International", countries=["JP"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("jamstec", "owner", "jamstec-mare3-vehicles", None)]
    p["commissioned"] = 2000
    p["depth_rating_m"] = depth_rated(4500, "jamstec-mare3-vehicles")
    p["specs"] = [spec("Depth rating", 4500, "m", "jamstec-mare3-vehicles", "depth_rating")]
    skipped.append({"platform_id": "jamstec-hyper-dolphin", "what": "operator affiliation (Nippon Marine Enterprises)", "why": "in the vessel directory only; spec: leave operator affiliation until confirmed"})
    add(p)

    p = blank_record(
        "jamstec-deep-tow", "Deep Tow (Deep Ocean Floor Survey System)", "towed", "Listed",
        "jamstec-mare3-vehicles", collection="International", countries=["JP"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("jamstec", "owner", "jamstec-mare3-vehicles", None)]
    p["commissioned"] = 2015
    p["depth_rating_m"] = depth_rated(6000, "jamstec-mare3-vehicles")
    p["specs"] = [spec("Depth rating", 6000, "m", "jamstec-mare3-vehicles", "depth_rating")]
    add(p)

    p = blank_record(
        "imr-aglantha", "ROV Aglantha", "ROV", "Unknown",
        "uib-gosars-archive", model="Argus Abyss ROV", collection="International",
        countries=["NO"], data_completeness="limited",
    )
    p["model_note"] = "Named by OFEG. No manufacturer entered."
    skipped.append({"platform_id": "imr-aglantha", "what": "owner uib and operator imr affiliations", "why": "spec: need Doug confirmation"})
    skipped.append({"platform_id": "imr-aglantha", "what": "length", "why": "2.4 m vs 200 cm conflict"})
    skipped.append({"platform_id": "imr-aglantha", "what": "manufacturer", "why": "spec: no manufacturer"})
    add(p)

    p = blank_record(
        "niwa-dtis", "Deep Towed Imaging System (DTIS)", "towed", "Listed",
        None, collection="International", countries=[], data_completeness="limited",
        status_basis="No dated use confirmed. No operator-page URL was supplied for this record.",
    )
    p["countries"] = []
    p["provenance"] = dict(PROVENANCE)
    p["provenance"]["gaps"] = [
        "NIWA page URL was a pass 1 placeholder, so developer affiliation and depth were not stored."
    ]
    skipped.append({"platform_id": "niwa-dtis", "what": "primary URL, source, esnz developer affiliation, depth rating", "why": "primary_url was a pass 1 placeholder; batch1_candidates_2026-12-06.md is not in the repo"})
    add(p)

    p = blank_record(
        "ndsc-jiaolong", "Jiaolong", "HOV", "Listed",
        None, collection="International", countries=["CN"], data_completeness="limited",
        status_basis="No dated use confirmed. No operator-page URL was supplied for this record.",
    )
    p["provenance"] = dict(PROVENANCE)
    p["provenance"]["gaps"] = [
        "Observed maximum 7062 m not stored: NDSC page URL was a pass 1 placeholder, so no source_id was available."
    ]
    skipped.append({"platform_id": "ndsc-jiaolong", "what": "observed max 7062 m, ndsc affiliation, rated depth (none)", "why": "NDSC URL is a pass 1 placeholder; value left out rather than stored without a source_id"})
    add(p)

    p = blank_record(
        "idsse-shenhaiyongshi", "Shenhaiyongshi", "HOV", "Listed",
        None, collection="International", countries=["CN"], data_completeness="limited",
        status_basis="No dated use confirmed. No operator-page URL was supplied for this record.",
    )
    p["provenance"] = dict(PROVENANCE)
    p["provenance"]["gaps"] = [
        "4500 m operating depth and Oct 2017 sea trials not stored: IDSSE page URL was a pass 1 placeholder."
    ]
    skipped.append({"platform_id": "idsse-shenhaiyongshi", "what": "4500 m operating depth, sea trials Oct 2017, idsse affiliation", "why": "IDSSE URL is a pass 1 placeholder"})
    add(p)

    p = blank_record(
        "idsse-fendouzhe", "Fendouzhe", "HOV", "Listed",
        None, collection="International", countries=["CN"], data_completeness="limited",
        status_basis="No dated use confirmed. No operator-page URL was supplied for this record.",
    )
    p["provenance"] = dict(PROVENANCE)
    p["provenance"]["gaps"] = [
        "11000 m operating depth, March 2021 in-service date, and 10909 m observed comment not stored: IDSSE page URL was a pass 1 placeholder."
    ]
    skipped.append({"platform_id": "idsse-fendouzhe", "what": "11000 m operating depth, in service March 2021, 10909 m comment, idsse affiliation", "why": "IDSSE URL is a pass 1 placeholder"})
    add(p)

    p = blank_record(
        "niot-rosub6000", "ROSUB 6000", "ROV", "Listed",
        None, collection="International", countries=["IN"], data_completeness="limited",
        status_basis="No dated use confirmed. No operator-page URL was supplied for this record.",
    )
    p["provenance"] = dict(PROVENANCE)
    p["provenance"]["gaps"] = [
        "6000 m rated depth and niot developer affiliation not stored: NIOT page URL was a pass 1 placeholder."
    ]
    skipped.append({"platform_id": "niot-rosub6000", "what": "6000 m rated, niot developer affiliation", "why": "NIOT URL is a pass 1 placeholder"})
    add(p)

    p = blank_record(
        "niot-matsya6000", "MATSYA-6000", "HOV", "Under Construction",
        "pib-matsya6000", collection="International", countries=["IN"],
        data_completeness="limited",
    )
    skipped.append({"platform_id": "niot-matsya6000", "what": "sphere diameter", "why": "2.1 m vs 2.26 m conflict; spec: enter no sphere diameter"})
    skipped.append({"platform_id": "niot-matsya6000", "what": "niot affiliation", "why": "adds[].notes do not state owner/operator/developer for this record"})
    add(p)

    p = blank_record(
        "cssf-ropos", "ROPOS", "ROV", "Listed",
        "cssf-ropos-spec", collection="International", countries=["CA"],
        data_completeness="partial",
    )
    p["affiliations"] = [
        aff("cssf", "developer", "cssf-ropos-spec", None),
        aff("cssf", "operator", "cssf-ropos-spec", None),
    ]
    p["depth_rating_m"] = depth_rated(5000, "cssf-ropos-spec")
    p["specs"] = [spec("Depth rating", 5000, "m", "cssf-ropos-spec", "depth_rating")]
    p["notes"] = [
        "Sub-Atlantic thrusters and Schilling Titan 4 manipulators are components only (not the builder).",
    ]
    skipped.append({"platform_id": "cssf-ropos", "what": "platform_aliases MV-0895", "why": "owner override lists only MV-1110, MV-0896, MV-0430; cssf-ropos notes mention the second ROPOS vessel entry"})
    add(p)

    skipped.append({"platform_id": None, "what": "retired, lost, optional retired, Rutgers, hold/skip records", "why": "Stage 3; owner override: Stage 2 adds exactly the 30 platforms in adds"})
    skipped.append({"platform_id": None, "what": "aliases MV-1069 (Tiburon), MV-0973 (Shinkai 2000), MV-0878 (RCV-150), MV-0094 (Argo II)", "why": "owner override: leave for stage 3; leave MV-0094 as is"})
    skipped.append({"platform_id": None, "what": "new public pages or nav entries", "why": "owner override: do not add"})
    skipped.append({"platform_id": None, "what": "pass 1 report batch1_candidates_2026-12-06.md section 2 field values beyond adds[].notes", "why": "file is not in the repo, GitHub default branch, or the Stage 1 agent transcript; values not in the Stage 2 spec were left out"})

    ids = [r["platform_id"] for r in out]
    if ids != STAGE2_IDS:
        raise RuntimeError("Stage 2 record order/ids drifted: " + ",".join(ids))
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
        " Schema 0.5-draft (2026-12-07, Stage 2): added 30 batch 1 platform records "
        "(adds[]). Status Listed on those adds is stored as Unknown. See "
        "data/schema/Platform_Stage_2_2026-12-07.md."
    )
    if "Stage 2" not in note:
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


def stage2_value_source_errors(p: dict, sources: dict) -> list[str]:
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


def validate(plat: dict, inst: dict, mfr: dict, extra: dict, vessels: list) -> list[str]:
    errors = []
    mids = {m["manufacturer_id"] for m in mfr["manufacturers"]}
    pids = {p["platform_id"] for p in plat["platforms"]}
    labels = plat.get("status_labels") or {}
    classes = set(plat.get("vehicle_classes") or [])
    iids = {i["institution_id"] for i in inst["institutions"]}
    for pid in STAGE2_IDS:
        if pid not in pids:
            errors.append(f"missing Stage 2 platform {pid}")
    for p in plat["platforms"]:
        if p["platform_id"] not in STAGE2_IDS:
            continue
        if p.get("status") not in labels:
            errors.append(f"{p['platform_id']} status {p.get('status')!r} not in status_labels")
        if p.get("status") == "Listed":
            errors.append(f"{p['platform_id']} still uses Listed")
        pc = p.get("platform_class")
        if pc and pc not in classes:
            errors.append(f"{p['platform_id']} platform_class {pc!r} not in vehicle_classes")
        mid = p.get("manufacturer_id")
        if mid is not None and mid not in mids:
            errors.append(f"{p['platform_id']} manufacturer_id {mid} is missing")
        for a in p.get("affiliations") or []:
            if a.get("institution_id") not in iids:
                errors.append(f"{p['platform_id']} affiliation {a.get('institution_id')} is missing")
        errors.extend(stage2_value_source_errors(p, plat["sources"]))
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
    if aliases.get("MV-1069"):
        errors.append("MV-1069 (Tiburon) should stay unaliased until Stage 3")
    if "whoi-nereus" in pids or "mbari-tiburon" in pids:
        errors.append("Stage 3 retired/lost ids were added")
    return errors


def patch_sitemap(platform_ids: list[str]) -> None:
    text = SITEMAP_PATH.read_text(encoding="utf-8")
    block = ""
    for pid in platform_ids:
        loc = f"platform.html?id={pid}"
        if loc not in text:
            block += f"  <url><loc>https://researchvessels.org/{loc}</loc><lastmod>{TODAY}</lastmod></url>\n"
    if block:
        marker = "  <url><loc>https://researchvessels.org/platform.html?id=imos-totten-polynya-array</loc><lastmod>2026-11-28</lastmod></url>\n"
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
    for pid in STAGE2_IDS:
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
