# Crawlable vessel pages

Proposal only. This document does not add a generator, a workflow, or any vessel HTML. Facts below were checked against the repo and the live site on 2026-12-04.

## Recommendation

Keep GitHub Pages and the no-build-step rule. Add a committed Python script, in the same style as `tools/join_r2r_cruises.py` and `tools/r2r_import.py`, that writes one static HTML file per vessel and rewrites the vessel lines in `sitemap.xml`. Commit that output. Each file contains the real name, status, specs, identifiers, curated history, and links in the HTML, so a client that does not run JavaScript can read the ship. The existing `vessel.html?id=` page stays as the interactive view (map, tracks, cruise tables) and must keep working.

The option that would change the no-build-step rule is generating those files in GitHub Actions (or switching Pages to a workflow build) and treating the HTML as build output instead of committed source. Server-side rendering is not available on GitHub Pages. A Cloudflare Worker in front of the site could render HTML on request, and that would be a hosting change, not a Pages feature.

## What is true today

### Publishing

- There is no `.github/` directory and no workflow file in the repo.
- The GitHub Pages API for `cpuguru/researchvessels.github.io` reports `build_type: legacy`, source branch `main`, path `/`, custom domain `researchvessels.org`, HTTPS enforced, status `built`.
- The only Actions workflow on the repo is GitHub's own `pages-build-deployment` (`dynamic/pages/pages-build-deployment`). That is the branch publisher. It is not a project build.
- `.nojekyll` is present, so Pages publishes the files as they are committed. `CNAME` contains `researchvessels.org`.
- README states the site is plain HTML, CSS, and JavaScript, with Bootstrap 5.3 from a CDN, and no build step. Bootstrap on the pages is 5.3.9 from `cdn.jsdelivr.net`, with Subresource Integrity.

### How `vessel.html` gets its id

`vessel.html` is one file for every ship. On `DOMContentLoaded` it reads the query string:

```javascript
const reqId = RV.qs('id') || 'MV-0423';
```

`RV.qs` is `URLSearchParams(location.search).get`. A missing `id` falls through to `MV-0423` (Hugh R. Sharp) after JavaScript runs.

The same script then:

1. If `data/vessel_extra.js` `platform_aliases` maps the id (or its alias target) to a platform id, it sets `location` to `platform.html?id=` plus that platform id. This is a client-side navigation, not an HTTP redirect.
2. Otherwise it calls `RV.resolveAlias`. `aliases` in the same file maps a merged id onto the surviving MV id. When the record exists, `history.replaceState` rewrites the address bar to `vessel.html?id=` plus the canonical id. Again, no HTTP redirect.
3. It looks the vessel up in `RV.byId()` and replaces the node `#v`, whose initial text is `Loading…`. It also sets `document.title` to the vessel name plus ` · ResearchVessels.org`.

A request for `https://researchvessels.org/vessel.html?id=MV-0690` on 2026-12-04 returned the shared file. The title element in that response is `Vessel · ResearchVessels.org`. The body text a non-JavaScript client can read is the loading line. Query strings do not select a different file: Pages has only `vessel.html`.

Googlebot can run JavaScript and may later index the rendered text. The response it fetches first is still this shared shell, and the shell has no per-vessel title, description, canonical, or structured data. Clients that do not run JavaScript never see the ship.

### Canonical, meta, Open Graph, CSP

`vessel.html` has a charset, viewport, `referrer` (`strict-origin-when-cross-origin`), and a Content-Security-Policy meta tag. It has no `link rel=canonical`, no `meta name=description`, no Open Graph tags, and no JSON-LD. The title in the file is the generic one above.

That is better than the pattern on `platform.html` and `institution.html`, which set a single canonical to the bare page (`https://researchvessels.org/platform.html` and `https://researchvessels.org/institution.html`). A crawler that honors that tag is told that every `?id=` is the same URL. Vessel pages must not copy that pattern. One `vessel.html` cannot name a different canonical per ship, so the file should continue to omit `rel=canonical` until a real per-vessel document exists.

The CSP on `vessel.html` allows self, inline scripts, blob workers, jsDelivr, unpkg, the Cloudflare Web Analytics beacon host, and OpenFreeMap tiles. `frame-ancestors` is `'none'`. `base-uri` is `'self'`.

`tests/cf_beacon_test.mjs` requires this beacon, once, immediately before `</body>`, on every public HTML file, and requires the CSP to allow `https://static.cloudflareinsights.com` and `https://cloudflareinsights.com`:

```html
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "b7f10efd09864c59bd0b72598efd9e74"}'></script>
```

`tests/a11y_test.mjs` checks every HTML file for `lang`, a title, the referrer meta, a CSP meta, and Subresource Integrity on jsDelivr and unpkg URLs. Axe runs on a fixed list of main pages, not on every HTML file.

### `robots.txt` and `sitemap.xml`

`robots.txt` is:

```
User-agent: *
Allow: /
Disallow: /tests/

Sitemap: https://researchvessels.org/sitemap.xml
```

`/tests/` is the right disallow. Vessel URLs are allowed. `video/index.html` carries its own `<meta name="robots" content="noindex">`. `_headers` also sets `X-Robots-Tag: noindex` for `/video/*` and `/tests/*`, and the README says GitHub Pages ignores `_headers`. The meta tag is the control that works for the video page on this host.

`sitemap.xml` has 1,394 URLs. 1,193 of them are `https://researchvessels.org/vessel.html?id=MV-…`. There is no bare `vessel.html` entry. Those 1,193 ids are exactly the registry ids that are not `platform_aliases`. `lastmod` on the vessel lines is mostly `2026-11-22` (1,160), with smaller sets on `2026-11-25`, `2026-11-28`, `2026-12-01`, and `2026-12-03`. The sitemap is a committed file. `tools/r2r_import.py` only edits it to drop removed ids (`retarget_sitemap`). Nothing in the repo regenerates it from the directory.

Listing `vessel.html?id=` gives crawlers a URL per ship. Each of those URLs currently returns the same HTML shell, so the sitemap does not by itself expose the vessel text.

### Generate-then-commit already exists

These scripts write data files that are committed. They are not a site build, and Pages does not run them:

