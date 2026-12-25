#!/usr/bin/env python3
"""Private freshness check for the uncrewed deployments snapshot.

Reads data/uncrewed_deployments.json (or --path) and, when present, the
sibling .js twin. Uses the same 14-day boundary as assets/map_prototype.js:
fresh when age_days <= max_age_days, stale when age_days > max_age_days.

Default mode prints OK or WARNING and exits 0 when the snapshot is stale,
so an aging snapshot warns privately without blocking unrelated work.
Exit 1 on a missing or corrupt file, an invalid or missing generated
timestamp, or a .js/.json mismatch. --strict exits 2 when stale.

    python3 tools/check_uncrewed_freshness.py
    python3 tools/check_uncrewed_freshness.py --strict
    python3 tools/check_uncrewed_freshness.py --self-test

Stdlib only. Does not fetch IOOS, Argo, AOML, PMEL, or NDBC. Does not write site files.
"""
from __future__ import annotations

import argparse
import datetime
import io
import json
import sys
import tempfile
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_JSON = ROOT / "data" / "uncrewed_deployments.json"
DEFAULT_MAX_AGE_DAYS = 14.0
JS_MARKER = "window.RV_DEPLOYMENTS="
SECONDS_PER_DAY = 24 * 60 * 60


class CheckError(Exception):
    """Raised when the snapshot cannot be checked."""


def parse_utc(value):
    if value is None:
        return None
    s = str(value).strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(datetime.timezone.utc)


def parse_now(value):
    if value is None:
        return datetime.datetime.now(datetime.timezone.utc)
    dt = parse_utc(value)
    if dt is None:
        raise CheckError("invalid --now timestamp: " + str(value))
    return dt


def load_json(path):
    try:
        payload = json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError as e:
        raise CheckError("missing snapshot file: " + str(path)) from e
    except (OSError, json.JSONDecodeError) as e:
        raise CheckError("corrupt snapshot file: " + str(path) + ": " + str(e)) from e
    if not isinstance(payload, dict):
        raise CheckError("snapshot file is not a JSON object: " + str(path))
    return payload


def parse_js_payload(text, path):
    raw = str(text or "")
    start = raw.find(JS_MARKER)
    if start < 0:
        raise CheckError("js twin is missing window.RV_DEPLOYMENTS=: " + str(path))
    payload = raw[start + len(JS_MARKER) :].strip()
    if payload.endswith(";"):
        payload = payload[:-1].strip()
    try:
        parsed = json.loads(payload)
    except json.JSONDecodeError as e:
        raise CheckError("js twin payload is not valid JSON: " + str(path) + ": " + str(e)) from e
    if not isinstance(parsed, dict):
        raise CheckError("js twin payload is not a JSON object: " + str(path))
    return parsed


def load_js(path):
    try:
        text = Path(path).read_text(encoding="utf-8")
    except FileNotFoundError as e:
        raise CheckError("missing js twin: " + str(path)) from e
    except OSError as e:
        raise CheckError("could not read js twin: " + str(path) + ": " + str(e)) from e
    return parse_js_payload(text, path)


def item_count(payload, key):
    block = payload.get(key) if isinstance(payload, dict) else None
    items = block.get("items") if isinstance(block, dict) else None
    if not isinstance(items, list):
        raise CheckError("snapshot is missing " + key + " items")
    return len(items)


def sibling_js_path(json_path):
    path = Path(json_path)
    return path.with_suffix(".js")


def resolve_js_path(json_path, js_path):
    if js_path:
        return Path(js_path), True
    sibling = sibling_js_path(json_path)
    if sibling.is_file():
        return sibling, False
    return None, False


def age_days(generated, now):
    return (now - generated).total_seconds() / float(SECONDS_PER_DAY)


