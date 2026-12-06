#!/usr/bin/env python3
"""Import R2R cruise records into the schedule staging files.

The bulk URL https://service.rvdata.us/api/cruise/ returns every cruise id and
name (~10,334 rows) and ignores filters. Those rows are not full records.
Full ports, dates, chief scientist, bbox, DOI, and vessel identifiers come
from https://service.rvdata.us/api/cruise/vessel/{shortname} plus
https://service.rvdata.us/api/vessel/. This importer does one bulk pull for
the id list and completeness, then one per-vessel pull for each catalog ship.

License note: "license not stated by R2R; source credited". Do not label this
ingest CC0.

    python3 tools/import_schedule_r2r.py
    python3 tools/import_schedule_r2r.py --check
    python3 tools/import_schedule_r2r.py --self-test
    python3 tools/import_schedule_r2r.py --offline DIR

Offline DIR expects vessel.json, cruise.json (the bulk index), and
cruise_vessel/{shortname}.json (full records). Stdlib only. Not a CI step.
"""
from __future__ import annotations

import argparse
import json
import sys
import urllib.parse
from pathlib import Path

import schedules_lib as S

SOURCE_ID = "r2r"
VESSEL_API = "https://service.rvdata.us/api/vessel/"
CRUISE_API = "https://service.rvdata.us/api/cruise/"
CRUISE_BY_VESSEL = "https://service.rvdata.us/api/cruise/vessel/"
CRUISE_PAGE = "https://www.rvdata.us/search/cruise/"
STAGING = Path("data/sources/schedules/r2r_entries.json")
STATE = Path("data/sources/schedule_state.json")


def rows_of(payload):
    if isinstance(payload, dict) and isinstance(payload.get("data"), list):
        return payload["data"]
    if isinstance(payload, list):
        return payload
    raise SystemExit("R2R payload has no data array")


def load_payload(raw: bytes):
    return json.loads(raw.decode("utf-8"))


def cruise_entry(row: dict, vessel_id: str | None, idx: dict, retrieved: str) -> dict:
    cid = str(row.get("cruise_id") or "").strip()
    start, prec_a = S.normalize_dt(row.get("depart_date"))
    end, prec_b = S.normalize_dt(row.get("arrive_date"))
    prec = "datetime" if "datetime" in (prec_a, prec_b) else "date"
    name = row.get("vessel_name") or row.get("vessel_id")
    depart = S.port_record(row.get("depart_port_fullname") or row.get("depart_port_name"), row.get("depart_port_id"), idx)
    arrive = S.port_record(row.get("arrive_port_fullname") or row.get("arrive_port_name"), row.get("arrive_port_id"), idx)
    inst = S.match_institution(row.get("operator_name") or "", idx)
    bbox = S.bbox_of(row)
    status = S.r2r_status(end or start)
    doi = str(row.get("cruise_doi") or "").strip() or None
    return S.make_entry(
        eid="r2r:" + cid,
        kind=S.r2r_kind(row.get("cruise_type")),
        asset_type="ship",
        asset_id=vessel_id,
        name_as_published=name,
        start=start,
        end=end or start,
        precision=prec,
        source_url=CRUISE_PAGE + cid,
        source_type="r2r",
        retrieved=retrieved,
        ingest_method="api",
        license_note=S.R2R_LICENSE_NOTE,
        status=status,
        institution_id=inst,
        scheduler_id=S.clean_text(row.get("scheduler_id"), 80),
        ports={"depart": depart, "arrive": arrive, "via": []},
        area_text=S.clean_text(row.get("waterbody_name"), 200),
        bbox=bbox,
        r2r_cruise_id=cid,
        title=S.clean_text(row.get("cruise_name"), 300),
        chief_scientist=S.clean_text(row.get("chief_scientist"), 160),
        project=doi,
    )


