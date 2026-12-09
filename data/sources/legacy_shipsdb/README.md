# Legacy shipsdb.mdb export subset

Gzipped JSON copies of the 8 December 2026 shipsdb.mdb export. SHA-256 values
match `MANIFEST.md` for the uncompressed JSON. Do not publish UserInfo,
Permissions, or HitLog; they are not in this folder.

| File | Rows | Table | Used by |
| --- | ---: | --- | --- |
| `ship_sched.json.gz` | 25246 | ship_sched | `tools/fill_legacy_pi.py`, `tools/import_legacy_sched.py` |
| `old_Ship_sched.json.gz` | 3746 | old_Ship_sched | `tools/import_legacy_sched.py` |
| `Cruise_plan_FY2002.json.gz` | 166 | Cruise_plan_FY2002 | `tools/import_legacy_sched.py` |
| `European.json.gz` | 923 | European | `tools/fill_legacy_european.py` |

`European.json.gz` excludes contact_email, Contact, Phone, Fax, and Email.
Those columns were in the original 127-column dump and are not committed.
A few Notes values that were only a second-contact block were cleared so the
committed file has no email addresses. Two Operator_Add3 cells that stored
only a telephone number were cleared. Phone numbers remaining in free-text
fields (cell, sat, telex/sat, and Inmarsat numbers) were replaced with
`[phone removed]`; the rest of those strings was kept.

License: CC BY 4.0. Doug confirmed the schedule, PI names, and European ship
fields (other than personal contact columns) are public.
