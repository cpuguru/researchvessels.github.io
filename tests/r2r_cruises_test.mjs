// R2R cruise lists: tools/import_r2r_cruises.py and data/r2r/cruises/.
// Cruise id is column 0. as_of and source_url are on every row. No browser.
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const ISO=/^\d{4}-\d{2}-\d{2}$/;
const CRUISE=/^[A-Za-z0-9][A-Za-z0-9-]{0,40}$/;
const DOI=/^10\.7284\/\d+$/;
const COLUMNS=['id','name','type','dep','arr','doi','source_url','as_of'];
const PAGE='https://www.rvdata.us/search/cruise/';

let self='';
try{self=execFileSync('python3',[root+'tools/import_r2r_cruises.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
ok('import self-test passes',/self-test ok/.test(self)&&/SELF-TEST OK/.test(self)&&/ok name alone does not match/.test(self)&&/ok ambiguous twins not imported/.test(self)&&/ok call sign disagreement still imports on imo/.test(self)&&/ok r2r_id and imo pointing at different ships is ambiguous/.test(self));

const tool=readFileSync(root+'tools/import_r2r_cruises.py','utf8');
const indexRaw=readFileSync(root+'data/r2r/cruises/index.json','utf8');
const index=JSON.parse(indexRaw);
const jsRaw=readFileSync(root+'data/r2r/cruises/index.js','utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'index.js'});
const reviewRaw=readFileSync(root+'data/review/r2r_cruise_unmatched.json','utf8');
const review=JSON.parse(reviewRaw);
const readme=readFileSync(root+'data/review/README.md','utf8');

ok('index.js matches index.json',JSON.stringify(sandbox.window.RV_R2R_CRUISES)===JSON.stringify(index));
ok('schema, date, and counts',index.schema==='rv-r2r-cruises/1'&&index.as_of==='2026-12-04'&&index.license==='CC0'
  &&index.counts.catalog_vessels===45&&index.counts.matched===45&&index.counts.cruises===10305
  &&index.counts.unmatched===7&&index.counts.ambiguous===0
  &&index.columns.join()===COLUMNS.join()
  &&index.api.vessel==='https://service.rvdata.us/api/vessel/'
  &&index.api.cruise_by_vessel==='https://service.rvdata.us/api/cruise/vessel/{shortname}'
  &&index.api.openapi==='https://service.rvdata.us/api.php'
  &&index.cruise_types.op_science==='Operational: Science Mission'
  &&index.cruise_types.transit==='Deadhead Transit');
ok('tool and index have no em or en dash',!DASH.test(tool)&&!DASH.test(indexRaw)&&!DASH.test(jsRaw)&&!DASH.test(reviewRaw)&&!DASH.test(readme));
ok('import does not write the legacy cruise file, the vessel page, or the crosswalk conflicts',
  /Does not edit data\/cruises\.json/.test(tool)&&/vessel\.html/.test(tool)&&/id_crosswalk_conflicts\.json/.test(tool)
  &&!/vessel\.html['"]\)\.write/.test(tool)&&!/["']data\/cruises\.json["']\)\.write_text/.test(tool));

const names=readdirSync(root+'data/r2r/cruises').sort();
ok('directory is the index plus one file per matched ship',names.length===47&&names.includes('index.json')&&names.includes('index.js')&&names.filter(n=>/^MV-\d{4}\.json$/.test(n)).length===45);

const seen=new Set();
let rows=0, bad=0, dash=0, nullName=0, nullDoi=0;
const byShip={};
for(const [vid,meta] of Object.entries(index.vessels)){
  const file=root+'data/r2r/cruises/'+meta.file;
  const raw=readFileSync(file,'utf8');
  if(DASH.test(raw))dash++;
  const doc=JSON.parse(raw);
  byShip[vid]=doc;
  if(doc.schema!=='rv-r2r-cruises/1'||doc.id!==vid||doc.as_of!=='2026-12-04')bad++;
  if(doc.r2r_id!==meta.r2r_id||doc.match!==meta.match||doc.cruises.length!==meta.cruises)bad++;
  if(!doc.api.startsWith('https://service.rvdata.us/api/cruise/vessel/'))bad++;
  if(!doc.vessel_url.startsWith('https://www.rvdata.us/search/vessel/'))bad++;
  if(doc.columns.join()!==COLUMNS.join())bad++;
  if(/name/.test(doc.match))bad++;
  const ids=new Set();
  for(const row of doc.cruises){
    rows++;
    if(!Array.isArray(row)||row.length!==COLUMNS.length){bad++;continue}
    const [id,name,type,dep,arr,doi,url,asOf]=row;
    if(!CRUISE.test(id)||ids.has(id)||seen.has(id))bad++;
    ids.add(id);seen.add(id);
    if(name!=null&&(typeof name!=='string'||DASH.test(name)))bad++;
    if(name==null)nullName++;
    if(type!=null&&!/^[a-z0-9_]{1,40}$/.test(type))bad++;
    if(type&&index.cruise_types[type]==null)bad++;
    if(!ISO.test(dep)||!ISO.test(arr))bad++;
    if(doi!=null&&!DOI.test(doi))bad++;
    if(doi==null)nullDoi++;
    let decoded='';
    try{decoded=decodeURIComponent(url.slice(PAGE.length))}catch{decoded=''}
    if(url!==PAGE+encodeURIComponent(id)||decoded!==id||!url.startsWith('https://'))bad++;
    if(asOf!=='2026-12-04')bad++;
  }
}
ok('every row has one cruise id, an https cruise page, and the fetch date',rows===10305&&seen.size===10305&&bad===0&&dash===0&&nullName===894&&nullDoi===80,{rows,bad,dash,nullName,nullDoi});

const at=byShip['MV-0112'].cruises.find(r=>r[0]==='AT21-04');
ok('Atlantis AT21-04 keeps the R2R id, dates, doi, and cruise page',
  byShip['MV-0112'].r2r_id==='Atlantis'&&byShip['MV-0112'].match==='imo+mmsi+cs+ices+r2r_id'&&byShip['MV-0112'].cruises.length===352
  &&at&&at[1].startsWith('Amazon')&&at[2]==='op_science'&&at[3]==='2012-07-13'&&at[4]==='2012-07-29'
  &&at[5]==='10.7284/900480'&&at[6]==='https://www.rvdata.us/search/cruise/AT21-04'&&at[7]==='2026-12-04');
ok('Hugh R. Sharp HRS2601 is on the Sharp file and the match does not use the disagreeing call sign',
  byShip['MV-0423'].match==='imo+mmsi+ices+r2r_id'&&byShip['MV-0423'].cruises.length===351
  &&byShip['MV-0423'].cruises.some(r=>r[0]==='HRS2601'&&r[6]==='https://www.rvdata.us/search/cruise/HRS2601'));
ok('Ronald H. Brown RB0801 is on that ship',
  byShip['MV-0894'].r2r_id==='Ronald H. Brown'&&byShip['MV-0894'].cruises.some(r=>r[0]==='RB0801'));
ok('Alpha Helix matches on identifiers with no stored r2r_id',
  byShip['MV-0052'].r2r_id==='Alpha Helix'&&byShip['MV-0052'].match==='imo+mmsi+cs+ices'&&byShip['MV-0052'].cruises.length===88);
ok('Cape Hatteras cruises are on MV-0177 and the other duplicate rows still have no second copy',
  index.vessels['MV-0177']&&index.vessels['MV-0177'].r2r_id==='Cape Hatteras'&&index.vessels['MV-0177'].cruises===44
  &&!index.vessels['MV-0178']&&!index.vessels['MV-0345']&&!index.vessels['MV-0642']&&!index.vessels['MV-0643']&&!index.vessels['MV-0113']);

const unmatched=review.unmatched.map(r=>r.r2r_id).sort();
ok('review lists the seven stored ids that are not in the R2R vessel catalog',
  review.as_of==='2026-12-04'&&review.ambiguous.length===0&&review.shared_cruise_ids.length===0
  &&unmatched.join('|')==="Atlantis II|Kaimalino|Kila|Na'Ina|Seward Johnson|Taani|Townsend Cromwell"
  &&review.unmatched.find(r=>r.r2r_id==='Atlantis II').vessel_ids.join()==='MV-0113'
  &&review.unmatched.find(r=>r.r2r_id==='Taani').vessel_ids.length===0
  &&review.unmatched.find(r=>r.r2r_id==='Taani').where.join()==='equipment_skipped'
  &&review.unmatched.find(r=>r.r2r_id==='Seward Johnson').where.join()==='equipment_skipped'
  &&review.unmatched.every(r=>/not in the current R2R vessel catalog/.test(r.reason)));
ok('review records the call sign, IMO, and shared-hull notes without dropping those cruise lists',
  review.notes.length===16&&review.count_differences.length===33
  &&review.notes.some(n=>n.kind==='identifier_disagreement'&&n.r2r_id==='Hugh R. Sharp'&&n.field==='cs'&&n.r2r_value==='WDC6908'&&n.directory_value==='WDL9840'&&n.vessel_id==='MV-0423')
  &&review.notes.some(n=>n.kind==='invalid_identifier'&&n.r2r_id==='Robert Gordon Sproul'&&n.field==='imo'&&n.r2r_value==='8128747')
  &&review.notes.some(n=>n.kind==='invalid_identifier'&&n.r2r_id==='Nautilus'&&n.field==='ices'&&n.r2r_value==='NAUTILUS')
  &&review.notes.some(n=>n.kind==='shared_identifier'&&n.r2r_id==='Falkor'&&n.field==='imo'&&n.also.join()==='MV-0345')
  &&review.notes.some(n=>n.kind==='shared_identifier'&&n.r2r_id==='Cape Hatteras'&&n.field==='imo'&&n.also.join()==='MV-0177')
  &&review.notes.some(n=>n.kind==='r2r_id_also_stored'&&n.r2r_id==='Moana Wave'&&n.also.join()==='MV-0642,MV-0643'&&n.vessel_id==='MV-0051')
  &&review.notes.some(n=>n.kind==='no_stored_r2r_id'&&n.r2r_id==='Alpha Helix'&&n.vessel_id==='MV-0052')
  &&review.cruise_problems.length===1&&review.cruise_problems[0].vessels['Falkor (too)']===37
  &&index.vessels['MV-0311'].cruises===103&&index.vessels['MV-0312'].cruises===37);
ok('review readme points at the new file and leaves the crosswalk file alone',
  /r2r_cruise_unmatched\.json/.test(readme)&&/id_crosswalk_conflicts\.json/.test(readme)&&/not a join/.test(readme));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('r2r_cruises_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
