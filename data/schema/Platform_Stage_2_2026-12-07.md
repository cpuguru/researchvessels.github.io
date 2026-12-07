# Platform registry Stage 2 (30 new records), 7 December 2026

Adds the 30 batch 1 Stage 2 platform records, their operator-page sources, affiliations, and three vessel-directory aliases. Stage 3 (retired, lost, optional retired, Rutgers, hold/skip) is not in this change. No new public pages or nav entries. Schema version stays **0.5-draft**. The `generated` date on `data/platforms.json` and `data/institutions.json` is 2026-12-07.

This note is documentation for review; it is not a site page.

## 1. Status vocabulary

Spec status **Listed** is not a platform status (Stage A replaced it with **Unknown**). Owner override: use only the existing vocabulary. Adds that the spec labelled Listed are stored as Unknown, with a basis that the operator page was checked on 2026-12-06 and no dated use was confirmed. **Probable** and **Under Construction** are stored as given. **Lost** is unused in this stage.

## 2. Records

Exactly the 30 ids in `adds[]`. Field values come from that spec and `adds[].notes`. The pass 1 report `batch1_candidates_2026-12-06.md` is not in the repo; values that lived only in that file were left out.

`platform_class` follow the spec, including AUV for Benthic Rover (no crawler class) and ROV for Argus (OET's term). MeBo70 and MeBo200 use class `drill`.

## 3. Aliases

`MV-1110` -> `mbari-ventana`, `MV-0896` -> `cssf-ropos`, `MV-0430` -> `jamstec-hyper-dolphin`. Tiburon, Shinkai 2000, RCV-150 and Argo II (`MV-0094`) stay unaliased. The second ROPOS vessel `MV-0895` stays a vessel entry.

Those three MV ids are dropped from institution `vessel_ids`. `legacy_vessel_record` copies the directory row and drops any vendor tracking URL.

## 4. Sources

New operator-page sources are added with accessed 2026-12-06. Existing Stage 1 sources (`whoi-deepseachallenger`, `whoi-seasoar`, `geomar-anton-luise-spec`, `marum-mebo200`, `jamstec-mare3-vehicles`, `mbari-news-ventana`, `ise-ventana`, `mbari-tiburon-legacy`) are reused, not duplicated.

Five spec `primary_url` values were placeholders pointing at the missing pass 1 file (NIWA DTIS, NDSC Jiaolong, IDSSE Shenhaiyongshi and Fendouzhe, NIOT ROSUB 6000). Those records are identity-only: no sourced depth, mass, or affiliation was stored, because a value without a `source_id` is not allowed.

## 5. Renderer

`platform.html` now lists `depth_rating_m.observed_max` even when the rated `value` is null, so an observed-only depth can show. `assets/platforms.js` COUNTRY includes NZ.

## 6. Validator

`python3 tools/apply_platform_stage_2.py --validate` checks that the 30 ids exist, classes and statuses are in the vocabulary, Listed is not stored, every non-null `manufacturer_id` exists, every Stage 2 spec/affiliation/depth/support-vessel value has a `source_id`, and the three aliases point at the new records.
