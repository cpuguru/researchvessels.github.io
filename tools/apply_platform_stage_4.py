#!/usr/bin/env python3
"""Apply uncrewed catalog Stage 1 (US gaps plus Canada) to the platform registry.

Adds 7 fleet records, one per operator and platform type, following the
noc-gliders and anfog-slocum fleet pattern, all in collection "International":
  scripps-spray, uw-apl-seagliders, ooi-gliders, ooi-moorings,
  cproof-gliders, otn-slocum-gliders, otn-wave-gliders.
Adds 5 institution records: uw-apl, ooi, c-proof, dfo, otn. Reuses scripps,
whoi and nsf.

Writes data/platforms.json, data/institutions.json, their compact .js twins,
and sitemap.xml entries for the new platform and institution pages. Idempotent:
running it again replaces the same 7 records and does not duplicate sources,
institutions or sitemap entries.

  python3 tools/apply_platform_stage_4.py             apply and write
  python3 tools/apply_platform_stage_4.py --validate  check stored records
  python3 tools/apply_platform_stage_4.py --check     fail if re-applying would change any output file

After applying, run python3 tools/build_api_v1.py to refresh api/v1/platforms.json,
then python3 tools/build_home.py and python3 tools/build_data_freshness.py.
"""
from __future__ import annotations

import argparse
import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAT_PATH = ROOT / "data" / "platforms.json"
INST_PATH = ROOT / "data" / "institutions.json"
MFR_PATH = ROOT / "data" / "manufacturers.json"
SITEMAP_PATH = ROOT / "sitemap.xml"
TODAY = "2026-12-24"
ACCESSED = "2026-12-24"

STAGE4_IDS = [
    "scripps-spray",
    "uw-apl-seagliders",
    "ooi-gliders",
    "ooi-moorings",
    "cproof-gliders",
    "otn-slocum-gliders",
    "otn-wave-gliders",
]
STAGE4_INSTITUTIONS = ["uw-apl", "ooi", "c-proof", "dfo", "otn"]

AUTONOMY = {
    "glider": (
        "supervised autonomous",
        "Underwater glider: follows a programmed path and is supervised from shore.",
    ),
    "USV": (
        "supervised autonomous",
        "Uncrewed surface vehicle: typically supervised from shore or a support ship.",
    ),
    "mooring": (
        "fully autonomous",
        "Moored observatory: instruments record on site without real-time piloting.",
    ),
}

PLAT_JS_HEADER = (
    "/* Generated from data/platforms.json so pages work when opened from disk (file://).\n"
    "   DRAFT, unverified. License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n"
)
INST_JS_HEADER = (
    "/* Generated from data/institutions.json so pages work when opened from disk (file://).\n"
    "   DRAFT, unverified. License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n"
)


def load_json(path: Path):
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def json_text(obj, pretty: bool) -> str:
    if pretty:
        return json.dumps(obj, ensure_ascii=False, indent=1) + "\n"
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"


def js_text(header: str, assign: str, obj) -> str:
    body = (
        json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
        .replace("</", "<\\/")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )
    return header + assign + body + ";\n"


def add_source(plat: dict, src: dict) -> None:
    sid = src["source_id"]
    if sid not in plat["sources"]:
        plat["sources"][sid] = src
        return
    existing = plat["sources"][sid]
    for k, v in src.items():
        if existing.get(k) in (None, "") and v not in (None, ""):
            existing[k] = v


def src_rec(sid, title, url, publisher, stype="operator_page", published=None, note=None) -> dict:
    rec = {
        "source_id": sid,
        "title": title,
        "url": url,
        "publisher": publisher,
        "source_type": stype,
        "published": published,
        "accessed": ACCESSED,
    }
    if note:
        rec["note"] = note
    return rec


IOOS = "U.S. IOOS Glider Data Assembly Center"
IOOS_ALL = "https://gliders.ioos.us/erddap/tabledap/allDatasets.html"


