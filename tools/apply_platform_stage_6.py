#!/usr/bin/env python3
"""Apply uncrewed catalog Stage 4 (European and UK fleets) to the platform registry.

Adds 9 fleet records, one per operator and platform type, following the
noc-gliders and anfog-slocum fleet pattern, all in collection "International":
  voto-gliders, voto-sailbuoys, socib-gliders, plocan-gliders, ogs-gliders,
  geomar-gliders, cnrs-ping-gliders, imr-sounder-usvs, awi-paul-3000.
Adds 7 institution records: voto, socib, plocan, ogs, cnrs, ping, awi.
Reuses geomar and imr.

Writes data/platforms.json, data/institutions.json, their compact .js twins,
and sitemap.xml entries for the new platform and institution pages. Idempotent:
running it again replaces the same 9 records and does not duplicate sources,
institutions or sitemap entries.

The file platforms.json "generated" date stays 2026-12-24 so earlier apply
scripts that pin that date still match. New records use last_verified 2026-12-28.

  python3 tools/apply_platform_stage_6.py             apply and write
  python3 tools/apply_platform_stage_6.py --validate  check stored records
  python3 tools/apply_platform_stage_6.py --check     fail if re-applying would change any output file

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
GENERATED = "2026-12-24"
ACCESSED = "2026-12-28"
SITEMAP_DATE = "2026-12-28"

STAGE6_IDS = [
    "voto-gliders",
    "voto-sailbuoys",
    "socib-gliders",
    "plocan-gliders",
    "ogs-gliders",
    "geomar-gliders",
    "cnrs-ping-gliders",
    "imr-sounder-usvs",
    "awi-paul-3000",
]
STAGE6_INSTITUTIONS = ["voto", "socib", "plocan", "ogs", "cnrs", "ping", "awi"]

AUTONOMY = {
    "glider": (
        "supervised autonomous",
        "Underwater glider: follows a programmed path and is supervised from shore.",
    ),
    "USV": (
        "supervised autonomous",
        "Uncrewed surface vehicle: typically supervised from shore or a support ship.",
    ),
    "AUV": (
        "supervised autonomous",
        "Autonomous underwater vehicle: typically pre-programmed and supervised during the mission.",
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

NOTE_MARK = "uncrewed Stage 4"
NOTE_TEXT = (
    " Schema 0.5-draft (2026-12-28, uncrewed Stage 4): added 9 fleet records for European "
    "and UK gaps (VOTO gliders and sailbuoys, SOCIB gliders, PLOCAN gliders, OGS gliders, "
    "GEOMAR gliders, CNRS PING gliders, IMR Sounder USVs and AWI PAUL), collection International. "
    "See data/schema/Platform_Uncrewed_Stage_4_2026-12-27.md."
)
INST_NOTE = " 2026-12-28 uncrewed Stage 4: added voto, socib, plocan, ogs, cnrs, ping, awi."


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


def sources_add() -> list:
    return [
        src_rec(
            "voto-fleet-tech",
            "Fleet and Tech (Voice of the Ocean)",
            "https://voiceoftheocean.org/ocean-support/what-we-can-do/fleet-and-tech/",
            "Voice of the Ocean Foundation",
        ),
        src_rec(
            "voto-obs-fleet",
            "Fleet (VOTO Observations)",
            "https://observations.voiceoftheocean.org/fleet",
            "Voice of the Ocean Foundation",
            "data_service",
        ),
        src_rec(
            "voto-obs-stats",
            "Vital Statistics (VOTO Observations)",
            "https://observations.voiceoftheocean.org/stats",
            "Voice of the Ocean Foundation",
            "data_service",
        ),
        src_rec(
            "voto-obs-missions",
            "Missions (VOTO Observations)",
            "https://observations.voiceoftheocean.org/missions",
            "Voice of the Ocean Foundation",
            "data_service",
        ),
        src_rec(
            "voto-seaexplorer-200",
            "Voice of the Ocean's first SEAEXPLORER 200 shallow gliders delivered",
            "https://voiceoftheocean.org/voice-of-the-oceans-first-seaexplorer-200-shallow-gliders-delivered-built-for-shallow-seas-like-the-baltic-sea-by-alseamar/",
            "Voice of the Ocean Foundation",
            "news",
            published="2026-10-13",
        ),
        src_rec(
            "voto-erddap",
            "VOTO Observations ERDDAP",
            "https://erddap.observations.voiceoftheocean.org/erddap/index.html",
            "Voice of the Ocean Foundation",
            "data_service",
        ),
        src_rec(
            "voto-sb2121",
            "SB2121 (VOTO Observations)",
            "https://observations.voiceoftheocean.org/fleet/SB2121",
            "Voice of the Ocean Foundation",
            "data_service",
        ),
        src_rec(
            "voto-sb2017",
            "SB2017 (VOTO Observations)",
            "https://observations.voiceoftheocean.org/fleet/SB2017",
            "Voice of the Ocean Foundation",
            "data_service",
        ),
        src_rec(
            "socib-glider-access",
            "Access to the Glider Fleet (SOCIB)",
            "https://www.socib.es/en/what-we-do/access/access-to-the-glider-fleet",
            "SOCIB",
        ),
        src_rec(
            "socib-memoria-2024",
            "Memoria Anual 2024 (SOCIB)",
            "https://www.socib.es/media/filer_public/8f/46/8f46a13b-fc6e-4415-a77a-421e1cbf9f52/memoria_anual_socib_2024_20_de_noviembre_2025_okdocx.pdf",
            "SOCIB",
            "official",
            published="2025-11-20",
            note="Approved by the SOCIB Board on 20 November 2025. Reports 7 active gliders in 2024.",
        ),
        src_rec(
            "socib-new-capabilities-2026",
            "Nuevas capacidades para la observacion del oceano (SOCIB brochure)",
            "https://apps.socib.es/repositorio-institucional/en/publications/nuevas-capacidades-para-la-observacion-del-oceano",
            "SOCIB",
            "official",
            published="2026-05-21",
        ),
        src_rec(
            "socib-thredds-sdeep01-2026",
            "SOCIB THREDDS catalog: sdeep01 L2 2026",
            "https://thredds.socib.es/thredds/catalog/auv/glider/sdeep01-scb_sldeep001/L2/2026/catalog.html",
            "SOCIB",
            "data_service",
        ),
        src_rec(
            "plocan-vehicles",
            "PLOCAN Data Portal: all vehicles",
            "http://obsplatforms.plocan.eu/vehicle/all/",
            "PLOCAN",
            "data_service",
        ),
        src_rec(
            "plocan-missions",
            "PLOCAN Data Portal: all missions",
            "http://obsplatforms.plocan.eu/vehicle/all/mission/all/",
            "PLOCAN",
            "data_service",
        ),
        src_rec(
            "plocan-p402",
            "PLOCAN Data Portal: glider P402",
            "http://obsplatforms.plocan.eu/vehicle/465/",
            "PLOCAN",
            "data_service",
        ),
        src_rec(
            "ogs-gliders",
            "Gliders (OGS, Argo Italy)",
            "https://argo.ogs.it/glider/?lang=en",
            "OGS",
        ),
        src_rec(
            "ogs-glider-history",
            "Glider Mission History (OGS)",
            "https://argo.ogs.it/glider/history.php",
            "OGS",
        ),
        src_rec(
            "geomar-gliders",
            "Autonomous Gliders (GEOMAR Physical Oceanography)",
            "https://www.geomar.de/en/research/fb1/fb1-po/observing-systems/glider",
            "GEOMAR Helmholtz Centre for Ocean Research Kiel",
        ),
        src_rec(
            "msm142-weekly-06",
            "MSM142 6th Weekly Report (27 April 2026 to 3 May 2026)",
            "https://www.ldf.uni-hamburg.de/en/merian/wochenberichte/wochenberichte-merian/msm141-2-bis-msm150/merian-142-weeklyreport-06.pdf",
            "Leitstelle Deutsche Forschungsschiffe",
            "official",
        ),
        src_rec(
            "msm142-weekly-04",
            "MSM142 4th Weekly Report (13 April 2026 to 19 April 2026)",
            "https://www.ldf.uni-hamburg.de/en/merian/wochenberichte/wochenberichte-merian/msm141-2-bis-msm150/merian-142-weeklyreport-04.pdf",
            "Leitstelle Deutsche Forschungsschiffe",
            "official",
        ),
        src_rec(
            "msm142-cruise-report",
            "Submesoscale Experiment Analysing the North Atlantic Spring Bloom in the Labrador Sea, Cruise No. MSM142",
            "https://oceanrep.geomar.de/id/eprint/64751/",
            "GEOMAR Helmholtz Centre for Ocean Research Kiel",
            "official",
            note="DOI 10.48433/cr_msm142. Cruise 27 March 2026 to 11 May 2026.",
        ),
        src_rec(
            "ir-ilico-ping",
            "GLIDERS: PING, Parc instrumental national GLIDERS (IR ILICO)",
            "https://www.ir-ilico.fr/?GLIDERS_Presentation=&lang=en",
            "IR ILICO",
        ),
        src_rec(
            "cnrs-png",
            "PNG, Parc National Glider (CNRS Terre et Univers)",
            "https://www.insu.cnrs.fr/fr/png-parc-national-glider",
            "CNRS",
        ),
        src_rec(
            "cnrs-biolumops-2025",
            "BIOLUMOPS: underwater gliders mapping bioluminescence in the Mediterranean",
            "https://www.bretagne-pays-de-la-loire.cnrs.fr/fr/cnrsinfo/biolumops-des-planeurs-sous-marins-pour-cartographier-la-bioluminescence-en-mediterranee",
            "CNRS",
            "news",
            published="2025-05-07",
        ),
        src_rec(
            "cnrs-mission6-2026",
            "A first fleet of 10 gliders deployed for Mediterranean marine ecosystem exploration by CNRS",
            "https://www.insu.cnrs.fr/fr/cnrsinfo/une-premiere-flotte-de-10-gliders-deployes-pour-lexploration-des-ecosystemes-marins",
            "CNRS Terre et Univers",
            "news",
            published="2026-06-30",
            note="Mission 6 deployment on 17 June 2026. ALSEAMAR is named as the industrial contractor. Not used as PING fleet activity.",
        ),
        src_rec(
            "oceangliders-data",
            "OceanGliders data management",
            "https://oceangliders.github.io/data/",
            "OceanGliders",
            "data_service",
            note="OceanGliders data page. Used with IR ILICO and CNRS pages because the GDAC deployment metadata files are published at ftp URLs, which the site URL checker does not keep as links.",
        ),
        src_rec(
            "imr-drones",
            "Drones and new technology in marine research (Institute of Marine Research)",
            "https://www.hi.no/en/hi/temasider/satsinger/droner-og-ny-teknologi-i-havforskningen",
            "Institute of Marine Research",
            published="2023-10-20",
        ),
        src_rec(
            "imr-cruises-2025",
            "Report on cruises and data stations 2025",
            "https://www.hi.no/en/hi/nettrapporter/rapport-fra-havforskningen-en-2026-66",
            "Institute of Marine Research",
            "official",
            published="2026-11-18",
        ),
        src_rec(
            "imr-herring-usv-2025",
            "Norwegian spring-spawning herring wintering area survey 2025 with F/F Johan Hjort and USV Frida",
            "https://www.hi.no/en/hi/nettrapporter/toktrapport-2026-4",
            "Institute of Marine Research",
            "official",
            published="2026-01-28",
        ),
        src_rec(
            "awi-paul",
            "Mobile pelagic systems (AWI)",
            "https://www.awi.de/en/science/biosciences/deep-sea-ecology-and-technology/technology/mobile-pelagic-systems.html",
            "Alfred Wegener Institute",
        ),
        src_rec(
            "awi-ps155-report",
            "The Expedition PS155 of the Research Vessel POLARSTERN to the Greenland Sea and the Fram Strait in 2026",
            "https://epic.awi.de/id/eprint/61062/",
            "Alfred Wegener Institute",
            "official",
            note="Berichte zur Polar- und Meeresforschung 815. DOI 10.57738/BzPM_0815_2026.",
        ),
        src_rec(
            "pangaea-ps155",
            "PANGAEA expedition events: PS155",
            "https://www.pangaea.de/expeditions/events/PS155",
            "PANGAEA",
            "data_service",
        ),
    ]


def institutions_add() -> list:
    return [
        {
            "institution_id": "voto",
            "name": "Voice of the Ocean Foundation",
            "short_name": "VOTO",
            "parent_id": None,
            "type": "research_institute",
            "country": "SE",
            "url": "https://voiceoftheocean.org/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["VOTO", "Voice of the Ocean"],
            "vessel_operator_match": [],
            "status": None,
            "note": "Operates SeaExplorer gliders and Sailbuoy surface vehicles in the Baltic Sea. No ROR lookup was done for this stage.",
            "source_ids": ["voto-fleet-tech", "voto-obs-fleet"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
        {
            "institution_id": "socib",
            "name": "Balearic Islands Coastal Observing and Forecasting System",
            "short_name": "SOCIB",
            "parent_id": None,
            "type": "research_institute",
            "country": "ES",
            "url": "https://www.socib.es/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["SOCIB", "Sistema de Observacion Costero de las Illes Balears"],
            "vessel_operator_match": [],
            "status": None,
            "note": "Operates a glider fleet in the western Mediterranean. No ROR lookup was done for this stage.",
            "source_ids": ["socib-glider-access", "socib-memoria-2024"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
        {
            "institution_id": "plocan",
            "name": "Oceanic Platform of the Canary Islands",
            "short_name": "PLOCAN",
            "parent_id": None,
            "type": "national_facility",
            "country": "ES",
            "url": "https://plocan.eu/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["PLOCAN", "Plataforma Oceanica de Canarias"],
            "vessel_operator_match": [],
            "status": None,
            "note": "Publishes its glider and USV fleet on the PLOCAN Data Portal. No ROR lookup was done for this stage.",
            "source_ids": ["plocan-vehicles"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
        {
            "institution_id": "ogs",
            "name": "National Institute of Oceanography and Applied Geophysics",
            "short_name": "OGS",
            "parent_id": None,
            "type": "research_institute",
            "country": "IT",
            "url": "https://www.ogs.it/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["OGS", "Istituto Nazionale di Oceanografia e di Geofisica Sperimentale"],
            "vessel_operator_match": [],
            "status": None,
            "note": "Operates SeaGlider and Slocum gliders. The glider pages are hosted with Argo Italy. No ROR lookup was done for this stage.",
            "source_ids": ["ogs-gliders"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
        {
            "institution_id": "cnrs",
            "name": "French National Centre for Scientific Research",
            "short_name": "CNRS",
            "parent_id": None,
            "type": "research_institute",
            "country": "FR",
            "url": "https://www.cnrs.fr/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["CNRS", "Centre National de la Recherche Scientifique"],
            "vessel_operator_match": [],
            "status": None,
            "note": "Tutelle of the national glider park. No ROR lookup was done for this stage.",
            "source_ids": ["cnrs-png"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
        {
            "institution_id": "ping",
            "name": "National Glider Instrument Park (PING)",
            "short_name": "PING",
            "parent_id": "cnrs",
            "type": "national_facility",
            "country": "FR",
            "url": "https://www.ir-ilico.fr/?GLIDERS_Presentation=&lang=en",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["PING", "Parc instrumental national GLIDERS", "PNG", "Parc National Glider"],
            "vessel_operator_match": [],
            "status": None,
            "note": "IR ILICO describes PING as a park of gliders held across CEFREM, LOV, MIO and LOCEAN. CNRS INSU also uses the name Parc National Glider. No ROR lookup was done for this stage.",
            "source_ids": ["ir-ilico-ping", "cnrs-png"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        },
        {
            "institution_id": "awi",
            "name": "Alfred Wegener Institute, Helmholtz Centre for Polar and Marine Research",
            "short_name": "AWI",
            "parent_id": None,
            "type": "research_institute",
            "country": "DE",
            "url": "https://www.awi.de/",
            "ror_id": None,
            "contact_url": None,
            "aliases": ["AWI", "Alfred Wegener Institute"],
            "vessel_operator_match": [],
            "status": None,
            "note": "Operates the AUV PAUL. No ROR lookup was done for this stage.",
            "source_ids": ["awi-paul"],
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
            "verified_by": "Grok Bot (uncrewed catalog Stage 4 research from public operator pages and dated mission reports); not checked by the operator.",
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

    p = blank_record("voto-gliders", "VOTO SeaExplorer gliders", "glider", "Active",
                     collection="International", countries=["SE"])
    p.update({
        "model": "SeaExplorer",
        "manufacturer": mnames.get("alseamar"),
        "manufacturer_id": "alseamar",
        "manufacturer_basis": "operator_page",
        "quantity": 19,
        "quantity_note": "VOTO Observations fleet list and stats page, checked 2026-12-28: 19 gliders (SEA044, SEA045, SEA055, SEA056, SEA061, SEA063, SEA066, SEA067, SEA068, SEA069, SEA070, SEA076, SEA077, SEA078, SEA079, SHW001, SHW002, SHW003, SHW004). The Fleet and Tech page says a fleet of 18 ALSEAMAR SeaExplorer gliders. The listed fleet count is stored.",
        "status_date": "2026-12-22",
        "status_basis": "VOTO Observations missions page, checked 2026-12-28: SEA069 mission M73 started 2026-12-22 in the Eastern Gotland Basin; SEA079 M52 started 2026-12-15; SEA055 M112 started 2026-12-07; SHW003 M16 started 2026-12-06. Stats page: in 2026 a glider was deployed 99.7 percent of the time.",
        "sensors": [
            sensor("CTD", "Temperature, salinity and pressure", "voto-fleet-tech"),
            sensor("oxygen", "Dissolved oxygen", "voto-fleet-tech"),
            sensor("fluorometer", "Chlorophyll fluorescence", "voto-fleet-tech"),
            sensor("ADCP", "Currents", "voto-fleet-tech", "Fleet and Tech page lists currents among the measurements."),
        ],
        "applications": [
            "Sustained observing of the Baltic Sea and nearby seas",
            "SAMBA basin missions",
        ],
        "data_endpoints": [
            {"type": "erddap", "label": "VOTO Observations ERDDAP", "url": "https://erddap.observations.voiceoftheocean.org/erddap/index.html", "source_id": "voto-erddap"},
        ],
        "notes": [
            "Fleet and Tech page: SeaExplorer 1000 has a depth range of 1000 m. SeaExplorer 200, rated to 200 m, is being phased in. The 13 October 2026 VOTO news says the first order of five SEAEXPLORER 200 gliders was completed, with the first delivered in November 2025.",
            "The fleet includes both SEA units and SHW shallow units.",
        ],
        "source_ids": ["voto-fleet-tech", "voto-obs-fleet", "voto-obs-stats", "voto-obs-missions", "voto-seaexplorer-200", "voto-erddap"],
        "affiliations": [aff("voto", "operator", "voto-obs-fleet", "VOTO Observations publishes the fleet and missions as its own.")],
    })
    p["provenance"]["gaps"] = ["ownership", "depth rating"]
    out.append(p)

    p = blank_record("voto-sailbuoys", "VOTO Sailbuoys", "USV", "Unknown",
                     collection="International", countries=["SE"])
    p.update({
        "model": "Sailbuoy",
        "manufacturer": "Offshore Sensing",
        "manufacturer_basis": "operator_page",
        "quantity": 4,
        "quantity_note": "VOTO Observations stats page: 4 sailbuoys. Fleet list: SB2016, SB2017, SB2120 and SB2121.",
        "status_basis": "No dated Sailbuoy use within about 12 months of 2026-12-28. SB2121 mission 2 started 2025-09-05 and lasted 20 days. SB2017 mission 7 started 2025-07-04 and lasted 24 days. The Fleet and Tech page describes Sailbuoys in the present tense.",
        "applications": ["Surface observations in the Baltic Sea"],
        "notes": [
            "Fleet and Tech page: VOTO uses wind and solar powered Sailbuoys developed by Offshore Sensing, and also names C-star from OSHEN. The Observations fleet list names the four units as Sailbuoys.",
        ],
        "source_ids": ["voto-fleet-tech", "voto-obs-fleet", "voto-obs-stats", "voto-sb2121", "voto-sb2017"],
        "affiliations": [aff("voto", "operator", "voto-obs-fleet", None)],
    })
    p["provenance"]["gaps"] = ["dated use", "ownership"]
    out.append(p)

    p = blank_record("socib-gliders", "SOCIB gliders", "glider", "Active",
                     collection="International", countries=["ES"])
    p.update({
        "quantity": None,
        "quantity_note": "SOCIB Memoria Anual 2024 reports 7 active gliders in 2024. A SOCIB brochure dated 21 May 2026 says four gliders were added. No later page states a current fleet total, so quantity is null.",
        "status_date": "2026-10-06",
        "status_basis": "SOCIB THREDDS catalog for sdeep01, checked 2026-12-28: L2 deployments dep0050 dated 2026-02-18, dep0051 dated 2026-06-03 and dep0052 dated 2026-10-06.",
        "sensors": [
            sensor("CTD", "Temperature and conductivity", "socib-memoria-2024"),
            sensor("fluorometer", "Fluorescence and chlorophyll", "socib-memoria-2024"),
            sensor("oxygen", "Oxygen", "socib-memoria-2024"),
            sensor("turbidity", "Turbidity", "socib-memoria-2024"),
        ],
        "applications": [
            "Western Mediterranean and Balearic Sea observing",
            "Competitive access missions",
        ],
        "data_endpoints": [
            {"type": "thredds", "label": "SOCIB THREDDS glider catalog, sdeep01 L2 2026", "url": "https://thredds.socib.es/thredds/catalog/auv/glider/sdeep01-scb_sldeep001/L2/2026/catalog.html", "source_id": "socib-thredds-sdeep01-2026"},
        ],
        "notes": [
            "Memoria Anual 2024: gliders measure essential ocean variables from the surface to depths of up to 1000 m. That figure is an operating depth, not stored as a depth rating.",
            "The 21 May 2026 brochure says the new equipment was acquired with support from the Ministry of Science, Innovation and Universities, MCIN/AEI, and the European Union NextGenerationEU recovery plan, with partial SOCIB cofunding on one action.",
        ],
        "source_ids": ["socib-glider-access", "socib-memoria-2024", "socib-new-capabilities-2026", "socib-thredds-sdeep01-2026"],
        "affiliations": [aff("socib", "operator", "socib-memoria-2024", "The 2024 annual report describes the glider facility as a SOCIB observing installation.")],
    })
    p["provenance"]["gaps"] = ["fleet size", "depth rating", "manufacturer"]
    out.append(p)

    p = blank_record("plocan-gliders", "PLOCAN gliders", "glider", "Active",
                     collection="International", countries=["ES"])
    p.update({
        "model": None,
        "model_note": "PLOCAN Data Portal lists Slocum Deep G2 and G3, SeaGlider M1, and Sea Explorer units.",
        "quantity": 8,
        "quantity_note": "PLOCAN Data Portal vehicle list, checked 2026-12-28: P201, P202, P203, P301, P302, P401, P402 and P403. States on that date: P201, P301 and P401 out of service; P402 on mission; the others in lab.",
        "status_date": "2026-10-27",
        "status_basis": "PLOCAN mission list, checked 2026-12-28: ATLAS2026_1 with P402 ran from 2026-10-06 to 2026-10-27; P403_SAT started 2026-06-17; EMA-AZORES2026_1 started 2026-06-11; ESTOC2026_1 ran from 2026-02-24 to 2026-03-17. The vehicle list on the same date shows P402 as On mission.",
        "sensors": [sensor("CTD", "CTD", "plocan-p402", "P402 page lists CTD, dissolved oxygen and fluorometer sensors.")],
        "applications": ["ESTOC time series", "Canary Islands and regional glider missions"],
        "notes": [
            "PLOCAN USVs are not included in this record. The mission list shows the last Wave Glider mission ending in 2022, and the vehicle list marks WG PLOCAN out of service.",
            "P402 owner is listed as PLOCAN. Manufacturer on the P402 page is ALSEAMAR-ALCEN. Other units have different manufacturers, so the fleet manufacturer is left blank.",
        ],
        "source_ids": ["plocan-vehicles", "plocan-missions", "plocan-p402"],
        "affiliations": [aff("plocan", "operator", "plocan-vehicles", "The PLOCAN Data Portal lists the gliders as PLOCAN vehicles.")],
    })
    p["provenance"]["gaps"] = ["depth rating", "manufacturer"]
    out.append(p)

    p = blank_record("ogs-gliders", "OGS gliders", "glider", "Active",
                     collection="International", countries=["IT"])
    p.update({
        "quantity": 7,
        "quantity_note": "OGS real-time glider list, checked 2026-12-28: SeaGlider Amerigo SG554, SeaGlider Marco SG661, Slocum Galileo 402, Slocum Leonardo 403, SeaGlider Atena SGX 268, SeaGlider Diana SGX 269 and SeaGlider Venere SGX 270.",
        "status_date": "2026-09-11",
        "status_basis": "OGS glider mission history: Seaglider Diana SG269 deployed for DEEP-IMPACT from 7 to 11 September 2026 in the Ionian Sea. Diana and Venere also flew Convex 26 missions from 1 to 23 March 2026 in the Southern Adriatic.",
        "applications": [
            "Southern Adriatic convection monitoring",
            "Mediterranean and Antarctic glider missions",
        ],
        "notes": [
            "OGS glider page: OGS gliders are part of the European glider infrastructure designed by GROOM. Slocum and SeaGlider types are both listed.",
            "History page: the first OGS glider, TRIESTE-1, was lost south of Cyprus in December 2009 and is not counted in the current list of 7.",
        ],
        "source_ids": ["ogs-gliders", "ogs-glider-history"],
        "affiliations": [aff("ogs", "operator", "ogs-gliders", "The OGS glider page describes the units as OGS gliders.")],
    })
    p["provenance"]["gaps"] = ["depth rating", "manufacturer"]
    out.append(p)

    p = blank_record("geomar-gliders", "GEOMAR gliders", "glider", "Active",
                     collection="International", countries=["DE"])
    p.update({
        "model": "Slocum",
        "manufacturer": mnames.get("teledyne"),
        "manufacturer_id": "teledyne",
        "manufacturer_basis": "operator_page",
        "quantity": None,
        "quantity_note": "The MSM142 cruise report names four GEOMAR Slocum gliders used on that cruise: ifm13, ifm14, ifm15 and ifm16. That is a cruise subset, not a stated current fleet size, so quantity is null.",
        "status_date": "2026-04-16",
        "status_basis": "MSM142 cruise report: four GEOMAR Slocum gliders were deployed on 3 April 2026 and recovered on 15 and 16 April 2026. The MSM142 6th weekly report says four GEOMAR operated gliders surveyed an anticyclonic eddy and collected 1,313 profiles over 13 days. The 4th weekly report records recovery of two GEOMAR gliders.",
        "sensors": [
            sensor("other", "SUNA nitrate sensor on ifm13", "msm142-cruise-report"),
            sensor("other", "UVP on ifm14", "msm142-cruise-report", "Cruise report names a UVP on ifm14."),
            sensor("irradiance", "OCR504I multispectral radiometer on ifm15", "msm142-cruise-report"),
            sensor("turbulence", "MicroRider microstructure probe on ifm16", "msm142-cruise-report"),
        ],
        "applications": ["Labrador Sea spring bloom and eddy process studies", "Physical and biogeochemical profiling"],
        "notes": [
            "GEOMAR glider page: deployments can last several months and cover up to 3000 km. The page points to GEOMAR Gliderweb for currently active gliders.",
            "This fleet record is distinct from the GEOMAR AUV and ROV records already in the registry.",
        ],
        "distinct_from": ["geomar-abyss", "geomar-anton-luise"],
        "source_ids": ["geomar-gliders", "msm142-weekly-06", "msm142-weekly-04", "msm142-cruise-report"],
        "affiliations": [aff("geomar", "operator", "msm142-weekly-06", "The MSM142 weekly report says the four gliders were operated by GEOMAR.")],
    })
    p["provenance"]["gaps"] = ["fleet size", "depth rating"]
    out.append(p)

    p = blank_record("cnrs-ping-gliders", "CNRS PING gliders", "glider", "Active",
                     collection="International", countries=["FR"])
    p.update({
        "aliases": ["Parc instrumental national GLIDERS", "Parc National Glider"],
        "quantity": None,
        "quantity_note": "IR ILICO describes PING as an evolving park of about ten gliders. That is not a firm unit count, so quantity is null.",
        "status_date": "2026-11-16",
        "status_basis": "OceanGliders GDAC deployment metadata, checked 2026-12-30, records 2026 glider deployments whose institution fields CEFREM, OSU STAMAR and LOCEAN match the PING laboratories listed by IR ILICO. A sea002 CEFREM Goflux deployment in the Gulf of Lion started 2026-11-16. IR ILICO lists CEFREM/OMP, LOV/STAMAR, MIO/PYTHEAS and LOCEAN as the PING laboratories. CNRS INSU news of 2026-06-30 reports the 17 June 2026 Mission 6 deployment from Villefranche-sur-Mer; the GDAC metadata for that deployment gives institution OSU STAMAR. High confidence.",
        "sensors": [
            sensor("CTD", "CTD", "cnrs-png"),
            sensor("oxygen", "Dissolved oxygen", "cnrs-png"),
            sensor("fluorometer", "Fluorometer", "cnrs-png"),
            sensor("ADCP", "Acoustic Doppler current profiler", "cnrs-png"),
        ],
        "applications": ["French national observing services, including SNO MOOSE", "Research missions of the member laboratories"],
        "notes": [
            "IR ILICO: PING gliders and sensors are held across CEFREM/OMP, LOV, MIO/PYTHEAS and LOCEAN. The park was created in 2024 and labelled on 1 September 2024.",
            "CNRS INSU page: the Parc National Glider makes a glider park available to the scientific community. Gliders can dive to 1000 m. That figure is an operating depth, not stored as a depth rating.",
        ],
        "source_ids": ["ir-ilico-ping", "cnrs-png", "cnrs-biolumops-2025", "cnrs-mission6-2026", "oceangliders-data"],
        "affiliations": [
            aff("ping", "operator", "ir-ilico-ping", "IR ILICO describes PING as the national glider instrument park."),
            aff("cnrs", "owner", "cnrs-png", "The CNRS INSU page lists CNRS as the supervising body of the Parc National Glider."),
        ],
    })
    p["provenance"]["last_verified"] = "2026-12-30"
    p["provenance"]["gaps"] = ["fleet size", "depth rating"]
    out.append(p)

    p = blank_record("imr-sounder-usvs", "IMR Sounder USVs", "USV", "Active",
                     collection="International", countries=["NO"])
    p.update({
        "aliases": ["Sounder", "USV Frida", "USV Frigg"],
        "distinct_from": ["imr-frigg", "imr-kayak-drone"],
        "model": "Sounder",
        "manufacturer": "Kongsberg Discovery",
        "manufacturer_basis": "operator_page",
        "quantity": 2,
        "quantity_note": "IMR drones page: IMR bought two USVs from Kongsberg Discovery, named Sounder. The page was published 20 October 2023 and said the USVs were due for delivery that autumn.",
        "status_date": "2025-12-22",
        "status_basis": "IMR cruise report Toktrapport 2026-4, published 28 January 2026: USV Frida surveyed Norwegian spring-spawning herring with Johan Hjort from 15 to 22 December 2025. IMR Report on cruises and data stations 2025, published 18 November 2026, lists USV cruises 2025302003 from 2 to 8 December 2025 and 2025302004 from 15 to 19 December 2025.",
        "sensors": [sensor("echosounder", "Scientific echo sounders", "imr-drones", "IMR: the Sounder is equipped with scientific echo sounders. The herring cruise report names Simrad EK80 frequencies on USV Frida.")],
        "applications": ["Acoustic surveys of sprat and herring", "Comparison with research vessel acoustics"],
        "notes": [
            "This record is the Kongsberg Sounder USV fleet. It is distinct from the IMR Slocum glider named Frigg and from the IMR kayak drone.",
            "The herring cruise report says USV Frigg is the same USV type as USV Frida. The 2023 IMR page names the purchased USVs Sounder and does not use the names Frida or Frigg.",
            "IMR says the Sounder can be piloted from a remote control room. The herring report says USV Frida was remotely steered from the IMR operations centre in Bergen.",
        ],
        "source_ids": ["imr-drones", "imr-cruises-2025", "imr-herring-usv-2025"],
        "affiliations": [aff("imr", "operator", "imr-drones", "IMR says it bought the two Sounder USVs.")],
    })
    p["provenance"]["gaps"] = ["ownership", "endurance"]
    out.append(p)

    p = blank_record("awi-paul-3000", "AWI PAUL", "AUV", "Active",
                     collection="International", countries=["DE"])
    p.update({
        "aliases": ["PAUL", "PAUL 3000", "Polar Autonomous Underwater Laboratory"],
        "model": "BF-21",
        "manufacturer": "Bluefin Robotics",
        "manufacturer_basis": "operator_page",
        "quantity": 1,
        "quantity_note": "AWI mobile pelagic systems page describes one vehicle, PAUL. The page also mentions a smaller AUV named SARI, which is not included in this record.",
        "depth_rating_m": {"value": 3000, "unit": "m", "basis": "operator_published_class_level", "source_id": "awi-paul", "comment": None, "kind": "rated"},
        "status_date": "2026-07-30",
        "status_basis": "PANGAEA PS155 event list: Polar Autonomous Underwater Laboratory deployments include PS155_15-4 on 2026-07-20, PS155_20-22 on 2026-07-23, PS155_31-1 on 2026-07-29 and PS155_37-2 on 2026-07-30. The PS155 expedition report is catalogued by AWI as EPIC record 61062.",
        "specs": [
            spec("Length", 4.5, "m", "awi-paul", "length"),
            spec("Diameter", 0.53, "m", "awi-paul", "diameter", "AWI page: diameter 53 cm."),
            spec("Weight in air", 500, "kg", "awi-paul", None, "AWI: ca. 500 kg, depending on payload."),
        ],
        "sensors": [
            sensor("CTD", "CTD", "awi-paul"),
            sensor("ADCP", "ADCP", "awi-paul"),
            sensor("turbulence", "Microstructure probe", "awi-paul"),
            sensor("nitrate", "Nitrate sensor", "awi-paul"),
            sensor("fluorometer", "Chlorophyll a and CDOM fluorometer", "awi-paul"),
            sensor("PAR", "PAR light sensor", "awi-paul"),
            sensor("oxygen", "Oxygen sensor", "awi-paul"),
        ],
        "applications": ["Under ice and near seabed surveys", "Polarstern expeditions"],
        "notes": [
            "AWI: average speed 3 to 4 kn, mission duration 4 to 8 h depending on payload. Manufacturer Bluefin Robotics, vehicle type BF-21.",
            "Bluefin Robotics is not in the manufacturer list, so manufacturer_id is null and the operator page name is stored as free text.",
        ],
        "survey_speed_kn": None,
        "source_ids": ["awi-paul", "awi-ps155-report", "pangaea-ps155"],
        "affiliations": [aff("awi", "operator", "awi-paul", "The AWI technology page describes PAUL as the AWI vehicle.")],
    })
    p["provenance"]["gaps"] = ["ownership"]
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
    marker_p = "  <url><loc>https://researchvessels.org/platform.html?id=otn-wave-gliders</loc><lastmod>2026-12-24</lastmod></url>\n"
    block = ""
    for pid in STAGE6_IDS:
        loc = f"platform.html?id={pid}"
        if loc + "<" not in text:
            block += f"  <url><loc>https://researchvessels.org/{loc}</loc><lastmod>{SITEMAP_DATE}</lastmod></url>\n"
    if block:
        if marker_p in text:
            text = text.replace(marker_p, marker_p + block, 1)
        else:
            text = text.replace("</urlset>", block + "</urlset>", 1)
    marker_i = "  <url><loc>https://researchvessels.org/institution.html?id=otn</loc><lastmod>2026-12-24</lastmod></url>\n"
    block = ""
    for iid in STAGE6_INSTITUTIONS:
        loc = f"institution.html?id={iid}"
        if loc + "<" not in text:
            block += f"  <url><loc>https://researchvessels.org/{loc}</loc><lastmod>{SITEMAP_DATE}</lastmod></url>\n"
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
    plat["generated"] = GENERATED
    note = plat.get("note") or ""
    if NOTE_MARK not in note:
        plat["note"] = note.rstrip() + NOTE_TEXT
    inst["generated"] = GENERATED
    inote = inst.get("note") or ""
    if NOTE_MARK not in inote:
        inst["note"] = inote.rstrip() + INST_NOTE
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
    for pid in STAGE6_IDS:
        if pid not in by_id:
            errors.append(f"missing Stage 4 platform {pid}")
    for iid in STAGE6_INSTITUTIONS:
        if iid not in iids:
            errors.append(f"missing Stage 4 institution {iid}")
    core = None
    for p in plat["platforms"]:
        if p["platform_id"] == "noc-gliders":
            core = set(p.keys())
    for pid in STAGE6_IDS:
        p = by_id.get(pid)
        if not p:
            continue
        if core is not None and not core.issubset(set(p.keys())):
            errors.append(f"{pid} is missing core fields {sorted(core - set(p.keys()))}")
        if p.get("status") not in labels:
            errors.append(f"{pid} status {p.get('status')!r} not in status_labels")
        if p.get("status") == "Listed":
            errors.append(f"{pid} uses Listed")
        if p.get("status") == "Active" and not p.get("status_date"):
            errors.append(f"{pid} Active without status_date")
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
        if p.get("contacts"):
            errors.append(f"{pid} stores contacts")
        errors.extend(value_source_errors(p, plat["sources"]))
    ping = next((i for i in inst["institutions"] if i["institution_id"] == "ping"), None)
    if ping and ping.get("parent_id") != "cnrs":
        errors.append("ping parent_id is not cnrs")
    for i in inst["institutions"]:
        if i.get("parent_id") and i["parent_id"] not in iids:
            errors.append(f"institution {i['institution_id']} parent missing")
        n = sum(1 for p in plat["platforms"] if any(a.get("institution_id") == i["institution_id"] for a in p.get("affiliations") or []))
        if i.get("platform_count_direct") != n:
            errors.append(f"institution {i['institution_id']} platform_count_direct {i.get('platform_count_direct')} != {n}")
    sm = SITEMAP_PATH.read_text(encoding="utf-8")
    for pid in STAGE6_IDS:
        if f"platform.html?id={pid}<" not in sm:
            errors.append(f"sitemap missing platform {pid}")
    for iid in STAGE6_INSTITUTIONS:
        if f"institution.html?id={iid}<" not in sm:
            errors.append(f"sitemap missing institution {iid}")
    if NOTE_MARK not in (plat.get("note") or ""):
        errors.append("platforms note lacks the uncrewed Stage 4 sentence")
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
    for pid in STAGE6_IDS:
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
