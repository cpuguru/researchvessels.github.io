// Uncrewed catalog Stage 4: European and UK fleet records.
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
const apply=readFileSync(root+'tools/apply_platform_stage_6.py','utf8');
const schema=readFileSync(root+'data/schema/Platform_Uncrewed_Stage_4_2026-12-27.md','utf8');
const runAll=readFileSync(root+'tests/run_all.sh','utf8');

const IDS=['voto-gliders','voto-sailbuoys','socib-gliders','plocan-gliders','ogs-gliders','geomar-gliders','cnrs-ping-gliders','imr-sounder-usvs','awi-paul-3000'];
const INSTS=['voto','socib','plocan','ogs','cnrs','ping','awi'];
const STATUSES=new Set(Object.keys(plat.status_labels||{}));

ok('9 Stage 4 platform records exist',IDS.every(id=>byP[id]),IDS.filter(id=>!byP[id]));
ok('7 Stage 4 institutions exist',INSTS.every(id=>byI[id]),INSTS.filter(id=>!byI[id]));
ok('ping is nested under cnrs',byI.ping&&byI.ping.parent_id==='cnrs');
ok('every Stage 4 record is collection International',IDS.every(id=>byP[id].collection==='International'));
ok('every Stage 4 status is in the vocabulary and is not Listed',IDS.every(id=>STATUSES.has(byP[id].status)&&byP[id].status!=='Listed'));
ok('eight fleets are Active and VOTO Sailbuoys stay Unknown',IDS.filter(id=>id!=='voto-sailbuoys').every(id=>byP[id].status==='Active')&&byP['voto-sailbuoys'].status==='Unknown'&&byP['cnrs-ping-gliders'].status==='Active'&&byP['cnrs-ping-gliders'].status_date==='2026-11-16');
ok('classes match the fleet types',['voto-gliders','socib-gliders','plocan-gliders','ogs-gliders','geomar-gliders','cnrs-ping-gliders'].every(id=>byP[id].platform_class==='glider')&&byP['voto-sailbuoys'].platform_class==='USV'&&byP['imr-sounder-usvs'].platform_class==='USV'&&byP['awi-paul-3000'].platform_class==='AUV');
ok('quantities are stored only where the operator states them',byP['voto-gliders'].quantity===19&&byP['voto-sailbuoys'].quantity===4&&byP['socib-gliders'].quantity==null&&byP['plocan-gliders'].quantity===8&&byP['ogs-gliders'].quantity===7&&byP['geomar-gliders'].quantity==null&&byP['cnrs-ping-gliders'].quantity==null&&byP['imr-sounder-usvs'].quantity===2&&byP['awi-paul-3000'].quantity===1);
ok('imr-sounder-usvs is distinct from the IMR glider and kayak drone',(byP['imr-sounder-usvs'].distinct_from||[]).includes('imr-frigg')&&(byP['imr-sounder-usvs'].distinct_from||[]).includes('imr-kayak-drone'));
ok('PING operator is ping and CNRS is owner',byP['cnrs-ping-gliders'].affiliations.some(a=>a.institution_id==='ping'&&a.role==='operator')&&byP['cnrs-ping-gliders'].affiliations.some(a=>a.institution_id==='cnrs'&&a.role==='owner'));
ok('GEOMAR and IMR institutions are reused',byP['geomar-gliders'].affiliations.some(a=>a.institution_id==='geomar'&&a.role==='operator')&&byP['imr-sounder-usvs'].affiliations.some(a=>a.institution_id==='imr'&&a.role==='operator'));
ok('Active records cite a dated status',IDS.filter(id=>byP[id].status==='Active').every(id=>/20\d\d-\d\d-\d\d/.test(byP[id].status_date||'')&&/20\d\d/.test(byP[id].status_basis||'')));
ok('sitemap lists the new platform and institution pages',IDS.every(id=>sitemap.includes('platform.html?id='+id+'<'))&&INSTS.every(id=>sitemap.includes('institution.html?id='+id+'<')));
ok('Stage 4 records and sources have no em or en dashes',IDS.every(id=>!DASH.test(JSON.stringify(byP[id])))&&!DASH.test(schema)&&!DASH.test(apply));
ok('Stage 4 records store no contacts',IDS.every(id=>(byP[id].contacts||[]).length===0));
ok('Stage 4 records store no email addresses',IDS.every(id=>!/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(JSON.stringify(byP[id]))));
ok('existing European records were not replaced',byP['noc-gliders']&&byP['sams-seagliders']&&byP['ifremer-ulyx']&&byP['imr-frigg']&&byP['geomar-abyss']);
ok('platforms note records uncrewed Stage 4',/uncrewed Stage 4/.test(plat.note||''));
ok('run_all.sh runs platform_uncrewed_stage_4_test',/platform_uncrewed_stage_4_test/.test(runAll));

const v=spawnSync('python3',['tools/apply_platform_stage_6.py','--validate'],{cwd:root,encoding:'utf8'});
ok('apply_platform_stage_6.py --validate passes',v.status===0,v.stdout+v.stderr);
const c=spawnSync('python3',['tools/apply_platform_stage_6.py','--check'],{cwd:root,encoding:'utf8'});
ok('apply_platform_stage_6.py --check reports no stale output',c.status===0,c.stdout+c.stderr);

const failed=checks.filter(c=>!c.pass);
for(const c of checks)console.log((c.pass?'ok ':'FAIL ')+c.name+(c.pass||c.info==null?'':' '+JSON.stringify(c.info)));
console.log(failed.length?failed.length+' failed':checks.length+' passed');
process.exit(failed.length?1:0);
