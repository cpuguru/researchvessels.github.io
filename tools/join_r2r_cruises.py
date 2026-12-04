#!/usr/bin/env python3
"""Link imported R2R cruises onto existing data/cruises.json rows.

Reads the stage 1 files in data/r2r/cruises/ (one catalog MV id per file)
and data/cruises.json. A legacy row gets an R2R cruise id and the public
R2R cruise page only when that ship is one of those stage 1 matches and
exactly one R2R cruise fits the row:

  * the legacy text contains that cruise id as a whole token and the
    date ranges overlap, or
  * the date ranges overlap and each side has only that one partner.

A shared arrival/departure day between two longer cruises is a turnaround,
not an overlap. One legacy row that meets two R2R cruises, or one R2R
cruise that meets two legacy rows, is written to
data/review/r2r_cruise_join.json and is not linked. Cruise id text that
does not overlap the dated cruise is listed there too. No new cruise rows
are added. The seven unmatched ships from stage 1 have no cruise file, so
they stay unmatched. Names are not a match key.

Stdlib only. From the repo root:

  python3 tools/join_r2r_cruises.py
  python3 tools/join_r2r_cruises.py --check
  python3 tools/join_r2r_cruises.py --self-test

Does not edit data/r2r/cruises/, data/review/r2r_cruise_unmatched.json,
or data/review/id_crosswalk_conflicts.json.
"""

from __future__ import annotations

import argparse
import json
import re
from collections import defaultdict
from datetime import date
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
CRUISES_JSON = ROOT / "data" / "cruises.json"
CRUISES_JS = ROOT / "data" / "cruises.js"
INDEX_JSON = ROOT / "data" / "r2r" / "cruises" / "index.json"
UNMATCHED_JSON = ROOT / "data" / "review" / "r2r_cruise_unmatched.json"
REVIEW_JSON = ROOT / "data" / "review" / "r2r_cruise_join.json"

JS_HEADER = (
    "/* Generated from data/cruises.json so pages work when opened from disk (file://). */\n"
)
BASE_FIELDS = [
    "start",
    "end",
    "from",
    "to",
    "area",
    "detail",
    "discipline",
    "agency",
    "project",
    "chief_scientist",
]
EXTRA_FIELDS = ["r2r_id", "r2r_url"]
CRUISE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9-]{0,40}$")
PAGE = "https://www.rvdata.us/search/cruise/"
ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")
CREDIT = (
    "R2R cruise ids and cruise page links were added only where one existing "
    "legacy cruise matched one Rolling Deck to Repository (R2R) cruise for the "
    "same ship, by cruise id or by overlapping dates. R2R (rvdata.us) is the "
    "source of those cruise ids and links. Ambiguous overlaps were left "
    "unlinked. No new cruise rows were added."
)
SOURCE_NOTE = (
    "Rolling Deck to Repository (R2R), rvdata.us. "
    "Compilation CC BY 4.0, Doug White / researchvessels.org."
)


def parse_date(value):
    if not isinstance(value, str) or not ISO.fullmatch(value):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def cruise_page(cruise_id: str) -> str:
    return PAGE + quote(cruise_id, safe="")


def contains_id(text: str, cruise_id: str) -> bool:
    return re.search(
        r"(?<![A-Za-z0-9-])" + re.escape(cruise_id) + r"(?![A-Za-z0-9-])",
        text,
    ) is not None


def overlap_kind(a0, a1, b0, b1) -> str:
    """Return overlap, turnaround, or none.

    Ranges are closed. Two cruises that only share the day one ends and
    the other begins are a port turnaround when both last more than one day.
    A one-day cruise that falls on that day still overlaps.
    """
    if a0 is None or a1 is None or b0 is None or b1 is None:
        return "none"
    if a1 < a0 or b1 < b0:
        return "none"
    if not (a0 <= b1 and b0 <= a1):
        return "none"
    days = (min(a1, b1) - max(a0, b0)).days + 1
    if days == 1 and a0 != a1 and b0 != b1 and (a1 == b0 or b1 == a0):
        return "turnaround"
    return "overlap"


