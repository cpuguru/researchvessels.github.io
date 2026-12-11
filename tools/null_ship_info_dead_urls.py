#!/usr/bin/env python3
"""Option (a) for dead URLs in the legacy ship_info download.

Reads data/review/linkcheck_2026-12-10.tsv (section L). By default this is a
dry run: it prints how many url_ship, url_schedule, and url_operator fields
would be cleared, and it does not write ship_info.json or ship_info.xml.

    python3 tools/null_ship_info_dead_urls.py
    python3 tools/null_ship_info_dead_urls.py --self-test

--apply writes option (a). Each matching field is removed. The old URL is kept
on the same record under url_status, which no page renders (ship_info.html is
a redirect stub). This PR does not run --apply. The current ship_info.xsd does
not declare url_status, so an applied file would need a schema decision before
it could validate.

--strip-parked is the item-2 edit, not option (a). It removes URL fields whose
host is rf-bremen.com, starlineinc.com, or globec.org, and it clears the same
hosts in data/r2r.js project_url. It does not add url_status. The removed
values are printed. Email addresses on other hosts are left as they are.

Stdlib only. Ship_info JSON is rewritten with the same tab indent the file
already uses. XML edits drop only the matching url_* element lines.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
JSON_PATH = ROOT / "ship_info.json"
XML_PATH = ROOT / "ship_info.xml"
TSV_PATH = ROOT / "data" / "review" / "linkcheck_2026-12-10.tsv"
WAYBACK_PATH = ROOT / "data" / "review" / "wayback_dead_domains_2026-12-10.json"
R2R_JS = ROOT / "data" / "r2r.js"
URL_FIELDS = ("url_ship", "url_schedule", "url_operator")
PARKED_HOSTS = ("rf-bremen.com", "starlineinc.com", "globec.org")
CHECKED = "2026-12-10"


def host_of(url: str) -> str:
    host = (urlparse(url).hostname or "").lower().rstrip(".")
    if host.startswith("www."):
        host = host[4:]
    return host


def parked(url: str) -> bool:
    host = host_of(url)
    return any(host == item or host.endswith("." + item) for item in PARKED_HOSTS)


def load_tsv(path: Path) -> list[dict]:
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 3:
            continue
        if parts[0] == "section":
            continue
        rows.append({
            "section": parts[0],
            "status": parts[1],
            "url": parts[2],
            "sources": parts[3] if len(parts) > 3 else "",
        })
    return rows


def legacy_rows(rows: list[dict]) -> list[dict]:
    return [row for row in rows if row["section"] == "L"]


def load_ships(text: str) -> list[dict]:
    return json.loads(text)["dataroot"]["ship_info"]


def status_for(url: str, dead: dict[str, str]) -> str:
    """Match the checked URL, including a stored URL that only adds a fragment."""
    if url in dead:
        return dead[url]
    bare = url.split("#", 1)[0]
    if bare != url and bare in dead:
        return dead[bare]
    return ""


def option_a_plan(ships: list[dict], dead: dict[str, str]) -> dict:
    """dead maps URL to the check status (dns, HTTP 404, ...)."""
    hits = []
    missing = set(dead)
    fragment_fields = 0
    for ship in ships:
        sid = str(ship.get("shipID") or "")
        name = ship.get("shipname") or ""
        for field in URL_FIELDS:
            url = ship.get(field) or ""
            if not isinstance(url, str):
                continue
            status = status_for(url, dead)
            if not status:
                continue
            missing.discard(url)
            missing.discard(url.split("#", 1)[0])
            if url not in dead:
                fragment_fields += 1
            hits.append({
                "shipID": sid,
                "shipname": name,
                "field": field,
                "url": url,
                "status": status,
                "host": host_of(url),
            })
    by_host = Counter(hit["host"] for hit in hits)
    by_status = Counter(hit["status"] for hit in hits)
    by_field = Counter(hit["field"] for hit in hits)
    return {
        "fields": len(hits),
        "unique_urls": len({hit["url"] for hit in hits}),
        "by_host": dict(sorted(by_host.items(), key=lambda item: (-item[1], item[0]))),
        "by_status": dict(by_status),
        "by_field": dict(by_field),
        "tsv_urls_not_in_ship_info": sorted(missing),
        "fragment_fields": fragment_fields,
        "hits": hits,
    }


def apply_option_a(ships: list[dict], dead: dict[str, str]) -> int:
    changed = 0
    for ship in ships:
        status_map = ship.get("url_status")
        if not isinstance(status_map, dict):
            status_map = {}
        for field in URL_FIELDS:
            url = ship.get(field) or ""
            if not isinstance(url, str):
                continue
            status = status_for(url, dead)
            if not status:
                continue
            status_map[field] = {
                "dead_url": url,
                "checked": CHECKED,
                "result": status,
            }
            ship.pop(field, None)
            changed += 1
        if status_map:
            ship["url_status"] = status_map
    return changed


def strip_parked_ships(ships: list[dict]) -> list[dict]:
    removed = []
    for ship in ships:
        for field in URL_FIELDS:
            url = ship.get(field) or ""
            if isinstance(url, str) and url and parked(url):
                removed.append({
                    "shipID": str(ship.get("shipID") or ""),
                    "shipname": ship.get("shipname") or "",
                    "field": field,
                    "url": url,
                })
                ship.pop(field, None)
    return removed


def dump_ship_json(doc: dict, original: str) -> str:
    text = json.dumps(doc, ensure_ascii=False, indent="\t")
    if original.endswith("\n") and not text.endswith("\n"):
        text += "\n"
    if not original.endswith("\n"):
        text = text.rstrip("\n")
    return text


def xml_drop_urls(xml: str, urls: set[str]) -> tuple[str, int]:
    kept = []
    dropped = 0
    for line in xml.splitlines(keepends=True):
        stripped = line.strip()
        drop = False
        for field in URL_FIELDS:
            open_tag = "<" + field + ">"
            close_tag = "</" + field + ">"
            if stripped.startswith(open_tag) and stripped.endswith(close_tag):
                value = stripped[len(open_tag):-len(close_tag)]
                value = value.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
                if value in urls:
                    drop = True
                break
        if drop:
            dropped += 1
            continue
        kept.append(line)
    return "".join(kept), dropped


def strip_r2r_js(text: str) -> tuple[str, int]:
    count = 0
    out = []
    i = 0
    needle = "http://www.globec.org/"
    while True:
        j = text.find(needle, i)
        if j < 0:
            out.append(text[i:])
            break
        out.append(text[i:j])
        count += 1
        i = j + len(needle)
    return "".join(out), count


def wayback_counts(plan: dict, wayback: dict) -> dict:
    have = {}
    for row in wayback.get("snapshots") or []:
        if row.get("capture_status") == "200" and row.get("snapshot"):
            have[row.get("url") or ""] = row
    fields_with = Counter()
    fields_without = Counter()
    no_snap = []
    for hit in plan["hits"]:
        host = hit["host"]
        queried = set(wayback.get("queried_hosts") or [])
        if host not in queried:
            continue
        if hit["url"] in have:
            fields_with[host] += 1
        else:
            fields_without[host] += 1
            no_snap.append(hit["url"])
    return {
        "fields_with_snapshot": dict(fields_with),
        "fields_without_snapshot": dict(fields_without),
        "unique_without": sorted(set(no_snap)),
    }


def print_report(plan: dict, wayback: dict | None) -> None:
    print("option (a) dry run: clear dead url fields, keep the URL on url_status")
    print("fields " + str(plan["fields"]))
    print("unique_urls " + str(plan["unique_urls"]))
    print("fragment_fields " + str(plan.get("fragment_fields") or 0))
    print("by_field " + json.dumps(plan["by_field"], sort_keys=True))
    print("by_status " + json.dumps(plan["by_status"], sort_keys=True))
    print("by_host")
    for host, count in plan["by_host"].items():
        print(f"  {count}\t{host}")
    print("tsv_urls_not_in_ship_info " + str(len(plan["tsv_urls_not_in_ship_info"])))
    for url in plan["tsv_urls_not_in_ship_info"]:
        print("  missing " + url)
    if wayback:
        print("option (b) availability API closest capture status 200, for queried hosts only")
        print("queried_hosts " + ", ".join(wayback.get("queried_hosts") or []))
        print(wayback.get("note") or "")
        extra = wayback_counts(plan, wayback)
        print("fields_with_snapshot " + json.dumps(extra["fields_with_snapshot"], sort_keys=True))
        print("fields_without_snapshot " + json.dumps(extra["fields_without_snapshot"], sort_keys=True))
        print("unique_without_snapshot " + str(len(extra["unique_without"])))
        for url in extra["unique_without"]:
            print("  no_snapshot " + url)


def write_json(path: Path, doc: dict, original: str) -> None:
    path.write_text(dump_ship_json(doc, original), encoding="utf-8")


def self_test() -> int:
    fails = []

    def check(name: str, cond: bool) -> None:
        print(("ok " if cond else "FAIL ") + name)
        if not cond:
            fails.append(name)

    ships = [
        {
            "shipID": "1",
            "shipname": "Example",
            "url_ship": "http://www.moc.noaa.gov/al/",
            "url_operator": "http://www.rf-bremen.com/",
            "url_schedule": "http://example.test/still-here",
        },
        {
            "shipID": "2",
            "shipname": "Other",
            "url_ship": "http://www.starlineinc.com/prince.html",
        },
    ]
    dead = {"http://www.moc.noaa.gov/al/": "dns"}
    ships.append({
        "shipID": "3",
        "shipname": "Fragment",
        "url_ship": "http://example.test/page.html#section",
    })
    dead["http://example.test/page.html"] = "HTTP 404"
    plan = option_a_plan(ships, dead)
    check(
        "fragment on a checked path counts as that url",
        plan["fields"] == 2 and plan["fragment_fields"] == 1 and plan["by_host"].get("example.test") == 1,
    )
    check("dry run counts the legacy url only", plan["by_host"].get("moc.noaa.gov") == 1)
    parked_copy = json.loads(json.dumps(ships))
    stripped = strip_parked_ships(parked_copy)
    check(
        "parked strip removes two fields and keeps the other url",
        len(stripped) == 2
        and "url_operator" not in parked_copy[0]
        and "url_ship" not in parked_copy[1]
        and parked_copy[0]["shipname"] == "Example"
        and parked_copy[0]["url_schedule"] == "http://example.test/still-here",
    )
    copied = json.loads(json.dumps(ships))
    n = apply_option_a(copied, dead)
    check(
        "apply clears the listed field and the fragment field",
        n == 2 and "url_ship" not in copied[0] and "url_ship" not in copied[2]
        and copied[2]["url_status"]["url_ship"]["dead_url"].endswith("#section"),
    )
    check(
        "apply keeps provenance off the url field",
        copied[0]["url_status"]["url_ship"]["dead_url"] == "http://www.moc.noaa.gov/al/"
        and copied[0]["url_status"]["url_ship"]["result"] == "dns"
        and copied[0].get("url_schedule") == "http://example.test/still-here",
    )
    check("apply does not invent a parked provenance field", "url_operator" in copied[0])
    xml = (
        "<ship_info>\n"
        "<url_ship>http://www.moc.noaa.gov/al/</url_ship>\n"
        "<url_operator>http://www.rf-bremen.com/</url_operator>\n"
        "<Email>f.von-seck@rf-bremen.de</Email>\n"
        "<url_schedule>http://example.test/still-here</url_schedule>\n"
        "</ship_info>\n"
    )
    new_xml, dropped = xml_drop_urls(xml, {
        "http://www.moc.noaa.gov/al/",
        "http://www.rf-bremen.com/",
    })
    check("xml drops the parked line and the listed line", dropped == 2)
    check("xml keeps the email and the live url", "rf-bremen.de" in new_xml and "example.test" in new_xml)
    check("xml removes the parked href", "rf-bremen.com" not in new_xml)
    r2r, n_g = strip_r2r_js('["AT7-21","GLOBEC: study","","http://www.globec.org/",1]')
    check("r2r keeps the cruise label and clears the url", n_g == 1 and "GLOBEC: study" in r2r and "globec.org" not in r2r)
    original = json.dumps({"dataroot": {"ship_info": ships}}, ensure_ascii=False, indent="\t")
    check("json dump matches tab indent", dump_ship_json({"dataroot": {"ship_info": ships}}, original) == original)
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Dry-run option (a) for legacy ship_info dead URLs")
    parser.add_argument("--apply", action="store_true", help="write option (a); not used by this PR")
    parser.add_argument("--strip-parked", action="store_true", help="remove parked-domain URL fields")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.apply and args.strip_parked:
        print("pass only one of --apply and --strip-parked", file=sys.stderr)
        return 2
    original = JSON_PATH.read_text(encoding="utf-8")
    doc = json.loads(original)
    ships = doc["dataroot"]["ship_info"]
    if args.strip_parked:
        removed = strip_parked_ships(ships)
        xml = XML_PATH.read_text(encoding="utf-8")
        urls = {row["url"] for row in removed}
        new_xml, dropped = xml_drop_urls(xml, urls)
        r2r = R2R_JS.read_text(encoding="utf-8")
        new_r2r, n_g = strip_r2r_js(r2r)
        write_json(JSON_PATH, doc, original)
        XML_PATH.write_text(new_xml, encoding="utf-8")
        if n_g:
            R2R_JS.write_text(new_r2r, encoding="utf-8")
        print("stripped_fields " + str(len(removed)))
        print("xml_lines_dropped " + str(dropped))
        print("r2r_project_urls_cleared " + str(n_g))
        for row in removed:
            print(f"{row['shipID']}\t{row['shipname']}\t{row['field']}\t{row['url']}")
        return 0
    if not TSV_PATH.exists():
        print("missing " + str(TSV_PATH), file=sys.stderr)
        return 2
    rows = legacy_rows(load_tsv(TSV_PATH))
    dead = {}
    for row in rows:
        dead.setdefault(row["url"], row["status"])
    plan = option_a_plan(ships, dead)
    wayback = None
    if WAYBACK_PATH.exists():
        wayback = json.loads(WAYBACK_PATH.read_text(encoding="utf-8"))
    print_report(plan, wayback)
    if not args.apply:
        print("dry run only; ship_info.json and ship_info.xml were not written")
        return 0
    changed = apply_option_a(ships, dead)
    xml = XML_PATH.read_text(encoding="utf-8")
    new_xml, dropped = xml_drop_urls(xml, {hit["url"] for hit in plan["hits"]})
    write_json(JSON_PATH, doc, original)
    XML_PATH.write_text(new_xml, encoding="utf-8")
    print("applied_fields " + str(changed))
    print("xml_lines_dropped " + str(dropped))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
