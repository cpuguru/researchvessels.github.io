/* Stage 4A cruise records for the 49-vessel fleet. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const checks = [];
const ok = (name, pass, info) => checks.push({name, pass: !!pass, info: info ?? null});
const DASH = /\u2013|\u2014/;
const RELEASE = 'e62b51c0ea58dbb8';

const sandbox = {window: {}, URL, URLSearchParams, Map, Set, Promise, console};
vm.createContext(sandbox);
vm.runInContext(read('assets/cruise_records.js'), sandbox, {filename: 'assets/cruise_records.js'});
const CR = sandbox.window.RV_CRUISE_RECORDS;
ok('module exports validators without touching the page', !!CR && typeof CR.validatePart === 'function' && typeof CR.mountVessel === 'function');

const src = read('assets/cruise_records.js');
const css = read('assets/style.css');
ok('cruise record script has no innerHTML and no dash', !src.includes('innerHTML') && !DASH.test(src) && !DASH.test(css.slice(css.indexOf('Cruise record panel'))));
ok('disclaimer and limited notice are the agreed sentences',
  CR.DISCLAIMER === 'Best-effort summary drafted with AI from public archive records and checked automatically against cited sources, not independently verified by human reviewers. Please consult the linked archive records as the authoritative source.'
  && CR.LIMITED_NOTICE === 'No public cruise narrative was found in the archives. The catalog details and R2R links are still available.');

const directory = JSON.parse(read('data/cruise_summaries/index.json'));
const parsedDir = CR.validateDirectory(directory);
const published = fs.readdirSync(path.join(root, 'data/cruise_summaries')).filter(name => name !== 'index.json').sort();
ok('only the full fleet release is published', JSON.stringify(published) === JSON.stringify([RELEASE]));
ok('root pointer validates', !!parsedDir && parsedDir.release === RELEASE && parsedDir.vessels.size === 49);
const indexes = {};
let indexGzipMax = 0;
let indexGzipId = '';
for (const id of CR.PILOT) {
  const rel = path.join(root, 'data/cruise_summaries', RELEASE, id, 'index.json');
  const raw = fs.readFileSync(rel);
  const gz = zlib.gzipSync(raw, {level: 9}).length;
  if (gz > indexGzipMax) {
    indexGzipMax = gz;
    indexGzipId = id;
  }
  const parsed = CR.validateIndex(JSON.parse(raw.toString('utf8')), {vesselId: id, release: RELEASE});
  indexes[id] = parsed;
  const expected = parsedDir && parsedDir.vessels.get(id);
  ok(id + ' index validates', !!parsed && !!expected && parsed.rows.length === expected.cruise_count, parsed && parsed.rows.length);
}
ok('fleet catalog is the published directory',
  CR.PILOT.length === 49
  && JSON.stringify(CR.PILOT) === JSON.stringify([...parsedDir.vessels.keys()].sort())
  && CR.isPilot('MV-0112') && CR.isPilot('MV-0423') && CR.isPilot('MV-0113') && CR.isPilot('MV-0177') && CR.isPilot('MV-0988')
  && !CR.isPilot('MV-0178') && !CR.isPilot('MV-0013'));
const mapSrc = read('assets/map_prototype.js');
const aliasAt = mapSrc.indexOf('const CRUISE_SUMMARY_VESSEL_ALIAS');
ok('Cape Hatteras map alias is only MV-0178 to MV-0177',
  mapSrc.includes("const CRUISE_SUMMARY_VESSEL_ALIAS = { 'MV-0178': 'MV-0177' };")
  && !src.includes('MV-0178')
  && !mapSrc.includes("'MV-0113':")
  && aliasAt > 0
  && !DASH.test(mapSrc.slice(aliasAt - 220, aliasAt)));
const vesselPage = read('vessel.html');
ok('vessel page keeps new cruise record logic in the external script',
  vesselPage.includes('<script src="assets/cruise_records.js"></script>')
  && !vesselPage.includes('RV_CRUISE_RECORDS')
  && !vesselPage.includes('cruiseSummarySlot'));

let cruises = 0;
let partFiles = 0;
let partGzipMax = 0;
let partRawMax = 0;
let partGzipId = '';
let badParts = [];
for (const id of CR.PILOT) {
  const dir = path.join(root, 'data/cruise_summaries', RELEASE, id);
  const files = fs.readdirSync(dir).filter(name => /^\d{4}\.json$/.test(name)).sort();
  partFiles += files.length;
  for (const name of files) {
    const raw = fs.readFileSync(path.join(dir, name));
    const gz = zlib.gzipSync(raw, {level: 9}).length;
    if (gz > partGzipMax) {
      partGzipMax = gz;
      partGzipId = id + '/' + name;
    }
    partRawMax = Math.max(partRawMax, raw.length);
    const doc = JSON.parse(raw.toString('utf8'));
    const parsed = indexes[id] && CR.validatePart(doc, {vesselId: id, release: RELEASE, part: doc.part, rows: indexes[id].byId});
    if (!parsed) badParts.push(id + '/' + name);
    else cruises += parsed.cruises.length;
  }
}
ok('every detail part validates', badParts.length === 0, badParts.slice(0, 8).join(','));
ok('449 detail parts and 8480 cruises across the fleet', partFiles === 449 && cruises === 8480, partFiles + ' parts, ' + cruises + ' cruises');

function gzipOf(rel) {
  const raw = fs.readFileSync(path.join(root, rel));
  return {raw: raw.length, gz: zlib.gzipSync(raw, {level: 9}).length};
}
const rootSize = gzipOf('data/cruise_summaries/index.json');
ok('gzip budgets hold', rootSize.gz <= 2048 && indexGzipMax <= 65536 && partGzipMax <= 98304,
  JSON.stringify({root: rootSize, indexGzipMax, indexGzipId, partGzipMax, partGzipId, partRawMax}));

const atlIds = new Set(indexes['MV-0112'].rows.map(r => r.cruise_id));
const sharpIds = new Set(indexes['MV-0423'].rows.map(r => r.cruise_id));
const a2 = JSON.parse(read('data/r2r/links/MV-0113.json'));
const a2ids = (a2.links || []).map(row => row[0]).filter(Boolean);
const overlap = a2ids.filter(id => atlIds.has(id) || sharpIds.has(id));
ok('Atlantis II ids do not match the Atlantis index', a2ids.length >= 14 && overlap.length === 0 && indexes['MV-0113'].rows.every(row => !atlIds.has(row.cruise_id) && !sharpIds.has(row.cruise_id)), overlap.join(','));

const atlIndex = indexes['MV-0112'];
ok('schedule exact id matches a cruise row', CR.scheduleMatch('MV-0112', {entry_kind: 'cruise', r2r_cruise_id: 'AT18-04'}, atlIndex));
ok('schedule ignores a transit that carries the same cruise id', !CR.scheduleMatch('MV-0112', {entry_kind: 'transit', r2r_cruise_id: 'AT18-04', start: '2010-12-15', end: '2010-12-19'}, atlIndex));
ok('schedule ignores port, mobilization, shipyard, and standby rows',
  ['port_period', 'mobilization', 'shipyard', 'maintenance', 'standby'].every(kind => !CR.scheduleCruiseId({entry_kind: kind, r2r_cruise_id: 'AT18-04'})));
ok('schedule uses an r2r: id only when the cruise fields are absent',
  CR.scheduleCruiseId({entry_kind: 'cruise', id: 'r2r:AT53-02'}) === 'AT53-02'
  && CR.scheduleCruiseId({entry_kind: 'cruise', id: 'mfp:unols:future'}) === ''
  && CR.scheduleCruiseId({entry_kind: 'cruise', r2r_cruise_id: 'AT18-04', id: 'r2r:OTHER'}) === 'AT18-04');
ok('Atlantis II cannot match through the Atlantis index',
  !CR.scheduleMatch('MV-0112', {entry_kind: 'cruise', r2r_cruise_id: indexes['MV-0113'].rows[0].cruise_id}, atlIndex)
  && CR.isPilot('MV-0113')
  && !CR.isPilot('MV-0178'));
ok('a date overlap without a cruise id does not match',
  !CR.scheduleMatch('MV-0112', {entry_kind: 'cruise', start: '2010-12-15', end: '2010-12-19', title: 'Transit'}, atlIndex));

ok('archive URL allowlist keeps cruise pages and drops unsafe targets',
  !!CR.allowArchiveUrl('https://www.rvdata.us/search/cruise/AT18-04')
  && !!CR.allowArchiveUrl('https://doi.org/10.7284/900464')
  && !!CR.allowArchiveUrl('https://earthref.org/ERESE/projects/ALIA/')
  && !!CR.allowArchiveUrl('https://www.ngdc.noaa.gov/geosamples-api/api/cruises/name?cruise=A132-18')
  && !!CR.allowArchiveUrl('https://www.whoi.edu/science/PO/dynamite/')
  && !!CR.allowArchiveUrl('http://dla.whoi.edu/file')
  && CR.allowArchiveUrl('javascript:alert(1)') === ''
  && CR.allowArchiveUrl('https://vesselconnect.example/x') === ''
  && CR.allowArchiveUrl('https://evil.example/x') === ''
  && CR.allowArchiveUrl('http://www.rvdata.us/search/cruise/AT18-04') === ''
  && CR.allowArchiveUrl('https://www.rvdata.us/search') === '');
ok('record links keep the vessel id and the cruise hash',
  CR.recordHref('MV-0112', 'AT18-04') === 'vessel.html?id=MV-0112&cruise=AT18-04#cruises'
  && CR.recordHref('MV-0177', 'CH0109') === 'vessel.html?id=MV-0177&cruise=CH0109#cruises'
  && CR.recordHref('MV-0178', 'CH0109') === ''
  && CR.recordHref('MV-0013', 'AT18-04') === ''
  && CR.summaryHref('MV-0013', 'AT18-04') instanceof Promise);

const row = atlIndex.byId.get('AT18-04');
ok('AT18-04 is a summary in part 5', !!row && row.status === 'summary_only' && row.part_file === '0005.json' && row.fileset_count === 3, row);
const limited = atlIndex.byId.get('AT18-05');
ok('AT18-05 is a limited archive record', !!limited && limited.status === 'limited_archive_record');
const sharpLimited = indexes['MV-0423'].byId.get('HRS1506');
ok('HRS1506 keeps archived datasets on a limited record', !!sharpLimited && sharpLimited.status === 'limited_archive_record' && sharpLimited.fileset_count === 4, sharpLimited);

const tampered = JSON.parse(read('data/cruise_summaries/' + RELEASE + '/MV-0112/0005.json'));
tampered.cruises.forEach(c => { if (c.cruise_id === 'AT18-04') c.archived_datasets.pop(); });
ok('a fileset count mismatch fails closed', CR.validatePart(tampered, {vesselId: 'MV-0112', release: RELEASE, part: 5, rows: atlIndex.byId}) == null);

let protoParse = null;
let protoErr = '';
try {
  protoParse = CR.parseDatasetHref('https://researchvessels.org/vessel.html?id=MV-0112&constructor=x&toString=y&__proto__=z&valueOf=1&hasOwnProperty=1', {vesselId: 'MV-0112'});
} catch (err) { protoErr = String(err && err.message || err); }
ok('prototype query keys parse without throwing',
  !protoErr && protoParse && protoParse.state === 'ok' && protoParse.hasDatasetKey === false
    && protoParse.unrelated.some(tok => tok.name === 'constructor')
    && protoParse.unrelated.some(tok => tok.name === 'toString'),
  JSON.stringify({protoErr: protoErr, state: protoParse && protoParse.state, hasDatasetKey: protoParse && protoParse.hasDatasetKey}));
ok('prototype names are rejected as archive and activity codes',
  CR.parseDatasetHref('https://researchvessels.org/vessel.html?id=MV-0112&dsV=1&dsArchive=constructor', {vesselId: 'MV-0112'}).state === 'bad-ds'
  && CR.parseDatasetHref('https://researchvessels.org/vessel.html?id=MV-0112&dsV=1&dsDevice=toString', {vesselId: 'MV-0112'}).state === 'bad-ds'
  && CR.parseDatasetHref('https://researchvessels.org/vessel.html?id=MV-0112&dsV=1&dsActivity=toString', {vesselId: 'MV-0112'}).state === 'bad-ds');

if (process.env.BASE) {
  const {start} = await import('./lib.mjs');
  const shots = process.env.SHOTS || '';
  const ui = await start({base: process.env.BASE, shots});
  const summaryUrls = () => ui.ev(`performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.includes('/data/cruise_summaries/'))`);
  const partUrls = list => (list || []).filter(n => /\/\d{4}\.json(?:\?|$)/.test(n));

  await ui.viewport(1280, 1000, false);
  await ui.nav('/vessel.html?id=MV-0112#cruises', 800);
  const idle = await ui.waitEv(`(()=>{
    const a=document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]');
    const plain=document.querySelector('#r2r-cr tr[data-cid="AT4-03"]');
    const badge=document.querySelector('#r2r-cr tr[data-cid="AT18-05"] [data-cruise-row-badge]');
    if(!a||!plain)return null;
    return {label:a.textContent, href:a.getAttribute('href'), expanded:a.getAttribute('aria-expanded'), badge:badge?badge.textContent:'', plain:!!plain.querySelector('[data-cruise-open]'), parts:performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/cruise_summaries\\/[^/]+\\/MV-\\d+\\/\\d{4}\\.json/.test(n)).length, index:performance.getEntriesByType('resource').some(e=>e.name.includes('/MV-0112/index.json'))};
  })()`, {timeout: 25000});
  ok('Atlantis list loads the index and no detail part', idle && !idle.__err && idle.label === 'View record' && idle.expanded === 'false' && idle.parts === 0 && idle.index && idle.plain === false && idle.badge === 'Limited archive record', JSON.stringify(idle));

  await ui.nav('/vessel.html?id=MV-0112&constructor=x&toString=y', 800);
  const protoPage = await ui.waitEv(`(()=>{
    const CR=window.RV_CRUISE_RECORDS;
    const a=document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]');
    const url=new URL(location.href);
    if(!CR||typeof CR.mountVessel!=='function'||!a)return null;
    return {ready:true, constructor:url.searchParams.get('constructor'), toString:url.searchParams.get('toString'), label:a.textContent};
  })()`, {timeout: 25000});
  ok('prototype query keys leave cruise records initialized',
    protoPage && protoPage.ready && protoPage.constructor === 'x' && protoPage.toString === 'y' && protoPage.label === 'View record',
    JSON.stringify(protoPage));
  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsArchive=constructor', 800);
  const protoArchive = await ui.waitEv(`(()=>{
    const CR=window.RV_CRUISE_RECORDS;
    const text=document.body.innerText||'';
    if(!CR||typeof CR.mountVessel!=='function')return null;
    if(!text.includes('Check the dataset filters in this link'))return null;
    return {ready:true, blocked:true};
  })()`, {timeout: 20000});
  ok('an archive value of constructor stays an invalid dataset filter',
    protoArchive && protoArchive.ready && protoArchive.blocked, JSON.stringify(protoArchive));
  await ui.nav('/vessel.html?id=MV-0112&dsV=1&dsActivity=toString', 800);
  const protoActivity = await ui.waitEv(`(()=>{
    const CR=window.RV_CRUISE_RECORDS;
    const text=document.body.innerText||'';
    if(!CR||typeof CR.mountVessel!=='function')return null;
    if(!text.includes('Check the dataset filters in this link'))return null;
    return {ready:true, blocked:true};
  })()`, {timeout: 20000});
  ok('an activity value of toString stays an invalid dataset filter',
    protoActivity && protoActivity.ready && protoActivity.blocked, JSON.stringify(protoActivity));
  await ui.nav('/vessel.html?id=MV-0112#cruises', 800);
  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]')`, {timeout: 25000});
  const atlPreview = JSON.parse(read('data/schedules.json')).ships['MV-0112'] || {};
  const atlPreviewRows = [...(atlPreview.next || []), ...(atlPreview.recent || [])];
  const atlPreviewMatch = atlPreviewRows.some(row => CR.scheduleMatch('MV-0112', row, atlIndex));
  const atlCard = await ui.ev(`(()=>{
    const host=document.getElementById('rv-schedule');
    const a=host && host.querySelector('a[href*="cruise="]');
    return {hasHost:!!host, href:a ? a.getAttribute('href') : null};
  })()`);
  ok('Atlantis schedule card stays unlinked when the preview has no matching cruise record',
    atlCard && atlCard.hasHost && (atlPreviewMatch ? !!atlCard.href : !atlCard.href),
    JSON.stringify({atlPreviewMatch, atlCard, previewIds: atlPreviewRows.map(row => row.id)}));
  await ui.nav('/vessel.html?id=MV-0812#cruises', 800);
  await ui.waitEv(`document.querySelector('#rv-schedule')`, {timeout: 25000});
  const card = await ui.waitEv(`(()=>{
    const a=document.querySelector('#rv-schedule a[href*="cruise="]');
    if(!a)return null;
    return {href:a.getAttribute('href'), label:a.textContent};
  })()`, {timeout: 15000});
  ok('vessel schedule card links a pilot cruise from the external script', card && card.label === 'View cruise summary' && /^vessel\.html\?id=MV-0812&cruise=[A-Za-z0-9-]+#cruises$/.test(card.href || ''), JSON.stringify(card));
  await ui.nav('/vessel.html?id=MV-0112#cruises', 800);
  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]')`, {timeout: 25000});

  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]').click()`);
  const opened = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    if(!panel||panel.hidden)return null;
    const text=panel.innerText||'';
    if(panel.getAttribute('aria-busy')!=='false'||!text.includes('Sources and passages'))return null;
    const heading=document.getElementById('rv-cruise-heading');
    return {heading:heading?heading.textContent:'', busy:panel.getAttribute('aria-busy'), sources:true, cite:!!panel.querySelector('a[aria-label^="Source "]'), parts:performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.includes('/MV-0112/0005.json')).length, cruise:new URL(location.href).searchParams.get('cruise')};
  })()`, {timeout: 20000});
  ok('opening AT18-04 fetches one detail part', opened && opened.heading === 'AT18-04' && opened.busy === 'false' && opened.sources && opened.cite && opened.parts === 1 && opened.cruise === 'AT18-04', JSON.stringify(opened));
  if (shots) {
    await ui.ev(`document.getElementById('rv-cruise-heading')&&document.getElementById('rv-cruise-heading').scrollIntoView({block:'start'})`);
    await ui.sleep(400);
    await ui.shot('cruise_record_atlantis_desktop.png', false);
  }

  const before = await ui.ev(`performance.getEntriesByType('resource').filter(e=>e.name.includes('/MV-0112/0005.json')).length`);
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-02"]').click()`);
  const same = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    const h=document.getElementById('rv-cruise-heading');
    if(!panel||panel.hidden||!h||h.textContent!=='AT18-02'||panel.getAttribute('aria-busy')!=='false')return null;
    return performance.getEntriesByType('resource').filter(e=>e.name.includes('/MV-0112/0005.json')).length;
  })()`, {timeout: 15000});
  ok('a second cruise in the same part does not fetch again', same === before, JSON.stringify({before, same}));

  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT11-01"]').click()`);
  const other = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    const h=document.getElementById('rv-cruise-heading');
    if(!panel||panel.hidden||!h||h.textContent!=='AT11-01'||panel.getAttribute('aria-busy')!=='false')return null;
    return performance.getEntriesByType('resource').filter(e=>e.name.includes('/MV-0112/0001.json')).length;
  })()`, {timeout: 15000});
  ok('a cruise in another part fetches that part', other === 1, other);

  await ui.ev(`(()=>{const sel=document.getElementById('r2ryr'); sel.value='2024'; sel.dispatchEvent(new Event('input')); return true;})()`);
  const hidden = await ui.waitEv(`(()=>{
    const live=(document.getElementById('rv-cruise-live')||{}).textContent||'';
    const panel=document.getElementById('rv-cruise-record');
    if(!live.includes('hidden by the current filters'))return null;
    return {live, hidden:!!(panel&&panel.hidden), cruise:new URL(location.href).searchParams.get('cruise')};
  })()`, {timeout: 10000});
  ok('a year filter closes the record and explains why', hidden && hidden.hidden && hidden.cruise == null, JSON.stringify(hidden));
  await ui.ev(`(()=>{const sel=document.getElementById('r2ryr'); sel.value=''; sel.dispatchEvent(new Event('input')); return true;})()`);

  await ui.nav('/vessel.html?id=MV-0112&cruise=AT18-04#cruises', 800);
  const deep = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    const h=document.getElementById('rv-cruise-heading');
    if(!panel||panel.hidden||!h||h.textContent!=='AT18-04')return null;
    const text=panel.innerText||'';
    if(panel.getAttribute('aria-busy')!=='false'||!text.includes('Sources and passages'))return null;
    return {text:true, cruise:new URL(location.href).searchParams.get('cruise')};
  })()`, {timeout: 20000});
  ok('a shared cruise link opens that record', deep && deep.text && deep.cruise === 'AT18-04', JSON.stringify(deep));

  await ui.ev(`document.querySelector('#rv-cruise-record [data-cruise-close]').click()`);
  const closed = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    if(!panel||!panel.hidden)return null;
    return {cruise:new URL(location.href).searchParams.get('cruise')};
  })()`, {timeout: 10000});
  ok('Close on a direct link clears only the cruise param', closed && closed.cruise == null, JSON.stringify(closed));

  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]').click()`);
  await ui.waitEv(`(()=>{const p=document.getElementById('rv-cruise-record'); const h=document.getElementById('rv-cruise-heading'); if(!p||p.hidden||!h||h.textContent!=='AT18-04'||p.getAttribute('aria-busy')==='true')return null; return true;})()`, {timeout: 15000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-02"]').click()`);
  await ui.waitEv(`(()=>{const p=document.getElementById('rv-cruise-record'); const h=document.getElementById('rv-cruise-heading'); if(!p||p.hidden||!h||h.textContent!=='AT18-02'||p.getAttribute('aria-busy')==='true')return null; return true;})()`, {timeout: 15000});
  await ui.ev(`history.back()`);
  const backOne = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    const h=document.getElementById('rv-cruise-heading');
    if(!panel||panel.hidden||!h||h.textContent!=='AT18-04'||panel.getAttribute('aria-busy')!=='false')return null;
    return new URL(location.href).searchParams.get('cruise');
  })()`, {timeout: 10000});
  ok('Back restores the previous cruise record', backOne === 'AT18-04', backOne);
  await ui.ev(`history.back()`);
  const backList = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    if(!panel||!panel.hidden)return null;
    return {cruise:new URL(location.href).searchParams.get('cruise')};
  })()`, {timeout: 10000});
  ok('Back again restores the cruise list', backList && backList.cruise == null, JSON.stringify(backList));

  await ui.nav('/vessel.html?id=MV-0112#cruises', 700);
  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]')`, {timeout: 20000});
  await ui.ev(`(()=>{const sel=document.getElementById('r2ryr'); sel.value='2010'; sel.dispatchEvent(new Event('input')); return true;})()`);
  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-02"]')`, {timeout: 10000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]').click()`);
  await ui.waitEv(`(()=>{const p=document.getElementById('rv-cruise-record'); const h=document.getElementById('rv-cruise-heading'); if(!p||p.hidden||!h||h.textContent!=='AT18-04'||p.getAttribute('aria-busy')!=='false')return null; return true;})()`, {timeout: 15000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-02"]').click()`);
  await ui.waitEv(`(()=>{const p=document.getElementById('rv-cruise-record'); const h=document.getElementById('rv-cruise-heading'); if(!p||p.hidden||!h||h.textContent!=='AT18-02'||p.getAttribute('aria-busy')!=='false')return null; return true;})()`, {timeout: 15000});
  await ui.ev(`(()=>{const sel=document.getElementById('r2ryr'); sel.value='2024'; sel.dispatchEvent(new Event('input')); return true;})()`);
  await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    const live=(document.getElementById('rv-cruise-live')||{}).textContent||'';
    if(!panel||!panel.hidden||!live.includes('hidden by the current filters'))return null;
    return true;
  })()`, {timeout: 10000});
  await ui.ev(`history.back()`);
  const restored = await ui.waitEv(`(()=>{
    const year=document.getElementById('r2ryr').value;
    const cruise=new URL(location.href).searchParams.get('cruise');
    const panel=document.getElementById('rv-cruise-record');
    const h=document.getElementById('rv-cruise-heading');
    if(cruise==null && year==='2024') return {year:year, cruise:cruise, lost:true};
    if(!panel||panel.hidden||!h||h.textContent!=='AT18-04'||panel.getAttribute('aria-busy')!=='false')return null;
    return {year:year, cruise:cruise, heading:h.textContent};
  })()`, {timeout: 15000});
  ok('Back restores the saved year filter and the earlier cruise', restored && restored.year === '2010' && restored.cruise === 'AT18-04' && restored.heading === 'AT18-04', JSON.stringify(restored));

  await ui.nav('/vessel.html?id=MV-0112#cruises', 700);
  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]')`, {timeout: 20000});
  await ui.ev(`(()=>{const sel=document.getElementById('r2ryr'); sel.value='2010'; sel.dispatchEvent(new Event('input')); history.replaceState(Object.assign({}, history.state, {rvKeep:'keep-me'}), '', location.href); return true;})()`);
  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-02"]')`, {timeout: 10000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]').click()`);
  await ui.waitEv(`(()=>{const p=document.getElementById('rv-cruise-record'); const h=document.getElementById('rv-cruise-heading'); if(!p||p.hidden||!h||h.textContent!=='AT18-04'||p.getAttribute('aria-busy')!=='false')return null; return true;})()`, {timeout: 15000});
  await ui.ev(`(()=>{const sel=document.getElementById('r2ryr'); sel.value='2024'; sel.dispatchEvent(new Event('input')); return true;})()`);
  await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    const live=(document.getElementById('rv-cruise-live')||{}).textContent||'';
    if(!panel||!panel.hidden||!live.includes('hidden by the current filters'))return null;
    return true;
  })()`, {timeout: 10000});
  await ui.ev(`history.back()`);
  const listYear = await ui.waitEv(`(()=>{
    const year=document.getElementById('r2ryr').value;
    const cruise=new URL(location.href).searchParams.get('cruise');
    const panel=document.getElementById('rv-cruise-record');
    if(cruise==null && year==='2024') return {year:year, cruise:cruise, lost:true};
    if(cruise) return {year:year, cruise:cruise, stillOpen:true};
    if(!panel||!panel.hidden||year!=='2010') return null;
    return {year:year, cruise:cruise, keep:history.state&&history.state.rvKeep};
  })()`, {timeout: 10000});
  ok('Back restores the year filter saved on the list entry', listYear && listYear.year === '2010' && listYear.cruise == null && listYear.keep === 'keep-me', JSON.stringify(listYear));

  await ui.nav('/index.html', 400);
  await ui.waitEv(`/(^|\\/)index\\.html$/.test(location.pathname)`, {timeout: 10000});
  await ui.nav('/vessel.html?id=MV-0112&cruise=AT18-04#cruises', 800);
  await ui.waitEv(`(()=>{const p=document.getElementById('rv-cruise-record'); const h=document.getElementById('rv-cruise-heading'); if(!p||p.hidden||!h||h.textContent!=='AT18-04'||p.getAttribute('aria-busy')!=='false')return null; return true;})()`, {timeout: 20000});
  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-02"]')`, {timeout: 20000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-02"]').click()`);
  await ui.waitEv(`(()=>{const p=document.getElementById('rv-cruise-record'); const h=document.getElementById('rv-cruise-heading'); if(!p||p.hidden||!h||h.textContent!=='AT18-02'||p.getAttribute('aria-busy')!=='false')return null; return true;})()`, {timeout: 15000});
  await ui.ev(`history.back()`);
  await ui.waitEv(`(()=>{const p=document.getElementById('rv-cruise-record'); const h=document.getElementById('rv-cruise-heading'); if(!p||p.hidden||!h||h.textContent!=='AT18-04'||p.getAttribute('aria-busy')!=='false')return null; return true;})()`, {timeout: 15000});
  await ui.ev(`document.querySelector('#rv-cruise-record [data-cruise-close]').click()`);
  const stayed = await ui.waitEv(`(()=>{
    const path=location.pathname||'';
    if(!/vessel\\.html$/.test(path)) return {left:true, path:path};
    const panel=document.getElementById('rv-cruise-record');
    if(!panel||!panel.hidden) return null;
    return {left:false, path:path, cruise:new URL(location.href).searchParams.get('cruise')};
  })()`, {timeout: 10000});
  ok('Close after Back stays on a direct cruise entry', stayed && stayed.left === false && stayed.cruise == null, JSON.stringify(stayed));

  const filterView = `(() => {
    const yearEl = document.getElementById('r2ryr');
    const typeEl = document.getElementById('r2rtype');
    const panel = document.getElementById('rv-cruise-record');
    const heading = document.getElementById('rv-cruise-heading');
    if (!yearEl || !typeEl || !panel || panel.hidden || !heading || heading.textContent !== 'AT18-04' || panel.getAttribute('aria-busy') !== 'false') return null;
    const rows = [...document.querySelectorAll('#r2r-cr tbody tr[data-cid]')];
    const ids = rows.map(tr => tr.getAttribute('data-cid'));
    const datesOk = rows.every(tr => ((tr.children[2] && tr.children[2].textContent) || '').indexOf('2010') === 0);
    const typesOk = rows.every(tr => ((tr.children[5] && tr.children[5].textContent) || '') === 'Deadhead Transit');
    const map = window.__vesselMap;
    let tracks = '';
    if (!map || typeof map.getFilter !== 'function' || !map.getLayer || !map.getLayer('tracks')) return null;
    try { tracks = JSON.stringify(map.getFilter('tracks')); } catch (err) { tracks = ''; }
    const shownEl = [...document.querySelectorAll('#maptools span')].find(el => /^\\d+ of \\d+ tracks$/.test(el.textContent || ''));
    const shown = shownEl ? shownEl.textContent : '';
    const shownMatch = /^(\\d+) of (\\d+) tracks$/.exec(shown);
    if (!shownMatch || Number(shownMatch[1]) >= Number(shownMatch[2])) return null;
    const mapyr = document.getElementById('mapyr');
    const url = new URL(location.href);
    return {
      year: yearEl.value,
      type: typeEl.value,
      yearParam: url.searchParams.get('year'),
      typeParam: url.searchParams.get('type'),
      cruise: url.searchParams.get('cruise'),
      hash: url.hash,
      n: ids.length,
      has04: ids.indexOf('AT18-04') >= 0,
      has02: ids.indexOf('AT18-02') >= 0,
      datesOk: datesOk,
      typesOk: typesOk,
      mapyr: mapyr ? mapyr.value : '',
      tracks: tracks,
      shown: shown
    };
  })()`;
  await ui.nav('/vessel.html?id=MV-0112#cruises', 800);
  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]') && document.getElementById('r2rtype')`, {timeout: 20000});
  await ui.ev(`(() => {
    const year = document.getElementById('r2ryr');
    const type = document.getElementById('r2rtype');
    year.value = '2010';
    year.dispatchEvent(new Event('input'));
    type.value = 'transit';
    type.dispatchEvent(new Event('input'));
    return true;
  })()`);
  await ui.waitEv(`(() => {
    const ids = [...document.querySelectorAll('#r2r-cr tbody tr[data-cid]')].map(tr => tr.getAttribute('data-cid'));
    if (ids.indexOf('AT18-04') < 0 || ids.indexOf('AT18-02') >= 0) return null;
    const url = new URL(location.href);
    if (url.searchParams.get('year') !== '2010' || url.searchParams.get('type') !== 'transit') return null;
    return ids.length;
  })()`, {timeout: 10000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]').click()`);
  await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const heading = document.getElementById('rv-cruise-heading');
    const copy = document.querySelector('#rv-cruise-record [data-cruise-copy]');
    if (!panel || panel.hidden || !heading || heading.textContent !== 'AT18-04' || panel.getAttribute('aria-busy') !== 'false' || !copy) return null;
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
  const copied = await ui.waitEv(`(() => {
    const note = (document.querySelector('#rv-cruise-record [data-cruise-note]') || {}).textContent || '';
    const field = document.querySelector('#rv-cruise-record input[aria-label="Cruise record link"]');
    const url = window.__copiedCruise || (field ? field.value : '');
    if (!url || note !== 'Link copied.' && !field) return null;
    return url;
  })()`, {timeout: 10000});
  let copiedUrl = null;
  try { copiedUrl = new URL(String(copied || '')); } catch (err) { copiedUrl = null; }
  ok('Copy link keeps the active year and type',
    !!(copiedUrl
      && copiedUrl.searchParams.get('id') === 'MV-0112'
      && copiedUrl.searchParams.get('cruise') === 'AT18-04'
      && copiedUrl.searchParams.get('year') === '2010'
      && copiedUrl.searchParams.get('type') === 'transit'
      && copiedUrl.hash === '#cruises'),
    copied);
  if (copiedUrl) {
    await ui.nav(copiedUrl.pathname + copiedUrl.search + copiedUrl.hash, 800);
    const fresh = await ui.waitEv(filterView, {timeout: 30000});
    ok('a copied filter link restores the list, tracks, and cruise',
      fresh && fresh.year === '2010' && fresh.type === 'transit'
      && fresh.yearParam === '2010' && fresh.typeParam === 'transit' && fresh.cruise === 'AT18-04'
      && fresh.has04 === true && fresh.has02 === false && fresh.datesOk === true && fresh.typesOk === true
      && fresh.mapyr === '2010' && fresh.tracks.indexOf('2010') >= 0 && fresh.tracks.indexOf('transit') >= 0
      && fresh.shown.indexOf(' of ') > 0,
      JSON.stringify(fresh));
    await ui.ev(`window.__rvReloadMark=1; location.reload()`);
    const reloaded = await ui.waitEv(`window.__rvReloadMark ? null : ${filterView}`, {timeout: 30000});
    ok('reload keeps the year, type, and open cruise',
      reloaded && reloaded.year === '2010' && reloaded.type === 'transit'
      && reloaded.yearParam === '2010' && reloaded.typeParam === 'transit' && reloaded.cruise === 'AT18-04'
      && reloaded.has04 === true && reloaded.has02 === false && reloaded.mapyr === '2010'
      && reloaded.tracks.indexOf('transit') >= 0,
      JSON.stringify(reloaded));
    await ui.ev(`(() => {
      const year = document.getElementById('r2ryr');
      const type = document.getElementById('r2rtype');
      year.value = '';
      year.dispatchEvent(new Event('input'));
      type.value = '';
      type.dispatchEvent(new Event('input'));
      return true;
    })()`);
    const cleared = await ui.waitEv(`(() => {
      const url = new URL(location.href);
      const year = document.getElementById('r2ryr');
      const type = document.getElementById('r2rtype');
      const panel = document.getElementById('rv-cruise-record');
      const heading = document.getElementById('rv-cruise-heading');
      if (!year || !type || year.value || type.value) return null;
      if (!panel || panel.hidden || !heading || heading.textContent !== 'AT18-04') return null;
      return {
        year: url.searchParams.get('year'),
        type: url.searchParams.get('type'),
        cruise: url.searchParams.get('cruise'),
        mapyr: (document.getElementById('mapyr') || {}).value || ''
      };
    })()`, {timeout: 10000});
    ok('clearing filters removes year and type from the URL',
      cleared && cleared.year == null && cleared.type == null && cleared.cruise === 'AT18-04' && cleared.mapyr === '',
      JSON.stringify(cleared));
  } else {
    ok('a copied filter link restores the list, tracks, and cruise', false, copied);
    ok('reload keeps the year, type, and open cruise', false, copied);
    ok('clearing filters removes year and type from the URL', false, copied);
  }

  await ui.nav('/vessel.html?id=MV-0112&cruise=AT18-04#cruises', 800);
  await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const heading = document.getElementById('rv-cruise-heading');
    if (!panel || panel.hidden || !heading || heading.textContent !== 'AT18-04' || panel.getAttribute('aria-busy') !== 'false') return null;
    return true;
  })()`, {timeout: 20000});
  await ui.ev(`(() => {
    const url = new URL(location.href);
    url.searchParams.delete('year');
    url.searchParams.delete('type');
    history.replaceState({rvFilters:{year:'2010', type:'transit'}, rvPushed:false, rvCruise:'AT18-04'}, '', url);
    return history.state && history.state.rvFilters && history.state.rvFilters.year;
  })()`);
  await ui.ev(`window.__rvReloadMark=1; location.reload()`);
  const fromState = await ui.waitEv(`window.__rvReloadMark ? null : ${filterView}`, {timeout: 30000});
  ok('reload without filter params restores filters saved in history state',
    fromState && fromState.year === '2010' && fromState.type === 'transit'
    && fromState.yearParam === '2010' && fromState.typeParam === 'transit' && fromState.cruise === 'AT18-04'
    && fromState.has04 === true && fromState.has02 === false,
    JSON.stringify(fromState));

  await ui.nav('/vessel.html?id=MV-0112&cruise=AT18-04&year=1800&type=not-a-type#cruises', 800);
  const rejected = await ui.waitEv(`(() => {
    const year = document.getElementById('r2ryr');
    const type = document.getElementById('r2rtype');
    const panel = document.getElementById('rv-cruise-record');
    const heading = document.getElementById('rv-cruise-heading');
    if (!year || !type || !panel || panel.hidden || !heading || heading.textContent !== 'AT18-04' || panel.getAttribute('aria-busy') !== 'false') return null;
    const url = new URL(location.href);
    if (url.searchParams.get('year') || url.searchParams.get('type') || year.value || type.value) return null;
    return {year: year.value, type: type.value, yearParam: url.searchParams.get('year'), typeParam: url.searchParams.get('type'), cruise: url.searchParams.get('cruise')};
  })()`, {timeout: 30000});
  ok('a filter value that is not in the list is dropped',
    rejected && rejected.year === '' && rejected.type === '' && rejected.yearParam == null && rejected.typeParam == null && rejected.cruise === 'AT18-04',
    JSON.stringify(rejected));

  const brownTracks = `(() => {
    const yearEl = document.getElementById('r2ryr');
    const mapyr = document.getElementById('mapyr');
    if (!yearEl || !mapyr || yearEl.value !== '1998' || mapyr.value !== '1998') return null;
    const rows = document.querySelectorAll('#r2r-cr tbody tr[data-cid]').length;
    if (rows !== 0) return null;
    const map = window.__vesselMap;
    if (!map || typeof map.getFilter !== 'function' || !map.getLayer || !map.getLayer('tracks')) return null;
    let tracks = '';
    try { tracks = JSON.stringify(map.getFilter('tracks')); } catch (err) { tracks = ''; }
    if (tracks.indexOf('1998') < 0) return null;
    const shownEl = [...document.querySelectorAll('#maptools span')].find(el => /^\\d+ of \\d+ tracks$/.test(el.textContent || ''));
    const shown = shownEl ? shownEl.textContent : '';
    const shownMatch = /^(\\d+) of (\\d+) tracks$/.exec(shown);
    if (!shownMatch || Number(shownMatch[1]) >= Number(shownMatch[2]) || Number(shownMatch[1]) < 1) return null;
    const url = new URL(location.href);
    const cruiseOpt = [...yearEl.options].some(opt => opt.value === '1998');
    return {
      year: yearEl.value,
      mapyr: mapyr.value,
      yearParam: url.searchParams.get('year'),
      cruise: url.searchParams.get('cruise'),
      rows: rows,
      tracks: tracks,
      shown: shown,
      cruiseOpt: cruiseOpt
    };
  })()`;
  await ui.nav('/vessel.html?id=MV-0894#cruises', 800);
  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open="RB0801"]') && document.querySelector('#mapyr option[value="1998"]')`, {timeout: 30000});
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="RB0801"]').click()`);
  await ui.waitEv(`(() => {
    const panel = document.getElementById('rv-cruise-record');
    const heading = document.getElementById('rv-cruise-heading');
    const copy = document.querySelector('#rv-cruise-record [data-cruise-copy]');
    if (!panel || panel.hidden || !heading || heading.textContent !== 'RB0801' || panel.getAttribute('aria-busy') !== 'false' || !copy) return null;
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
    const mapyr = document.getElementById('mapyr');
    mapyr.value = '1998';
    mapyr.dispatchEvent(new Event('input'));
    document.querySelector('#rv-cruise-record [data-cruise-copy]').click();
    return true;
  })()`);
  const brownCopied = await ui.waitEv(`(() => {
    const note = (document.querySelector('#rv-cruise-record [data-cruise-note]') || {}).textContent || '';
    const url = window.__copiedCruise || '';
    if (!url || (note !== 'Link copied.' && !url.includes('year=1998'))) return null;
    return url;
  })()`, {timeout: 10000});
  let brownUrl = null;
  try { brownUrl = new URL(String(brownCopied || '')); } catch (err) { brownUrl = null; }
  ok('Copy link keeps a track-only year on an open cruise',
    !!(brownUrl
      && brownUrl.searchParams.get('id') === 'MV-0894'
      && brownUrl.searchParams.get('cruise') === 'RB0801'
      && brownUrl.searchParams.get('year') === '1998'),
    brownCopied);
  if (brownUrl) {
    await ui.nav(brownUrl.pathname + brownUrl.search + brownUrl.hash, 800);
    const sharedCruise = await ui.waitEv(brownTracks, {timeout: 30000});
    ok('a shared cruise link keeps the track-only year and the matching tracks',
      sharedCruise && sharedCruise.year === '1998' && sharedCruise.mapyr === '1998'
      && sharedCruise.yearParam === '1998' && sharedCruise.cruiseOpt === true
      && sharedCruise.rows === 0 && sharedCruise.tracks.indexOf('1998') >= 0,
      JSON.stringify(sharedCruise));
  } else {
    ok('a shared cruise link keeps the track-only year and the matching tracks', false, brownCopied);
  }
  await ui.nav('/vessel.html?id=MV-0894&year=1998#cruises', 800);
  const sharedYear = await ui.waitEv(brownTracks, {timeout: 30000});
  ok('a shared track-only year restores the cruise menu and the map',
    sharedYear && sharedYear.year === '1998' && sharedYear.mapyr === '1998'
    && sharedYear.yearParam === '1998' && sharedYear.cruise == null && sharedYear.rows === 0
    && sharedYear.cruiseOpt === true && sharedYear.tracks.indexOf('1998') >= 0,
    JSON.stringify(sharedYear));
  await ui.ev(`window.__rvReloadMark=1; location.reload()`);
  const brownReload = await ui.waitEv(`window.__rvReloadMark ? null : ${brownTracks}`, {timeout: 30000});
  ok('reload keeps a track-only year and its tracks',
    brownReload && brownReload.year === '1998' && brownReload.mapyr === '1998'
    && brownReload.yearParam === '1998' && brownReload.rows === 0 && brownReload.tracks.indexOf('1998') >= 0,
    JSON.stringify(brownReload));
  await ui.nav('/vessel.html?id=MV-0894&year=1800#cruises', 800);
  const brownBogus = await ui.waitEv(`(() => {
    const year = document.getElementById('r2ryr');
    const mapyr = document.getElementById('mapyr');
    if (!year || !mapyr) return null;
    const url = new URL(location.href);
    if (url.searchParams.get('year') || year.value || mapyr.value) return null;
    const rows = document.querySelectorAll('#r2r-cr tbody tr[data-cid]').length;
    if (!rows) return null;
    return {year: year.value, mapyr: mapyr.value, yearParam: url.searchParams.get('year'), rows: rows};
  })()`, {timeout: 30000});
  ok('a year that is not a cruise year or a track year is dropped',
    brownBogus && brownBogus.year === '' && brownBogus.mapyr === '' && brownBogus.yearParam == null && brownBogus.rows > 0,
    JSON.stringify(brownBogus));

  await ui.nav('/vessel.html?id=MV-0112&cruise=NOT-A-REAL-CRUISE#cruises', 700);
  const missing = await ui.waitEv(`(()=>{
    const live=(document.getElementById('rv-cruise-live')||{}).textContent||'';
    if(!live.includes('No cruise record matches that link.'))return null;
    return {live, cruise:new URL(location.href).searchParams.get('cruise')};
  })()`, {timeout: 20000});
  ok('an unknown cruise id is cleared', missing && missing.cruise == null, JSON.stringify(missing));

  await ui.nav('/vessel.html?id=MV-0112#cruises', 700);
  await ui.waitEv(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]')`, {timeout: 20000});
  await ui.ev(`(()=>{
    const CR=window.RV_CRUISE_RECORDS; CR.resetCache();
    const orig=window.fetch;
    let n=0;
    window.fetch=function(url, opt){
      const s=String(url);
      if(s.includes('/MV-0112/0005.json')){
        n+=1;
        window.__cruiseFailN=n;
        if(n<3) return Promise.resolve(new Response('no',{status:500}));
      }
      return orig.call(this, url, opt);
    };
    return true;
  })()`);
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]').click()`);
  const failed = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    if(!panel||panel.hidden)return null;
    const text=panel.innerText||'';
    if(!text.includes('Cruise details could not be loaded.'))return null;
    return {retry:!!panel.querySelector('[data-cruise-retry]'), n:window.__cruiseFailN||0};
  })()`, {timeout: 20000});
  ok('a failed detail part shows Retry', failed && failed.retry && failed.n === 2, JSON.stringify(failed));
  await ui.ev(`document.querySelector('#rv-cruise-record [data-cruise-retry]').click()`);
  const retried = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    const text=(panel&&panel.innerText)||'';
    if(!panel||panel.getAttribute('aria-busy')!=='false'||!text.includes('Sources and passages'))return null;
    return window.__cruiseFailN||0;
  })()`, {timeout: 20000});
  ok('Retry loads the record after the failed attempts', retried === 3, retried);

  const hostilePath = path.join(root, 'data/cruise_summaries', RELEASE, 'MV-0112', '0005.json');
  const hostile = JSON.parse(fs.readFileSync(hostilePath, 'utf8'));
  const target = hostile.cruises.find(c => c.cruise_id === 'AT18-04');
  target.claims[0].value = 'Hostile <img src=x onerror=alert(1)> stays text.';
  target.claims[0].cites.push({pid: 'r2r_page#9', quote: 'this quote has five words exactly', url: 'javascript:alert(1)'});
  const hostileJson = JSON.stringify(hostile);
  await ui.ev(`(()=>{
    const CR=window.RV_CRUISE_RECORDS; CR.resetCache();
    const orig=window.fetch;
    const body=${JSON.stringify(hostileJson)};
    window.fetch=function(url, opt){
      if(String(url).includes('/MV-0112/0005.json')) return Promise.resolve(new Response(body,{status:200,headers:{'Content-Type':'application/json'}}));
      return orig.call(this, url, opt);
    };
    return true;
  })()`);
  await ui.ev(`document.querySelector('#r2r-cr a[data-cruise-open="AT18-04"]').click()`);
  const xss = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    if(!panel||panel.hidden)return null;
    const text=panel.innerText||'';
    if(!text.includes('Hostile'))return null;
    return {img:!!panel.querySelector('img'), js:[...panel.querySelectorAll('a')].some(a=>(a.getAttribute('href')||'').startsWith('javascript:')), text:text.includes('stays text.')};
  })()`, {timeout: 20000});
  ok('hostile archive text stays text', xss && xss.img === false && xss.js === false && xss.text, JSON.stringify(xss));

  const indexHook = await ui.send('Page.addScriptToEvaluateOnNewDocument', {source: `(()=>{
    const orig=window.fetch;
    let n=0;
    window.__cruiseIndexFailN=0;
    window.fetch=function(url, opt){
      const s=String(url);
      if(s.includes('/MV-0112/index.json')){
        n+=1;
        window.__cruiseIndexFailN=n;
        if(n<3) return Promise.resolve(new Response('no',{status:500}));
      }
      return orig.call(this, url, opt);
    };
  })();`});
  const indexHookId = indexHook && indexHook.result && indexHook.result.identifier;
  /* A cache-busting param forces a new document. The same deep link was opened
     earlier in this run, and a back-forward restore would skip the fetch hook. */
  await ui.nav('/vessel.html?id=MV-0112&cruise=AT18-04&rvbust=index#cruises', 800);
  const indexFail = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    if(!panel||panel.hidden||panel.getAttribute('aria-busy')==='true')return null;
    const text=panel.innerText||'';
    if(!text.includes('Cruise details could not be loaded.'))return null;
    const live=(document.getElementById('rv-cruise-live')||{}).textContent||'';
    return {retry:!!panel.querySelector('[data-cruise-retry]'), cruise:new URL(location.href).searchParams.get('cruise'), n:window.__cruiseIndexFailN||0, cleared:live.includes('No cruise record matches that link.')};
  })()`, {timeout: 20000});
  ok('a failed cruise index keeps the deep link and offers Retry', indexFail && indexFail.retry && indexFail.cruise === 'AT18-04' && indexFail.n === 2 && indexFail.cleared === false, JSON.stringify(indexFail));
  await ui.ev(`document.querySelector('#rv-cruise-record [data-cruise-retry]').click()`);
  const indexRetried = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    const text=(panel&&panel.innerText)||'';
    if(!panel||panel.hidden||panel.getAttribute('aria-busy')!=='false'||!text.includes('Sources and passages'))return null;
    return {n:window.__cruiseIndexFailN||0, cruise:new URL(location.href).searchParams.get('cruise')};
  })()`, {timeout: 20000});
  /* The open retry fetches the index, then the detail load refreshes it once more. */
  ok('Retry loads the deep link after the index recovers', indexRetried && indexRetried.n === 4 && indexRetried.cruise === 'AT18-04', JSON.stringify(indexRetried));
  if (indexHookId) await ui.send('Page.removeScriptToEvaluateOnNewDocument', {identifier: indexHookId});

  const linkHook = await ui.send('Page.addScriptToEvaluateOnNewDocument', {source: `(()=>{
    const orig=window.fetch;
    window.__r2rLinkFail=0;
    window.fetch=function(url, opt){
      const s=String(url);
      if(s.includes('data/r2r/links/MV-0113.json')){
        window.__r2rLinkFail+=1;
        return Promise.resolve(new Response('no',{status:500}));
      }
      return orig.call(this, url, opt);
    };
  })();`});
  const linkHookId = linkHook && linkHook.result && linkHook.result.identifier;
  await ui.nav('/vessel.html?id=MV-0113&year=1987&cruise=A118-14#cruises', 800);
  const linkFail = await ui.waitEv(`(()=>{
    const host=document.getElementById('r2r-cr');
    const panel=document.getElementById('rv-cruise-record');
    const heading=document.getElementById('rv-cruise-heading');
    if(!host||host.getAttribute('data-r2r-links-settled')!=='1')return null;
    if(!panel||panel.hidden||panel.getAttribute('aria-busy')!=='false')return null;
    if(!heading||heading.textContent!=='A118-14')return null;
    const text=panel.innerText||'';
    if(!text.includes('Sources and passages'))return null;
    const url=new URL(location.href);
    return {
      settled:host.getAttribute('data-r2r-links-settled'),
      heading:!!document.getElementById('r2rcr-h')||!!document.getElementById('excr-h'),
      year:!!document.getElementById('r2ryr')||!!document.getElementById('r2rlinkyr'),
      cruise:url.searchParams.get('cruise'),
      yearParam:url.searchParams.get('year'),
      fails:window.__r2rLinkFail||0
    };
  })()`, {timeout: 20000});
  ok('a failed R2R link snapshot still opens a filtered deep link',
    linkFail && linkFail.settled === '1' && linkFail.heading === false && linkFail.year === false
    && linkFail.cruise === 'A118-14' && linkFail.fails >= 1,
    JSON.stringify(linkFail));
  if (linkHookId) await ui.send('Page.removeScriptToEvaluateOnNewDocument', {identifier: linkHookId});

  const expHook = await ui.send('Page.addScriptToEvaluateOnNewDocument', {source: `(()=>{
    const orig=Element.prototype.append;
    Element.prototype.append=function(){
      const nodes=Array.prototype.slice.call(arguments);
      const held=[];
      const pass=[];
      nodes.forEach(n=>{
        const src=n&&n.getAttribute?String(n.getAttribute('src')||''):'';
        const full=n&&n.src?String(n.src):'';
        if(n&&n.tagName==='SCRIPT'&&(src.indexOf('expeditions_MV-0751.js')>=0||full.indexOf('expeditions_MV-0751.js')>=0)) held.push(n);
        else pass.push(n);
      });
      if(pass.length) orig.apply(this, pass);
      if(held.length){
        window.__expHeld=(window.__expHeld||0)+held.length;
        const parent=this;
        window.__releaseExp=function(){held.forEach(n=>orig.call(parent, n));};
      }
    };
  })();`});
  const expHookId = expHook && expHook.result && expHook.result.identifier;
  await ui.nav('/vessel.html?id=MV-0751&year=2010&type=Mapping#cruises', 800);
  const expEarly = await ui.waitEv(`(()=>{
    const host=document.getElementById('r2r-cr');
    if(!host||host.getAttribute('data-r2r-links-settled')!=='1')return null;
    if(host.getAttribute('data-exp-pending')!=='1'||host.getAttribute('data-exp-settled')==='1')return null;
    if(document.getElementById('r2ryr')||document.getElementById('r2rtype'))return null;
    if(!window.__expHeld)return null;
    const url=new URL(location.href);
    if(url.searchParams.get('year')!=='2010'||url.searchParams.get('type')!=='Mapping')return null;
    const linkRows=document.querySelectorAll('#r2r-cr table tbody tr').length;
    if(!linkRows)return null;
    return {held:window.__expHeld, linkRows:linkRows, year:url.searchParams.get('year'), type:url.searchParams.get('type')};
  })()`, {timeout: 25000});
  ok('the link snapshot can settle before the expedition list',
    expEarly && expEarly.year === '2010' && expEarly.type === 'Mapping' && expEarly.held >= 1 && expEarly.linkRows > 0,
    JSON.stringify(expEarly));
  if (expEarly) await ui.ev(`window.__releaseExp&&window.__releaseExp()`);
  const expFilters = await ui.waitEv(`(()=>{
    const year=document.getElementById('r2ryr');
    const type=document.getElementById('r2rtype');
    const host=document.getElementById('r2r-cr');
    if(!year||!type||!host||host.getAttribute('data-exp-settled')!=='1')return null;
    if(year.value!=='2010'||type.value!=='Mapping')return null;
    const rows=[...document.querySelectorAll('#r2r-cr section[aria-labelledby="excr-h"] tbody tr')];
    if(!rows.length)return null;
    const datesOk=rows.every(tr=>((tr.children[2]||{}).textContent||'').indexOf('2010')===0);
    const typeOk=rows.every(tr=>((tr.children[4]||{}).textContent||'')==='Mapping');
    if(!datesOk||!typeOk)return null;
    const url=new URL(location.href);
    return {year:year.value, type:type.value, yearParam:url.searchParams.get('year'), typeParam:url.searchParams.get('type'), rows:rows.length};
  })()`, {timeout: 25000});
  ok('expedition year and type survive until the expedition menus render',
    expFilters && expFilters.year === '2010' && expFilters.type === 'Mapping'
    && expFilters.yearParam === '2010' && expFilters.typeParam === 'Mapping' && expFilters.rows > 0,
    JSON.stringify(expFilters));
  if (expHookId) await ui.send('Page.removeScriptToEvaluateOnNewDocument', {identifier: expHookId});

  await ui.nav('/vessel.html?id=MV-0423&cruise=HRS1506#cruises', 800);
  const sharp = await ui.waitEv(`(()=>{
    const panel=document.getElementById('rv-cruise-record');
    if(!panel||panel.hidden)return null;
    const text=panel.innerText||'';
    if(!text.includes('No public cruise narrative was found'))return null;
    const details=panel.querySelector('details.rv-archived');
    if(!details)return null;
    details.open=true;
    return {badge:text.includes('Limited archive record'), files:text.includes('Archived datasets (4)'), parts:performance.getEntriesByType('resource').filter(e=>/\\/MV-0423\\/\\d{4}\\.json/.test(e.name)).length};
  })()`, {timeout: 25000});
  ok('Sharp limited record keeps the notice and archived datasets', sharp && sharp.badge && sharp.files && sharp.parts === 1, JSON.stringify(sharp));
  if (shots) {
    const clipShot = async (name) => {
      const pos = await ui.ev(`(()=>{const el=document.getElementById('rv-cruise-record'); if(!el)return null; const r=el.getBoundingClientRect(); return {y:Math.max(0,(window.scrollY||0)+r.top-12), w:document.documentElement.clientWidth, h:Math.ceil(r.height)+24};})()`);
      if (!pos) return;
      const msg = await ui.send('Page.captureScreenshot', {format:'png', captureBeyondViewport:true, clip:{x:0, y:pos.y, width:pos.w, height:Math.min(pos.h, 2200), scale:1}});
      fs.writeFileSync(shots + name, Buffer.from(msg.result.data, 'base64'));
    };
    await ui.viewport(1280, 1500, false);
    await ui.sleep(300);
    await clipShot('cruise_record_sharp_limited_desktop.png');
    await ui.viewport(390, 844, true);
    await ui.sleep(400);
    await clipShot('cruise_record_sharp_limited_mobile.png');
    await ui.nav('/vessel.html?id=MV-0112&cruise=AT18-04#cruises', 900);
    await ui.waitEv(`(()=>{const p=document.getElementById('rv-cruise-record'); const h=document.getElementById('rv-cruise-heading'); if(!p||p.hidden||p.getAttribute('aria-busy')!=='false'||!h||h.textContent!=='AT18-04')return null; return true;})()`, {timeout: 20000});
    await ui.sleep(300);
    await clipShot('cruise_record_atlantis_mobile.png');
    await ui.viewport(1280, 1000, false);
  }

  await ui.nav('/vessel.html?id=MV-0013#cruises', 600);
  await ui.sleep(1200);
  const outsider = await summaryUrls();
  ok('a vessel outside the fleet does not request cruise summaries', Array.isArray(outsider) && outsider.length === 0, JSON.stringify(outsider));
  await ui.nav('/vessel.html?id=MV-0113#cruises', 600);
  await ui.sleep(1200);
  const a2net = await summaryUrls();
  ok('Atlantis II loads its own index and not Atlantis',
    Array.isArray(a2net)
    && a2net.some(n => n.includes('/MV-0113/index.json'))
    && !a2net.some(n => n.includes('/MV-0112/'))
    && !a2net.some(n => /\/MV-0113\/\d{4}\.json/.test(n)),
    JSON.stringify(a2net));

  await ui.nav('/schedule.html?kind=ship&ship=MV-0112&year=2010', 800);
  const sched = await ui.waitEv(`(()=>{
    const cruise=document.querySelector('#sched-list tr[data-id="r2r:AT15-59"]');
    const transit=document.querySelector('#sched-list tr[data-id="r2r:AT18-04"]');
    if(!cruise||!transit)return null;
    const link=cruise.querySelector('a[href*="cruise=AT15-59"]');
    const bad=transit.querySelector('a[href*="cruise="]');
    return {href:link?link.getAttribute('href'):'', label:link?link.textContent:'', transit:!!bad};
  })()`, {timeout: 25000});
  ok('schedule links an exact cruise and skips the transit row', sched && sched.href === 'vessel.html?id=MV-0112&cruise=AT15-59#cruises' && sched.label === 'View cruise summary' && sched.transit === false, JSON.stringify(sched));

  await ui.nav('/map.html', 1200);
  const mapReady = await ui.waitEv(`window.RV_MAP_PROTOTYPE&&typeof RV_MAP_PROTOTYPE.openCruise==='function'?true:null`, {timeout: 30000});
  const mapIdle = await summaryUrls();
  ok('the fleet map does not fetch cruise summaries up front', mapReady === true && Array.isArray(mapIdle) && mapIdle.length === 0, JSON.stringify(mapIdle));
  await ui.ev(`RV_MAP_PROTOTYPE.openCruise({id:'AT18-04', v:'MV-0013', src:'r2r'})`);
  await ui.sleep(400);
  const mapSkip = await ui.ev(`(()=>{
    const n=document.querySelectorAll('[data-cruise-summary]').length;
    const parts=performance.getEntriesByType('resource').filter(e=>e.name.includes('/data/cruise_summaries/')).length;
    return {n, parts};
  })()`);
  ok('a ship outside the fleet adds no summary link', mapSkip && mapSkip.n === 0 && mapSkip.parts === 0, JSON.stringify(mapSkip));
  await ui.ev(`RV_MAP_PROTOTYPE.openCruise({id:'AT18-04', v:'MV-0112', src:'r2r'})`);
  const mapLink = await ui.waitEv(`(()=>{
    const a=document.querySelector('#mp-panel-body a[data-cruise-summary]');
    if(!a)return null;
    const inList=!!a.closest('[data-cruise-links]');
    return {href:a.getAttribute('href'), label:a.textContent, inList, parts:performance.getEntriesByType('resource').filter(e=>/\\/MV-0112\\/\\d{4}\\.json/.test(e.name)).length};
  })()`, {timeout: 20000});
  ok('a fleet map popup links to the vessel record and does not load a detail part', mapLink && mapLink.href === 'vessel.html?id=MV-0112&cruise=AT18-04#cruises' && mapLink.label === 'View cruise summary' && mapLink.inList === false && mapLink.parts === 0, JSON.stringify(mapLink));
  await ui.ev(`RV_MAP_PROTOTYPE.openCruise({id:'CH0109', v:'MV-0178', src:'r2r'})`);
  const cape = await ui.waitEv(`(()=>{
    const a=document.querySelector('#mp-panel-body a[data-cruise-summary]');
    if(!a||a.getAttribute('href')!=='vessel.html?id=MV-0177&cruise=CH0109#cruises')return null;
    const names=performance.getEntriesByType('resource').map(e=>e.name);
    return {
      href:a.getAttribute('href'),
      label:a.textContent,
      inList:!!a.closest('[data-cruise-links]'),
      own:names.filter(n=>n.includes('/MV-0178/')).length,
      parts:names.filter(n=>/\\/MV-0177\\/\\d{4}\\.json/.test(n)).length,
      index:names.filter(n=>n.includes('/MV-0177/index.json')).length
    };
  })()`, {timeout: 20000});
  ok('Cape Hatteras track popup uses the MV-0177 summary', cape && cape.href === 'vessel.html?id=MV-0177&cruise=CH0109#cruises' && cape.label === 'View cruise summary' && cape.inList === false && cape.own === 0 && cape.parts === 0 && cape.index >= 1, JSON.stringify(cape));

  ui.close();
}

const fails = checks.filter(c => !c.pass);
console.log(JSON.stringify(fails, null, 1));
console.log('sizes root ' + rootSize.gz + ' index-max ' + indexGzipMax + ' ' + indexGzipId + ' part-max ' + partGzipMax + ' ' + partGzipId + ' part-raw-max ' + partRawMax);
console.log('cruise_records_test SUMMARY: ' + (checks.length - fails.length) + '/' + checks.length + ' passed' + (fails.length ? '; FAILED: ' + fails.map(f => f.name).join(' | ') : ''));
process.exit(fails.length ? 1 : 0);