| Script | What it writes | Check |
| --- | --- | --- |
| `tools/r2r_import.py` | `data/vessels.json`, `data/vessels.js`, and the extra, links, and status JSON/JS pairs, on `--apply` | `--self-test` |
| `tools/id_crosswalk.py` | `data/vessels.json` and `data/vessels.js` on `--apply` | `--self-test`; `tests/id_crosswalk_test.mjs` fails if `vessels.js` and `vessels.json` differ |
| `tools/join_r2r_cruises.py` | `data/cruises.json`, `data/cruises.js`, and a review file | `--check` compares a fresh join with the committed files and does not write; `tests/run_all.sh` runs `--self-test` and `--check` |
| `tools/refresh_uncrewed_deployments.py` | `data/uncrewed_deployments.json` and `.js` | README: run it, review the diff, commit it; nothing publishes automatically |
| `tools/import_r2r_equipment.py`, `tools/import_r2r_cruises.py`, `tools/merge_unols_wayback.py` | equipment, cruise, and schedule outputs, including generated `.js` | self-tests and, for the UNOLS merge, `--check` |

`data/vessels.js` is `window.RV_VESSELS=` plus the JSON array, with a header that says it is generated so pages work from `file://`. `vessels.json` is 586,321 bytes. `vessels.js` is 586,610 bytes. The pages load the `.js` files because a `file://` page cannot `fetch` the JSON. A future HTML generator should read the JSON (and the overlay JSON files), not scrape the `.js` globals.

`tests/run_all.sh` is a local runner. It is not wired to GitHub Actions.

### Record counts

`data/vessels.json` is a bare array of 1,199 objects. Ids are unique.

`data/vessel_extra.json` holds:

- `aliases` (4), sources that are no longer rows: `MV-0192` to `MV-0191`, `MV-0802` to `MV-0803`, `MV-0653` to `MV-0655`, `MV-0654` to `MV-0655`.
- `platform_aliases` (6), rows that are still in `vessels.json` but hidden from lists: `MV-0054` to `whoi-alvin`, `MV-0462` to `whoi-jason`, `MV-1092` to `whoi-sentry`, `MV-0280` to `whoi-dsl120a`, `MV-0974` to `jamstec-shinkai6500`, `MV-1099` to `jamstec-urashima8000`. These six are the registry ids missing from the sitemap, and they are also the six ids with no `vessel_status.json` overlay.

The status overlay covers the other 1,193 ships: Retired 110, Unconfirmed 820, Listed 252, Active 6, Under Construction 4, Dormant 1. The public page shows this overlay. The legacy `status` string on the vessel row (`active`, `out of service`, and so on) is kept as `legacy_status` and is not the badge.

31 names collide after lowercasing and after a simple hyphenated slug (`alliance` / `western-flyer` have three ids each; 29 names have two). 18 rows have `former_names`. 20 have `name_variants`.

`data/legacy_shipids.js` maps 946 legacy numeric shipIDs onto 945 MV ids. shipID `1004` is `MV-0690`.

### Redirects and aliases

GitHub Pages has no server-side redirects. The repo already says so.

- Old HTML pages are stub files: `noindex`, a canonical, `assets/legacy-redirect.js`, and a `<noscript>` meta refresh. `ship_details.html` loads `legacy_shipids.js` and, when JavaScript runs, sends `?shipID=1004` to `/vessel.html?id=MV-0690`. The noscript refresh cannot read the query string, so without JavaScript that stub always goes to `/vessels.html`. Its canonical is the directory, not the ship.
- Unknown paths, including old `.asp` URLs, hit `404.html` (`noindex`). `legacy-redirect.js` in 404 mode redirects only the known legacy paths and any URL that carries a mapped `shipID`. `_redirects` lists the same `.asp` and `.txt` paths with status 301. The file's own comment says GitHub Pages ignores it, and that it applies on Cloudflare Pages or Netlify.
- Merged vessel ids and platform aliases are handled only in the `vessel.html` script, as described above. There is no HTTP 301 for them.

`RV.vesselHref` in `assets/app.js` returns `vessel.html?id=` plus the encoded id. Directory and other pages use that. `assets/app.js` also builds the navbar with relative hrefs (`vessels.html`, `index.html`). Those resolve correctly from a page at the site root. From `/vessels/MV-0690.html` they would resolve under `/vessels/` and 404. `video/index.html` already avoids that by using root-relative hrefs (`/vessels.html`). A `<base href="/">` would fix the scripts and would also retarget in-page `#anchors` to the home page, so it is a poor fit.

External links on the live pages go through `RV.extAttrs`: `target="_blank" rel="noopener"` when the host is not `researchvessels.org`, `oceandata.org`, `macrofirm.org`, or `oceanbytes.org`. `RV.esc` encodes `& < > " '`. `RV.safeUrl` allows only `http:` and `https:` after resolving against `https://researchvessels.org/`, and rejects protocol-relative URLs.

### What is in front of the site

Response headers for `https://researchvessels.org/` and for `https://researchvessels.org/vessel.html?id=MV-0690` on 2026-12-04:

- `server: GitHub.com`
- `via: 1.1 varnish`
- `x-fastly-request-id` and `x-served-by: cache-iad-…`
- no `cf-ray`, no `server: cloudflare`

DNS: nameservers `ns51.domaincontrol.com` and `ns52.domaincontrol.com`. `researchvessels.org` CNAMEs to `researchvessels.github.io`. Address records are the GitHub Pages addresses `185.199.108.153` through `185.199.111.153` (and the matching GitHub IPv6 set).

Cloudflare is not the proxy in front of the site. The pages do load Cloudflare Web Analytics (`static.cloudflareinsights.com`). That is a script tag, not a reverse proxy. `_headers` and `_redirects` stay unused on this host.

## Options

### (a) Pre-rendered HTML, committed, versus generated in Actions

**Committed script.** A local script reads the JSON overlays and writes `vessels/MV-0001.html` and its siblings, plus sitemap lines. A person runs it, reviews the diff, and commits it. Pages keeps publishing the branch. This matches `tools/join_r2r_cruises.py`, which writes `data/cruises.js` and fails `--check` when the committed file would change. It does not change the no-build-step rule.

