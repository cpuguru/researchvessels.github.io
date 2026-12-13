# ResearchVessels.org

## Working on a change

- Keep each pull request focused on one agreed stage. Leave the merge decision to Doug.
- For generated pages and datasets, change the generator or its inputs, regenerate the affected outputs, and run the generator's `--check` mode when available.
- For a behavior change, add or update a regression test and run the relevant tests. In the PR, identify the commit tested, commands, results, and any checks skipped or still failing.

## Code Review Rules

### Reproducible searches

- Flag changes that make a shared URL, a reload, or browser history restore a different year, area, or set of matching tracks for the same data. Preserve numeric bounds across round trips, including date-line crossings. Keep legacy map links working.

### Scientific evidence

- Flag cases where missing or failed data becomes a definitive empty result, or a schedule, port call, or interpolated line is presented as proof of an observation. Keep the source, date, and uncertainty visible. Historical and retired vessels matter for discovery.

### Published records

- Preserve stable vessel IDs, redirects, and reviewed status across generated pages, JSON downloads, JavaScript copies, and the static API. Check the generator and its inputs when generated output changes. Flag changes that expose private records or restricted raw positions in public output.
