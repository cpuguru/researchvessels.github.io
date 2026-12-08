#!/usr/bin/env python3
"""Fill empty cruises.json chief_scientist cells from shipsdb.mdb ship_sched PI.

Only writes where chief_scientist is empty and one PI matches the row. Never
overwrites an existing value. Conflicts, ambiguous year-long rows, and
non-person PI strings go to data/review/legacy_pi_review.json.

    python3 tools/fill_legacy_pi.py
    python3 tools/fill_legacy_pi.py --self-test
    python3 tools/fill_legacy_pi.py --check

Stdlib only. PI names come from the legacy researchvessels.org database.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
import legacy_match as LM  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "sources" / "legacy_shipsdb"
CRUISES_JSON = ROOT / "data" / "cruises.json"
CRUISES_JS = ROOT / "data" / "cruises.js"
VESSELS_JSON = ROOT / "data" / "vessels.json"
REVIEW_JSON = ROOT / "data" / "review" / "legacy_pi_review.json"
FILLS_JSON = ROOT / "data" / "sources" / "legacy_ship_sched" / "pi_fills.json"

LICENSE = "CC BY 4.0"
AS_OF = "2026-12-08"
SOURCE_SHA256 = {
    "ship_sched.json": "3d8204e4130bd6b70beafbf68290286a01121e3b784e96f9f0afb6a3e881400b",
}
ETAL_RE = re.compile(r"(?:,?\s*et\.?\s*al\.?|,?\s*etal)\s*$", re.I)
SKIP_KEYS = frozenset({
    "tbd", "na", "n/a", "none", "unknown", "various", "various p i s", "various pis",
})
PI_NOTE = (
    "Remaining empty chief_scientist cells were filled from the shipsdb.mdb "
    "ship_sched PI field. Existing values were not overwritten. PI names come "
    "from the legacy researchvessels.org database."
)
OLD_CHIEF = (
    "Chief scientist names are filled for 1991-2007 only where a high-confidence "
    "UNOLS archive match was found; other PI names remain omitted."
)
NEW_CHIEF = (
    "Chief scientist names are filled for 1991-2007 only where a high-confidence "
    "UNOLS archive match was found. Remaining empty chief_scientist cells were "
    "filled from the shipsdb.mdb ship_sched PI field. Existing values were not "
    "overwritten. PI names come from the legacy researchvessels.org database."
)


def dumps_json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def cruises_js_text(obj: dict) -> str:
    body = dumps_json(obj).replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    return (
        "/* Generated from data/cruises.json so pages work when opened from disk (file://). */\n"
        "window.RV_CRUISES=" + body + ";\n"
    )


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def load_gz_json(name: str):
    raw = gzip.decompress((SRC / (name + ".gz")).read_bytes())
    digest = hashlib.sha256(raw).hexdigest()
    expected = SOURCE_SHA256.get(name)
    if expected and digest != expected:
        raise SystemExit(f"{name} sha256 {digest} != {expected}")
    return json.loads(raw.decode("utf-8"))


def port(value):
    text = LM.clean_text(value, 80)
    return None if text is None else text


def iso_day(value):
    text = str(value or "").strip()
    if not text or text.lower() in {"null", "none", "n/a"}:
        return None
    if text.endswith("T00:00:00"):
        text = text[:10]
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        try:
            date.fromisoformat(text)
        except ValueError:
            return None
        return text
    return None


def pi_text(value):
    text = LM.clean_text(value, 80)
    if text is None:
        return None
    text = text.replace("&amp;", " and ").replace("&", " and ")
    text = " ".join(text.split())
    return text or None


def pi_key(value: str) -> str:
    if not value:
        return ""
    text = ETAL_RE.sub("", value)
    text = text.replace(".", " ").replace(",", " ")
    return " ".join(text.lower().split())


def is_person(key: str) -> bool:
    if not key or key in SKIP_KEYS:
        return False
    if "various" in key or key == "unknown":
        return False
    return True


def decade(start) -> str:
    year = str(start or "")[:4]
    if year.isdigit():
        return year[:3] + "0"
    return "unknown"


def pick_display(values: list[str]) -> str:
    return max(values, key=lambda s: (len(s), s))


def row_hits(full, row, fi):
    start, end = row[fi["start"]], row[fi["end"]]
    p1, p2 = port(row[fi["from"]]), port(row[fi["to"]])
    return full.get((start, end, p1, p2)) or []


def index_sched(recs):
    full = defaultdict(list)
    for rec in recs:
        start, end = iso_day(rec.get("depdate")), iso_day(rec.get("arrdate"))
        p1, p2 = port(rec.get("depport")), port(rec.get("arrport"))
        full[(start, end, p1, p2)].append(rec)
    return full


def unique_pi(hits):
    by_key = defaultdict(list)
    for rec in hits:
        text = pi_text(rec.get("pi"))
        if not text:
            continue
        key = pi_key(text)
        if not is_person(key):
            continue
        by_key[key].append(text)
    if len(by_key) != 1:
        return None, by_key
    key = next(iter(by_key))
    return pick_display(by_key[key]), by_key


def source_note(source: str) -> str:
    text = source or ""
    text = text.replace(
        "ship_sched PI field; existing values were not overwritten.",
        "ship_sched PI field. Existing values were not overwritten.",
    )
    text = text.replace(
        "found; Remaining empty chief_scientist cells",
        "found. Remaining empty chief_scientist cells",
    )
    if OLD_CHIEF in text:
        text = text.replace(OLD_CHIEF, NEW_CHIEF)
    if PI_NOTE in text:
        return text
    if text and not text.endswith(" "):
        text += " "
    return text + PI_NOTE


def classify(cruises_obj, vessels, ship_sched):
    fields = cruises_obj["fields"]
    fi = {name: i for i, name in enumerate(fields)}
    chief_i = fi["chief_scientist"]
    by_id = {v["id"]: v for v in vessels if isinstance(v, dict) and v.get("id")}
    by_sid = defaultdict(list)
    for rec in ship_sched:
        by_sid[rec.get("shipID")].append(rec)

    fills = []
    conflicts = []
    ambiguous = []
    skipped_person = []
    no_ship = []
    empty_no_pi = 0
    already_same = 0
    fill_decades = Counter()
    conflict_decades = Counter()

    for vid, rows in cruises_obj["cruises"].items():
        rec = by_id.get(vid) or {}
        sid = rec.get("rvorg")
        recs = by_sid.get(int(sid), []) if str(sid).isdigit() else []
        if not recs:
            for i, row in enumerate(rows):
                if not row[chief_i]:
                    no_ship.append({"vessel_id": vid, "row": i, "start": row[0], "end": row[1]})
            continue
        full = index_sched(recs)
        for i, row in enumerate(rows):
            hits = row_hits(full, row, fi)
            display, by_key = unique_pi(hits)
            keys = [k for k in by_key if k]
            chief = row[chief_i]
            chief_s = chief.strip() if isinstance(chief, str) and chief.strip() else None
            item = {
                "vessel_id": vid,
                "row": i,
                "start": row[0],
                "end": row[1],
                "legacy_pis": sorted({pi_text(r.get("pi")) or "" for r in hits} - {""}),
            }
            if chief_s:
                ck = pi_key(pi_text(chief_s) or chief_s)
                if ck and ck in by_key:
                    already_same += 1
                elif keys and ck not in by_key:
                    conflicts.append({**item, "existing": chief_s, "reason": "existing chief disagrees with ship_sched PI"})
                    conflict_decades[decade(row[0])] += 1
                else:
                    already_same += 1
                continue
            if display is None:
                if keys:
                    ambiguous.append({**item, "reason": "more than one PI on the matching ship_sched rows"})
                else:
                    empty_no_pi += 1
                continue
            if any(ch in display for ch in "<>"):
                skipped_person.append({**item, "pi": display, "reason": "PI contains HTML metacharacters"})
                continue
            fills.append({
                "vessel_id": vid,
                "row": i,
                "start": row[0],
                "end": row[1],
                "chief_scientist": display,
            })
            fill_decades[decade(row[0])] += 1

    return {
        "fills": fills,
        "conflicts": conflicts,
        "ambiguous": ambiguous,
        "skipped_person": skipped_person,
        "no_ship": no_ship,
        "empty_no_pi": empty_no_pi,
        "already_same": already_same,
        "fill_decades": dict(sorted(fill_decades.items())),
        "conflict_decades": dict(sorted(conflict_decades.items())),
    }


def apply_fills(cruises_obj, fills):
    fi = {name: i for i, name in enumerate(cruises_obj["fields"])}
    chief_i = fi["chief_scientist"]
    applied = []
    for item in fills:
        vid, i = item["vessel_id"], item["row"]
        rows = cruises_obj["cruises"].get(vid) or []
        if i >= len(rows):
            continue
        if rows[i][chief_i]:
            continue
        row = list(rows[i])
        row[chief_i] = item["chief_scientist"]
        rows[i] = row
        cruises_obj["cruises"][vid] = rows
        applied.append(item)
    return applied


def run():
    cruises_obj = load_json(CRUISES_JSON)
    vessels = load_json(VESSELS_JSON)
    ship_sched = load_gz_json("ship_sched.json")
    if len(ship_sched) != 25246:
        raise SystemExit(f"ship_sched has {len(ship_sched)} rows, expected 25246")
    result = classify(cruises_obj, vessels, ship_sched)
    applied = apply_fills(cruises_obj, result["fills"])
    cruises_obj["source"] = source_note(cruises_obj.get("source") or "")
    review = {
        "as_of": AS_OF,
        "script": "tools/fill_legacy_pi.py",
        "source": "Legacy researchvessels.org database (shipsdb.mdb, ship_sched PI)",
        "note": (
            "Empty chief_scientist cells filled from ship_sched PI only when the "
            "cruise matched one PI. Existing values were not overwritten. "
            "Punctuation variants of the same name count as one PI."
        ),
        "counts": {
            "filled": len(applied),
            "conflicts": len(result["conflicts"]),
            "ambiguous": len(result["ambiguous"]),
            "empty_no_pi": result["empty_no_pi"],
            "already_same": result["already_same"],
            "no_ship": len(result["no_ship"]),
            "skipped_person": len(result["skipped_person"]),
        },
        "fill_decades": result["fill_decades"],
        "conflict_decades": result["conflict_decades"],
        "conflicts": result["conflicts"],
        "ambiguous_sample": result["ambiguous"][:50],
        "ambiguous_count": len(result["ambiguous"]),
        "no_ship": result["no_ship"],
        "skipped_person": result["skipped_person"],
    }
    fills_doc = {
        "as_of": AS_OF,
        "note": (
            "chief_scientist values written into previously empty cells from "
            "shipsdb.mdb ship_sched PI. tools/merge_unols_wayback.py --check "
            "treats these as allowed extras beside the UNOLS provenance file."
        ),
        "fills": applied,
    }
    return {"cruises_obj": cruises_obj, "review": review, "fills_doc": fills_doc, "applied": applied}


def write_outputs(result):
    FILLS_JSON.parent.mkdir(parents=True, exist_ok=True)
    CRUISES_JSON.write_text(dumps_json(result["cruises_obj"]) + "\n", encoding="utf-8")
    CRUISES_JS.write_text(cruises_js_text(result["cruises_obj"]), encoding="utf-8")
    REVIEW_JSON.write_text(json.dumps(result["review"], ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    FILLS_JSON.write_text(json.dumps(result["fills_doc"], ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def check() -> None:
    cruises_obj = load_json(CRUISES_JSON)
    vessels = load_json(VESSELS_JSON)
    ship_sched = load_gz_json("ship_sched.json")
    result = classify(cruises_obj, vessels, ship_sched)
    if result["fills"]:
        raise SystemExit(f"classify would still fill {len(result['fills'])} empty cells; apply is not done")
    stored = load_json(FILLS_JSON).get("fills") or []
    fi = {name: i for i, name in enumerate(cruises_obj["fields"])}
    chief_i = fi["chief_scientist"]
    for item in stored:
        vid, i = item["vessel_id"], item["row"]
        rows = cruises_obj["cruises"].get(vid) or []
        if i >= len(rows) or rows[i][chief_i] != item["chief_scientist"]:
            raise SystemExit(f"pi_fills.json {vid} row {i} does not match cruises.json")
        if not item["chief_scientist"]:
            raise SystemExit("pi_fills.json has a blank chief_scientist")
    if "PI names come from the legacy researchvessels.org database" not in (cruises_obj.get("source") or ""):
        raise SystemExit("cruises.json source note does not credit legacy PI names")
    if "remain omitted" in (cruises_obj.get("source") or ""):
        raise SystemExit("cruises.json source note still says PI names remain omitted")
    if "found; Remaining" in (cruises_obj.get("source") or ""):
        raise SystemExit("cruises.json source note has a broken chief-scientist sentence")
    review = load_json(REVIEW_JSON)
    if review.get("counts", {}).get("filled") != len(stored):
        raise SystemExit("legacy_pi_review.json fill count does not match pi_fills.json")
    js = CRUISES_JS.read_text(encoding="utf-8")
    payload = js.split("window.RV_CRUISES=", 1)[1]
    if json.loads(payload[:-2].replace("<\\/", "</")) != cruises_obj:
        raise SystemExit("cruises.js does not match cruises.json")
    print("check ok")
    print(
        f"filled {len(stored)} empty chief_scientist cells; "
        f"conflicts {review['counts']['conflicts']}; "
        f"ambiguous {review['counts']['ambiguous']}"
    )


def self_test() -> int:
    fails = []

    def ok(name, cond):
        if not cond:
            fails.append(name)

    ok("key punctuation", pi_key("Rudnick, D") == pi_key("Rudnick D"))
    ok("key etal", pi_key("Toole J, Etal") == pi_key("TOOLE J"))
    ok("skip tbd", not is_person(pi_key("TBD")))
    ok("keep name", is_person(pi_key("Lonsdale, P")))
    ok("amp sanitize", pi_text("Holt, Scott&amp;Joan") == "Holt, Scott and Joan")
    ok("no overwrite helper", apply_fills(
        {"fields": ["chief_scientist"], "cruises": {"MV-X": [["Keep"]]}},
        [{"vessel_id": "MV-X", "row": 0, "chief_scientist": "New"}],
    ) == [])
    filled = apply_fills(
        {"fields": ["chief_scientist"], "cruises": {"MV-X": [[None]]}},
        [{"vessel_id": "MV-X", "row": 0, "chief_scientist": "New"}],
    )
    ok("fill empty", filled == [{"vessel_id": "MV-X", "row": 0, "chief_scientist": "New"}])
    note = source_note(
        "Chief scientist names are filled for 1991-2007 only where a high-confidence "
        "UNOLS archive match was found; other PI names remain omitted. R2R credit."
    )
    ok("source swap", "PI names come from the legacy researchvessels.org database" in note
       and "remain omitted" not in note and "found; Remaining" not in note)
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("ok punctuation variants are one PI")
    print("ok TBD is not a person")
    print("ok empty cells fill and filled cells stay")
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Fill empty chief_scientist from ship_sched PI")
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
    review = result["review"]["counts"]
    print(
        "filled {filled}, conflicts {conflicts}, ambiguous {ambiguous}, "
        "empty_no_pi {empty_no_pi}".format(**review)
    )
    print("fill decades", result["review"]["fill_decades"])
    if args.dry_run:
        return 0
    write_outputs(result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
