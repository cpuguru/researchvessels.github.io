#!/usr/bin/env python3
"""Run --check on every schedule importer and the site builder.

Stdlib only. Works on Windows and Linux. Does not write site data. Not a CI
step and not a scheduled workflow.

    python3 tools/check_schedules.py
    python3 tools/check_schedules.py --offline DIR
    python3 tools/check_schedules.py --self-test

Exit 0 = no entry-level change, 10 = at least one source changed, other = error.
Prints one JSON object and a short human summary.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))

import schedules_lib as S  # noqa: E402

IMPORTERS = (
    "import_schedule_r2r.py",
    "import_schedule_datacite.py",
    "import_schedule_mfp.py",
    "import_schedule_wcvp.py",
    "import_schedule_ecvp.py",
    "import_schedule_mfp_intl.py",
    "build_schedules.py",
)


def run_one(script: str, root: Path, extra: list) -> dict:
    cmd = [sys.executable, str(TOOLS / script), "--root", str(root), "--check", *extra]
    proc = subprocess.run(cmd, cwd=str(root), capture_output=True, text=True)
    stdout = proc.stdout or ""
    report = None
    start = stdout.find("{")
    if start >= 0:
        depth = 0
        for i, ch in enumerate(stdout[start:], start):
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    try:
                        report = json.loads(stdout[start : i + 1])
                    except json.JSONDecodeError:
                        report = None
                    break
    return {
        "script": script,
        "exit": proc.returncode,
        "report": report,
        "stderr": (proc.stderr or "").strip()[-2000:],
        "summary": stdout.strip().splitlines()[-1] if stdout.strip() else "",
    }


def combine(rows: list) -> int:
    codes = [r["exit"] for r in rows]
    if any(c not in (S.EXIT_NOCHANGE, S.EXIT_CHANGED) for c in codes):
        return S.EXIT_ERROR
    if any(c == S.EXIT_CHANGED for c in codes):
        return S.EXIT_CHANGED
    return S.EXIT_NOCHANGE


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Dry-run every schedule importer")
    parser.add_argument("--offline", metavar="DIR", help="cached source directory passed to each importer")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--root", default=str(ROOT), help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    if args.self_test:
        return S.self_test()
    root = Path(args.root)
    extra = ["--offline", str(Path(args.offline))] if args.offline else []
    rows = []
    for name in IMPORTERS:
        extra_args = extra if name != "build_schedules.py" else []
        rows.append(run_one(name, root, extra_args))
    code = combine(rows)
    changed = [r["script"] for r in rows if r["exit"] == S.EXIT_CHANGED]
    errors = [r["script"] for r in rows if r["exit"] not in (S.EXIT_NOCHANGE, S.EXIT_CHANGED)]
    out = {
        "schema": "rv-schedule-check/1",
        "exit": code,
        "changed": changed,
        "errors": errors,
        "sources": rows,
    }
    print(json.dumps(out, ensure_ascii=True, indent=2))
    if errors:
        print("check_schedules: error in " + ", ".join(errors))
    elif changed:
        print("check_schedules: changed (" + ", ".join(changed) + ")")
    else:
        print("check_schedules: no change")
    return code


if __name__ == "__main__":
    raise SystemExit(main())