def row_text(row: list) -> str:
    return " ".join("" if cell is None else str(cell) for cell in row)


def decide(rows: list, cruises: list) -> dict:
    """Match one ship's legacy rows to that ship's R2R cruises.

    `rows` are the 10 legacy cells. `cruises` are dicts with id, dep, arr.
    Nothing is linked when more than one partner fits.
    """
    legs = []
    for index, row in enumerate(rows):
        legs.append(
            {
                "index": index,
                "start": parse_date(row[0]) if row else None,
                "end": parse_date(row[1]) if row and len(row) > 1 else None,
                "start_text": row[0] if row else None,
                "end_text": row[1] if row and len(row) > 1 else None,
                "text": row_text(row),
            }
        )
    r2r = []
    for index, cruise in enumerate(cruises):
        r2r.append(
            {
                "index": index,
                "id": cruise.get("id"),
                "dep": parse_date(cruise.get("dep")),
                "arr": parse_date(cruise.get("arr")),
                "dep_text": cruise.get("dep"),
                "arr_text": cruise.get("arr"),
            }
        )

    real_leg = defaultdict(set)
    real_r2 = defaultdict(set)
    turn_leg = defaultdict(set)
    turn_r2 = defaultdict(set)
    for cruise in r2r:
        if not isinstance(cruise["id"], str) or not CRUISE_ID.fullmatch(cruise["id"]):
            continue
        for leg in legs:
            kind = overlap_kind(leg["start"], leg["end"], cruise["dep"], cruise["arr"])
            if kind == "overlap":
                real_leg[leg["index"]].add(cruise["index"])
                real_r2[cruise["index"]].add(leg["index"])
            elif kind == "turnaround":
                turn_leg[leg["index"]].add(cruise["index"])
                turn_r2[cruise["index"]].add(leg["index"])

    text_rows = defaultdict(list)
    for cruise in r2r:
        if not isinstance(cruise["id"], str) or not CRUISE_ID.fullmatch(cruise["id"]):
            continue
        for leg in legs:
            if contains_id(leg["text"], cruise["id"]):
                text_rows[cruise["index"]].append(leg["index"])

    links = []
    linked_rows = set()
    linked_cruises = set()
    for cruise_index, partners in real_r2.items():
        if len(partners) != 1:
            continue
        row_index = next(iter(partners))
        if len(real_leg[row_index]) != 1:
            continue
        method = "dates"
        if text_rows.get(cruise_index) == [row_index]:
            method = "cruise_id"
        links.append(
            {
                "row": row_index,
                "r2r_index": cruise_index,
                "r2r_id": r2r[cruise_index]["id"],
                "method": method,
            }
        )
        linked_rows.add(row_index)
        linked_cruises.add(cruise_index)

    ambiguous_legacy = []
    seen_rows = set()
    for row_index, partners in sorted(real_leg.items()):
        if row_index in linked_rows or row_index in seen_rows:
            continue
        seen_rows.add(row_index)
        ids = [r2r[i]["id"] for i in sorted(partners)]
        if len(partners) > 1:
            reason = "more than one R2R cruise overlaps this legacy cruise"
        else:
            reason = "the only overlapping R2R cruise also overlaps other legacy cruises"
        leg = legs[row_index]
        ambiguous_legacy.append(
            {
                "row": row_index,
                "start": leg["start_text"],
                "end": leg["end_text"],
                "r2r_ids": ids,
                "reason": reason,
            }
        )

    ambiguous_r2r = []
    for cruise_index, partners in sorted(real_r2.items()):
        if cruise_index in linked_cruises or not partners:
            continue
        cruise = r2r[cruise_index]
        if len(partners) > 1:
            reason = "this R2R cruise overlaps more than one legacy cruise"
        else:
            reason = "this R2R cruise overlaps one legacy cruise that also overlaps other R2R cruises"
        ambiguous_r2r.append(
            {
                "r2r_id": cruise["id"],
                "dep": cruise["dep_text"],
                "arr": cruise["arr_text"],
                "rows": sorted(partners),
                "reason": reason,
            }
        )

    cruise_id_text = []
    for cruise_index, hits in sorted(text_rows.items()):
        linked = next((item for item in links if item["r2r_index"] == cruise_index), None)
        if linked and linked["method"] == "cruise_id":
            continue
        cruise = r2r[cruise_index]
        overlapping = sorted(real_r2.get(cruise_index, ()))
        if len(hits) > 1:
            reason = "this cruise id is in the text of more than one legacy cruise"
        elif hits and hits[0] in real_r2.get(cruise_index, ()):
            reason = "this cruise id is on a legacy cruise that also overlaps other R2R cruises"
        else:
            reason = "this cruise id is in the legacy text but the dates do not overlap"
        cruise_id_text.append(
            {
                "r2r_id": cruise["id"],
                "rows": hits,
                "overlapping_rows": overlapping,
                "reason": reason,
            }
        )

    endpoint_only = []
    for cruise_index, partners in sorted(turn_r2.items()):
        if len(partners) != 1 or real_r2.get(cruise_index):
            continue
        row_index = next(iter(partners))
        if len(turn_leg[row_index]) != 1 or real_leg.get(row_index):
            continue
        cruise = r2r[cruise_index]
        leg = legs[row_index]
        endpoint_only.append(
            {
                "row": row_index,
                "start": leg["start_text"],
                "end": leg["end_text"],
                "r2r_id": cruise["id"],
                "dep": cruise["dep_text"],
                "arr": cruise["arr_text"],
                "reason": "the cruises share only an arrival day and a departure day",
            }
        )

    return {
        "links": links,
        "ambiguous_legacy": ambiguous_legacy,
        "ambiguous_r2r": ambiguous_r2r,
        "cruise_id_text": cruise_id_text,
        "endpoint_only": endpoint_only,
        "cruises_with_overlap": len(real_r2),
    }


