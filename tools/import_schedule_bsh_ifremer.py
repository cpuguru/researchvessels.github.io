#!/usr/bin/env python3
"""Import BSH (Germany) and Ifremer (France) schedules into the intl shards.

The signed-off rows are applied with --from-draft (no network, no language model).
A later refresh can fetch the raw pages and parse them. Translations are read from
data/sources/schedules/bsh_ifremer_phrases.json. This tool is not part of the site build.

    python3 tools/import_schedule_bsh_ifremer.py --from-draft DIR
    python3 tools/import_schedule_bsh_ifremer.py --from-draft DIR --today 2026-12-10
    python3 tools/import_schedule_bsh_ifremer.py --offline DIR
    python3 tools/import_schedule_bsh_ifremer.py --fetch DIR
    python3 tools/import_schedule_bsh_ifremer.py --self-test

--fetch is the only mode that uses the network. It writes HTML into DIR, not the repo.
Stdlib only.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))

import bsh_ifremer_build as B  # noqa: E402
import bsh_ifremer_parse_bsh as PB  # noqa: E402
import bsh_ifremer_parse_ifremer as PI  # noqa: E402
import import_schedule_mfp_intl as M  # noqa: E402
import schedules_lib as S  # noqa: E402

SOURCE_ID = "bsh_ifremer"
STAGING = Path("data/sources/schedules/bsh_ifremer_entries.json")
PHRASES = Path("data/sources/schedules/bsh_ifremer_phrases.json")
VERIFIED = Path("data/sources/schedules/bsh_ifremer_verified.json")
REFRESH = Path("data/review/schedules_bsh_ifremer_refresh.json")
EXCLUDED = Path("data/review/schedules_bsh_ifremer_excluded.json")
TRANSLATIONS = Path("data/review/schedules_bsh_ifremer_translations.md")
INTL_DIR = Path("data/schedules/intl")
ISO_DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
OUR_PREFIX = ("bsh:", "ifremer:")

SOURCE_META = (
    {
        "id": "bsh",
        "url": "https://www2.bsh.de/aktdat/dod/fahrtplanung/",
        "license_note": "No reuse terms stated by BSH; source credited with link",
        "credit": "Bundesamt f\u00fcr Seeschifffahrt und Hydrographie (BSH), Fahrtplanung der Forschungsschiffe",
        "scheduler_ids": ["de.awi", "de.bsh", "de.geomar", "de.ldf", "de.thuenen"],
    },
    {
        "id": "ifremer",
        "url": "https://www.flotteoceanographique.fr/La-Flotte-en-action/Calendriers",
        "license_note": "No reuse terms stated by Ifremer; source credited with link",
        "credit": "Ifremer, Flotte oc\u00e9anographique fran\u00e7aise (flotteoceanographique.fr), calendriers et bilans des navires",
        "scheduler_ids": ["fr.ifremer"],
    },
)

EXCLUDED_NOTE = (
    "Idle in port and waiting rows are not imported. "
    "The signed-off draft left out Ifremer quay logistics (port_period, 1222) and waiting (standby, 411), "
    "plus 35 mobilization-only campaigns, 8 placeholders, 5 span mismatches, and 1 unknown type. "
    "Month-only rows are not given a day. None were in the signed-off draft. "
    "Shipyard rows are kept and shown on the schedule. They are not drawn as map cruise tracks."
)


def our_id(entry: dict) -> bool:
    return str(entry.get("id") or "").startswith(OUR_PREFIX)


def source_key(entry: dict) -> str:
    eid = str(entry.get("id") or "")
    if eid.startswith("bsh:"):
        return "bsh"
    if eid.startswith("ifremer:"):
        return "ifremer"
    return ""


def status_for(end_iso: str | None, today: date) -> str:
    end_d = S.parse_iso_date(end_iso)
    if end_d and end_d < today:
        return "completed"
    return "planned"


def load_draft_rows(draft_dir: Path) -> list:
    rows = []
    paths = sorted(draft_dir.glob("draft_rows_[0-9][0-9][0-9][0-9].json"))
    if not paths:
        raise FileNotFoundError("no draft_rows_YYYY.json in " + str(draft_dir))
    for path in paths:
        doc = json.loads(path.read_text(encoding="utf-8"))
        rows.extend(doc.get("entries") or [])
    return rows


ENTRY_KEYS = (
    "id", "entry_kind", "asset", "start", "end", "precision", "tz", "source",
    "license_note", "status", "institution_id", "scheduler_id", "ports",
    "area_text", "bbox", "cruise_id", "r2r_cruise_id", "leg", "title", "title_en",
    "project", "project_en", "purpose_en", "kind_label", "kind_label_en",
    "funding", "chief_scientist", "pi", "parent_entry_id", "ship_id",
    "status_basis", "confidence", "review", "translation", "notes", "notes_en",
    "request_window",
)
ASSET_KEYS = ("type", "id", "name_as_published")
SOURCE_KEYS = ("url", "type", "doc_date", "retrieved", "ingest_method", "sha256", "last_seen")


def prepare_row(entry: dict, today: date, valid_ids: set[str]) -> tuple[dict | None, str | None]:
    if not isinstance(entry, dict):
        return None, "not an object"
    row = {k: entry[k] for k in ENTRY_KEYS if k in entry}
    if isinstance(row.get("asset"), dict):
        row["asset"] = {k: row["asset"][k] for k in ASSET_KEYS if k in row["asset"]}
    if isinstance(row.get("source"), dict):
        row["source"] = {k: row["source"][k] for k in SOURCE_KEYS if k in row["source"]}
    chief = row.get("chief_scientist")
    if isinstance(chief, dict):
        row["chief_scientist"] = {k: chief[k] for k in ("name", "institution") if k in chief}
    if row.get("confidence") in ("verified", "manual"):
        row["confidence"] = "spot-checked"
    start = str(row.get("start") or "")
    end = str(row.get("end") or "")
    if not ISO_DAY.match(start[:10]) or not ISO_DAY.match(end[:10]):
        return None, "month_only_or_bad_date"
    if len(start) > 10 or len(end) > 10:
        return None, "datetime_not_expected"
    row["start"] = start[:10]
    row["end"] = end[:10]
    row["status"] = status_for(row["end"], today)
    row["precision"] = "date"
    aid = (row.get("asset") or {}).get("id")
    if aid not in valid_ids:
        return None, "vessel_id"
    if row.get("entry_kind") not in ("cruise", "transit", "maintenance", "shipyard"):
        return None, "entry_kind"
    problems = S.validate_optional_schedule(row)
    if problems:
        return None, "invalid:" + ",".join(problems)
    return S.compact_entry(row), None


def overlaps_against(rows: list, others: list) -> list:
    by_asset = defaultdict(list)
    for other in others:
        aid = (other.get("asset") or {}).get("id")
        if aid:
            by_asset[aid].append(other)
    hits = []
    for row in rows:
        aid = (row.get("asset") or {}).get("id")
        for other in by_asset.get(aid, ()):
            if other.get("id") == row.get("id"):
                continue
            if S.overlaps(row.get("start"), row.get("end"), other.get("start"), other.get("end")):
                hits.append({
                    "id": row.get("id"),
                    "vessel_id": aid,
                    "start": row.get("start"),
                    "end": row.get("end"),
                    "other_id": other.get("id"),
                    "other_start": str(other.get("start") or "")[:10],
                    "other_end": str(other.get("end") or "")[:10],
                    "other_title": other.get("title") or "",
                })
    return hits


def load_year_entries(root: Path, intl: bool) -> list:
    base = root / ("data/schedules/intl" if intl else "data/schedules")
    rows = []
    if not base.exists():
        return rows
    for path in sorted(base.glob("[0-9][0-9][0-9][0-9].json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        rows.extend(doc.get("entries") or [])
    return rows


def phrase_record(original: str, english: str | None, lang: str | None) -> dict | None:
    if not original:
        return None
    if english and english.strip() and english.strip() != original.strip():
        return {"lang": lang or "und", "en": english}
    return {"lang": "en", "en": original}


def split_note(text: str | None) -> dict:
    out = {}
    if not text:
        return out
    for line in str(text).split("\n"):
        if line.startswith("Theme: "):
            out["Theme"] = line[len("Theme: "):]
        elif line.startswith("Work: "):
            out["Work"] = line[len("Work: "):]
    return out


def translation_lang(entry: dict, field: str) -> str | None:
    tr = entry.get("translation") if isinstance(entry.get("translation"), dict) else {}
    if tr.get("method"):
        return tr.get("lang")
    leaf = tr.get(field) if isinstance(tr.get(field), dict) else {}
    return leaf.get("lang")


def phrases_from_rows(rows: list) -> dict:
    phrases = {}
    for row in rows:
        title = row.get("title")
        rec = phrase_record(title, row.get("title_en"), translation_lang(row, "title"))
        if rec and title:
            phrases[title] = rec
        area = row.get("area_text")
        rec = phrase_record(area, row.get("purpose_en"), translation_lang(row, "purpose"))
        if rec and area:
            phrases.setdefault(area, rec)
        notes = split_note(row.get("notes"))
        notes_en = split_note(row.get("notes_en"))
        lang = translation_lang(row, "notes")
        for label in ("Theme", "Work"):
            original = notes.get(label)
            if not original:
                continue
            phrases[original] = phrase_record(original, notes_en.get(label), lang)
    return phrases


def index_sources(rows: list) -> list:
    counts = Counter(source_key(e) for e in rows)
    out = []
    for spec in SOURCE_META:
        item = dict(spec)
        item["entries"] = counts.get(spec["id"], 0)
        item["scheduler_ids"] = list(spec["scheduler_ids"])
        out.append(item)
    return out


def translation_markdown(rows: list) -> str:
    lines = [
        "# BSH and Ifremer translations",
        "",
        "Machine translations taken from the signed-off draft. `reviewed` is false. The original text is stored unchanged beside the English field. Vessel names, personal names, and institution names are not translated. This file is not produced by a language model at build time.",
        "",
        "Ifremer notes keep the short theme and the long description, as `Theme:` and `Work:` on separate lines.",
        "",
        "## Counts",
        "",
        "| Field | Rows |",
        "| --- | --- |",
        "| title_en | " + str(sum(1 for e in rows if e.get("title_en"))) + " |",
        "| notes_en | " + str(sum(1 for e in rows if e.get("notes_en"))) + " |",
        "| purpose_en | " + str(sum(1 for e in rows if e.get("purpose_en"))) + " |",
        "",
        "## Titles",
        "",
        "| Original | English |",
        "| --- | --- |",
    ]
    seen = {}
    for row in rows:
        if row.get("title") and row.get("title_en"):
            seen[row["title"]] = row["title_en"]
    for original in sorted(seen, key=lambda t: t.lower()):
        lines.append("| " + original.replace("|", "/") + " | " + seen[original].replace("|", "/") + " |")
    lines.extend([
        "",
        "Note pairs are stored on each row as `notes` and `notes_en`. They are not copied here a second time.",
        "",
    ])
    text = "\n".join(lines)
    if re.search("[\u2014\u2013]", text):
        raise ValueError("em or en dash in the translations review")
    return text


def preview_without_unreviewed(preview):
    """Compare ship previews aside from the machine-English flag."""
    if not isinstance(preview, dict):
        return preview
    out = {}
    for key, value in preview.items():
        if key in ("next", "recent") and isinstance(value, list):
            cleaned = []
            for row in value:
                if isinstance(row, dict):
                    cleaned.append({k: v for k, v in row.items() if k != "title_en_unreviewed"})
                else:
                    cleaned.append(row)
            out[key] = cleaned
        else:
            out[key] = value
    return out


def publish(root: Path, rows: list, today: date, check: bool) -> int:
    idx = S.directory_indexes(root)
    valid_ids = {v["id"] for v in idx["vessels"] if isinstance(v, dict) and v.get("id")}
    prepared = []
    problems = []
    for entry in rows:
        row, err = prepare_row(entry, today, valid_ids)
        if err or row is None:
            problems.append({"id": (entry or {}).get("id") if isinstance(entry, dict) else None, "error": err})
            continue
        prepared.append(row)
    if problems:
        print(json.dumps({"rejected": problems[:20], "n": len(problems)}, indent=2))
        print("bsh ifremer: rejected rows", file=sys.stderr)
        return S.EXIT_ERROR
    ids = [e["id"] for e in prepared]
    if len(ids) != len(set(ids)):
        print("bsh ifremer: duplicate ids", file=sys.stderr)
        return S.EXIT_ERROR

    existing_intl = load_year_entries(root, True)
    existing_us = load_year_entries(root, False)
    previous = [e for e in existing_intl if our_id(e)]
    others_intl = [e for e in existing_intl if not our_id(e)]
    kept, vanished = S.retain_missing_planned(previous, prepared)
    # retain_missing_planned may append old rows. Recompute nothing on those copies.
    hits = M.cross_source_pairs([e for e in kept if our_id(e)], others_intl + existing_us)
    if hits:
        print("bsh ifremer: cross-source overlaps kept and listed:", len(hits))

    by_year = Counter(S.year_of(e) for e in kept if our_id(e))
    by_source = Counter(source_key(e) for e in kept if our_id(e))
    summary = {
        "entries": sum(1 for e in kept if our_id(e)),
        "by_source": dict(by_source),
        "by_year": dict(sorted(by_year.items())),
        "by_kind": dict(Counter(e.get("entry_kind") for e in kept if our_id(e))),
        "spot-checked": sum(1 for e in kept if our_id(e) and e.get("confidence") == "spot-checked"),
        "shipyard": sum(1 for e in kept if our_id(e) and e.get("entry_kind") == "shipyard"),
        "vanished_kept": len(vanished),
        "as_of": today.isoformat(),
    }
    if check:
        print(json.dumps(summary, indent=2))
        old = root / STAGING
        if not old.exists():
            print("bsh ifremer: would write")
            return S.EXIT_CHANGED
        old_ids = {e.get("id") for e in (S.load_json(old).get("entries") or [])}
        new_ids = {e.get("id") for e in kept if our_id(e)}
        same = old_ids == new_ids
        print("bsh ifremer: no change" if same else "bsh ifremer: changed")
        return S.EXIT_NOCHANGE if same else S.EXIT_CHANGED

    sources = index_sources([e for e in kept if our_id(e)])
    staging = {
        "schema": S.SCHEMA,
        "source": SOURCE_ID,
        "note": (
            "BSH Fahrtplanung and Ifremer fleet calendars. "
            "Cruise dates are sea days (mobilization and demobilization are not part of the cruise span). "
            "Cruises, transits, maintenance, and shipyard periods are included. "
            "Idle in port and waiting rows are not included. "
            "Status is completed when the end date is before the import date, otherwise planned. "
            "Translations are machine translations from the signed-off draft, with reviewed false. "
            "A later snapshot must not delete a planned, tentative, or confirmed row that disappears: "
            "it stays, with status tentative, and is not cancelled."
        ),
        "as_of": today.isoformat(),
        "index_sources": sources,
        "counts": summary,
        "entries": [e for e in kept if our_id(e)],
    }
    phrases = {
        "schema": "rv-bsh-ifremer-phrases/1",
        "note": (
            "Machine translations taken from the signed-off draft. "
            "The importer does not call a language model. "
            "A string that is not in this file is left out of a later parse rather than translated again. "
            "Ship names, personal names, and institution names are not translated."
        ),
        "phrases": phrases_from_rows(staging["entries"]),
    }
    old_index_path = root / INTL_DIR / "index.json"
    old_index = json.loads(old_index_path.read_text(encoding="utf-8")) if old_index_path.exists() else {}
    as_of_text = old_index.get("preview_as_of")
    if isinstance(as_of_text, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", as_of_text):
        preview_day = date.fromisoformat(as_of_text)
    else:
        preview_day = today
    mfp_sources = [s for s in (old_index.get("sources") or []) if s.get("id") in ("eu", "csiro", "aims")]
    # Vanished BSH/Ifremer rows are already inside `kept`. Other sources stay as the same objects.
    combined, _intl_hits = M.merge_intl_entries(existing_intl, [e for e in kept if our_id(e)], ("bsh:", "ifremer:"))
    files = M.build_shards(combined, mfp_sources + sources, preview_day)
    new_index = json.loads(files[str(INTL_DIR / "index.json")])
    touched = {(e.get("asset") or {}).get("id") for e in kept if our_id(e)}
    drifted = []
    for vid, old in (old_index.get("ships") or {}).items():
        if vid in touched:
            continue
        if preview_without_unreviewed(new_index.get("ships", {}).get(vid)) != preview_without_unreviewed(old):
            drifted.append(vid)
    if drifted:
        print("bsh ifremer: MFP preview drift " + ", ".join(drifted[:8]), file=sys.stderr)
        return S.EXIT_ERROR

    S.write_json(root / STAGING, staging)
    S.write_json(root / PHRASES, phrases)
    S.write_json(root / REFRESH, {
        "schema": "rv-bsh-ifremer-refresh/1",
        "note": (
            "Planned, tentative, or confirmed rows missing from a later BSH or Ifremer snapshot stay, "
            "with status tentative, and are not cancelled. source.last_seen stays at the previous snapshot. "
            "Completed and already cancelled rows that leave a snapshot are not kept. "
            "The first import has no previous snapshot."
        ),
        "missing": vanished,
    })
    S.write_json(root / EXCLUDED, {
        "schema": "rv-bsh-ifremer-excluded/1",
        "note": EXCLUDED_NOTE,
        "counts": {
            "port_period": 1222,
            "standby": 411,
            "mob_demob_only": 35,
            "placeholder": 8,
            "span_mismatch": 5,
            "unknown_type": 1,
            "month_only": 0,
        },
    })
    review = translation_markdown(staging["entries"])
    old_review = (root / TRANSLATIONS).read_text(encoding="utf-8") if (root / TRANSLATIONS).exists() else ""
    marker = "## Cross-check"
    if marker in old_review and marker not in review:
        review = review.rstrip() + "\n" + old_review[old_review.index(marker):]
        if not review.endswith("\n"):
            review += "\n"
    (root / TRANSLATIONS).write_text(review, encoding="utf-8")
    M.write_shards(root, files)
    M.write_cross_source(root, hits, "import_schedule_bsh_ifremer.py")
    print(json.dumps(summary, indent=2))
    print("bsh ifremer wrote", summary["entries"], "entries")
    return 0


def rows_for_args(root: Path, args) -> list:
    today = date.fromisoformat(args.today) if args.today else S.today_utc()
    if args.fetch:
        import bsh_ifremer_fetch as F
        F.fetch_to(Path(args.fetch))
        args.offline = args.fetch
    if args.offline:
        work = Path(args.offline)
        bsh = PB.parse_dir(work)
        ifr = PI.parse_dir(work)
        (work / "parsed_bsh.json").write_text(json.dumps(bsh), encoding="utf-8")
        (work / "parsed_ifremer.json").write_text(json.dumps(ifr), encoding="utf-8")
        return B.run_build(root, work, today)
    if args.from_draft:
        return load_draft_rows(Path(args.from_draft))
    raise SystemExit("pass --from-draft DIR, --offline DIR, or --fetch DIR")


def self_test() -> int:
    checks = []

    def ok(name, pred, info=None):
        checks.append((name, bool(pred), info))
        print(("ok " if pred else "FAIL ") + name + ((" " + str(info)) if info and not pred else ""))

    ok("ended before today is completed", status_for("2026-12-09", date(2026, 12, 10)) == "completed")
    ok("end on today stays planned", status_for("2026-12-10", date(2026, 12, 10)) == "planned")
    ok("month only is not a day", PB.parse_period("Marz 2027")["issue"] == "month_only")
    ok("bsh full date", PB.parse_period("01.03.2027 - 10.03.2027")["start"] == "2027-03-01" and PB.parse_period("01.03.2027 - 10.03.2027")["end"] == "2027-03-10")
    ok("quay and waiting are not imported kinds", B.TYPE_KIND["Quai log"] == "port_period" and B.TYPE_KIND["Attente"] == "standby")
    ok("shipyard kind exists", "shipyard" in S.ENTRY_KINDS)
    sample = {
        "id": "bsh:test:1",
        "entry_kind": "cruise",
        "asset": {"type": "ship", "id": "MV-0046", "name_as_published": "Alkor"},
        "start": "2026-12-09",
        "end": "2026-12-09",
        "precision": "date",
        "tz": "UTC",
        "source": {"url": "https://www2.bsh.de/aktdat/dod/fahrtplanung/Alkor.htm", "type": "bsh-html", "retrieved": "2026-12-09T00:00:00Z", "ingest_method": "html"},
        "license_note": "No reuse terms stated by BSH; source credited with link",
        "status": "planned",
        "confidence": "parsed",
        "display": False,
        "hidden_reason": "dry_dock",
    }
    root = Path(S.ROOT)
    valid = {v["id"] for v in S.directory_indexes(root)["vessels"] if isinstance(v, dict)}
    row, err = prepare_row(sample, date(2026, 12, 10), valid)
    ok("display flag stripped and status recomputed", err is None and row and "display" not in row and row["status"] == "completed")
    kept, report = S.retain_missing_planned([dict(sample, id="bsh:gone", status="planned")], [])
    ok("vanished planned row stays tentative", kept and kept[0]["status"] == "tentative" and report and kept[0]["status"] != "cancelled")
    shipyard = dict(sample, id="ifremer:tethys-2:1:2019-01-02", entry_kind="shipyard", start="2019-01-02", end="2019-01-05")
    row_s, err_s = prepare_row(shipyard, date(2026, 12, 10), valid)
    ok("shipyard row is kept", err_s is None and row_s and row_s["entry_kind"] == "shipyard" and "display" not in row_s)
    other = dict(sample, id="mfp:eu:x", start="2026-12-01", end="2026-12-20")
    hits = overlaps_against([row], [other]) if row else ["missing"]
    ok("overlap is reported", hits and hits[0]["other_id"] == "mfp:eu:x")
    verified = json.loads((root / VERIFIED).read_text(encoding="utf-8"))["ids"] if (root / VERIFIED).exists() else []
    ok("verified list is twenty ids or not yet written", len(verified) in (0, 20))
    aliases = json.loads((root / "data/sources/schedules/bsh_ifremer_aliases.json").read_text(encoding="utf-8"))
    bad_alias = [a for a in aliases["ships"] if a.get("id") not in valid]
    ok("alias ids are in the directory", not bad_alias, bad_alias[:3])
    ok("no em dash in excluded note", "\u2014" not in EXCLUDED_NOTE and "\u2013" not in EXCLUDED_NOTE)
    manual = dict(sample, id="bsh:test:manual", confidence="manual")
    row_m, err_m = prepare_row(manual, date(2026, 12, 10), valid)
    ok("manual confidence is stored as spot-checked", err_m is None and row_m and row_m["confidence"] == "spot-checked")
    M.test_source_scope(ok)
    fails = [n for n, p, _ in checks if not p]
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return S.EXIT_ERROR
    print("self-test ok")
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import BSH and Ifremer research vessel schedules")
    parser.add_argument("--from-draft", metavar="DIR", help="signed-off draft_rows_YYYY.json directory")
    parser.add_argument("--offline", metavar="DIR", help="saved raw HTML directory (raw/ and manifest.json)")
    parser.add_argument("--fetch", metavar="DIR", help="download raw pages into DIR, then parse them")
    parser.add_argument("--today", help="YYYY-MM-DD used for completed versus planned")
    parser.add_argument("--check", action="store_true", help="diff only; do not write site data")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--root", default=str(S.ROOT))
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if not args.from_draft and not args.offline and not args.fetch:
        print("bsh ifremer: pass --from-draft, --offline, or --fetch", file=sys.stderr)
        return S.EXIT_ERROR
    root = Path(args.root)
    today = date.fromisoformat(args.today) if args.today else S.today_utc()
    try:
        rows = rows_for_args(root, args)
        return publish(root, rows, today, args.check)
    except Exception as exc:
        print("bsh ifremer import error:", exc, file=sys.stderr)
        return S.EXIT_ERROR


if __name__ == "__main__":
    raise SystemExit(main())
