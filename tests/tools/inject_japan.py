#!/usr/bin/env python3
"""Hostile values for the 2026-11-28 Japan fleet fields (new vessels MV-1183..MV-1188, changed Japanese vessels, ICES codes, owners and
operators, status rows, links, home ports, identifiers/specs/equipment/timeline/relations/sources/status notes, 22 new institutions,
platform sources, resources) in the XSS clone.
Run after inject_xss_phase2.py: python3 tools/inject_japan.py /tmp/rv_xss/site"""
import json
import sys
from pathlib import Path

DEST = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/rv_review_xss")
P = '<img src=x onerror="window.__pwn=61"></script><script>window.__pwn=62</script>'
Q = '"><img src=x onerror="window.__pwn=63">'
JS = "javascript:window.__pwn=64"
NEW = ["MV-1183", "MV-1184", "MV-1185", "MV-1186", "MV-1187", "MV-1188"]
CHG = ["MV-0201", "MV-0496", "MV-0632", "MV-0498", "MV-0503", "MV-0528", "MV-0947", "MV-0978", "MV-0414", "MV-0901", "MV-0902", "MV-0977", "MV-0392"]
INST = ["utokyo", "aori", "fra", "fra-fri", "fra-fti", "nfu", "jfa", "jma", "jcg", "jcg-hod", "nipr", "jmsdf", "hokudai", "nagasaki-u", "kagoshima-u", "tumsat",
        "mie-u", "hiroshima-u", "tokai-u", "nme", "mwj", "mol", "jamstec"]


def read_js(name, var):
    t = (DEST / "data" / name).read_text(encoding="utf-8")
    i = t.index("window." + var + "=") + len("window." + var + "=")
    return json.loads(t[i:].rstrip().rstrip(";"))


def write_js(obj, name, var):
    body = (json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
            .replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))
    (DEST / "data" / name).write_text("/* injected japan */\nwindow." + var + "=" + body + ";\n", encoding="utf-8")


V = read_js("vessels.js", "RV_VESSELS")
for n, v in enumerate(V):
    if v["id"] in NEW or v["id"] in CHG:
        k = (NEW + CHG).index(v["id"]) % 3
        v.update({"name_variants": ["x", P, Q, None, 7], "ices": [P, Q, "49ZZ"][k], "owner": [Q, P, Q][k], "operator": [P, Q, P][k], "homeport": [Q + P, P, Q][k], "built": [P, Q, P][k], "len": [P, Q, "x"][k],
                  "url": JS, "src": P, "cs": [P, Q, P][k], "imo": [Q, P, Q][k], "mmsi": [P, P, Q][k], "gt": Q, "hull": P, "cs_former": P, "mmsi_former": Q})
        if v["id"] in ("MV-0632", "MV-0503", "MV-0947", "MV-0528"):
            v["status"] = "out of service" + P
    if v["id"] == "MV-0392":
        v["operator"] = P
write_js(V, "vessels.js", "RV_VESSELS")

st = read_js("vessel_status.js", "RV_VSTATUS")
for vid in NEW + CHG:
    row = st["vessels"].get(vid)
    if row:
        row.update({"status_basis": "Basis " + P, "status_source": Q, "status_url": JS, "status_date": P})
        if "schedule" in row:
            row["schedule"] = {"kind": "operator", "label": P, "url": JS}
st["vessels"]["MV-0632"].update({"status": "Retired", "status_url": "data:text/html," + P})
st["vessels"]["MV-1183"].update({"status": "Under Construction", "status_basis": Q + P})
write_js(st, "vessel_status.js", "RV_VSTATUS")

