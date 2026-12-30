// 2026-12-27 follow-up: 12 Unknown platform records changed to Active.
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
  'whoi-alvin':{date:'2026-06-20',sources:['whoi-alvin-recertified','whoi-deepventure-launch']},
  'whoi-slocum':{date:'2026-12-27',sources:['whoi-r4w-jb2612','whoi-r4w-gom2612','whoi-robots4whales']},
  'ifremer-nautile':{date:'2026-09-11',sources:['ifremer-momarsat2026-report']},
  'jamstec-shinkai6500':{date:'2026-06',sources:['geosocjp-yk26-06s']},
  'jamstec-deep-tow':{date:'2026-06',sources:['geosocjp-yk26-06s']},
  'jamstec-hyper-dolphin':{date:'2026-01-06',sources:['cao-nop-r7result']},
  'jamstec-km-rov':{date:'2026-01',sources:['cao-nop-r7result']},
  'mbari-ventana':{date:'2026-01-29',sources:['mbari-ventana-squid-2026']},
  'mbari-mola-auv':{date:'2026-10-16',sources:['mbari-mola-milos-2026']},
  'ndsc-jiaolong':{date:'2026-10-02',sources:['scio-jiaolong-2026']},
  'idsse-shenhaiyongshi':{date:'2026-12-14',sources:['ncsti-manned-deepsea-2026']},
  'idsse-fendouzhe':{date:'2026-12-14',sources:['ncsti-manned-deepsea-2026']},
};
const IDS=Object.keys(FOLLOWUP);

function parseAssign(js, name){
  const i=js.indexOf('window.'+name+'=');
  if(i<0)return null;
  let body=js.slice(i+('window.'+name+'=').length).trim();
  if(body.endsWith(';'))body=body.slice(0,-1);
  return JSON.parse(body);
}

ok('12 follow-up records are Active',IDS.length===12&&IDS.every(id=>byP[id]&&byP[id].status==='Active'),IDS.filter(id=>!byP[id]||byP[id].status!=='Active'));
ok('follow-up records keep the evidence date',IDS.every(id=>byP[id].status_date===FOLLOWUP[id].date),IDS.filter(id=>byP[id].status_date!==FOLLOWUP[id].date));
ok('follow-up records cite dated status_basis text',IDS.every(id=>/20\d\d/.test(byP[id].status_basis||'')));
ok('follow-up source_ids include the new evidence',IDS.every(id=>FOLLOWUP[id].sources.every(s=>(byP[id].source_ids||[]).includes(s)&&plat.sources[s])));
ok('follow-up records have last_verified 2026-12-27',IDS.every(id=>byP[id].provenance&&byP[id].provenance.last_verified==='2026-12-27'));
ok('KM-ROV status_basis records medium confidence',/Medium confidence/.test(byP['jamstec-km-rov'].status_basis||''));
ok('whoi-deep-venture and whoi-dsl120a stay Unknown',byP['whoi-deep-venture'].status==='Unknown'&&byP['whoi-dsl120a'].status==='Unknown');
ok('whoi-deepsea-challenger and otn-wave-gliders stay Unknown',byP['whoi-deepsea-challenger'].status==='Unknown'&&byP['otn-wave-gliders'].status==='Unknown');
ok('total Unknown is 41',plat.platforms.filter(p=>p.status==='Unknown').length===41,plat.platforms.filter(p=>p.status==='Unknown').length);
ok('follow-up text has no em or en dashes',IDS.every(id=>!DASH.test(byP[id].status_basis||'')&&!DASH.test(byP[id].status_date||'')));
ok('platforms.js twin matches platforms.json',JSON.stringify(parseAssign(platJs,'RV_PLATFORMS'))===JSON.stringify(plat));
ok('run_all.sh runs platform_unknown_followup_test',/platform_unknown_followup_test/.test(runAll));

const failed=checks.filter(c=>!c.pass);
for(const c of checks)console.log((c.pass?'ok ':'FAIL ')+c.name+(c.pass||c.info==null?'':' '+JSON.stringify(c.info)));
console.log(failed.length?failed.length+' failed':checks.length+' passed');
process.exit(failed.length?1:0);
