#!/usr/bin/env python3
"""Apply uncrewed catalog Stage 2 (Unknown status triage) to the platform registry.

Reviews the 61 uncrewed platform records whose status was Unknown on main
(ab60d02d) and changes a status only where a dated primary source was checked
on 2026-12-24:
  Unknown to Active:  whoi-jason, whoi-spray, whoi-remus-600, ifremer-ariane,
    ifremer-ulyx, noc-autosub5, noc-gliders, bas-marine-robotics,
    geomar-phoca, marum-squid, anfog-slocum, noaa-deep-discoverer,
    noaa-seirios, mbari-doc-ricketts, mbari-minirov, mbari-lrauv, cssf-ropos
  Unknown to Dormant: anfog-seaglider
The other 43 stay Unknown. whoi-deep-venture, whoi-dsl120a, the seven crewed
HOV records and otn-wave-gliders (owned by apply_platform_stage_4.py) are not
touched.

For each changed record the script sets status, status_date (date of the
evidence), status_basis, adds the new source ids to source_ids, sets
provenance.last_verified to 2026-12-24 and removes "dated use" from
provenance.gaps. New sources are added to the top-level sources dict.

Writes data/platforms.json and its compact .js twin. Idempotent: running it
again writes the same values.

  python3 tools/apply_platform_stage_5.py             apply and write
  python3 tools/apply_platform_stage_5.py --validate  check stored records
  python3 tools/apply_platform_stage_5.py --check     fail if re-applying would change any output file

After applying, run python3 tools/build_api_v1.py, python3 tools/build_home.py
and python3 tools/build_data_freshness.py.
"""
from __future__ import annotations

import argparse
import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAT_PATH = ROOT / "data" / "platforms.json"
TODAY = "2026-12-24"
ACCESSED = "2026-12-24"

PLAT_JS_HEADER = (
    "/* Generated from data/platforms.json so pages work when opened from disk (file://).\n"
    "   DRAFT, unverified. License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n"
)

PROTECTED = ["whoi-deep-venture", "whoi-dsl120a"]
HOV_UNKNOWN = [
    "whoi-alvin",
    "ifremer-nautile",
    "jamstec-shinkai6500",
    "whoi-deepsea-challenger",
    "ndsc-jiaolong",
    "idsse-shenhaiyongshi",
    "idsse-fendouzhe",
]
STAGE1_PINNED = ["otn-wave-gliders"]
# Later triage moved these Stage 2 Unknown records to Active.
FOLLOWUP_ACTIVE = [
    "whoi-alvin",
    "whoi-slocum",
    "ifremer-nautile",
    "jamstec-shinkai6500",
    "jamstec-deep-tow",
    "jamstec-hyper-dolphin",
    "jamstec-km-rov",
    "mbari-ventana",
    "mbari-mola-auv",
    "ndsc-jiaolong",
    "idsse-shenhaiyongshi",
    "idsse-fendouzhe",
    "geomar-anton-luise",
    "whoi-deep-venture",
]

SCOPE_61 = [
    "whoi-jason", "whoi-ndsf-waveglider", "whoi-remus-100", "whoi-remus-600",
    "whoi-remus-6000", "whoi-mesobot", "whoi-nui", "whoi-deep-venture",
    "whoi-spray", "whoi-slocum", "whoi-dsl120a", "whoi-towcam",
    "ifremer-victor6000", "ifremer-ariane", "ifremer-ulyx", "ifremer-asterx-idefx",
    "noc-autosub5", "noc-isis", "noc-hybis", "noc-gliders",
    "sams-seagliders", "sams-freya", "sams-remus", "bas-marine-robotics",
    "geomar-kiel6000", "geomar-phoca", "geomar-abyss", "marum-squid", "marum-seal",
    "anfog-slocum", "anfog-seaglider", "jamstec-kaiko", "jamstec-jinbei",
    "jamstec-km-rov", "noaa-deep-discoverer", "noaa-seirios", "navy-mk18-mod2",
    "whoi-deep-see", "whoi-stingray-isiis", "whoi-seasoar", "mbari-ventana",
    "mbari-doc-ricketts", "mbari-minirov", "mbari-mapping-auv", "mbari-i2map",
    "mbari-gulper", "mbari-lrauv", "mbari-mola-auv", "mbari-benthic-rover",
    "geomar-anton-luise", "marum-mebo70", "marum-mebo200", "jamstec-hyper-dolphin",
    "jamstec-deep-tow", "imr-aglantha", "niwa-dtis", "niot-rosub6000", "cssf-ropos",
    "rutgers-remus", "rutgers-wasteshark", "rutgers-yuco",
]

