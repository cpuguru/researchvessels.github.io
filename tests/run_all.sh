#!/bin/bash
# Dev-only test runner for the ResearchVessels.org static site. Not part of the site; nothing here is linked from it.
# Needs: python3, node 18+ (global fetch/WebSocket), google-chrome, timeout. Usage: bash tests/run_all.sh [tag]
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(dirname "$HERE")"; TAG=${1:-run}
OUT="$HERE/out"; mkdir -p "$OUT/shots/phase1"
ANY_FAIL=0
free_port(){ python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()'; }
# Report required hosts and browser capabilities. Do not skip suites or change suite results.
preflight(){
  local report="$OUT/${TAG}_preflight.txt" html ud dump err st
  : > "$report"
  note(){ echo "$1" | tee -a "$report"; }
  note "preflight start"
  for tool in python3 node google-chrome timeout; do
    if command -v "$tool" >/dev/null 2>&1; then note "preflight tool $tool ok"; else note "preflight tool $tool missing"; fi
  done
  probe_url(){
    python3 - "$1" <<'PY'
import sys, urllib.request
url=sys.argv[1]
for method in ("HEAD","GET"):
    try:
        req=urllib.request.Request(url, method=method, headers={"User-Agent":"ResearchVessels-test-preflight"})
        urllib.request.urlopen(req, timeout=8)
        sys.exit(0)
    except Exception:
        pass
sys.exit(1)
PY
  }
  while read -r host url; do
    [ -n "$host" ] || continue
    if probe_url "$url"; then note "preflight host $host ok"; else note "preflight host $host unreachable"; fi
  done <<'HOSTS'
unpkg.com https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.js
cdn.jsdelivr.net https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css
tiles.openfreemap.org https://tiles.openfreemap.org/styles/liberty
gibs.earthdata.nasa.gov https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/0/0/0.jpg
static.cloudflareinsights.com https://static.cloudflareinsights.com/beacon.min.js
gliders.ioos.us https://gliders.ioos.us/erddap/index.html
HOSTS
  html=$(mktemp /tmp/rv_preflight_XXXXXX.html)
  ud=$(mktemp -d /tmp/cdp-preflight-XXXXXX)
  dump="$OUT/${TAG}_preflight_file.html"
  err="$OUT/${TAG}_preflight_file.err"
  printf '%s\n' '<!DOCTYPE html><html><body id="rv-preflight">ok</body></html>' > "$html"
  chrome_pgid=""
  stop_preflight_chrome(){
    if [ -n "$chrome_pgid" ]; then
      kill -TERM -"$chrome_pgid" 2>/dev/null || true
      sleep 0.3
      kill -KILL -"$chrome_pgid" 2>/dev/null || true
    fi
    if [ -n "$ud" ]; then
      pkill -TERM -f -- "--user-data-dir=$ud" 2>/dev/null || true
      sleep 0.2
      pkill -KILL -f -- "--user-data-dir=$ud" 2>/dev/null || true
    fi
  }
  if command -v setsid >/dev/null 2>&1; then
    setsid timeout 15 google-chrome --headless=new --no-sandbox --allow-file-access-from-files --user-data-dir="$ud" --dump-dom "file://$html" >"$dump" 2>"$err" &
    chrome_pgid=$!
    wait "$chrome_pgid"
    st=$?
  else
    timeout 15 google-chrome --headless=new --no-sandbox --allow-file-access-from-files --user-data-dir="$ud" --dump-dom "file://$html" >"$dump" 2>"$err"
    st=$?
  fi
  stop_preflight_chrome
  if grep -q 'id="rv-preflight"' "$dump" 2>/dev/null; then
    note "preflight file:// navigation ok (chrome exit $st)"
  elif grep -Eqi 'ERR_BLOCKED_BY_ADMINISTRATOR|ERR_ACCESS_DENIED|Not allowed to load local resource' "$dump" "$err" 2>/dev/null; then
    note "preflight file:// navigation blocked (chrome exit $st)"
  else
    note "preflight file:// navigation failed (chrome exit $st)"
  fi
  rm -rf "$html" "$ud"
  note "preflight done"
}
if [ ! -d "$HERE/node_modules/axe-core" ] || [ ! -d "$HERE/node_modules/jspdf" ] || [ ! -d "$HERE/node_modules/jspdf-autotable" ]; then npm install --prefix "$HERE" --no-fund --no-audit || { echo "test dependency install failed"; exit 1; }; fi
P1=$(free_port); P2=$(free_port); XSS=$(mktemp -d /tmp/rv_xss_XXXX)
python3 "$HERE/tools/inject_xss_phase2.py" "$XSS/site" >/dev/null && python3 "$HERE/tools/inject_review.py" "$XSS/site" >/dev/null && python3 "$HERE/tools/inject_where.py" "$XSS/site" >/dev/null && python3 "$HERE/tools/inject_noaa.py" "$XSS/site" >/dev/null && python3 "$HERE/tools/inject_au_nz.py" "$XSS/site" >/dev/null && python3 "$HERE/tools/inject_japan.py" "$XSS/site" >/dev/null && python3 "$HERE/tools/inject_moorings.py" "$XSS/site" >/dev/null && python3 "$HERE/tools/inject_fleet.py" "$XSS/site" >/dev/null && python3 "$HERE/tools/inject_core.py" "$XSS/site" >/dev/null || { echo "injection failed"; exit 1; }
python3 "$HERE/tools/ghp_server.py" "$ROOT" $P1 & S1=$!
python3 "$HERE/tools/ghp_server.py" "$XSS/site" $P2 & S2=$!
trap 'kill $S1 $S2 2>/dev/null; rm -rf "$XSS"' EXIT
sleep 1; B=http://127.0.0.1:$P1/; X=http://127.0.0.1:$P2/
echo "site $B  xss clone $X" > "$OUT/${TAG}_status.txt"
preflight
cat "$OUT/${TAG}_preflight.txt" >> "$OUT/${TAG}_status.txt"
run(){
  name=$1; shift
  env "$@" > "$OUT/${TAG}_$name.txt" 2>&1
  status=$?
  echo "$name exit $status : $(grep -ahE 'SUMMARY|RESOURCES SMOKE' "$OUT/${TAG}_$name.txt" | tail -1 | cut -c1-400)" >> "$OUT/${TAG}_status.txt"
  if [ "$status" -ne 0 ]; then ANY_FAIL=1; fi
}
cd "$ROOT"
python3 tools/merge_unols_wayback.py --self-test && python3 tools/merge_unols_wayback.py --check || { echo "unols merge check failed"; exit 1; }
python3 tools/build_adcp_cruises.py --self-test || { echo "adcp cruise self-test failed"; exit 1; }
python3 tools/import_jasadcp_tracks.py --self-test || { echo "jasadcp track self-test failed"; exit 1; }
python3 tools/id_crosswalk.py --self-test || { echo "id crosswalk self-test failed"; exit 1; }
python3 tools/import_r2r_cruises.py --self-test || { echo "r2r cruise self-test failed"; exit 1; }
python3 tools/import_r2r_links.py --self-test && python3 tools/import_r2r_links.py --check || { echo "r2r link self-test failed"; exit 1; }
python3 tools/import_cchdo_links.py --self-test && python3 tools/import_cchdo_links.py --check || { echo "cchdo link self-test failed"; exit 1; }
python3 tools/join_r2r_cruises.py --self-test && python3 tools/join_r2r_cruises.py --check || { echo "r2r cruise join check failed"; exit 1; }
python3 tools/legacy_match.py --self-test || { echo "legacy match self-test failed"; exit 1; }
python3 tools/fill_legacy_pi.py --self-test && python3 tools/fill_legacy_pi.py --check || { echo "legacy PI fill check failed"; exit 1; }
python3 tools/import_legacy_sched.py --self-test && python3 tools/import_legacy_sched.py --check || { echo "legacy schedule import check failed"; exit 1; }
python3 tools/fill_legacy_european.py --self-test && python3 tools/fill_legacy_european.py --check || { echo "legacy European fill check failed"; exit 1; }
python3 tools/legacy_translate.py --self-test && python3 tools/legacy_translate.py --check || { echo "legacy translate check failed"; exit 1; }
python3 tools/schedules_lib.py --self-test || { echo "schedules lib self-test failed"; exit 1; }
python3 tools/check_schedules.py --self-test || { echo "schedule check self-test failed"; exit 1; }
python3 tools/build_schedules.py --self-test && python3 tools/build_schedules.py --check || { echo "schedules build check failed"; exit 1; }
python3 tools/build_woce_cruises.py --self-test && python3 tools/build_woce_cruises.py --check || { echo "woce cruise check failed"; exit 1; }
python3 tools/add_historic_coriolis.py --check || { echo "historic Coriolis check failed"; exit 1; }
python3 tools/add_glodap_carina_ships.py --check || { echo "GLODAP CARINA ships check failed"; exit 1; }
python3 tools/add_linep_ships.py --check || { echo "Line P ships check failed"; exit 1; }
python3 tools/build_cchdo_repeat_cruises.py --self-test && python3 tools/build_cchdo_repeat_cruises.py --check || { echo "cchdo repeat cruise check failed"; exit 1; }
python3 tools/build_glodap_carina_cruises.py --self-test && python3 tools/build_glodap_carina_cruises.py --check || { echo "GLODAP CARINA cruise check failed"; exit 1; }
python3 tools/build_stage4_cruises.py --self-test && python3 tools/build_stage4_cruises.py --check || { echo "stage 4 cruise check failed"; exit 1; }
python3 tools/build_vessel_pages.py --self-test && python3 tools/build_vessel_pages.py --check || { echo "vessel pages check failed"; exit 1; }
python3 tools/build_data_freshness.py --self-test && python3 tools/build_data_freshness.py --check || { echo "data freshness check failed"; exit 1; }
python3 tools/build_home.py --self-test && python3 tools/build_home.py --check || { echo "home stats check failed"; exit 1; }
python3 tools/build_globe_anim.py --self-test || { echo "globe anim self-test failed"; exit 1; }
python3 tools/refresh_dated_use_status.py --self-test && python3 tools/refresh_dated_use_status.py --check || { echo "dated use status check failed"; exit 1; }
python3 tools/apply_public_status.py --self-test && python3 tools/apply_public_status.py --check || { echo "public status check failed"; exit 1; }
python3 tools/build_api_v1.py --self-test && python3 tools/build_api_v1.py --check || { echo "api v1 check failed"; exit 1; }
python3 tools/build_track_years.py --self-test && python3 tools/build_track_years.py --check || { echo "track years check failed"; exit 1; }
python3 tools/build_underway_sensors_candidates.py --self-test || { echo "underway sensors self-test failed"; exit 1; }
python3 tools/build_underway_sensors.py --self-test || { echo "underway sensors production self-test failed"; exit 1; }
python3 tools/refresh_uncrewed_deployments.py --self-test || { echo "uncrewed snapshot self-test failed"; exit 1; }
python3 tools/check_uncrewed_freshness.py --self-test || { echo "uncrewed freshness self-test failed"; exit 1; }
python3 tools/check_uncrewed_freshness.py || { echo "uncrewed freshness check failed"; exit 1; }
python3 tools/build_map_prototype.py --self-test && python3 tools/build_map_prototype.py --check || { echo "map prototype check failed"; exit 1; }
python3 tools/build_fleet_memberships.py --self-test && python3 tools/build_fleet_memberships.py --check || { echo "fleet memberships check failed"; exit 1; }
run where_test BASE=$B XBASE=$X timeout 900 node tests/where_test.mjs
run r2r_primary_test BASE=$B timeout 900 node tests/r2r_primary_test.mjs
run review_test BASE=$B timeout 1200 node tests/review_test.mjs
run review_xss BASE=$X timeout 900 node tests/review_xss.mjs
run phase2_test BASE=$B timeout 1200 node tests/phase2_test.mjs
run phase2_xss BASE=$X timeout 1500 node tests/phase2_xss.mjs
run phase1_inst BASE=$B timeout 1800 node tests/phase1/inst_test.mjs
run phase1_xss BASE=$X timeout 900 node tests/phase1/xss_test.mjs
run resources_smoke BASE=$B timeout 600 node tests/phase1/resources_smoke.mjs
run resources_links_test BASE=$B timeout 180 node tests/resources_links_test.mjs
run noaa_test BASE=$B XBASE=$X timeout 900 node tests/noaa_test.mjs
run au_nz_test BASE=$B XBASE=$X timeout 900 node tests/au_nz_test.mjs
run japan_test BASE=$B XBASE=$X timeout 900 node tests/japan_test.mjs
run moorings_test BASE=$B XBASE=$X timeout 900 node tests/moorings_test.mjs
run nav_test BASE=$B timeout 600 node tests/nav_test.mjs
run theme_test BASE=$B timeout 600 node tests/theme_test.mjs
run ship_time_test timeout 60 node tests/ship_time_test.mjs
run guide_test BASE=$B timeout 180 node tests/guide_test.mjs
run oceanbytes_test BASE=$B timeout 180 node tests/oceanbytes_test.mjs
run external_links_test timeout 120 node tests/external_links_test.mjs
run data_freshness_test timeout 60 node tests/data_freshness_test.mjs
run home_fallback_test timeout 60 node tests/home_fallback_test.mjs
run cruise_match_test timeout 60 node tests/cruise_match_test.mjs
run cruise_lines_test timeout 60 node tests/cruise_lines_test.mjs
run api_v1_test timeout 60 node tests/api_v1_test.mjs
run public_status_test timeout 60 node tests/public_status_test.mjs
run vcf_picker_test BASE=$B timeout 180 node tests/vcf_picker_test.mjs
run vcf_print_test BASE=$B timeout 180 node tests/vcf_print_test.mjs
run platform_stage_a_test timeout 60 node tests/platform_stage_a_test.mjs
run platform_stage_1_test timeout 60 node tests/platform_stage_1_test.mjs
run platform_stage_2_test timeout 60 node tests/platform_stage_2_test.mjs
run platform_stage_3_test timeout 60 node tests/platform_stage_3_test.mjs
run platform_pr100_leftovers_test timeout 60 node tests/platform_pr100_leftovers_test.mjs
run platform_stage_4_test timeout 60 node tests/platform_stage_4_test.mjs
run platform_stage_5_test timeout 60 node tests/platform_stage_5_test.mjs
run platform_unknown_followup_test timeout 60 node tests/platform_unknown_followup_test.mjs
run platform_unknown_20261230_test timeout 60 node tests/platform_unknown_20261230_test.mjs
run platform_uncrewed_stage_4_test timeout 60 node tests/platform_uncrewed_stage_4_test.mjs
run fleet_filter_test BASE=$B XBASE=$X timeout 600 node tests/fleet_filter_test.mjs
run fleet_groups_test timeout 60 node tests/fleet_groups_test.mjs
run equipment_filter_test BASE=$B timeout 600 node tests/equipment_filter_test.mjs
run r2r_device_type_test timeout 60 node tests/r2r_device_type_test.mjs
run manuals_test timeout 60 node tests/manuals_test.mjs
run data_standards_test timeout 60 node tests/data_standards_test.mjs
run vessel_specs_schema_test timeout 60 node tests/vessel_specs_schema_test.mjs
run vessel_specs_data_test timeout 60 node tests/vessel_specs_data_test.mjs
run vessel_specs_foreign_test timeout 60 node tests/vessel_specs_foreign_test.mjs
run specs_curated_test timeout 60 node tests/specs_curated_test.mjs
run specs_quality_test timeout 60 node tests/specs_quality_test.mjs
run sourced_specs_layout_test BASE=$B timeout 180 node tests/sourced_specs_layout_test.mjs
run underway_sensors_test BASE=$B timeout 180 node tests/underway_sensors_test.mjs
run specform_test BASE=$B timeout 180 node tests/specform_test.mjs
run broken_external_links_test timeout 60 node tests/broken_external_links_test.mjs
run submit_test BASE=$B timeout 180 node tests/submit_test.mjs
run timeline_fleet_test timeout 60 node tests/timeline_fleet_test.mjs
run vans_test BASE=$B timeout 180 node tests/vans_test.mjs
run schedules_test BASE=$B timeout 240 node tests/schedules_test.mjs
run cf_beacon_test timeout 60 node tests/cf_beacon_test.mjs
run csp_inline_test BASE=$B timeout 180 node tests/csp_inline_test.mjs
run sri_test BASE=$B timeout 600 node tests/sri_test.mjs
run meta_jsonld_test timeout 60 node tests/meta_jsonld_test.mjs
run lang_test timeout 60 node tests/lang_test.mjs
run core_profile_test BASE=$B XBASE=$X timeout 600 node tests/core_profile_test.mjs
run core_profile_demo_test BASE=$B timeout 600 node tests/core_profile_demo_test.mjs
run operators_stage1_test BASE=$B timeout 600 node tests/operators_stage1_test.mjs
run operators_stage2_test BASE=$B timeout 600 node tests/operators_stage2_test.mjs
run core_profile_report_test timeout 120 node tests/core_profile_report_test.mjs
run embed_test BASE=$B timeout 600 node tests/embed_test.mjs
run vessels_sort_test BASE=$B timeout 600 node tests/vessels_sort_test.mjs
run platforms_sort_test BASE=$B timeout 600 node tests/platforms_sort_test.mjs
run a11y_test BASE=$B timeout 600 node tests/a11y_test.mjs
run r2r_batch_test BASE=$B timeout 600 node tests/r2r_batch_test.mjs
run id_crosswalk_test BASE=$B timeout 600 node tests/id_crosswalk_test.mjs
run imo_collision_test timeout 60 node tests/imo_collision_test.mjs
run ices_shipc_test BASE=$B timeout 180 node tests/ices_shipc_test.mjs
run core_europe_test BASE=$B timeout 600 node tests/core_europe_test.mjs
run europe_phase1b_test BASE=$B timeout 600 node tests/europe_phase1b_test.mjs
run canada_au_nz_test BASE=$B timeout 600 node tests/canada_au_nz_test.mjs
run latin_america_africa_test BASE=$B timeout 600 node tests/latin_america_africa_test.mjs
run russia_test BASE=$B timeout 600 node tests/russia_test.mjs
run asia_test BASE=$B timeout 600 node tests/asia_test.mjs
run woce_missing_vessels_test BASE=$B timeout 600 node tests/woce_missing_vessels_test.mjs
run woce_ship_sections_test BASE=$B timeout 600 node tests/woce_ship_sections_test.mjs
run cchdo_repeat_ship_sections_test BASE=$B timeout 600 node tests/cchdo_repeat_ship_sections_test.mjs
run glodap_carina_ships_test BASE=$B timeout 600 node tests/glodap_carina_ships_test.mjs
run stage4_time_series_test BASE=$B timeout 600 node tests/stage4_time_series_test.mjs
run duplicate_merge_test BASE=$B timeout 600 node tests/duplicate_merge_test.mjs
run r2r_equipment_test BASE=$B timeout 600 node tests/r2r_equipment_test.mjs
run archive_links_test BASE=$B timeout 600 node tests/archive_links_test.mjs
run r2r_cruises_test timeout 120 node tests/r2r_cruises_test.mjs
run r2r_links_test BASE=$B timeout 180 node tests/r2r_links_test.mjs
run cruise_records_test BASE=$B timeout 600 node tests/cruise_records_test.mjs
run vessel_id_copy_test BASE=$B timeout 300 node tests/vessel_id_copy_test.mjs
run vessel_dataset_filters_test BASE=$B timeout 600 node tests/vessel_dataset_filters_test.mjs
run cchdo_links_test BASE=$B timeout 180 node tests/cchdo_links_test.mjs
run r2r_cruise_join_test BASE=$B timeout 180 node tests/r2r_cruise_join_test.mjs
run legacy_pi_backfill_test timeout 120 node tests/legacy_pi_backfill_test.mjs
run legacy_import_sched_test timeout 120 node tests/legacy_import_sched_test.mjs
run legacy_european_fill_test timeout 120 node tests/legacy_european_fill_test.mjs
run legacy_translate_test timeout 120 node tests/legacy_translate_test.mjs
run adcp_test BASE=$B timeout 600 node tests/adcp_test.mjs
run adcp_cruises_test BASE=$B timeout 600 node tests/adcp_cruises_test.mjs
run jasadcp_tracks_test BASE=$B timeout 600 node tests/jasadcp_tracks_test.mjs
run ais_test BASE=$B timeout 900 node tests/ais_test.mjs
run ais_tracks_test BASE=$B timeout 900 node tests/ais_tracks_test.mjs
run globe_anim_test BASE=$B timeout 400 node tests/globe_anim_test.mjs
run maplibre_pin_test BASE=$B timeout 400 node tests/maplibre_pin_test.mjs
run video_page_test BASE=$B timeout 180 node tests/video_page_test.mjs
run codex_region timeout 180 node tests/codex_region/check.mjs
run codex_region_edges timeout 180 node --test tests/codex_region/edges.test.mjs
run codex_region_matched timeout 180 node tests/codex_region/check-matched.mjs data/cruise_lines.json
run codex_region_page timeout 180 node tests/codex_region/check.mjs tests/codex_region/page-search.mjs --known=tests/codex_region/known-gaps.json
run chrome_cleanup_test timeout 60 node tests/chrome_cleanup_test.mjs
run map_geometry_test timeout 60 node --test tests/map_geometry_test.mjs
run map_prototype_test BASE=$B RV_RELAY_BASEMAP=${RV_RELAY_BASEMAP:-0} timeout 600 node tests/map_prototype_test.mjs
run fleet_dataset_filters_test BASE=$B timeout 600 node tests/fleet_dataset_filters_test.mjs
run uncrewed_stage1_test BASE=$B timeout 300 node tests/uncrewed_stage1_test.mjs
run uncrewed_stage3_test BASE=$B timeout 300 node tests/uncrewed_stage3_test.mjs
run uncrewed_stage4_test BASE=$B timeout 300 node tests/uncrewed_stage4_test.mjs
run uncrewed_stage5_test BASE=$B timeout 300 node tests/uncrewed_stage5_test.mjs
run uncrewed_stage6_test BASE=$B timeout 300 node tests/uncrewed_stage6_test.mjs
echo done >> "$OUT/${TAG}_status.txt"; cat "$OUT/${TAG}_status.txt"
if [ "$ANY_FAIL" -ne 0 ]; then exit 1; fi
exit 0
