#!/usr/bin/env python3
"""Build the VOS and SOOP cross-match review files for issue 139.

Reads the committed, publication-safe snapshot of the 8 December 2026 OceanOPS
and external list downloads (data/sources/vos_soop/snapshot_2026-12-08.json.gz)
and a registry file (default data/vessels.json), and writes four review CSVs
under data/review/:

  vos_soop_registry_overlap.csv            registry ships found in OceanOPS
  vos_soop_candidates_ocean_ranked.csv     VOS ships not in the registry with ocean or research evidence
  vos_soop_collisions.csv                  call sign collisions and same-name rows
  vos_soop_nonvos_ocean_not_in_registry.csv  non-VOS ocean programme ships not in the registry

Usage (from the repository root):
  python3 tools/build_vos_soop_xmatch.py            regenerate the four CSVs
  python3 tools/build_vos_soop_xmatch.py --check    exit 1 if the committed CSVs differ from a fresh run
  python3 tools/build_vos_soop_xmatch.py --self-test
  python3 tools/build_vos_soop_xmatch.py --registry other.json --out-dir /tmp/x --stats

Options:
  --snapshot PATH   snapshot file (.json or .json.gz)
  --registry PATH   registry JSON (list of vessel records)
  --out-dir DIR     where the CSVs are written
  --stats           print summary counts as JSON

The matching, tier, and ranking rules are the ones used for issue 139 on
8 December 2026. Two corrections: name-collision rows now carry the registry
IMO and country of the registry record they name (PR 284 review), and a pair
whose records both carry an IMO, with different values, is never confirmed or
probable; it is a collision (PR 284 review, round 2).

Python standard library only.
"""
import argparse
import collections
import csv
import difflib
import gzip
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_SNAPSHOT = os.path.join(ROOT, "data", "sources", "vos_soop", "snapshot_2026-12-08.json.gz")
DEFAULT_REGISTRY = os.path.join(ROOT, "data", "vessels.json")
DEFAULT_OUT = os.path.join(ROOT, "data", "review")

NETS = ["VOS", "SOOP", "SOOP_CO2", "SOOP_CPR", "SOOP_TSG", "SOOP_XCTD", "OceanTraX", "ASAP",
        "GOSUD", "FERRY_BOXES", "FVON", "GO-SHIP", "10k_Ships"]
RANK = {"OPERATIONAL": 5, "CONFIRMED": 4, "REGISTERED": 3, "PROBABLE": 2, "INACTIVE": 1, "CLOSED": 0}
OCEAN_NETS = {"SOOP", "OceanTraX", "SOOP_TSG", "SOOP_CO2", "SOOP_CPR", "SOOP_XCTD", "GOSUD", "FERRY_BOXES", "FVON", "GO-SHIP"}
OCEAN_LABEL = {"SOOP": "SOOP", "OceanTraX": "OceanTraX (XBT)", "SOOP_TSG": "SOOP-TSG", "SOOP_CO2": "SOOP-CO2",
               "SOOP_CPR": "SOOP-CPR", "SOOP_XCTD": "SOOP-XCTD", "GOSUD": "GOSUD (underway surface data)",
               "FERRY_BOXES": "FerryBoxes", "FVON": "FVON", "GO-SHIP": "GO-SHIP"}
OC_REFS = {"SOOP", "OceanTraX", "SOOP_TSG", "SOOP_CO2", "SOOP_CPR", "SOOP_XCTD", "GOSUD", "FERRY_BOXES", "GO-SHIP"}
RESKW = re.compile(r"RESEARCH|SURVEY|OCEANOGRAPH|SCIENT|HYDROGRAPH|FISHERIES|MARINE SCIENCE|GEOPHYS|OKEANOS|^RV |^R/V |^FS |AKADEMIK|PROFESSOR|PROF\.", re.I)
PFX = r"^(R\.?/?V\.?|RV|B/O|BIO|ARSV|CCGS|NOAAS|NOAA SHIP|USNS|USCGC|HMAS|HMNZS|RRS|RSS|MS|M/S|M/V|MV|MT|FV|F/V|NRV|NO|N/O|MFV|FS|FRV|FF|SS|SY|S/Y|DSSV|RS|RV\.|OV|NHI|NAVIO|TS|TV|NB|NP|ARA|BAP|ORV|CGS|HNLMS|MFRV|RSV|FRS|FPV|SA|SV|KORV|DR|PRV|NAE|CFAV|IRV)\s+"
API = "https://www.ocean-ops.org/api/1/data/platform?exp=[\"ref='%s'\"]"
URLS = {"JASADCP": "https://ftp.soest.hawaii.edu/caldwell/adcp/Main_Htmls/ship.html",
        "UHDAS": "https://currents.soest.hawaii.edu/uhdas_fromships_static.html",
        "MGDS": "https://www.marine-geo.org/services/getVocabulary/?fmt=html&id=platform_id",
        "BCO-DMO": "https://www.bco-dmo.org/search/platform",
        "CCHDO": "https://cchdo.ucsd.edu/api/v1/cruise"}
TIERN = {"T1": "1: OceanOPS ocean programme AND external source hit",
         "T2": "2: OceanOPS ocean programme only",
         "T3": "3: external source hit (no OceanOPS ocean programme)",
         "T3w": "3w: weak external name-only hit (generic name, unverified)",
         "T4": "4: research-type only (OceanOPS ship type RV or research-like name), no ocean-sampling evidence found"}