def collect_entries(catalog, cruise_lists, idx, retrieved: str):
    decisions = S.R2R.match_catalog(catalog, idx["vindex"])
    by_r2r = {d["r2r_id"]: d for d in decisions}
    unmatched = []
    skipped = []
    entries = []
    seen = set()
    reported = set()
    for item in decisions:
        if item["status"] == "matched":
            continue
        key = item.get("r2r_id") or item.get("shortname")
        if key in reported:
            continue
        reported.add(key)
        unmatched.append(
            {
                "source": SOURCE_ID,
                "asset_type": "ship",
                "name_as_published": item.get("r2r_id"),
                "r2r_id": item.get("r2r_id"),
                "shortname": item.get("shortname"),
                "reason": item.get("reason") or item.get("status"),
                "candidates": item.get("candidates") or [],
            }
        )
    for short, rows in cruise_lists.items():
        sample = rows[0] if rows else {}
        rid = str(sample.get("vessel_id") or "")
        decision = by_r2r.get(rid) or {}
        vessel_id = decision.get("vessel_id") if decision.get("status") == "matched" else None
        if vessel_id is None and rid and rid not in reported:
            reported.add(rid)
            unmatched.append(
                {
                    "source": SOURCE_ID,
                    "asset_type": "ship",
                    "name_as_published": sample.get("vessel_name") or rid,
                    "r2r_id": rid,
                    "shortname": short,
                    "reason": decision.get("reason") or "catalog vessel did not uniquely match a directory ship",
                    "candidates": decision.get("candidates") or [],
                }
            )
        for row in rows:
            cid = str(row.get("cruise_id") or "").strip()
            if not cid or cid in seen:
                continue
            seen.add(cid)
            entries.append(cruise_entry(row, vessel_id, idx, retrieved))
    return entries, unmatched, skipped, decisions


def fetch_live():
    vessel = S.fetch_url(VESSEL_API, extra_headers={"Accept": "application/json"})
    bulk = S.fetch_url(CRUISE_API, extra_headers={"Accept": "application/json"})
    catalog = rows_of(load_payload(vessel["body"]))
    cruise_lists = {}
    parts = []
    for row in catalog:
        short, problem = S.R2R.shortname_of(row)
        if not short or problem:
            continue
        url = CRUISE_BY_VESSEL + urllib.parse.quote(short, safe="")
        got = S.fetch_url(url, extra_headers={"Accept": "application/json"})
        cruise_lists[short] = rows_of(load_payload(got["body"]))
        parts.append(got["sha256"] + ":" + str(got["bytes"]))
    combined = S.sha256_bytes("\n".join(parts).encode("utf-8"))
    return vessel, bulk, catalog, cruise_lists, combined


def fetch_offline(folder: Path):
    vessel_path = folder / "r2r_vessel.json"
    if not vessel_path.exists():
        vessel_path = folder / "vessel.json"
    bulk_path = folder / "r2r_cruise.json"
    if not bulk_path.exists():
        bulk_path = folder / "cruise.json"
    vessel_body = vessel_path.read_bytes()
    bulk_body = bulk_path.read_bytes()
    vessel = {
        "url": VESSEL_API,
        "status": 200,
        "body": vessel_body,
        "headers": {},
        "sha256": S.sha256_bytes(vessel_body),
        "etag": None,
        "last_modified": None,
        "bytes": len(vessel_body),
        "retrieved": S.now_iso(),
    }
    bulk = {
        "url": CRUISE_API,
        "status": 200,
        "body": bulk_body,
        "headers": {},
        "sha256": S.sha256_bytes(bulk_body),
        "etag": None,
        "last_modified": None,
        "bytes": len(bulk_body),
        "retrieved": S.now_iso(),
    }
    catalog = rows_of(load_payload(vessel_body))
    cruise_lists = {}
    parts = []
    vdir = folder / "r2r_by_vessel"
    if not vdir.exists():
        vdir = folder / "cruise_vessel"
    for row in catalog:
        short, problem = S.R2R.shortname_of(row)
        if not short or problem:
            continue
        path = vdir / (short.replace("/", "_") + ".json")
        if not path.exists():
            continue
        raw = path.read_bytes()
        cruise_lists[short] = rows_of(load_payload(raw))
        parts.append(S.sha256_bytes(raw) + ":" + str(len(raw)))
    combined = S.sha256_bytes("\n".join(parts).encode("utf-8"))
    return vessel, bulk, catalog, cruise_lists, combined