def check_snapshot(json_path, js_path=None, now=None, max_age_days=DEFAULT_MAX_AGE_DAYS, strict=False):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    payload = load_json(json_path)
    generated_raw = payload.get("generated")
    generated = parse_utc(generated_raw)
    if generated is None:
        raise CheckError("missing or invalid generated timestamp")
    gliders = item_count(payload, "gliders")
    argo = item_count(payload, "argo")
    drifters = item_count(payload, "drifters")
    saildrones = item_count(payload, "saildrones")
    buoys = item_count(payload, "buoys")
    voto_gliders = item_count(payload, "voto_gliders")
    js_file, js_required = resolve_js_path(json_path, js_path)
    if js_required and (js_file is None or not js_file.is_file()):
        raise CheckError("missing js twin: " + str(js_path))
    if js_file is not None:
        twin = load_js(js_file)
        twin_generated = twin.get("generated")
        if twin_generated != generated_raw:
            raise CheckError(
                "js/json generated mismatch: json {0} js {1}".format(generated_raw, twin_generated)
            )
        twin_gliders = item_count(twin, "gliders")
        twin_argo = item_count(twin, "argo")
        twin_drifters = item_count(twin, "drifters")
        twin_saildrones = item_count(twin, "saildrones")
        twin_buoys = item_count(twin, "buoys")
        twin_voto = item_count(twin, "voto_gliders")
        if twin_gliders != gliders or twin_argo != argo or twin_drifters != drifters or twin_saildrones != saildrones or twin_buoys != buoys or twin_voto != voto_gliders:
            raise CheckError(
                "js/json count mismatch: json gliders {0} argo {1} drifters {2} saildrones {3} buoys {4} voto_gliders {5}; js gliders {6} argo {7} drifters {8} saildrones {9} buoys {10} voto_gliders {11}".format(
                    gliders, argo, drifters, saildrones, buoys, voto_gliders, twin_gliders, twin_argo, twin_drifters, twin_saildrones, twin_buoys, twin_voto
                )
            )
    age = age_days(generated, now)
    stale = age > float(max_age_days)
    stamp = str(generated_raw)
    if stale:
        line = "WARNING: uncrewed snapshot is {0:.1f} days old (max {1:g}); generated {2}; gliders {3}; argo {4}; drifters {5}; saildrones {6}; buoys {7}; voto_gliders {8}".format(
            age, float(max_age_days), stamp, gliders, argo, drifters, saildrones, buoys, voto_gliders
        )
        return (2 if strict else 0), line, True
    line = "OK age_days={0:.3f} max_age_days={1:g} generated={2} gliders={3} argo={4} drifters={5} saildrones={6} buoys={7} voto_gliders={8}".format(
        age, float(max_age_days), stamp, gliders, argo, drifters, saildrones, buoys, voto_gliders
    )
    return 0, line, False


def write_pair(
    directory,
    generated,
    glider_n,
    argo_n,
    js_generated=None,
    js_glider_n=None,
    js_argo_n=None,
    drifter_n=4,
    js_drifter_n=None,
    saildrone_n=2,
    js_saildrone_n=None,
    buoy_n=3,
    js_buoy_n=None,
    voto_n=2,
    js_voto_n=None,
):
    dest = Path(directory)
    dest.mkdir(parents=True, exist_ok=True)
    gliders = {
        "source": "test",
        "items": [{"id": "g{0}".format(i)} for i in range(glider_n)],
    }
    argo = {"source": "test", "items": [["1{0:04d}".format(i), 0, 0, "2026-12-01"] for i in range(argo_n)]}
    drifters = {
        "source": "test",
        "items": [["11{0:05d}".format(i), 0, 0, "2026-12-01T00:00:00Z", 3] for i in range(drifter_n)],
    }
    saildrones = {
        "source": "test",
        "items": [{"id": "sd{0}".format(i)} for i in range(saildrone_n)],
    }
    buoys = {
        "source": "test",
        "items": [{"id": "41{0:03d}".format(i), "type": "buoy"} for i in range(buoy_n)],
    }
    voto_gliders = {
        "source": "test",
        "items": [{"id": "SEA0{0:02d}_M1_R".format(i)} for i in range(voto_n)],
    }
    payload = {"generated": generated, "gliders": gliders, "argo": argo, "drifters": drifters, "saildrones": saildrones, "buoys": buoys, "voto_gliders": voto_gliders}
    json_path = dest / "uncrewed_deployments.json"
    js_path = dest / "uncrewed_deployments.js"
    json_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    twin = {
        "generated": generated if js_generated is None else js_generated,
        "gliders": {
            "source": "test",
            "items": [{"id": "g{0}".format(i)} for i in range(glider_n if js_glider_n is None else js_glider_n)],
        },
        "argo": {
            "source": "test",
            "items": [["1{0:04d}".format(i), 0, 0, "2026-12-01"] for i in range(argo_n if js_argo_n is None else js_argo_n)],
        },
        "drifters": {
            "source": "test",
            "items": [
                ["11{0:05d}".format(i), 0, 0, "2026-12-01T00:00:00Z", 3]
                for i in range(drifter_n if js_drifter_n is None else js_drifter_n)
            ],
        },
        "saildrones": {
            "source": "test",
            "items": [{"id": "sd{0}".format(i)} for i in range(saildrone_n if js_saildrone_n is None else js_saildrone_n)],
        },
        "buoys": {
            "source": "test",
            "items": [{"id": "41{0:03d}".format(i), "type": "buoy"} for i in range(buoy_n if js_buoy_n is None else js_buoy_n)],
        },
        "voto_gliders": {
            "source": "test",
            "items": [{"id": "SEA0{0:02d}_M1_R".format(i)} for i in range(voto_n if js_voto_n is None else js_voto_n)],
        },
    }
    js_path.write_text(
        "/* test twin */\nwindow.RV_DEPLOYMENTS="
        + json.dumps(twin, ensure_ascii=False, separators=(",", ":"))
        + ";\n",
        encoding="utf-8",
    )
    return json_path, js_path


