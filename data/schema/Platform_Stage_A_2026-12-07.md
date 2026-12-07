# Platform registry Stage A, 7 December 2026

Owner decisions on the institution-grouped platform registry (commit ff9bdae, 26 November 2026). Stage B (fleet/class restructuring and a fixed spec label list) is a later change. This note is documentation for review; it is not a site page.

Schema version stays **0.5-draft**. The `generated` date on `data/platforms.json` and `data/institutions.json` is 2026-12-07.

## 1. Status: Unknown, not Listed, on platforms only

Forty platform records whose status was `Listed` ("listed as current, no dated use checked") now have status `Unknown` ("no dated use confirmed"). `status_labels` in `data/platforms.json` no longer includes Listed. `assets/platforms.js` has its own `RVP.STATUSES`, `RVP.STATUS_HELP`, `RVP.normStatus` and `RVP.statusBadge`.

Ship vocabulary is unchanged in `assets/app.js` (`RV.STATUS_LEVELS` still includes Listed). `RV.normStatus('Unknown')` is still `Unconfirmed` for ships. Platform pages must not send status through `RV.normStatus`. Old `platforms.html?status=Listed` links map to Unknown.

Unconfirmed is unchanged: existence not independently verified.

## 2. Vehicle types

- **whoi-sentry** (`platform_class` AUV). WHOI NDSF and WHOI vehicle pages describe Sentry as an autonomous underwater vehicle (AUV), not a UAV. Sources: https://ndsf.whoi.edu/sentry/ and https://www.whoi.edu/what-we-do/explore/underwater-vehicles/auvs/sentry/ (new `whoi-sentry-page`). Alias `UAV Sentry` is kept as the old vessel-directory name. Hidden vessel MV-1092 is named Sentry, with former name UAV Sentry.
- **whoi-dsl120a** (`platform_class` towed). WHOI describes DSL-120A as a deep-towed sidescan sonar on a tethered fiber-optic cable, not an ROV. Closest existing class: towed. Sources: https://www.whoi.edu/what-we-do/explore/underwater-vehicles/towed-vehicles/dsl-120a/ (new `whoi-dsl120a-page`) and the existing specifications page. Alias `DSL-120A (ROV)` is kept. Hidden vessel MV-0280 is named DSL-120A, with former name DSL-120A (ROV).

## 3. ONR ROR

Looked up both candidates on the public ROR v2 API on 2026-12-07:

- https://api.ror.org/v2/organizations/00rk2pe57 : Office of Naval Research, Arlington VA, US, types funder and government, Wikipedia / Wikidata Q1063818, https://www.onr.navy.mil/, established 1946.
- https://api.ror.org/v2/organizations/01awap711 : same display name, but London, GB, type other, http://www.onr.navy.mil/en/ (ONR Global).

`onr.ror_id` is https://ror.org/00rk2pe57. Source `ror-onr`.

## 4. Deep Venture length

WHOI vehicle page https://www.whoi.edu/what-we-do/explore/underwater-vehicles/auvs/deep-venture/ prints `8m x 1.0m x 1.3m (70.9 x 39 x 51 inches)`. 70.9 in is 1.8 m, so 8 m is a typo.

WHOI press release 20 November 2026 https://www.whoi.edu/press-room/news-release/deepventure-launch/ gives 72 in L x 60 in W x 56 in H.

The two WHOI figures disagree, so **length is left blank** (`value` null, shown as "not published") with the conflict in the comment and a record note. Source `whoi-deepventure-launch` was added. Width 1.0 m and height 1.3 m match the vehicle-page inches and were left in place; the press-release width and height were not applied.

https://hadex.whoi.edu/technology/ lists 68 in L x 40 in W x 51 in H for the Orpheus / hadal prototype, not clearly Deep Venture, so it was not used.

## 5. Owner/operator coverage, then drop free-text fields

`tools/apply_platform_stage_a.py --check-only` compared `owner_org`, `operator_org` and `operating_unit` on all 99 platform records to affiliated institutions (name, short_name, aliases, vessel_operator_match, and parents).

Result before any write:

- 51 records had owner_org, 72 operator_org, 43 operating_unit.
- **98 of 99 covered.**
- One gap: **noaa-saildrone** `owner_org` "Saildrone Inc." was not an institution. The affiliation already noted that Saildrone owns and operates the vehicles and NOAA buys data.

Fix: added institution `saildrone` (no ROR record found under that name) as owner and operator, and changed the NOAA affiliation on that record from operator to funder, citing `saildrone-contact` and `omao-uxsoc-2024`. After that, **0 gaps**.

Then dropped `owner_org`, `operator_org`, `operating_unit` and `provenance.confidence` from every platform record. Renderers, filters, VCF prefill and search now use affiliation links (`RVP.ownerLabel` / `RVP.operatorLabel`).

Not silently lost:

- **whoi-deep-venture** operator_org was WHOI; the affiliation is developer only. The cited WHOI page says developed by WHOI, not operated, so no operator role was invented. Same organisation is on the record.
- Affiliation notes that say "From owner_org." were kept as historical notes on the links.
- `legacy_vessel_record.operator` on merged vessels was not touched.

## Stage B notes (not done here)

- Fleet/class restructuring and a fixed spec label list.
- DSL-120A was transferred from NDSF/WHOI to the Hawaii Mapping Research Group in May 2007 (WHOI towed-vehicle page). Operator is still recorded as WHOI.
- Deep Venture: the 20 Nov 2026 press release describes a June 2026 Alvin companion dive. That dated use could support Active; this change left the record as Unknown with the other former Listed platforms.
- Deep Venture width/height: vehicle page 1.0 m / 1.3 m vs press release 60 in / 56 in. Length was the only field blanked.
- NASA JPL is named as a Deep Venture collaborator in notes only, not as an affiliation.
- Saildrone has no ROR id in this registry.
