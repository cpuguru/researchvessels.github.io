#!/usr/bin/env python3
"""Import public Marine Facilities Planning programme HTML into schedule staging.

UNOLS (mfp.us) and NOAA OMAO (moms.omao.noaa.gov) pages embed a JSON array of
CruiseApplicationViewModel records. Aircraft names are skipped. Unmatched ships
keep asset.id null. Names that hit more than one directory record stay unmatched
unless listed in data/sources/schedules/mfp_us_aliases.json. No reuse terms are
stated; source credited with a link.

    python3 tools/import_schedule_mfp.py
    python3 tools/import_schedule_mfp.py --check
    python3 tools/import_schedule_mfp.py --self-test
    python3 tools/import_schedule_mfp.py --offline DIR
    python3 tools/import_schedule_mfp.py --remap-staging

Offline DIR expects unols.html and noaa.html (or unols_data.json / noaa_data.json).
Stdlib only. Not a CI step.
"""
from __future__ import annotations

import argparse
import json
import sys
from copy import deepcopy
from datetime import date
from pathlib import Path

import schedules_lib as S

SOURCE_ID = "mfp"
UNOLS_URL = "https://www.mfp.us/programme/gridtimeline"
NOAA_URL = "https://moms.omao.noaa.gov/programme/gridtimeline"
STAGING = Path("data/sources/schedules/mfp_entries.json")
STATE = Path("data/sources/schedule_state.json")
ALIASES = Path("data/sources/schedules/mfp_us_aliases.json")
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


def load_aliases(root: Path, valid_ids: set[str], rel: Path | None = None) -> dict:
    path = root / (rel or ALIASES)
    doc = S.load_json(path) if path.exists() else {"ships": []}
    ships = {}
    for row in doc.get("ships") or []:
        key = S.norm_ship_name(row.get("name") or "")
        if not key:
            continue
        vid = row.get("id")
        if vid is not None and vid not in valid_ids:
            raise ValueError("alias id is not in the vessel directory: " + str(vid))
        ships[key] = {"name": row.get("name") or "", "id": vid, "note": row.get("note") or ""}
    return ships


def resolve_ship(name: str, idx: dict, aliases: dict) -> tuple[str | None, str]:
    key = S.norm_ship_name(name or "")
    if key in aliases:
        vid = aliases[key].get("id")
        return vid, "reviewed_alias" if vid else "reviewed non-match"
    return S.match_ship_name(name or "", idx)


def mfp_row_asset(row: dict, idx: dict, aliases: dict | None = None) -> tuple[str | None, str | None, str | None, str]:
    names = S.mfp_ship_names(row)
    name = names[0] if names else None
    ship_id, reason = resolve_ship(name or "", idx, aliases or {})
    asset_type = "ship"
    asset_id = ship_id
    if ship_id is None:
        plat_id, plat_reason = S.match_platform_name(name or "", idx)
        if plat_id:
            asset_type = "platform"
            asset_id = plat_id
            reason = plat_reason
    return name, asset_id, asset_type, reason


def skipped_untitled_in_port_id(
    row: dict, programme: str, idx: dict, locale: str | None = None, aliases: dict | None = None
) -> str | None:
    """Qualified id a stored untitled in-port science day would have used."""
    if not S.mfp_skip_untitled_in_port(row):
        return None
    name, asset_id, _asset_type, _reason = mfp_row_asset(row, idx, aliases)
    app_id = row.get("c") or row.get("d") or (row.get("z") or {}).get("Workflow_id") or row.get("N")
    start, _end, _prec = S.mfp_start_end(row, locale=locale)
    if not start:
        return None
    kind = S.mfp_kind(row.get("M"))
    title = S.mfp_row_title(row)
    return S.mfp_row_id(programme, app_id, title, start, asset_id, name, kind)


