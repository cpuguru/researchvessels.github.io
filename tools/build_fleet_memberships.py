#!/usr/bin/env python3
"""Rebuild navy, noaa, soi, uscg, and nsf tags in data/fleet_memberships.json.

The unols membership is kept as the current 15-ship set. It is not rebuilt
from owner or operator. The other groups come from exact owner and operator
strings in data/vessels.json. A ship may be in more than one group.

    python3 tools/build_fleet_memberships.py
    python3 tools/build_fleet_memberships.py --check
    python3 tools/build_fleet_memberships.py --self-test

--check rebuilds in memory and exits 1 when a committed file would change.
Stdlib only. Not a site build step. fleet.html reads the file as it is.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JSON_PATH = ROOT / "data" / "fleet_memberships.json"
JS_PATH = ROOT / "data" / "fleet_memberships.js"
VESSELS_PATH = ROOT / "data" / "vessels.json"

JS_HEADER = (
    "/* Generated from data/fleet_memberships.json. "
    "License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n"
)
JS_ASSIGN = "window.RV_FLEETS="

GENERATED = "2026-12-14"

# Current U.S. Academic Research Fleet. Not derived from owner or operator.
UNOLS_IDS = (
    "MV-0110",
    "MV-0112",
    "MV-0152",
    "MV-0309",
    "MV-0423",
    "MV-0524",
    "MV-0600",
    "MV-0690",
    "MV-0789",
    "MV-0890",
    "MV-0893",
    "MV-0913",
    "MV-0923",
    "MV-0988",
    "MV-1063",
)

UNOLS_MEMBERSHIP = {
    "id": "unols",
    "label": "UNOLS fleet",
    "description": (
        "Ships scheduled through UNOLS as the U.S. Academic Research Fleet. "
        "UNOLS is a consortium of operating institutions and does not own or operate these ships."
    ),
}

GROUP_ORDER = ("unols", "navy", "noaa", "soi", "uscg", "nsf")

NAVY_OWNERS = frozenset({
    "US Navy",
    "US Navy / NAVAIR",
    "U.S. Navy / Office of Naval Research",
})
# Exact operator strings in data/vessels.json. "Naval Underwater Sys. Ctr"
# has no trailing period. The two Military Sealift Command strings are the
# only MSC variants in the file.
NAVY_OPERATORS = frozenset({
    "US Navy",
    "United States Navy",
    "US Naval Oceanogra Office",
    "Military Sealift Command",
    "Military Sealift Command Pacific",
    "Naval Sea Systems Command",
    "Naval Facilities Engineering Service Center",
    "Naval Underwater Sys. Ctr",
})
NON_SHIP_TYPE = "Submersible/ROV/AUV"
NON_SHIP_CLASSES = frozenset({"ROV", "HOV", "AUV", "towed"})
# Owner decision. The owner field says US Navy. The ship is Chilean.
VIDAL_GORMAZ_ID = "MV-1112"
# Owner decision. These three are NOAA national marine sanctuary small boats.
# Their current operator is the sanctuary name, so the NOAA rule does not
# select them. The ids stay excluded if an owner or operator edit would.
NOAA_EXCLUSIONS = frozenset({"MV-0341", "MV-0965", "MV-1022"})

NOAA_OWNERS = frozenset({
    "NOAA",
    "National Oceanic and Atmospheric Administration",
})
NOAA_OPERATOR_EXACT = "NOAA"
NOAA_OPERATOR_PREFIXES = (
    "NOAA Office of Marine and Aviation Operations",
    "NOAA's",
)

SOI_NAME = "Schmidt Ocean Institute"
USCG_OWNER = "US Coast Guard"
USCG_OPERATORS = frozenset({"US Coast Guard", "USCG"})
USCG_OPERATOR_PREFIX = "USCGC"
NSF_OWNER = "National Science Foundation (NSF)"
NSF_OPERATOR = "NSF"

UNOLS_NOTE = """Fleet memberships are tags, not organizations. A membership does not own or operate ships. fleet.html builds its Fleet selector from the memberships array and the vessels map. To add another fleet (for example a US federal fleet or Eurofleets), add one membership object and list vessel ids under it. No page code change is required. A vessel id may belong to more than one membership. The UNOLS fleet in this file is the current U.S. Academic Research Fleet already recorded in data/vessel_status.json. That overlay was built from the R2R vessel catalog fetched 2026-11-27. Schedule links were checked on 2026-11-30. A ship is included only when its status record has schedule.kind "unols" (label "UNOLS vessel schedules (Marine Facilities Planning)", url https://www.unols.org/vessel-schedules) and a single-letter unols_class. Thirteen included ships also have status_basis text that R2R lists the ship as an active U.S. Academic Research Fleet vessel. Atlantis (MV-0112) and Hugh R. Sharp (MV-0423) have that same UNOLS schedule link and a class letter. Their status basis is a dated R2R cruise instead of the Academic Research Fleet sentence. A stored unols_class with no UNOLS schedule link is not treated as current membership and is left out: Alpha Crucis (MV-0051), Alpha Helix (MV-0052), Cape Hatteras (MV-0178), Clifford A. Barnes (MV-0215), Endeavor (MV-0295), Falkor (MV-0311), Knorr (MV-0527), Laurence M. Gould (MV-0560), Maurice Ewing (MV-0611), Melville (MV-0620), Nathaniel B. Palmer (MV-0677), New Horizon (MV-0695), Oceanus (MV-0741), and Wecoma (MV-1134). Ships with neither a UNOLS class nor a UNOLS schedule link are left out as well, including Rachel Carson (MV-0874, University of Washington), Connecticut (MV-0226), Gilbert R. Mason (MV-0364), Weatherbird II (MV-1133), and Taani (MV-1043). 2026-12-04: USCGC Healy (MV-0398) keeps the UNOLS schedule link and no longer has a UNOLS class letter, so it is not in this membership. NSF solicitation 22-528 and the UNOLS onboarding updated 17 January 2023 say the Coast Guard owns and operates Healy and that it is not part of the Academic Research Fleet. R/V Point Sur (MV-0812) left UNOLS at the end of 2014 and was removed from this membership. R/V Knorr (MV-0527) remains out, with its historical class letter and no schedule link."""

RULES_NOTE = (
    "2026-12-14: navy, noaa, soi, uscg, and nsf are additional tags. "
    "Each one is rebuilt by tools/build_fleet_memberships.py from the owner and operator "
    "fields in data/vessels.json. A ship is in a group only when owner or operator exactly "
    "matches that group's list. Keyword matching is not used, so Oceanic Research Services "
    "is not NOAA and the Japan Coast Guard is not the US Coast Guard. "
    "The soi id is Schmidt Ocean Institute. The site already abbreviates that institute as SOI. "
    "Scripps Institution of Oceanography is a different organization and is not this group. "
    "Retired ships are tagged. Former owners and operators on retired ships count. "
    "Duplicate-looking records are tagged separately and are not merged. "
    "The unols membership is not rebuilt by those owner and operator rules."
)

NAVY_NOTE = (
    "Rule, 2026-12-14, from the owner and operator fields in data/vessels.json. "
    "Included when owner is exactly US Navy, US Navy / NAVAIR, or "
    "U.S. Navy / Office of Naval Research, or when operator is exactly US Navy, "
    "United States Navy, US Naval Oceanogra Office, Military Sealift Command, "
    "Military Sealift Command Pacific, Naval Sea Systems Command, "
    "Naval Facilities Engineering Service Center, or Naval Underwater Sys. Ctr. "
    "Left out even when that rule matches: a record whose type is Submersible/ROV/AUV "
    "or whose vehicle_class is ROV, HOV, AUV, or towed; Flip (FLoating Platform) and "
    "Pisces IV and Pisces V, which those type fields still call Vessel and ship; "
    "and Vidal Gormaz (MV-1112), whose owner field says US Navy and whose operator is Chilean."
)
NOAA_NOTE = (
    "Rule, 2026-12-14, from the owner and operator fields in data/vessels.json. "
    "Included when owner is exactly NOAA or National Oceanic and Atmospheric Administration, "
    "or operator is exactly NOAA, or operator starts with "
    "NOAA Office of Marine and Aviation Operations, or operator starts with NOAA's. "
    "Fulmar (MV-0341), Shearwater (MV-0965), and Storm Petrel (MV-1022) are left out. "
    "They are NOAA national marine sanctuary small boats."
)
SOI_NOTE = (
    "Rule, 2026-12-14, from the owner and operator fields in data/vessels.json. "
    "Included when owner or operator is exactly Schmidt Ocean Institute. "
    "The membership id is soi, matching the SOI short name already used on the site."
)
USCG_NOTE = (
    "Rule, 2026-12-14, from the owner and operator fields in data/vessels.json. "
    "Included when owner is exactly US Coast Guard, or operator is exactly US Coast Guard "
    "or USCG, or operator starts with USCGC."
)
NSF_NOTE = (
    "Rule, 2026-12-14, from the owner and operator fields in data/vessels.json. "
    "Included when owner is exactly National Science Foundation (NSF) or operator is exactly NSF."
)

MEMBERSHIP_META = (
    UNOLS_MEMBERSHIP,
    {
        "id": "navy",
        "label": "US Navy",
        "description": (
            "Ships whose owner or operator in the vessel registry is a U.S. Navy organization "
            "or Military Sealift Command. ROVs, submersibles, FLIP, and Vidal Gormaz are left out. "
            "This tag does not mean the ship is in the UNOLS fleet."
        ),
        "note": NAVY_NOTE,
    },
    {
        "id": "noaa",
        "label": "NOAA",
        "description": (
            "Ships whose owner is NOAA or the National Oceanic and Atmospheric Administration, "
            "or whose operator is NOAA, starts with NOAA Office of Marine and Aviation Operations, "
            "or starts with NOAA's. Fulmar, Shearwater, and Storm Petrel are left out."
        ),
        "note": NOAA_NOTE,
    },
    {
        "id": "soi",
        "label": "Schmidt Ocean Institute",
        "description": (
            "Ships whose owner or operator is Schmidt Ocean Institute. "
            "The id soi is the short name this site already uses for that institute."
        ),
        "note": SOI_NOTE,
    },
    {
        "id": "uscg",
        "label": "US Coast Guard",
        "description": (
            "Ships whose owner is US Coast Guard, or whose operator is US Coast Guard, "
            "USCG, or starts with USCGC."
        ),
        "note": USCG_NOTE,
    },
    {
        "id": "nsf",
        "label": "NSF",
        "description": (
            "Ships whose owner is National Science Foundation (NSF) or whose operator is NSF."
        ),
        "note": NSF_NOTE,
    },
)


def text(value) -> str:
    if value is None:
        return ""
    return str(value)


def navy_rule(rec: dict) -> bool:
    return text(rec.get("owner")) in NAVY_OWNERS or text(rec.get("operator")) in NAVY_OPERATORS


def navy_exclusion(rec: dict) -> str:
    """Reason to leave a navy-rule match out, or '' when it stays in."""
    if rec.get("type") == NON_SHIP_TYPE:
        return "type Submersible/ROV/AUV"
    vehicle_class = rec.get("vehicle_class")
    if vehicle_class in NON_SHIP_CLASSES:
        return "vehicle_class " + str(vehicle_class)
    name = text(rec.get("name")).casefold()
    if name.startswith("flip"):
        return "FLIP (type fields still say Vessel and ship)"
    if "pisces iv" in name or "pisces v" in name:
        return "Pisces IV or Pisces V (type fields still say Vessel and ship)"
    if rec.get("id") == VIDAL_GORMAZ_ID:
        return "Vidal Gormaz (owner field says US Navy; Chilean ship)"
    return ""


def noaa_rule(rec: dict) -> bool:
    owner = text(rec.get("owner"))
    operator = text(rec.get("operator"))
    if owner in NOAA_OWNERS or operator == NOAA_OPERATOR_EXACT:
        return True
    return any(operator.startswith(prefix) for prefix in NOAA_OPERATOR_PREFIXES)


def groups_for(rec: dict) -> list[str]:
    """Group ids other than unols, in GROUP_ORDER."""
    found = []
    if navy_rule(rec) and not navy_exclusion(rec):
        found.append("navy")
    if noaa_rule(rec) and rec.get("id") not in NOAA_EXCLUSIONS:
        found.append("noaa")
    if text(rec.get("owner")) == SOI_NAME or text(rec.get("operator")) == SOI_NAME:
        found.append("soi")
    operator = text(rec.get("operator"))
    if (
        text(rec.get("owner")) == USCG_OWNER
        or operator in USCG_OPERATORS
        or operator.startswith(USCG_OPERATOR_PREFIX)
    ):
        found.append("uscg")
    if text(rec.get("owner")) == NSF_OWNER or operator == NSF_OPERATOR:
        found.append("nsf")
    return found


def index_vessels(vessels: list) -> dict[str, dict]:
    by_id = {}
    for rec in vessels:
        if not isinstance(rec, dict) or not isinstance(rec.get("id"), str):
            raise ValueError("vessel record is missing an id")
        if rec["id"] in by_id:
            raise ValueError("duplicate vessel id " + rec["id"])
        by_id[rec["id"]] = rec
    return by_id


def build_document(vessels: list) -> dict:
    by_id = index_vessels(vessels)
    missing = [vid for vid in UNOLS_IDS if vid not in by_id]
    if missing:
        raise ValueError("unols ids missing from vessels.json: " + ", ".join(missing))
    tags: dict[str, list[str]] = {}
    for vid in UNOLS_IDS:
        tags.setdefault(vid, []).append("unols")
    for vid in sorted(by_id):
        extra = groups_for(by_id[vid])
        if not extra and vid not in tags:
            continue
        tags.setdefault(vid, []).extend(extra)
    for vid, got in tags.items():
        ordered = [gid for gid in GROUP_ORDER if gid in got]
        if ordered != got:
            tags[vid] = ordered
    doc = {
        "license": "CC BY 4.0",
        "attribution": "Data compiled by Doug White / researchvessels.org",
        "generated": GENERATED,
        "note": UNOLS_NOTE + " " + RULES_NOTE,
        "memberships": [dict(item) for item in MEMBERSHIP_META],
        "vessels": {vid: tags[vid] for vid in sorted(tags)},
    }
    return doc


def dumps_json(doc: dict) -> str:
    return json.dumps(doc, indent=2, ensure_ascii=False) + "\n"


def js_text(payload: str) -> str:
    body = json.dumps(json.loads(payload), ensure_ascii=False, separators=(",", ":"))
    return JS_HEADER + JS_ASSIGN + body + "\n"


def build_outputs(vessels: list) -> tuple[str, str]:
    payload = dumps_json(build_document(vessels))
    return payload, js_text(payload)


def load_vessels() -> list:
    data = json.loads(VESSELS_PATH.read_text(encoding="utf-8"))
    if not isinstance(data, list):
        raise ValueError("data/vessels.json is not an array")
    return data


def check_outputs(payload: str, js: str) -> int:
    problems = []
    if not JSON_PATH.is_file() or JSON_PATH.read_text(encoding="utf-8") != payload:
        problems.append(str(JSON_PATH.relative_to(ROOT)))
    if not JS_PATH.is_file() or JS_PATH.read_text(encoding="utf-8") != js:
        problems.append(str(JS_PATH.relative_to(ROOT)))
    if problems:
        print("fleet memberships check failed: " + ", ".join(problems) + " would change")
        return 1
    print("fleet memberships check ok")
    return 0


def counts(doc: dict) -> dict[str, int]:
    out = {gid: 0 for gid in GROUP_ORDER}
    for tags in doc["vessels"].values():
        for gid in tags:
            out[gid] = out.get(gid, 0) + 1
    return out


def self_test() -> int:
    fails = []

    def check(name: str, ok: bool) -> None:
        if not ok:
            fails.append(name)

    def rec(vid, name, owner=None, operator=None, typ="Vessel", vehicle_class="ship"):
        return {
            "id": vid,
            "name": name,
            "owner": owner,
            "operator": operator,
            "type": typ,
            "vehicle_class": vehicle_class,
        }

    check("navy owner", groups_for(rec("MV-1", "Ship", owner="US Navy")) == ["navy"])
    check("navy NAVAIR", groups_for(rec("MV-2", "Ship", owner="US Navy / NAVAIR")) == ["navy"])
    check(
        "navy ONR spelling",
        groups_for(rec("MV-3", "Ship", owner="U.S. Navy / Office of Naval Research")) == ["navy"],
    )
    check("msc pacific", groups_for(rec("MV-4", "Ship", operator="Military Sealift Command Pacific")) == ["navy"])
    check(
        "underwater center exact string",
        groups_for(rec("MV-5", "Erline", operator="Naval Underwater Sys. Ctr")) == ["navy"],
    )
    check(
        "trailing period is not the underwater center",
        groups_for(rec("MV-6", "Other", operator="Naval Underwater Sys. Ctr.")) == [],
    )
    check("brazilian navy is not navy", groups_for(rec("MV-7", "Ship", owner="Brazilian Navy")) == [])
    check(
        "hov excluded",
        groups_for(rec("MV-8", "Alvin (DSV)", owner="US Navy", typ="Submersible/ROV/AUV", vehicle_class="HOV")) == [],
    )
    check(
        "rov class excluded when type still says Vessel",
        groups_for(rec("MV-9", "Phantom DHD+2 ROV", owner="US Navy", vehicle_class="ROV")) == [],
    )
    check(
        "flip excluded though type says ship",
        groups_for(rec("MV-0324", "Flip (FLoating Platform)", owner="US Navy")) == [],
    )
    check(
        "pisces iv excluded",
        groups_for(rec("MV-0804", "Pisces IV (UVMS)", owner="US Navy")) == [],
    )
    check(
        "pisces v excluded",
        groups_for(rec("MV-0805", "Pisces V (UVMS)", owner="US Navy")) == [],
    )
    check(
        "noaa ship named Pisces stays in noaa and out of navy",
        groups_for(rec("MV-0803", "Pisces", owner="NOAA", operator="NOAA Office of Marine and Aviation Operations (OMAO)")) == ["noaa"],
    )
    check(
        "vidal gormaz excluded",
        groups_for(rec(VIDAL_GORMAZ_ID, "Vidal Gormaz", owner="US Navy", operator="Servicio Hidrografico Y Oceanografico De La Armada De Chile")) == [],
    )
    check("noaa owner", groups_for(rec("MV-10", "Ship", owner="NOAA")) == ["noaa"])
    check(
        "noaa long owner",
        groups_for(rec("MV-11", "Ship", owner="National Oceanic and Atmospheric Administration")) == ["noaa"],
    )
    check(
        "noaa omao prefix",
        groups_for(rec("MV-12", "Ship", operator="NOAA Office of Marine and Aviation Operations (OMAO), for NOAA Ocean Exploration")) == ["noaa"],
    )
    check(
        "noaa apostrophe prefix",
        groups_for(rec("MV-13", "Super Phantom S2", operator="NOAA's Undersea Research Center at the University of North Carolina at Wilmington")) == ["noaa"],
    )
    check(
        "oceanic research services is not noaa",
        groups_for(rec("MV-0063", "Annika Marie", owner="Oceanic Research Services, Inc.", operator="Oceanic Research Services, Inc.")) == [],
    )
    check(
        "noaa fisheries keyword is not noaa",
        groups_for(rec("MV-14", "Ship", operator="NOAA Fisheries")) == [],
    )
    check(
        "sanctuary boat excluded even if owner is edited to NOAA",
        groups_for(rec("MV-0341", "Fulmar", owner="NOAA", operator="Monterey Bay National Marine Sanctuary")) == [],
    )
    check("soi owner", groups_for(rec("MV-0312", "Falkor (too)", owner=SOI_NAME, operator=SOI_NAME)) == ["soi"])
    check("scripps is not soi", groups_for(rec("MV-15", "Ship", operator="Scripps Institution of Oceanography (SIO)")) == [])
    check("uscg owner", groups_for(rec("MV-0819", "Polar Star", owner="US Coast Guard", operator="USCG")) == ["uscg"])
    check(
        "uscgc prefix",
        groups_for(rec("MV-0818", "Polar Star", owner="US Coast Guard", operator="USCGC POLAR STAR (WAGB 10)")) == ["uscg"],
    )
    check("japan coast guard is not uscg", groups_for(rec("MV-0501", "Kaiyo", owner="Japan Coast Guard", operator="Japan Coast Guard")) == [])
    check("canadian coast guard is not uscg", groups_for(rec("MV-16", "Ship", owner="Canadian Coast Guard")) == [])
    check("nsf owner", groups_for(rec("MV-0177", "Cape Hatteras", owner=NSF_OWNER)) == ["nsf"])
    check("nsf operator", groups_for(rec("MV-0988", "Sikuliaq", operator=NSF_OPERATOR)) == ["nsf"])
    check("nsf substring is not nsf", groups_for(rec("MV-17", "Ship", operator="NSF/OCE")) == [])

    for item in MEMBERSHIP_META:
        check(item["id"] + " description fits the fleet page", len(item["description"]) <= 400)
        blob = json.dumps(item, ensure_ascii=False)
        check(item["id"] + " text has no em or en dash", "\u2014" not in blob and "\u2013" not in blob)

    tiny = []
    for vid in UNOLS_IDS:
        if vid == "MV-0112":
            tiny.append(rec(vid, "Atlantis", owner="US Navy"))
        elif vid == "MV-0988":
            tiny.append(rec(vid, "Sikuliaq", operator="NSF"))
        else:
            tiny.append(rec(vid, "UNOLS " + vid))
    doc = build_document(tiny)
    check("unols stays 15 on a tiny file", counts(doc)["unols"] == 15)
    check("atlantis is unols then navy", doc["vessels"]["MV-0112"] == ["unols", "navy"])
    check("sikuliaq is unols then nsf", doc["vessels"]["MV-0988"] == ["unols", "nsf"])
    check("membership order", [m["id"] for m in doc["memberships"]] == list(GROUP_ORDER))
    check("unols object has no extra note field", list(doc["memberships"][0].keys()) == ["id", "label", "description"])
    check("soi is the schmidt slug", doc["memberships"][3]["id"] == "soi")
    payload = dumps_json(doc)
    check("js twin parses to the same object", json.loads(js_text(payload).split("=", 1)[1]) == doc)
    check("note keeps the unols paragraph", doc["note"].startswith(UNOLS_NOTE))
    check("note names the owner and operator rule", "data/vessels.json" in doc["note"])

    live = load_vessels()
    by_id = index_vessels(live)
    msc = sorted({
        text(row.get("operator"))
        for row in live
        if "Military Sealift" in text(row.get("operator"))
    })
    check(
        "every Military Sealift operator variant is in the navy list",
        msc == ["Military Sealift Command", "Military Sealift Command Pacific"],
    )
    live_doc = build_document(live)
    live_counts = counts(live_doc)
    check("live unols count", live_counts["unols"] == 15)
    check("live navy count", live_counts["navy"] == 32)
    check("live noaa count", live_counts["noaa"] == 41)
    check("live soi count", live_counts["soi"] == 2)
    check("live uscg count", live_counts["uscg"] == 3)
    check("live nsf count", live_counts["nsf"] == 11)
    raw_navy = [row["id"] for row in live if navy_rule(row)]
    check("live navy before exclusions", len(raw_navy) == 39)
    excluded = []
    for vid in raw_navy:
        reason = navy_exclusion(by_id[vid])
        if reason:
            excluded.append((vid, by_id[vid].get("name"), reason))
    check("seven navy exclusions", len(excluded) == 7)
    for vid in ("MV-0163", "MV-0164", "MV-0606", "MV-0607"):
        check(vid + " tagged navy as its own record", "navy" in live_doc["vessels"].get(vid, []))
    check("MV-0819 tagged uscg as its own record", "uscg" in live_doc["vessels"].get("MV-0819", []))
    check("MV-0818 is not a live fleet record", "MV-0818" not in live_doc["vessels"])
    for vid in ("MV-0177", "MV-0178"):
        check(vid + " tagged nsf as its own record", "nsf" in live_doc["vessels"].get(vid, []))
    overlap = sorted(vid for vid, tags in live_doc["vessels"].items() if "navy" in tags and "unols" in tags)
    check(
        "navy and unols overlap",
        overlap == ["MV-0112", "MV-0524", "MV-0690", "MV-0893", "MV-0913", "MV-1063"],
    )
    nsf_overlap = sorted(vid for vid, tags in live_doc["vessels"].items() if "nsf" in tags and "unols" in tags)
    check("unols and nsf overlap is Sikuliaq", nsf_overlap == ["MV-0988"])
    for vid in NOAA_EXCLUSIONS:
        check(vid + " not in noaa", "noaa" not in live_doc["vessels"].get(vid, []))
    check("annika marie not in noaa", "noaa" not in live_doc["vessels"].get("MV-0063", []))
    check("gaia blu is not soi", "soi" not in live_doc["vessels"].get("MV-0345", []))
    check("healy is uscg and not unols", live_doc["vessels"].get("MV-0398") == ["uscg"])

    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK " + json.dumps(live_counts))
    print("NAVY EXCLUSIONS")
    for vid, name, reason in excluded:
        print(f"  {vid} {name}: {reason}")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Rebuild fleet group tags from vessel owner and operator fields")
    parser.add_argument("--check", action="store_true", help="exit 1 when a committed file would change")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    payload, js = build_outputs(load_vessels())
    if args.check:
        return check_outputs(payload, js)
    JSON_PATH.write_text(payload, encoding="utf-8")
    JS_PATH.write_text(js, encoding="utf-8")
    doc = json.loads(payload)
    print(json.dumps(counts(doc), indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
