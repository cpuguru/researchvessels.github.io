// Stage 3 platform registry: retired, lost, dormant, optional retired, Rutgers records.
import {existsSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const plat=JSON.parse(readFileSync(root+'data/platforms.json','utf8'));
const inst=JSON.parse(readFileSync(root+'data/institutions.json','utf8'));
const mfr=JSON.parse(readFileSync(root+'data/manufacturers.json','utf8'));
const extra=JSON.parse(readFileSync(root+'data/vessel_extra.json','utf8'));
const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8').replace(/\bNaN\b/g,'null'));
const byP=Object.fromEntries(plat.platforms.map(p=>[p.platform_id,p]));
const byI=Object.fromEntries(inst.institutions.map(i=>[i.institution_id,i]));
const byM=Object.fromEntries(mfr.manufacturers.map(m=>[m.manufacturer_id,m]));
const platJs=readFileSync(root+'data/platforms.js','utf8');
const instJs=readFileSync(root+'data/institutions.js','utf8');
const extraJs=readFileSync(root+'data/vessel_extra.js','utf8');
const rvp=readFileSync(root+'assets/platforms.js','utf8');
const platformHtml=readFileSync(root+'platform.html','utf8');
const platformsHtml=readFileSync(root+'platforms.html','utf8');
const schema=readFileSync(root+'data/schema/Platform_Stage_3_2026-12-07.md','utf8');
const apply=readFileSync(root+'tools/apply_platform_stage_3.py','utf8');
const self=readFileSync(fileURLToPath(import.meta.url),'utf8');

const STAGE3=[
  'whoi-nereus','whoi-abe','geomar-jago','marum-quest4000','jamstec-shinkai2000',
  'hurl-pisces-iv','hurl-pisces-v','hurl-rcv150','mbari-tiburon',
  'jamstec-kaiko-original','usn-nr1','usn-sea-cliff','usn-turtle',
  'rutgers-remus','rutgers-wasteshark','rutgers-yuco',
];
const LOST=['whoi-nereus','whoi-abe','jamstec-kaiko-original'];
const ALIASES={'MV-1069':'mbari-tiburon','MV-0973':'jamstec-shinkai2000','MV-0878':'hurl-rcv150'};
const STATUSES=new Set(Object.keys(plat.status_labels||{}));
const CLASSES=new Set(plat.vehicle_classes||[]);

function parseAssign(js, name){
  const i=js.indexOf('window.'+name+'=');
  if(i<0)return null;
  let body=js.slice(i+('window.'+name+'=').length).trim();
  if(body.endsWith(';'))body=body.slice(0,-1);
  return JSON.parse(body);
}

function walkValues(p){
  const hits=[];
  const need=(sid,where)=>{
    if(!sid)hits.push(p.platform_id+' '+where+' has no source_id');
    else if(!plat.sources[sid])hits.push(p.platform_id+' '+where+' source_id '+sid+' is missing');
  };
  for(const a of p.affiliations||[])need(a.source_id,'affiliation '+a.institution_id+'/'+a.role);
  for(const s of p.specs||[]){
    if(s.value!=null||s.comment)need(s.source_id,'spec '+(s.label||''));
  }
  const d=p.depth_rating_m;
  if(d&&typeof d==='object'){
    if(d.value!=null)need(d.source_id,'depth_rating_m');
    if(d.observed_max&&d.observed_max.value!=null)need(d.observed_max.source_id,'depth_rating_m.observed_max');
  }
  for(const sv of p.support_vessels||[]){
    if(sv&&typeof sv==='object')need(sv.source_id,'support_vessel');
  }
  return hits;
}

function lineageTokens(p){
  const ln=p.lineage;
  if(!ln||typeof ln!=='object')return [];
  const out=[];
  for(const key of ['replaces','replaced_by']){
    const v=ln[key];
    if(Array.isArray(v))out.push(...v);
    else if(v)out.push(v);
  }
  return out;
}

function lineageExists(tok){
  if(byP[tok])return true;
  return plat.platforms.some(p=>p.name===tok||p.display_name===tok);
}

ok('exactly 16 Stage 3 ids exist',STAGE3.every(id=>byP[id])&&STAGE3.length===16,STAGE3.filter(id=>!byP[id]));
ok('Jaiabot was not added',!byP['rutgers-jaiabot']);
ok('unnamed Autonomous Surface Vehicle was not added',!plat.platforms.some(p=>/Autonomous Surface Vehicle/i.test(p.name||'')));
ok('rucool-uas status is still Unconfirmed',byP['rucool-uas']&&byP['rucool-uas'].status==='Unconfirmed');
ok('Rutgers named gliders were not rewritten',['rutgers-ru29','rutgers-ru43','rutgers-ru40','rutgers-ru33','rutgers-ru30','rutgers-ru34'].every(id=>byP[id]&&byP[id].platform_class==='glider'&&byP[id].manufacturer_id==='teledyne'));
ok('no public manufacturers page',!existsSync(root+'manufacturers.html'));

const classStatus=[];
for(const id of STAGE3){
  const p=byP[id];
  if(!CLASSES.has(p.platform_class))classStatus.push(id+' class '+p.platform_class);
  if(!STATUSES.has(p.status))classStatus.push(id+' status '+p.status);
  if(p.status==='Listed')classStatus.push(id+' still Listed');
  if(p.provenance&&Object.prototype.hasOwnProperty.call(p.provenance,'confidence'))classStatus.push(id+' has provenance.confidence');
}
ok('every Stage 3 class and status is in the vocabulary',classStatus.length===0,classStatus);
ok('Lost records are whoi-nereus, whoi-abe and jamstec-kaiko-original',LOST.every(id=>byP[id].status==='Lost')&&STAGE3.filter(id=>byP[id].status==='Lost').join()===LOST.join());
ok('hurl-pisces-iv is Dormant',byP['hurl-pisces-iv'].status==='Dormant');
ok('other retired adds are Retired',['geomar-jago','marum-quest4000','jamstec-shinkai2000','hurl-pisces-v','hurl-rcv150','mbari-tiburon','usn-nr1','usn-sea-cliff','usn-turtle'].every(id=>byP[id].status==='Retired'));
ok('usn-nr1 is HOV',byP['usn-nr1'].platform_class==='HOV');
ok('usn-sea-cliff has no WHOI-NDSF operator role',!(byP['usn-sea-cliff'].affiliations||[]).some(a=>a.institution_id==='whoi-ndsf'));
ok('usn-sea-cliff keeps USN owner, Retired status and 1998 source',byP['usn-sea-cliff'].status==='Retired'&&byP['usn-sea-cliff'].affiliations.some(a=>a.institution_id==='usn'&&a.role==='owner'&&a.source_id==='whoi-seacliff-1998')&&(byP['usn-sea-cliff'].source_ids||[]).includes('whoi-seacliff-1998'));
ok('usn-sea-cliff notes the 1998 WHOI custody transfer without an operator role',(byP['usn-sea-cliff'].notes||[]).includes('Custody transferred to WHOI in 1998.'));
ok('whoi-ndsf listings do not include Sea Cliff',!plat.platforms.filter(p=>(p.affiliations||[]).some(a=>a.institution_id==='whoi-ndsf')).some(p=>p.platform_id==='usn-sea-cliff'));
ok('whoi-nereus is HROV',byP['whoi-nereus'].platform_class==='HROV');
ok('rutgers-remus is AUV with null quantity and manufacturer',byP['rutgers-remus'].platform_class==='AUV'&&byP['rutgers-remus'].quantity==null&&byP['rutgers-remus'].manufacturer_id==null&&byP['rutgers-remus'].model==null);
ok('rutgers-wasteshark is USV',byP['rutgers-wasteshark'].platform_class==='USV'&&byP['rutgers-wasteshark'].quantity==null&&byP['rutgers-wasteshark'].manufacturer_id==null);
ok('rutgers-yuco is AUV',byP['rutgers-yuco'].platform_class==='AUV'&&byP['rutgers-yuco'].quantity==null&&byP['rutgers-yuco'].manufacturer_id==null);
ok('Rutgers Stage 3 operator is rutgers',['rutgers-remus','rutgers-wasteshark','rutgers-yuco'].every(id=>byP[id].affiliations.some(a=>a.institution_id==='rutgers'&&a.role==='operator'&&a.source_id==='rucool-robotics')));
ok('whoi-nereus 9990 m is a spec, not depth_rating_m',(()=>{const s=(byP['whoi-nereus'].specs||[]).find(x=>x.label==='Depth reached when lost');return s&&s.value===9990&&s.source_id==='whoi-nereus-lost'&&byP['whoi-nereus'].depth_rating_m==null})());
ok('marum-quest4000 manufacturer_id is schilling-robotics',byP['marum-quest4000'].manufacturer_id==='schilling-robotics'&&byM['schilling-robotics']);
ok('geomar-jago operator is geomar-st',byP['geomar-jago'].affiliations.some(a=>a.institution_id==='geomar-st'&&a.role==='operator'));

const srcHits=STAGE3.flatMap(id=>walkValues(byP[id]));
ok('every stored Stage 3 value has a source_id that exists',srcHits.length===0,srcHits.slice(0,12));

const mfrHits=STAGE3.filter(id=>{
  const mid=byP[id].manufacturer_id;
  return mid!=null&&!byM[mid];
});
ok('every Stage 3 manufacturer_id exists in manufacturers.json',mfrHits.length===0,mfrHits);

const linHits=STAGE3.flatMap(id=>lineageTokens(byP[id]).filter(t=>t&&!lineageExists(t)).map(t=>id+' '+t));
ok('every Stage 3 lineage target exists',linHits.length===0,linHits);
ok('mbari-tiburon is replaced by mbari-doc-ricketts',(byP['mbari-tiburon'].lineage.replaced_by||[]).includes('mbari-doc-ricketts')&&byP['mbari-doc-ricketts']);
ok('whoi-abe is replaced by whoi-sentry',(byP['whoi-abe'].lineage.replaced_by||[]).includes('whoi-sentry')&&byP['whoi-sentry']);
ok('marum-quest4000 is replaced by marum-quest5000',(byP['marum-quest4000'].lineage.replaced_by||[]).includes('marum-quest5000')&&byP['marum-quest5000']);

const aliases=extra.platform_aliases||{};
const vidset=new Set(vessels.map(v=>v.id));
ok('Stage 3 aliases map to the new records',Object.entries(ALIASES).every(([k,v])=>aliases[k]===v));
ok('every platform_aliases key is in vessels.json',Object.keys(aliases).every(k=>vidset.has(k)),Object.keys(aliases).filter(k=>!vidset.has(k)));
ok('every platform_aliases value is in platforms.json',Object.values(aliases).every(v=>byP[v]),Object.values(aliases).filter(v=>!byP[v]));
ok('Argo II stays unaliased',!aliases['MV-0094']);
ok('aliased Stage 3 records carry vessel_id and legacy_ids',['mbari-tiburon','jamstec-shinkai2000','hurl-rcv150'].every(id=>byP[id].vessel_id&&(byP[id].legacy_ids||[]).includes(byP[id].vessel_id)));
ok('new legacy_vessel_record URLs stay on researchvessels.org',['mbari-tiburon','jamstec-shinkai2000','hurl-rcv150'].every(id=>{const r=byP[id].legacy_vessel_record||{};return !r.url||/researchvessels\.org/i.test(r.url)}));
ok('aliased MV ids were dropped from institution vessel_ids',inst.institutions.every(i=>!(i.vessel_ids||[]).some(v=>Object.prototype.hasOwnProperty.call(ALIASES,v))));

ok('platform Lost is not mapped to Retired',/if\(l==='lost'\)return 'Lost'/.test(rvp)&&!/l==='lost'\)return 'Retired'/.test(rvp));
ok('Lost, Retired and Dormant are filter statuses',/const STATUSES=Object\.freeze\(\['Active','Unknown','Probable','Dormant','Unconfirmed','Under Construction','Retired','Lost'\]\)/.test(rvp)&&/P\.STATUSES\.forEach\(s=>\$\('status'\)\.append/.test(platformsHtml));
ok('platform page renders status, lineage arrays and extra_urls',/P\.statusBadge\(p\.status\)/.test(platformHtml)&&/Array\.isArray\(v\)/.test(platformHtml)&&/extra_urls/.test(platformHtml));
ok('platforms.html filters with P.normStatus so Lost stays Lost',/P\.normStatus\(p\.status\)===s/.test(platformsHtml));

const pTwin=parseAssign(platJs,'RV_PLATFORMS');
const iTwin=parseAssign(instJs,'RV_INSTITUTIONS');
const eTwin=parseAssign(extraJs,'RV_EXTRA');
ok('platforms.js twin matches platforms.json',JSON.stringify(pTwin)===JSON.stringify(plat));
ok('institutions.js twin matches institutions.json',JSON.stringify(iTwin)===JSON.stringify(inst));
ok('vessel_extra.js twin matches vessel_extra.json',JSON.stringify(eTwin)===JSON.stringify(extra));

ok('platform_count_direct matches direct affiliation counts',inst.institutions.every(i=>i.platform_count_direct===plat.platforms.filter(p=>(p.affiliations||[]).some(a=>a.institution_id===i.institution_id)).length));
ok('every affiliation institution_id resolves',plat.platforms.every(p=>(p.affiliations||[]).every(a=>byI[a.institution_id])));

const val=spawnSync('python3',[root+'tools/apply_platform_stage_3.py','--validate'],{encoding:'utf8'});
ok('apply --validate exits 0',val.status===0,val.stdout.slice(0,400)+val.stderr.slice(0,200));

ok('new Stage 3 files have no em or en dash',[schema,apply,self].every(t=>typeof t==='string'&&!DASH.test(t)));
// AIS vendor-name screening happens in the private pre-merge review.
ok('new Stage 3 docs and apply script omit vendor names the owner asked to leave out',![schema,apply].some(t=>/VesselConnect/i.test(t)));

const dashHits=[];
function scan(obj,path){
  if(obj&&typeof obj==='object'){
    if(Array.isArray(obj))obj.forEach((v,i)=>scan(v,path+'['+i+']'));
    else Object.entries(obj).forEach(([k,v])=>scan(v,path+'.'+k));
  }else if(typeof obj==='string'&&DASH.test(obj))dashHits.push(path);
}
STAGE3.forEach(id=>scan(byP[id],id));
ok('Stage 3 records have no em or en dash',dashHits.length===0,dashHits.slice(0,8));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('platform_stage_3_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
