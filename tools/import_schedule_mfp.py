#!/usr/bin/env python3
"""Import public Marine Facilities Planning programme HTML into schedule staging.

UNOLS (mfp.us) and NOAA OMAO (moms.omao.noaa.gov) pages embed a JSON array of
CruiseApplicationViewModel records. Aircraft names are skipped. Unmatched ships
keep asset.id null. No reuse terms are stated; source credited with a link.

    python3 tools/import_schedule_mfp.py
    python3 tools/import_schedule_mfp.py --check
    python3 tools/import_schedule_mfp.py --self-test
    python3 tools/import_schedule_mfp.py --offline DIR

Offline DIR expects unols.html and noaa.html (or unols_data.json / noaa_data.json).
Stdlib only. Not a CI step.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import schedules_lib as S

SOURCE_ID = "mfp"
UNOLS_URL = "https://www.mfp.us/programme/gridtimeline"
NOAA_URL = "https://moms.omao.noaa.gov/programme/gridtimeline"
STAGING = Path("data/sources/schedules/mfp_entries.json")
STATE = Path("data/sources/schedule_state.json")
MFP_PAGE = "https://www.mfp.us/"


def programme_rows(fetched: dict) -> list:
    text = fetched["body"].decode("utf-8", "replace")
    if text.lstrip()[:1] in "[{":
        data = json.loads(text)
        return data if isinstance(data, list) else list(data.get("data") or [])
    return S.extract_mfp_array(text)


def load_offline(folder: Path, name: str, url: str) -> dict:
    for cand in (folder / (name + ".html"), folder / (name + "_data.json"), folder / (name + ".json")):
        if cand.exists():
            return S.fake_fetch(cand, url)
    raise FileNotFoundError("offline MFP file missing: " + name)


def stored_entries(root: Path) -> list:
    path = root / STAGING
    if not path.exists():
        return []
    return list((S.load_json(path).get("entries") or []))


def row_entry(row: dict, programme: str, idx: dict, retrieved: str, source_url: str, locale: str | None = None) -> tuple[dict | None, dict | None]:
    names = S.mfp_ship_names(row)
    name = names[0] if names else None
    if name and S.looks_like_aircraft(name):
        return None, {
            "source": SOURCE_ID,
            "asset_type": "aircraft",
            "name_as_published": name,
            "reason": "aircraft names are stored as unmatched; equipment and aircraft stay empty in this ingest",
        }
    app_id = row.get("c") or row.get("d") or (row.get("z") or {}).get("Workflow_id") or row.get("N")
    start, end, prec = S.mfp_start_end(row, locale=locale)
    if not start:
        return None, None
    agency, fund_disp = S.mfp_funding(row)
    status, funding = S.mfp_status(fund_disp, start, end)
    if agency:
        funding["agency"] = agency
    ship_id, reason = S.match_ship_name(name or "", idx)
    plat_id, plat_reason = (None, "")
    asset_type = "ship"
    asset_id = ship_id
    if ship_id is None:
        plat_id, plat_reason = S.match_platform_name(name or "", idx)
        if plat_id:
            asset_type = "platform"
            asset_id = plat_id
            reason = plat_reason
    unmatched = None
    if asset_id is None and name:
        unmatched = {
            "source": SOURCE_ID,
            "asset_type": asset_type,
            "name_as_published": name,
            "reason": reason or plat_reason or "no unique directory name",
            "programme": programme,
        }
    kind = S.mfp_kind(row.get("M"))
    title = S.clean_text(row.get("N") or (row.get("z") or {}).get("Name"), 300)
    pi = S.clean_text(row.get("k"), 160)
    inst = S.match_institution(row.get("j") or "", idx)
    eid = "mfp:" + programme + ":" + str(app_id or title or start)
    extra = {}
    if asset_type == "platform" and asset_id:
        extra["parent_entry_id"] = None
        extra["ship_id"] = None
    nested = S.mfp_nested_event(row)
    depart = S.mfp_port(row.get("e") or nested.get("j"), idx)
    arrive = S.mfp_port(row.get("f") or nested.get("i"), idx)
    if not depart.get("raw"):
        depart = S.port_record(S.clean_text(nested.get("g"), 160), None, idx)
    if not arrive.get("raw"):
        arrive = S.port_record(S.clean_text(nested.get("h"), 160), None, idx)
    entry = S.make_entry(
        eid=eid,
        kind=kind,
        asset_type=asset_type,
        asset_id=asset_id,
        name_as_published=name,
        start=start,
        end=end or start,
        precision=prec,
        source_url=source_url,
        source_type="mfp",
        retrieved=retrieved,
        ingest_method="html",
        license_note=S.MFP_LICENSE_NOTE,
        status=status,
        institution_id=inst,
        ports={
            "depart": depart,
            "arrive": arrive,
            "via": [],
        },
        area_text=S.clean_text(row.get("v"), 240),
        title=title,
        pi=pi,
        funding=funding,
        **extra,
    )
    return entry, unmatched


def collect(unols_rows, noaa_rows, idx, retrieved, unols_url, noaa_url):
    entries = []
    unmatched = []
    skipped = []
    seen = set()
    for programme, rows, url in (("unols", unols_rows, unols_url), ("noaa", noaa_rows, noaa_url)):
        locale = S.detect_mfp_locale(rows)
        for row in rows:
            if not isinstance(row, dict):
                continue
            entry, note = row_entry(row, programme, idx, retrieved, url, locale=locale)
            if note and note.get("asset_type") == "aircraft":
                skipped.append(note)
                continue
            if entry is None:
                continue
            if entry["id"] in seen:
                continue
            seen.add(entry["id"])
            entries.append(entry)
            if note:
                unmatched.append(note)
    unique = []
    seen_u = set()
    for row in unmatched:
        key = (row.get("name_as_published"), row.get("reason"))
        if key in seen_u:
            continue
        seen_u.add(key)
        unique.append(row)
    return entries, unique, skipped


def run(root: Path, offline: Path | None, check: bool) -> int:
    idx = S.directory_indexes(root)
    if offline:
        unols = load_offline(offline, "unols", UNOLS_URL)
        noaa = load_offline(offline, "noaa", NOAA_URL)
    else:
        unols = S.fetch_url(UNOLS_URL)
        noaa = S.fetch_url(NOAA_URL)
    retrieved = unols["retrieved"]
    state = S.load_state(root / STATE)
    cheap = S.cheap_unchanged(state["sources"].get("mfp_unols"), unols) and S.cheap_unchanged(
        state["sources"].get("mfp_noaa"), noaa
    )
    old = stored_entries(root)
    if check and cheap:
        S.print_check_report(SOURCE_ID, unols, True, {"counts": {"added": 0, "changed": 0, "removed": 0, "removed_future": 0, "old": len(old), "new": len(old)}})
        return S.EXIT_NOCHANGE
    unols_rows = programme_rows(unols)
    noaa_rows = programme_rows(noaa)
    entries, unmatched, skipped = collect(unols_rows, noaa_rows, idx, retrieved, unols["url"], noaa["url"])
    if not check:
        entries = S.apply_removed_future(old, entries)
    diff = S.diff_entries(old, entries)
    counts = {
        "unols": len(unols_rows),
        "noaa": len(noaa_rows),
        "entries": len(entries),
        "unmatched": len(unmatched),
        "skipped_aircraft": len(skipped),
    }
    if check:
        S.print_check_report(SOURCE_ID, unols, False, diff, {"counts": counts, "noaa_sha256": noaa["sha256"]})
        return S.EXIT_CHANGED if S.diff_changed(diff) else S.EXIT_NOCHANGE
    doc = {
        "schema": S.SCHEMA,
        "source": SOURCE_ID,
        "retrieved": retrieved,
        "license_note": S.MFP_LICENSE_NOTE,
        "note": "Public UNOLS and NOAA MFP programme HTML. Aircraft names are skipped. License terms are not stated.",
        "counts": counts,
        "unmatched": unmatched,
        "skipped": skipped,
        "entries": [S.compact_entry(e) for e in entries],
    }
    S.write_json(root / STAGING, doc)
    state = S.load_state(root / STATE)
    state["sources"]["mfp_unols"] = S.source_signal(unols, {"entry_count": len(unols_rows)})
    state["sources"]["mfp_noaa"] = S.source_signal(noaa, {"entry_count": len(noaa_rows)})
    S.write_json(root / STATE, state)
    print("mfp wrote", counts["entries"], "entries,", counts["unmatched"], "unmatched,", counts["skipped_aircraft"], "aircraft skipped")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import MFP UNOLS and NOAA programme pages")
    S.add_common_args(parser)
    args = parser.parse_args(argv)
    if args.self_test:
        return S.self_test()
    try:
        return run(Path(args.root), Path(args.offline) if args.offline else None, args.check)
    except Exception as exc:
        print("mfp import error:", exc, file=sys.stderr)
        return S.EXIT_ERROR


if __name__ == "__main__":
    raise SystemExit(main())
