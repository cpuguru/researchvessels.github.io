#!/usr/bin/env python3
"""Apply Stage 1 (groundwork) to the platform registry.

Schema and vocabulary, sources, manufacturers, institutions, aliases that
point to existing platforms, platform_updates, and manufacturer_id
assignments. Does not add the Stage 2/3 platform records.

Writes JSON plus the compact .js twins used for file:// pages (same pattern as
tools/apply_platform_stage_a.py). Run with --validate to check manufacturer_id
references, platform_aliases integrity, and the Lost/Dormant/drill vocabulary
without writing files.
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

PLAT_STATUS_LABELS = {
    "Active": "Used or published within about 12 months of the last check",
    "Unknown": "No dated use confirmed",
    "Probable": "Seen in use 2021-2025, nothing newer found",
    "Dormant": "Data trail stopped; no use found for several years",
    "Unconfirmed": "Not yet verified: a legacy record, only old evidence, or no evidence of use",
    "Under Construction": "Being built or fitted out; not yet delivered or in service",
    "Retired": "Reported retired, replaced or out of service, or its program ended",
    "Lost": "Reported lost at sea and not recovered",
}

MANUFACTURER_BASIS_LABELS = {
    "operator_page": "Named as the maker on an operator page",
    "maker_page": "Named on the maker's own page",
    "own_source": "Named in a source already on the record",
    "maker_page_product_name": "The maker's own page lists the same model name",
}

UG2_NEW_NULLS = ("country", "ror_id", "wikidata_id", "parent_id", "parent_note", "note")

# manufacturer_id -> assigned id. None means explicitly null (including records
# whose free-text manufacturer was cleared). Platforms not listed get null.
MFR_ASSIGN = {
    "ud_476": "teledyne",
    "ud_orris": "teledyne",
    "ud_134": "teledyne",
    "ud_275": "teledyne",
    "ud-gavia": "teledyne-gavia",
    "ud-remus-600": "hydroid",
    "ud-remus-100": "hydroid",
    "ud-iver3": "l3harris",
    "ud-ecomapper": None,
    "ud-otis-rov": None,
    "ud-outland-1000": "outland-technology",
    "ud-z-boat": "teledyne-oceanscience",
    "ud-emily": "hydronalix",
    "ud-echoboat-160": "seafloor-systems",
    "ud-echoboat-240": "seafloor-systems",
    "ud-scout-kayaks": None,
    "ud-phantom-2": "dji",
    "ud-phantom-3": "dji",
    "ud-ebee": "sensefly",
    "ud-wingtra": "wingtra",
    "ud-snoop-vision60": "ghost-robotics",
    "whoi-ndsf-waveglider": "liquid-robotics",
    "whoi-remus-100": "hydroid",
    "whoi-remus-600": "hydroid",
    "whoi-remus-6000": "hydroid",
    "whoi-spray": None,
    "whoi-slocum": "teledyne",
    "rucool-codar": "codar-ocean-sensors",
    "noc-gliders": None,
    "sams-seagliders": None,
    "sams-freya": "teledyne-gavia",
    "sams-remus": "hydroid",
    "imr-frigg": "teledyne",
    "imr-seaglider": None,
    "anfog-slocum": "teledyne",
    "anfog-seaglider": None,
    "noaa-uxsoc-kelpie": "teledyne",
    "noaa-uxsoc-drix": None,
    "noaa-saildrone": "saildrone",
    "noaa-aoml-hurricane-gliders": None,
    "noaa-ocs-remus600": "hydroid",
    "navoceano-lbs-g": "teledyne",
    "navy-mk18-mod1": None,
    "navy-mk18-mod2": "hydroid",
    "navy-knifefish": "general-dynamics-mission-systems",
    "navy-orca-xluuv": "boeing",
    "rucool-uas": None,
    "bas-windracers-ultra": "windracers",
    "argo-array": None,
    "geomar-phoca": "sub-atlantic",
    "marum-seal": "ise",
    "marum-quest5000": "schilling-robotics",
    "geomar-kiel6000": "schilling-robotics",
}

RUTGERS_RU = [
    "rutgers-ru29", "rutgers-ru43", "rutgers-ru40",
    "rutgers-ru33", "rutgers-ru30", "rutgers-ru34",
]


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


def insert_after(d: dict, after_key: str, new_key: str, value) -> None:
    if new_key in d:
        d[new_key] = value
        return
    out = {}
    placed = False
    for k, v in d.items():
        out[k] = v
        if k == after_key:
            out[new_key] = value
            placed = True
    if not placed:
        out[new_key] = value
    d.clear()
    d.update(out)


def find_spec(p: dict, label: str):
    for s in p.get("specs") or []:
        if s.get("label") == label:
            return s
    return None


def set_spec(p: dict, label: str, **fields) -> dict:
    spec = find_spec(p, label)
    if spec is None:
        spec = {"label": label, "value": None, "unit": None, "basis": None, "source_id": None, "comment": None, "canon": None}
        p.setdefault("specs", []).append(spec)
    for k, v in fields.items():
        spec[k] = v
    return spec


def add_spec(p: dict, label: str, **fields) -> dict:
    existing = find_spec(p, label)
    if existing is not None:
        for k, v in fields.items():
            if k == "comment" and v and existing.get("comment"):
                continue
            if k in existing and existing[k] is not None and k not in ("comment", "source_id", "basis", "canon"):
                continue
            if k not in existing or existing[k] is None or k in ("comment", "source_id", "basis", "canon"):
                if k == "comment" and existing.get("comment"):
                    continue
                existing[k] = v
        return existing
    spec = {"label": label, "value": None, "unit": None, "basis": "operator_published", "source_id": None, "comment": None, "canon": None}
    spec.update(fields)
    p.setdefault("specs", []).append(spec)
    return spec


def confirm_spec(p: dict, label: str, value, **fields) -> None:
    spec = find_spec(p, label)
    if spec is None:
        add_spec(p, label, value=value, **fields)
        return
    if spec.get("value") != value:
        # Keep the stored value; note the confirm in the comment only when asked.
        extra = fields.get("comment")
        if extra and extra not in (spec.get("comment") or ""):
            spec["comment"] = ((spec.get("comment") or "").rstrip(". ") + ". " + extra).strip() if spec.get("comment") else extra
        if fields.get("source_id"):
            ensure_source_id(p, fields["source_id"])
        return
    if fields.get("comment") and not spec.get("comment"):
        spec["comment"] = fields["comment"]
    elif fields.get("comment") and fields["comment"] not in (spec.get("comment") or ""):
        spec["comment"] = ((spec.get("comment") or "").rstrip(". ") + ". " + fields["comment"]).strip()
    if fields.get("source_id"):
        ensure_source_id(p, fields["source_id"])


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


def fill_vessel_ids(institutions: list, vessels: list) -> None:
    by_op = {}
    for v in vessels:
        for key in ("operator", "owner"):
            name = v.get(key)
            if name:
                by_op.setdefault(name, []).append(v["id"])
    for i in institutions:
        if i.get("vessel_ids"):
            continue
        hits = []
        for m in i.get("vessel_operator_match") or []:
            hits.extend(by_op.get(m) or [])
        # Keep empty when the exact string does not hit. Do not infer.
        i["vessel_ids"] = sorted(set(hits)) if hits else []


def sources_add() -> list:
    rows = [
        ("whoi-nereus-lost", "Nereus lost at sea (WHOI news release)", "https://www.whoi.edu/press-room/news-release/nereus-lost/", "Woods Hole Oceanographic Institution", "operator_page", None),
        ("whoi-abe-lost", "Pioneering deep-sea robot lost at sea (WHOI news release)", "https://www.whoi.edu/press-room/news-release/pioneering-deep-sea-robot-lost-at-sea/", "Woods Hole Oceanographic Institution", "operator_page", None),
        ("whoi-abe-rip", "R.I.P. A.B.E. (Oceanus feature)", "https://www.whoi.edu/oceanus/feature/rip-abe/", "Woods Hole Oceanographic Institution", "operator_page", None),
        ("whoi-seacliff-1998", "U.S. Navy Gives Woods Hole Oceanographic Institution Deep Diving Submarine", "https://www.whoi.edu/press-room/news-release/u-s-navy-gives-woods-hole-oceanographic-institution-deep-diving-submarine/", "Woods Hole Oceanographic Institution", "operator_page", "1998-07-31"),
        ("geomar-jago-spec", "HOV JAGO specifications and logistics", "https://www.geomar.de/en/st/jago/specifications-logistics", "GEOMAR", "operator_page", None),
        ("marum-quest4000", "ROV MARUM-QUEST 4000 (2003 - 2024)", "https://www.marum.de/en/ROV-MARUM-QUEST-4000.html", "MARUM, University of Bremen", "operator_page", None),
        ("marum-schedule", "MARUM expedition schedule (QUEST 4000 retired 2024 note)", "https://www.marum.de/en/Schedule.html", "MARUM, University of Bremen", "operator_page", None),
        ("jamstec-mare3-vehicles", "JAMSTEC MARE3 deep sea vehicles overview", "https://www.jamstec.go.jp/mare3/e/ships/deep_sea/index.html", "JAMSTEC", "operator_page", None),
        ("hurl-subops", "HURL submersible operations (Pisces IV and V)", "https://www.soest.hawaii.edu/HURL/subops.php", "Hawaii Undersea Research Laboratory, UH Manoa", "operator_page", None),
        ("hurl-rov", "HURL RCV-150 ROV", "https://www.soest.hawaii.edu/HURL/rov.php", "Hawaii Undersea Research Laboratory, UH Manoa", "operator_page", None),
        ("uh-pisces-v-bishop", "Pisces V at Bishop Museum (SOEST news)", "https://www.soest.hawaii.edu/soestwp/announce/news/pisces-v-at-bishop-museum/", "SOEST, UH Manoa", "operator_page", "2026-10-20"),
        ("mbari-tiburon-legacy", "ROV Tiburon (1996-2008), MBARI legacy page", "https://www3.mbari.org/expeditions/vessels_vehicles/tiburon_legacy.html", "MBARI", "operator_page", None),
        ("jst-fkd-kaiko", "Loss of the deep sea ROV KAIKOU (Failure Knowledge Database)", "https://www.shippai.org/fkd/en/cfen/CA1000625.html", "Japan Science and Technology Agency, Failure Knowledge Database", "official_database", None),
        ("dvids-nr1-inactivation", "Submarine's Inactivation Ceremony (NR-1), DVIDS image caption", "https://www.dvidshub.net/image/131885/submarines-inactivation-ceremony", "DVIDS (U.S. Department of Defense)", "official_media", "2008-11-21"),
        ("ifr-nautile-detail", "Nautile, caracteristiques detaillees (Flotte oceanographique francaise)", "https://www.flotteoceanographique.fr/Nos-moyens/Navires-engins-et-equipements-mobiles/Systemes-sous-marins/Nautile/Caracteristiques-detaillees", "Ifremer / Flotte oceanographique francaise", "operator_page", "2020-09-08"),
        ("ifr-victor-detail", "Victor 6000, caracteristiques detaillees", "https://www.flotteoceanographique.fr/Nos-moyens/Navires-engins-et-equipements-mobiles/Systemes-sous-marins/Victor-6000/Caracteristiques-detaillees", "Ifremer / Flotte oceanographique francaise", "operator_page", "2020-09-08"),
        ("ifr-ariane-detail", "Ariane, caracteristiques detaillees", "https://www.flotteoceanographique.fr/Nos-moyens/Navires-engins-et-equipements-mobiles/Systemes-sous-marins/Ariane/Caracteristiques-detaillees", "Ifremer / Flotte oceanographique francaise", "operator_page", "2025-04-03"),
        ("ifr-ulyx-detail", "UlyX, caracteristiques detaillees", "https://www.flotteoceanographique.fr/Nos-moyens/Navires-engins-et-equipements-mobiles/Systemes-sous-marins/UlyX/Caracteristiques-detaillees", "Ifremer / Flotte oceanographique francaise", "operator_page", "2025-10-23"),
        ("ifr-asterx-detail", "AsterX et IdefX, caracteristiques detaillees", "https://www.flotteoceanographique.fr/Nos-moyens/Navires-engins-et-equipements-mobiles/Systemes-sous-marins/AsterX-et-IdefX/Caracteristiques-detaillees", "Ifremer / Flotte oceanographique francaise", "operator_page", "2020-09-08"),
        ("rucool-robotics", "Ocean Robotics (RUCOOL)", "https://rucool.marine.rutgers.edu/integrated-ocean-technology/ocean-robotics/", "Rutgers Center for Ocean Observing Leadership", "operator_page", None),
        ("rucool-gliders-page", "Underwater Gliders (RUCOOL)", "https://rucool.marine.rutgers.edu/data/underwater-gliders/", "Rutgers Center for Ocean Observing Leadership", "operator_page", None),
        ("hii-hydroid-acq", "Huntington Ingalls Industries closes the acquisition of Hydroid Inc.", "https://www.hii.com/news/huntington-ingalls-industries-closes-the-acquisition-of-hydroid-inc", "HII", "manufacturer_page", "2020-03-26"),
        ("hii-unmanned", "HII Unmanned Systems (REMUS UUVs)", "https://www.hii.com/capabilities/unmanned-systems", "HII", "manufacturer_page", None),
        ("tm-webb", "Teledyne Webb Research (Teledyne Marine brand page)", "https://www.teledynemarine.com/brands/webb-research", "Teledyne Marine", "manufacturer_page", None),
        ("tm-gavia", "Teledyne Gavia AUV (Teledyne Marine brand page)", "https://www.teledynemarine.com/brands/gavia", "Teledyne Marine", "manufacturer_page", None),
        ("tm-oceanscience", "Teledyne Oceanscience (Teledyne Marine brand page)", "https://www.teledynemarine.com/brands/oceanscience", "Teledyne Marine", "manufacturer_page", None),
        ("mbari-news-ventana", "MBARI's ROV Ventana completes 4,500 deep-sea dives", "https://www.mbari.org/news/mbaris-remotely-operated-vehicle-ventana-completes-4500-deep-sea-dives/", "MBARI", "operator_page", None),
        ("ise-ventana", "Ventana completes 2,700 dives (ISE)", "https://ise.bc.ca/ventana-completes-2700-dives-monterey-bay-aquarium/", "International Submarine Engineering", "manufacturer_page", None),
        ("geomar-anton-luise-spec", "AUV Anton and Luise, specification and logistics", "https://www.geomar.de/st/auv/autonome-unterwasserfahrzeuge/auv-anton-luise/spezifikation-/-logistik", "GEOMAR", "operator_page", None),
        ("whoi-deepseachallenger", "DEEPSEA CHALLENGER (WHOI)", "https://www.whoi.edu/what-we-do/explore/underwater-vehicles/deepseachallenger/", "Woods Hole Oceanographic Institution", "operator_page", None),
        ("whoi-seasoar", "SeaSoar (WHOI)", "https://www.whoi.edu/what-we-do/explore/underwater-vehicles/towed-vehicles/seasoar/", "Woods Hole Oceanographic Institution", "operator_page", None),
        ("marum-mebo200", "MARUM-MeBo200 sea floor drill rig", "https://www.marum.de/en/Sea-floor-drill-rig-MARUM-MeBo200.html", "MARUM, University of Bremen", "operator_page", None),
        ("gfoe-dd-seirios", "Deep Discoverer and Seirios (GFOE)", "https://engineeringfordiscovery.org/technology/deep-discoverer-seirios/", "Global Foundation for Ocean Exploration", "operator_page", None),
        ("whoi-jason-ndsf", "ROV Jason (NDSF)", "https://ndsf.whoi.edu/jason/", "National Deep Submergence Facility, WHOI", "operator_page", None),
    ]
    out = []
    for sid, title, url, publisher, stype, published in rows:
        out.append({
            "source_id": sid,
            "title": title,
            "url": url,
            "publisher": publisher,
            "source_type": stype,
            "published": published,
            "accessed": ACCESSED,
        })
    out.append({
        "source_id": "ror-uib",
        "title": "ROR registry: University of Bergen",
        "url": "https://ror.org/03zga2b32",
        "publisher": "Research Organization Registry",
        "source_type": "register",
        "published": None,
        "accessed": TODAY,
        "note": "ROR v2 03zga2b32 is University of Bergen (education, funder), domains uib.no, Bergen, NO.",
    })
    out.append({
        "source_id": "ror-soi",
        "title": "ROR registry: Schmidt Ocean Institute",
        "url": "https://ror.org/02bkxyz57",
        "publisher": "Research Organization Registry",
        "source_type": "register",
        "published": None,
        "accessed": ACCESSED,
        "note": "ROR looked up 2026-12-06 (facility, Palo Alto, US).",
    })
    out.append({
        "source_id": "ror-oet",
        "title": "ROR registry: Ocean Exploration Trust",
        "url": "https://ror.org/00rnnfh78",
        "publisher": "Research Organization Registry",
        "source_type": "register",
        "published": None,
        "accessed": ACCESSED,
        "note": "ROR looked up 2026-12-06 (nonprofit, US).",
    })
    return out


def manufacturers_add() -> list:
    return [
        {"manufacturer_id": "hydroid", "name": "Hydroid", "aliases": ["Hydroid Inc.", "Kongsberg Hydroid"], "country": "US", "url": None, "ror_id": None, "wikidata_id": None, "parent_id": "hii", "parent_note": "HII closed its acquisition of Hydroid Inc. on 2020-03-26 (HII press release). Before that the company is called 'Kongsberg Hydroid' on a UD page and was Kongsberg-owned per secondary press; the Kongsberg ownership dates are NOT sourced to an operator or Kongsberg document, so keep them out of parent_id.", "categories": ["AUV"], "source_ids": ["hii-hydroid-acq", "whoi-remus", "udmag-p48"], "record_status": "draft", "last_verified": ACCESSED, "note": "WHOI REMUS page: 'It is now manufactured by Hydroid Inc. of Pocassett [sic], MA.' Registered location Pocasset, Massachusetts per HII release."},
        {"manufacturer_id": "hii", "name": "HII (Huntington Ingalls Industries)", "aliases": ["Huntington Ingalls Industries", "HII Mission Technologies", "HII Technical Solutions"], "country": "US", "url": "https://www.hii.com/", "ror_id": "https://ror.org/00jcbwz30", "wikidata_id": "Q7257522", "parent_id": None, "parent_note": None, "categories": ["AUV", "USV"], "source_ids": ["hii-hydroid-acq", "hii-unmanned", "crs-r45757"], "record_status": "draft", "last_verified": ACCESSED, "note": "HII unmanned systems page lists REMUS UUVs as an HII product line. Wikidata Q7257522 came from the pass 1 search; confirm the match."},
        {"manufacturer_id": "teledyne-marine", "name": "Teledyne Marine", "aliases": ["Teledyne Marine (Teledyne Technologies)"], "country": None, "url": "https://www.teledynemarine.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["group"], "source_ids": ["tm-webb", "tm-gavia", "tm-oceanscience"], "record_status": "draft", "last_verified": ACCESSED, "note": "Group entity so the brand pages can use parent_id. Teledyne Gavia page: 'a proud member of the Teledyne Technologies family since 2010'. Teledyne Technologies itself is not given its own record because ROR lists only country-split Teledyne entities, none clearly the US parent."},
        {"manufacturer_id": "teledyne-gavia", "name": "Teledyne Gavia", "aliases": ["Gavia", "Teledyne Gavia (Teledyne Marine)"], "country": None, "url": "https://www.teledynemarine.com/brands/gavia", "ror_id": None, "wikidata_id": None, "parent_id": "teledyne-marine", "parent_note": "Brand page sits under Teledyne Marine; Gavia page states Teledyne Technologies membership since 2010.", "categories": ["AUV"], "source_ids": ["tm-gavia", "udmag-p49"], "record_status": "draft", "last_verified": ACCESSED, "note": "HQ country not stated in the page text read (page cites Icelandic awards); leave country null until sourced."},
        {"manufacturer_id": "teledyne-oceanscience", "name": "Teledyne Oceanscience", "aliases": ["Teledyne Oceanscience Z-Boat", "Oceanscience"], "country": None, "url": "https://www.teledynemarine.com/brands/oceanscience", "ror_id": None, "wikidata_id": None, "parent_id": "teledyne-marine", "parent_note": None, "categories": ["USV"], "source_ids": ["tm-oceanscience", "udaily-2016-bootcamp", "iho-uschc-2019"], "record_status": "draft", "last_verified": ACCESSED, "note": "UD page says 'Teledyne Oceanscience Z-Boat'; USCHC42 lists 'Teledyne Oceanscience Z-Boat (2)'. Replaces the bare string 'Teledyne' on ud-z-boat."},
        {"manufacturer_id": "l3harris", "name": "L3Harris", "aliases": ["L3Harris Technologies", "L3 OceanServer", "OceanServer"], "country": None, "url": "https://www.l3harris.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["AUV"], "source_ids": ["noaa-oer-2021", "iho-uschc-2019"], "record_status": "draft", "last_verified": ACCESSED, "note": "NOAA OER report says 'L3Harris Iver3'; the same report says 'L3 Ocean Server' and USCHC42 says 'OceanServer Iver'. Whether OceanServer is a L3Harris unit is not stated by a maker document, so aliases only, no parent record. L3Harris product page URL guesses returned 404."},
        {"manufacturer_id": "outland-technology", "name": "Outland Technology", "aliases": [], "country": None, "url": "https://www.outlandtech.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["ROV"], "source_ids": ["udmag-p50"], "record_status": "draft", "last_verified": ACCESSED, "note": "Maker site loads and sells ROVs; country not stated in text read."},
        {"manufacturer_id": "hydronalix", "name": "Hydronalix", "aliases": [], "country": "US", "url": "https://www.hydronalix.com/", "ror_id": "https://ror.org/00feqrp17", "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["USV"], "source_ids": ["noaa-oer-2021"], "record_status": "draft", "last_verified": ACCESSED, "note": "ROR record is United States. The UD record's own source (NOAA OER 2021 report) names 'Hydronalix Sonar E.M.I.L.Y.'."},
        {"manufacturer_id": "seafloor-systems", "name": "Seafloor Systems", "aliases": ["Seafloor Systems Inc."], "country": None, "url": "https://www.seafloorsystems.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["USV"], "source_ids": ["udaily-2021-echoboat", "noaa-oer-2021", "iho-uschc-2019"], "record_status": "draft", "last_verified": ACCESSED, "note": "Maker site lists EchoBoat-160 and EchoBoat-240."},
        {"manufacturer_id": "dji", "name": "DJI", "aliases": ["Da-Jiang Innovations"], "country": "CN", "url": "https://www.dji.com/", "ror_id": "https://ror.org/04fmkfb67", "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["UAV"], "source_ids": ["udmag-p50", "udaily-2016-bootcamp"], "record_status": "draft", "last_verified": ACCESSED, "note": "ROR name is 'Da-Jiang Innovations Science and Technology (China)'."},
        {"manufacturer_id": "sensefly", "name": "senseFly", "aliases": ["SenseFly"], "country": None, "url": None, "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["UAV"], "source_ids": ["udaily-2016-bootcamp"], "record_status": "draft", "last_verified": ACCESSED, "note": "sensefly.com now redirects to eaglenxt.com (page returned 403 text only). No stated ownership link in a source, so no parent_id."},
        {"manufacturer_id": "wingtra", "name": "Wingtra", "aliases": [], "country": None, "url": "https://wingtra.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["UAV"], "source_ids": ["udaily-2025-feb"], "record_status": "draft", "last_verified": ACCESSED, "note": "Maker site returned HTTP 403 to curl on 2026-12-06; country not verified."},
        {"manufacturer_id": "ghost-robotics", "name": "Ghost Robotics", "aliases": [], "country": None, "url": "https://www.ghostrobotics.io/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["UGV"], "source_ids": ["udaily-2025-feb"], "record_status": "draft", "last_verified": ACCESSED, "note": "Maker site lists Vision 60."},
        {"manufacturer_id": "windracers", "name": "Windracers", "aliases": ["Windracers Ltd"], "country": "GB", "url": "https://windracers.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["UAV"], "source_ids": ["bas-ice-flight"], "record_status": "draft", "last_verified": ACCESSED, "note": "BAS page: 'leading UK drone manufacturer Windracers'. Maker site lists the ULTRA aircraft."},
        {"manufacturer_id": "saildrone", "name": "Saildrone", "aliases": ["Saildrone Inc."], "country": None, "url": "https://www.saildrone.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["USV"], "source_ids": ["omao-uxsoc-2024"], "record_status": "draft", "last_verified": ACCESSED, "note": "Maker site lists Explorer, Voyager, Surveyor (and Spectre)."},
        {"manufacturer_id": "codar-ocean-sensors", "name": "CODAR Ocean Sensors", "aliases": ["CODAR"], "country": "US", "url": "https://codar.com/", "ror_id": "https://ror.org/02h6a5d26", "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["HFR"], "source_ids": ["rucool-fac"], "record_status": "draft", "last_verified": ACCESSED, "note": "Maker site lists SeaSonde and RiverSonde."},
        {"manufacturer_id": "liquid-robotics", "name": "Liquid Robotics", "aliases": [], "country": None, "url": "https://www.liquid-robotics.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["USV"], "source_ids": ["ndsf-waveglider"], "record_status": "draft", "last_verified": ACCESSED, "note": "NDSF page: 'purchased through Liquid Robotics'. Maker site returned HTTP 403 to curl; ownership by Boeing not stated in any source read, so no parent_id."},
        {"manufacturer_id": "boeing", "name": "Boeing", "aliases": [], "country": "US", "url": "https://www.boeing.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["AUV"], "source_ids": ["crs-r45757"], "record_status": "draft", "last_verified": ACCESSED, "note": "CRS: Navy selected Boeing (announced 2019-02-13) to build the first Orca XLUUVs; 'Boeing has partnered with the Technical Solutions division of Huntington Ingalls Industries (HII) to build Orca XLUUVs'. ROR has only country-split Boeing entities, no US one."},
        {"manufacturer_id": "general-dynamics-mission-systems", "name": "General Dynamics Mission Systems", "aliases": ["General Dynamics"], "country": "US", "url": "https://gdmissionsystems.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["AUV"], "source_ids": ["navsea-knifefish-2019"], "record_status": "draft_unverified", "last_verified": ACCESSED, "note": "Existing record string. Maker pages (gdmissionsystems.com) returned HTTP 403 from the box. A search excerpt says Knifefish is built on the Bluefin-21 platform; Bluefin Robotics is not given a record because no source read ties it to General Dynamics. Needs a browser check. Parent entity ROR for General Dynamics (US) is https://ror.org/05pyq8e17 but it is not the Mission Systems unit."},
        {"manufacturer_id": "schilling-robotics", "name": "Schilling Robotics", "aliases": ["TechnipFMC Schilling Robotics"], "country": "US", "url": None, "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["ROV"], "source_ids": ["geomar-kiel6000", "marum-quest", "marum-quest4000"], "record_status": "draft", "last_verified": ACCESSED, "note": "GEOMAR: 'manufactured by Schilling Robotics, Davis, California'. MARUM calls the same maker 'TechnipFMC Schilling Robotics'. Parent link to TechnipFMC is only a naming statement on the MARUM page, so not set as parent_id. Maker site not checked."},
        {"manufacturer_id": "ise", "name": "International Submarine Engineering Ltd.", "aliases": ["ISE", "ISE Ltd."], "country": "CA", "url": "https://ise.bc.ca/", "ror_id": "https://ror.org/00rceb094", "wikidata_id": "Q30295255", "parent_id": None, "parent_note": None, "categories": ["ROV", "AUV"], "source_ids": ["mbari-news-ventana", "ise-ventana"], "record_status": "draft", "last_verified": ACCESSED, "note": "Pass 1: built MBARI Ventana (HYSUB 40/1850, 1987); MARUM says it bought SEAL 5000 from ISE (delivered 2007)."},
        {"manufacturer_id": "sub-atlantic", "name": "Sub-Atlantic", "aliases": ["sub-Atlantic"], "country": "GB", "url": None, "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["ROV"], "source_ids": ["geomar-phoca"], "record_status": "draft", "last_verified": ACCESSED, "note": "GEOMAR Phoca page: 'manufactured by sub-Atlantic (Aberdeen, Scotland)'. Maker site not checked; country from the GEOMAR page."},
        {"manufacturer_id": "iqua-robotics", "name": "IQUA Robotics", "aliases": [], "country": None, "url": "https://iquarobotics.com/", "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["AUV"], "source_ids": ["geomar-anton-luise-spec"], "record_status": "draft", "last_verified": ACCESSED, "note": "GEOMAR names IQUA Robotics and Girona 500. Country not stated on the pages read."},
        {"manufacturer_id": "acheron-project", "name": "Acheron Project Pty Ltd", "aliases": [], "country": "AU", "url": None, "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["HOV"], "source_ids": ["whoi-deepseachallenger"], "record_status": "draft", "last_verified": ACCESSED, "note": "WHOI page: built 'in Sydney, Australia, by Acheron Project Pty., Ltd.'"},
        {"manufacturer_id": "chelsea-instruments", "name": "Chelsea Instruments Ltd.", "aliases": [], "country": None, "url": None, "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["towed"], "source_ids": ["whoi-seasoar"], "record_status": "draft", "last_verified": ACCESSED, "note": "WHOI SeaSoar page: 'manufactured by Chelsea Instruments, Ltd.'"},
        {"manufacturer_id": "bauer-maschinen", "name": "Bauer Maschinen GmbH", "aliases": [], "country": "DE", "url": None, "ror_id": None, "wikidata_id": None, "parent_id": None, "parent_note": None, "categories": ["drill"], "source_ids": ["marum-mebo200"], "record_status": "draft", "last_verified": ACCESSED, "note": "MARUM names Bauer Maschinen as co-developer of MeBo200 (builder role is co-developer, so use manufacturer_id on MeBo200 with manufacturer_note 'co-developer with MARUM')."},
    ]


def institutions_add() -> list:
    return [
        {"institution_id": "mbari", "name": "Monterey Bay Aquarium Research Institute", "short_name": "MBARI", "parent_id": None, "type": "research_institute", "country": "US", "url": "https://www.mbari.org/", "ror_id": "https://ror.org/02nb3aq72", "contact_url": None, "aliases": [], "vessel_operator_match": ["Monterey Bay Aquarium Research Institute"], "status": None, "note": "Operates R/V Rachel Carson and R/V Western Flyer (vessel records, if present, link by vessel_operator_match).", "source_ids": []},
        {"institution_id": "gfoe", "name": "Global Foundation for Ocean Exploration", "short_name": "GFOE", "parent_id": None, "type": "research_institute", "country": "US", "url": "https://engineeringfordiscovery.org/", "ror_id": None, "contact_url": None, "aliases": [], "vessel_operator_match": [], "status": None, "note": "GFOE page: Deep Discoverer and Seirios 'were designed, built, and operated by the GFOE team'. Add as developer affiliation on noaa-deep-discoverer and noaa-seirios (existing records). No ROR found.", "source_ids": ["gfoe-dd-seirios"]},
        {"institution_id": "cssf", "name": "Canadian Scientific Submersible Facility", "short_name": "CSSF", "parent_id": None, "type": "national_facility", "country": "CA", "url": "https://ropos.com/", "ror_id": "https://ror.org/01bg6x409", "contact_url": None, "aliases": [], "vessel_operator_match": [], "status": None, "note": "Builds and operates ROPOS per its own specification page.", "source_ids": []},
        {"institution_id": "uh-manoa", "name": "University of Hawaii at Manoa", "short_name": "UH Manoa", "parent_id": None, "type": "university", "country": "US", "url": "https://manoa.hawaii.edu/", "ror_id": "https://ror.org/01wspgy28", "contact_url": None, "aliases": [], "vessel_operator_match": [], "status": None, "note": None, "source_ids": []},
        {"institution_id": "hurl", "name": "Hawaii Undersea Research Laboratory", "short_name": "HURL", "parent_id": "uh-manoa", "type": "lab", "country": "US", "url": "https://www.soest.hawaii.edu/HURL/", "ror_id": None, "contact_url": None, "aliases": [], "vessel_operator_match": [], "status": None, "note": "Operated Pisces IV, Pisces V and RCV-150. Submersible operations suspended after the support ship was decommissioned in 2018.", "source_ids": ["hurl-subops"]},
        {"institution_id": "idsse", "name": "Institute of Deep-sea Science and Engineering, Chinese Academy of Sciences", "short_name": "IDSSE", "parent_id": None, "type": "research_institute", "country": "CN", "url": None, "ror_id": "https://ror.org/050spgz68", "contact_url": None, "aliases": [], "vessel_operator_match": [], "status": None, "note": "Sanya, Hainan. Page URLs for Shenhaiyongshi and Fendouzhe are in pass 1 section 2.12; Doug approved IDSSE pages as sources.", "source_ids": []},
        {"institution_id": "ndsc", "name": "National Deep Sea Center (China)", "short_name": "NDSC", "parent_id": None, "type": "national_facility", "country": "CN", "url": None, "ror_id": None, "contact_url": None, "aliases": [], "vessel_operator_match": [], "status": None, "note": "Operator of Jiaolong. No ROR found. COMRA https://ror.org/04b6jkz71 is related but no source states the relationship, so no parent_id.", "source_ids": []},
        {"institution_id": "niot", "name": "National Institute of Ocean Technology", "short_name": "NIOT", "parent_id": None, "type": "research_institute", "country": "IN", "url": None, "ror_id": "https://ror.org/03maknm89", "contact_url": None, "aliases": [], "vessel_operator_match": [], "status": None, "note": "Developed ROSUB 6000 and is designing MATSYA-6000.", "source_ids": []},
        {"institution_id": "uib", "name": "University of Bergen", "short_name": "UiB", "parent_id": None, "type": "university", "country": "NO", "url": "https://www.uib.no/en", "ror_id": "https://ror.org/03zga2b32", "contact_url": None, "aliases": [], "vessel_operator_match": [], "status": None, "note": "Archived G.O. Sars page states Aglantha was built and delivered to UiB in 1998. ROR looked up 2026-12-07: https://ror.org/03zga2b32 (education, funder, uib.no, Bergen, NO).", "source_ids": ["ror-uib"]},
    ]


def add_affiliation(p: dict, institution_id: str, role: str, source_id: str, note: str) -> None:
    affs = p.setdefault("affiliations", [])
    for a in affs:
        if a.get("institution_id") == institution_id and a.get("role") == role:
            if note and not a.get("note"):
                a["note"] = note
            if source_id:
                ensure_source_id(p, source_id)
                if not a.get("source_id"):
                    a["source_id"] = source_id
            return
    affs.append({
        "institution_id": institution_id,
        "role": role,
        "source_id": source_id,
        "note": note,
    })
    if source_id:
        ensure_source_id(p, source_id)


def apply_platform_updates(by_p: dict) -> list:
    changed = []

    p = by_p["ifremer-nautile"]
    set_spec(p, "Depth rating", value=6000, unit="m", basis="operator_published", source_id="ifr-nautile-detail")
    set_spec(p, "Mass in air", value=19, unit="t", source_id="ifr-nautile-detail")
    set_spec(p, "Length", value=8, unit="m", source_id="ifr-nautile-detail")
    add_spec(p, "Beam", value=3.8, unit="m", source_id="ifr-nautile-detail", canon="beam", basis="operator_published")
    add_spec(p, "Height", value=2.7, unit="m", source_id="ifr-nautile-detail", canon="height", basis="operator_published")
    set_spec(p, "Speed", value=1.7, unit="kn", source_id="ifr-nautile-detail", comment="Maximum travel speed; descent and ascent 0.8 kn.")
    add_spec(p, "Range", value=10, unit="km", source_id="ifr-nautile-detail", basis="operator_published")
    set_spec(
        p, "Endurance",
        value=None, unit="h", source_id="ifr-nautile-detail",
        comment=(
            "Not shown. Detail page (ifr-nautile-detail): maximum dive duration 11 h; "
            "working time on the bottom at 6000 m 6 h. Overview page (fof-nautile): a dive can last up to 8 h "
            "including 6 h on the bottom. The two Ifremer pages disagree, so no endurance value is shown."
        ),
    )
    crew = find_spec(p, "Crew")
    if crew is not None:
        crew["comment"] = "pilot, navigator and passenger"
    add_spec(p, "Payload", value=200, unit="kg", source_id="ifr-nautile-detail", canon="payload", basis="operator_published", comment="scientific equipment capacity; 600 litres volume")
    add_spec(p, "Personnel sphere inner diameter", value=2.1, unit="m", source_id="ifr-nautile-detail", basis="operator_published", comment="titanium alloy, 3 viewports")
    ensure_source_id(p, "ifr-nautile-detail")
    changed.append("ifremer-nautile")

    p = by_p["ifremer-victor6000"]
    p["depth_rating_m"] = {
        "value": 6000, "unit": "m", "basis": "operator_published",
        "source_id": "ifr-victor-detail", "kind": "rated",
        "comment": "'Profondeur d'intervention : 6000 m' (was secondary_published from the ONISEP table)",
    }
    set_spec(p, "Depth rating", value=6000, unit="m", basis="operator_published", source_id="ifr-victor-detail")
    set_spec(p, "Mass in air", value=4.6, unit="t", basis="operator_published", source_id="ifr-victor-detail")
    add_spec(p, "Length", value=3.07, unit="m", source_id="ifr-victor-detail", canon="length", basis="operator_published")
    add_spec(p, "Width", value=2.14, unit="m", source_id="ifr-victor-detail", canon="beam", basis="operator_published")
    add_spec(p, "Height", value=2.77, unit="m", source_id="ifr-victor-detail", canon="height", basis="operator_published")
    set_spec(p, "Speed", value=1, unit="kn", basis="operator_published", source_id="ifr-victor-detail")
    ensure_source_id(p, "ifr-victor-detail")
    changed.append("ifremer-victor6000")

    p = by_p["ifremer-ariane"]
    confirm_spec(p, "Depth rating", 2500, source_id="ifr-ariane-detail", comment="'Immersion : 2500 m'; working range 60 to 2,500 m")
    confirm_spec(p, "Mass in air", 1800, source_id="ifr-ariane-detail")
    confirm_spec(p, "Speed", [0, 2], source_id="ifr-ariane-detail")
    confirm_spec(p, "Endurance", [4, 8], source_id="ifr-ariane-detail")
    confirm_spec(p, "Energy", "20 kWh lithium-ion", source_id="ifr-ariane-detail")
    add_spec(p, "Operational team", value=3, unit="people", source_id="ifr-ariane-detail", basis="operator_published")
    add_spec(p, "Tether", value="Optical fibre; 2,500 m link on L'Europe and offshore vessels, up to 400 m on Cotes de la Manche", source_id="ifr-ariane-detail", basis="operator_published")
    ensure_source_id(p, "ifr-ariane-detail")
    changed.append("ifremer-ariane")

    p = by_p["ifremer-ulyx"]
    confirm_spec(p, "Depth rating", 6000, source_id="ifr-ulyx-detail")
    confirm_spec(p, "Mass in air", 2.7, source_id="ifr-ulyx-detail")
    confirm_spec(p, "Energy", "28 kWh lithium-ion", source_id="ifr-ulyx-detail")
    add_spec(p, "Length", value=4.5, unit="m", source_id="ifr-ulyx-detail", canon="length", basis="operator_published")
    add_spec(p, "Width", value=1.2, unit="m", source_id="ifr-ulyx-detail", canon="beam", basis="operator_published")
    add_spec(p, "Height", value=0.8, unit="m", source_id="ifr-ulyx-detail", canon="height", basis="operator_published")
    set_spec(
        p, "Endurance",
        value=[16, 21], unit="h", source_id="ifr-ulyx-detail", basis="operator_published",
        comment="16 to 21 h on the bottom in real conditions depending on embarked equipment, relief and working depth. Replaces the previous [24, 48] h figure, which was not on the Ifremer pages read.",
    )
    set_spec(
        p, "Speed",
        value="1.5 m/s in route mode; 0.3 to 0.5 m/s in inspection mode",
        unit=None, source_id="ifr-ulyx-detail", basis="operator_published",
        comment="Detail page gives m/s, not knots. Replaces the previous [0, 4] kn figure, which was not on the Ifremer pages read.",
    )
    confirm_spec(p, "Mapping coverage", 20, source_id="fof-ulyx", comment="overview page: more than 80 km and up to 20 km2 per dive")
    ensure_source_id(p, "ifr-ulyx-detail")
    changed.append("ifremer-ulyx")

    p = by_p["ifremer-asterx-idefx"]
    confirm_spec(p, "Length", 4.5, source_id="ifr-asterx-detail")
    confirm_spec(p, "Diameter", 0.7, source_id="ifr-asterx-detail", comment="existing value 0.7 m; page says 0,71 m")
    confirm_spec(p, "Mass in air", 800, source_id="ifr-asterx-detail")
    confirm_spec(p, "Depth rating", 2850, source_id="ifr-asterx-detail", comment="IdefX 2,850 m; AsterX 2,650 m")
    confirm_spec(p, "Speed", [2, 5], source_id="ifr-asterx-detail", comment="optimal 3 kn")
    confirm_spec(p, "Endurance", 16, source_id="ifr-asterx-detail", comment="Li-ion 50 V / 16 kWh, maximum 16 h")
    confirm_spec(p, "Profile length", 100, source_id="ifr-asterx-detail")
    ensure_source_id(p, "ifr-asterx-detail")
    changed.append("ifremer-asterx-idefx")

    p = by_p["geomar-phoca"]
    p["manufacturer_id"] = "sub-atlantic"
    p["model"] = "COMANCHE"
    insert_after(p, "manufacturer_id", "manufacturer_basis", "operator_page")
    changed.append("geomar-phoca")

    p = by_p["marum-seal"]
    p["manufacturer_id"] = "ise"
    changed.append("marum-seal")

    p = by_p["marum-quest5000"]
    p["manufacturer_id"] = "schilling-robotics"
    p["manufacturer"] = "TechnipFMC Schilling Robotics"
    changed.append("marum-quest5000")

    p = by_p["geomar-kiel6000"]
    p["manufacturer_id"] = "schilling-robotics"
    changed.append("geomar-kiel6000")

    p = by_p["noaa-deep-discoverer"]
    add_affiliation(p, "gfoe", "developer", "gfoe-dd-seirios", "'designed, built, and operated by the GFOE team'")
    changed.append("noaa-deep-discoverer")

    p = by_p["noaa-seirios"]
    add_affiliation(p, "gfoe", "developer", "gfoe-dd-seirios", "'designed, built, and operated by the GFOE team'")
    changed.append("noaa-seirios")

    p = by_p["whoi-jason"]
    for a in p.get("affiliations") or []:
        if a.get("institution_id") == "whoi-dsl" and a.get("role") == "developer":
            a["source_id"] = "whoi-jason-ndsf"
            a["note"] = "designed and built by WHOI's Deep Submergence Laboratory and funded by the National Science Foundation"
            break
    ensure_source_id(p, "whoi-jason-ndsf")
    changed.append("whoi-jason")

    return changed


def apply_manufacturer_assignments(by_p: dict) -> list:
    changed = []
    for pid in RUTGERS_RU:
        MFR_ASSIGN[pid] = "teledyne"

    string_changes = {
        "ud-gavia": "Teledyne Gavia",
        "ud-remus-600": "Hydroid",
        "ud-remus-100": "Hydroid",
        "ud-z-boat": "Teledyne Oceanscience",
        "anfog-slocum": "Teledyne Webb Research",
        "navoceano-lbs-g": "Teledyne Webb Research",
        "navy-orca-xluuv": "Boeing",
    }
    basis = {
        "ud_275": "maker_page_product_name",
        "sams-remus": "maker_page_product_name",
        "noaa-uxsoc-kelpie": "maker_page_product_name",
        "geomar-phoca": "operator_page",
        "navy-mk18-mod2": "operator_page",
        "navy-knifefish": "operator_page",
    }

    for p in by_p.values():
        pid = p["platform_id"]
        mid = MFR_ASSIGN.get(pid, None)
        insert_after(p, "manufacturer", "manufacturer_id", mid)
        if pid in string_changes:
            p["manufacturer"] = string_changes[pid]
        if pid in basis:
            insert_after(p, "manufacturer_id", "manufacturer_basis", basis[pid])
        if mid is not None or pid in MFR_ASSIGN or pid in string_changes or pid in basis:
            changed.append(pid)

    # Special cases that also clear or move free-text.
    otis = by_p["ud-otis-rov"]
    old = otis.get("manufacturer")
    otis["model"] = "OTIS"
    otis["manufacturer"] = None
    otis["manufacturer_id"] = None
    if old:
        otis["model_note"] = old

    seaglider = by_p["anfog-seaglider"]
    old = seaglider.get("manufacturer")
    seaglider["manufacturer"] = None
    seaglider["manufacturer_id"] = None
    if old and not seaglider.get("model_note"):
        seaglider["model_note"] = old

    aoml = by_p["noaa-aoml-hurricane-gliders"]
    aoml["manufacturer"] = None
    aoml["model"] = None
    aoml["manufacturer_id"] = None

    mk1 = by_p["navy-mk18-mod1"]
    mk1["manufacturer"] = None
    mk1["manufacturer_id"] = None
    insert_after(mk1, "manufacturer_id", "manufacturer_note", "maker not stated in checked official sources")

    orca = by_p["navy-orca-xluuv"]
    insert_after(
        orca, "manufacturer_id", "manufacturer_note",
        "CRS: Boeing has partnered with the Technical Solutions division of Huntington Ingalls Industries (HII) to build Orca XLUUVs.",
    )

    return sorted(set(changed))


def apply_kaiko_alias(plat: dict, extra: dict, vessels: list) -> None:
    aliases = extra.setdefault("platform_aliases", {})
    notes = extra.setdefault("platform_alias_notes", {})
    aliases["MV-0495"] = "jamstec-kaiko"
    notes["MV-0495"] = (
        "Maps to the existing jamstec-kaiko record (Mk-IV, 2013), not to the lost original vehicle. "
        "Old links to vessel.html?id=MV-0495 open the platform page."
    )
    extra["updated"] = TODAY
    kaiko = next(p for p in plat["platforms"] if p["platform_id"] == "jamstec-kaiko")
    ves = next(v for v in vessels if v["id"] == "MV-0495")
    kaiko["vessel_id"] = "MV-0495"
    legacy = kaiko.get("legacy_ids") or []
    for x in ["MV-0495", "researchvessels.org shipID 724"]:
        if x not in legacy:
            legacy.append(x)
    kaiko["legacy_ids"] = legacy
    # Copy only the vessel-directory URL already on the row.
    kaiko["legacy_vessel_record"] = {
        "id": ves.get("id"),
        "name": ves.get("name"),
        "type": ves.get("type"),
        "owner": ves.get("owner"),
        "operator": ves.get("operator"),
        "country": ves.get("country"),
        "rvorg": ves.get("rvorg"),
        "url": ves.get("url"),
        "src": ves.get("src"),
    }


def extend_manufacturers(mfr: dict) -> None:
    for rec in mfr["manufacturers"]:
        for k in UG2_NEW_NULLS:
            if k not in rec:
                rec[k] = None
        if "aliases" not in rec:
            rec["aliases"] = []
        if "source_ids" not in rec:
            rec["source_ids"] = []
    by = {m["manufacturer_id"]: m for m in mfr["manufacturers"]}
    teledyne = by["teledyne"]
    teledyne["name"] = "Teledyne Webb Research"
    teledyne["aliases"] = [
        "Webb Research",
        "Webb Research Corporation",
        "Teledyne Webb",
        "Teledyne Webb Research (Teledyne Marine)",
    ]
    teledyne["parent_id"] = "teledyne-marine"
    teledyne["country"] = "US"
    teledyne["source_ids"] = ["tm-webb", "ioos-dac-ru", "anfog-slocum"]
    existing = {m["manufacturer_id"] for m in mfr["manufacturers"]}
    for rec in manufacturers_add():
        if rec["manufacturer_id"] not in existing:
            mfr["manufacturers"].append(rec)
            existing.add(rec["manufacturer_id"])
    note = mfr.get("note") or ""
    extra = (
        " 2026-12-07 Stage 1: added country, aliases, ror_id, wikidata_id, parent_id, "
        "parent_note, source_ids and note. UG2 entries keep their original fields with nulls "
        "for the new ones except Teledyne Webb Research (id teledyne kept)."
    )
    if "Stage 1" not in note:
        mfr["note"] = note.rstrip() + extra


def apply(plat: dict, inst: dict, mfr: dict, extra: dict, vessels: list) -> dict:
    for src in sources_add():
        add_source(plat, src)

    # Existing Navy sources: record the 2026-12-06 browser check without duplicating the id.
    mk18 = plat["sources"].get("navsea-mk18-2023")
    if mk18:
        mk18["accessed"] = ACCESSED
        mk18["published"] = "2023-02-03"
        note = mk18.get("note") or ""
        extra_note = (
            " Browser check 2026-12-06: 'the MK 18 Mod 2 UUV program began production in 2012 "
            "through competitively awarded contracts with Hydroid, Inc. in Pocasset, Massachusetts "
            "(now owned by Huntington Ingalls Industries (HII)).'"
        )
        if "Browser check 2026-12-06" not in note:
            mk18["note"] = (note + extra_note).strip()
    kf = plat["sources"].get("navsea-knifefish-2019")
    if kf:
        kf["published"] = "2019-08-26"
        kf["accessed"] = ACCESSED

    plat["status_labels"] = dict(PLAT_STATUS_LABELS)
    plat["manufacturer_basis_labels"] = dict(MANUFACTURER_BASIS_LABELS)
    vc = list(plat.get("vehicle_classes") or [])
    if "drill" not in vc:
        if "ship" in vc:
            vc.insert(vc.index("ship"), "drill")
        else:
            vc.append("drill")
        plat["vehicle_classes"] = vc
    plat["status_note"] = (
        "Platform status vocabulary (Stage 1, 2026-12-07): Active, Unknown, Probable, Dormant, "
        "Unconfirmed, Under Construction, Retired, Lost. Lost is platforms only; ships that were "
        "lost still map to Retired. Dormant was already in the set. Ship statuses live in "
        "data/vessel_status.json."
    )

    extend_manufacturers(mfr)

    have = {i["institution_id"] for i in inst["institutions"]}
    added_inst = []
    skipped_inst = []
    for rec in institutions_add():
        if rec["institution_id"] in have:
            skipped_inst.append(rec["institution_id"])
            continue
        rec["vessel_ids"] = rec.get("vessel_ids") or []
        rec["platform_count_direct"] = 0
        inst["institutions"].append(rec)
        have.add(rec["institution_id"])
        added_inst.append(rec["institution_id"])

    by_i = {i["institution_id"]: i for i in inst["institutions"]}
    soi = by_i["soi"]
    soi["ror_id"] = "https://ror.org/02bkxyz57"
    soi["country"] = "US"
    if "ror-soi" not in (soi.get("source_ids") or []):
        soi.setdefault("source_ids", []).append("ror-soi")
    oet = by_i["oet"]
    oet["ror_id"] = "https://ror.org/00rnnfh78"
    if "ror-oet" not in (oet.get("source_ids") or []):
        oet.setdefault("source_ids", []).append("ror-oet")

    fill_vessel_ids([i for i in inst["institutions"] if i["institution_id"] in added_inst], vessels)

    by_p = {p["platform_id"]: p for p in plat["platforms"]}
    updated = apply_platform_updates(by_p)
    assigned = apply_manufacturer_assignments(by_p)
    apply_kaiko_alias(plat, extra, vessels)

    recompute_counts(inst["institutions"], plat["platforms"])

    plat["generated"] = TODAY
    note = plat.get("note") or ""
    extra_note = (
        " Schema 0.5-draft (2026-12-07, Stage 1): platform_class drill; status Lost (platforms only) "
        "and Dormant (already present); manufacturer_id, optional manufacturer_note and "
        "manufacturer_basis; free-text manufacturer kept for display. See "
        "data/schema/Platform_Stage_1_2026-12-07.md."
    )
    if "Stage 1" not in note:
        plat["note"] = note.rstrip() + extra_note

    inst["generated"] = TODAY
    inote = inst.get("note") or ""
    iextra = (
        " 2026-12-07 Stage 1: added mbari, gfoe, cssf, uh-manoa, hurl, idsse, ndsc, niot, uib; "
        "SOI and OET ROR ids set."
    )
    if "Stage 1" not in inote:
        inst["note"] = inote.rstrip() + iextra

    return {
        "added_institutions": added_inst,
        "skipped_institutions": skipped_inst,
        "platform_updates": updated,
        "manufacturer_assignments": assigned,
        "n_manufacturers": len(mfr["manufacturers"]),
        "n_sources": len(plat["sources"]),
    }


def validate(plat: dict, inst: dict, mfr: dict, extra: dict, vessels: list) -> list[str]:
    errors = []
    mids = {m["manufacturer_id"] for m in mfr["manufacturers"]}
    for m in mfr["manufacturers"]:
        pid = m.get("parent_id")
        if pid and pid not in mids:
            errors.append(f"manufacturer {m['manufacturer_id']} parent_id {pid} is missing")
        if pid and pid == m["manufacturer_id"]:
            errors.append(f"manufacturer {m['manufacturer_id']} parent_id is itself")
        for sid in m.get("source_ids") or []:
            if sid not in plat["sources"]:
                errors.append(f"manufacturer {m['manufacturer_id']} source_id {sid} is missing")
    pids = {p["platform_id"] for p in plat["platforms"]}
    labels = plat.get("status_labels") or {}
    classes = set(plat.get("vehicle_classes") or [])
    iids = {i["institution_id"] for i in inst["institutions"]}
    for p in plat["platforms"]:
        if "manufacturer_id" not in p:
            errors.append(f"{p['platform_id']} missing manufacturer_id")
        mid = p.get("manufacturer_id")
        if mid is not None and mid not in mids:
            errors.append(f"{p['platform_id']} manufacturer_id {mid} is missing")
        st = p.get("status")
        if st not in labels:
            errors.append(f"{p['platform_id']} status {st!r} not in status_labels")
        pc = p.get("platform_class")
        if pc and pc not in classes:
            errors.append(f"{p['platform_id']} platform_class {pc!r} not in vehicle_classes")
        for a in p.get("affiliations") or []:
            if a.get("institution_id") not in iids:
                errors.append(f"{p['platform_id']} affiliation {a.get('institution_id')} is missing")
        basis = p.get("manufacturer_basis")
        if basis and basis not in (plat.get("manufacturer_basis_labels") or {}):
            errors.append(f"{p['platform_id']} manufacturer_basis {basis!r} is not in labels")
    vidset = {v["id"] for v in vessels}
    aliases = extra.get("platform_aliases") or {}
    for k, v in aliases.items():
        if k not in vidset:
            errors.append(f"platform_aliases key {k} is not in vessels.json")
        if v not in pids:
            errors.append(f"platform_aliases value {v} (from {k}) is not in platforms.json")
    if "drill" not in classes:
        errors.append("vehicle_classes missing drill")
    if "Lost" not in labels:
        errors.append("status_labels missing Lost")
    if "Dormant" not in labels:
        errors.append("status_labels missing Dormant")
    if "Listed" in labels:
        errors.append("status_labels still has Listed")
    return errors


def patch_sitemap(inst_ids: list[str]) -> None:
    text = SITEMAP_PATH.read_text(encoding="utf-8")
    if "manufacturers.html" not in text:
        needle = "  <url><loc>https://researchvessels.org/institutions.html</loc><lastmod>2026-11-27</lastmod></url>\n"
        insert = (
            needle
            + "  <url><loc>https://researchvessels.org/manufacturers.html</loc><lastmod>2026-12-07</lastmod></url>\n"
        )
        if needle in text:
            text = text.replace(needle, insert, 1)
        else:
            text = text.replace(
                "</urlset>",
                "  <url><loc>https://researchvessels.org/manufacturers.html</loc><lastmod>2026-12-07</lastmod></url>\n</urlset>",
                1,
            )
    block = ""
    for iid in inst_ids:
        loc = f"institution.html?id={iid}"
        if loc not in text:
            block += f"  <url><loc>https://researchvessels.org/{loc}</loc><lastmod>2026-12-07</lastmod></url>\n"
    if block:
        marker = "  <url><loc>https://researchvessels.org/institution.html?id=saildrone</loc><lastmod>2026-12-07</lastmod></url>\n"
        if marker in text:
            text = text.replace(marker, marker + block, 1)
        else:
            text = text.replace("</urlset>", block + "</urlset>", 1)
    SITEMAP_PATH.write_text(text, encoding="utf-8")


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
    dump_json(MFR_PATH, mfr, True)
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
        ROOT / "data" / "manufacturers.js",
        "/* Generated from data/manufacturers.json. DRAFT. License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n",
        "window.RV_MANUFACTURERS=",
        mfr,
    )
    write_js(
        ROOT / "data" / "vessel_extra.js",
        "/* Generated from data/vessel_extra.json (curated). */\n",
        "window.RV_EXTRA=",
        extra,
        semicolon=False,
    )
    patch_sitemap(stats["added_institutions"])
    errs = validate(plat, inst, mfr, extra, vessels)
    stats["validate_errors"] = errs
    print(json.dumps(stats, indent=1))
    return 0 if not errs else 1


if __name__ == "__main__":
    sys.exit(main())
