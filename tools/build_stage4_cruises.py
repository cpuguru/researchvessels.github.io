#!/usr/bin/env python3
"""Build the stage 4 time series and CARINA cruise overlay.

Links approved Bermuda, Line P, HOT, CARINA, and grouped CARINA rows.
Unknown dates stay unknown. Reversed CCHDO intervals stay reversed.
Holdouts marked none stay unlinked. Madornina stays unlinked. First
Arni Fridriksson grouped rows stay on the existing GLODAP overlay.

    python3 tools/build_stage4_cruises.py
    python3 tools/build_stage4_cruises.py --self-test
    python3 tools/build_stage4_cruises.py --check

Standard library only.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "sources" / "stage4"
SNAP_PATH = SRC / "cchdo_snapshot.json"
HIGH_PATH = SRC / "bermuda_high_links.csv"
HOLD_PATH = SRC / "bermuda_holdouts.csv"
GROUP_PATH = SRC / "job2_grouped.csv"
OUT_JSON = ROOT / "data" / "stage4" / "cruises.json"
OUT_JS = ROOT / "data" / "stage4" / "cruises.js"
VESSELS_PATH = ROOT / "data" / "vessels.json"
GLODAP_PATH = ROOT / "data" / "glodap_carina" / "cruises.json"

SCHEMA = "rv-stage4-cruises/1"
SNAP_SCHEMA = "rv-stage4-cchdo-snapshot/1"
JS_HEADER = (
    "/* Generated from data/stage4/cruises.json by tools/build_stage4_cruises.py. "
    "Do not edit. Stage 4 time series and CARINA cruise rows for ship pages. */\n"
)
DASHES = ("\u2013", "\u2014")
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_ ./:-]{0,80}$")
VID_RE = re.compile(r"^MV-\d{4}$")
DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
CONFIDENCE = frozenset({"high", "probable"})
CARINA_URL = "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/CARINA/Carina_table.html"
CCHDO_PREFIX = "https://cchdo.ucsd.edu/cruise/"

LINEP = {
    "18VC": "MV-1587",
    "18QA": "MV-1588",
    "18SC": "MV-1589",
}
CARINA_LINKS = {
    "90AV20041104": {
        "id": "MV-0028",
        "confidence": "high",
        "note": "CCHDO ship label A. VAVILOV matches Akademik Sergey Vavilov MV-0028. A 1957 history is not transferred to this hull.",
    },
    "33LKETAMBOT2_1": {
        "id": "MV-0285",
        "confidence": "high",
        "note": "Linked by voyage name to Edwin Link MV-0285. The later Seward Johnson II is MV-0961.",
    },
    "74AB19900525": {"id": "MV-0729", "confidence": "high", "note": "Charles Darwin is the same hull as Ocean Researcher MV-0729 before the 2006 sale."},
    "74AB19910614": {"id": "MV-0729", "confidence": "high", "note": "Charles Darwin is the same hull as Ocean Researcher MV-0729 before the 2006 sale."},
    "74AB19910712": {"id": "MV-0729", "confidence": "high", "note": "Charles Darwin is the same hull as Ocean Researcher MV-0729 before the 2006 sale."},
    "74AB20020301": {"id": "MV-0729", "confidence": "high", "note": "Charles Darwin is the same hull as Ocean Researcher MV-0729 before the 2006 sale."},
    "74AB20050501": {"id": "MV-0729", "confidence": "high", "note": "Charles Darwin is the same hull as Ocean Researcher MV-0729 before the 2006 sale."},
    "74AB58_1": {"id": "MV-0729", "confidence": "high", "note": "Charles Darwin is the same hull as Ocean Researcher MV-0729 before the 2006 sale."},
    "35LU19890509": {
        "id": "MV-1569",
        "confidence": "high",
        "note": "Linked to Le Noroit MV-1569. The 35LU prefix normally means Le Suroit. Why this cruise used 35LU is unknown. 35LU is not a general alias of Le Noroit.",
    },
}
NONE_HOLDOUTS = (
    "BIOS19891019",
    "BIOS19930304",
    "BIOS20050205",
    "BIOS20060404",
    "BIOS20081214",
)
REVERSE_NOTE = "CCHDO dates are kept as published, including the reversed interval {start} to {end}."
VANCOUVER_NOTE = (
    "CCHDO expocode prefix 18VC is kept. C17 lists 18VV for this hull and deprecated 18VC for multiple hulls. "
    "The code conflict is recorded, not resolved."
)
HOT_NOTE = (
    "CCHDO ship label KA'IMIKAI-O-KANALOA does not match this cruise. "
    "UH HOT-289 documents, R2R KM1702, ICES 33KB, and MV-0524 identify Kilo Moana."
)
AE_NOTE = "CCHDO lists alias AE1118. BCO-DMO and R2R identify this cruise as Atlantic Explorer AE1118."
WEATHERBIRD_NOTE = (
    "Weatherbird I is linked to MV-1132. The first BBSR Weatherbird identification of that record is probable."
)


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump_json(doc: dict) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def js_text(doc: dict) -> str:
    return JS_HEADER + "window.RV_STAGE4_CRUISES=" + json.dumps(
        doc, ensure_ascii=False, separators=(",", ":")
    ) + ";\n"


def dash_free(text: str, where: str) -> None:
    for ch in DASHES:
        if ch in text:
            raise SystemExit("refusing to write a dash character in " + where)


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def program_label(programs, groups) -> str:
    names = []
    for item in list(programs or []) + list(groups or []):
        text = str(item).strip()
        if text and text not in names and text not in {"Repeat", "Timeseries", "WOCE"}:
            names.append(text)
    if "Hydrostation S" in names or "BATS" in names:
        keep = [name for name in names if name in {"Hydrostation S", "BATS"} or name.startswith("Trophic BATS")]
        return ", ".join(keep) if keep else ", ".join(names)
    if "Line P" in names or "Line-P" in names or "Station P" in names or "Station-P" in names:
        keep = [name for name in names if name in {"Line P", "Line-P", "Station P", "Station-P"}]
        return ", ".join(keep) if keep else "Line P"
    if "HOT" in names:
        return "HOT"
    if "CARINA" in names:
        return "CARINA"
    return ", ".join(names) if names else "unknown"


def reverse_note(start, end) -> str | None:
    if start and end and str(end) < str(start):
        return REVERSE_NOTE.format(start=start, end=end)
    return None


def join_notes(*parts) -> str | None:
    notes = [str(part).strip() for part in parts if part and str(part).strip()]
    return " ".join(notes) if notes else None


def parse_group_dates(text: str):
    raw = str(text or "").strip()
    if DAY_RE.fullmatch(raw):
        return raw, raw
    if " to " in raw:
        start, end = raw.split(" to ", 1)
        if DAY_RE.fullmatch(start) and DAY_RE.fullmatch(end):
            return start, end
    return None, None


def allowed_url(url: str) -> bool:
    if url == CARINA_URL:
        return True
    if url.startswith(CCHDO_PREFIX) and ID_RE.match(url[len(CCHDO_PREFIX) :] or ""):
        return True
    if url.startswith("https://cchdo.ucsd.edu/data/"):
        return True
    return False


def add_row(buckets, vid, row) -> None:
    bucket = buckets.setdefault(vid, {"display_ship_names": [], "cruises": []})
    name = str(row.get("display_ship_name") or "")
    if name and name not in bucket["display_ship_names"]:
        bucket["display_ship_names"].append(name)
    bucket["cruises"].append(row)


def build_doc() -> dict:
    snap = load_json(SNAP_PATH)
    if snap.get("schema") != SNAP_SCHEMA:
        raise SystemExit("snapshot schema mismatch")
    vessels = {row["id"]: row for row in load_json(VESSELS_PATH)}
    if vessels.get("MV-0101", {}).get("built") != "2003":
        raise SystemExit("MV-0101 build year changed")
    for vid in ("MV-1587", "MV-1588", "MV-1589", "MV-1132", "MV-0524", "MV-1569", "MV-1586"):
        if vid not in vessels:
            raise SystemExit(vid + " is missing")
    by_expo = {row["expocode"]: row for row in snap.get("cruises") or []}
    buckets = {}
    unlinked = []
    high_n = probable_n = 0

    def link(cruise_id, vid, confidence, program, start, end, ship, url, note, aliases=None):
        nonlocal high_n, probable_n
        if vid not in vessels:
            raise SystemExit("unknown vessel " + vid)
        if confidence not in CONFIDENCE:
            raise SystemExit("bad confidence for " + cruise_id)
        if not ID_RE.match(cruise_id):
            raise SystemExit("bad cruise id " + cruise_id)
        if not allowed_url(url):
            raise SystemExit("bad cruise url for " + cruise_id)
        if start is not None and not DAY_RE.match(str(start)):
            raise SystemExit("bad start for " + cruise_id)
        if end is not None and not DAY_RE.match(str(end)):
            raise SystemExit("bad end for " + cruise_id)
        add_row(buckets, vid, {
            "cruise_id": cruise_id,
            "start": start,
            "end": end,
            "program": program,
            "display_ship_name": ship,
            "url": url,
            "confidence": confidence,
            "match_note": note,
            "aliases": aliases or [],
            "vessel_id": vid,
        })
        if confidence == "high":
            high_n += 1
        else:
            probable_n += 1

    high_rows = read_csv(HIGH_PATH)
    if len(high_rows) != 632:
        raise SystemExit("bermuda high list is not 632 rows")
    for raw in high_rows:
        exp = raw["expocode"]
        vid = raw["rv_org_id"]
        if vid not in vessels:
            raise SystemExit("bermuda high id missing: " + vid)
        meta = by_expo.get(exp)
        if not meta:
            raise SystemExit("CCHDO snapshot missing " + exp)
        if meta.get("start") != raw["start"] or meta.get("end") != raw["end"]:
            raise SystemExit("bermuda high dates differ from CCHDO for " + exp)
        note = reverse_note(meta.get("start"), meta.get("end"))
        if vid == "MV-1132":
            note = join_notes(note, WEATHERBIRD_NOTE)
        if exp == "33H420110722":
            note = join_notes(note, AE_NOTE)
        link(
            exp, vid, "high", raw["program(s)"], meta.get("start"), meta.get("end"),
            raw["ship_name"], meta["url"], note, meta.get("aliases") or [],
        )

    hold_rows = read_csv(HOLD_PATH)
    hold_high = hold_prob = hold_none = 0
    for raw in hold_rows:
        exp = raw["expocode"]
        conf = raw["new_confidence"]
        meta = by_expo.get(exp)
        if not meta:
            raise SystemExit("CCHDO snapshot missing " + exp)
        if conf == "none":
            hold_none += 1
            if exp not in NONE_HOLDOUTS:
                raise SystemExit("unexpected none holdout " + exp)
            unlinked.append({
                "cruise_id": exp,
                "display_ship_name": meta.get("ship"),
                "reason": "Holdout marked none. No single defensible ship.",
            })
            continue
        vid = raw["rv_org_id"]
        if vid not in vessels:
            raise SystemExit("bermuda holdout id missing: " + vid)
        if conf == "high":
            hold_high += 1
        elif conf == "probable":
            hold_prob += 1
        else:
            raise SystemExit("bad holdout confidence " + exp)
        note = reverse_note(meta.get("start"), meta.get("end"))
        if conf == "probable":
            note = join_notes(note, "Probable ship match.")
        link(
            exp, vid, conf, program_label(meta.get("programs"), meta.get("groups")),
            meta.get("start"), meta.get("end"), raw.get("new_ship") or meta.get("ship"),
            meta["url"], note, meta.get("aliases") or [],
        )
    if (hold_high, hold_prob, hold_none) != (26, 37, 5):
        raise SystemExit("bermuda holdout counts changed")

    linep_n = 0
    for exp, meta in by_expo.items():
        prefix = exp[:4]
        if prefix not in LINEP:
            continue
        vid = LINEP[prefix]
        note = reverse_note(meta.get("start"), meta.get("end"))
        if prefix == "18VC":
            note = join_notes(note, VANCOUVER_NOTE)
        link(
            exp, vid, "high", program_label(meta.get("programs"), meta.get("groups")),
            meta.get("start"), meta.get("end"), meta.get("ship"), meta["url"], note,
            meta.get("aliases") or [],
        )
        linep_n += 1
    if linep_n != 84:
        raise SystemExit("Line P new-ship cruise count is not 84")

    meta = by_expo["18EN19821124"]
    note = reverse_note(meta.get("start"), meta.get("end"))
    if not note:
        raise SystemExit("18EN19821124 reversed interval is missing")
    link(
        "18EN19821124", "MV-1571", "high", program_label(meta.get("programs"), meta.get("groups")),
        meta.get("start"), meta.get("end"), meta.get("ship"), meta["url"], note,
        meta.get("aliases") or [],
    )

    # Doug decided on 1 January 2027 that 18DD20020630 uses the Line P section dates.
    meta = by_expo["18DD20020630"]
    if meta.get("start") != "2002-06-30" or meta.get("end") != "2002-06-07":
        raise SystemExit("18DD20020630 CCHDO reversed interval changed")
    link(
        "18DD20020630", "MV-0476", "high", program_label(meta.get("programs"), meta.get("groups")),
        "2002-06-30", "2002-07-07", meta.get("ship"), meta["url"],
        "Line P section dates are 2002-06-30 to 2002-07-07. CCHDO lists the interval reversed, 2002-06-30 to 2002-06-07.",
        meta.get("aliases") or [],
    )

    hot = by_expo["33KB20170122"]
    if hot.get("ship") != "KA'IMIKAI-O-KANALOA":
        raise SystemExit("HOT ship label changed")
    link(
        "33KB20170122", "MV-0524", "high", "HOT", hot.get("start"), hot.get("end"),
        "Kilo Moana", hot["url"], HOT_NOTE, hot.get("aliases") or [],
    )

    for exp, spec in CARINA_LINKS.items():
        meta = by_expo[exp]
        link(
            exp, spec["id"], spec["confidence"], "CARINA",
            meta.get("start"), meta.get("end"), meta.get("ship"), meta["url"],
            spec["note"], meta.get("aliases") or [],
        )

    group_rows = read_csv(GROUP_PATH)
    grouped_high = grouped_prob = grouped_skip = 0
    unresolved = 0
    for raw in group_rows:
        mid = raw["MV id"]
        conf = raw["confidence"]
        ship = raw["ship"]
        cruise_id = raw["dataset"] + " " + raw["original cruise id"]
        if conf == "UNCONFIRMED" or ship == "UNCONFIRMED":
            unresolved += 1
            unlinked.append({
                "cruise_id": cruise_id,
                "display_ship_name": ship,
                "reason": "16 unresolved Irminger Sea stations stay unlinked.",
            })
            continue
        if ship == "Arni Fridriksson (1967)":
            grouped_skip += 1
            continue
        if ship == "Madornina" or not str(mid).startswith("MV-"):
            grouped_skip += 1
            unlinked.append({
                "cruise_id": cruise_id,
                "display_ship_name": ship,
                "reason": "Ship is not linked. Madornina stays held.",
            })
            continue
        if mid not in vessels:
            raise SystemExit("grouped MV id missing: " + mid)
        if mid == "MV-0155" and "Belgica" not in ship and ship != "Belgica":
            raise SystemExit("Belgica row is not MV-0155")
        if "JM8" in raw["original cruise id"] and conf != "probable":
            raise SystemExit("JM8 must stay probable")
        if conf not in CONFIDENCE:
            raise SystemExit("bad grouped confidence " + cruise_id)
        start, end = parse_group_dates(raw["dates"])
        source = (raw.get("sources") or "").split(" | ")[0].strip() or CARINA_URL
        if not allowed_url(source):
            source = CARINA_URL
        note = None
        if conf == "probable":
            note = "Probable ship match."
        if "JM8" in raw["original cruise id"]:
            note = join_notes(note, "JM8 station correspondence is UNCONFIRMED.")
        if mid == "MV-0101":
            note = join_notes(note, "MV-0101 applies only to 2002 and 2003 observations. The build year is unchanged.")
        link(
            cruise_id, mid, conf, "CARINA " + raw["dataset"], start, end, ship, source, note, [],
        )
        if conf == "high":
            grouped_high += 1
        else:
            grouped_prob += 1
    if grouped_high != 158 or grouped_prob != 42:
        raise SystemExit("grouped CARINA counts changed")
    if unresolved != 1:
        raise SystemExit("unresolved Irminger exception row missing")
    if grouped_skip != 34:
        raise SystemExit("grouped skip count is not 34")

    glodap = load_json(GLODAP_PATH)
    arni = ((glodap.get("vessels") or {}).get("MV-1586") or {}).get("cruises") or []
    if len(arni) != 27:
        raise SystemExit("first Arni Fridriksson GLODAP links were undone")

    for bucket in buckets.values():
        bucket["cruises"].sort(key=lambda row: (row.get("start") or "9999", row.get("cruise_id") or ""))
    doc = {
        "schema": SCHEMA,
        "license": "CC BY 4.0",
        "attribution": "Data compiled by Doug White / researchvessels.org",
        "source": "CCHDO cruise list, approved Bermuda and Line P link lists, and the grouped CARINA station crosswalk",
        "source_url": "https://cchdo.ucsd.edu/api/v1/cruise/all",
        "retrieved": snap.get("retrieved"),
        "note": "Stage 4 time series and CARINA cruises. Hydrostation S and BATS rows are labeled by program. Unknown dates stay unknown. Reversed CCHDO intervals stay reversed, except 18DD20020630, which uses the Line P section dates 2002-06-30 to 2002-07-07. Holdouts marked none, Madornina, and the 16 unresolved Irminger Sea stations stay unlinked. First Arni Fridriksson grouped rows stay on the GLODAP and CARINA overlay.",
        "counts": {
            "linked": high_n + probable_n,
            "high": high_n,
            "probable": probable_n,
            "unlinked": len(unlinked),
            "ships": len(buckets),
            "bermuda_high": 632 + 26,
            "bermuda_probable": 37,
            "bermuda_none": 5,
            "linep_new_ships": 84,
            "grouped_high": 158,
            "grouped_probable": 42,
        },
        "vessels": {vid: buckets[vid] for vid in sorted(buckets)},
        "unlinked": unlinked,
    }
    dash_free(json.dumps(doc, ensure_ascii=False), "stage 4 overlay")
    return doc


def self_test() -> int:
    doc = build_doc()
    fails = []

    def check(name, ok):
        if not ok:
            fails.append(name)

    vessels = doc["vessels"]
    check("vancouver 42", len(vessels["MV-1587"]["cruises"]) == 42)
    check("quadra 38", len(vessels["MV-1588"]["cruises"]) == 38)
    check("st catharines 4", len(vessels["MV-1589"]["cruises"]) == 4)
    check("weatherbird 21", len(vessels["MV-1132"]["cruises"]) == 21)
    check("hot kilo moana", any(c["cruise_id"] == "33KB20170122" and c["vessel_id"] == "MV-0524" and c["confidence"] == "high" for c in vessels["MV-0524"]["cruises"]))
    check("noroit", any(c["cruise_id"] == "35LU19890509" and "35LU" in str(c.get("match_note") or "") for c in vessels["MV-1569"]["cruises"]))
    check("no suroit alias", "MV-0562" not in vessels or all(c["cruise_id"] != "35LU19890509" for c in vessels.get("MV-0562", {}).get("cruises") or []))
    check("reversed bermuda", any(c["cruise_id"] == "BIOS20030122" and c["start"] == "2003-01-22" and c["end"] == "2003-01-04" for c in vessels["MV-1133"]["cruises"]))
    check("reversed vancouver", any(c["cruise_id"] == "18VC19730531" and c["end"] < c["start"] for c in vessels["MV-1587"]["cruises"]))
    check("tully line p dates", any(c["cruise_id"] == "18DD20020630" and c["start"] == "2002-06-30" and c["end"] == "2002-07-07" and "CCHDO lists the interval reversed" in str(c.get("match_note") or "") for c in vessels["MV-0476"]["cruises"]))
    check("none unlinked", all(any(row["cruise_id"] == exp for row in doc["unlinked"]) for exp in NONE_HOLDOUTS))
    check("madornina unlinked", all("Madornina" not in str(c.get("display_ship_name") or "") for bucket in vessels.values() for c in bucket["cruises"]))
    check("jm8 probable", any(c["cruise_id"] == "OMEX1NS JM8" and c["confidence"] == "probable" for c in vessels["MV-0460"]["cruises"]))
    check("belgica", all(c["vessel_id"] == "MV-0155" for c in vessels["MV-0155"]["cruises"]))
    check("arni 2000 only", all(str(c.get("start") or "") >= "2002" for c in vessels["MV-0101"]["cruises"]))
    check("no first arni here", "MV-1586" not in vessels)
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Build stage 4 cruise overlay")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    doc = build_doc()
    json_text = dump_json(doc)
    js = js_text(doc)
    if args.check:
        stale = []
        if not OUT_JSON.exists() or OUT_JSON.read_text(encoding="utf-8") != json_text:
            stale.append(str(OUT_JSON.relative_to(ROOT)))
        if not OUT_JS.exists() or OUT_JS.read_text(encoding="utf-8") != js:
            stale.append(str(OUT_JS.relative_to(ROOT)))
        if stale:
            print("CHECK FAILED: " + ", ".join(stale))
            return 1
        print("CHECK OK")
        return 0
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json_text, encoding="utf-8")
    OUT_JS.write_text(js, encoding="utf-8")
    print("wrote", doc["counts"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