**GitHub Actions build.** The HTML would be produced when Pages deploys, and the repo would not store the pages (or a workflow would commit them back on every data change). That is a build step. It would also mean switching the Pages source from `legacy` / branch `main` to a workflow build, or adding the first project workflow under `.github/workflows/`. Either one changes the rule Doug has been holding. It is the option to reject if the rule stays.

A test-only workflow that runs the staleness check on pull requests would be new CI. The repo does not have that today. The check can live in `tests/run_all.sh`, next to `join_r2r_cruises.py --check`, without Actions.

### (b) Server rendering

GitHub Pages serves files. It does not run PHP, a Node server, or a function per request. There is no SSR option that stays on Pages.

A Cloudflare Worker (or Cloudflare Pages Functions) could read `data/vessels.json` and the overlay JSON and return HTML for `/vessels/MV-0690`. Tradeoffs:

- The HTML would track the JSON without a 1,200-file commit, and HTTP 301s could be real responses. `_redirects` is already written for a move to Cloudflare Pages or Netlify.
- The DNS and the Pages setup would have to change. Today the domain points at GitHub. Headers show Fastly/GitHub, not Cloudflare. A Worker on this zone means putting Cloudflare in front, or moving the site off Pages.
- The Worker becomes a second system to deploy, cache, and keep in line with the CSP, the beacon, and the escaping rules. A bug there is a live outage, not a bad commit.
- `file://` and the current "clone the repo and open the HTML" workflow would not produce those pages.

That is an off-Pages option. It is not required to make the ships crawlable.

### (c) Hybrid: static facts, then the existing app

The useful end state is one URL whose HTML already contains the specs, with JavaScript adding the map, tracks, and cruise tables into empty regions.

The existing `vessel.html` script does the opposite of a careful enhancement: it assigns `innerHTML` on `#v` and replaces whatever was there. `assets/app.js` also injects the navbar with root-relative-unsafe links. Loading those scripts unchanged on a static ship page would throw away the crawlable text and break the nav.

A practical split:

1. First commit: static pages that stand on their own. They link to `/vessel.html?id=MV-0690` for the map and the cruise lists. They do not load `assets/app.js`.
2. Later, if Doug wants one URL: change `vesselHref` and the navbar to root-relative paths, and change the vessel script so it fills the map and cruise regions without replacing the spec block. That is an implementation change, and it is not required for crawlers to see the ship.

The sample at the bottom is step 1.

### (d) Sitemap and robots

`robots.txt` can stay as it is. Do not disallow `/vessels/`.

When the static files exist, the sitemap should list `https://researchvessels.org/vessels/MV-0690.html` (and the rest) and drop the `vessel.html?id=` lines. Keeping both advertises the thin shell next to the page that has the text. `lastmod` should change when the generator rewrites a file, not stay frozen on 2026-11-22.

Platform-alias ids stay out of the sitemap, as they do now. Alias-source ids that are not records stay out too.

### (e) JSON-LD

Checked on 2026-12-04:

- `https://schema.org/Boat` returned HTTP 404.
- `https://schema.org/CruiseShip` returned HTTP 404.
- `https://schema.org/Vehicle` is a real type: "a device that is designed or used to transport people or cargo over land, water, air, or through space." Its more specific types on `https://schema.org/docs/full.html` are BusOrCoach, Car, Motorcycle, and MotorizedBicycle.
- `BoatReservation`, `BoatTrip`, and `BoatTerminal` exist. They are not a ship.
- `Vehicle.callSign` is a real property. `vehicleIdentificationNumber` is the automotive VIN. Do not put an IMO number there.
- `Product` is a real type. Google's product rich-result docs require a review, an aggregate rating, or an offer. This registry does not sell ships. `Product` markup would not be eligible for those results, and it would mis-describe a public ledger entry.
- Google's vehicle-listing rich results are for cars that are offered for sale. They do not apply to a research ship with no offer.

Use `Vehicle` for the ship, `additionalType` as the text `Research vessel` (schema.org allows a text additional type when no class fits), and `identifier` entries of type `PropertyValue` for IMO, MMSI, ICES, WOD, hull number, registry id, legacy shipID, and Wikidata. `callSign` carries the call sign. `sameAs` can list the Wikidata item, the R2R vessel page, and curated source URLs that are about this hull. `owner` is a property of Thing, so the owner can be an `Organization` with a name only. `provider` is not a property of Vehicle. Put the operator in `additionalProperty` rather than inventing a role. Do not invent an organization URL. `manufacturer` exists on Product, which Vehicle inherits, and it should stay empty unless a curated field actually names the builder. A construction-contract sentence in the timeline is not that field.

Do not put the directory `built` year in `productionDate` or `dateVehicleFirstRegistered`. On Neil Armstrong that directory year disagrees with the curated timeline (see the sample).

For the site, a separate `Dataset` on the home page or the about page, with `publisher` as an `Organization` for ResearchVessels.org, matches how Google Dataset Search looks for datasets. That is not a star rating and not a guarantee of placement. The dataset description should repeat the site's own license caution: the compilation is CC BY 4.0, and upstream sources have their own licenses (`about.html#license`, `DATA_LICENSE.md`). Put that `Dataset` on one site page, not on all 1,193 ship pages.

A short site-level example, not part of the vessel sample:

```json
{
  "@context": "https://schema.org",
  "@type": "Dataset",
  "name": "ResearchVessels.org vessel registry",
  "description": "Compiled public registry of research vessels, with identifiers, operator and status notes, and links to curated sources. The compilation is CC BY 4.0. Upstream sources have their own licenses.",
  "url": "https://researchvessels.org/vessels.html",
  "license": "https://creativecommons.org/licenses/by/4.0/",
  "creator": {"@type": "Person", "name": "Doug White"},
  "publisher": {"@type": "Organization", "name": "ResearchVessels.org", "url": "https://researchvessels.org/"},
  "distribution": {"@type": "DataDownload", "encodingFormat": "application/json", "contentUrl": "https://researchvessels.org/data/vessels.json"}
}
```

References: <a href="https://schema.org/Vehicle" target="_blank" rel="noopener">schema.org Vehicle</a>, <a href="https://schema.org/Dataset" target="_blank" rel="noopener">schema.org Dataset</a>, <a href="https://developers.google.com/search/docs/appearance/structured-data/product" target="_blank" rel="noopener">Google product structured data</a>, <a href="https://developers.google.com/search/docs/appearance/structured-data/vehicle-listing" target="_blank" rel="noopener">Google vehicle listing structured data</a>, <a href="https://developers.google.com/search/docs/appearance/structured-data/dataset" target="_blank" rel="noopener">Google dataset structured data</a>.

