#!/usr/bin/env python3
"""Parse saved BSH ship schedule pages into raw records. Stdlib only.

Imported by tools/import_schedule_bsh_ifremer.py. No network. Printed text is kept.
"""
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "raw"


def parse_dir(dest):
    """Parse saved bsh_*.htm in dest/raw using dest/manifest.json. No network."""
    global ROOT, RAW
    ROOT = Path(dest)
    RAW = ROOT / "raw"
    return _parse()

ROW_RE = re.compile(r"<TR VALIGN=\"middle\"[^>]*>(.*?)</TR>", re.S | re.I)
CELL_RE = re.compile(r"<TD[^>]*>(.*?)</TD>", re.S | re.I)
BR_RE = re.compile(r"<br\s*/?>", re.I)
TAG_RE = re.compile(r"<[^>]+>")
DATE_RE = re.compile(r"(\d{1,2})\.(\d{1,2})\.(\d{4})")


def cell_lines(cell: str) -> list:
    parts = BR_RE.split(cell)
    out = []
    for p in parts:
        t = html.unescape(TAG_RE.sub("", p)).replace("\xa0", " ")
        t = re.sub(r"\s+", " ", t).strip()
        if t:
            out.append(t)
    return out


def iso(d, m, y):
    d, m, y = int(d), int(m), int(y)
    if not (1 <= m <= 12 and 1 <= d <= 31):
        return None
    try:
        import datetime
        return datetime.date(y, m, d).isoformat()
    except ValueError:
        return None


def parse_period(text: str) -> dict:
    found = DATE_RE.findall(text)
    if len(found) == 2:
        s, e = iso(*found[0]), iso(*found[1])
        if s and e:
            return {"start": s, "end": e, "precision": "date", "issue": None}
        return {"start": None, "end": None, "precision": None, "issue": "invalid_date"}
    if len(found) == 1:
        s = iso(*found[0])
        if s:
            return {"start": s, "end": s, "precision": "date", "issue": "single_date"}
    if re.search(r"\b\d{1,2}\.\d{4}\b|[A-Za-z\u00e4\u00f6\u00fc]+\s+\d{4}", text):
        return {"start": None, "end": None, "precision": "month", "issue": "month_only"}
    return {"start": None, "end": None, "precision": None, "issue": "no_date"}


def tech(text: str) -> dict:
    t = re.sub(r"\s+", " ", text)
    pairs = re.findall(r"<th[^>]*>((?:(?!</th>).)*)</th>\s*<td[^>]*>((?:(?!</td>).)*)</td>", t, re.S | re.I)
    out = {}
    for a, b in pairs:
        key = html.unescape(TAG_RE.sub("", a)).replace("\xa0", " ").strip()
        val = html.unescape(TAG_RE.sub(" ", b)).replace("\xa0", " ")
        out[key] = re.sub(r"\s+", " ", val).strip()
    return out


def _parse():
    manifest = {m["file"]: m for m in json.load(open(ROOT / "manifest.json", encoding="utf-8")) if m.get("file")}
    records, pages = [], []
    for path in sorted(RAW.glob("bsh_*.htm")):
        meta = manifest.get(path.name, {})
        body = path.read_bytes()
        text = body.decode("latin-1")  # pages are served without a charset; the bytes are Latin-1/cp1252
        text = text.replace("\x80", "EUR")
        title = re.search(r"</acronym>\s*([^<\n]+)", text)
        ship_label = html.unescape(title.group(1)).strip() if title else path.stem[4:]
        t = tech(text)
        sched_org = next((v for k, v in t.items() if k.startswith("Einsatzplanung")), None)
        length = next((v for k, v in t.items() if k.startswith("L\u00e4nge")), None)
        callsign = next((v for k, v in t.items() if k.startswith("Rufzeichen")), None)
        gt = next((v for k, v in t.items() if k.startswith("Vermessung")), None)
        um = re.search(r"<!--\s*Update\s*-->\s*(\d{1,2})\.(\d{1,2})\.(\d{4})", text)
        doc_date = iso(um.group(1), um.group(2), um.group(3)) if um else None
        rows = ROW_RE.findall(text)
        pages.append({"file": path.name, "ship_label": ship_label, "url": meta.get("url"), "sha256": meta.get("sha256"),
                      "retrieved": meta.get("fetched_at"), "doc_date": doc_date, "rows": len(rows), "scheduling_org": sched_org,
                      "length": length, "callsign": callsign, "gross_tonnage": gt})
        for i, r in enumerate(rows):
            cells = CELL_RE.findall(r)
            if len(cells) < 7:
                records.append({"ship_page": path.stem[4:], "row_index": i, "issue": "short_row", "cells": [cell_lines(c) for c in cells]})
                continue
            c = [cell_lines(x) for x in cells[:7]]
            period_text = " ".join(c[1])
            rec = {
                "ship_page": path.stem[4:],
                "ship_label": ship_label,
                "row_index": i,
                "cruise_no": " ".join(c[0]),
                "period_raw": period_text,
                "area_raw": " ".join(c[2]) or None,
                "bbox_raw": " ".join(c[3]) or None,
                "topic_lines": c[4],
                "chief_lines": c[5],
                "ports_raw": " ".join(c[6]) or None,
                "source_url": meta.get("url"),
                "source_sha256": meta.get("sha256"),
                "retrieved": meta.get("fetched_at"),
            }
            rec.update(parse_period(period_text))
            records.append(rec)
    return {"pages": pages, "records": records}


def main():
    doc = _parse()
    json.dump(doc, open(ROOT / "parsed_bsh.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print("pages", len(doc["pages"]), "records", len(doc["records"]))


if __name__ == "__main__":
    main()