OUT_FILES = {
    "overlap": "vos_soop_registry_overlap.csv",
    "candidates": "vos_soop_candidates_ocean_ranked.csv",
    "collisions": "vos_soop_collisions.csv",
    "nonvos": "vos_soop_nonvos_ocean_not_in_registry.csv",
}


def ncs(s):
    return re.sub(r"[^A-Z0-9]", "", (s or "").upper())


def nn(s):
    s = (s or "").upper().replace(chr(96), "'")
    s = re.sub(r"\(.*?\)", "", s)
    for _ in range(2):
        s = re.sub(PFX, "", s.strip())
    s = s.replace("DR.", "DR ").replace("PROF.", "PROFESSOR ").replace("PROFESSOR ", "PROF ")
    return re.sub(r"[^A-Z0-9]", "", s)


def nname(s):
    # Name normalisation used by the original call sign matching step (build_xmatch.py).
    s = (s or "").upper()
    s = re.sub(r"^(R/V|RV|R\.V\.|M/V|MV|MS|M/S|FV|F/V|NO|N/O|NRV|RRS|USNS|USCGC|HMAS|HMNZS|MT|SS|SY|RS|RV\.)\s+", "", s)
    return re.sub(r"[^A-Z0-9]", "", s)


def as_list(v):
    if v is None:
        return []
    if isinstance(v, list):
        return v
    return [v]


def load_json(path):
    opener = gzip.open if str(path).endswith(".gz") else open
    with opener(path, "rt", encoding="utf-8") as f:
        return json.load(f)


def load_platforms(snapshot):
    """Return {ref: platform} in the original network order; a ref listed under several
    networks keeps the record from the last network in NETS, as the first pass did."""
    plat = {}
    for n in NETS:
        net = snapshot["oceanops"].get(n)
        if not net:
            continue
        for row in net["rows"]:
            ref, status, networks, program, depl, ending, model, ship = row
            rec = {"ref": ref, "ptfStatus": {"name": status},
                   "networkPtfs": [{"network": {"nameShort": x}} for x in networks],
                   "program": {"nameShort": program} if program else None,
                   "endingDate": ending, "ptfModel": {"name": model} if model else None,
                   "ptfDepl": {"deplDate": depl, "ship": None}}
            if ship:
                sid, name, cs, imo, mmsi, sref, country, code3, stype, stcode, length = ship
                rec["ptfDepl"]["ship"] = {"id": sid, "name": name, "callSign": cs, "imo": imo, "mmsi": mmsi, "ref": sref,
                                          "country": {"name": country, "code3": code3} if (country or code3) else None,
                                          "shipType": {"name": stype, "code": stcode} if (stype or stcode) else None,
                                          "length": length}
            plat[ref] = rec
    return plat


def build_ships(plat):
    ships = {}
    for ref, r in plat.items():
        dep = r.get("ptfDepl") or {}
        s = dep.get("ship")
        if not s:
            continue
        k = s["id"]
        e = ships.setdefault(k, dict(ship_id=k, name=s.get("name"), callsign=s.get("callSign"), imo=s.get("imo"),
                                     mmsi=s.get("mmsi"), ship_ref=s.get("ref"),
                                     country=(s.get("country") or {}).get("name"),
                                     country3=(s.get("country") or {}).get("code3"),
                                     ship_type=(s.get("shipType") or {}).get("name"),
                                     ship_type_code=(s.get("shipType") or {}).get("code"),
                                     networks=set(), programs=set(), statuses=collections.Counter(), dates=[], end=[],
                                     platforms=[], vos_programs=set(), vos_statuses=collections.Counter(), models=set(),
                                     length=s.get("length")))
        nets = {x["network"]["nameShort"] for x in r.get("networkPtfs", [])}
        e["networks"] |= nets
        p = (r.get("program") or {}).get("nameShort")
        if p:
            e["programs"].add(p)
        st = r["ptfStatus"]["name"]
        e["statuses"][st] += 1
        if dep.get("deplDate"):
            e["dates"].append(dep["deplDate"][:10])
        if r.get("endingDate"):
            e["end"].append(r["endingDate"][:10])
        e["platforms"].append(ref)
        if (r.get("ptfModel") or {}).get("name"):
            e["models"].add(r["ptfModel"]["name"])
        if "VOS" in nets:
            e["vos_statuses"][st] += 1
            if p:
                e["vos_programs"].add(p)
    for e in ships.values():
        e["best_status"] = max(e["statuses"], key=lambda x: RANK[x])
        e["vos_best_status"] = max(e["vos_statuses"], key=lambda x: RANK[x]) if e["vos_statuses"] else ""
        e["first_deploy"] = min(e["dates"]) if e["dates"] else ""
        e["last_end"] = max(e["end"]) if e["end"] else ""
        e["is_vos"] = "VOS" in e["networks"]
    for e in ships.values():
        e["ocean_nets"] = sorted(e["networks"] & OCEAN_NETS)
        e["atm_nets"] = sorted(e["networks"] & {"ASAP"})
    return ships