NOTE_MARK = "uncrewed Stage 2"
NOTE_TEXT = (
    " Schema 0.5-draft (2026-12-24, uncrewed Stage 2): triaged the 61 uncrewed platform records "
    "with status Unknown; 17 changed to Active and 1 to Dormant where a dated primary source was "
    "checked, and 43 stay Unknown. See data/schema/Platform_Uncrewed_Stage_2_2026-12-24.md."
)


def src(sid, title, url, publisher, stype, published=None, note=None) -> dict:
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


SOURCES = [
    src(
        "rca-visions26-goodbye",
        "Saying Goodbye Once Again (OOI Regional Cabled Array, VISIONS 26)",
        "https://interactiveoceans.washington.edu/08/2026/saying-goodbye-once-again/",
        "OOI Regional Cabled Array, University of Washington",
        "news",
        "2026-08-18",
    ),
    src(
        "ioos-dac-whoi-spray",
        "IOOS Glider DAC ERDDAP: sp211-20261104T1712 metadata (Spray Glider, Woods Hole Oceanographic Institution)",
        "https://gliders.ioos.us/erddap/info/sp211-20261104T1712/index.html",
        "U.S. IOOS Glider Data Assembly Center",
        "data_service",
        None,
        "Catalog query https://gliders.ioos.us/erddap/tabledap/allDatasets.html checked 2026-12-24.",
    ),
    src(
        "ooi-expedition-remus600",
        "REMUS 600 AUVs Deployed to Deliver High-Resolution Ocean Observations (OOI Expedition)",
        "https://www2.whoi.edu/site/ooi-expedition/emus-600-auvs-deployed-to-deliver-high-resolution-ocean-observations/",
        "Ocean Observatories Initiative, Woods Hole Oceanographic Institution",
        "news",
        "2026-05-06",
    ),
    src(
        "ifremer-redecor26",
        "A bord de la campagne Redecor26",
        "https://www.ifremer.fr/fr/ressources/bord-de-la-campagne-redecor26",
        "Ifremer",
        "news",
        "2026-09-09",
    ),
    src(
        "ifremer-momarsat2026-report",
        "MOMARSAT 2026 operational cruise report",
        "https://archimer.ifremer.fr/doc/01104/121529/138551.pdf",
        "Ifremer (Archimer)",
        "report",
        "2026",
    ),
    src(
        "bodc-glider-catalogue",
        "BODC deployment catalogue: glider and Autosub campaigns",
        "https://platforms.bodc.ac.uk/deployment-catalogue/",
        "British Oceanographic Data Centre",
        "data_centre",
        None,
        "Campaign and deployment inventory read 2026-12-24 through the catalogue data service.",
    ),
    src(
        "polomints-robots-2026",
        "The rise of the robots: how autonomous vehicles are transforming polar science (POLOMINTS news)",
        "https://polomints.ac.uk/the-rise-of-the-robots-how-autonomous-vehicles-are-transforming-polar-science/",
        "POLOMINTS project, British Antarctic Survey",
        "news",
        "2026-08-11",
    ),
    src(
        "geomar-phoca-deployments",
        "ROV PHOCA: Einsaetze, Chronologie, Statistik und Publikationen",
        "https://www.geomar.de/st/rovphoca/einsaetze-chronologie",
        "GEOMAR Helmholtz Centre for Ocean Research Kiel",
        "operator_page",
    ),
    src(
        "fdir-msm145-report",
        "Short cruise report MSM145 (ALONGate3), 28 July to 16 August 2026",
        "https://www.fiskeridir.no/english/marine-scientific-research/cruises-2026/_/attachment/download/990f06b1-84ba-471f-93d3-ad4c66030944:000282dd3b3a034af7dff7dc90aa8e45f1290352/ShortCruiseReport_MSM-145.pdf",
        "Norwegian Directorate of Fisheries (cruise report archive)",
        "report",
        "2026",
    ),
    src(
        "marum-msm146-ships-log",
        "MARUM Ship's log MSM146",
        "https://www.marum.de/en/Ship-s-log-MSM146.html",
        "MARUM, University of Bremen",
        "news",
        "2026-09-23",
    ),
    src(
        "imos-gliders-chari-2026",
        "IMOS Ocean Gliders (presentation by Charitha Pattiaratchi and the UWA glider team)",
        "https://imos.org.au/wp-content/uploads/2026/03/DAY3_08_CHARI.pdf",
        "IMOS Ocean Gliders facility, University of Western Australia",
        "report",
        "2026-03",
    ),
    src(
        "noaa-d2-deployed-ex2605",
        "Deep Discoverer Deployed (2026 Cook Islands ROV Exploration, EX2605)",
        "https://oceanexplorer.noaa.gov/multimedia/deep-discoverer-deployed/",
        "NOAA Ocean Exploration",
        "official_media",
    ),
    src(
        "noaa-seirios-launch-ex2603",
        "Launching ROV Seirios (2026 ROV Shakedown, EX2603)",
        "https://oceanexplorer.noaa.gov/multimedia/launching-rov-seirios/",
        "NOAA Ocean Exploration",
        "official_media",
    ),
    src(
        "mbari-rough-seas-2026",
        "Roll with the weather: a successful expedition in rough seas",
        "https://www.mbari.org/news/roll-with-the-weather-a-successful-expedition-in-rough-seas/",
        "Monterey Bay Aquarium Research Institute",
        "news",
        "2026-12-13",
    ),
    src(
        "mbari-submarine-volcano-2026",
        "Diving into the deep to explore a submarine volcano",
        "https://www.mbari.org/news/diving-into-the-deep-to-explore-a-submarine-volcano/",
        "Monterey Bay Aquarium Research Institute",
        "news",
        "2026-11-06",
    ),
    src(
        "mbari-lrauv-nowrdc-2026",
        "Innovative MBARI technology offers a bold new vision for monitoring ocean health",
        "https://www.mbari.org/news/innovative-mbari-technology-offers-a-bold-new-vision-for-monitoring-ocean-health/",
        "Monterey Bay Aquarium Research Institute",
        "news",
        "2026-11-19",
    ),
    src(
        "ropos-adelie-2026",
        "Endurance Energy's Adelie 2026 Expedition",
        "https://www.ropos.com/index.php/news-and-media/66-endurance-energy-s-adelie-2026-expedition",
        "Canadian Scientific Submersible Facility (CSSF-ROPOS)",
        "operator_page",
    ),
    src(
        "ropos-schedule-2026",
        "CSSF-ROPOS 2026 operations schedule",
        "https://www.ropos.com/index.php/operations-schedule",
        "Canadian Scientific Submersible Facility (CSSF-ROPOS)",
        "operator_page",
        None,
        "Schedule page last updated 13 October 2026.",
    ),
]

