# Platform registry Stage 3 (retired, lost, dormant, Rutgers), 7 December 2026

Adds the 9 retired_adds, the 4 optional_retired_adds, and three Rutgers student/education platforms (REMUS, WasteShark, Yuco). Jaiabot is omitted: the RUCOOL page does not state a class and the schema has no unknown/other class. No new public pages or nav entries. Schema version stays **0.5-draft**. The `generated` date on `data/platforms.json` and `data/institutions.json` is 2026-12-07.

This note is documentation for review; it is not a site page.

## 1. Status

**Lost** (added in Stage 1) is used for vehicles reported lost at sea and not recovered: `whoi-nereus`, `whoi-abe`, and `jamstec-kaiko-original`. All other retired adds stay **Retired**, except `hurl-pisces-iv`, which is **Dormant** because no source calls it retired (UH says it remains in storage; HURL says operations are suspended until further notice).

Rutgers adds that are named on the operator page without dated use are stored as **Unknown**.

`provenance.confidence` is not stored. Stage A dropped that field.

## 2. Records

Exactly the 16 ids in `tools/apply_platform_stage_3.py` (`STAGE3_IDS`). Field values come from the Stage 3 spec bodies, with owner overrides for Lost vs Retired, `usn-nr1` class HOV, Rutgers class choices, and `mbari-tiburon` lineage `replaced_by` `mbari-doc-ricketts`.

Nereus 9,990 m is an observed depth when lost, stored as a spec, not `depth_rating_m`.

## 3. Rutgers

Added: `rutgers-remus` (AUV, quantity null, class record), `rutgers-wasteshark` (USV), `rutgers-yuco` (AUV from page wording that it swims with side scan sonar). Operator affiliation is `rutgers`. Manufacturer, model and quantity are null. Source `rucool-robotics`.

Not added: unnamed Autonomous Surface Vehicle (hold); Jaiabot (no class); no change to `rucool-uas`; no Slocum glider fleet change.

## 4. Aliases

`MV-1069` -> `mbari-tiburon`, `MV-0973` -> `jamstec-shinkai2000`, `MV-0878` -> `hurl-rcv150`. `MV-0094` (Argo II) stays unaliased. Those three MV ids are dropped from institution `vessel_ids`. `legacy_vessel_record` copies the directory row and drops any vendor tracking URL.

## 5. Renderer

`platform.html` links lineage `replaces` / `replaced_by` when the value is a platform id or a matching name, including arrays. Archive `extra_urls` on a record are listed under Sources. Lost, Retired and Dormant already sit in the platforms list filter and badges from Stage 1.

## 6. Validator

`python3 tools/apply_platform_stage_3.py --validate` checks that the 16 ids exist, classes and statuses are in the vocabulary, Lost/Dormant assignments match the owner override, every non-null `manufacturer_id` exists, every Stage 3 spec/affiliation/depth value has a `source_id`, lineage targets resolve, and the three aliases point at the new records.