def match_registry(ships, reg):
    by_cs = collections.defaultdict(list)
    by_imo = collections.defaultdict(list)
    for r in reg:
        for c in [r.get("cs")] + as_list(r.get("cs_former")):
            if c:
                by_cs[ncs(c)].append((r, "cs" if c == r.get("cs") else "cs_former"))
        if r.get("imo"):
            by_imo[str(r["imo"]).strip()].append(r)
    matches = []
    for k, e in ships.items():
        c = ncs(e["callsign"])
        hits = []
        if c and c in by_cs:
            for r, how in by_cs[c]:
                hits.append((r, "callsign:" + how))
        imo = (e["imo"] or "").strip()
        if imo and imo in by_imo:
            for r in by_imo[imo]:
                if not any(h[0]["id"] == r["id"] for h in hits):
                    hits.append((r, "imo_only"))
        seen = set()
        for r, how in hits:
            if (r["id"], k) in seen:
                continue
            seen.add((r["id"], k))
            imo_eq = bool(imo and r.get("imo") and str(r["imo"]).strip() == imo)
            names = {nname(x) for x in [r["name"]] + as_list(r.get("former_names")) + as_list(r.get("name_variants"))}
            nn_eq = nname(e["name"]) in names
            sim = difflib.SequenceMatcher(None, nname(e["name"]), nname(r["name"])).ratio()
            cty = (r.get("country") or "").lower() == (e["country"] or "").lower()
            reg_imo = str(r.get("imo") or "").strip()
            imo_conflict = bool(imo and reg_imo and reg_imo != imo)
            if imo_conflict:
                # Both records carry an IMO and they differ: a different hull, even when the
                # call sign was reused by a similarly named ship (PR 284 review, round 2).
                conf = "mismatch"
            elif how.startswith("callsign"):
                conf = "confirmed" if (imo_eq or nn_eq) else ("probable" if sim >= 0.8 else "mismatch")
            else:
                conf = "imo_match_callsign_differs"
            matches.append(dict(ship=e, reg=r, how=how, imo_eq=imo_eq, name_eq=nn_eq, name_sim=round(sim, 2),
                                country_eq=cty, conf=conf))
    return matches


def external_sets(snapshot):
    ext = snapshot["external"]
    EXT = {}
    EXT["JASADCP"] = {nn(x): x for x in ext["jasadcp"]}
    EXT["UHDAS"] = {nn(x): x for x in ext["uhdas"] if x.strip().lower() != "ship"}
    EXT["MGDS"] = {nn(a): a for a, b in ext["mgds"] if b.lower().startswith("ship")}
    EXT["BCO-DMO"] = {}
    bco_code = {}
    for ptype, title, code in ext["bcodmo"]["rows"]:
        if ptype != "vessel":
            continue
        EXT["BCO-DMO"][nn(title)] = title
        if code:
            bco_code[ncs(code)] = title
    EXT["CCHDO"] = {}
    for pre, v in ext["cchdo"]["prefixes"].items():
        if v.get("ship"):
            EXT["CCHDO"][nn(v["ship"])] = v["ship"] + " (expocode prefix %s)" % pre
    return EXT, bco_code


def hull_key(e):
    if e["imo"] and e["imo"].strip() not in ("", "0"):
        return "IMO" + e["imo"].strip()
    if e["callsign"]:
        return "CS" + ncs(e["callsign"])
    return "ID%s" % e["ship_id"]


def build_rows(ships, matches, reg, EXT, bco_code):
    groups = collections.defaultdict(list)
    for e in ships.values():
        groups[hull_key(e)].append(e)
    regnames = collections.defaultdict(list)
    for r in reg:
        for n in [r["name"]] + as_list(r.get("former_names")) + as_list(r.get("name_variants")):
            regnames[nn(n)].append(r)
    inreg = set()
    mismatch_ids = {}
    for m in matches:
        if m["conf"] in ("confirmed", "probable", "imo_match_callsign_differs"):
            inreg.add(m["ship"]["ship_id"])
        else:
            mismatch_ids.setdefault(m["ship"]["ship_id"], []).append(m)
    rows = []
    for k, lst in groups.items():
        nets = set().union(*[e["networks"] for e in lst])
        progs = set().union(*[e["programs"] for e in lst])
        vprogs = set().union(*[e["vos_programs"] for e in lst])
        st = collections.Counter()
        for e in lst:
            st.update(e["statuses"])
        best = max(st, key=lambda x: RANK[x])
        vst = collections.Counter()
        for e in lst:
            vst.update(e["vos_statuses"])
        vbest = max(vst, key=lambda x: RANK[x]) if vst else ""
        e0 = sorted(lst, key=lambda e: (-RANK[e["best_status"]], e["ship_id"]))[0]
        ids = {e["ship_id"] for e in lst}
        in_reg = bool(ids & inreg)
        names = {e["name"] for e in lst if e["name"]}
        nname_ = nn(e0["name"])
        ocean = sorted(OCEAN_LABEL[n] for n in nets if n in OCEAN_LABEL)
        coll = []
        for rr in regnames.get(nname_, []):
            same_c = (rr.get("country") or "").lower() == (e0["country"] or "").lower()
            imo_diff = bool(rr.get("imo") and e0["imo"] and str(rr["imo"]).strip() != e0["imo"].strip())
            cs_diff = bool(rr.get("cs") and e0["callsign"] and ncs(rr["cs"]) != ncs(e0["callsign"]))
            if imo_diff or cs_diff:
                kind = "same name, different IMO/call sign (distinct hull likely)" + ("" if same_c else "; different country")
            elif same_c:
                kind = "same name and country, registry lacks IMO/call sign to confirm (possible duplicate)"
            else:
                kind = "same name, different country, no IMO/call sign conflict"
            coll.append({"registry_id": rr["id"],
                         "text": "%s %s [%s; IMO %s; CS %s]: %s" % (rr["id"], rr["name"], rr.get("country"), rr.get("imo") or "-", rr.get("cs") or "-", kind)})
        ext_hits = []
        cs = ncs(e0["callsign"])
        for s, d in EXT.items():
            if nname_ and nname_ in d and len(nname_) >= 4:
                ext_hits.append((s, "name", d[nname_]))
        if cs in bco_code:
            ext_hits.append(("BCO-DMO", "callsign", bco_code[cs]))
        types = {e["ship_type_code"] for e in lst if e["ship_type_code"]}
        dates = [e["first_deploy"] for e in lst if e["first_deploy"]]
        ends = [e["last_end"] for e in lst if e["last_end"]]
        rows.append(dict(key=k, names=" | ".join(sorted(names)), callsign=e0["callsign"] or "",
                         callsigns=" | ".join(sorted({e["callsign"] for e in lst if e["callsign"]})),
                         imo=e0["imo"] or "", country=e0["country"] or "",
                         ship_type=e0["ship_type"] or "", ship_type_code=e0["ship_type_code"] or "",
                         is_vos="VOS" in nets, vos_best_status=vbest, best_status_any=best,
                         vos_programs=";".join(sorted(vprogs)), other_programs=";".join(sorted(progs - vprogs)),
                         oceanops_ocean_networks=";".join(ocean), atm_asap="ASAP" in nets,
                         all_networks=";".join(sorted(nets)), n_platforms=sum(len(e["platforms"]) for e in lst),
                         n_oceanops_ship_records=len(lst), first_deploy=min(dates) if dates else "",
                         last_end=max(ends) if ends else "", in_registry=in_reg, name_flags=coll,
                         registry_name_flag=[c["text"] for c in coll],
                         callsign_collision=bool(ids & set(mismatch_ids)),
                         ext_hits=ext_hits, is_rvtype="RV" in types, reskw=bool(RESKW.search(e0["name"] or "")),
                         oceanops_ship_ids=";".join(str(i) for i in sorted(ids))))
    for r in rows:
        r["tier"] = tier(r)
        r["possible_dup"] = any("possible duplicate" in x for x in r["registry_name_flag"])
    return rows