CHANGES = {
    "whoi-jason": {
        "status": "Active",
        "status_date": "2026-08-18",
        "status_basis": (
            "OOI Regional Cabled Array post dated 2026-08-18 (VISIONS 26): ROV Jason completed 19 dives "
            "(J2-1775 to J2-1793) spanning 2900 m to 80 m water depth."
        ),
        "sources": ["rca-visions26-goodbye"],
    },
    "whoi-spray": {
        "status": "Active",
        "status_date": "2026-12-24",
        "status_basis": (
            "IOOS Glider DAC catalog (checked 2026-12-24): Woods Hole Oceanographic Institution Spray Glider "
            "dataset sp211-20261104T1712 (project Gliders in the Gulf Stream) runs 2026-11-04 to 2026-12-24; "
            "sp213-20260916T1514 ends 2026-11-22."
        ),
        "sources": ["ioos-dac-whoi-spray"],
    },
    "whoi-remus-600": {
        "status": "Active",
        "status_date": "2026-05-06",
        "status_basis": (
            "OOI Expedition post dated 2026-05-06: the Pioneer cruise had a successful launch of the REMUS 600 AUV, "
            "and these AUVs are operated during each Pioneer turn cruise (image credit WHOI). Class-level record."
        ),
        "sources": ["ooi-expedition-remus600"],
    },
    "ifremer-ariane": {
        "status": "Active",
        "status_date": "2026-09-09",
        "status_basis": (
            "Ifremer, 9 September 2026: campaign REDECOR-2026 ran in two legs, 30 July to 16 August 2026 off Ireland "
            "and 16 to 25 August 2026, and included dives with H-ROV Ariane."
        ),
        "sources": ["ifremer-redecor26"],
    },
    "ifremer-ulyx": {
        "status": "Active",
        "status_date": "2026-09-12",
        "status_basis": (
            "MOMARSAT 2026 operational report (cruise 26 August to 12 September 2026): AUV UlyX made 12 night dives "
            "for seafloor mapping; the operation log starts with ULYX dive PL1 on 26/08/26."
        ),
        "sources": ["ifremer-momarsat2026-report"],
    },
    "noc-autosub5": {
        "status": "Active",
        "status_date": "2026-10-21",
        "status_basis": (
            "BODC deployment catalogue, campaign AASI Autosub Science Trials (18 September to 21 October 2026): "
            "multiple deployments of Autosub5 in the North Sea in September/October 2026 from RRS James Cook JC297. "
            "Earlier, NORA cruise report DY200 (23 September to 12 October 2025) lists Autosub 5 AUV trials."
        ),
        "sources": ["bodc-glider-catalogue"],
    },
    "noc-gliders": {
        "status": "Active",
        "status_date": "2026-12-09",
        "status_basis": (
            "BODC deployment catalogue (checked 2026-12-24): Ellett Array 17b deployed Seaglider Scapa on 2026-12-09 "
            "and is marked active; MOGli 19 deployed a Slocum glider on 2026-11-19; AASI Science Trials deployed "
            "4 Slocum gliders and 1 Seaglider in October 2026. No dated 2026 Wave Glider use was found for this fleet."
        ),
        "sources": ["bodc-glider-catalogue"],
    },
    "bas-marine-robotics": {
        "status": "Active",
        "status_date": "2026-08-11",
        "status_basis": (
            "POLOMINTS news dated 2026-08-11, reposted from the BAS website: BAS oceanographer Alex Brearley "
            "currently has a glider fleet patrolling Ryder Bay off Rothera for POLOMINTS. BODC lists POLOMINTS "
            "(January to May 2026, two Slocum G3 gliders and a Seaglider) and POLOMINTS 2 (from 2026-12-21, "
            "including platform BAS_OMG). Evidence covers the gliders, not the Autosub or wave glider parts of this record."
        ),
        "sources": ["polomints-robots-2026", "bodc-glider-catalogue"],
    },
    "geomar-phoca": {
        "status": "Active",
        "status_date": "2026-08-16",
        "status_basis": (
            "MSM145 short cruise report (28 July to 16 August 2026, ALONGate3): ROV dives provided habitat imagery "
            "and sampling, and the participant list names two GEOMAR team members for ROV PHOCA. The GEOMAR PHOCA "
            "deployment list shows MSM145 (summer 2026) under planned deployments."
        ),
        "sources": ["fdir-msm145-report", "geomar-phoca-deployments"],
    },
    "marum-squid": {
        "status": "Active",
        "status_date": "2026-09-23",
        "status_basis": (
            "MARUM Ship's log MSM146, Wednesday, September 23, 2026: the expedition summary reports "
            "12 successful ROV dives with the MARUM SQUID. The Monday, September 14 entry shows "
            "The MARUM SQUID going in the water."
        ),
        "sources": ["marum-msm146-ships-log"],
    },
    "anfog-slocum": {
        "status": "Active",
        "status_date": "2026-12-14",
        "status_basis": (
            "AODN IMOS Ocean Gliders real-time deployments (checked 2026-12-24): Slocum glider deployments in progress, "
            "including Yamba-20261126 (SL994, 2026-11-26 to 2026-12-14) and Esperance20261126 (SL1212, to 2026-12-10). "
            "Delayed-mode Slocum deployments include TwoRocks20261028 (to 2026-11-12)."
        ),
        "sources": ["aodn-gliders-realtime", "aodn-gliders-delayed"],
    },
    "anfog-seaglider": {
        "status": "Dormant",
        "status_date": "2018-03-10",
        "status_basis": (
            "AODN IMOS Ocean Gliders delayed-mode deployments (checked 2026-12-24): the latest Seaglider deployment is "
            "Brisbane20180306A (SG540, 2018-03-06 to 2018-03-10), and no Seaglider appears in the real-time deployments. "
            "An IMOS Ocean Gliders presentation (March 2026) lists the current fleet of 8 as 4 Slocum G2, 3 Slocum G3 "
            "and 1 on order. No source says the Seagliders were retired, so Dormant, not Retired."
        ),
        "sources": ["aodn-gliders-delayed", "aodn-gliders-realtime", "imos-gliders-chari-2026"],
    },
    "noaa-deep-discoverer": {
        "status": "Active",
        "status_date": "2026-08",
        "status_basis": (
            "NOAA Ocean Exploration image caption: Deep Discoverer is deployed for the first dive of the 2026 Cook "
            "Islands ROV Exploration cruise (EX2605, July and August 2026)."
        ),
        "sources": ["noaa-d2-deployed-ex2605"],
    },
    "noaa-seirios": {
        "status": "Active",
        "status_date": "2026-05",
        "status_basis": (
            "NOAA Ocean Exploration image caption: Seirios follows its partner into the water during the first dive "
            "of the 2026 ROV Shakedown (EX2603, May 2026)."
        ),
        "sources": ["noaa-seirios-launch-ex2603"],
    },
    "mbari-doc-ricketts": {
        "status": "Active",
        "status_date": "2026-12-10",
        "status_basis": (
            "MBARI expedition log published 2026-12-13: on December 10 the team launched ROV Doc Ricketts at Sur Ridge "
            "to deploy a time-lapse camera."
        ),
        "sources": ["mbari-rough-seas-2026"],
    },
    "mbari-minirov": {
        "status": "Active",
        "status_date": "2026-11-06",
        "status_basis": (
            "MBARI expedition log published 2026-11-06 (HYDROSENSE): the team arrived on October 29 and has completed "
            "four MiniROV dives around Kolumbo and Santorini."
        ),
        "sources": ["mbari-submarine-volcano-2026"],
    },
    "mbari-lrauv": {
        "status": "Active",
        "status_date": "2026-10-15",
        "status_basis": (
            "MBARI news dated 2026-11-19 on the NOWRDC field demonstration: from September 21 to October 15 MBARI "
            "deployed six LRAUVs in stages across the north bay and two survey circles; an earlier phase ran August 3 to 13."
        ),
        "sources": ["mbari-lrauv-nowrdc-2026"],
    },
    "cssf-ropos": {
        "status": "Active",
        "status_date": "2026-09-28",
        "status_basis": (
            "CSSF-ROPOS: Endurance Energy's Adelie 2026 Expedition, September 4 to 28, 2026, at Axial Seamount, where "
            "the team and ROPOS surveyed and marked well head locations and connected Adelie to the OOI Regional Cabled "
            "Array. The 2026 schedule (updated 13 October 2026) marks the mission completed."
        ),
        "sources": ["ropos-adelie-2026", "ropos-schedule-2026"],
    },
}

