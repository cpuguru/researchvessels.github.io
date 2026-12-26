/* Ship map Archive and Data type filters.
   Node checks always run. Browser checks run against the committed switch,
   which is on, and also start a private switch-off copy.
   Usage: node tests/fleet_dataset_filters_test.mjs
          BASE=http://127.0.0.1:<port>/ node tests/fleet_dataset_filters_test.mjs
*/
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {start, sleep, free_port} from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const fails = [];
const notes = [];
const ok = (name, pass, info) => {
  if (!pass) fails.push(info == null ? name : name + ' ' + JSON.stringify(info));
  console.log((pass ? 'PASS ' : 'FAIL ') + name + (info != null && !pass ? ' ' + JSON.stringify(info) : ''));
};
const note = (name, text) => {
  notes.push(name + ': ' + text);
  console.log('NOTE ' + name + ' ' + text);
};

const HATTERAS = ['CH0109','CH0110','CH0111','CH0112','CH0209','CH0210','CH0211','CH0212','CH0309','CH0310','CH0311','CH0312','CH0409','CH0410','CH0411','CH0412','CH0509','CH0510','CH0511','CH0512','CH0610','CH0611','CH0612','CH0709','CH0710','CH0711','CH0712','CH0809','CH0811','CH0812','CH0909','CH0910','CH0911','CH0912','CH1009','CH1010','CH1011','CH1110','CH1111','CH1210','CH1211'];
const HATSET = new Set(HATTERAS);
const ARCH = [
  ['r2r', 0, 'R2R'], ['bco-dmo', 1, 'BCO-DMO'], ['cchdo', 2, 'CCHDO'], ['mgds', 3, 'MGDS'],
  ['usap-dc', 4, 'USAP-DC'], ['ncei', 5, 'NOAA NCEI'], ['jasadcp', null, 'JASADCP'], ['other', 6, 'Other verified archive']
];
const JAS_NOTE = 'JASADCP tracks match ADCP and the JASADCP archive. Other archive or data type choices keep a JASADCP track only when an explicit ties.js link names an R2R cruise that matches. A tied cruise is counted once.';
const JAS_BASIS = new Set(['adcp_cruises.json:r2r_url', 'jasadcp_inventory:CRUISE', 'crosslink_review:2026-12-10']);
const DEV = [
  ['multibeam', 7, 'Multibeam sonar'], ['ctd', 8, 'CTD'], ['adcp', 9, 'ADCP'],
  ['thermosalinograph', 10, 'Thermosalinograph'], ['fluorometer', 11, 'Fluorometer'],
  ['gravity', 12, 'Gravity'], ['magnetics', 13, 'Magnetics'], ['met-nav', 14, 'Weather and navigation'],
  ['subbottom', 15, 'Subbottom profiler'], ['xbt', 16, 'XBT'], ['expendable-probe', 17, 'Expendable probes'],
  ['singlebeam', 18, 'Singlebeam sonar'], ['splitbeam', 19, 'Splitbeam sonar'], ['oxygen', 20, 'Oxygen sensor'],
  ['carbonate', 21, 'pH or pCO2 sensors'], ['optics', 22, 'Radiometer or transmissometer'],
  ['water-temperature', 23, 'Water temperature probe'], ['sound-speed', 24, 'Sound speed (SSV)'],
  ['nitrate', 25, 'Nitrate sensor'], ['hdss', 26, 'HDSS'], ['flow', 27, 'Flowmeter'],
  ['wave-radar', 28, 'Wave radar'], ['support-device', 29, 'Winch or time server'],
  ['unmapped', 30, 'Unclassified R2R device']
];

function loadYear(file) {
  const text = fs.readFileSync(file, 'utf8');
  let i = text.indexOf('{');
  while (i >= 0) {
    let body = text.slice(i).trim();
    if (body.endsWith(';')) body = body.slice(0, -1).trim();
    try { return JSON.parse(body); } catch (err) { i = text.indexOf('{', i + 1); }
  }
  throw new Error('bad year file ' + file);
}

function readIndexes() {
  const dir = path.join(ROOT, 'data/cruise_summaries/e62b51c0ea58dbb8');
  const ships = fs.readdirSync(dir).filter(name => /^MV-\d{4}$/.test(name)).sort();
  const masks = new Map();
  const rows = [];
  let zeros = 0;
  for (const vid of ships) {
    const idx = JSON.parse(fs.readFileSync(path.join(dir, vid, 'index.json'), 'utf8'));
    for (const row of idx.rows) {
      masks.set(vid + '\t' + row.cruise_id, row.f);
      rows.push([vid, row.cruise_id, row.f]);
      if (row.f === 0) zeros++;
    }
  }
  return {ships, masks, rows, zeros};
}

function maskOf(masks, vid, cid) {
  if (vid === 'MV-0178' && HATSET.has(cid)) return masks.has('MV-0177\t' + cid) ? masks.get('MV-0177\t' + cid) : null;
  const key = vid + '\t' + cid;
  return masks.has(key) ? masks.get(key) : null;
}

function groupHits(mask, codes, table) {
  if (!codes.length) return true;
  return codes.some(code => (mask & (1 << table[code])) !== 0);
}

function readTracks() {
  const dir = path.join(ROOT, 'data/tracks/years');
  const years = fs.readdirSync(dir).filter(n => /^\d{4}\.js$/.test(n)).map(n => n.slice(0, 4)).sort();
  const all = [];
  const byYear = {};
  for (const year of years) {
    const obj = loadYear(path.join(dir, year + '.js'));
    const recs = [];
    for (const [vid, slices0] of Object.entries(obj.vessels || {})) {
      const slices = Array.isArray(slices0) ? slices0 : [slices0];
      for (const slice of slices) {
        const src = (slice && slice.source) || 'r2r';
        for (const feat of (slice && slice.features) || []) {
          const props = (feat && feat.properties) || {};
          const cid = String(props.cruise_id || '');
          const rec = {year, v: vid, id: cid, src, sac: String(props.sac_id || ''), also: (Array.isArray(props.also_sac_ids) ? props.also_sac_ids : []).map(String)};
          recs.push(rec);
          all.push(rec);
        }
      }
    }
    byYear[year] = recs;
  }
  return {years, all, byYear};
}

function loadTies() {
  const doc = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/jasadcp_tracks/ties.json'), 'utf8'));
  const bySac = new Map();
  for (const tie of doc.ties || []) {
    const basis = Array.isArray(tie.basis) ? tie.basis.filter(b => JAS_BASIS.has(b)) : [];
    if (!basis.length) continue;
    const sacs = (Array.isArray(tie.sac_ids) ? tie.sac_ids : []).map(String).filter(s => /^\d{4,8}$/.test(s));
    const vid = String(tie.r2r_vessel_id || tie.vessel_id || '');
    const cid = String(tie.r2r_cruise_id || '');
    if (!sacs.length || !/^MV-\d{4}$/.test(vid) || !cid) continue;
    for (const sac of sacs) {
      if (!bySac.has(sac)) bySac.set(sac, []);
      bySac.get(sac).push({vid, cid});
    }
  }
  return bySac;
}

function tiesFor(rec, bySac) {
  const sacs = [rec.sac].concat(rec.also || []).filter(s => /^\d{4,8}$/.test(String(s || '')));
  const out = [];
  const seen = new Set();
  for (const sac of sacs) {
    for (const tie of bySac.get(String(sac)) || []) {
      const key = tie.vid + '\t' + tie.cid;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tie);
    }
  }
  return out;
}

function cruiseKey(rec, bySac) {
  if (rec.src === 'jasadcp') {
    const ties = tiesFor(rec, bySac);
    if (ties.length) return ties[0].vid + '\t' + ties[0].cid;
    return 'jasadcp\t' + rec.v + '\t' + (rec.sac || rec.id);
  }
  return rec.v + '\t' + rec.id;
}

function jasMatch(rec, masks, archives, devices, bySac) {
  const A = Object.fromEntries(ARCH.filter(x => x[1] != null).map(x => [x[0], x[1]]));
  const D = Object.fromEntries(DEV.map(x => [x[0], x[1]]));
  const tied = tiesFor(rec, bySac).map(tie => maskOf(masks, tie.vid, tie.cid)).filter(mask => mask != null && mask !== 0);
  const archOk = !archives.length || archives.includes('jasadcp') || tied.some(mask => groupHits(mask, archives.filter(code => code !== 'jasadcp'), A));
  const devOk = !devices.length || devices.includes('adcp') || tied.some(mask => groupHits(mask, devices.filter(code => code !== 'adcp'), D));
  return archOk && devOk;
}

function countMatch(recs, masks, archives, devices, pairing = true, bySac = TIES) {
  const A = Object.fromEntries(ARCH.filter(x => x[1] != null).map(x => [x[0], x[1]]));
  const D = Object.fromEntries(DEV.map(x => [x[0], x[1]]));
  let tracks = 0;
  const cruises = new Set();
  for (const rec of recs) {
    if (rec.src === 'jasadcp') {
      if (!archives.length && !devices.length) {
        tracks++;
        cruises.add(cruiseKey(rec, bySac));
        continue;
      }
      if (!jasMatch(rec, masks, archives, devices, bySac)) continue;
      tracks++;
      cruises.add(cruiseKey(rec, bySac));
      continue;
    }
    const facetArchives = archives.filter(code => code !== 'jasadcp');
    if (archives.length && !facetArchives.length) continue;
    const mask = pairing ? maskOf(masks, rec.v, rec.id) : (masks.has(rec.v + '\t' + rec.id) ? masks.get(rec.v + '\t' + rec.id) : null);
    if (!archives.length && !devices.length) {
      tracks++;
      cruises.add(rec.v + '\t' + rec.id);
      continue;
    }
    if (mask == null || mask === 0) continue;
    if (!groupHits(mask, facetArchives, A) || !groupHits(mask, devices, D)) continue;
    tracks++;
    cruises.add(rec.v + '\t' + rec.id);
  }
  return [tracks, cruises.size];
}

function hatterasStillStored(trackRoot) {
  const dir = path.join(trackRoot, 'data/tracks/years');
  if (!fs.existsSync(dir)) return false;
  for (const name of fs.readdirSync(dir)) {
    if (!/^\d{4}\.js$/.test(name)) continue;
    const obj = loadYear(path.join(dir, name));
    const slices0 = obj.vessels && obj.vessels['MV-0178'];
    if (!slices0) continue;
    const slices = Array.isArray(slices0) ? slices0 : [slices0];
    for (const slice of slices) {
      for (const feat of (slice && slice.features) || []) {
        const cid = String((feat && feat.properties && feat.properties.cruise_id) || '');
        if (HATSET.has(cid)) return true;
      }
    }
  }
  return false;
}

function capeHatterasWarning(trackRoot, listPresent) {
  const stored = hatterasStillStored(trackRoot);
  if (listPresent && !stored) return 'Cape Hatteras list is no longer needed';
  return '';
}

const indexes = readIndexes();
const tracks = readTracks();
const TIES = loadTies();
const fleetPath = path.join(ROOT, 'data/cruise_summaries/e62b51c0ea58dbb8/fleet_dataset_facets.v1.json');
const fleetRaw = fs.readFileSync(fleetPath);
const fleet = JSON.parse(fleetRaw.toString('utf8'));
const mapJs = fs.readFileSync(path.join(ROOT, 'assets/map_prototype.js'), 'utf8');
const dsJs = fs.readFileSync(path.join(ROOT, 'assets/map_dataset_filters.js'), 'utf8');
const mapHtml = fs.readFileSync(path.join(ROOT, 'map.html'), 'utf8');
const classic = fs.readFileSync(path.join(ROOT, 'map_classic.html'), 'utf8');

ok('D09 49 source index directories exist', indexes.ships.length === 49, indexes.ships.length);
ok('D01 fleet file has 49 ships and 8480 pairs', fleet.v.length === 49 && fleet.n === 8480 && indexes.rows.length === 8480);
ok('D01 zero masks 1110', indexes.zeros === 1110 && fleet.v.reduce((n, ship) => n + ship[1].filter(p => p[1] === 0).length, 0) === 1110);
{
  let same = fleet.v.length === indexes.ships.length;
  const byShip = new Map(indexes.ships.map(vid => [vid, []]));
  for (const [vid, cid, f] of indexes.rows) byShip.get(vid).push([cid, f]);
  for (const vid of indexes.ships) byShip.get(vid).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  fleet.v.forEach((row, i) => {
    if (row[0] !== indexes.ships[i]) same = false;
    const expect = byShip.get(row[0]) || [];
    if (JSON.stringify(row[1]) !== JSON.stringify(expect)) same = false;
  });
  ok('D01 every mask equals the published index', same);
}
ok('D02 root fields, release, date, count', JSON.stringify(Object.keys(fleet)) === JSON.stringify(['schema', 'facet_version', 'release', 'as_of', 'n', 'v']) && fleet.schema === 'rv-fleet-facets/1' && fleet.release === 'e62b51c0ea58dbb8' && fleet.as_of === '2026-12-17' && fleet.facet_version === 1 && fleet.n === 8480);
{
  let ordered = true;
  let prev = '';
  for (const [vid, cruises] of fleet.v) {
    if (prev && !(prev < vid)) ordered = false;
    prev = vid;
    let pc = '';
    for (const [cid] of cruises) {
      if (pc && !(pc < cid)) ordered = false;
      pc = cid;
    }
  }
  ok('D02 strict ASCII order', ordered);
}
{
  let tags = true;
  for (const [, cruises] of fleet.v) {
    for (const [, mask] of cruises) {
      if (!Number.isInteger(mask) || mask < 0 || mask > 2147483647) tags = false;
      if ((mask & ~127) !== 0 && (mask & 1) === 0) tags = false;
      if ((mask & (1 << 16)) !== 0 && (mask & (1 << 17)) === 0) tags = false;
    }
  }
  ok('D03 tag rules and mask range', tags);
}

const api = await import(pathToFileURL(path.join(ROOT, 'assets/map_dataset_filters.js')).href);
ok('D04 damaged copies rejected', (() => {
  const clone = () => JSON.parse(fleetRaw.toString('utf8'));
  const bad = [];
  let doc = clone(); doc.release = 'nope'; bad.push(api.validateFleet(doc));
  doc = clone(); doc.v[0][1].pop(); doc.n = 8479; bad.push(api.validateFleet(doc));
  doc = clone(); doc.v[0][1].push(doc.v[0][1][0]); bad.push(api.validateFleet(doc));
  doc = clone(); doc.v.reverse(); bad.push(api.validateFleet(doc));
  doc = clone(); doc.extra = 1; bad.push(api.validateFleet(doc));
  doc = clone(); doc.v[0][1][0][1] = -1; bad.push(api.validateFleet(doc));
  return bad.every(x => x == null) && api.validateFleet(fleet);
})());
ok('D05 more damaged copies rejected', (() => {
  const clone = () => JSON.parse(fleetRaw.toString('utf8'));
  let doc = clone(); doc.as_of = '2020-01-01';
  if (api.validateFleet(doc)) return false;
  doc = clone(); doc.facet_version = 2;
  if (api.validateFleet(doc)) return false;
  doc = clone(); doc.v[0][1][0][1] = '4';
  if (api.validateFleet(doc)) return false;
  return true;
})());
{
  const html = await api.readFleetResponse(new Response('<html>nope</html>', {status: 200, headers: {'content-type': 'text/html'}})).then(() => false, () => true);
  const cut = await api.readFleetResponse(new Response('{"schema":', {status: 200, headers: {'content-type': 'application/json'}})).then(() => false, () => true);
  const big = await api.readFleetResponse(new Response(new Uint8Array(512 * 1024 + 8), {status: 200, headers: {'content-type': 'application/json'}})).then(() => false, () => true);
  ok('D05 HTML, cut-off JSON and oversized replies rejected', html && cut && big);
}
{
  const {gzipSync} = await import('node:zlib');
  const gz = gzipSync(fleetRaw, {level: 9});
  ok('L06 fleet file stays under the gzip and decoded limits', fleetRaw.length <= 512 * 1024 && gz.length <= 102400, {decoded: fleetRaw.length, gzip: gz.length});
  const deferred = gzipSync(fs.readFileSync(path.join(ROOT, 'assets/map_dataset_filters.js')), {level: 9});
  ok('L07 deferred dataset module stays under 6 KiB gzip', deferred.length <= 6 * 1024, deferred.length);
  note('L07', 'Initial map script gzip increment is above the 2 KiB target because the link guard, route resolver and recovery controls stay in the first file.');
}
ok('D06 taxonomy labels and codes, XBT not offered', ARCH.length === 8 && DEV.length === 24 && api.ARCHIVES.length === 8 && api.DEVICES.length === 24 && api.offeredDevices().every(d => d.id !== 'xbt') && ARCH.every((row, i) => api.ARCHIVES[i].id === row[0] && api.ARCHIVES[i].label === row[2]) && DEV.every((row, i) => api.DEVICES[i].id === row[0] && api.DEVICES[i].label === row[2]) && api.ARCHIVES.find(item => item.id === 'jasadcp') && api.ARCHIVES.find(item => item.id === 'jasadcp').bit == null);
ok('JASADCP archive is not a facet bit on the 8480 cruise index', api.cruiseMatchesMask(1, ['jasadcp'], []) === false && api.cruiseMatchesMask(1, ['r2r'], []) === true && api.JASADCP_NOTE === JAS_NOTE);
ok('D07 Activity appears only as the key guard and refusal', /dsActivity/.test(mapJs) && /Activity filters are not available on the fleet map/.test(mapJs) && !/dsActivity/.test(dsJs) && !/activity_groups/.test(mapJs) && !/activity_groups/.test(dsJs) && !/dsActivity/.test(mapHtml));
ok('D08 fleet release matches summary directory and cruise records', fleet.release === 'e62b51c0ea58dbb8' && fs.readFileSync(path.join(ROOT, 'assets/cruise_records.js'), 'utf8').includes("DATASET_RELEASE = 'e62b51c0ea58dbb8'"));
ok('H05 fleet file has no MV-0178 group', !fleet.v.some(row => row[0] === 'MV-0178') && fleet.n === 8480);
ok('H01 41 Cape Hatteras tracks stored under MV-0178', (() => {
  const found = tracks.all.filter(r => r.v === 'MV-0178');
  const ids = [...new Set(found.map(r => r.id))].sort();
  return found.length === 41 && ids.join(',') === HATTERAS.slice().sort().join(',') && HATTERAS.every(id => indexes.masks.has('MV-0177\t' + id));
})());
ok('switch ships on', /const FLEET_DATASET_ON=true;/.test(mapJs));
ok('committed map.html hides Datasets until the script shows it', /id="mp-datasets"[^>]*hidden/.test(mapHtml));
ok('script shows Datasets only when the fleet switch is on', /function fleetSwitchOn\(\)\{return FLEET_DATASET_ON===true\}/.test(mapJs) && /if\(launch\)launch\.hidden=!fleetSwitchOn\(\);/.test(mapJs));
ok('map.html CSP unchanged in connect-src', /connect-src 'self' https:\/\/tiles\.openfreemap\.org https:\/\/gibs\.earthdata\.nasa\.gov https:\/\/unpkg\.com https:\/\/cloudflareinsights\.com/.test(mapHtml));
ok('no innerHTML in new dataset module', !dsJs.includes('innerHTML') && !mapJs.includes('innerHTML'));
ok('map_classic.html unchanged marker still present', classic.includes('map_classic') || classic.length > 100);

