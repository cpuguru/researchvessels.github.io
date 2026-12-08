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
    python3 tools/import_schedule_r2r.py --remap-staging

Offline DIR expects vessel.json, cruise.json (the bulk index), and
cruise_vessel/{shortname}.json (full records). Stdlib only. Not a CI step.

Each cruise row is joined by that row's R2R vessel_id. The per-vessel cruise
list for a short name such as Falkor can also contain Falkor (too) rows
because the R2R path is a prefix match. Those rows keep their own vessel_id
and must not inherit the first row of the list.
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


def directory_id_for_r2r(rid: str, by_r2r: dict) -> str | None:
    """Directory ship for one R2R vessel_id. Name is not a match key."""
    decision = by_r2r.get(rid) or {}
    if decision.get("status") == "matched":
        return decision.get("vessel_id")
    return None


def stored_r2r_catalog(idx: dict) -> list:
    catalog = []
    seen = set()
    for rid in (idx.get("r2r_by_ship") or {}).values():
        text = str(rid or "").strip()
        if not text or text in seen:
            continue
        seen.add(text)
        catalog.append({"id": text, "shortname": text})
    return catalog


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
        for row in rows:
            cid = str(row.get("cruise_id") or "").strip()
            if not cid or cid in seen:
                continue
            seen.add(cid)
            rid = str(row.get("vessel_id") or "").strip()
            vessel_id = directory_id_for_r2r(rid, by_r2r)
            if vessel_id is None and rid and rid not in reported:
                reported.add(rid)
                decision = by_r2r.get(rid) or {}
                unmatched.append(
                    {
                        "source": SOURCE_ID,
                        "asset_type": "ship",
                        "name_as_published": row.get("vessel_name") or rid,
                        "r2r_id": rid,
                        "shortname": short,
                        "reason": decision.get("reason") or "catalog vessel did not uniquely match a directory ship",
                        "candidates": decision.get("candidates") or [],
                    }
                )
            entries.append(cruise_entry(row, vessel_id, idx, retrieved))
    return entries, unmatched, skipped, decisions


def remap_staging(root: Path, check: bool) -> int:
    """Re-join stored R2R staging rows by each row's published vessel name.

    A live re-fetch would rewrite retrieved timestamps for every cruise. This
    path uses the same catalog match as collect_entries on the r2r_id already
    stored in vessel_status, then writes only asset.id when it changes.
    """
    idx = S.directory_indexes(root)
    decisions = S.R2R.match_catalog(stored_r2r_catalog(idx), idx["vindex"])
    by_r2r = {d["r2r_id"]: d for d in decisions}
    path = root / STAGING
    doc = S.load_json(path)
    entries = list(doc.get("entries") or [])
    changed = 0
    for entry in entries:
        asset = entry.get("asset")
        if not isinstance(asset, dict):
            continue
        rid = str(asset.get("name_as_published") or "").strip()
        new_id = directory_id_for_r2r(rid, by_r2r)
        if new_id and new_id != asset.get("id"):
            changed += 1
            if not check:
                asset["id"] = new_id
    if check:
        print("r2r remap-staging would change", changed, "asset ids")
        return S.EXIT_CHANGED if changed else S.EXIT_NOCHANGE
    if changed:
        doc["entries"] = [S.compact_entry(e) for e in entries]
        S.write_json(path, doc)
    print("r2r remap-staging changed", changed, "asset ids")
    return 0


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


def self_test() -> int:
    checks = []

    def ok(name, pred, info=None):
        checks.append((name, bool(pred), info))
        print(("ok " if pred else "FAIL ") + name + ((" " + str(info)) if info and not pred else ""))

    vessels = [
        {"id": "MV-0311", "name": "Falkor", "imo": "7928677", "mmsi": "319005600", "cs": "ZCYL5", "ices": "CIFR"},
        {"id": "MV-0312", "name": "Falkor (too)", "imo": "9523378", "mmsi": "319210400", "cs": "ZGOJ7"},
        {"id": "MV-0345", "name": "Gaia Blu", "imo": "7928677", "mmsi": "247442600", "cs": "ICDA", "ices": "48YB"},
    ]
    r2r_by_ship = {"MV-0311": "Falkor", "MV-0312": "Falkor (too)"}
    vindex = S.R2R.index_directory(vessels, r2r_by_ship)
    catalog = [
        {
            "id": "Falkor",
            "shortname": "Falkor",
            "imo_number": "7928677",
            "mmsi_number": "319005600",
            "call_sign": "ZCYL5",
            "ices_code": "CIFR",
        },
        {
            "id": "Falkor (too)",
            "shortname": "Falkor (too)",
            "imo_number": "9523378",
            "mmsi_number": "319210400",
            "call_sign": "ZGOJ7",
        },
    ]
    falkor_rows = [
        {
            "cruise_id": "FK120417",
            "vessel_id": "Falkor",
            "vessel_name": "Falkor",
            "depart_date": "2012-04-17",
            "arrive_date": "2012-05-01",
            "cruise_type": "op_science",
            "cruise_name": "Old Falkor",
        },
        {
            "cruise_id": "FKt260917",
            "vessel_id": "Falkor (too)",
            "vessel_name": "Falkor (too)",
            "depart_date": "2026-09-17",
            "arrive_date": "2026-10-26",
            "cruise_type": "op_science",
            "cruise_name": "Too cruise",
        },
    ]
    too_rows = [
        {
            "cruise_id": "FKt260917",
            "vessel_id": "Falkor (too)",
            "vessel_name": "Falkor (too)",
            "depart_date": "2026-09-17",
            "arrive_date": "2026-10-26",
            "cruise_type": "op_science",
            "cruise_name": "Too cruise",
        }
    ]
    # /api/cruise/vessel/Falkor returns both hulls; Falkor (too) is listed second.
    cruise_lists = {"Falkor": falkor_rows, "Falkor (too)": too_rows}
    idx = {
        "vindex": vindex,
        "r2r_ports": {},
        "wpi_by_num": {},
        "wpi_by_name": {},
        "inst_by_name": {},
    }
    entries, _unmatched, _skipped, _decisions = collect_entries(
        catalog, cruise_lists, idx, "2026-12-08T00:00:00Z"
    )
    by_id = {e["id"]: e for e in entries}
    ok("prefix list does not steal Falkor (too)", by_id["r2r:FKt260917"]["asset"]["id"] == "MV-0312")
    ok("original Falkor stays on MV-0311", by_id["r2r:FK120417"]["asset"]["id"] == "MV-0311")
    ok("overlapping cruise id is kept once", len(entries) == 2)
    ok("published names stay with the row", by_id["r2r:FKt260917"]["asset"]["name_as_published"] == "Falkor (too)")
    fails = [n for n, p, _ in checks if not p]
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return S.EXIT_ERROR
    return S.self_test()


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import R2R cruises into schedule staging")
    S.add_common_args(parser)
    parser.add_argument(
        "--remap-staging",
        action="store_true",
        help="re-join stored r2r_entries.json by each row's R2R vessel name; do not fetch",
    )
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    root = Path(args.root)
    try:
        if args.remap_staging:
            return remap_staging(root, args.check)
        offline = Path(args.offline) if args.offline else None
        return run(root, offline, args.check)
    except Exception as exc:
        print("r2r import error:", exc, file=sys.stderr)
        return S.EXIT_ERROR


if __name__ == "__main__":
    raise SystemExit(main())
