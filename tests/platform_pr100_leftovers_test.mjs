// PR #100 Stage B leftovers: DSL-120A HMRG transfer, Deep Venture width/height blank, Deep Venture status stays Unknown.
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
const platJs=readFileSync(root+'data/platforms.js','utf8');
const instJs=readFileSync(root+'data/institutions.js','utf8');
const schema=readFileSync(root+'data/schema/Platform_PR100_leftovers_2026-12-07.md','utf8');
const apply=readFileSync(root+'tools/apply_platform_pr100_leftovers.py','utf8');
const self=readFileSync(fileURLToPath(import.meta.url),'utf8');
const sm=readFileSync(root+'sitemap.xml','utf8');
const about=readFileSync(root+'about.html','utf8');
const guide=readFileSync(root+'guide.html','utf8');
const index=readFileSync(root+'index.html','utf8');
const rvp=readFileSync(root+'assets/platforms.js','utf8');

function parseAssign(js, name){
  const i=js.indexOf('window.'+name+'=');
  if(i<0)return null;
  let body=js.slice(i+('window.'+name+'=').length).trim();
  if(body.endsWith(';'))body=body.slice(0,-1);
  return JSON.parse(body);
}

ok('schema_version stays 0.5-draft',plat.schema_version==='0.5-draft',plat.schema_version);

const dsl=byP['whoi-dsl120a'];
ok('HMRG institution exists under UH Manoa, not HURL',byI.hmrg&&byI.hmrg.parent_id==='uh-manoa'&&byI.hmrg.ror_id==null&&byI.hmrg.short_name==='HMRG'&&byI['uh-manoa']&&byI.hurl&&byI.hurl.institution_id==='hurl');
ok('DSL-120A operator is HMRG with a transfer source',dsl&&dsl.affiliations.some(a=>a.institution_id==='hmrg'&&a.role==='operator'&&a.source_id==='whoi-dsl120a-page')&&plat.sources['whoi-dsl120a-page']&&/towed-vehicles\/dsl-120a/.test(plat.sources['whoi-dsl120a-page'].url));
ok('DSL-120A WHOI is developer not operator',dsl&&dsl.affiliations.some(a=>a.institution_id==='whoi'&&a.role==='developer'&&a.source_id==='unols-dessc-dsl120a')&&!dsl.affiliations.some(a=>a.institution_id==='whoi'&&a.role==='operator')&&!dsl.affiliations.some(a=>a.institution_id==='hurl'));
ok('DSL-120A status stays Unknown',dsl&&dsl.status==='Unknown');
ok('DSL-120A alias IMI120 cites STRS and SOEST',dsl&&(dsl.aliases||[]).includes('IMI120')&&(dsl.source_ids||[]).includes('unols-strs-imi120')&&(dsl.source_ids||[]).includes('soest-towed-sonar')&&plat.sources['unols-strs-imi120']&&/formerly DSL 120A/.test(plat.sources['unols-strs-imi120'].title||'')&&/retired|offline|shut/.test(plat.sources['unols-strs-imi120'].note||'')&&/^https:\/\//.test(plat.sources['unols-strs-imi120'].url)&&/IMI120/.test(plat.sources['soest-towed-sonar'].note||''));
ok('DESSC and SOEST sources are https',['unols-dessc-dsl120a','soest-hmrg','soest-towed-sonar','uhmc-groups','unols-strs-imi120'].every(sid=>plat.sources[sid]&&/^https:\/\//.test(plat.sources[sid].url)));

const dv=byP['whoi-deep-venture'];
const w=(dv.specs||[]).find(s=>s.canon==='width');
const h=(dv.specs||[]).find(s=>s.canon==='height');
const len=(dv.specs||[]).find(s=>s.canon==='length');
ok('Deep Venture length width and height are blank with conflict comments',len&&len.value==null&&w&&w.value==null&&h&&h.value==null&&/60 in/.test(w.comment)&&/56 in/.test(h.comment)&&w.source_id&&h.source_id);
ok('Deep Venture status is Active, cites both WHOI June 2026 pages, and records Doug confirmation',dv.status==='Active'&&dv.status_date==='2026-06'&&/tested/.test(dv.status_basis||'')&&/Doug White confirmed on 2026-12-30/.test(dv.status_basis||'')&&(dv.source_ids||[]).includes('whoi-alvin-recertified')&&plat.sources['whoi-alvin-recertified']&&/alvin-recertified/.test(plat.sources['whoi-alvin-recertified'].url)&&(dv.source_ids||[]).includes('whoi-deepventure-launch'));
ok('Deep Venture has WHOI developer and operator',dv.affiliations.some(a=>a.institution_id==='whoi'&&a.role==='developer')&&dv.affiliations.some(a=>a.institution_id==='whoi'&&a.role==='operator'&&(a.source_id==='whoi-deepventure-launch'||a.source_id==='whoi-alvin-recertified')));
ok('DSL-120A collection stays WHOI',dsl.collection==='WHOI');

ok('every affiliation institution_id on the two records resolves', [dsl,dv].every(p=>(p.affiliations||[]).every(a=>byI[a.institution_id]&&a.source_id&&plat.sources[a.source_id])));
ok('platform_count_direct matches direct affiliation counts',inst.institutions.every(i=>i.platform_count_direct===plat.platforms.filter(p=>(p.affiliations||[]).some(a=>a.institution_id===i.institution_id)).length));
ok('sitemap lists hmrg',sm.includes('institution.html?id=hmrg<'));

const pTwin=parseAssign(platJs,'RV_PLATFORMS');
const iTwin=parseAssign(instJs,'RV_INSTITUTIONS');
ok('platforms.js twin matches platforms.json',JSON.stringify(pTwin)===JSON.stringify(plat));
ok('institutions.js twin matches institutions.json',JSON.stringify(iTwin)===JSON.stringify(inst));

const cov=spawnSync('python3',[root+'tools/apply_platform_pr100_leftovers.py','--validate'],{encoding:'utf8'});
ok('leftovers validate exits 0',cov.status===0,cov.stdout.slice(0,400)+cov.stderr.slice(0,200));

ok('no em or en dash in new leftovers files',[schema,apply,self].every(t=>!DASH.test(t)));
ok('ROLES still has no former-operator value',/ROLES=\{owner:'Owner',operator:'Operator',developer:'Developer \/ builder',host:'Host facility',funder:'Funder'\}/.test(rvp));
ok('did not edit about, guide, or index',!/hmrg/.test(about)&&!/Deep Venture width/.test(guide)&&!/whoi-dsl120a/.test(index));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('platform_pr100_leftovers_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
