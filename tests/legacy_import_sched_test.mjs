// Legacy shipsdb.mdb schedule import: missing ship_sched rows, archive tables, no overwrite.
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const NAME_HASHES=new Set([
 '8aa27f40201f446bbbc28266c61fc3ada12522422ef34f51ce733bd65960cf54',
 'bccba6a7c818a6d0c31a71542312dc7816cbf799d5e185b4ce9a96ec833ce6f7',
 '4e541aceede37c32519ea5177dd6f3c562a2408073f6038ffda9be09e121aac4',
 '9e08b457f4d95a6ac558cf1a3fae6d4ad46fcd8a2f10ce13c32fda042cd5845a',
 '45a4148ff1628ee7d2ca96d451ea70a86f8e3706d561266e7c14748685f942e9',
 '9bc0dd34691d17fa9ee26006712eb3acffa645cca675b0a67754fa3cd5fc722e',
 '0bb52a44f3f30f7ef78363829103e2e9d7f93f9e4e3ecb1a9814937dba1d013b',
 '93c6715134f201b699f443cf8c3a485143b1ee7aec20d6945c538a7ccb05eda7',
 '8420d30b644564f4d7bff4a9d5ce2fa7c10cd07b1e0149b75c5b55fce1181b25']);
function namesProvider(text){
 const words=String(text).toLowerCase().match(/[a-z]+/g)||[];
 for(const w of words){if(NAME_HASHES.has(createHash('sha256').update(w).digest('hex')))return true}
 return false;
}
function loadJs(path, globalName){
 const raw=readFileSync(root+path,'utf8');
 const sandbox={window:{}};
 vm.runInNewContext(raw,sandbox,{filename:path});
 return {raw,obj:sandbox.window[globalName]};
}

let matchSelf='';
try{matchSelf=execFileSync('python3',[root+'tools/legacy_match.py','--self-test'],{encoding:'utf8'})}
catch(e){matchSelf=(e.stdout||'')+(e.stderr||'');console.log(matchSelf)}
ok('legacy match self-test passes',/SELF-TEST OK/.test(matchSelf)
  &&/ok tully unique/.test(matchSelf)
  &&/ok smith held two USA hulls/.test(matchSelf)
  &&/ok kaiyo maru held after dropping 2023 hull/.test(matchSelf)
  &&/ok herwig numbered series held/.test(matchSelf)
  &&/ok reserved MV-1204 not attached/.test(matchSelf)
  &&/ok no overwrite of a filled identifier/.test(matchSelf),matchSelf.slice(-400));

let importSelf='';
try{importSelf=execFileSync('python3',[root+'tools/import_legacy_sched.py','--self-test'],{encoding:'utf8'})}
catch(e){importSelf=(e.stdout||'')+(e.stderr||'');console.log(importSelf)}
ok('import self-test passes',/SELF-TEST OK/.test(importSelf)&&/ok plan date parser/.test(importSelf),importSelf.slice(-400));

let importCheck='';
try{importCheck=execFileSync('python3',[root+'tools/import_legacy_sched.py','--check'],{encoding:'utf8'})}
catch(e){importCheck=(e.stdout||'')+(e.stderr||'');console.log(importCheck)}
ok('import --check is idempotent',/check ok/.test(importCheck)&&/plus 5 added/.test(importCheck)&&/held 29/.test(importCheck),importCheck);

const cruises=JSON.parse(readFileSync(root+'data/cruises.json','utf8'));
const cruisesJs=loadJs('data/cruises.js','RV_CRUISES');
const review=JSON.parse(readFileSync(root+'data/review/legacy_import_review.json','utf8'));
const added=JSON.parse(readFileSync(root+'data/sources/legacy_ship_sched/added_rows.json','utf8'));
const old=JSON.parse(readFileSync(root+'data/legacy_old_ship_sched.json','utf8'));
const oldJs=loadJs('data/legacy_old_ship_sched.js','RV_LEGACY_OLD_SHIP_SCHED');
const plan=JSON.parse(readFileSync(root+'data/legacy_cruise_plan_fy2002.json','utf8'));
const planJs=loadJs('data/legacy_cruise_plan_fy2002.js','RV_LEGACY_CRUISE_PLAN_FY2002');
const readme=readFileSync(root+'data/review/README.md','utf8');
const importTool=readFileSync(root+'tools/import_legacy_sched.py','utf8');
const matchTool=readFileSync(root+'tools/legacy_match.py','utf8');
const vesselHtml=readFileSync(root+'vessel.html','utf8');
const fleetHtml=readFileSync(root+'fleet.html','utf8');
const indexHtml=readFileSync(root+'index.html','utf8');

