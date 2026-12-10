#!/usr/bin/env python3
"""Parse saved Ifremer (French oceanographic fleet) calendar HTML into raw cruise records.

Inputs: raw/ifremer_<year>_bilan.html (yearly bilan files, 2018-2025) and
raw/ifremer_live_calendar.html (the calendar behind "Calendrier en cours"), plus manifest.json.
Only the "PLANNING NAVIRES" section is used: one calendar block per ship, one row per month,
and a tooltip per event that carries dates, type, chief of mission, organisation, ports and
description. The "PLANNING GENERAL" section is a pixel gantt without those fields and is not used.
Writes parsed_ifremer.json. Stdlib only. Printed text is kept as printed.
"""
import html
import json
import re
from collections import OrderedDict, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "raw"


def parse_dir(dest):
    """Parse saved Ifremer HTML in dest/raw. No network."""
    global ROOT, RAW
    ROOT = Path(dest)
    RAW = ROOT / "raw"
    return _parse()
MONTHS = {"janv.": 1, "f\u00e9vr": 2, "févr": 2, "mars": 3, "avr.": 4, "mai": 5, "juin": 6, "juil.": 7,
          "ao\u00fbt": 8, "août": 8, "sept.": 9, "oct.": 10, "nov.": 11, "d\u00e9c.": 12, "déc.": 12}
MONTHS_FR_LONG = {"janvier": 1, "f\u00e9vrier": 2, "mars": 3, "avril": 4, "mai": 5, "juin": 6, "juillet": 7,
                  "ao\u00fbt": 8, "septembre": 9, "octobre": 10, "novembre": 11, "d\u00e9cembre": 12}
TT_RE = re.compile(r'<div class="event[^"]*\btt\b[^"]*" style="([^"]*)" cruise="([^"]*)" tooltip-color="([^"]*)" tooltip="(.*?)"></div>', re.S)
ROW_SPLIT = re.compile(r'<div class="icell"[^>]*>')
PX_PER_DAY = 37.0


def decode(body: bytes, charset: str) -> str:
    try:
        return body.decode(charset)
    except UnicodeDecodeError:
        return body.decode("latin-1")


def clean(s: str) -> str:
    s = re.sub(r"<span[^>]*></span>", "", s)
    s = html.unescape(re.sub(r"<[^>]+>", " ", s)).replace("\xa0", " ")
    return re.sub(r"\s+", " ", s).strip()


def parse_tooltip(tp: str) -> dict:
    out = {}
    head = re.search(r"<center>(.*?)</center>", tp, re.S)
    hb = re.findall(r"<b>(.*?)</b>", head.group(1), re.S) if head else []
    out["title"] = clean(hb[0]) if hb else None
    out["subtitle"] = clean(hb[1]) if len(hb) > 1 and clean(hb[1]) else None
    dm = re.search(r"du (\d\d)/(\d\d) au (\d\d)/(\d\d)", tp)
    out["dates_printed"] = dm.group(0) if dm else None
    if dm:
        out["sd"], out["sm"], out["ed"], out["em"] = (int(x) for x in dm.groups())
    jm = re.search(r"(\d+) jours?", tp)
    out["jours"] = int(jm.group(1)) if jm else None
    um = re.search(r"<u>(.*?)</u>", tp, re.S)
    out["type_label"] = clean(um.group(1)) if um else None
    body = tp[head.end():] if head else tp
    fields = re.findall(r"<b>([^<]*?)\s*:\s*</b>(.*?)(?=<b>[^<]*:\s*</b>|$)", body, re.S)
    mob, demob, ports, other = [], [], [], {}
    ships = []
    for label, val in fields:
        label = clean(label)
        if label == "MOB":
            mob = [clean(x) for x in re.findall(r"<li class='task'>(.*?)</li>", val, re.S)]
        elif label == "DEMOB":
            demob = [clean(x) for x in re.findall(r"<li class='task'>(.*?)</li>", val, re.S)]
        elif label == "":
            ports.append(clean(val))
        elif label == "Navire":
            ships = [clean(x) for x in re.findall(r"<li[^>]*>(.*?)</li>", val, re.S)]
        elif label.startswith("Equipements"):
            other.setdefault("equipment", []).extend(clean(x) for x in re.findall(r"<li[^>]*>(.*?)</li>", val, re.S))
        else:
            other[label] = clean(val)
    out.update(mob=mob, demob=demob, unlabeled_ports=ports, ships_listed=ships,
               chief=other.get("Chef de mission"), organisation=other.get("Organisation"),
               thematique=other.get("Th\u00e9matique"), travaux=other.get("Travaux"),
               equipment=other.get("equipment", []))
    unknown = set(other) - {"Chef de mission", "Organisation", "Th\u00e9matique", "Travaux", "equipment"}
    out["unknown_labels"] = sorted(unknown)
    return out


