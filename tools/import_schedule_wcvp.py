#!/usr/bin/env python3
"""Import the West Coast Van Pool public Google Calendar (iCal).

DESCRIPTION is stripped and never stored. Phone numbers and emails in SUMMARY
are dropped. DTEND date values are exclusive (minus one day).

    python3 tools/import_schedule_wcvp.py
    python3 tools/import_schedule_wcvp.py --check
    python3 tools/import_schedule_wcvp.py --self-test
    python3 tools/import_schedule_wcvp.py --offline DIR

Offline DIR expects wcvp.ics. Stdlib only. Not a CI step.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import schedules_lib as S

SOURCE_ID = "wcvp"
ICAL_URL = (
    "https://calendar.google.com/calendar/ical/"
    "8ifbo0b186bi7hadc7m1ru1ai4%40group.calendar.google.com/public/basic.ics"
)
PAGE_URL = "https://marineops.oregonstate.edu/west-coast-van-pool"
STAGING = Path("data/sources/schedules/wcvp_entries.json")
STATE = Path("data/sources/schedule_state.json")


def stored_entries(root: Path) -> list:
    path = root / STAGING
    if not path.exists():
        return []
    return list((S.load_json(path).get("entries") or []))


def event_entry(fields: dict, idx: dict, retrieved: str) -> tuple[dict | None, dict | None]:
    summary = fields.get("SUMMARY") or ""
    parsed = S.parse_wcvp_summary(summary)
    start, prec_a = S.ical_date(fields.get("DTSTART") or "")
    end, prec_b = S.ical_date(fields.get("DTEND") or "", end=True)
    if not start:
        return None, None
    prec = "datetime" if "datetime" in (prec_a, prec_b) else "date"
    uid = fields.get("UID") or start + ":" + (parsed.get("van_token") or summary)
    van_id, van_reason = S.match_van_code(parsed.get("van_token") or "", idx)
    ship_id, ship_reason = S.match_ship_name(parsed.get("ship") or "", idx)
    unmatched = None
    if parsed.get("van_token") and van_id is None:
        unmatched = {
            "source": SOURCE_ID,
            "asset_type": "van",
            "name_as_published": parsed.get("van_token"),
            "reason": van_reason,
        }
    ical_status = (fields.get("STATUS") or "CONFIRMED").upper()
    end_d = S.parse_iso_date(end or start)
    if ical_status == "CANCELLED":
        status = "cancelled"
    elif end_d and end_d < S.today_utc():
        status = "completed"
    else:
        status = "confirmed"
    extra = {}
    if ship_id:
        extra["ship_id"] = ship_id
    elif parsed.get("ship") and ship_reason:
        extra["ship_id"] = None
    entry = S.make_entry(
        eid="wcvp:" + uid.split("@")[0],
        kind=parsed.get("kind") or "deployment",
        asset_type="van",
        asset_id=van_id,
        name_as_published=parsed.get("van_token") or S.strip_contact(S.clean_text(summary, 160)),
        start=start,
        end=end or start,
        precision=prec,
        source_url=PAGE_URL,
        source_type="wcvp",
        retrieved=retrieved,
        ingest_method="ical",
        license_note=S.WCVP_LICENSE_NOTE,
        status=status,
        tz="America/Los_Angeles",
        ports={
            "depart": S.port_record(parsed.get("depart_raw"), None, idx),
            "arrive": S.port_record(parsed.get("arrive_raw"), None, idx),
            "via": [],
        },
        title=S.strip_contact(S.clean_text(summary, 240)),
        pi=parsed.get("pi"),
        **extra,
    )
    return entry, unmatched


def collect(ics_text: str, idx: dict, retrieved: str):
    entries = []
    unmatched = []
    seen = set()
    seen_u = set()
    for fields in S.parse_vevents(ics_text):
        entry, note = event_entry(fields, idx, retrieved)
        if entry is None:
            continue
        if entry["id"] in seen:
            continue
        seen.add(entry["id"])
        entries.append(entry)
        if note:
            key = note.get("name_as_published")
            if key not in seen_u:
                seen_u.add(key)
                unmatched.append(note)
    return entries, unmatched


def run(root: Path, offline: Path | None, check: bool) -> int:
    idx = S.directory_indexes(root)
    if offline:
        path = offline / "wcvp.ics"
        if not path.exists():
            path = offline / "basic.ics"
        fetched = S.fake_fetch(path, ICAL_URL)
    else:
        fetched = S.fetch_url(ICAL_URL)
    text = fetched["body"].decode("utf-8", "replace")
    if "BEGIN:VEVENT" in text and "DESCRIPTION" in text:
        # parse_vevents already drops DESCRIPTION; keep the raw hash of the payload.
        pass
    state = S.load_state(root / STATE)
    cheap = S.cheap_unchanged(state["sources"].get(SOURCE_ID), fetched)
    old = stored_entries(root)
    if check and cheap:
        S.print_check_report(SOURCE_ID, fetched, True, {"counts": {"added": 0, "changed": 0, "removed": 0, "removed_future": 0, "old": len(old), "new": len(old)}})
        return S.EXIT_NOCHANGE
    entries, unmatched = collect(text, idx, fetched["retrieved"])
    contact = S.entries_have_contact(entries)
    if contact:
        raise SystemExit("WCVP parse kept contact data: " + ",".join(contact[:8]))
    if not check:
        entries = S.apply_removed_future(old, entries)
    diff = S.diff_entries(old, entries)
    counts = {"vevents": text.count("BEGIN:VEVENT"), "entries": len(entries), "unmatched": len(unmatched)}
    if check:
        S.print_check_report(SOURCE_ID, fetched, False, diff, {"counts": counts})
        return S.EXIT_CHANGED if S.diff_changed(diff) else S.EXIT_NOCHANGE
    doc = {
        "schema": S.SCHEMA,
        "source": SOURCE_ID,
        "retrieved": fetched["retrieved"],
        "license_note": S.WCVP_LICENSE_NOTE,
        "note": (
            "West Coast Van Pool public iCal. DESCRIPTION is discarded. "
            "DTEND date values are exclusive. No reuse terms are stated."
        ),
        "page": PAGE_URL,
        "counts": counts,
        "unmatched": unmatched,
        "entries": [S.compact_entry(e) for e in entries],
    }
    S.write_json(root / STAGING, doc)
    state = S.load_state(root / STATE)
    state["sources"][SOURCE_ID] = S.source_signal(fetched, {"vevents": counts["vevents"]})
    S.write_json(root / STATE, state)
    print("wcvp wrote", counts["entries"], "entries,", counts["unmatched"], "unmatched vans")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import West Coast Van Pool iCal")
    S.add_common_args(parser)
    args = parser.parse_args(argv)
    if args.self_test:
        return S.self_test()
    try:
        return run(Path(args.root), Path(args.offline) if args.offline else None, args.check)
    except Exception as exc:
        print("wcvp import error:", exc, file=sys.stderr)
        return S.EXIT_ERROR


if __name__ == "__main__":
    raise SystemExit(main())
