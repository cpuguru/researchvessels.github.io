// Stage 2 platform registry: 30 batch 1 platform records, aliases, sourced values.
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
const schema=readFileSync(root+'data/schema/Platform_Stage_2_2026-12-07.md','utf8');
const apply=readFileSync(root+'tools/apply_platform_stage_2.py','utf8');
const self=readFileSync(fileURLToPath(import.meta.url),'utf8');

const STAGE2=[
  'whoi-deepsea-challenger','whoi-deep-see','whoi-stingray-isiis','whoi-seasoar',
  'mbari-ventana','mbari-doc-ricketts','mbari-minirov','mbari-mapping-auv','mbari-i2map',
  'mbari-gulper','mbari-lrauv','mbari-mola-auv','mbari-benthic-rover',
  'oet-hercules','oet-argus','oet-little-hercules','soi-subastian',
  'geomar-anton-luise','marum-mebo70','marum-mebo200',
  'jamstec-hyper-dolphin','jamstec-deep-tow','imr-aglantha','niwa-dtis',
  'ndsc-jiaolong','idsse-shenhaiyongshi','idsse-fendouzhe','niot-rosub6000',
  'niot-matsya6000','cssf-ropos',
];
const ALIASES={'MV-1110':'mbari-ventana','MV-0896':'cssf-ropos','MV-0430':'jamstec-hyper-dolphin'};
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

ok('exactly 30 Stage 2 ids exist',STAGE2.every(id=>byP[id])&&STAGE2.length===30,STAGE2.filter(id=>!byP[id]));
ok('Stage 3 retired/lost ids were not added',!byP['whoi-nereus']&&!byP['mbari-tiburon']&&!byP['jamstec-shinkai2000']);
ok('no public manufacturers page',!existsSync(root+'manufacturers.html'));

const classStatus=[];
for(const id of STAGE2){
  const p=byP[id];
  if(!CLASSES.has(p.platform_class))classStatus.push(id+' class '+p.platform_class);
  if(!STATUSES.has(p.status))classStatus.push(id+' status '+p.status);
  if(p.status==='Listed')classStatus.push(id+' still Listed');
}
ok('every Stage 2 class and status is in the vocabulary',classStatus.length===0,classStatus);

ok('mbari-benthic-rover is AUV',byP['mbari-benthic-rover'].platform_class==='AUV');
ok('oet-argus is ROV',byP['oet-argus'].platform_class==='ROV');
ok('marum-mebo70 and mebo200 are drill',byP['marum-mebo70'].platform_class==='drill'&&byP['marum-mebo200'].platform_class==='drill');
ok('niot-matsya6000 is Under Construction',byP['niot-matsya6000'].status==='Under Construction');
ok('ndsc-jiaolong has no rated depth',!byP['ndsc-jiaolong'].depth_rating_m||byP['ndsc-jiaolong'].depth_rating_m.value==null);

const srcHits=STAGE2.flatMap(id=>walkValues(byP[id]));
ok('every stored Stage 2 value has a source_id that exists',srcHits.length===0,srcHits.slice(0,12));

const mfrHits=STAGE2.filter(id=>{
  const mid=byP[id].manufacturer_id;
  return mid!=null&&!byM[mid];
});
ok('every Stage 2 manufacturer_id exists in manufacturers.json',mfrHits.length===0,mfrHits);
ok('manufacturer_id set only where the spec named a maker',byP['whoi-deepsea-challenger'].manufacturer_id==='acheron-project'&&byP['whoi-seasoar'].manufacturer_id==='chelsea-instruments'&&byP['mbari-ventana'].manufacturer_id==='ise'&&byP['geomar-anton-luise'].manufacturer_id==='iqua-robotics'&&byP['marum-mebo200'].manufacturer_id==='bauer-maschinen'&&byP['marum-mebo70'].manufacturer_id==null&&byP['cssf-ropos'].manufacturer_id==null);

const aliases=extra.platform_aliases||{};
const vidset=new Set(vessels.map(v=>v.id));
ok('Stage 2 aliases map to the new records',Object.entries(ALIASES).every(([k,v])=>aliases[k]===v));
ok('every platform_aliases key is in vessels.json',Object.keys(aliases).every(k=>vidset.has(k)),Object.keys(aliases).filter(k=>!vidset.has(k)));
ok('every platform_aliases value is in platforms.json',Object.values(aliases).every(v=>byP[v]),Object.values(aliases).filter(v=>!byP[v]));
ok('Tiburon, Shinkai 2000, RCV-150 and Argo II stay unaliased',!aliases['MV-1069']&&!aliases['MV-0973']&&!aliases['MV-0878']&&!aliases['MV-0094']);
ok('aliased Stage 2 records carry vessel_id and legacy_ids',['mbari-ventana','cssf-ropos','jamstec-hyper-dolphin'].every(id=>byP[id].vessel_id&&(byP[id].legacy_ids||[]).includes(byP[id].vessel_id)));
ok('new legacy_vessel_record URLs stay on researchvessels.org',['mbari-ventana','cssf-ropos','jamstec-hyper-dolphin'].every(id=>{const r=byP[id].legacy_vessel_record||{};return !r.url||/researchvessels\.org/i.test(r.url)}));