def tier(r):
    strong = [h for h in r["ext_hits"] if h[1] == "callsign"]
    names = [h for h in r["ext_hits"] if h[1] == "name"]
    plausible = r["is_rvtype"] or r["reskw"] or r["oceanops_ocean_networks"]
    if r["oceanops_ocean_networks"] and (strong or names):
        return "T1"
    if r["oceanops_ocean_networks"]:
        return "T2"
    spec = any(len(re.sub(r"[^A-Z0-9]", "", h[2].upper())) >= 9 and
               len(re.findall(r"[A-Za-z0-9]+", re.sub(r"\(.*?\)", "", r["names"]))) >= 2 for h in names) and not r["registry_name_flag"]
    if strong or (names and (plausible or spec)):
        return "T3"
    if names:
        return "T3w"
    if r["is_rvtype"] or r["reskw"]:
        return "T4"
    return "WX"


def score(r):
    sc = 0
    nets = [x for x in r["oceanops_ocean_networks"].split(";") if x]
    if nets:
        sc += 3 + (1 if len(nets) >= 2 and "SOOP" in " ".join(nets) and len([n for n in nets if n != "SOOP"]) >= 2 else 0)
    strong = [h for h in r["ext_hits"] if h[1] == "callsign"]
    nm = [h for h in r["ext_hits"] if h[1] == "name"]
    if strong:
        sc += 3
    sc += min(len(nm), 2)
    if r["is_rvtype"] or r["reskw"]:
        sc += 2
    sc += {"OPERATIONAL": 2, "CONFIRMED": 1, "REGISTERED": 1, "PROBABLE": 0, "INACTIVE": 0, "CLOSED": -1, "": -1}[r["vos_best_status"]]
    return sc


def csv_bytes(header, rows):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(header)
    w.writerows(rows)
    return buf.getvalue().encode("utf-8")


def dict_csv_bytes(records):
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=list(records[0]))
    w.writeheader()
    w.writerows(records)
    return buf.getvalue().encode("utf-8")