def dumps_json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def cruises_js_text(obj: dict) -> str:
    body = dumps_json(obj).replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    return JS_HEADER + "window.RV_CRUISES=" + body + ";\n"


def with_credit(source: str) -> str:
    text = source if isinstance(source, str) else ""
    if CREDIT in text:
        return text
    if text and not text.endswith(" "):
        text += " "
    return text + CREDIT


def base_cruises(obj: dict) -> dict:
    fields = obj.get("fields")
    if fields == BASE_FIELDS:
        width = len(BASE_FIELDS)
    elif fields == BASE_FIELDS + EXTRA_FIELDS:
        width = len(BASE_FIELDS)
    else:
        raise SystemExit("cruises.json fields are not the legacy list plus optional R2R columns")
    cruises = obj.get("cruises")
    if not isinstance(cruises, dict):
        raise SystemExit("cruises.json cruises is not an object")
    out = {}
    for vid, rows in cruises.items():
        if not isinstance(rows, list):
            raise SystemExit(f"{vid} cruises are not a list")
        copied = []
        for index, row in enumerate(rows):
            if not isinstance(row, list) or len(row) < width:
                raise SystemExit(f"{vid} row {index} does not match the field list")
            copied.append(list(row[:width]))
        out[vid] = copied
    return out


def load_r2r() -> dict:
    index = json.loads(INDEX_JSON.read_text(encoding="utf-8"))
    vessels = index.get("vessels")
    if not isinstance(vessels, dict):
        raise SystemExit("R2R cruise index has no vessels object")
    loaded = {}
    for vid, meta in vessels.items():
        if not isinstance(meta, dict) or not isinstance(meta.get("file"), str):
            raise SystemExit(f"{vid} has no cruise file name")
        path = ROOT / "data" / "r2r" / "cruises" / meta["file"]
        doc = json.loads(path.read_text(encoding="utf-8"))
        columns = doc.get("columns")
        if not isinstance(columns, list) or "id" not in columns or "dep" not in columns or "arr" not in columns:
            raise SystemExit(f"{vid} cruise file is missing id, dep, or arr")
        if doc.get("id") != vid:
            raise SystemExit(f"{path.name} id is {doc.get('id')}")
        i_id, i_dep, i_arr = columns.index("id"), columns.index("dep"), columns.index("arr")
        i_url = columns.index("source_url") if "source_url" in columns else None
        cruises = []
        for row in doc.get("cruises") or []:
            cruises.append(
                {
                    "id": row[i_id],
                    "dep": row[i_dep],
                    "arr": row[i_arr],
                    "source_url": row[i_url] if i_url is not None else None,
                }
            )
        loaded[vid] = {"r2r_id": meta.get("r2r_id"), "cruises": cruises}
    return {"vessels": loaded, "as_of": index.get("as_of")}


