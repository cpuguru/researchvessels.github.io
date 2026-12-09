# Legacy shipsdb.mdb schedule export

Gzipped JSON copies of the 8 December 2026 shipsdb.mdb export. SHA-256 values
match `MANIFEST.md` for the uncompressed JSON. Do not publish UserInfo,
Permissions, or HitLog; they are not in this folder.

| File | Rows | Table | Used by |
| --- | ---: | --- | --- |
| `ship_sched.json.gz` | 25246 | ship_sched | `tools/fill_legacy_pi.py`, `tools/import_legacy_sched.py` |
| `old_Ship_sched.json.gz` | 3746 | old_Ship_sched | `tools/import_legacy_sched.py` |
| `Cruise_plan_FY2002.json.gz` | 166 | Cruise_plan_FY2002 | `tools/import_legacy_sched.py` |

License: CC BY 4.0. Doug confirmed the schedule and PI names are public.