CHANGED_IDS = list(CHANGES.keys())
KEPT_UNKNOWN = [pid for pid in SCOPE_61 if pid not in CHANGES]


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


def add_source(plat: dict, rec: dict) -> None:
    sid = rec["source_id"]
    if sid not in plat["sources"]:
        plat["sources"][sid] = copy.deepcopy(rec)
        return
    existing = plat["sources"][sid]
    for k, v in rec.items():
        if existing.get(k) in (None, "") and v not in (None, ""):
            existing[k] = v


def apply(plat: dict) -> dict:
    for rec in SOURCES:
        add_source(plat, rec)
    by_id = {p["platform_id"]: p for p in plat["platforms"]}
    changed = []
    for pid, ch in CHANGES.items():
        p = by_id[pid]
        before = p.get("status")
        p["status"] = ch["status"]
        p["status_date"] = ch["status_date"]
        p["status_basis"] = ch["status_basis"]
        ids = list(p.get("source_ids") or [])
        if pid == "marum-squid":
            ids = [sid for sid in ids if sid != "marum-expeditions-2026"]
        for sid in ch["sources"]:
            if sid not in ids:
                ids.append(sid)
        p["source_ids"] = ids
        prov = p.setdefault("provenance", {})
        prov["last_verified"] = TODAY
        if isinstance(prov.get("gaps"), list) and "dated use" in prov["gaps"]:
            prov["gaps"] = [g for g in prov["gaps"] if g != "dated use"]
        changed.append({"platform_id": pid, "from": before, "to": ch["status"]})
    used_sources = set()
    for p in plat["platforms"]:
        used_sources.update(p.get("source_ids") or [])
    if "marum-expeditions-2026" in plat.get("sources", {}) and "marum-expeditions-2026" not in used_sources:
        del plat["sources"]["marum-expeditions-2026"]
    note = plat.get("note") or ""
    if NOTE_MARK not in note:
        plat["note"] = note.rstrip() + NOTE_TEXT
    return {"records": changed, "n_platforms": len(plat["platforms"]), "n_sources": len(plat["sources"])}


