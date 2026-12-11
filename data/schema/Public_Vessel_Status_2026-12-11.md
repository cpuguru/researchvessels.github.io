# Public vessel status, 11 December 2026

`data/vessels.json` is a bare array. There is no JSON Schema for it. This note is the field change for the public download.

The site already showed reviewed status from `data/vessel_status.json` (generated 2026-11-28). The download previously published only the old `status` value. Both are on the download now.

## Fields

| Field | Meaning |
| --- | --- |
| `status` | Reviewed ship status. One of Active, Listed, Probable, Dormant, Unconfirmed, Under Construction, Retired. Same vocabulary as `RV.STATUS_LEVELS` in `assets/app.js`. |
| `legacy_status` | Previous public value, unchanged: `active`, `out of service`, `under construction`, or null. Ten records had no `status` key; those are null. |
| `status_date` | Overlay evidence date. A `YYYY-MM-DD` date, a year (`YYYY`), or null. Copied as stored. Not renamed to `status_reviewed`. |
| `status_source` | Overlay source name, or null. |

`status_basis`, `status_url`, and `schedule` stay on the overlay only. They are not copied onto `vessels.json`.

## How `status` is chosen

Same rule as `RV.normStatus` and `RV.vessels()` in `assets/app.js`:

- An overlay row's `status` wins.
- With no overlay, legacy `active`, `Unknown`, and null become Unconfirmed. `out of service` becomes Retired. `under construction` becomes Under Construction. A legacy `active` record is never marked Active from that value alone.

Six records have no overlay row: MV-0054, MV-0280, MV-0462, MV-0974, MV-1092, MV-1099. Each `legacy_status` is `active`, so `status` is Unconfirmed. They are platform aliases. The ship page redirects to the platform page. The platform status (Unknown or Active) is a different vocabulary and is not copied.

On 39 records the overlay's own `legacy_status` differs from the value that was in the public download. The download keeps the public value. `data/vessel_status.json` was not edited.

## Files

`python3 tools/apply_public_status.py` rewrites `data/vessels.json` and `data/vessels.js`. `python3 tools/build_api_v1.py` copies the registry to `api/v1/vessels.json` and lists `api/v1/vessel_status.json` in `api/v1/index.json`.

Pages still read the overlay in `assets/app.js`, so the badge does not change when the download is updated.