def row_entry(row: dict, programme: str, idx: dict, retrieved: str, source_url: str, locale: str | None = None, aliases: dict | None = None) -> tuple[dict | None, dict | None]:
    if S.mfp_skip_untitled_in_port(row):
        return None, None
    name, asset_id, asset_type, reason = mfp_row_asset(row, idx, aliases)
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
    unmatched = None
    if asset_id is None and name:
        unmatched = {
            "source": SOURCE_ID,
            "asset_type": asset_type,
            "name_as_published": name,
            "reason": reason or "no unique directory name",
            "programme": programme,
        }
    kind = S.mfp_kind(row.get("M"))
    title = S.mfp_row_title(row)
    pi = S.clean_text(row.get("k"), 160)
    inst = S.match_institution(row.get("j") or "", idx)
    eid = S.mfp_row_id(programme, app_id, title, start, asset_id, name, kind)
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


def collect(unols_rows, noaa_rows, idx, retrieved, unols_url, noaa_url, aliases=None):
    aliases = aliases or {}
    entries = []
    unmatched = []
    skipped = []
    skipped_in_port_ids = set()
    seen = set()
    for programme, rows, url in (("unols", unols_rows, unols_url), ("noaa", noaa_rows, noaa_url)):
        locale = S.detect_mfp_locale(rows)
        for row in rows:
            if not isinstance(row, dict):
                continue
            skipped_id = skipped_untitled_in_port_id(row, programme, idx, locale=locale, aliases=aliases)
            if skipped_id:
                skipped_in_port_ids.add(skipped_id)
                continue
            entry, note = row_entry(row, programme, idx, retrieved, url, locale=locale, aliases=aliases)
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
    return entries, unique, skipped, skipped_in_port_ids


def rematch_stored_entry(entry: dict, idx: dict, aliases: dict) -> tuple[dict, str]:
    """Rejoin a stored ship name and keep a nonnumeric id on the current vessel token."""
    row = deepcopy(entry)
    asset = row.get("asset")
    reason = ""
    if isinstance(asset, dict) and (asset.get("type") or "ship") == "ship":
        name = asset.get("name_as_published") or ""
        new_id, reason = resolve_ship(name, idx, aliases)
        if new_id != asset.get("id"):
            asset["id"] = new_id
    row["id"] = S.rewrite_qualified_mfp_id(row)
    return row, reason


def prepare_stored_entries(old: list, idx: dict, aliases: dict) -> tuple[list, int]:
    prepared = []
    rewrites = 0
    for entry in old:
        row, _reason = rematch_stored_entry(entry, idx, aliases)
        if row.get("id") != entry.get("id") or (row.get("asset") or {}).get("id") != (entry.get("asset") or {}).get("id"):
            rewrites += 1
        prepared.append(row)
    return prepared, rewrites


def remap_staging(root: Path, check: bool) -> int:
    idx = S.directory_indexes(root)
    aliases = load_aliases(root, set(idx["names"]))
    path = root / STAGING
    doc = S.load_json(path)
    entries = list(doc.get("entries") or [])
    unmatched = []
    changed = 0
    for i, entry in enumerate(entries):
        asset = entry.get("asset")
        if not isinstance(asset, dict):
            continue
        name = asset.get("name_as_published") or ""
        row, reason = rematch_stored_entry(entry, idx, aliases)
        new_id = (row.get("asset") or {}).get("id")
        if new_id != asset.get("id") or row.get("id") != entry.get("id"):
            changed += 1
            if not check:
                entries[i] = row
        if new_id is None and name:
            unmatched.append(
                {
                    "source": SOURCE_ID,
                    "asset_type": asset.get("type") or "ship",
                    "name_as_published": name,
                    "reason": reason,
                    "programme": str(entry.get("id") or "").split(":")[1] if str(entry.get("id") or "").count(":") >= 2 else None,
                }
            )
    unique = []
    seen_u = set()
    for row in unmatched:
        key = (row.get("name_as_published"), row.get("reason"))
        if key in seen_u:
            continue
        seen_u.add(key)
        unique.append(row)
    if check:
        print("mfp remap-staging would change", changed, "asset ids")
        return S.EXIT_CHANGED if changed else S.EXIT_NOCHANGE
    doc["entries"] = [S.compact_entry(e) for e in entries]
    doc["unmatched"] = unique
    counts = doc.get("counts") or {}
    counts["unmatched"] = len(unique)
    doc["counts"] = counts
    S.write_json(path, doc)
    print("mfp remap-staging changed", changed, "asset ids,", len(unique), "unmatched names")
    return 0