def kept_unmatched() -> list:
    if not UNMATCHED_JSON.is_file():
        return []
    doc = json.loads(UNMATCHED_JSON.read_text(encoding="utf-8"))
    kept = []
    for item in doc.get("unmatched") or []:
        kept.append(
            {
                "r2r_id": item.get("r2r_id"),
                "vessel_ids": item.get("vessel_ids") or [],
                "reason": "stage 1 left this ship unmatched, so its cruises were not imported and are not linked here",
            }
        )
    return kept


def join(cruises_obj: dict, r2r: dict) -> dict:
    """Return a new cruises object, a review document, and counts.

    `cruises_obj` is not modified.
    """
    base = base_cruises(cruises_obj)
    before_rows = sum(len(rows) for rows in base.values())
    before_ships = len(base)
    linked_rows = {vid: {} for vid in base}
    ambiguous_legacy = []
    ambiguous_r2r = []
    cruise_id_text = []
    endpoint_only = []
    url_problems = []
    by_method = {"cruise_id": 0, "dates": 0}
    by_exact = {"exact": 0, "overlap": 0}
    r2r_on_legacy_ships = 0
    no_candidate = 0
    no_legacy = []

    for vid, pack in r2r["vessels"].items():
        rows = base.get(vid)
        cruises = pack["cruises"]
        if rows is None:
            no_legacy.append(
                {
                    "vessel_id": vid,
                    "r2r_id": pack["r2r_id"],
                    "cruises": len(cruises),
                    "reason": "this ship has an R2R cruise file and no legacy cruises, so nothing was added",
                }
            )
            continue
        r2r_on_legacy_ships += len(cruises)
        result = decide(rows, cruises)
        accepted = {}
        for link in result["links"]:
            cruise = cruises[link["r2r_index"]]
            page = cruise_page(link["r2r_id"])
            if cruise.get("source_url") != page:
                url_problems.append(
                    {
                        "vessel_id": vid,
                        "row": link["row"],
                        "r2r_id": link["r2r_id"],
                        "source_url": cruise.get("source_url"),
                        "reason": "the stored cruise page is not the public R2R cruise URL, so the row was not linked",
                    }
                )
                continue
            accepted[link["row"]] = (link["r2r_id"], page, link["method"])
            by_method[link["method"]] += 1
            row = rows[link["row"]]
            same = row[0] == cruise.get("dep") and row[1] == cruise.get("arr")
            by_exact["exact" if same else "overlap"] += 1
        linked_rows[vid] = accepted
        for item in result["ambiguous_legacy"]:
            ambiguous_legacy.append({"vessel_id": vid, "r2r_vessel": pack["r2r_id"], **item})
        for item in result["ambiguous_r2r"]:
            ambiguous_r2r.append({"vessel_id": vid, "r2r_vessel": pack["r2r_id"], **item})
        for item in result["cruise_id_text"]:
            cruise_id_text.append({"vessel_id": vid, "r2r_vessel": pack["r2r_id"], **item})
        for item in result["endpoint_only"]:
            endpoint_only.append({"vessel_id": vid, "r2r_vessel": pack["r2r_id"], **item})
        no_candidate += len(cruises) - result["cruises_with_overlap"]

    cruises_out = {}
    for vid, rows in base.items():
        accepted = linked_rows.get(vid) or {}
        built = []
        for index, row in enumerate(rows):
            extra = accepted.get(index)
            if extra:
                built.append(row + [extra[0], extra[1]])
            else:
                built.append(row + [None, None])
        cruises_out[vid] = built

    obj = dict(cruises_obj)
    obj["fields"] = BASE_FIELDS + EXTRA_FIELDS
    obj["source"] = with_credit(cruises_obj.get("source"))
    obj["cruises"] = cruises_out
    after_rows = sum(len(rows) for rows in cruises_out.values())
    if after_rows != before_rows or len(cruises_out) != before_ships:
        raise SystemExit("the join changed the cruise row count or the ship count")

    linked = by_method["cruise_id"] + by_method["dates"]
    review = {
        "as_of": r2r.get("as_of"),
        "script": "tools/join_r2r_cruises.py",
        "source": SOURCE_NOTE,
        "note": (
            "Join of data/r2r/cruises/ onto existing data/cruises.json rows. "
            "A row is linked only when the stage 1 ship has exactly one R2R "
            "cruise whose dates overlap that row, and that cruise overlaps "
            "exactly one legacy row. A cruise id in the legacy text links "
            "the same pair when the dates also overlap. Everything else in "
            "this file was not linked. No cruise rows were added. The stage 1 "
            "unmatched ships stay unmatched."
        ),
        "counts": {
            "stage1_ships": len(r2r["vessels"]),
            "ships_with_legacy_cruises": sum(1 for vid in r2r["vessels"] if vid in base),
            "ships_without_legacy_cruises": len(no_legacy),
            "r2r_cruises_on_ships_with_legacy": r2r_on_legacy_ships,
            "linked": linked,
            "linked_by_cruise_id": by_method["cruise_id"],
            "linked_by_dates": by_method["dates"],
            "linked_exact_dates": by_exact["exact"],
            "linked_partial_overlap": by_exact["overlap"],
            "existing_entries_linked": linked,
            "new_entries": 0,
            "legacy_rows": before_rows,
            "legacy_ships": before_ships,
            "ambiguous_legacy_rows": len(ambiguous_legacy),
            "ambiguous_r2r_cruises": len(ambiguous_r2r),
            "cruise_id_text_not_linked": len(cruise_id_text),
            "endpoint_only": len(endpoint_only),
            "url_problems": len(url_problems),
            "r2r_cruises_with_no_candidate": no_candidate,
            "kept_unmatched_ships": len(kept_unmatched()),
        },
        "ships_without_legacy_cruises": no_legacy,
        "kept_unmatched": kept_unmatched(),
        "ambiguous_legacy": ambiguous_legacy,
        "ambiguous_r2r": ambiguous_r2r,
        "cruise_id_text": cruise_id_text,
        "endpoint_only": endpoint_only,
        "url_problems": url_problems,
    }
    return {"cruises_obj": obj, "review": review}


