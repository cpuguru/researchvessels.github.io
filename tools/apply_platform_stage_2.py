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


def ensure_source_id(p: dict, sid: str) -> None:
    ids = p.setdefault("source_ids", [])
    if sid not in ids:
        ids.append(sid)


def src_rec(sid: str, title: str, url: str, publisher: str, stype: str = "operator_page", published=None, note=None, accessed=None) -> dict:
    rec = {
        "source_id": sid,
        "title": title,
        "url": url,
        "publisher": publisher,
        "source_type": stype,
        "published": published,
        "accessed": ACCESSED if accessed is None else accessed,
    }
    if note:
        rec["note"] = note
    return rec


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
        src_rec("soi-subastian-guam", "One step closer to the seafloor: new underwater robotic vehicle tested off Guam", "https://schmidtocean.org/one-step-closer-seafloor-new-underwater-robotic-vehicle-tested-guam/", "Schmidt Ocean Institute", published="2016-08-23"),
        src_rec("marum-mebo70", "MARUM-MeBo70 drill rig", "https://www.marum.de/en/MARUM-MeBo70-drill-rig.html", "MARUM, University of Bremen"),
        src_rec("marum-mebo70-seafloor", "Sea-floor drill rig MARUM-MeBo70", "https://www.marum.de/en/Sea-floor-drill-rig-MARUM-MeBo70.html", "MARUM, University of Bremen"),
        src_rec("marum-mebo200-system", "MARUM-MeBo200 system description", "https://www.marum.de/en/Sea-floor-drill-rig-MARUM-MeBo200/MARUM-MeBo200-System-description.html", "MARUM, University of Bremen"),
        src_rec("geomar-anton-luise-overview", "AUV Anton and Luise (GEOMAR)", "https://www.geomar.de/st/auv/autonome-unterwasserfahrzeuge/auv-anton-luise", "GEOMAR"),
        src_rec("iqua-girona500-datasheet", "Girona 500 datasheet (IQUA Robotics)", "https://iquarobotics.com/wp-content/uploads/2026/03/Datasheet-GIRONA-500-LR.pdf", "IQUA Robotics", "manufacturer_page", note="Opened 2026-12-06; values were not copied from this datasheet."),
        src_rec("geomar-m215-anton-2026", "Autonomous over the seabed: AUVs Kalle and Anton on a mission", "https://www.oceanblogs.org/m215/2026/01/09/autonomous-over-the-seabed-auvs-kalle-and-anton-on-a-mission/", "GEOMAR Helmholtz Centre for Ocean Research Kiel", "news", published="2026-01-09", note="METEOR cruise M215 (MMC-3) expedition blog. Names AUVs Kalle and Anton. Does not name Luise."),
        src_rec("geomar-m215-limassol-2026", "Farewell to Santorini and the Aegean Sea: the FS Meteor docks in Limassol", "https://www.oceanblogs.org/m215/2026/01/10/farewell-to-santorini-and-the-aegean-sea-the-fs-meteor-docks-in-limassol/", "GEOMAR Helmholtz Centre for Ocean Research Kiel", "news", published="2026-01-10"),
        src_rec("uib-gosars-archive", "G.O. Sars / Aglantha (University of Bergen, National Library of Norway archive)", "https://nettarkivet.nb.no/search/20221027103108mp_/http://www.uib.no/gosars/english/index.html", "University of Bergen / National Library of Norway"),
        src_rec("uib-gosars-rov", "G.O. Sars ROV Aglantha equipment page (University of Bergen archive)", "https://nettarkivet.nb.no/search/20221027103108mp_/http:/www.uib.no/gosars/english/specs/equipment/ROV.html", "University of Bergen / National Library of Norway"),
        src_rec("imr-mareco-2004", "MAR-ECO 2004 cruise report, Table 3.1 (IMR)", "https://www.hi.no/resources/publikasjoner/toktrapporter/2004/nr.20_cruise-report_mar-eco_leg2_g.o.sars.pdf", "Institute of Marine Research", "report", published="2004"),
        src_rec("ofeg-aglantha", "Aglantha ROV (OFEG)", "https://www.ofeg.org/np4/62.html", "OFEG"),
        src_rec("pib-matsya6000", "MATSYA-6000 (Press Information Bureau, Government of India)", "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2104039&lang=1&reg=3", "Press Information Bureau, Government of India", "official", published="2025-02-17"),
        src_rec("isro-samudrayaan", "Samudrayaan Project (ISRO)", "https://www.isro.gov.in/ISRO_EN/Samudrayaan_Project.html", "ISRO", "official"),
        src_rec("cssf-ropos-spec", "ROPOS specifications (CSSF)", "https://ropos.com/index.php/ropos-rov/ropos-specifications", "Canadian Scientific Submersible Facility"),
        src_rec("niwa-dtis", "DTIS Deep Towed Imaging System (NIWA)", "https://niwa.co.nz/coasts/other-research-instruments/dtis-deep-towed-imaging-system", "NIWA / Earth Sciences New Zealand"),
        src_rec("ndsc-jiaolong", "Jiaolong maximum dive depth (NDSC)", "https://www.ndsc.org.cn/News/Details/d2e3de15-331b-47b4-8fc6-e540d26f38d5", "National Deep Sea Center (China)", published="2018-12-10"),
        src_rec("ndsc-jiaolong-alt", "Jiaolong (NDSC news, not read in full)", "https://www.ndsc.org.cn/News/Details/94bf9063-a988-49d6-895a-80625efb3f65", "National Deep Sea Center (China)", note="Pass 1: not read in full. No values taken from this URL."),
        src_rec("idsse-instruments", "IDSSE scientific instruments (combined spec table)", "https://english.idsse.cas.cn/research/dset/ddt/scientific_instruments/", "Institute of Deep-sea Science and Engineering, Chinese Academy of Sciences"),
        src_rec("niot-deepseatech", "NIOT deep sea technologies (ROSUB 6000)", "https://niot.res.in/niot_deepseatech_en.php", "National Institute of Ocean Technology"),
        src_rec("mbari-ventana-squid-2026", "MBARI deep-sea robot films an adorable baby squid in Monterey Bay", "https://www.mbari.org/news/mbari-deep-sea-robot-films-an-adorable-baby-squid-in-monterey-bay/", "Monterey Bay Aquarium Research Institute", "news", published="2026-02-25", accessed="2026-12-27"),
        src_rec("mbari-mola-milos-2026", "Ready, set, dive!", "https://www.mbari.org/news/ready-set-dive/", "Monterey Bay Aquarium Research Institute", "news", published="2026-10-16", accessed="2026-12-27"),
        src_rec("cao-nop-r7result", "Cabinet Office of Japan: fiscal 2025 ocean survey results, as of 2026-04-01", "https://www8.cao.go.jp/ocean/policies/integration/nop/pdf/nop_r7result.pdf", "Cabinet Office, Government of Japan", "official", published="2026-04-01", accessed="2026-12-27"),
        src_rec("geosocjp-yk26-06s", "Geological Society of Japan 133rd annual meeting abstract G-P-29: YK26-06S cruise report, Toyama Bay, June 2026", "https://pub.confit.atlas.jp/ja/event/geosocjp133/presentation/2zBrKb25-16", "Geological Society of Japan", "report", published="2026-09-14", accessed="2026-12-27"),
        src_rec("scio-jiaolong-2026", "China's manned deep-sea submersible completes 7,000-meter sea trials", "http://english.scio.gov.cn/chinavoices/2026-12/22/content_118823260.html", "State Council Information Office of China", "news", published="2026-12-22", note="Xinhua report republished by the State Council Information Office.", accessed="2026-12-27"),
        src_rec("ncsti-manned-deepsea-2026", "China steps up manned deep-sea exploration", "https://en.ncsti.gov.cn/Latest/news/202612/t20261215_269490.html", "China Daily, republished by NCSTI", "news", published="2026-12-15", accessed="2026-12-27"),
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