def run(root: Path, offline: Path | None, check: bool) -> int:
    idx = S.directory_indexes(root)
    aliases = load_aliases(root, set(idx["names"]))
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
    old_qualified, id_rewrites = prepare_stored_entries(old, idx, aliases)
    if check and cheap and id_rewrites == 0:
        S.print_check_report(SOURCE_ID, unols, True, {"counts": {"added": 0, "changed": 0, "removed": 0, "removed_future": 0, "old": len(old), "new": len(old)}})
        return S.EXIT_NOCHANGE
    unols_rows = programme_rows(unols)
    noaa_rows = programme_rows(noaa)
    entries, unmatched, skipped, skipped_in_port_ids = collect(
        unols_rows, noaa_rows, idx, retrieved, unols["url"], noaa["url"], aliases=aliases
    )
    old_for_removal = [row for row in old_qualified if row.get("id") not in skipped_in_port_ids]
    if not check:
        entries = S.apply_removed_future(old_for_removal, entries)
    diff = S.diff_entries(old_qualified, entries)
    counts = {
        "unols": len(unols_rows),
        "noaa": len(noaa_rows),
        "entries": len(entries),
        "unmatched": len(unmatched),
        "skipped_aircraft": len(skipped),
    }
    if check:
        S.print_check_report(
            SOURCE_ID,
            unols,
            False,
            diff,
            {"counts": counts, "noaa_sha256": noaa["sha256"], "id_rewrites": id_rewrites},
        )
        return S.EXIT_CHANGED if S.diff_changed(diff) or id_rewrites > 0 else S.EXIT_NOCHANGE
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