## What to build if this is accepted

### URL pattern

Canonical URL: `https://researchvessels.org/vessels/MV-0690.html`

File: `vessels/MV-0690.html`

The MV id is already the stable key. It does not change when the name changes. `former_names` and `name_variants` stay visible on the page. A rename needs no redirect.

A name slug (`/vessels/neil-armstrong.html`) collides for 31 names in the current file, and it changes when the name changes. Do not use it as the canonical path. If a slug is wanted later, it should be a stub whose canonical points at the MV file, not a second copy of the content.

Asset URLs in the generated file must be root-relative (`/assets/style.css`, `/data/vessels.js` if a later step loads them), same as `video/index.html`.

### `vessel.html?id=` keeps working

Leave `vessel.html` in place, including the default id `MV-0423`, the alias `replaceState`, and the platform-alias navigation.

Do not add one canonical to `vessel.html`. When the static files exist, the sitemap and `RV.vesselHref` should point at `vessels/MV-….html`. The static page links back to `/vessel.html?id=MV-0690` for the interactive view. A small script on `vessel.html` may insert a per-vessel canonical after it knows the id. That helps a crawler that runs JavaScript. It does nothing for a client that does not. The static file is the document those clients can read.

`ship_details.html?shipID=` can keep targeting `/vessel.html?id=`. Pointing the JavaScript target at the static file is a one-line follow-up once the files exist. The noscript refresh on that stub still cannot carry the shipID. Fixing that without JavaScript means one stub per legacy shipID (946 files) or a host that can read the query string. Neither is part of the first cut. The 946 stubs would be a larger tree than the vessel pages for a redirect that already works when JavaScript runs.

### Aliases, duplicates, and HTTP 301

On this host, a "redirect" is an HTML stub: `noindex`, a canonical to the surviving URL, `legacy-redirect.js` or an equivalent one-target script, and a noscript meta refresh. That is what `ship_details.html` does. It is not an HTTP 301. Real 301s need a host that reads `_redirects` (the file already lists the ASP paths for that case) or a Worker.

Recommended files:

- One content page for each of the 1,193 ships that are not in `platform_aliases`.
- Six small stubs, `vessels/MV-0054.html` and the other platform-alias ids, canonical and refresh to `/platform.html?id=whoi-alvin` (and the other five targets). `noindex`. Same behavior as today's client redirect, visible without guessing.
- Four small stubs for the merged ids that are no longer rows (`MV-0192`, `MV-0802`, `MV-0653`, `MV-0654`), canonical to the surviving ship's static page. `noindex`. Today's `vessel.html?id=MV-0192` still resolves through `resolveAlias` even if these stubs are skipped. The stubs matter once people use `/vessels/MV-0192.html`.

Same-name rows (two or three Alliance, two Cape Hatteras, and the rest) stay separate pages. The import tools already refuse to merge on name alone. Each page shows its own IMO, operator, and registry id so the ships can be told apart.

### Retired and merged records

Keep Retired, Dormant, Unconfirmed, and Under Construction ships indexable. 110 ships are Retired, and people look them up by the old name. `noindex` on those pages would hide the historical record.

Use `noindex` on the alias stubs, the platform-alias stubs, `404.html`, and the existing legacy stubs. Do not `noindex` the surviving page of a merged pair.

The six platform-alias rows remain in `vessels.json` so old links resolve. They do not get a content page.

### Staying in sync with the JSON

Proposed command, not added in this PR:

```
python3 tools/build_vessel_pages.py
python3 tools/build_vessel_pages.py --check
```

`--check` rebuilds in memory and exits non-zero if any committed `vessels/*.html` or the vessel lines of `sitemap.xml` would change. `tests/run_all.sh` should run that check the way it runs `python3 tools/join_r2r_cruises.py --check`.

The script's inputs are `data/vessels.json`, `data/vessel_extra.json`, `data/vessel_status.json`, `data/vessel_links.json`, and `data/legacy_shipids.js`. It applies the same status overlay rules the page uses (`assets/app.js` `vessels()`): overlay status wins, missing overlay becomes Unconfirmed, platform aliases are stubs, alias sources that are gone are stubs.

Someone edits JSON, runs the script, and commits the HTML with the data. Forgetting the HTML fails the check. Pages does not run the script.

Scope of the HTML for the first cut: identity, status (overlay, basis, check date, source), owner, operator, homeport as stored, flag, schedule link, R2R link, identifiers, directory specs, curated extra specs, timeline, relations, and source links. Cruise rows, track geometry, and the map stay on `vessel.html`. Track files are large (`data/tracks_MV-0894.js` is a single long line) and would bloat every commit. The R2R cruise catalogs are already committed as JSON; copying them into HTML would be a second copy. A later cut can add a text cruise table from `data/r2r/cruises/` and `data/cruises.json` if Doug wants that text in the crawlable page.

### Repo size

The sample below is about 19 KB. 1,193 pages of that size are about 23 MB, and most ships have a shorter timeline, so the set should land under that. The GitHub API reported this repository at about 158 MB on 2026-12-04. GitHub's published limit for a Pages site is 1 GB. The working tree already has a bit over 2,300 files excluding `.git`. About 1,200 more HTML files, plus 10 stubs, is a normal commit for this repo. It does not need Git LFS, and it does not need a build to keep the files out of git.

### Escaping

Generate text with the same replacements as `RV.esc`: `&` to `&amp;`, `<` to `&lt;`, `>` to `&gt;`, `"` to `&quot;`, `'` to `&#39;`. Put attribute values in quotes. 64 owner, operator, or homeport strings in the current registry contain `&` or a quote (for example `SCS Shipping Consulting & Service GmbH`). A spot check of those fields found no `<script`, and the generator still has to escape every string.

URLs go through the same rules as `RV.safeUrl`: parse against `https://researchvessels.org/`, allow `http:` and `https:` only, reject protocol-relative URLs and embedded spaces and newlines. Drop the attribute if the URL fails. External hosts get `target="_blank" rel="noopener"`. The four internal domains stay in the same tab and do not get `target`.

