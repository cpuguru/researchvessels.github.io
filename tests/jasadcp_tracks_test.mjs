// JASADCP cruise tracks, explicit R2R ties, and the proximity review list.
import fs from 'node:fs';
import vm from 'node:vm';
import {fileURLToPath as __f2p} from 'node:url';
import {start, sleep} from './lib.mjs';

const __ROOT = process.env.SITE || __f2p(new URL('../', import.meta.url));
const BASE = process.env.BASE || 'http://127.0.0.1:8891/';
const DASH = /\u2013|\u2014/;
const LICENSE = 'Some of the data in this dataset has been dedicated to the public domain under the Creative Commons CC0 1.0 Universal (CC0 1.0) Public Domain Dedication.';
const BASIS = new Set(['adcp_cruises.json:r2r_url', 'jasadcp_inventory:CRUISE', 'crosslink_review:2026-12-10']);
const CONFIRMED = [
  ['MV-0051', 'MOANA WAVE'],
  ['MV-1181', 'DISCOVERER'],
  ['MV-0734', "KA'IMIMOANA"],
  ['MV-0729', 'CHARLES DARWIN']
];
const LEFT_OUT = ['Thompson', 'Kaiyo'];

function read(rel) {
  return fs.readFileSync(__ROOT + rel, 'utf8');
}
function loadJs(rel, assign) {
  const ctx = {window: {}};
  vm.runInNewContext(read(rel), ctx);
  return assign(ctx.window);
}
function norm(id) {
  return String(id || '').trim().toLowerCase().replace(/_leg\d+$/, '');
}

const index = JSON.parse(read('data/jasadcp_tracks/index.json'));
const indexJs = loadJs('data/jasadcp_tracks/index.js', w => w.RV_JASADCP_INDEX);
const tiesDoc = JSON.parse(read('data/jasadcp_tracks/ties.json'));
const tiesJs = loadJs('data/jasadcp_tracks/ties.js', w => w.RV_JASADCP_TIES);
const review = JSON.parse(read('data/review/jasadcp_r2r_near.json'));
const dropped = JSON.parse(read('data/jasadcp_tracks/dropped.json'));
const summary = JSON.parse(read('data/jasadcp_tracks/summary.json'));
const vessels = new Set(JSON.parse(read('data/vessels.json')).map(v => v.id));
const helper = read('assets/jasadcp_tracks.js');
const mapHtml = read('map_classic.html');
const vesselHtml = read('vessel.html');

const t = await start({base: BASE});
const {ev, nav, ok} = t;

ok('index json and js match', JSON.stringify(index) === JSON.stringify(indexJs));
ok('ties json and js match', JSON.stringify(tiesDoc) === JSON.stringify(tiesJs));
ok('licence sentence is the NCEI wording and does not cover the whole set',
  index.license_note === LICENSE && /not treat the whole set as CC0/.test(index.license_note_scope || ''));
ok('helper builds links with text nodes and has no innerHTML',
  !/\.innerHTML\s*=/.test(helper) && /textContent/.test(helper) && /rel/.test(helper) && /_blank/.test(helper));
ok('new helper and review note have no em or en dash',
  !DASH.test(helper) && !DASH.test(review.note || '') && !DASH.test(tiesDoc.note || ''));

