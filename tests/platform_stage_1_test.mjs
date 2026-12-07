// Stage 1 platform registry groundwork: drill class, Lost status, manufacturer_id, aliases, sources.
import {readFileSync} from 'node:fs';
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
const mfrJs=readFileSync(root+'data/manufacturers.js','utf8');
const extraJs=readFileSync(root+'data/vessel_extra.js','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const rvp=readFileSync(root+'assets/platforms.js','utf8');
const platformHtml=readFileSync(root+'platform.html','utf8');
const platformsHtml=readFileSync(root+'platforms.html','utf8');
const mfrHtml=readFileSync(root+'manufacturers.html','utf8');
const about=readFileSync(root+'about.html','utf8');
const schema=readFileSync(root+'data/schema/Platform_Stage_1_2026-12-07.md','utf8');
const apply=readFileSync(root+'tools/apply_platform_stage_1.py','utf8');
const self=readFileSync(fileURLToPath(import.meta.url),'utf8');

function parseAssign(js, name){
  const i=js.indexOf('window.'+name+'=');
  if(i<0)return null;
  let body=js.slice(i+('window.'+name+'=').length).trim();
  if(body.endsWith(';'))body=body.slice(0,-1);
  return JSON.parse(body);
}

ok('schema_version stays 0.5-draft',plat.schema_version==='0.5-draft',plat.schema_version);
ok('drill is a vehicle class',(plat.vehicle_classes||[]).includes('drill')&&/drill/.test(rvp)&&/VEHICLE_CLASSES=Object\.freeze\(\[.*'drill'/.test(app));
ok('Lost and Dormant are platform statuses',plat.status_labels.Lost&&plat.status_labels.Dormant&&!Object.prototype.hasOwnProperty.call(plat.status_labels,'Listed')&&/Lost/.test(rvp)&&/Dormant/.test(rvp));
ok('platform Lost is not mapped to Retired',/if\(l==='lost'\)return 'Lost'/.test(rvp)&&!/l==='lost'\)return 'Retired'/.test(rvp));
ok('ships still map lost to Retired and keep Listed',/l==='lost'\)return 'Retired'/.test(app)&&/STATUS_LEVELS=Object\.freeze\(\['Active','Listed'/.test(app));
ok('Lost badge uses theme tokens',/Lost:'bg-dark-subtle text-dark-emphasis border'/.test(rvp));
ok('about.html describes Lost as platforms only',/Platforms only: reported lost at sea/.test(about)&&/Ships that were lost stay Retired/.test(about));

ok('every platform has manufacturer_id (string or null)',plat.platforms.every(p=>'manufacturer_id' in p&&(p.manufacturer_id==null||typeof p.manufacturer_id==='string')));
ok('every non-null manufacturer_id exists in manufacturers.json',plat.platforms.every(p=>p.manufacturer_id==null||Object.prototype.hasOwnProperty.call(byM,p.manufacturer_id)));
ok('manufacturer parent_id values exist',mfr.manufacturers.every(m=>!m.parent_id||Object.prototype.hasOwnProperty.call(byM,m.parent_id)));
ok('teledyne id is kept and parent is teledyne-marine',byM.teledyne&&byM.teledyne.name==='Teledyne Webb Research'&&byM.teledyne.parent_id==='teledyne-marine'&&byM['teledyne-marine']);
ok('hydroid parent_id is hii',byM.hydroid&&byM.hydroid.parent_id==='hii'&&byM.hii);
ok('UG2 rows have the new fields',['alseamar','rbr','rockland-scientific','sea-bird-scientific','teledyne','marine-robotic-vehicles--mrv','asl-environmental-sciences'].every(id=>byM[id]&&'country' in byM[id]&&'aliases' in byM[id]&&'parent_id' in byM[id]&&'source_ids' in byM[id]));

const aliases=extra.platform_aliases||{};
const vidset=new Set(vessels.map(v=>v.id));
ok('every platform_aliases key is in vessels.json',Object.keys(aliases).every(k=>vidset.has(k)),Object.keys(aliases).filter(k=>!vidset.has(k)));
ok('every platform_aliases value is in platforms.json',Object.values(aliases).every(v=>byP[v]),Object.values(aliases).filter(v=>!byP[v]));
ok('MV-0495 aliases to jamstec-kaiko only among the new keys',aliases['MV-0495']==='jamstec-kaiko'&&!aliases['MV-1110']&&!aliases['MV-1069']&&!aliases['MV-0896']&&!aliases['MV-0094']);
ok('jamstec-kaiko carries vessel_id MV-0495',byP['jamstec-kaiko'].vessel_id==='MV-0495'&&(byP['jamstec-kaiko'].legacy_ids||[]).includes('MV-0495'));
ok('Kaiko legacy record has no VesselConnect URL',!/vesselconnect/i.test(JSON.stringify(byP['jamstec-kaiko'].legacy_vessel_record||{})));

ok('new institutions exist and saildrone is not duplicated',['mbari','gfoe','cssf','uh-manoa','hurl','idsse','ndsc','niot','uib'].every(id=>byI[id])&&inst.institutions.filter(i=>i.institution_id==='saildrone').length===1);
ok('SOI and OET ROR ids are set',byI.soi.ror_id==='https://ror.org/02bkxyz57'&&byI.soi.country==='US'&&byI.oet.ror_id==='https://ror.org/00rnnfh78');
ok('UiB ROR is 03zga2b32',byI.uib.ror_id==='https://ror.org/03zga2b32'&&(byI.uib.source_ids||[]).includes('ror-uib'));
ok('MBARI vessel_ids stay empty (operator strings include (MBARI))',Array.isArray(byI.mbari.vessel_ids)&&byI.mbari.vessel_ids.length===0);

ok('ifr-nautile-detail and gfoe-dd-seirios sources exist',plat.sources['ifr-nautile-detail']&&plat.sources['gfoe-dd-seirios']&&plat.sources['hii-hydroid-acq']);
ok('Nautile endurance is blank with both Ifremer quotes',(()=>{const s=(byP['ifremer-nautile'].specs||[]).find(x=>x.label==='Endurance');return s&&s.value==null&&/11 h/.test(s.comment)&&/8 h/.test(s.comment)&&/disagree/.test(s.comment)})());
ok('Ulyx endurance is 16 to 21 h from ifr-ulyx-detail',(()=>{const s=(byP['ifremer-ulyx'].specs||[]).find(x=>x.label==='Endurance');return s&&Array.isArray(s.value)&&s.value[0]===16&&s.value[1]===21&&s.source_id==='ifr-ulyx-detail'})());
ok('Ulyx speed uses the Ifremer m/s wording',(()=>{const s=(byP['ifremer-ulyx'].specs||[]).find(x=>x.label==='Speed');return s&&typeof s.value==='string'&&/1\.5 m\/s/.test(s.value)&&s.source_id==='ifr-ulyx-detail'})());

ok('navy-mk18-mod1 manufacturer is cleared',byP['navy-mk18-mod1'].manufacturer==null&&byP['navy-mk18-mod1'].manufacturer_id==null&&/maker not stated/.test(byP['navy-mk18-mod1'].manufacturer_note||''));
ok('navy-mk18-mod2 manufacturer_id is hydroid',byP['navy-mk18-mod2'].manufacturer_id==='hydroid'&&byP['navy-mk18-mod2'].manufacturer_basis==='operator_page');
ok('navy-knifefish manufacturer_id is general-dynamics-mission-systems',byP['navy-knifefish'].manufacturer_id==='general-dynamics-mission-systems');
ok('navy-orca manufacturer_id is boeing with HII partner note',byP['navy-orca-xluuv'].manufacturer_id==='boeing'&&/Huntington Ingalls/.test(byP['navy-orca-xluuv'].manufacturer_note||''));
ok('noaa-aoml-hurricane-gliders manufacturer and model are null',byP['noaa-aoml-hurricane-gliders'].manufacturer==null&&byP['noaa-aoml-hurricane-gliders'].model==null&&byP['noaa-aoml-hurricane-gliders'].manufacturer_id==null);
ok('ud-ecomapper manufacturer_id stays null',byP['ud-ecomapper'].manufacturer_id==null);
ok('ud-otis-rov model is OTIS and manufacturer is null',byP['ud-otis-rov'].model==='OTIS'&&byP['ud-otis-rov'].manufacturer==null&&/Tiburon Subsea/.test(byP['ud-otis-rov'].model_note||''));
ok('anfog-seaglider manufacturer_id is null and design note is in model_note',byP['anfog-seaglider'].manufacturer_id==null&&byP['anfog-seaglider'].manufacturer==null&&/University of Washington/.test(byP['anfog-seaglider'].model_note||''));
ok('maker-page basis on ud_275, sams-remus, noaa-uxsoc-kelpie',['ud_275','sams-remus','noaa-uxsoc-kelpie'].every(id=>byP[id].manufacturer_basis==='maker_page_product_name'&&byP[id].manufacturer_id));
ok('GFOE developer affiliation on Deep Discoverer and Seirios',byP['noaa-deep-discoverer'].affiliations.some(a=>a.institution_id==='gfoe'&&a.role==='developer')&&byP['noaa-seirios'].affiliations.some(a=>a.institution_id==='gfoe'&&a.role==='developer'));
ok('six rutgers-ru records have manufacturer_id teledyne',['rutgers-ru29','rutgers-ru43','rutgers-ru40','rutgers-ru33','rutgers-ru30','rutgers-ru34'].every(id=>byP[id]&&byP[id].manufacturer_id==='teledyne'));
ok('no Stage 2 platform ids were added',!byP['mbari-ventana']&&!byP['cssf-ropos']&&!byP['whoi-nereus']&&plat.platforms.length===99);

ok('platform page uses manufacturerOf, not innerHTML with data',/manufacturerOf/.test(platformHtml)&&!/innerHTML/.test(platformHtml)&&/manufacturerOf/.test(rvp));
ok('manufacturers.html groups with RV.h and has no innerHTML with data',/findMfr/.test(mfrHtml)&&/mfrData/.test(mfrHtml)&&!/innerHTML/.test(mfrHtml)&&/RV\.h/.test(mfrHtml));
ok('Ships nav lists Manufacturers after Institutions; Home stays first',/const SHIPS=\[\['vessels\.html','Vessels'\].*\['institutions\.html','Institutions'\],\['manufacturers\.html','Manufacturers'/.test(app)&&/const TOP=\[\s*\['index\.html','Home'\]/.test(app));

const pTwin=parseAssign(platJs,'RV_PLATFORMS');
const iTwin=parseAssign(instJs,'RV_INSTITUTIONS');
const mTwin=parseAssign(mfrJs,'RV_MANUFACTURERS');
ok('platforms.js twin matches platforms.json',JSON.stringify(pTwin)===JSON.stringify(plat));
ok('institutions.js twin matches institutions.json',JSON.stringify(iTwin)===JSON.stringify(inst));
ok('manufacturers.js twin matches manufacturers.json',JSON.stringify(mTwin)===JSON.stringify(mfr));

const extraTwin=parseAssign(extraJs,'RV_EXTRA');
ok('vessel_extra.js twin matches vessel_extra.json',JSON.stringify(extraTwin)===JSON.stringify(extra));

const val=spawnSync('python3',[root+'tools/apply_platform_stage_1.py','--validate'],{encoding:'utf8'});
ok('apply --validate exits 0',val.status===0,val.stdout.slice(0,400)+val.stderr.slice(0,200));

const sm=readFileSync(root+'sitemap.xml','utf8');
ok('sitemap lists manufacturers.html and the new institutions',sm.includes('manufacturers.html')&&['mbari','gfoe','cssf','uh-manoa','hurl','idsse','ndsc','niot','uib'].every(id=>sm.includes('institution.html?id='+id+'<')));

ok('new Stage 1 files have no em or en dash',[schema,apply,self,mfrHtml].every(t=>typeof t==='string'&&!DASH.test(t)));
ok('new Stage 1 docs and apply script omit vendor names the owner asked to leave out',![schema,apply,mfrHtml].some(t=>/Spire|VesselConnect/i.test(t)));

ok('platform_count_direct matches direct affiliation counts',inst.institutions.every(i=>i.platform_count_direct===plat.platforms.filter(p=>(p.affiliations||[]).some(a=>a.institution_id===i.institution_id)).length));
ok('every affiliation institution_id resolves',plat.platforms.every(p=>(p.affiliations||[]).every(a=>byI[a.institution_id])));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('platform_stage_1_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