const cruiseRows=Object.values(cruises.cruises).reduce((n,rows)=>n+rows.length,0);
const ships=Object.keys(cruises.cruises);
const held=review.held||[];
const heldBy=Object.fromEntries(held.map(h=>[h.legacy_name,h]));
const addedVids=new Set(added.added.map(a=>a.vessel_id));
const addedPairs=new Set(added.added.map(a=>a.vessel_id+'#'+a.row));

ok('cruises.js matches cruises.json',JSON.stringify(cruisesJs.obj)===JSON.stringify(cruises));
ok('old_Ship_sched js twin matches JSON',JSON.stringify(oldJs.obj)===JSON.stringify(old));
ok('Cruise_plan_FY2002 js twin matches JSON',JSON.stringify(planJs.obj)===JSON.stringify(plan));
ok('license, attribution, and fields match cruises.json style',
  cruises.license==='CC BY 4.0'
  &&old.license==='CC BY 4.0'&&plan.license==='CC BY 4.0'
  &&cruises.attribution==='Data compiled by Doug White / researchvessels.org'
  &&old.attribution===cruises.attribution&&plan.attribution===cruises.attribution
  &&cruises.fields.join()==='start,end,from,to,area,detail,discipline,agency,project,chief_scientist,r2r_id,r2r_url'
  &&plan.fields.includes('status')&&old.fields[0]==='start');
ok('row counts: 5 added, 29 held, 25212 already, 25219 live',
  cruiseRows===25219&&ships.length===189
  &&review.counts.added===5&&review.counts.held_ship_sched_rows===29
  &&review.counts.conflicts===0
  &&review.counts.already_in_cruises===25212&&review.counts.ship_sched_rows===25246
  &&added.added.length===5,review.counts);
ok('old_Ship_sched comparison is stored as its own file',
  old.counts.rows===3746&&old.counts.duplicate===3019
  &&old.counts.older_or_alternate===140&&old.counts.not_in_ship_sched===510
  &&review.counts.old_duplicate===3019&&/not loaded by the site pages/.test(old.note));
ok('FY2002 plan rows are planned, not completed',
  plan.counts.rows===166&&plan.counts.planned===166&&plan.counts.completed===0
  &&Object.values(plan.cruises).every(rows=>rows.every(r=>r[plan.fields.indexOf('status')]==='planned'))
  &&Object.values(plan.unmatched||{}).every(rows=>rows.every(r=>r[plan.fields.indexOf('status')]==='planned'))
  &&/plans, not completed/.test(plan.source));

ok('Tully is the unique add on John P. Tully MV-0476',
  addedVids.size===1&&addedVids.has('MV-0476')
  &&cruises.cruises['MV-0476'].length===5
  &&cruises.cruises['MV-0476'][0][0]==='1997-01-13'
  &&cruises.cruises['MV-0476'][2][9]==='Whitney'
  &&cruises.cruises['MV-0476'][3][9]==='Perry'
  &&review.known_cases.Tully.includes('MV-0476')
  &&/Tully MV-0476/.test(cruises.source));
ok('Smith is held with F.G. Walton Smith and L. L. Smith Jr. side by side',
  heldBy.Smith&&heldBy.Smith.match==null
  &&heldBy.Smith.candidates.map(c=>c.id).sort().join()==='MV-0309,MV-0547'
  &&heldBy.Smith.rows.length===19
  &&!cruises.cruises['MV-0547']
  &&!(cruises.cruises['MV-0309']||[]).some(r=>r[2]==='Miami'&&r[0]==='2000-08-22'));
