import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Australia / New Zealand fleet (P1) 2026-11-28: Nuyina, Investigator/CSIRO MNF alias, AIMS vessels, Earth Sciences New Zealand (NIWA),
// retirements, Franklin name, Resources links, sourcing of every new value, no tracks or NIWA DataHub imports, XSS on the new fields.
import fs from 'node:fs';
import { start, sleep, AUDIT, waitEv, vesselRecords } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8851/',XBASE=process.env.XBASE||'';
const SHOTS=process.env.SHOTS||__OUT+'shots/au_nz/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));
const VES=J('data/vessels.json'),EX=J('data/vessel_extra.json').vessels,ST=J('data/vessel_status.json').vessels,INS=J('data/institutions.json').institutions,RES=J('data/resources.json'),PORTS=J('data/ports.json'),LK=J('data/vessel_links.json').links,TI=J('data/track_index.json');
const B=Object.fromEntries(VES.map(v=>[v.id,v])),I=Object.fromEntries(INS.map(i=>[i.institution_id,i]));
const OFFSHORE=['MV-0571','MV-0702','MV-0703','MV-0724','MV-0768','MV-0775'];
const NEW=['MV-1182','MV-0437','MV-0999','MV-0176','MV-1048','MV-0492','MV-0431','MV-0491','MV-0118','MV-1005','MV-0457','MV-0334'];
await viewport(1280,900,false);

/* ---- data: records, status, ICES codes, owners ---- */
ok('Nuyina MV-1182 is a new crewed Australian vessel with IMO 9797060, MMSI 503000183, call sign VMIC, ICES 09NX, 160.3 m, built 2021, homeport Hobart',
 B['MV-1182']&&B['MV-1182'].name==='Nuyina'&&B['MV-1182'].imo==='9797060'&&B['MV-1182'].mmsi==='503000183'&&B['MV-1182'].cs==='VMIC'&&B['MV-1182'].ices==='09NX'&&B['MV-1182'].len===160.3&&B['MV-1182'].built==='2021'&&/Hobart/.test(B['MV-1182'].homeport)&&B['MV-1182'].country==='Australia'&&B['MV-1182'].owner==='Australian Antarctic Division',B['MV-1182']);
ok('ICES codes: Investigator 096U, Solander 09CX, Cape Ferguson 097H, Tangaroa 61TG, Kaharoa 61LY, Southern Surveyor 09SS',
 [['MV-0437','096U'],['MV-0999','09CX'],['MV-0176','097H'],['MV-1048','61TG'],['MV-0491','61LY'],['MV-1005','09SS']].every(([i,c])=>B[i].ices===c),NEW.map(i=>i+':'+B[i].ices));
ok('Tangaroa IMO 9011571 (NERC/ICES 61TG)',B['MV-1048'].imo==='9011571'&&EX['MV-1048'].identifiers.some(x=>x.value==='9011571'&&/C17\/current\/61TG/.test(x.source_url)));
ok('Investigator operator is CSIRO Marine National Facility; owner CSIRO; built 2014',B['MV-0437'].operator==='CSIRO Marine National Facility'&&B['MV-0437'].owner==='CSIRO'&&B['MV-0437'].built==='2014');
ok('Solander: owner AIMS, homeport Townsville, WPI 53380 (same as Cape Ferguson); Cape Ferguson owner AIMS',
 B['MV-0999'].owner==='Australian Institute of Marine Science'&&/^Townsville/.test(B['MV-0999'].homeport)&&PORTS.home['MV-0999']===53380&&PORTS.home['MV-0176']===53380&&B['MV-0176'].owner===B['MV-0999'].owner);
ok('Nuyina WPI home port is Hobart 54760, like Investigator',PORTS.home['MV-1182']===54760&&PORTS.home['MV-0437']===54760);
ok('Statuses: Nuyina Active; Solander and Cape Ferguson Listed; Aurora Australis, Southern Surveyor, Kaharoa and James Cook Retired',
 ST['MV-1182'].status==='Active'&&ST['MV-0999'].status==='Listed'&&ST['MV-0176'].status==='Listed'&&['MV-0118','MV-1005','MV-0491','MV-0457'].every(i=>ST[i].status==='Retired'),NEW.map(i=>i+':'+ST[i].status));
