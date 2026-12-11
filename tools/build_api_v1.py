#!/usr/bin/env python3
"""Build the static read-only /api/v1/ files from public data/.

GitHub Pages only: no server, no query filters, no POST. Stdlib only.

Copies the public vessel and platform registries and the matched cruise
lines. Writes GeoJSON for imported cruise navigation that the site
publishes as JS twins. Points the catalog at the 2021-2025 worldwide AIS
set in data/ais_tracks/ instead of copying those files (about 3.9 MB).

Does not read or publish data/positions.json, U.S. waters year files
under data/ais/, or anything that is not already public on the site.

    python3 tools/build_api_v1.py
    python3 tools/build_api_v1.py --check
    python3 tools/build_api_v1.py --self-test

--check rebuilds in memory and exits 1 when a committed file would change.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
API_DIR = Path("api/v1")
LICENSE = "CC BY 4.0"
LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/"
ATTRIBUTION = "Data compiled by Doug White / researchvessels.org"
SCHEMA = "rv-api/1"
VERSION = "1"
VID_RE = re.compile(r"^MV-\d{4}$")
AIS_FILE_RE = re.compile(r"^tracks/(MV-\d{4})_IMO(\d{7})\.json$")
DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}")
BLOCKED_HREF = (
    "/data/positions.json",
    "/data/positions.js",
    "/data/ais/",
)
HAND_WRITTEN = {"README.md"}


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump_pretty(obj) -> bytes:
    return (json.dumps(obj, ensure_ascii=False, indent=1) + "\n").encode("utf-8")


def iso_generated(dates) -> str:
    days = []
    for raw in dates:
        if isinstance(raw, str) and DAY_RE.match(raw):
            days.append(raw[:10])
    day = max(days) if days else "1970-01-01"
    return day + "T00:00:00Z"


def site_href(*parts: str) -> str:
    return "/" + "/".join(str(p).replace("\\", "/").lstrip("/") for p in parts)


def extract_track_json_text(path: Path, vessel_id: str) -> str:
    text = path.read_text(encoding="utf-8")
    token = f'window.RV_TRACKS["{vessel_id}"]'
    start = text.find(token)
    if start < 0:
        raise ValueError("missing " + token + " in " + str(path))
    eq = text.find("=", start + len(token))
    if eq < 0:
        raise ValueError("no assignment in " + str(path))
    rest = text[eq + 1 :].strip()
    if rest.endswith(";"):
        rest = rest[:-1].rstrip()
    doc = json.loads(rest)
    if not isinstance(doc, dict) or doc.get("type") != "FeatureCollection":
        raise ValueError("track JS for " + vessel_id + " is not a FeatureCollection")
    if not rest.endswith("\n"):
        rest += "\n"
    return rest


def collect_ais_tracks(root: Path, generated_dates: list) -> list[dict]:
    manifest_path = root / "data" / "ais_tracks" / "manifest.json"
    if not manifest_path.exists():
        return []
    manifest = load_json(manifest_path)
    generated_dates.append(manifest.get("generated"))
    by_id = manifest.get("by_vessel_id") or {}
    rows = []
    for vessel_id in sorted(by_id):
        if not VID_RE.match(vessel_id):
            raise ValueError("bad AIS vessel id " + str(vessel_id))
        rel = by_id[vessel_id]
        match = AIS_FILE_RE.match(str(rel).replace("\\", "/"))
        if not match or match.group(1) != vessel_id:
            raise ValueError("bad AIS path for " + vessel_id + ": " + str(rel))
        path = root / "data" / "ais_tracks" / rel
        if not path.is_file():
            raise ValueError("missing AIS track " + str(path))
        href = site_href("data/ais_tracks", rel)
        if any(href.startswith(block) or href == block for block in BLOCKED_HREF):
            raise ValueError("blocked AIS href " + href)
        rows.append(
            {
                "vessel_id": vessel_id,
                "href": href,
                "source": site_href("data/ais_tracks", rel),
                "format": "geojson",
                "copied": False,
            }
        )
    return rows


def collect_cruise_tracks(root: Path, generated_dates: list) -> tuple[list[dict], dict[str, bytes]]:
    index_path = root / "data" / "track_index.json"
    index = load_json(index_path)
    generated_dates.append(index.get("generated"))
    files: dict[str, bytes] = {}
    rows = []
    tracks = index.get("tracks") or {}
    for vessel_id in sorted(tracks):
        if not VID_RE.match(vessel_id):
            raise ValueError("bad cruise-track vessel id " + str(vessel_id))
        meta = tracks[vessel_id] or {}
        rel = str(meta.get("file") or "").replace("\\", "/")
        expect = "data/tracks_" + vessel_id + ".js"
        if rel != expect:
            raise ValueError("unexpected cruise-track file for " + vessel_id + ": " + rel)
        path = root / rel
        if not path.is_file():
            raise ValueError("missing cruise-track file " + rel)
        payload = extract_track_json_text(path, vessel_id)
        doc = json.loads(payload)
        generated_dates.append(doc.get("generated"))
        out_rel = str(API_DIR / "tracks" / (vessel_id + ".geojson")).replace("\\", "/")
        files[out_rel] = payload.encode("utf-8")
        rows.append(
            {
                "vessel_id": vessel_id,
                "href": site_href(out_rel),
                "source": site_href(rel),
                "format": "geojson",
                "copied": True,
                "label": meta.get("label"),
                "track_source": meta.get("source"),
            }
        )
    return rows, files


def build_files(root: Path) -> dict[str, bytes]:
    vessels_path = root / "data" / "vessels.json"
    platforms_path = root / "data" / "platforms.json"
    cruise_path = root / "data" / "cruise_lines.json"
    vessels_raw = vessels_path.read_bytes()
    platforms_raw = platforms_path.read_bytes()
    cruise_raw = cruise_path.read_bytes()
    vessels = json.loads(vessels_raw.decode("utf-8"))
    platforms = json.loads(platforms_raw.decode("utf-8"))
    cruise = json.loads(cruise_raw.decode("utf-8"))
    if not isinstance(vessels, list):
        raise ValueError("data/vessels.json must be a JSON array")
    if not isinstance(platforms, dict) or not isinstance(platforms.get("platforms"), list):
        raise ValueError("data/platforms.json must be an object with platforms[]")
    if not isinstance(cruise, dict) or cruise.get("type") != "FeatureCollection":
        raise ValueError("data/cruise_lines.json must be a FeatureCollection")
    if not isinstance(cruise.get("features"), list):
        raise ValueError("data/cruise_lines.json has no features")

    status_path = root / "data" / "vessel_status.json"
    if not status_path.is_file():
        raise ValueError("missing data/vessel_status.json")
    status_raw = status_path.read_bytes()
    status_doc = json.loads(status_raw.decode("utf-8"))
    if not isinstance(status_doc, dict) or not isinstance(status_doc.get("vessels"), dict):
        raise ValueError("data/vessel_status.json must be an object with vessels{}")
    generated_dates = [platforms.get("generated"), status_doc.get("generated")]
    ais_rows = collect_ais_tracks(root, generated_dates)
    cruise_rows, cruise_files = collect_cruise_tracks(root, generated_dates)
    generated = iso_generated(generated_dates)

    vessel_fields = sorted(
        {key for rec in vessels if isinstance(rec, dict) for key in rec.keys()}
    )
    files: dict[str, bytes] = {}
    files[str(API_DIR / "vessels.json").replace("\\", "/")] = vessels_raw
    files[str(API_DIR / "vessel_status.json").replace("\\", "/")] = status_raw
    files[str(API_DIR / "platforms.json").replace("\\", "/")] = platforms_raw
    files[str(API_DIR / "cruise_lines.geojson").replace("\\", "/")] = cruise_raw
    files.update(cruise_files)

    tracks_index = {
        "schema": SCHEMA,
        "version": VERSION,
        "generated": generated,
        "license": LICENSE,
        "license_url": LICENSE_URL,
        "attribution": ATTRIBUTION,
        "note": (
            "Public track layers already on the site, including the 2021-2025 worldwide AIS set "
            "(simplified GeoJSON in data/ais_tracks/, not copied here). "
            "Imported cruise navigation is converted from the site JS twins into GeoJSON. "
            "Raw positions are not redistributed."
        ),
        "layers": [
            {
                "id": "worldwide_ais_2021_2025",
                "title": "the 2021-2025 worldwide AIS set",
                "format": "geojson",
                "copied": False,
                "source_dir": "/data/ais_tracks/tracks/",
                "manifest": "/data/ais_tracks/manifest.json",
                "count": len(ais_rows),
                "tracks": ais_rows,
            },
            {
                "id": "cruise_navigation",
                "title": "Imported cruise navigation",
                "format": "geojson",
                "copied": True,
                "count": len(cruise_rows),
                "tracks": cruise_rows,
            },
        ],
    }
    files[str(API_DIR / "tracks" / "index.json").replace("\\", "/")] = dump_pretty(tracks_index)

    index = {
        "schema": SCHEMA,
        "version": VERSION,
        "generated": generated,
        "license": LICENSE,
        "license_url": LICENSE_URL,
        "attribution": ATTRIBUTION,
        "note": (
            "Static read-only files on GitHub Pages. There is no query API and no POST. "
            "Paths under /api/v1/ are generated from data/. Large already-public GeoJSON "
            "stays at its data/ URL. Raw positions are not redistributed."
        ),
        "endpoints": [
            {
                "id": "index",
                "href": "/api/v1/index.json",
                "format": "json",
                "description": "This catalog: endpoints, version, generated time, and license.",
            },
            {
                "id": "vessels",
                "href": "/api/v1/vessels.json",
                "format": "json",
                "source": "/data/vessels.json",
                "copied": True,
                "count": len(vessels),
                "fields": vessel_fields,
                "description": (
                    "Public vessel registry. Same records and fields as data/vessels.json "
                    "(a bare JSON array, so page scripts keep working). "
                    "status is the reviewed ship status. legacy_status is the previous public value. "
                    "status_date and status_source come from the vessel status overlay."
                ),
            },
            {
                "id": "vessel_status",
                "href": "/api/v1/vessel_status.json",
                "format": "json",
                "source": "/data/vessel_status.json",
                "copied": True,
                "count": len(status_doc["vessels"]),
                "description": (
                    "Reviewed ship status overlay. The site reads this file. "
                    "The same reviewed status, status_date, and status_source are copied onto each record in vessels.json."
                ),
            },
            {
                "id": "platforms",
                "href": "/api/v1/platforms.json",
                "format": "json",
                "source": "/data/platforms.json",
                "copied": True,
                "count": len(platforms["platforms"]),
                "description": (
                    "Public non-ship platform registry, including the vocabularies already "
                    "in data/platforms.json."
                ),
            },
            {
                "id": "cruise_lines",
                "href": "/api/v1/cruise_lines.geojson",
                "format": "geojson",
                "source": "/data/cruise_lines.json",
                "copied": True,
                "count": len(cruise["features"]),
                "description": (
                    "Simplified matched cruise lines (level A or B). Positions are lines only. "
                    "Raw positions are not redistributed."
                ),
            },
            {
                "id": "tracks",
                "href": "/api/v1/tracks/index.json",
                "format": "json",
                "description": (
                    "Catalog of public track layers: the 2021-2025 worldwide AIS set "
                    "(simplified GeoJSON already in data/ais_tracks/) and imported cruise navigation."
                ),
            },
        ],
    }
    files[str(API_DIR / "index.json").replace("\\", "/")] = dump_pretty(index)
    for rel, payload in files.items():
        text = payload.decode("utf-8")
        for href in re.findall(r'"href": "([^"]+)"', text):
            if href == "/data/ais_tracks/manifest.json" or href.startswith("/data/ais_tracks/"):
                continue
            if any(href == block or href.startswith(block) for block in BLOCKED_HREF):
                raise ValueError("blocked href in " + rel + ": " + href)
    return files


def extra_generated(root: Path, expected: dict[str, bytes]) -> list[str]:
    api = root / API_DIR
    extra = []
    if not api.exists():
        return extra
    for path in api.rglob("*"):
        if not path.is_file():
            continue
        rel = path.relative_to(root).as_posix()
        if path.name in HAND_WRITTEN:
            continue
        if path.suffix in {".json", ".geojson"} and rel not in expected:
            extra.append(rel)
    return extra


def check_files(root: Path, files: dict[str, bytes]) -> int:
    stale = []
    for rel, payload in files.items():
        path = root / rel
        have = path.read_bytes() if path.is_file() else b""
        if have != payload:
            stale.append(rel)
    extra = extra_generated(root, files)
    if stale or extra:
        print(
            json.dumps(
                {"source": "build_api_v1", "stale": stale[:20], "extra": extra[:20], "n_stale": len(stale)},
                indent=2,
            )
        )
        print("build_api_v1: changed (" + str(len(stale)) + " stale, " + str(len(extra)) + " extra)")
        return 1
    print(json.dumps({"source": "build_api_v1", "stale": [], "extra": [], "n_stale": 0}, indent=2))
    print("build_api_v1: no change")
    return 0


def write_files(root: Path, files: dict[str, bytes]) -> None:
    extra = extra_generated(root, files)
    for rel in extra:
        (root / rel).unlink()
    for rel, payload in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(payload)


def run(root: Path, check: bool) -> int:
    files = build_files(root)
    if check:
        return check_files(root, files)
    write_files(root, files)
    print("api/v1 wrote", len(files), "files,", sum(len(v) for v in files.values()), "bytes")
    return 0


def self_test() -> int:
    import tempfile

    fails = []

    def check(name: str, ok: bool) -> None:
        if not ok:
            fails.append(name)

    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        data = root / "data"
        ais_dir = data / "ais_tracks" / "tracks"
        ais_dir.mkdir(parents=True)
        (data / "positions.json").write_text('{"secret":[0,0]}\n', encoding="utf-8")
        vessels = [{"id": "MV-0001", "name": "Test Ship", "status": "active"}]
        platforms = {
            "license": LICENSE,
            "attribution": ATTRIBUTION,
            "generated": "2026-12-07",
            "platforms": [{"platform_id": "demo", "name": "Demo"}],
        }
        cruise = {
            "type": "FeatureCollection",
            "features": [
                {
                    "type": "Feature",
                    "properties": {
                        "id": "C1",
                        "vessel_id": "MV-0001",
                        "level": "A",
                        "start": "2022-01-01",
                        "end": "2022-01-02",
                    },
                    "geometry": {"type": "LineString", "coordinates": [[-75.0, 38.0], [-74.0, 39.0]]},
                }
            ],
        }
        (data / "vessels.json").write_bytes(json.dumps(vessels, separators=(",", ":")).encode() + b"\n")
        (data / "platforms.json").write_text(json.dumps(platforms, indent=1) + "\n", encoding="utf-8")
        (data / "cruise_lines.json").write_bytes(json.dumps(cruise, separators=(",", ":")).encode())
        (data / "track_index.json").write_text(
            json.dumps(
                {
                    "license": LICENSE,
                    "attribution": ATTRIBUTION,
                    "generated": "2026-11-28",
                    "tracks": {
                        "MV-0001": {
                            "file": "data/tracks_MV-0001.js",
                            "source": "r2r",
                            "label": "R2R cruise navigation (CC0)",
                        }
                    },
                },
                indent=1,
            )
            + "\n",
            encoding="utf-8",
        )
        track_fc = {
            "type": "FeatureCollection",
            "vessel_id": "MV-0001",
            "source": "R2R nav_tracks (CC0), simplified",
            "generated": "2026-11-18",
            "features": [
                {
                    "type": "Feature",
                    "properties": {"cruise_id": "TS0101"},
                    "geometry": {"type": "LineString", "coordinates": [[-75.1, 38.8], [-74.9, 38.9]]},
                }
            ],
        }
        track_json = json.dumps(track_fc, separators=(",", ":"))
        (data / "tracks_MV-0001.js").write_text(
            "window.RV_TRACKS = window.RV_TRACKS || {};\n"
            'window.RV_TRACKS["MV-0001"] = ' + track_json + ";\n",
            encoding="utf-8",
        )
        ais_fc = {
            "type": "FeatureCollection",
            "vessel_id": "MV-0002",
            "source": "AIS position data",
            "features": [
                {
                    "type": "Feature",
                    "properties": {"kind": "fix", "start": "2021-08-09T18:00Z", "end": "2021-08-09T18:00Z", "n": 1},
                    "geometry": {"type": "Point", "coordinates": [-157.0, 21.0]},
                }
            ],
        }
        ais_name = "MV-0002_IMO1234567.json"
        (ais_dir / ais_name).write_text(json.dumps(ais_fc, separators=(",", ":")) + "\n", encoding="utf-8")
        (data / "vessel_status.json").write_text(
            json.dumps(
                {
                    "license": LICENSE,
                    "attribution": ATTRIBUTION,
                    "generated": "2026-11-28",
                    "vessels": {
                        "MV-0001": {
                            "legacy_status": "active",
                            "status": "Unconfirmed",
                            "status_date": None,
                            "status_source": None,
                        }
                    },
                },
                indent=1,
            )
            + "\n",
            encoding="utf-8",
        )
        (data / "ais_tracks" / "manifest.json").write_text(
            json.dumps(
                {
                    "source": "AIS position data",
                    "generated": "2026-12-02",
                    "by_vessel_id": {"MV-0002": "tracks/" + ais_name},
                },
                indent=1,
            )
            + "\n",
            encoding="utf-8",
        )

        files = build_files(root)
        check("writes vessels copy", files["api/v1/vessels.json"] == (data / "vessels.json").read_bytes())
        check(
            "writes vessel_status copy",
            files["api/v1/vessel_status.json"] == (data / "vessel_status.json").read_bytes(),
        )
        check("writes platforms copy", files["api/v1/platforms.json"] == (data / "platforms.json").read_bytes())
        check("writes cruise_lines copy", files["api/v1/cruise_lines.geojson"] == (data / "cruise_lines.json").read_bytes())
        extracted = json.loads(files["api/v1/tracks/MV-0001.geojson"])
        check("cruise track GeoJSON matches the JS payload", extracted == track_fc)
        catalog = json.loads(files["api/v1/index.json"])
        tracks = json.loads(files["api/v1/tracks/index.json"])
        check("generated is the newest source date", catalog["generated"] == "2026-12-07T00:00:00Z")
        check(
            "catalog lists the status overlay",
            [e["id"] for e in catalog["endpoints"]][2] == "vessel_status"
            and catalog["endpoints"][2]["count"] == 1
            and catalog["endpoints"][2]["href"] == "/api/v1/vessel_status.json",
        )
        check("license matches the site", catalog["license"] == LICENSE and catalog["attribution"] == ATTRIBUTION)
        ais_layer = tracks["layers"][0]
        cruise_layer = tracks["layers"][1]
        check(
            "AIS layer points at data/ and is not copied",
            ais_layer["copied"] is False
            and ais_layer["title"] == "the 2021-2025 worldwide AIS set"
            and ais_layer["tracks"][0]["href"] == "/data/ais_tracks/tracks/" + ais_name
            and "api/v1/tracks/" + ais_name not in files,
        )
        check(
            "cruise navigation is copied as GeoJSON",
            cruise_layer["copied"] is True and cruise_layer["tracks"][0]["href"] == "/api/v1/tracks/MV-0001.geojson",
        )
        blob = b"".join(files.values()).decode("utf-8")
        check("does not publish positions.json", "positions.json" not in blob and "/data/ais/" not in blob)
        check("names the worldwide AIS set", "the 2021-2025 worldwide AIS set" in blob)

        write_files(root, files)
        check("check passes after write", check_files(root, files) == 0)
        (root / "api" / "v1" / "vessels.json").write_text("[]\n", encoding="utf-8")
        check("check fails when a file is stale", check_files(root, files) == 1)

    check("iso_generated picks the max date", iso_generated(["2026-11-28", "2026-12-07", None]) == "2026-12-07T00:00:00Z")
    if fails:
        print("SELF-TEST FAILED")
        for name in fails:
            print(" - " + name)
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Build static /api/v1 JSON and GeoJSON files")
    parser.add_argument("--check", action="store_true", help="fail if committed api/v1 files would change")
    parser.add_argument("--self-test", action="store_true", help="run generator checks on a tiny fixture tree")
    parser.add_argument("--root", default=str(ROOT), help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    try:
        return run(Path(args.root), args.check)
    except Exception as exc:
        print("build_api_v1 error:", exc, file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
