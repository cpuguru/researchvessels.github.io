# Platform registry Stage 1 (groundwork), 7 December 2026

Batch 1 schema and vocabulary, sources, manufacturers, institutions, aliases that point to existing platforms, spec updates on existing Ifremer and affiliation records, and `manufacturer_id` assignments. Stage 2 (new platform records, including lost and retired vehicles) and Stage 3 (Rutgers additions) are not in this change. Schema version stays **0.5-draft**. The `generated` date on `data/platforms.json` and `data/institutions.json` is 2026-12-07.

This note is documentation for review; it is not a site page.

## 1. Vocabulary

- **platform_class `drill`**: seafloor drill rigs (MeBo70, MeBo200 in a later stage). Added to `vehicle_classes`, `RVP.CLASSES`, `RV.VEHICLE_CLASSES` and labels. No `crawler` class.
- **status `Lost`**: platforms only. Reported lost at sea and not recovered. Ships that were lost still map to Retired (`RV.normStatus`). No platform uses Lost yet; the label is in filters, legends, badges and `status_labels`.
- **status `Dormant`**: already present. Left in place.
- **Retired** on platforms no longer says "lost". Ship Retired wording in `assets/app.js` is unchanged.

## 2. Manufacturer fields

Each platform record now has `manufacturer_id` (string or null) pointing at `data/manufacturers.json`. Optional `manufacturer_note` and `manufacturer_basis` (`operator_page`, `maker_page`, `own_source`, `maker_page_product_name`). The free-text `manufacturer` field is kept for display until a validator confirms every non-null id.

Maker-page rule (approved): a manufacturer may be set when the maker's own page lists the same model name (`manufacturer_basis` `maker_page_product_name`). Applied to `ud_275`, `sams-remus` and `noaa-uxsoc-kelpie`. `ud-ecomapper` stays null: no YSI maker-page source is in `sources_add` or on the record.

Platform pages show the maker name and, when `manufacturers.json` has a URL, a "(maker site)" link. External links use `target="_blank"` `rel="noopener"` via the shared helper.

## 3. manufacturers.json

The seven UG2 starter rows keep their original fields. New fields (`country`, `aliases`, `ror_id`, `wikidata_id`, `parent_id`, `parent_note`, `source_ids`, `note`) are null or empty on those rows except Teledyne Webb Research.

The existing id `teledyne` is kept (not renamed to teledyne-webb-research). Name is now "Teledyne Webb Research", with `parent_id` `teledyne-marine`. Hydroid `parent_id` is `hii`, sourced from the HII 2020-03-26 acquisition release. Teledyne Gavia and Teledyne Oceanscience also sit under Teledyne Marine. Kongsberg, OceanServer to L3Harris, and Schilling to TechnipFMC are not collapsed beyond the spec sources.

There is no public manufacturers list page in this stage. Maker names still render on `platform.html` (linked to the official URL when `manufacturers.json` has one). Home stays first in the nav.

## 4. Institutions

Added: `mbari`, `gfoe`, `cssf`, `uh-manoa`, `hurl`, `idsse`, `ndsc`, `niot`, `uib`. Saildrone Inc. already exists from Stage A and was not duplicated. UiB ROR is https://ror.org/03zga2b32 (looked up 2026-12-07). SOI ROR https://ror.org/02bkxyz57 and country US; OET ROR https://ror.org/00rnnfh78.

MBARI `vessel_operator_match` is "Monterey Bay Aquarium Research Institute". Directory operator strings are "Monterey Bay Aquarium Research Institute (MBARI)", so `vessel_ids` stay empty. That match is not inferred.

## 5. Aliases

Only `MV-0495` -> `jamstec-kaiko` is applied in this stage. The other `platform_aliases_add` targets (Ventana, Tiburon, ROPOS, Hyper-Dolphin, Shinkai 2000, RCV-150) are not existing platform records yet. `MV-0094` (Argo II) is left as a vessel entry. The second ROPOS vessel `MV-0895` is also skipped until `cssf-ropos` exists.

`legacy_vessel_record` for Kaiko copies the vessel-directory row. That row's URL is researchvessels.org.

## 6. Spec updates on existing platforms

Ifremer detail pages (accessed 2026-12-06) update Nautile, Victor 6000, Ariane, UlyX and AsterX/IdefX. Nautile endurance is left blank because the detail page (11 h) and the overview page (8 h) disagree; both quotes sit in the comment. UlyX endurance is 16 to 21 h and speed is the m/s wording from the detail page, replacing the unsourced [24, 48] h and [0, 4] kn figures.

## 7. Validator

`python3 tools/apply_platform_stage_1.py --validate` checks that every non-null `manufacturer_id` exists, every `parent_id` exists, every `platform_aliases` key is in `vessels.json` and every value is in `platforms.json`, and that Lost, Dormant and drill are in the vocabulary.