JSON-LD goes in `<script type="application/ld+json">` as JSON, not as HTML concatenation. Serialize with a JSON encoder and replace `<` with `\u003c` so a value cannot close the script element. Do not build that script with `RV.esc` alone: HTML escaping and JSON escaping are different.

The CSP meta tag should match `vessel.html` if the page will later load the same map scripts. The sample uses that policy so the beacon and the Bootstrap CDN keep working, which is what `tests/cf_beacon_test.mjs` and `tests/a11y_test.mjs` already require of every HTML file.

### Sitemap generation

The same script rewrites the vessel portion of `sitemap.xml` and leaves the other URLs alone. One `<url>` per content page. No query-string vessel URLs. No stub URLs. `lastmod` is the date the script is run, or the overlay `status_date` when that is the only change worth naming. Pick one rule and keep it stable. The current file mixes hand-set dates, so a single rule is the thing to decide (see below).

## Sample page: Neil Armstrong (MV-0690)

This is the full HTML of the proposed static page, filled from the committed data, not from a fresh lookup.

Registry row `MV-0690`: name Neil Armstrong, IMO `9688946`, MMSI `338767000`, call sign `WARL`, hull `AGOR-27`, ICES `33VB`, WOD `11173`, Wikidata `Q7278052`, legacy shipID `1004`, flag United States, owner U.S. Navy / Office of Naval Research, operator Woods Hole Oceanographic Institution (WHOI), homeport Woods Hole, Massachusetts, United States, length 83.5 m, directory year built 1992, science berths 34, no gross tonnage, no Wikipedia field, `url` `https://vesselconnect.org/vessels/1004`. The public status is the overlay: Listed, checked 2026-11-27, UNOLS class O. The legacy status string `active` is not the badge.

`data/vessel_extra.json` adds max speed 13.6 kn (stored note: R2R max speed 7 m/s), max draft 4.6 m, the timeline, the predecessor link to Knorr (`MV-0527`), and the source list. `data/vessel_links.json` sets the institution URL to `https://www.unols.org/vessel-schedules` (checked 2026-11-30, HTTP 200). There is no `core` object and no photo on this row.

`data/review/timeline_conflicts.json` (as of 2026-12-04) records that the directory year is 1992 and that neither the Navy fact file nor the WHOI page states 1992. The timeline stores delivery on 2015-09-23. The directory field was not changed. The sample shows both, with that note, because publishing only "Year built 1992" would repeat the weaker value with no context. The generator should not "fix" `vessels.json`.

The live page may also append a World Port Index caption under the homeport when `RV.resolveHome` finds one. This sample does not, because that caption is computed from `data/ports.js` and berths at render time. Treating the stored homeport string as the visible value is the safe first cut.

Completeness, using the same eleven fields as `RV.completeness` in `assets/app.js`, is 10/11 (91 percent). Gross tonnage is the missing field.

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline' blob: https://unpkg.com https://cdn.jsdelivr.net https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net; img-src 'self' data: blob: https://tiles.openfreemap.org; worker-src blob:; child-src blob:; connect-src 'self' https://tiles.openfreemap.org https://unpkg.com https://cloudflareinsights.com; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'">
<title>Neil Armstrong · ResearchVessels.org</title>
<link rel="canonical" href="https://researchvessels.org/vessels/MV-0690.html">
<meta name="description" content="Neil Armstrong (MV-0690), a U.S. research vessel. IMO 9688946, MMSI 338767000, call sign WARL. Operator: Woods Hole Oceanographic Institution. Status: Listed.">
<meta property="og:type" content="website">
<meta property="og:title" content="Neil Armstrong · ResearchVessels.org">
<meta property="og:description" content="Neil Armstrong (MV-0690), a U.S. research vessel. IMO 9688946, MMSI 338767000, call sign WARL. Operator: Woods Hole Oceanographic Institution. Status: Listed.">
<meta property="og:url" content="https://researchvessels.org/vessels/MV-0690.html">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/favicon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" sizes="180x180">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css" integrity="sha384-yEPZ7jP9S0QKiUQ0m3jjsO4ProIW7wvR9gXkI7JOGa2XVsw53Yke2bsdkBbjmmiX" crossorigin="anonymous">
<link rel="stylesheet" href="/assets/style.css">
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/js/bootstrap.bundle.min.js" integrity="sha384-WyOxWvTyr1QaMPfiPJSv76iReVthorl5uWlFtZPyK0IEB0hGzo9y5Bp9mYanr8Bu" crossorigin="anonymous" defer></script>
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Vehicle",
  "name": "Neil Armstrong",
  "additionalType": "Research vessel",
  "url": "https://researchvessels.org/vessels/MV-0690.html",
  "mainEntityOfPage": "https://researchvessels.org/vessels/MV-0690.html",
  "callSign": "WARL",
  "identifier": [
    {"@type": "PropertyValue", "propertyID": "IMO", "value": "9688946"},
    {"@type": "PropertyValue", "propertyID": "MMSI", "value": "338767000"},
    {"@type": "PropertyValue", "propertyID": "ICES platform code", "value": "33VB", "url": "https://vocab.nerc.ac.uk/collection/C17/current/33VB/"},
    {"@type": "PropertyValue", "propertyID": "WOD platform code", "value": "11173"},
    {"@type": "PropertyValue", "propertyID": "Hull number", "value": "AGOR-27"},
    {"@type": "PropertyValue", "propertyID": "ResearchVessels.org registry id", "value": "MV-0690"},
    {"@type": "PropertyValue", "propertyID": "researchvessels.org shipID", "value": "1004"},
    {"@type": "PropertyValue", "propertyID": "Wikidata", "value": "Q7278052", "url": "https://www.wikidata.org/wiki/Q7278052"}
  ],
  "additionalProperty": [
    {"@type": "PropertyValue", "name": "Flag / country", "value": "United States"},
    {"@type": "PropertyValue", "name": "Homeport (directory)", "value": "Woods Hole, Massachusetts, United States"},
    {"@type": "PropertyValue", "name": "Length (directory)", "value": "83.5 m"},
    {"@type": "PropertyValue", "name": "Year built (directory field, see history)", "value": "1992"},
    {"@type": "PropertyValue", "name": "Science berths", "value": "34"},
    {"@type": "PropertyValue", "name": "Max speed", "value": "13.6 kn"},
    {"@type": "PropertyValue", "name": "Max draft", "value": "4.6 m"},
    {"@type": "PropertyValue", "name": "Registry status", "value": "Listed"},
    {"@type": "PropertyValue", "name": "Operator", "value": "Woods Hole Oceanographic Institution (WHOI)"}
  ],
  "owner": {"@type": "Organization", "name": "U.S. Navy / Office of Naval Research"},
  "sameAs": [
    "https://www.wikidata.org/wiki/Q7278052",
    "https://www.rvdata.us/search/vessel/Neil%20Armstrong",
    "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/",
    "https://vesselconnect.org/vessels/1004"
  ],
  "publisher": {"@type": "Organization", "name": "ResearchVessels.org", "url": "https://researchvessels.org/"}
}
</script>
</head>
<body class="d-flex flex-column min-vh-100 bg-body-tertiary">
<a class="visually-hidden-focusable position-absolute top-0 start-0 m-2 px-3 py-2 bg-white rounded z-3" href="#content">Skip to content</a>
<nav class="navbar navbar-expand-lg navbar-dark bg-dark sticky-top" aria-label="Main navigation"><div class="container">
 <a class="navbar-brand fw-semibold d-flex align-items-center gap-2" href="/index.html"><img src="/assets/logo-rv.svg" width="32" height="32" alt="ResearchVessels.org"><span>ResearchVessels.org</span></a>
 <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#mainNav" aria-controls="mainNav" aria-expanded="false" aria-label="Toggle navigation"><span class="navbar-toggler-icon"></span></button>
 <div class="collapse navbar-collapse" id="mainNav"><ul class="navbar-nav ms-auto">
  <li class="nav-item"><a class="nav-link" href="/index.html">Home</a></li>
  <li class="nav-item dropdown"><button type="button" class="nav-link dropdown-toggle active" id="navExplore" data-bs-toggle="dropdown" aria-expanded="false" aria-controls="navExploreMenu" aria-current="page">Explore</button><ul class="dropdown-menu dropdown-menu-dark" id="navExploreMenu" aria-labelledby="navExplore">
   <li><a class="dropdown-item active" aria-current="page" href="/vessels.html">Vessels</a></li>
   <li><a class="dropdown-item" href="/platforms.html">Platforms</a></li>
   <li><a class="dropdown-item" href="/uncrewed.html">Uncrewed</a></li>
   <li><a class="dropdown-item" href="/institutions.html">Institutions</a></li>
   <li><a class="dropdown-item" href="/equipment-search.html">Equipment</a></li>
   <li><a class="dropdown-item" href="/manuals.html">Manuals</a></li>
   <li><a class="dropdown-item" href="/data-standards.html">Data standards</a></li>
   <li><a class="dropdown-item" href="/vans.html">Lab vans</a></li>
  </ul></li>
  <li class="nav-item"><a class="nav-link" href="/map.html">Map/Tracks</a></li>
  <li class="nav-item"><a class="nav-link" href="/fleet.html">Fleet</a></li>
  <li class="nav-item"><a class="nav-link" href="/operators.html">Operators</a></li>
  <li class="nav-item"><a class="nav-link" href="/resources.html">Resources</a></li>
  <li class="nav-item"><a class="nav-link" href="/about.html">About</a></li>
 </ul></div>
