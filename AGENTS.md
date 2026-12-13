# ResearchVessels.org

## Project conventions

- **Publication limits.** Keep raw AIS positions private. Publish only simplified track lines. Never name an AIS vendor in files, comments, commits, or PR text. Never publish the legacy user and access tables or their contents, including in test fixtures or generated exports.
- **Provenance.** Record the source and date for new facts. VesselConnect is a downstream copy. Never cite it as evidence or link to it from vessel records. The existing ship-time card and Resources listing are separate exceptions for discovery.
- **People and program data.** Chief scientists appear by name and institution only. Keep phone numbers out of legacy data. Never commit, quote, or use real UNOLS personnel data from the SCF. Keep `SUBMISSIONS_OPEN` and `AI_TRIAGE_ENABLED` set to false unless Doug changes them.
- **Independence.** ResearchVessels.org stays independent of GMSO and Greenwater.
- **Site architecture.** Keep the site static with no deployment build step and no PHP. Use the existing pinned Bootstrap 5.3 CDN assets with integrity attributes.
- **Page code.** Render data with `textContent` via DOM elements or `RV.h`. Validate URLs with `RV.safeUrl`. Keep new scripts and event handlers in external JavaScript files, except JSON-LD and `application/json` data blocks. Open external links with `target="_blank" rel="noopener"`. Keep links to researchvessels.org, oceandata.org, macrofirm.org, oceanbytes.org and their subdomains in the same tab. Link visible CPU Guru LLC credits to https://cpu-guru.com in a new tab. Embeds, the embed demo and Core profile PDFs credit ResearchVessels.org only.
- **Presentation.** Use theme tokens for Light, Dark, and Auto. Keep Home first in navigation. Avoid en and em dashes in site copy, generated prose, commits, and PR notes. Preserve quoted source data.

## Working on a change

- Keep each pull request focused on one agreed stage. Only Doug can authorize a merge. AI approvals, clean reviews, and passing tests do not grant permission to merge.
- For generated pages and datasets, change the generator or its inputs, regenerate the affected outputs, and run the generator's `--check` mode when available.
- For a behavior change, add or update a regression test and run the relevant tests. In the PR, identify the commit tested, commands, results, and any checks skipped or still failing.
- Run tests manually from the repository root. For the full suite use `bash tests/run_all.sh review` (`review` is a replaceable run tag). See [tests/README.md](tests/README.md) for prerequisites and individual suites. For generators without `--check`, inspect the diff after regenerating in a clean working copy.

## Code Review Rules

### Publication limits and provenance

- Flag any violation of the publication limits above, including changes to generators that would expose restricted data. Flag VesselConnect used as an upstream source. Describe the affected path without quoting private data.

### Reproducible searches

- Flag changes that make a shared URL, a reload, or browser history restore a different year, area, or set of matching tracks for the same data. Preserve numeric bounds across round trips, including date-line crossings. Keep legacy map links working.

### Scientific evidence

- Flag cases where missing or failed data becomes a definitive empty result, or a schedule, port call, or interpolated line is presented as proof of an observation. Keep the source, date, and uncertainty visible. Historical and retired vessels matter for discovery.

### Published records

- Preserve stable vessel IDs, redirects, and reviewed status across generated pages, JSON downloads, JavaScript copies, and the static API. Check the generator and its inputs when generated output changes.