def stored_links(obj: dict) -> dict:
    fields = obj.get("fields")
    if fields != BASE_FIELDS + EXTRA_FIELDS:
        raise SystemExit("cruises.json is missing r2r_id and r2r_url")
    i_id = fields.index("r2r_id")
    i_url = fields.index("r2r_url")
    found = {}
    for vid, rows in obj["cruises"].items():
        for index, row in enumerate(rows):
            rid, url = row[i_id], row[i_url]
            if rid is None and url is None:
                continue
            found.setdefault(vid, {})[index] = (rid, url)
    return found


def expected_links(result: dict) -> dict:
    fields = result["cruises_obj"]["fields"]
    i_id = fields.index("r2r_id")
    i_url = fields.index("r2r_url")
    found = {}
    for vid, rows in result["cruises_obj"]["cruises"].items():
        for index, row in enumerate(rows):
            if row[i_id] is not None:
                found.setdefault(vid, {})[index] = (row[i_id], row[i_url])
    return found


def write_outputs(result: dict) -> None:
    obj = result["cruises_obj"]
    CRUISES_JSON.write_text(dumps_json(obj) + "\n", encoding="utf-8")
    CRUISES_JS.write_text(cruises_js_text(obj), encoding="utf-8")
    REVIEW_JSON.write_text(json.dumps(result["review"], ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def print_counts(review: dict) -> None:
    counts = review["counts"]
    print(
        "linked {linked} existing entries, new entries {new_entries}, "
        "by cruise id {linked_by_cruise_id}, by dates {linked_by_dates} "
        "(exact {linked_exact_dates}, overlap {linked_partial_overlap})".format(**counts)
    )
    print(
        "ambiguous legacy rows {ambiguous_legacy_rows}, "
        "ambiguous R2R cruises {ambiguous_r2r_cruises}, "
        "cruise id text not linked {cruise_id_text_not_linked}, "
        "endpoint only {endpoint_only}, "
        "no candidate {r2r_cruises_with_no_candidate}, "
        "kept unmatched ships {kept_unmatched_ships}".format(**counts)
    )


def check() -> None:
    cruises_obj = json.loads(CRUISES_JSON.read_text(encoding="utf-8"))
    result = join(cruises_obj, load_r2r())
    if stored_links(cruises_obj) != expected_links(result):
        raise SystemExit("cruises.json R2R links do not match a fresh join")
    if cruises_obj.get("source") != result["cruises_obj"]["source"]:
        raise SystemExit("cruises.json source note does not credit R2R")
    if cruises_obj.get("fields") != BASE_FIELDS + EXTRA_FIELDS:
        raise SystemExit("cruises.json fields changed")
    review = json.loads(REVIEW_JSON.read_text(encoding="utf-8"))
    if review.get("counts") != result["review"]["counts"]:
        raise SystemExit("r2r_cruise_join.json counts do not match a fresh join")
    print("check ok")
    print_counts(result["review"])


def self_test() -> None:
    def cruise(cid, dep, arr):
        return {"id": cid, "dep": dep, "arr": arr}

    def legacy(start, end, detail=""):
        return [start, end, None, None, None, detail, None, None, None, None]

    exact = decide(
        [legacy("2010-01-01", "2010-01-10")],
        [cruise("AT10-01", "2010-01-01", "2010-01-10")],
    )
    assert len(exact["links"]) == 1 and exact["links"][0]["method"] == "dates"
    assert exact["links"][0]["r2r_id"] == "AT10-01"
    assert not exact["ambiguous_legacy"] and not exact["ambiguous_r2r"]
    print("ok unique dates link one cruise")

    two = decide(
        [legacy("2010-01-01", "2010-01-20")],
        [cruise("AT10-01", "2010-01-01", "2010-01-10"), cruise("AT10-02", "2010-01-11", "2010-01-20")],
    )
    assert two["links"] == []
    assert len(two["ambiguous_legacy"]) == 1 and two["ambiguous_legacy"][0]["r2r_ids"] == ["AT10-01", "AT10-02"]
    assert sorted(item["r2r_id"] for item in two["ambiguous_r2r"]) == ["AT10-01", "AT10-02"]
    print("ok two overlapping cruises are ambiguous")

    shared = decide(
        [legacy("2010-01-01", "2010-01-10"), legacy("2010-01-05", "2010-01-12")],
        [cruise("AT10-01", "2010-01-01", "2010-01-12")],
    )
    assert shared["links"] == []
    assert len(shared["ambiguous_r2r"]) == 1 and shared["ambiguous_r2r"][0]["rows"] == [0, 1]
    assert len(shared["ambiguous_legacy"]) == 2
    print("ok one cruise overlapping two rows is ambiguous")

    turn = decide(
        [legacy("2010-01-01", "2010-01-10")],
        [cruise("AT10-02", "2010-01-10", "2010-01-20")],
    )
    assert turn["links"] == [] and turn["ambiguous_legacy"] == []
    assert len(turn["endpoint_only"]) == 1 and turn["endpoint_only"][0]["r2r_id"] == "AT10-02"
    print("ok a shared arrival and departure day is not a cruise")

    one_day = decide(
        [legacy("2010-01-10", "2010-01-10")],
        [cruise("AT10-02", "2010-01-10", "2010-01-20")],
    )
    assert len(one_day["links"]) == 1 and one_day["endpoint_only"] == []
    print("ok a one day cruise on that day still links")

    named = decide(
        [legacy("2010-01-01", "2010-01-10", "AT10-01 science")],
        [cruise("AT10-01", "2010-01-01", "2010-01-10")],
    )
    assert len(named["links"]) == 1 and named["links"][0]["method"] == "cruise_id"
    assert named["cruise_id_text"] == []
    print("ok cruise id plus overlap links by cruise id")

    named_apart = decide(
        [legacy("2011-06-01", "2011-06-10", "see HLY0803")],
        [cruise("HLY0803", "2008-06-01", "2008-06-10"), cruise("HLY1101", "2011-06-01", "2011-06-10")],
    )
    assert len(named_apart["links"]) == 1 and named_apart["links"][0]["r2r_id"] == "HLY1101"
    assert named_apart["links"][0]["method"] == "dates"
    assert any(item["r2r_id"] == "HLY0803" for item in named_apart["cruise_id_text"])
    print("ok cruise id without overlap is not linked")

    noisy = decide(
        [
            legacy("2010-01-01", "2010-01-10", "AT10-01"),
            legacy("2012-01-01", "2012-01-05", "note AT10-01"),
        ],
        [cruise("AT10-01", "2010-01-01", "2010-01-10")],
    )
    assert len(noisy["links"]) == 1 and noisy["links"][0]["method"] == "dates"
    assert noisy["links"][0]["row"] == 0
    assert any(item["r2r_id"] == "AT10-01" and item["rows"] == [0, 1] for item in noisy["cruise_id_text"])
    print("ok cruise id text on two rows does not break a unique date link")

    shorter = decide(
        [legacy("2010-01-01", "2010-01-10", "AT21")],
        [cruise("AT21-04", "2010-01-01", "2010-01-10")],
    )
    assert len(shorter["links"]) == 1 and shorter["links"][0]["method"] == "dates"
    assert shorter["cruise_id_text"] == []
    print("ok a shorter id does not match inside a longer id")

    name_only = decide(
        [legacy("2010-01-01", "2010-01-10", "Atlantis")],
        [cruise("AT99", "2014-05-01", "2014-05-09")],
    )
    assert name_only["links"] == [] and name_only["ambiguous_legacy"] == []
    print("ok name equality without dates does not link")

    untouched = decide(
        [legacy("1991-01-07", "1991-02-04")],
        [],
    )
    assert untouched["links"] == []
    print("ok a ship with no imported cruises is left unchanged")

    print("self-test ok")
    print("SELF-TEST OK")


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Link R2R cruise ids onto existing cruises.json rows")
    parser.add_argument("--check", action="store_true", help="compare cruises.json with a fresh join and do not write")
    parser.add_argument("--self-test", action="store_true", help="run fixture checks and do not write")
    args = parser.parse_args(argv)
    if args.self_test:
        self_test()
        return
    cruises_obj = json.loads(CRUISES_JSON.read_text(encoding="utf-8"))
    result = join(cruises_obj, load_r2r())
    if args.check:
        check()
        return
    write_outputs(result)
    print_counts(result["review"])


if __name__ == "__main__":
    main()
