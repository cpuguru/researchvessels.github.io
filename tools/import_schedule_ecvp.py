#!/usr/bin/env python3
"""East Coast Van Pool PDF schedule importer.

The published Schedule CY / CY+1 files are Gantt-style PDFs. Text extraction is
not reliable, so this importer never invents entries. It fetches the listed PDF
URLs, stores cheap signals (ETag, Last-Modified, SHA-256, PDF dates) in
data/sources/schedule_state.json, and leaves entries empty with a TODO.

    python3 tools/import_schedule_ecvp.py
    python3 tools/import_schedule_ecvp.py --check
    python3 tools/import_schedule_ecvp.py --self-test
    python3 tools/import_schedule_ecvp.py --offline DIR

Offline DIR may contain Dry01SchCY.pdf and other *SchCY*.pdf files plus
ecvp.html / dry01.html. Stdlib only. Not a CI step.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from urllib.parse import urljoin

import schedules_lib as S

SOURCE_ID = "ecvp"
INDEX_URL = "https://marops.ceoe.udel.edu/UECVP/"
STAGING = Path("data/sources/schedules/ecvp_entries.json")
STATE = Path("data/sources/schedule_state.json")
TODO = (
    "East Coast Van Pool Schedule CY PDFs are Gantt charts; text extraction is "
    "not reliable. No entries were invented. Revisit when a structured source exists."
)

VAN_PAGES = (
    "https://marops.ceoe.udel.edu/UECVP/Dry01/Dry01.html",
    "https://marops.ceoe.udel.edu/UECVP/Dry02/Dry02.html",
    "https://marops.ceoe.udel.edu/UECVP/14ftGeneralPurpose03/14ftGeneralPurpose03.html",
    "https://marops.ceoe.udel.edu/UECVP/Wet01/Wet01.html",
    "https://marops.ceoe.udel.edu/UECVP/Isotope01/Isotope01.html",
    "https://marops.ceoe.udel.edu/UECVP/Isotope02/Isotope02.html",
    "https://marops.ceoe.udel.edu/UECVP/Isotope03/Isotope03.html",
    "https://marops.ceoe.udel.edu/UECVP/10ftIsotope04/10ftIsotope04.html",
    "https://marops.ceoe.udel.edu/UECVP/Cold01/Cold01.html",
    "https://marops.ceoe.udel.edu/UECVP/Cold02/Cold02.html",
    "https://marops.ceoe.udel.edu/UECVP/clean01/Clean01.html",
    "https://marops.ceoe.udel.edu/UECVP/clean02/Clean02.html",
    "https://marops.ceoe.udel.edu/UECVP/AUV01/AUV01.html",
)

HREF_RE = re.compile(r'href=["\']([^"\']+\.pdf)["\']', re.I)


def pdf_hrefs(html: str, base: str) -> list:
    out = []
    for href in HREF_RE.findall(html or ""):
        low = href.lower()
        if "schcy" not in low and "schedule" not in low:
            continue
        out.append(urljoin(base, href))
    return sorted(set(out))


def stored_entries(root: Path) -> list:
    path = root / STAGING
    if not path.exists():
        return []
    return list((S.load_json(path).get("entries") or []))


def collect_offline(folder: Path):
    pdfs = []
    pages = []
    for html_name, url in (("ecvp.html", INDEX_URL), ("dry01.html", VAN_PAGES[0])):
        path = folder / html_name
        if path.exists():
            fetched = S.fake_fetch(path, url)
            pages.append(fetched)
            pdfs.extend(pdf_hrefs(fetched["body"].decode("utf-8", "replace"), url))
    local_pdfs = sorted(folder.glob("*SchCY*.pdf")) + sorted(folder.glob("*SchCy*.pdf"))
    fetched_pdfs = []
    for path in local_pdfs:
        url = "https://marops.ceoe.udel.edu/UECVP/Dry01/" + path.name
        for known in pdfs:
            if known.rsplit("/", 1)[-1].lower() == path.name.lower():
                url = known
                break
        got = S.fake_fetch(path, url)
        fetched_pdfs.append(got)
    if not fetched_pdfs and pdfs:
        for url in pdfs:
            fetched_pdfs.append(
                {
                    "url": url,
                    "status": 0,
                    "body": b"",
                    "headers": {},
                    "sha256": None,
                    "etag": None,
                    "last_modified": None,
                    "bytes": 0,
                    "retrieved": S.now_iso(),
                    "unreachable": True,
                }
            )
    return pages, fetched_pdfs, pdfs


def collect_live():
    pages = []
    pdf_urls = []
    try:
        index = S.fetch_url(INDEX_URL)
        pages.append(index)
        pdf_urls.extend(pdf_hrefs(index["body"].decode("utf-8", "replace"), INDEX_URL))
    except Exception:
        index = None
    for url in VAN_PAGES:
        try:
            page = S.fetch_url(url)
            pages.append(page)
            pdf_urls.extend(pdf_hrefs(page["body"].decode("utf-8", "replace"), url))
        except Exception:
            continue
    pdf_urls = sorted(set(pdf_urls))
    fetched_pdfs = []
    unreachable = []
    for url in pdf_urls:
        try:
            fetched_pdfs.append(S.fetch_url(url))
        except Exception as exc:
            unreachable.append({"url": url, "error": str(exc)})
            fetched_pdfs.append(
                {
                    "url": url,
                    "status": 0,
                    "body": b"",
                    "headers": {},
                    "sha256": None,
                    "etag": None,
                    "last_modified": None,
                    "bytes": 0,
                    "retrieved": S.now_iso(),
                    "unreachable": True,
                }
            )
    return pages, fetched_pdfs, pdf_urls, unreachable


def combined_signal(pdfs: list) -> dict:
    parts = []
    for item in pdfs:
        parts.append((item.get("url") or "") + ":" + str(item.get("sha256") or "") + ":" + str(item.get("bytes") or 0))
    blob = "\n".join(parts).encode("utf-8")
    return {
        "url": INDEX_URL,
        "sha256": S.sha256_bytes(blob),
        "pdfs": [S.source_signal(p) for p in pdfs],
        "retrieved": S.now_iso(),
        "bytes": sum(p.get("bytes") or 0 for p in pdfs),
    }


def cheap_all(stored: dict | None, pdfs: list) -> bool:
    if not stored:
        return False
    by_url = {row.get("url"): row for row in (stored.get("pdfs") or []) if isinstance(row, dict)}
    if not pdfs:
        return False
    for item in pdfs:
        prev = by_url.get(item.get("url"))
        if not S.cheap_unchanged(prev, item):
            return False
    return True


def run(root: Path, offline: Path | None, check: bool) -> int:
    unreachable = []
    if offline:
        pages, pdfs, listed = collect_offline(offline)
    else:
        pages, pdfs, listed, unreachable = collect_live()
    state = S.load_state(root / STATE)
    cheap = cheap_all(state["sources"].get(SOURCE_ID), pdfs)
    old = stored_entries(root)
    sample = pdfs[0] if pdfs else (pages[0] if pages else {"retrieved": S.now_iso(), "url": INDEX_URL, "sha256": None, "bytes": 0})
    if check and cheap:
        S.print_check_report(SOURCE_ID, sample, True, {"counts": {"added": 0, "changed": 0, "removed": 0, "removed_future": 0, "old": len(old), "new": len(old)}})
        return S.EXIT_NOCHANGE
    # Never invent rows from Gantt PDFs. A real import still cancels any
    # previously stored future rows rather than deleting them.
    new_entries = []
    if not check:
        entries = S.apply_removed_future(old, new_entries)
    else:
        entries = new_entries
    diff = S.diff_entries(old, entries)
    pdf_meta = []
    for item in pdfs:
        meta = S.source_signal(item)
        if item.get("unreachable"):
            meta["unreachable"] = True
        pdf_meta.append(meta)
    extra = {
        "todo": TODO,
        "pdfs": pdf_meta,
        "listed_urls": listed,
        "unreachable": unreachable,
        "counts": {
            "pdfs": len(pdfs),
            "entries": len(entries),
            "added": diff["counts"]["added"],
            "changed": diff["counts"]["changed"],
            "removed": diff["counts"]["removed"],
        },
    }
    if check:
        S.print_check_report(SOURCE_ID, sample, False, diff, extra)
        return S.EXIT_CHANGED if S.diff_changed(diff) else S.EXIT_NOCHANGE
    doc = {
        "schema": S.SCHEMA,
        "source": SOURCE_ID,
        "retrieved": sample.get("retrieved"),
        "license_note": S.ECVP_LICENSE_NOTE,
        "todo": TODO,
        "pdfs": pdf_meta,
        "listed_urls": listed,
        "unreachable": unreachable,
        "unmatched": [],
        "entries": [S.compact_entry(e) for e in entries],
    }
    S.write_json(root / STAGING, doc)
    state = S.load_state(root / STATE)
    state["sources"][SOURCE_ID] = combined_signal(pdfs)
    S.write_json(root / STATE, state)
    print("ecvp stored", len(pdfs), "pdf signals; 0 invented entries")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Record East Coast Van Pool PDF schedule signals")
    S.add_common_args(parser)
    args = parser.parse_args(argv)
    if args.self_test:
        return S.self_test()
    try:
        return run(Path(args.root), Path(args.offline) if args.offline else None, args.check)
    except Exception as exc:
        print("ecvp import error:", exc, file=sys.stderr)
        return S.EXIT_ERROR


if __name__ == "__main__":
    raise SystemExit(main())