def run_check(argv):
    out_buf = io.StringIO()
    err_buf = io.StringIO()
    with redirect_stdout(out_buf), redirect_stderr(err_buf):
        code = main(argv)
    return code, out_buf.getvalue(), err_buf.getvalue()


def self_test():
    fails = []

    def check(name, cond):
        if not cond:
            fails.append(name)

    now = "2026-12-20T12:00:00Z"
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)

        fresh_dir = tmp_path / "fresh"
        fresh_json, _fresh_js = write_pair(fresh_dir, "2026-12-20T12:00:00Z", 3, 5)
        code, out, err = run_check(["--path", str(fresh_json), "--now", now])
        check("fresh 0 days warn mode", code == 0 and out.startswith("OK") and "WARNING" not in out)
        code, out, err = run_check(["--path", str(fresh_json), "--now", now, "--strict"])
        check("fresh 0 days strict", code == 0 and out.startswith("OK"))

        boundary_dir = tmp_path / "boundary"
        boundary_json, _boundary_js = write_pair(boundary_dir, "2026-12-06T12:00:00Z", 3, 5)
        code, out, err = run_check(["--path", str(boundary_json), "--now", now])
        check("exact 14.0 day boundary is fresh", code == 0 and out.startswith("OK"))
        code, out, err = run_check(["--path", str(boundary_json), "--now", now, "--strict"])
        check("exact 14.0 day boundary strict", code == 0 and out.startswith("OK"))

        stale_dir = tmp_path / "stale141"
        stale_json, _stale_js = write_pair(stale_dir, "2026-12-06T09:36:00Z", 3, 5)
        code, out, err = run_check(["--path", str(stale_json), "--now", now])
        check("14.1 days warn-only", code == 0 and out.startswith("WARNING:"))
        code, out, err = run_check(["--path", str(stale_json), "--now", now, "--strict"])
        check("14.1 days strict", code == 2 and out.startswith("WARNING:"))

        old_dir = tmp_path / "stale23"
        old_json, _old_js = write_pair(old_dir, "2026-11-27T12:00:00Z", 3, 5)
        code, out, err = run_check(["--path", str(old_json), "--now", now])
        check("23 days warn-only", code == 0 and out.startswith("WARNING:"))
        code, out, err = run_check(["--path", str(old_json), "--now", now, "--strict"])
        check("23 days strict", code == 2 and out.startswith("WARNING:"))

        bad_dir = tmp_path / "bad-stamp"
        bad_json, _bad_js = write_pair(bad_dir, "not-a-date", 3, 5)
        code, out, err = run_check(["--path", str(bad_json), "--now", now])
        check("invalid timestamp", code == 1 and "generated" in (err + out))

        missing_dir = tmp_path / "missing-stamp"
        missing_json, _missing_js = write_pair(missing_dir, "2026-12-20T12:00:00Z", 3, 5)
        payload = json.loads(missing_json.read_text(encoding="utf-8"))
        del payload["generated"]
        missing_json.write_text(json.dumps(payload) + "\n", encoding="utf-8")
        code, out, err = run_check(["--path", str(missing_json), "--now", now])
        check("missing timestamp", code == 1)

        mismatch_dir = tmp_path / "mismatch"
        mismatch_json, mismatch_js = write_pair(
            mismatch_dir, "2026-12-20T12:00:00Z", 3, 5, js_generated="2026-12-19T12:00:00Z"
        )
        code, out, err = run_check(["--path", str(mismatch_json), "--js-path", str(mismatch_js), "--now", now])
        check("js json generated mismatch", code == 1 and "mismatch" in (err + out))

        count_dir = tmp_path / "count-mismatch"
        count_json, count_js = write_pair(count_dir, "2026-12-20T12:00:00Z", 3, 5, js_glider_n=2)
        code, out, err = run_check(["--path", str(count_json), "--now", now])
        check("js json count mismatch", code == 1 and "mismatch" in (err + out))

        drifter_count_dir = tmp_path / "drifter-count-mismatch"
        drifter_count_json, _drifter_count_js = write_pair(
            drifter_count_dir, "2026-12-20T12:00:00Z", 3, 5, js_drifter_n=1
        )
        code, out, err = run_check(["--path", str(drifter_count_json), "--now", now])
        check("js json drifter count mismatch", code == 1 and "mismatch" in (err + out) and "drifters" in (err + out))

        missing_drifters_dir = tmp_path / "missing-drifters"
        missing_drifters_json, _missing_drifters_js = write_pair(missing_drifters_dir, "2026-12-20T12:00:00Z", 3, 5)
        payload = json.loads(missing_drifters_json.read_text(encoding="utf-8"))
        del payload["drifters"]
        missing_drifters_json.write_text(json.dumps(payload) + "\n", encoding="utf-8")
        code, out, err = run_check(["--path", str(missing_drifters_json), "--now", now])
        check("missing drifters", code == 1 and "drifters" in (err + out))

        saildrone_count_dir = tmp_path / "saildrone-count-mismatch"
        saildrone_count_json, _saildrone_count_js = write_pair(
            saildrone_count_dir, "2026-12-20T12:00:00Z", 3, 5, js_saildrone_n=1
        )
        code, out, err = run_check(["--path", str(saildrone_count_json), "--now", now])
        check("js json saildrone count mismatch", code == 1 and "mismatch" in (err + out) and "saildrones" in (err + out))

        missing_saildrones_dir = tmp_path / "missing-saildrones"
        missing_saildrones_json, _missing_saildrones_js = write_pair(missing_saildrones_dir, "2026-12-20T12:00:00Z", 3, 5)
        payload = json.loads(missing_saildrones_json.read_text(encoding="utf-8"))
        del payload["saildrones"]
        missing_saildrones_json.write_text(json.dumps(payload) + "\n", encoding="utf-8")
        code, out, err = run_check(["--path", str(missing_saildrones_json), "--now", now])
        check("missing saildrones", code == 1 and "saildrones" in (err + out))

        empty_saildrones_dir = tmp_path / "empty-saildrones"
        empty_saildrones_json, _empty_saildrones_js = write_pair(
            empty_saildrones_dir, "2026-12-20T12:00:00Z", 3, 5, saildrone_n=0
        )
        code, out, err = run_check(["--path", str(empty_saildrones_json), "--now", now])
        check("empty saildrones list is valid", code == 0 and "saildrones=0" in out)

        buoy_count_dir = tmp_path / "buoy-count-mismatch"
        buoy_count_json, _buoy_count_js = write_pair(
            buoy_count_dir, "2026-12-20T12:00:00Z", 3, 5, js_buoy_n=1
        )
        code, out, err = run_check(["--path", str(buoy_count_json), "--now", now])
        check("js json buoy count mismatch", code == 1 and "mismatch" in (err + out) and "buoys" in (err + out))

        missing_buoys_dir = tmp_path / "missing-buoys"
        missing_buoys_json, _missing_buoys_js = write_pair(missing_buoys_dir, "2026-12-20T12:00:00Z", 3, 5)
        payload = json.loads(missing_buoys_json.read_text(encoding="utf-8"))
        del payload["buoys"]
        missing_buoys_json.write_text(json.dumps(payload) + "\n", encoding="utf-8")
        code, out, err = run_check(["--path", str(missing_buoys_json), "--now", now])
        check("missing buoys", code == 1 and "buoys" in (err + out))

        code, out, err = run_check(["--path", str(fresh_json), "--now", now])
        check("fresh line includes drifters", code == 0 and "drifters=4" in out)
        check("fresh line includes saildrones", code == 0 and "saildrones=2" in out)
        check("fresh line includes buoys", code == 0 and "buoys=3" in out)
        check("fresh line includes voto gliders", code == 0 and "voto_gliders=2" in out)

        voto_count_dir = tmp_path / "voto-count-mismatch"
        voto_count_json, _voto_count_js = write_pair(
            voto_count_dir, "2026-12-20T12:00:00Z", 3, 5, js_voto_n=1
        )
        code, out, err = run_check(["--path", str(voto_count_json), "--now", now])
        check("js json voto count mismatch", code == 1 and "mismatch" in (err + out) and "voto_gliders" in (err + out))

        missing_voto_dir = tmp_path / "missing-voto"
        missing_voto_json, _missing_voto_js = write_pair(missing_voto_dir, "2026-12-20T12:00:00Z", 3, 5)
        payload = json.loads(missing_voto_json.read_text(encoding="utf-8"))
        del payload["voto_gliders"]
        missing_voto_json.write_text(json.dumps(payload) + "\n", encoding="utf-8")
        code, out, err = run_check(["--path", str(missing_voto_json), "--now", now])
        check("missing voto gliders", code == 1 and "voto_gliders" in (err + out))

        empty_voto_dir = tmp_path / "empty-voto"
        empty_voto_json, _empty_voto_js = write_pair(
            empty_voto_dir, "2026-12-20T12:00:00Z", 3, 5, voto_n=0
        )
        code, out, err = run_check(["--path", str(empty_voto_json), "--now", now])
        check("empty voto gliders list is valid", code == 0 and "voto_gliders=0" in out)

        code, out, err = run_check(["--path", str(tmp_path / "no-such.json"), "--now", now])
        check("missing file", code == 1)

        corrupt = tmp_path / "corrupt.json"
        corrupt.write_text("{not json", encoding="utf-8")
        code, out, err = run_check(["--path", str(corrupt), "--now", now])
        check("corrupt file", code == 1)

        code, out, err = run_check(
            ["--path", str(fresh_json), "--now", now, "--max-age-days", "0"]
        )
        check("custom max age still fresh at 0 days", code == 0 and out.startswith("OK"))

    print("check_uncrewed_freshness self-test:", "OK" if not fails else "FAILED: " + ", ".join(fails))
    return 1 if fails else 0


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-test", action="store_true")
    ap.add_argument("--path", metavar="FILE", help="snapshot JSON path (default data/uncrewed_deployments.json)")
    ap.add_argument("--js-path", metavar="FILE", help="snapshot JS twin path")
    ap.add_argument("--now", metavar="ISO", help="UTC timestamp used as the current time")
    ap.add_argument("--max-age-days", type=float, default=DEFAULT_MAX_AGE_DAYS)
    ap.add_argument("--strict", action="store_true", help="exit 2 when the snapshot is stale")
    args = ap.parse_args(argv)
    if args.self_test:
        return self_test()
    json_path = Path(args.path) if args.path else DEFAULT_JSON
    try:
        now = parse_now(args.now)
        code, line, _stale = check_snapshot(
            json_path,
            js_path=args.js_path,
            now=now,
            max_age_days=args.max_age_days,
            strict=args.strict,
        )
    except CheckError as e:
        print("error: " + str(e), file=sys.stderr)
        return 1
    print(line)
    return code


if __name__ == "__main__":
    sys.exit(main())