def sources_add() -> list:
    return [
        src_rec("scripps-idg-spray", "The Underwater Glider Spray (Instrument Development Group, Scripps)",
                "https://idg.ucsd.edu/instruments/spray/", "Instrument Development Group, Scripps Institution of Oceanography"),
        src_rec("scripps-spraydata-about", "About the Spray Glider (Spray Data)",
                "https://spraydata.ucsd.edu/about/spray-glider", "Instrument Development Group, Scripps Institution of Oceanography"),
        src_rec("ioos-dac-scripps-spray", "IOOS Glider DAC ERDDAP: sp013-20261012T1606 metadata (Spray Glider, Scripps Institution of Oceanography)",
                "https://gliders.ioos.us/erddap/info/sp013-20261012T1606/index.html", IOOS, "data_service",
                note="Catalog query https://gliders.ioos.us/erddap/tabledap/allDatasets.html checked 2026-12-24."),
        src_rec("uw-apl-iop-seaglider", "Seaglider (Integrative Observational Platforms, APL-UW)",
                "https://iop.apl.washington.edu/seaglider.php", "Applied Physics Laboratory, University of Washington"),
        src_rec("apl-uw-home", "APL-UW Website home", "https://apl.uw.edu/", "Applied Physics Laboratory, University of Washington"),
        src_rec("ioos-dac-uw-apl", "IOOS Glider DAC ERDDAP: sg263-20261202T1825 metadata (Seaglider, University of Washington Applied Physics Laboratory)",
                "https://gliders.ioos.us/erddap/info/sg263-20261202T1825/index.html", IOOS, "data_service",
                note="Catalog query https://gliders.ioos.us/erddap/tabledap/allDatasets.html checked 2026-12-24."),
        src_rec("ooi-gliders", "Gliders (OOI platforms and nodes)", "https://oceanobservatories.org/marine-technologies/gliders/",
                "NSF Ocean Observatories Initiative"),
        src_rec("ooi-moorings", "Moorings (OOI platforms and nodes)", "https://oceanobservatories.org/moorings/",
                "NSF Ocean Observatories Initiative"),
        src_rec("ooi-about", "About OOI", "https://oceanobservatories.org/about-ooi/", "NSF Ocean Observatories Initiative"),
        src_rec("ooi-arrays", "Arrays (OOI)", "https://oceanobservatories.org/research-arrays/", "NSF Ocean Observatories Initiative"),
        src_rec("ooi-endurance-redeploy-2026", "Three Moorings Redeployed at OOI's Coastal Endurance Array",
                "https://oceanobservatories.org/2026/10/three-moorings-redeployed-at-oois-coastal-endurance-array/",
                "NSF Ocean Observatories Initiative", "news", published="2026-10-23"),
        src_rec("ooi-descoping-2026", "NSF OOI Descoping Update for the Community",
                "https://oceanobservatories.org/2026/05/nsf-ooi-descoping-update-for-the-community/",
                "NSF Ocean Observatories Initiative", "news", published="2026-05-22"),
        src_rec("nsf-ooi-update-2026", "Update on Ocean Observatories Initiative (NSF news)",
                "https://www.nsf.gov/news/update-ocean-observatories-initiative", "U.S. National Science Foundation", "news",
                published="2026-06-18"),
        src_rec("ioos-dac-ooi", "IOOS Glider DAC ERDDAP: ce_384-20261202T1916 metadata (Slocum Glider, OOI Coastal Endurance)",
                "https://gliders.ioos.us/erddap/info/ce_384-20261202T1916/index.html", IOOS, "data_service",
                note="Catalog query https://gliders.ioos.us/erddap/tabledap/allDatasets.html checked 2026-12-24."),
        src_rec("cproof-platforms", "Platforms (C-PROOF)", "https://cproof.uvic.ca/platforms/",
                "Canadian-Pacific Robotic Ocean Observing Facility (C-PROOF)"),
        src_rec("cproof-about", "About C-PROOF", "https://cproof.uvic.ca/about.html",
                "Canadian-Pacific Robotic Ocean Observing Facility (C-PROOF)"),
        src_rec("cproof-observatory", "Observatory (C-PROOF)", "https://cproof.uvic.ca/observatory/",
                "Canadian-Pacific Robotic Ocean Observing Facility (C-PROOF)"),
        src_rec("dfo-cproof", "Canadian-Pacific Robotic Ocean Observing Facility (C-PROOF), DFO project page",
                "https://www.dfo-mpo.gc.ca/science/partnerships-partenariats/research-recherche/its-sit/projects-projets/062-eng.html",
                "Fisheries and Oceans Canada", "official", note="Date modified 2018-09-26."),
        src_rec("ioos-dac-cproof", "IOOS Glider DAC ERDDAP: dfo-bumblebee998-20260717T0000 metadata (Slocum Glider, C-PROOF)",
                "https://gliders.ioos.us/erddap/info/dfo-bumblebee998-20260717T0000/index.html", IOOS, "data_service",
                note="Catalog query https://gliders.ioos.us/erddap/tabledap/allDatasets.html checked 2026-12-24."),
        src_rec("otn-gliders", "Gliders (Ocean Tracking Network)", "https://oceantrackingnetwork.org/gliders/", "Ocean Tracking Network"),
        src_rec("otn-newsletter-spring-2026", "Beyond the Buoy: OTN spring highlights (OTN newsletter, spring 2026)",
                "https://mailchi.mp/768a64ae97a4/beyond-the-buoy-spring-2026", "Ocean Tracking Network", "news"),
        src_rec("otn-newsletter-autumn-2026", "Beyond the Buoy: OTN Symposium, field season recap, and data resources (OTN newsletter, autumn 2026)",
                "https://mailchi.mp/d1cc06a4473e/otn-newsletter-autumn2026", "Ocean Tracking Network", "news"),
    ]


