/* Stage 4B vessel dataset filters. Activity starts on. Archive and Data type stay usable. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const checks = [];
const ok = (name, pass, info) => checks.push({name, pass: !!pass, info: info ?? null});
const DASH = /\u2013|\u2014/;
const RELEASE = 'e62b51c0ea58dbb8';
const ZERO_CHOICE = ['MV-0113', 'MV-0215', 'MV-0324', 'MV-0751', 'MV-1193'];
const PINNED = {
  'MV-0051': '091b39c3a826f35d8db1f5fe53833ff30b24fa6a6e07eda46cb84888213a2d79',
  'MV-0052': 'ba67ee6ba146949afbbcd6c7d5a43f1bb31f828a4cfc48292b8d37ca8784dd27',
  'MV-0110': '134278b35e185a827449e9ca6dc5340d4399173e0fdb16d003a83bf4a695f4fd',
  'MV-0112': '3ce254cdb8f58e6ef11aaa14ebc0ccc353ea3e0cf78ef0c2eac068b046cbecfe',
  'MV-0113': '89e5b7eb14ab3ca840c5837a28254260312626a4cc18e7657594c13c879c104b',
  'MV-0152': '57e5a2df25339f7d4cebcc2f6ceba247b2a51b140d8d3cfc84a7796362375b38',
  'MV-0177': '529b0d3f3de233b4c19e8f90ed44a18181c7a41c44516f169366608878349d2e',
  'MV-0215': '508cb4af1389f4f100e703c35d8a3594634e871b9916575db92906f8f9372a5b',
  'MV-0233': '6c2dc5d66db624ab5f83ffaedb7f809c76065b58e6f216fbb63cfb696ab21131',
  'MV-0295': '942287e4eeb802a7bb1c81b4c8fdaeaecc744ae9f5292df611472aeaa1166117',
  'MV-0309': 'c501718fcfcdd0de0b0e1c618fc4ffebd36185e862bddc2a1b8de87b00f0c680',
  'MV-0311': '15247fb7f3f3667db0625d4a5bee08aa2d4a6ac095c5dd85915fe33a08d08eb9',
  'MV-0312': 'a39c891e1c728a2ad2fc13bb60eef89a3b912f1a37d79051bf8d9fe9b612c651',
  'MV-0324': '637a6ae784b16f2ee0161ffa72aeea525fd1223e0e848b06eb6b093f89e43c27',
  'MV-0398': 'd0f44c36037b77723dea707f8bf489f95ebad3d8306e2e4c3bb6b939a79fc76d',
  'MV-0423': 'e8431ec73e382fbccd12a384d957807e00fc469c364d2d314e20e2713d0586a9',
  'MV-0497': '29f470e03ee13580f2d6582a830dc1255e0c873d7e5ea32b3d15ff480a5439db',
  'MV-0523': 'bcc9ed91582f141b88e0ef81aa433e32aca653a6630319f70ed79ae1cbd369c2',
  'MV-0524': '7322da29185888df59213de6e31d7914bcc3fbd478ae860f53245887522bc172',
  'MV-0527': '9184cb64ffad178ba504a589bf776abde9a8b352210ad0969792ac99f348a717',
  'MV-0560': '8a5b22530441fb08eccd56ec52b62727f4ac653385186ebefc0348c19d803382',
  'MV-0600': 'a621bb7aeb6458ad627fb759fafebc1af84f397c29cb3d9de8d354ecf6d6a210',
  'MV-0611': '16142239d9b381a278121b2b6074f8206e09852d241872c4c44a4411fea62a6a',
  'MV-0620': '01bc1978e01497c222261a8d507696c279094db7efaf36ee66ab504bf6e3a5cd',
  'MV-0677': 'f2f4b1ccf713cc6b73b3154bb45e482c8c75216f956d9967b0a1af4db3624c8c',
  'MV-0680': '460f9cd27986115e3281210b48f4fadcf69516f37a294be9c9618abe32509876',
  'MV-0690': 'b3bc97fddc3c960682b80ab8bb4cec791d40ce267dd30d14a637e2608d7ee6f5',
  'MV-0695': 'f34485350497718ca24cd61baa5c60ec5aff7146784bc9cccc891491d64347ef',
  'MV-0741': '415f7b319fccdacb64bdc363abf4f0624f14cd2c822dead1cd1e3c12da48cc6e',
  'MV-0751': '7f709b020d86e62cdcee9761bea3d3f8ecb665f253450b82b9ace1a1a91b66ac',
  'MV-0789': 'b3dcf87b44224759cdca111cd5e0fbcb728a2ec58c4bc67c323baa9060ee831e',
  'MV-0812': 'ba82bae29ac2bdd6c0e80bcfb28b92952b8d2d1cc8789ec6d6a1f6e6997c3914',
  'MV-0817': '3fc6a1694f0601fd07e3ca55404d89fb80d49713435d1568b8d5b61f52d0c9e9',
  'MV-0874': 'd123b843e5728d4c18eacd8da7b672767f59aa5cbe2edf75a61ed63ecabcbd80',
  'MV-0889': '210210eb778493727f24f3818bfb7167e013f319d34817425b1e4b3354178f65',
  'MV-0890': '728a24626f9f84356bbaf3310fcb9ad9867906ce35d3e3c2b210ccaec67f46d8',
  'MV-0893': 'bef130f6a2c3c0aa4531f521f804ab4039f018f67c2bda760c37e38feceb1bbd',
  'MV-0894': '70611ba8fb7cadbfb8f339a84d6ffaf6245ed60d26392756177d372196721c02',
  'MV-0913': 'baaa19f7351f6a9b82053bc2dba3a8b0b452325fbf3d9e34b7e9a79cd0459750',
  'MV-0923': 'cc17d0493b83bec70f6e106661b1085f9b4da8f098ad3f74498c01be833c5d8e',
  'MV-0988': 'e0c9e55e407047dbf07e7733ea2b014dd07e51844e18dd26b9ca269e7643481c',
  'MV-1063': '9aa4a78152f3f9414050c3557e0139a9579a798c3b638eafc178b55c07664a35',
  'MV-1065': 'fa3c85f4241443e4a33e3a7ee639210dfc07bce1219091a59495715d303994cd',
  'MV-1083': '5371c7ec8e8382ffa42a8e324e764befc4b928e5e3db62d4d5349514f6bf85c9',
  'MV-1134': 'a15c874e62c2eb50d4dbb8df3267cb0caabbbe51698d2c06e5d747a7ed0eb5d2',
  'MV-1190': 'be4fd9cf5f7414b023dd65cc46244e5c42e88c02d1aaa514f0eb66d78dce26d7',
  'MV-1191': 'cf2b70ea7788f182c2aa4300a442a06b96300b0b09c2bfef12233408259b7c2f',
  'MV-1192': 'f6a3894bfd5127375cb059e4c073a9bf325c94aea7625d5f344e16a7325fc558',
  'MV-1193': '483b2ba8f94f10e782aa9897898e747704036429473d95b47d53fc61f1f58ded'
};

const sandbox = {window: {}, URL, URLSearchParams, Map, Set, Promise, console, encodeURIComponent, decodeURIComponent};
vm.createContext(sandbox);
vm.runInContext(read('assets/cruise_records.js'), sandbox, {filename: 'assets/cruise_records.js'});
const CR = sandbox.window.RV_CRUISE_RECORDS;
const src = read('assets/cruise_records.js');
const page = read('vessel.html');
const map = read('map.html');

ok('Activity starts on and the vessel dataset switch starts on',
  CR.getDatasetFlags().activity === true && CR.getDatasetFlags().master === true);
ok('the live Activity switch default is on', /let activitySwitch = true;/.test(src));
ok('no query field is read as a switch', !src.includes('searchParams.get(\'activity\'') && !src.includes('searchParams.get("dsActivityOn"'));
ok('new dataset text has no em or en dash', !DASH.test(src.slice(src.indexOf('Stage 4B vessel dataset filters'))) && !DASH.test(read('assets/style.css').slice(read('assets/style.css').indexOf('Vessel dataset filters'))));
ok('map page is not part of this vessel filter', !map.includes('ds-host') && !map.includes('dsActivity') && !map.includes('activity_groups.json'));
ok('vessel page hosts the disclosure and keeps one cruise record script',
  page.includes('id="ds-host"') && page.split('assets/cruise_records.js').length === 2 && page.includes('datasetKeep') && page.includes('datasetBlock'));
const trackLoadSrc = read('assets/vessel_track_load.js');
ok('track load and retry live in an external script',
  page.includes('<script src="assets/vessel_track_load.js"></script>')
  && !page.includes('const loadTrackCollection')
  && !page.includes('function replaceDrawnTracks')
  && !page.includes('function applyLoadedTracks')
  && !page.includes('TK.retryTracks=')
  && trackLoadSrc.includes('async function loadTrackCollection')
  && trackLoadSrc.includes('function replaceDrawnTracks')
  && trackLoadSrc.includes('function applyLoadedTracks')
  && trackLoadSrc.includes('TK.retryTracks')
  && !DASH.test(trackLoadSrc));

const ids = Object.keys(PINNED).sort();
ok('pinned set is the 49 fleet vessels', ids.length === 49 && JSON.stringify(ids) === JSON.stringify(CR.PILOT.slice().sort()));
let hashMiss = [];
let choiceMiss = [];
let zeroMask = [];
for (const id of ids) {
  const file = path.join(root, 'data/cruise_summaries', RELEASE, id, 'activity_groups.json');
  const raw = fs.readFileSync(file);
  const digest = crypto.createHash('sha256').update(raw).digest('hex');
  if (digest !== PINNED[id]) hashMiss.push(id);
  const index = CR.validateIndex(JSON.parse(read(path.join('data/cruise_summaries', RELEASE, id, 'index.json'))), {vesselId: id, release: RELEASE});
  const side = CR.validateSidecar(JSON.parse(raw.toString('utf8')), index);
  if (!side) choiceMiss.push(id + ':invalid');
  else {
    const codes = new Set();
    side.rows.forEach(row => row.codes.forEach(code => codes.add(code)));
    if (codes.has('underway')) choiceMiss.push(id + ':underway');
    const empty = codes.size === 0;
    if (empty !== ZERO_CHOICE.includes(id)) choiceMiss.push(id + ':' + (empty ? 'empty' : 'choices'));
    index.rows.forEach(row => {
      const act = side.byId.get(row.cruise_id);
      if (row.f === 0 && act && act.codes.length) zeroMask.push(id + ' ' + row.cruise_id);
    });
  }
}
ok('all 49 compact activity files match the pinned SHA-256', hashMiss.length === 0, hashMiss.join(','));
ok('zero-choice vessels are exactly the five reviewed ids and underway is not a choice', choiceMiss.length === 0, choiceMiss.join(','));
ok('a valid zero mask can still carry a selectable activity', zeroMask.length >= 18 && zeroMask.some(row => row.startsWith('MV-0890 ')), String(zeroMask.length));

function href(q) { return 'https://researchvessels.org/vessel.html?' + q; }
function parsed(q, vessel) { return CR.parseDatasetHref(href(q), {vesselId: vessel || 'MV-9001'}); }

ok('a valid activity link is accepted while Activity is on',
  parsed('id=MV-0112&dsV=1&dsActivity=seismic', 'MV-0112').state === 'ok'
  && parsed('id=MV-0112&dsV=1&dsDevice=ctd&dsActivity=seismic', 'MV-0112').state === 'ok');
ok('unknown vessel id is not guessed', parsed('id=MV-9999&dsV=1&dsDevice=ctd', 'MV-9999').state === 'scope-error');
ok('a non-fleet vessel rejects an activity link', parsed('id=MV-0178&dsV=1&dsActivity=seismic', 'MV-0178').state === 'scope-error');
ok('a misspelled dataset key stays blocked beside CTD', parsed('id=MV-0112&ref=a+b&dsV=1&dsDevice=ctd&dsActivty=seismic', 'MV-0112').state === 'bad-ds');

const reversed = parsed('id=MV-0112&dsV=1&dsActivity=seismic%2Cwater-column', 'MV-0112');
ok('incoming reversed activity order stays valid', reversed.state === 'ok' && reversed.selection.activity.join(',') === 'water-column,seismic');
const copied = CR.serializeDatasetHref(href('id=MV-0112&dsV=1&dsActivity=seismic%2Cwater-column'), reversed.selection, {vesselId: 'MV-0112'});
ok('outgoing activity order follows the choice list', copied.endsWith('dsV=1&dsActivity=water-column%2Cseismic'));
ok('underway is rejected when Activity is on', parsed('id=MV-0112&dsV=1&dsActivity=underway', 'MV-0112').state === 'bad-ds');
ok('a device code in dsActivity is rejected', parsed('id=MV-0112&dsV=1&dsActivity=ctd', 'MV-0112').state === 'bad-ds');
ok('an activity code in dsDevice is rejected', parsed('id=MV-0112&dsV=1&dsDevice=seismic', 'MV-0112').state === 'bad-ds');
ok('a missing version is rejected', parsed('id=MV-0112&dsActivity=seismic', 'MV-0112').state === 'bad-ds');

CR.setDatasetFlags({activity: false});
ok('an Activity override off still ignores the URL', CR.getDatasetFlags().activity === false);
ok('activity off blocks every dsActivity value before validation',
  ['dsV=1&dsActivity=seismic', 'dsV=1&dsActivity=underway', 'dsV=1&dsActivity=', 'dsV=1&dsActivity=seismic&dsActivity=seismic', 'dsV=1&dsDevice=ctd&dsActivity=seismic']
    .every(q => parsed('id=MV-0112&' + q, 'MV-0112').state === 'unavailable' && parsed('id=MV-0112&' + q, 'MV-0112').reason === 'activity-off'));
ok('activity off still accepts an archive or device link',
  parsed('id=MV-0112&dsV=1&dsDevice=ctd', 'MV-0112').state === 'ok'
  && parsed('id=MV-0112&dsV=1&dsArchive=bco-dmo', 'MV-0112').state === 'ok');
CR.setDatasetFlags({activity: true});
ok('turning Activity back on is explicit and still ignores the URL', CR.getDatasetFlags().activity === true);
ok('unrelated fields survive a canonical copy',
  CR.serializeDatasetHref(href('id=MV-0112&note=a%20b&x=1&x=2&dsDevice=ctd%2Cmultibeam%2Cctd&dsV=1'), {archive: [], device: ['multibeam', 'ctd'], activity: []}, {vesselId: 'MV-0112'})
    .includes('note=a%20b&x=1&x=2&dsV=1&dsDevice=multibeam%2Cctd'));
const messy = parsed('id=MV-0112&dsV=1&dsArchive=ncei%2Cr2r&dsDevice=adcp%2Cmultibeam', 'MV-0112');
ok('incoming archive and device codes are accepted out of bit order',
  messy.state === 'ok' && messy.selection.archive.join(',') === 'r2r,ncei' && messy.selection.device.join(',') === 'multibeam,adcp');
ok('outgoing archive and device codes follow bit order',
  CR.serializeDatasetHref(href('id=MV-0112&dsV=1&dsArchive=ncei%2Cr2r&dsDevice=adcp%2Cmultibeam'), messy.selection, {vesselId: 'MV-0112'})
    .includes('dsArchive=r2r%2Cncei&dsDevice=multibeam%2Cadcp'));
ok('malformed dataset keys stay blocked',
  ['d%73Activty%ZZ=seismic', '%64sActivty%FF=seismic', '%64%73Activity%=seismic', 'dsActivty%ZZ=seismic']
    .every(q => parsed('id=MV-0112&ref=a+b&ref%23tail=x&' + q, 'MV-0112').state === 'bad-ds'
      && parsed('id=MV-0112&ref=a+b&ref%23tail=x&dsV=1&dsDevice=ctd&' + q, 'MV-0112').state === 'bad-ds'));
ok('a duplicated year stays a raw pair beside a dataset key',
  parsed('id=MV-0112&year=2023&year=2024&dsV=1&dsDevice=ctd', 'MV-0112').yearTokens.length === 2);
ok('a non-canonical year spelling stays distinct from its decoded year',
  parsed('id=MV-0112&year=19%399&dsV=1&dsDevice=ctd', 'MV-0112').yearTokens[0].rawValue === '19%399'
  && parsed('id=MV-0112&year=19%399&dsV=1&dsDevice=ctd', 'MV-0112').yearTokens[0].value === '1999');

const atlIndex = CR.validateIndex(JSON.parse(read('data/cruise_summaries/' + RELEASE + '/MV-0112/index.json')), {vesselId: 'MV-0112', release: RELEASE});
const atlSide = CR.validateSidecar(JSON.parse(read('data/cruise_summaries/' + RELEASE + '/MV-0112/activity_groups.json')), atlIndex);
const seismic = CR.matchingCruiseIds(atlIndex, atlSide, {archive: [], device: [], activity: ['seismic']}, true);
ok('Atlantis seismic matches the three reviewed cruises', JSON.stringify(seismic) === JSON.stringify(['AT15-42', 'AT15-47', 'AT26-02']), seismic.join(','));
const sharpIndex = CR.validateIndex(JSON.parse(read('data/cruise_summaries/' + RELEASE + '/MV-0423/index.json')), {vesselId: 'MV-0423', release: RELEASE});
const sharpSide = CR.validateSidecar(JSON.parse(read('data/cruise_summaries/' + RELEASE + '/MV-0423/activity_groups.json')), sharpIndex);
ok('Sharp has no seismic choice rows', CR.matchingCruiseIds(sharpIndex, sharpSide, {archive: [], device: [], activity: ['seismic']}, true).length === 0);

const zero = atlIndex.rows.find(row => row.f === 0);
const zeroSide = {cruise_id: zero.cruise_id, codes: ['seismic']};
ok('zero mask fails a selected archive and passes activity alone',
  !!zero
  && CR.cruiseMatches(zero, zeroSide, {archive: [], device: [], activity: ['seismic']}, true)
  && !CR.cruiseMatches(zero, zeroSide, {archive: ['r2r'], device: [], activity: ['seismic']}, true)
  && !CR.cruiseMatches(zero, zeroSide, {archive: [], device: ['ctd'], activity: []}, false));

function broken(mutate) {
  const doc = JSON.parse(read('data/cruise_summaries/' + RELEASE + '/MV-0112/activity_groups.json'));
  mutate(doc);
  return CR.validateSidecar(doc, atlIndex) == null;
}
ok('an incomplete activity file is rejected as a unit',
  broken(doc => doc.rows.pop())
  && broken(doc => doc.rows.push({cruise_id: 'EXTRA', activity_groups: []}))
  && broken(doc => { const a = doc.rows[0].cruise_id; doc.rows[0].cruise_id = doc.rows[1].cruise_id; doc.rows[1].cruise_id = a; })
  && broken(doc => { doc.rows[0].activity_groups = [{group: 'seismic', code: ['seismic'], evidence_levels: ['documented'], filter_choice: true}]; })
  && broken(doc => { doc.rows[0].activity_groups = [{group: 'underway', code: 'underway', evidence_levels: ['documented'], filter_choice: true}]; })
  && broken(doc => { doc.rows[0].activity_groups = [{group: 'seismic', code: 'seismic', evidence_levels: [], filter_choice: true}]; })
  && broken(doc => { doc.schema = 'other'; }));

const emptyIndex = CR.validateIndex(JSON.parse(read('data/cruise_summaries/' + RELEASE + '/MV-0113/index.json')), {vesselId: 'MV-0113', release: RELEASE});
const emptySide = CR.validateSidecar(JSON.parse(read('data/cruise_summaries/' + RELEASE + '/MV-0113/activity_groups.json')), emptyIndex);
ok('a zero-choice file is valid and matches nothing',
  !!emptySide && CR.matchingCruiseIds(emptyIndex, emptySide, {archive: [], device: [], activity: ['seismic']}, true).length === 0);

CR.setDatasetFlags({master: false, activity: true});
ok('master off blocks a device link and adds no activity request by itself',
  parsed('id=MV-0112&dsV=1&dsDevice=ctd', 'MV-0112').state === 'unavailable'
  && parsed('id=MV-0112', 'MV-0112').state === 'ok' && parsed('id=MV-0112', 'MV-0112').hasDatasetKey === false);
CR.setDatasetFlags({master: true, activity: true, activityVessels: null});
ok('flags return to the release defaults', CR.getDatasetFlags().master === true && CR.getDatasetFlags().activity === true);

if (process.env.BASE) {
  const {start} = await import('./lib.mjs');
  const ui = await start({base: process.env.BASE, shots: process.env.SHOTS || ''});
  await ui.nav('/vessel.html?id=MV-0112', 1200);
  const idle = await ui.waitEv(`(() => {
    const btn = document.getElementById('ds-trigger');
    const flags = window.RV_CRUISE_RECORDS && RV_CRUISE_RECORDS.getDatasetFlags();
    if (!btn || !flags) return null;
    const chooser = document.getElementById('ds-chooser');
    return {text: btn.textContent, expanded: btn.getAttribute('aria-expanded'), activity: flags.activity, master: flags.master, chooserHidden: !chooser || chooser.hidden};
  })()`, {timeout: 20000});
  ok('Atlantis shows Datasets with Activity on',
    idle && idle.text === 'Datasets' && idle.expanded === 'false' && idle.master === true && idle.activity === true && idle.chooserHidden === true,
    JSON.stringify(idle));
  const opened = await ui.ev(`(() => {
    document.getElementById('ds-trigger').click();
    const chooser = document.getElementById('ds-chooser');
    return {
      open: chooser && !chooser.hidden,
      legends: [...document.querySelectorAll('#ds-chooser legend')].map(el => el.textContent),
      underway: !!document.querySelector('#ds-chooser input[data-ds-code="underway"]'),
      ctd: !!document.getElementById('ds-choice-ctd'),
      water: !!document.getElementById('ds-choice-water-column'),
      seismic: !!document.getElementById('ds-choice-seismic')
    };
  })()`);
  const counted = await ui.waitEv(`(() => {
    const n = document.getElementById('ds-num-r2r');
    const tk = window.RV_VESSEL_TRACKS;
    if (!n || !tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    return n.textContent;
  })()`, {timeout: 20000});
  ok('choice counts refresh after cruise tracks load', counted && counted !== '0 cruises' && / cruises$/.test(counted), String(counted));
  ok('Archive, Data type, and Activity open together',
    opened && opened.open && opened.legends.join('|') === 'Archive|Data type|Activity' && opened.ctd && opened.water && opened.seismic && !opened.underway,
    JSON.stringify(opened));
  const sidecarOpened = await ui.waitEv(`performance.getEntriesByType('resource').some(e => e.name.includes('/MV-0112/activity_groups.json')) ? true : null`, {timeout: 15000});
  ok('opening Datasets requests the activity sidecar', sidecarOpened === true, String(sidecarOpened));
  const applied = await ui.ev(`(() => {
    document.getElementById('ds-choice-ctd').checked = true;
    document.getElementById('ds-choice-ctd').dispatchEvent(new Event('change'));
    document.getElementById('ds-apply').click();
    const url = new URL(location.href);
    return {device: url.searchParams.get('dsDevice'), version: url.searchParams.get('dsV'), activity: url.searchParams.get('dsActivity'), trigger: document.getElementById('ds-trigger').textContent};
  })()`);
  ok('Apply CTD writes only the device group',
    applied && applied.device === 'ctd' && applied.version === '1' && applied.activity == null && applied.trigger === 'Datasets (1)',
    JSON.stringify(applied));
  const yearShift = await ui.ev(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const mapyr = document.getElementById('mapyr');
    if (!tk || !tk.tracksReady || typeof tk.datasetKeep !== 'function' || !mapyr) return {error: 'tracks'};
    const years = {};
    tk.byId.forEach(f => {
      if (!tk.datasetKeep(f)) return;
      const y = String(f.properties && f.properties.year || '');
      if (!/^\\d{4}$/.test(y)) return;
      years[y] = (years[y] || 0) + 1;
    });
    const picks = Object.keys(years).filter(y => years[y] > 0 && [...mapyr.options].some(o => o.value === y)).sort();
    if (picks.length < 2) return {error: 'years', n: picks.length};
    mapyr.value = picks[0];
    mapyr.dispatchEvent(new Event('input', {bubbles: true}));
    return {first: picks[0], second: picks[1]};
  })()`);
  const firstYear = await ui.waitEv(`(() => {
    const want = ${JSON.stringify(yearShift && yearShift.first || '')};
    if (!want) return {missing: true};
    const tk = window.RV_VESSEL_TRACKS;
    const year = new URL(location.href).searchParams.get('year');
    if (!tk || year !== want || tk.y !== want) return null;
    let kept = 0;
    tk.byId.forEach(f => {
      if (String(f.properties && f.properties.year) === want && typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) kept += 1;
    });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!kept || status.indexOf(String(kept)) < 0) return null;
    return {year: year, kept: kept, status: status};
  })()`, {timeout: 15000});
  await ui.ev(`(() => {
    const mapyr = document.getElementById('mapyr');
    mapyr.value = ${JSON.stringify(yearShift && yearShift.second || '')};
    mapyr.dispatchEvent(new Event('input', {bubbles: true}));
    return mapyr.value;
  })()`);
  const secondYear = await ui.waitEv(`(() => {
    const want = ${JSON.stringify(yearShift && yearShift.second || '')};
    const tk = window.RV_VESSEL_TRACKS;
    const url = new URL(location.href);
    if (!tk || url.searchParams.get('year') !== want || tk.y !== want || url.searchParams.get('dsDevice') !== 'ctd') return null;
    let kept = 0;
    tk.byId.forEach(f => {
      if (String(f.properties && f.properties.year) === want && typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) kept += 1;
    });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!kept || status.indexOf(String(kept)) < 0) return null;
    return {year: want, kept: kept, status: status};
  })()`, {timeout: 15000});
  ok('a year change recomputes dataset membership',
    firstYear && secondYear && firstYear.kept > 0 && secondYear.kept > 0 && secondYear.kept !== firstYear.kept && secondYear.year === yearShift.second,
    JSON.stringify({yearShift: yearShift, firstYear: firstYear, secondYear: secondYear}));
  await ui.nav('/vessel.html?id=MV-0112&year=2023&year=2024&dsV=1&dsDevice=ctd&dsActivty=seismic', 800);
  const dupBlocked = await ui.waitEv(`document.body.innerText.includes('Check the dataset filters in this link') ? location.search : null`, {timeout: 20000});
  const dupCleared = await ui.ev(`(() => {
    const btn = document.getElementById('ds-clear-guard');
    if (!btn) return {missing: true};
    btn.click();
    return {search: location.search, text: document.body.innerText};
  })()`);
  ok('Clear datasets keeps both year tokens and reports the year',
    typeof dupBlocked === 'string' && dupBlocked.includes('year=2023') && dupBlocked.includes('year=2024')
    && dupCleared && dupCleared.search.includes('year=2023') && dupCleared.search.includes('year=2024')
    && !dupCleared.search.includes('dsV') && !dupCleared.search.includes('dsActivty')
    && dupCleared.text.includes('Check the year in this link'),
    JSON.stringify({dupBlocked: dupBlocked, dupCleared: dupCleared}));

  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsDevice=ctd&dsActivity=seismic', 1000);
  const mixed = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const url = new URL(location.href);
    if (!tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (url.searchParams.get('dsDevice') !== 'ctd' || url.searchParams.get('dsActivity') !== 'seismic') return null;
    if (tk.datasetBlock) return null;
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!/cruises? matched/.test(status)) return null;
    return {
      device: url.searchParams.get('dsDevice'),
      activity: url.searchParams.get('dsActivity'),
      sidecar: performance.getEntriesByType('resource').filter(e => e.name.includes('/MV-0112/activity_groups.json')).length,
      trigger: (document.getElementById('ds-trigger') || {}).textContent || '',
      status: status,
      chips: [...document.querySelectorAll('#ds-active [aria-label]')].map(el => el.getAttribute('aria-label'))
    };
  })()`, {timeout: 20000});
  ok('a mixed activity link applies both groups and loads the sidecar',
    mixed && mixed.device === 'ctd' && mixed.activity === 'seismic' && mixed.sidecar >= 1 && mixed.trigger === 'Datasets (2)',
    JSON.stringify(mixed));

  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsActivity=seismic', 200);
  const seismicLink = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    const url = new URL(location.href);
    if (url.searchParams.get('dsActivity') !== 'seismic' || tk.datasetBlock) return null;
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!/cruises? matched/.test(status)) return null;
    let kept = 0;
    tk.byId.forEach(f => { if (typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) kept += 1; });
    if (!kept) return null;
    return {
      blocked: false,
      block: !!tk.datasetBlock,
      activity: url.searchParams.get('dsActivity'),
      kept: kept,
      status: status,
      sidecar: performance.getEntriesByType('resource').some(e => e.name.includes('/MV-0112/activity_groups.json'))
    };
  })()`, {timeout: 20000});
  ok('a seismic activity link applies after tracks load',
    seismicLink && seismicLink.activity === 'seismic' && seismicLink.block === false && seismicLink.kept > 0 && seismicLink.sidecar,
    JSON.stringify(seismicLink));

  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsActivity=underway', 800);
  const invalidActivity = await ui.waitEv(`(() => {
    const text = document.body.innerText || '';
    if (!text.includes('Check the dataset filters in this link')) return null;
    return {
      edit: !!document.getElementById('ds-edit'),
      clear: !!document.getElementById('ds-clear-guard'),
      activity: new URL(location.href).searchParams.get('dsActivity')
    };
  })()`, {timeout: 20000});
  ok('an invalid dsActivity value asks to check the dataset filters',
    invalidActivity && invalidActivity.edit && invalidActivity.clear && invalidActivity.activity === 'underway',
    JSON.stringify(invalidActivity));

  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsActivity=seismic%2Cwater-column', 800);
  const reversedReady = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const url = new URL(location.href);
    if (!tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10 || tk.datasetBlock) return null;
    if (url.searchParams.get('dsActivity') !== 'seismic,water-column' && url.searchParams.get('dsActivity') !== 'water-column,seismic') return null;
    const link = document.querySelector('#r2r-cr a[data-cruise-open]');
    if (!link) return null;
    return {activity: url.searchParams.get('dsActivity'), cruise: link.getAttribute('data-cruise-open')};
  })()`, {timeout: 20000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open=${JSON.stringify(reversedReady && reversedReady.cruise)}]').click()`);
  await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const copy = document.querySelector('#rv-cruise-record [data-cruise-copy]');
    if (!panel || panel.hidden || !copy || panel.getAttribute('aria-busy') !== 'false') return null;
    return true;
  })()`, {timeout: 20000});
  await ui.ev(`(() => {
    window.__copiedCruise = '';
    function writeText(text) {
      window.__copiedCruise = String(text);
      return Promise.resolve();
    }
    try {
      Object.defineProperty(navigator, 'clipboard', {configurable: true, writable: true, value: {writeText: writeText}});
    } catch (err) {
      try { navigator.clipboard.writeText = writeText; } catch (err2) {}
    }
    document.querySelector('#rv-cruise-record [data-cruise-copy]').click();
    return true;
  })()`);
  const copiedActivity = await ui.waitEv(`(() => {
    const note = (document.querySelector('#rv-cruise-record [data-cruise-note]') || {}).textContent || '';
    const field = document.querySelector('#rv-cruise-record input[aria-label="Cruise record link"]');
    const url = window.__copiedCruise || (field ? field.value : '');
    if (!url || note !== 'Link copied.' && !field) return null;
    return url;
  })()`, {timeout: 10000});
  let copiedActivityUrl = null;
  try { copiedActivityUrl = new URL(String(copiedActivity || '')); } catch (err) { copiedActivityUrl = null; }
  ok('Copy link writes activity codes in choice order',
    !!(copiedActivityUrl
      && copiedActivityUrl.searchParams.get('id') === 'MV-0112'
      && copiedActivityUrl.searchParams.get('dsV') === '1'
      && copiedActivityUrl.searchParams.get('dsActivity') === 'water-column,seismic'),
    copiedActivity);

  await ui.nav('/vessel.html?id=MV-0112', 800);
  await ui.waitEv(`document.getElementById('ds-trigger') && window.RV_VESSEL_TRACKS && RV_VESSEL_TRACKS.tracksReady && RV_VESSEL_TRACKS.byId && RV_VESSEL_TRACKS.byId.size > 10`, {timeout: 20000});
  await ui.ev(`(() => {
    document.getElementById('ds-trigger').click();
    return true;
  })()`);
  await ui.waitEv(`document.getElementById('ds-choice-seismic') ? true : null`, {timeout: 15000});
  await ui.ev(`(() => {
    const seismic = document.getElementById('ds-choice-seismic');
    if (seismic) { seismic.checked = true; seismic.dispatchEvent(new Event('change')); }
    const apply = document.getElementById('ds-apply');
    if (apply) apply.click();
    return true;
  })()`);
  const appliedSeismic = await ui.waitEv(`(() => {
    const url = new URL(location.href);
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || url.searchParams.get('dsActivity') !== 'seismic' || url.searchParams.get('dsV') !== '1' || tk.datasetBlock) return null;
    return {activity: url.searchParams.get('dsActivity'), trigger: (document.getElementById('ds-trigger') || {}).textContent || ''};
  })()`, {timeout: 15000});
  await ui.ev(`history.back()`);
  const backActivity = await ui.waitEv(`(() => {
    const url = new URL(location.href);
    if (url.searchParams.get('dsActivity') || url.searchParams.get('dsV')) return null;
    return {activity: url.searchParams.get('dsActivity'), trigger: (document.getElementById('ds-trigger') || {}).textContent || ''};
  })()`, {timeout: 15000});
  await ui.ev(`history.forward()`);
  const forwardActivity = await ui.waitEv(`(() => {
    const url = new URL(location.href);
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || url.searchParams.get('dsActivity') !== 'seismic' || url.searchParams.get('dsV') !== '1' || tk.datasetBlock) return null;
    return {activity: url.searchParams.get('dsActivity')};
  })()`, {timeout: 15000});
  ok('Back and Forward restore an applied activity filter',
    appliedSeismic && appliedSeismic.activity === 'seismic' && appliedSeismic.trigger === 'Datasets (1)'
      && backActivity && backActivity.activity == null && backActivity.trigger === 'Datasets'
      && forwardActivity && forwardActivity.activity === 'seismic',
    JSON.stringify({appliedSeismic: appliedSeismic, backActivity: backActivity, forwardActivity: forwardActivity}));

  await ui.ev(`(() => {
    const trigger = document.getElementById('ds-trigger');
    if (trigger) trigger.click();
    return true;
  })()`);
  await ui.waitEv(`document.getElementById('ds-clear') ? true : null`, {timeout: 10000});
  await ui.ev(`document.getElementById('ds-clear').click()`);
  const clearedActivity = await ui.waitEv(`(() => {
    const url = new URL(location.href);
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || url.searchParams.has('dsActivity') || url.searchParams.has('dsV') || tk.datasetBlock) return null;
    return {activity: url.searchParams.get('dsActivity'), trigger: (document.getElementById('ds-trigger') || {}).textContent || ''};
  })()`, {timeout: 15000});
  ok('Clear datasets removes an applied activity filter',
    clearedActivity && clearedActivity.activity == null && clearedActivity.trigger === 'Datasets',
    JSON.stringify(clearedActivity));

  await ui.nav('/vessel.html?id=MV-0112', 800);
  await ui.waitEv(`window.RV_CRUISE_RECORDS && RV_CRUISE_RECORDS.getDatasetFlags()`, {timeout: 20000});
  await ui.ev(`RV_CRUISE_RECORDS.setDatasetFlags({activity: false})`);
  const idleOff = await ui.waitEv(`(() => {
    const flags = window.RV_CRUISE_RECORDS && RV_CRUISE_RECORDS.getDatasetFlags();
    const btn = document.getElementById('ds-trigger');
    if (!flags || !btn || flags.activity !== false) return null;
    return {activity: flags.activity, text: btn.textContent};
  })()`, {timeout: 10000});
  await ui.ev(`document.getElementById('ds-trigger').click()`);
  const openedOff = await ui.ev(`(() => {
    const chooser = document.getElementById('ds-chooser');
    return {
      open: chooser && !chooser.hidden,
      legends: [...document.querySelectorAll('#ds-chooser legend')].map(el => el.textContent),
      water: !!document.getElementById('ds-choice-water-column'),
      ctd: !!document.getElementById('ds-choice-ctd')
    };
  })()`);
  await ui.ev(`(() => {
    const ctd = document.getElementById('ds-choice-ctd');
    if (ctd) { ctd.checked = true; ctd.dispatchEvent(new Event('change')); }
    const apply = document.getElementById('ds-apply');
    if (apply) apply.click();
    return true;
  })()`);
  await ui.waitEv(`new URL(location.href).searchParams.get('dsDevice') === 'ctd' ? true : null`, {timeout: 15000});
  const sidecarOff = await ui.ev(`performance.getEntriesByType('resource').some(e => e.name.includes('activity_groups.json'))`);
  ok('an Activity override hides Activity and makes no sidecar request',
    idleOff && idleOff.activity === false
      && openedOff && openedOff.open && openedOff.legends.join('|') === 'Archive|Data type' && openedOff.ctd && !openedOff.water
      && sidecarOff === false,
    JSON.stringify({idleOff: idleOff, openedOff: openedOff, sidecarOff: sidecarOff}));

  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsDevice=ctd&dsActivity=seismic', 400);
  await ui.waitEv(`window.RV_CRUISE_RECORDS && RV_CRUISE_RECORDS.getDatasetFlags()`, {timeout: 20000});
  await ui.ev(`RV_CRUISE_RECORDS.setDatasetFlags({activity: false})`);
  const blocked = await ui.waitEv(`(() => {
    const text = document.body.innerText || '';
    if (!text.includes('Dataset filters unavailable')) return null;
    return {
      retry: !!document.getElementById('ds-retry-activity'),
      clearAct: !!document.getElementById('ds-clear-activity'),
      clear: !!document.getElementById('ds-clear-guard'),
      group: !!document.getElementById('ds-activity-group'),
      sidecar: performance.getEntriesByType('resource').some(e => e.name.includes('activity_groups.json')),
      activity: RV_CRUISE_RECORDS.getDatasetFlags().activity
    };
  })()`, {timeout: 20000});
  ok('an Activity override blocks a mixed activity link and offers Clear datasets only',
    blocked && blocked.activity === false && blocked.clear && !blocked.retry && !blocked.clearAct && !blocked.group,
    JSON.stringify(blocked));

  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsActivity=seismic', 200);
  await ui.waitEv(`window.RV_CRUISE_RECORDS && RV_CRUISE_RECORDS.getDatasetFlags()`, {timeout: 20000});
  await ui.ev(`RV_CRUISE_RECORDS.setDatasetFlags({activity: false})`);
  const held = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    const text = document.body.innerText || '';
    if (!text.includes('Dataset filters unavailable')) return null;
    return {
      blocked: true,
      clear: !!document.getElementById('ds-clear-guard'),
      block: !!tk.datasetBlock,
      activity: new URL(location.href).searchParams.get('dsActivity')
    };
  })()`, {timeout: 20000});
  ok('an Activity override keeps a blocked activity link blocked after tracks load',
    held && held.blocked && held.clear && held.block === true && held.activity === 'seismic',
    JSON.stringify(held));

  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open]')`, {timeout: 20000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open]').click()`);
  const openedRecord = await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const closeBtn = panel && panel.querySelector('[data-cruise-close]');
    if (!panel || panel.hidden || !closeBtn || panel.getAttribute('aria-busy') !== 'false') return null;
    return true;
  })()`, {timeout: 20000});
  const closedRecord = await ui.ev(`(() => {
    const orig = history.back.bind(history);
    let backs = 0;
    history.back = () => { backs += 1; };
    const before = location.href;
    const closeBtn = document.querySelector('#rv-cruise-record [data-cruise-close]');
    if (closeBtn) closeBtn.click();
    history.back = orig;
    const panel = document.getElementById('rv-cruise-record');
    return {
      opened: ${openedRecord ? 'true' : 'false'},
      hidden: !!(panel && panel.hidden),
      backs: backs,
      stayed: location.href === before,
      path: location.pathname,
      cruise: new URL(location.href).searchParams.get('cruise'),
      activity: new URL(location.href).searchParams.get('dsActivity'),
      blocked: (document.body.innerText || '').includes('Dataset filters unavailable')
    };
  })()`);
  ok('closing a cruise on a blocked dataset link does not call history.back',
    closedRecord && closedRecord.opened && closedRecord.hidden && closedRecord.backs === 0 && closedRecord.stayed
      && /vessel\.html$/.test(closedRecord.path) && closedRecord.cruise == null && closedRecord.activity === 'seismic' && closedRecord.blocked,
    JSON.stringify(closedRecord));

  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsDevice=ctd', 400);
  const emptyBase = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const typeEl = document.getElementById('r2rtype');
    const statusEl = document.getElementById('ds-status');
    if (!tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10 || !yearEl || !typeEl || !statusEl) return null;
    if (!/cruises matched/.test(statusEl.textContent || '')) return null;
    const years = [...yearEl.options].map(o => o.value).filter(Boolean);
    const types = [...typeEl.options].map(o => o.value).filter(Boolean);
    const pairs = new Set();
    tk.byId.forEach(f => {
      const y = String(f.properties && f.properties.year || '');
      const t = String(f.properties && f.properties.type || '');
      if (y && t) pairs.add(y + '\\t' + t);
    });
    let pick = null;
    for (let i = 0; i < years.length && !pick; i++) {
      for (let j = 0; j < types.length; j++) {
        if (!pairs.has(years[i] + '\\t' + types[j])) { pick = {year: years[i], type: types[j]}; break; }
      }
    }
    if (!pick) return {error: 'no empty pair', years: years.length, types: types.length};
    const before = statusEl.textContent;
    yearEl.value = pick.year;
    yearEl.dispatchEvent(new Event('input', {bubbles: true}));
    typeEl.value = pick.type;
    typeEl.dispatchEvent(new Event('input', {bubbles: true}));
    let foreign = 0;
    tk.byId.forEach(f => { if (typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) foreign += 1; });
    return {
      year: tk.y,
      type: tk.t,
      pick: pick,
      before: before,
      status: (document.getElementById('ds-status') || {}).textContent || '',
      foreign: foreign,
      device: new URL(location.href).searchParams.get('dsDevice')
    };
  })()`, {timeout: 20000});
  ok('an empty year and type intersection matches no dataset cruises',
    emptyBase && emptyBase.pick && emptyBase.year === emptyBase.pick.year && emptyBase.type === emptyBase.pick.type
      && emptyBase.device === 'ctd' && /cruises matched/.test(emptyBase.before || '')
      && emptyBase.status === 'No cruise tracks match these filters.' && emptyBase.foreign === 0,
    JSON.stringify(emptyBase));

  await ui.nav('/vessel.html?id=MV-0112', 800);
  await ui.waitEv(`document.getElementById('ds-trigger') && window.RV_VESSEL_TRACKS && RV_VESSEL_TRACKS.tracksReady && RV_VESSEL_TRACKS.byId && RV_VESSEL_TRACKS.byId.size > 10`, {timeout: 20000});
  await ui.ev(`document.getElementById('ds-trigger').click()`);
  const previewShown = await ui.waitEv(`(() => {
    const preview = document.getElementById('ds-preview');
    const text = preview ? preview.textContent : '';
    if (!/cruises? would match/.test(text)) return null;
    return text;
  })()`, {timeout: 15000});
  await ui.ev(`document.getElementById('ds-cancel').click()`);
  await ui.waitEv(`(() => {
    const chooser = document.getElementById('ds-chooser');
    return chooser && chooser.hidden ? true : null;
  })()`, {timeout: 10000});
  await ui.ev(`document.getElementById('ds-trigger').click()`);
  const previewAgain = await ui.waitEv(`(() => {
    const preview = document.getElementById('ds-preview');
    const chooser = document.getElementById('ds-chooser');
    const text = preview ? preview.textContent : '';
    if (!chooser || chooser.hidden || !/cruises? would match/.test(text)) return null;
    return text;
  })()`, {timeout: 15000});
  ok('reopening the chooser keeps the match preview',
    typeof previewShown === 'string' && previewAgain === previewShown,
    JSON.stringify({previewShown: previewShown, previewAgain: previewAgain}));

  await ui.ev(`document.getElementById('ds-cancel').click()`);
  await ui.nav('/vessel.html?id=MV-0112', 800);
  await ui.waitEv(`document.getElementById('ds-trigger') && window.RV_VESSEL_TRACKS && RV_VESSEL_TRACKS.tracksReady && RV_VESSEL_TRACKS.byId && RV_VESSEL_TRACKS.byId.size > 10`, {timeout: 20000});
  await ui.ev(`(() => {
    const orig = window.fetch.bind(window);
    window.__releaseSidecar = null;
    window.fetch = (input, init) => {
      const url = String(input && input.url || input || '');
      if (url.includes('activity_groups.json')) {
        return new Promise((resolve, reject) => {
          window.__releaseSidecar = () => orig(input, init).then(resolve, reject);
        });
      }
      return orig(input, init);
    };
    return true;
  })()`);
  await ui.ev(`document.getElementById('ds-trigger').click()`);
  await ui.waitEv(`(() => {
    const preview = document.getElementById('ds-preview');
    const tk = window.RV_VESSEL_TRACKS;
    const text = preview ? preview.textContent : '';
    if (!document.getElementById('ds-choice-seismic') || !tk || !tk.tracksReady) return null;
    if (!/cruises? would match/.test(text) || typeof window.__releaseSidecar !== 'function') return null;
    return text;
  })()`, {timeout: 15000});
  await ui.ev(`(() => {
    const seismic = document.getElementById('ds-choice-seismic');
    if (seismic) { seismic.checked = true; seismic.dispatchEvent(new Event('change')); }
    return !!(seismic && seismic.checked);
  })()`);
  const pendingPreview = await ui.waitEv(`(() => {
    const preview = document.getElementById('ds-preview');
    const text = preview ? preview.textContent : '';
    if (text !== 'Loading activity filters') return null;
    return {
      text: text,
      zero: text === '0 cruises would match',
      loading: true,
      sidecar: performance.getEntriesByType('resource').some(e => e.name.includes('activity_groups.json')),
      held: typeof window.__releaseSidecar === 'function'
    };
  })()`, {timeout: 10000});
  await ui.ev(`document.getElementById('ds-apply').click()`);
  const pendingApply = await ui.waitEv(`(() => {
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (status !== 'Loading dataset filters') return null;
    return {
      status: status,
      empty: status === 'No cruise tracks match these filters.' || status === '0 cruises matched',
      activity: new URL(location.href).searchParams.get('dsActivity')
    };
  })()`, {timeout: 10000});
  await ui.ev(`(() => {
    if (typeof window.__releaseSidecar === 'function') window.__releaseSidecar();
    return true;
  })()`);
  const loadedApply = await ui.waitEv(`(() => {
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!/cruises? matched/.test(status) || status === '0 cruises matched') return null;
    return status;
  })()`, {timeout: 15000});
  ok('an activity preview waits for the sidecar instead of reporting zero matches',
    pendingPreview && pendingPreview.loading && pendingPreview.zero === false && pendingPreview.sidecar === false
      && pendingPreview.held && pendingApply && pendingApply.empty === false && pendingApply.activity === 'seismic'
      && typeof loadedApply === 'string' && /cruises? matched/.test(loadedApply),
    JSON.stringify({pendingPreview: pendingPreview, pendingApply: pendingApply, loadedApply: loadedApply}));
  await ui.ev(`document.getElementById('ds-clear').click()`);
  await ui.ev(`document.getElementById('ds-trigger').click()`);
  await ui.waitEv(`(() => {
    const preview = document.getElementById('ds-preview');
    const ctd = document.getElementById('ds-num-ctd');
    const archive = document.getElementById('ds-num-bco-dmo');
    const chooser = document.getElementById('ds-chooser');
    const text = preview ? preview.textContent : '';
    if (!chooser || chooser.hidden || !ctd || !ctd.textContent || !archive || !archive.textContent) return null;
    if (!/cruises? would match/.test(text)) return null;
    return true;
  })()`, {timeout: 15000});

  const countBefore = await ui.ev(`(() => {
    const more = document.getElementById('ds-more-types');
    const archive = document.getElementById('ds-choice-bco-dmo');
    const device = document.getElementById('ds-choice-ctd');
    if (more) more.open = true;
    if (archive && archive.focus) archive.focus();
    return {
      ctd: (document.getElementById('ds-num-ctd') || {}).textContent || '',
      archive: (document.getElementById('ds-num-bco-dmo') || {}).textContent || '',
      moreOpen: !!(more && more.open),
      focus: document.activeElement && document.activeElement.id
    };
  })()`);
  await ui.ev(`(() => {
    const archive = document.getElementById('ds-choice-bco-dmo');
    archive.checked = true;
    archive.dispatchEvent(new Event('change'));
    if (archive.focus) archive.focus();
    return true;
  })()`);
  const countAfterArchive = await ui.waitEv(`(() => {
    const ctd = (document.getElementById('ds-num-ctd') || {}).textContent || '';
    const before = ${JSON.stringify(countBefore && countBefore.ctd || '')};
    if (!ctd || ctd === before) return null;
    const more = document.getElementById('ds-more-types');
    return {
      ctd: ctd,
      archive: (document.getElementById('ds-num-bco-dmo') || {}).textContent || '',
      moreOpen: !!(more && more.open),
      focus: document.activeElement && document.activeElement.id,
      chooserOpen: !!(document.getElementById('ds-chooser') && !document.getElementById('ds-chooser').hidden)
    };
  })()`, {timeout: 10000});
  await ui.ev(`(() => {
    const device = document.getElementById('ds-choice-ctd');
    if (device && device.focus) device.focus();
    device.checked = true;
    device.dispatchEvent(new Event('change'));
    if (device.focus) device.focus();
    return true;
  })()`);
  const countAfterDevice = await ui.waitEv(`(() => {
    const archive = (document.getElementById('ds-num-bco-dmo') || {}).textContent || '';
    const before = ${JSON.stringify(countAfterArchive && countAfterArchive.archive || countBefore && countBefore.archive || '')};
    if (!archive || archive === before) return null;
    const more = document.getElementById('ds-more-types');
    return {
      ctd: (document.getElementById('ds-num-ctd') || {}).textContent || '',
      archive: archive,
      moreOpen: !!(more && more.open),
      focus: document.activeElement && document.activeElement.id,
      chooserOpen: !!(document.getElementById('ds-chooser') && !document.getElementById('ds-chooser').hidden)
    };
  })()`, {timeout: 10000});
  ok('toggling a draft choice refreshes dependent counts without rebuilding the chooser',
    countBefore && countBefore.ctd && countBefore.archive && countBefore.moreOpen
      && countAfterArchive && countAfterArchive.ctd !== countBefore.ctd && countAfterArchive.moreOpen
      && countAfterArchive.focus === 'ds-choice-bco-dmo' && countAfterArchive.chooserOpen
      && countAfterDevice && countAfterDevice.archive !== countAfterArchive.archive && countAfterDevice.moreOpen
      && countAfterDevice.focus === 'ds-choice-ctd' && countAfterDevice.chooserOpen,
    JSON.stringify({countBefore: countBefore, countAfterArchive: countAfterArchive, countAfterDevice: countAfterDevice}));
  await ui.ev(`document.getElementById('ds-cancel').click()`);

  await ui.nav('/vessel.html?id=MV-0112', 800);
  await ui.waitEv(`document.getElementById('ds-trigger') && window.RV_VESSEL_TRACKS && RV_VESSEL_TRACKS.tracksReady && RV_VESSEL_TRACKS.byId && RV_VESSEL_TRACKS.byId.size > 10`, {timeout: 20000});
  await ui.ev(`(() => {
    const orig = window.fetch.bind(window);
    window.__failSidecar = null;
    window.fetch = (input, init) => {
      const url = String(input && input.url || input || '');
      if (url.includes('activity_groups.json')) {
        return new Promise((resolve, reject) => {
          window.__failSidecar = () => reject(new Error('sidecar'));
        });
      }
      return orig(input, init);
    };
    return true;
  })()`);
  await ui.ev(`document.getElementById('ds-trigger').click()`);
  await ui.waitEv(`(() => {
    const preview = document.getElementById('ds-preview');
    const tk = window.RV_VESSEL_TRACKS;
    const text = preview ? preview.textContent : '';
    if (!document.getElementById('ds-choice-seismic') || !tk || !tk.tracksReady) return null;
    if (!/cruises? would match/.test(text) || typeof window.__failSidecar !== 'function') return null;
    return text;
  })()`, {timeout: 15000});
  await ui.ev(`(() => {
    const seismic = document.getElementById('ds-choice-seismic');
    if (seismic) { seismic.checked = true; seismic.dispatchEvent(new Event('change')); }
    return !!(seismic && seismic.checked);
  })()`);
  await ui.waitEv(`document.getElementById('ds-preview') && document.getElementById('ds-preview').textContent === 'Loading activity filters' ? true : null`, {timeout: 10000});
  await ui.ev(`(() => {
    if (typeof window.__failSidecar === 'function') window.__failSidecar();
    return true;
  })()`);
  const failedPreview = await ui.waitEv(`(() => {
    const preview = document.getElementById('ds-preview');
    const text = preview ? preview.textContent : '';
    if (text !== 'Activity choices unavailable') return null;
    return {
      text: text,
      zero: text === '0 cruises would match',
      match: /cruises? would match/.test(text)
    };
  })()`, {timeout: 10000});
  ok('a failed activity sidecar does not report zero preview matches',
    failedPreview && failedPreview.zero === false && failedPreview.match === false
      && failedPreview.text === 'Activity choices unavailable',
    JSON.stringify(failedPreview));
  await ui.ev(`document.getElementById('ds-cancel').click()`);

  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsDevice=ctd', 800);
  const cruiseLink = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    const link = [...document.querySelectorAll('#r2r-cr a[data-cruise-open]')].find(a => {
      const row = a.closest('tr');
      return row && !row.hidden && a.getAttribute('data-cruise-open');
    });
    return link ? link.getAttribute('data-cruise-open') : null;
  })()`, {timeout: 20000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open=${JSON.stringify(cruiseLink)}]').click()`);
  const openedFiltered = await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const heading = document.getElementById('rv-cruise-heading');
    const want = ${JSON.stringify(cruiseLink)};
    if (!panel || panel.hidden || !heading || heading.textContent !== want || panel.getAttribute('aria-busy') !== 'false') return null;
    return {
      cruise: new URL(location.href).searchParams.get('cruise'),
      pushed: !!(history.state && history.state.rvPushed),
      device: new URL(location.href).searchParams.get('dsDevice')
    };
  })()`, {timeout: 20000});
  await ui.ev(`document.querySelector('#rv-cruise-record [data-cruise-close]').click()`);
  const closedFiltered = await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    if (!panel || !panel.hidden) return null;
    const url = new URL(location.href);
    if (url.searchParams.get('cruise')) return null;
    return {device: url.searchParams.get('dsDevice'), path: location.pathname};
  })()`, {timeout: 15000});
  await ui.ev(`history.forward()`);
  const forwarded = await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const heading = document.getElementById('rv-cruise-heading');
    const want = ${JSON.stringify(cruiseLink)};
    if (!panel || panel.hidden || !heading || heading.textContent !== want || panel.getAttribute('aria-busy') !== 'false') return null;
    return {
      cruise: new URL(location.href).searchParams.get('cruise'),
      pushed: !!(history.state && history.state.rvPushed)
    };
  })()`, {timeout: 20000});
  await ui.ev(`document.querySelector('#rv-cruise-record [data-cruise-close]').click()`);
  const closedAgain = await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    if (!panel || !panel.hidden) return null;
    const url = new URL(location.href);
    if (url.searchParams.get('cruise') || !/vessel\\.html$/.test(location.pathname)) return null;
    return {device: url.searchParams.get('dsDevice'), path: location.pathname};
  })()`, {timeout: 15000});
  await ui.ev(`history.forward()`);
  const forwardAgain = await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const heading = document.getElementById('rv-cruise-heading');
    const want = ${JSON.stringify(cruiseLink)};
    if (!panel || panel.hidden || !heading || heading.textContent !== want) return null;
    return new URL(location.href).searchParams.get('cruise');
  })()`, {timeout: 15000});
  await ui.ev(`history.back()`);
  const backToList = await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    if (!panel || !panel.hidden) return null;
    const url = new URL(location.href);
    if (url.searchParams.get('cruise')) return null;
    return {device: url.searchParams.get('dsDevice'), path: location.pathname};
  })()`, {timeout: 15000});
  ok('closing a forwarded dataset cruise returns to the list entry',
    typeof cruiseLink === 'string' && openedFiltered && openedFiltered.cruise === cruiseLink && openedFiltered.pushed && openedFiltered.device === 'ctd'
      && closedFiltered && closedFiltered.device === 'ctd' && /vessel\.html$/.test(closedFiltered.path)
      && forwarded && forwarded.cruise === cruiseLink && forwarded.pushed
      && closedAgain && closedAgain.device === 'ctd' && /vessel\.html$/.test(closedAgain.path)
      && forwardAgain === cruiseLink
      && backToList && backToList.device === 'ctd' && /vessel\.html$/.test(backToList.path),
    JSON.stringify({cruiseLink: cruiseLink, openedFiltered: openedFiltered, closedFiltered: closedFiltered, forwarded: forwarded, closedAgain: closedAgain, forwardAgain: forwardAgain, backToList: backToList}));

  await ui.nav('/vessel.html?id=MV-0112&year=oops&type=op_science&dsV=1&dsDevice=ctd', 600);
  const blockedYear = await ui.waitEv(`(() => {
    const btn = document.getElementById('ds-clear-year');
    const typeEl = document.getElementById('r2rtype');
    const tk = window.RV_VESSEL_TRACKS;
    if (!btn || !typeEl || !tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (![...typeEl.options].some(o => o.value === 'op_science')) return null;
    return {type: typeEl.value || '', trackType: tk.t || '', year: new URL(location.href).searchParams.get('year') || ''};
  })()`, {timeout: 20000});
  await ui.ev(`document.getElementById('ds-clear-year').click()`);
  const restoredType = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const typeEl = document.getElementById('r2rtype');
    const url = new URL(location.href);
    if (!tk || !typeEl || tk.t !== 'op_science' || typeEl.value !== 'op_science') return null;
    if (url.searchParams.get('type') !== 'op_science' || url.searchParams.has('year') || url.searchParams.get('dsDevice') !== 'ctd') return null;
    let scienceKept = 0, other = 0, otherKept = 0;
    tk.byId.forEach(f => {
      const kind = f.properties && f.properties.type;
      const keep = typeof tk.datasetKeep === 'function' && tk.datasetKeep(f);
      if (kind === 'op_science') { if (keep) scienceKept += 1; }
      else { other += 1; if (keep) otherKept += 1; }
    });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!scienceKept || status.indexOf(String(scienceKept)) < 0) return null;
    return {scienceKept: scienceKept, other: other, otherKept: otherKept, status: status, year: (document.getElementById('r2ryr') || {}).value || ''};
  })()`, {timeout: 15000});
  ok('Clear year restores the remaining science type',
    blockedYear && blockedYear.type === 'op_science' && blockedYear.year === 'oops'
      && restoredType && restoredType.scienceKept > 0 && restoredType.other > 0 && restoredType.otherKept === 0 && restoredType.year === '',
    JSON.stringify({blockedYear: blockedYear, restoredType: restoredType}));

  await ui.nav('/vessel.html?id=MV-0112&year=2024&type=nope%2Fbad&dsV=1&dsDevice=ctd', 600);
  const blockedType = await ui.waitEv(`(() => {
    const btn = document.getElementById('ds-clear-type');
    const yearEl = document.getElementById('r2ryr');
    const tk = window.RV_VESSEL_TRACKS;
    if (!btn || !yearEl || !tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (![...yearEl.options].some(o => o.value === '2024')) return null;
    return {year: yearEl.value || '', trackYear: tk.y || '', type: new URL(location.href).searchParams.get('type') || ''};
  })()`, {timeout: 20000});
  await ui.ev(`document.getElementById('ds-clear-type').click()`);
  const restoredYear = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const url = new URL(location.href);
    if (!tk || !yearEl || tk.y !== '2024' || yearEl.value !== '2024') return null;
    if (url.searchParams.get('year') !== '2024' || url.searchParams.has('type') || url.searchParams.get('dsDevice') !== 'ctd') return null;
    let yearKept = 0, other = 0, otherKept = 0;
    tk.byId.forEach(f => {
      const y = String(f.properties && f.properties.year || '');
      const keep = typeof tk.datasetKeep === 'function' && tk.datasetKeep(f);
      if (y === '2024') { if (keep) yearKept += 1; }
      else { other += 1; if (keep) otherKept += 1; }
    });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!yearKept || status.indexOf(String(yearKept)) < 0) return null;
    return {yearKept: yearKept, other: other, otherKept: otherKept, status: status};
  })()`, {timeout: 15000});
  ok('Clear type restores the remaining 2024 year',
    blockedType && blockedType.year === '2024' && blockedType.type === 'nope/bad'
      && restoredYear && restoredYear.yearKept > 0 && restoredYear.other > 0 && restoredYear.otherKept === 0,
    JSON.stringify({blockedType: blockedType, restoredYear: restoredYear}));

  await ui.send('Network.setBlockedURLs', {urls: ['*tracks_MV-0112.js*']});
  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsDevice=ctd', 500);
  const failedTracks = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || !tk.tracksFailed) return null;
    const text = document.body.innerText || '';
    if (!text.includes('Dataset filters unavailable')) return null;
    const trigger = document.getElementById('ds-trigger');
    if (trigger && trigger.getAttribute('aria-expanded') !== 'true') trigger.click();
    const num = document.getElementById('ds-num-ctd');
    return {
      ready: !!tk.tracksReady,
      failed: !!tk.tracksFailed,
      none: text.includes('No cruise tracks match these filters'),
      status: (document.getElementById('ds-status') || {}).textContent || '',
      count: num ? num.textContent : ''
    };
  })()`, {timeout: 20000});
  await ui.send('Network.setBlockedURLs', {urls: []});
  ok('a failed track load does not report zero matching cruises',
    failedTracks && failedTracks.failed === true && failedTracks.ready === false && failedTracks.none === false
      && failedTracks.status === 'Dataset filters unavailable' && failedTracks.count !== '0 cruises',
    JSON.stringify(failedTracks));

  await ui.send('Network.setBlockedURLs', {urls: ['*tracks_MV-0527.js*']});
  await ui.nav('/vessel.html?id=MV-0527', 500);
  const supplementalOnly = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || !tk.tracksFailed || !tk.tracksReady || !tk.byId || !tk.byId.size) return null;
    const shown = (document.getElementById('maptools') || document.body).innerText || '';
    return {failed: !!tk.tracksFailed, ready: !!tk.tracksReady, tracks: tk.byId.size, shown: shown};
  })()`, {timeout: 20000});
  await ui.nav('/vessel.html?id=MV-0527&dsV=1&dsDevice=ctd', 500);
  const partialTracks = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || !tk.tracksFailed || !tk.byId || !tk.byId.size) return null;
    const text = document.body.innerText || '';
    if (!text.includes('Dataset filters unavailable')) return null;
    return {
      failed: !!tk.tracksFailed,
      ready: !!tk.tracksReady,
      tracks: tk.byId.size,
      none: text.includes('No cruise tracks match these filters'),
      status: (document.getElementById('ds-status') || {}).textContent || ''
    };
  })()`, {timeout: 20000});
  await ui.send('Network.setBlockedURLs', {urls: []});
  ok('a failed primary track load stays unavailable when supplemental tracks arrive',
    supplementalOnly && supplementalOnly.failed && supplementalOnly.ready && supplementalOnly.tracks > 0
      && partialTracks && partialTracks.failed && partialTracks.tracks > 0 && partialTracks.none === false
      && partialTracks.status === 'Dataset filters unavailable',
    JSON.stringify({supplementalOnly: supplementalOnly, partialTracks: partialTracks}));

  await ui.send('Network.setBlockedURLs', {urls: ['*tracks_MV-0112.js*']});
  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsDevice=ctd', 500);
  const retryBlocked = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const btn = document.getElementById('ds-retry-index');
    if (!tk || !tk.tracksFailed || !btn) return null;
    const text = document.body.innerText || '';
    if (!text.includes('Dataset filters unavailable')) return null;
    return {failed: true, retry: true, status: (document.getElementById('ds-status') || {}).textContent || ''};
  })()`, {timeout: 20000});
  await ui.ev(`document.getElementById('ds-retry-index').click()`);
  const retryStillFailed = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const text = document.body.innerText || '';
    if (!tk || !tk.tracksFailed || !text.includes('Dataset filters unavailable')) return null;
    if (text.includes('No cruise tracks match these filters')) return null;
    return {failed: !!tk.tracksFailed, status: (document.getElementById('ds-status') || {}).textContent || ''};
  })()`, {timeout: 15000});
  await ui.send('Network.setBlockedURLs', {urls: []});
  await ui.ev(`document.getElementById('ds-retry-index').click()`);
  const retryRecovered = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const text = document.body.innerText || '';
    if (!tk || tk.tracksFailed || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (text.includes('Dataset filters unavailable') || tk.datasetBlock) return null;
    let kept = 0;
    tk.byId.forEach(f => { if (typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) kept += 1; });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!kept || status.indexOf(String(kept)) < 0) return null;
    return {failed: !!tk.tracksFailed, kept: kept, status: status, device: new URL(location.href).searchParams.get('dsDevice')};
  })()`, {timeout: 20000});
  ok('Retry reloads a failed track file and restores dataset filtering',
    retryBlocked && retryBlocked.failed && retryStillFailed && retryStillFailed.failed
      && retryRecovered && retryRecovered.failed === false && retryRecovered.kept > 0 && retryRecovered.device === 'ctd',
    JSON.stringify({retryBlocked: retryBlocked, retryStillFailed: retryStillFailed, retryRecovered: retryRecovered}));

  await ui.send('Network.setBlockedURLs', {urls: ['*tracks_MV-0112.js*']});
  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsActivity=seismic', 400);
  const activityRetryBlocked = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const btn = document.getElementById('ds-retry-activity');
    if (!tk || !tk.tracksFailed || !btn) return null;
    const text = document.body.innerText || '';
    if (!text.includes('Activity filters unavailable') && !text.includes('Dataset filters unavailable')) return null;
    return {failed: true, retry: true, status: (document.getElementById('ds-status') || {}).textContent || ''};
  })()`, {timeout: 20000});
  await ui.send('Network.setBlockedURLs', {urls: []});
  await ui.ev(`(() => {
    const btn = document.getElementById('ds-retry-activity') || document.getElementById('ds-retry-index');
    if (btn) btn.click();
    return !!btn;
  })()`);
  const activityRetryRecovered = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const text = document.body.innerText || '';
    if (!tk || tk.tracksFailed || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (text.includes('Dataset filters unavailable') || text.includes('Activity filters unavailable') || tk.datasetBlock) return null;
    let kept = 0;
    tk.byId.forEach(f => { if (typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) kept += 1; });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!kept) return null;
    return {failed: !!tk.tracksFailed, kept: kept, status: status, activity: new URL(location.href).searchParams.get('dsActivity')};
  })()`, {timeout: 20000});
  ok('Retry activities reloads a failed track file when an activity filter is active',
    activityRetryBlocked && activityRetryBlocked.failed
      && activityRetryRecovered && activityRetryRecovered.failed === false && activityRetryRecovered.kept > 0
      && activityRetryRecovered.activity === 'seismic',
    JSON.stringify({activityRetryBlocked: activityRetryBlocked, activityRetryRecovered: activityRetryRecovered}));

  await ui.nav('/vessel.html?id=MV-0178&dsV=1&dsActivity=seismic', 800);
  const guardActivity = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const text = document.body.innerText || '';
    if (!tk || !tk.tracksReady || !tk.byId || !tk.byId.size) return null;
    if (!text.includes('Dataset filters unavailable') || !document.getElementById('ds-clear-guard')) return null;
    if (tk.datasetBlock !== true) return null;
    return {
      blocked: tk.datasetBlock === true,
      activity: new URL(location.href).searchParams.get('dsActivity'),
      sidecar: performance.getEntriesByType('resource').some(e => e.name.includes('activity_groups.json'))
    };
  })()`, {timeout: 20000});
  ok('a non-fleet vessel blocks an activity link and does not load another sidecar',
    guardActivity && guardActivity.blocked && guardActivity.activity === 'seismic' && guardActivity.sidecar === false,
    JSON.stringify(guardActivity));

  await ui.nav('/vessel.html?id=MV-0178&dsV=1&dsDevice=ctd', 800);
  const guardOn = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const text = document.body.innerText || '';
    if (!tk || !tk.tracksReady || !tk.byId || !tk.byId.size) return null;
    if (!text.includes('Dataset filters unavailable') || !document.getElementById('ds-clear-guard')) return null;
    if (tk.datasetBlock !== true) return null;
    const shown = (document.getElementById('maptools') || document.body).innerText || '';
    return {
      blocked: tk.datasetBlock === true,
      device: new URL(location.href).searchParams.get('dsDevice'),
      zero: /(?:^|\\s)0 of \\d+ tracks/.test(shown) || shown.includes('0 of ')
    };
  })()`, {timeout: 20000});
  await ui.ev(`document.getElementById('ds-clear-guard').click()`);
  const guardCleared = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const text = document.body.innerText || '';
    const url = new URL(location.href);
    if (!tk || url.searchParams.has('dsDevice') || url.searchParams.has('dsV')) return null;
    if (text.includes('Dataset filters unavailable') || tk.datasetBlock) return null;
    return {blocked: !!tk.datasetBlock, device: url.searchParams.get('dsDevice')};
  })()`, {timeout: 15000});
  await ui.ev(`history.back()`);
  const guardBack = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const text = document.body.innerText || '';
    const url = new URL(location.href);
    if (!tk || url.searchParams.get('dsDevice') !== 'ctd' || url.searchParams.get('dsV') !== '1') return null;
    if (!text.includes('Dataset filters unavailable') || tk.datasetBlock !== true) return null;
    return {blocked: tk.datasetBlock === true, device: url.searchParams.get('dsDevice'), guard: true};
  })()`, {timeout: 15000});
  await ui.ev(`history.forward()`);
  const guardForward = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const text = document.body.innerText || '';
    const url = new URL(location.href);
    if (!tk || url.searchParams.has('dsDevice') || url.searchParams.has('dsV')) return null;
    if (text.includes('Dataset filters unavailable') || tk.datasetBlock) return null;
    return {blocked: !!tk.datasetBlock, device: url.searchParams.get('dsDevice')};
  })()`, {timeout: 15000});
  ok('Back restores the non-pilot dataset guard after Clear datasets',
    guardOn && guardOn.blocked && guardOn.device === 'ctd' && guardOn.zero
      && guardCleared && guardCleared.blocked === false
      && guardBack && guardBack.blocked && guardBack.device === 'ctd' && guardBack.guard
      && guardForward && guardForward.blocked === false,
    JSON.stringify({guardOn: guardOn, guardCleared: guardCleared, guardBack: guardBack, guardForward: guardForward}));

  await ui.nav('/vessel.html?id=MV-0112', 800);
  const openCruiseId = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || !tk.tracksReady || !document.getElementById('ds-trigger')) return null;
    const link = document.querySelector('#r2r-cr a[data-cruise-open]');
    return link ? link.getAttribute('data-cruise-open') : null;
  })()`, {timeout: 20000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open=${JSON.stringify(openCruiseId)}]').click()`);
  const cruiseOpen = await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const heading = document.getElementById('rv-cruise-heading');
    const want = ${JSON.stringify(openCruiseId)};
    if (!panel || panel.hidden || !heading || heading.textContent !== want || panel.getAttribute('aria-busy') !== 'false') return null;
    return {cruise: new URL(location.href).searchParams.get('cruise'), pushed: !!(history.state && history.state.rvPushed)};
  })()`, {timeout: 20000});
  await ui.ev(`(() => {
    document.getElementById('ds-trigger').click();
    const ctd = document.getElementById('ds-choice-ctd');
    if (ctd) { ctd.checked = true; ctd.dispatchEvent(new Event('change')); }
    const apply = document.getElementById('ds-apply');
    if (apply) apply.click();
    return true;
  })()`);
  const filteredOpen = await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const url = new URL(location.href);
    const want = ${JSON.stringify(openCruiseId)};
    if (!panel || panel.hidden || url.searchParams.get('cruise') !== want || url.searchParams.get('dsDevice') !== 'ctd') return null;
    return {cruise: url.searchParams.get('cruise'), device: url.searchParams.get('dsDevice'), pushed: !!(history.state && history.state.rvPushed)};
  })()`, {timeout: 15000});
  await ui.ev(`document.querySelector('#rv-cruise-record [data-cruise-close]').click()`);
  const closedAfterFilter = await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const url = new URL(location.href);
    if (!panel || !panel.hidden || url.searchParams.get('cruise')) return null;
    if (url.searchParams.get('dsDevice') !== 'ctd') return null;
    return {hidden: true, cruise: url.searchParams.get('cruise'), device: url.searchParams.get('dsDevice'), path: location.pathname};
  })()`, {timeout: 15000});
  ok('Close dismisses a cruise after a dataset change while it is open',
    typeof openCruiseId === 'string' && cruiseOpen && cruiseOpen.cruise === openCruiseId && cruiseOpen.pushed
      && filteredOpen && filteredOpen.cruise === openCruiseId && filteredOpen.device === 'ctd' && filteredOpen.pushed === false
      && closedAfterFilter && closedAfterFilter.hidden && closedAfterFilter.cruise == null && closedAfterFilter.device === 'ctd'
      && /vessel\.html$/.test(closedAfterFilter.path),
    JSON.stringify({openCruiseId: openCruiseId, cruiseOpen: cruiseOpen, filteredOpen: filteredOpen, closedAfterFilter: closedAfterFilter}));

  await ui.nav('/vessel.html?id=MV-0112', 800);
  const freshVisit = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const shown = (document.getElementById('maptools') || document.body).innerText || '';
    if (!tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10 || !yearEl || !document.getElementById('ds-trigger')) return null;
    const tracks = shown.match(/(\\d+) of (\\d+) tracks/);
    if (!tracks) return null;
    return {
      year: yearEl.value || '',
      trackYear: tk.y || '',
      shown: Number(tracks[1]),
      total: Number(tracks[2]),
      device: new URL(location.href).searchParams.get('dsDevice'),
      yearParam: new URL(location.href).searchParams.get('year'),
      stateNull: history.state == null
    };
  })()`, {timeout: 20000});
  await ui.ev(`(() => {
    document.getElementById('ds-trigger').click();
    const ctd = document.getElementById('ds-choice-ctd');
    if (ctd) { ctd.checked = true; ctd.dispatchEvent(new Event('change')); }
    const apply = document.getElementById('ds-apply');
    if (apply) apply.click();
    return true;
  })()`);
  const ctdOnly = await ui.waitEv(`(() => {
    const url = new URL(location.href);
    const tk = window.RV_VESSEL_TRACKS;
    if (!tk || url.searchParams.get('dsDevice') !== 'ctd' || url.searchParams.get('dsV') !== '1') return null;
    return {device: url.searchParams.get('dsDevice'), year: url.searchParams.get('year'), saved: history.state && history.state.rvFilters};
  })()`, {timeout: 15000});
  const yearPick = await ui.ev(`(() => {
    const yearEl = document.getElementById('r2ryr');
    const tk = window.RV_VESSEL_TRACKS;
    if (!yearEl || !tk || !tk.byId) return '';
    const years = {};
    tk.byId.forEach(f => {
      if (typeof tk.datasetKeep === 'function' && !tk.datasetKeep(f)) return;
      const y = String(f.properties && f.properties.year || '');
      if (/^\\d{4}$/.test(y) && [...yearEl.options].some(o => o.value === y)) years[y] = (years[y] || 0) + 1;
    });
    const pick = Object.keys(years).sort()[0] || '';
    if (!pick) return '';
    yearEl.value = pick;
    yearEl.dispatchEvent(new Event('input', {bubbles: true}));
    return pick;
  })()`);
  const yearOn = await ui.waitEv(`(() => {
    const want = ${JSON.stringify(yearPick || '')};
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const url = new URL(location.href);
    const shown = (document.getElementById('maptools') || document.body).innerText || '';
    const tracks = shown.match(/(\\d+) of (\\d+) tracks/);
    if (!want || !tk || !yearEl || !tracks) return null;
    if (yearEl.value !== want || tk.y !== want || url.searchParams.get('year') !== want || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if (Number(tracks[1]) >= ${JSON.stringify(freshVisit && freshVisit.shown || 0)}) return null;
    return {year: yearEl.value, trackYear: tk.y, shown: Number(tracks[1]), yearParam: url.searchParams.get('year'), device: url.searchParams.get('dsDevice')};
  })()`, {timeout: 15000});
  await ui.ev(`history.back()`);
  const backFresh = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const url = new URL(location.href);
    const shown = (document.getElementById('maptools') || document.body).innerText || '';
    const tracks = shown.match(/(\\d+) of (\\d+) tracks/);
    if (!tk || !yearEl || !tracks) return null;
    if (url.searchParams.get('year') || url.searchParams.get('dsDevice') || url.searchParams.get('dsV')) return null;
    if (yearEl.value || tk.y) return {year: yearEl.value || '', trackYear: tk.y || '', shown: Number(tracks[1]), stuck: true};
    if (Number(tracks[1]) !== ${JSON.stringify(freshVisit && freshVisit.shown || 0)}) return null;
    return {
      year: yearEl.value || '',
      trackYear: tk.y || '',
      shown: Number(tracks[1]),
      total: Number(tracks[2]),
      device: url.searchParams.get('dsDevice'),
      yearParam: url.searchParams.get('year'),
      path: location.pathname
    };
  })()`, {timeout: 15000});
  ok('Back after CTD and a year returns the fresh visit to the unfiltered list',
    freshVisit && freshVisit.year === '' && freshVisit.trackYear === '' && freshVisit.device == null && freshVisit.yearParam == null
      && freshVisit.shown === freshVisit.total && freshVisit.stateNull
      && ctdOnly && ctdOnly.device === 'ctd' && ctdOnly.year == null
      && typeof yearPick === 'string' && yearPick
      && yearOn && yearOn.year === yearPick && yearOn.shown < freshVisit.shown
      && backFresh && backFresh.year === '' && backFresh.trackYear === '' && backFresh.shown === freshVisit.shown
      && backFresh.device == null && backFresh.yearParam == null && /vessel\.html$/.test(backFresh.path),
    JSON.stringify({freshVisit: freshVisit, ctdOnly: ctdOnly, yearPick: yearPick, yearOn: yearOn, backFresh: backFresh}));

  async function unrestrictedYearKeepsType(href) {
    await ui.nav(href, 600);
    return ui.waitEv(`(() => {
      const tk = window.RV_VESSEL_TRACKS;
      const typeEl = document.getElementById('r2rtype');
      const url = new URL(location.href);
      const text = document.body.innerText || '';
      if (!tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10 || !typeEl) return null;
      if (![...typeEl.options].some(o => o.value === 'op_science')) return null;
      if (text.includes('Check the year in this link') || tk.datasetBlock) return null;
      if (typeEl.value !== 'op_science' || tk.t !== 'op_science') return null;
      if (url.searchParams.get('type') !== 'op_science' || url.searchParams.get('dsDevice') !== 'ctd') return null;
      let scienceKept = 0, otherKept = 0;
      tk.byId.forEach(f => {
        const kind = f.properties && f.properties.type;
        const keep = typeof tk.datasetKeep === 'function' && tk.datasetKeep(f);
        if (kind === 'op_science') { if (keep) scienceKept += 1; }
        else if (keep) otherKept += 1;
      });
      const status = (document.getElementById('ds-status') || {}).textContent || '';
      if (!scienceKept || status.indexOf(String(scienceKept)) < 0) return null;
      return {
        blocked: !!tk.datasetBlock,
        type: typeEl.value,
        trackType: tk.t || '',
        year: url.searchParams.get('year'),
        scienceKept: scienceKept,
        otherKept: otherKept,
        status: status
      };
    })()`, {timeout: 20000});
  }
  const yearAll = await unrestrictedYearKeepsType('/vessel.html?id=MV-0112&year=all&type=op_science&dsV=1&dsDevice=ctd');
  ok('year=all keeps tracks open and restores the science type',
    yearAll && yearAll.blocked === false && yearAll.type === 'op_science' && yearAll.trackType === 'op_science'
      && yearAll.scienceKept > 0 && yearAll.otherKept === 0,
    JSON.stringify(yearAll));
  const yearEmpty = await unrestrictedYearKeepsType('/vessel.html?id=MV-0112&year=&type=op_science&dsV=1&dsDevice=ctd');
  ok('an empty year keeps tracks open and restores the science type',
    yearEmpty && yearEmpty.blocked === false && yearEmpty.type === 'op_science' && yearEmpty.trackType === 'op_science'
      && yearEmpty.scienceKept > 0 && yearEmpty.otherKept === 0,
    JSON.stringify(yearEmpty));

  await ui.nav('/vessel.html?id=MV-0112&type=unknown&dsV=1&dsDevice=ctd', 600);
  const blockedUnknownType = await ui.waitEv(`(() => {
    const btn = document.getElementById('ds-clear-type');
    const typeEl = document.getElementById('r2rtype');
    const tk = window.RV_VESSEL_TRACKS;
    if (!btn || !typeEl || !tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (![...typeEl.options].some(o => o.value === 'op_science')) return null;
    if (tk.datasetBlock !== true) return null;
    return {blocked: true, type: typeEl.value || '', trackType: tk.t || '', status: (document.body.innerText || '').includes('Check the type in this link')};
  })()`, {timeout: 20000});
  const recoveredType = await ui.ev(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const typeEl = document.getElementById('r2rtype');
    if (!tk || !typeEl) return {missing: true};
    let calls = 0;
    const inner = tk.apply;
    tk.apply = function () {
      calls += 1;
      if (calls > 25) throw new Error('dataset apply loop');
      return inner.apply(this, arguments);
    };
    typeEl.value = 'op_science';
    typeEl.dispatchEvent(new Event('input', {bubbles: true}));
    return {calls: calls};
  })()`);
  const typeRecovered = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const typeEl = document.getElementById('r2rtype');
    const url = new URL(location.href);
    if (!tk || !typeEl || tk.datasetBlock || tk.t !== 'op_science' || typeEl.value !== 'op_science') return null;
    if (url.searchParams.get('type') !== 'op_science' || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if ((document.body.innerText || '').includes('Check the type in this link')) return null;
    let scienceKept = 0, otherKept = 0;
    tk.byId.forEach(f => {
      const kind = f.properties && f.properties.type;
      const keep = typeof tk.datasetKeep === 'function' && tk.datasetKeep(f);
      if (kind === 'op_science') { if (keep) scienceKept += 1; }
      else if (keep) otherKept += 1;
    });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    const shown = (document.getElementById('maptools') || document.body).innerText || '';
    if (!scienceKept || status.indexOf(String(scienceKept)) < 0) return null;
    return {blocked: !!tk.datasetBlock, scienceKept: scienceKept, otherKept: otherKept, status: status, shown: shown, path: location.pathname};
  })()`, {timeout: 15000});
  ok('choosing a valid type clears a blocked dataset type without reload',
    blockedUnknownType && blockedUnknownType.blocked && blockedUnknownType.status
      && recoveredType && recoveredType.calls > 0 && recoveredType.calls <= 25
      && typeRecovered && typeRecovered.blocked === false && typeRecovered.scienceKept > 0 && typeRecovered.otherKept === 0
      && /vessel\.html$/.test(typeRecovered.path),
    JSON.stringify({blockedUnknownType: blockedUnknownType, recoveredType: recoveredType, typeRecovered: typeRecovered}));

  await ui.nav('/vessel.html?id=MV-0112&year=oops&dsV=1&dsDevice=ctd', 600);
  const blockedUnknownYear = await ui.waitEv(`(() => {
    const btn = document.getElementById('ds-clear-year');
    const yearEl = document.getElementById('r2ryr');
    const tk = window.RV_VESSEL_TRACKS;
    if (!btn || !yearEl || !tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (tk.datasetBlock !== true) return null;
    const years = [...yearEl.options].map(o => o.value).filter(v => /^\\d{4}$/.test(v));
    if (!years.length) return null;
    return {blocked: true, year: yearEl.value || '', trackYear: tk.y || '', pick: years[0], status: (document.body.innerText || '').includes('Check the year in this link')};
  })()`, {timeout: 20000});
  const recoveredYear = await ui.ev(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const pick = ${JSON.stringify(blockedUnknownYear && blockedUnknownYear.pick || '')};
    if (!tk || !yearEl || !pick) return {missing: true};
    let calls = 0;
    const inner = tk.apply;
    tk.apply = function () {
      calls += 1;
      if (calls > 25) throw new Error('dataset apply loop');
      return inner.apply(this, arguments);
    };
    yearEl.value = pick;
    yearEl.dispatchEvent(new Event('input', {bubbles: true}));
    return {calls: calls, pick: pick};
  })()`);
  const yearRecovered = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const url = new URL(location.href);
    const pick = ${JSON.stringify(blockedUnknownYear && blockedUnknownYear.pick || '')};
    if (!tk || !yearEl || !pick || tk.datasetBlock || tk.y !== pick || yearEl.value !== pick) return null;
    if (url.searchParams.get('year') !== pick || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if ((document.body.innerText || '').includes('Check the year in this link')) return null;
    let yearKept = 0, otherKept = 0;
    tk.byId.forEach(f => {
      const y = String(f.properties && f.properties.year || '');
      const keep = typeof tk.datasetKeep === 'function' && tk.datasetKeep(f);
      if (y === pick) { if (keep) yearKept += 1; }
      else if (keep) otherKept += 1;
    });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!yearKept || status.indexOf(String(yearKept)) < 0) return null;
    return {blocked: !!tk.datasetBlock, yearKept: yearKept, otherKept: otherKept, status: status, year: pick, path: location.pathname};
  })()`, {timeout: 15000});
  ok('choosing a valid year clears a blocked dataset year without reload',
    blockedUnknownYear && blockedUnknownYear.blocked && blockedUnknownYear.status
      && recoveredYear && recoveredYear.calls > 0 && recoveredYear.calls <= 25
      && yearRecovered && yearRecovered.blocked === false && yearRecovered.yearKept > 0 && yearRecovered.otherKept === 0
      && /vessel\.html$/.test(yearRecovered.path),
    JSON.stringify({blockedUnknownYear: blockedUnknownYear, recoveredYear: recoveredYear, yearRecovered: yearRecovered}));

  await ui.nav('/vessel.html?id=MV-0112&year=oops&dsV=1&dsDevice=ctd', 600);
  const blockedYearBar = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const years = {};
    tk && tk.byId && tk.byId.forEach(f => {
      const y = String(f.properties && f.properties.year || '');
      if (/^\\d{4}$/.test(y)) years[y] = (years[y] || 0) + 1;
    });
    const bar = [...document.querySelectorAll('#r2r-cr .rv-ybar')].find(b => !b.disabled && years[b.getAttribute('data-y') || ''] > 0 && ['2024', '2018', '2015'].includes(b.getAttribute('data-y')));
    if (!tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10 || !bar) return null;
    if (tk.datasetBlock !== true) return null;
    if (!(document.body.innerText || '').includes('Check the year in this link')) return null;
    return {blocked: true, pick: bar.getAttribute('data-y'), status: true};
  })()`, {timeout: 20000});
  const yearBarClick = await ui.ev(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const pick = ${JSON.stringify(blockedYearBar && blockedYearBar.pick || '')};
    const bar = pick && document.querySelector('#r2r-cr .rv-ybar[data-y="' + pick + '"]');
    if (!tk || !bar) return {missing: true};
    let calls = 0;
    const inner = tk.apply;
    tk.apply = function () {
      calls += 1;
      if (calls > 25) throw new Error('dataset apply loop');
      return inner.apply(this, arguments);
    };
    bar.click();
    return {calls: calls, pick: pick, year: new URL(location.href).searchParams.get('year')};
  })()`);
  const yearBarRecovered = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const url = new URL(location.href);
    const pick = ${JSON.stringify(blockedYearBar && blockedYearBar.pick || '')};
    if (!tk || !yearEl || !pick || tk.datasetBlock || tk.y !== pick || yearEl.value !== pick) return null;
    if (url.searchParams.get('year') !== pick || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if ((document.body.innerText || '').includes('Check the year in this link')) return null;
    let yearKept = 0, otherKept = 0;
    tk.byId.forEach(f => {
      const y = String(f.properties && f.properties.year || '');
      const keep = typeof tk.datasetKeep === 'function' && tk.datasetKeep(f);
      if (y === pick) { if (keep) yearKept += 1; }
      else if (keep) otherKept += 1;
    });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    const cards = document.querySelectorAll('#r2r-cr tbody tr').length;
    if (!yearKept || status.indexOf(String(yearKept)) < 0 || !cards) return null;
    return {blocked: !!tk.datasetBlock, yearKept: yearKept, otherKept: otherKept, status: status, cards: cards, year: pick, path: location.pathname};
  })()`, {timeout: 15000});
  ok('clicking a valid year bar clears a blocked dataset year without reload',
    blockedYearBar && blockedYearBar.blocked && blockedYearBar.status
      && yearBarClick && yearBarClick.calls > 0 && yearBarClick.calls <= 25 && yearBarClick.year === blockedYearBar.pick
      && yearBarRecovered && yearBarRecovered.blocked === false && yearBarRecovered.yearKept > 0 && yearBarRecovered.otherKept === 0
      && yearBarRecovered.cards > 0 && /vessel\.html$/.test(yearBarRecovered.path),
    JSON.stringify({blockedYearBar: blockedYearBar, yearBarClick: yearBarClick, yearBarRecovered: yearBarRecovered}));

  async function recoverBlockedYear(viaBar) {
    await ui.nav('/vessel.html?id=MV-0112&year=oops&type=op_science&dsV=1&dsDevice=ctd', 600);
    const blocked = await ui.waitEv(`(() => {
      const tk = window.RV_VESSEL_TRACKS;
      const typeEl = document.getElementById('r2rtype');
      const yearEl = document.getElementById('r2ryr');
      const bar = [...document.querySelectorAll('#r2r-cr .rv-ybar')].find(b => !b.disabled && ['2024', '2018', '2015'].includes(b.getAttribute('data-y')));
      if (!tk || !typeEl || !yearEl || !tk.tracksReady || !tk.byId || tk.byId.size < 10 || !bar) return null;
      if (tk.datasetBlock !== true || typeEl.value !== 'op_science') return null;
      if (!(document.body.innerText || '').includes('Check the year in this link')) return null;
      if (new URL(location.href).searchParams.get('type') !== 'op_science') return null;
      return {pick: bar.getAttribute('data-y'), type: typeEl.value};
    })()`, {timeout: 20000});
    const pick = blocked && blocked.pick || '';
    if (viaBar) {
      await ui.ev(`(() => {
        const bar = document.querySelector('#r2r-cr .rv-ybar[data-y="' + ${JSON.stringify(pick)} + '"]');
        if (bar) bar.click();
        return !!bar;
      })()`);
    } else {
      await ui.ev(`(() => {
        const yearEl = document.getElementById('r2ryr');
        if (!yearEl) return false;
        yearEl.value = ${JSON.stringify(pick)};
        yearEl.dispatchEvent(new Event('input', {bubbles: true}));
        return yearEl.value;
      })()`);
    }
    const recovered = await ui.waitEv(`(() => {
      const tk = window.RV_VESSEL_TRACKS;
      const yearEl = document.getElementById('r2ryr');
      const typeEl = document.getElementById('r2rtype');
      const url = new URL(location.href);
      const pick = ${JSON.stringify(pick)};
      if (!tk || !yearEl || !typeEl || !pick || tk.datasetBlock) return null;
      if (yearEl.value !== pick || typeEl.value !== 'op_science' || tk.y !== pick || tk.t !== 'op_science') return null;
      if (url.searchParams.get('year') !== pick || url.searchParams.get('type') !== 'op_science' || url.searchParams.get('dsDevice') !== 'ctd') return null;
      if ((document.body.innerText || '').includes('Check the year in this link')) return null;
      let kept = 0;
      tk.byId.forEach(f => {
        const y = String(f.properties && f.properties.year || '');
        const kind = f.properties && f.properties.type;
        if (y === pick && kind === 'op_science' && typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) kept += 1;
      });
      const status = (document.getElementById('ds-status') || {}).textContent || '';
      if (!kept) return null;
      return {year: pick, type: typeEl.value, kept: kept, status: status, urlType: url.searchParams.get('type')};
    })()`, {timeout: 15000});
    return {blocked: blocked, recovered: recovered};
  }

  const yearMenuKeepsType = await recoverBlockedYear(false);
  ok('choosing a valid year keeps the science type from a blocked year link',
    yearMenuKeepsType.blocked && yearMenuKeepsType.blocked.type === 'op_science'
      && yearMenuKeepsType.recovered && yearMenuKeepsType.recovered.type === 'op_science'
      && yearMenuKeepsType.recovered.urlType === 'op_science' && yearMenuKeepsType.recovered.kept > 0,
    JSON.stringify(yearMenuKeepsType));

  const yearBarKeepsType = await recoverBlockedYear(true);
  ok('clicking a valid year bar keeps the science type from a blocked year link',
    yearBarKeepsType.blocked && yearBarKeepsType.blocked.type === 'op_science'
      && yearBarKeepsType.recovered && yearBarKeepsType.recovered.type === 'op_science'
      && yearBarKeepsType.recovered.urlType === 'op_science' && yearBarKeepsType.recovered.kept > 0,
    JSON.stringify(yearBarKeepsType));

  await ui.nav('/vessel.html?id=MV-0112&year=2024&type=oops&dsV=1&dsDevice=ctd', 600);
  const blockedOopsType = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const typeEl = document.getElementById('r2rtype');
    if (!tk || !yearEl || !typeEl || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (tk.datasetBlock !== true || yearEl.value !== '2024') return null;
    if (!(document.body.innerText || '').includes('Check the type in this link')) return null;
    if (new URL(location.href).searchParams.get('year') !== '2024') return null;
    if (![...typeEl.options].some(o => o.value === 'op_science')) return null;
    return {year: yearEl.value, type: typeEl.value || ''};
  })()`, {timeout: 20000});
  await ui.ev(`(() => {
    const typeEl = document.getElementById('r2rtype');
    if (!typeEl) return false;
    typeEl.value = 'op_science';
    typeEl.dispatchEvent(new Event('input', {bubbles: true}));
    return typeEl.value;
  })()`);
  const typeKeepsYear = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const typeEl = document.getElementById('r2rtype');
    const url = new URL(location.href);
    if (!tk || !yearEl || !typeEl || tk.datasetBlock) return null;
    if (yearEl.value !== '2024' || typeEl.value !== 'op_science' || tk.y !== '2024' || tk.t !== 'op_science') return null;
    if (url.searchParams.get('year') !== '2024' || url.searchParams.get('type') !== 'op_science' || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if ((document.body.innerText || '').includes('Check the type in this link')) return null;
    let kept = 0;
    tk.byId.forEach(f => {
      const y = String(f.properties && f.properties.year || '');
      const kind = f.properties && f.properties.type;
      if (y === '2024' && kind === 'op_science' && typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) kept += 1;
    });
    if (!kept) return null;
    return {year: yearEl.value, type: typeEl.value, kept: kept, urlYear: url.searchParams.get('year')};
  })()`, {timeout: 15000});
  ok('choosing a valid type keeps the year from a blocked type link',
    blockedOopsType && blockedOopsType.year === '2024'
      && typeKeepsYear && typeKeepsYear.year === '2024' && typeKeepsYear.urlYear === '2024' && typeKeepsYear.kept > 0,
    JSON.stringify({blockedOopsType: blockedOopsType, typeKeepsYear: typeKeepsYear}));

  await ui.nav('/vessel.html?id=MV-0112&year=oops&dsV=1&dsDevice=ctd', 600);
  const blockedYearBack = await ui.waitEv(`(() => {
    const btn = document.getElementById('ds-clear-year');
    const yearEl = document.getElementById('r2ryr');
    const tk = window.RV_VESSEL_TRACKS;
    if (!btn || !yearEl || !tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (tk.datasetBlock !== true || !(document.body.innerText || '').includes('Check the year in this link')) return null;
    const years = [...yearEl.options].map(o => o.value).filter(v => /^\\d{4}$/.test(v));
    if (!years.length) return null;
    return {pick: years.includes('2024') ? '2024' : years[0]};
  })()`, {timeout: 20000});
  await ui.ev(`document.getElementById('ds-clear-year').click()`);
  const clearedYearBack = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const url = new URL(location.href);
    if (!tk || tk.datasetBlock || url.searchParams.has('year') || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if ((document.body.innerText || '').includes('Check the year in this link')) return null;
    return {year: url.searchParams.get('year')};
  })()`, {timeout: 15000});
  await ui.ev(`(() => {
    const yearEl = document.getElementById('r2ryr');
    const pick = ${JSON.stringify(blockedYearBack && blockedYearBack.pick || '')};
    if (!yearEl || !pick) return false;
    yearEl.value = pick;
    yearEl.dispatchEvent(new Event('input', {bubbles: true}));
    return yearEl.value;
  })()`);
  const chosenYearBack = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const url = new URL(location.href);
    const pick = ${JSON.stringify(blockedYearBack && blockedYearBack.pick || '')};
    if (!tk || !yearEl || !pick || tk.datasetBlock || yearEl.value !== pick || tk.y !== pick) return null;
    if (url.searchParams.get('year') !== pick || url.searchParams.get('dsDevice') !== 'ctd') return null;
    return {year: yearEl.value};
  })()`, {timeout: 15000});
  await ui.ev(`history.back()`);
  const restoredYearBack = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const url = new URL(location.href);
    const text = document.body.innerText || '';
    const shown = ((document.getElementById('maptools') || document.body).innerText || '').match(/(\\d+) of (\\d+) tracks/);
    if (!tk || !yearEl || url.searchParams.get('year') !== 'oops' || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if (!text.includes('Check the year in this link') || tk.datasetBlock !== true) return null;
    if (shown && Number(shown[1]) !== 0) return null;
    return {year: url.searchParams.get('year'), control: yearEl.value || '', blocked: !!tk.datasetBlock, shown: shown ? Number(shown[1]) : 0, status: true};
  })()`, {timeout: 15000});
  ok('Back restores a blocked year after Clear year and a valid year',
    blockedYearBack && clearedYearBack && chosenYearBack
      && restoredYearBack && restoredYearBack.year === 'oops' && restoredYearBack.blocked && restoredYearBack.shown === 0 && restoredYearBack.status,
    JSON.stringify({blockedYearBack: blockedYearBack, clearedYearBack: clearedYearBack, chosenYearBack: chosenYearBack, restoredYearBack: restoredYearBack}));

  await ui.nav('/vessel.html?id=MV-0112&year=2024&type=oops&dsV=1&dsDevice=ctd', 600);
  const blockedTypeBack = await ui.waitEv(`(() => {
    const btn = document.getElementById('ds-clear-type');
    const typeEl = document.getElementById('r2rtype');
    const tk = window.RV_VESSEL_TRACKS;
    if (!btn || !typeEl || !tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (tk.datasetBlock !== true || !(document.body.innerText || '').includes('Check the type in this link')) return null;
    if (![...typeEl.options].some(o => o.value === 'op_science')) return null;
    return {ready: true};
  })()`, {timeout: 20000});
  await ui.ev(`document.getElementById('ds-clear-type').click()`);
  const clearedTypeBack = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const url = new URL(location.href);
    if (!tk || tk.datasetBlock || url.searchParams.has('type') || url.searchParams.get('year') !== '2024' || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if ((document.body.innerText || '').includes('Check the type in this link')) return null;
    return {year: url.searchParams.get('year')};
  })()`, {timeout: 15000});
  await ui.ev(`(() => {
    const typeEl = document.getElementById('r2rtype');
    if (!typeEl) return false;
    typeEl.value = 'op_science';
    typeEl.dispatchEvent(new Event('input', {bubbles: true}));
    return typeEl.value;
  })()`);
  const chosenTypeBack = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const typeEl = document.getElementById('r2rtype');
    const url = new URL(location.href);
    if (!tk || !typeEl || tk.datasetBlock || typeEl.value !== 'op_science' || tk.t !== 'op_science') return null;
    if (url.searchParams.get('type') !== 'op_science' || url.searchParams.get('year') !== '2024' || url.searchParams.get('dsDevice') !== 'ctd') return null;
    return {type: typeEl.value};
  })()`, {timeout: 15000});
  await ui.ev(`history.back()`);
  const restoredTypeBack = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const typeEl = document.getElementById('r2rtype');
    const url = new URL(location.href);
    const text = document.body.innerText || '';
    const shown = ((document.getElementById('maptools') || document.body).innerText || '').match(/(\\d+) of (\\d+) tracks/);
    if (!tk || !typeEl || url.searchParams.get('type') !== 'oops' || url.searchParams.get('year') !== '2024' || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if (!text.includes('Check the type in this link') || tk.datasetBlock !== true) return null;
    if (shown && Number(shown[1]) !== 0) return null;
    return {type: url.searchParams.get('type'), year: url.searchParams.get('year'), control: typeEl.value || '', blocked: !!tk.datasetBlock, shown: shown ? Number(shown[1]) : 0, status: true};
  })()`, {timeout: 15000});
  ok('Back restores a blocked type after Clear type and a valid type',
    blockedTypeBack && clearedTypeBack && chosenTypeBack
      && restoredTypeBack && restoredTypeBack.type === 'oops' && restoredTypeBack.year === '2024' && restoredTypeBack.blocked && restoredTypeBack.shown === 0 && restoredTypeBack.status,
    JSON.stringify({blockedTypeBack: blockedTypeBack, clearedTypeBack: clearedTypeBack, chosenTypeBack: chosenTypeBack, restoredTypeBack: restoredTypeBack}));

  await ui.nav('/vessel.html?id=MV-0112&year=2023&year=2024&dsV=1&dsDevice=ctd', 600);
  const dupYearReady = await ui.waitEv(`(() => {
    const btn = document.getElementById('ds-clear-year');
    const yearEl = document.getElementById('r2ryr');
    const tk = window.RV_VESSEL_TRACKS;
    if (!btn || !yearEl || !tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (tk.datasetBlock !== true || !(document.body.innerText || '').includes('Check the year in this link')) return null;
    const years = [...yearEl.options].map(o => o.value).filter(v => v === '2023' || v === '2024');
    if (years.length < 2) return null;
    return {pick: '2024'};
  })()`, {timeout: 20000});
  await ui.ev(`(() => {
    const yearEl = document.getElementById('r2ryr');
    if (!yearEl) return false;
    yearEl.value = '2024';
    yearEl.dispatchEvent(new Event('input', {bubbles: true}));
    return yearEl.value;
  })()`);
  const dupYearPicked = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const url = new URL(location.href);
    if (!tk || tk.y !== '2024' || tk.datasetBlock !== true) return null;
    if (url.searchParams.getAll('year').join(',') !== '2023,2024') return null;
    return {trackYear: tk.y, years: url.searchParams.getAll('year')};
  })()`, {timeout: 15000});
  await ui.ev(`document.getElementById('ds-clear-year').click()`);
  const dupYearCleared = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const url = new URL(location.href);
    if (!tk || !yearEl || tk.datasetBlock || tk.y || yearEl.value) return null;
    if (url.searchParams.has('year') || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if ((document.body.innerText || '').includes('Check the year in this link')) return null;
    const keptYears = new Set();
    let kept = 0;
    tk.byId.forEach(f => {
      if (typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) {
        kept += 1;
        const y = String(f.properties && f.properties.year || '');
        if (y) keptYears.add(y);
      }
    });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!kept || keptYears.size < 2 || status.indexOf(String(kept)) < 0) return null;
    return {trackYear: tk.y || '', kept: kept, years: keptYears.size, status: status};
  })()`, {timeout: 15000});
  ok('Clear year after a duplicate year link resets the track year',
    dupYearReady && dupYearPicked && dupYearPicked.trackYear === '2024'
      && dupYearCleared && dupYearCleared.trackYear === '' && dupYearCleared.years > 1 && dupYearCleared.kept > 0,
    JSON.stringify({dupYearReady: dupYearReady, dupYearPicked: dupYearPicked, dupYearCleared: dupYearCleared}));

  await ui.nav('/vessel.html?id=MV-0112&type=op_science&type=op_transit&dsV=1&dsDevice=ctd', 600);
  const dupTypeReady = await ui.waitEv(`(() => {
    const btn = document.getElementById('ds-clear-type');
    const typeEl = document.getElementById('r2rtype');
    const tk = window.RV_VESSEL_TRACKS;
    if (!btn || !typeEl || !tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (tk.datasetBlock !== true || !(document.body.innerText || '').includes('Check the type in this link')) return null;
    if (![...typeEl.options].some(o => o.value === 'op_science')) return null;
    return {ready: true};
  })()`, {timeout: 20000});
  await ui.ev(`(() => {
    const typeEl = document.getElementById('r2rtype');
    if (!typeEl) return false;
    typeEl.value = 'op_science';
    typeEl.dispatchEvent(new Event('input', {bubbles: true}));
    return typeEl.value;
  })()`);
  const dupTypePicked = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const url = new URL(location.href);
    if (!tk || tk.t !== 'op_science' || tk.datasetBlock !== true) return null;
    if (url.searchParams.getAll('type').join(',') !== 'op_science,op_transit') return null;
    return {trackType: tk.t, types: url.searchParams.getAll('type')};
  })()`, {timeout: 15000});
  await ui.ev(`document.getElementById('ds-clear-type').click()`);
  const dupTypeCleared = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const typeEl = document.getElementById('r2rtype');
    const url = new URL(location.href);
    if (!tk || !typeEl || tk.datasetBlock || tk.t || typeEl.value) return null;
    if (url.searchParams.has('type') || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if ((document.body.innerText || '').includes('Check the type in this link')) return null;
    const keptTypes = new Set();
    let kept = 0;
    tk.byId.forEach(f => {
      if (typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) {
        kept += 1;
        const kind = f.properties && f.properties.type;
        if (kind) keptTypes.add(kind);
      }
    });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!kept || keptTypes.size < 2 || status.indexOf(String(kept)) < 0) return null;
    return {trackType: tk.t || '', kept: kept, types: keptTypes.size, status: status};
  })()`, {timeout: 15000});
  ok('Clear type after a duplicate type link resets the track type',
    dupTypeReady && dupTypePicked && dupTypePicked.trackType === 'op_science'
      && dupTypeCleared && dupTypeCleared.trackType === '' && dupTypeCleared.types > 1 && dupTypeCleared.kept > 0,
    JSON.stringify({dupTypeReady: dupTypeReady, dupTypePicked: dupTypePicked, dupTypeCleared: dupTypeCleared}));

  await ui.nav('/vessel.html?id=MV-0112&year=2023&year=2024&dsV=1&dsDevice=ctd', 600);
  const repeatClearReady = await ui.waitEv(`(() => {
    const btn = document.getElementById('ds-clear-year');
    const yearEl = document.getElementById('r2ryr');
    const tk = window.RV_VESSEL_TRACKS;
    if (!btn || !yearEl || !tk || !tk.tracksReady || !tk.byId || tk.byId.size < 10) return null;
    if (tk.datasetBlock !== true || !(document.body.innerText || '').includes('Check the year in this link')) return null;
    if (![...yearEl.options].some(o => o.value === '2024')) return null;
    return {ready: true};
  })()`, {timeout: 20000});
  await ui.ev(`(() => {
    const yearEl = document.getElementById('r2ryr');
    if (!yearEl) return false;
    yearEl.value = '2024';
    yearEl.dispatchEvent(new Event('input', {bubbles: true}));
    return yearEl.value;
  })()`);
  const repeatClearPicked = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const url = new URL(location.href);
    if (!tk || tk.y !== '2024' || tk.datasetBlock !== true) return null;
    if (url.searchParams.getAll('year').join(',') !== '2023,2024') return null;
    return {trackYear: tk.y};
  })()`, {timeout: 15000});
  await ui.ev(`document.getElementById('ds-clear-year').click()`);
  const repeatClearFirst = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const url = new URL(location.href);
    if (!tk || tk.datasetBlock || tk.y || url.searchParams.has('year')) return null;
    return {trackYear: tk.y || ''};
  })()`, {timeout: 15000});
  await ui.ev(`history.back()`);
  const repeatClearBack = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const btn = document.getElementById('ds-clear-year');
    const url = new URL(location.href);
    if (!tk || !btn || tk.datasetBlock !== true) return null;
    if (url.searchParams.getAll('year').join(',') !== '2023,2024') return null;
    if (!(document.body.innerText || '').includes('Check the year in this link')) return null;
    return {years: url.searchParams.getAll('year'), saved: history.state && history.state.rvFilters};
  })()`, {timeout: 15000});
  await ui.ev(`document.getElementById('ds-clear-year').click()`);
  const repeatClearAgain = await ui.waitEv(`(() => {
    const tk = window.RV_VESSEL_TRACKS;
    const yearEl = document.getElementById('r2ryr');
    const url = new URL(location.href);
    const saved = history.state && history.state.rvFilters;
    if (!tk || !yearEl || tk.datasetBlock || tk.y || yearEl.value) return null;
    if (url.searchParams.has('year') || url.searchParams.get('dsDevice') !== 'ctd') return null;
    if (!saved || saved.year) return null;
    if ((document.body.innerText || '').includes('Check the year in this link')) return null;
    const keptYears = new Set();
    let kept = 0;
    tk.byId.forEach(f => {
      if (typeof tk.datasetKeep === 'function' && tk.datasetKeep(f)) {
        kept += 1;
        const y = String(f.properties && f.properties.year || '');
        if (y) keptYears.add(y);
      }
    });
    const status = (document.getElementById('ds-status') || {}).textContent || '';
    if (!kept || keptYears.size < 2 || status.indexOf(String(kept)) < 0) return null;
    return {trackYear: tk.y || '', savedYear: saved.year || '', kept: kept, years: keptYears.size, status: status};
  })()`, {timeout: 15000});
  ok('Clear year after Back keeps the year cleared',
    repeatClearReady && repeatClearPicked && repeatClearFirst && repeatClearBack
      && repeatClearAgain && repeatClearAgain.trackYear === '' && repeatClearAgain.savedYear === ''
      && repeatClearAgain.years > 1 && repeatClearAgain.kept > 0,
    JSON.stringify({repeatClearReady: repeatClearReady, repeatClearPicked: repeatClearPicked, repeatClearFirst: repeatClearFirst, repeatClearBack: repeatClearBack, repeatClearAgain: repeatClearAgain}));

  await ui.nav('/vessel.html?id=MV-9999&dsV=1&dsDevice=ctd', 800);
  const unknown = await ui.waitEv(`document.body.innerText.includes('Dataset filters unavailable') || document.body.innerText.includes('Vessel not found') ? document.body.innerText.slice(0, 240) : null`, {timeout: 15000});
  ok('an unknown id is not given another vessel file', typeof unknown === 'string' && !unknown.includes('activity_groups'), unknown);

  await ui.viewport(390, 844, true);
  await ui.nav('/vessel.html?id=MV-0423', 1200);
  const phone = await ui.waitEv(`document.getElementById('ds-trigger') ? document.getElementById('ds-trigger').textContent : null`, {timeout: 20000});
  ok('Datasets stays available at a phone width', phone === 'Datasets', String(phone));
  ui.close();
}

const fails = checks.filter(c => !c.pass);
console.log(JSON.stringify(fails, null, 1));
console.log('VESSEL DATASET FILTERS SUMMARY: ' + (checks.length - fails.length) + '/' + checks.length + ' passed' + (fails.length ? '; FAILED: ' + fails.map(f => f.name).join(' | ') : ''));
process.exit(fails.length ? 1 : 0);
