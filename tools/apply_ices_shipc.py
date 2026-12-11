#!/usr/bin/env python3
"""Apply the 2026-12-08 ICES SHIPC cross-match to the vessel registry.

Step 1: fill empty ices / imo / cs on exact matches (IMO plus name, or name
plus call sign when the registry IMO is empty and is filled in the same pass).
A second live SHIPC code for the same IMO is stored on ices_former. Existing
non-empty values are never overwritten. Named collisions stay untouched.

Step 2: add class 31 research vessels that are not deprecated, have an IMO
that passes the check digit, and do not share that IMO with a registry record.
Same-IMO SHIPC pairs (USSR successor codes, hull renames) become one record
with ices_former, matching the registry's era-code pattern.

    python3 tools/apply_ices_shipc.py
    python3 tools/apply_ices_shipc.py --self-test

Reads the completed cross-match in /cursor/stores/bot/ices_shipc/ and the
raw CodeDetail dump under /tmp/ices_shipc/raw/. Standard library only,
plus tools/apply_public_status.py so a rewrite keeps the public status fields.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
from apply_public_status import apply_vessels  # noqa: E402
STORE = Path("/cursor/stores/bot/ices_shipc")
RAW = Path("/tmp/ices_shipc/raw")
AS_OF = "2026-12-08"
SHIPC_GUID = "7f9a91e1-fb57-464a-8eb0-697e4b0235b5"
NERC = "https://vocab.nerc.ac.uk/collection/C17/current/"
DASH = re.compile("[\u2013\u2014]")

FIELD_ORDER = [
    "id", "name", "former_names", "imo", "mmsi", "mmsi_former", "cs", "cs_former",
    "ices", "ices_former", "wod", "hull", "name_variants", "country",
    "legacy_status", "status", "status_date", "status_source", "type", "owner",
    "operator", "homeport", "len", "built", "gt", "berths", "url", "wikipedia",
    "wikidata", "rvorg", "ais", "src",
]
CTRY = {
    "United States of America (the)": "United States",
    "United Kingdom of Great Britain and Northern Ireland (the)": "United Kingdom",
    "Netherlands (Kingdom of the)": "Netherlands",
    "Bahamas (the)": "Bahamas",
    "Marshall Islands (the)": "Marshall Islands",
    "Korea (the Republic of)": "South Korea",
    "Russian Federation (the)": "Russia",
    "Türkiye": "Turkey",
    "Philippines (the)": "Philippines",
    "Faroe Islands (the)": "Faroe Islands",
    "Cayman Islands (the)": "Cayman Islands",
    "Taiwan (Province of China)": "Taiwan",
    "Venezuela (Bolivarian Republic of)": "Venezuela",
    "Iran (Islamic Republic of)": "Iran",
    "Viet Nam": "Vietnam",
    "Cook Islands (the)": "Cook Islands",
}
PRE = (
    r"(?:R/V|RV|R\.V\.|FRV|F/RV|FS|F/S|FFS|RRS|NRV|MV|M/V|MS|M/S|SS|SY|"
    r"NOAA SHIP|NOAAS|USNS|USS|HMS|CCGS|USCGC|RFA|HMAS|HMCS|HNLMS|HMNZS|"
    r"FV|F/V|MFV|L/V|LV|CSS|SV|ROV|SKIP|BRV|NO|ARA|BAP|ARC|ORP)"
)
JS_VESSELS = (
    "/* Generated from data/vessels.json so pages work when opened from disk (file://).\n"
    "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org.\n"
    "   vessels.json is a bare array (no top-level license key) so existing page scripts keep working. */\n"
)
JS_STATUS = (
    "/* Generated from data/vessel_status.json so pages work when opened from disk (file://).\n"
    "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n"
)
JS_EXTRA = "/* Generated from data/vessel_extra.json (curated). */\n"

# SHIPC exact-match rows that collide with another hull, name, or listed case.
HELD_CURRENT_ICES = {"314J", "572N", "32I1", "77FK", "31M7"}
# Second codes that would paper over a listed collision if stored as ices_former.
HELD_FORMER_ON = {
    "MV-0051": {"14AI"},
    "MV-0655": {"11ZW"},
    "MV-0680": {"06VH", "07AL"},
    "MV-0247": {"32I1"},
    "MV-0772": {"31M7", "33MI"},
}

COVERAGE_REASON = (
    "No value in the UNOLS sheets, the cruise planning table, an OMAO ship page, "
    "SCSShore, a fetched operator spec page, or a joined R2R vessel profile."
)


def ncty(c):
    if not c:
        return None
    c = CTRY.get(c, c)
    return re.sub(r"\s*\(the\)$", "", c)


def strip_acc(s):
    s = unicodedata.normalize("NFKD", s or "")
    return "".join(ch for ch in s if not unicodedata.combining(ch)).upper()


def nname(s):
    s = strip_acc(s)
    s = re.sub(r"\([^)]*\)", "", s).strip()
    prev = None
    while prev != s:
        prev = s
        s = re.sub(r"^" + PRE + r"[\s.]+", "", s).strip()
    s = re.sub(r"[^A-Z0-9 ]", " ", s)
    s = re.sub(r"\bST\b", "SAINT", s)
    return re.sub(r"\s+", " ", s).strip()


def nnoblank(s):
    return nname(s).replace(" ", "")


def imo_ok(value: str) -> bool:
    if not re.fullmatch(r"\d{7}", value or ""):
        return False
    digits = [int(c) for c in value]
    return sum(d * (7 - i) for i, d in enumerate(digits[:6])) % 10 == digits[6]


def norm_imo(value) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    return digits if imo_ok(digits) else ""


def norm_cs(value) -> str:
    text = re.sub(r"[^A-Za-z0-9]", "", str(value or "")).upper()
    if re.fullmatch(r"[A-Z0-9]{3,7}", text) and re.search(r"[A-Z]", text):
        return text
    return ""


def norm_ices(value) -> str:
    text = str(value or "").strip().upper()
    return text if re.fullmatch(r"[0-9A-Z]{4}", text) else ""


def blank(value) -> bool:
    return value is None or (isinstance(value, str) and value.strip() == "")


def year_of(text) -> str:
    m = re.search(r"(1[5-9]\d{2}|20\d{2})", str(text or ""))
    return m.group(1) if m else ""


def year_int(text) -> int:
    y = year_of(text)
    return int(y) if y else 0


def load_csv(path: Path):
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def dump_json(path: Path, obj, pretty: bool) -> None:
    if pretty:
        text = json.dumps(obj, ensure_ascii=False, indent=1) + "\n"
    else:
        text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
    path.write_text(text, encoding="utf-8")


def write_js(path: Path, header: str, assign: str, obj) -> None:
    body = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    path.write_text(header + assign + body + "\n", encoding="utf-8")


def insert_key(rec: dict, key: str, value) -> None:
    if key in rec:
        rec[key] = value
        return
    items = list(rec.items())
    pos = len(items)
    if key in FIELD_ORDER:
        key_i = FIELD_ORDER.index(key)
        best = -1
        for i, (existing, _) in enumerate(items):
            if existing in FIELD_ORDER and FIELD_ORDER.index(existing) < key_i and FIELD_ORDER.index(existing) >= best:
                best = FIELD_ORDER.index(existing)
                pos = i + 1
        if best < 0:
            for i, (existing, _) in enumerate(items):
                if existing == "src":
                    pos = i
                    break
    items.insert(pos, (key, value))
    rec.clear()
    rec.update(items)


def vessel_names(rec) -> list[str]:
    names = [str(rec.get("name") or "")]
    former = rec.get("former_names")
    if isinstance(former, list):
        names.extend(str(x) for x in former if x)
    elif isinstance(former, str) and former.strip():
        names.append(former)
    variants = rec.get("name_variants")
    if isinstance(variants, list):
        names.extend(str(x) for x in variants if isinstance(x, str) and x.strip())
    return names


def names_match(shipc_name, rec) -> bool:
    a = nnoblank(shipc_name)
    if not a:
        return False
    return a in {nnoblank(n) for n in vessel_names(rec) if nnoblank(n)}


def nerc_url(code: str) -> str:
    return NERC + code + "/"


def load_detail_index(needed: set[str]) -> dict:
    shipc_list = json.loads((RAW / "Code_SHIPC.json").read_text(encoding="utf-8"))
    guid_to_key = {item["guid"]: item["key"] for item in shipc_list}
    out = {}
    with (RAW / "shipc_codedetail.jsonl").open(encoding="utf-8") as f:
        for line in f:
            obj = json.loads(line)
            key = guid_to_key.get(obj.get("guid"))
            if not key:
                continue
            detail = obj.get("detail") or {}
            attrs = defaultdict(list)
            for a in detail.get("attribute") or []:
                attrs[a.get("description")].append(a.get("value") or "")
            imo_vals = [norm_imo(x) for x in attrs.get("IMO") or [] if norm_imo(x)]
            rec = {
                "guid": obj.get("guid"),
                "url": obj.get("url"),
                "imo": imo_vals[0] if imo_vals else "",
                "cs": norm_cs((attrs.get("Call Sign") or [""])[0]),
                "commissioned": (attrs.get("Commissioned") or [""])[0],
                "decommissioned": (attrs.get("Decommissioned") or [""])[0],
                "built": (attrs.get("Built") or [""])[0],
                "title": (attrs.get("title") or [""])[0],
                "prev_code": [norm_ices(x) for x in attrs.get("Previous code") or [] if norm_ices(x)],
                "prev_name": [x for x in attrs.get("Previous name") or [] if x],
            }
            if key in needed or rec["imo"]:
                out[key] = rec
    return out


def assert_no_dash(text: str, where: str) -> None:
    if DASH.search(text or ""):
        raise SystemExit("em/en dash in " + where + ": " + repr(text))


def append_former(rec: dict, codes: list[str]) -> list[str]:
    added = []
    have = list(rec.get("ices_former") or [])
    current = norm_ices(rec.get("ices"))
    for code in codes:
        c = norm_ices(code)
        if not c or c == current or c in have:
            continue
        have.append(c)
        added.append(c)
    if have:
        insert_key(rec, "ices_former", have)
    return added


def period_score(row: dict) -> tuple:
    """Prefer no end date (still listed), then later years, then non-USSR."""
    end = year_int(row.get("decommissioned"))
    start = year_int(row.get("commissioned")) or year_int(row.get("built"))
    country = ncty(row.get("country_raw")) or ""
    ussr = 0 if country == "USSR" else 1
    open_flag = 1 if not str(row.get("decommissioned") or "").strip() else 0
    return (open_flag, end or start, start, ussr, row.get("ices_code") or "")


def source_block(code: str, name: str, detail: dict) -> dict:
    url = detail.get("url") or nerc_url(code)
    title = "ICES SHIPC " + code + " " + name
    assert_no_dash(title, "source title")
    return {"title": title, "url": url}


def extra_for_new(row: dict, detail: dict, former_rows: list, vid: str) -> dict:
    code = row["ices_code"]
    name = row["name"]
    sources = [source_block(code, name, detail)]
    sources.append({"title": "NERC C17 " + code, "url": nerc_url(code)})
    for fr in former_rows:
        fd = fr.get("_detail") or {}
        sources.append(source_block(fr["ices_code"], fr["name"], fd))
        sources.append({"title": "NERC C17 " + fr["ices_code"], "url": nerc_url(fr["ices_code"])})
    identifiers = []
    if row.get("_imo"):
        identifiers.append({"label": "IMO", "value": row["_imo"], "source_url": nerc_url(code)})
    if row.get("_cs"):
        identifiers.append({"label": "Call sign", "value": row["_cs"], "source_url": nerc_url(code)})
    identifiers.append({"label": "ICES platform code", "value": code, "source_url": nerc_url(code)})
    identifiers.append({
        "label": "ICES platform class",
        "value": "31 Research vessel",
        "source_url": nerc_url(code),
    })
    country = ncty(row.get("country_raw"))
    if country:
        identifiers.append({"label": "Country", "value": country, "source_url": nerc_url(code)})
    specs = []
    comm = (detail.get("commissioned") or row.get("commissioned") or "").strip()
    deco = (detail.get("decommissioned") or row.get("decommissioned") or "").strip()
    built = (detail.get("built") or row.get("built") or "").strip()
    if comm:
        specs.append({"label": "Commissioned", "value": comm, "source_url": nerc_url(code)})
    if deco:
        specs.append({"label": "Decommissioned", "value": deco, "source_url": nerc_url(code)})
    if built:
        specs.append({"label": "Built", "value": built, "source_url": nerc_url(code)})
    years = []
    for r in [row] + former_rows:
        a = year_of(r.get("commissioned")) or year_of(r.get("built"))
        b = year_of(r.get("decommissioned"))
        if a and b:
            years.append(a + "-" + b)
        elif a and not b:
            years.append(a + "-")
        elif b:
            years.append("-" + b)
    if years:
        specs.append({
            "label": "ICES service years",
            "value": "; ".join(years),
            "source_url": nerc_url(code),
            "note": "Years from ICES SHIPC Commissioned and Decommissioned. No end date is a weak signal.",
        })
    extra = {"sources": sources, "identifiers": identifiers}
    if specs:
        extra["specs"] = specs
    former_names = []
    for fr in former_rows:
        if nnoblank(fr["name"]) and nnoblank(fr["name"]) != nnoblank(name):
            former_names.append(fr["name"])
    if former_names or former_rows:
        hist = []
        for fr in former_rows + [row]:
            start = year_of(fr.get("commissioned")) or year_of(fr.get("built"))
            end = year_of(fr.get("decommissioned"))
            years_s = (start or "") + ("-" + end if end else "-")
            item = {
                "name": fr["name"],
                "years": years_s.strip("-") and years_s or "",
                "flag": ncty(fr.get("country_raw")) or "",
            }
            hist.append({k: v for k, v in item.items() if v})
        if hist:
            extra["name_history"] = hist
            extra["name_history_source"] = nerc_url(code)
    raw = json.dumps(extra, ensure_ascii=False)
    assert_no_dash(raw, "extra " + vid)
    return extra


def extra_blob(extra_v: dict, vid: str) -> dict:
    blob = extra_v.get(vid)
    if not isinstance(blob, dict):
        blob = {}
        extra_v[vid] = blob
    return blob


def add_source(blob: dict, title: str, url: str) -> None:
    sources = blob.setdefault("sources", [])
    if any(isinstance(s, dict) and s.get("url") == url for s in sources):
        return
    item = {"title": title, "url": url}
    assert_no_dash(json.dumps(item, ensure_ascii=False), "source " + title)
    sources.append(item)


def add_identifier(blob: dict, label: str, value: str, url: str) -> None:
    idents = blob.setdefault("identifiers", [])
    if any(
        isinstance(x, dict) and x.get("label") == label and x.get("value") == value
        for x in idents
    ):
        return
    item = {"label": label, "value": value, "source_url": url}
    assert_no_dash(json.dumps(item, ensure_ascii=False), "identifier " + label)
    idents.append(item)


def apply() -> dict:
    vessels = json.loads((ROOT / "data/vessels.json").read_text(encoding="utf-8"))
    extra_doc = json.loads((ROOT / "data/vessel_extra.json").read_text(encoding="utf-8"))
    status_doc = json.loads((ROOT / "data/vessel_status.json").read_text(encoding="utf-8"))
    coverage = json.loads((ROOT / "data/review/specs_coverage.json").read_text(encoding="utf-8"))
    already = [v for v in vessels if v.get("id") == "MV-1204" and v.get("src") == "ICES SHIPC"]
    if already:
        raise SystemExit("ICES SHIPC apply already present (MV-1204). Restore data files first.")
    by_id = {v["id"]: v for v in vessels}
    extra_v = extra_doc.setdefault("vessels", {})
    status_v = status_doc.setdefault("vessels", {})

    matches = load_csv(STORE / "matches.csv")
    missing_op = load_csv(STORE / "missing_operational.csv")
    missing_hi = load_csv(STORE / "missing_historic.csv")
    exact = [r for r in matches if r["mclass"] == "exact"]

    needed = {r["ices_code"] for r in exact}
    for r in missing_op + missing_hi:
        needed.add(r["ices_code"])
    details = load_detail_index(needed)

    live_imo = defaultdict(list)
    for key, d in details.items():
        if d.get("imo"):
            live_imo[d["imo"]].append(key)

    log = {
        "as_of": AS_OF,
        "ices_fills": [],
        "imo_fills": [],
        "cs_fills": [],
        "cs_former_fills": [],
        "ices_former_fills": [],
        "held_step1": [],
        "new_ships": [],
        "counts": {},
    }

    # Group exact name-matching rows by registry id for dual codes.
    by_reg = defaultdict(list)
    for row in exact:
        rid = (row.get("reg_ids") or "").split(";")[0]
        rec = by_id.get(rid)
        if not rec:
            continue
        if not names_match(row["name"], rec):
            if not blank(rec.get("ices")) or row["ices_code"] in HELD_CURRENT_ICES:
                log["held_step1"].append({
                    "id": rid, "ices": row["ices_code"], "name": rec.get("name"),
                    "shipc_name": row["name"], "why": "name does not match; listed for review",
                })
            continue
        by_reg[rid].append(row)

    def pick_dual(rows):
        usable = [r for r in rows if norm_ices(r["ices_code"]) and r["ices_code"] not in HELD_CURRENT_ICES]
        usable.sort(key=period_score, reverse=True)
        return usable

    # Step 1 fills
    for rid, rows in by_reg.items():
        rec = by_id[rid]
        usable = pick_dual(rows)
        if not usable:
            continue
        primary = usable[0]
        others = usable[1:]
        # ICES
        if blank(rec.get("ices")):
            code = norm_ices(primary["ices_code"])
            insert_key(rec, "ices", code)
            log["ices_fills"].append({"id": rid, "name": rec.get("name"), "ices": code, "from": primary["name"]})
        former_codes = [norm_ices(r["ices_code"]) for r in others]
        dprim = details.get(primary["ices_code"]) or {}
        former_codes.extend(dprim.get("prev_code") or [])
        skip_f = HELD_FORMER_ON.get(rid, set())
        former_codes = [c for c in former_codes if c and c not in skip_f]
        # second live codes same IMO, name-matching exact only
        rec_imo = str(rec.get("imo") or "") or norm_imo(primary.get("imo"))
        if rec_imo:
            for other_key in live_imo.get(rec_imo, []):
                oc = norm_ices(other_key)
                if not oc or oc == rec.get("ices") or oc in skip_f:
                    continue
                owners = [v["id"] for v in vessels if str(v.get("imo") or "") == rec_imo and v["id"] != rid]
                owners += [v["id"] for v in vessels if v.get("ices") == oc and v["id"] != rid]
                if owners:
                    continue
                former_codes.append(oc)
        added_f = append_former(rec, former_codes)
        for c in added_f:
            log["ices_former_fills"].append({"id": rid, "name": rec.get("name"), "ices_former": c})

        filled_ices = any(x["id"] == rid for x in log["ices_fills"])
        filled_imo = False
        filled_cs = False
        filled_cs_former = False
        imo_val = None
        cs_pri = None
        cs_old = None

        # IMO
        if blank(rec.get("imo")):
            imo_val = norm_imo(primary.get("imo"))
            if imo_val:
                insert_key(rec, "imo", imo_val)
                log["imo_fills"].append({"id": rid, "name": rec.get("name"), "imo": imo_val})
                filled_imo = True

        # Call sign: later period current, earlier as cs_former when both empty/fillable
        if blank(rec.get("cs")):
            cs_pri = norm_cs(primary.get("cs"))
            if cs_pri:
                insert_key(rec, "cs", cs_pri)
                log["cs_fills"].append({"id": rid, "name": rec.get("name"), "cs": cs_pri})
                filled_cs = True
            if others and blank(rec.get("cs_former")):
                cs_old = norm_cs(others[0].get("cs"))
                if cs_old and cs_old != rec.get("cs"):
                    insert_key(rec, "cs_former", cs_old)
                    log["cs_former_fills"].append({"id": rid, "name": rec.get("name"), "cs_former": cs_old})
                    filled_cs_former = True

        if filled_ices or filled_imo or filled_cs or filled_cs_former or added_f:
            blob = extra_blob(extra_v, rid)
            pri_code = rec.get("ices") or norm_ices(primary["ices_code"])
            if pri_code:
                add_source(
                    blob,
                    "ICES SHIPC " + pri_code + " " + (primary.get("name") or rec.get("name") or ""),
                    dprim.get("url") or nerc_url(pri_code),
                )
                add_source(blob, "NERC C17 " + pri_code, nerc_url(pri_code))
            if filled_ices and rec.get("ices"):
                add_identifier(blob, "ICES platform code", rec["ices"], nerc_url(rec["ices"]))
            if filled_imo and imo_val and pri_code:
                add_identifier(blob, "IMO", imo_val, nerc_url(pri_code))
            if filled_cs and cs_pri and pri_code:
                add_identifier(blob, "Call sign", cs_pri, nerc_url(pri_code))
            if filled_cs_former and cs_old:
                old_code = norm_ices(others[0]["ices_code"])
                if old_code:
                    add_identifier(blob, "Former call sign", cs_old, nerc_url(old_code))
            for c in added_f:
                add_identifier(blob, "Former ICES platform code", c, nerc_url(c))
                add_source(blob, "NERC C17 " + c, nerc_url(c))

    for row in exact:
        rid = (row.get("reg_ids") or "").split(";")[0]
        rec = by_id.get(rid)
        if not rec:
            continue
        if row["ices_code"] in HELD_CURRENT_ICES:
            log["held_step1"].append({
                "id": rid, "ices": row["ices_code"], "name": rec.get("name"),
                "shipc_name": row["name"], "why": "named collision or name mismatch; not applied",
                "diffs": row.get("diffs") or "",
            })

    # Step 2 new ships
    reg_imos = {str(v["imo"]) for v in vessels if v.get("imo")}
    cands = []
    for row in missing_op + missing_hi:
        if row.get("cls") != "31":
            continue
        if str(row.get("deprecated")).lower() in ("true", "1", "yes"):
            continue
        imo = norm_imo(row.get("imo"))
        if not imo or imo in reg_imos:
            continue
        if not norm_ices(row.get("ices_code")):
            continue
        row = dict(row)
        row["_imo"] = imo
        row["_cs"] = norm_cs(row.get("cs"))
        row["_detail"] = details.get(row["ices_code"]) or {}
        cands.append(row)
    groups = defaultdict(list)
    for row in cands:
        groups[row["_imo"]].append(row)

    max_n = max(int(v["id"].split("-")[1]) for v in vessels if re.fullmatch(r"MV-\d{4}", v["id"]))
    next_n = max_n + 1
    new_records = []
    for imo, rows in groups.items():
        rows.sort(key=period_score, reverse=True)
        primary = rows[0]
        former_rows = rows[1:]
        vid = f"MV-{next_n:04d}"
        next_n += 1
        detail = primary["_detail"]
        country = ncty(primary.get("country_raw"))
        deco = (primary.get("decommissioned") or "").strip()
        historic = bool(deco)
        built_year = year_of(detail.get("built") or primary.get("built"))
        rec = {
            "id": vid,
            "name": primary["name"],
            "imo": imo,
            "ices": primary["ices_code"],
            "country": country or "",
            "status": "out of service" if historic else "active",
            "type": "Vessel",
            "src": "ICES SHIPC",
            "autonomy": "crewed",
            "autonomy_basis": "Default for vessel-directory ships (type Vessel).",
            "vehicle_class": "ship",
        }
        if not rec["country"]:
            rec.pop("country")
        if primary["_cs"]:
            rec["cs"] = primary["_cs"]
        former_codes = [r["ices_code"] for r in former_rows]
        former_codes.extend(detail.get("prev_code") or [])
        former_codes = [norm_ices(c) for c in former_codes if norm_ices(c) and c != rec["ices"]]
        # unique preserve order
        seen = set()
        uniq_f = []
        for c in former_codes:
            if c not in seen:
                seen.add(c)
                uniq_f.append(c)
        if uniq_f:
            rec["ices_former"] = uniq_f
        former_names = []
        for fr in former_rows:
            if nnoblank(fr["name"]) and nnoblank(fr["name"]) != nnoblank(primary["name"]):
                if fr["name"] not in former_names:
                    former_names.append(fr["name"])
        for pn in detail.get("prev_name") or []:
            if pn and nnoblank(pn) != nnoblank(primary["name"]) and pn not in former_names:
                former_names.append(pn)
        if former_names:
            rec["former_names"] = former_names
        if built_year:
            rec["built"] = built_year
        # field order
        ordered = {}
        for k in FIELD_ORDER:
            if k in rec:
                ordered[k] = rec[k]
        for k, v in rec.items():
            if k not in ordered:
                ordered[k] = v
        rec = ordered
        raw = json.dumps(rec, ensure_ascii=False)
        assert_no_dash(raw, "vessel " + vid)

        start_years = [year_of(r.get("commissioned")) or year_of(r.get("built")) for r in rows]
        start_years = [y for y in start_years if y]
        end_years = [year_of(r.get("decommissioned")) for r in rows if year_of(r.get("decommissioned"))]
        range_s = ""
        if start_years and end_years:
            range_s = min(start_years) + "-" + max(end_years)
        elif start_years:
            range_s = min(start_years) + "-"
        elif end_years:
            range_s = "-" + max(end_years)

        if historic:
            basis = (
                "ICES SHIPC class 31 research vessel. Decommissioned "
                + deco
                + " in the vocabulary (fetched "
                + AS_OF
                + ")."
            )
            if range_s:
                basis += " ICES service years " + range_s + "."
            basis += (
                " Historic vessels are kept so scientists can match published data "
                "to the ship that collected it."
            )
            overlay = {
                "legacy_status": "out of service",
                "status": "Retired",
                "status_basis": basis,
                "status_date": AS_OF,
                "status_source": "ICES SHIPC",
                "status_url": nerc_url(primary["ices_code"]),
            }
        else:
            start = year_of(primary.get("commissioned")) or year_of(primary.get("built"))
            weak = ""
            if start and int(start) < 1985:
                weak = " The Commissioned or Built year is before 1985, so a missing end date is a weak signal."
            elif not start:
                weak = " SHIPC lists no Built, Commissioned, or Decommissioned date."
            basis = (
                "ICES SHIPC class 31 research vessel with no Decommissioned date "
                "(fetched " + AS_OF + "). Listed on that vocabulary only; not marked "
                "Active from ICES listing alone."
                + weak
            )
            overlay = {
                "legacy_status": "active",
                "status": "Listed",
                "status_basis": basis,
                "status_date": AS_OF,
                "status_source": "ICES SHIPC",
                "status_url": nerc_url(primary["ices_code"]),
            }
        assert_no_dash(overlay["status_basis"], "status_basis " + vid)
        extra_v[vid] = extra_for_new(primary, detail, former_rows, vid)
        status_v[vid] = overlay
        new_records.append(rec)
        log["new_ships"].append({
            "id": vid,
            "name": rec["name"],
            "imo": imo,
            "ices": rec["ices"],
            "historic": historic,
            "merged_codes": [r["ices_code"] for r in former_rows],
            "service_years": range_s,
        })

    new_records.sort(key=lambda r: r["id"])
    vessels.extend(new_records)

    extra_doc["updated"] = AS_OF
    note = status_doc.get("note") or ""
    sentence = (
        " 2026-12-08: ICES SHIPC class 31 research vessels added (MV-1204 onward) "
        "from the 2026-12-08 vocabulary dump. Historic hulls are included so "
        "scientists can match published data to the ship that collected it. "
        "Ships with no ICES end date are Listed, not Active."
    )
    if "ICES SHIPC class 31" not in note:
        status_doc["note"] = note + sentence
        assert_no_dash(status_doc["note"][-len(sentence):], "status note")

    n_new = len(new_records)
    coverage["directory_ships"] = len(vessels)
    hist0 = coverage["histogram_fields_filled"]
    hist0["0"] = int(hist0.get("0", 0)) + n_new
    coverage["not_covered_count"] = int(coverage.get("not_covered_count") or 0) + n_new
    not_cov = coverage.setdefault("not_covered", [])
    for rec in new_records:
        not_cov.append({
            "id": rec["id"],
            "name": rec["name"],
            "country": rec.get("country"),
            "operator": rec.get("operator"),
            "reason": COVERAGE_REASON,
        })

    vessels = apply_vessels(vessels, status_doc)
    dump_json(ROOT / "data/vessels.json", vessels, False)
    write_js(ROOT / "data/vessels.js", JS_VESSELS, "window.RV_VESSELS=", vessels)
    dump_json(ROOT / "data/vessel_extra.json", extra_doc, True)
    write_js(ROOT / "data/vessel_extra.js", JS_EXTRA, "window.RV_EXTRA=", extra_doc)
    dump_json(ROOT / "data/vessel_status.json", status_doc, True)
    write_js(ROOT / "data/vessel_status.js", JS_STATUS, "window.RV_VSTATUS=", status_doc)
    dump_json(ROOT / "data/review/specs_coverage.json", coverage, True)

    review_dir = ROOT / "data/review"
    dump_json(review_dir / "ices_shipc_applied.json", {
        "as_of": AS_OF,
        "source": "ICES SHIPC",
        "guid": SHIPC_GUID,
        "fetched": "2026-12-08T17:45Z to 17:55Z",
        "note": (
            "Step 1 fills empty ices, imo and cs on exact matches. Step 2 adds "
            "class 31 ships with a valid IMO and no registry IMO collision. "
            "Same-IMO SHIPC pairs are one hull: extra codes go on ices_former."
        ),
        "counts": {
            "ices_fills": len(log["ices_fills"]),
            "imo_fills": len(log["imo_fills"]),
            "cs_fills": len(log["cs_fills"]),
            "cs_former_fills": len(log["cs_former_fills"]),
            "ices_former_fills": len(log["ices_former_fills"]),
            "new_ships": len(log["new_ships"]),
            "new_historic": sum(1 for s in log["new_ships"] if s["historic"]),
            "new_listed": sum(1 for s in log["new_ships"] if not s["historic"]),
            "new_id_first": log["new_ships"][0]["id"] if log["new_ships"] else "",
            "new_id_last": log["new_ships"][-1]["id"] if log["new_ships"] else "",
            "shipc_class31_imo_rows": 239,
            "unique_imos": len(groups),
        },
        "ices_fills": log["ices_fills"],
        "imo_fills": log["imo_fills"],
        "cs_fills": log["cs_fills"],
        "cs_former_fills": log["cs_former_fills"],
        "ices_former_fills": log["ices_former_fills"],
        "held_step1": log["held_step1"],
        "new_ships": log["new_ships"],
    }, True)

    log["counts"] = {
        "ices_fills": len(log["ices_fills"]),
        "imo_fills": len(log["imo_fills"]),
        "cs_fills": len(log["cs_fills"]),
        "ices_former_fills": len(log["ices_former_fills"]),
        "new_ships": n_new,
        "new_historic": sum(1 for s in log["new_ships"] if s["historic"]),
        "new_listed": sum(1 for s in log["new_ships"] if not s["historic"]),
        "unique_imos": len(groups),
        "n_vessels": len(vessels),
    }
    return log


def self_test() -> int:
    fails = []

    def check(name, cond):
        if not cond:
            fails.append(name)
        print(("ok " if cond else "FAIL ") + name)

    check("imo check digit", imo_ok("8905880") and not imo_ok("8905881"))
    check("norm ices", norm_ices("06a6") == "06A6" and norm_ices("33I9P6") == "")
    check("names", names_match("ALLIANCE", {"name": "Alliance"}))
    check("no dash helper", year_of("1990-05-02") == "1990")
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Apply ICES SHIPC fills and new class 31 ships")
    p.add_argument("--self-test", action="store_true")
    args = p.parse_args(argv)
    if args.self_test:
        return self_test()
    if not (STORE / "matches.csv").exists():
        raise SystemExit("missing " + str(STORE / "matches.csv"))
    if not (RAW / "shipc_codedetail.jsonl").exists():
        raise SystemExit("extract raw.tgz to " + str(RAW))
    log = apply()
    print(json.dumps(log["counts"], indent=2))
    print("ices fills:")
    for row in log["ices_fills"]:
        print(" ", row)
    print("imo fills:")
    for row in log["imo_fills"]:
        print(" ", row)
    print("cs fills:")
    for row in log["cs_fills"]:
        print(" ", row)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
