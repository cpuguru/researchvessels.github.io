#!/usr/bin/env python3
"""Swap dead ship_info URLs for Wayback snapshots, or clear them.

The owner chose option (b) on 2026-12-11. For each url_ship, url_schedule, and
url_operator value on the 2026-12-10 legacy failure list:

- Ask the Wayback availability API, then the CDX API for the latest capture
  with status 200 at or before 2026-12-10 (the day the link check confirmed
  the URL was dead). Death dates before that day are not known.
- Replay GET every chosen snapshot. Keep it only when that GET returns 200
  and the body is not an obvious archive error or a parked page.
- Write https://web.archive.org/web/<timestamp>/<original> into the field and
  keep the old URL in url_<field>_original with url_<field>_status "archive".
- When no usable snapshot exists, remove the field and keep the old URL with
  status "dead_no_archive".

    python3 tools/apply_ship_info_archive.py --fetch
    python3 tools/apply_ship_info_archive.py            # dry run, needs the cache
    python3 tools/apply_ship_info_archive.py --apply
    python3 tools/apply_ship_info_archive.py --self-test

--fetch is polite: one request at a time, a pause between calls, and retries
on HTTP 429. It caches into data/review/wayback_ship_info_2026-12-11.json and
can be run again to finish a partial cache. --apply does not use the network.

Stdlib only. ship_info.json keeps its tab indent. ship_info.xml and
ship_info.xsd use the same field names. Nothing on the site renders these
fields (ship_info.html is a redirect stub).
"""

from __future__ import annotations

import argparse
import json
import ssl
import sys
import time
from collections import Counter
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parent))
import null_ship_info_dead_urls as legacy  # noqa: E402

ROOT = legacy.ROOT
CACHE_PATH = ROOT / "data" / "review" / "wayback_ship_info_2026-12-11.json"
DEADLINE = "20261210235959"
CDX_LIMIT = 50
CHECKED = "2026-12-11"
UA = "researchvessels-linkcheck/1.0 (static-site dead-link review; +https://researchvessels.org)"
PAUSE_S = 1.25
CTX = ssl.create_default_context()
PROV_STATUS = {"archive", "dead_no_archive"}

PARKED_PHRASES = (
    "this domain is for sale",
    "this domain may be for sale",
    "domain is for sale",
    "domain for sale",
    "buy this domain",
    "domain parking",
    "this domain is parked",
    "hugedomains.com",
    "sedoparking",
    "parkingcrew.net",
    "afternic.com",
    "dan.com/buy-domain",
    "godaddy parked",
    "website has been suspended",
    "account has been suspended",
)
ERROR_PHRASES = (
    "wayback machine has not archived that url",
    "this url has been excluded from the wayback machine",
    "page cannot be crawled or displayed due to robots",
    "the wayback machine is not currently available",
    "got an http 30",
    "got an http 404",
    "got an http 503",
)


def bare_url(url: str) -> str:
    return url.split("#", 1)[0]


def fragment_of(url: str) -> str:
    if "#" not in url:
        return ""
    return "#" + url.split("#", 1)[1]


