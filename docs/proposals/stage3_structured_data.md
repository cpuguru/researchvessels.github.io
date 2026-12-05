# Stage 3: schema.org JSON-LD on static vessel pages

Approved 2026-12-05. Doug confirmed the suggested answer on every open question. This file is that plan. The generator in `tools/build_vessel_pages.py` implements it.

Repo read: `https://github.com/cpuguru/researchvessels.github.io`, `main` at `86f315f` (PR #61, stage 1). Stage 2 (internal link switch) is in progress elsewhere and is not a dependency. Canonical URLs, breadcrumbs, and the existing JSON-LD already use `/vessels/MV-xxxx.html`.

## Confirmed answers

1. Keep `@type` `Vehicle` with `additionalType` "Research vessel" for ships.
2. Use "Remotely operated vehicle", "Human occupied vehicle", and "Fixed-wing aircraft" for the 25 non-ship pages.
3. Owner and operator Organizations are name only, no URL.
4. The measured-spec subset for the 60 detailed ships is length, beam, max draft, max speed, and gross tonnage only.
5. When sourced and directory figures conflict and the page shows no single number, omit the field; otherwise emit only the value the page shows.
6. Include rebuilt year.
7. No VesselConnect URLs in `sameAs` and no VesselConnect credits. Leave existing "Also on VesselConnect" HTML lines alone.
8. Give the home-page Dataset `@id` `https://researchvessels.org/#vessel-registry` and link to it with `subjectOf` / `isPartOf`.
9. The breadcrumb stays "Vessel directory > Name" in both HTML and JSON-LD.
10. Keep the JSON-LD pretty-printed.

## 1. What is already true

Stage 1 already emits a JSON-LD `Vehicle` block on all 1,193 content pages, via `tools/build_vessel_pages.py` (`json_ld()` plus the `graph` dict in `page_html()`). The 10 alias and merged-id stubs have `noindex`, a canonical to the surviving URL, and no JSON-LD.

A typical stage 1 block (Atlantis, `MV-0112`) already has:

- `@type` `Vehicle`, `additionalType` "Research vessel", `name`, `url`, `description`
- `identifier` `PropertyValue` entries for IMO, MMSI, ICES, WOD, hull number, registry id, and Wikidata when those fields exist
- `callSign` when present
- `owner` as an `Organization` with a name only
- `sameAs` for Wikidata, the R2R vessel URL, and Wikipedia when present
- `publisher` as ResearchVessels.org

It does not yet have operator, flag, homeport, length or other dimensions, year built or delivery, registry status, legacy shipID, a Dataset link, or a `BreadcrumbList`. Official operator ship pages from `data/vessel_links.json` are not in `sameAs` (Atlantis has a verified WHOI page, but stage 1 omits it).

The home page already has the site-level `Dataset` block proposed in `docs/proposals/crawlable_vessel_pages.md` section (e). It has no stable `@id` yet, so vessel pages cannot point at it cleanly.

`json_ld()` already serializes with `json.dumps` and replaces `<` with `\u003c`, and it already folds en and em dashes to ASCII hyphens. The `--self-test` case `json ld breakout` covers a `</script>` value. That escaping should stay.

## 2. Goal, and what this will not do

The goal is to give crawlers a complete, honest description of each ship (or other platform) as an entity, and to tie each record to the existing registry `Dataset`. The visible HTML stays the source of truth. JSON-LD should only repeat facts the page already shows, and should omit anything the page does not show.

Realistic search benefit:

- Google does not have a research-vessel, ship, or boat rich result. Schema.org still has no `Boat` or `CruiseShip` type (both 404, and the 2026-12-04 check in the proposal still holds; the full type tree under `Vehicle` is still only `BusOrCoach`, `Car`, `Motorcycle`, and `MotorizedBicycle`). An open Schema.org issue from October 2026 proposes a `Boat` type, but it is not in the vocabulary and must not be used.
- Google's vehicle-listing rich results were for cars offered for sale, and Google [phased that feature out in June 2025](https://developers.google.com/search/blog/2025/06/simplifying-search-results) and removed the docs and Search Console reporting in September 2025. They would not have applied here anyway.
- `Product` markup is for offers, reviews, or aggregate ratings. This registry does not sell ships. Do not type pages as `Product`.
- What can help: entity understanding (identifiers, official URLs, owner and operator names), a breadcrumb trail in Google Search (this is a supported rich result), and Dataset Search for the home-page `Dataset` (already present). Breadcrumbs are not guaranteed to appear.

Do not promise rich snippets for ships. Do not add credit or attribution lines for VesselConnect.org in this work. Doug said that data came mostly from him, so no new VesselConnect credit is needed. Existing VesselConnect mentions already on the site are noted in section 9 and are left alone unless Doug asks to change them.

## 3. Recommended graph shape

One `<script type="application/ld+json">` per content page, with `@context` and an `@graph` of three nodes:

1. A `Vehicle` at `@id` `https://researchvessels.org/vessels/MV-xxxx.html#vessel`. This is the ship (or other platform).
2. A `WebPage` at `@id` `https://researchvessels.org/vessels/MV-xxxx.html`, with `mainEntity` pointing at the vehicle and `isPartOf` pointing at the registry Dataset. `isPartOf` belongs on a `CreativeWork` (the page), not on `Vehicle`.
3. A `BreadcrumbList` that matches the visible breadcrumb: Vessel directory (`https://researchvessels.org/vessels.html`) then the ship name (the page URL). This is the one supported rich-result type on these pages.

Link to the home Dataset by a stable fragment id, which should be added to the existing home-page block (a small `index.html` edit, not a second Dataset copy on every ship page):

```text
https://researchvessels.org/#vessel-registry
```

On the vehicle, use `subjectOf` for that Dataset (`subjectOf` means "a CreativeWork about this Thing", which is correct). Do not repeat the full Dataset (name, license, distribution) on all 1,193 pages. The proposal already said to keep Dataset on one site page.

`additionalType` should follow the registry record, not always say "Research vessel":

- `vehicle_class` `ship` or `type` `Vessel` (and not ROV/HOV): `Research vessel` (1,168 ships)
- `vehicle_class` `ROV` or a clearly remotely operated record: `Remotely operated vehicle`
- `vehicle_class` `HOV` or a crewed submersible: `Human occupied vehicle`
- `type` `Fixed-wing aircraft` (Cirrus, `MV-0211`): `Fixed-wing aircraft`

`Vehicle` remains the right core type for all of these (the definition covers land, water, and air). There are 25 content pages that are not ships (ROVs, HOVs, and one aircraft). Stage 1 currently labels all of them "Research vessel". That should be corrected in this change.

## 4. Property map

Omit a property when the value is missing, empty, or not shown on the page. Never guess, average, or fill from a timeline sentence.

### Vehicle (core, all content pages)

| Fact | JSON-LD | Source | Notes |
| --- | --- | --- | --- |
| Name | `name` | `vessels.json` `name` | Required. |
| Other names | `alternateName` | `name_variants`, `former_names` | Only the 20 and 18 rows that have them. |
| Kind | `additionalType` | `type` / `vehicle_class` | Text values as in section 3. |
| Page URL | `url`, `mainEntityOfPage` | Canonical URL | Already present. |
| Description | `description` | Same string as `meta name=description` | Already present. Keep them in sync. |
| Call sign | `callSign` | `cs` | Real `Vehicle` property. Do not put IMO in `vehicleIdentificationNumber` (that is a car VIN). 654 ships have a call sign. |
| IMO, MMSI, ICES, WOD, hull, registry id, Wikidata | `identifier` `PropertyValue` | Existing stage 1 fields | Keep the current `propertyID` strings and the ICES and Wikidata URLs. |
| Legacy shipID | `identifier` `PropertyValue`, `propertyID` `researchvessels.org shipID` | `rvorg` / `legacy_shipids.js` | In the original proposal sample, not yet in the generator. 945 rows have `rvorg`. |
| Owner | `owner` `Organization` with `name` only | `PARTY_LINE` when present, else `owner` | 750 rows, plus the Sikuliaq override. Do not invent an organization URL. |
| Operator | `additionalProperty` name `Operator` | `PARTY_LINE` when present, else `operator` | `operator` is not a property of `Vehicle`. Do not invent a role. 1,040 rows. |
| Flag / country | `additionalProperty` name `Flag / country` | `country` | Matches the visible label. Do not use `countryOfOrigin` (that is manufacturing origin, not flag state). 1,190 rows. |
| Homeport | `additionalProperty` name `Homeport` | directory `homeport` | Name string only, no coordinates. `homeLocation` is a Person property. 852 rows. A later World Port Index caption can wait. |
| Length | `additionalProperty` with a `QuantitativeValue` | Same choice the HTML already makes | See section 5. Schema.org has no `length` or `lengthOverall` property. `unitCode` `MTR`, `unitText` `m`. 1,091 directory lengths, and sourced LOA or length on most of the 60 detailed ships. |
| Year line | `additionalProperty` using the same label the page uses (`Year built`, `Delivered`, or `Commissioned`) | `YEAR_LINE` when present, else directory `built` | 891 directory years, plus 9 sourced year lines. Do not use `productionDate` or `dateVehicleFirstRegistered`. The Armstrong directory year 1992 is wrong; the page shows Delivered `2015-09-23`. |
| Rebuilt | `additionalProperty` name `Rebuilt`, value the year | `rebuilds.json` `rebuilt_year` | Only when the page shows it. Atlantis is 2021. Optional note text can stay out of JSON-LD to keep values clean. |
| Registry status | `additionalProperty` name `Registry status` | Public overlay status (Active, Listed, and so on) | Same badge the page uses, not the legacy `active` string. |
| Beam | `width` `QuantitativeValue` | sourced `beam_m` | Only the 31 detailed ships that have it. |
| Max speed | `speed` `QuantitativeValue` | sourced `speed_max_kn` | Only the 42 detailed ships that have it. `unitCode` `KNT` (UN/CEFACT knot), `unitText` `kn`. `speed` is a real `Vehicle` property. |
| Max draft | `additionalProperty` name `Maximum draft` | sourced `draft_max_m` | Only when present and not in an unresolved conflict (section 5). |
| Gross tonnage (ITC) | `additionalProperty` name `Gross tonnage (ITC)` | sourced `gross_tonnage_itc` if the page shows it, else directory `gt` | Dimensionless. 13 sourced, 675 directory. |
| Official and identity URLs | `sameAs` | See section 6 | Verified URLs only. |
| Dataset link | `subjectOf` | Home Dataset `@id` | See section 3. |
| Publisher | `publisher` | Existing Organization | Harmonize the URL to `https://researchvessels.org/` (home Dataset already uses the trailing slash; the generator currently omits it). |

Builder / manufacturer: `manufacturer` exists on `Product` and `Vehicle` inherits it, but `data/vessel_specs.json` has `builder` filled for 0 of 60 ships. Atlantis was built by Halter Marine, but that fact lives only in a timeline sentence. Leave `manufacturer` off until a curated builder field exists.

Science berths, range, displacement, lab areas, fuel, propulsion, and the rest of the 77 spec fields: do not dump them into JSON-LD by default. Several of those values disagree across sources (section 5), and crawlers get little from a long `additionalProperty` list. The default measured-spec subset is length, beam, maximum draft, maximum speed, and gross tonnage when those are clean. Expanding that subset is an open question.

UN/CEFACT codes to use if more quantitative fields are added later: `MTR` (metre), `MTK` (square metre), `MTQ` (cubic metre), `KMT` (kilometre; also keep `unitText` `km`), `KNT` (knot), `TNE` (tonne, 1000 kg), `DAY` (day), `LTR` (litre). Horsepower has no obvious three-letter code that matches the stored `hp` values; if those fields are added, use `unitText` `hp` and skip `unitCode` rather than guessing.

### BreadcrumbList and WebPage

Match the visible trail exactly. Position 1 is Vessel directory. Position 2 is the ship name and the canonical page URL. No Home crumb, because the HTML has none.

## 5. Sourced figures versus directory figures, and conflicts

Follow the same precedence the generator already uses for the HTML:

- Length: sourced `loa_m` (label "Length overall"), else sourced `length_m` (label "Length"), else directory `len` as metres. On Neil Armstrong the page shows 72.542 m and does not show the directory 83.5 m. JSON-LD must do the same.
- Year: `YEAR_LINE` (Delivered / Commissioned / Year built, with the sourced date) else directory `built`. Never put the directory year in `productionDate`.
- Owner and operator: `PARTY_LINE` (Sikuliaq) else the directory strings.

`data/review/specs_conflicts.json` has 81 rows: 66 source disagreements and 15 cases where sourced length differs from `vessels.json` `len` by more than 0.2 m. The directory value was not changed. Atlantis has six conflict rows, including length (83.515 m sourced vs 83.5 m directory; the page shows 83.515 m), draft, range, displacement, propulsion wording, and science berths (directory 37 vs a sourced note "24 (Alvin cruise); 34 (non-Alvin cruise)").

Rules for JSON-LD:

- Emit the value the page already shows (the "kept" or promoted value).
- Do not emit the discarded conflicting value, and do not average.
- For science berths on Atlantis, the identity card still shows directory 37 while the sourced field is a non-numeric note. Omit science berths from JSON-LD when `specs_conflicts.json` has a row for that field and the page does not promote a single number, rather than pick a number.

## 6. `sameAs` and official links

`sameAs` is for other official identities of this hull, not for every URL in the record. Allow only:

- Wikidata item (`410` ships)
- Wikipedia article (`112` ships)
- R2R vessel URL from `vessel_status.json` (`r2r_url`)
- Curated `institution_url` from `data/vessel_links.json` (267 URLs, all checked HTTP 200)

Do not put these in `sameAs`:

- `vessels.json` `url` when it is `vesselconnect.org` (554 content rows) or a self link on `researchvessels.org` (605 rows)
- Guessed organization home pages
- Operator URLs invented from a name

The original proposal sample put `https://vesselconnect.org/vessels/1004` in Armstrong `sameAs`. This plan leaves VesselConnect out of JSON-LD, because Doug said no VesselConnect attribution or credit is needed in this work, and because `sameAs` should be official identities. The WHOI (or other operator) ship page from `vessel_links.json` is the better official URL.

If operator and owner stay as name-only Organizations, the verified ship page still belongs on the vehicle `sameAs`, not as `Organization.url` (that URL is a page about the ship, not the institution home page). Putting institution home pages on owner or operator would need a separate, verified org-URL field, which the registry does not have today.

## 7. Stubs, missing values, escaping

Stubs (6 platform aliases and 4 merged ids): keep them as they are. No JSON-LD, `noindex`, canonical to the surviving platform or vessel URL. Adding structured data to a redirect stub would describe the wrong page.

Missing values: omit the property. A sparse page such as Anyo Maru No.7 (`MV-0071`) has no IMO, MMSI, operator, length, or official links. Its graph should be the vehicle (name, additionalType, url, description, registry id, status), the WebPage, and the BreadcrumbList, plus the other facts that page already shows (flag / country and legacy shipID). 529 content pages currently have only the registry id in `identifier`.

Escaping: keep `json_ld()`. Serialize with the JSON encoder, replace `<` with `\u003c` so a value cannot close the script element, and fold en and em dashes. Do not HTML-escape the JSON (that would break it). Attribute escaping for the rest of the page stays on `esc()` / `safe_url()`. External links on the HTML pages stay `target="_blank" rel="noopener"`. JSON-LD URLs are plain URL strings and do not get those attributes.

## 8. Validation and tests

1. [Schema.org validator](https://validator.schema.org/) on Atlantis (`MV-0112`), Neil Armstrong (`MV-0690`), a sparse page (`MV-0071`), an ROV page (so `additionalType` is not "Research vessel"), and Sikuliaq (owner and operator override). Expect a valid `Vehicle` + `WebPage` + `BreadcrumbList`. Treat unknown-but-honest `additionalProperty` names as fine.
2. [Google Rich Results Test](https://search.google.com/test/rich-results) on the same URLs (live or, once merged, as URL input). Expect `BreadcrumbList` as the eligible rich result, if anything. Do not expect a vehicle, product, or dataset rich result on a ship page. The home page can be rechecked for `Dataset`.
3. `--self-test` cases, in the same style as the existing `json ld breakout` and Armstrong checks:
   - Atlantis JSON-LD parses, `@type` includes `Vehicle` and `BreadcrumbList`, registry id and IMO are present, length overall is 83.515, directory 83.5 is not used as the length value, `sameAs` includes the WHOI ship page and does not include vesselconnect.org, and `productionDate` is absent.
   - Armstrong JSON-LD uses Delivered `2015-09-23` and does not put `1992` in `productionDate` or as the year value.
   - A platform or merged stub contains no `application/ld+json`.
   - An ROV or HOV page does not use `additionalType` "Research vessel".
   - `json_ld()` still emits `\u003c` for a value that contains `</script>`.
   - No en or em dashes in the JSON-LD (already covered for the page; keep it true for the script body).

Manual validators cannot be fully automated in `--self-test` without network access. The self-test covers structure and the chosen facts; the two web validators are a post-merge check.

## 9. Existing VesselConnect mentions (no change proposed)

These already exist and are out of scope for stage 3 unless Doug asks to change them:

- 554 static pages print a secondary "Also on VesselConnect" website link when `vessels.json` `url` is on vesselconnect.org (Atlantis is one of them).
- The completeness line on those pages includes the registry `src` string, which often starts with "VesselConnect; …".
- `data/vessel_links.json` records "VesselConnect url_ship" as a historical source for some curated official pages.
- The proposal sample (docs only) included a VesselConnect `sameAs` URL and a VesselConnect source line.

Stage 3 should not add any new VesselConnect credit, and should not add VesselConnect URLs to JSON-LD. It should not remove the existing HTML lines on its own.

## 10. Size estimate

Current committed pages (content only, stubs excluded):

- 1,193 pages, about 13.5 MB of HTML
- JSON-LD already on every content page: mean 945 bytes, median 809, min 552, max 1,686, total about 1.10 MB

Estimated stage 3 JSON-LD, keeping the current indented style (`indent=2`):

- Sparse page (example Anyo Maru No.7): about 2.15 KB (today about 0.55-0.70 KB)
- Typical identified ship, no detailed specs: about 3.5 KB
- Well-specced ship (Atlantis sample below): about 5.15 KB (today 1.66 KB)

Across the set (529 identifier-only pages, about 604 typical identified pages, 60 detailed-spec pages): about 3.6 MB of JSON-LD, or about 2.5 MB added. Content HTML would go from about 13.5 MB to about 16.0 MB. That is small against GitHub Pages' 1 GB site limit, and small against a repository that was already about 158 MB when the original proposal was written.

Dumping all 77 spec fields onto the 60 detailed pages would add maybe 0.4-0.6 MB more, with little crawler benefit. Not recommended.

Compact JSON (no indentation) would shrink the Atlantis sample from 5.15 KB to about 3.4 KB, and the whole set by about 1.2 MB. The current generator already pretty-prints JSON-LD. Recommendation: keep `indent=2` so diffs stay readable. The size saving is not needed.

The 10 stubs stay at about 1.2-1.3 KB and are unchanged.

## 11. Implementation notes

- Extend the `graph` built in `tools/build_vessel_pages.py` and keep using `json_ld()`. No new build pipeline, no CI or Actions build, no PHP.
- Add `@id` `https://researchvessels.org/#vessel-registry` to the existing Dataset on `index.html`.
- Regenerate the 1,193 content pages. Stubs can be left untouched if their HTML would not change.
- `lastmod` in `data/vessel_pages_meta.json` is the date stored next to a sha256 of that vessel's source records, not of the rendered HTML. A generator-only change therefore keeps the stored lastmod. That is the existing contract; this stage does not change it.
- Stage 2 can land before or after this. It does not change the JSON-LD design.

## 12. Sample JSON-LD: Atlantis (`MV-0112`)

Built from the committed records on `main` at `86f315f`, not from a fresh lookup. Facts used:

- Registry: name Atlantis, IMO 9105798, MMSI 367241000, call sign KAQP, ICES 33AT, WOD 7340, hull AGOR-25, Wikidata Q7278030, Wikipedia article, legacy shipID 138, owner US Navy, operator Woods Hole Oceanographic Institution (WHOI), homeport Woods Hole, Massachusetts, United States, country United States, directory year built 1997 (the timeline agrees; delivered 1997-04), public status Active.
- Sourced specs shown on the page: length overall 83.515 m (published 274 ft), beam 16.002 m, maximum draft 5 m, maximum speed 15 kn, gross tonnage (ITC) 3304. Rebuilt 2021 from `rebuilds.json`.
- Official URLs: Wikidata, R2R `https://www.rvdata.us/search/vessel/Atlantis`, Wikipedia, and the verified WHOI ship page from `vessel_links.json`. The registry `url` `https://vesselconnect.org/vessels/138` is not in `sameAs`.
- Omitted on purpose: manufacturer (no curated builder field), science berths (conflict between directory 37 and a sourced 24/34 note), range and displacement (conflict rows), directory length 83.5 m, and `productionDate`.

About 5.15 KB pretty-printed, including the script tags.

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Vehicle",
      "@id": "https://researchvessels.org/vessels/MV-0112.html#vessel",
      "name": "Atlantis",
      "additionalType": "Research vessel",
      "url": "https://researchvessels.org/vessels/MV-0112.html",
      "mainEntityOfPage": "https://researchvessels.org/vessels/MV-0112.html",
      "description": "Atlantis (MV-0112). IMO 9105798. MMSI 367241000. Operator: Woods Hole Oceanographic Institution (WHOI). Status: Active.",
      "callSign": "KAQP",
      "identifier": [
        {"@type": "PropertyValue", "propertyID": "IMO", "value": "9105798"},
        {"@type": "PropertyValue", "propertyID": "MMSI", "value": "367241000"},
        {"@type": "PropertyValue", "propertyID": "ICES platform code", "value": "33AT", "url": "https://vocab.nerc.ac.uk/collection/C17/current/33AT/"},
        {"@type": "PropertyValue", "propertyID": "WOD platform code", "value": "7340"},
        {"@type": "PropertyValue", "propertyID": "Hull number", "value": "AGOR-25"},
        {"@type": "PropertyValue", "propertyID": "ResearchVessels.org registry id", "value": "MV-0112"},
        {"@type": "PropertyValue", "propertyID": "researchvessels.org shipID", "value": "138"},
        {"@type": "PropertyValue", "propertyID": "Wikidata", "value": "Q7278030", "url": "https://www.wikidata.org/wiki/Q7278030"}
      ],
      "owner": {"@type": "Organization", "name": "US Navy"},
      "width": {"@type": "QuantitativeValue", "value": 16.002, "unitCode": "MTR", "unitText": "m"},
      "speed": {"@type": "QuantitativeValue", "value": 15, "unitCode": "KNT", "unitText": "kn"},
      "additionalProperty": [
        {"@type": "PropertyValue", "name": "Operator", "value": "Woods Hole Oceanographic Institution (WHOI)"},
        {"@type": "PropertyValue", "name": "Flag / country", "value": "United States"},
        {"@type": "PropertyValue", "name": "Homeport", "value": "Woods Hole, Massachusetts, United States"},
        {"@type": "PropertyValue", "name": "Length overall", "value": {"@type": "QuantitativeValue", "value": 83.515, "unitCode": "MTR", "unitText": "m"}},
        {"@type": "PropertyValue", "name": "Year built", "value": "1997"},
        {"@type": "PropertyValue", "name": "Rebuilt", "value": "2021"},
        {"@type": "PropertyValue", "name": "Maximum draft", "value": {"@type": "QuantitativeValue", "value": 5, "unitCode": "MTR", "unitText": "m"}},
        {"@type": "PropertyValue", "name": "Gross tonnage (ITC)", "value": 3304},
        {"@type": "PropertyValue", "name": "Registry status", "value": "Active"}
      ],
      "sameAs": [
        "https://www.wikidata.org/wiki/Q7278030",
        "https://www.rvdata.us/search/vessel/Atlantis",
        "https://en.wikipedia.org/wiki/RV_Atlantis_%28AGOR-25%29",
        "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/"
      ],
      "subjectOf": {"@type": "Dataset", "@id": "https://researchvessels.org/#vessel-registry"},
      "publisher": {"@type": "Organization", "name": "ResearchVessels.org", "url": "https://researchvessels.org/"}
    },
    {
      "@type": "WebPage",
      "@id": "https://researchvessels.org/vessels/MV-0112.html",
      "url": "https://researchvessels.org/vessels/MV-0112.html",
      "name": "Atlantis · ResearchVessels.org",
      "isPartOf": {"@id": "https://researchvessels.org/#vessel-registry"},
      "mainEntity": {"@id": "https://researchvessels.org/vessels/MV-0112.html#vessel"},
      "breadcrumb": {"@id": "https://researchvessels.org/vessels/MV-0112.html#breadcrumb"}
    },
    {
      "@type": "BreadcrumbList",
      "@id": "https://researchvessels.org/vessels/MV-0112.html#breadcrumb",
      "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Vessel directory", "item": "https://researchvessels.org/vessels.html"},
        {"@type": "ListItem", "position": 2, "name": "Atlantis", "item": "https://researchvessels.org/vessels/MV-0112.html"}
      ]
    }
  ]
}
```