ok('geomar-anton-luise is a class record of two Girona 500 units',byP['geomar-anton-luise'].quantity===2&&byP['geomar-anton-luise'].model==='Girona 500');
ok('mbari-lrauv quantity is null with a class-record note',byP['mbari-lrauv'].quantity==null&&/class record/.test(byP['mbari-lrauv'].quantity_note||''));
ok('mbari-mapping-auv quantity is 2',byP['mbari-mapping-auv'].quantity===2);
ok('whoi-deepsea-challenger owner and operator are WHOI',byP['whoi-deepsea-challenger'].affiliations.some(a=>a.institution_id==='whoi'&&a.role==='owner')&&byP['whoi-deepsea-challenger'].affiliations.some(a=>a.institution_id==='whoi'&&a.role==='operator'));
ok('cssf-ropos developer and operator are CSSF',byP['cssf-ropos'].affiliations.some(a=>a.institution_id==='cssf'&&a.role==='developer')&&byP['cssf-ropos'].affiliations.some(a=>a.institution_id==='cssf'&&a.role==='operator'));
ok('jamstec-hyper-dolphin has jamstec owner and no operator affiliation',byP['jamstec-hyper-dolphin'].affiliations.some(a=>a.institution_id==='jamstec'&&a.role==='owner')&&!byP['jamstec-hyper-dolphin'].affiliations.some(a=>a.role==='operator'));
ok('imr-aglantha has no owner/operator affiliation pending confirmation',!(byP['imr-aglantha'].affiliations||[]).length);
ok('aliased MV ids were dropped from institution vessel_ids',inst.institutions.every(i=>!(i.vessel_ids||[]).some(v=>Object.prototype.hasOwnProperty.call(ALIASES,v))));

ok('observed depth still renders when rated value is null',/if\(p\.depth_rating_m\)/.test(platformHtml)&&/observed_max/.test(platformHtml));
ok('COUNTRY map includes NZ',/NZ:'New Zealand'/.test(rvp));

const pTwin=parseAssign(platJs,'RV_PLATFORMS');
const iTwin=parseAssign(instJs,'RV_INSTITUTIONS');
const eTwin=parseAssign(extraJs,'RV_EXTRA');
ok('platforms.js twin matches platforms.json',JSON.stringify(pTwin)===JSON.stringify(plat));
ok('institutions.js twin matches institutions.json',JSON.stringify(iTwin)===JSON.stringify(inst));
ok('vessel_extra.js twin matches vessel_extra.json',JSON.stringify(eTwin)===JSON.stringify(extra));

ok('platform_count_direct matches direct affiliation counts',inst.institutions.every(i=>i.platform_count_direct===plat.platforms.filter(p=>(p.affiliations||[]).some(a=>a.institution_id===i.institution_id)).length));
ok('every affiliation institution_id resolves',plat.platforms.every(p=>(p.affiliations||[]).every(a=>byI[a.institution_id])));

const val=spawnSync('python3',[root+'tools/apply_platform_stage_2.py','--validate'],{encoding:'utf8'});
ok('apply --validate exits 0',val.status===0,val.stdout.slice(0,400)+val.stderr.slice(0,200));

ok('new Stage 2 files have no em or en dash',[schema,apply,self].every(t=>typeof t==='string'&&!DASH.test(t)));
ok('new Stage 2 docs and apply script omit vendor names the owner asked to leave out',![schema,apply].some(t=>/Spire|VesselConnect/i.test(t)));

const dashHits=[];
function scan(obj,path){
  if(obj&&typeof obj==='object'){
    if(Array.isArray(obj))obj.forEach((v,i)=>scan(v,path+'['+i+']'));
    else Object.entries(obj).forEach(([k,v])=>scan(v,path+'.'+k));
  }else if(typeof obj==='string'&&DASH.test(obj))dashHits.push(path);
}
STAGE2.forEach(id=>scan(byP[id],id));
ok('Stage 2 records have no em or en dash',dashHits.length===0,dashHits.slice(0,8));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('platform_stage_2_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