def generate(snapshot, reg):
    plat = load_platforms(snapshot)
    ships = build_ships(plat)
    matches = match_registry(ships, reg)
    EXT, bco_code = external_sets(snapshot)
    rows = build_rows(ships, matches, reg, EXT, bco_code)
    reg_by_id = {r["id"]: r for r in reg}

    refs_by_ship = collections.defaultdict(list)
    for ref, r in plat.items():
        s = (r.get("ptfDepl") or {}).get("ship")
        if not s:
            continue
        nets = {x["network"]["nameShort"] for x in r["networkPtfs"]}
        if nets & OC_REFS:
            refs_by_ship[s["id"]].append((ref, r["ptfStatus"]["name"]))

    # 1. overlap
    byreg = collections.defaultdict(list)
    for m in matches:
        if m["conf"] in ("confirmed", "probable", "imo_match_callsign_differs"):
            byreg[m["reg"]["id"]].append(m)
    ov = []
    for rid, ms in sorted(byreg.items()):
        for m in ms:
            e = m["ship"]
            r = m["reg"]
            if m["how"].startswith("callsign"):
                basis = "call sign + IMO" if m["imo_eq"] else ("call sign + name" if m["name_eq"] else "call sign + similar name (registry has no IMO or IMO differs; verify)")
            else:
                basis = "IMO only (call signs differ; possible rename or reflag, verify)"
            ctry = "same" if m["country_eq"] else "differs (registry %s, OceanOPS flag %s)" % (r.get("country"), e["country"])
            ov.append(dict(registry_id=rid, registry_name=r["name"], registry_callsign=r.get("cs") or "",
                           registry_cs_former=r.get("cs_former") or "", registry_imo=r.get("imo") or "",
                           registry_country=r.get("country") or "", registry_status=r.get("status") or "",
                           oceanops_ship_id=e["ship_id"], oceanops_name=e["name"], oceanops_callsign=e["callsign"] or "",
                           oceanops_imo=e["imo"] or "", oceanops_flag_country=e["country"] or "",
                           match_basis=basis, name_similarity=m["name_sim"], country_check=ctry,
                           in_vos_network=e["is_vos"], vos_programme_country="; ".join(sorted(e["vos_programs"])),
                           vos_best_status=e["vos_best_status"], all_platform_statuses=json.dumps(dict(e["statuses"])),
                           ocean_programmes="; ".join(e["ocean_nets"]),
                           other_programmes="; ".join(sorted(e["programs"] - e["vos_programs"])),
                           asap="ASAP" in e["networks"], oceanops_ship_type=e["ship_type"] or ""))

    # collisions
    col = []
    for m in matches:
        if m["conf"] == "mismatch":
            e = m["ship"]
            r = m["reg"]
            col.append(dict(kind="same call sign, different vessel (possible call sign reuse)", call_sign=e["callsign"],
                            oceanops_name=e["name"], oceanops_imo=e["imo"] or "", oceanops_country=e["country"] or "",
                            oceanops_vos_status=e["vos_best_status"], oceanops_networks="; ".join(sorted(e["networks"])),
                            registry_id=r["id"], registry_name=r["name"], registry_imo=r.get("imo") or "",
                            registry_country=r.get("country") or "",
                            registry_cs_field=("cs_former" if ncs(r.get("cs_former")) == ncs(e["callsign"]) else "cs")))
    for r in rows:
        if r["is_vos"] and not r["in_registry"] and r["registry_name_flag"] and r["tier"] != "WX":
            for fl in r["name_flags"]:
                rr = reg_by_id[fl["registry_id"]]
                text = fl["text"]
                col.append(dict(kind="same name as registry vessel (OceanOPS ship NOT matched to it): " + text.split(": ", 1)[1],
                                call_sign=r["callsign"], oceanops_name=r["names"], oceanops_imo=r["imo"],
                                oceanops_country=r["country"], oceanops_vos_status=r["vos_best_status"],
                                oceanops_networks=r["all_networks"],
                                registry_id=rr["id"], registry_name=text.split("[")[0].split(" ", 1)[1].strip(),
                                registry_imo=rr.get("imo") or "", registry_country=rr.get("country") or "",
                                registry_cs_field=""))

    # 2. candidates
    vos = [r for r in rows if r["is_vos"] and not r["in_registry"]]
    cand = [r for r in vos if r["tier"] != "WX"]
    for r in vos:
        r["score"] = score(r)
    cand.sort(key=lambda r: (-r["score"], r["names"]))
    out = []
    for i, r in enumerate(cand, 1):
        ids = [int(x) for x in r["oceanops_ship_ids"].split(";")]
        refs = []
        for sid in ids:
            refs += refs_by_ship.get(sid, [])
        refs.sort(key=lambda x: -RANK[x[1]])
        ev = []
        if r["oceanops_ocean_networks"]:
            ev.append("OceanOPS networks: " + r["oceanops_ocean_networks"] + (" ; programmes: " + r["other_programs"] if r["other_programs"] else ""))
        for h in r["ext_hits"]:
            ev.append("%s (%s): %s" % (h[0], "call sign = platform code" if h[1] == "callsign" else "name match only", h[2]))
        if r["is_rvtype"]:
            ev.append("OceanOPS ship type: Research Vessels")
        out.append(dict(rank=i, score=r["score"], tier=TIERN[r["tier"]], name=r["names"], call_sign=r["callsign"],
                        call_signs_all=r["callsigns"], imo=r["imo"], flag_country=r["country"],
                        oceanops_ship_type=r["ship_type"], vos_programme_country=r["vos_programs"],
                        vos_best_status=r["vos_best_status"], oceanops_ocean_networks=r["oceanops_ocean_networks"],
                        other_programmes=r["other_programs"],
                        external_hits="; ".join("%s:%s" % (h[0], h[1]) for h in r["ext_hits"]),
                        evidence=" | ".join(ev),
                        oceanops_ocean_platform_refs=";".join("%s(%s)" % (a, b) for a, b in refs[:6]),
                        oceanops_api_url=(API % refs[0][0]) if refs else "",
                        external_source_urls=";".join(dict.fromkeys(URLS[h[0]] for h in r["ext_hits"])),
                        possible_registry_duplicate=r["possible_dup"],
                        registry_name_note=" || ".join(r["registry_name_flag"]),
                        first_vos_or_ocean_deploy=r["first_deploy"], last_end=r["last_end"],
                        oceanops_ship_ids=r["oceanops_ship_ids"]))

    # non-VOS ocean programme hulls not in the registry (FVON only excluded)
    nv = [r for r in rows if not r["is_vos"] and not r["in_registry"] and r["oceanops_ocean_networks"]
          and not set(r["oceanops_ocean_networks"].split(";")) <= {"FVON"}]
    nv_rows = [[r["names"], r["callsign"], r["imo"], r["country"], r["ship_type"], r["best_status_any"],
                r["oceanops_ocean_networks"], r["other_programs"], r["oceanops_ship_ids"]] for r in sorted(nv, key=lambda r: r["names"])]

    files = {
        "overlap": dict_csv_bytes(ov),
        "candidates": dict_csv_bytes(out),
        "collisions": dict_csv_bytes(col),
        "nonvos": csv_bytes(["name", "call_sign", "imo", "flag_country", "ship_type", "best_status",
                             "oceanops_ocean_networks", "other_programmes", "oceanops_ship_ids"], nv_rows),
    }
    vos_all = [r for r in rows if r["is_vos"]]
    tiers = collections.Counter(r["tier"] for r in vos)
    rid_ocean = {}
    for o in ov:
        rid_ocean.setdefault(o["registry_id"], set()).update([x for x in o["ocean_programmes"].split("; ") if x])
    stats = {
        "registry_records": len(reg),
        "platforms": len(plat),
        "oceanops_ship_records": len(ships),
        "vos_ships": len(vos_all),
        "vos_ships_with_operational_platform": sum(1 for r in vos_all if r["vos_best_status"] == "OPERATIONAL"),
        "registry_ships_matched": len(byreg),
        "overlap_rows": len(ov),
        "registry_ships_matched_in_vos": len({o["registry_id"] for o in ov if o["in_vos_network"]}),
        "match_basis": dict(collections.Counter(o["match_basis"] for o in ov)),
        "vos_ships_not_in_registry": len(vos),
        "tiers": dict(tiers),
        "candidates": len(cand),
        "no_ocean_evidence": tiers.get("WX", 0),
        "nonvos_ocean_not_in_registry": len(nv),
        "call_sign_collisions": sum(1 for c in col if c["kind"].startswith("same call sign")),
        "name_collision_rows": sum(1 for c in col if not c["kind"].startswith("same call sign")),
        "registry_matched_with_ocean_programme": sum(1 for v in rid_ocean.values() if v),
    }
    return files, stats


