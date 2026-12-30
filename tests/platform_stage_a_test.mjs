// Stage A platform registry: Unknown not Listed, type fixes, ONR ROR, Deep Venture length, dropped owner/operator/confidence.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const plat=JSON.parse(readFileSync(root+'data/platforms.json','utf8'));
const inst=JSON.parse(readFileSync(root+'data/institutions.json','utf8'));
const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8').replace(/\bNaN\b/g,'null'));
const byP=Object.fromEntries(plat.platforms.map(p=>[p.platform_id,p]));
const byI=Object.fromEntries(inst.institutions.map(i=>[i.institution_id,i]));
const platJs=readFileSync(root+'data/platforms.js','utf8');
const instJs=readFileSync(root+'data/institutions.js','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const rvp=readFileSync(root+'assets/platforms.js','utf8');
const platformsHtml=readFileSync(root+'platforms.html','utf8');
const platformHtml=readFileSync(root+'platform.html','utf8');
const about=readFileSync(root+'about.html','utf8');
const schema=readFileSync(root+'data/schema/Platform_Stage_A_2026-12-07.md','utf8');
const apply=readFileSync(root+'tools/apply_platform_stage_a.py','utf8');
const self=readFileSync(fileURLToPath(import.meta.url),'utf8');
const vcf=readFileSync(root+'assets/vcf.js','utf8');
const vesselsHtml=readFileSync(root+'vessels.html','utf8');

function parseAssign(js, name){
  const i=js.indexOf('window.'+name+'=');
  if(i<0)return null;
  let body=js.slice(i+('window.'+name+'=').length).trim();
  if(body.endsWith(';'))body=body.slice(0,-1);
  return JSON.parse(body);
}

ok('schema_version stays 0.5-draft',plat.schema_version==='0.5-draft',plat.schema_version);
ok('generated date is 2026-12-24',plat.generated==='2026-12-24'&&inst.generated==='2026-12-24',{p:plat.generated,i:inst.generated});

const statuses=[...new Set(plat.platforms.map(p=>p.status))];
ok('no platform has status Listed',!statuses.includes('Listed')&&!plat.platforms.some(p=>p.status==='Listed'),statuses);
ok('Unknown is used and Listed is not in platform status_labels',plat.status_labels.Unknown==='No dated use confirmed'&&!Object.prototype.hasOwnProperty.call(plat.status_labels,'Listed')&&Object.prototype.hasOwnProperty.call(plat.status_labels,'Unconfirmed'),Object.keys(plat.status_labels));
ok('Unknown is used; Stage A had 40 and later stages may change the count',plat.platforms.filter(p=>p.status==='Unknown').length>=38,plat.platforms.filter(p=>p.status==='Unknown').length);

ok('ship STATUS_LEVELS in app.js still includes Listed',/STATUS_LEVELS=Object\.freeze\(\['Active','Listed'/.test(app));
ok('RV.normStatus still maps Unknown to Unconfirmed for ships',/return 'Unconfirmed'\s*\}/.test(app)&&!/if\(t==='Listed'\)return 'Unknown'/.test(app));
ok('RVP has its own Unknown status vocabulary',/Unknown/.test(rvp)&&/Do not send platform status through RV\.normStatus/.test(rvp)&&/const STATUSES=Object\.freeze\(\['Active','Unknown'/.test(rvp));
ok('platform status badges use theme tokens, not text-bg-light',/Unconfirmed:'bg-body text-body border rv-unverified'/.test(rvp)&&!/text-bg-light/.test(rvp)&&!/\bbg-light\b/.test(rvp)&&!/\bbg-white\b/.test(rvp));
ok('platforms.html does not map Unknown to Unconfirmed',!/value='Unconfirmed'/.test(platformsHtml)&&/status'\)==='Listed'\?'Unknown'/.test(platformsHtml));
ok('platforms.html filters with P.normStatus, not RV.normStatus',/P\.normStatus\(p\.status\)/.test(platformsHtml)&&!/RV\.normStatus\(p\.status\)/.test(platformsHtml));
ok('about.html keeps Listed for ships and adds Unknown for platforms',/Platforms do not use this label/.test(about)&&/>Unknown</.test(about)&&/Ships keep/.test(about)&&/listed as current on the operator's own site/.test(about));

ok('whoi-sentry is AUV and cites WHOI AUV pages',byP['whoi-sentry'].platform_class==='AUV'&&(byP['whoi-sentry'].source_ids||[]).includes('whoi-sentry-page')&&(byP['whoi-sentry'].source_ids||[]).includes('ndsf-sentry')&&plat.sources['whoi-sentry-page']&&/auvs\/sentry/.test(plat.sources['whoi-sentry-page'].url)&&/UAV Sentry/.test((byP['whoi-sentry'].aliases||[]).join(' ')));
ok('whoi-dsl120a is towed and cites WHOI towed-vehicle pages',byP['whoi-dsl120a'].platform_class==='towed'&&(byP['whoi-dsl120a'].source_ids||[]).includes('whoi-dsl120a-page')&&plat.sources['whoi-dsl120a-page']&&/towed-vehicles\/dsl-120a/.test(plat.sources['whoi-dsl120a-page'].url)&&/DSL-120A \(ROV\)/.test((byP['whoi-dsl120a'].aliases||[]).join(' ')));

ok('ONR ROR is 00rk2pe57, not 01awap711',byI.onr&&byI.onr.ror_id==='https://ror.org/00rk2pe57'&&(byI.onr.source_ids||[]).includes('ror-onr')&&plat.sources['ror-onr']&&/00rk2pe57/.test(plat.sources['ror-onr'].url)&&!/01awap711/.test(byI.onr.ror_id||''));

const dvLen=(byP['whoi-deep-venture'].specs||[]).find(s=>s.canon==='length');
ok('Deep Venture length is blank with the WHOI conflict cited',dvLen&&dvLen.value==null&&/press release/.test(dvLen.comment)&&/typo/.test(dvLen.comment)&&(byP['whoi-deep-venture'].source_ids||[]).includes('whoi-deepventure-launch')&&plat.sources['whoi-deepventure-launch']&&/deepventure-launch/.test(plat.sources['whoi-deepventure-launch'].url));

const dropped=plat.platforms.filter(p=>'owner_org' in p||'operator_org' in p||'operating_unit' in p||(p.provenance&&'confidence' in p.provenance));
ok('owner_org, operator_org, operating_unit and provenance.confidence are gone',dropped.length===0,dropped.slice(0,5).map(p=>p.platform_id));
ok('renderers no longer read the dropped fields',![platformsHtml,platformHtml,vesselsHtml,vcf,rvp].some(t=>/owner_org|operator_org|operating_unit/.test(t))&&!/Confidence/.test(platformHtml));
ok('WMO IDs on platform pages link to the OceanOPS inspect URL',
  /InspectPtfModule\?ref=/.test(rvp)
  &&/oceanOpsHref/.test(rvp)
  &&/oceanOpsHref/.test(platformHtml)
  &&/k==='wmo_id'/.test(platformHtml)
  &&!/innerHTML/.test(platformHtml));
ok('OceanOPS helper rejects hostile WMO values',
  /WMO_RE=\/\^\[A-Za-z0-9\]\[A-Za-z0-9\._-\]\{0,31\}\$\//.test(rvp)
  &&/encodeURIComponent/.test(rvp)
  &&/RV\.safeUrl/.test(rvp));
ok('VCF and list pages use affiliation labels',/operatorLabel/.test(vcf)&&/ownerLabel/.test(vcf)&&/operatorLabel/.test(vesselsHtml));

ok('Saildrone institution covers noaa-saildrone owner text',byI.saildrone&&byI.saildrone.name==='Saildrone Inc.'&&byI.saildrone.ror_id==null&&byP['noaa-saildrone'].affiliations.some(a=>a.institution_id==='saildrone'&&a.role==='owner')&&byP['noaa-saildrone'].affiliations.some(a=>a.institution_id==='saildrone'&&a.role==='operator')&&byP['noaa-saildrone'].affiliations.some(a=>a.institution_id==='noaa'&&a.role==='funder'));
const STAGE2_SPARSE=new Set(['imr-aglantha']);
ok('every affiliation institution_id resolves; pre-Stage-2 records still have at least one affiliation',plat.platforms.every(p=>(p.affiliations||[]).every(a=>byI[a.institution_id]))&&plat.platforms.filter(p=>!STAGE2_SPARSE.has(p.platform_id)).every(p=>(p.affiliations||[]).length>0));
ok('platform_count_direct matches direct affiliation counts',inst.institutions.every(i=>i.platform_count_direct===plat.platforms.filter(p=>(p.affiliations||[]).some(a=>a.institution_id===i.institution_id)).length));

const pTwin=parseAssign(platJs,'RV_PLATFORMS');
const iTwin=parseAssign(instJs,'RV_INSTITUTIONS');
ok('platforms.js twin matches platforms.json',JSON.stringify(pTwin)===JSON.stringify(plat));
ok('institutions.js twin matches institutions.json',JSON.stringify(iTwin)===JSON.stringify(inst));

const sentryV=vessels.find(v=>v.id==='MV-1092');
const dslV=vessels.find(v=>v.id==='MV-0280');
ok('hidden vessel MV-1092 is Sentry / AUV with former UAV Sentry',sentryV&&sentryV.name==='Sentry'&&sentryV.vehicle_class==='AUV'&&(sentryV.former_names||[]).includes('UAV Sentry'));
ok('hidden vessel MV-0280 is DSL-120A / towed with former ROV name',dslV&&dslV.name==='DSL-120A'&&dslV.vehicle_class==='towed'&&(dslV.former_names||[]).includes('DSL-120A (ROV)'));
const gaveshani=vessels.find(v=>v.id==='MV-0350');
ok('Gaveshani operator is the institute name without markdown asterisks',
  gaveshani&&gaveshani.operator==='National Institute of Oceanography'
  &&!/\*\*/.test(gaveshani.operator||'')
  &&gaveshani.operator.indexOf('Not longer')<0
  &&gaveshani.operator.indexOf('No longer')<0);

const cov=spawnSync('python3',[root+'tools/apply_platform_stage_a.py','--check-only'],{encoding:'utf8'});
ok('coverage check exits 0 after the fields were dropped',cov.status===0,cov.stdout.slice(0,400)+cov.stderr.slice(0,200));

ok('new Stage A files have no em or en dash',[schema,apply,self,root+'data/schema/Platform_Stage_A_2026-12-07.md'].every(t=>typeof t==='string'?!DASH.test(t):true)&&!DASH.test(schema)&&!DASH.test(apply)&&!DASH.test(self));
ok('Home stays first in the top nav',/const TOP=\[\s*\['index\.html','Home'\]/.test(app));
const sm=readFileSync(root+'sitemap.xml','utf8');
ok('sitemap lists the Saildrone institution',sm.includes('institution.html?id=saildrone<'));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('platform_stage_a_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