ok('every new or changed status has a source name, a dated check and an https source URL',['MV-1182','MV-0999','MV-0176','MV-0118','MV-1005','MV-0491','MV-0457'].every(i=>ST[i].status_source&&ST[i].status_date==='2026-11-28'&&/^https:\/\//.test(ST[i].status_url)&&ST[i].status_basis&&ST[i].status_basis.length>40),NEW.map(i=>i+':'+ST[i].status_url));
ok('the six Offshore Unlimited charter boats stay Unconfirmed and unchanged',OFFSHORE.every(i=>ST[i]&&ST[i].status==='Unconfirmed'&&ST[i].status_date==null&&B[i]&&B[i].legacy_status==='active'&&B[i].status==='Unconfirmed'),OFFSHORE.map(i=>ST[i]&&ST[i].status));
ok('Franklin name says "Tiger", no "Thiger" anywhere in the vessel data',B['MV-0334'].name==='Franklin (sold to Tiger Marine Systems)'&&!/Thiger/.test(fs.readFileSync(__ROOT+'data/vessels.json','utf8')+fs.readFileSync(__ROOT+'data/vessels.js','utf8')),B['MV-0334'].name);
ok('retired ships have the legacy status "out of service" and are not in service',['MV-0118','MV-1005','MV-0491','MV-0457'].every(i=>B[i].legacy_status==='out of service'&&B[i].status==='Retired'));

/* ---- data: sourcing ---- */
const URL_OK=u=>typeof u==='string'&&/^https:\/\/[^\s<>"]+$/.test(u);
// These C17 concept pages returned HTTP 404 on 2026-12-11 and the Wayback availability API had no snapshot. The label stays. The href does not.
const DEAD_C17=new Set(['299C','2MXC','39JD','57AV','61KK','90YQ','90YR','BHFM','CIRF','MLUR','PBXD','PBYQ','STAT']);
const omittedDeadConcept=(id,kind,row)=>{
 if(kind==='identifiers'&&row.label==='ICES platform code'&&DEAD_C17.has(row.value)&&!row.source_url)return true;
 const code=(String(row.title||'').match(/^NERC C17 ([0-9A-Z]{4})$/)||[])[1];
 if(kind==='sources'&&DEAD_C17.has(code)&&!row.url)return true;
 // Kaharoa II call sign was cited only from the dead 61KK concept page.
 if(id==='MV-0492'&&kind==='identifiers'&&row.label==='Call sign'&&row.value==='ZMNW'&&!row.source_url)return true;
 // Kaharoa II IMO 9968372: data/review/vesselconnect_existing_apply.json kept the value and dropped source_url (PR #147).
 if(id==='MV-0492'&&kind==='identifiers'&&row.label==='IMO number'&&row.value==='9968372'&&!Object.hasOwn(row,'source_url'))return true;
 return false;
};
const bad=[];
for(const id of NEW){const x=EX[id]||{};
 for(const k of ['identifiers','specs','timeline','equipment'])for(const r of x[k]||[]){if(!URL_OK(r.source_url)&&!omittedDeadConcept(id,k,r))bad.push(id+' '+k+' '+(r.label||r.event||r.group))}
 for(const r of x.sources||[])if((!URL_OK(r.url)||!r.title)&&!omittedDeadConcept(id,'sources',r))bad.push(id+' source '+r.title);
 if(x.status_note){if(!x.status_note.text||!(x.status_note.sources||[]).length||!x.status_note.sources.every(s=>URL_OK(s.url)))bad.push(id+' status_note')}
 if(!B[id].src)bad.push(id+' no src');
 for(const r of x.relations||[])if(!B[r.id])bad.push(id+' relation to missing '+r.id);}
ok('every identifier, spec, equipment group, timeline event and source of the new profiles carries an https source URL; relations resolve',bad.length===0,bad);
ok('Retired ships carry a status note with at least one cited source (Kaharoa three)',['MV-0118','MV-1005','MV-0491','MV-0457'].every(i=>EX[i].status_note.sources.length>=2)&&EX['MV-0491'].status_note.sources.length>=3);
ok('Kaharoa II replaces Kaharoa; Nuyina replaces Aurora Australis; Investigator replaces Southern Surveyor which replaced Franklin (relations both ways)',
 EX['MV-0492'].relations.some(r=>r.rel==='predecessor'&&r.id==='MV-0491')&&EX['MV-0491'].relations.some(r=>r.rel==='successor'&&r.id==='MV-0492')&&EX['MV-1182'].relations.some(r=>r.rel==='predecessor'&&r.id==='MV-0118')&&EX['MV-0118'].relations.some(r=>r.rel==='successor'&&r.id==='MV-1182')
 &&EX['MV-0437'].relations.some(r=>r.id==='MV-1005')&&EX['MV-1005'].relations.some(r=>r.rel==='predecessor'&&r.id==='MV-0334'));
const ALLTXT=['vessels','vessel_extra','vessel_status','institutions','platforms','vessel_links','resources','ports'].map(f=>fs.readFileSync(__ROOT+'data/'+f+'.json','utf8')).join('\n');
ok('no NIWA DataHub data or links were imported',!/datahub/i.test(ALLTXT.replace(/NIWA DataHub is not used/g,'')),(ALLTXT.match(/.{40}datahub.{40}/i)||[])[0]);
ok('no cruise tracks were imported for the new or changed AU/NZ vessels',NEW.every(i=>!(TI.tracks||{})[i])&&NEW.every(i=>!fs.existsSync(__ROOT+'data/tracks_'+i+'.js')));
ok('sitemap lists the Nuyina page and the four new institutions',/\/vessels\/MV-1182\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8'))&&['aad','aims','csiro-mnf','esnz'].every(i=>fs.readFileSync(__ROOT+'sitemap.xml','utf8').includes('institution.html?id='+i+'</loc>')));
ok('vessel links: Nuyina, Solander and Cape Ferguson point at the operator pages',/antarctica\.gov\.au\/nuyina/.test(LK['MV-1182'].institution_url)&&/aims\.gov\.au\/about\/facilities\/research-vessels\/rv-solander/.test(LK['MV-0999'].institution_url)&&/rv-cape-ferguson/.test(LK['MV-0176'].institution_url));

/* ---- institutions ---- */
const OLD='CSIRO Marine and Atmospheric Research';
ok('CSIRO keeps the old operator string as an alias and as a match string, so Southern Surveyor still matches; Investigator matches via owner CSIRO',
 I.csiro.aliases.includes(OLD)&&I.csiro.vessel_operator_match.includes(OLD)&&I.csiro.vessel_ids.includes('MV-1005')&&I.csiro.vessel_ids.includes('MV-0437'),I.csiro);
ok('CSIRO Marine National Facility group (child of CSIRO) matches the new operator string and the old alias',I['csiro-mnf']&&I['csiro-mnf'].parent_id==='csiro'&&I['csiro-mnf'].vessel_operator_match.includes('CSIRO Marine National Facility')&&I['csiro-mnf'].aliases.includes(OLD)&&I['csiro-mnf'].vessel_ids.join()==='MV-0437',I['csiro-mnf']);
ok('AAD owns Nuyina; AIMS lists Solander and Cape Ferguson; each has a ROR id and a note',I.aad.vessel_ids.join()==='MV-1182'&&I.aims.vessel_ids.join()==='MV-0176,MV-0999'&&/ror\.org\/05e89k615/.test(I.aad.ror_id)&&/ror\.org\/03x57gn41/.test(I.aims.ror_id)&&I.aad.note&&I.aims.note);
ok('Earth Sciences New Zealand: NIWA is an alias; note gives the 1 July 2025 merger; Tangaroa, Kaharoa, Kaharoa II and Ikatere match',
 I.esnz.aliases.includes('NIWA')&&I.esnz.aliases.includes('National Institute of Water and Atmospheric Research')&&/1 July 2025/.test(I.esnz.note)&&/GNS Science/.test(I.esnz.note)&&I.esnz.vessel_ids.join()==='MV-0431,MV-0491,MV-0492,MV-1048'&&/ror\.org\/02zww1c82/.test(I.esnz.ror_id),I.esnz);
ok('every new institution has at least one cited source in the platforms source table',(()=>{const S=J('data/platforms.json').sources;return ['aad','aims','esnz','csiro-mnf'].every(i=>I[i].source_ids.length&&I[i].source_ids.every(s=>S[s]&&URL_OK(S[s].url)))})());
ok('institution vessel_ids equal the exact operator/owner match for the five institutions',['csiro','csiro-mnf','aad','aims','esnz'].every(i=>{const m=new Set(I[i].vessel_operator_match);return JSON.stringify(VES.filter(v=>m.has(v.operator)||m.has(v.owner)).map(v=>v.id).sort())===JSON.stringify(I[i].vessel_ids)}));

/* ---- pages ---- */
await nav('vessels.html',3000);
let s=await ev(`(()=>{const B=RV.byId(),V=RV.vessels();return {n:V.length,nuy:!!B['MV-1182'],inserv:[RV.isInService(B['MV-1182']),RV.isInService(B['MV-0491']),RV.isInService(B['MV-0118']),RV.isInService(B['MV-1005']),RV.isInService(B['MV-0457']),RV.isInService(B['MV-0999'])],st:['MV-1182','MV-0999','MV-0176','MV-0491','MV-0457'].map(i=>B[i].status)}})()`);
ok('vessel list matches data/vessels.json minus platform aliases and the in-service filter drops the four retired ships ('+s.n+')',s.n===vesselRecords(__ROOT).listed&&s.nuy&&s.inserv.join()==='true,false,false,false,false,true'&&s.st.join()==='Active,Listed,Listed,Retired,Retired',s);
for(const q of [['Nuyina','MV-1182'],['RSV Nuyina','MV-1182'],['9797060','MV-1182'],['09NX','MV-1182'],['VMIC','MV-1182'],['096U','MV-0437'],['RV Investigator','MV-0437'],['9011571','MV-1048'],['Tiger','MV-0334']]){
 await nav('vessels.html?q='+encodeURIComponent(q[0])+'&status=all',2500);
 const ids=await ev(`[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0])`);
 ok('search "'+q[0]+'" finds '+q[1],(ids||[]).includes(q[1]),ids);
}
await nav('vessel.html?id=MV-1182',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,a:${AUDIT},rel:[...m.querySelectorAll('a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href')),h1:document.querySelector('h1')?.textContent}})()`);
ok('Nuyina page: Active, Hobart with WPI 54760, Serco operator, ICES 09NX, icebreaking, equipment (wet well, containers), timeline, AADC source, link to Aurora Australis',
 s.st==='Active'&&/WPI 54760/.test(s.txt)&&/Serco/.test(s.txt)&&/09NX/.test(s.txt)&&/1\.65 m/.test(s.txt)&&/wet well/i.test(s.txt)&&/Damen/.test(s.txt)&&/16 October 2021|2021-10-16/.test(s.txt)&&/Australian Antarctic Data Centre/.test(s.txt)&&s.rel.includes('/vessels/MV-0118.html')&&!/No IMO\/MMSI yet/.test(s.txt),{st:s.st,rel:s.rel});
ok('Nuyina page: external links open in a new tab with noopener and no noreferrer; internal links same tab',s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,s.a.bad.slice(0,5));
ok('Nuyina page has no script errors',clean().length===0,clean());
await shot('nuyina_1280.png',false);
await nav('vessel.html?id=MV-0437',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {txt:m.innerText,a:${AUDIT},hrefs:[...m.querySelectorAll('a[href]')].map(a=>a.href)}})()`);
ok('Investigator page: CSIRO Marine National Facility, 096U, 12 December 2014 with the ICES date conflict noted, EM124, weather radar, MNF prospectus and AODN links',
 /CSIRO Marine National Facility/.test(s.txt)&&/096U/.test(s.txt)&&/12 December 2014/.test(s.txt)&&/2014-09-09/.test(s.txt)&&/EM124/.test(s.txt)&&/Doppler weather/i.test(s.txt)&&s.hrefs.some(h=>/MNF-Capability-Prospectus/.test(h))&&s.hrefs.some(h=>/portal-beta\.aodn\.org\.au\/details\/c836a6dc/.test(h))&&s.hrefs.some(h=>/Voyages-schedules\/Voyages/.test(h))&&s.hrefs.some(h=>/marine\.csiro\.au\/data\/underway/.test(h)),s.hrefs.length);
ok('Investigator page: links audit',s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,s.a.bad.slice(0,5));
for(const [id,want] of [['MV-0999',[/Townsville/,/WPI 53380/,/09CX/,/Australian Institute of Marine Science/,/12 scientists/]],['MV-0176',[/Townsville/,/097H/,/Australian Institute of Marine Science/,/eight scientists|8 scientists/i]],['MV-1048',[/9011571/,/61TG/,/Mjellem/]],['MV-0492',[/EM712/,/Vigo/,/Kaharoa/]],['MV-0431',[/13\.9 m/,/aluminium/]]]){
 await nav('vessel.html?id='+id,3500);
 s=await ev(`(()=>{const m=document.querySelector('main');return {txt:m.innerText,a:${AUDIT}}})()`);
 ok(id+' page shows the new profile and its links pass the audit',want.every(r=>r.test(s.txt))&&s.a.ext===s.a.extOk&&s.a.intBad===0&&clean().length===0,want.map(r=>r.test(s.txt)));
}
for(const id of ['MV-0491','MV-0457','MV-0118','MV-1005']){
 await nav('vessel.html?id='+id,3500);
 s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,a:${AUDIT},ext:[...m.querySelectorAll('a[href^="http"]')].map(a=>a.href)}})()`);
 ok(id+' shows Retired with its note and at least two cited links; links pass the audit',s.st==='Retired'&&s.ext.length>=2&&s.a.ext===s.a.extOk&&s.a.intBad===0&&clean().length===0,{st:s.st,n:s.ext.length});
}
await nav('vessel.html?id=MV-0491',3500);
s=await ev(`document.querySelector('main').innerText`);
ok('Kaharoa page states the retirement date, names the sources and notes there is no standalone NIWA notice',/14 April 2025/.test(s)&&/Boating New Zealand/.test(s)&&/No standalone NIWA retirement notice/.test(s),s.slice(0,400));
await nav('vessel.html?id=MV-0334',3000);
ok('Franklin page shows "Tiger Marine Systems"',/Tiger Marine Systems/.test(await ev(`document.querySelector('main').innerText`)));
await nav('institution.html?id=csiro',3000);
s=await ev(`document.querySelector('main').innerText`);
ok('CSIRO institution page lists Investigator and Southern Surveyor, the MNF group, and the old name as an alias',/Investigator/.test(s)&&/Southern Surveyor/.test(s)&&/Marine National Facility/.test(s)&&/CSIRO Marine and Atmospheric Research/.test(s));
await nav('institution.html?id=csiro-mnf',3000);
ok('CSIRO MNF page lists Investigator',/Investigator/.test(await ev(`document.querySelector('main').innerText`)));
await nav('institution.html?id=esnz',3000);
s=await ev(`(()=>{const m=document.querySelector('main');return {txt:m.innerText,a:${AUDIT}}})()`);
ok('Earth Sciences New Zealand page: NIWA alias, merger note, four vessels, source link',/NIWA/.test(s.txt)&&/1 July 2025/.test(s.txt)&&/Tangaroa/.test(s.txt)&&/Kaharoa II/.test(s.txt)&&/Ikatere/.test(s.txt)&&/Vessels \(4\)/.test(s.txt)&&s.a.ext===s.a.extOk&&s.a.intBad===0,s.txt.slice(0,300));
for(const [id,re] of [['aad',/Vessels \(1\)[\s\S]*Nuyina/],['aims',/Vessels \(2\)[\s\S]*Solander/]]){
 await nav('institution.html?id='+id,3000);
 s=await ev(`(()=>{const m=document.querySelector('main');return {txt:m.innerText,a:${AUDIT}}})()`);
 ok('institution '+id+' lists its vessels; links pass the audit',re.test(s.txt)&&s.a.ext===s.a.extOk&&s.a.intBad===0&&clean().length===0,s.txt.slice(0,200));
}
await nav('institutions.html?q=NIWA',3000);
s=await ev(`[...document.querySelectorAll('#instable tbody tr, table tbody tr')].map(r=>r.innerText.replace(/\\s+/g,' ').slice(0,80))`);
ok('searching institutions for "NIWA" finds Earth Sciences New Zealand through its alias',s.some(r=>/Earth Sciences New Zealand/.test(r)),s);
await nav('institutions.html?q=Marine%20and%20Atmospheric',3000);
s=await ev(`[...document.querySelectorAll('table tbody tr')].map(r=>r.innerText.replace(/\\s+/g,' ').slice(0,80))`);
ok('searching for the old CSIRO operator name still finds CSIRO',s.some(r=>/Commonwealth Scientific/.test(r)),s);

/* ---- resources ---- */
const NEWRES=[['https://www.aims.gov.au/about/facilities/research-vessels','AIMS'],['https://www.antarctica.gov.au/nuyina/','Nuyina'],['https://data.aad.gov.au/metadata/voyage_data','Australian Antarctic Data Centre'],['https://portal.aodn.org.au/','AODN']];
const allUrls=[...RES.research_links,...RES.other_sites].flatMap(g=>g.items.map(i=>i.url));
ok('Resources data has the four new links once each, with a live check date',NEWRES.every(([u])=>allUrls.filter(x=>x===u).length===1)&&[...RES.research_links,...RES.other_sites].flatMap(g=>g.items).filter(i=>NEWRES.some(([u])=>u===i.url)).every(i=>i.check&&i.check.result==='live'&&i.check.date==='2026-11-28'),allUrls.length);
ok('the existing CSIRO MNF and NIWA / Earth Sciences New Zealand links are still there',allUrls.includes('https://www.csiro.au/en/about/facilities-collections/MNF')&&allUrls.includes('https://niwa.co.nz/vessels/niwa-vessels'));
await nav('resources.html',3500);
s=await ev(`(()=>{const hs=[...document.querySelectorAll('main a[href]')];return {hrefs:hs.map(a=>a.getAttribute('href')),a:${AUDIT}}})()`);
ok('Resources page shows the four new links; every outbound link opens in a new tab with noopener and no noreferrer',NEWRES.every(([u])=>s.hrefs.includes(u))&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,s.a.bad.slice(0,5));
ok('Resources page has no script errors',clean().length===0,clean());
await nav('index.html',3000);
s=await waitEv(t,`(()=>{if(typeof RV==='undefined'||!RV.vessels)throw new Error('RV not loaded');
 const n=document.querySelector('#stat-vessels .rv-stat')?.textContent;if(!n)throw new Error('stat-vessels not rendered');
 const dir=RV.directoryCount();
 return {n,dir}})()`);
if(s&&s.__err)ok('home vessel count matches the directory',false,'home page data not ready: '+(s.__err+(s.last&&s.last.__err?'; last: '+s.last.__err:'')));
else ok('home vessel count matches the directory ('+s.n+' vs '+s.dir+')',s.n===s.dir.toLocaleString('en-US'),s);

/* ---- XSS clone ---- */
if(XBASE){
 t.close();const x=await start({base:XBASE});
 for(const p of ['vessel.html?id=MV-1182','vessel.html?id=MV-0437','vessel.html?id=MV-0999','vessel.html?id=MV-0491','vessel.html?id=MV-0457','vessel.html?id=MV-0118','vessel.html?id=MV-1005','vessel.html?id=MV-0334',
   'institution.html?id=esnz','institution.html?id=aad','institution.html?id=aims','institution.html?id=csiro-mnf','institution.html?id=csiro','institutions.html?q=NIWA','vessels.html?q=Nuyina&status=all','vessels.html?status=Retired','resources.html','map.html']){
  await x.nav(p,4500);
  const r=await x.ev(`({pwn:window.__pwn||null,img:document.querySelectorAll('main img[src="x"], body img[src="x"]').length,js:[...document.querySelectorAll('a[href^="javascript:"],a[href^="vbscript:"],a[href^="data:"]')].length,evil:[...document.querySelectorAll('a[href]')].filter(a=>/\\bonerror\\b/i.test(a.getAttribute('href')||'')).length})`);
  x.ok('xss '+p+': hostile new-field values stay inert (no script, no injected image, no javascript:/data: link)',r&&!r.pwn&&r.img===0&&r.js===0&&x.T.dialogs.length===0,r);
 }
 for(const c of x.R.checks)ok(c.name,c.pass,c.info);
 x.close();
}else t.close();
process.exit(t.done('au_nz_test')?1:0);