const yearFiles = fs.readdirSync(__ROOT + 'data/jasadcp_tracks').filter(n => /^y\d{4}\.js$/.test(n));
const uncertainFiles = fs.readdirSync(__ROOT + 'data/jasadcp_tracks').filter(n => n.startsWith('uncertain_'));
let features = 0;
let badLicence = 0;
let badShip = 0;
let badSource = 0;
let uncertainLeft = 0;
let confirmedMissing = 0;
let wholeSet = 0;
const seenSac = new Map();
const confirmedIds = new Set(CONFIRMED.map(row => row[0]));
for (const name of yearFiles) {
  const text = read('data/jasadcp_tracks/' + name);
  const ctx = {window: {}};
  vm.runInNewContext(text, ctx);
  const bag = ctx.window.RV_JASADCP_TRACKS;
  const cols = bag ? Object.values(bag) : [];
  for (const fc of cols) {
    for (const f of fc.features || []) {
      features++;
      const p = f.properties || {};
      if (p.license_note !== LICENSE) badLicence++;
      if (/whole set is CC0|all of the data in this dataset has been dedicated/i.test(p.license_note || '')) wholeSet++;
      if (p.source !== 'JASADCP') badSource++;
      if (!vessels.has(p.vessel_id)) badShip++;
      if (p.mapping === 'uncertain') uncertainLeft++;
      if (confirmedIds.has(p.vessel_id) && (p.mapping !== 'confirmed' || p.confirmed_on !== '2026-12-09' || p.confirmed_by !== 'Doug')) confirmedMissing++;
      seenSac.set(p.sac_id, p.vessel_id);
    }
  }
}
const missingReview = JSON.parse(read('data/review/jasadcp_missing_cru.json'));
ok('every imported feature keeps the licence sentence, source, and an existing vessel id',
  features > 0 && badLicence === 0 && badSource === 0 && badShip === 0 && wholeSet === 0,
  {features, badLicence, badSource, badShip, wholeSet});
ok('Doug confirmed the four ship mappings on 2026-12-09 and they sit in the normal year files',
  uncertainFiles.length === 0 && uncertainLeft === 0 && confirmedMissing === 0 &&
  Object.keys(index.uncertain_ships || {}).length === 0 &&
  CONFIRMED.every(([id, platform]) => {
    const ship = index.ships && index.ships[id];
    return ship && ship.mapping === 'confirmed' && ship.confirmed_on === '2026-12-09' && ship.confirmed_by === 'Doug' && ship.platform === platform;
  }) &&
  !/Ship mapping unconfirmed/.test(helper + mapHtml + vesselHtml),
  {uncertainFiles, uncertainLeft, confirmedMissing, ships: CONFIRMED.map(([id]) => index.ships && index.ships[id])});
ok('failed navigation downloads stay without tracks and are listed for review',
  missingReview.schema === 'rv-review-jasadcp-missing-cru/1' &&
  missingReview.counts && missingReview.counts.rows === 187 &&
  missingReview.counts['404'] === 186 && missingReview.counts.empty === 1 &&
  (missingReview.rows || []).length === 187 &&
  (dropped.missing_cru || []).length === 187 &&
  !DASH.test(missingReview.note || ''),
  missingReview.counts);
ok('Thompson and Kaiyo were not imported',
  ![...vessels].some(id => {
    const ship = (index.ships || {})[id] || (index.uncertain_ships || {})[id];
    return ship && LEFT_OUT.some(name => (ship.name || '').includes(name));
  }) &&
  Object.keys(dropped.unresolved_platforms || {}).some(p => /THOMPSON/.test(p)) &&
  Object.keys(dropped.unresolved_platforms || {}).some(p => /KAIYO/.test(p)));
ok('existing R2R track files were not rewritten with JASADCP',
  fs.readdirSync(__ROOT + 'data').filter(n => /^tracks_MV-\d{4}\.js$/.test(n)).every(n => !read('data/' + n).includes('JASADCP')));