def validate(plat: dict) -> list:
    errors = []
    by_id = {p["platform_id"]: p for p in plat["platforms"]}
    labels = plat.get("status_labels") or {}
    if len(SCOPE_61) != 61 or len(set(SCOPE_61)) != 61:
        errors.append("scope list is not 61 unique ids")
    for pid in SCOPE_61 + PROTECTED + HOV_UNKNOWN + STAGE1_PINNED:
        if pid not in by_id:
            errors.append(f"missing platform {pid}")
    for rec in SOURCES:
        if rec["source_id"] not in plat["sources"]:
            errors.append(f"missing source {rec['source_id']}")
    for pid, ch in CHANGES.items():
        p = by_id.get(pid)
        if not p:
            continue
        if pid not in SCOPE_61:
            errors.append(f"{pid} is outside the Stage 2 scope")
        if p.get("status") != ch["status"]:
            errors.append(f"{pid} status {p.get('status')!r} != {ch['status']!r}")
        if ch["status"] not in ("Active", "Retired", "Dormant", "Lost"):
            errors.append(f"{pid} target status {ch['status']!r} is not allowed in Stage 2")
        if ch["status"] not in labels:
            errors.append(f"{pid} status not in status_labels")
        if p.get("status_date") != ch["status_date"]:
            errors.append(f"{pid} status_date {p.get('status_date')!r} != {ch['status_date']!r}")
        if p.get("status_basis") != ch["status_basis"]:
            errors.append(f"{pid} status_basis differs from the Stage 2 text")
        for sid in ch["sources"]:
            if sid not in (p.get("source_ids") or []):
                errors.append(f"{pid} source_ids missing {sid}")
        for sid in p.get("source_ids") or []:
            if sid not in plat["sources"]:
                errors.append(f"{pid} source_id {sid} is missing")
    followup = set(FOLLOWUP_ACTIVE)
    for pid in KEPT_UNKNOWN + PROTECTED + HOV_UNKNOWN + STAGE1_PINNED:
        p = by_id.get(pid)
        if not p:
            continue
        if pid in followup:
            if p.get("status") != "Active":
                errors.append(f"{pid} later triage status {p.get('status')!r} != 'Active'")
            continue
        if p.get("status") != "Unknown":
            errors.append(f"{pid} should stay Unknown, found {p.get('status')!r}")
    if NOTE_MARK not in (plat.get("note") or ""):
        errors.append("platforms note lacks the uncrewed Stage 2 sentence")
    kept_after_followup = [pid for pid in KEPT_UNKNOWN if pid not in followup]
    n_unknown_scope = sum(1 for pid in SCOPE_61 if by_id.get(pid, {}).get("status") == "Unknown")
    if n_unknown_scope != len(kept_after_followup):
        errors.append(f"scope Unknown count {n_unknown_scope} != {len(kept_after_followup)}")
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


