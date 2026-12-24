// Uncrewed catalog Stage 1: US gaps and Canada fleet records.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const plat=JSON.parse(readFileSync(root+'data/platforms.json','utf8'));
const inst=JSON.parse(readFileSync(root+'data/institutions.json','utf8'));
const byP=Object.fromEntries(plat.platforms.map(p=>[p.platform_id,p]));
const byI=Object.fromEntries(inst.institutions.map(i=>[i.institution_id,i]));
const sitemap=readFileSync(root+'sitemap.xml','utf8');
const apply=readFileSync(root+'tools/apply_platform_stage_4.py','utf8');
const schema=readFileSync(root+'data/schema/Platform_Uncrewed_Stage_1_2026-12-24.md','utf8');

const STAGE4=['scripps-spray','uw-apl-seagliders','ooi-gliders','ooi-moorings','cproof-gliders','otn-slocum-gliders','otn-wave-gliders'];
const INSTS=['uw-apl','ooi','c-proof','dfo','otn'];
const STATUSES=new Set(Object.keys(plat.status_labels||{}));

ok('7 Stage 1 platform records exist',STAGE4.every(id=>byP[id]),STAGE4.filter(id=>!byP[id]));
ok('5 Stage 1 institutions exist',INSTS.every(id=>byI[id])&&byI.scripps,INSTS.filter(id=>!byI[id]));
ok('every Stage 1 record is collection International',STAGE4.every(id=>byP[id].collection==='International'));
ok('every Stage 1 status is in the vocabulary and is not Listed',STAGE4.every(id=>STATUSES.has(byP[id].status)&&byP[id].status!=='Listed'));
ok('six fleets are Active and OTN Wave Gliders are Unknown',STAGE4.filter(id=>id!=='otn-wave-gliders').every(id=>byP[id].status==='Active')&&byP['otn-wave-gliders'].status==='Unknown');
ok('classes match the fleet types',['scripps-spray','uw-apl-seagliders','ooi-gliders','cproof-gliders','otn-slocum-gliders'].every(id=>byP[id].platform_class==='glider')&&byP['ooi-moorings'].platform_class==='mooring'&&byP['otn-wave-gliders'].platform_class==='USV');
ok('quantities are stored only where the operator states them',byP['scripps-spray'].quantity==null&&byP['uw-apl-seagliders'].quantity==null&&byP['ooi-gliders'].quantity==null&&byP['ooi-moorings'].quantity==null&&byP['cproof-gliders'].quantity===13&&byP['otn-slocum-gliders'].quantity===11&&byP['otn-wave-gliders'].quantity===3);
ok('scripps-spray is distinct from whoi-spray',(byP['scripps-spray'].distinct_from||[]).includes('whoi-spray')&&byP['whoi-spray']);
ok('scripps-spray operating depth is not stored as a depth rating',(()=>{const p=byP['scripps-spray'];const specs=p.specs||[];const op=specs.find(s=>s.label==='Operating depth'&&s.value===1000);return p.depth_rating_m==null&&op&&op.canon!=='depth_rating'&&!specs.some(s=>s.canon==='depth_rating'||s.label==='Depth rating')&&(p.provenance.gaps||[]).includes('depth rating')})());
ok('C-PROOF operator is c-proof and DFO is funder',byP['cproof-gliders'].affiliations.some(a=>a.institution_id==='c-proof'&&a.role==='operator')&&byP['cproof-gliders'].affiliations.some(a=>a.institution_id==='dfo'&&a.role==='funder')&&!byP['cproof-gliders'].affiliations.some(a=>a.institution_id==='dfo'&&a.role==='operator'));
ok('sitemap lists the new platform and institution pages',STAGE4.every(id=>sitemap.includes('platform.html?id='+id+'<'))&&INSTS.every(id=>sitemap.includes('institution.html?id='+id+'<')));
ok('Stage 1 records and sources have no em or en dashes',STAGE4.every(id=>!DASH.test(JSON.stringify(byP[id])))&&!DASH.test(schema)&&!DASH.test(apply));
ok('Stage 1 records store no contacts',STAGE4.every(id=>(byP[id].contacts||[]).length===0));
ok('Stage 1 records store no email addresses',STAGE4.every(id=>!/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(JSON.stringify(byP[id]))));

const v=spawnSync('python3',['tools/apply_platform_stage_4.py','--validate'],{cwd:root,encoding:'utf8'});
ok('apply_platform_stage_4.py --validate passes',v.status===0,v.stdout+v.stderr);
const c=spawnSync('python3',['tools/apply_platform_stage_4.py','--check'],{cwd:root,encoding:'utf8'});
ok('apply_platform_stage_4.py --check reports no stale output',c.status===0,c.stdout+c.stderr);

const failed=checks.filter(c=>!c.pass);
for(const c of checks)console.log((c.pass?'ok ':'FAIL ')+c.name+(c.pass||c.info==null?'':' '+JSON.stringify(c.info)));
console.log(failed.length?failed.length+' failed':checks.length+' passed');
process.exit(failed.length?1:0);