const tieKeys = new Set();
let badTie = 0;
for (const tie of tiesDoc.ties || []) {
  if (!Array.isArray(tie.basis) || !tie.basis.length || tie.basis.some(b => !BASIS.has(b))) badTie++;
  if (!Array.isArray(tie.sac_ids) || !tie.sac_ids.length) badTie++;
  if (!/^https:\/\/uhslc\.soest\.hawaii\.edu\/sadcp\/DATABASE\/\d{4,8}\.html$/.test(tie.jasadcp_url || '')) badTie++;
  if (!/^https:\/\/www\.rvdata\.us\/search\/cruise\//.test(tie.r2r_url || '')) badTie++;
  if (typeof tie.track_imported !== 'boolean') badTie++;
  tie.sac_ids.forEach(sac => tieKeys.add(norm(tie.vessel_id) + '|' + sac + '|' + norm(tie.r2r_cruise_id)));
}
ok('every explicit tie records its basis and both record URLs', badTie === 0 && (tiesDoc.ties || []).length > 0, {ties: (tiesDoc.ties || []).length, badTie, by: tiesDoc.counts});
const reviewTies = (tiesDoc.ties || []).filter(tie => (tie.basis || []).includes('crosslink_review:2026-12-10'));
const kn204 = (tiesDoc.ties || []).find(tie => tie.r2r_cruise_id === 'KN204-01');
const knSacs = kn204 ? kn204.sac_ids.slice().sort().join(',') : '';
const mediumTies = reviewTies.filter(tie => tie.confidence === 'medium');
const highReviewTies = reviewTies.filter(tie => tie.confidence !== 'medium');
ok('10 December 2026 review adds 426 high ties and the KN204-01 sibling sonars',
  highReviewTies.length === 427 &&
  highReviewTies.every(tie => tie.id_relation) &&
  knSacs === '01872,01873,01874' &&
  kn204.basis.includes('crosslink_review:2026-12-10') &&
  kn204.id_relation === 'same_id' &&
  !kn204.confidence);
ok('Doug approved 130 medium ties on 10 December 2026',
  (tiesDoc.ties || []).length === 906 && tiesDoc.counts && tiesDoc.counts.ties === 906 &&
  mediumTies.length === 130 &&
  mediumTies.every(tie => tie.confidence === 'medium' && tie.id_relation && (tie.basis || []).includes('crosslink_review:2026-12-10')) &&
  summary.ties === 906 && summary.review_pairs === (review.pairs || []).length,
  {ties: (tiesDoc.ties || []).length, medium: mediumTies.length, summaryTies: summary.ties, pairs: (review.pairs || []).length});

let badPair = 0;
let linkedPair = 0;
for (const pair of review.pairs || []) {
  const need = ['vessel_id', 'ship', 'sac_id', 'jasadcp_cruise_id', 'jasadcp_start', 'jasadcp_end', 'r2r_cruise_id', 'r2r_start', 'r2r_end', 'gap_days'];
  if (need.some(k => pair[k] == null || pair[k] === '')) badPair++;
  if (typeof pair.gap_days !== 'number' || pair.gap_days < 0 || pair.gap_days > 7) badPair++;
  const sacs = [pair.sac_id].concat(pair.also_sac_ids || []);
  if (sacs.some(sac => tieKeys.has(norm(pair.vessel_id) + '|' + sac + '|' + norm(pair.r2r_cruise_id)))) linkedPair++;
}
ok('review pairs have both ids, dates, ship, and a gap of 0 to 7 days, and are not explicit ties',
  (review.pairs || []).length > 0 && badPair === 0 && linkedPair === 0,
  {pairs: (review.pairs || []).length, badPair, linkedPair, summary: summary.review_pairs});

const trackIds = new Set();
for (const name of fs.readdirSync(__ROOT + 'data')) {
  if (!/^tracks_MV-\d{4}\.js$/.test(name)) continue;
  const text = read('data/' + name);
  const ids = text.match(/"cruise_id":"[^"]+"/g) || [];
  ids.forEach(hit => trackIds.add(hit.slice(13, -1)));
}
function catalogHas(vid, cid) {
  const path = __ROOT + 'data/r2r/cruises/' + vid + '.json';
  if (!fs.existsSync(path)) return false;
  const doc = JSON.parse(fs.readFileSync(path, 'utf8'));
  const col = (doc.columns || []).indexOf('id');
  const rows = doc.cruises || doc.rows || [];
  return col >= 0 && rows.some(row => row[col] === cid);
}
const importedTie = (tiesDoc.ties || []).find(tie => tie.track_imported && tie.sac_ids.some(sac => seenSac.has(sac)));
const importedSac = importedTie && importedTie.sac_ids.find(sac => seenSac.has(sac));
const skippedTie = (tiesDoc.ties || []).find(tie => !tie.track_imported && tie.r2r_vessel_id && trackIds.has(tie.r2r_cruise_id) && catalogHas(tie.r2r_vessel_id, tie.r2r_cruise_id));
ok('fixture ties exist for both link directions', !!importedTie && !!importedSac && !!skippedTie, {imported: importedTie && importedTie.r2r_cruise_id, sac: importedSac, skipped: skippedTie && skippedTie.r2r_cruise_id});
if (!importedTie || !importedSac || !skippedTie) {
  t.close();
  process.exit(t.done('jasadcp_tracks_test') ? 1 : 0);
}

function yearOf(iso) {
  const m = /^(\d{4})/.exec(String(iso || ''));
  return m ? m[1] : '';
}
const jasYear = yearOf(importedTie.jasadcp_start);
const r2rYear = yearOf(skippedTie.r2r_start);
await nav('map_classic.html?year=' + encodeURIComponent(jasYear), 2000);
let ready = false;
for (let i = 0; i < 90 && !ready; i++) {
  ready = await ev(`(()=>{const y=document.getElementById('cm-year');const st=(document.getElementById('trk-status')||{}).textContent||'';return !!(y&&y.value===${JSON.stringify(jasYear)}&&/imported cruise tracks drawn/.test(st))})()`);
  if (!ready) await sleep(1000);
}
const noneNote = await ev(`(()=>{
  const none = (document.getElementById('trk-none')||{}).textContent || '';
  const idx = window.RV_JASADCP_INDEX || {};
  const tids = RV.trackIds();
  const jas = new Set([...Object.keys(idx.ships||{}), ...Object.keys(idx.uncertain_ships||{})]);
  const known = new Set(RV.vessels().map(v => v.id));
  const extra = [...jas].filter(id => tids.indexOf(id) < 0 && known.has(id));
  const n = RV.vessels().length - tids.length - extra.length;
  return {none, extra: extra.length, match: none.indexOf('No track data yet for the other ' + n.toLocaleString() + ' vessels') === 0};
})()`);
ok('map no-track note leaves out ships that have a JASADCP track',
  ready && noneNote && noneNote.match && noneNote.extra > 0 && /JASADCP cruise track is imported/.test(noneNote.none) && !/only after/.test(noneNote.none),
  noneNote);
const popup = importedTie ? await ev(`(()=>{
  const fc = window.__rvTracks ? window.__rvTracks() : null;
  const feat = fc && (fc.features||[]).find(f => f.properties && f.properties.src==='jasadcp' && f.properties.sac===${JSON.stringify(importedSac)});
  if (!feat || !window.__rvTrackPopup) return {feat: !!feat};
  const box = window.__rvTrackPopup(feat.properties);
  const a = [...box.querySelectorAll('a')].find(el => el.textContent==='also in R2R');
  return {
    feat: true,
    text: a && a.textContent,
    href: a && a.getAttribute('href'),
    target: a && a.getAttribute('target'),
    rel: a && a.getAttribute('rel'),
    html: box.innerHTML.includes('<script')
  };
})()`) : null;
ok('map popup on a JASADCP track links also in R2R in a new tab',
  ready && popup && popup.text === 'also in R2R' && popup.href === importedTie.r2r_url && popup.target === '_blank' && /noopener/.test(popup.rel || '') && popup.html === false,
  popup);

if (r2rYear && r2rYear !== jasYear) {
  await nav('map_classic.html?year=' + encodeURIComponent(r2rYear), 2000);
  let r2rReady = false;
  for (let i = 0; i < 90 && !r2rReady; i++) {
    r2rReady = await ev(`(()=>{const y=document.getElementById('cm-year');const st=(document.getElementById('trk-status')||{}).textContent||'';return !!(y&&y.value===${JSON.stringify(r2rYear)}&&/imported cruise tracks drawn/.test(st))})()`);
    if (!r2rReady) await sleep(1000);
  }
  ready = ready && r2rReady;
}
const r2rPopup = skippedTie ? await ev(`(()=>{
  const fc = window.__rvTracks ? window.__rvTracks() : null;
  const feat = fc && (fc.features||[]).find(f => f.properties && f.properties.src==='r2r' && String(f.properties.cid)===${JSON.stringify(skippedTie.r2r_cruise_id)});
  if (!feat || !window.__rvTrackPopup) return {feat: !!feat, n: fc && fc.features.length};
  const box = window.__rvTrackPopup(feat.properties);
  const a = [...box.querySelectorAll('a')].find(el => el.textContent==='also in JASADCP');
  return {feat: true, text: a && a.textContent, href: a && a.getAttribute('href'), target: a && a.getAttribute('target'), rel: a && a.getAttribute('rel')};
})()`) : null;
ok('map popup on an R2R track links also in JASADCP even when the JASADCP track was not imported',
  r2rPopup && r2rPopup.text === 'also in JASADCP' && r2rPopup.href === skippedTie.jasadcp_url && r2rPopup.target === '_blank' && /noopener/.test(r2rPopup.rel || ''),
  r2rPopup);

const hostile = await ev(`(()=>{
  const saved = window.RV_JASADCP_TIES;
  window.RV_JASADCP_TIES = {ties:[
    {sac_ids:['99999'], r2r_cruise_id:'NOPE', r2r_url:'javascript:alert(1)', jasadcp_url:'javascript:alert(1)', basis:['adcp_cruises.json:r2r_url']},
    {sac_ids:['<img>'], r2r_cruise_id:'javascript:alert(1)', r2r_url:'javascript:alert(1)', jasadcp_url:'javascript:alert(1)', basis:['adcp_cruises.json:r2r_url']}
  ]};
  RV_JASADCP.rebuild();
  const links = RV_JASADCP.alsoR2R(['99999','<img>']).concat(RV_JASADCP.alsoJasadcp('NOPE'), RV_JASADCP.alsoJasadcp('javascript:alert(1)'));
  const hrefs = links.map(a => a.getAttribute('href'));
  window.RV_JASADCP_TIES = saved;
  RV_JASADCP.rebuild();
  return {hrefs, bad: hrefs.filter(h => !/^https:\\/\\//.test(h || '')).length};
})()`);
ok('a javascript: tie URL is not used as a link address',
  hostile && hostile.bad === 0 && hostile.hrefs.length === 2 && hostile.hrefs.every(h => h.startsWith('https://')),
  hostile);

await nav('vessel.html?id=' + encodeURIComponent(importedTie.vessel_id), 2500);
let vessel = null;
for (let i = 0; i < 40; i++) {
  vessel = await ev(`(()=>{
    const label = a => {const c=a.cloneNode(true); c.querySelectorAll('.rv-newtab-sr').forEach(n=>n.remove()); return c.textContent;};
    const row = document.querySelector('#jasadcp-cr tr[data-sac="${importedSac}"]');
    const a = row && [...row.querySelectorAll('a')].find(el => label(el)==='also in R2R');
    return row ? {text: a && label(a), href: a && a.getAttribute('href'), target: a && a.getAttribute('target'), rel: a && a.getAttribute('rel')} : null;
  })()`);
  if (vessel && vessel.text) break;
  await sleep(500);
}
ok('vessel page JASADCP row links also in R2R',
  vessel && vessel.text === 'also in R2R' && vessel.href === importedTie.r2r_url && vessel.target === '_blank' && /noopener/.test(vessel.rel || ''),
  vessel);

await nav('vessel.html?id=' + encodeURIComponent(skippedTie.r2r_vessel_id), 2500);
let r2rRow = null;
for (let i = 0; i < 40; i++) {
  r2rRow = await ev(`(()=>{
    const label = a => {const c=a.cloneNode(true); c.querySelectorAll('.rv-newtab-sr').forEach(n=>n.remove()); return c.textContent;};
    const rows = [...document.querySelectorAll('#r2r-cr tr[data-cid]')];
    const row = rows.find(tr => tr.getAttribute('data-cid')===${JSON.stringify(skippedTie.r2r_cruise_id)});
    const a = row && [...row.querySelectorAll('a')].find(el => label(el)==='also in JASADCP');
    return {rows: rows.length, found: !!row, text: a ? label(a) : '', href: a && a.getAttribute('href'), target: a && a.getAttribute('target'), rel: a && a.getAttribute('rel')};
  })()`);
  if (r2rRow && r2rRow.text) break;
  await sleep(500);
}
ok('vessel page R2R row links also in JASADCP when the JASADCP track was not imported',
  r2rRow && r2rRow.text === 'also in JASADCP' && r2rRow.href === skippedTie.jasadcp_url && r2rRow.target === '_blank' && /noopener/.test(r2rRow.rel || ''),
  r2rRow);

ok('map and vessel pages load the tie index',
  /data\/jasadcp_tracks\/ties\.js/.test(mapHtml) && /data\/jasadcp_tracks\/ties\.js/.test(vesselHtml) &&
  !/for\s*\(\s*let y=1985/.test(mapHtml));

t.close();
process.exit(t.done('jasadcp_tracks_test') ? 1 : 0);
