#!/usr/bin/env python3
"""Bake home-page registry counts and the last-updated date into index.html.

Reads data/vessels.json, data/vessel_extra.json, data/platforms.json, and
data/cruises.json. Writes the counts as real text in index.html so a client
that does not run JavaScript still sees them. JavaScript on the page updates
the vessel, platform, country, and AIS nodes from the live data files. The
cruise count stays as the baked text, so the home page does not load
data/cruises.js.

The last-updated date is the latest ISO date among platforms.json
"generated" and vessel_extra.json "updated". Those are dates stored in the
data files, not invented.

    python3 tools/build_home.py
    python3 tools/build_home.py --check
    python3 tools/build_home.py --self-test

--check rebuilds the marked block in memory and exits non-zero when
index.html would change. Standard library only.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INDEX = ROOT / "index.html"
VESSELS = ROOT / "data" / "vessels.json"
EXTRA = ROOT / "data" / "vessel_extra.json"
PLATFORMS = ROOT / "data" / "platforms.json"
CRUISES = ROOT / "data" / "cruises.json"

BEGIN = "<!-- rv-home-stats -->"
END = "<!-- /rv-home-stats -->"
ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DASH = re.compile("[\u2013\u2014]")
MONTHS = (
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
)
STATS = (
    ("vessels", "vessels and vehicles", "stat-vessels"),
    ("platforms", "platforms (gliders, AUVs, ROVs, floats and more)", "stat-platforms"),
    ("countries", "flag countries", "stat-countries"),
    ("cruises", "legacy cruise records", "stat-cruises"),
    ("ais", "with an IMO or MMSI for AIS", "stat-ais"),
)


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def fmt_count(n: int) -> str:
    return f"{int(n):,}"


def fmt_date(iso: str) -> str:
    y, m, d = iso.split("-")
    return f"{int(d)} {MONTHS[int(m) - 1]} {y}"


def latest_iso(*values: object) -> str:
    dates = [str(v) for v in values if ISO.match(str(v or ""))]
    if not dates:
        raise SystemExit("build_home: no ISO date in platforms.generated or vessel_extra.updated")
    return max(dates)


def compute_stats() -> dict:
    vessels = load_json(VESSELS)
    extra = load_json(EXTRA)
    platforms = load_json(PLATFORMS)
    cruises = load_json(CRUISES)
    aliases = extra.get("platform_aliases") if isinstance(extra.get("platform_aliases"), dict) else {}
    listed = [v for v in vessels if isinstance(v, dict) and v.get("id") not in aliases]
    plat = platforms.get("platforms") if isinstance(platforms.get("platforms"), list) else []
    cruise_map = cruises.get("cruises") if isinstance(cruises.get("cruises"), dict) else {}
    cruise_n = 0
    for rows in cruise_map.values():
        if isinstance(rows, list):
            cruise_n += len(rows)
    countries = {v.get("country") for v in listed if v.get("country")}
    ais_n = sum(1 for v in listed if v.get("ais"))
    updated = latest_iso(platforms.get("generated"), extra.get("updated"))
    return {
        "vessels": len(listed),
        "platforms": len(plat),
        "countries": len(countries),
        "cruises": cruise_n,
        "ais": ais_n,
        "updated": updated,
    }


def card(n: int, label: str, key: str) -> str:
    return (
        f'<div class="col-6 col-md-4 col-xl"><div class="card h-100" id="{key}">'
        f'<div class="card-body"><div class="rv-stat">{fmt_count(n)}</div>'
        f'<div class="small text-body-secondary">{label}</div></div></div></div>'
    )


def render_stats(stats: dict) -> str:
    cards = "".join(card(stats[key], label, sid) for key, label, sid in STATS)
    iso = stats["updated"]
    return (
        f'<div class="row g-3" id="stats">\n{cards}\n</div>\n'
        f'<p class="small text-body-secondary mt-2 mb-0">Last updated '
        f'<time id="home-updated-date" datetime="{iso}">{fmt_date(iso)}</time>.</p>'
    )


def inject(html: str, inner: str) -> str:
    i = html.find(BEGIN)
    j = html.find(END)
    if i < 0 or j < 0 or j <= i:
        raise SystemExit("build_home: index.html is missing the rv-home-stats markers")
    return html[: i + len(BEGIN)] + "\n" + inner + "\n" + html[j:]


def expected_html(html: str | None = None, stats: dict | None = None) -> str:
    src = INDEX.read_text(encoding="utf-8") if html is None else html
    return inject(src, render_stats(stats if stats is not None else compute_stats()))


def write(stats: dict | None = None) -> dict:
    used = stats if stats is not None else compute_stats()
    INDEX.write_text(expected_html(stats=used), encoding="utf-8")
    return used


def check() -> int:
    have = INDEX.read_text(encoding="utf-8")
    want = expected_html(have)
    if have != want:
        print("index.html home stats are out of date. Run python3 tools/build_home.py", file=sys.stderr)
        return 1
    print("CHECK OK")
    return 0


def self_test() -> int:
    fails: list[str] = []

    def ok(name: str, cond: bool) -> None:
        if not cond:
            fails.append(name)

    ok("comma format", fmt_count(1186) == "1,186" and fmt_count(25214) == "25,214")
    ok("date format", fmt_date("2026-12-07") == "7 Dec 2026" and not DASH.search(fmt_date("2026-12-07")))
    ok("latest iso", latest_iso("2026-11-19", "2026-12-07") == "2026-12-07")
    sample = {
        "vessels": 3,
        "platforms": 2,
        "countries": 1,
        "cruises": 4,
        "ais": 1,
        "updated": "2026-12-07",
    }
    inner = render_stats(sample)
    ok("sample has counts as text", "3" in inner and "id=\"stat-vessels\"" in inner)
    ok("sample has last updated", "Last updated" in inner and "datetime=\"2026-12-07\"" in inner)
    ok("sample has no dashes", not DASH.search(inner))
    html = f"<h2>x</h2>\n{BEGIN}\nold\n{END}\n<p>y</p>\n"
    out = inject(html, inner)
    ok("inject replaces once", out.count(BEGIN) == 1 and out.count(END) == 1 and "old" not in out)
    ok("inject keeps neighbors", out.startswith("<h2>x</h2>") and out.endswith("<p>y</p>\n"))

    stats = compute_stats()
    ok("directory is not empty", stats["vessels"] > 1000)
    ok("platforms is not empty", stats["platforms"] > 90)
    ok("countries is not empty", stats["countries"] > 10)
    ok("cruises is not empty", stats["cruises"] > 1000)
    ok("ais is not empty", stats["ais"] > 100)
    ok("updated is iso", bool(ISO.match(stats["updated"])))
    have = INDEX.read_text(encoding="utf-8")
    ok("index has markers", BEGIN in have and END in have)
    ok("index matches this build", have == expected_html(have, stats))
    ok("index has no innerHTML stats write", "getElementById('stats').innerHTML" not in have)
    ok("index does not load cruises.js", 'src="data/cruises.js"' not in have)
    ok("index does not count RV_CRUISES", "RV_CRUISES" not in have)
    if fails:
        print("SELF-TEST FAILED")
        for name in fails:
            print(" - " + name)
        return 1
    print(
        "vessels {vessels} platforms {platforms} countries {countries} "
        "cruises {cruises} ais {ais} updated {updated}".format(**stats)
    )
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Bake home-page registry counts into index.html")
    parser.add_argument("--check", action="store_true", help="fail if the marked block in index.html would change")
    parser.add_argument("--self-test", action="store_true", help="check formatting and that index.html is current")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.check:
        return check()
    stats = write()
    print(
        "wrote index.html counts: vessels {vessels} platforms {platforms} "
        "countries {countries} cruises {cruises} ais {ais} updated {updated}".format(**stats)
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
