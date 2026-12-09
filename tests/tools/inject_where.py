#!/usr/bin/env python3
"""Hostile cruise-track properties for the Where were ships? map (run after inject_review.py)."""
import json
import sys
from pathlib import Path
D = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/rv_where_xss")
P = '<img src=x onerror="window.__pwn=51"></script><script>window.__pwn=52</script>'
CID = "HRS9999<img src=x onerror=window.__pwn=53>"
f = D / "data/tracks_MV-0423.js"
t = f.read_text(encoding="utf-8")
add = ('\nwindow.RV_TRACKS["MV-0423"].features.push({"type":"Feature","geometry":{"type":"LineString","coordinates":[[-75,38],[-74,38.5]]},'
       '"properties":' + json.dumps({"cruise_id": CID, "year": 2099, "dates": P, "type": P, "url": "javascript:window.__pwn=54"}) + '});\n'
       'window.RV_TRACKS["MV-0423"].features.push({"type":"Feature","geometry":{"type":"LineString","coordinates":[[-74.5,38],[-74,39]]},'
       '"properties":{"cruise_id":"HRS9998","year":"2026","dates":"2026-12-01 to 2026-12-02 <b>bold</b>"}});\n')
f.write_text(t + add, encoding="utf-8")

def patch_latest(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".json":
        doc = json.loads(text)
        prefix, suffix = "", ""
    else:
        marker = "window.RV_TRACK_YEARS="
        i = text.find(marker)
        if i < 0:
            raise SystemExit("year index js missing assignment: " + str(path))
        brace = text.find("{", i)
        doc, end = json.JSONDecoder().raw_decode(text[brace:])
        prefix, suffix = text[:brace], text[brace + end :]
    row = doc.get("latest", {}).get("MV-0423")
    if not isinstance(row, dict):
        raise SystemExit("year index has no latest MV-0423")
    row["cruise_id"] = CID
    row["year"] = 2099
    row["dates"] = P
    row["source"] = "r2r"
    if path.suffix == ".json":
        path.write_text(json.dumps(doc, ensure_ascii=True, indent=1) + "\n", encoding="utf-8")
    else:
        body = json.dumps(doc, ensure_ascii=True, separators=(",", ":")).replace("</", "<\\/")
        path.write_text(prefix + body + suffix, encoding="utf-8")

patch_latest(D / "data/tracks/year_index.json")
patch_latest(D / "data/tracks/year_index.js")
print("where injections written")
