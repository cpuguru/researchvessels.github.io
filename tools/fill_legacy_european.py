#!/usr/bin/env python3
"""Fill missing registry fields from shipsdb.mdb European rows.

Uniquely matched ships get empty identifier, length, gross tonnage, and build
year cells filled. Existing values are never overwritten. Unmatched rows go to
data/review/legacy_european_candidates.json. No new vessel records. Reserved
ids MV-1204 to MV-1423 and MV-1486+ are not written.

    python3 tools/fill_legacy_european.py
    python3 tools/fill_legacy_european.py --self-test
    python3 tools/fill_legacy_european.py --check

Stdlib only.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
import legacy_match as LM  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "sources" / "legacy_shipsdb"
VESSELS_JSON = ROOT / "data" / "vessels.json"
VESSELS_JS = ROOT / "data" / "vessels.js"
EXTRA_JSON = ROOT / "data" / "vessel_extra.json"
STATUS_JSON = ROOT / "data" / "vessel_status.json"
CRUISES_JSON = ROOT / "data" / "cruises.json"
REVIEW_JSON = ROOT / "data" / "review" / "legacy_european_candidates.json"
APPLIED_JSON = ROOT / "data" / "sources" / "legacy_european" / "applied.json"

AS_OF = "2026-12-08"
SRC_TOKEN = "legacy researchvessels.org database"
SOURCE_SHA256 = {
    "European.json": "46ffa5998ca85771c4e076565e37afc23b4d54cc8119d276af8ee2a417bb6571",
}
PII_COLUMNS = ("contact_email", "Contact", "Phone", "Fax", "Email")
PHONE_PLACEHOLDER = "[phone removed]"
EMAIL_PLACEHOLDER = "[email removed]"
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
# Phone-like groups in free text. Frequencies such as SSB (4146 mHz) and
# model names such as Fax-207 or Trac Phone (Phone & Fax) do not match.
PHONE_RES = (
    re.compile(r"\(\s*\d{3}\s*\)\s*\d{3}[\s.\-]\d{4}"),  # (831) 254-7026
    re.compile(r"\(\s*\d{2,5}(?:[.\-]\d{2,5}){2,4}\s*\)"),  # (707.529.7984)
    re.compile(r"\(\s*\d{2,4}(?:\s+\d{2,5}){2,4}\s*\)"),  # (64 25 427 510)
    re.compile(r"\(\s*\d{7,15}\+?\s*\)"),  # TELEX/SAT (422459810)
    re.compile(r"\b00[\s.\-]*\d{1,3}(?:[\s.\-]+\d{1,6}){3,}\b"),  # 008 72 3 512 01127
    re.compile(r"\+\d{1,3}(?:[\s.\-]?\d{2,6}){2,}\b"),
)
# Livonia NODC_Code ESLW may be a call sign, not an ICES platform code.
# Lee 314J is an ICES SHIPC named collision (Samuel P. Lee / Antares).
# Khromov 90CI is a Russia pass collision (two IMOs, one call sign); ices stayed empty.
# Researcher 3175 and Explorer 74EX were filled by this pass on 2026-12-08 and
# removed later (issue 141): 3175 is the US Researcher (later Malcolm Baldrige)
# and 74EX is the UK DAFS Explorer, not the Philippines ships MV-0880 and MV-0305.
HOLD_ICES = {(301, "ESLW"), (247, "314J"), (32, "90CI"), (145, "3175"), (144, "74EX")}
# After the 2027-01-01 merge, European shipID 98 matches MV-0049. Built 1988
# stays unwritten because NERC C17 06A4 lists built 1986 and commissioned 1988.
HOLD_BUILT = {(98, "1988")}
# El Austral shipID 36 stores 490 as a legacy tonnage. On 2027-01-02 that
# figure was relabelled as displacement. Do not write it back as gross tonnage.
HOLD_GT = {(36, "490")}
HOLD_ICES_REASON = {
    (301, "ESLW"): "ESLW may be a call sign, not an ICES platform code. Not written.",
    (145, "3175"): (
        "Removed from MV-0880 Researcher (Philippines, built 1966): SHIPC 3175 is the "
        "US Researcher, later Malcolm Baldrige, built 1968. Not written again."
    ),
    (144, "74EX"): (
        "Removed from MV-0305 Explorer (Philippines, built 1984): SHIPC 74EX is the "
        "UK DAFS Explorer, in service 1966 to 1984. Not written again."
    ),
    (247, "314J"): (
        "ICES SHIPC held 314J as a named collision (Samuel P. Lee / Antares vs "
        "MV-0563 Lee). This pass did not write it. Issue 141 later set 314J on "
        "MV-0563 from ICES SHIPC, because IMO 8428466 and call sign NDXA match."
    ),
    (32, "90CI"): (
        "Russia pass held PROFESSOR KHROMOV MV-0844 as a named collision "
        "(two valid IMOs, one call sign). Existing empty ICES was kept. Not written."
    ),
}
LEN_MIN, LEN_MAX = 3.0, 250.0
GT_MIN, GT_MAX = 20.0, 100000.0
LEN_TOL = 0.2
JS_HEADER = (
    "/* Generated from data/vessels.json so pages work when opened from disk (file://).\n"
    "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org.\n"
    "   vessels.json is a bare array (no top-level license key) so existing page scripts keep working. */\n"
)


def dumps_json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def scrub_free_text(value: str) -> str:
    """Replace phone numbers and emails in free text; keep the surrounding words."""
    if not isinstance(value, str) or not value:
        return value
    out = EMAIL_RE.sub(EMAIL_PLACEHOLDER, value)
    for rx in PHONE_RES:
        out = rx.sub(PHONE_PLACEHOLDER, out)
    return out


def remaining_contact(value: str) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    if EMAIL_RE.search(value):
        return "email"
    for rx in PHONE_RES:
        if rx.search(value):
            return "phone"
    return None


def assert_european_privacy(data) -> None:
    for rec in data:
        if not isinstance(rec, dict):
            continue
        present = [k for k in PII_COLUMNS if k in rec]
        if present:
            raise SystemExit(f"European.json still has contact columns {present}")
        for key, value in rec.items():
            if not isinstance(value, str):
                continue
            kind = remaining_contact(value)
            if kind:
                raise SystemExit(
                    f"European.json still has a {kind} in {key} "
                    f"shipID={rec.get('shipID')} {rec.get('shipname')!r}"
                )


def load_gz_json(name: str):
    raw = gzip.decompress((SRC / (name + ".gz")).read_bytes())
    digest = hashlib.sha256(raw).hexdigest()
    expected = SOURCE_SHA256.get(name)
    if expected and digest != expected:
        raise SystemExit(f"{name} sha256 {digest} != {expected}")
    data = json.loads(raw.decode("utf-8"))
    if name == "European.json":
        assert_european_privacy(data)
    return data


def empty(value) -> bool:
    if value is None:
        return True
    if isinstance(value, str) and value.strip() == "":
        return True
    return False


def add_src(rec: dict, token: str) -> None:
    parts = [p.strip() for p in str(rec.get("src") or "").split(";") if p.strip()]
    if token not in parts:
        parts.append(token)
    rec["src"] = "; ".join(parts)


def set_empty(rec: dict, key: str, value) -> bool:
    if key in rec and not empty(rec.get(key)):
        return False
    if key in rec:
        rec[key] = value
        return True
    items = list(rec.items())
    rec.clear()
    placed = False
    for k, v in items:
        if k == "src" and not placed:
            rec[key] = value
            placed = True
        rec[k] = v
    if not placed:
        rec[key] = value
    return True


def sane_len(value) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    number = float(value)
    if number < LEN_MIN or number > LEN_MAX:
        return None
    return round(number, 1)


def sane_gt(value) -> str | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    number = float(value)
    if number < GT_MIN or number > GT_MAX:
        return None
    if float(number).is_integer():
        return str(int(number))
    return str(round(number, 1))


def same_len(stored, proposed: float) -> bool:
    try:
        return abs(float(stored) - proposed) <= LEN_TOL
    except (TypeError, ValueError):
        return False


def same_gt(stored, proposed: str) -> bool:
    left = str(stored or "").replace(",", "").strip()
    return left == proposed


def same_year(stored, proposed: int) -> bool:
    return str(stored).strip() == str(proposed)


def propose(rec: dict) -> dict:
    out = {}
    cs = LM.norm_cs(rec.get("Call_sign"))
    if cs:
        out["cs"] = cs
    ices = LM.norm_ices(rec.get("NODC_Code"))
    if ices:
        out["ices"] = ices
    year = LM.year_of(rec.get("Year_Built"))
    if year:
        out["built"] = str(year)
    length = sane_len(rec.get("Length"))
    if length is not None:
        out["len"] = length
    gt = sane_gt(rec.get("Gross_Tons"))
    if gt:
        out["gt"] = gt
    return out


def same_value(field: str, stored, proposed) -> bool:
    if field == "cs":
        return LM.norm_cs(stored) == proposed
    if field == "ices":
        return LM.norm_ices(stored) == proposed
    if field == "built":
        return same_year(stored, int(proposed))
    if field == "len":
        return same_len(stored, proposed)
    if field == "gt":
        return same_gt(stored, proposed)
    return stored == proposed


def recommend(rec, result) -> str:
    name = (rec.get("shipname") or "").lower()
    if "lavrent" in name:
        return (
            "No unique match. Academik M. A. Lavrentiev MV-0006 is a different "
            "legacy shipID (668). Do not attach."
        )
    if "vantuna" in name:
        return (
            "Call sign WUV6093 is on Seawatch MV-0945 (built 1961). Names differ, "
            "so this was not attached. Review whether Vantuna was renamed Seawatch."
        )
    if "surveyor" in name:
        return (
            "Call sign HP7358 is on Kairos MV-0499 (built 1974, length 37 m). "
            "Names differ, so this was not attached."
        )
    if "martin" in name:
        return (
            "J.H. Martin MV-0451 is USA, built 1985, length 17.1 m, but its rvorg "
            "is 791 not 711. Likely the same hull; held because the legacy ids differ. "
            "Do not guess."
        )
    if result.get("candidates"):
        return "Review the candidates. Do not create a new MV id and do not guess."
    return "No registry candidate. New ids come later, after Doug reviews."


def classify(vessels, extra, status, cruises, european):
    index = LM.RegistryIndex(
        vessels, extra=extra, status=status, cruise_keys=set((cruises or {}).keys())
    )
    by_id = {v["id"]: v for v in vessels if isinstance(v, dict) and v.get("id")}
    fills = []
    conflicts = []
    skipped = []
    unmatched = []
    held_codes = []
    matched = 0
    for rec in european:
        result = LM.match_ship(
            index,
            {
                "ship_id": rec.get("shipID"),
                "name": rec.get("shipname"),
                "country": rec.get("country"),
                "built": rec.get("Year_Built"),
                "call_sign": rec.get("Call_sign"),
                "ices": rec.get("NODC_Code"),
            },
        )
        vid = result["match"]
        brief = {
            "legacy_ship_id": rec.get("shipID"),
            "legacy_name": rec.get("shipname"),
            "country": rec.get("country"),
            "built": rec.get("Year_Built"),
            "call_sign": rec.get("Call_sign"),
            "nodc_code": rec.get("NODC_Code"),
            "length": rec.get("Length"),
            "gt": rec.get("Gross_Tons"),
            "method": result["method"],
            "candidates": result["candidates"],
        }
        if vid is None:
            unmatched.append({**brief, "recommendation": recommend(rec, result)})
            continue
        if LM.reserved_id(vid):
            skipped.append({**brief, "vessel_id": vid, "reason": "reserved id range"})
            continue
        matched += 1
        vessel = by_id[vid]
        proposed = propose(rec)
        ices = proposed.get("ices")
        if ices and (rec.get("shipID"), ices) in HOLD_ICES:
            held_codes.append({
                "vessel_id": vid,
                "legacy_ship_id": rec.get("shipID"),
                "legacy_name": rec.get("shipname"),
                "field": "ices",
                "value": ices,
                "reason": HOLD_ICES_REASON.get(
                    (rec.get("shipID"), ices),
                    "Held. Not written as ICES.",
                ),
            })
            proposed = {k: v for k, v in proposed.items() if k != "ices"}
        for field, value in proposed.items():
            stored = vessel.get(field)
            if field == "built" and (rec.get("shipID"), str(value)) in HOLD_BUILT:
                held_codes.append({
                    "vessel_id": vid,
                    "legacy_ship_id": rec.get("shipID"),
                    "legacy_name": rec.get("shipname"),
                    "field": "built",
                    "value": str(value),
                    "reason": "Built 1988 was not written on MV-0049 because NERC C17 06A4 lists built 1986 and commissioned 1988.",
                })
                continue
            if field == "gt" and (rec.get("shipID"), str(value)) in HOLD_GT:
                held_codes.append({
                    "vessel_id": vid,
                    "legacy_ship_id": rec.get("shipID"),
                    "legacy_name": rec.get("shipname"),
                    "field": "gt",
                    "value": str(value),
                    "reason": "490 on El Austral MV-0288 is displacement, not gross tonnage. Not written as gt.",
                })
                continue
            if empty(stored):
                fills.append({
                    "vessel_id": vid,
                    "field": field,
                    "value": value,
                    "legacy_ship_id": rec.get("shipID"),
                    "legacy_name": rec.get("shipname"),
                })
            elif not same_value(field, stored, value):
                conflicts.append({
                    "vessel_id": vid,
                    "field": field,
                    "existing": stored,
                    "legacy": value,
                    "legacy_ship_id": rec.get("shipID"),
                    "legacy_name": rec.get("shipname"),
                })
    return {
        "fills": fills,
        "conflicts": conflicts,
        "unmatched": unmatched,
        "skipped": skipped,
        "held_codes": held_codes,
        "matched": matched,
    }


def apply_fills(vessels, fills):
    by_id = {v["id"]: v for v in vessels}
    applied = []
    touched = set()
    for item in fills:
        rec = by_id.get(item["vessel_id"])
        if rec is None or LM.reserved_id(item["vessel_id"]):
            continue
        if not set_empty(rec, item["field"], item["value"]):
            continue
        applied.append(item)
        touched.add(item["vessel_id"])
    for vid in touched:
        add_src(by_id[vid], SRC_TOKEN)
    return applied


def run():
    vessels = load_json(VESSELS_JSON)
    extra = load_json(EXTRA_JSON)
    status = load_json(STATUS_JSON)
    cruises = load_json(CRUISES_JSON).get("cruises") or {}
    european = load_gz_json("European.json")
    if len(european) != 923:
        raise SystemExit(f"European has {len(european)} rows, expected 923")
    result = classify(vessels, extra, status, cruises, european)
    applied = apply_fills(vessels, result["fills"])
    review = {
        "as_of": AS_OF,
        "script": "tools/fill_legacy_european.py",
        "source": "Legacy researchvessels.org database (shipsdb.mdb, European)",
        "note": (
            "Unmatched European rows with candidates side by side. No new vessel "
            "records were created. Existing registry values were not overwritten. "
            "European has no former-name column, so former_names was not filled. "
            "Length outside 3-250 m and gross tonnage outside 20-100000 were skipped. "
            "Livonia NODC_Code ESLW was held because it may be a call sign. "
            "Lee NODC_Code 314J was held because ICES SHIPC logged it as a named collision. "
            "Professor Khromov NODC_Code 90CI was held because the Russia pass left ICES empty as a named collision. "
            "contact_email, Contact, Phone, Fax, and Email were excluded from the "
            "committed European dump. Two Operator_Add3 cells that stored only a "
            "telephone number were cleared. Remaining phone numbers in free-text "
            "fields were replaced with [phone removed]."
        ),
        "counts": {
            "european_rows": len(european),
            "matched": result["matched"],
            "unmatched": len(result["unmatched"]),
            "skipped_reserved": len(result["skipped"]),
            "fields_filled": len(applied),
            "conflicts": len(result["conflicts"]),
            "held_identifier_codes": len(result["held_codes"]),
        },
        "fill_fields": dict(Counter(item["field"] for item in applied)),
        "conflict_fields": dict(Counter(item["field"] for item in result["conflicts"])),
        "candidates": result["unmatched"],
        "conflicts": result["conflicts"],
        "held_identifier_codes": result["held_codes"],
        "skipped_reserved": result["skipped"],
        "skipped_implausible": [
            {
                "reason": "length or gross tonnage outside the sanity range",
                "examples": [
                    "Bartlett Length 6410 skipped",
                    "Super Phantom S2 Length 0.14 skipped",
                    "Polarstern Gross_Tons 17.3 skipped",
                ],
            }
        ],
    }
    applied_doc = {
        "as_of": AS_OF,
        "note": "Empty registry fields filled from shipsdb.mdb European. Existing values were not changed.",
        "src": SRC_TOKEN,
        "fills": applied,
    }
    return {
        "vessels": vessels,
        "review": review,
        "applied_doc": applied_doc,
        "applied": applied,
    }


def write_outputs(result):
    APPLIED_JSON.parent.mkdir(parents=True, exist_ok=True)
    text = dumps_json(result["vessels"]) + "\n"
    VESSELS_JSON.write_text(text, encoding="utf-8")
    VESSELS_JS.write_text(JS_HEADER + "window.RV_VESSELS=" + text, encoding="utf-8")
    REVIEW_JSON.write_text(json.dumps(result["review"], ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    APPLIED_JSON.write_text(json.dumps(result["applied_doc"], ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def check() -> None:
    vessels = load_json(VESSELS_JSON)
    extra = load_json(EXTRA_JSON)
    status = load_json(STATUS_JSON)
    cruises = load_json(CRUISES_JSON).get("cruises") or {}
    european = load_gz_json("European.json")
    result = classify(vessels, extra, status, cruises, european)
    still = []
    by_id = {v["id"]: v for v in vessels}
    reverted = load_json(APPLIED_JSON).get("later_removed") or []
    reverted_keys = {(r["vessel_id"], r["field"], r["value"]) for r in reverted}
    for item in result["fills"]:
        rec = by_id.get(item["vessel_id"]) or {}
        if empty(rec.get(item["field"])):
            still.append(item)
    if still:
        raise SystemExit(f"classify would still fill {len(still)} fields; apply is not done")
    stored = load_json(APPLIED_JSON).get("fills") or []
    aliases = (load_json(EXTRA_JSON).get("aliases") or {})
    for item in stored:
        live_id = aliases.get(item["vessel_id"], item["vessel_id"])
        rec = by_id.get(live_id) or {}
        if (item["vessel_id"], item["field"], item["value"]) in reverted_keys:
            if not empty(rec.get(item["field"])):
                raise SystemExit(f"{item['vessel_id']} {item['field']} was removed later but is filled again")
            continue
        current = rec.get(item["field"])
        former = rec.get("ices_former") if item["field"] == "ices" else None
        if current != item["value"] and not (isinstance(former, list) and item["value"] in former):
            raise SystemExit(f"{item['vessel_id']} {item['field']} does not match applied.json")
        merged = live_id != item["vessel_id"]
        if SRC_TOKEN not in str(rec.get("src") or "") and not merged:
            raise SystemExit(f"{item['vessel_id']} src does not cite the legacy database")
        if LM.reserved_id(item["vessel_id"]):
            raise SystemExit(f"reserved id {item['vessel_id']} was written")
    review = load_json(REVIEW_JSON)
    if review.get("counts", {}).get("unmatched") != 4:
        raise SystemExit("expected 4 unmatched European rows")
    names = {c["legacy_name"] for c in review.get("candidates") or []}
    if names != {"Lavrentyev", "Vantuna", "Sea Surveyor", "John H. Martin"}:
        raise SystemExit(f"unmatched names are {names}")
    livonia_id = aliases.get("MV-0577", "MV-0577")
    livonia = by_id.get(livonia_id) or {}
    if livonia.get("ices") == "ESLW":
        raise SystemExit("Livonia ESLW was written as ICES")
    alliance = by_id.get("MV-0049") or {}
    if str(alliance.get("built") or "") == "1988":
        raise SystemExit("Alliance built 1988 was written on MV-0049")
    austral = by_id.get("MV-0288") or {}
    if austral.get("gt"):
        raise SystemExit("El Austral 490 was written back as gross tonnage")
    held_codes = review.get("held_identifier_codes") or []
    if not any(h.get("value") == "ESLW" and h.get("legacy_name") == "Livonia" for h in held_codes):
        raise SystemExit("Livonia ESLW is missing from the review file")
    lee = by_id.get("MV-0563") or {}
    if lee.get("ices") != "314J":
        raise SystemExit("Lee 314J from the issue 141 review is missing")
    if not any(h.get("value") == "314J" and h.get("vessel_id") == "MV-0563" for h in held_codes):
        raise SystemExit("Lee 314J is missing from the review file")
    if {(r["vessel_id"], r["value"]) for r in reverted} != {("MV-0880", "3175"), ("MV-0305", "74EX")}:
        raise SystemExit("expected the two issue 141 removals in applied.json later_removed")
    khromov = by_id.get("MV-0844") or {}
    if khromov.get("ices") == "90CI":
        raise SystemExit("Khromov 90CI was written as ICES")
    if not any(h.get("value") == "90CI" and h.get("vessel_id") == "MV-0844" for h in held_codes):
        raise SystemExit("Khromov 90CI is missing from the review file")
    assert_european_privacy(european)
    js = VESSELS_JS.read_text(encoding="utf-8")
    payload = js.split("window.RV_VESSELS=", 1)[1]
    if json.loads(payload) != vessels:
        raise SystemExit("vessels.js does not match vessels.json")
    print("check ok")
    print(
        f"filled {len(stored)} empty fields on uniquely matched ships; "
        f"held {review['counts']['unmatched']} European rows; "
        f"held_codes {review['counts'].get('held_identifier_codes', 0)}; "
        f"conflicts {review['counts']['conflicts']}"
    )


def self_test() -> int:
    fails = []

    def ok(name, cond):
        if not cond:
            fails.append(name)

    rec = {"cs": "DBJG", "len": 64.2, "src": "ResearchVessels.org"}
    ok("no overwrite cs", not set_empty(rec, "cs", "XXXX"))
    ok("cs unchanged", rec["cs"] == "DBJG")
    ok("fill ices", set_empty(rec, "ices", "90AA") and rec["ices"] == "90AA")
    add_src(rec, SRC_TOKEN)
    ok("src append", rec["src"] == "ResearchVessels.org; " + SRC_TOKEN)
    ok("skip huge length", sane_len(6410) is None)
    ok("skip tiny length", sane_len(0.14) is None)
    ok("skip tiny gt", sane_gt(17.3) is None)
    ok("keep ices shape", LM.norm_ices("32A4") == "32A4" and not LM.norm_ices("N.A"))
    ok("reserved 1204", LM.reserved_id("MV-1204") and LM.reserved_id("MV-1423"))
    ok("not reserved 1424", not LM.reserved_id("MV-1424"))
    ok("reserved 1486", LM.reserved_id("MV-1486"))
    ok("hold livonia eslw", (301, "ESLW") in HOLD_ICES)
    ok("hold lee 314j", (247, "314J") in HOLD_ICES)
    ok("hold khromov 90ci", (32, "90CI") in HOLD_ICES)
    ok("hold el austral 490 gt", (36, "490") in HOLD_GT)
    ok(
        "scrub mussel comms",
        scrub_free_text("VHF, Cell phone (707.529.7984)")
        == "VHF, Cell phone [phone removed]",
    )
    ok(
        "scrub mussel sat",
        scrub_free_text("Sat phone (8816.314.68178) ")
        == "Sat phone [phone removed] ",
    )
    ok(
        "scrub martin keeps SSB frequency",
        scrub_free_text(
            "SSB (4146 mHz), VHF channel 16, EPIRB, Cell phone (831) 254-7026"
        )
        == "SSB (4146 mHz), VHF channel 16, EPIRB, Cell phone [phone removed]",
    )
    ok(
        "scrub keeps Trac Phone words",
        scrub_free_text("Trac Phone (Phone & Fax)") == "Trac Phone (Phone & Fax)",
    )
    ok(
        "scrub tangaroa satcom",
        scrub_free_text(
            "Satcom system B (voice - 008 72 3 512 01127, fax- 008 72 3 512 01128, "
            "data- 008 72 3 512 01129, HSD- 008 72 3 512 01788, ) Satcom system C ()"
        )
        == (
            "Satcom system B (voice - [phone removed], fax- [phone removed], "
            "data- [phone removed], HSD- [phone removed], ) Satcom system C ()"
        ),
    )
    ok("no leftover phone after scrub", remaining_contact("VHF, Cell phone [phone removed]") is None)
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("ok no overwrite of a filled call sign")
    print("ok implausible length and tonnage skipped")
    print("ok reserved id ranges are not attachable")
    print("ok Livonia ESLW is held")
    print("ok free-text phone numbers are replaced")
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Fill missing registry fields from European")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.check:
        check()
        return 0
    result = run()
    print(
        "filled {fields_filled} fields, unmatched {unmatched}, conflicts {conflicts}".format(
            **result["review"]["counts"]
        )
    )
    print("fill fields", result["review"]["fill_fields"])
    if args.dry_run:
        return 0
    write_outputs(result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