</div></nav>
<div class="alert alert-warning rounded-0 border-0 border-bottom small text-center py-1 mb-0" role="note">Beta. The vessel registry, legacy cruise schedules, and cruise tracks are real historical data. Vessel spec values are being confirmed with operators (some fields are flagged where published sources differ). Online submission forms and accounts are coming soon; operators can update specs now with the <a class="alert-link" href="/operators.html#specform-op-body">fillable PDF form</a>.</div>
<main id="content" class="container py-4 flex-grow-1">
<nav aria-label="breadcrumb"><ol class="breadcrumb small mb-2">
 <li class="breadcrumb-item"><a href="/vessels.html">Vessel directory</a></li>
 <li class="breadcrumb-item active" aria-current="page">Neil Armstrong</li>
</ol></nav>
<h1 class="mb-2">Neil Armstrong</h1>
<p class="d-flex flex-wrap gap-1"><span class="badge text-bg-info" data-status="Listed">Listed</span> <span class="badge bg-primary-subtle text-primary-emphasis">Vessel</span> <span class="badge text-bg-primary">crewed</span> <span class="badge bg-primary-subtle text-primary-emphasis">United States</span> <span class="badge text-bg-success">AIS-queryable</span></p>
<p class="small text-body-secondary">Registry id MV-0690. Charts, cruise tracks, and the cruise lists are on the <a href="/vessel.html?id=MV-0690">interactive vessel page</a>. This page is the readable record.</p>
<div class="row g-4">
 <div class="col-12 col-lg-6"><section class="card h-100"><div class="card-body">
  <h2 class="h5 card-title">Who and where</h2>
  <dl class="row mb-2">
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Status</dt>
   <dd class="col-7 col-sm-8 mb-1"><span class="badge text-bg-info" data-status="Listed">Listed</span> <span class="small">R2R lists it as an active U.S. Academic Research Fleet (UNOLS class O) vessel; no dated use checked.</span> <span class="small text-body-secondary">Checked 2026-11-27.</span> <span class="small text-body-secondary">Source: R2R vessel catalog (service.rvdata.us/api/vessel, CC0).</span></dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Owner</dt>
   <dd class="col-7 col-sm-8 mb-1">U.S. Navy / Office of Naval Research</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Operator</dt>
   <dd class="col-7 col-sm-8 mb-1">Woods Hole Oceanographic Institution (WHOI)</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Homeport</dt>
   <dd class="col-7 col-sm-8 mb-1">Woods Hole, Massachusetts, United States</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Flag / country</dt>
   <dd class="col-7 col-sm-8 mb-1">United States</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Schedule</dt>
   <dd class="col-7 col-sm-8 mb-1 text-break"><a href="https://www.unols.org/vessel-schedules" target="_blank" rel="noopener">see UNOLS vessel schedules</a> <span class="small text-body-secondary">(U.S. Academic Research Fleet, UNOLS class O; current schedules are in Marine Facilities Planning, which replaced the retired UNOLS STRS)</span></dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">R2R</dt>
   <dd class="col-7 col-sm-8 mb-1 text-break"><a href="https://www.rvdata.us/search/vessel/Neil%20Armstrong" target="_blank" rel="noopener">R2R vessel record</a></dd>
  </dl>
 </div></section></div>
 <div class="col-12 col-lg-6"><section class="card h-100"><div class="card-body">
  <h2 class="h5 card-title">Identity &amp; specs</h2>
  <dl class="row mb-2">
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">IMO</dt><dd class="col-7 col-sm-8 mb-1">9688946</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">MMSI</dt><dd class="col-7 col-sm-8 mb-1">338767000</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Call sign</dt><dd class="col-7 col-sm-8 mb-1">WARL</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">ICES platform code</dt><dd class="col-7 col-sm-8 mb-1 text-break"><a href="https://vocab.nerc.ac.uk/collection/C17/current/33VB/" target="_blank" rel="noopener">33VB</a></dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">WOD platform code</dt><dd class="col-7 col-sm-8 mb-1 text-break">11173 <a class="small" href="https://www.ncei.noaa.gov/data/oceans/nodc/codelists/platformlist.txt" target="_blank" rel="noopener">NCEI platform list</a></dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Hull number</dt><dd class="col-7 col-sm-8 mb-1">AGOR-27</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Length</dt><dd class="col-7 col-sm-8 mb-1">83.5 m</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Year built</dt><dd class="col-7 col-sm-8 mb-1">1992</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Rebuilt</dt><dd class="col-7 col-sm-8 mb-1"><span class="text-body-secondary">not recorded</span></dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Science berths</dt><dd class="col-7 col-sm-8 mb-1">34</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Website</dt><dd class="col-7 col-sm-8 mb-1 text-break"><a href="https://www.unols.org/vessel-schedules" target="_blank" rel="noopener">unols.org/vessel-schedules</a><br><span class="small">Also on <a href="https://vesselconnect.org/vessels/1004" target="_blank" rel="noopener">VesselConnect</a></span></dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Wikidata</dt><dd class="col-7 col-sm-8 mb-1 text-break"><a href="https://www.wikidata.org/wiki/Q7278052" target="_blank" rel="noopener">Q7278052</a></dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Legacy ID</dt><dd class="col-7 col-sm-8 mb-1">researchvessels.org shipID 1004</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Registry ID</dt><dd class="col-7 col-sm-8 mb-1">MV-0690</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Autonomy</dt><dd class="col-7 col-sm-8 mb-1">crewed</dd>
   <dt class="col-5 col-sm-4 fw-normal text-body-secondary">Autonomy basis</dt><dd class="col-7 col-sm-8 mb-1">Default for vessel-directory ships (type Vessel).</dd>
  </dl>
  <p class="small text-body-secondary mb-0">Record completeness: <strong>91%</strong> of key fields. Sources: VesselConnect; ResearchVessels.org; R2R.</p>
 </div></section></div>