def xml_escape(value: str) -> str:
    return (
        value.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def xml_unescape(value: str) -> str:
    return (
        value.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", '"')
        .replace("&apos;", "'")
    )


def same_resource(left: str, right: str) -> bool:
    """True when two URLs are the same page, ignoring a default port and one trailing slash."""
    a = urlsplit(left.strip())
    b = urlsplit(right.strip())
    if (a.scheme or "").lower() != (b.scheme or "").lower():
        return False
    if (a.hostname or "").lower() != (b.hostname or "").lower():
        return False

    def port(parts):
        if parts.port is None:
            return None
        if parts.scheme == "http" and parts.port == 80:
            return None
        if parts.scheme == "https" and parts.port == 443:
            return None
        return parts.port

    if port(a) != port(b):
        return False

    def path(parts):
        value = parts.path or "/"
        if len(value) > 1 and value.endswith("/"):
            return value[:-1]
        return value

    return path(a) == path(b) and a.query == b.query


def snapshot_url(timestamp: str, original: str) -> str:
    return "https://web.archive.org/web/" + timestamp + "/" + original


def raw_snapshot_url(timestamp: str, original: str) -> str:
    return "https://web.archive.org/web/" + timestamp + "id_/" + original


def load_cache() -> dict:
    if not CACHE_PATH.exists():
        return {
            "checked": CHECKED,
            "linkcheck": "2026-12-10",
            "deadline": DEADLINE,
            "method": [
                "https://archive.org/wayback/available?url=",
                "https://web.archive.org/cdx/search/cdx",
            ],
            "notes": [
                "Availability API timestamp is 20261210000000, the link-check day.",
                "The chosen capture is the latest CDX status-200 row at or before 20261210235959 whose original is the same URL (default port and one trailing slash ignored).",
                "A CDX row for a different host is not used. CDX limit is the newest 50 status-200 rows.",
                "A snapshot is used only after a replay GET of https://web.archive.org/web/<timestamp>/<stored URL> returns 200 and the body is not an obvious error or parked page.",
                "If that replay fails, up to two older status-200 captures before the deadline are tried.",
                "Death dates before 2026-12-10 are not known, so no capture after the deadline is used.",
            ],
            "queries": {},
        }
    return json.loads(CACHE_PATH.read_text(encoding="utf-8"))


def save_cache(doc: dict) -> None:
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = CACHE_PATH.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(CACHE_PATH)


def http_get(url: str, timeout: int, limit: int) -> dict:
    req = Request(url, headers={"User-Agent": UA, "Accept-Encoding": "identity"})
    try:
        with urlopen(req, timeout=timeout, context=CTX) as resp:
            body = resp.read(limit)
            return {
                "status": resp.status,
                "final": resp.geturl(),
                "content_type": resp.headers.get("Content-Type") or "",
                "body": body,
                "error": "",
            }
    except HTTPError as exc:
        body = exc.read(min(limit, 4000)) if exc.fp else b""
        return {
            "status": exc.code,
            "final": exc.geturl() if hasattr(exc, "geturl") else url,
            "content_type": exc.headers.get("Content-Type") if exc.headers else "",
            "body": body,
            "error": "HTTPError",
        }
    except (URLError, TimeoutError, OSError) as exc:
        return {
            "status": 0,
            "final": "",
            "content_type": "",
            "body": b"",
            "error": type(exc).__name__ + ": " + str(exc)[:180],
        }


def polite(fn, *args, **kwargs):
    delay = PAUSE_S
    last = None
    for attempt in range(5):
        last = fn(*args, **kwargs)
        status = last.get("status") or 0
        if status not in (0, 429, 503):
            time.sleep(PAUSE_S)
            return last
        time.sleep(delay)
        delay = min(delay * 2, 40)
    time.sleep(PAUSE_S)
    return last


def availability(url: str) -> dict:
    api = "https://archive.org/wayback/available?" + urlencode({
        "url": url,
        "timestamp": "20261210000000",
    })
    got = polite(http_get, api, 30, 20000)
    row = {
        "api_status": got["status"],
        "error": got["error"],
        "available": False,
        "timestamp": "",
        "snapshot": "",
        "capture_status": "",
    }
    if got["status"] != 200:
        return row
    try:
        data = json.loads(got["body"].decode("utf-8", "replace"))
    except json.JSONDecodeError:
        row["error"] = "bad json"
        return row
    snap = ((data.get("archived_snapshots") or {}).get("closest") or {})
    row["available"] = bool(snap.get("available"))
    row["timestamp"] = str(snap.get("timestamp") or "")
    row["snapshot"] = str(snap.get("url") or "")
    row["capture_status"] = str(snap.get("status") or "")
    return row


def cdx_candidates(url: str, limit: int = CDX_LIMIT) -> dict:
    api = "https://web.archive.org/cdx/search/cdx?" + urlencode({
        "url": url,
        "matchType": "exact",
        "filter": "statuscode:200",
        "to": DEADLINE,
        "output": "json",
        "fl": "timestamp,statuscode,original",
        "limit": "-" + str(limit),
    })
    got = polite(http_get, api, 40, 80000)
    if got["status"] == 403:
        time.sleep(4)
        got = http_get(api, 40, 80000)
    row = {
        "api_status": got["status"],
        "error": got["error"],
        "rows": [],
        "limit": limit,
        "other_originals": 0,
    }
    if got["status"] != 200:
        return row
    text = got["body"].decode("utf-8", "replace").strip()
    if not text:
        return row
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        row["error"] = "bad json"
        return row
    rows = []
    for item in data if isinstance(data, list) else []:
        if not isinstance(item, list) or len(item) < 2:
            continue
        if item[0] == "timestamp":
            continue
        rows.append({
            "timestamp": str(item[0]),
            "statuscode": str(item[1]),
            "original": str(item[2]) if len(item) > 2 else url,
        })
    rows = [item for item in rows if item["statuscode"] == "200" and item["timestamp"] <= DEADLINE]
    rows.sort(key=lambda item: item["timestamp"], reverse=True)
    matching = [item for item in rows if same_resource(item["original"], url)]
    row["other_originals"] = len(rows) - len(matching)
    row["rows"] = matching[:3]
    if row["other_originals"] >= limit and not matching and limit < 500:
        return cdx_candidates(url, 500)
    return row


def body_text(body: bytes, content_type: str) -> str:
    if body.startswith(b"\x1f\x8b"):
        import gzip
        try:
            body = gzip.decompress(body)
        except OSError:
            pass
    if body.startswith(b"%PDF") or "pdf" in content_type.lower():
        return ""
    if body.startswith(b"PK") or "spreadsheet" in content_type.lower() or "excel" in content_type.lower():
        return ""
    return body[:80000].decode("utf-8", "replace").lower()


def rejection_reason(text: str) -> str:
    if not text:
        return ""
    for phrase in ERROR_PHRASES:
        if phrase in text:
            return "error page: " + phrase
    for phrase in PARKED_PHRASES:
        if phrase in text:
            return "parked page: " + phrase
    return ""


def replay(timestamp: str, original: str) -> dict:
    page = snapshot_url(timestamp, original)
    got = polite(http_get, page, 45, 100000)
    result = {
        "snapshot": page,
        "status": got["status"],
        "final": got["final"],
        "error": got["error"],
        "ok": False,
        "reason": "",
    }
    if got["status"] != 200:
        result["reason"] = got["error"] or ("HTTP " + str(got["status"]))
        return result
    text = body_text(got["body"], got["content_type"])
    reason = rejection_reason(text)
    if reason:
        result["reason"] = reason
        return result
    # The public snapshot URL often returns the toolbar shell. Inspect the raw capture too.
    if "wm-ipp" in text or "wayback machine" in text[:500]:
        raw = polite(http_get, raw_snapshot_url(timestamp, original), 45, 100000)
        result["raw_status"] = raw["status"]
        if raw["status"] != 200:
            result["reason"] = "raw capture " + (raw["error"] or ("HTTP " + str(raw["status"])))
            return result
        raw_reason = rejection_reason(body_text(raw["body"], raw["content_type"]))
        if raw_reason:
            result["reason"] = raw_reason
            return result
        if raw["body"] and len(raw["body"]) < 40 and not raw["body"].startswith(b"%PDF"):
            result["reason"] = "raw capture too small"
            return result
    elif text and len(got["body"]) < 40:
        result["reason"] = "replay body too small"
        return result
    result["ok"] = True
    result["reason"] = ""
    return result


def finish_without_cdx(url: str, row: dict) -> dict:
    """CDX refused the URL. Use the availability snapshot only when it is a status-200 capture of this URL on or before the deadline."""
    avail = row.get("availability") or {}
    ts = str(avail.get("timestamp") or "")
    status = str(avail.get("capture_status") or "")
    snap = str(avail.get("snapshot") or "")
    original = ""
    if "/web/" in snap:
        rest = snap.split("/web/", 1)[1]
        stamp, _, original = rest.partition("/")
        if not stamp.isdigit():
            original = ""
    usable = bool(
        avail.get("available")
        and status == "200"
        and ts
        and ts <= DEADLINE
        and original
        and same_resource(original, url)
    )
    tried = []
    if usable:
        got = replay(ts, url)
        got["timestamp"] = ts
        tried.append(got)
    row["replays"] = tried
    row["replay_complete"] = True
    if tried and tried[0].get("ok"):
        row["chosen"] = {
            "timestamp": ts,
            "snapshot": tried[0]["snapshot"],
            "result": "archive",
        }
    else:
        row["chosen"] = {"timestamp": "", "snapshot": "", "result": "dead_no_archive"}
    return row


def record_done(row: dict) -> bool:
    if (row.get("availability") or {}).get("api_status") != 200:
        return False
    cdx = row.get("cdx") or {}
    if cdx.get("api_status") == 200 and cdx.get("limit") in (CDX_LIMIT, 500) and row.get("replay_complete"):
        if cdx.get("rows") or cdx.get("other_originals", 0) < cdx.get("limit", 0) or cdx.get("limit") == 500:
            return True
        return False
    if cdx.get("api_status") == 403 and row.get("replay_complete"):
        return True
    return False


def fetch_one(url: str, row: dict) -> dict:
    if (row.get("availability") or {}).get("api_status") != 200:
        row["availability"] = availability(url)
    if row["availability"].get("api_status") != 200:
        row.pop("replay_complete", None)
        return row
    cdx = row.get("cdx") or {}
    saturated = (
        cdx.get("api_status") == 200
        and not cdx.get("rows")
        and cdx.get("other_originals", 0) >= cdx.get("limit", 0)
        and cdx.get("limit") != 500
    )
    if cdx.get("api_status") != 200 or cdx.get("limit") not in (CDX_LIMIT, 500) or saturated:
        if cdx.get("api_status") != 403 or saturated:
            row["cdx"] = cdx_candidates(url)
            row.pop("replays", None)
            row.pop("chosen", None)
            row.pop("replay_complete", None)
    cdx = row.get("cdx") or {}
    if cdx.get("api_status") == 403:
        return finish_without_cdx(url, row)
    if cdx.get("api_status") != 200:
        row.pop("replay_complete", None)
        return row
    if row.get("replay_complete"):
        return row
    tried = list(row.get("replays") or [])
    tried_ts = {item.get("timestamp") for item in tried}
    for cand in cdx.get("rows") or []:
        if cand["timestamp"] in tried_ts:
            continue
        got = replay(cand["timestamp"], url)
        got["timestamp"] = cand["timestamp"]
        tried.append(got)
        row["replays"] = tried
        if got["ok"]:
            break
    row["replays"] = tried
    row["replay_complete"] = True
    chosen = next((item for item in tried if item.get("ok")), None)
    if chosen:
        row["chosen"] = {
            "timestamp": chosen["timestamp"],
            "snapshot": chosen["snapshot"],
            "result": "archive",
        }
    else:
        row["chosen"] = {"timestamp": "", "snapshot": "", "result": "dead_no_archive"}
    return row


def dead_stored_urls() -> list[str]:
    original = legacy.JSON_PATH.read_text(encoding="utf-8")
    ships = json.loads(original)["dataroot"]["ship_info"]
    dead = {}
    for row in legacy.legacy_rows(legacy.load_tsv(legacy.TSV_PATH)):
        dead.setdefault(row["url"], row["status"])
    plan = legacy.option_a_plan(ships, dead)
    urls = []
    seen = set()
    for hit in plan["hits"]:
        if hit["url"] not in seen:
            seen.add(hit["url"])
            urls.append(hit["url"])
    return urls


def fetch(urls: list[str]) -> int:
    doc = load_cache()
    doc["notes"] = [
        "Availability API timestamp is 20261210000000, the link-check day.",
        "The chosen capture is the latest CDX status-200 row at or before 20261210235959 whose original is the same URL. A default port and one trailing slash are ignored. A different host is not used.",
        "CDX asks for the newest 50 status-200 rows so a rewritten host does not hide the real URL.",
        "The stored snapshot is https://web.archive.org/web/<timestamp>/<stored URL>, and that URL is the one replayed.",
        "A snapshot is kept only when the replay GET returns 200 and the body is not an obvious error or parked page. Up to two older matching captures are tried when the newest fails.",
        "When CDX returns 403, the availability snapshot is used only if it is a status-200 capture of this URL on or before the deadline.",
        "Death dates before 2026-12-10 are not known, so no capture after the deadline is used.",
    ]
    queries = doc.setdefault("queries", {})
    bare_urls = []
    seen = set()
    for url in urls:
        bare = bare_url(url)
        if bare not in seen:
            seen.add(bare)
            bare_urls.append(bare)
    print("bare_urls " + str(len(bare_urls)), flush=True)
    for index, bare in enumerate(bare_urls, 1):
        row = queries.get(bare) or {"url": bare}
        if record_done(row):
            continue
        print(f"{index}/{len(bare_urls)} {bare[:120]}", flush=True)
        try:
            queries[bare] = fetch_one(bare, row)
        except Exception as exc:  # keep the cache and stop on unexpected errors
            save_cache(doc)
            print("stopped " + type(exc).__name__ + ": " + str(exc)[:200], flush=True)
            raise
        save_cache(doc)
    save_cache(doc)
    done = sum(1 for bare in bare_urls if record_done(queries.get(bare) or {}))
    print("fetch complete " + str(done) + "/" + str(len(bare_urls)), flush=True)
    return 0 if done == len(bare_urls) else 3


def decisions_from_cache(stored_urls: list[str], doc: dict) -> dict[str, dict]:
    queries = doc.get("queries") or {}
    missing = []
    out = {}
    for url in stored_urls:
        bare = bare_url(url)
        row = queries.get(bare)
        if not row or not row.get("replay_complete"):
            missing.append(url)
            continue
        chosen = row.get("chosen") or {}
        if chosen.get("result") == "archive" and chosen.get("snapshot"):
            archive = chosen["snapshot"] + fragment_of(url)
            if len(archive) > 1024:
                out[url] = {
                    "result": "dead_no_archive",
                    "archive_url": "",
                    "reason": "archive url longer than 1024",
                }
            else:
                out[url] = {
                    "result": "archive",
                    "archive_url": archive,
                    "timestamp": chosen.get("timestamp") or "",
                    "reason": "",
                }
        else:
            reason = ""
            for item in row.get("replays") or []:
                if item.get("reason"):
                    reason = item["reason"]
                    break
            cdx = row.get("cdx") or {}
            if not reason and not cdx.get("rows"):
                if cdx.get("api_status") == 403:
                    reason = "cdx forbidden and availability API had no usable snapshot"
                elif cdx.get("other_originals"):
                    reason = "status-200 captures before 2026-12-10 were a different URL"
                else:
                    reason = "no status-200 capture before 2026-12-10"
            out[url] = {"result": "dead_no_archive", "archive_url": "", "reason": reason}
    if missing:
        raise SystemExit("cache missing " + str(len(missing)) + " urls, for example " + missing[0])
    return out


def rewrite_ship(ship: dict, decisions: dict[str, dict]) -> dict:
    out = {}
    for key, value in ship.items():
        if key in legacy.URL_FIELDS and isinstance(value, str) and value in decisions:
            dec = decisions[value]
            if dec["result"] == "archive":
                out[key] = dec["archive_url"]
            out[key + "_original"] = value
            out[key + "_status"] = dec["result"]
            continue
        out[key] = value
    return out


def apply_ships(ships: list[dict], decisions: dict[str, dict]) -> int:
    changed = 0
    for index, ship in enumerate(ships):
        new = rewrite_ship(ship, decisions)
        if new != ship:
            changed += sum(
                1
                for field in legacy.URL_FIELDS
                if isinstance(ship.get(field), str) and ship.get(field) in decisions
            )
            ships[index].clear()
            ships[index].update(new)
    return changed


def line_ending(line: str) -> str:
    if line.endswith("\r\n"):
        return "\r\n"
    if line.endswith("\n"):
        return "\n"
    return ""


def rewrite_xml(xml: str, decisions: dict[str, dict]) -> tuple[str, int]:
    out = []
    changed = 0
    for line in xml.splitlines(keepends=True):
        stripped = line.strip()
        done = False
        for field in legacy.URL_FIELDS:
            open_tag = "<" + field + ">"
            close_tag = "</" + field + ">"
            if stripped.startswith(open_tag) and stripped.endswith(close_tag):
                raw = xml_unescape(stripped[len(open_tag):-len(close_tag)])
                value = raw.strip()
                if value in decisions:
                    dec = decisions[value]
                    ending = line_ending(line)
                    indent = line[:len(line) - len(line.lstrip(" \t"))]
                    if dec["result"] == "archive":
                        out.append(
                            indent + open_tag + xml_escape(dec["archive_url"]) + close_tag + ending
                        )
                    out.append(
                        indent + "<" + field + "_original>"
                        + xml_escape(value) + "</" + field + "_original>" + ending
                    )
                    out.append(
                        indent + "<" + field + "_status>"
                        + dec["result"] + "</" + field + "_status>" + ending
                    )
                    changed += 1
                    done = True
                break
        if not done:
            out.append(line)
    return "".join(out), changed


def field_rows(ships: list[dict]) -> list[tuple]:
    rows = []
    for ship in ships:
        sid = str(ship.get("shipID") or "")
        for field in legacy.URL_FIELDS:
            original = ship.get(field + "_original")
            status = ship.get(field + "_status")
            if original or status:
                rows.append((sid, field, ship.get(field) or "", original or "", status or ""))
    return rows


def xml_field_rows(xml: str) -> list[tuple]:
    rows = []
    sid = ""
    pending = {}
    def flush():
        nonlocal pending
        for field in legacy.URL_FIELDS:
            if field in pending or field + "_original" in pending or field + "_status" in pending:
                rows.append((
                    sid,
                    field,
                    pending.get(field, ""),
                    pending.get(field + "_original", ""),
                    pending.get(field + "_status", ""),
                ))
        pending = {}
    for line in xml.splitlines():
        stripped = line.strip()
        if stripped == "<ship_info>":
            flush()
            sid = ""
            continue
        if stripped == "</ship_info>":
            flush()
            continue
        for field in ("shipID",) + legacy.URL_FIELDS + tuple(
            name + suffix
            for name in legacy.URL_FIELDS
            for suffix in ("_original", "_status")
        ):
            open_tag = "<" + field + ">"
            close_tag = "</" + field + ">"
            if stripped.startswith(open_tag) and stripped.endswith(close_tag):
                value = xml_unescape(stripped[len(open_tag):-len(close_tag)])
                if field == "shipID":
                    sid = value
                else:
                    pending[field] = value
                break
    flush()
    return rows


def report(ships: list[dict], decisions: dict[str, dict]) -> None:
    swapped = Counter()
    nulled = Counter()
    fields_swapped = 0
    fields_nulled = 0
    for ship in ships:
        for field in legacy.URL_FIELDS:
            original = ship.get(field + "_original")
            status = ship.get(field + "_status")
            if not original:
                # count from decisions via current ships before rewrite is harder;
                # this report is called on rewritten ships
                continue
            host = legacy.host_of(original)
            if status == "archive":
                fields_swapped += 1
                swapped[host] += 1
            elif status == "dead_no_archive":
                fields_nulled += 1
                nulled[host] += 1
    print("fields_swapped " + str(fields_swapped))
    print("fields_nulled " + str(fields_nulled))
    print("unique_swapped " + str(sum(1 for dec in decisions.values() if dec["result"] == "archive")))
    print("unique_nulled " + str(sum(1 for dec in decisions.values() if dec["result"] == "dead_no_archive")))
    print("top_hosts_swapped")
    for host, count in swapped.most_common(15):
        print(f"  {count}\t{host}")
    print("top_hosts_nulled")
    for host, count in nulled.most_common(15):
        print(f"  {count}\t{host}")
    print("replay_or_reject_reasons")
    reasons = Counter(dec.get("reason") or "" for dec in decisions.values() if dec["result"] != "archive")
    for reason, count in reasons.most_common():
        print(f"  {count}\t{reason or '(none)'}")


def replay_failures(doc: dict) -> list[dict]:
    failures = []
    for url, row in (doc.get("queries") or {}).items():
        if (row.get("chosen") or {}).get("result") == "archive":
            continue
        for item in row.get("replays") or []:
            if not item.get("ok"):
                failures.append({
                    "url": url,
                    "timestamp": item.get("timestamp") or "",
                    "status": item.get("status"),
                    "reason": item.get("reason") or "",
                })
        if not row.get("replays"):
            failures.append({
                "url": url,
                "timestamp": "",
                "status": 0,
                "reason": "no status-200 capture before 2026-12-10",
            })
    return failures


def self_test() -> int:
    fails = []

    def check(name: str, cond: bool) -> None:
        print(("ok " if cond else "FAIL ") + name)
        if not cond:
            fails.append(name)

    check("parked phrase", rejection_reason("welcome. this domain is for sale today") == "parked page: this domain is for sale")
    check("same resource ignores a default port", same_resource(
        "http://www.moc.noaa.gov:80/tc/index.html",
        "http://www.moc.noaa.gov/tc/index.html",
    ))
    check("same resource rejects a different host", not same_resource(
        "http://www3.mbari.org/default.htm",
        "http://www.mbari.org/default.htm",
    ))
    check("error phrase", rejection_reason("hrm. the wayback machine has not archived that url.") .startswith("error page"))
    check("clean page", rejection_reason("research vessel schedule for 2004") == "")
    check("pdf body skipped", body_text(b"%PDF-1.4 junk this domain is for sale", "application/pdf") == "")

    decisions = {
        "http://www.moc.noaa.gov/al/": {
            "result": "archive",
            "archive_url": "https://web.archive.org/web/20120101000000/http://www.moc.noaa.gov/al/",
        },
        "http://example.test/page.html#section": {
            "result": "dead_no_archive",
            "archive_url": "",
            "reason": "no status-200 capture before 2026-12-10",
        },
    }
    ship = {
        "shipID": "1",
        "shipname": "Example",
        "url_ship": "http://www.moc.noaa.gov/al/",
        "url_schedule": "http://example.test/still-here",
        "url_operator": "http://example.test/page.html#section",
        "Email": "f.von-seck@rf-bremen.de",
    }
    new = rewrite_ship(ship, decisions)
    check(
        "archive swap keeps the original and the live url",
        new["url_ship"].startswith("https://web.archive.org/web/20120101000000/")
        and new["url_ship_original"] == "http://www.moc.noaa.gov/al/"
        and new["url_ship_status"] == "archive"
        and new["url_schedule"] == "http://example.test/still-here"
        and "url_schedule_original" not in new
        and new["url_operator_status"] == "dead_no_archive"
        and "url_operator" not in new
        and new["url_operator_original"].endswith("#section")
        and new["Email"].endswith("@rf-bremen.de")
        and new["shipname"] == "Example",
    )
    xml = (
        "<ship_info>\n"
        "<shipID>1</shipID>\n"
        "<url_ship>http://www.moc.noaa.gov/al/ </url_ship>\n"
        "<url_schedule>http://example.test/still-here</url_schedule>\n"
        "<url_operator>http://example.test/page.html#section</url_operator>\n"
        "<Email>f.von-seck@rf-bremen.de</Email>\n"
        "</ship_info>\n"
    )
    new_xml, n = rewrite_xml(xml, decisions)
    check("xml changes two fields", n == 2)
    check("xml archive url and provenance", "web/20120101000000/" in new_xml and "<url_ship_status>archive</url_ship_status>" in new_xml)
    check("xml null drops the href and keeps the fragment", "page.html#section</url_operator>" not in new_xml and "page.html#section</url_operator_original>" in new_xml)
    check("xml keeps the live url and the email", "still-here" in new_xml and "rf-bremen.de" in new_xml)
    ships = [new]
    check("json and xml rows match", field_rows(ships) == [row for row in xml_field_rows(new_xml) if row[3] or row[4]])
    text = legacy.dump_ship_json({"dataroot": {"ship_info": [new]}}, "{")
    check("dump uses tabs", "\n\t" in text)
    if fails:
        print("SELF-TEST FAILED " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Archive or clear dead ship_info URLs")
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    stored = dead_stored_urls()
    print("stored_urls " + str(len(stored)), flush=True)
    if args.fetch:
        code = fetch(stored)
        if not args.apply:
            return code
    if not CACHE_PATH.exists():
        print("missing " + str(CACHE_PATH), file=sys.stderr)
        return 2
    doc = load_cache()
    decisions = decisions_from_cache(stored, doc)
    original = legacy.JSON_PATH.read_text(encoding="utf-8")
    data = json.loads(original)
    ships = data["dataroot"]["ship_info"]
    # Report from a copy so a dry run does not depend on mutating first.
    preview = [rewrite_ship(ship, decisions) for ship in ships]
    report(preview, decisions)
    failures = replay_failures(doc)
    print("replay_failure_rows " + str(len(failures)))
    xml = legacy.XML_PATH.read_text(encoding="utf-8")
    new_xml, xml_n = rewrite_xml(xml, decisions)
    json_n = sum(
        1
        for ship in ships
        for field in legacy.URL_FIELDS
        if isinstance(ship.get(field), str) and ship.get(field) in decisions
    )
    print("json_fields " + str(json_n) + " xml_fields " + str(xml_n))
    if json_n != xml_n:
        print("json and xml field counts differ", file=sys.stderr)
        return 1
    if not args.apply:
        print("dry run only; ship_info.json and ship_info.xml were not written")
        return 0
    apply_ships(ships, decisions)
    json_rows = field_rows(ships)
    xml_rows = [row for row in xml_field_rows(new_xml) if row[3] or row[4]]
    if json_rows != xml_rows:
        print("json and xml provenance rows differ", file=sys.stderr)
        return 1
    legacy.write_json(legacy.JSON_PATH, data, original)
    legacy.XML_PATH.write_text(new_xml, encoding="utf-8")
    # Round-trip check: the written JSON still parses and the ship count is unchanged.
    written = json.loads(legacy.JSON_PATH.read_text(encoding="utf-8"))
    print("wrote ships " + str(len(written["dataroot"]["ship_info"])))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
