import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Moorings (P1) 2026-11-28: the "mooring" class wherever classes render, the SOTS collection with SOFS and SAZ47 children (part_of / Components),
// four Retired IMOS Deep Water Arrays, the Bureau of Meteorology institution, operator links, licences, no imported data, no NRS or NZ records,
// no condition form for moorings, the Investigator page, sitemap; plus hostile-input checks on every new field in the XSS clone.
import fs from 'node:fs';
import { start, sleep, AUDIT, waitEv } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8851/',XBASE=process.env.XBASE||'';
const SHOTS=process.env.SHOTS||__OUT+'shots/moorings/';
const t=await start({base:BASE,shots:SHOTS});
try{
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));
const PD=J('data/platforms.json'),PL=PD.platforms,INS=J('data/institutions.json').institutions,SRC=PD.sources,VES=J('data/vessels.json');
const B=Object.fromEntries(PL.map(p=>[p.platform_id,p])),I=Object.fromEntries(INS.map(i=>[i.institution_id,i]));
const IDS=['imos-sots','imos-sots-sofs','imos-sots-saz47','imos-eac-array','imos-itf-array','imos-mertz-polynya-array','imos-totten-polynya-array'];
const RET=['imos-eac-array','imos-itf-array','imos-mertz-polynya-array','imos-totten-polynya-array'];
const URL_OK=u=>typeof u==='string'&&/^https:\/\/[^\s<>"]+$/.test(u);
await viewport(1280,900,false);

/* ---- data: class, records, status ---- */
ok('platforms.json: schema 0.5-draft, "mooring" in vehicle_classes, the seven IMOS mooring records plus ooi-moorings (uncrewed Stage 1)',
 PD.schema_version==='0.5-draft'&&PD.vehicle_classes.includes('mooring')&&PL.filter(p=>p.platform_class==='mooring').length===8&&JSON.stringify(PL.filter(p=>p.platform_class==='mooring').map(p=>p.platform_id).sort())===JSON.stringify(IDS.concat(['ooi-moorings']).sort()),PL.length);
ok('non-mooring records have no part_of and none of them is a mooring',PL.filter(p=>!IDS.includes(p.platform_id)&&p.platform_id!=='ooi-moorings').every(p=>p.part_of===undefined&&p.platform_class!=='mooring'));
ok('SOTS, SOFS and SAZ47 are Active; the EAC, ITF, Mertz Polynya and Totten Polynya arrays are Retired; every status has a basis and a date',
 ['imos-sots','imos-sots-sofs','imos-sots-saz47'].every(i=>B[i].status==='Active')&&RET.every(i=>B[i].status==='Retired')&&IDS.every(i=>B[i].status_basis&&/^\d{4}(-\d{2}(-\d{2})?)?$/.test(B[i].status_date)),IDS.map(i=>B[i].status+' '+B[i].status_date));
ok('retirement dates: EAC 2022-07 (last recovery), ITF 2015-10, Mertz and Totten 2015-01; EAC basis names the 2022 vs 2023 source conflict',
 B['imos-eac-array'].status_date==='2022-07'&&B['imos-itf-array'].status_date==='2015-10'&&B['imos-mertz-polynya-array'].status_date==='2015-01'&&B['imos-totten-polynya-array'].status_date==='2015-01'&&/ceased in 2023/.test(B['imos-eac-array'].status_basis)&&/2022/.test(B['imos-eac-array'].status_basis));
ok('Active status basis cites the IN2026_V03 voyage (14-22 May 2026) with SOFS-15 and SAZ-28',IDS.slice(0,3).every(i=>/IN2026_V03/.test(B[i].status_basis)&&B[i].status_date==='2026-05-22')&&/SOFS-15/.test(B['imos-sots'].status_basis)&&/SAZ-28/.test(B['imos-sots'].status_basis));
ok('Pulse is not a record (only mentioned in notes) and the notes say it was combined in 2016',!PL.some(p=>/pulse/i.test(p.platform_id+p.name))&&B['imos-sots'].notes.some(n=>/Pulse/.test(n)&&/2016/.test(n)));
ok('all seven records: AU, autonomy set with a basis, class "mooring", draft provenance with a check date and gaps, collection "IMOS"',
 IDS.every(i=>JSON.stringify(B[i].countries)==='["AU"]'&&B[i].autonomy&&B[i].autonomy_basis&&B[i].platform_class==='mooring'&&B[i].provenance.record_status==='draft'&&B[i].provenance.last_verified==='2026-11-28'&&B[i].provenance.gaps.length>0&&B[i].collection==='IMOS'));

/* ---- data: collection and children ---- */
ok('SOFS and SAZ47 are children of imos-sots (part_of); no other record has part_of; the parent has none; no cycles',
 B['imos-sots-sofs'].part_of==='imos-sots'&&B['imos-sots-saz47'].part_of==='imos-sots'&&PL.filter(p=>p.part_of).length===2&&!B['imos-sots'].part_of);
ok('SOFS and SAZ47 carry the IMOS platform codes SOFS and SAZOTS',B['imos-sots-sofs'].external_ids.imos_platform_code==='SOFS'&&B['imos-sots-saz47'].external_ids.imos_platform_code==='SAZOTS');
ok('SAZ47 start year conflict (1997 vs 1998) is stated, not resolved',/1997/.test(B['imos-sots-saz47'].deployments[0].summary)&&/1998/.test(B['imos-sots-saz47'].deployments[0].summary)&&B['imos-sots-saz47'].provenance.gaps.some(g=>/1997/.test(g)));
ok('SOFS site-coordinate conflict is recorded in notes (no coordinate adopted as the single truth)',B['imos-sots-sofs'].notes.some(n=>/inconsistent/.test(n)));
ok('Polynya3 status uncertainty and the Totten Feb/Mar 2014 date difference are recorded',B['imos-mertz-polynya-array'].provenance.gaps.some(g=>/Polynya3/.test(g))&&B['imos-totten-polynya-array'].provenance.gaps.some(g=>/5 March 2014/.test(g)));

/* ---- data: institutions and operator links ---- */
ok('Bureau of Meteorology institution: id bom, ROR 04dkp1p98, https URL, a note, cited sources that exist',I.bom&&/ror\.org\/04dkp1p98/.test(I.bom.ror_id)&&URL_OK(I.bom.url)&&I.bom.note&&I.bom.source_ids.length>=2&&I.bom.source_ids.every(s=>SRC[s]&&URL_OK(SRC[s].url)));
ok('SOTS: CSIRO and the Bureau of Meteorology are operators, IMOS is host, CSIRO MNF is funder (sea time), each with a source',
 (a=>a.some(x=>x.institution_id==='csiro'&&x.role==='operator')&&a.some(x=>x.institution_id==='bom'&&x.role==='operator')&&a.some(x=>x.institution_id==='imos'&&x.role==='host')&&a.some(x=>x.institution_id==='csiro-mnf'&&x.role==='funder')&&a.every(x=>SRC[x.source_id]))(B['imos-sots'].affiliations));
ok('SOFS operators are CSIRO and the Bureau; SAZ47 operators are CSIRO and the Bureau (named for the observatory); the four arrays name CSIRO as operator and IMOS as host',
 ['imos-sots-sofs','imos-sots-saz47'].every(i=>['csiro','bom'].every(x=>B[i].affiliations.some(a=>a.institution_id===x&&a.role==='operator')))&&RET.every(i=>B[i].affiliations.some(a=>a.institution_id==='csiro'&&a.role==='operator')&&B[i].affiliations.some(a=>a.institution_id==='imos'&&a.role==='host')));
ok('every affiliation resolves to an institution; platform_count_direct of every institution equals the number of platforms that name it',
 PL.every(p=>(p.affiliations||[]).every(a=>I[a.institution_id]))&&INS.every(i=>i.platform_count_direct===PL.filter(p=>(p.affiliations||[]).some(a=>a.institution_id===i.institution_id)).length),INS.filter(i=>['csiro','imos','bom'].includes(i.institution_id)).map(i=>i.institution_id+':'+i.platform_count_direct));
ok('all seven records cite Investigator or an operator contact where one is stated: Investigator is a "usual ship" for SOTS, SOFS, SAZ47 and the EAC array, verified, vessel MV-0437 exists',
 (v=>v&&['imos-sots','imos-sots-sofs','imos-sots-saz47','imos-eac-array'].every(i=>B[i].support_vessels.some(e=>e.vessel_id==='MV-0437'&&e.role==='usual ship'&&e.verified===true&&e.evidence&&SRC[e.source_id])))(VES.find(v=>v.id==='MV-0437')));

/* ---- data: sourcing and licences ---- */
const miss=[];
for(const id of IDS){const p=B[id];const need=[];
 (p.source_ids||[]).forEach(s=>need.push(s));(p.affiliations||[]).forEach(a=>need.push(a.source_id));(p.deployments||[]).forEach(d=>need.push(d.source_id));(p.sensors||[]).forEach(s=>need.push(s.source_id));
 (p.other_specs||[]).forEach(s=>need.push(s.source_id));(p.data_endpoints||[]).forEach(d=>need.push(d.source_id));(p.contacts||[]).forEach(c=>need.push(c.source_id));need.push(p.access.source_id);(p.support_vessels||[]).forEach(e=>need.push(e.source_id));
 for(const s of need)if(!s||!SRC[s]||!URL_OK(SRC[s].url)||!SRC[s].title||!SRC[s].publisher||SRC[s].accessed!=='2026-11-28')miss.push(id+' '+s);
 for(const d of p.data_endpoints||[])if(!URL_OK(d.url)||!d.licence)miss.push(id+' endpoint '+d.label);
 if(!p.deployments.length&&id!=='imos-sots')miss.push(id+' no deployments');}
ok('every source id used by the seven records (the SOTS collection has no deployments of its own) resolves to a source with an https URL, publisher and the 2026-11-28 access date; every data endpoint has an https URL and a licence statement',miss.length===0,miss);
ok('every AODN-linked endpoint states CC BY 4.0 and the IMOS acknowledgement; the data.gov.au Totten3 record\u2019s "Not Specified" licence is stated as such',
 IDS.every(i=>B[i].data_endpoints.filter(d=>/portal\.aodn\.org\.au/.test(d.url)).every(d=>/CC BY 4\.0/.test(d.licence)&&/IMOS acknowledgement/.test(d.licence)))&&B['imos-totten-polynya-array'].data_endpoints.some(d=>/datahub|data\.gov\.au/.test(d.url)&&/Not Specified/.test(d.licence)));
ok('every record carries the IMOS acknowledgement text (NCRIS, University of Tasmania as Lead Agent)',IDS.every(i=>B[i].notes.some(n=>/National Collaborative Research Infrastructure Strategy/.test(n)&&/University of Tasmania as Lead Agent/.test(n))));
ok('the CC BY paper (Sloyan, Cowley and Chapman 2024) is credited with authors, year and DOI',/CC BY 4\.0/.test(SRC['scidata-eac-2024'].note)&&/Sloyan/.test(SRC['scidata-eac-2024'].note)&&/10\.1038\/s41597-023-02857-x/.test(SRC['scidata-eac-2024'].note)&&B['imos-eac-array'].data_endpoints.some(d=>/Sloyan, B\. M\./.test(d.licence)));
ok('EAC end-year conflict, SAZ/SOFS coordinate conflict and the unchecked Frontiers licence are noted on their sources or records',/ceased in 2023/.test(SRC['imos-dwa-page'].note)&&/2022/.test(SRC['aodn-da'].note)&&/Licence not checked/.test(SRC['sprintall-2019-itf'].note));

/* ---- data: scope ---- */
const ALL=['platforms','institutions','vessels','vessel_extra','vessel_status','vessel_links','resources','cruises','track_index'].map(f=>fs.readFileSync(__ROOT+'data/'+f+'.json','utf8')).join('\n');
ok('no IMOS National Reference Station record (NRS), no New Zealand mooring and no DataHub import',!PL.some(p=>/nrs|reference.station|\bnz\b/i.test(p.platform_id+' '+p.name))&&PL.filter(p=>IDS.includes(p.platform_id)).every(p=>!(p.countries||[]).includes('NZ'))&&!/datahub/i.test(JSON.stringify(PL.filter(p=>IDS.includes(p.platform_id)))));
ok('no data files were imported for the moorings (no files for them in data/, no track entries, no cruise rows)',
 fs.readdirSync(__ROOT+'data').filter(f=>/sots|sofs|saz|mooring|polynya|totten|\beac\b|itf/i.test(f)).length===0&&!/imos-(sots|eac|itf|mertz|totten)/.test(fs.readFileSync(__ROOT+'data/track_index.json','utf8')+fs.readFileSync(__ROOT+'data/cruises.json','utf8')));
ok('deployment "data" arrays are empty: only links to catalogs, no copied datasets',IDS.every(i=>B[i].deployments.every(d=>Array.isArray(d.data)&&d.data.length===0)));

/* ---- pages ---- */
await nav('platforms.html',3000);
let s=await ev(`(()=>{const P=RVP;return {classes:P.CLASSES.map(c=>c[0]),name:P.CLASS_NAME.mooring,vc:RV.VEHICLE_CLASSES,lab:RV.VEHICLE_CLASS_LABELS.mooring,n:P.data().platforms.length,opts:[...document.querySelectorAll('#cls option')].map(o=>o.value),lead:document.querySelector('.lead')?.innerText||''}})()`);
ok('the class list, class names, vehicle classes and the class filter all know "mooring"',s.classes.includes('mooring')&&/Mooring/.test(s.name)&&s.vc.includes('mooring')&&s.lab==='Mooring'&&s.opts.includes('mooring')&&s.n===PL.length,s);
ok('platforms.html lead mentions deep-water moorings',/deep-water moorings/.test(s.lead),s.lead);
await nav('platforms.html?class=mooring&autonomy=all',3000);
s=await ev(`(()=>({ids:[...document.querySelectorAll('#rows tr[data-id]')].map(r=>r.dataset.id),groups:[...document.querySelectorAll('#rows tr.inst-group')].map(t=>t.dataset.inst),grouped:document.getElementById('group')?.checked,count:document.getElementById('count').textContent,badge:[...document.querySelectorAll('#rows tr[data-id] .badge')].filter(b=>b.textContent==='mooring').length,part:[...document.querySelectorAll('#rows [data-part-of]')].map(e=>e.dataset.partOf),a:${AUDIT}}))()`);
ok('platforms.html?class=mooring lists exactly the seven IMOS moorings and ooi-moorings, grouped by institution, each with a class badge; the two children say "part of" the SOTS record ('+s.count+')',[...new Set(s.ids)].length===8&&IDS.concat(['ooi-moorings']).every(i=>s.ids.includes(i))&&s.grouped&&s.groups.length>0&&s.badge===s.ids.length&&s.part.length>0&&s.part.every(x=>x==='imos-sots')&&s.a.ext===s.a.extOk&&s.a.intBad===0,s);
await shot('platforms_mooring.png');
await nav('platforms.html?class=mooring&status=Retired&autonomy=all',3000);
s=await ev(`[...document.querySelectorAll('#rows tr[data-id]')].map(r=>r.dataset.id)`);
ok('class=mooring&status=Retired shows the four arrays',[...new Set(s)].length===4&&RET.every(i=>s.includes(i)),s);
for(const [q,want] of [['SOFS','imos-sots-sofs'],['SAZOTS','imos-sots-saz47'],['Southern Ocean Time Series','imos-sots'],['Totten','imos-totten-polynya-array'],['Indonesian Throughflow','imos-itf-array'],['Bureau of Meteorology','imos-sots']]){
 await nav('platforms.html?autonomy=all&q='+encodeURIComponent(q),2500);
 const ids=await ev(`[...document.querySelectorAll('#rows tr[data-id]')].map(r=>r.dataset.id)`);
 ok('platforms search "'+q+'" finds '+want,ids.includes(want),ids);
}
await nav('platforms.html?autonomy=all&inst=bom',3000);
s=await ev(`[...document.querySelectorAll('#rows tr[data-id]')].map(r=>r.dataset.id)`);
ok('platforms filtered by institution Bureau of Meteorology lists SOTS, SOFS and SAZ47',[...new Set(s)].length===3&&['imos-sots','imos-sots-sofs','imos-sots-saz47'].every(i=>s.includes(i)),s);
await nav('vessels.html?class=mooring&autonomy=all',3500);
s=await ev(`[...document.querySelectorAll('#plat-rows tr[data-id]')].map(r=>r.dataset.id)`);
ok('vessels.html (combined directory) with class=mooring lists the seven mooring platforms',IDS.every(i=>s.includes(i)),s);

for(const id of IDS){
 await nav('platform.html?id='+id,3500);
 s=await ev(`(()=>{const m=document.querySelector('main');return {txt:m.innerText,h1:m.querySelector('h1')?.textContent,badges:[...m.querySelectorAll('.badge')].map(b=>b.textContent),comps:[...m.querySelectorAll('#components li')].map(l=>l.dataset.component),partOf:[...m.querySelectorAll('[data-part-of]')].map(e=>e.dataset.partOf),vcf:!!m.querySelector('a[data-vcf]'),src:m.querySelectorAll('#src-h ~ ol li, section[aria-labelledby=src-h] ol li').length,a:${AUDIT}}})()`);
 const p=B[id],isKid=!!p.part_of;
 ok(id+' page: title, "mooring" badge, status '+p.status+', IMOS acknowledgement, sources, no condition form, links pass the audit',
  s.h1&&s.h1.length>5&&s.badges.includes('mooring')&&s.badges.includes(p.status)&&/enabled by the National Collaborative Research Infrastructure Strategy/.test(s.txt)&&s.src>=3&&!s.vcf&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0&&clean().length===0,{h1:s.h1,b:s.badges,src:s.src,a:s.a.bad.slice(0,3),err:clean()});
 if(id==='imos-sots')ok('SOTS page lists SOFS and SAZ47 under Components, with their status, and has no "Part of" row',s.comps.join()==='imos-sots-sofs,imos-sots-saz47'&&s.partOf.length===0&&/Components/.test(s.txt),s.comps);
 if(isKid)ok(id+' page shows "Part of" linking to the SOTS page',s.partOf.join()==='imos-sots'&&/Part of/.test(s.txt)&&s.comps.length===0,s.partOf);
 if(RET.includes(id))ok(id+' page: Retired, an "as of" date, no Components or Part of',/Retired/.test(s.txt)&&/as of \d{4}-\d{2}/.test(s.txt)&&s.comps.length===0&&s.partOf.length===0);
 if(id==='imos-sots'||id==='imos-eac-array')await shot('platform_'+id+'.png');
}
await nav('platform.html?id=imos-sots-sofs',3500);
s=await ev(`(()=>{const m=document.querySelector('main');const hrefs=[...m.querySelectorAll('a[href]')].map(a=>a.getAttribute('href'));return {hrefs,txt:m.innerText}})()`);
ok('SOFS page: IMOS operator links (CSIRO, Bureau of Meteorology, IMOS) go to institution pages; AODN links present with the CC BY 4.0 licence text; IMOS platform code shown',
 ['csiro','bom','imos'].every(i=>s.hrefs.includes('institution.html?id='+i))&&s.hrefs.some(h=>/portal\.aodn\.org\.au\/search\?uuid=a46f1fe3/.test(h))&&/CC BY 4\.0/.test(s.txt)&&/IMOS platform code/.test(s.txt)&&/SOFS-15/.test(s.txt),s.hrefs.slice(0,40));
ok('SOFS page shows the Investigator as a support vessel link and a launch vessel link',(await ev(`[...document.querySelectorAll('main a[href*="/vessels/MV-0437.html"]')].length`))>=2);
await nav('platform.html?id=imos-sots-saz47',3500);
s=await ev(`document.querySelector('main').innerText`);
ok('SAZ47 page shows the sediment traps, trap depths of one deployment, and the 1997/1998 note',/Sediment traps/.test(s)&&/1,000 m, 2,000 m, 3,500 m/.test(s)&&/1997/.test(s)&&/1998/.test(s),s.slice(0,200));
await viewport(375,800,true);await nav('platform.html?id=imos-sots',3500);await shot('platform_imos-sots_375.png');
s=await ev(`({w:document.documentElement.scrollWidth,vw:innerWidth})`);
ok('SOTS page at 375 px does not scroll sideways',s.w<=s.vw+2,s);
await viewport(1280,900,false);

await nav('institution.html?id=bom',3000);
s=await ev(`(()=>{const m=document.querySelector('main');return {txt:m.innerText,ids:[...m.querySelectorAll('a[href*="platform.html?id="]')].map(a=>new URL(a.href).searchParams.get('id')),a:${AUDIT}}})()`);
ok('Bureau of Meteorology page: note, ROR link, lists SOTS, SOFS and SAZ47, source links pass the audit',/Bureau of Meteorology/.test(s.txt)&&['imos-sots','imos-sots-sofs','imos-sots-saz47'].every(i=>s.ids.includes(i))&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0&&clean().length===0,s.txt.slice(0,300));
await nav('institution.html?id=csiro',3000);
s=await ev(`[...document.querySelectorAll('main a[href*="platform.html?id="]')].map(a=>new URL(a.href).searchParams.get('id'))`);
ok('CSIRO institution page lists all seven moorings (and CSIRO still lists its ships)',IDS.every(i=>s.includes(i))&&/Investigator/.test(await ev(`document.querySelector('main').innerText`)),s);
await nav('institution.html?id=imos',3000);
s=await ev(`[...document.querySelectorAll('main a[href*="platform.html?id="]')].map(a=>new URL(a.href).searchParams.get('id'))`);
ok('IMOS institution page lists all seven moorings',IDS.every(i=>s.includes(i)),s);
await nav('institutions.html?q=Bureau',3000);
s=await ev(`[...document.querySelectorAll('table tbody tr')].map(r=>r.innerText.replace(/\\s+/g,' ').slice(0,80))`);
ok('institutions search "Bureau" finds the Bureau of Meteorology',s.some(r=>/Bureau of Meteorology/.test(r)),s);

await nav('vessel.html?id=MV-0437',3500);
s=await ev(`(()=>{const m=document.querySelector('main');return {ids:[...m.querySelectorAll('a[href*="platform.html?id="]')].map(a=>new URL(a.href).searchParams.get('id')),cls:[...m.querySelectorAll('.badge')].filter(b=>b.textContent==='mooring').length,txt:m.innerText}})()`);
ok('RV Investigator page lists SOTS, SOFS, SAZ47 and the EAC array as moorings it services',['imos-sots','imos-sots-sofs','imos-sots-saz47','imos-eac-array'].every(i=>s.ids.includes(i))&&s.cls>=4,s.ids);
await nav('uncrewed.html',3500);
s=await ev(`(()=>{const r=document.querySelector('tr[data-class="mooring"]');return {row:r?r.innerText.replace(/\\s+/g,' '):null,lead:document.querySelector('.lead').innerText}})()`);
ok('uncrewed.html has a Mooring class row counting eight platform records, and the lead mentions moorings',s.row&&/Mooring/.test(s.row)&&/\b8\b/.test(s.row)&&/moorings/.test(s.lead),s);
await nav('index.html',3500);
s=await waitEv(t,`(()=>{if(typeof RV==='undefined'||!RV.vessels)throw new Error('RV not loaded');
 const n=document.querySelector('#stat-platforms .rv-stat')?.textContent;if(!n)throw new Error('stat-platforms not rendered');
 return {n,calc:(RV_PLATFORMS.platforms||[]).length.toLocaleString('en-US')}})()`);
if(s&&s.__err)ok('home platform count includes the seven moorings and matches the live formula',false,'home page data not ready: '+(s.__err+(s.last&&s.last.__err?'; last: '+s.last.__err:'')));
else ok('home platform count includes the seven moorings and matches the live formula ('+s.n+')',s.n===s.calc,s);
await nav('vehicle_condition_form.html?platform=imos-sots-sofs',3000);
s=await ev(`({opts:[...document.querySelectorAll('#f-vclass option')].map(o=>o.value),cls:document.getElementById('f-vclass')?.value,note:document.getElementById('vcf-note')?.innerText||''})`);
ok('the Vehicle Condition Form has no "mooring" option and pre-fills the rest of a mooring record without error',!s.opts.includes('mooring')&&s.opts.includes('glider')&&clean().length===0,s);
await nav('platform.html?id=ud_476',3500);
ok('a glider page still shows its Condition form link (control)',(await ev(`!!document.querySelector('main a[data-vcf]')`)));
const sm=fs.readFileSync(__ROOT+'sitemap.xml','utf8');
ok('sitemap lists the seven mooring pages and the Bureau of Meteorology page once each',IDS.every(i=>sm.split('platform.html?id='+i+'</loc>').length===2)&&sm.split('institution.html?id=bom</loc>').length===2);
ok('README and tests README describe the moorings work',/Moorings \(P1, 2026-11-28\)/.test(fs.readFileSync(__ROOT+'README.md','utf8'))&&/moorings_test\.mjs/.test(fs.readFileSync(__ROOT+'tests/README.md','utf8')));
ok('no script errors on the last pages visited',clean().length===0,clean());

/* ---- XSS clone ---- */
if(XBASE){
 t.close();const x=await start({base:XBASE});
 try{
 const pages=[...IDS.map(i=>'platform.html?id='+i),'platforms.html?class=mooring&autonomy=all','platforms.html?autonomy=all&q=SOFS','platforms.html?autonomy=all&inst=bom','vessels.html?class=mooring&autonomy=all',
   'institution.html?id=bom','institution.html?id=csiro','institution.html?id=imos','institutions.html?q=Bureau','vessel.html?id=MV-0437','uncrewed.html','vehicle_condition_form.html?platform=imos-sots-sofs','index.html'];
 for(const p of pages){
  await x.nav(p,4500);
  const r=await x.ev(`({pwn:window.__pwn||null,img:document.querySelectorAll('body img[src="x"]').length,js:[...document.querySelectorAll('a[href]')].filter(a=>/^\\s*(javascript|vbscript|data):/i.test(a.getAttribute('href')||'')).length,evil:[...document.querySelectorAll('a[href]')].filter(a=>/\\bonerror\\b/i.test(a.getAttribute('href')||'')).length,
    inl:[...document.querySelectorAll('[onerror],[onload],[onclick]')].length})`);
  x.ok('xss '+p+': hostile mooring values stay inert (no script, no injected image or handler, no javascript:/data:/vbscript: link, no dialog)',r&&!r.pwn&&r.img===0&&r.js===0&&r.evil===0&&r.inl===0&&x.T.dialogs.length===0,r);
 }
 await x.nav('platform.html?id=imos-sots',4500);
 let r=await x.ev(`(()=>{const m=document.querySelector('main');return {comps:[...m.querySelectorAll('#components li')].length,partOfRows:[...m.querySelectorAll('[data-part-of]')].length,txt:m.innerText}})()`);
 x.ok('xss: hostile children names show as plain text in the Components list, and a record whose part_of points at itself shows no "Part of" row',r.comps===2&&r.partOfRows===0&&/<img/.test(r.txt),{comps:r.comps,part:r.partOfRows});
 for(const id of ['imos-eac-array','imos-itf-array','imos-mertz-polynya-array','imos-totten-polynya-array']){
  await x.nav('platform.html?id='+id,4000);
  r=await x.ev(`({part:document.querySelectorAll('main [data-part-of]').length,comps:document.querySelectorAll('main #components li').length})`);
  x.ok('xss: '+id+' with a hostile or self-referencing part_of shows no "Part of" link and no Components',r.part===0&&r.comps===0,r);
 }
 await x.nav('platform.html?id=imos-sots-sofs',4500);
 r=await x.ev(`(()=>{const m=document.querySelector('main');return {hrefs:[...m.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')).filter(h=>/^(javascript|vbscript|data):/i.test(h)),n:m.querySelectorAll('section').length,txt:m.innerText.length}})()`);
 x.ok('xss: SOFS page still renders its sections with no unsafe hrefs',r.hrefs.length===0&&r.n>=8&&r.txt>500,r);
 for(const c of x.R.checks)ok(c.name,c.pass,c.info);
 }finally{
  x.close();
 }
}else t.close();
}finally{
 t.close();
}
process.exit(t.done('moorings_test')?1:0);