def self_test() -> int:
    checks = []

    def ok(name, pred, info=None):
        checks.append((name, bool(pred), info))
        print(("ok " if pred else "FAIL ") + name + ((" " + str(info)) if info and not pred else ""))

    idx = {
        "by_name": {
            "atlantis": ["MV-0112", "MV-0288"],
            "atlantic explorer": ["MV-0110", "MV-1316"],
            "sikuliaq": ["MV-0988"],
        },
        "aliases": {},
    }
    aliases = {
        "atlantis": {"id": "MV-0112"},
        "atlantic explorer": {"id": "MV-0110"},
    }
    vid, reason = resolve_ship("RV Atlantis", idx, aliases)
    ok("reviewed Atlantis alias is WHOI", vid == "MV-0112" and reason == "reviewed_alias")
    vid, reason = resolve_ship("Atlantic Explorer", idx, aliases)
    ok("reviewed Atlantic Explorer alias is BIOS", vid == "MV-0110" and reason == "reviewed_alias")
    vid, reason = resolve_ship("R/V Sikuliaq", idx, aliases)
    ok("unique names still match without an alias", vid == "MV-0988" and reason == "unique_name")
    vid, reason = resolve_ship("RV Rachel Carson", idx, {"rachel carson": {"id": None}})
    ok("explicit null alias stays unmatched", vid is None and reason == "reviewed non-match")
    vid, reason = resolve_ship("Oceanographer", idx, aliases)
    ok("unlisted colliding names stay unmatched", vid is None and reason == "no unique directory name")
    a = S.mfp_row_id("unols", None, None, "2026-12-12", "MV-0690", "RV Neil Armstrong", "maintenance")
    b = S.mfp_row_id("unols", None, None, "2026-12-12", "MV-0923", "RV Savannah", "standby")
    ok("same date two ships are two ids", a != b and a.endswith(":MV-0690:maintenance") and b.endswith(":MV-0923:standby"))
    ok("numeric cruise application id is unchanged", S.mfp_row_id("unols", 7788, "Outreach", "2027-04-19", "MV-1063", "T") == "mfp:unols:7788")
    real = S.directory_indexes(S.ROOT)
    real_aliases = load_aliases(S.ROOT, set(real["names"]))
    vid, reason = resolve_ship("RV Rachel Carson", real, real_aliases)
    ok("MFP alias maps RV Rachel Carson to the UW ship", vid == "MV-0874" and reason == "reviewed_alias")
    vid, reason = resolve_ship("Rachel Carson", real, real_aliases)
    ok("MFP alias maps Rachel Carson to MV-0874", vid == "MV-0874" and reason == "reviewed_alias")
    ok(
        "MFP alias does not select the MBARI Rachel Carson",
        resolve_ship("RV Rachel Carson", real, real_aliases)[0] != "MV-0873"
        and real["by_name"].get("rachel carson") == ["MV-0873", "MV-0874"],
    )
    assigned_row = {
        "c": 4720,
        "M": "At Sea for Science",
        "N": "Endeavour EXTEND",
        "o": "2026-06-15T07:00:00Z",
        "p": "2026-09-15T07:00:00Z",
        "C": [{"b": {"Name": "RV  Taani"}}, {"b": {"Name": "RV Atlantis"}}],
        "h": {
            "d": {"b": "8/3/2026", "k": {"FlexLocation": {"Name": "RV Rachel Carson"}}},
            "e": {"c": "8/18/2026", "k": {"FlexLocation": {"Name": "RV Rachel Carson"}}},
        },
        "z": {"Name": "Endeavour EXTEND"},
        "k": "William Wilcock",
        "j": "UW",
    }
    assigned_entry, assigned_note = row_entry(
        assigned_row, "unols", real, "2026-12-21T15:55:34Z", UNOLS_URL, locale="mdy", aliases=real_aliases
    )
    ok(
        "assigned Rachel Carson wins over requested Taani",
        assigned_entry
        and assigned_entry["asset"]["id"] == "MV-0874"
        and assigned_entry["asset"]["name_as_published"] == "RV Rachel Carson"
        and assigned_entry["asset"]["id"] != "MV-1043"
        and assigned_note is None,
        assigned_entry,
    )
    untitled_in_port = {
        "M": "In-port Science Day",
        "N": None,
        "C": [{"b": {"Name": "RV Savannah"}}],
        "i": {
            "d": {
                "b": "11/13/2026",
                "c": "11/13/2026",
                "k": {"FlexLocation": {"Name": "RV Savannah"}},
            }
        },
    }
    skipped_entry, skipped_note = row_entry(
        untitled_in_port, "unols", real, "2026-12-21T15:55:34Z", UNOLS_URL, locale="mdy", aliases=real_aliases
    )
    ok("untitled Savannah in-port science day is not imported", skipped_entry is None and skipped_note is None)
    named_in_port = dict(untitled_in_port, N="In-port Science Day")
    named_entry, _named_note = row_entry(
        named_in_port, "unols", real, "2026-12-21T15:55:34Z", UNOLS_URL, locale="mdy", aliases=real_aliases
    )
    ok(
        "named in-port science day stays a cruise",
        named_entry
        and named_entry["entry_kind"] == "cruise"
        and named_entry["title"] == "In-port Science Day"
        and named_entry["asset"]["id"] == "MV-0923",
        named_entry,
    )
    named_leg = {
        "c": 6083,
        "M": "Science",
        "N": "SEFIS",
        "o": "2025-07-22T06:00:00Z",
        "p": "2025-07-22T06:00:00Z",
        "C": [{"b": {"Name": "RV Savannah"}}],
        "h": {"d": {"k": {"FlexLocation": {"Name": "RV Savannah"}}}},
    }
    leg_entry, _leg_note = row_entry(
        named_leg, "unols", real, "2026-12-21T15:55:34Z", UNOLS_URL, locale="mdy", aliases=real_aliases
    )
    ok(
        "named science leg is still imported",
        leg_entry and leg_entry["title"] == "SEFIS" and leg_entry["asset"]["id"] == "MV-0923",
        leg_entry,
    )
    carson_row = {
        "c": 5682,
        "M": "At Sea for Science",
        "N": "IRISS-USV",
        "o": "2026-07-01T06:00:00Z",
        "p": "2026-08-01T06:00:00Z",
        "C": [{"b": {"Name": "RV Rachel Carson"}}],
        "h": {"d": {"k": {"FlexLocation": {"Name": "RV Rachel Carson"}}}},
    }
    carson_entry, carson_note = row_entry(
        carson_row, "unols", real, "2026-12-21T15:55:34Z", UNOLS_URL, locale="mdy", aliases=real_aliases
    )
    ok(
        "MFP RV Rachel Carson row is MV-0874",
        carson_entry
        and carson_entry["asset"]["id"] == "MV-0874"
        and carson_entry["asset"]["name_as_published"] == "RV Rachel Carson"
        and carson_note is None,
        carson_entry,
    )
    stored = {
        "id": "mfp:unols:2027-03-16:rachel-carson:standby",
        "entry_kind": "standby",
        "asset": {"type": "ship", "id": None, "name_as_published": "RV Rachel Carson"},
        "start": "2027-03-16",
        "end": "2027-03-16",
        "status": "planned",
    }
    rematched, _reason = rematch_stored_entry(stored, real, real_aliases)
    replacement = dict(rematched, status="planned")
    unreconciled = S.apply_removed_future([stored], [replacement], today=date(2026, 12, 25))
    kept = S.apply_removed_future([rematched], [replacement], today=date(2026, 12, 25))
    merged, _notes = S.dedupe_merge(kept)
    ok(
        "unreconciled Rachel Carson id would cancel the future row beside its replacement",
        {e["id"] for e in unreconciled} == {
            "mfp:unols:2027-03-16:rachel-carson:standby",
            "mfp:unols:2027-03-16:MV-0874:standby",
        }
        and any(e["id"].endswith(":rachel-carson:standby") and e["status"] == "cancelled" for e in unreconciled),
        unreconciled,
    )
    ok(
        "Rachel Carson rematch rewrites the stored id and does not cancel the future row",
        rematched["asset"]["id"] == "MV-0874"
        and rematched["id"] == "mfp:unols:2027-03-16:MV-0874:standby"
        and len(kept) == 1
        and kept[0]["id"] == "mfp:unols:2027-03-16:MV-0874:standby"
        and kept[0]["status"] == "planned"
        and len(merged) == 1
        and merged[0]["status"] == "planned",
        {"rematched": rematched, "kept": kept, "merged": merged},
    )

    import contextlib
    import io
    import shutil
    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        for rel in (
            "data/vessels.json",
            "data/vessel_extra.json",
            "data/vessel_status.json",
            "data/platforms.json",
            "data/vans.json",
            "data/institutions.json",
            "data/ports.json",
            "data/sources/schedules/mfp_us_aliases.json",
        ):
            dest = root / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(S.ROOT / rel, dest)
        offline = root / "offline"
        offline.mkdir()
        row = {
            "M": "Standby Days",
            "o": "2027-03-16T06:00:00Z",
            "p": "2027-03-16T06:00:00Z",
            "C": [{"b": {"Name": "RV Rachel Carson"}}],
            "h": {"d": {"k": {"FlexLocation": {"Name": "RV Rachel Carson"}}}},
        }
        (offline / "unols_data.json").write_text(json.dumps([row]), encoding="utf-8")
        (offline / "noaa_data.json").write_text("[]", encoding="utf-8")
        unols = load_offline(offline, "unols", UNOLS_URL)
        noaa = load_offline(offline, "noaa", NOAA_URL)
        collected, _unmatched, _skipped, _skipped_in_port = collect(
            programme_rows(unols),
            programme_rows(noaa),
            real,
            unols["retrieved"],
            unols["url"],
            noaa["url"],
            aliases=real_aliases,
        )
        replacement = collected[0]
        stored_old = deepcopy(replacement)
        stored_old["id"] = "mfp:unols:2027-03-16:rachel-carson:standby"
        stored_old["asset"] = dict(stored_old.get("asset") or {}, id=None)
        S.write_json(
            root / STAGING,
            {"schema": S.SCHEMA, "source": SOURCE_ID, "entries": [stored_old]},
        )
        S.write_json(
            root / STATE,
            {
                "schema": S.STATE_SCHEMA,
                "sources": {
                    "mfp_unols": S.source_signal(unols, {"entry_count": 1}),
                    "mfp_noaa": S.source_signal(noaa, {"entry_count": 0}),
                },
            },
        )
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            check_code = run(root, offline, True)
        report, _end = json.JSONDecoder().raw_decode(buf.getvalue()[buf.getvalue().find("{") :])
        rematched_only, rewrites = prepare_stored_entries([stored_old], real, real_aliases)
        rematch_diff = S.diff_entries(rematched_only, collected)
        ok(
            "check reports stored Rachel Carson id rewrites even when the rematched diff is empty",
            replacement["id"] == "mfp:unols:2027-03-16:MV-0874:standby"
            and rewrites == 1
            and not S.diff_changed(rematch_diff)
            and check_code == S.EXIT_CHANGED
            and report.get("id_rewrites") == 1
            and (root / STAGING).read_text(encoding="utf-8").find("rachel-carson") >= 0,
            {"check_code": check_code, "report": report, "diff": rematch_diff, "replacement": replacement},
        )

    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        for rel in (
            "data/vessels.json",
            "data/vessel_extra.json",
            "data/vessel_status.json",
            "data/platforms.json",
            "data/vans.json",
            "data/institutions.json",
            "data/ports.json",
            "data/sources/schedules/mfp_us_aliases.json",
        ):
            dest = root / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(S.ROOT / rel, dest)
        offline = root / "offline"
        offline.mkdir()
        future_untitled = {
            "M": "In-port Science Day",
            "N": None,
            "C": [{"b": {"Name": "RV Savannah"}}],
            "i": {
                "d": {
                    "b": "3/20/2027",
                    "c": "3/20/2027",
                    "k": {"FlexLocation": {"Name": "RV Savannah"}},
                }
            },
        }
        (offline / "unols_data.json").write_text(json.dumps([future_untitled]), encoding="utf-8")
        (offline / "noaa_data.json").write_text("[]", encoding="utf-8")
        skipped_id = skipped_untitled_in_port_id(
            future_untitled, "unols", real, locale="mdy", aliases=real_aliases
        )
        stored_untitled = {
            "id": skipped_id,
            "entry_kind": "cruise",
            "asset": {"type": "ship", "id": "MV-0923", "name_as_published": "RV Savannah"},
            "start": "2027-03-20",
            "end": "2027-03-20",
            "status": "planned",
            "title": None,
        }
        S.write_json(
            root / STAGING,
            {"schema": S.SCHEMA, "source": SOURCE_ID, "entries": [stored_untitled]},
        )
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            check_code = run(root, offline, True)
        report, _end = json.JSONDecoder().raw_decode(buf.getvalue()[buf.getvalue().find("{") :])
        removed = ((report.get("diff") or {}).get("removed") or [])
        ok(
            "check reports a stored future untitled in-port science day as removed",
            skipped_id == "mfp:unols:2027-03-20:MV-0923:cruise"
            and check_code == S.EXIT_CHANGED
            and skipped_id in removed
            and (root / STAGING).read_text(encoding="utf-8").find(skipped_id) >= 0,
            {"check_code": check_code, "report": report, "skipped_id": skipped_id},
        )
        write_code = run(root, offline, False)
        written = S.load_json(root / STAGING)
        written_ids = [e.get("id") for e in written.get("entries") or []]
        revived = [
            e
            for e in written.get("entries") or []
            if e.get("id") == skipped_id and e.get("status") == "cancelled"
        ]
        ok(
            "stored future untitled in-port science day is removed and not revived as cancelled",
            write_code == 0
            and skipped_id not in written_ids
            and not revived
            and not any(
                e.get("status_basis") == "Removed from the source schedule; kept as cancelled rather than deleted."
                for e in written.get("entries") or []
            ),
            {"write_code": write_code, "entries": written.get("entries")},
        )
    fails = [n for n, p, _ in checks if not p]
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return S.EXIT_ERROR
    return S.self_test()


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import MFP UNOLS and NOAA programme pages")
    S.add_common_args(parser)
    parser.add_argument(
        "--remap-staging",
        action="store_true",
        help="re-join stored mfp_entries.json through the reviewed US alias table; do not fetch",
    )
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    try:
        if args.remap_staging:
            return remap_staging(Path(args.root), args.check)
        return run(Path(args.root), Path(args.offline) if args.offline else None, args.check)
    except Exception as exc:
        print("mfp import error:", exc, file=sys.stderr)
        return S.EXIT_ERROR


if __name__ == "__main__":
    raise SystemExit(main())
