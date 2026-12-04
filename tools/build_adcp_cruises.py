#!/usr/bin/env python3
"""Build data/adcp_cruises.json from the public JASADCP inventory and R2R UHDAS filesets.

JASADCP science-ready products (through the inventory dated 2020-10-27):
  https://uhslc.soest.hawaii.edu/sadcp/INVNTORY/total.html
  per sonar-cruise page: https://uhslc.soest.hawaii.edu/sadcp/DATABASE/{SAC_ID}.html

R2R filesets, device type adcp, then kept only when format_id is 100036
("DAS: UHDAS ADCP"):
  https://service.rvdata.us/api/fileset/?device_type=adcp
fileset_search/?device_type=adcp returns HTTP 422 on the public API, so this
uses the documented fileset query instead. No data files are downloaded or
hosted. UH CODAS pages are not recorded.

Join key: casefold, drop a sonar suffix (:OS150NB and the same shape), drop a
trailing _legN. Anything that does not match after that is left out. NOAA
cruise ids are not matched to R2R by ship or date.

When the pretty JSON would exceed about 2 MB, the file keeps only cruise ids
the site already lists (R2R cruise tables, NOAA expedition rows, imported
track cruise ids).

    python3 tools/build_adcp_cruises.py
    python3 tools/build_adcp_cruises.py --self-test

Standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_JSON = ROOT / "data" / "adcp_cruises.json"
OUT_JS = ROOT / "data" / "adcp_cruises.js"
INV_URL = "https://uhslc.soest.hawaii.edu/sadcp/INVNTORY/total.html"
JASADCP_PAGE = "https://uhslc.soest.hawaii.edu/sadcp/DATABASE/{sac}.html"
R2R_FILESET_URL = "https://service.rvdata.us/api/fileset/?device_type=adcp"
R2R_CRUISE_PAGE = "https://www.rvdata.us/search/cruise/"
R2R_FILE_PREFIX = "https://service.rvdata.us/data/cruise/"
UHDAS_FORMAT_ID = 100036
UHDAS_FORMAT_NAME = "DAS: UHDAS ADCP"
DOI = "10.25921/g961-ya97"
CITATION = (
    "JASADCP data: Caldwell, Firing, Hummon (2001), NCEI DOI "
    + DOI
    + ", CC0."
)
UA = "researchvessels-data-batch/1.0 (ships@oceandata.org)"
MAX_BYTES = 2_000_000
SONAR_RE = re.compile(r"^[A-Za-z]{2,4}\d{2,4}[A-Za-z]{0,4}$")
LEG_RE = re.compile(r"_leg\d+$")
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.+/-]{0,40}$")
SAC_RE = re.compile(r"^\d{4,8}$")
TR_RE = re.compile(r"<TR>(.*?)</TR>", re.I | re.S)
TD_RE = re.compile(r"<TD>(.*?)</TD>", re.I | re.S)
TAG_RE = re.compile(r"<[^>]+>")
CTRL_RE = re.compile(r"[\x00-\x1f]")
SKIPPED = (
    "Post-2020 JASADCP holdings in NCEI collection DOI 10.25921/g961-ya97 "
    "(accession pages https://www.ncei.noaa.gov/archive/accession/{id}, "
    "holdings to 2026) are not linked per cruise. The collection page lists "
    "accession numbers without cruise ids, and the accession landing pages "
    "did not return a cruise id in a form that can be joined without guessing. "
    "UH CODAS pages are not linked. R2R filesets that are not format 100036 "
    "are not linked."
)


def fetch(url: str, timeout: int = 180) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def cell_text(html: str) -> str:
    text = TAG_RE.sub(" ", html)
    return re.sub(r"\s+", " ", text).strip()


def split_inventory_cruise(raw: str) -> tuple[str, str]:
    """Return (cruise id, sonar) from one inventory CRUISE cell.

    The cell is the cruise id, then an optional :SONAR token, then a project
    note that the inventory often truncates. The sonar is only the token that
    matches a model code. The project note is not part of the id.
    """
    text = re.sub(r"\s+", " ", raw).strip()
    if not text:
        return "", ""
    if ":" in text:
        left, right = text.split(":", 1)
        tok = right.strip().split(" ", 1)[0].rstrip(",")
        if SONAR_RE.fullmatch(tok):
            return left.strip(), tok.upper()
    return text.split(" ", 1)[0].strip(), ""


def norm_cruise_id(raw: str) -> str:
    """Casefold, drop a sonar suffix, drop a trailing _legN. No other edits."""
    s = CTRL_RE.sub("", str(raw or "")).strip().casefold()
    if ":" in s:
        left, right = s.split(":", 1)
        tok = right.strip().split(" ", 1)[0].rstrip(",")
        if SONAR_RE.fullmatch(tok):
            s = left.strip()
    s = LEG_RE.sub("", s)
    return s


def parse_inventory(html: str) -> tuple[dict[str, dict], str]:
    """Map normalized cruise id to sac ids, sonars, and page URLs."""
    cruises: dict[str, dict] = {}
    latest = ""
    rows = 0
    for tr in TR_RE.findall(html):
        tds = TD_RE.findall(tr)
        if len(tds) < 7:
            continue
        sac = cell_text(tds[0])
        end = cell_text(tds[3]) if len(tds) > 3 else ""
        cruise_cell = cell_text(tds[6])
        if not SAC_RE.fullmatch(sac):
            continue
        cruise, sonar = split_inventory_cruise(cruise_cell)
        if not ID_RE.fullmatch(cruise):
            continue
        key = norm_cruise_id(cruise)
        if not key or key != norm_cruise_id(key):
            continue
        rows += 1
        if len(end) >= 10 and end > latest:
            latest = end
        rec = cruises.setdefault(key, {"items": []})
        url = JASADCP_PAGE.format(sac=sac)
        item = (sac, sonar, url)
        if item not in rec["items"]:
            rec["items"].append(item)
    for rec in cruises.values():
        rec["items"].sort()
    return cruises, latest if latest else "2020/10/27"


def uhdas_filesets(payload: dict) -> dict[str, dict]:
    """Map normalized cruise id to one UHDAS fileset. Ambiguous keys are dropped."""
    grouped: dict[str, list[dict]] = {}
    data = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(data, list):
        raise SystemExit("R2R fileset response has no data list")
    for row in data:
        if not isinstance(row, dict):
            continue
        if row.get("format_id") != UHDAS_FORMAT_ID:
            continue
        if str(row.get("format_name") or "") != UHDAS_FORMAT_NAME:
            continue
        if str(row.get("device_type") or "").lower() != "adcp":
            continue
        cid = str(row.get("cruise_id") or "").strip()
        if not ID_RE.fullmatch(cid):
            continue
        key = norm_cruise_id(cid)
        if not key:
            continue
        grouped.setdefault(key, []).append(row)
    out: dict[str, dict] = {}
    for key, rows in grouped.items():
        originals = {str(r.get("cruise_id")).strip() for r in rows}
        folded = {norm_cruise_id(c) for c in originals}
        # Same key from ids that are not the same cruise after case fold only.
        if len({c.casefold() for c in originals}) > 1 or folded != {key}:
            continue
        served_rows = [r for r in rows if r.get("served_from_r2r") is True and file_url(r)]
        chosen = served_rows[0] if served_rows else rows[0]
        cid = str(chosen.get("cruise_id")).strip()
        served = bool(served_rows)
        url = file_url(chosen) if served else cruise_page(cid)
        if not url:
            continue
        out[key] = {"r2r_url": url, "served": served, "cruise_id": cid}
    return out


def file_url(row: dict) -> str:
    url = str(row.get("download_url") or "").strip()
    if url.startswith(R2R_FILE_PREFIX) and " " not in url and url.startswith("https://"):
        return url
    return ""


def cruise_page(cruise_id: str) -> str:
    return R2R_CRUISE_PAGE + urllib.parse.quote(cruise_id, safe="")


def assemble(jas: dict[str, dict], r2r: dict[str, dict], keep: set[str] | None) -> dict:
    keys = set(jas) | set(r2r)
    if keep is not None:
        keys &= keep
    cruises = {}
    for key in sorted(keys):
        rec: dict = {}
        src = jas.get(key)
        if src and src["items"]:
            rec["sac_ids"] = [a for a, _s, _u in src["items"]]
            rec["sonar"] = [s for _a, s, _u in src["items"]]
            rec["jasadcp_url"] = [u for _a, _s, u in src["items"]]
        uh = r2r.get(key)
        if uh:
            rec["r2r_url"] = uh["r2r_url"]
            rec["served"] = uh["served"] is True
        if rec:
            cruises[key] = rec
    return cruises


def site_cruise_ids() -> set[str]:
    """Normalized cruise ids the site already lists with an R2R or NCEI link."""
    found: set[str] = set()

    def add(raw: str) -> None:
        if not raw or not str(raw).strip():
            return
        key = norm_cruise_id(raw)
        if key:
            found.add(key)

    r2r_path = ROOT / "data" / "r2r.js"
    if r2r_path.is_file():
        raw = r2r_path.read_text(encoding="utf-8")
        data = json.loads(raw[raw.index("{") :].rstrip().rstrip(";"))
        for vessel in (data.get("vessels") or {}).values():
            fields = vessel.get("crf") or []
            if "id" not in fields:
                continue
            idx = fields.index("id")
            for row in vessel.get("cr") or []:
                if isinstance(row, list) and len(row) > idx:
                    add(row[idx])
    for path in (ROOT / "data").glob("expeditions_*.js"):
        text = path.read_text(encoding="utf-8", errors="replace")
        start = text.find("{")
        end = text.rfind("}")
        if start < 0 or end <= start:
            continue
        try:
            doc = json.loads(text[start : end + 1])
        except json.JSONDecodeError:
            continue
        fields = doc.get("fields") or []
        rows = doc.get("rows") or []
        id_i = fields.index("id") if "id" in fields else 0
        r2r_i = fields.index("r2r") if "r2r" in fields else None
        for row in rows:
            if not isinstance(row, list):
                continue
            if len(row) > id_i:
                add(row[id_i])
            if r2r_i is not None and len(row) > r2r_i:
                add(row[r2r_i])
    for path in (ROOT / "data").glob("tracks_*.js"):
        text = path.read_text(encoding="utf-8", errors="replace")
        for m in re.finditer(r'"cruise_id":"([^"]+)"', text):
            add(m.group(1))
    return found


def document(cruises: dict, as_of: str, inventory_through: str, restricted: bool) -> dict:
    note = (
        "Keyed by cruise id after case folding, stripping a JASADCP sonar suffix "
        "(for example :OS150NB), and stripping a trailing _legN. Ids that still "
        "differ are omitted. sonar is empty when the inventory cruise cell has no "
        "sonar code. r2r_url is the fileset URL only when served is true. Otherwise "
        "it is the R2R cruise page for the UHDAS raw fileset entry and is not a "
        "download. Inventory end dates run through " + inventory_through.replace("-", "/")
        + "."
    )
    if restricted:
        note += (
            " This file lists only cruise ids the site already shows with an R2R "
            "or NCEI link, because the full join exceeded 2 MB."
        )
    return {
        "schema": "rv-adcp-cruises/1",
        "as_of": as_of,
        "license": "CC0",
        "citation": CITATION,
        "doi": DOI,
        "jasadcp_inventory": INV_URL,
        "r2r_api": R2R_FILESET_URL,
        "r2r_format_id": UHDAS_FORMAT_ID,
        "r2r_format_name": UHDAS_FORMAT_NAME,
        "note": note,
        "skipped": SKIPPED,
        "restricted_to_listed_cruises": restricted,
        "cruises": cruises,
    }


def render(doc: dict) -> tuple[str, str]:
    body = json.dumps(doc, indent=1, ensure_ascii=True, sort_keys=True)
    body += "\n"
    js = (
        "/* Generated from data/adcp_cruises.json by tools/build_adcp_cruises.py. "
        "JASADCP science-ready products and R2R UHDAS raw fileset entries. */\n"
        "window.RV_ADCP_CRUISES=" + json.dumps(doc, ensure_ascii=True, sort_keys=True, separators=(",", ":")) + ";\n"
    )
    return body, js


def write_out(doc: dict) -> tuple[int, int]:
    body, js = render(doc)
    if "\u2014" in body or "\u2013" in body or "\u2014" in js or "\u2013" in js:
        raise SystemExit("refusing to write dash characters")
    OUT_JSON.write_text(body, encoding="utf-8")
    OUT_JS.write_text(js, encoding="utf-8")
    return len(body.encode("utf-8")), len(js.encode("utf-8"))


def counts(cruises: dict) -> dict:
    jas = r2r = served = unserved = both = 0
    for rec in cruises.values():
        has_j = bool(rec.get("jasadcp_url"))
        has_r = bool(rec.get("r2r_url"))
        if has_j:
            jas += 1
        if has_r:
            r2r += 1
            if rec.get("served") is True:
                served += 1
            else:
                unserved += 1
        if has_j and has_r:
            both += 1
    return {"cruises": len(cruises), "jasadcp": jas, "r2r": r2r, "served": served, "not_served": unserved, "both": both}


def build(inventory_html: str, fileset_payload: dict, as_of: str) -> tuple[dict, dict]:
    jas, through = parse_inventory(inventory_html)
    r2r = uhdas_filesets(fileset_payload)
    full = assemble(jas, r2r, None)
    doc = document(full, as_of, through.replace("/", "-") if "/" in through else through, False)
    body, _js = render(doc)
    restricted = False
    if len(body.encode("utf-8")) > MAX_BYTES:
        keep = site_cruise_ids()
        full = assemble(jas, r2r, keep)
        doc = document(full, as_of, through.replace("/", "-") if "/" in through else through, True)
        restricted = True
    stats = counts(doc["cruises"])
    stats["inventory_rows_joined"] = sum(len(v["items"]) for v in jas.values())
    stats["inventory_cruises"] = len(jas)
    stats["r2r_uhdas_cruises"] = len(r2r)
    stats["restricted"] = restricted
    listed = site_cruise_ids()
    shown = {k: doc["cruises"][k] for k in doc["cruises"] if k in listed}
    stats["listed_on_site"] = counts(shown)
    return doc, stats


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build data/adcp_cruises.json")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--inventory", type=Path, help="saved inventory HTML, skip the network fetch")
    parser.add_argument("--fileset", type=Path, help="saved fileset JSON, skip the network fetch")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    as_of = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    html = args.inventory.read_text(encoding="utf-8", errors="replace") if args.inventory else fetch(INV_URL).decode("utf-8", "replace")
    if args.fileset:
        payload = json.loads(args.fileset.read_text(encoding="utf-8"))
    else:
        payload = json.loads(fetch(R2R_FILESET_URL).decode("utf-8"))
    doc, stats = build(html, payload, as_of)
    jb, jsb = write_out(doc)
    print(json.dumps({"json_bytes": jb, "js_bytes": jsb, **stats}, indent=1, sort_keys=True))
    return 0


FIXTURE_HTML = """
<TABLE>
<TR><TH>SAC_ID</TH><TH>PLATFORM</TH><TH>START_DATE</TH><TH>END_DATE</TH><TH>LON</TH><TH>LAT</TH><TH>CRUISE</TH><TH>PI</TH></TR>
<TR><TD><A HREF="../DATABASE/02336.html">02336</A></TD><TD>HEALY</TD><TD>2017/07/21</TD><TD>2017/08/12</TD><TD>x</TD><TD>y</TD><TD>HLY1701:OS150NB</TD><TD>J</TD></TR>
<TR><TD><A HREF="../DATABASE/02337.html">02337</A></TD><TD>HEALY</TD><TD>2017/07/21</TD><TD>2017/08/12</TD><TD>x</TD><TD>y</TD><TD>HLY1701:OS75NB</TD><TD>J</TD></TR>
<TR><TD><A HREF="../DATABASE/01081.html">01081</A></TD><TD>RON BROWN</TD><TD>2008/01/21</TD><TD>2008/02/22</TD><TD>x</TD><TD>y</TD><TD>RB0801:OS75BB P18S_2008:OS75B</TD><TD>E</TD></TR>
<TR><TD><A HREF="../DATABASE/01966.html">01966</A></TD><TD>RON BROWN</TD><TD>2012/01/01</TD><TD>2012/02/01</TD><TD>x</TD><TD>y</TD><TD>RB1203</TD><TD>E</TD></TR>
<TR><TD><A HREF="../DATABASE/00013.html">00013</A></TD><TD>KNORR</TD><TD>1992/10/06</TD><TD>1992/11/26</TD><TD>x</TD><TD>y</TD><TD>KN9210 P16A,P17A</TD><TD>E</TD></TR>
<TR><TD><A HREF="../DATABASE/03001.html">03001</A></TD><TD>X</TD><TD>2019/01/01</TD><TD>2019/01/02</TD><TD>x</TD><TD>y</TD><TD>FOO_leg2:WH300</TD><TD>E</TD></TR>
<TR><TD><A HREF="../DATABASE/03002.html">03002</A></TD><TD>X</TD><TD>2019/01/01</TD><TD>2019/01/02</TD><TD>x</TD><TD>y</TD><TD>RB0901, AB0904:OS75NB</TD><TD>E</TD></TR>
</TABLE>
"""


def self_test() -> int:
    assert norm_cruise_id("HLY1701:OS150NB") == "hly1701"
    assert norm_cruise_id("hly1701_leg2") == "hly1701"
    assert norm_cruise_id("HLY1701_leg2:OS75NB") == "hly1701"
    assert norm_cruise_id("AT21-04") == "at21-04"
    assert norm_cruise_id("AT21-04") != norm_cruise_id("AT21-05")
    assert norm_cruise_id("RB0901") != norm_cruise_id("RB0901, AB0904")
    assert norm_cruise_id("EX1202L1") == "ex1202l1"
    assert norm_cruise_id("EX1202L1") != norm_cruise_id("EX1202")
    cruise, sonar = split_inventory_cruise("RB0801:OS75BB P18S_2008:OS75B")
    assert cruise == "RB0801" and sonar == "OS75BB", (cruise, sonar)
    cruise, sonar = split_inventory_cruise("KN9210 P16A,P17A")
    assert cruise == "KN9210" and sonar == ""
    cruise, sonar = split_inventory_cruise("HLY1701:OS150NB")
    assert cruise == "HLY1701" and sonar == "OS150NB"

    jas, _through = parse_inventory(FIXTURE_HTML)
    assert "hly1701" in jas and [a for a, _s, _u in jas["hly1701"]["items"]] == ["02336", "02337"]
    assert [s for _a, s, _u in jas["hly1701"]["items"]] == ["OS150NB", "OS75NB"]
    assert "rb0901" not in jas
    # "RB0901, AB0904" is one published cell, not the cruise id RB0901, and it is not a single id.
    assert norm_cruise_id("RB0901, AB0904") not in jas
    assert "foo" in jas and "foo_leg2" not in jas

    payload = {"data": [
        {"cruise_id": "HLY1701", "format_id": 100036, "format_name": UHDAS_FORMAT_NAME,
         "device_type": "adcp", "served_from_r2r": False,
         "download_url": "https://service.rvdata.us/data/cruise/HLY1701/fileset/129048"},
        {"cruise_id": "AR100", "format_id": 100036, "format_name": UHDAS_FORMAT_NAME,
         "device_type": "adcp", "served_from_r2r": True,
         "download_url": "https://service.rvdata.us/data/cruise/AR100/fileset/171348"},
        {"cruise_id": "AT15-05", "format_id": 100044, "format_name": "RDI VmDas",
         "device_type": "adcp", "served_from_r2r": True,
         "download_url": "https://service.rvdata.us/data/cruise/AT15-05/fileset/1"},
        {"cruise_id": "NOPE", "format_id": 100036, "format_name": UHDAS_FORMAT_NAME,
         "device_type": "adcp", "served_from_r2r": False, "download_url": "javascript:alert(1)"},
        {"cruise_id": "FOO_leg2", "format_id": 100036, "format_name": UHDAS_FORMAT_NAME,
         "device_type": "adcp", "served_from_r2r": False, "download_url": None},
    ]}
    r2r = uhdas_filesets(payload)
    assert "at15-05" not in r2r  # not format 100036
    assert r2r["hly1701"]["served"] is False
    assert r2r["hly1701"]["r2r_url"] == "https://www.rvdata.us/search/cruise/HLY1701"
    assert "fileset" not in r2r["hly1701"]["r2r_url"]
    assert r2r["ar100"]["served"] is True
    assert r2r["ar100"]["r2r_url"].endswith("/fileset/171348")
    assert r2r["nope"]["r2r_url"] == "https://www.rvdata.us/search/cruise/NOPE"
    assert r2r["foo"]["r2r_url"] == "https://www.rvdata.us/search/cruise/FOO_leg2"
    doc = document(assemble(jas, r2r, None), "2026-12-04", "2019-01-02", False)
    blob = json.dumps(doc)
    assert "\u2014" not in blob and "\u2013" not in blob
    assert "codas" not in json.dumps(doc["cruises"]).lower()
    assert "javascript:" not in blob
    assert doc["cruises"]["hly1701"]["sac_ids"] == ["02336", "02337"]
    assert doc["cruises"]["hly1701"]["served"] is False
    assert doc["citation"] == CITATION
    # A site id that is not an exact normalized match stays out of a restricted file.
    kept = assemble(jas, r2r, {"hly1701"})
    assert set(kept) == {"hly1701"}
    print("build_adcp_cruises self-test ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