def institutions_add() -> list:
    return [
        {
            "institution_id": "uw-apl",
            "name": "Applied Physics Laboratory, University of Washington",
            "short_name": "APL-UW",
            "parent_id": None,
            "type": "lab",
            "country": "US",
            "url": "https://apl.uw.edu/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["APL-UW", "University of Washington Applied Physics Laboratory"],
            "vessel_operator_match": [],
            "status": None,
            "note": "The Integrative Observational Platforms (IOP) group at APL-UW develops Seaglider. No ROR lookup was done for this stage.",
            "source_ids": ["apl-uw-home", "uw-apl-iop-seaglider"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
        {
            "institution_id": "ooi",
            "name": "Ocean Observatories Initiative",
            "short_name": "OOI",
            "parent_id": None,
            "type": "national_facility",
            "country": "US",
            "url": "https://oceanobservatories.org/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["OOI", "NSF Ocean Observatories Initiative"],
            "vessel_operator_match": [],
            "status": None,
            "note": "NSF major facility. OOI says its 5 arrays are operated by WHOI, OSU and UW. No ROR lookup was done for this stage.",
            "source_ids": ["ooi-about"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
        {
            "institution_id": "c-proof",
            "name": "Canadian-Pacific Robotic Ocean Observing Facility",
            "short_name": "C-PROOF",
            "parent_id": None,
            "type": "facility",
            "country": "CA",
            "url": "https://cproof.uvic.ca/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["C-PROOF", "Canadian Pacific Robotic Ocean Observing Facility"],
            "vessel_operator_match": [],
            "status": None,
            "note": "DFO says the initiative is led at the University of Victoria. No ROR lookup was done for this stage.",
            "source_ids": ["cproof-about", "dfo-cproof"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
        {
            "institution_id": "dfo",
            "name": "Fisheries and Oceans Canada",
            "short_name": "DFO",
            "parent_id": None,
            "type": "government_agency",
            "country": "CA",
            "url": "https://www.dfo-mpo.gc.ca/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["DFO", "DFO MPO", "Fisheries and Oceans Canada"],
            "vessel_operator_match": [],
            "status": None,
            "note": "Funded C-PROOF through the Partnership Fund (DFO project page). No ROR lookup was done for this stage.",
            "source_ids": ["dfo-cproof"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
        {
            "institution_id": "otn",
            "name": "Ocean Tracking Network",
            "short_name": "OTN",
            "parent_id": None,
            "type": "program",
            "country": "CA",
            "url": "https://oceantrackingnetwork.org/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["OTN"],
            "vessel_operator_match": [],
            "status": None,
            "note": "Operates Slocum gliders and Wave Gliders. No ROR lookup was done for this stage.",
            "source_ids": ["otn-gliders"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
    ]


def blank_record(platform_id, name, platform_class, status, *, collection, countries) -> dict:
    auto, auto_basis = AUTONOMY[platform_class]
    return {
        "platform_id": platform_id,
        "name": name,
        "display_name": name,
        "aliases": [],
        "distinct_from": [],
        "platform_class": platform_class,
        "model": None,
        "model_note": None,
        "manufacturer": None,
        "manufacturer_id": None,
        "serial_number": None,
        "quantity": None,
        "quantity_note": None,
        "external_ids": {},
        "ownership_type": "unknown",
        "ownership_note": None,
        "contacts": [],
        "home_site": None,
        "status": status,
        "status_date": ACCESSED,
        "status_basis": None,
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
        "data_completeness": "limited",
        "collection": collection,
        "provenance": {
            "record_status": "draft",
            "last_verified": ACCESSED,
            "verified_by": "Grok Bot (uncrewed catalog Stage 1 research from public operator pages and the IOOS Glider DAC); not checked by the operator.",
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


def spec(label, value, unit, source_id, canon, comment=None, basis="operator_published_class_level"):
    return {
        "label": label,
        "value": value,
        "unit": unit,
        "basis": basis,
        "source_id": source_id,
        "comment": comment,
        "canon": canon,
    }


def sensor(kind, name, source_id, notes=None):
    return {
        "kind": kind,
        "name": name,
        "maker": None,
        "model": None,
        "serial_number": None,
        "calibration_date": None,
        "notes": notes,
        "source_id": source_id,
    }


def aff(iid, role, sid, note=None):
    return {"institution_id": iid, "role": role, "source_id": sid, "note": note}


def build_records(mfr: dict) -> list:
    mnames = {m["manufacturer_id"]: m["name"] for m in mfr["manufacturers"]}
    out = []

    # Scripps Spray glider fleet
    p = blank_record("scripps-spray", "Scripps Spray gliders", "glider", "Active",
                     collection="International", countries=["US"])
    p.update({
        "model": "Spray",
        "distinct_from": ["whoi-spray"],
        "status_basis": "IOOS Glider DAC catalog (checked 2026-12-24): Scripps Institution of Oceanography Spray datasets with data through 2026-12-24, for example sp013-20261012T1606, sp041-20261123T1857, sp055-20260930T1713, sp064-20261203T1708 and sp207-20261123T1915. 15 Scripps Spray glider units have datasets ending on or after 2025-12-24.",
        "specs": [
            spec("Length", 2, "m", "scripps-spraydata-about", "length", "Spray Data: \"2 meters Long from nose to tail\"."),
            spec("Mass", 110, "lb", "scripps-spraydata-about", "mass", "Spray Data: \"110 lbs Two people can lift it\"."),
            spec("Operating depth", 1000, "m", "scripps-idg-spray", None, "IDG: \"In typical use, Spray cycles from the surface to 1000 m\". Operating depth, not stated as a rating."),
        ],
        "depth_rating_m": None,
        "endurance": {
            "value": None, "unit": None, "text": "3-5 months", "kind": "mission",
            "basis": "operator_published_class_level", "source_id": "scripps-idg-spray",
            "comment": "IDG: \"Typical deployment duration is 3-5 months, depending on sensor suite, stratification, dive depth, and profiling speed.\"",
        },
        "sensors": [
            sensor("CTD", "Water temperature and salinity", "scripps-spraydata-about", "Spray Data lists Water Temperature and Salinity among Spray Glider Measurements."),
            sensor("fluorometer", "Chlorophyll", "scripps-spraydata-about"),
            sensor("backscatter", "Backscatter", "scripps-spraydata-about"),
            sensor("oxygen", "Oxygen", "scripps-spraydata-about"),
            sensor("current meter", "Velocity", "scripps-spraydata-about"),
        ],
        "applications": ["California Glider Network", "Gulf Stream"],
        "data_endpoints": [
            {"type": "portal", "label": "Spray Data (spraydata.ucsd.edu)", "url": "https://spraydata.ucsd.edu/", "source_id": "scripps-idg-spray"},
            {"type": "erddap", "label": "IOOS Glider DAC ERDDAP catalog", "url": IOOS_ALL, "source_id": "ioos-dac-scripps-spray"},
        ],
        "notes": [
            "Fleet record for the Spray gliders operated by the Instrument Development Group at Scripps. WHOI also operates Spray gliders (whoi-spray); WHOI Spray datasets in the IOOS Glider DAC are not counted here.",
            "Spray Data lists active projects California Glider Network and Gulf Stream, and support from NOAA GOMO, US IOOS, SCCOOS, CeNCOOS, the Office of Naval Research and the National Science Foundation.",
        ],
        "source_ids": ["scripps-idg-spray", "scripps-spraydata-about", "ioos-dac-scripps-spray"],
        "affiliations": [
            aff("scripps", "operator", "scripps-idg-spray", "IDG: \"The Instrument Development Group at Scripps Institution of Oceanography has developed the underwater glider Spray.\""),
            aff("scripps", "developer", "scripps-idg-spray", None),
        ],
    })
    p["provenance"]["gaps"] = ["fleet size", "ownership", "depth rating"]
    out.append(p)

    # UW APL Seaglider fleet
    p = blank_record("uw-apl-seagliders", "APL-UW Seagliders", "glider", "Active",
                     collection="International", countries=["US"])
    p.update({
        "model": "Seaglider",
        "status_basis": "IOOS Glider DAC catalog (checked 2026-12-24): University of Washington Applied Physics Laboratory datasets sg263-20260831T1514 (ends 2026-12-02) and sg263-20261202T1825 (ends 2026-12-04); sg272-20260203T1845 ends 2026-08-31.",
        "specs": [
            spec("Nominal displacement", 70, "kg", "uw-apl-iop-seaglider", "displacement", "IOP page: \"Nominal displacement is 70kg.\" Stated for SGX."),
        ],
        "applications": ["Washington Coast La Push Glider Line (NANOOS), per IOOS Glider DAC metadata"],
        "data_endpoints": [
            {"type": "erddap", "label": "IOOS Glider DAC ERDDAP catalog", "url": IOOS_ALL, "source_id": "ioos-dac-uw-apl"},
        ],
        "notes": [
            "Fleet record for Seagliders operated by the Integrative Observational Platforms (IOP) group at APL-UW. The IOP page describes Seaglider development and support; it does not list fleet units.",
            "IOP: SGX is the latest generation, with 60% more battery capacity than earlier generations, and has completed multiple year-long missions, including over-winter, under-ice Arctic deployments.",
        ],
        "source_ids": ["uw-apl-iop-seaglider", "ioos-dac-uw-apl"],
        "affiliations": [
            aff("uw-apl", "operator", "ioos-dac-uw-apl", "IOOS Glider DAC institution field: University of Washington Applied Physics Laboratory."),
            aff("uw-apl", "developer", "uw-apl-iop-seaglider", "IOP: Seaglider is a family of buoyancy driven autonomous underwater vehicles developed at the University of Washington."),
        ],
    })
    p["provenance"]["gaps"] = ["fleet size", "ownership", "depth rating"]
    out.append(p)

    # OOI glider fleet
    p = blank_record("ooi-gliders", "OOI gliders", "glider", "Active",
                     collection="International", countries=["US"])
    p.update({
        "model": "Slocum G2",
        "model_note": "IOOS Glider DAC metadata for ce_384-20261202T1916 gives platform_type \"Slocum Glider\" and platform model \"Teledyne Webb Research Slocum G2 Glider\"; CGSN dataset cp_340-20261111T1448 gives platform_type \"Slocum Glider\".",
        "manufacturer": mnames.get("teledyne"),
        "manufacturer_id": "teledyne",
        "manufacturer_basis": None,
        "status_basis": "IOOS Glider DAC catalog (checked 2026-12-24): OOI Coastal Endurance datasets ce_320-20261003T1834, ce_384-20261202T1916 and ce_871-20261202T1815 and OOI CGSN datasets cp_340-20261111T1448 and cp_380-20261209T1435 have data through 2026-12-23 or 2026-12-24.",
        "applications": ["Mobile sampling across the OOI Coastal Endurance, Pioneer, Global Irminger Sea and Station Papa arrays"],
        "data_endpoints": [
            {"type": "erddap", "label": "IOOS Glider DAC ERDDAP catalog", "url": IOOS_ALL, "source_id": "ioos-dac-ooi"},
        ],
        "notes": [
            "Fleet record for OOI gliders. OOI: gliders are used throughout the Coastal Endurance and Pioneer and Global Irminger Sea and Station Papa Arrays; OOI lists mobile asset sites CP15MOAS, CE05MOAS, GI05MOAS and GP05MOAS.",
            "OOI: glider speeds are about one tenth of those of the OOI AUVs, about 25 to 35 centimeters/second.",
            "OOI (22 May 2026) described an NSF descoping plan to recover the Endurance, Pioneer, Irminger Sea and Station Papa arrays. NSF (18 June 2026) said it will not proceed with further removal or descoping of equipment from the remaining arrays and will continue operations including planned maintenance.",
        ],
        "source_ids": ["ooi-gliders", "ioos-dac-ooi", "ooi-descoping-2026", "nsf-ooi-update-2026"],
        "affiliations": [
            aff("ooi", "operator", "ooi-gliders", None),
            aff("nsf", "funder", "ooi-about", "OOI: a major facility fully funded by the U.S. National Science Foundation."),
        ],
    })
    p["provenance"]["gaps"] = ["fleet size", "depth rating", "endurance"]
    out.append(p)

    # OOI moored arrays
    p = blank_record("ooi-moorings", "OOI moored arrays", "mooring", "Active",
                     collection="International", countries=["US"])
    p.update({
        "status_basis": "OOI news (23 October 2026): during the October 3-5 Endurance Array 25 expedition aboard the R/V Sally Ride, the Oregon State University team redeployed three of the array's seven moorings, and data from the redeployed moorings are now flowing; the remaining four moorings are scheduled for redeployment in spring 2027.",
        "applications": [
            "Coastal cross-shelf time series (Endurance and Pioneer arrays)",
            "High-latitude time series (Irminger Sea and Station Papa arrays)",
        ],
        "notes": [
            "Fleet record for the OOI moorings, following the IMOS mooring convention of describing an observatory or array rather than an individual instrument.",
            "OOI moorings page lists flanking subsurface moorings (Irminger Sea and Station Papa), profiler moorings (Pioneer MAB, Endurance, Irminger Sea, Regional Cabled Array, Station Papa) and surface and shallow water moorings (Pioneer MAB, Endurance, Irminger Sea). No mooring count is stored because the page lists sites, not a current in-water total.",
            "OOI (22 May 2026) described an NSF descoping plan with final Endurance Array recovery scheduled for June 2026. NSF (18 June 2026) said the Endurance Array had been removed from the water and that plans were being developed to redeploy the equipment after servicing. OOI (23 October 2026) reported three Endurance moorings redeployed.",
            "OOI: subsurface flanking moorings communicate and send data to shore via an acoustic link to nearby gliders.",
        ],
        "source_ids": ["ooi-moorings", "ooi-arrays", "ooi-endurance-redeploy-2026", "ooi-descoping-2026", "nsf-ooi-update-2026", "ooi-about"],
        "affiliations": [
            aff("ooi", "operator", "ooi-moorings", None),
            aff("nsf", "funder", "ooi-about", "OOI: a major facility fully funded by the U.S. National Science Foundation."),
        ],
    })
    p["provenance"]["gaps"] = ["mooring count", "status of Pioneer, Irminger Sea and Station Papa moorings in late 2026"]
    out.append(p)

    # C-PROOF glider fleet
    p = blank_record("cproof-gliders", "C-PROOF gliders (Slocum and SeaExplorer)", "glider", "Active",
                     collection="International", countries=["CA"])
    p.update({
        "model": "Slocum G2, G3P, G3S; SeaExplorer X2",
        "quantity": 13,
        "quantity_note": "13 gliders named on the C-PROOF Platforms page \"Meet the Fleet\" list (checked 2026-12-24): dfo-walle652, dfo-eva035, dfo-rosie713, dfo-bb046, dfo-mike579, dfo-k999, dfo-maria997, dfo-marvin1003, dfo-hal1002, dfo-bumblebee998, dfo-kitt1097, dfo-colin1142, skookum-346.",
        "status_basis": "IOOS Glider DAC catalog (checked 2026-12-24): C-PROOF datasets dfo-bumblebee998-20260717T0000 and dfo-maria997-20260717T0000 end 2026-08-26, dfo-eva035-20260806T0000 ends 2026-08-23, and dfo-colin1142-20260708T0000 ends 2026-08-14.",
        "sensors": [
            sensor("CTD", "Temperature and salinity (CTD)", "cproof-platforms", "Fleet list sensor column."),
            sensor("oxygen", "Dissolved oxygen", "cproof-platforms"),
            sensor("fluorometer", "Chlorophyll fluorescence", "cproof-platforms"),
            sensor("CDOM", "CDOM", "cproof-platforms"),
            sensor("backscatter", "Backscatter", "cproof-platforms"),
            sensor("nitrate", "Nitrate", "cproof-platforms", "Listed for dfo-rosie713."),
            sensor("turbulence", "Microrider microstructure", "cproof-platforms", "Listed for dfo-mike579 and dfo-kitt1097."),
        ],
        "applications": ["Line P", "Calvert Line", "Southern Line (Tofino)"],
        "data_endpoints": [
            {"type": "erddap", "label": "IOOS Glider DAC ERDDAP catalog", "url": IOOS_ALL, "source_id": "ioos-dac-cproof"},
        ],
        "notes": [
            "Fleet record for the C-PROOF gliders. The fleet list includes Slocum and SeaExplorer gliders.",
            "C-PROOF Observatory page: deployments started in 2019 and ramped up in late 2022; since then C-PROOF has often had three gliders in the water at all times.",
            "DFO project page: DFO provided $520,000 over two years via the Partnership Fund to the University of Victoria, where the C-PROOF initiative is led.",
        ],
        "source_ids": ["cproof-platforms", "cproof-about", "cproof-observatory", "dfo-cproof", "ioos-dac-cproof"],
        "affiliations": [
            aff("c-proof", "operator", "cproof-observatory", "C-PROOF pages describe the glider missions and fleet as its own."),
            aff("dfo", "funder", "dfo-cproof", "DFO provided Partnership Fund support to the University of Victoria for C-PROOF. Glider names on the fleet list use the prefix dfo-; ownership is not stated."),
        ],
    })
    p["provenance"]["gaps"] = ["ownership", "depth rating"]
    out.append(p)

    # OTN Slocum glider fleet
    p = blank_record("otn-slocum-gliders", "OTN Slocum gliders", "glider", "Active",
                     collection="International", countries=["CA"])
    p.update({
        "model": "Slocum",
        "manufacturer": mnames.get("teledyne"),
        "manufacturer_id": "teledyne",
        "manufacturer_basis": "operator_page",
        "quantity": 11,
        "quantity_note": "OTN gliders page: OTN operates \"eleven Teledyne Webb Slocum gliders and three Liquid Robotics Wave Gliders\".",
        "status_basis": "OTN spring 2026 newsletter: one of OTN's Slocum gliders was deployed in mid-February and recovered toward the end of March to monitor the spring phytoplankton bloom. OTN autumn 2026 newsletter: OTN's glider team recently completed an 85-day mission between Iceland and Greenland with a hydrophone-equipped Slocum glider.",
        "sensors": [
            sensor("animal telemetry", "Tracking units that detect tagged animals", "otn-gliders"),
            sensor("passive acoustic", "Hydrophone", "otn-newsletter-autumn-2026", "Autumn 2026 newsletter: hydrophone-equipped Slocum glider."),
        ],
        "applications": [
            "Animal tracking with mobile acoustic receivers",
            "North Atlantic right whale monitoring",
            "Oceanographic monitoring in Atlantic Canada and the Arctic",
        ],
        "notes": [
            "OTN gliders page: OTN's gliders have completed over 200 missions, travelling more than 189,654 km; from 2011 to the end of 2024 they were in the water for a combined 6,744 days.",
            "OTN Slocum gliders are primarily deployed in the Northwest Atlantic Ocean and have also worked in the Arctic and Pacific oceans (OTN gliders page).",
        ],
        "source_ids": ["otn-gliders", "otn-newsletter-spring-2026", "otn-newsletter-autumn-2026"],
        "affiliations": [aff("otn", "operator", "otn-gliders", None)],
    })
    p["provenance"]["gaps"] = ["depth rating", "endurance"]
    out.append(p)

    # OTN Wave Glider fleet
    p = blank_record("otn-wave-gliders", "OTN Wave Gliders", "USV", "Unknown",
                     collection="International", countries=["CA"])
    p.update({
        "model": "Wave Glider",
        "manufacturer": mnames.get("liquid-robotics"),
        "manufacturer_id": "liquid-robotics",
        "manufacturer_basis": "operator_page",
        "quantity": 3,
        "quantity_note": "OTN gliders page: OTN operates \"eleven Teledyne Webb Slocum gliders and three Liquid Robotics Wave Gliders\".",
        "status_basis": "No dated Wave Glider use confirmed. The OTN gliders page (checked 2026-12-24) describes OTN's Wave Gliders in the present tense; no dated Wave Glider mission was found.",
        "sensors": [sensor("acoustic modem", "Subsurface acoustic modem", "otn-gliders")],
        "applications": [
            "Remote offload of data from bottom-moored tracking stations",
            "Weather and sea-surface observations",
        ],
        "notes": ["OTN: Wave Gliders are solar and wave powered."],
        "source_ids": ["otn-gliders"],
        "affiliations": [aff("otn", "operator", "otn-gliders", None)],
    })
    p["provenance"]["gaps"] = ["dated use"]
    out.append(p)
    return out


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


def sitemap_text(text: str) -> str:
    marker_p = "  <url><loc>https://researchvessels.org/platform.html?id=rutgers-yuco</loc><lastmod>2026-12-07</lastmod></url>\n"
    block = ""
    for pid in STAGE4_IDS:
        loc = f"platform.html?id={pid}"
        if loc + "<" not in text:
            block += f"  <url><loc>https://researchvessels.org/{loc}</loc><lastmod>{TODAY}</lastmod></url>\n"
    if block:
        if marker_p in text:
            text = text.replace(marker_p, marker_p + block, 1)
        else:
            text = text.replace("</urlset>", block + "</urlset>", 1)
    marker_i = "  <url><loc>https://researchvessels.org/institution.html?id=uib</loc><lastmod>2026-12-07</lastmod></url>\n"
    block = ""
    for iid in STAGE4_INSTITUTIONS:
        loc = f"institution.html?id={iid}"
        if loc + "<" not in text:
            block += f"  <url><loc>https://researchvessels.org/{loc}</loc><lastmod>{TODAY}</lastmod></url>\n"
    if block:
        if marker_i in text:
            text = text.replace(marker_i, marker_i + block, 1)
        else:
            text = text.replace("</urlset>", block + "</urlset>", 1)
    return text


def apply(plat: dict, inst: dict, mfr: dict) -> dict:
    for src in sources_add():
        add_source(plat, src)
    have_i = {i["institution_id"] for i in inst["institutions"]}
    added_i = []
    for rec in institutions_add():
        if rec["institution_id"] not in have_i:
            inst["institutions"].append(copy.deepcopy(rec))
            have_i.add(rec["institution_id"])
            added_i.append(rec["institution_id"])
    by_index = {p["platform_id"]: i for i, p in enumerate(plat["platforms"])}
    added, replaced = [], []
    for rec in build_records(mfr):
        pid = rec["platform_id"]
        if pid in by_index:
            plat["platforms"][by_index[pid]] = rec
            replaced.append(pid)
        else:
            plat["platforms"].append(rec)
            by_index[pid] = len(plat["platforms"]) - 1
            added.append(pid)
    recompute_counts(inst["institutions"], plat["platforms"])
    plat["generated"] = TODAY
    note = plat.get("note") or ""
    extra_note = (
        " Schema 0.5-draft (2026-12-24, uncrewed Stage 1): added 7 fleet records for US gaps "
        "(Scripps Spray, APL-UW Seagliders, OOI gliders and OOI moored arrays) and Canada "
        "(C-PROOF gliders, OTN Slocum gliders and OTN Wave Gliders), collection International. "
        "See data/schema/Platform_Uncrewed_Stage_1_2026-12-24.md."
    )
    if "uncrewed Stage 1" not in note:
        plat["note"] = note.rstrip() + extra_note
    inst["generated"] = TODAY
    inote = inst.get("note") or ""
    iextra = " 2026-12-24 uncrewed Stage 1: added uw-apl, ooi, c-proof, dfo, otn."
    if "uncrewed Stage 1" not in inote:
        inst["note"] = inote.rstrip() + iextra
    return {
        "added_platforms": added,
        "replaced_platforms": replaced,
        "added_institutions": added_i,
        "n_platforms": len(plat["platforms"]),
        "n_institutions": len(inst["institutions"]),
        "n_sources": len(plat["sources"]),
    }


def value_source_errors(p: dict, sources: dict) -> list:
    errors = []
    pid = p["platform_id"]

    def need(sid, where):
        if not sid:
            errors.append(f"{pid} {where} has no source_id")
        elif sid not in sources:
            errors.append(f"{pid} {where} source_id {sid} is missing")

    for sid in p.get("source_ids") or []:
        need(sid, "source_ids")
    for a in p.get("affiliations") or []:
        need(a.get("source_id"), f"affiliation {a.get('institution_id')}/{a.get('role')}")
    for s in p.get("specs") or []:
        if s.get("value") is not None or s.get("comment"):
            need(s.get("source_id"), f"spec {s.get('label')}")
    for s in p.get("sensors") or []:
        need(s.get("source_id"), f"sensor {s.get('name')}")
    for e in p.get("data_endpoints") or []:
        need(e.get("source_id"), f"data_endpoint {e.get('label')}")
    d = p.get("depth_rating_m")
    if isinstance(d, dict) and d.get("value") is not None:
        need(d.get("source_id"), "depth_rating_m")
    e = p.get("endurance")
    if isinstance(e, dict):
        need(e.get("source_id"), "endurance")
    return errors


def validate(plat: dict, inst: dict, mfr: dict) -> list:
    errors = []
    mids = {m["manufacturer_id"] for m in mfr["manufacturers"]}
    by_id = {p["platform_id"]: p for p in plat["platforms"]}
    labels = plat.get("status_labels") or {}
    classes = set(plat.get("vehicle_classes") or [])
    kinds = set(plat.get("sensor_kinds") or [])
    iids = {i["institution_id"] for i in inst["institutions"]}
    roles = set((plat.get("affiliation_roles") or {}).keys())
    for pid in STAGE4_IDS:
        if pid not in by_id:
            errors.append(f"missing Stage 4 platform {pid}")
    for iid in STAGE4_INSTITUTIONS:
        if iid not in iids:
            errors.append(f"missing Stage 4 institution {iid}")
    core = None
    for p in plat["platforms"]:
        if p["platform_id"] == "noc-gliders":
            core = set(p.keys())
    for pid in STAGE4_IDS:
        p = by_id.get(pid)
        if not p:
            continue
        if core is not None and not core.issubset(set(p.keys())):
            errors.append(f"{pid} is missing core fields {sorted(core - set(p.keys()))}")
        if p.get("status") not in labels:
            errors.append(f"{pid} status {p.get('status')!r} not in status_labels")
        if p.get("status") == "Listed":
            errors.append(f"{pid} uses Listed")
        if p.get("platform_class") not in classes:
            errors.append(f"{pid} platform_class {p.get('platform_class')!r} not in vehicle_classes")
        if p.get("collection") != "International":
            errors.append(f"{pid} collection is not International")
        mid = p.get("manufacturer_id")
        if mid is not None and mid not in mids:
            errors.append(f"{pid} manufacturer_id {mid} is missing")
        for a in p.get("affiliations") or []:
            if a.get("institution_id") not in iids:
                errors.append(f"{pid} affiliation {a.get('institution_id')} is missing")
            if roles and a.get("role") not in roles:
                errors.append(f"{pid} affiliation role {a.get('role')} is not in affiliation_roles")
        for s in p.get("sensors") or []:
            if s.get("kind") not in kinds:
                errors.append(f"{pid} sensor kind {s.get('kind')!r} not in sensor_kinds")
        for d in p.get("distinct_from") or []:
            if d not in by_id:
                errors.append(f"{pid} distinct_from {d} does not exist")
        if not p.get("status_basis"):
            errors.append(f"{pid} has no status_basis")
        errors.extend(value_source_errors(p, plat["sources"]))
    for i in inst["institutions"]:
        if i.get("parent_id") and i["parent_id"] not in iids:
            errors.append(f"institution {i['institution_id']} parent missing")
        n = sum(1 for p in plat["platforms"] if any(a.get("institution_id") == i["institution_id"] for a in p.get("affiliations") or []))
        if i.get("platform_count_direct") != n:
            errors.append(f"institution {i['institution_id']} platform_count_direct {i.get('platform_count_direct')} != {n}")
    sm = SITEMAP_PATH.read_text(encoding="utf-8")
    for pid in STAGE4_IDS:
        if f"platform.html?id={pid}<" not in sm:
            errors.append(f"sitemap missing platform {pid}")
    for iid in STAGE4_INSTITUTIONS:
        if f"institution.html?id={iid}<" not in sm:
            errors.append(f"sitemap missing institution {iid}")
    return errors


def dash_scan(obj, path="$") -> list:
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


def outputs(plat, inst, sitemap) -> dict:
    return {
        PLAT_PATH: json_text(plat, True),
        INST_PATH: json_text(inst, True),
        ROOT / "data" / "platforms.js": js_text(PLAT_JS_HEADER, "window.RV_PLATFORMS=", plat),
        ROOT / "data" / "institutions.js": js_text(INST_JS_HEADER, "window.RV_INSTITUTIONS=", inst).rstrip("\n").rstrip(";") + "\n",
        SITEMAP_PATH: sitemap,
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--validate", action="store_true")
    ap.add_argument("--check", action="store_true", help="fail if re-applying would change any output file")
    args = ap.parse_args(argv)
    plat = load_json(PLAT_PATH)
    inst = load_json(INST_PATH)
    mfr = load_json(MFR_PATH)
    if args.validate:
        errs = validate(plat, inst, mfr)
        print(json.dumps({"ok": not errs, "errors": errs}, indent=1))
        return 0 if not errs else 1

    stats = apply(plat, inst, mfr)
    sitemap = sitemap_text(SITEMAP_PATH.read_text(encoding="utf-8"))
    files = outputs(plat, inst, sitemap)
    if args.check:
        stale = [str(p.relative_to(ROOT)) for p, t in files.items() if p.read_text(encoding="utf-8") != t]
        print(json.dumps({"ok": not stale, "stale": stale}, indent=1))
        return 0 if not stale else 1
    for p, t in files.items():
        p.write_text(t, encoding="utf-8")
    errs = validate(plat, inst, mfr)
    by_p = {p["platform_id"]: p for p in plat["platforms"]}
    dash_hits = []
    for pid in STAGE4_IDS:
        dash_hits.extend(dash_scan(by_p.get(pid), pid))
    for src in sources_add():
        dash_hits.extend(dash_scan(src, "source:" + src["source_id"]))
    for rec in institutions_add():
        dash_hits.extend(dash_scan(rec, "institution:" + rec["institution_id"]))
    stats["validate_errors"] = errs
    stats["em_en_dash_hits"] = dash_hits
    print(json.dumps(stats, indent=1))
    if dash_hits:
        print("em/en dash hits: " + ", ".join(dash_hits), file=sys.stderr)
        return 1
    return 0 if not errs else 1


if __name__ == "__main__":
    sys.exit(main())
