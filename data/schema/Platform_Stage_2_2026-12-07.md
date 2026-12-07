# Platform registry Stage 2 (30 new records), 7 December 2026

Adds the 30 batch 1 Stage 2 platform records, their operator-page sources, affiliations, and three vessel-directory aliases. Stage 3 (retired, lost, optional retired, Rutgers, hold/skip) is not in this change. No new public pages or nav entries. Schema version stays **0.5-draft**. The `generated` date on `data/platforms.json` and `data/institutions.json` is 2026-12-07.

This note is documentation for review; it is not a site page.

## 1. Status vocabulary

Spec status **Listed** is not a platform status (Stage A replaced it with **Unknown**). Owner override: use only the existing vocabulary. Adds that the spec labelled Listed are stored as Unknown, with a basis that the operator page was checked on 2026-12-06. Dated use noted in pass 1 (for example dive counts) is kept in `status_basis` but does not change the stored status. **Probable** and **Under Construction** are stored as given. **Lost** is unused in this stage.

## 2. Records

Exactly the 30 ids in `adds[]`. Field values come from that spec, `adds[].notes`, and pass 1 section 2 text for those items. Only values from URLs marked [direct] on an operator or maker page are stored. Search-excerpt-only URLs, [secondary] figures, and "values not copied" datasheets are not used as spec sources.

`platform_class` follow the spec, including AUV for Benthic Rover (no crawler class) and ROV for Argus (OET's term). MeBo70 and MeBo200 use class `drill`.

## 3. Aliases

`MV-1110` -> `mbari-ventana`, `MV-0896` -> `cssf-ropos`, `MV-0430` -> `jamstec-hyper-dolphin`. Tiburon, Shinkai 2000, RCV-150 and Argo II (`MV-0094`) stay unaliased. The second ROPOS vessel `MV-0895` stays a vessel entry.

Those three MV ids are dropped from institution `vessel_ids`. `legacy_vessel_record` copies the directory row and drops any vendor tracking URL.

## 4. Sources

Operator-page sources are added with accessed 2026-12-06. Existing Stage 1 sources (`whoi-deepseachallenger`, `whoi-seasoar`, `geomar-anton-luise-spec`, `marum-mebo200`, `jamstec-mare3-vehicles`, `mbari-news-ventana`, `ise-ventana`, `mbari-tiburon-legacy`) are reused, not duplicated.

Pass 1 placeholder URLs for NIWA DTIS, NDSC Jiaolong, IDSSE Shenhaiyongshi and Fendouzhe, and NIOT ROSUB 6000 are replaced by the [direct] operator pages. Jiaolong observed maximum 7,062 m is sourced to `https://www.ndsc.org.cn/News/Details/d2e3de15-331b-47b4-8fc6-e540d26f38d5` with `kind: observed_max` and no rated depth. Fendouzhe stores 11,000 m as the operating depth; 10,909 m is a comment only.

NDSC is recorded as operator of Jiaolong. COMRA is not recorded as owner. No ROR is added for NDSC.

## 5. Renderer

`platform.html` lists `depth_rating_m.observed_max` even when the rated `value` is null, so an observed-only depth can show. `assets/platforms.js` COUNTRY includes NZ.

## 6. Validator

`python3 tools/apply_platform_stage_2.py --validate` checks that the 30 ids exist, classes and statuses are in the vocabulary, Listed is not stored, every non-null `manufacturer_id` exists, every Stage 2 spec/affiliation/depth/support-vessel value has a `source_id`, and the three aliases point at the new records.
