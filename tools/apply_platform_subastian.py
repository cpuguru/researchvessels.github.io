#!/usr/bin/env python3
"""Fill gaps on the Stage 2 ROV SuBastian record from SOI primary pages.

Does not add SuBastian to vessels.json. Does not store photos (SOI pages do not
state a reuse licence). Specs already on the record are re-checked against the
current SOI spec page; values are unchanged.

Writes JSON plus the compact .js twins used for file:// pages. Run with
--validate to check sourced values without writing files.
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
TODAY = "2026-12-08"
ACCESSED = "2026-12-08"
PID = "soi-subastian"
MFR_ID = "schmidt-ocean-institute"
SPEC_SID = "soi-subastian"
GUAM_SID = "soi-subastian-guam"
ANT_SID = "soi-subastian-antarctica"
DOLD_SID = "soi-subastian-doldrums-2026"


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
        if k == "accessed" and v:
            existing[k] = v
            continue
        if existing.get(k) in (None, "") and v not in (None, ""):
            existing[k] = v


def ensure_source_id(p: dict, sid: str) -> None:
    ids = p.setdefault("source_ids", [])
    if sid not in ids:
        ids.append(sid)


def src_rec(sid: str, title: str, url: str, publisher: str, stype: str = "operator_page", published=None, note=None) -> dict:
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


def sensor(kind, name, source_id, *, maker=None, model=None, notes=None, evidence=None):
    return {
        "kind": kind,
        "name": name,
        "maker": maker,
        "model": model,
        "serial_number": None,
        "calibration_date": None,
        "notes": notes,
        "source_id": source_id,
        "evidence": evidence,
        "as_of": ACCESSED,
    }


def sources_add() -> list:
    return [
        src_rec(
            SPEC_SID,
            "ROV SuBastian (Schmidt Ocean Institute)",
            "https://schmidtocean.org/technology/robotic-platforms/4500-m-remotely-operated-vehicle-rov/",
            "Schmidt Ocean Institute",
        ),
        src_rec(
            GUAM_SID,
            "One step closer to the seafloor: new underwater robotic vehicle tested off Guam",
            "https://schmidtocean.org/one-step-closer-seafloor-new-underwater-robotic-vehicle-tested-guam/",
            "Schmidt Ocean Institute",
            published="2016-08-23",
            note="SOI press release. First submersible vehicle SOI designed and built. Sea trials off Guam, summer 2016.",
        ),
        src_rec(
            ANT_SID,
            "Schmidt Ocean Institute Completes First Expedition To Antarctica",
            "https://schmidtocean.org/schmidt-ocean-institute-first-expedition-to-antarctica/",
            "Schmidt Ocean Institute",
            published="2025-02-21",
            note="SOI press release. Eight ROV SuBastian dives; calls SuBastian the institute's remotely operated vehicle. Expedition ended in early January 2025.",
        ),
        src_rec(
            DOLD_SID,
            "The Doldrums Fracture Zone is Anything but Dull",
            "https://schmidtocean.org/the-doldrums-fracture-zone-is-anything-but-dull/",
            "Schmidt Ocean Institute",
            published="2026-07-07",
            note="SOI press release. Doldrums expedition last dive used ROV SuBastian from R/V Falkor (too).",
        ),
    ]


def soi_manufacturer() -> dict:
    return {
        "manufacturer_id": MFR_ID,
        "name": "Schmidt Ocean Institute",
        "aliases": [
            "SOI",
        ],
        "country": "US",
        "url": "https://schmidtocean.org/",
        "ror_id": None,
        "wikidata_id": None,
        "parent_id": None,
        "parent_note": None,
        "categories": [
            "ROV",
        ],
        "source_ids": [
            GUAM_SID,
        ],
        "record_status": "draft",
        "last_verified": ACCESSED,
        "note": "SOI 23 August 2016 press release: first submersible vehicle SOI designed and built. In-house builder of SuBastian, not a commercial vehicle maker.",
    }


def sensors() -> list:
    sid = SPEC_SID
    return [
        sensor(
            "CTD", "CTD Sensor", sid,
            maker="Seabird", model="FastCAT SBE49",
            evidence="Standard Science Sensors: CTD Sensor - Seabird FastCAT SBE49",
        ),
        sensor(
            "oxygen", "Oxygen Sensor", sid,
            maker="Aanderaa", model="3841 O2 Optode",
            evidence="Standard Science Sensors: Oxygen Sensor - Aanderaa 3841 O2 Optode",
        ),
        sensor(
            "other", "Temperature probe", sid,
            maker=None, model="PT100",
            notes="High-temperature probe up to 600 C; no closer sensor_kinds term.",
            evidence="Standard Science Sensors: Temperature probe - PT100 up to 600 C",
        ),
        sensor(
            "video", "Situational Video", sid,
            maker="SOI", model="Z71",
            notes="4K. Spec page lists this as situational video.",
            evidence="Camera Systems: Situational Video - SOI Z71, 4K",
        ),
        sensor(
            "video", "Science Camera", sid,
            maker="SULIS Subsea", model="Z70",
            notes="4K.",
            evidence="Camera Systems: Science Camera - SULIS Subsea Z70, 4K",
        ),
        sensor(
            "video", "HD Cameras (4)", sid,
            maker="DSPL", model="FlexLink HD Multi SeaCam",
            evidence="Camera Systems: HD Cameras (4) - DSPL FlexLink HD Multi SeaCam",
        ),
        sensor(
            "scanning sonar", "Scanning sonar", sid,
            maker="Tritech", model="Super SeaKing DST",
            evidence="Sonar Systems: Tritech - Super SeaKing DST",
        ),
        sensor(
            "forward-looking sonar", "Imaging sonar", sid,
            maker="Teledyne Marine", model="Blueview M900",
            evidence="Sonar Systems: Teledyne Marine - Blueview M900",
        ),
        sensor(
            "multibeam", "Multibeam sonar", sid,
            maker="Kongsberg", model="M3 Multibeam Sonar",
            evidence="Sonar Systems: Kongsberg M3 Multibeam Sonar",
        ),
        sensor(
            "gyrocompass", "Inertial Measurement Unit (IMU)", sid,
            maker="Sonardyne", model="Lodestar",
            notes="Listed as IMU; mapped to gyrocompass.",
            evidence="Core Navigation Systems: Inertial Measurement Unit (IMU) - Sonardyne Lodestar",
        ),
        sensor(
            "INS", "Inertial Navigation System (INS)", sid,
            maker="Sonardyne", model="SPRINT",
            evidence="Core Navigation Systems: Inertial Navigation System (INS) - Sonardyne SPRINT",
        ),
        sensor(
            "USBL", "USBL transponder", sid,
            maker="Sonardyne", model="WMT",
            evidence="Core Navigation Systems: Ultra-Short Baseline (USBL) Transponder - Sonardyne WMT",
        ),
        sensor(
            "DVL", "Doppler Velocity Log (DVL)", sid,
            maker="Sonardyne", model="Syrinx",
            evidence="Core Navigation Systems: Doppler Velocity Log (DVL) - Sonardyne Syrinx",
        ),
    ]


def applications() -> list:
    return [
        "Deployment and recovery of equipment",
        "Physical sample collection and recovery",
        "Reconnaissance operations",
        "Seafloor mapping",
        "Seawater characterization including chemical and thermal data collection",
        "Telepresence operations / virtual participation",
        "Visually immersive remote operations with ultra-high definition (UHD) pan-zoom-tilt (PZT) camera for scientific video acquisition",
    ]


def apply(plat: dict, inst: dict, mfr: dict) -> dict:
    for src in sources_add():
        add_source(plat, src)

    have_m = {row["manufacturer_id"] for row in mfr["manufacturers"]}
    added_mfr = False
    if MFR_ID not in have_m:
        mfr["manufacturers"].append(soi_manufacturer())
        added_mfr = True

    by_p = {p["platform_id"]: p for p in plat["platforms"]}
    if PID not in by_p:
        raise RuntimeError("missing platform " + PID)
    p = by_p[PID]

    p["aliases"] = ["SuBastian"]
    p["manufacturer"] = "Schmidt Ocean Institute"
    p["manufacturer_id"] = MFR_ID
    p["manufacturer_basis"] = "operator_page"
    p["manufacturer_note"] = (
        "Designed and built in house. SOI 23 August 2016 press release: first "
        "submersible vehicle SOI designed and built."
    )
    p["ownership_type"] = "owned"
    p["ownership_note"] = (
        "SOI 21 February 2025 press release calls SuBastian the institute's "
        "remotely operated vehicle (ROV). The 23 August 2016 press release "
        "calls it its new ROV and the first submersible vehicle SOI designed "
        "and built."
    )
    p["status"] = "Active"
    p["status_date"] = "2026-07-07"
    p["status_basis"] = (
        "SOI press release dated 7 July 2026: the Doldrums Fracture Zone "
        "expedition's last dive used ROV SuBastian. An earlier SOI press "
        "release dated 21 February 2025 reports eight SuBastian dives on the "
        "first Antarctica expedition, which ended in early January 2025."
    )
    for spec in p.get("specs") or []:
        spec["as_of"] = ACCESSED
    d = p.get("depth_rating_m")
    if isinstance(d, dict):
        d["as_of"] = ACCESSED
    p["sensors"] = sensors()
    p["applications"] = applications()
    p["affiliations"] = [
        {"institution_id": "soi", "role": "owner", "source_id": ANT_SID, "note": "the institute's remotely operated vehicle (ROV)"},
        {"institution_id": "soi", "role": "operator", "source_id": SPEC_SID, "note": "SOI robotic research program; used on R/V Falkor (too)"},
        {"institution_id": "soi", "role": "developer", "source_id": GUAM_SID, "note": "in house"},
    ]
    p["support_vessels"] = [
        {
            "vessel_id": "MV-0312",
            "name": "R/V Falkor (too)",
            "role": "usual ship",
            "source_id": SPEC_SID,
            "date": ACCESSED,
            "evidence_period": "2026-05/2026-07",
            "evidence": (
                "SOI spec page: research capabilities for use on R/V Falkor (too). "
                "SOI 7 July 2026 press release: SuBastian dives from Falkor (too) "
                "on the Doldrums expedition."
            ),
            "verified": True,
            "note": None,
        }
    ]
    ensure_source_id(p, SPEC_SID)
    ensure_source_id(p, GUAM_SID)
    ensure_source_id(p, ANT_SID)
    ensure_source_id(p, DOLD_SID)
    p["data_completeness"] = "partial"
    p["provenance"] = {
        "record_status": "draft",
        "last_verified": ACCESSED,
        "verified_by": "Compiled from public pages of the operator (see Sources); not checked by the operator.",
        "gaps": [
            "No home site named on the SOI spec page or the press releases read",
            "No public platform identifier on SOI or R2R pages",
            "No data endpoint URL on the SOI spec page",
            "SOI pages show photos but do not state a reuse licence; photos not stored",
            "Sampling systems (Niskin bottles, suction sampler, push cores, bioboxes) are listed on the spec page and are not stored as sensors",
        ],
    }

    counts = {i["institution_id"]: 0 for i in inst["institutions"]}
    for rec in plat["platforms"]:
        seen = set()
        for a in rec.get("affiliations") or []:
            iid = a.get("institution_id")
            if iid in counts and iid not in seen:
                counts[iid] += 1
                seen.add(iid)
    for i in inst["institutions"]:
        i["platform_count_direct"] = counts.get(i["institution_id"], 0)

    return {"platform_id": PID, "added_manufacturer": added_mfr}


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


def validate(plat: dict, inst: dict, mfr: dict) -> list[str]:
    errors = []
    by_p = {p["platform_id"]: p for p in plat["platforms"]}
    by_m = {row["manufacturer_id"]: row for row in mfr["manufacturers"]}
    by_i = {i["institution_id"]: i for i in inst["institutions"]}
    p = by_p.get(PID)
    if not p:
        return ["missing platform " + PID]
    if p.get("status") != "Active":
        errors.append("status must be Active")
    if p.get("status_date") != "2026-07-07":
        errors.append("status_date must be 2026-07-07")
    if "2026" not in (p.get("status_basis") or "") or "SuBastian" not in (p.get("status_basis") or ""):
        errors.append("status_basis must cite 2026 SuBastian use")
    if p.get("ownership_type") != "owned":
        errors.append("ownership_type must be owned")
    if p.get("manufacturer_id") != MFR_ID:
        errors.append("manufacturer_id must be " + MFR_ID)
    if MFR_ID not in by_m:
        errors.append("manufacturer record missing")
    if p.get("photos"):
        errors.append("photos must stay empty")
    if p.get("external_ids") not in ({}, None):
        errors.append("external_ids must stay empty")
    if p.get("data_endpoints"):
        errors.append("data_endpoints must stay empty")
    if p.get("home_site") is not None:
        errors.append("home_site must stay null")
    roles = {(a.get("institution_id"), a.get("role")) for a in p.get("affiliations") or []}
    for need in (("soi", "owner"), ("soi", "operator"), ("soi", "developer")):
        if need not in roles:
            errors.append("missing affiliation " + "/".join(need))
    kinds = {s.get("kind") for s in p.get("sensors") or []}
    for k in ("CTD", "oxygen", "video", "multibeam", "DVL", "USBL", "INS"):
        if k not in kinds:
            errors.append("missing sensor kind " + k)
    apps = p.get("applications") or []
    if "Seafloor mapping" not in apps:
        errors.append("applications must include Seafloor mapping")
    beam = next((s for s in p.get("specs") or [] if s.get("canon") == "beam"), None)
    if not beam or beam.get("value") != 2.2:
        errors.append("width must stay 2.2 m")
    depth = p.get("depth_rating_m") or {}
    if depth.get("value") != 4500:
        errors.append("depth rating must stay 4500 m")
    sv = (p.get("support_vessels") or [{}])[0]
    if sv.get("vessel_id") != "MV-0312":
        errors.append("support vessel must stay MV-0312")
    gaps = p.get("provenance", {}).get("gaps") or []
    if not any("photos" in g.lower() for g in gaps):
        errors.append("provenance.gaps must flag photos")
    for sid in (SPEC_SID, GUAM_SID, ANT_SID, DOLD_SID):
        if sid not in plat["sources"]:
            errors.append("missing source " + sid)
        elif not (plat["sources"][sid].get("url") or "").startswith("https://schmidtocean.org/"):
            errors.append("source " + sid + " is not an SOI URL")
        if sid not in (p.get("source_ids") or []):
            errors.append("record missing source_id " + sid)
    for a in p.get("affiliations") or []:
        if a.get("institution_id") not in by_i:
            errors.append("unknown affiliation " + str(a.get("institution_id")))
        if not a.get("source_id") or a["source_id"] not in plat["sources"]:
            errors.append("affiliation missing source")
    for s in p.get("sensors") or []:
        if not s.get("source_id") or s["source_id"] not in plat["sources"]:
            errors.append("sensor " + str(s.get("name")) + " missing source")
        if s.get("kind") not in (plat.get("sensor_kinds") or []):
            errors.append("sensor kind not in vocabulary: " + str(s.get("kind")))
    for spec in p.get("specs") or []:
        if spec.get("value") is not None and not spec.get("source_id"):
            errors.append("spec missing source_id")
    expected = {
        "depth_rating": (4500, "m"),
        "length": (2.7, "m"),
        "beam": (2.2, "m"),
        "height": (1.8, "m"),
        "mass_in_air": (3200, "kg"),
        "payload": (200, "kg"),
        "speed": (3, "kn"),
    }
    by_c = {s.get("canon"): s for s in p.get("specs") or []}
    for canon, (val, unit) in expected.items():
        s = by_c.get(canon)
        if not s or s.get("value") != val or s.get("unit") != unit:
            errors.append("spec " + canon + " does not match the current SOI page")
    return errors


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--validate", action="store_true")
    args = ap.parse_args(argv)
    plat = load_json(PLAT_PATH)
    inst = load_json(INST_PATH)
    mfr = load_json(MFR_PATH)
    if args.validate:
        errs = validate(plat, inst, mfr)
        print(json.dumps({"ok": not errs, "errors": errs}, indent=1))
        return 0 if not errs else 1

    stats = apply(plat, inst, mfr)
    dump_json(PLAT_PATH, plat, True)
    dump_json(INST_PATH, inst, True)
    dump_json(MFR_PATH, mfr, True)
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
    errs = validate(plat, inst, mfr)
    by_p = {p["platform_id"]: p for p in plat["platforms"]}
    dash_hits = dash_scan(by_p.get(PID), PID)
    for src in sources_add():
        dash_hits.extend(dash_scan(src, "source:" + src["source_id"]))
    dash_hits.extend(dash_scan(soi_manufacturer(), "mfr:" + MFR_ID))
    stats["validate_errors"] = errs
    stats["em_en_dash_hits"] = dash_hits
    print(json.dumps(stats, indent=1))
    if dash_hits:
        print("em/en dash hits: " + ", ".join(dash_hits), file=sys.stderr)
        return 1
    return 0 if not errs else 1


if __name__ == "__main__":
    sys.exit(main())