ex = read_js("vessel_extra.js", "RV_EXTRA")
for vid in NEW + CHG:
    x = ex["vessels"].get(vid)
    if not x:
        continue
    for key, base in (("identifiers", {"label": P, "value": Q, "source_url": JS, "note": P}), ("specs", {"label": Q, "value": P, "source_url": "vbscript:x", "note": Q}),
                      ("timeline", {"date": P, "event": Q, "source_url": JS})):
        rows = x.setdefault(key, [])
        if rows:
            rows[0].update(base)
        rows.append(dict(base))
    eq = x.setdefault("equipment", [])
    if eq:
        eq[0].update({"group": P, "items": [P, Q, None, 3, {"a": 1}], "source_url": JS})
    eq.append({"group": Q, "items": "not-a-list" + P, "source_url": "data:text/html," + P})
    rel = x.setdefault("relations", [])
    rel.append({"rel": "successor", "id": "MV-0118" + Q, "name": P, "text": P, "note": Q})
    rel.append({"rel": P, "id": "MV-0437", "text": Q, "note": P})
    if rel[0].get("id") in ex["vessels"]:
        rel[0].update({"text": P, "note": Q})
    x.setdefault("sources", []).extend([{"title": P, "url": JS}, {"title": Q, "url": "vbscript:x"}])
    x["status_note"] = {"text": "Note " + P, "sources": [{"title": P, "url": JS}, {"title": Q, "url": "https://evil.example/" + Q}]}
write_js(ex, "vessel_extra.js", "RV_EXTRA")

lk = read_js("vessel_links.js", "RV_LINKS")
for vid in NEW + CHG:
    if vid in lk["links"]:
        lk["links"][vid].update({"institution_url": JS if vid != "MV-1184" else "https://evil.example/" + Q, "source": P, "note": Q, "checked": P})
write_js(lk, "vessel_links.js", "RV_LINKS")

ins = read_js("institutions.js", "RV_INSTITUTIONS")
for i in ins["institutions"]:
    if i["institution_id"] in INST:
        n = INST.index(i["institution_id"]) % 3
        i.update({"name": [i["name"] + P, P, Q][n], "short_name": [Q, P, P][n], "aliases": ["x", P, Q, None], "note": [P, Q, P][n], "url": [JS, "data:text/html," + P, "vbscript:x"][n],
                  "ror_id": [Q, P, JS][n], "contact_url": JS, "vessel_operator_match": [P, Q], "source_ids": [P, Q] + list(i.get("source_ids") or []),
                  "type": [P, Q, "x"][n], "country": [Q, P, "x"][n]})
        if i["institution_id"] in ("aori", "fra-fri", "fra-fti", "nfu", "jcg-hod"):
            i["parent_id"] = "x" + Q
        if i["vessel_ids"]:
            i["vessel_ids"] = list(i["vessel_ids"]) + [P, Q]
write_js(ins, "institutions.js", "RV_INSTITUTIONS")

pl = read_js("platforms.js", "RV_PLATFORMS")
for sid, s in pl["sources"].items():
    if sid.startswith(("ror-", "cao-", "jamstec-ships", "fra-ships", "jfa-", "jma-", "jcg-", "jmsdf-", "nipr-", "kaiyodai-", "kagoshima-", "nagasaki-", "mie-", "hiroshima-", "tokai-", "mol-", "ices-")):
        s.update({"title": P, "url": JS if len(sid) % 2 else "vbscript:x", "publisher": Q})
write_js(pl, "platforms.js", "RV_PLATFORMS")

rs = read_js("resources.js", "RV_RESOURCES")
for g in rs["other_sites"]:
    for it in g["items"]:
        if it["url"].startswith(("https://www8.cao.go.jp/", "https://www.data.jma.go.jp/kaiyou/db/vessel_obs", "https://www1.kaiho.mlit.go.jp/info/vessels", "https://www.fra.go.jp/home/about/gyogyou")):
            it.update({"title": P, "desc": Q, "url": JS, "region": P, "check": {"result": P, "status": Q, "date": P}})
write_js(rs, "resources.js", "RV_RESOURCES")
(DEST / "data/resources.json").write_text(json.dumps(rs, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

po = read_js("ports.js", "RV_WPI")
for vid in NEW + CHG:
    if vid in po["home"]:
        po["home"][vid] = P if vid != "MV-1184" else Q
write_js(po, "ports.js", "RV_WPI")
print("japan injections written to", DEST)
