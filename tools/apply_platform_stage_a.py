#!/usr/bin/env python3
"""Apply Stage A owner decisions to the platform registry.

Writes JSON plus the compact .js twins used for file:// pages (same pattern as
tests/tools/inject_xss_phase2.py and tools/r2r_import.py write_js).

Coverage of free-text owner/operator fields against institution links is checked
before those fields are dropped. Run with --check-only to print the report
without writing files.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAT_PATH = ROOT / "data" / "platforms.json"
INST_PATH = ROOT / "data" / "institutions.json"
VES_PATH = ROOT / "data" / "vessels.json"
TODAY = "2026-12-07"

PLAT_STATUS_LABELS = {
    "Active": "Used or published within about 12 months of the last check",
    "Unknown": "No dated use confirmed",
    "Probable": "Seen in use 2021-2025, nothing newer found",
    "Dormant": "Data trail stopped; no use found for several years",
    "Unconfirmed": "Not yet verified: a legacy record, only old evidence, or no evidence of use",
    "Under Construction": "Being built or fitted out; not yet delivered or in service",
    "Retired": "Reported retired, lost, replaced or out of service, or its program ended",
}

FILLER = re.compile(
    r"\b("
    r"and|the|of|for|inc|ltd|llc|co|pty|a|an|in|on|at|by|with|from|to|or|as|"
    r"its|their|national|programmes|programs|programme|program|coordinated|"
    r"facility|sub-facility|subfacility|mooring|moorings|array|station|time|"
    r"series|southern|ocean|sediment|trap|flux|air|sea|deep|water|arrays|"
    r"observatory|named|plus|also|ran|a|group|lab|unit"
    r")\b",
    re.I,
)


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


def norm(s: str) -> str:
    t = s.lower()
    t = t.replace("&", " and ")
    t = re.sub(r"[^a-z0-9]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def inst_names(inst: dict) -> set[str]:
    out = set()
    for x in [inst.get("name"), inst.get("short_name")]:
        if x:
            out.add(norm(x))
    for a in inst.get("aliases") or []:
        if a:
            out.add(norm(a))
    for a in inst.get("vessel_operator_match") or []:
        if a:
            out.add(norm(a))
    return {x for x in out if x}


def chain_names(iid: str, by_id: dict) -> set[str]:
    names: set[str] = set()
    seen = set()
    cur = by_id.get(iid)
    n = 0
    while cur and cur["institution_id"] not in seen and n < 12:
        seen.add(cur["institution_id"])
        names |= inst_names(cur)
        parent = cur.get("parent_id")
        cur = by_id.get(parent) if parent else None
        n += 1
    return names


def fragments(text: str) -> list[str]:
    parts = re.split(r"[;/,(]| and ", text)
    out = []
    for p in parts:
        p = p.strip(" ).")
        p = re.sub(r"\s+", " ", p).strip()
        if p:
            out.append(p)
    return out or [text]


def covered(text: str, names: set[str]) -> bool:
    if not text or not str(text).strip():
        return True
    n = norm(text)
    if not n:
        return True
    if n in names:
        return True
    if any(n in x or x in n for x in names if len(x) >= 3 and len(n) >= 3):
        return True
    leftover = []
    for frag in fragments(text):
        fn = norm(frag)
        if not fn:
            continue
        if fn in names or any(fn in x or x in fn for x in names if len(x) >= 3 and len(fn) >= 3):
            continue
        stripped = FILLER.sub(" ", fn)
        stripped = re.sub(r"\s+", " ", stripped).strip()
        if not stripped:
            continue
        if any(stripped in x or x in stripped for x in names if len(x) >= 3):
            continue
        leftover.append(frag)
    return not leftover


def coverage_report(platforms: list, institutions: list) -> dict:
    by_id = {i["institution_id"]: i for i in institutions}
    rows = []
    gaps = []
    for p in platforms:
        names: set[str] = set()
        for a in p.get("affiliations") or []:
            iid = a.get("institution_id")
            if iid in by_id:
                names |= chain_names(iid, by_id)
        rec = {
            "platform_id": p["platform_id"],
            "owner_org": p.get("owner_org"),
            "operator_org": p.get("operator_org"),
            "operating_unit": p.get("operating_unit"),
            "owner_ok": covered(p.get("owner_org") or "", names),
            "operator_ok": covered(p.get("operator_org") or "", names),
            "unit_ok": covered(p.get("operating_unit") or "", names),
            "aff_ids": [a.get("institution_id") for a in (p.get("affiliations") or [])],
        }
        rows.append(rec)
        if not (rec["owner_ok"] and rec["operator_ok"] and rec["unit_ok"]):
            gaps.append(rec)
    return {
        "n": len(rows),
        "gaps": gaps,
        "with_owner": sum(1 for r in rows if r["owner_org"]),
        "with_operator": sum(1 for r in rows if r["operator_org"]),
        "with_unit": sum(1 for r in rows if r["operating_unit"]),
    }


def add_source(plat: dict, src: dict) -> None:
    sid = src["source_id"]
    if sid not in plat["sources"]:
        plat["sources"][sid] = src


def ensure_source_id(p: dict, sid: str) -> None:
    ids = p.setdefault("source_ids", [])
    if sid not in ids:
        ids.append(sid)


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


def apply(plat: dict, inst: dict, vessels: list) -> dict:
    report = coverage_report(plat["platforms"], inst["institutions"])

    add_source(plat, {
        "source_id": "whoi-sentry-page",
        "title": "WHOI: AUV Sentry",
        "url": "https://www.whoi.edu/what-we-do/explore/underwater-vehicles/auvs/sentry/",
        "publisher": "Woods Hole Oceanographic Institution",
        "source_type": "official",
        "published": None,
        "accessed": TODAY,
        "note": "WHOI page: autonomous underwater vehicle (AUV) Sentry.",
    })
    add_source(plat, {
        "source_id": "whoi-dsl120a-page",
        "title": "WHOI: DSL-120A towed vehicle",
        "url": "https://www.whoi.edu/what-we-do/explore/underwater-vehicles/towed-vehicles/dsl-120a/",
        "publisher": "Woods Hole Oceanographic Institution",
        "source_type": "official",
        "published": None,
        "accessed": TODAY,
        "note": "WHOI page: deep-towed sidescan sonar on a tethered fiber-optic cable.",
    })
    add_source(plat, {
        "source_id": "whoi-deepventure-launch",
        "title": "WHOI: Deep Venture launch news release",
        "url": "https://www.whoi.edu/press-room/news-release/deepventure-launch/",
        "publisher": "Woods Hole Oceanographic Institution",
        "source_type": "official",
        "published": "2026-11-20",
        "accessed": TODAY,
        "note": "Gives Deep Venture dimensions 72 in L x 60 in W x 56 in H. Those figures disagree with the WHOI vehicle page, so length was not taken from either page.",
    })
    add_source(plat, {
        "source_id": "ror-onr",
        "title": "ROR registry: Office of Naval Research",
        "url": "https://ror.org/00rk2pe57",
        "publisher": "Research Organization Registry",
        "source_type": "register",
        "published": None,
        "accessed": TODAY,
        "note": "ROR v2 00rk2pe57 is Office of Naval Research, Arlington VA, US, https://www.onr.navy.mil/. Candidate 01awap711 is ONR Global in London and was not used.",
    })
    add_source(plat, {
        "source_id": "saildrone-home",
        "title": "Saildrone Inc.",
        "url": "https://www.saildrone.com/",
        "publisher": "Saildrone Inc.",
        "source_type": "operator",
        "published": None,
        "accessed": TODAY,
    })

    # Status: platforms with no confirmed dated use show Unknown, not Listed.
    n_listed = 0
    for p in plat["platforms"]:
        if p.get("status") == "Listed":
            p["status"] = "Unknown"
            n_listed += 1
            basis = p.get("status_basis") or ""
            if basis.startswith("Listed as a current vehicle"):
                p["status_basis"] = "No dated use confirmed. " + basis

    plat["status_labels"] = dict(PLAT_STATUS_LABELS)

    by_p = {p["platform_id"]: p for p in plat["platforms"]}

    sentry = by_p["whoi-sentry"]
    sentry["platform_class"] = "AUV"
    if "UAV Sentry" not in (sentry.get("aliases") or []):
        sentry.setdefault("aliases", []).append("UAV Sentry")
    ensure_source_id(sentry, "whoi-sentry-page")
    note = "WHOI NDSF and WHOI vehicle pages describe Sentry as an autonomous underwater vehicle (AUV), not a UAV. The old vessel directory name UAV Sentry is kept as an alias."
    if note not in (sentry.get("notes") or []):
        sentry.setdefault("notes", []).append(note)

    dsl = by_p["whoi-dsl120a"]
    dsl["platform_class"] = "towed"
    if "DSL-120A (ROV)" not in (dsl.get("aliases") or []):
        dsl.setdefault("aliases", []).append("DSL-120A (ROV)")
    ensure_source_id(dsl, "whoi-dsl120a-page")
    note = "WHOI describes DSL-120A as a deep-towed sidescan sonar (tethered fiber-optic cable, two side-scan sonars), not an ROV. Closest registry class: towed."
    if note not in (dsl.get("notes") or []):
        dsl.setdefault("notes", []).append(note)

    dv = by_p["whoi-deep-venture"]
    ensure_source_id(dv, "whoi-deepventure-launch")
    for spec in dv.get("specs") or []:
        if spec.get("canon") == "length":
            spec["value"] = None
            spec["comment"] = (
                "Left blank. WHOI vehicle page prints 8 m x 1.0 m x 1.3 m (70.9 x 39 x 51 inches); "
                "70.9 in is 1.8 m, so 8 m is a typo. WHOI press release 20 Nov 2026 gives 72 in length. "
                "The two WHOI figures disagree, so no length is shown."
            )
            spec["source_id"] = "whoi-deepventure"
        elif spec.get("canon") == "width":
            spec["comment"] = (
                "From the WHOI vehicle-page metric figures. The 20 Nov 2026 press release lists 60 in width; that figure was not applied."
            )
        elif spec.get("canon") == "height":
            spec["comment"] = (
                "From the WHOI vehicle-page metric figures. The 20 Nov 2026 press release lists 56 in height; that figure was not applied."
            )
    dv_note = (
        "Length is not shown: WHOI vehicle page and WHOI 20 Nov 2026 press release disagree "
        "(typo 8 m vs 70.9 in on the vehicle page; press release 72 in)."
    )
    if dv_note not in (dv.get("notes") or []):
        dv.setdefault("notes", []).append(dv_note)

    # ONR ROR: 00rk2pe57 is Office of Naval Research (Arlington VA).
    onr = next(i for i in inst["institutions"] if i["institution_id"] == "onr")
    onr["ror_id"] = "https://ror.org/00rk2pe57"
    onr["note"] = (
        "ROR v2 00rk2pe57 is the Office of Naval Research, Arlington VA, US "
        "(https://www.onr.navy.mil/, established 1946). Candidate 01awap711 is ONR Global in London and was not used. "
        "Funder role only in this registry (e.g. NDSF sponsor; UD glider tests)."
    )
    if "ror-onr" not in (onr.get("source_ids") or []):
        onr.setdefault("source_ids", []).append("ror-onr")

    # Saildrone Inc. is named as owner_org on noaa-saildrone and is not an institution yet.
    if not any(i["institution_id"] == "saildrone" for i in inst["institutions"]):
        inst["institutions"].append({
            "institution_id": "saildrone",
            "name": "Saildrone Inc.",
            "short_name": "Saildrone",
            "parent_id": None,
            "type": "facility",
            "country": "US",
            "url": "https://www.saildrone.com/",
            "ror_id": None,
            "contact_url": "https://www.saildrone.com/contact",
            "aliases": ["Saildrone"],
            "vessel_operator_match": [],
            "status": None,
            "note": (
                "Commercial uncrewed surface vehicle company. NOAA buys data and services; "
                "the vehicles are not NOAA-owned. No ROR record was found under the name Saildrone."
            ),
            "source_ids": ["saildrone-home", "saildrone-contact", "omao-uxsoc-2024"],
            "vessel_ids": [],
            "platform_count_direct": 0,
        })

    sd = by_p["noaa-saildrone"]
    affs = sd.setdefault("affiliations", [])
    if not any(a.get("institution_id") == "saildrone" and a.get("role") == "owner" for a in affs):
        affs.append({
            "institution_id": "saildrone",
            "role": "owner",
            "source_id": "saildrone-contact",
            "note": "Saildrone Inc. owns and operates the vehicles; NOAA buys data.",
        })
    if not any(a.get("institution_id") == "saildrone" and a.get("role") == "operator" for a in affs):
        affs.append({
            "institution_id": "saildrone",
            "role": "operator",
            "source_id": "omao-uxsoc-2024",
            "note": "Saildrone Inc. operates the vehicles under NOAA data-buy contracts.",
        })
    for a in affs:
        if a.get("institution_id") == "noaa" and a.get("role") == "operator":
            a["role"] = "funder"
            a["note"] = "NOAA buys data and services; Saildrone Inc. owns and operates the vehicles."
    ensure_source_id(sd, "saildrone-home")
    ensure_source_id(sd, "saildrone-contact")

    # Re-check coverage after the Saildrone link is added, then drop free-text fields.
    report_after = coverage_report(plat["platforms"], inst["institutions"])
    dropped = {"owner_org": 0, "operator_org": 0, "operating_unit": 0, "confidence": 0}
    for p in plat["platforms"]:
        for k in ("owner_org", "operator_org", "operating_unit"):
            if k in p:
                p.pop(k, None)
                dropped[k] += 1
        pv = p.get("provenance")
        if isinstance(pv, dict) and "confidence" in pv:
            pv.pop("confidence", None)
            dropped["confidence"] += 1

    recompute_counts(inst["institutions"], plat["platforms"])

    plat["generated"] = TODAY
    note = plat.get("note") or ""
    extra = (
        " Schema 0.5-draft (2026-12-07, Stage A): platform status Unknown replaces Listed "
        "(ships keep Listed); owner_org, operator_org, operating_unit and provenance.confidence "
        "were dropped after a coverage check against affiliations. See data/schema/Platform_Stage_A_2026-12-07.md."
    )
    if "Stage A" not in note:
        plat["note"] = note.rstrip() + extra

    inst["generated"] = TODAY
    inote = inst.get("note") or ""
    iextra = (
        " 2026-12-07 Stage A: ONR ROR set to https://ror.org/00rk2pe57; Saildrone Inc. added."
    )
    if "Stage A" not in inote:
        inst["note"] = inote.rstrip() + iextra

    # Hidden vessel records keep the historical mislabels as names; class is already correct.
    for v in vessels:
        if v.get("id") == "MV-1092":
            v["vehicle_class"] = "AUV"
            names = v.get("former_names")
            if not isinstance(names, list):
                names = []
            if v.get("name") == "UAV Sentry":
                if "UAV Sentry" not in names:
                    names.append("UAV Sentry")
                v["name"] = "Sentry"
                v["former_names"] = names
        if v.get("id") == "MV-0280":
            v["vehicle_class"] = "towed"
            names = v.get("former_names")
            if not isinstance(names, list):
                names = []
            if v.get("name") == "DSL-120A (ROV)":
                if "DSL-120A (ROV)" not in names:
                    names.append("DSL-120A (ROV)")
                v["name"] = "DSL-120A"
                v["former_names"] = names

    return {
        "n_listed_to_unknown": n_listed,
        "coverage_before": report,
        "coverage_after_saildrone": report_after,
        "dropped": dropped,
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check-only", action="store_true")
    args = ap.parse_args(argv)
    plat = load_json(PLAT_PATH)
    inst = load_json(INST_PATH)
    vessels = load_json(VES_PATH)
    if args.check_only:
        rep = coverage_report(plat["platforms"], inst["institutions"])
        print(json.dumps({
            "n": rep["n"],
            "with_owner": rep["with_owner"],
            "with_operator": rep["with_operator"],
            "with_unit": rep["with_unit"],
            "gaps": [{
                "platform_id": g["platform_id"],
                "owner_org": g["owner_org"],
                "operator_org": g["operator_org"],
                "operating_unit": g["operating_unit"],
                "owner_ok": g["owner_ok"],
                "operator_ok": g["operator_ok"],
                "unit_ok": g["unit_ok"],
                "aff_ids": g["aff_ids"],
            } for g in rep["gaps"]],
        }, indent=1))
        return 0 if not rep["gaps"] else 1

    stats = apply(plat, inst, vessels)
    dump_json(PLAT_PATH, plat, True)
    dump_json(INST_PATH, inst, True)
    dump_json(VES_PATH, vessels, False)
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
        ROOT / "data" / "vessels.js",
        "/* Generated from data/vessels.json so pages work when opened from disk (file://).\n"
        "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org.\n"
        "   vessels.json is a bare array (no top-level license key) so existing page scripts keep working. */\n",
        "window.RV_VESSELS=",
        vessels,
        semicolon=False,
    )
    print(json.dumps({
        "n_listed_to_unknown": stats["n_listed_to_unknown"],
        "gaps_before": len(stats["coverage_before"]["gaps"]),
        "gaps_after_saildrone": len(stats["coverage_after_saildrone"]["gaps"]),
        "gap_ids_after": [g["platform_id"] for g in stats["coverage_after_saildrone"]["gaps"]],
        "dropped": stats["dropped"],
        "saildrone_gaps_before": [
            g["platform_id"] for g in stats["coverage_before"]["gaps"]
        ],
    }, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
