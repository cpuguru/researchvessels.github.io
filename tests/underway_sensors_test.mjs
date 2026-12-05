// Stage A underway sensor candidates: schema, source_url, as_of, real vessel ids.
// No browser. Does not load any site page.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const ISO=/^\d{4}-\d{2}-\d{2}$/;
const HTTPS=/^https:\/\//;
const ID=/^MV-\d{4}$/;
const CATS=new Set([
  'hull_adcp','meteorological_package','underway_seawater','echosounder',
  'gravimeter','magnetometer','gnss_attitude','data_acquisition'
]);
const STATUS=new Set(['current','historical','unknown']);
const CONF=new Set(['high','medium','low']);

let self='';
try{self=execFileSync('python3',[root+'tools/build_underway_sensors_candidates.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
ok('generator self-test passes',/build_underway_sensors_candidates SUMMARY: (\d+)\/\1 passed$/.test(self.trim().split('\n').pop()),self.trim().split('\n').pop());

const candRaw=readFileSync(root+'data/review/underway_sensors_candidates.json','utf8');
const reportRaw=readFileSync(root+'data/review/underway_sensors_report.md','utf8');
const toolRaw=readFileSync(root+'tools/build_underway_sensors_candidates.py','utf8');
const doc=JSON.parse(candRaw);
const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8'));
const ids=new Set(vessels.map(v=>v&&v.id));
const fm=JSON.parse(readFileSync(root+'data/fleet_memberships.json','utf8'));
const unols=Object.keys(fm.vessels||{}).filter(k=>(fm.vessels[k]||[]).includes('unols'));
const noaa=['MV-0138','MV-0310','MV-0316','MV-0369','MV-0403','MV-0673','MV-0751','MV-0760','MV-0763','MV-0764','MV-0803','MV-0876','MV-0882','MV-0894','MV-1064'];
const scope=new Set([...unols,...noaa]);

ok('schema id',doc.schema==='rv-underway-sensors-candidates/2026-12');
ok('scope is 15 UNOLS plus 15 NOAA',unols.length===15&&noaa.length===15&&(doc.scope.vessel_ids||[]).length===30);
ok('files have no em or en dash',![candRaw,reportRaw,toolRaw].some(t=>DASH.test(t)));
ok('no Spire',!/\bSpire\b/i.test(candRaw+reportRaw));
ok('candidates are a non-empty array',Array.isArray(doc.candidates)&&doc.candidates.length>0);
ok('conflicts is an array',Array.isArray(doc.conflicts));
ok('counts match',doc.counts&&doc.counts.candidates===doc.candidates.length&&doc.counts.conflicts===doc.conflicts.length);

let sourced=true, badId=false, outside=false, catsOk=true, statusOk=true;
const seen=new Set();
for(const r of doc.candidates||[]){
  if(!r||!ID.test(r.vessel_id)||!ids.has(r.vessel_id))badId=true;
  if(r.vessel_id&&!scope.has(r.vessel_id))outside=true;
  if(!HTTPS.test(r.source_url||'')||!ISO.test(r.as_of||''))sourced=false;
  if(!CATS.has(r.system_category))catsOk=false;
  if(!STATUS.has(r.status)||!CONF.has(r.confidence))statusOk=false;
  if(typeof r.make!=='string'||typeof r.model!=='string'||!String(r.make).trim()||!String(r.model).trim())sourced=false;
  if(r.id)seen.add(r.id);
}
ok('every row has https source_url and ISO as_of',sourced);
ok('every vessel_id exists in data/vessels.json',!badId);
ok('no vessel_id outside the UNOLS plus NOAA scope',!outside);
ok('system_category values are the eight Stage A labels',catsOk);
ok('status and confidence vocabularies',statusOk);
ok('candidate ids are unique',seen.size===(doc.candidates||[]).filter(r=>r&&r.id).length);

ok('Atlantis hull ADCP is present',(doc.candidates||[]).some(r=>r.vessel_id==='MV-0112'&&r.system_category==='hull_adcp'));
ok('Fairweather ADCP model stays unknown',(doc.candidates||[]).some(r=>r.vessel_id==='MV-0310'&&r.system_category==='hull_adcp'&&r.model==='unknown'));
ok('report names Stage A and the coverage table',/Stage A/.test(reportRaw)&&/Coverage table/.test(reportRaw));
ok('report external links use new-tab noopener',/<a href="https:\/\//.test(reportRaw)&&/target="_blank"/.test(reportRaw)&&/rel="noopener"/.test(reportRaw));
ok('coverage has 30 ships',Array.isArray(doc.coverage)&&doc.coverage.length===30);

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('underway_sensors_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