def endurance(value, source_id: str, unit="h", kind="dive_duration", comment=None, text=None) -> dict:
    return {
        "value": value,
        "unit": unit,
        "kind": kind,
        "basis": "operator_published",
        "source_id": source_id,
        "comment": comment,
        "text": text,
        "as_of": ACCESSED,
    }


def survey_speed(value, source_id: str, comment=None, text=None) -> dict:
    return {
        "value": value,
        "unit": "kn",
        "basis": "operator_published",
        "source_id": source_id,
        "comment": comment,
        "text": text,
        "as_of": ACCESSED,
    }


def support_vessel(name: str, source_id: str, role="usual ship", vessel_id=None, note=None) -> dict:
    return {
        "vessel_id": vessel_id,
        "name": name,
        "role": role,
        "source_id": source_id,
        "date": ACCESSED,
        "evidence_period": None,
        "evidence": None,
        "verified": False,
        "note": note,
    }


def listed_basis(extra: str) -> str:
    return extra + " Spec status Listed is stored as Unknown."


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
        data_completeness="partial",
    )
    p["affiliations"] = [
        aff("whoi", "owner", "whoi-deepseachallenger", "Transferred to WHOI March 2013"),
        aff("whoi", "operator", "whoi-deepseachallenger", None),
    ]
    p["specs"] = [
        spec("Length", 7.3, "m", "whoi-deepseachallenger", "length", "Page: 24 ft (7.3 m)."),
        spec("Crew", 1, "people", "whoi-deepseachallenger", "crew", "One person."),
        spec("Personnel sphere inner diameter", 1.09, "m", "whoi-deepseachallenger", None,
             "Page: 43 in (109 cm) diameter, steel, 2.5 in thick, tested to 16,500 psi (1,138 bar)."),
    ]
    p["notes"] = [
        "Page says capable of reaching full-ocean depth. No rated depth number is stated; 10908 m and 11000 m were not entered.",
        "Piloted by James Cameron to Challenger Deep on 26 March 2012.",
    ]
    skipped.append({"platform_id": "whoi-deepsea-challenger", "what": "rated depth", "why": "operator page states full-ocean depth with no rated number; spec: do not enter 10908 or 11000"})
    add(p)

    p = blank_record(
        "whoi-deep-see", "Deep-See", "towed", "Unknown",
        "whoi-deep-see", collection="WHOI", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("whoi", "developer", "whoi-deep-see", "in house")]
    p["depth_rating_m"] = depth_rated(1000, "whoi-deep-see", "Depth capability.")
    p["specs"] = [
        spec("Depth rating", 1000, "m", "whoi-deep-see", "depth_rating", "Depth capability."),
        spec("Length", 4.87, "m", "whoi-deep-see", "length", "Page: 4.87 m (16 ft)."),
        spec("Width", 1.2, "m", "whoi-deep-see", "beam", "Page: 1.2 m (4 ft)."),
        spec("Mass in air", 1134, "kg", "whoi-deep-see", "mass_in_air", "Page: 1,134 kg (2,500 lb)."),
    ]
    p["endurance"] = endurance(23, "whoi-deep-see", comment="Usually about 23 hours at 1 m/s.")
    add(p)

    p = blank_record(
        "whoi-stingray-isiis", "Stingray sled with ISIIS", "towed", "Unknown",
        "whoi-stingray", collection="WHOI", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("whoi", "operator", "whoi-stingray", None)]
    p["depth_rating_m"] = depth_rated(1000, "whoi-stingray", "Page: 3,280 ft (1,000 m).")
    p["specs"] = [
        spec("Depth rating", 1000, "m", "whoi-stingray", "depth_rating", "Page: 3,280 ft (1,000 m)."),
        spec("Length", 2.28, "m", "whoi-stingray", "length", "Page: 7.5 ft (2.28 m)."),
        spec("Width", 1.22, "m", "whoi-stingray", "beam", "Page: 4 ft (1.22 m)."),
    ]
    p["notes"] = ["Source prints '500 lbs (2.26 kg)'; weight not entered because the printed conversion is inconsistent."]
    skipped.append({"platform_id": "whoi-stingray-isiis", "what": "mass", "why": "source prints '500 lbs (2.26 kg)'; spec: no weight entered"})
    add(p)

    ch = mfr_name(mfr, "chelsea-instruments")
    p = blank_record(
        "whoi-seasoar", "SeaSoar", "towed", "Unknown",
        "whoi-seasoar", manufacturer_id="chelsea-instruments", manufacturer=ch,
        manufacturer_basis="operator_page", collection="WHOI", countries=["US"],
        data_completeness="limited",
    )
    p["affiliations"] = [aff("whoi", "operator", "whoi-seasoar", None)]
    p["depth_rating_m"] = depth_rated(400, "whoi-seasoar", "Page: undulates from the surface to about 400 m.")
    p["specs"] = [
        spec("Depth rating", 400, "m", "whoi-seasoar", "depth_rating", "Page: undulates from the surface to about 400 m."),
    ]
    p["survey_speed_kn"] = survey_speed(8, "whoi-seasoar", comment="Towed at about 8 knots.")
    add(p)

    ise = mfr_name(mfr, "ise")
    p = blank_record(
        "mbari-ventana", "ROV Ventana", "ROV", "Active",
        "mbari-ventana", manufacturer_id="ise", manufacturer=ise,
        manufacturer_basis="operator_page", collection="International", countries=["US"],
        data_completeness="partial",
        status_basis="MBARI news brief dated 2026-02-25: during a scientific cruise on Rachel Carson on January 29, ROV Ventana filmed a baby glass squid at 475 meters in Monterey Bay. The year 2026 is read from the publication date.",
    )
    p["status_date"] = "2026-01-29"
    p["provenance"]["last_verified"] = "2026-12-27"
    ensure_source_id(p, "mbari-news-ventana")
    ensure_source_id(p, "ise-ventana")
    ensure_source_id(p, "mbari-ventana-squid-2026")
    p["affiliations"] = [
        aff("mbari", "owner", "mbari-ventana", None),
        aff("mbari", "operator", "mbari-ventana", None),
    ]
    p["commissioned"] = 1988
    p["depth_rating_m"] = depth_rated(
        1850, "ise-ventana",
        "Manufacturer-stated design depth (rated); ISE names the vehicle HYSUB 40/1850. MBARI news also states 1,800 m operating depth.",
    )
    p["specs"] = [
        spec("Depth rating", 1850, "m", "ise-ventana", "depth_rating",
             "Manufacturer-stated design depth (rated); ISE names the vehicle HYSUB 40/1850. MBARI news also states 1,800 m operating depth."),
        spec("Length", 10, "ft", "mbari-ventana", "length", None),
        spec("Width", "5 ft 6 in", None, "mbari-ventana", "beam", None),
        spec("Height", "7 ft 3 in", None, "mbari-ventana", "height", None),
        spec("Mass in air", 2567, "kg", "mbari-ventana", "mass_in_air", "Core vehicle dry weight 2,567 kg (5,660 lb)."),
    ]
    p["notes"] = [
        "Umbilical 2,300 m on the MBARI spec page (not stored as a vehicle spec).",
        "First test dives September 1988; MBARI retrospective says first dive 25 August 1988. Commissioned year stored as 1988.",
    ]
    skipped.append({"platform_id": "mbari-ventana", "what": "archived ISE HYSUB 40 sheet", "why": "pass 1 marked it search excerpt only; 1850 m is taken from the [direct] ISE page name HYSUB 40/1850"})
    add(p)

    p = blank_record(
        "mbari-doc-ricketts", "ROV Doc Ricketts", "ROV", "Listed",
        "mbari-doc-ricketts", collection="International", countries=["US"],
        data_completeness="partial",
    )
    ensure_source_id(p, "mbari-tiburon-legacy")
    p["affiliations"] = [aff("mbari", "operator", "mbari-doc-ricketts", None)]
    p["depth_rating_m"] = depth_rated(4000, "mbari-doc-ricketts")
    p["specs"] = [
        spec("Depth rating", 4000, "m", "mbari-doc-ricketts", "depth_rating"),
        spec("Length", 12, "ft", "mbari-doc-ricketts", "length"),
        spec("Width", 6, "ft", "mbari-doc-ricketts", "beam"),
        spec("Height", 7, "ft", "mbari-doc-ricketts", "height"),
        spec("Mass in air", 10500, "lb", "mbari-doc-ricketts", "mass_in_air"),
        spec("Payload", 275, "kg", "mbari-doc-ricketts", "payload", "Science payload in water."),
    ]
    p["lineage"] = {
        "replaces": ["ROV Tiburon (1996-2008)"],
        "replaced_by": [],
        "note": "MBARI: Doc Ricketts replaces Tiburon (1996-2008). Tiburon is Stage 3.",
    }
    p["support_vessels"] = [support_vessel(
        "R/V Western Flyer", "mbari-doc-ricketts",
        note="Host named on the MBARI Doc Ricketts page. vessel_id not set: three Western Flyer rows exist in the vessel directory.",
    )]
    skipped.append({"platform_id": "mbari-doc-ricketts", "what": "support_vessels.vessel_id for R/V Western Flyer", "why": "three Western Flyer rows (MV-1137, MV-1138, MV-1139); not inferred"})
    skipped.append({"platform_id": "mbari-doc-ricketts", "what": "builder and year entered service", "why": "not stated on the page"})
    add(p)

    p = blank_record(
        "mbari-minirov", "MiniROV", "ROV", "Listed",
        "mbari-minirov", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("mbari", "operator", "mbari-minirov", None)]
    p["depth_rating_m"] = depth_rated(1500, "mbari-minirov", "Surface to 1,500 m (4,921 ft).")
    p["specs"] = [spec("Depth rating", 1500, "m", "mbari-minirov", "depth_rating", "Surface to 1,500 m (4,921 ft).")]
    skipped.append({"platform_id": "mbari-minirov", "what": "dimensions, weight, builder, year", "why": "not stated on the page"})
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
    p["specs"] = [
        spec("Depth rating", 6000, "m", "mbari-mapping-auv", "depth_rating"),
        spec("Length", 5.3, "m", "mbari-mapping-auv", "length", "Page: 5.3 m (17.3 ft)."),
        spec("Diameter", 0.53, "m", "mbari-mapping-auv", None, None),
        spec("Mass in air", 680, "kg", "mbari-mapping-auv", "mass_in_air"),
        spec("Speed", 1.5, "m/s", "mbari-mapping-auv", "speed", "Page: 1.5 m/s (3 kn)."),
        spec("Range", 95, "km", "mbari-mapping-auv", None, "Maximum range."),
    ]
    p["notes"] = ["First vehicle christened D. Allan B."]
    p["support_vessels"] = [support_vessel(
        "R/V Rachel Carson", "mbari-mapping-auv",
        note="Ship ops most often from R/V Rachel Carson. vessel_id not set: two Rachel Carson rows exist in the vessel directory.",
    )]
    skipped.append({"platform_id": "mbari-mapping-auv", "what": "support_vessels.vessel_id for R/V Rachel Carson", "why": "two Rachel Carson rows (MV-0873, MV-0874); not inferred"})
    skipped.append({"platform_id": "mbari-mapping-auv", "what": "year entered service", "why": "not stated on the page"})
    add(p)

    p = blank_record(
        "mbari-i2map", "i2MAP", "AUV", "Listed",
        "mbari-i2map", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["model_note"] = "MBARI index tags it Dorado Class."
    p["affiliations"] = [aff("mbari", "operator", "mbari-i2map", None)]
    p["depth_rating_m"] = depth_rated(1500, "mbari-i2map", "Maximum operating depth. Transects 25 to 1,000 m.")
    p["specs"] = [
        spec("Depth rating", 1500, "m", "mbari-i2map", "depth_rating", "Maximum operating depth. Transects 25 to 1,000 m."),
        spec("Length", 19.5, "ft", "mbari-i2map", "length"),
        spec("Mass in air", 1350, "lb", "mbari-i2map", "mass_in_air"),
    ]
    p["notes"] = ["Upgraded 2018 with bioacoustics. Page leaves one mass field blank (xxxx); that blank field was not stored."]
    skipped.append({"platform_id": "mbari-i2map", "what": "blank mass field marked xxxx", "why": "spec: leave the blank mass field out; 1,350 lb is the stated mass and is stored"})
    add(p)

    p = blank_record(
        "mbari-gulper", "Gulper", "AUV", "Listed",
        "mbari-gulper", collection="International", countries=["US"],
        data_completeness="limited",
    )
    p["model_note"] = "MBARI index tags it Dorado Class."
    p["affiliations"] = [aff("mbari", "operator", "mbari-gulper", None)]
    skipped.append({"platform_id": "mbari-gulper", "what": "dimensions and depth", "why": "pass 1: page gives a description only; no dimensions or depth in the retrieved text"})
    add(p)

    p = blank_record(
        "mbari-lrauv", "Long-range AUV (LRAUV), Tethys class", "AUV", "Listed",
        "mbari-lrauv", quantity=None, quantity_note="class record",
        collection="International", countries=["US"],
        data_completeness="limited",
    )
    p["affiliations"] = [
        aff("mbari", "developer", "mbari-lrauv", "MBARI engineers began development in 2007"),
        aff("mbari", "operator", "mbari-lrauv", None),
    ]
    p["specs"] = [
        spec("Range", 2000, "km", "mbari-lrauv", None,
             "Projected range more than 2,000 kilometers at one meter per second with primary batteries."),
        spec("Speed", [0.5, 1.0], "m/s", "mbari-lrauv", "speed", None),
    ]
    skipped.append({"platform_id": "mbari-lrauv", "what": "depth rating", "why": "pass 1: depth rating not captured"})
    skipped.append({"platform_id": "mbari-lrauv", "what": "quantity", "why": "not stated on the page; stored null with quantity_note class record"})
    add(p)

    p = blank_record(
        "mbari-mola-auv", "MOLA AUV", "AUV", "Active",
        "mbari-mola-auv", collection="International", countries=["US"],
        data_completeness="partial",
        status_basis="MBARI expedition log dated 2026-10-16: the MOLA AUV was deployed from Paleochori Beach, Milos, Greece, and its camera imaged hydrothermal chimneys.",
    )
    p["status_date"] = "2026-10-16"
    p["provenance"]["last_verified"] = "2026-12-27"
    ensure_source_id(p, "mbari-mola-milos-2026")
    p["affiliations"] = [aff("mbari", "operator", "mbari-mola-auv", None)]
    p["specs"] = [
        spec("Length", 0.72, "m", "mbari-mola-auv", "length", "Page: 28 in (72 cm)."),
        spec("Mass in air", 30, "kg", "mbari-mola-auv", "mass_in_air", "Page: 66 lb (30 kg)."),
    ]
    p["notes"] = ["MBARI says it plans to open-source the platform."]
    skipped.append({"platform_id": "mbari-mola-auv", "what": "depth rating", "why": "pass 1: not captured"})
    add(p)

    p = blank_record(
        "mbari-benthic-rover", "Benthic Rover", "AUV", "Listed",
        "mbari-benthic-rover", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("mbari", "operator", "mbari-benthic-rover", None)]
    p["depth_rating_m"] = depth_observed_only(
        891, "mbari-benthic-rover",
        "Observed deployment depth at the MARS site; not a published rating.",
    )
    p["specs"] = [
        spec("Mass in water", 45, "kg", "mbari-benthic-rover", None, None),
    ]
    p["notes"] = [
        "891 m is an observed deployment depth only, not a published rating.",
        "Page: weighs more than a ton in air (no numeric air mass entered).",
    ]
    skipped.append({"platform_id": "mbari-benthic-rover", "what": "mass in air", "why": "page says more than a ton; no numeric value entered"})
    skipped.append({"platform_id": "mbari-benthic-rover", "what": "year entered service", "why": "not stated"})
    add(p)

    p = blank_record(
        "oet-hercules", "ROV Hercules", "ROV", "Probable",
        "oet-hercules", collection="International", countries=["US"],
        data_completeness="partial",
        status_basis="Used in the 2025 field season per the annual report; no 2026 use checked. Spec status Probable.",
    )
    p["affiliations"] = [aff("oet", "operator", "oet-hercules", None)]
    p["depth_rating_m"] = depth_rated(4000, "oet-hercules", "Depth capability 4,000 m (13,123 ft).")
    p["specs"] = [
        spec("Depth rating", 4000, "m", "oet-hercules", "depth_rating", "Depth capability 4,000 m (13,123 ft)."),
        spec("Length", 3.9, "m", "oet-hercules", "length"),
        spec("Width", 1.9, "m", "oet-hercules", "beam"),
        spec("Height", 2.2, "m", "oet-hercules", "height"),
        spec("Mass in air", 2500, "kg", "oet-hercules", "mass_in_air",
             "OET At-a-Glance value 2,500 kg. A 2,450 kg figure also appears; not entered as a second value."),
        spec("Payload", 113, "kg", "oet-hercules", "payload", "Up to 113 kg."),
    ]
    skipped.append({"platform_id": "oet-hercules", "what": "year entered service", "why": "not stated"})
    add(p)

    p = blank_record(
        "oet-argus", "ROV Argus", "ROV", "Probable",
        "oet-argus", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("oet", "operator", "oet-argus", None)]
    p["commissioned"] = 2000
    p["depth_rating_m"] = depth_rated(
        6000, "oet-argus",
        "Depth capability 6,000 m; currently limited to 4,000 m when working with Hercules.",
    )
    p["specs"] = [
        spec("Depth rating", 6000, "m", "oet-argus", "depth_rating",
             "Depth capability 6,000 m; currently limited to 4,000 m when working with Hercules."),
        spec("Length", 3.8, "m", "oet-argus", "length"),
        spec("Width", 1.2, "m", "oet-argus", "beam"),
        spec("Height", 1.3, "m", "oet-argus", "height"),
        spec("Mass in air", 2100, "kg", "oet-argus", "mass_in_air"),
        spec("Mass in water", 1360, "kg", "oet-argus", None, None),
    ]
    p["notes"] = [
        "Cable 7,000 m vs 4,200 m conflict; neither entered as a spec.",
        "First launched in 2000.",
    ]
    skipped.append({"platform_id": "oet-argus", "what": "cable/tether length", "why": "7000 m vs 4200 m conflict; spec: enter neither as a spec"})
    add(p)

    p = blank_record(
        "oet-little-hercules", "ROV Little Hercules", "ROV", "Probable",
        "oet-little-hercules", collection="International", countries=["US"],
        data_completeness="partial",
    )
    p["affiliations"] = [aff("oet", "operator", "oet-little-hercules", None)]
    p["commissioned"] = 2000
    p["depth_rating_m"] = depth_rated(6000, "oet-little-hercules", "After 2019 refit.")
    p["specs"] = [
        spec("Depth rating", 6000, "m", "oet-little-hercules", "depth_rating", "After 2019 refit."),
        spec("Width", 1.0, "m", "oet-little-hercules", "beam", "Width and height agree on the OET page and the 2025 annual report."),
        spec("Height", 1.2, "m", "oet-little-hercules", "height", None),
    ]
    p["notes"] = [
        "Originally built in 2000 and extensively refurbished and upgraded to 6,000 m capability in 2019.",
        "Length 1.4 m vs 2.16 m conflict; length not entered.",
    ]
    skipped.append({"platform_id": "oet-little-hercules", "what": "length", "why": "1.4 m vs 2.16 m conflict; spec: enter no length"})
    add(p)

    p = blank_record(
        "soi-subastian", "ROV SuBastian", "ROV", "Listed",
        "soi-subastian", collection="International", countries=["US"],
        data_completeness="partial",
    )
    ensure_source_id(p, "soi-subastian-guam")
    p["affiliations"] = [aff("soi", "developer", "soi-subastian", "in house")]
    p["commissioned"] = 2016
    p["depth_rating_m"] = depth_rated(4500, "soi-subastian")
    p["specs"] = [
        spec("Depth rating", 4500, "m", "soi-subastian", "depth_rating"),
        spec("Length", 2.7, "m", "soi-subastian", "length", "Current spec page."),
        spec("Width", 2.2, "m", "soi-subastian", "beam",
             "Current spec page 2.2 m. A 2016 spec PDF lists 1.8 m; that PDF was a search excerpt only and is not used as the stored value."),
        spec("Height", 1.8, "m", "soi-subastian", "height", "Current spec page."),
        spec("Mass in air", 3200, "kg", "soi-subastian", "mass_in_air"),
        spec("Payload", 200, "kg", "soi-subastian", "payload"),
        spec("Speed", 3, "kn", "soi-subastian", "speed", "Top speed."),
    ]
    p["access"] = {
        "national_facility": None,
        "contracted_service": None,
        "program": "Schmidt Ocean Institute cruise proposal program",
        "access_how": {
            "text": "Access is through SOI's cruise proposal program.",
            "url": "https://schmidtocean.org/technology/robotic-platforms/4500-m-remotely-operated-vehicle-rov/",
        },
        "source_id": "soi-subastian",
        "verified": False,
        "date": ACCESSED,
        "note": None,
    }
    p["support_vessels"] = [support_vessel(
        "R/V Falkor (too)", "soi-subastian", vessel_id="MV-0312",
        note=(
            "Unverified: no evidence snippet was stored. Source soi-subastian is the "
            "Schmidt Ocean Institute ROV page (accessed 2026-12-06). The usual-ship "
            "link to R/V Falkor (too) (MV-0312) was compiled in Stage 2; quoted wording "
            "naming this hull was not recorded. The vessel directory lists Falkor (too) "
            "as SOI's only current research vessel. A Resources entry for the 2026 "
            "Falkor (too) expedition programme names ROV SuBastian among tools. R2R "
            "cruise titles for Falkor (MV-0311) include ROV SuBastian trials. No dated "
            "cruise for this pairing was checked."
        ),
    )]
    p["notes"] = [
        "SOI press release 23 August 2016: first submersible vehicle SOI designed and built. Sea trials off Guam summer 2016.",
        "Schilling Titan 4 manipulators, SubAtlantic thrusters and Sonardyne navigation named in a 2016 PDF are components only; that PDF was a search excerpt only.",
    ]
    skipped.append({"platform_id": "soi-subastian", "what": "ROV-Subastian-Specification.pdf and docs.schmidtocean.org", "why": "pass 1 marked both search excerpt only; width 1.8 m from the PDF was not stored"})
    add(p)

    iq = mfr_name(mfr, "iqua-robotics")
    p = blank_record(
        "geomar-anton-luise", "AUV Anton and Luise", "AUV", "Active",
        "geomar-anton-luise-spec", manufacturer_id="iqua-robotics", manufacturer=iq,
        manufacturer_basis="operator_page", model="Girona 500", quantity=2,
        collection="International", countries=["DE"], data_completeness="partial",
        status_basis="GEOMAR expedition blog for METEOR cruise M215 (MMC-3), posted 2026-01-09: in the last days of the cruise the AUVs were used several times, and the AUV team had two underwater vehicles, Kalle and Anton. METEOR reached Limassol on 2026-01-10. GEOMAR's AUV page is titled AUV Anton Luise und Kalle, so Anton belongs to this record. Luise is not named in the blog. Medium confidence.",
    )
    p["status_date"] = "2026-01-09"
    p["provenance"]["last_verified"] = "2026-12-30"
    ensure_source_id(p, "geomar-anton-luise-overview")
    ensure_source_id(p, "iqua-girona500-datasheet")
    ensure_source_id(p, "geomar-m215-anton-2026")
    ensure_source_id(p, "geomar-m215-limassol-2026")
    p["affiliations"] = [aff("geomar", "operator", "geomar-anton-luise-spec", None)]
    p["depth_rating_m"] = depth_rated(500, "geomar-anton-luise-spec", "GEOMAR: depth 5 to 500 m.")
    p["specs"] = [
        spec("Depth rating", 500, "m", "geomar-anton-luise-spec", "depth_rating", "GEOMAR: depth 5 to 500 m."),
        spec("Length", 1.20, "m", "geomar-anton-luise-spec", "length"),
        spec("Width", 1.00, "m", "geomar-anton-luise-spec", "beam"),
        spec("Mass in air", 200, "kg", "geomar-anton-luise-spec", "mass_in_air"),
        spec("Speed", [0.0, 1.0], "m/s", "geomar-anton-luise-spec", "speed"),
    ]
    p["endurance"] = endurance(7, "geomar-anton-luise-spec", comment="Up to 7 h with camera.")
    p["notes"] = [
        "GEOMAR says the group received two more AUVs in 2017. The page title also names Kalle, which was not found described; Kalle is not stored as a third unit.",
        "IQUA Robotics Girona 500 datasheet was opened; values were not copied from it.",
    ]
    skipped.append({"platform_id": "geomar-anton-luise", "what": "Kalle as a third vehicle", "why": "named in the page title but not described; not inferred"})
    skipped.append({"platform_id": "geomar-anton-luise", "what": "IQUA Girona 500 datasheet values", "why": "pass 1: opened; values not copied"})
    add(p)

    p = blank_record(
        "marum-mebo70", "MARUM-MeBo70", "drill", "Listed",
        "marum-mebo70", manufacturer_id=None, manufacturer=None,
        manufacturer_note="several companies unnamed",
        collection="International", countries=["DE"], data_completeness="partial",
    )
    ensure_source_id(p, "marum-mebo70-seafloor")
    p["affiliations"] = [
        aff("marum", "developer", "marum-mebo70", "Designed by MARUM in close cooperation with several companies (unnamed)"),
        aff("marum", "operator", "marum-mebo70", None),
    ]
    p["depth_rating_m"] = depth_rated(2000, "marum-mebo70", "Maximum operation depth.")
    p["specs"] = [
        spec("Depth rating", 2000, "m", "marum-mebo70", "depth_rating", "Maximum operation depth."),
        spec("Mass in air", 10, "t", "marum-mebo70", "mass_in_air", "About 10 t."),
        spec("Mass in water", 7, "t", "marum-mebo70", None, "About 7 t."),
    ]
    skipped.append({"platform_id": "marum-mebo70", "what": "year entered service", "why": "not stated on these pages; a 2014 press release named in pass 1 is not a listed [direct] URL"})
    skipped.append({"platform_id": "marum-mebo70", "what": "named manufacturers", "why": "several companies unnamed"})
    add(p)

    ba = mfr_name(mfr, "bauer-maschinen")
    p = blank_record(
        "marum-mebo200", "MARUM-MeBo200", "drill", "Listed",
        "marum-mebo200", manufacturer_id="bauer-maschinen", manufacturer=ba,
        manufacturer_basis="operator_page",
        manufacturer_note="co-developer with MARUM",
        collection="International", countries=["DE"], data_completeness="partial",
    )
    ensure_source_id(p, "marum-mebo200-system")
    p["affiliations"] = [
        aff("marum", "developer", "marum-mebo200", "Developed by MARUM together with Bauer Maschinen GmbH"),
        aff("marum", "operator", "marum-mebo200", None),
    ]
    p["commissioned"] = 2016
    p["depth_rating_m"] = depth_rated(2700, "marum-mebo200", "Water depth up to 2,700 m.")
    p["specs"] = [
        spec("Depth rating", 2700, "m", "marum-mebo200", "depth_rating", "Water depth up to 2,700 m."),
        spec("Mass in air", 110, "t", "marum-mebo200", "mass_in_air", "System gross weight 110 t."),
        spec("Crew", [9, 10], "people", "marum-mebo200", "crew", "System crew 9 to 10."),
    ]
    p["notes"] = [
        "Core drilling to 200 m below seafloor (150 mbsf with full magazines).",
        "Tested October 2014 from RV Sonne. Since 2016 it is successfully in operation.",
    ]
    add(p)

    p = blank_record(
        "jamstec-hyper-dolphin", "Hyper-Dolphin", "ROV", "Active",
        "jamstec-mare3-vehicles", collection="International", countries=["JP"],
        data_completeness="partial",
        status_basis="Japan Cabinet Office report on fiscal 2025 ocean surveys, as of 2026-04-01: HPD (Hyper-Dolphin) is listed among the instruments used on Shinsei Maru dive survey KS-25-15, 2025-12-28 to 2026-01-06, completed as planned. The report also lists HPD on KS-26-J02, 2026-01-27 to 2026-02-07, where the plan was changed.",
    )
    p["status_date"] = "2026-01-06"
    p["provenance"]["last_verified"] = "2026-12-27"
    ensure_source_id(p, "cao-nop-r7result")
    p["affiliations"] = [aff("jamstec", "owner", "jamstec-mare3-vehicles", None)]
    p["commissioned"] = 2000
    p["depth_rating_m"] = depth_rated(4500, "jamstec-mare3-vehicles", "Maximum operating depth.")
    p["specs"] = [
        spec("Depth rating", 4500, "m", "jamstec-mare3-vehicles", "depth_rating", "Maximum operating depth."),
        spec("Length", 3.0, "m", "jamstec-mare3-vehicles", "length"),
        spec("Width", 2.0, "m", "jamstec-mare3-vehicles", "beam"),
        spec("Height", 2.6, "m", "jamstec-mare3-vehicles", "height"),
        spec("Mass in air", 4.3, "t", "jamstec-mare3-vehicles", "mass_in_air"),
    ]
    skipped.append({"platform_id": "jamstec-hyper-dolphin", "what": "operator affiliation (Nippon Marine Enterprises)", "why": "in the vessel directory only; spec: leave operator affiliation until confirmed"})
    skipped.append({"platform_id": "jamstec-hyper-dolphin", "what": "builder", "why": "not stated"})
    add(p)

    p = blank_record(
        "jamstec-deep-tow", "Deep Tow (Deep Ocean Floor Survey System)", "towed", "Active",
        "jamstec-mare3-vehicles", collection="International", countries=["JP"],
        data_completeness="partial",
        status_basis="Geological Society of Japan conference abstract presented 2026-09-14 on cruise YK26-06S: the deep-sea towed survey system and SHINKAI 6500 were used in Toyama Bay in June 2026 to observe the seafloor and collect sediment.",
    )
    p["status_date"] = "2026-06"
    p["provenance"]["last_verified"] = "2026-12-27"
    ensure_source_id(p, "geosocjp-yk26-06s")
    p["affiliations"] = [aff("jamstec", "owner", "jamstec-mare3-vehicles", None)]
    p["commissioned"] = 2015
    p["depth_rating_m"] = depth_rated(6000, "jamstec-mare3-vehicles")
    p["specs"] = [
        spec("Depth rating", 6000, "m", "jamstec-mare3-vehicles", "depth_rating"),
        spec("Length", 3.3, "m", "jamstec-mare3-vehicles", "length"),
        spec("Width", 1.0, "m", "jamstec-mare3-vehicles", "beam"),
        spec("Height", 1.2, "m", "jamstec-mare3-vehicles", "height"),
        spec("Mass in air", 1.2, "t", "jamstec-mare3-vehicles", "mass_in_air"),
    ]
    p["survey_speed_kn"] = survey_speed(1.5, "jamstec-mare3-vehicles", comment="Towing speed up to about 1.5 kn.")
    add(p)

    p = blank_record(
        "imr-aglantha", "ROV Aglantha", "ROV", "Unknown",
        "uib-gosars-rov", model="Argus Abyss ROV", collection="International",
        countries=["NO"], data_completeness="partial",
    )
    ensure_source_id(p, "imr-mareco-2004")
    ensure_source_id(p, "ofeg-aglantha")
    ensure_source_id(p, "uib-gosars-archive")
    p["model_note"] = "Named by OFEG. No manufacturer entered."
    p["commissioned"] = 1998
    p["depth_rating_m"] = depth_rated(2000, "imr-mareco-2004", "IMR cruise report: 2,000 msw. UiB archive: can be used down to 2000 m.")
    p["specs"] = [
        spec("Depth rating", 2000, "m", "imr-mareco-2004", "depth_rating",
             "IMR cruise report: 2,000 msw. UiB archive: can be used down to 2000 m."),
        spec("Mass in air", 800, "kg", "imr-mareco-2004", "mass_in_air",
             "IMR cruise report ca. 800 kg; UiB archive weighs 800 kg."),
        spec("Payload", 150, "kg", "imr-mareco-2004", "payload"),
        spec("Speed", 3, "kn", "imr-mareco-2004", "speed", "3 kn forward; 2 kn lateral and vertical."),
    ]
    p["support_vessels"] = [support_vessel(
        "RV G.O. Sars", "uib-gosars-rov", vessel_id="MV-0344",
        note=(
            "Unverified: no evidence snippet was stored. Source uib-gosars-rov is an "
            "archived University of Bergen G.O. Sars ROV equipment page (accessed "
            "2026-12-06). The IMR MAR-ECO 2004 cruise report (source imr-mareco-2004) "
            "is a G.O. Sars PDF. The usual-ship link to RV G.O. Sars (MV-0344) was "
            "compiled in Stage 2. Owner and operator affiliations were left unset "
            "pending confirmation. MV-0344 is Unconfirmed in the vessel directory. "
            "Legacy ship_info also names Aglantha on G. O. Sars, Jan Mayen, Hakon "
            "Mosby, and Hans Brattstrom, so exclusive use from G.O. Sars is not "
            "confirmed."
        ),
    )]
    skipped.append({"platform_id": "imr-aglantha", "what": "owner uib and operator imr affiliations", "why": "spec: need Doug confirmation; pass 1: owner likely UiB and operator IMR, needs confirmation"})
    skipped.append({"platform_id": "imr-aglantha", "what": "length", "why": "2.4 m vs 200 cm without skid conflict"})
    skipped.append({"platform_id": "imr-aglantha", "what": "manufacturer", "why": "spec: no manufacturer; Argus Abyss is a model name"})
    add(p)

    p = blank_record(
        "niwa-dtis", "Deep Towed Imaging System (DTIS)", "towed", "Listed",
        "niwa-dtis", collection="International", countries=["NZ"], data_completeness="limited",
        status_basis=listed_basis("NIWA page undated for current use."),
    )
    p["affiliations"] = [
        aff("esnz", "developer", "niwa-dtis", "designed and built by NIWA staff"),
        aff("esnz", "operator", "niwa-dtis", "NIWA using its DTIS since 2006"),
    ]
    p["commissioned"] = 2006
    p["support_vessels"] = [support_vessel("R.V. Tangaroa", "niwa-dtis", vessel_id="MV-1048",
                                          note="Usually towed from R.V. Tangaroa.")]
    skipped.append({"platform_id": "niwa-dtis", "what": "depth rating", "why": "pass 1: page text retrieved gives no depth rating; a search excerpt of another NIWA page said 6,000 m, not confirmed"})
    skipped.append({"platform_id": "niwa-dtis", "what": "NIWA biosecurity ROV", "why": "pass 1: SKIP, not a deep platform"})
    add(p)

    p = blank_record(
        "ndsc-jiaolong", "Jiaolong", "HOV", "Active",
        "ndsc-jiaolong", collection="International", countries=["CN"], data_completeness="limited",
        status_basis="Xinhua report published 2026-12-22 by the State Council Information Office: Jiaolong completed its 465th dive on 2026-10-02 to 7,056.9 meters, during an 89-day expedition that returned to Shenzhen in December 2026.",
    )
    p["status_date"] = "2026-10-02"
    p["provenance"]["last_verified"] = "2026-12-27"
    ensure_source_id(p, "ndsc-jiaolong-alt")
    ensure_source_id(p, "scio-jiaolong-2026")
    p["affiliations"] = [aff("ndsc", "operator", "ndsc-jiaolong", None)]
    p["depth_rating_m"] = depth_observed_only(
        7062, "ndsc-jiaolong",
        "NDSC page: current maximum dive depth 7,062 m. No rated depth. A 7,000 m design depth in other sources was not used.",
    )
    p["notes"] = [
        "Designed and system-integrated by China itself (NDSC page). No manufacturer_id.",
        "NDSC has no ROR in this registry.",
    ]
    skipped.append({"platform_id": "ndsc-jiaolong", "what": "rated depth", "why": "owner: no rated depth; only observed max 7062 m"})
    skipped.append({"platform_id": "ndsc-jiaolong", "what": "crew and dimensions 8.2 x 3.0 x 3.4 m / 22 t", "why": "pass 1 marked [secondary], not used"})
    skipped.append({"platform_id": "ndsc-jiaolong", "what": "COMRA as owner or parent", "why": "do not record COMRA as an owner; no ROR unless pass 1 gives one for NDSC"})
    skipped.append({"platform_id": "ndsc-jiaolong", "what": "ndsc-jiaolong-alt values", "why": "pass 1: not read in full"})
    add(p)

    p = blank_record(
        "idsse-shenhaiyongshi", "Shenhaiyongshi", "HOV", "Active",
        "idsse-instruments", collection="International", countries=["CN"],
        data_completeness="partial",
        status_basis="China Daily coverage published 2026-12-15: the Institute of Deep-sea Science and Engineering stated on Monday, 2026-12-14, that Shenhai Yongshi had completed 113 dives in 2026.",
    )
    p["status_date"] = "2026-12-14"
    p["provenance"]["last_verified"] = "2026-12-27"
    ensure_source_id(p, "ncsti-manned-deepsea-2026")
    p["affiliations"] = [
        aff("idsse", "owner", "idsse-instruments", "Delivered to IDSSE November 2017"),
        aff("idsse", "operator", "idsse-instruments", None),
    ]
    p["commissioned"] = 2017
    p["depth_rating_m"] = depth_rated(4500, "idsse-instruments", "Operating depth.")
    p["specs"] = [
        spec("Depth rating", 4500, "m", "idsse-instruments", "depth_rating", "Operating depth."),
        spec("Length", 9.3, "m", "idsse-instruments", "length"),
        spec("Width", 3.0, "m", "idsse-instruments", "beam"),
        spec("Height", 4.0, "m", "idsse-instruments", "height"),
        spec("Mass in air", 20, "t", "idsse-instruments", "mass_in_air", "Gross weight 20 t."),
        spec("Personnel sphere inner diameter", 2.1, "m", "idsse-instruments", None, None),
        spec("Crew", 3, "people", "idsse-instruments", "crew", "3 passengers."),
        spec("Payload", 220, "kg", "idsse-instruments", "payload", "Science basket payload."),
        spec("Speed", 1.0, "kn", "idsse-instruments", "speed", "Forward speed 1.0 kn (max 2.5)."),
    ]
    p["endurance"] = endurance([8, 10], "idsse-instruments", comment="Routine dive 8 to 10 h. Emergency 72 h is not entered as the routine figure.")
    p["notes"] = [
        "Sea trial completed October 2017, delivered to IDSSE November 2017. 778 dives by 13 December 2024.",
        "Builder not named.",
    ]
    skipped.append({"platform_id": "idsse-shenhaiyongshi", "what": "builder/manufacturer", "why": "not named"})
    skipped.append({"platform_id": "idsse-shenhaiyongshi", "what": "status Active", "why": "pass 1: Listed is the safer label unless 2026 use is found; spec Listed maps to Unknown"})
    add(p)

    p = blank_record(
        "idsse-fendouzhe", "Fendouzhe", "HOV", "Active",
        "idsse-instruments", collection="International", countries=["CN"],
        data_completeness="partial",
        status_basis="China Daily coverage published 2026-12-15: the Institute of Deep-sea Science and Engineering stated on Monday, 2026-12-14, that Fendouzhe had completed 122 dives in 2026.",
    )
    p["status_date"] = "2026-12-14"
    p["provenance"]["last_verified"] = "2026-12-27"
    ensure_source_id(p, "ncsti-manned-deepsea-2026")
    p["affiliations"] = [aff("idsse", "operator", "idsse-instruments", None)]
    p["commissioned"] = 2021
    p["depth_rating_m"] = depth_rated(
        11000, "idsse-instruments",
        "Operating depth 11,000 m. 10,909 m reached in November 2020 sea trials is an observed value, not a rating.",
    )
    p["specs"] = [
        spec("Depth rating", 11000, "m", "idsse-instruments", "depth_rating",
             "Operating depth 11,000 m. 10,909 m reached in November 2020 sea trials is an observed value, not a rating."),
        spec("Length", 10.3, "m", "idsse-instruments", "length"),
        spec("Width", 3.2, "m", "idsse-instruments", "beam"),
        spec("Height", 4.4, "m", "idsse-instruments", "height"),
        spec("Mass in air", 36, "t", "idsse-instruments", "mass_in_air"),
        spec("Personnel sphere inner diameter", 1.8, "m", "idsse-instruments", None, None),
        spec("Crew", 3, "people", "idsse-instruments", "crew", "3 passengers."),
        spec("Payload", 220, "kg", "idsse-instruments", "payload", "Basket figure shared in the table."),
    ]
    p["endurance"] = endurance([6, 15], "idsse-instruments", comment="Routine dive 6 to 15 h.")
    p["notes"] = [
        "Came into service in March 2021. 336 dives by 13 December 2024.",
        "10,909 m in November 2020 sea trials is observed, not a rating.",
        "Builder not named.",
    ]
    skipped.append({"platform_id": "idsse-fendouzhe", "what": "10909 m as observed_max", "why": "spec note: put in comment only, not as a rating"})
    skipped.append({"platform_id": "idsse-fendouzhe", "what": "builder/manufacturer", "why": "not named"})
    add(p)

    p = blank_record(
        "niot-rosub6000", "ROSUB 6000", "ROV", "Listed",
        "niot-deepseatech", collection="International", countries=["IN"],
        data_completeness="limited",
        status_basis=listed_basis("No dated recent use found."),
    )
    p["affiliations"] = [aff("niot", "developer", "niot-deepseatech", None)]
    p["depth_rating_m"] = depth_rated(6000, "niot-deepseatech", "6,000 m depth rated work-class ROV. Tested to 5,289 m.")
    p["specs"] = [
        spec("Depth rating", 6000, "m", "niot-deepseatech", "depth_rating",
             "6,000 m depth rated work-class ROV. Tested to 5,289 m."),
    ]
    p["notes"] = [
        "Developed by NIOT. Used at Krishna-Godavari gas hydrate site, SONNE hydrothermal field, Central Indian Ocean Basin nodule site, and in the 2016 search for AN32 at 3,400 m.",
    ]
    skipped.append({"platform_id": "niot-rosub6000", "what": "dimensions and weight", "why": "pass 1: not captured"})
    skipped.append({"platform_id": "niot-rosub6000", "what": "5289 m as observed_max", "why": "tested-to figure kept in the rated-depth comment, not as a separate observed_max"})
    add(p)

    p = blank_record(
        "niot-matsya6000", "MATSYA-6000", "HOV", "Under Construction",
        "pib-matsya6000", collection="International", countries=["IN"],
        data_completeness="limited",
    )
    ensure_source_id(p, "isro-samudrayaan")
    p["affiliations"] = [aff("niot", "developer", "pib-matsya6000", "NIOT designing the 3-person submersible")]
    p["specs"] = [
        spec("Crew", 3, "people", "pib-matsya6000", "crew", "3-person submersible per PIB."),
    ]
    p["notes"] = [
        "PIB 17 February 2025: wet testing completed; 500 m depth demonstration planned by end of 2025. Whether that dive happened by December 2026 is not confirmed.",
        "PIB states 2.1 m hull; ISRO states titanium sphere 2,260 mm diameter. Neither diameter is stored.",
    ]
    skipped.append({"platform_id": "niot-matsya6000", "what": "sphere diameter", "why": "2.1 m vs 2.26 m conflict; spec: enter no sphere diameter"})
    skipped.append({"platform_id": "niot-matsya6000", "what": "500 m demonstration dive", "why": "planned by end of 2025; not confirmed by December 2026"})
    add(p)

    p = blank_record(
        "cssf-ropos", "ROPOS", "ROV", "Listed",
        "cssf-ropos-spec", collection="International", countries=["CA"],
        data_completeness="partial",
    )
    p["affiliations"] = [
        aff("cssf", "developer", "cssf-ropos-spec", "built and is operated by the Canadian Scientific Submersible Facility"),
        aff("cssf", "operator", "cssf-ropos-spec", None),
    ]
    p["depth_rating_m"] = depth_rated(5000, "cssf-ropos-spec", "Capable of operating at depths of up to 5,000 m.")
    p["specs"] = [
        spec("Depth rating", 5000, "m", "cssf-ropos-spec", "depth_rating", "Capable of operating at depths of up to 5,000 m."),
        spec("Length", 3.05, "m", "cssf-ropos-spec", "length"),
        spec("Width", 1.64, "m", "cssf-ropos-spec", "beam"),
        spec("Height", 2.17, "m", "cssf-ropos-spec", "height"),
        spec("Mass in air", 3393, "kg", "cssf-ropos-spec", "mass_in_air", "Neutrally buoyant in water."),
        spec("Payload", 130, "kg", "cssf-ropos-spec", "payload", "In water."),
    ]
    p["notes"] = [
        "Sub-Atlantic thrusters and Schilling Titan 4 manipulators are components only (not the builder).",
        "40 hp science/work class ROV.",
    ]
    skipped.append({"platform_id": "cssf-ropos", "what": "platform_aliases MV-0895", "why": "owner override lists only MV-1110, MV-0896, MV-0430; cssf-ropos notes mention the second ROPOS vessel entry"})
    skipped.append({"platform_id": "cssf-ropos", "what": "ISE HYSUB 5000 original build", "why": "appears only on a Nauticapedia page that returned HTTP 403; not recorded"})
    skipped.append({"platform_id": "cssf-ropos", "what": "year entered service", "why": "not stated on that page"})
    add(p)

    skipped.append({"platform_id": None, "what": "retired, lost, optional retired, Rutgers, hold/skip records", "why": "Stage 3; owner override: Stage 2 adds exactly the 30 platforms in adds"})
    skipped.append({"platform_id": None, "what": "aliases MV-1069 (Tiburon), MV-0973 (Shinkai 2000), MV-0878 (RCV-150), MV-0094 (Argo II)", "why": "owner override: leave for stage 3; leave MV-0094 as is"})
    skipped.append({"platform_id": None, "what": "new public pages or nav entries", "why": "owner override: do not add"})
    skipped.append({"platform_id": None, "what": "MBARI Wave Glider and uncrewed aerial system; ROV Atalanta; NIWA biosecurity ROV", "why": "pass 1: not in this batch / skip"})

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