</div>
<h2 class="h4 mt-5 mb-3">Vessel details</h2>
<div class="alert alert-secondary small" role="note"><strong>Year built: </strong>The directory field is 1992. The history below records delivery to the Navy on 2015-09-23. The review note dated 2026-12-04 says neither the Navy fact file nor the WHOI ship page states 1992, and the directory field was left unchanged.</div>
<div class="row g-4">
 <div class="col-12 col-lg-6"><section class="card h-100"><div class="card-body">
  <h3 class="h5 card-title">More specifications</h3>
  <dl class="row mb-0 small">
   <dt class="col-5 fw-normal text-body-secondary">Max speed</dt>
   <dd class="col-7 mb-1">13.6 kn <span class="text-body-secondary">(R2R max speed 7 m/s)</span> <span class="small"><a href="https://www.rvdata.us/search/vessel/Neil%20Armstrong" target="_blank" rel="noopener">source</a></span></dd>
   <dt class="col-5 fw-normal text-body-secondary">Max draft</dt>
   <dd class="col-7 mb-1">4.6 m <span class="text-body-secondary">(R2R max draft, metres)</span> <span class="small"><a href="https://www.rvdata.us/search/vessel/Neil%20Armstrong" target="_blank" rel="noopener">source</a></span></dd>
  </dl>
 </div></section></div>
 <div class="col-12 col-lg-6"><section class="card h-100"><div class="card-body">
  <h3 class="h5 card-title">Related records</h3>
  <p class="small mb-0">Predecessor, different hull: <a href="/vessels/MV-0527.html">Knorr (MV-0527)</a>. Replaced as the WHOI-operated general-purpose ship. WHOI says Neil Armstrong replaces R/V Knorr, operated by WHOI since 1970.</p>
 </div></section></div>