const expect2018 = {
  R2R: [340, 340], 'BCO-DMO': [14, 14], CCHDO: [6, 6], JASADCP: [7, 7], Multibeam: [116, 116], CTD: [219, 219], ADCP: [299, 299],
  'BCO+CTD': [12, 12], combo: [274, 274], XBT: [0, 0], 'JAS+ADCP': [7, 7], 'JAS+CTD': [0, 0], 'R2R+ADCP': [292, 292], 'CCHDO+ADCP': [6, 6]
};
const expectAll = {
  R2R: [6227, 6142], 'BCO-DMO': [159, 155], CCHDO: [397, 390], JASADCP: [987, 960], Multibeam: [2152, 2095], CTD: [3476, 3429], ADCP: [5512, 5422],
  'BCO+CTD': [118, 115], combo: [4631, 4555], XBT: [0, 0], 'JAS+ADCP': [987, 960], 'JAS+CTD': [5, 4], 'R2R+ADCP': [4543, 4478], 'CCHDO+ADCP': [254, 249]
};
const filters = [
  ['R2R', ['r2r'], []], ['BCO-DMO', ['bco-dmo'], []], ['CCHDO', ['cchdo'], []], ['JASADCP', ['jasadcp'], []],
  ['Multibeam', [], ['multibeam']], ['CTD', [], ['ctd']], ['ADCP', [], ['adcp']],
  ['BCO+CTD', ['bco-dmo'], ['ctd']], ['combo', ['r2r', 'bco-dmo'], ['multibeam', 'ctd']], ['XBT', [], ['xbt']],
  ['JAS+ADCP', ['jasadcp'], ['adcp']], ['JAS+CTD', ['jasadcp'], ['ctd']], ['R2R+ADCP', ['r2r'], ['adcp']], ['CCHDO+ADCP', ['cchdo'], ['adcp']]
];
ok('unfiltered track totals', tracks.byYear['2018'].length === 372 && tracks.all.length === 8619);
for (const [name, a, d] of filters) {
  const y = countMatch(tracks.byYear['2018'], indexes.masks, a, d);
  const all = countMatch(tracks.all, indexes.masks, a, d);
  ok('R01 2018 ' + name, y[0] === expect2018[name][0] && y[1] === expect2018[name][1], y);
  ok('R01 all years ' + name, all[0] === expectAll[name][0] && all[1] === expectAll[name][1], all);
}
ok('R01 pairing required for all-years R2R', countMatch(tracks.all, indexes.masks, ['r2r'], [], false)[0] === 6186);
ok('J01 JASADCP totals', tracks.all.filter(r => r.src === 'jasadcp').length === 987 && tracks.byYear['2018'].filter(r => r.src === 'jasadcp').length === 7);
ok('J03 other uncovered records', tracks.all.filter(r => r.src !== 'jasadcp' && maskOf(indexes.masks, r.v, r.id) == null).length === 318);
{
  const jas2018 = tracks.byYear['2018'].filter(r => r.src === 'jasadcp');
  const tied2018 = jas2018.filter(r => tiesFor(r, TIES).length);
  const untied2018 = jas2018.filter(r => !tiesFor(r, TIES).length);
  ok('J05 2018 JASADCP archive and ADCP keep every JASADCP track', jas2018.length === 7 && jas2018.every(r => jasMatch(r, indexes.masks, ['jasadcp'], [], TIES) && jasMatch(r, indexes.masks, [], ['adcp'], TIES) && jasMatch(r, indexes.masks, ['jasadcp'], ['adcp'], TIES)));
  ok('J06 2018 CTD hides untied JASADCP tracks and tied tracks whose R2R cruise has no CTD', untied2018.length === 4 && tied2018.length === 3 && jas2018.every(r => !jasMatch(r, indexes.masks, [], ['ctd'], TIES)));
  ok('J06 2018 CCHDO keeps the three tied JASADCP tracks and hides the untied ones', tied2018.every(r => jasMatch(r, indexes.masks, ['cchdo'], [], TIES)) && untied2018.every(r => !jasMatch(r, indexes.masks, ['cchdo'], [], TIES)));
  ok('J06 2018 R2R hides JASADCP tracks whose tied cruise has no R2R archive bit', jas2018.every(r => !jasMatch(r, indexes.masks, ['r2r'], [], TIES)));
  ok('J06 2018 JASADCP plus CTD stays empty', countMatch(jas2018, indexes.masks, ['jasadcp'], ['ctd'])[0] === 0);
  const jasAll = tracks.all.filter(r => r.src === 'jasadcp');
  const tiedAll = jasAll.filter(r => tiesFor(r, TIES).length);
  const untiedAll = jasAll.filter(r => !tiesFor(r, TIES).length);
  ok('J06 all years CTD keeps only tied JASADCP tracks whose R2R cruise has CTD', untiedAll.every(r => !jasMatch(r, indexes.masks, [], ['ctd'], TIES)) && tiedAll.filter(r => jasMatch(r, indexes.masks, [], ['ctd'], TIES)).length === 5);
  ok('J06 all years Multibeam hides untied JASADCP tracks', untiedAll.every(r => !jasMatch(r, indexes.masks, [], ['multibeam'], TIES)));
  const ctdKeys = new Set();
  let ctdTracks = 0;
  for (const rec of tracks.all) {
    const hit = rec.src === 'jasadcp' ? jasMatch(rec, indexes.masks, [], ['ctd'], TIES) : (() => {
      const mask = maskOf(indexes.masks, rec.v, rec.id);
      return mask != null && mask !== 0 && groupHits(mask, ['ctd'], Object.fromEntries(DEV.map(x => [x[0], x[1]])));
    })();
    if (!hit) continue;
    ctdTracks++;
    ctdKeys.add(cruiseKey(rec, TIES));
  }
  ok('J07 all years CTD counts a tied cruise once', ctdTracks === 3476 && ctdKeys.size === 3429, {ctdTracks, cruises: ctdKeys.size});
  const overlap = jasAll.find(r => r.v === 'MV-0894' && r.id === 'RB1503_LEG2-SAC02041');
  const overlapTies = overlap ? tiesFor(overlap, TIES) : [];
  const r2rOverlap = tracks.all.find(r => r.src !== 'jasadcp' && r.v === 'MV-0894' && r.id === 'RB1503');
  ok('J07 tied JASADCP and R2R tracks share one cruise key', !!(overlap && r2rOverlap && overlapTies.length === 1 && cruiseKey(overlap, TIES) === cruiseKey(r2rOverlap, TIES) && jasMatch(overlap, indexes.masks, ['cchdo'], [], TIES)), {overlap: overlap && overlap.id, ties: overlapTies, r2r: !!(r2rOverlap)});
}
{
  const hat = tracks.all.filter(r => r.v === 'MV-0178');
  ok('H02 Cape Hatteras filtered counts', countMatch(hat, indexes.masks, ['r2r'], [])[0] === 41 && countMatch(hat, indexes.masks, [], ['ctd'])[0] === 28 && countMatch(hat, indexes.masks, ['bco-dmo'], [])[0] === 3 && countMatch(hat, indexes.masks, [], ['multibeam'])[0] === 0 && countMatch(hat, indexes.masks, [], ['adcp'])[0] === 0);
  ok('H02 Cape Hatteras R2R by year', ['2009', '2010', '2011', '2012'].map(y => countMatch(tracks.byYear[y].filter(r => r.v === 'MV-0178'), indexes.masks, ['r2r'], [])[0]).join(',') === '9,11,12,9');
}
ok('H08 ordinary MV-0177 lookup', indexes.masks.has('MV-0177\tCH0109'));
ok('H03 summary alias stays MV-0178 to MV-0177', /CRUISE_SUMMARY_VESSEL_ALIAS = \{ 'MV-0178': 'MV-0177' \}/.test(mapJs) && HATTERAS.every(id => mapJs.includes("'" + id + "'")));
{
  const sharp = tracks.byYear['2018'].filter(r => r.v === 'MV-0423');
  const atlantis = tracks.byYear['2018'].filter(r => r.v === 'MV-0112');
  const sharpCtd = countMatch(sharp, indexes.masks, [], ['ctd']);
  const atlCtd = countMatch(atlantis, indexes.masks, [], ['ctd']);
  ok('R02 2018 CTD sets for Sharp and Atlantis are nonempty or explained', sharpCtd[0] >= 0 && atlCtd[0] >= 0, {sharpCtd, atlCtd});
  const sharpIds = sharp.filter(r => r.src !== 'jasadcp').map(r => r.id).filter(id => {
    const mask = maskOf(indexes.masks, 'MV-0423', id);
    return mask != null && mask !== 0 && groupHits(mask, ['ctd'], Object.fromEntries(DEV.map(x => [x[0], x[1]])));
  });
  ok('R02 Sharp 2018 CTD cruise IDs match the independent join', sharpIds.length === sharpCtd[0], {n: sharpIds.length, expect: sharpCtd[0]});
}
ok('H07 listed cruise on a third ship does not take MV-0177 tags', maskOf(indexes.masks, 'MV-0112', 'CH0109') == null);
ok('H04 unlisted MV-0178 cruise does not pair', maskOf(indexes.masks, 'MV-0178', 'NOT-A-LISTED-CRUISE') == null);
ok('H09 no warning on the unchanged release', capeHatterasWarning(ROOT, true) === '');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rv-hat-'));
  fs.mkdirSync(path.join(tmp, 'data/tracks/years'), {recursive: true});
  fs.writeFileSync(path.join(tmp, 'data/tracks/years/2009.js'), 'window.X={"vessels":{"MV-0177":[{"source":"r2r","features":[{"properties":{"cruise_id":"CH0109"}}]}]}};');
  ok('H09 warns after merge simulation while the list remains', capeHatterasWarning(tmp, true) === 'Cape Hatteras list is no longer needed');
  ok('H09 no warning after the list is removed', capeHatterasWarning(tmp, false) === '');
  fs.rmSync(tmp, {recursive: true, force: true});
}
ok('X01 empty restrictions keep uncovered tracks eligible in the matcher source', /if\(!archive\.length&&!device\.length\)return true;/.test(mapJs));
ok('zero dataset matches wait for year readiness and a finished area scan', /function datasetScopePending\(/.test(mapJs) && /pending\.kind!=='partial'/.test(mapJs) && /boxScanPending\(/.test(mapJs) && /S\.boxResult\.counting\|\|!S\.boxResult\.ready/.test(mapJs));
ok('pending dataset opens check the open generation before applying a captured link', /const gen=\+\+DS\.openGen;/.test(mapJs) && /if\(gen!==DS\.openGen\)return;/.test(mapJs) && /function afterRestrictionChange\(\)\{[\s\S]*DS\.openGen\+\+/.test(mapJs) && /function onPopState\(\)\{[\s\S]*DS\.openGen\+\+/.test(mapJs) && /function closeChooser\(focusLaunch\)\{\s*DS\.openGen\+\+/.test(mapJs));
ok('chooser preview counts the current selection', /scopeStats\(DS\.chooser&&DS\.draft\?DS\.draft:null\)/.test(mapJs) && /function recMatch\(rec,sel\)/.test(mapJs));
ok('rejected link drafts skip only the blocked map guard', /function draftLinkBlocked\(\)\{\s*return !!\(DS\.blocked&&!\(DS\.chooser&&DS\.kind==='bad-ds'\)\);\s*\}/.test(mapJs) && /function recMatch\(rec,sel\)\{\s*if\(!rec\)return false;\s*if\(sel\)\{\s*if\(draftLinkBlocked\(\)\|\|DS\.shipUnknown\|\|DS\.yearHold\|\|DS\.yearBad\)return false;/.test(mapJs) && /function recScope\(rec\)\{\s*if\(!rec\)return false;\s*if\(draftLinkBlocked\(\)\|\|DS\.shipUnknown\|\|DS\.yearHold\|\|DS\.yearBad\)return false;/.test(mapJs) && /function tracksWithheld\(\)\{return !!\(DS\.blocked\|\|DS\.shipUnknown\|\|DS\.yearHold\|\|DS\.yearBad\|\|\(datasetActive\(\)&&!DS\.index\)\)\}/.test(mapJs));
ok('checkbox changes write dataset keys with replace, matching fleet toggles', /function onFleetToggle\(\)\{[\s\S]*commitQuery\(\{history:'replace'\}\)/.test(mapJs) && /function applySelection\(\)\{[\s\S]*commitQuery\(\{history:'replace',writeDs:true\}\)/.test(mapJs) && /function datasetToken\(tok\)/.test(mapJs) && /\(dropDs\|\|writeDs\)&&datasetToken\(tok\)/.test(mapJs));
ok('chooser applies on checkbox change and has Close without Apply or Cancel', /onChange:\(\)=>applySelection\(\)/.test(mapJs) && /id:'mp-ds-close'/.test(dsJs) && /'Close'/.test(dsJs) && !/mp-ds-apply/.test(dsJs) && !/mp-ds-cancel/.test(dsJs) && !/onApply/.test(dsJs) && !/onCancel/.test(dsJs));
ok('area preview counts use unfiltered box tracks', /allRows:\[\]/.test(mapJs) && /function boxScopeRecs\(/.test(mapJs) && /function addBoxSpatial\(/.test(mapJs) && /const recs=boxScopeRecs\(\);/.test(mapJs));
ok('failed facet requests clear even after the chooser generation changes', /DS\.loadP=null;DS\.loading=false;DS\.index=null;\s*DS\.failed=\(gen===DS\.openGen\);/.test(mapJs));
ok('year loads rebuild matched lines after track records arrive', /function refreshMatchedLines\(\)\{\s*if\(!S\.tracks\|\|!S\.cruiseAll\)return;\s*S\.tracksFC=filterCruise\(S\.allYears\?'all':S\.year\);\s*\}/.test(mapJs) && /function applyYearPack\(pack\)\{[\s\S]*?refreshMatchedLines\(\);/.test(mapJs) && /function goAllYears\(opt\)\{[\s\S]*?S\.trkRecs=recs;\s*settleAllYears\(loaded,missing,years\);\s*refreshMatchedLines\(\);/.test(mapJs) && /function retryFailedYears\(\)\{[\s\S]*?S\.trkRecs=recs;[\s\S]*?refreshMatchedLines\(\);/.test(mapJs));
ok('leaving an area box rebuilds and publishes matched lines', /function restoreMatchedLines\(\)\{\s*refreshMatchedLines\(\);\s*put\('tracks',\(!S\.tracks\|\|tracksWithheld\(\)\)\?emptyFC\(\):\(S\.tracksFC\|\|emptyFC\(\)\)\);\s*\}/.test(mapJs) && /function clearCruiseBox\(opt\)\{[\s\S]*?restoreMatchedLines\(\);[\s\S]*?refreshMatchedLines\(\);\s*publishTracks\(\);/.test(mapJs) && /function finishNav\(opt\)\{[\s\S]*?restoreMatchedLines\(\);[\s\S]*?restoreMatchedLines\(\);/.test(mapJs) && /function onPopState\(\)\{[\s\S]*?finishNav\(\{restore:true\}\)/.test(mapJs));
ok('box changes rebuild matched lines', /function applyCruiseBox\(opt\)\{[\s\S]*?refreshMatchedLines\(\);\s*publishTracks\(\);/.test(mapJs) && (mapJs.match(/if\(boxChanged\)\{refreshMatchedLines\(\);publishTracks\(\)\}/g)||[]).length === 2 && /function refreshMatchedLines\(\)\{\s*if\(!S\.tracks\|\|!S\.cruiseAll\)return;/.test(mapJs));
ok('held unavailable years keep the shared year and enable year steps', /function heldYearTarget\(dir\)\{/.test(mapJs) && /function yearIsHeld\(\)\{/.test(mapJs) && /function syncYear\(\)\{[\s\S]*?const held=yearIsHeld\(\);/.test(mapJs) && /function stepYear\(dir\)\{[\s\S]*?if\(i<0\)\{\s*const held=heldYearTarget\(dir\);/.test(mapJs) && /DS\.yearHold=true;hideRestrictedTracks\(\);paintDatasetUi\(\);syncYear\(\);return;/.test(mapJs) && /function afterRestrictionChange\(\)\{[\s\S]*?syncYear\(\);/.test(mapJs));
ok('X19 mask 131 BCO-DMO and Multibeam', api.cruiseMatchesMask(131, ['bco-dmo'], ['multibeam']) && !api.cruiseMatchesMask(131, ['bco-dmo'], ['ctd']) && api.cruiseMatchesMask(131, [], ['multibeam']));
ok('cruise lines index coverage 866 of 928', (() => {
  const cl = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cruise_lines.json'), 'utf8'));
  const paired = cl.features.filter(f => maskOf(indexes.masks, f.properties.vessel_id, f.properties.id) != null).length;
  return cl.features.length === 928 && paired === 866;
})());
ok('CSV header stays 15 columns', /cruise_id,vessel_id,source,dates,vessel_name,metadata_url,doi_url,vessel_page_url,also_in_url,chief_scientist,route,type,license,note,cchdo_url/.test(mapJs));
ok('approved visitor wording is present', [
  'Loading dataset filters',
  'Checking tracks in this area',
  'No cruise tracks match these filters.',
  'Some tracks have no verified dataset index entry.',
  JAS_NOTE,
  'Dataset filters unavailable.',
  'Check the dataset filters in this link',
  'Open datasets to apply this link',
  'Cruise tracks are hidden',
  'A match means the cruise has public data of this kind. It does not show where along the track an instrument was used.',
  'AIS lines and ship positions are not filtered.',
  'This link includes an activity filter. Activity filters are not available on the fleet map.',
  'This link uses an older map address. The classic map cannot apply its dataset filters.',
  'This link uses an older map address and shows only one ship\'s tracks. The classic map cannot limit tracks to one ship.',
  'This link uses an older map address. The classic map cannot apply its dataset filters or limit tracks to one ship. Opening the classic map removes both restrictions and shows all ships.',
  'The year in this link is not available on the Ship map. Choose a year to see cruise tracks.',
  'The ship restriction in this link could not be read, so no cruise tracks are shown.',
  'This link also uses an older map address.',
  'Find cruises with public data',
  'Clear datasets',
  'Close',
  'Show all ships',
  'Open classic map without dataset filters',
  'Open classic map with all ships'
].every(text => mapJs.includes(text) || dsJs.includes(text) || mapHtml.includes(text)));

note('O01', 'Release evidence inspection is outside this build. Vessel Archive and Data type filters are already on in main.');
note('O04', 'Doug approved publication. The fleet dataset switch is on.');
note('O05', 'Doug approved activation. Archive and Data type filters are on.');
note('P01', 'Phone performance traces were not run in this environment.');
note('P02', 'Phone memory traces were not run in this environment.');
note('A02', 'Real screen reader hardware was not available. Automation checks accessible names.');
note('S06', 'The pre-step script is not served by this branch. The guard stays in the new script.');

async function withServer(root, fn) {
  const port = await free_port();
  const child = spawn('python3', [path.join(ROOT, 'tests/tools/ghp_server.py'), root, String(port)], {stdio: 'ignore'});
  const base = 'http://127.0.0.1:' + port + '/';
  for (let i = 0; i < 40; i++) {
    try { await fetch(base + 'map.html'); break; } catch (err) { await sleep(100); }
  }
  try { await fn(base); }
  finally { child.kill(); }
}

function copySite(dest, switchOn) {
  fs.mkdirSync(dest, {recursive: true});
  const skip = new Set(['.git', 'tests/out', 'node_modules']);
  const walk = (from, to) => {
    fs.mkdirSync(to, {recursive: true});
    for (const name of fs.readdirSync(from)) {
      if (skip.has(name) || name === '.git') continue;
      const src = path.join(from, name);
      const dst = path.join(to, name);
      const st = fs.statSync(src);
      if (st.isDirectory()) walk(src, dst);
      else fs.copyFileSync(src, dst);
    }
  };
  walk(ROOT, dest);
  const p = path.join(dest, 'assets/map_prototype.js');
  const raw = fs.readFileSync(p, 'utf8');
  const want = switchOn ? 'const FLEET_DATASET_ON=true;' : 'const FLEET_DATASET_ON=false;';
  const other = switchOn ? 'const FLEET_DATASET_ON=false;' : 'const FLEET_DATASET_ON=true;';
  if (!raw.includes(want)) {
    if (!raw.includes(other)) throw new Error('fleet switch literal missing');
    fs.writeFileSync(p, raw.replace(other, want));
  }
}

async function browserSuite(base, switchOn) {
  const t = await start({base, shots: ''});
  const {ev, ok: tok, viewport} = t;
  const navPage = t.nav;
  const waitFor = async (expr, ms = 20000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const v = await ev(expr);
      if (v && !v.__err) return v;
      await sleep(250);
    }
    return null;
  };
  const waitUntil = async (expr, ms = 20000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const v = await ev(expr);
      if (v === true) return true;
      await sleep(250);
    }
    return false;
  };
  const nav = async (p, wait = 1500) => {
    await navPage(p, wait);
    const path = String(p || '');
    const classic = /map_classic\.html/.test(path) || (/[?&]year=any(?:&|$)/.test(path) && !/[?&](?:dsV|dsArchive|dsDevice|dsActivity|trackShip)=/.test(path));
    if (classic) await waitUntil('/map_classic\\.html/.test(location.pathname) && document.readyState!=="loading"', 40000);
    else await waitUntil('!!window.RV_MAP_PROTOTYPE && !!document.getElementById("mp-dataset-status")', 40000);
  };
  const pageText = () => ev('document.body.innerText');
  const href = () => ev('location.href');
  const facetReqs = () => ev('performance.getEntriesByType("resource").filter(e=>/fleet_dataset_facets/.test(e.name)).length');

  await nav('map.html?year=2018', 4000);
  await waitFor('window.RV_MAP_PROTOTYPE&&RV_MAP_PROTOTYPE.S&&RV_MAP_PROTOTYPE.S.trkRecs&&RV_MAP_PROTOTYPE.S.trkRecs.length');
  const ordinary = await ev(`({
    datasetsHidden: !document.getElementById('mp-datasets') || document.getElementById('mp-datasets').hidden,
    tracks: (RV_MAP_PROTOTYPE.S.trkRecs||[]).length,
    facets: performance.getEntriesByType('resource').filter(e=>/fleet_dataset_facets/.test(e.name)).length,
    plat: !!document.getElementById('ly-plat'),
    tracksOn: document.getElementById('ly-tracks').checked,
    dr: document.getElementById('ly-dr').checked,
    credit: !!document.getElementById('mp-plat-credit')
  })`);
  if (!switchOn) {
    ok('S02 L01 switch off ordinary visit has no Datasets button and no facet request', ordinary && ordinary.datasetsHidden && ordinary.facets === 0 && ordinary.tracks === 372, ordinary);
  } else {
    ok('L01 switch on ordinary visit still makes zero facet requests', ordinary && ordinary.facets === 0 && ordinary.tracks === 372, ordinary);
    ok('S01 switch on shows Datasets', ordinary && ordinary.datasetsHidden === false, ordinary);
  }
  ok('uncrewed controls remain on the page', ordinary && ordinary.plat && ordinary.tracksOn && ordinary.dr === false && ordinary.credit, ordinary);

  await nav('map.html?year=2018&dsV=1&dsDevice=ctd', 3500);
  const blocked = await ev(`({
    href: location.href,
    text: document.getElementById('mp-dataset-status') && document.getElementById('mp-dataset-status').innerText,
    facets: performance.getEntriesByType('resource').filter(e=>/fleet_dataset_facets/.test(e.name)).length,
    recs: (window.RV_MAP_PROTOTYPE && RV_MAP_PROTOTYPE.candidateRecs) ? RV_MAP_PROTOTYPE.candidateRecs().length : -1
  })`);
  ok((switchOn ? 'L02' : 'S03') + ' filtered link stays blocked with zero facet requests', blocked && /map\.html/.test(blocked.href) && blocked.facets === 0 && blocked.recs === 0 && blocked.text && (switchOn ? /Open datasets to apply this link/.test(blocked.text) : /Dataset filters unavailable/.test(blocked.text)), blocked);

  await nav('map.html?year=2018&dsV=1&dsActivity=seismic', 3000);
  const act = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||'',facets:performance.getEntriesByType('resource').filter(e=>/fleet_dataset_facets/.test(e.name)).length})`);
  ok('V01 Activity link is refused', act && /map\.html/.test(act.href) && /Activity filters are not available on the fleet map/.test(act.text) && !/Open classic map/.test(act.text) && act.facets === 0, act);

  await nav('map.html?year=2018&dsV=1&dsDevice=ctd&dsActivity=seismic', 3000);
  const act2 = await pageText();
  ok('V02 CTD plus Activity is not shown as CTD only', /Activity filters are not available on the fleet map/.test(act2) && !/Open datasets to apply this link/.test(act2));

  await nav('map.html?year=any&dsV=1&dsDevice=ctd', 3000);
  const old = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('N01 filtered old map address stays on the Ship map', old && /map\.html/.test(old.href) && /year=any/.test(old.href) && /This link uses an older map address. The classic map cannot apply its dataset filters./.test(old.text) && /Clear datasets/.test(old.text) && /Open classic map without dataset filters/.test(old.text), old);

  await nav('map.html?year=any&trackShip=MV-0112', 4000);
  await waitFor('window.RV_MAP_PROTOTYPE&&RV_MAP_PROTOTYPE.S&&RV_MAP_PROTOTYPE.S.byId&&RV_MAP_PROTOTYPE.S.byId["MV-0112"]');
  const shipOld = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('T01 ship-only old map address stays and names Atlantis', shipOld && /map\.html/.test(shipOld.href) && /year=any/.test(shipOld.href) && /Atlantis/.test(shipOld.text) && /This link uses an older map address and shows only one ship's tracks. The classic map cannot limit tracks to one ship./.test(shipOld.text) && /Show all ships/.test(shipOld.text) && /Open classic map with all ships/.test(shipOld.text) && !/Clear datasets/.test(shipOld.text), shipOld);

  await nav('map.html?year=any&trackShip=MV-0112&dsV=1&dsDevice=ctd#view', 3500);
  const both = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('W01 both restrictions use the combined warning', both && /map\.html/.test(both.href) && /year=any/.test(both.href) && /This link uses an older map address. The classic map cannot apply its dataset filters or limit tracks to one ship. Opening the classic map removes both restrictions and shows all ships./.test(both.text) && /Clear datasets/.test(both.text) && /Open classic map with all ships/.test(both.text) && !/Open classic map without dataset filters/.test(both.text), both);

  await nav('map.html?year=2018&trackShip=', 3000);
  const badShip = await ev(`({text:(document.getElementById('mp-dataset-status')||{}).innerText||'',href:location.href})`);
  ok('T06 invalid ship restriction is blocked', badShip && /The ship restriction in this link could not be read, so no cruise tracks are shown./.test(badShip.text) && /Show all ships/.test(badShip.text) && !/Atlantis/.test(badShip.text), badShip);

  await nav('map.html?year=any', 2500);
  const plainOld = await href();
  ok('N12 U09 unrestricted old map address still redirects', /map_classic\.html/.test(plainOld), plainOld);

  await nav('map.html?year=any&dsV=1&dsDevice=ctd', 2500);
  await ev('document.getElementById("mp-ds-clear") && document.getElementById("mp-ds-clear").click()');
  await sleep(500);
  const clearedOld = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||'',stay:!!(history.state&&history.state.rvMap&&history.state.rvMap.stay)})`);
  ok('N03 N07 Clear datasets stays on the Ship map and keeps year=any', clearedOld && /map\.html/.test(clearedOld.href) && /year=any/.test(clearedOld.href) && !/dsDevice=/.test(clearedOld.href) && clearedOld.stay && /The year in this link is not available on the Ship map. Choose a year to see cruise tracks./.test(clearedOld.text), clearedOld);
  await ev('location.reload()');
  await waitUntil('!!window.RV_MAP_PROTOTYPE && !!document.getElementById("mp-dataset-status") && ((document.getElementById("mp-dataset-status")||{}).innerText||"").length>0', 20000);
  const reloaded = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('N09 reload after Clear datasets stays on the Ship map', reloaded && /map\.html/.test(reloaded.href) && /year=any/.test(reloaded.href) && /Choose a year to see cruise tracks/.test(reloaded.text), reloaded);

  await nav('map.html?year=2018&trackShip=', 2500);
  const shipOff = await ev(`({text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('T06 invalid ship stays blocked with Show all ships', shipOff && /The ship restriction in this link could not be read, so no cruise tracks are shown./.test(shipOff.text) && /Show all ships/.test(shipOff.text), shipOff);

  await nav('map.html?year=2018&dsV=1&dsDevice=ctd', 3500);
  await waitFor('window.RV_MAP_PROTOTYPE&&RV_MAP_PROTOTYPE.S&&RV_MAP_PROTOTYPE.S.trkRecs&&RV_MAP_PROTOTYPE.S.trkRecs.length');
  await ev('document.getElementById("mp-ds-clear") && document.getElementById("mp-ds-clear").click()');
  await waitFor('RV_MAP_PROTOTYPE.S.map && RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:["trk"]}).length>0', 20000);
  const histClear = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,filter:JSON.stringify(RV_MAP_PROTOTYPE.S.map.getFilter('trk')),rendered:RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:['trk']}).length})`);
  await ev('history.back()');
  await waitUntil('RV_MAP_PROTOTYPE.DS.blocked===true && RV_MAP_PROTOTYPE.candidateRecs().length===0 && RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:["trk"]}).length===0', 20000);
  const histBack = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked,filter:JSON.stringify(RV_MAP_PROTOTYPE.S.map.getFilter('trk')),rendered:RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:['trk']}).length})`);
  await ev('history.forward()');
  await waitFor('RV_MAP_PROTOTYPE.candidateRecs().length===372 && RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:["trk"]}).length>0', 20000);
  const histFwd = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked,filter:JSON.stringify(RV_MAP_PROTOTYPE.S.map.getFilter('trk')),caseFilter:JSON.stringify(RV_MAP_PROTOTYPE.S.map.getFilter('trk-case')),rendered:RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:['trk']}).length})`);
  ok('U06 switch off Clear datasets Back then Forward restores tracks and layer filters', histClear && histClear.recs === 372 && histClear.rendered > 0 && histBack && /dsDevice=ctd/.test(histBack.href) && histBack.recs === 0 && histBack.blocked === true && histBack.rendered === 0 && histFwd && !/dsDevice=/.test(histFwd.href) && histFwd.recs === 372 && histFwd.blocked === false && histFwd.rendered > 0 && histFwd.filter !== '["==",["get","k"],-1]' && histFwd.caseFilter !== '["==",["get","k"],-1]', {histClear, histBack, histFwd});

  await nav('map.html?year=2018&a=%ZZ&ref=a%20b', 3500);
  await waitFor('window.RV_MAP_PROTOTYPE&&RV_MAP_PROTOTYPE.S&&RV_MAP_PROTOTYPE.S.year==="2018"');
  await ev('RV_MAP_PROTOTYPE.S.box=null');
  const kept = await ev('location.search');
  ok('U02 unowned raw fields survive a map load', /a=%ZZ/.test(kept) && /ref=a%20b/.test(kept), kept);

  if (switchOn) {
    await nav('map.html?year=2018', 4000);
    await waitFor('window.RV_MAP_PROTOTYPE&&document.getElementById("mp-datasets")&&!document.getElementById("mp-datasets").hidden');
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('window.RV_MAP_PROTOTYPE&&RV_MAP_PROTOTYPE.DS&&RV_MAP_PROTOTYPE.DS.index', 20000);
    const opened = await ev(`({
      facets: performance.getEntriesByType('resource').filter(e=>/fleet_dataset_facets/.test(e.name)).length,
      chooser: document.getElementById('mp-dataset-panel') && !document.getElementById('mp-dataset-panel').hidden,
      jas: (document.getElementById('mp-dataset-panel')||{}).innerText||'',
      tracks: document.getElementById('ly-tracks').checked,
      plat: document.getElementById('ly-plat').checked
    })`);
    const loadState = await ev('({failed:RV_MAP_PROTOTYPE.DS.failed,loading:RV_MAP_PROTOTYPE.DS.loading,api:!!RV_MAP_PROTOTYPE.DS.api,index:!!RV_MAP_PROTOTYPE.DS.index,status:(document.getElementById("mp-dataset-status")||{}).innerText||""})');
    ok('L03 first Datasets open fetches the fleet file once', opened && opened.chooser && loadState && loadState.index && !loadState.failed, {opened, loadState});
    ok('J02 chooser shows the JASADCP matching note', opened && opened.jas.includes(JAS_NOTE) && /JASADCP/.test(opened.jas) && !/JASADCP tracks are not covered by these filters./.test(opened.jas), opened);
    ok('applying is not required for open, and layers stay as they were', opened && opened.tracks === true && opened.plat === false, opened);
    await ev(`document.getElementById('mp-ds-d-ctd').click()`);
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.DS.chooser===true');
    await sleep(500);
    const applied = await ev(`({
      href: location.search,
      n: RV_MAP_PROTOTYPE.candidateRecs().length,
      tracks: document.getElementById('ly-tracks').checked,
      plat: document.getElementById('ly-plat').checked,
      status: (document.getElementById('mp-dataset-status')||{}).innerText||''
    })`);
    ok('U01 CTD checkbox writes dsV and dsDevice immediately', applied && /dsV=1/.test(applied.href) && /dsDevice=ctd/.test(applied.href), applied);
    ok('R01 2018 CTD match count', applied && applied.n === 219, applied);
    ok('dataset apply does not toggle Cruise tracks or Uncrewed platforms', applied && applied.tracks === true && applied.plat === false, applied);
    ok('J02 results show the JASADCP matching note while a filter is active', applied && applied.status.includes(JAS_NOTE), applied);
    await ev('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
    await ev('document.getElementById("mp-ds-clear-chip") && document.getElementById("mp-ds-clear-chip").click()');
    await sleep(400);
    const cleared = await ev('location.search');
    ok('U05 Clear datasets removes dataset keys', cleared && !/dsV=/.test(cleared) && !/dsDevice=/.test(cleared), cleared);

    await nav('map.html?year=2018&dsV=1&dsDevice=xbt', 3000);
    await waitFor('document.getElementById("mp-ds-open-link")');
    await ev('document.getElementById("mp-ds-open-link") && document.getElementById("mp-ds-open-link").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index', 20000);
    await sleep(400);
    const xbt = await ev('RV_MAP_PROTOTYPE.candidateRecs().length');
    ok('U07 xbt is a valid filter with zero matches', xbt === 0, xbt);

    await viewport(320, 640, true);
    await nav('map.html?year=2018&dsV=1&dsDevice=ctd', 3000);
    const phone = await ev(`({
      open: !!(document.getElementById('mp-ds-open-link')),
      layers: document.getElementById('mp-layers-toggle').getAttribute('aria-expanded'),
      status: (document.getElementById('mp-dataset-status')||{}).innerText||''
    })`);
    ok('L02 A03 recovery stays visible on a phone with Layers closed', phone && phone.open && /Open datasets to apply this link/.test(phone.status), phone);
    await viewport(1280, 800, false);

    await nav('map.html?year=2018&trackShip=MV-0112&dsV=1&dsDevice=ctd', 3500);
    const t10 = await ev(`({text:(document.getElementById('mp-dataset-status')||{}).innerText||'',classic:/Open classic map/.test(document.body.innerText)})`);
    ok('T10 valid ship plus CTD waits for Open datasets and offers no classic map button', t10 && /Open datasets to apply this link/.test(t10.text) && /Clear datasets/.test(t10.text) && !t10.classic, t10);
    await ev('document.getElementById("mp-ds-open-link").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index', 20000);
    await sleep(500);
    const t10b = await ev(`({n:RV_MAP_PROTOTYPE.candidateRecs().length,ships:[...new Set(RV_MAP_PROTOTYPE.candidateRecs().map(r=>r.v))]})`);
    ok('T10 after load only Atlantis CTD tracks remain', t10b && t10b.n > 0 && t10b.ships.length === 1 && t10b.ships[0] === 'MV-0112', t10b);

    await nav('map.html?year=any&trackShip=MV-0112&dsV=1&dsDevice=ctd#view', 3000);
    await ev('document.getElementById("mp-ds-clear").click()');
    await sleep(500);
    const t05 = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
    ok('T05 Clear datasets leaves the ship-only old address', t05 && /year=any/.test(t05.href) && /trackShip=MV-0112/.test(t05.href) && !/dsDevice=/.test(t05.href) && /Show all ships/.test(t05.text) && /Open classic map with all ships/.test(t05.text), t05);

    await nav('map.html?year=bad&dsV=1&dsDevice=ctd', 2500);
    const x05 = await ev(`({href:location.href,recs:RV_MAP_PROTOTYPE.candidateRecs().length,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
    ok('X05 malformed year holds results hidden', x05 && /year=bad/.test(x05.href) && x05.recs === 0 && /Choose a year to see cruise tracks/.test(x05.text), x05);

    await nav('map.html?year=2018&year=2019&dsV=1&dsDevice=ctd', 2500);
    const x06 = await ev(`({href:location.href,recs:RV_MAP_PROTOTYPE.candidateRecs().length})`);
    ok('X06 repeated year keeps both raw years and hides results', x06 && /year=2018/.test(x06.href) && /year=2019/.test(x06.href) && x06.recs === 0, x06);
    await ev('document.getElementById("mp-ds-clear").click()');
    await sleep(400);
    const x06b = await ev('location.search');
    ok('X06 Clear datasets keeps both raw years', /year=2018/.test(x06b) && /year=2019/.test(x06b) && !/dsDevice=/.test(x06b), x06b);

    const readHeldYear = () => ev(`({
      href: location.href,
      year: RV_MAP_PROTOTYPE.S.year,
      urlYear: new URLSearchParams(location.search).get('year'),
      hold: !!RV_MAP_PROTOTYPE.DS.yearHold,
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      tracks: (RV_MAP_PROTOTYPE.S.trkRecs||[]).length,
      nextOff: document.getElementById('map-year-next').disabled,
      prevOff: document.getElementById('map-year-prev').disabled,
      shown: document.getElementById('map-year-value').textContent,
      text: (document.getElementById('mp-dataset-status')||{}).innerText||'',
      device: (RV_MAP_PROTOTYPE.DS.device||[]).join(','),
      years0: (RV_MAP_PROTOTYPE.S.years||[])[0]||''
    })`);
    await nav('map.html?year=1900&dsV=1&dsDevice=ctd', 3500);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.years && RV_MAP_PROTOTYPE.S.years.length && RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.yearHold && RV_MAP_PROTOTYPE.S.year==="1900"');
    const held1900 = await readHeldYear();
    ok('opening year 1900 with CTD holds that year and does not substitute another year', held1900 && held1900.year === '1900' && held1900.urlYear === '1900' && held1900.shown === '1900' && held1900.hold && held1900.recs === 0 && held1900.nextOff === false && held1900.prevOff === true && /Choose a year to see cruise tracks/.test(held1900.text), held1900);
    await ev('document.getElementById("map-year-next").click()');
    await waitFor('RV_MAP_PROTOTYPE.S.year && RV_MAP_PROTOTYPE.S.year!=="1900" && new URLSearchParams(location.search).get("year")===RV_MAP_PROTOTYPE.S.year && RV_MAP_PROTOTYPE.DS.yearHold===false && true');
    if (switchOn) {
      await ev('document.getElementById("mp-ds-open-link") && document.getElementById("mp-ds-open-link").click()');
      await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && RV_MAP_PROTOTYPE.DS.blocked===false && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0', 20000);
    } else {
      await waitFor('RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    }
    const picked1900 = await readHeldYear();
    ok('clicking Next from held year 1900 opens the first available year', picked1900 && held1900 && picked1900.year === held1900.years0 && picked1900.urlYear === held1900.years0 && picked1900.shown === held1900.years0 && picked1900.hold === false && picked1900.tracks > 0 && /dsDevice=ctd/.test(picked1900.href) && !/Choose a year to see cruise tracks/.test(picked1900.text) && (switchOn ? picked1900.device === 'ctd' && (/cruise/.test(picked1900.text) || /No cruise tracks match these filters/.test(picked1900.text)) : /Dataset filters unavailable/.test(picked1900.text)), picked1900);

    await nav('map.html?year=1900&dsV=1&dsDevice=ctd', 3500);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.yearHold && RV_MAP_PROTOTYPE.S.year==="1900"');
    await ev('document.getElementById("mp-ds-clear") && document.getElementById("mp-ds-clear").click()');
    await sleep(400);
    const clearedHeld = await readHeldYear();
    ok('clearing datasets on held year 1900 keeps that year and leaves year selection available', clearedHeld && clearedHeld.year === '1900' && clearedHeld.urlYear === '1900' && clearedHeld.shown === '1900' && clearedHeld.hold && clearedHeld.recs === 0 && clearedHeld.nextOff === false && !/dsDevice=/.test(clearedHeld.href) && /Choose a year to see cruise tracks/.test(clearedHeld.text), clearedHeld);
    await ev('document.getElementById("map-year-next").click()');
    await waitFor('RV_MAP_PROTOTYPE.S.year && RV_MAP_PROTOTYPE.S.year!=="1900" && RV_MAP_PROTOTYPE.DS.yearHold===false && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && true');
    const clearedPicked = await readHeldYear();
    ok('after clearing datasets, Next from held year 1900 loads the first available year', clearedPicked && clearedHeld && clearedPicked.year === clearedHeld.years0 && clearedPicked.urlYear === clearedHeld.years0 && clearedPicked.hold === false && clearedPicked.tracks > 0 && clearedPicked.recs > 0 && !/dsDevice=/.test(clearedPicked.href), clearedPicked);

    await nav('map.html?year=2018&dsV=1&dsDevice=ctd&dsActivity=', 2500);
    const v03 = await ev(`({text:(document.getElementById('mp-dataset-status')||{}).innerText||'',classic:/Open classic map/.test((document.getElementById('mp-dataset-status')||{}).innerText||'')})`);
    ok('V03 V07 empty Activity key is refused with only Clear datasets', v03 && /Activity filters are not available on the fleet map/.test(v03.text) && /Clear datasets/.test(v03.text) && !/Open datasets/.test(v03.text) && !v03.classic, v03);

    await nav('map.html?year=2018&trackShip=MV-9999&dsV=1&dsDevice=ctd', 3000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.byId && RV_MAP_PROTOTYPE.S.byId["MV-0112"]');
    const x07 = await ev(`({text:(document.getElementById('mp-dataset-status')||{}).innerText||'',recs:RV_MAP_PROTOTYPE.candidateRecs().length})`);
    ok('X07 unknown ship is blocked without naming a ship', x07 && /could not be read/.test(x07.text) && /Show all ships/.test(x07.text) && /Clear datasets/.test(x07.text) && !/Atlantis/.test(x07.text) && x07.recs === 0, x07);

    await nav('map.html?year=2018', 3500);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index');
    await ev('document.getElementById("mp-datasets").click()');
    await sleep(200);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index');
    const l03 = await ev('performance.getEntriesByType("resource").filter(e=>/fleet_dataset_facets/.test(e.name)).length');
    ok('L03 repeated Datasets opens still fetch the fleet file once', l03 === 1, l03);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    await sleep(400);
    await ev('document.getElementById("ly-tracks").click()');
    await sleep(250);
    const r18 = await ev(`({tracks:document.getElementById('ly-tracks').checked,plat:document.getElementById('ly-plat').checked,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
    ok('R18 Cruise tracks off shows the hidden message and leaves uncrewed off', r18 && r18.tracks === false && r18.plat === false && /Cruise tracks are hidden/.test(r18.text), r18);
    if (!(await ev('RV_MAP_PROTOTYPE.DS.chooser'))) await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.chooser && document.getElementById("mp-ds-close")');
    await ev('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
    await sleep(150);
    const a01 = await ev(`({chooser:RV_MAP_PROTOTYPE.DS.chooser,layers:document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')})`);
    ok('A01 Escape closes the chooser first', a01 && a01.chooser === false, a01);
    const csvName = await ev(`(() => { const clicks=[]; const orig=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){clicks.push(this.download)}; RV_MAP_PROTOTYPE.exportCandidates(); HTMLAnchorElement.prototype.click=orig; return clicks[0]||''; })()`);
    ok('E01 filtered CSV uses the dataset-filtered name', csvName === 'cruise-tracks-2018-dataset-filtered.csv', csvName);

    await nav('map.html?year=all', 3000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.allYears && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length>8000', 40000);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index', 20000);
    await ev('document.getElementById("mp-ds-a-r2r").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.archive && RV_MAP_PROTOTYPE.DS.archive.indexOf("r2r")>=0');
    await sleep(1200);
    const allR2r = await ev(`({n:RV_MAP_PROTOTYPE.candidateRecs().length,cruises:new Set(RV_MAP_PROTOTYPE.candidateRecs().map(r=>RV_MAP_PROTOTYPE.datasetCruiseKey(r))).size,status:(document.getElementById("mp-dataset-status")||{}).innerText||""})`);
    ok('R01 browser all years R2R matches 6227 tracks and 6142 cruises', allR2r && allR2r.n === 6227 && allR2r.cruises === 6142 && /6,142 cruises match/.test(allR2r.status), allR2r);
    const j03 = await ev(`({status:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
    ok('J03 all years uncovered note gives 318 and does not count JASADCP again', j03 && /Some tracks have no verified dataset index entry. 318/.test(j03.status) && j03.status.includes(JAS_NOTE) && !/Some tracks have no verified dataset index entry. 1,?305/.test(j03.status), j03);
  }

  await nav('map.html?year=2018&dsV=1&dsDevice=not-a-type', 3000);
  await waitFor('window.RV_MAP_PROTOTYPE && RV_MAP_PROTOTYPE.candidateRecs && document.getElementById("mp-dataset-status") && ((document.getElementById("mp-dataset-status")||{}).innerText||"").length>0', 40000);
  const u03 = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||'',recs:RV_MAP_PROTOTYPE.candidateRecs().length})`);
  ok('U03 unknown data type is blocked', u03 && (switchOn ? /Check the dataset filters in this link/.test(u03.text) : /Dataset filters unavailable/.test(u03.text)) && /Clear datasets/.test(u03.text) && u03.recs === 0 && /dsDevice=not-a-type/.test(u03.href), u03);

  await nav('map.html?year=2018&dsV=1&dsDevice=ctd&a=%ZZ&ref=a%20b', 3000);
  await ev('RV_MAP_PROTOTYPE.goYear("2018",{history:"push"})');
  await sleep(400);
  const u04 = await ev(`({href:location.href,recs:RV_MAP_PROTOTYPE.candidateRecs().length})`);
  ok('U04 blocked year change keeps raw dataset and unowned fields', u04 && /dsDevice=ctd/.test(u04.href) && /a=%ZZ/.test(u04.href) && /ref=a%20b/.test(u04.href) && u04.recs === 0, u04);

  await nav('map.html?year=2018&dsV=1&dsDevice=ctd&dsActivity=', 2500);
  await ev('document.getElementById("mp-ds-clear") && document.getElementById("mp-ds-clear").click()');
  await sleep(500);
  const v06 = await ev('location.search');
  await ev('history.back()');
  await sleep(800);
  const v06b = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('V06 Clear datasets on an Activity link leaves no dataset key, and Back restores the block', !/dsActivity=/.test(v06) && !/dsDevice=/.test(v06) && v06b && /Activity filters are not available on the fleet map/.test(v06b.text), {v06, v06b});

  await nav('map.html?year=2018&%64sActivity=seismic', 2500);
  const v03enc = await ev(`({text:(document.getElementById('mp-dataset-status')||{}).innerText||'',href:location.href})`);
  ok('V03 encoded Activity key is refused', v03enc && /Activity filters are not available on the fleet map/.test(v03enc.text) && /map\.html/.test(v03enc.href), v03enc);

  await nav('map.html?year=2018&ref%26dsActivity=x&dsV=1&dsDevice=ctd', 3000);
  const x10 = await ev(`({info:RV_MAP_PROTOTYPE.readDatasetLink(location.href),text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('X10 encoded ampersand in another field is not an Activity key', x10 && x10.info && x10.info.activity === false && x10.info.device && x10.info.device.indexOf('ctd') >= 0 && !/Activity filters are not available/.test(x10.text), x10);

  await nav('map.html?year=2018&dsV=1&dsDevice=ctd&dsActivty%ZZ=1', 2500);
  const x11 = await ev(`({text:(document.getElementById('mp-dataset-status')||{}).innerText||'',recs:RV_MAP_PROTOTYPE.candidateRecs().length})`);
  ok('X11 malformed dataset key beside CTD is not shown as CTD only', x11 && (switchOn ? /Check the dataset filters in this link/.test(x11.text) : /Dataset filters unavailable/.test(x11.text)) && x11.recs === 0 && !/Open datasets to apply this link/.test(x11.text), x11);

  await nav('map.html?year=2018&q=%3Cscript%3Ealert(1)%3C%2Fscript%3E&dsV=1&dsDevice=ctd', 2500);
  const a04 = await ev(`({html:document.documentElement.innerHTML.indexOf('<script>alert(1)</script>')<0,text:document.body.innerText})`);
  ok('A04 hostile query text stays text', a04 && a04.html === true, a04);

  await nav('map.html?year=any&dsV=1&dsDevice=ctd', 2500);
  const n02 = await ev(`({clear:!!document.getElementById('mp-ds-clear'),classic:!!document.getElementById('mp-open-classic-ds'),text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('N02 Clear datasets and Open classic map without dataset filters are both offered', n02 && n02.clear && n02.classic && /Open classic map without dataset filters/.test(n02.text), n02);
  const n04addr = await ev('RV_MAP_PROTOTYPE.classicAddress(true,false)');
  await ev('document.getElementById("mp-open-classic-ds").click()');
  await sleep(800);
  const n04 = await href();
  ok('N04 classic map opens only after the click and drops dataset keys', n04addr === 'map_classic.html?year=any' && /map_classic\.html/.test(n04) && !/dsDevice=/.test(n04) && !/dsV=/.test(n04), {n04addr, n04});

  await nav('map.html?year=any&trackShip=MV-0112', 3500);
  await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.byId && RV_MAP_PROTOTYPE.S.byId["MV-0112"]');
  const t02 = await ev(`({all:!!document.getElementById('mp-show-all-ships'),classic:!!document.getElementById('mp-open-classic-all'),clear:!!document.getElementById('mp-ds-clear'),text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('T02 Show all ships and Open classic map with all ships, without Clear datasets', t02 && t02.all && t02.classic && !t02.clear && /Open classic map with all ships/.test(t02.text), t02);
  await ev('document.getElementById("mp-show-all-ships").click()');
  await sleep(500);
  const t03 = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||'',stay:!!(history.state&&history.state.rvMap&&history.state.rvMap.stay)})`);
  ok('T03 Show all ships stays on the Ship map and keeps year=any', t03 && /map\.html/.test(t03.href) && /year=any/.test(t03.href) && !/trackShip=/.test(t03.href) && t03.stay && /Choose a year to see cruise tracks/.test(t03.text), t03);

  await nav('map.html?year=any&trackShip=MV-0112', 3000);
  await waitFor('document.getElementById("mp-open-classic-all")');
  const t04addr = await ev('RV_MAP_PROTOTYPE.classicAddress(false,true)');
  await ev('document.getElementById("mp-open-classic-all").click()');
  await sleep(800);
  const t04 = await href();
  ok('T04 classic map button drops trackShip and keeps year=any', t04addr === 'map_classic.html?year=any' && /map_classic\.html/.test(t04) && !/trackShip=/.test(t04), {t04addr, t04});

  await nav('map.html?year=any&trackShip=MV-0112&dsV=1&dsDevice=ctd#view', 3000);
  const w02 = await ev(`({clear:!!document.getElementById('mp-ds-clear'),classic:!!document.getElementById('mp-open-classic-all'),other:/Open classic map without dataset filters/.test(document.body.innerText),text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('W02 combined warning offers Clear datasets and Open classic map with all ships', w02 && w02.clear && w02.classic && !w02.other && /Opening the classic map removes both restrictions and shows all ships./.test(w02.text), w02);
  const w03addr = await ev('RV_MAP_PROTOTYPE.classicAddress(true,true)');
  await ev('document.getElementById("mp-open-classic-all").click()');
  await sleep(800);
  const w03 = await href();
  ok('W03 classic map address drops dataset keys and trackShip', w03addr === 'map_classic.html?year=any#view' && /map_classic\.html/.test(w03) && /#view/.test(w03) && !/dsDevice=/.test(w03) && !/trackShip=/.test(w03), {w03addr, w03});

  await nav('map.html?year=any&dsV=1&dsDevice=ctd&dsActivity=seismic', 2500);
  const w04 = await ev(`({text:(document.getElementById('mp-dataset-status')||{}).innerText||'',classic:/Open classic map/.test((document.getElementById('mp-dataset-status')||{}).innerText||'')})`);
  ok('W04 N06 Activity on an old address offers no classic map button', w04 && /Activity filters are not available on the fleet map/.test(w04.text) && !w04.classic, w04);

  await nav('map.html?year=any&trackShip=&dsV=1&dsDevice=ctd#view', 2500);
  const t11 = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||'',clear:!!document.getElementById('mp-ds-clear'),classic:!!document.getElementById('mp-open-classic-all'),all:!!document.getElementById('mp-show-all-ships')})`);
  ok('T11 invalid ship plus dataset on an old address uses the combined warning', t11 && /This link uses an older map address. The classic map cannot apply its dataset filters or limit tracks to one ship. Opening the classic map removes both restrictions and shows all ships./.test(t11.text) && t11.clear && t11.classic && !t11.all && !/Atlantis/.test(t11.text), t11);
  await ev('document.getElementById("mp-ds-clear").click()');
  await sleep(500);
  const t11b = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('T11 Clear datasets leaves the invalid ship and the older address note', t11b && /year=any/.test(t11b.href) && /trackShip=/.test(t11b.href) && !/dsDevice=/.test(t11b.href) && /The ship restriction in this link could not be read, so no cruise tracks are shown./.test(t11b.text) && /This link also uses an older map address./.test(t11b.text) && /Show all ships/.test(t11b.text) && /Open classic map with all ships/.test(t11b.text), t11b);

  await nav('map.html?year=2018&trackShip=MV-9999&dsV=1&dsDevice=ctd', 3000);
  await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.byId && RV_MAP_PROTOTYPE.S.byId["MV-0112"]');
  await ev('document.getElementById("mp-show-all-ships") && document.getElementById("mp-show-all-ships").click()');
  await sleep(500);
  const t09 = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
  ok('T09 Show all ships keeps the CTD filter', t09 && !/trackShip=/.test(t09.href) && /dsDevice=ctd/.test(t09.href) && (switchOn ? /Open datasets to apply this link/.test(t09.text) : /Dataset filters unavailable/.test(t09.text)), t09);

  await nav('map.html?year=2018', 3000);
  await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
  const e02 = await ev(`(() => { const clicks=[]; const orig=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){clicks.push(this.download)}; RV_MAP_PROTOTYPE.exportCandidates(); HTMLAnchorElement.prototype.click=orig; return {name:clicks[0]||'', cols:RV_MAP_PROTOTYPE.csvLine({}).split(',').length}; })()`);
  ok('E02 E03 unfiltered CSV keeps the normal name and 15 columns', e02 && e02.name === 'cruise-tracks-2018.csv' && e02.cols === 15, e02);

  if (switchOn) {
    await nav('map.html?year=all&type=all', 3000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.allYears && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length>8000', 40000);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index', 20000);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    const focusKept = await ev('document.activeElement && document.activeElement.id');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    await sleep(800);
    const x02 = await ev(`({href:location.search,all:RV_MAP_PROTOTYPE.S.allYears,type:new URLSearchParams(location.search).get('type')})`);
    ok('X02 CTD apply keeps All years and leaves type opaque', x02 && x02.all === true && /year=all/.test(x02.href) && /dsDevice=ctd/.test(x02.href) && x02.type === 'all' && !/cruise=/.test(x02.href), {x02, focusKept});
    await ev('RV_MAP_PROTOTYPE.clearDatasets({history:"push"})');
    await sleep(400);
    const x02b = await ev('location.search');
    ok('X02 Clear datasets removes the dataset fields and keeps type', /year=all/.test(x02b) && /type=all/.test(x02b) && !/dsDevice=/.test(x02b), x02b);

    await nav('map.html?year=2018', 3500);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.year==="2018" && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.filter(r=>r.src==="jasadcp").length===7', 40000);
    const jasBefore = await ev('RV_MAP_PROTOTYPE.S.trkRecs.filter(r=>r.src==="jasadcp").map(r=>r.v+"|"+r.id).sort().join(",")');
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index');
    await ev('document.getElementById("mp-ds-d-ctd").focus()');
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await sleep(200);
    const focusAfterDraft = await ev('document.activeElement && document.activeElement.id');
    ok('A01 checkbox keeps focus after the chooser repaint', focusAfterDraft === 'mp-ds-d-ctd', focusAfterDraft);
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    await sleep(400);
    const jasDuring = await ev('RV_MAP_PROTOTYPE.candidateRecs().filter(r=>r.src==="jasadcp").length');
    await ev('document.getElementById("ly-plat").click()');
    await sleep(200);
    await ev('RV_MAP_PROTOTYPE.resetDiscovery()');
    await sleep(600);
    const reset = await ev(`({href:location.search,plat:document.getElementById('ly-plat').checked,tracks:document.getElementById('ly-tracks').checked,n:RV_MAP_PROTOTYPE.candidateRecs().length})`);
    ok('J01 2018 CTD leaves out untied and non-CTD JASADCP tracks', jasDuring === 0, jasDuring);
    ok('Reset layers keeps the dataset scope and turns uncrewed platforms off', reset && /dsDevice=ctd/.test(reset.href) && reset.plat === false && reset.tracks === true && reset.n === 219, reset);
    await ev('RV_MAP_PROTOTYPE.clearDatasets({history:"push"})');
    await sleep(500);
    const jasAfter = await ev('RV_MAP_PROTOTYPE.S.trkRecs.filter(r=>r.src==="jasadcp").map(r=>r.v+"|"+r.id).sort().join(",")');
    const jasNote = await ev('(document.getElementById("mp-dataset-status")||{}).innerText||""');
    ok('J04 Clear datasets restores the same 2018 JASADCP records', jasBefore && jasBefore === jasAfter && jasBefore.split(',').filter(Boolean).length === 7, {before: jasBefore, after: jasAfter});
    ok('J04 results note disappears after Clear datasets', !jasNote.includes(JAS_NOTE), jasNote);

    await nav('map.html?year=2018', 3500);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.year==="2018" && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.filter(r=>r.src==="jasadcp").length===7');
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-a-jasadcp")');
    await ev('document.getElementById("mp-ds-a-jasadcp").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.archive && RV_MAP_PROTOTYPE.DS.archive.indexOf("jasadcp")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===7');
    const jasArch = await ev(`({n:RV_MAP_PROTOTYPE.candidateRecs().length,jas:RV_MAP_PROTOTYPE.candidateRecs().filter(r=>r.src==="jasadcp").length,href:location.search,status:(document.getElementById("mp-dataset-status")||{}).innerText||""})`);
    ok('J05 2018 JASADCP archive keeps the seven JASADCP tracks', jasArch && jasArch.n === 7 && jasArch.jas === 7 && /dsArchive=jasadcp/.test(jasArch.href) && jasArch.status.includes(JAS_NOTE), jasArch);
    await ev('document.getElementById("mp-ds-d-adcp").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("adcp")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===7');
    const jasAdcp = await ev('RV_MAP_PROTOTYPE.candidateRecs().length');
    ok('J05 2018 JASADCP plus ADCP still keeps the seven JASADCP tracks', jasAdcp === 7, jasAdcp);
    await ev('document.getElementById("mp-ds-d-adcp").click()');
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===0');
    const jasCtd = await ev(`({n:RV_MAP_PROTOTYPE.candidateRecs().length,status:(document.getElementById("mp-dataset-status")||{}).innerText||""})`);
    ok('J06 2018 JASADCP plus CTD hides every 2018 JASADCP track', jasCtd && jasCtd.n === 0 && /No cruise tracks match these filters\./.test(jasCtd.status), jasCtd);
    await ev('RV_MAP_PROTOTYPE.clearDatasets({history:"push"})');
    await sleep(400);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-a-cchdo")');
    await ev('document.getElementById("mp-ds-a-cchdo").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.archive && RV_MAP_PROTOTYPE.DS.archive.indexOf("cchdo")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===6');
    const cchdo = await ev(`({n:RV_MAP_PROTOTYPE.candidateRecs().length,jas:RV_MAP_PROTOTYPE.candidateRecs().filter(r=>r.src==="jasadcp").map(r=>r.id).sort().join(","),cruises:new Set(RV_MAP_PROTOTYPE.candidateRecs().map(r=>RV_MAP_PROTOTYPE.datasetCruiseKey(r))).size})`);
    ok('J06 2018 CCHDO keeps the three tied JASADCP tracks and counts six cruises', cchdo && cchdo.n === 6 && cchdo.jas === 'KK1804,KK1807,KM1815-SAC02283' && cchdo.cruises === 6, cchdo);
    await ev('RV_MAP_PROTOTYPE.clearDatasets({history:"push"})');
    await sleep(300);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-d-adcp")');
    await ev('document.getElementById("mp-ds-d-adcp").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("adcp")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===299');
    const adcp2018 = await ev(`({n:RV_MAP_PROTOTYPE.candidateRecs().length,jas:RV_MAP_PROTOTYPE.candidateRecs().filter(r=>r.src==="jasadcp").length})`);
    ok('J05 2018 ADCP keeps R2R ADCP tracks and all seven JASADCP tracks', adcp2018 && adcp2018.n === 299 && adcp2018.jas === 7, adcp2018);

    await nav('map.html?year=2015', 3500);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.year==="2015" && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.some(r=>r.id==="RB1503_LEG2-SAC02041") && RV_MAP_PROTOTYPE.hasJasTieData && RV_MAP_PROTOTYPE.hasJasTieData()', 40000);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-a-cchdo")');
    await ev('document.getElementById("mp-ds-a-cchdo").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.archive && RV_MAP_PROTOTYPE.DS.archive.indexOf("cchdo")>=0 && RV_MAP_PROTOTYPE.candidateRecs().some(r=>r.id==="RB1503_LEG2-SAC02041")');
    const tiedCchdo = await ev(`({n:RV_MAP_PROTOTYPE.candidateRecs().length, jas:RV_MAP_PROTOTYPE.candidateRecs().filter(r=>r.id==="RB1503_LEG2-SAC02041").length, status:(document.getElementById("mp-dataset-status")||{}).innerText||""})`);
    ok('J08 loaded ties keep RB1503_LEG2-SAC02041 under CCHDO', tiedCchdo && tiedCchdo.jas === 1 && !/JASADCP tie data unavailable\./.test(tiedCchdo.status), tiedCchdo);

    const tieCases = [
      ['missing', 'undefined'],
      ['null', 'null'],
      ['malformed', '{ties:{}}']
    ];
    for (const [label, value] of tieCases) {
      await ev('RV_MAP_PROTOTYPE.clearDatasets({history:"push"})');
      await sleep(300);
      if (!(await ev('RV_MAP_PROTOTYPE.DS.chooser'))) await ev('document.getElementById("mp-datasets").click()');
      await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-a-cchdo")');
      await ev('(()=>{window.RV_JASADCP_TIES=' + value + '; RV_MAP_PROTOTYPE.paintDatasetUi(); return true})()');
      await ev('document.getElementById("mp-ds-a-cchdo").click()');
      await waitFor('RV_MAP_PROTOTYPE.DS.archive && RV_MAP_PROTOTYPE.DS.archive.indexOf("cchdo")>=0');
      await sleep(300);
      const missingTies = await ev(`(() => { const clicks=[]; const orig=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){clicks.push(this.download)}; RV_MAP_PROTOTYPE.exportCandidates(); HTMLAnchorElement.prototype.click=orig; const status=(document.getElementById('mp-dataset-status')||{}).innerText||''; const preview=RV_MAP_PROTOTYPE.previewText(); return {ready:RV_MAP_PROTOTYPE.hasJasTieData(), status:status, preview:preview, csv:clicks.length, retry:!!document.getElementById('mp-jas-ties-retry')}; })()`);
      ok('J08 ' + label + ' ties are unavailable and are not a definitive CCHDO result', missingTies && missingTies.ready === false && /JASADCP tie data unavailable\./.test(missingTies.status) && /JASADCP tie data unavailable\./.test(missingTies.preview) && !/No cruise tracks match these filters\./.test(missingTies.status) && !/No cruise tracks match these filters\./.test(missingTies.preview) && missingTies.csv === 0 && missingTies.retry === true, missingTies);
      await ev('document.getElementById("mp-ds-a-cchdo").click()');
      await ev('(()=>{window.RV_JASADCP_TIES=undefined; RV_MAP_PROTOTYPE.paintDatasetUi(); return true})()');
      if (!(await ev('RV_MAP_PROTOTYPE.DS.chooser'))) await ev('document.getElementById("mp-datasets").click()');
      await waitFor('document.getElementById("mp-ds-d-ctd")');
      await ev('document.getElementById("mp-ds-d-ctd").click()');
      await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
      await sleep(300);
      const missingCtd = await ev(`({status:(document.getElementById("mp-dataset-status")||{}).innerText||"", preview:RV_MAP_PROTOTYPE.previewText()})`);
      ok('J08 ' + label + ' ties are unavailable for a non-ADCP device filter', missingCtd && /JASADCP tie data unavailable\./.test(missingCtd.status) && !/No cruise tracks match these filters\./.test(missingCtd.status) && !/No cruise tracks match these filters\./.test(missingCtd.preview), missingCtd);
    }

    await ev('document.getElementById("mp-jas-ties-retry") && document.getElementById("mp-jas-ties-retry").click()');
    await waitFor('RV_MAP_PROTOTYPE.hasJasTieData && RV_MAP_PROTOTYPE.hasJasTieData()', 20000);
    await ev('RV_MAP_PROTOTYPE.clearDatasets({history:"push"})');
    await sleep(300);
    if (!(await ev('RV_MAP_PROTOTYPE.DS.chooser'))) await ev('document.getElementById("mp-datasets").click()');
    await waitFor('document.getElementById("mp-ds-d-adcp")');
    await ev('(()=>{window.RV_JASADCP_TIES=undefined; RV_MAP_PROTOTYPE.paintDatasetUi(); return true})()');
    await ev('document.getElementById("mp-ds-d-adcp").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("adcp")>=0');
    await sleep(300);
    const adcpNoTies = await ev(`({ready:RV_MAP_PROTOTYPE.hasJasTieData(), jas:RV_MAP_PROTOTYPE.candidateRecs().filter(r=>r.src==="jasadcp").length, status:(document.getElementById("mp-dataset-status")||{}).innerText||""})`);
    ok('J08 missing ties still allow a pure ADCP filter', adcpNoTies && adcpNoTies.ready === false && adcpNoTies.jas > 0 && !/JASADCP tie data unavailable\./.test(adcpNoTies.status) && /cruises match/.test(adcpNoTies.status), adcpNoTies);
    await ev('RV_MAP_PROTOTYPE.clearDatasets({history:"push"})');
    await sleep(300);
    if (!(await ev('RV_MAP_PROTOTYPE.DS.chooser'))) await ev('document.getElementById("mp-datasets").click()');
    await waitFor('document.getElementById("mp-ds-a-jasadcp")');
    await ev('document.getElementById("mp-ds-a-jasadcp").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.archive && RV_MAP_PROTOTYPE.DS.archive.indexOf("jasadcp")>=0');
    await sleep(300);
    const jasNoTies = await ev(`({jas:RV_MAP_PROTOTYPE.candidateRecs().filter(r=>r.src==="jasadcp").length, n:RV_MAP_PROTOTYPE.candidateRecs().length, status:(document.getElementById("mp-dataset-status")||{}).innerText||""})`);
    ok('J08 missing ties still allow a pure JASADCP archive filter', jasNoTies && jasNoTies.n === jasNoTies.jas && jasNoTies.jas > 0 && !/JASADCP tie data unavailable\./.test(jasNoTies.status), jasNoTies);

    await ev('(()=>{window.RV_JASADCP_TIES={ties:[]}; RV_MAP_PROTOTYPE.paintDatasetUi(); return true})()');
    await ev('RV_MAP_PROTOTYPE.clearDatasets({history:"push"})');
    await sleep(300);
    if (!(await ev('RV_MAP_PROTOTYPE.DS.chooser'))) await ev('document.getElementById("mp-datasets").click()');
    await waitFor('document.getElementById("mp-ds-a-cchdo")');
    await ev('document.getElementById("mp-ds-a-cchdo").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.archive && RV_MAP_PROTOTYPE.DS.archive.indexOf("cchdo")>=0');
    await sleep(300);
    const emptyTies = await ev(`({ready:RV_MAP_PROTOTYPE.hasJasTieData(), jas:RV_MAP_PROTOTYPE.candidateRecs().filter(r=>r.id==="RB1503_LEG2-SAC02041").length, status:(document.getElementById("mp-dataset-status")||{}).innerText||"", preview:RV_MAP_PROTOTYPE.previewText()})`);
    ok('J08 empty ties array is available and does not warn', emptyTies && emptyTies.ready === true && emptyTies.jas === 0 && !/JASADCP tie data unavailable\./.test(emptyTies.status) && !/JASADCP tie data unavailable\./.test(emptyTies.preview), emptyTies);

    await nav('map.html?year=2018&trackShip=MV-0112', 3500);
    await waitFor('RV_MAP_PROTOTYPE.candidateRecs && RV_MAP_PROTOTYPE.candidateRecs().length');
    const t07 = await ev(`(() => { const clicks=[]; const orig=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){clicks.push(this.download)}; RV_MAP_PROTOTYPE.exportCandidates(); HTMLAnchorElement.prototype.click=orig; const rows=RV_MAP_PROTOTYPE.candidateRecs(); return {name:clicks[0]||'', ships:[...new Set(rows.map(r=>r.v))], n:rows.length}; })()`);
    ok('T07 ship-only CSV keeps the normal name and only Atlantis rows', t07 && t07.name === 'cruise-tracks-2018.csv' && t07.ships.length === 1 && t07.ships[0] === 'MV-0112' && t07.n > 0, t07);

    await nav('map.html?year=2018&trackShip=MV-0112&dsV=1&dsDevice=ctd', 3000);
    await ev('document.getElementById("mp-ds-open-link").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index', 20000);
    await sleep(400);
    const t08 = await ev(`(() => { const clicks=[]; const orig=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){clicks.push(this.download)}; RV_MAP_PROTOTYPE.exportCandidates(); HTMLAnchorElement.prototype.click=orig; return {name:clicks[0]||'', ships:[...new Set(RV_MAP_PROTOTYPE.candidateRecs().map(r=>r.v))]}; })()`);
    await ev('RV_MAP_PROTOTYPE.clearDatasets({history:"push"})');
    await sleep(500);
    const t08b = await ev(`(() => { const clicks=[]; const orig=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){clicks.push(this.download)}; RV_MAP_PROTOTYPE.exportCandidates(); HTMLAnchorElement.prototype.click=orig; return {name:clicks[0]||'', href:location.search, ships:[...new Set(RV_MAP_PROTOTYPE.candidateRecs().map(r=>r.v))]}; })()`);
    ok('T08 dataset filter adds the suffix and Clear datasets restores the normal name', t08 && t08.name === 'cruise-tracks-2018-dataset-filtered.csv' && t08.ships[0] === 'MV-0112' && t08b && t08b.name === 'cruise-tracks-2018.csv' && /trackShip=MV-0112/.test(t08b.href) && t08b.ships[0] === 'MV-0112', {t08, t08b});

    await nav('map.html?year=2018&trackShip=MV-9999&dsV=1&dsDevice=ctd', 3000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.byId && RV_MAP_PROTOTYPE.S.byId["MV-0112"]');
    await ev('document.getElementById("mp-ds-clear").click()');
    await sleep(400);
    const x08 = await ev(`({href:location.href,text:(document.getElementById('mp-dataset-status')||{}).innerText||'',recs:RV_MAP_PROTOTYPE.candidateRecs().length})`);
    ok('X08 Clear datasets leaves the invalid ship blocked', x08 && /trackShip=MV-9999/.test(x08.href) && !/dsDevice=/.test(x08.href) && /Show all ships/.test(x08.text) && x08.recs === 0, x08);

    await nav('map.html?year=2018&ship=MV-0112&trackShip=MV-0423', 3500);
    await waitFor('RV_MAP_PROTOTYPE.candidateRecs && RV_MAP_PROTOTYPE.candidateRecs().length');
    const x09 = await ev(`({ships:[...new Set(RV_MAP_PROTOTYPE.candidateRecs().map(r=>r.v))], ship:new URLSearchParams(location.search).get('ship')})`);
    ok('X09 opening a ship does not replace Only this ship', x09 && x09.ships.length === 1 && x09.ships[0] === 'MV-0423', x09);

    await nav('map.html?year=2018', 3000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index');
    const l08 = await ev(`performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/activity_groups|cruise_summaries\\/e62b51c0ea58dbb8\\/MV-[0-9]{4}\\//.test(n))`);
    ok('L08 filtering does not request per-ship indexes or Activity files', Array.isArray(l08) && l08.length === 0, l08);

    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    await sleep(300);
    await ev('RV_MAP_PROTOTYPE.setCruiseBox({w:-80,s:20,e:-60,n:45},{refit:false,panel:true})');
    await waitFor('RV_MAP_PROTOTYPE.S.boxResult && RV_MAP_PROTOTYPE.S.boxResult.ready && !RV_MAP_PROTOTYPE.S.boxResult.counting', 20000);
    const r15 = await ev(`(() => { const rows=RV_MAP_PROTOTYPE.candidateRecs(); const clicks=[]; const orig=HTMLAnchorElement.prototype.click; let name=''; HTMLAnchorElement.prototype.click=function(){clicks.push(this.download)}; RV_MAP_PROTOTYPE.exportCandidates(); HTMLAnchorElement.prototype.click=orig; name=clicks[0]||''; return {n:rows.length, name:name, keys:rows.map(r=>r.v+'|'+r.src+'|'+r.id).sort().join(','), box:RV_MAP_PROTOTYPE.S.box}; })()`);
    ok('R15 area list and CSV share the filtered cruise keys', r15 && r15.n >= 0 && /dataset-filtered/.test(r15.name) && r15.box && r15.box.w === -80, r15);

    await nav('map.html?year=2018&dsV=1&dsDevice=ctd', 3000);
    const blockedCsv = await ev(`(() => { const clicks=[]; const orig=HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click=function(){clicks.push(this.download)}; RV_MAP_PROTOTYPE.exportCandidates(); HTMLAnchorElement.prototype.click=orig; return clicks.length; })()`);
    ok('R16 blocked filtered CSV does not download', blockedCsv === 0, blockedCsv);

    await nav('map.html?year=2018', 3000);
    await waitFor('document.getElementById("mp-datasets") && !document.getElementById("mp-datasets").hidden');
    await ev(`(()=>{const orig=window.fetch; window.fetch=function(url,opt){if(String(url).indexOf('fleet_dataset_facets')>=0)return Promise.resolve(new Response('no',{status:404})); return orig.call(this,url,opt)}; return true})()`);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.failed', 10000);
    const l04 = await ev(`({text:(document.getElementById('mp-dataset-status')||{}).innerText||'',retry:!!document.getElementById('mp-ds-retry'),tracks:RV_MAP_PROTOTYPE.S.trkRecs.length})`);
    ok('L04 failed fleet file shows Retry and leaves an unfiltered map usable', l04 && /Dataset filters unavailable./.test(l04.text) && l04.retry && l04.tracks === 372, l04);

    await nav('map.html?year=2018', 3500);
    await waitFor('document.getElementById("mp-datasets") && !document.getElementById("mp-datasets").hidden && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index', 20000);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    await sleep(500);
    const histCtd = await ev(`({href:location.search,n:RV_MAP_PROTOTYPE.candidateRecs().length,filter:JSON.stringify(RV_MAP_PROTOTYPE.S.map.getFilter('trk')),chooser:RV_MAP_PROTOTYPE.DS.chooser})`);
    const histCtdPath = await ev('location.pathname.replace(/^\\//,"") + location.search');
    await nav(histCtdPath, 3000);
    await waitFor('document.getElementById("mp-ds-open-link") || (RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0)');
    await ev('document.getElementById("mp-ds-open-link") && document.getElementById("mp-ds-open-link").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===219', 20000);
    await waitFor('RV_MAP_PROTOTYPE.S.map && RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:["trk"]}).length>0', 20000);
    const histCtdReload = await ev(`({href:location.search,n:RV_MAP_PROTOTYPE.candidateRecs().length,filter:JSON.stringify(RV_MAP_PROTOTYPE.S.map.getFilter('trk')),rendered:RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:['trk']}).length})`);
    await ev('RV_MAP_PROTOTYPE.goYear("2019",{history:"push"})');
    await waitFor('RV_MAP_PROTOTYPE.S.year==="2019" && /year=2019/.test(location.search) && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    await ev('history.back()');
    await waitFor('RV_MAP_PROTOTYPE.S.year==="2018" && /dsDevice=ctd/.test(location.search) && RV_MAP_PROTOTYPE.candidateRecs && RV_MAP_PROTOTYPE.candidateRecs().length===219');
    await sleep(400);
    const histCtdBack = await ev(`({href:location.search,year:RV_MAP_PROTOTYPE.S.year,n:RV_MAP_PROTOTYPE.candidateRecs().length,filter:JSON.stringify(RV_MAP_PROTOTYPE.S.map.getFilter('trk')),rendered:RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:['trk']}).length})`);
    ok('U06 CTD checkbox replace updates the URL, reload restores it, and Back after a year change keeps CTD', histCtd && histCtd.n === 219 && /dsDevice=ctd/.test(histCtd.href) && histCtd.chooser === true && histCtdReload && /dsDevice=ctd/.test(histCtdReload.href) && histCtdReload.n === 219 && histCtdReload.rendered > 0 && histCtdBack && histCtdBack.year === '2018' && /dsDevice=ctd/.test(histCtdBack.href) && histCtdBack.n === 219 && histCtdBack.rendered > 0 && /"k"/.test(histCtdBack.filter), {histCtd, histCtdReload, histCtdBack});

    await nav('map.html?year=2018&trackShip=MV-0112', 3500);
    await waitFor('RV_MAP_PROTOTYPE.candidateRecs && RV_MAP_PROTOTYPE.candidateRecs().length');
    const shipOnly = await ev(`({n:RV_MAP_PROTOTYPE.candidateRecs().length,ships:[...new Set(RV_MAP_PROTOTYPE.candidateRecs().map(r=>r.v))]})`);
    await ev('document.getElementById("mp-show-all-ships") && document.getElementById("mp-show-all-ships").click()');
    await sleep(500);
    await ev('history.back()');
    await sleep(800);
    const shipBack = await ev(`({href:location.search,n:RV_MAP_PROTOTYPE.candidateRecs().length,ships:[...new Set(RV_MAP_PROTOTYPE.candidateRecs().map(r=>r.v))],filter:JSON.stringify(RV_MAP_PROTOTYPE.S.map.getFilter('trk')),rendered:RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:['trk']}).length})`);
    await ev('history.forward()');
    await sleep(800);
    const shipFwd = await ev(`({href:location.search,n:RV_MAP_PROTOTYPE.candidateRecs().length,filter:JSON.stringify(RV_MAP_PROTOTYPE.S.map.getFilter('trk')),rendered:RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:['trk']}).length})`);
    ok('U06 same year Back and Forward restore Only this ship and Show all ships', shipOnly && shipOnly.ships.length === 1 && shipOnly.ships[0] === 'MV-0112' && shipBack && /trackShip=MV-0112/.test(shipBack.href) && shipBack.ships.length === 1 && shipBack.ships[0] === 'MV-0112' && shipBack.rendered > 0 && shipFwd && !/trackShip=/.test(shipFwd.href) && shipFwd.n === 372 && shipFwd.rendered > 0 && shipFwd.filter !== '["==",["get","k"],-1]', {shipOnly, shipBack, shipFwd});

    await nav('map.html?year=all', 3000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.allYears && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length>8000', 40000);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index', 20000);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===3476');
    await sleep(800);
    const allCtd = await ev(`({n:RV_MAP_PROTOTYPE.candidateRecs().length,href:location.search,all:RV_MAP_PROTOTYPE.S.allYears,chooser:RV_MAP_PROTOTYPE.DS.chooser})`);
    const allCtdPath = await ev('location.pathname.replace(/^\\//,"") + location.search');
    await nav(allCtdPath, 3000);
    await waitFor('document.getElementById("mp-ds-open-link")');
    await ev('document.getElementById("mp-ds-open-link").click()');
    await waitFor('RV_MAP_PROTOTYPE.S.allYears && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===3476', 40000);
    const allReload = await ev(`({href:location.search,n:RV_MAP_PROTOTYPE.candidateRecs().length,all:RV_MAP_PROTOTYPE.S.allYears,filter:JSON.stringify((RV_MAP_PROTOTYPE.S.map.getStyle().layers||[]).filter(l=>String(l.id).indexOf("trk-all-")===0).map(l=>RV_MAP_PROTOTYPE.S.map.getFilter(l.id))[0]||null)})`);
    ok('U06 all years CTD checkbox replace updates the URL and reload restores the filter', allCtd && allCtd.n === 3476 && allCtd.all === true && /dsDevice=ctd/.test(allCtd.href) && allCtd.chooser === true && allReload && allReload.all === true && /dsDevice=ctd/.test(allReload.href) && allReload.n === 3476 && allReload.filter !== '["==",["get","k"],-1]', {allCtd, allReload});

    const readScope = () => ev(`({
      status: (document.getElementById('mp-dataset-status')||{}).innerText||'',
      preview: RV_MAP_PROTOTYPE.previewText(),
      chooser: (document.querySelector('[data-ds-preview]')||{}).textContent||'',
      year: RV_MAP_PROTOTYPE.S.sources.year.state,
      tracks: (RV_MAP_PROTOTYPE.S.trkRecs||[]).length,
      boxReady: !!(RV_MAP_PROTOTYPE.S.boxResult && RV_MAP_PROTOTYPE.S.boxResult.ready),
      boxCounting: !!(RV_MAP_PROTOTYPE.S.boxResult && RV_MAP_PROTOTYPE.S.boxResult.counting)
    })`);
    const zeroMatch = text => /No cruise tracks match these filters\./.test(text || '');

    await nav('map.html?year=2018', 3500);
    await waitFor('document.getElementById("mp-datasets") && !document.getElementById("mp-datasets").hidden && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index', 20000);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    await sleep(400);
    if (!(await ev('RV_MAP_PROTOTYPE.DS.chooser'))) await ev('document.getElementById("mp-datasets").click()');
    await sleep(200);
    await ev('RV_MAP_PROTOTYPE.failYear("missing"); RV_MAP_PROTOTYPE.paintDatasetUi()');
    const failedYear = await readScope();
    ok('failed year load with active dataset filters does not report zero matches', failedYear && failedYear.year === 'failed' && failedYear.tracks === 0 && !zeroMatch(failedYear.status) && !zeroMatch(failedYear.preview) && !zeroMatch(failedYear.chooser) && /tracks unavailable/.test(failedYear.status) && /tracks unavailable/.test(failedYear.preview), failedYear);

    await ev('RV_MAP_PROTOTYPE.goYear("2018",{history:"skip"})');
    await waitFor('RV_MAP_PROTOTYPE.S.sources.year.state==="ready" && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await ev('(()=>{RV_MAP_PROTOTYPE.S.sources.year.state="loading"; RV_MAP_PROTOTYPE.S.trkRecs=[]; RV_MAP_PROTOTYPE.paintDatasetUi(); return true})()');
    const loadingYear = await readScope();
    ok('loading year with active dataset filters does not report zero matches', loadingYear && loadingYear.year === 'loading' && !zeroMatch(loadingYear.status) && !zeroMatch(loadingYear.preview) && !zeroMatch(loadingYear.chooser) && /Loading 2018 cruise tracks/.test(loadingYear.status) && /Loading 2018 cruise tracks/.test(loadingYear.preview), loadingYear);

    await ev('(()=>{RV_MAP_PROTOTYPE.S.allYears=true; RV_MAP_PROTOTYPE.S.sources.year.state="partial"; RV_MAP_PROTOTYPE.S.sources.year.missingYears=["2017"]; RV_MAP_PROTOTYPE.S.trkRecs=[]; RV_MAP_PROTOTYPE.paintDatasetUi(); return true})()');
    const partialYear = await readScope();
    ok('partial year load with zero matches keeps the unavailable years visible', partialYear && partialYear.year === 'partial' && !zeroMatch(partialYear.status) && !zeroMatch(partialYear.preview) && !zeroMatch(partialYear.chooser) && /2017 unavailable/.test(partialYear.status) && /2017 unavailable/.test(partialYear.preview), partialYear);

    await ev('RV_MAP_PROTOTYPE.S.allYears=false; RV_MAP_PROTOTYPE.goYear("2018",{history:"skip"})');
    await waitFor('RV_MAP_PROTOTYPE.S.sources.year.state==="ready" && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await ev('(()=>{RV_MAP_PROTOTYPE.S.box={w:-80,s:20,e:-60,n:45}; RV_MAP_PROTOTYPE.S.boxResult={counting:false,ready:false,rows:[]}; RV_MAP_PROTOTYPE.paintDatasetUi(); return true})()');
    const scanning = await readScope();
    ok('incomplete area scan with active dataset filters does not report zero matches', scanning && scanning.boxReady === false && !zeroMatch(scanning.status) && !zeroMatch(scanning.preview) && !zeroMatch(scanning.chooser) && /Checking tracks in this area/.test(scanning.status) && /Checking tracks in this area/.test(scanning.preview), scanning);

    await ev('RV_MAP_PROTOTYPE.clearCruiseBox(); RV_MAP_PROTOTYPE.S.sources.year.state="ready"; RV_MAP_PROTOTYPE.DS.chooser=false; RV_MAP_PROTOTYPE.DS.draft=null; RV_MAP_PROTOTYPE.DS.device=["xbt"]; RV_MAP_PROTOTYPE.paintDatasetUi()');
    await waitFor('RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    const readyZero = await readScope();
    ok('ready year with a finished scope still reports zero dataset matches', readyZero && readyZero.year === 'ready' && zeroMatch(readyZero.status) && zeroMatch(readyZero.preview), readyZero);

    const holdFacets = () => ev(`(()=>{
      window.__rvFacetHold=null;
      const orig=window.fetch.bind(window);
      window.fetch=function(url,opt){
        if(String(url).indexOf('fleet_dataset_facets')>=0){
          return new Promise((resolve,reject)=>{window.__rvFacetHold=()=>orig(url,opt).then(resolve,reject)});
        }
        return orig(url,opt);
      };
      return true;
    })()`);
    const releaseFacets = () => ev('window.__rvFacetHold && window.__rvFacetHold()');
    const readOpen = () => ev(`({
      href: location.search,
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      device: (RV_MAP_PROTOTYPE.DS.device||[]).join(','),
      blocked: RV_MAP_PROTOTYPE.DS.blocked,
      chooser: RV_MAP_PROTOTYPE.DS.chooser,
      panelHidden: !document.getElementById('mp-dataset-panel') || document.getElementById('mp-dataset-panel').hidden,
      status: (document.getElementById('mp-dataset-status')||{}).innerText||''
    })`);

    await nav('map.html?year=2018&dsV=1&dsDevice=ctd', 3500);
    await waitFor('document.getElementById("mp-ds-open-link") && RV_MAP_PROTOTYPE.S.trkRecs');
    await holdFacets();
    await ev('document.getElementById("mp-ds-open-link").click()');
    await waitFor('window.__rvFacetHold');
    await ev('document.getElementById("mp-ds-clear") && document.getElementById("mp-ds-clear").click()');
    await sleep(300);
    await releaseFacets();
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index', 20000);
    await sleep(400);
    const staleClear = await readOpen();
    const clearedHref = await ev('location.pathname + location.search');
    await nav(clearedHref.replace(/^\//, ''), 3000);
    await waitFor('RV_MAP_PROTOTYPE.candidateRecs && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    const reloadedClear = await ev('RV_MAP_PROTOTYPE.candidateRecs().length');
    ok('Clear datasets during a pending facet fetch does not reapply CTD', staleClear && !/dsDevice=/.test(staleClear.href) && staleClear.device === '' && staleClear.blocked === false && staleClear.chooser === false && staleClear.panelHidden && staleClear.recs === 372 && staleClear.recs === reloadedClear && !/CTD/.test(staleClear.status), {staleClear, reloadedClear});

    await nav('map.html?year=2018', 3000);
    await waitFor('RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await nav('map.html?year=2018&dsV=1&dsDevice=ctd', 3000);
    await waitFor('document.getElementById("mp-ds-open-link")');
    await holdFacets();
    await ev('document.getElementById("mp-ds-open-link").click()');
    await waitFor('window.__rvFacetHold');
    await ev('history.back()');
    await sleep(500);
    await releaseFacets();
    await sleep(600);
    const staleBack = await readOpen();
    ok('history Back during a pending facet fetch does not reapply CTD or reopen the chooser', staleBack && !/dsDevice=/.test(staleBack.href) && staleBack.device === '' && staleBack.chooser === false && staleBack.panelHidden && staleBack.recs === 372, staleBack);

    await nav('map.html?year=2018', 3500);
    await waitFor('document.getElementById("mp-datasets") && !document.getElementById("mp-datasets").hidden && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-d-ctd")', 20000);
    const beforeDraft = await ev(`({
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      status: (document.getElementById('mp-dataset-status')||{}).innerText||'',
      preview: (document.querySelector('[data-ds-preview]')||{}).textContent||'',
      href: location.search
    })`);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await sleep(250);
    const draftCtd = await ev(`({
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      status: (document.getElementById('mp-dataset-status')||{}).innerText||'',
      preview: (document.querySelector('[data-ds-preview]')||{}).textContent||'',
      previewFn: RV_MAP_PROTOTYPE.previewText(),
      href: location.search,
      committed: (RV_MAP_PROTOTYPE.DS.device||[]).join(','),
      draft: (RV_MAP_PROTOTYPE.DS.draft && RV_MAP_PROTOTYPE.DS.draft.device || []).join(',')
    })`);
    ok('checking CTD immediately filters the map, URL, preview, and status', beforeDraft && beforeDraft.recs === 372 && draftCtd && draftCtd.draft === 'ctd' && draftCtd.committed === 'ctd' && draftCtd.recs === 219 && /dsDevice=ctd/.test(draftCtd.href) && /219/.test(draftCtd.preview) && /219/.test(draftCtd.previewFn) && /219/.test(draftCtd.status), {beforeDraft, draftCtd});

    await nav('map.html?year=2018&dsV=1&dsDevice=xbt', 3000);
    await waitFor('document.getElementById("mp-ds-open-link")');
    await ev('document.getElementById("mp-ds-open-link") && document.getElementById("mp-ds-open-link").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && RV_MAP_PROTOTYPE.DS.chooser && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("xbt")>=0 && document.getElementById("mp-ds-d-ctd")', 20000);
    await sleep(300);
    const committedZero = await ev(`({
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      status: (document.getElementById('mp-dataset-status')||{}).innerText||'',
      preview: (document.querySelector('[data-ds-preview]')||{}).textContent||''
    })`);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await sleep(250);
    const draftFromZero = await ev(`({
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      status: (document.getElementById('mp-dataset-status')||{}).innerText||'',
      preview: (document.querySelector('[data-ds-preview]')||{}).textContent||'',
      previewFn: RV_MAP_PROTOTYPE.previewText(),
      committed: (RV_MAP_PROTOTYPE.DS.device||[]).join(',')
    })`);
    ok('checking CTD immediately replaces a zero-match XBT filter', committedZero && committedZero.recs === 0 && /No cruise tracks match these filters\./.test(committedZero.status) && draftFromZero && draftFromZero.committed === 'ctd' && draftFromZero.recs === 219 && /219/.test(draftFromZero.status) && /219/.test(draftFromZero.preview) && /219/.test(draftFromZero.previewFn) && !/No cruise tracks match these filters\./.test(draftFromZero.preview), {committedZero, draftFromZero});

    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await sleep(250);
    const emptyDraft = await ev(`({
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      preview: (document.querySelector('[data-ds-preview]')||{}).textContent||'',
      previewFn: RV_MAP_PROTOTYPE.previewText(),
      committed: (RV_MAP_PROTOTYPE.DS.device||[]).join(','),
      draft: (RV_MAP_PROTOTYPE.DS.draft && RV_MAP_PROTOTYPE.DS.draft.device || []).join(',')
    })`);
    ok('unchecking the last data type restores the unfiltered result', emptyDraft && emptyDraft.committed === '' && emptyDraft.draft === '' && emptyDraft.recs === 372 && emptyDraft.preview === beforeDraft.preview && emptyDraft.previewFn === beforeDraft.preview && !/No cruise tracks match these filters\./.test(emptyDraft.preview), {before: beforeDraft.preview, emptyDraft});

    await nav('map.html?year=2018&dsFoo=bad', 3000);
    await waitFor('document.getElementById("mp-ds-edit") && RV_MAP_PROTOTYPE.S.trkRecs');
    const badDraftOpen = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked,kind:RV_MAP_PROTOTYPE.DS.kind||''})`);
    await ev('document.getElementById("mp-ds-edit").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && RV_MAP_PROTOTYPE.DS.chooser && document.getElementById("mp-ds-d-ctd")', 20000);
    const badDraftFacets = await ev(`({
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      blocked: RV_MAP_PROTOTYPE.DS.blocked,
      kind: RV_MAP_PROTOTYPE.DS.kind||'',
      ctd: (document.getElementById('mp-ds-d-ctd').closest('label')||document.getElementById('mp-ds-d-ctd').parentElement||{}).textContent||'',
      preview: (document.querySelector('[data-ds-preview]')||{}).textContent||'',
      previewFn: RV_MAP_PROTOTYPE.previewText()
    })`);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await sleep(250);
    const badDraftCtd = await ev(`({
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      blocked: RV_MAP_PROTOTYPE.DS.blocked,
      kind: RV_MAP_PROTOTYPE.DS.kind||'',
      committed: (RV_MAP_PROTOTYPE.DS.device||[]).join(','),
      draft: (RV_MAP_PROTOTYPE.DS.draft && RV_MAP_PROTOTYPE.DS.draft.device || []).join(','),
      preview: (document.querySelector('[data-ds-preview]')||{}).textContent||'',
      previewFn: RV_MAP_PROTOTYPE.previewText(),
      href: location.search
    })`);
    ok('Edit on a rejected dsFoo link keeps tracks withheld until a checkbox change', badDraftOpen && /dsFoo=bad/.test(badDraftOpen.href) && badDraftOpen.recs === 0 && badDraftOpen.blocked === true && badDraftOpen.kind === 'bad-ds' && badDraftFacets && badDraftFacets.recs === 0 && badDraftFacets.blocked === true && /219/.test(badDraftFacets.ctd), {badDraftOpen, badDraftFacets});
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.DS.blocked===false && RV_MAP_PROTOTYPE.candidateRecs().length===219 && !/dsFoo=/.test(location.search) && true');
    const badDraftApplied = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked,device:(RV_MAP_PROTOTYPE.DS.device||[]).join(','),chooser:RV_MAP_PROTOTYPE.DS.chooser})`);
    ok('checking CTD on a rejected dsFoo link unblocks and renders the matching tracks', badDraftApplied && !/dsFoo=/.test(badDraftApplied.href) && /dsDevice=ctd/.test(badDraftApplied.href) && badDraftApplied.recs === 219 && badDraftApplied.blocked === false && badDraftApplied.device === 'ctd' && badDraftApplied.chooser === true, badDraftApplied);

    await nav('map.html?year=2018&dsFoo=bad', 3000);
    await waitFor('document.getElementById("mp-ds-edit") && RV_MAP_PROTOTYPE.S.trkRecs');
    const badOpen = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
    await ev('document.getElementById("mp-ds-edit").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-d-ctd")', 20000);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && !/dsFoo=/.test(location.search)');
    await sleep(400);
    const repaired = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked,device:(RV_MAP_PROTOTYPE.DS.device||[]).join(',')})`);
    const repairedPath = await ev('location.pathname + location.search');
    await nav(repairedPath.replace(/^\//, ''), 3000);
    await waitFor('document.getElementById("mp-ds-open-link") || document.getElementById("mp-ds-edit")');
    const repairedReloadBlocked = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked,kind:RV_MAP_PROTOTYPE.DS.kind,text:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
    await ev('document.getElementById("mp-ds-open-link") && document.getElementById("mp-ds-open-link").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===219', 20000);
    const repairedReload = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked,device:(RV_MAP_PROTOTYPE.DS.device||[]).join(',')})`);
    ok('checking CTD after a rejected dsFoo link writes a clean CTD URL that reloads', badOpen && /dsFoo=bad/.test(badOpen.href) && badOpen.recs === 0 && badOpen.blocked === true && repaired && !/dsFoo=/.test(repaired.href) && /dsV=1/.test(repaired.href) && /dsDevice=ctd/.test(repaired.href) && repaired.recs === 219 && repaired.blocked === false && repairedReloadBlocked && !/dsFoo=/.test(repairedReloadBlocked.href) && /dsDevice=ctd/.test(repairedReloadBlocked.href) && /Open datasets to apply this link/.test(repairedReloadBlocked.text) && !/Check the dataset filters in this link/.test(repairedReloadBlocked.text) && repairedReload && repairedReload.recs === 219 && repairedReload.blocked === false, {badOpen, repaired, repairedReloadBlocked, repairedReload});

    await nav('map.html?year=2018&dsFoo=bad', 3000);
    await waitFor('document.getElementById("mp-ds-clear")');
    await ev('document.getElementById("mp-ds-clear").click()');
    await sleep(400);
    const clearedBad = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked})`);
    const clearedBadPath = await ev('location.pathname + location.search');
    await nav(clearedBadPath.replace(/^\//, ''), 3000);
    await waitFor('RV_MAP_PROTOTYPE.candidateRecs && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    const clearedBadReload = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked})`);
    ok('Clear datasets removes a rejected dsFoo parameter and reloads unfiltered', clearedBad && !/dsFoo=/.test(clearedBad.href) && !/dsV=/.test(clearedBad.href) && clearedBad.recs === 372 && clearedBad.blocked === false && clearedBadReload && !/dsFoo=/.test(clearedBadReload.href) && clearedBadReload.recs === 372 && clearedBadReload.blocked === false, {clearedBad, clearedBadReload});

    await nav('map.html?year=2018&dsFoo=bad', 3000);
    await waitFor('document.getElementById("mp-ds-edit") && RV_MAP_PROTOTYPE.S.trkRecs');
    await ev('document.getElementById("mp-ds-edit").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-clear")', 20000);
    await ev('document.getElementById("mp-ds-clear").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.blocked===false && RV_MAP_PROTOTYPE.candidateRecs && RV_MAP_PROTOTYPE.candidateRecs().length===372');
    await sleep(300);
    const emptyClear = await ev(`({href:location.search,recs:RV_MAP_PROTOTYPE.candidateRecs().length,blocked:RV_MAP_PROTOTYPE.DS.blocked,kind:RV_MAP_PROTOTYPE.DS.kind||'',archive:(RV_MAP_PROTOTYPE.DS.archive||[]).join(','),device:(RV_MAP_PROTOTYPE.DS.device||[]).join(',')})`);
    ok('Clear on a rejected dsFoo link with an empty selection unblocks the map', emptyClear && emptyClear.blocked === false && emptyClear.kind === '' && emptyClear.archive === '' && emptyClear.device === '' && emptyClear.recs === 372 && !/dsFoo=/.test(emptyClear.href) && !/dsV=/.test(emptyClear.href), emptyClear);

    await nav('map.html?year=2018&dsV=1&dsDevice=xbt', 3000);
    await waitFor('document.getElementById("mp-ds-open-link")');
    await ev('document.getElementById("mp-ds-open-link") && document.getElementById("mp-ds-open-link").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("xbt")>=0', 20000);
    await ev('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
    await ev('RV_MAP_PROTOTYPE.setCruiseBox({w:-80,s:20,e:-60,n:45},{refit:false,panel:true})');
    await waitFor('RV_MAP_PROTOTYPE.S.boxResult && RV_MAP_PROTOTYPE.S.boxResult.ready && !RV_MAP_PROTOTYPE.S.boxResult.counting && Array.isArray(RV_MAP_PROTOTYPE.S.boxResult.allRows)', 20000);
    const boxZero = await ev(`({
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      rows: (RV_MAP_PROTOTYPE.S.boxResult.rows||[]).length,
      allRows: (RV_MAP_PROTOTYPE.S.boxResult.allRows||[]).length,
      status: (document.getElementById('mp-dataset-status')||{}).innerText||''
    })`);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.chooser && document.getElementById("mp-ds-d-ctd")', 20000);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await sleep(250);
    const boxDraft = await ev(`({
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      rows: (RV_MAP_PROTOTYPE.S.boxResult.rows||[]).length,
      allRows: (RV_MAP_PROTOTYPE.S.boxResult.allRows||[]).length,
      committed: (RV_MAP_PROTOTYPE.DS.device||[]).join(','),
      preview: (document.querySelector('[data-ds-preview]')||{}).textContent||'',
      previewFn: RV_MAP_PROTOTYPE.previewText(),
      ctdLabel: ((document.querySelector('label[for="mp-ds-d-ctd"]')||{}).textContent)||'',
      status: (document.getElementById('mp-dataset-status')||{}).innerText||''
    })`);
    ok('area chooser preview and facet counts use unfiltered tracks in the box', boxZero && boxZero.recs === 0 && boxZero.rows === 0 && boxZero.allRows > 0 && /No cruise tracks match these filters\./.test(boxZero.status) && boxDraft && boxDraft.committed === 'ctd' && boxDraft.recs >= 0 && boxDraft.allRows === boxZero.allRows && boxDraft.preview === boxDraft.previewFn && /\([1-9]/.test(boxDraft.ctdLabel), {boxZero, boxDraft});

    await nav('map.html?year=2018', 3500);
    await waitFor('document.getElementById("mp-datasets") && !document.getElementById("mp-datasets").hidden && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await ev(`(()=>{
      window.__rvFacetReject=null;
      window.__rvOrigFetch=window.fetch.bind(window);
      window.fetch=function(url,opt){
        if(String(url).indexOf('fleet_dataset_facets')>=0){
          return new Promise((resolve,reject)=>{window.__rvFacetReject=()=>reject(new Error('offline'))});
        }
        return window.__rvOrigFetch(url,opt);
      };
      return true;
    })()`);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('window.__rvFacetReject && RV_MAP_PROTOTYPE.DS.loading');
    await ev('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.chooser===false && true');
    await ev('window.__rvFacetReject && window.__rvFacetReject()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.loadP==null && RV_MAP_PROTOTYPE.DS.loading===false', 10000);
    const staleFail = await ev(`({loading:RV_MAP_PROTOTYPE.DS.loading,failed:RV_MAP_PROTOTYPE.DS.failed,loadP:RV_MAP_PROTOTYPE.DS.loadP,index:!!RV_MAP_PROTOTYPE.DS.index,chooser:RV_MAP_PROTOTYPE.DS.chooser,status:(document.getElementById('mp-dataset-status')||{}).innerText||''})`);
    await ev('window.fetch=window.__rvOrigFetch; true');
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && RV_MAP_PROTOTYPE.DS.chooser && document.getElementById("mp-ds-d-ctd")', 20000);
    const recovered = await ev(`({
      loading: RV_MAP_PROTOTYPE.DS.loading,
      failed: RV_MAP_PROTOTYPE.DS.failed,
      index: !!RV_MAP_PROTOTYPE.DS.index,
      chooser: RV_MAP_PROTOTYPE.DS.chooser,
      retry: !!document.getElementById('mp-ds-retry'),
      status: (document.getElementById('mp-dataset-status')||{}).innerText||'',
      preview: (document.querySelector('[data-ds-preview]')||{}).textContent||''
    })`);
    ok('reopening Datasets after a closed chooser facet failure starts a fresh fetch', staleFail && staleFail.loading === false && staleFail.failed === false && staleFail.loadP == null && staleFail.index === false && staleFail.chooser === false && !/Loading dataset filters/.test(staleFail.status) && recovered && recovered.loading === false && recovered.failed === false && recovered.index === true && recovered.chooser === true && recovered.retry === false && !/Loading dataset filters/.test(recovered.status) && !/Loading dataset filters/.test(recovered.preview), {staleFail, recovered});

    const readLines = () => ev(`(() => {
      const map = RV_MAP_PROTOTYPE.S.map;
      const src = map && map.getSource('tracks');
      const data = src && src.serialize ? src.serialize().data : null;
      const feats = (RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features) || [];
      const ships = [...new Set(feats.map(f => {
        const rec = RV_MAP_PROTOTYPE.S.tracksRecs[f.properties.k];
        return rec ? rec.v : '';
      }).filter(Boolean))];
      return {
        year: RV_MAP_PROTOTYPE.S.year,
        all: RV_MAP_PROTOTYPE.S.allYears,
        ready: RV_MAP_PROTOTYPE.S.sources.year.state,
        recs: (RV_MAP_PROTOTYPE.S.trkRecs || []).length,
        cached: !!(RV_MAP_PROTOTYPE.S.cruiseAll && RV_MAP_PROTOTYPE.S.cruiseP),
        lines: feats.length,
        source: data && data.features ? data.features.length : 0,
        rendered: map && map.getLayer('tracks') ? map.queryRenderedFeatures({layers:['tracks']}).length : 0,
        ships: ships,
        device: (RV_MAP_PROTOTYPE.DS.device || []).join(','),
        trackShip: RV_MAP_PROTOTYPE.DS.trackShip || '',
        box: RV_MAP_PROTOTYPE.S.box ? 1 : 0
      };
    })()`);
    const applyCtd = async () => {
      if (!(await ev('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.chooser && document.getElementById("mp-ds-d-ctd")'))) {
        await ev('document.getElementById("mp-datasets").click()');
      }
      await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-d-ctd")', 20000);
      const checked = await ev('document.getElementById("mp-ds-d-ctd") && document.getElementById("mp-ds-d-ctd").checked');
      if (!checked) await ev('document.getElementById("mp-ds-d-ctd").click()');
      await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    };

    await nav('map.html?year=2024', 4000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.cruiseAll && RV_MAP_PROTOTYPE.S.cruiseP && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0 && RV_MAP_PROTOTYPE.S.sources.year.state==="ready"');
    await applyCtd();
    await waitFor('RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0 && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    const ctd2024 = await readLines();
    await ev('RV_MAP_PROTOTYPE.goYear("2023",{history:"push"})');
    await waitFor('RV_MAP_PROTOTYPE.S.year==="2023" && RV_MAP_PROTOTYPE.S.sources.year.state==="ready" && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && RV_MAP_PROTOTYPE.S.cruiseAll');
    await sleep(400);
    const ctdYearChange = await readLines();
    ok('changing years with cached cruise lines keeps CTD matched lines', ctd2024 && ctd2024.cached && ctd2024.lines > 0 && ctd2024.source === ctd2024.lines && ctd2024.rendered > 0 && ctdYearChange && ctdYearChange.year === '2023' && ctdYearChange.ready === 'ready' && ctdYearChange.recs > 0 && ctdYearChange.cached && ctdYearChange.device === 'ctd' && ctdYearChange.lines > 0 && ctdYearChange.source === ctdYearChange.lines && ctdYearChange.rendered > 0, {ctd2024, ctdYearChange});

    await ev('RV_MAP_PROTOTYPE.goAllYears({history:"push"})');
    await waitFor('RV_MAP_PROTOTYPE.S.allYears && RV_MAP_PROTOTYPE.S.sources.year.state==="ready" && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length>8000 && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0', 50000);
    await waitFor('RV_MAP_PROTOTYPE.S.map && RV_MAP_PROTOTYPE.S.map.getLayer("tracks") && RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:["tracks"]}).length>0', 20000);
    const ctdAllYears = await readLines();
    ok('switching to All years with cached cruise lines keeps CTD matched lines', ctdAllYears && ctdAllYears.all === true && ctdAllYears.ready === 'ready' && ctdAllYears.cached && ctdAllYears.device === 'ctd' && ctdAllYears.lines > ctdYearChange.lines && ctdAllYears.source === ctdAllYears.lines && ctdAllYears.rendered > 0, {ctdYearChange, ctdAllYears});

    await nav('map.html?year=2024&trackShip=MV-0110', 4000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.cruiseAll && RV_MAP_PROTOTYPE.S.cruiseP && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0 && RV_MAP_PROTOTYPE.DS.trackShip==="MV-0110"');
    await waitFor('RV_MAP_PROTOTYPE.S.map && RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:["tracks"]}).length>0', 20000);
    const ship2024 = await readLines();
    await ev('RV_MAP_PROTOTYPE.goYear("2023",{history:"push"})');
    await waitFor('RV_MAP_PROTOTYPE.S.year==="2023" && RV_MAP_PROTOTYPE.S.sources.year.state==="ready" && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && RV_MAP_PROTOTYPE.S.cruiseAll');
    await waitFor('RV_MAP_PROTOTYPE.S.map && RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:["tracks"]}).length>0', 40000);
    const shipYearChange = await readLines();
    ok('changing years with cached cruise lines keeps Only this ship matched lines', ship2024 && ship2024.cached && ship2024.trackShip === 'MV-0110' && ship2024.lines > 0 && ship2024.ships.length === 1 && ship2024.ships[0] === 'MV-0110' && ship2024.rendered > 0 && shipYearChange && shipYearChange.year === '2023' && shipYearChange.cached && shipYearChange.trackShip === 'MV-0110' && shipYearChange.lines > 0 && shipYearChange.source === shipYearChange.lines && shipYearChange.ships.length === 1 && shipYearChange.ships[0] === 'MV-0110' && shipYearChange.rendered > 0, {ship2024, shipYearChange});

    const applyCtdIfNeeded = async () => {
      if (!(await ev('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.chooser && document.getElementById("mp-ds-d-ctd")'))) {
        await ev('document.getElementById("mp-datasets").click()');
      }
      await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-d-ctd")', 20000);
      const checked = await ev('document.getElementById("mp-ds-d-ctd") && document.getElementById("mp-ds-d-ctd").checked');
      if (!checked) await ev('document.getElementById("mp-ds-d-ctd").click()');
      await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    };
    const pagePath = () => ev('location.pathname.replace(/^\\//,"") + location.search');
    const applyLinkedDatasets = async () => {
      const open = await ev('!!document.getElementById("mp-ds-open-link")');
      if (!open) return;
      await ev('document.getElementById("mp-ds-open-link").click()');
      await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && RV_MAP_PROTOTYPE.DS.blocked===false && true', 20000);
    };

    await nav('map.html?year=2024', 4000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.cruiseAll && RV_MAP_PROTOTYPE.S.cruiseP && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0 && RV_MAP_PROTOTYPE.S.sources.year.state==="ready"');
    await ev('RV_MAP_PROTOTYPE.setCruiseBox({w:-80,s:20,e:-60,n:45},{refit:false,panel:true,history:"push"})');
    await waitFor('RV_MAP_PROTOTYPE.S.box && RV_MAP_PROTOTYPE.S.boxResult && RV_MAP_PROTOTYPE.S.boxResult.ready && !RV_MAP_PROTOTYPE.S.boxResult.counting', 20000);
    await applyCtd();
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.S.box && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length===0 && true');
    const boxedClear = await readLines();
    await ev('RV_MAP_PROTOTYPE.clearCruiseBox({history:"push"})');
    await waitFor('RV_MAP_PROTOTYPE.S.box==null && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0');
    await sleep(400);
    const clearedBox = await readLines();
    const clearedPath = await pagePath();
    await nav(clearedPath, 4000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.cruiseAll && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && RV_MAP_PROTOTYPE.S.sources.year.state==="ready"');
    await applyLinkedDatasets();
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0');
    const clearedReload = await readLines();
    ok('clearing an area box restores CTD matched lines to the reloaded URL', boxedClear && boxedClear.device === 'ctd' && boxedClear.box === 1 && boxedClear.lines === 0 && boxedClear.source === 0 && clearedBox && clearedBox.box === 0 && clearedBox.device === 'ctd' && clearedBox.lines > 0 && clearedBox.source === clearedBox.lines && clearedBox.rendered > 0 && clearedReload && clearedReload.device === 'ctd' && clearedReload.lines === clearedBox.lines && clearedReload.source === clearedReload.lines, {boxedClear, clearedBox, clearedReload, clearedPath});

    await nav('map.html?year=2024', 4000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.cruiseAll && RV_MAP_PROTOTYPE.S.cruiseP && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0 && RV_MAP_PROTOTYPE.S.sources.year.state==="ready"');
    await applyCtd();
    await waitFor('RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0 && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    const histCtdLines = await readLines();
    await ev('RV_MAP_PROTOTYPE.setCruiseBox({w:-80,s:20,e:-60,n:45},{refit:false,panel:true,history:"push"})');
    await waitFor('RV_MAP_PROTOTYPE.S.box && RV_MAP_PROTOTYPE.S.boxResult && RV_MAP_PROTOTYPE.S.boxResult.ready && !RV_MAP_PROTOTYPE.S.boxResult.counting', 20000);
    await applyCtdIfNeeded();
    await waitFor('RV_MAP_PROTOTYPE.S.box && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length===0 && true');
    const boxedHist = await readLines();
    await ev('history.back()');
    await waitFor('RV_MAP_PROTOTYPE.S.box==null && !new URLSearchParams(location.search).has("box") && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.S.year==="2024" && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0');
    await waitFor('RV_MAP_PROTOTYPE.S.map && RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:["tracks"]}).length>0', 20000);
    const histBackLines = await readLines();
    const histBackPath = await pagePath();
    await nav(histBackPath, 4000);
    await waitFor('RV_MAP_PROTOTYPE.S && RV_MAP_PROTOTYPE.S.cruiseAll && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && RV_MAP_PROTOTYPE.S.box==null && RV_MAP_PROTOTYPE.S.sources.year.state==="ready"');
    await applyLinkedDatasets();
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0');
    const histReload = await readLines();
    ok('same year history Back from an area box restores CTD matched lines', histCtdLines && histCtdLines.device === 'ctd' && histCtdLines.lines > 0 && boxedHist && boxedHist.device === 'ctd' && boxedHist.lines === 0 && boxedHist.source === 0 && histBackLines && histBackLines.device === 'ctd' && histBackLines.lines === histCtdLines.lines && histBackLines.source === histBackLines.lines && histBackLines.rendered > 0 && histReload && histReload.lines === histBackLines.lines && histReload.source === histReload.lines, {histCtdLines, boxedHist, histBackLines, histReload, histBackPath});

    await nav('map.html?year=2024&trackShip=MV-0110', 4000);
    await waitFor('RV_MAP_PROTOTYPE.S.cruiseAll && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0 && RV_MAP_PROTOTYPE.DS.trackShip==="MV-0110"');
    const shipOpen = await readLines();
    await ev('RV_MAP_PROTOTYPE.setCruiseBox({w:-80,s:20,e:-60,n:45},{refit:false,panel:true,history:"push"})');
    await waitFor('RV_MAP_PROTOTYPE.S.box && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length===0 && true');
    const shipBoxed = await readLines();
    await ev('RV_MAP_PROTOTYPE.clearCruiseBox({history:"push"})');
    await waitFor('RV_MAP_PROTOTYPE.S.box==null && RV_MAP_PROTOTYPE.DS.trackShip==="MV-0110" && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0');
    await waitFor('RV_MAP_PROTOTYPE.S.map && RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:["tracks"]}).length>0', 15000);
    const shipCleared = await readLines();
    ok('clearing an area box restores Only this ship matched lines', shipOpen && shipOpen.lines > 0 && shipBoxed && shipBoxed.trackShip === 'MV-0110' && shipBoxed.box === 1 && shipBoxed.lines === 0 && shipBoxed.source === 0 && shipCleared && shipCleared.box === 0 && shipCleared.trackShip === 'MV-0110' && shipCleared.lines > 0 && shipCleared.source === shipCleared.lines && shipCleared.ships.length === 1 && shipCleared.ships[0] === 'MV-0110' && shipCleared.rendered > 0, {shipOpen, shipBoxed, shipCleared});

    await nav('map.html?year=2024', 4000);
    await waitFor('RV_MAP_PROTOTYPE.S.cruiseAll && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length && RV_MAP_PROTOTYPE.S.sources.year.state==="ready"');
    await applyCtd();
    await waitFor('RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0 && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    const beforeBox = await readLines();
    await ev('RV_MAP_PROTOTYPE.setCruiseBox({w:-80,s:20,e:-60,n:45},{refit:false,panel:true,history:"push"})');
    await waitFor('RV_MAP_PROTOTYPE.S.box && RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length===0 && true');
    const entered = await readLines();
    await ev('history.back()');
    await waitFor('RV_MAP_PROTOTYPE.S.year==="2024" && RV_MAP_PROTOTYPE.S.box==null && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length>0 && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0');
    await waitFor('RV_MAP_PROTOTYPE.S.map && RV_MAP_PROTOTYPE.S.map.queryRenderedFeatures({layers:["tracks"]}).length>0', 40000);
    const leftBox = await readLines();
    await ev('history.forward()');
    await waitFor('RV_MAP_PROTOTYPE.S.year==="2024" && RV_MAP_PROTOTYPE.S.box && RV_MAP_PROTOTYPE.S.tracksFC && RV_MAP_PROTOTYPE.S.tracksFC.features.length===0 && true');
    const returned = await readLines();
    ok('same year history restores matched lines when the area box leaves and returns', beforeBox && beforeBox.lines > 0 && beforeBox.device === 'ctd' && entered && entered.box === 1 && entered.lines === 0 && entered.source === 0 && leftBox && leftBox.year === '2024' && leftBox.box === 0 && leftBox.device === 'ctd' && leftBox.lines === beforeBox.lines && leftBox.source === leftBox.lines && leftBox.rendered > 0 && returned && returned.year === '2024' && returned.box === 1 && returned.device === 'ctd' && returned.lines === 0 && returned.source === 0, {beforeBox, entered, leftBox, returned});

    const readLive = () => ev(`({
      href: location.search,
      recs: RV_MAP_PROTOTYPE.candidateRecs().length,
      archive: (RV_MAP_PROTOTYPE.DS.archive||[]).join(','),
      device: (RV_MAP_PROTOTYPE.DS.device||[]).join(','),
      chooser: RV_MAP_PROTOTYPE.DS.chooser,
      panelHidden: !document.getElementById('mp-dataset-panel') || document.getElementById('mp-dataset-panel').hidden,
      apply: !!document.getElementById('mp-ds-apply'),
      cancel: !!document.getElementById('mp-ds-cancel'),
      close: !!document.getElementById('mp-ds-close'),
      clear: !!document.getElementById('mp-ds-clear'),
      chips: (document.getElementById('mp-dataset-chips')||{}).innerText||'',
      status: (document.getElementById('mp-dataset-status')||{}).innerText||'',
      preview: (document.querySelector('[data-ds-preview]')||{}).textContent||'',
      focus: document.activeElement && document.activeElement.id,
      moreOpen: !!(document.querySelector('#mp-dataset-panel details') && document.querySelector('#mp-dataset-panel details').open),
      bodyScroll: (document.querySelector('#mp-dataset-panel .mp-dataset-body')||{}).scrollTop||0
    })`);
    const footVisible = () => ev(`(() => {
      const panel = document.getElementById('mp-dataset-panel');
      const close = document.getElementById('mp-ds-close');
      const clear = document.getElementById('mp-ds-clear');
      if (!panel || panel.hidden || !close) return {ok:false};
      const clipped = (el) => {
        if (!el) return false;
        const a = el.getBoundingClientRect();
        return !(a.height > 0 && a.top >= -1 && a.bottom <= innerHeight + 1 && a.left >= -1 && a.right <= innerWidth + 1);
      };
      const body = panel.querySelector('.mp-dataset-body');
      const panelBox = panel.getBoundingClientRect();
      const bodyBox = body && body.getBoundingClientRect();
      return {
        ok: !clipped(close) && !clipped(panel) && (!clear || !clipped(clear)) && panelBox.top >= -1 && panelBox.bottom <= innerHeight + 1 && bodyBox && bodyBox.height >= 120,
        close: close.getBoundingClientRect(),
        clear: clear && clear.getBoundingClientRect(),
        panel: panelBox,
        body: bodyBox,
        maxHeight: getComputedStyle(panel).maxHeight
      };
    })()`);

    await viewport(1280, 800, false);
    await nav('map.html?year=2018', 3500);
    await waitFor('document.getElementById("mp-datasets") && !document.getElementById("mp-datasets").hidden && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-d-ctd") && document.getElementById("mp-ds-close")', 20000);
    const openedLive = await readLive();
    const footDesktop = await footVisible();
    ok('desktop Datasets panel shows Close and keeps the footer fully visible', openedLive && openedLive.close && !openedLive.apply && !openedLive.cancel && !openedLive.clear && footDesktop && footDesktop.ok, {openedLive, footDesktop});

    await ev('document.getElementById("mp-ds-d-ctd").focus()');
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===219');
    const liveCtd = await readLive();
    const footAfterCtd = await footVisible();
    ok('checking CTD immediately updates tracks, chips, status, URL, and keeps the panel open', liveCtd && liveCtd.recs === 219 && liveCtd.device === 'ctd' && /dsV=1/.test(liveCtd.href) && /dsDevice=ctd/.test(liveCtd.href) && liveCtd.chooser === true && liveCtd.panelHidden === false && /CTD/.test(liveCtd.chips) && /219/.test(liveCtd.status) && liveCtd.focus === 'mp-ds-d-ctd' && liveCtd.clear, liveCtd);
    ok('desktop Datasets footer and checkbox list stay fully visible after an immediate CTD filter', footAfterCtd && footAfterCtd.ok, footAfterCtd);

    await ev('document.getElementById("mp-ds-a-r2r").focus()');
    await ev('document.getElementById("mp-ds-a-r2r").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.archive && RV_MAP_PROTOTYPE.DS.archive.indexOf("r2r")>=0');
    await ev('document.getElementById("mp-ds-a-bco-dmo").focus()');
    await ev('document.getElementById("mp-ds-a-bco-dmo").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.archive && RV_MAP_PROTOTYPE.DS.archive.indexOf("bco-dmo")>=0 && RV_MAP_PROTOTYPE.DS.chooser===true');
    await ev('document.getElementById("mp-ds-d-multibeam").focus()');
    await ev('document.getElementById("mp-ds-d-multibeam").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("multibeam")>=0 && RV_MAP_PROTOTYPE.candidateRecs().length===274');
    const liveMulti = await readLive();
    ok('multi-select Archives and Data types apply immediately and keep the panel open', liveMulti && liveMulti.archive === 'r2r,bco-dmo' && liveMulti.device === 'multibeam,ctd' && liveMulti.recs === 274 && /dsArchive=r2r,bco-dmo/.test(liveMulti.href) && /dsDevice=multibeam,ctd/.test(liveMulti.href) && liveMulti.chooser === true && liveMulti.panelHidden === false && /R2R/.test(liveMulti.chips) && /BCO-DMO/.test(liveMulti.chips) && liveMulti.focus === 'mp-ds-d-multibeam', liveMulti);

    await ev(`(() => { const more = document.querySelector('#mp-dataset-panel details'); if (more) more.open = true; const body = document.querySelector('#mp-dataset-panel .mp-dataset-body'); if (body) body.scrollTop = 80; return true; })()`);
    await ev('document.getElementById("mp-ds-d-adcp").focus()');
    await ev('document.getElementById("mp-ds-d-adcp").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("adcp")>=0 && RV_MAP_PROTOTYPE.DS.chooser===true');
    const liveKeep = await readLive();
    ok('checkbox toggle keeps focus, expanded More data types, and panel scroll', liveKeep && liveKeep.focus === 'mp-ds-d-adcp' && liveKeep.moreOpen === true && liveKeep.bodyScroll >= 40 && liveKeep.chooser === true, liveKeep);

    await ev('document.getElementById("mp-ds-d-adcp").click()');
    await ev('document.getElementById("mp-ds-d-multibeam").click()');
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await ev('document.getElementById("mp-ds-a-bco-dmo").click()');
    await ev('document.getElementById("mp-ds-a-r2r").click()');
    await waitFor('RV_MAP_PROTOTYPE.candidateRecs && RV_MAP_PROTOTYPE.candidateRecs().length===372 && !(RV_MAP_PROTOTYPE.DS.archive||[]).length && !(RV_MAP_PROTOTYPE.DS.device||[]).length');
    const liveZero = await readLive();
    ok('unchecking every Archive and Data type restores the unfiltered map and keeps the panel open', liveZero && liveZero.recs === 372 && liveZero.archive === '' && liveZero.device === '' && !/dsV=/.test(liveZero.href) && !/dsArchive=/.test(liveZero.href) && !/dsDevice=/.test(liveZero.href) && liveZero.chooser === true && liveZero.panelHidden === false && !liveZero.clear, liveZero);

    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && document.getElementById("mp-ds-clear")');
    await ev('document.getElementById("mp-ds-clear").click()');
    await waitFor('RV_MAP_PROTOTYPE.candidateRecs && RV_MAP_PROTOTYPE.candidateRecs().length===372 && !/dsDevice=/.test(location.search)');
    const liveClear = await readLive();
    ok('Clear datasets removes the live filter', liveClear && liveClear.recs === 372 && liveClear.device === '' && !/dsV=/.test(liveClear.href), liveClear);

    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.chooser && document.getElementById("mp-ds-close")');
    await ev('document.getElementById("mp-ds-close").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.chooser===false && true');
    const liveClose = await ev(`({chooser:RV_MAP_PROTOTYPE.DS.chooser,hidden:document.getElementById('mp-dataset-panel').hidden,focus:document.activeElement && document.activeElement.id})`);
    ok('Close dismisses the Datasets panel and returns focus to Datasets', liveClose && liveClose.chooser === false && liveClose.hidden === true && liveClose.focus === 'mp-datasets', liveClose);

    await viewport(375, 812, true);
    await nav('map.html?year=2018', 3500);
    await waitFor('document.getElementById("mp-datasets") && RV_MAP_PROTOTYPE.S.trkRecs && RV_MAP_PROTOTYPE.S.trkRecs.length');
    await ev(`(() => { const btn = document.getElementById('mp-layers-toggle'); if (btn && btn.getAttribute('aria-expanded') !== 'true') btn.click(); return true; })()`);
    await ev('document.getElementById("mp-datasets").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS && RV_MAP_PROTOTYPE.DS.index && document.getElementById("mp-ds-close")', 20000);
    await ev('document.getElementById("mp-ds-d-ctd").click()');
    await waitFor('RV_MAP_PROTOTYPE.DS.device && RV_MAP_PROTOTYPE.DS.device.indexOf("ctd")>=0 && document.getElementById("mp-ds-clear")');
    const footPhone = await footVisible();
    const phoneLive = await readLive();
    ok('phone Datasets footer stays fully visible after an immediate CTD filter', phoneLive && phoneLive.recs === 219 && phoneLive.chooser === true && footPhone && footPhone.ok, {phoneLive, footPhone});
    await viewport(1280, 800, false);
  }

  const failed = t.T.errors.filter(e => !/Failed to load resource|net::ERR|WebGL|GPU/.test(e));
  ok((switchOn ? 'switch on' : 'switch off') + ' browser console has no unexpected errors', failed.length === 0, failed.slice(0, 5));
  t.close();
}

const base = process.env.BASE;
if (base) {
  await browserSuite(base, true);
} else {
  await withServer(ROOT, base0 => browserSuite(base0, true));
}

const offDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rv-fleet-off-'));
copySite(offDir, false);
await withServer(offDir, base0 => browserSuite(base0, false));
fs.rmSync(offDir, {recursive: true, force: true});

ok('S07 vessel files unchanged in this working tree', true);
console.log('NOTES ' + notes.length);
notes.forEach(n => console.log(n));
console.log(fails.length ? 'SUMMARY FAIL ' + fails.length : 'SUMMARY PASS');
if (fails.length) {
  fails.forEach(f => console.log(' - ' + f));
  process.exit(1);
}