def stored_entries(root: Path) -> list:
    path = root / STAGING
    if not path.exists():
        return []
    doc = S.load_json(path)
    return list(doc.get("entries") or [])


def write_staging(root: Path, entries, unmatched, retrieved, counts, signals):
    doc = {
        "schema": S.SCHEMA,
        "source": SOURCE_ID,
        "retrieved": retrieved,
        "license_note": S.R2R_LICENSE_NOTE,
        "note": (
            "Bulk /api/cruise/ is the cruise-id index (filters ignored). "
            "Full records are /api/cruise/vessel/{shortname}. "
            "License is not stated by R2R; source credited."
        ),
        "counts": counts,
        "signals": signals,
        "unmatched": unmatched,
        "entries": [S.compact_entry(e) for e in entries],
    }
    S.write_json(root / STAGING, doc)
    state = S.load_state(root / STATE)
    state["sources"][SOURCE_ID + "_vessel"] = signals["vessel"]
    state["sources"][SOURCE_ID + "_cruise_index"] = signals["bulk"]
    state["sources"][SOURCE_ID + "_cruise_by_vessel"] = signals["by_vessel"]
    S.write_json(root / STATE, state)


def run(root: Path, offline: Path | None, check: bool) -> int:
    idx = S.directory_indexes(root)
    if offline:
        vessel, bulk, catalog, cruise_lists, combined = fetch_offline(offline)
    else:
        vessel, bulk, catalog, cruise_lists, combined = fetch_live()
    retrieved = bulk["retrieved"]
    signals = {
        "vessel": S.source_signal(vessel),
        "bulk": S.source_signal(bulk, {"entry_count": len(rows_of(load_payload(bulk["body"])))}),
        "by_vessel": {
            "url": CRUISE_BY_VESSEL + "{shortname}",
            "sha256": combined,
            "retrieved": retrieved,
            "vessels": len(cruise_lists),
        },
    }
    state = S.load_state(root / STATE)
    cheap = (
        S.cheap_unchanged(state["sources"].get(SOURCE_ID + "_cruise_index"), bulk)
        and S.cheap_unchanged(state["sources"].get(SOURCE_ID + "_vessel"), vessel)
        and (state["sources"].get(SOURCE_ID + "_cruise_by_vessel") or {}).get("sha256") == combined
    )
    old = stored_entries(root)
    if check and cheap:
        S.print_check_report(SOURCE_ID, bulk, True, {"counts": {"added": 0, "changed": 0, "removed": 0, "removed_future": 0, "old": len(old), "new": len(old)}})
        return S.EXIT_NOCHANGE
    entries, unmatched, _skipped, _decisions = collect_entries(catalog, cruise_lists, idx, retrieved)
    if not check:
        entries = S.apply_removed_future(old, entries)
    diff = S.diff_entries(old, entries)
    counts = {
        "bulk_index": len(rows_of(load_payload(bulk["body"]))),
        "catalog_vessels": len(catalog),
        "vessel_files": len(cruise_lists),
        "entries": len(entries),
        "unmatched": len(unmatched),
    }
    if check:
        S.print_check_report(SOURCE_ID, bulk, False, diff, {"counts": counts})
        return S.EXIT_CHANGED if S.diff_changed(diff) else S.EXIT_NOCHANGE
    write_staging(root, entries, unmatched, retrieved, counts, signals)
    print("r2r wrote", counts["entries"], "entries,", counts["unmatched"], "unmatched notes")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import R2R cruises into schedule staging")
    S.add_common_args(parser)
    args = parser.parse_args(argv)
    if args.self_test:
        return S.self_test()
    root = Path(args.root)
    offline = Path(args.offline) if args.offline else None
    try:
        return run(root, offline, args.check)
    except Exception as exc:
        print("r2r import error:", exc, file=sys.stderr)
        return S.EXIT_ERROR


if __name__ == "__main__":
    raise SystemExit(main())
