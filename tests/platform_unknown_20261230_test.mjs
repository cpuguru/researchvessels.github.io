// 2026-12-30 follow-up: 3 Unknown platform records changed to Active.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const plat=JSON.parse(readFileSync(root+'data/platforms.json','utf8'));
const byP=Object.fromEntries(plat.platforms.map(p=>[p.platform_id,p]));
const platJs=readFileSync(root+'data/platforms.js','utf8');
const runAll=readFileSync(root+'tests/run_all.sh','utf8');

const FOLLOWUP={
  'cnrs-ping-gliders':{date:'2026-11-16',sources:['ir-ilico-ping','cnrs-mission6-2026','oceangliders-data']},
  'geomar-anton-luise':{date:'2026-01-09',sources:['geomar-m215-anton-2026','geomar-m215-limassol-2026']},
  'whoi-deep-venture':{date:'2026-06',sources:['whoi-deepventure-launch','whoi-alvin-recertified','whoi-media-tip-2026-12']},
};
const IDS=Object.keys(FOLLOWUP);

function parseAssign(js, name){
  const i=js.indexOf('window.'+name+'=');
  if(i<0)return null;
  let body=js.slice(i+('window.'+name+'=').length).trim();
  if(body.endsWith(';'))body=body.slice(0,-1);
  return JSON.parse(body);
}

ok('3 follow-up records are Active',IDS.length===3&&IDS.every(id=>byP[id]&&byP[id].status==='Active'),IDS.filter(id=>!byP[id]||byP[id].status!=='Active'));
ok('follow-up records keep the evidence date',IDS.every(id=>byP[id].status_date===FOLLOWUP[id].date),IDS.filter(id=>byP[id].status_date!==FOLLOWUP[id].date));
ok('follow-up records cite dated status_basis text',IDS.every(id=>/20\d\d/.test(byP[id].status_basis||'')));
ok('follow-up source_ids include the new evidence',IDS.every(id=>FOLLOWUP[id].sources.every(s=>(byP[id].source_ids||[]).includes(s)&&plat.sources[s])));
ok('follow-up records have last_verified 2026-12-30',IDS.every(id=>byP[id].provenance&&byP[id].provenance.last_verified==='2026-12-30'));
ok('PING status_basis records high confidence',/High confidence/.test(byP['cnrs-ping-gliders'].status_basis||''));
ok('Anton and Luise status_basis records medium confidence and that Luise is not named',/Medium confidence/.test(byP['geomar-anton-luise'].status_basis||'')&&/Luise is not named/.test(byP['geomar-anton-luise'].status_basis||''));
ok('Deep Venture status_basis records medium confidence and Doug confirmation',/Medium confidence/.test(byP['whoi-deep-venture'].status_basis||'')&&/Doug White confirmed on 2026-12-30/.test(byP['whoi-deep-venture'].status_basis||''));
ok('PING sources are https and omit ftp GDAC files',FOLLOWUP['cnrs-ping-gliders'].sources.every(s=>/^https:\/\//.test(plat.sources[s].url))&&!JSON.stringify(byP['cnrs-ping-gliders']).includes('ftp://'));
ok('whoi-dsl120a stays Unknown',byP['whoi-dsl120a'].status==='Unknown');
ok('total Unknown is 38',plat.platforms.filter(p=>p.status==='Unknown').length===38,plat.platforms.filter(p=>p.status==='Unknown').length);
ok('follow-up text has no em or en dashes',IDS.every(id=>!DASH.test(byP[id].status_basis||'')&&!DASH.test(byP[id].status_date||'')));
ok('platforms.js twin matches platforms.json',JSON.stringify(parseAssign(platJs,'RV_PLATFORMS'))===JSON.stringify(plat));
ok('run_all.sh runs platform_unknown_20261230_test',/platform_unknown_20261230_test/.test(runAll));

const failed=checks.filter(c=>!c.pass);
for(const c of checks)console.log((c.pass?'ok ':'FAIL ')+c.name+(c.pass||c.info==null?'':' '+JSON.stringify(c.info)));
console.log(failed.length?failed.length+' failed':checks.length+' passed');
process.exit(failed.length?1:0);