def read_outputs(files):
    """Parse the four generated CSVs. An empty CSV (no rows) reads back as an empty list."""
    return tuple(list(csv.DictReader(io.StringIO(files[k].decode("utf-8"))))
                 for k in ("overlap", "collisions", "candidates", "nonvos"))


def self_test():
    checks = []

    def ok(name, cond):
        checks.append((name, bool(cond)))

    ok("call sign normalisation", ncs("w d-1234") == "WD1234")
    ok("name prefix strip", nn("R/V Atlantis") == "ATLANTIS" and nn("NOAAS Ronald H. Brown") == "RONALDHBROWN")

    def prow(ref, status, nets, program, ship, depl="2020-01-01T00:00:00", end=None):
        return [ref, status, nets, program, depl, end, None, ship]

    def ship(sid, name, cs, imo, country="United States", tcode="RV", tname="Research Vessels"):
        return [sid, name, cs, imo, None, None, country, None, tname, tcode, None]

    snap = {"oceanops": {
        "VOS": {"rows": [
            prow("P1", "OPERATIONAL", ["VOS"], "VOS-US", ship(1, "ALPHA", "WA1", "9000001")),
            prow("P2", "CLOSED", ["VOS"], "VOS-US", ship(2, "BRAVO", "WB2", "9000002")),
            prow("P3", "OPERATIONAL", ["VOS", "SOOP", "OceanTraX"], "VOS-US", ship(3, "CHARLIE XBT", "WC3", "9000003", tcode="CS", tname="Container ships")),
            prow("P4", "REGISTERED", ["VOS"], "VOS-XX", ship(4, "DELTA", "WD9", "9000004")),
            prow("P5", "INACTIVE", ["VOS"], "VOS-US", ship(5, "ECHO", "WE5", "9000005")),
            prow("P6", "CLOSED", ["VOS"], "VOS-US", None),
        ]},
        "SOOP": {"rows": [
            prow("P7", "OPERATIONAL", ["SOOP"], "SOOP-XX", ship(7, "FOXTROT", "WF7", "9000007", tcode="CS", tname="Container ships")),
        ]},
    }, "external": {"jasadcp": [], "uhdas": ["ship"], "mgds": [], "bcodmo": {"rows": []}, "cchdo": {"prefixes": {}}}}
    reg = [
        {"id": "MV-0001", "name": "Alpha", "cs": "WA1", "imo": "9000001", "country": "United States", "status": "Listed"},
        {"id": "MV-0002", "name": "Bravo", "cs": "WB2", "imo": "9000002", "country": "United States", "status": "Listed"},
        {"id": "MV-0004", "name": "Other Ship", "cs": "WD9", "imo": "8000000", "country": "Canada", "status": "Listed"},
        {"id": "MV-0005", "name": "Echo", "cs": None, "imo": None, "country": "United States", "status": "Unconfirmed"},
    ]
    files, stats = generate(snap, reg)
    ov, col, cand, nv = read_outputs(files)
    ok("overlap has the two call sign + IMO matches", sorted(o["registry_id"] for o in ov) == ["MV-0001", "MV-0002"])
    cs_col = [c for c in col if c["kind"].startswith("same call sign")]
    ok("same call sign with different name and IMO is a collision", [c["registry_id"] for c in cs_col] == ["MV-0004"])
    nm_col = [c for c in col if not c["kind"].startswith("same call sign")]
    ok("same name without identifiers is a name row", [c["registry_id"] for c in nm_col] == ["MV-0005"])
    ok("name row carries registry country", nm_col and nm_col[0]["registry_country"] == "United States")
    ok("name row leaves missing registry IMO empty", nm_col and nm_col[0]["registry_imo"] == "")
    ok("ocean programme ship is a tier 2 candidate", any(c["name"] == "CHARLIE XBT" and c["tier"].startswith("2") for c in cand))
    ok("research type ship is a tier 4 candidate", any(c["name"] == "ECHO" and c["tier"].startswith("4") for c in cand))
    ok("non-VOS ocean ship listed", [r["name"] for r in nv] == ["FOXTROT"])
    ok("platform without ship ignored", stats["oceanops_ship_records"] == 6)
    ok("csv uses CRLF line endings", files["overlap"].count(b"\r\n") >= 3)

    # Reused call signs and IMO disagreement (PR 284 review, round 2).
    def pairs(rows):
        return sorted((o["registry_id"], o["oceanops_ship_id"]) for o in rows)

    def imo_conflicts(rows):
        return [o for o in rows if o["registry_imo"].strip() and o["oceanops_imo"].strip()
                and o["registry_imo"].strip() != o["oceanops_imo"].strip()]

    empty_ext = {"jasadcp": [], "uhdas": [], "mgds": [], "bcodmo": {"rows": []}, "cchdo": {"prefixes": {}}}
    # Two hulls reuse call sign DBBI and share the name ATAIR, as in the registry and OceanOPS.
    snap2 = {"oceanops": {"VOS": {"rows": [
        prow("Q1", "OPERATIONAL", ["VOS"], "VOS-DE", ship(101, "ATAIR", "DBBI", "9835496", country="Germany")),
        prow("Q2", "CLOSED", ["VOS"], "VOS-DE", ship(102, "ATAIR", "DBBI", "8521426", country="Germany")),
        prow("Q0", "OPERATIONAL", ["VOS"], "VOS-US", ship(199, "FILLER", "WF0", "9000199")),
    ]}}, "external": empty_ext}
    reg2 = [
        {"id": "MV-0107", "name": "Atair", "cs": "DBBI", "imo": "8521426", "country": "Germany", "status": "Unconfirmed"},
        {"id": "MV-0108", "name": "Atair (IV)", "cs": "DBBI", "imo": "9835496", "country": "Germany", "status": "Unconfirmed"},
    ]
    f2, s2 = generate(snap2, reg2)
    ov2 = list(csv.DictReader(io.StringIO(f2["overlap"].decode("utf-8"))))
    col2 = list(csv.DictReader(io.StringIO(f2["collisions"].decode("utf-8"))))
    ok("reused call sign: each OceanOPS ship matches only its own IMO hull",
       pairs(ov2) == [("MV-0107", "102"), ("MV-0108", "101")])
    ok("reused call sign: own IMO matches are call sign + IMO", all(o["match_basis"] == "call sign + IMO" for o in ov2))
    ok("reused call sign: cross pairs are call sign collisions",
       sorted((c["registry_id"], c["oceanops_imo"]) for c in col2 if c["kind"].startswith("same call sign"))
       == [("MV-0107", "9835496"), ("MV-0108", "8521426")])
    ok("reused call sign: no overlap row has two different IMOs", not imo_conflicts(ov2))

    # Same call sign and same or similar name, but both IMOs present and different, and no hull with the OceanOPS IMO.
    snap3 = {"oceanops": {"VOS": {"rows": [
        prow("Q3", "CLOSED", ["VOS"], "VOS-NZ", ship(201, "PROFESSOR KHROMOV", "UBNR", "8010350", country="Russian Federation")),
        prow("Q4", "CLOSED", ["VOS"], "VOS-DE", ship(202, "ATAIR", "DBBI", "8521426", country="Germany")),
        prow("Q5", "CLOSED", ["VOS"], "VOS-XX", ship(203, "GOLF I", "WG5", None)),
        prow("Q0", "OPERATIONAL", ["VOS"], "VOS-US", ship(299, "FILLER", "WF0", "9000199")),
    ]}}, "external": empty_ext}
    reg3 = [
        {"id": "MV-0844", "name": "PROFESSOR KHROMOV", "cs": "UBNR", "imo": "9000844", "country": "Russia", "status": "Unconfirmed"},
        {"id": "MV-0108", "name": "Atair (IV)", "cs": "DBBI", "imo": "9835496", "country": "Germany", "status": "Unconfirmed"},
        {"id": "MV-0400", "name": "Golf", "cs": "WG5", "imo": "9000400", "country": "United States", "status": "Listed"},
    ]
    f3, s3 = generate(snap3, reg3)
    ov3 = list(csv.DictReader(io.StringIO(f3["overlap"].decode("utf-8"))))
    col3 = list(csv.DictReader(io.StringIO(f3["collisions"].decode("utf-8"))))
    cs3 = {(c["registry_id"], c["oceanops_name"]) for c in col3 if c["kind"].startswith("same call sign")}
    ok("call sign + same name with different IMOs is not an overlap", ("MV-0844", "201") not in pairs(ov3))
    ok("call sign + same name with different IMOs is a collision", ("MV-0844", "PROFESSOR KHROMOV") in cs3)
    ok("call sign + similar name with different IMOs is not an overlap", ("MV-0108", "202") not in pairs(ov3))
    ok("call sign + similar name with different IMOs is a collision", ("MV-0108", "ATAIR") in cs3)
    ok("same call sign and similar name without an OceanOPS IMO still matches",
       ("MV-0400", "203") in pairs(ov3))

    # Name match reached through a former call sign, with both IMOs present and different.
    snap4 = {"oceanops": {"VOS": {"rows": [
        prow("Q6", "OPERATIONAL", ["VOS"], "VOS-XX", ship(301, "HOTEL", "WH9", "9000302")),
        prow("Q7", "OPERATIONAL", ["VOS"], "VOS-XX", ship(302, "INDIA", "WI9", "9000304")),
        prow("Q8", "OPERATIONAL", ["VOS"], "VOS-US", ship(303, "JULIET", "WJ3", "9000305")),
        prow("Q0", "OPERATIONAL", ["VOS"], "VOS-US", ship(399, "FILLER", "WF0", "9000199")),
    ]}}, "external": empty_ext}
    reg4 = [
        {"id": "MV-0301", "name": "Hotel", "cs": "WH1", "cs_former": "WH9", "imo": "9000301",
         "country": "United States", "status": "Listed"},
        {"id": "MV-0302", "name": "India Explorer", "cs": "WI1", "cs_former": "WI9", "imo": "9000303",
         "country": "United States", "status": "Listed"},
        {"id": "MV-0305", "name": "Juliet", "cs": "WJ3", "imo": "9000305", "country": "United States", "status": "Listed"},
    ]
    f4, s4 = generate(snap4, reg4)
    ov4 = list(csv.DictReader(io.StringIO(f4["overlap"].decode("utf-8"))))
    col4 = list(csv.DictReader(io.StringIO(f4["collisions"].decode("utf-8"))))
    ok("former call sign + name with different IMOs is not an overlap",
       pairs(ov4) == [("MV-0305", "303")])
    ok("former call sign + name with different IMOs is a collision on cs_former",
       sorted((c["registry_id"], c["registry_cs_field"]) for c in col4 if c["kind"].startswith("same call sign"))
       == [("MV-0301", "cs_former"), ("MV-0302", "cs_former")])

    # IMO lookup path: same IMO with a different call sign stays an IMO-only match.
    ships5 = build_ships(load_platforms(snap4))
    m5 = match_registry(ships5, [{"id": "MV-0303", "name": "Hotel", "cs": "WH0", "imo": "9000302",
                                  "country": "United States", "status": "Listed"}])
    ok("IMO match with different call sign is kept", [(m["reg"]["id"], m["conf"]) for m in m5]
       == [("MV-0303", "imo_match_callsign_differs")])

    # Committed inputs: no overlap row pairs two different non-empty IMOs.
    if os.path.exists(DEFAULT_SNAPSHOT) and os.path.exists(DEFAULT_REGISTRY):
        fr, sr = generate(load_json(DEFAULT_SNAPSHOT), load_json(DEFAULT_REGISTRY))
        ovr = list(csv.DictReader(io.StringIO(fr["overlap"].decode("utf-8"))))
        ok("committed inputs: no overlap row has two different IMOs", ovr and not imo_conflicts(ovr))
        ok("committed inputs: each Atair hull keeps only its own IMO match",
           pairs([o for o in ovr if o["registry_id"] in ("MV-0107", "MV-0108")]) == [("MV-0107", "1005615"), ("MV-0108", "1023722")])
        ok("committed inputs: Professor Khromov matches OceanOPS by call sign and IMO 8010350",
           any(o["registry_id"] == "MV-0844" and o["registry_imo"] == "8010350" and o["oceanops_imo"] == "8010350" for o in ovr))
    failed = [n for n, c in checks if not c]
    for n, c in checks:
        print(("ok   " if c else "FAIL ") + n)
    print("self-test %s (%d checks, %d failed)" % ("ok" if not failed else "FAILED", len(checks), len(failed)))
    return 0 if not failed else 1


