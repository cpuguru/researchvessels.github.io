# Platform registry leftovers from PR #100 Stage B, 7 December 2026

Owner-review notes for three leftovers called out in `data/schema/Platform_Stage_A_2026-12-07.md`. Schema version stays **0.5-draft**. This note is documentation for review; it is not a site page. `about.html`, `guide.html` and `index.html` were not edited.

Public sources only. No operator contact. Ambiguous values were left unchanged and listed for Doug.

## 1. DSL-120A (`whoi-dsl120a`, vessel alias MV-0280)

**Before:** affiliation WHOI operator; status Unknown; no HMRG institution.

**After:**

- Institution `hmrg` (Hawaii Mapping Research Group), parent `uh-manoa`, type lab. Reuses Stage 1 `uh-manoa`. Does not use `hurl` (different lab). No ROR id (v2 query 2026-12-07 returned none).
- Affiliations: HMRG operator (`whoi-dsl120a-page`); WHOI developer (`unols-dessc-dsl120a`) with a former-operator note. Registry `RVP.ROLES` has no former-operator value (same pattern as Sea Cliff notes).
- Status stays **Unknown** (Doug). Transfer is sourced; later in-service/retired language is mixed.
- Alias **IMI120** (Doug: same vehicle as DSL-120A). UNOLS STRS listed `IMI120 (HMRG - formerly DSL 120A)`; live STRS is retired (checked 2026-12-07). SOEST towed-sonar page still lists IMI120 among HMRG systems.
- `collection` stays `"WHOI"`. It is shown as Collection on the platform page, not as the operator. Operator comes from affiliations (`RVP.operatorLabel`).

Sources:

- https://www.whoi.edu/what-we-do/explore/underwater-vehicles/towed-vehicles/dsl-120a/ : "the DSL-120A vehicle was successfully transitioned from NDSF/ WHOI to the Hawaii Mapping Research Group (HMRG) in May 2007."
- https://www.unols.org/sites/default/files/200705desap27.pdf : "Following the successful cruise, control of the 120A was transferred from DSL to HMRG."
- https://www.soest.hawaii.edu/soestwp/tech/watercraft/towed-sonar-systems/ : "HMRG currently maintains and operates three towed bathymetric sidescan sonar systems (MR1, IMI120, IMI30)"
- https://www.soest.hawaii.edu/UHMC/Groups-Projects.php : "past research groups like ... Hawaii Mapping Research Group (HMRG)" and "HMRG was a SOEST research group"
- UNOLS STRS (offline) https://strs.unols.org/public/diu_ancil_fac_view.aspx?fac_id=100003 : "IMI120 (HMRG - formerly DSL 120A)"

## 2. Deep Venture width and height (`whoi-deep-venture`)

**Before:** length blank (PR #100); width 1.0 m and height 1.3 m from the vehicle page.

**After:** width and height blank (`not published`), same length precedent.

Quotes:

- Vehicle page https://www.whoi.edu/what-we-do/explore/underwater-vehicles/auvs/deep-venture/ : "Size: 8m x 1.0m x 1.3m (70.9 x 39 x 51 inches)"
- Press release 20 Nov 2026 https://www.whoi.edu/press-room/news-release/deepventure-launch/ : "Dimensions: 72 in L x 60 in W x 56 in" (page uses a multiply sign)

Call: the vehicle-page inch column matches 1.0 m and 1.3 m, so width/height are not an internal typo the way 8 m versus 70.9 in is. The press-release width and height still disagree, so both fields stay blank.

## 3. Deep Venture status

**Before:** Unknown; Stage A did not treat the June 2026 dive as dated use.

**After:** still **Unknown** (Doug). A dated June 2026 event is cited, but WHOI pages disagree on operational dive versus test.

WHOI is both **developer** (existing vehicle page) and **operator** (Doug), citing the 20 Nov 2026 launch release and the 1 Jul 2026 recertification release.

Quotes:

- Launch release: "This capability was demonstrated during a June 2026 expedition near Bermuda when it operated in conjunction with the human-occupied vehicle (HOV) Alvin. Before an Alvin dive, Deep Venture descended approximately 6,000 meters ... and collected high-resolution imagery of the seafloor"
- Recertification 1 July 2026 https://www.whoi.edu/press-room/news-release/alvin-recertified/ : "During the same expedition, engineering and ship teams also tested a small autonomous underwater vehicle (AUV) known as Deep Venture"

Apply with `python3 tools/apply_platform_pr100_leftovers.py`. `--validate` checks source_ids, HMRG parent, IMI120 alias, WHOI operator+developer on Deep Venture, blank dimensions, and Unknown statuses.
