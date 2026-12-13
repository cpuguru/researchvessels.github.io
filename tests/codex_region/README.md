# Codex region cases

Independent area-search cases for the ship map. They are developer tests. No page links here, and the site does not load these files.

The cases were built against commit `1a5b10c946e3468f4dcbdb357dff25c72bdd9ece` (Add a lat/lon box filter to the ship map, #189). The handoff zip's `SHA256SUMS.txt` is copied below. The three `fixtures/` year files in that zip are not stored here. `JSON.stringify` of each decoded `data/tracks/years/YYYY.js` matched the fixture at that commit, so `check.mjs` and `edges.test.mjs` decode the repo year files instead.

```
e0f81581b0c2a4af696fb91fc6c3b4354df93955aa417fe92c0be44f2b14d300  cases.json
e2a0e81110c893f95cad267a2cae1642a51a510c5e199c040a9811268231d046  check-matched.mjs
a3d0f27927983bf362dfecb7899c7398cabd9992038bbae68c1d606c8cf7760d  check.mjs
8ca97cd0cee6c51d5b162086d6fad1e3856105a2185a40ca2266ecddec800a8f  edges.test.mjs
843ae80d91d4d093072c30c5d5d1ca98005eeb018504286ce990bc9a15231994  fixtures/2019.json
efa2b03dfa40e8ee77dbd991710ba0c5be4c720fd01e546a7746219574764f3d  fixtures/2023.json
9d05f36951ec530c76611d993a4563b64fcf777af477214f106f5b6f415e90f4  fixtures/2024.json
42a37335eaa2e744055a481f3c4cd447fb28b20a728f3b64f039e2a043ad76e8  reference.mjs
c3eb8db594060518207d8ddbc9361aed5e6ff117c2c9ee04de505a7be87c9781  source-snapshot.json
bac1d00b7250a4e2844fb81068540b482cb6021b877d15121303fd4f6667718d  START-HERE.md
dd2ba2f602f67f6a2293df781a435f63f06039e84a1b363299ca9754667143ca  TESTING.md
```

`check.mjs` and `edges.test.mjs` in this folder differ from the zip only so they read the repo year files. `check.mjs` also accepts `--known=` for cases the current page is expected to miss. `reference.mjs`, `cases.json`, `check-matched.mjs`, and `source-snapshot.json` match the zip.

## Commands

From the repo root:

```
node tests/codex_region/check.mjs
node --test tests/codex_region/edges.test.mjs
node tests/codex_region/check-matched.mjs data/cruise_lines.json
node tests/codex_region/check.mjs tests/codex_region/page-search.mjs --known=tests/codex_region/known-gaps.json
```

The first command checks the independent reference. All 16 cases should pass. The last command checks the page geometry (`cleanParts` and `trackCrossesBox` in `assets/map_prototype.js`). Four cases are known failures of current page behavior, recorded in `known-gaps.json`. A mismatch outside that list fails the run. A listed case that starts passing also fails, so the list is not left stale.

LongSimplifiedSegment now passes. A connector longer than 5 degrees is kept as an approximate lead. The page still does not apply a date window inside a year, and All years does not collapse one cruise stored in two year files.

| Case | Why the page does not match yet |
|---|---|
| HawaiiMayJune, BermudaMarch, AmundsenMarch | The page searches a whole year. It does not apply a date window inside the year. |
| AtlanticTwoYears | All years turns the area filter off. A cruise stored in two year files is not collapsed, so the page adapter counts AR79 twice. |

`tests/run_all.sh` runs the four commands.
