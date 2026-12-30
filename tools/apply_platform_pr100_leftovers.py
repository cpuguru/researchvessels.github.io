#!/usr/bin/env python3
"""Apply PR #100 Stage B leftovers: DSL-120A HMRG transfer, Deep Venture width/height, Deep Venture 2026 dive notes.

Writes JSON plus the compact .js twins used for file:// pages (same pattern as
tools/apply_platform_stage_3.py write_js). Run with --validate to check source_ids
on the two records, HMRG parent_id, and that width/height/length stay blank.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAT_PATH = ROOT / "data" / "platforms.json"
INST_PATH = ROOT / "data" / "institutions.json"
SITEMAP_PATH = ROOT / "sitemap.xml"
TODAY = "2026-12-07"
ACCESSED = "2026-12-07"

DSL_ID = "whoi-dsl120a"
DV_ID = "whoi-deep-venture"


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


def sources_add() -> list:
    return [
        {
            "source_id": "unols-dessc-dsl120a",
            "title": "DESSC appendix: HMRG and DSL-120A (UNOLS, May 2007 packet)",
            "url": "https://www.unols.org/sites/default/files/200705desap27.pdf",
            "publisher": "UNOLS Deep Submergence Science Committee",
            "source_type": "report",
            "published": "2007-05",
            "accessed": ACCESSED,
            "note": "PDF in the May 2007 DESSC packet. Records the 2007 transfer of DSL-120A from WHOI DSL to HMRG after the March 2007 Atlantis cruise.",
        },
        {
            "source_id": "soest-hmrg",
            "title": "Hawaii Mapping Research Group (SOEST)",
            "url": "https://www.soest.hawaii.edu/soestwp/research/org/labs/hawaii-mapping-research-group/",
            "publisher": "SOEST, University of Hawaii at Manoa",
            "source_type": "official",
            "published": None,
            "accessed": ACCESSED,
            "note": "SOEST lab page for HMRG. Present-tense description of mapping services. No ROR record under this name (API query 2026-12-07).",
        },
        {
            "source_id": "soest-towed-sonar",
            "title": "SOEST: Towed sonar systems",
            "url": "https://www.soest.hawaii.edu/soestwp/tech/watercraft/towed-sonar-systems/",
            "publisher": "SOEST, University of Hawaii at Manoa",
            "source_type": "official",
            "published": None,
            "accessed": ACCESSED,
            "note": "States that HMRG currently maintains and operates MR1, IMI120 and IMI30. Used with the UNOLS STRS listing as evidence that IMI120 is the same vehicle as DSL-120A.",
        },
        {
            "source_id": "unols-strs-imi120",
            "title": "UNOLS STRS: IMI120 (HMRG - formerly DSL 120A)",
            "url": "https://strs.unols.org/public/diu_ancil_fac_view.aspx?fac_id=100003",
            "publisher": "UNOLS Ship Time Request System",
            "source_type": "register",
            "published": None,
            "accessed": ACCESSED,
            "note": "Listed the ancillary facility as IMI120 (HMRG - formerly DSL 120A). Live STRS is retired (checked 2026-12-07); the listing text is kept from that STRS record. Doug confirmed IMI120 is the same vehicle as DSL-120A.",
        },
        {
            "source_id": "uhmc-groups",
            "title": "SOEST research groups and data (UH Marine Center)",
            "url": "https://www.soest.hawaii.edu/UHMC/Groups-Projects.php",
            "publisher": "UH Marine Center, SOEST",
            "source_type": "official",
            "published": None,
            "accessed": ACCESSED,
            "note": "Lists HMRG with past research groups and says HMRG was a SOEST research group.",
        },
        {
            "source_id": "whoi-alvin-recertified",
            "title": "WHOI: Alvin certified to return to service",
            "url": "https://www.whoi.edu/press-room/news-release/alvin-recertified/",
            "publisher": "Woods Hole Oceanographic Institution",
            "source_type": "official",
            "published": "2026-07-01",
            "accessed": ACCESSED,
            "note": "Same June 2026 Bermuda expedition as the Deep Venture launch release. Describes Deep Venture as tested by engineering and ship teams, not as an operational science dive.",
        },
        {
            "source_id": "whoi-media-tip-2026-12",
            "title": "WHOI Media Tip Sheet, December 2026",
            "url": "https://www.whoi.edu/press-room/news-tip/media-tip-sheet/",
            "publisher": "Woods Hole Oceanographic Institution",
            "source_type": "official",
            "published": "2026-12-02",
            "accessed": "2026-12-30",
            "note": "December 2026 tip sheet: Deep Venture has already demonstrated its potential as a scouting partner for Alvin.",
        },
    ]


def hmrg_institution() -> dict:
    return {
        "institution_id": "hmrg",
        "name": "Hawaii Mapping Research Group",
        "short_name": "HMRG",
        "parent_id": "uh-manoa",
        "type": "lab",
        "country": "US",
        "url": "https://www.soest.hawaii.edu/soestwp/research/org/labs/hawaii-mapping-research-group/",
        "ror_id": None,
        "contact_url": None,
        "aliases": [],
        "vessel_operator_match": [],
        "status": None,
        "note": "SOEST research group at UH Manoa. Distinct from HURL. ROR v2 query for this name returned no record (2026-12-07). UH Marine Center lists HMRG among past research groups; the SOEST towed-sonar page still says HMRG currently maintains IMI120, MR1 and IMI30.",
        "source_ids": ["soest-hmrg", "soest-towed-sonar", "uhmc-groups"],
        "vessel_ids": [],
        "platform_count_direct": 0,
    }


def set_spec_blank(p: dict, canon: str, comment: str, source_id: str) -> None:
    for s in p.get("specs") or []:
        if s.get("canon") == canon:
            s["value"] = None
            s["comment"] = comment
            s["source_id"] = source_id
            s["basis"] = "operator_published"
            return
    raise KeyError(canon)


def apply_dsl(p: dict) -> None:
    p["status"] = "Unknown"
    p["status_date"] = TODAY
    p["status_basis"] = (
        "No dated use confirmed after the May 2007 transfer to HMRG. "
        "WHOI: the vehicle was successfully transitioned from NDSF/WHOI to HMRG in May 2007. "
        "SOEST pages still list HMRG towed systems including IMI120; the UH Marine Center lists HMRG among past groups. "
        "Those pages do not give a dated DSL-120A dive, so status stays Unknown."
    )
    aliases = p.setdefault("aliases", [])
    if "IMI120" not in aliases:
        aliases.append("IMI120")
    drop_notes = {
        "SOEST towed-sonar page says HMRG currently maintains IMI120; it does not name DSL-120A. Live UNOLS STRS is shut down, so the IMI120 (formerly DSL 120A) listing was not stored as an alias.",
    }
    notes = [n for n in (p.get("notes") or []) if n not in drop_notes]
    extra_notes = [
        "WHOI page: the DSL-120A vehicle was successfully transitioned from NDSF/WHOI to the Hawaii Mapping Research Group (HMRG) in May 2007.",
        "UNOLS DESSC 2007 packet: after the March 2007 Atlantis cruise, control of the 120A was transferred from DSL to HMRG and the system was shipped to its new home port of Hawaii.",
        "Registry roles have no former-operator value. WHOI is kept as developer with a note; HMRG is the operator affiliation after 2007. HURL is a different UH lab and is not this operator.",
        "Alias IMI120: UNOLS STRS listed IMI120 (HMRG - formerly DSL 120A). Live STRS is retired (checked 2026-12-07). SOEST towed-sonar page still lists IMI120 among HMRG systems. Doug confirmed IMI120 is the same vehicle.",
    ]
    for n in extra_notes:
        if n not in notes:
            notes.append(n)
    p["notes"] = notes
    p["affiliations"] = [
        {
            "institution_id": "hmrg",
            "role": "operator",
            "source_id": "whoi-dsl120a-page",
            "note": "WHOI: transitioned from NDSF/WHOI to HMRG in May 2007. DESSC 2007: HMRG took prime responsibility and became the home port.",
        },
        {
            "institution_id": "whoi",
            "role": "developer",
            "source_id": "unols-dessc-dsl120a",
            "note": "Former NDSF/WHOI operator until May 2007. DESSC 2007: WHOI DSL and HMRG collaborated on designing and fabricating mapping systems. Schema has no former-operator role.",
        },
    ]
    for sid in [
        "whoi-dsl120a-spec",
        "whoi-towed",
        "whoi-dsl120a-page",
        "unols-dessc-dsl120a",
        "soest-hmrg",
        "soest-towed-sonar",
        "uhmc-groups",
        "unols-strs-imi120",
    ]:
        ensure_source_id(p, sid)
    prov = p.setdefault("provenance", {})
    prov["last_verified"] = ACCESSED
    gaps = [
        g
        for g in (prov.get("gaps") or [])
        if "Whether IMI120 is this same vehicle" not in g
    ]
    for g in [
        "Whether HMRG still operates: SOEST towed-sonar page is present tense; UH Marine Center lists HMRG among past groups",
    ]:
        if g not in gaps:
            gaps.append(g)
    prov["gaps"] = gaps


def apply_deep_venture(p: dict) -> None:
    width_comment = (
        "Left blank. WHOI vehicle page prints 8m x 1.0m x 1.3m (70.9 x 39 x 51 inches); "
        "39 in matches 1.0 m, so the vehicle-page width is internally consistent. "
        "WHOI press release 20 Nov 2026 gives 60 in width. The two WHOI figures disagree, "
        "and unlike length there is no internal typo, so no width is shown."
    )
    height_comment = (
        "Left blank. WHOI vehicle page prints 8m x 1.0m x 1.3m (70.9 x 39 x 51 inches); "
        "51 in matches 1.3 m, so the vehicle-page height is internally consistent. "
        "WHOI press release 20 Nov 2026 gives 56 in height. The two WHOI figures disagree, "
        "and unlike length there is no internal typo, so no height is shown."
    )
    set_spec_blank(p, "width", width_comment, "whoi-deepventure")
    set_spec_blank(p, "height", height_comment, "whoi-deepventure")
    p["status"] = "Active"
    p["status_date"] = "2026-06"
    p["status_basis"] = (
        "WHOI news release dated 2026-11-20: Deep Venture's companion role was demonstrated during a June 2026 expedition near Bermuda with Alvin. "
        "Before an Alvin dive it descended approximately 6,000 meters and collected high-resolution seafloor imagery that helped the Alvin team choose dive locations. "
        "WHOI's 2026-07-01 Alvin release says engineering and ship teams also tested Deep Venture on the same expedition. "
        "Doug White confirmed on 2026-12-30 that this counts as operational use. Medium confidence."
    )
    notes = p.setdefault("notes", [])
    extra_notes = [
        "Width and height are not shown: WHOI vehicle page 1.0 m x 1.3 m (39 x 51 in) versus WHOI 20 Nov 2026 press release 60 in x 56 in. Same length-precedent as PR #100.",
        "June 2026 Bermuda use is applied as Active after Doug White confirmed on 2026-12-30 that the dive counts as operational use. The launch release frames an Alvin companion dive; the Alvin recertification release frames a test by engineering and ship teams.",
    ]
    for n in extra_notes:
        if n not in notes:
            notes.append(n)
    for sid in ["whoi-deepventure", "whoi-deepventure-launch", "whoi-alvin-recertified", "whoi-media-tip-2026-12"]:
        ensure_source_id(p, sid)
    affs = p.setdefault("affiliations", [])
    if not any(a.get("institution_id") == "whoi" and a.get("role") == "operator" for a in affs):
        affs.append({
            "institution_id": "whoi",
            "role": "operator",
            "source_id": "whoi-deepventure-launch",
            "note": "WHOI 20 Nov 2026 launch release and 1 Jul 2026 Alvin recertification release describe WHOI teams deploying Deep Venture (companion dive / test on the June 2026 Bermuda expedition).",
        })
    if not any(a.get("institution_id") == "whoi" and a.get("role") == "developer" for a in affs):
        affs.append({
            "institution_id": "whoi",
            "role": "developer",
            "source_id": "whoi-deepventure",
            "note": None,
        })
    p.setdefault("provenance", {})["last_verified"] = "2026-12-30"


def patch_sitemap(inst_ids: list[str]) -> None:
    text = SITEMAP_PATH.read_text(encoding="utf-8")
    block = ""
    for iid in inst_ids:
        loc = f"institution.html?id={iid}"
        if loc not in text:
            block += f"  <url><loc>https://researchvessels.org/{loc}</loc><lastmod>2026-12-07</lastmod></url>\n"
    if block:
        marker = "  <url><loc>https://researchvessels.org/institution.html?id=hurl</loc><lastmod>2026-12-07</lastmod></url>\n"
        if marker in text:
            text = text.replace(marker, marker + block, 1)
        else:
            text = text.replace("</urlset>", block + "</urlset>", 1)
        SITEMAP_PATH.write_text(text, encoding="utf-8")


def apply(plat: dict, inst: dict) -> dict:
    for src in sources_add():
        add_source(plat, src)
    sonar = plat["sources"].get("soest-towed-sonar")
    if sonar is not None:
        sonar["note"] = (
            "States that HMRG currently maintains and operates MR1, IMI120 and IMI30. "
            "Used with the UNOLS STRS listing as evidence that IMI120 is the same vehicle as DSL-120A."
        )
    strs = plat["sources"].get("unols-strs-imi120")
    if strs is not None:
        for src in sources_add():
            if src["source_id"] == "unols-strs-imi120":
                strs.update(src)
    launch = plat["sources"].get("whoi-deepventure-launch")
    if launch is not None:
        launch["note"] = (
            "Gives Deep Venture dimensions 72 in L x 60 in W x 56 in H. Those figures disagree with the WHOI vehicle page, "
            "so length, width and height were not taken from either page."
        )
        launch["accessed"] = ACCESSED

    have = {i["institution_id"] for i in inst["institutions"]}
    added = []
    rec = hmrg_institution()
    if rec["institution_id"] not in have:
        after = None
        for i, row in enumerate(inst["institutions"]):
            if row["institution_id"] == "hurl":
                after = i
                break
        if after is None:
            inst["institutions"].append(rec)
        else:
            inst["institutions"].insert(after + 1, rec)
        added.append(rec["institution_id"])

    by_p = {p["platform_id"]: p for p in plat["platforms"]}
    apply_dsl(by_p[DSL_ID])
    apply_deep_venture(by_p[DV_ID])
    recompute_counts(inst["institutions"], plat["platforms"])
    plat["generated"] = TODAY
    inst["generated"] = TODAY
    inote = inst.get("note") or ""
    extra = " 2026-12-07 leftovers from PR #100 Stage B: added hmrg (parent uh-manoa)."
    if "hmrg" not in inote:
        inst["note"] = inote.rstrip() + extra
    return {"added_institutions": added}


def dash_scan(obj, path: str):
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


def validate(plat: dict, inst: dict) -> list:
    errors = []
    by_p = {p["platform_id"]: p for p in plat["platforms"]}
    by_i = {i["institution_id"]: i for i in inst["institutions"]}
    if "hmrg" not in by_i:
        errors.append("hmrg institution missing")
    else:
        if by_i["hmrg"].get("parent_id") != "uh-manoa":
            errors.append("hmrg parent_id is not uh-manoa")
        if by_i["hmrg"].get("ror_id"):
            errors.append("hmrg should have no ROR id")
    dsl = by_p.get(DSL_ID)
    dv = by_p.get(DV_ID)
    if not dsl:
        errors.append("missing whoi-dsl120a")
        return errors
    if not dv:
        errors.append("missing whoi-deep-venture")
        return errors
    roles = {(a.get("institution_id"), a.get("role")): a for a in dsl.get("affiliations") or []}
    if ("hmrg", "operator") not in roles:
        errors.append("dsl missing hmrg operator")
    if ("whoi", "developer") not in roles:
        errors.append("dsl missing whoi developer")
    if any(a.get("role") == "operator" and a.get("institution_id") == "whoi" for a in dsl.get("affiliations") or []):
        errors.append("dsl still has WHOI as operator")
    if any(a.get("institution_id") == "hurl" for a in dsl.get("affiliations") or []):
        errors.append("dsl must not use HURL")
    if dsl.get("status") != "Unknown":
        errors.append("dsl status must stay Unknown")
    if "IMI120" not in (dsl.get("aliases") or []):
        errors.append("dsl missing IMI120 alias")
    if "unols-strs-imi120" not in (dsl.get("source_ids") or []):
        errors.append("dsl missing unols-strs-imi120")
    for a in dsl.get("affiliations") or []:
        if not a.get("source_id") or a["source_id"] not in plat["sources"]:
            errors.append(f"dsl affiliation {a.get('institution_id')} missing source")
        if a.get("institution_id") not in by_i:
            errors.append(f"dsl affiliation {a.get('institution_id')} unknown institution")
    for canon in ("width", "height", "length"):
        spec = next((s for s in dv.get("specs") or [] if s.get("canon") == canon), None)
        if not spec or spec.get("value") is not None:
            errors.append(f"deep venture {canon} must be blank")
        if spec and not spec.get("source_id"):
            errors.append(f"deep venture {canon} missing source_id")
    if dv.get("status") != "Active":
        errors.append("deep venture status must be Active")
    if dv.get("status_date") != "2026-06":
        errors.append("deep venture status_date must be 2026-06")
    if "Doug White confirmed on 2026-12-30" not in (dv.get("status_basis") or ""):
        errors.append("deep venture status_basis must record Doug White confirmation on 2026-12-30")
    dv_roles = {(a.get("institution_id"), a.get("role")) for a in dv.get("affiliations") or []}
    if ("whoi", "developer") not in dv_roles:
        errors.append("deep venture missing whoi developer")
    if ("whoi", "operator") not in dv_roles:
        errors.append("deep venture missing whoi operator")
    if "whoi-alvin-recertified" not in (dv.get("source_ids") or []):
        errors.append("deep venture missing alvin recertification source")
    for sid in [s["source_id"] for s in sources_add()]:
        if sid not in plat["sources"]:
            errors.append(f"missing source {sid}")
        else:
            url = plat["sources"][sid].get("url") or ""
            if not url.startswith("https://"):
                errors.append(f"source {sid} url is not https")
    return errors


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--validate", action="store_true")
    args = ap.parse_args(argv)
    plat = load_json(PLAT_PATH)
    inst = load_json(INST_PATH)
    if args.validate:
        errs = validate(plat, inst)
        print(json.dumps({"ok": not errs, "errors": errs}, indent=1))
        return 0 if not errs else 1

    stats = apply(plat, inst)
    dump_json(PLAT_PATH, plat, True)
    dump_json(INST_PATH, inst, True)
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
    patch_sitemap(stats["added_institutions"])
    errs = validate(plat, inst)
    by_p = {p["platform_id"]: p for p in plat["platforms"]}
    dash_hits = []
    for pid in (DSL_ID, DV_ID):
        dash_hits.extend(dash_scan(by_p.get(pid), pid))
    for src in sources_add():
        dash_hits.extend(dash_scan(src, "source:" + src["source_id"]))
    dash_hits.extend(dash_scan(hmrg_institution(), "inst:hmrg"))
    stats["validate_errors"] = errs
    stats["em_en_dash_hits"] = dash_hits
    print(json.dumps(stats, indent=1))
    if dash_hits:
        print("em/en dash hits: " + ", ".join(dash_hits), file=sys.stderr)
        return 1
    return 0 if not errs else 1


if __name__ == "__main__":
    sys.exit(main())
