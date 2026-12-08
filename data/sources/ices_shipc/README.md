# ICES SHIPC (8 December 2026)

Public ICES Platform Codes, code type SHIPC (SeaDataNet Ship and Platform Codes).

- Code type guid: `7f9a91e1-fb57-464a-8eb0-697e4b0235b5`
- List: https://vocab.ices.dk/services/api/Code/7f9a91e1-fb57-464a-8eb0-697e4b0235b5
- Detail: https://vocab.ices.dk/services/api/CodeDetail/7f9a91e1-fb57-464a-8eb0-697e4b0235b5/{code guid}
- NERC C17 pages used as the public link for each stored code: https://vocab.nerc.ac.uk/collection/C17/current/{code}/

Fetched 2026-12-08 17:45Z to 17:55Z. 13,677 CodeDetail calls, no errors. There is no bulk CSV of the attributes; each code was requested on its own.

`tools/apply_ices_shipc.py` applied two steps against origin/main at c49148d (1,199 vessels):

1. Fill empty `ices`, `imo`, and `cs` on exact matches (IMO plus name). A second live SHIPC code for the same IMO goes on `ices_former`. Non-empty values are never overwritten.
2. Add class 31 research vessels that are not deprecated, have an IMO that passes the check digit, and do not share that IMO with a registry record. Same-IMO SHIPC pairs become one hull. Historic hulls (a Decommissioned date in SHIPC) are included so scientists can match published data to the ship that collected it. Ships with no ICES end date are Listed, not Active.

Held rows, collisions, class 34/3D, keyword hints, deprecated entries, and platform-name hits are listed in `data/review/ices_shipc_held.md`. Applied rows are in `data/review/ices_shipc_applied.json`.

The 2026-12-04 identifier crosswalk in `data/id_sources.json` is a historical snapshot and was not rewritten.