def parse_file(path: Path, kind: str, manifest: dict) -> dict:
    meta = manifest.get(path.name, {})
    charset = "iso-8859-15" if "8859-15" in (meta.get("content_type") or "") else "cp1252"
    text = decode(path.read_bytes(), charset)
    doc = re.search(r"<h3>(\d{1,2}) (\w+) (\d{4})(?:&nbsp;)+\s*DFO ([^<]+)</h3>", text)
    doc_date = None
    dfo = None
    if doc:
        mo = MONTHS_FR_LONG.get(doc.group(2).lower())
        if mo:
            doc_date = "%04d-%02d-%02d" % (int(doc.group(3)), mo, int(doc.group(1)))
        dfo = doc.group(4).strip()
    i = text.find("PLANNING NAVIRES")
    sec = text[i:] if i >= 0 else ""
    blocks = re.split(r'<div class="cal"[^>]*>', sec)[1:]
    cruises = OrderedDict()
    ship_blocks = []
    for blk in blocks:
        h2 = re.search(r"<br>Programme (?:de|du|d')\s?([^<]+)</h2>", blk, re.S)
        if not h2:
            continue
        row_ship = clean(h2.group(1))
        n_events = 0
        ym = re.search(r'class="ycell">(\d{4})<', blk)
        block_year = int(ym.group(1)) if ym else None
        rows = ROW_SPLIT.split(blk)[1:]
        for r in rows:
            lab = re.match(r"([^<]+?)(?:<br>(\d{4}))?</div>", r)
            if not lab:
                continue
            mon = MONTHS.get(html.unescape(lab.group(1)).strip().lower())
            year = int(lab.group(2)) if lab.group(2) else block_year
            if mon is None:
                raise ValueError("unknown month label: " + lab.group(1))
            for st, cruise, color, tp in TT_RE.findall(r):
                n_events += 1
                left = float(re.search(r"left:(-?[\d.]+)", st).group(1))
                width = float(re.search(r"width:([\d.]+)", st).group(1))
                d1 = int(round((left + 1) / PX_PER_DAY)) + 1
                d2 = int(round((left + width + 2) / PX_PER_DAY))
                tip = parse_tooltip(tp)
                key = (row_ship, cruise, tip.get("dates_printed"), tip.get("title"), tip.get("type_label"))
                if key not in cruises:
                    rec = dict(tip)
                    rec.update(row_ship=row_ship, cruise_attr=cruise, color=color, pieces=[])
                    cruises[key] = rec
                rec = cruises[key]
                rec["pieces"].append({"year": year, "month": mon, "d1": d1, "d2": d2,
                                      "subtitle": tip.get("subtitle"),
                                      "mob": tip.get("mob"), "demob": tip.get("demob"),
                                      "ports": tip.get("unlabeled_ports")})
        ship_blocks.append({"ship": row_ship, "events": n_events})
    return {"file": path.name, "kind": kind, "url": meta.get("url"), "sha256": meta.get("sha256"),
            "retrieved": meta.get("fetched_at"), "doc_date": doc_date, "dfo_label": dfo,
            "charset": charset, "ship_blocks": ship_blocks, "cruises": list(cruises.values())}


def _parse():
    manifest = {m["file"]: m for m in json.load(open(ROOT / "manifest.json", encoding="utf-8")) if m.get("file")}
    files = []
    for p in sorted(RAW.glob("ifremer_20*_bilan.html")):
        files.append(parse_file(p, "bilan", manifest))
    live = RAW / "ifremer_live_calendar.html"
    if live.exists():
        files.append(parse_file(live, "live", manifest))
    return files


def main():
    files = _parse()
    json.dump(files, open(ROOT / "parsed_ifremer.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    for f in files:
        print(f["file"], f["doc_date"], f["dfo_label"], "ships", len(f["ship_blocks"]), "cruises", len(f["cruises"]))


if __name__ == "__main__":
    main()