ok('Kaiyo Maru is held after dropping the 2023 hull',
  heldBy['Kaiyo Maru']&&heldBy['Kaiyo Maru'].match==null
  &&heldBy['Kaiyo Maru'].method==='name_prefix_ambiguous'
  &&heldBy['Kaiyo Maru'].candidates.map(c=>c.id).sort().join()==='MV-0503,MV-0504'
  &&!heldBy['Kaiyo Maru'].candidates.some(c=>c.id==='MV-1184')
  &&heldBy['Kaiyo Maru'].rows.length===3);
ok('Herwig is held as a numbered series, not attached to Walther Herwig III',
  heldBy.Herwig&&heldBy.Herwig.match==null
  &&heldBy.Herwig.method==='series_hull'
  &&heldBy.Herwig.candidates.some(c=>c.id==='MV-1130')
  &&!cruises.cruises['MV-1130']);
ok('three undated Barnes and Oceanus rows stay out of cruises.json',
  heldBy['Clifford A. Barnes']&&heldBy['Clifford A. Barnes'].reason==='no departure or arrival date'
  &&heldBy.Oceanus&&heldBy.Oceanus.reason==='no departure or arrival date'
  &&heldBy['Clifford A. Barnes'].rows.length+heldBy.Oceanus.rows.length===3
  &&heldBy['Clifford A. Barnes'].rows.every(r=>r.start==null&&r.end==null)
  &&heldBy.Oceanus.rows.every(r=>r.start==null&&r.end==null));

ok('import only appends; it never overwrites an existing cruise row',
  /Never overwrites an existing cruises\.json row/.test(importTool)
  &&/rows\.append\(row\)/.test(importTool)
  &&added.added.every(a=>a.vessel_id==='MV-0476')
  &&added.added.every(a=>a.row>=0&&a.row<=4)
  &&ships.filter(id=>id!=='MV-0476').every(id=>![...addedPairs].some(p=>p.startsWith(id+'#')))
  &&cruises.cruises['MV-0112'].some(r=>r[0]==='1999-05-08'&&r[10]==='AT3-34'&&r[2]==='Manzanillo'));
ok('UNOLS digest still sees the original 25214 rows on 188 ships',
  /ADDED_ROWS_JSON/.test(readFileSync(root+'tools/merge_unols_wayback.py','utf8'))
  &&added.note.includes('25214-row fingerprint'));

ok('new archive files are not loaded by site pages',
  !/legacy_old_ship_sched/.test(vesselHtml+fleetHtml+indexHtml)
  &&!/legacy_cruise_plan_fy2002/.test(vesselHtml+fleetHtml+indexHtml)
  &&!/RV_LEGACY_OLD_SHIP_SCHED/.test(vesselHtml+fleetHtml+indexHtml)
  &&!/RV_LEGACY_CRUISE_PLAN_FY2002/.test(vesselHtml+fleetHtml+indexHtml));
ok('review readme names the held file',/legacy_import_review\.json/.test(readme));
ok('no em or en dash in the new import files',
  !DASH.test(importTool)&&!DASH.test(matchTool)&&!DASH.test(cruises.source)
  &&!DASH.test(old.source)&&!DASH.test(plan.source)&&!DASH.test(JSON.stringify(review.known_cases)));
ok('import does not add VesselConnect as a source or name forbidden vendors',
  !/vesselconnect/i.test(importTool+matchTool+cruises.source+old.source+plan.source)
  &&!namesProvider(importTool+matchTool+cruises.source+old.source+plan.source+JSON.stringify(review.known_cases)));
ok('gzipped source hashes are pinned',
  /3d8204e4130bd6b70beafbf68290286a01121e3b784e96f9f0afb6a3e881400b/.test(importTool)
  &&readdirSync(root+'data/sources/legacy_shipsdb').includes('ship_sched.json.gz'));
ok('UserInfo Permissions and HitLog were not published',
  !readdirSync(root+'data/sources/legacy_shipsdb').some(n=>/userinfo|permissions|hitlog/i.test(n))
  &&!/UserInfo|Permissions|HitLog/.test(cruises.source+old.source+plan.source));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('legacy_import_sched_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