</div>
<h3 class="h5 mt-4">History</h3>
<div class="table-responsive"><table class="table table-sm small bg-white border mb-0">
<caption class="visually-hidden">Vessel history</caption>
<thead class="table-light"><tr><th scope="col">Date</th><th scope="col">Event</th><th scope="col">Source</th></tr></thead>
<tbody>
<tr><td class="text-nowrap">2010-05</td><td>The Office of Naval Research selected Woods Hole Oceanographic Institution to operate one of two new research vessels.</td><td><a href="https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/" target="_blank" rel="noopener">source</a></td></tr>
<tr><td class="text-nowrap">2011-10-14</td><td>Detail design and construction of R/V Neil Armstrong (AGOR 27) awarded to Dakota Creek Industries, Inc. The Navy fact file says the Ocean Class ships are owned by the Office of Naval Research.</td><td><a href="https://www.navy.mil/Resources/Fact-Files/Display-FactFiles/Article/2222992/auxiliary-general-purpose-oceanographic-research-vessel-agor/" target="_blank" rel="noopener">source</a></td></tr>
<tr><td class="text-nowrap">2015-09-23</td><td>Delivered to the Navy. The Navy fact file says the Ocean Class ships are owned by the Office of Naval Research, and that Woods Hole Oceanographic Institution operates AGOR 27 under a charter party agreement with ONR.</td><td><a href="https://www.navy.mil/Resources/Fact-Files/Display-FactFiles/Article/2222992/auxiliary-general-purpose-oceanographic-research-vessel-agor/" target="_blank" rel="noopener">source</a></td></tr>
<tr><td class="text-nowrap">2015-09-23</td><td>Transferred to Woods Hole Oceanographic Institution for operation on the delivery day. WHOI says the ship replaces R/V Knorr, which WHOI had operated since 1970.</td><td><a href="https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/" target="_blank" rel="noopener">source</a></td></tr>
<tr><td class="text-nowrap">2016-04-06</td><td>Arrived in Woods Hole for the first time.</td><td><a href="https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/" target="_blank" rel="noopener">source</a></td></tr>
<tr><td class="text-nowrap">2026-12-04</td><td>UNOLS cruise-planning table lists operating institution Woods Hole Oceanographic Institution and owner Navy (page checked this date).</td><td><a href="https://www.unols.org/vessel-schedules/cruise-planning-information/us-academic-research-fleet-cruise-planning-websites" target="_blank" rel="noopener">source</a></td></tr>
</tbody>
</table></div>
<p class="small text-body-secondary mt-2 mb-0">Sources: <a href="https://service.rvdata.us/api/vessel/" target="_blank" rel="noopener">R2R vessel catalog (CC0)</a> · <a href="https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/" target="_blank" rel="noopener">WHOI: R/V Neil Armstrong</a> · <a href="https://www.navy.mil/Resources/Fact-Files/Display-FactFiles/Article/2222992/auxiliary-general-purpose-oceanographic-research-vessel-agor/" target="_blank" rel="noopener">U.S. Navy fact file: AGOR (updated 13 Oct 2021)</a> · <a href="https://www.unols.org/vessel-schedules/cruise-planning-information/us-academic-research-fleet-cruise-planning-websites" target="_blank" rel="noopener">UNOLS: Academic Research Fleet cruise-planning table</a></p>
<h2 class="h4 mt-5 mb-3">Use this record</h2>
<p><a class="btn btn-outline-primary" href="/vessel.html?id=MV-0690">Open the interactive page</a> <a class="btn btn-outline-primary" href="/operators.html?id=MV-0690">Update this vessel (operator portal)</a></p>
<p class="small text-body-secondary mb-0">Or email corrections to <a href="mailto:ships@oceandata.org">ships@oceandata.org</a>. Every change is reviewed before it appears. See <a href="/about.html#governance">how corrections and verification work</a>.</p>
</main>
<footer class="bg-dark text-white-50 py-4 mt-auto"><div class="container">
 <div class="row gy-2 align-items-center">
  <div class="col-12 col-md-6"><strong class="text-white">Contact:</strong> <a class="link-light" href="mailto:ships@oceandata.org">ships@oceandata.org</a></div>
  <div class="col-12 small"><a class="link-light" href="/manuals.html">Manuals and calibration</a></div>
  <div class="col-12 small"><a class="link-light" href="/data-standards.html">Data standards and tools</a></div>
  <div class="col-12 small"><a class="link-light" href="/ship-time.html">How to get ship time</a></div>
  <div class="col-12 small">An independently curated public ledger of research platforms, cruises, and where to find their data. Data compiled by Doug White / researchvessels.org. <a class="link-light" href="/about.html#license">Data license: CC BY 4.0</a> (upstream sources have their own licenses).</div>
 </div>
</div></footer>
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "b7f10efd09864c59bd0b72598efd9e74"}'></script>
</body>
</html>
```

There is no `og:image`. The current pages do not define a share image, and this ship has no curated photo in `vessel_extra.json`. Leaving the tag out is deliberate.

The operator is an `additionalProperty` because `provider` is not a property of Vehicle. `owner` is. The builder is not set as `manufacturer`: the timeline says the construction contract was awarded to Dakota Creek Industries, and that sentence is not a manufacturer field.

## Assumptions and decisions for Doug

Assumptions this proposal is using:

1. "No build step" means GitHub Pages publishes committed files and does not run a generator. A local script that writes committed HTML is the same pattern as `data/*.js`, so it stays inside the rule. Confirm that reading.
2. The first crawlable page does not include cruise tables, track lines, or the map. Those stay on `vessel.html?id=`.
3. The canonical path is the MV id under `/vessels/`, with `.html`, matching the rest of the site. Name slugs are not canonical.
4. `vessel.html?id=` remains forever as the interactive URL. It is not replaced and not given a single canonical.
5. Retired ships stay indexable. `noindex` is for duplicate stubs and the existing legacy stubs.
6. HTTP 301 is unavailable on the current host. Stubs are the redirect. Cloudflare is not in front of the site today, so `_redirects` still does nothing here.
7. The Armstrong sample shows the directory year 1992 and the 2015 delivery together, because `data/review/timeline_conflicts.json` already records the disagreement. This proposal does not edit `vessels.json`.
8. The homeport line is the stored string only. A World Port Index caption is a later enhancement.
9. Schema.org has no Boat or CruiseShip type (both URLs 404'd on 2026-12-04). `Vehicle` plus identifiers is the honest markup. It is not a promise of rich results. A site-level `Dataset` is a separate, optional page.
10. Facts about Pages, DNS, and response headers are from 2026-12-04. The registry counts are from `data/vessels.json` on `main` at commit `b534324`.

Decisions, if this approach is accepted:

1. Confirm the committed-script reading of the no-build-step rule, and reject an Actions build for these pages.
2. Whether `RV.vesselHref` switches to `/vessels/MV-….html` in the same change as the files, or in a follow-up. Crawlers follow the directory, so the switch should not wait long.
3. Whether to emit the 6 platform-alias stubs and the 4 merged-id stubs in the first commit.
4. Whether the public page prints the year-built conflict sentence (as the sample does) wherever `timeline_conflicts.json` has a row, or only shows the directory field plus the timeline with no extra sentence.
5. `lastmod` rule: the date the generator ran, or the vessel's `status_date` when present.
6. Whether a `Dataset` block is added to `about.html` or the home page in that later change.
7. Whether navbar links in `assets/app.js` become root-relative now, so a later hybrid page can load `app.js` from `/vessels/`.
8. Cruise text in the static HTML: leave it off (recommended here) or add a second cut that prints R2R and legacy cruise rows without track geometry.