def outputs(plat) -> dict:
    return {
        PLAT_PATH: json_text(plat, True),
        ROOT / "data" / "platforms.js": js_text(PLAT_JS_HEADER, "window.RV_PLATFORMS=", plat),
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--validate", action="store_true")
    ap.add_argument("--check", action="store_true", help="fail if re-applying would change any output file")
    args = ap.parse_args(argv)
    plat = load_json(PLAT_PATH)
    if args.validate:
        errs = validate(plat)
        print(json.dumps({"ok": not errs, "errors": errs}, indent=1))
        return 0 if not errs else 1

    stats = apply(plat)
    files = outputs(plat)
    if args.check:
        stale = [str(p.relative_to(ROOT)) for p, t in files.items() if p.read_text(encoding="utf-8") != t]
        print(json.dumps({"ok": not stale, "stale": stale}, indent=1))
        return 0 if not stale else 1
    for p, t in files.items():
        p.write_text(t, encoding="utf-8")
    errs = validate(plat)
    by_id = {p["platform_id"]: p for p in plat["platforms"]}
    dash_hits = []
    for pid in CHANGED_IDS:
        rec = by_id.get(pid) or {}
        # Only the text this stage writes; existing site data may keep its dashes.
        dash_hits.extend(dash_scan(rec.get("status_basis"), pid + ".status_basis"))
        dash_hits.extend(dash_scan(rec.get("status_date"), pid + ".status_date"))
    for rec in SOURCES:
        dash_hits.extend(dash_scan(rec, "source:" + rec["source_id"]))
    dash_hits.extend(dash_scan(NOTE_TEXT, "note"))
    stats["validate_errors"] = errs
    stats["em_en_dash_hits"] = dash_hits
    stats["unknown_total"] = sum(1 for p in plat["platforms"] if p["status"] == "Unknown")
    print(json.dumps(stats, indent=1))
    if dash_hits:
        print("em/en dash hits: " + ", ".join(dash_hits), file=sys.stderr)
        return 1
    return 0 if not errs else 1


if __name__ == "__main__":
    sys.exit(main())