def main(argv=None):
    ap = argparse.ArgumentParser(description="Build the VOS and SOOP cross-match review files (issue 139).")
    ap.add_argument("--snapshot", default=DEFAULT_SNAPSHOT)
    ap.add_argument("--registry", default=DEFAULT_REGISTRY)
    ap.add_argument("--out-dir", default=DEFAULT_OUT)
    ap.add_argument("--check", action="store_true", help="compare generated CSVs with the files in --out-dir")
    ap.add_argument("--stats", action="store_true", help="print summary counts as JSON")
    ap.add_argument("--self-test", action="store_true")
    a = ap.parse_args(argv)
    if a.self_test:
        return self_test()
    snapshot = load_json(a.snapshot)
    reg = load_json(a.registry)
    files, stats = generate(snapshot, reg)
    if a.stats:
        print(json.dumps(stats, indent=1))
    if a.check:
        bad = 0
        for key, name in OUT_FILES.items():
            path = os.path.join(a.out_dir, name)
            have = open(path, "rb").read() if os.path.exists(path) else None
            same = have == files[key]
            print(("ok   " if same else "DIFF ") + os.path.join(a.out_dir, name))
            bad += 0 if same else 1
        return 1 if bad else 0
    os.makedirs(a.out_dir, exist_ok=True)
    for key, name in OUT_FILES.items():
        with open(os.path.join(a.out_dir, name), "wb") as f:
            f.write(files[key])
        print("wrote", os.path.join(a.out_dir, name))
    return 0


if __name__ == "__main__":
    sys.exit(main())
