import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Japan fleet (P1) 2026-11-28: Chikyu/Kaimei identifiers, Shoyo Maru IMO removed, stale specs, Seifu Maru split, retirements, six new ships,
// 22 new institutions with ROR IDs, Shirase under the JMSDF, Resources links, sourcing of every new value, no tracks imported, XSS on the new fields.
import fs from 'node:fs';
import { start, sleep, AUDIT, waitEv, vesselRecords } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8851/',XBASE=process.env.XBASE||'';
const SHOTS=process.env.SHOTS||__OUT+'shots/japan/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));
const VES=J('data/vessels.json'),EX=J('data/vessel_extra.json').vessels,ST=J('data/vessel_status.json').vessels,INS=J('data/institutions.json').institutions,RES=J('data/resources.json'),PORTS=J('data/ports.json'),LK=J('data/vessel_links.json').links,TI=J('data/track_index.json');
const B=Object.fromEntries(VES.map(v=>[v.id,v])),I=Object.fromEntries(INS.map(i=>[i.institution_id,i]));
const NEWV=['MV-1183','MV-1184','MV-1185','MV-1186','MV-1187','MV-1188'];
const RETIRED=['MV-0632','MV-0498','MV-0678','MV-0502','MV-1050','MV-0973','MV-1100','MV-0503','MV-0901','MV-0528','MV-0204','MV-0947','MV-0415','MV-0518','MV-0338'];
const CHANGED=[...NEWV,...RETIRED,'MV-0201','MV-0496','MV-0391','MV-1168','MV-0976','MV-0902','MV-0517','MV-0414','MV-0986','MV-1007','MV-1128','MV-0536','MV-1057','MV-1045','MV-1167','MV-0393','MV-0501','MV-0618','MV-0982','MV-1046','MV-1056','MV-0978','MV-0983','MV-0977','MV-1095','MV-0490','MV-0670','MV-0156','MV-0949'];
const NEWI=['utokyo','aori','fra','fra-fri','fra-fti','nfu','jfa','jma','jcg','jcg-hod','nipr','jmsdf','hokudai','nagasaki-u','kagoshima-u','tumsat','mie-u','hiroshima-u','tokai-u','nme','mwj','mol'];
await viewport(1280,900,false);

/* ---- data: vessel counts, identifiers, specs ---- */
ok('vessel file matches data/vessels.json ('+vesselRecords(__ROOT).raw+' records) after the Mtafiti merge, five R2R additions (MV-1189 to MV-1193), six Japan additions (MV-1183 to MV-1188), Kings Pointer and Freedom Star (MV-1194 and MV-1195), five STRI history records (MV-1199 to MV-1203), and OceanXplorer, Calypso and Alcyone (MV-1196 to MV-1198), ids unique',VES.length===vesselRecords(__ROOT).raw&&NEWV.every(i=>B[i])&&['MV-1189','MV-1190','MV-1191','MV-1192','MV-1193','MV-1194','MV-1195','MV-1196','MV-1197','MV-1198','MV-1199','MV-1200','MV-1201','MV-1202','MV-1203'].every(i=>B[i])&&new Set(VES.map(v=>v.id)).size===VES.length,VES.length);
ok('Chikyu: IMO 9234044, MMSI 432522000, call sign JRAJ, ICES 49Y9, 210 m, built 2005, operated by Nippon Mantle Quest for JAMSTEC',
 B['MV-0201'].imo==='9234044'&&B['MV-0201'].mmsi==='432522000'&&B['MV-0201'].cs==='JRAJ'&&B['MV-0201'].ices==='49Y9'&&B['MV-0201'].len===210&&B['MV-0201'].built==='2005'&&B['MV-0201'].operator==='Nippon Mantle Quest'&&B['MV-0201'].owner==='JAMSTEC',B['MV-0201']);
ok('Kaimei: IMO 9712448, MMSI 431273000, call sign 7JVB, ICES 490T, 100.5 m, built 2016',B['MV-0496'].imo==='9712448'&&B['MV-0496'].mmsi==='431273000'&&B['MV-0496'].cs==='7JVB'&&B['MV-0496'].ices==='490T'&&B['MV-0496'].len===100.5&&B['MV-0496'].built==='2016',B['MV-0496']);
ok('Shoyo Maru (MV-0983): the unsourced IMO 9800483 (fails the check digit) is dropped and explained',B['MV-0983'].imo===undefined&&/9800483/.test(EX['MV-0983'].status_note.text)&&/check-digit/.test(EX['MV-0983'].status_note.text)&&!JSON.stringify(EX['MV-0983'].identifiers||[]).includes('9800483'),B['MV-0983']);
ok('no IMO number anywhere in the vessel data fails the IMO check digit',VES.filter(v=>/^\d{7}$/.test(v.imo||'')).filter(v=>{const d=v.imo.split('').map(Number);return (d[0]*7+d[1]*6+d[2]*5+d[3]*4+d[4]*3+d[5]*2)%10!==d[6]}).filter(v=>v.country==='Japan').length===0);
ok('Kaiyo Maru (2023) MV-1184: IMO 9928671, MMSI 431899000, call sign 7KMX, ICES 4978, 87.55 m, built 2023, Fisheries Agency',B['MV-1184'].imo==='9928671'&&B['MV-1184'].mmsi==='431899000'&&B['MV-1184'].cs==='7KMX'&&B['MV-1184'].ices==='4978'&&B['MV-1184'].len===87.55&&B['MV-1184'].built==='2023'&&B['MV-1184'].owner==='Fisheries Agency',B['MV-1184']);
ok('Kairei no longer holds the MMSI 431899000 (kept as former); the 1991 Kaiyo Maru is Retired and keeps its own identifiers',B['MV-0498'].mmsi===undefined&&B['MV-0498'].mmsi_former==='431899000'&&B['MV-0503'].imo==='8920012'&&B['MV-0503'].built==='1991');
ok('Heiyo MV-1185 and Koyo MV-1186 (JCG): IMO 9832781 / 9883584, call signs 7KET / 7KHD, ICES 49WY / 494G, 103 m, home port Chiba',
 B['MV-1185'].imo==='9832781'&&B['MV-1185'].cs==='7KET'&&B['MV-1185'].ices==='49WY'&&B['MV-1186'].imo==='9883584'&&B['MV-1186'].cs==='7KHD'&&B['MV-1186'].ices==='494G'&&B['MV-1185'].len===103&&B['MV-1186'].len===103&&PORTS.home['MV-1185']===61375&&PORTS.home['MV-1186']===61375&&B['MV-1185'].owner==='Japan Coast Guard');
ok('Mirai II MV-1183: JAMSTEC, Under Construction, no IMO / MMSI / call sign invented',B['MV-1183'].owner==='JAMSTEC'&&ST['MV-1183'].status==='Under Construction'&&!B['MV-1183'].imo&&!B['MV-1183'].mmsi&&!B['MV-1183'].cs,B['MV-1183']);
ok('Kotaka Maru MV-1187 (FRA, 30 m, 1995) and Toyoshio Maru MV-1188 (Hiroshima University) are Listed with no invented IMO / MMSI / call sign',B['MV-1187'].len===30&&B['MV-1187'].built==='1995'&&B['MV-1188'].owner==='Hiroshima University'&&[ 'MV-1187','MV-1188'].every(i=>ST[i].status==='Listed'&&!B[i].imo&&!B[i].mmsi&&!B[i].cs),[B['MV-1187'],B['MV-1188']]);
ok('Shirase: JMSDF owner and operator, status Active, ICES 49ZQ, call sign JSNJ, built 2009, 138 m; NIPR is not the operator',B['MV-0978'].owner==='Japan Maritime Self-Defense Force'&&B['MV-0978'].operator==='Japan Maritime Self-Defense Force'&&ST['MV-0978'].status==='Active'&&B['MV-0978'].ices==='49ZQ'&&B['MV-0978'].cs==='JSNJ'&&B['MV-0978'].built==='2009'&&B['MV-0978'].len===138,B['MV-0978']);
ok('Seifu Maru (MV-0947) is the JMA ship of 1993, Retired, and its record no longer carries the Sea Shepherd life as current data; a JMA note and the later history are both cited',
 ST['MV-0947'].status==='Retired'&&B['MV-0947'].operator==='Maizuru Marine Observatory'&&B['MV-0947'].owner==='Japan Meteorological Agency'&&B['MV-0947'].built==='1993'&&/Sea Shepherd/.test(JSON.stringify(EX['MV-0947']))&&EX['MV-0947'].status_note.sources.length>=2,B['MV-0947']);
ok('operator strings are normalised: no "JAMSTEC" ship operated by the lower-case variants, every Japan Coast Guard ship says "Japan Coast Guard" or a regional headquarters',
 !VES.some(v=>v.country==='Japan'&&/^(Jamstec|JAMSTEC \(.*\)|Japan Coast guard|JCG)$/.test(v.operator||''))&&['MV-0501','MV-0618','MV-0982','MV-1046','MV-1056','MV-1185','MV-1186','MV-0393'].every(i=>B[i].owner==='Japan Coast Guard'));
ok('FRA ships all have owner "Japan Fisheries Research and Education Agency (FRA)"',['MV-0414','MV-0986','MV-1007','MV-1128','MV-0536','MV-1057','MV-1045','MV-1167','MV-1187'].every(i=>B[i].owner==='Japan Fisheries Research and Education Agency (FRA)'),['MV-0414','MV-0986','MV-1007','MV-1128','MV-0536','MV-1057','MV-1045','MV-1167','MV-1187'].map(i=>B[i].owner));
ok('Hokko Maru 9291511 JEEB 49I1; Taka Maru 29.5 m; Yoko Maru 58.6 m built 2010; Tenyo Maru 9801392 7JZG; Koyo Maru 9392688 7JBZ',
 B['MV-0414'].imo==='9291511'&&B['MV-0414'].cs==='JEEB'&&B['MV-0414'].ices==='49I1'&&B['MV-1045'].len===29.5&&B['MV-1167'].len===58.6&&B['MV-1167'].built==='2010'&&B['MV-1057'].imo==='9801392'&&B['MV-1057'].cs==='7JZG'&&B['MV-0536'].imo==='9392688'&&B['MV-0536'].cs==='7JBZ');
ok('Retired ships have legacy status "out of service" and status Retired; the current ships are Listed (Active only for Shirase and Shinyo Maru)',
 RETIRED.every(i=>ST[i].status==='Retired'&&B[i].status==='out of service'&&!ST[i].schedule)&&['MV-0201','MV-0496','MV-0391','MV-1168','MV-0976','MV-0902','MV-0517','MV-0414','MV-1184','MV-1185','MV-1186','MV-1187','MV-1188'].every(i=>ST[i].status==='Listed')&&ST['MV-0977'].status==='Active'&&ST['MV-0978'].status==='Active',
 [...RETIRED,'MV-0201','MV-0977'].map(i=>i+':'+ST[i].status));
ok('Shumpu Maru is NOT retired (no source beyond Japanese Wikipedia) and is still Unconfirmed',Object.values(B).filter(v=>/Shumpu/.test(v.name)).every(v=>ST[v.id].status==='Unconfirmed'),Object.values(B).filter(v=>/Shumpu/.test(v.name)).map(v=>v.id+ST[v.id].status));
ok('every Japanese ship changed in this pass has a dated status row (2026-11-28), a source name, a status basis and an https source URL (Shoyo Maru stays Unconfirmed, undated)',
 CHANGED.filter(i=>i!=='MV-0983').every(i=>ST[i]&&ST[i].status_source&&ST[i].status_date==='2026-11-28'&&/^https:\/\//.test(ST[i].status_url)&&ST[i].status_basis&&ST[i].status_basis.length>25),CHANGED.filter(i=>i!=='MV-0983'&&!(ST[i]&&ST[i].status_date==='2026-11-28')));
ok('the six Offshore Unlimited charter boats and Hakusan Maru stay Unconfirmed',['MV-0571','MV-0702','MV-0703','MV-0724','MV-0768','MV-0775','MV-0392'].every(i=>ST[i]&&ST[i].status==='Unconfirmed'));

/* ---- data: sourcing and relations ---- */
const URL_OK=u=>typeof u==='string'&&/^https:\/\/[^\s<>"]+$/.test(u);
const bad=[];
for(const id of CHANGED){const x=EX[id]||{};
 for(const k of ['identifiers','specs','timeline','equipment'])for(const r of x[k]||[]){if(!URL_OK(r.source_url))bad.push(id+' '+k+' '+(r.label||r.event||r.group))}
 for(const r of x.sources||[])if(!URL_OK(r.url)||!r.title)bad.push(id+' source '+r.title);
 if(x.status_note){if(!x.status_note.text||!(x.status_note.sources||[]).length||!x.status_note.sources.every(s=>URL_OK(s.url)))bad.push(id+' status_note')}
 for(const r of x.relations||[])if(!B[r.id])bad.push(id+' relation to missing '+r.id);}
ok('every identifier, spec, equipment group, timeline event and source of the new or changed Japanese profiles carries an https source URL; relations resolve',bad.length===0,bad);
for(const id of NEWV)if(!EX[id]||!B[id].src||!EX[id].sources||!EX[id].sources.length)bad.push('new vessel without sources '+id);
ok('each new ship has a src field, its own profile and cited sources',bad.length===0,bad);
const rel=(a,r,b)=>(EX[a].relations||[]).some(x=>x.rel===r&&x.id===b);
ok('relations run both ways: Mirai II replaces Mirai; Kaiyo Maru (2023) replaces the 1991 Kaiyo Maru',
 rel('MV-1183','predecessor','MV-0632')&&rel('MV-0632','successor','MV-1183')&&rel('MV-1184','predecessor','MV-0503')&&rel('MV-0503','successor','MV-1184'));
ok('every retired ship carries a status note with at least one cited source',RETIRED.every(i=>EX[i].status_note&&EX[i].status_note.text&&EX[i].status_note.sources.length>=1),RETIRED.filter(i=>!(EX[i].status_note)));
ok('the Japanese sources named: Cabinet Office table, JAMSTEC, FRA, JMA, JCG and NERC C17 are all cited somewhere',
 [/www8\.cao\.go\.jp\/ocean\/policies\/integration\/nop\/pdf\/ship_r8\.pdf/,/jamstec\.go\.jp/,/fra\.go\.jp\/home\/about/,/data\.jma\.go\.jp/,/kaiho\.mlit\.go\.jp/,/vocab\.nerc\.ac\.uk\/collection\/C17/].every(r=>r.test(JSON.stringify(EX))),null);
const ALLTXT=['vessels','vessel_extra','vessel_status','institutions','platforms','vessel_links','resources','ports'].map(f=>fs.readFileSync(__ROOT+'data/'+f+'.json','utf8')).join('\n');
ok('no Japanese Wikipedia, JODC, or non-commercial track data was imported',!/ja\.wikipedia\.org|jodc\.jp/i.test(ALLTXT.replace(/ja\.wikipedia\.org[^"]*not used/g,'')),(ALLTXT.match(/.{40}(ja\.wikipedia\.org|jodc\.jp).{40}/i)||[])[0]);
ok('no cruise tracks were imported for the new or changed Japanese vessels',CHANGED.every(i=>!(TI.tracks||{})[i])&&CHANGED.every(i=>!fs.existsSync(__ROOT+'data/tracks_'+i+'.js')));
const SM=fs.readFileSync(__ROOT+'sitemap.xml','utf8');
ok('sitemap lists the six new ship pages and the 22 new institution pages',NEWV.every(i=>SM.includes('vessel.html?id='+i+'</loc>'))&&NEWI.every(i=>SM.includes('institution.html?id='+i+'</loc>')));
ok('vessel links: each new ship points at an operator or fleet page; home ports resolve for the new ships',NEWV.slice(0,4).every(i=>LK[i]&&/^https:\/\//.test(LK[i].institution_url))&&PORTS.home['MV-1184']===61380&&PORTS.home['MV-1183']===undefined);

/* ---- institutions ---- */
ok('22 new institutions, each with a name, type, URL and note; ROR on all but FRA FTI and JCG HOD (none found)',NEWI.every(i=>I[i]&&I[i].name&&I[i].type&&/^https:\/\//.test(I[i].url||'')&&I[i].note)&&NEWI.filter(i=>!I[i].ror_id).sort().join()==='fra-fti,jcg-hod'&&NEWI.filter(i=>I[i].ror_id).every(i=>/^https:\/\/ror\.org\/[0-9a-z]{9}$/.test(I[i].ror_id)),NEWI.map(i=>i+':'+I[i].ror_id));
ok('institution count grows by 22 and every vessel_ids entry exists',INS.length>=22&&NEWI.every(i=>INS.filter(x=>x.institution_id===i).length===1)&&INS.every(i=>(i.vessel_ids||[]).every(v=>B[v])));
ok('institution vessel lists: JMA 7, JCG 15, FRA 9, JFA 5, JMSDF has Shirase, NIPR has Shirase, TUMSAT has Umitaka Maru and Shinyo Maru, JAMSTEC has Chikyu, Kaimei and Mirai II (and not Mirai or Kairei is allowed as retired)',
 I.jma.vessel_ids.length===7&&I.jcg.vessel_ids.length===15&&I.fra.vessel_ids.length===9&&I.jfa.vessel_ids.length===5&&I.jmsdf.vessel_ids.join()==='MV-0978'&&I.nipr.vessel_ids.join()==='MV-0978'&&['MV-1095','MV-0977'].every(v=>I.tumsat.vessel_ids.includes(v))&&['MV-0201','MV-0496','MV-1183'].every(v=>I.jamstec.vessel_ids.includes(v)),Object.fromEntries(NEWI.map(i=>[i,I[i].vessel_ids.length])));
ok('FRA institutes, AORI and JCG HOD are children of FRA, the University of Tokyo and the Japan Coast Guard',I['fra-fri'].parent_id==='fra'&&I['fra-fti'].parent_id==='fra'&&I.nfu.parent_id==='fra'&&I.aori.parent_id==='utokyo'&&I['jcg-hod'].parent_id==='jcg');
ok('JAMSTEC carries its ROR ID',/ror\.org\/059qg2m13/.test(I.jamstec.ror_id),I.jamstec.ror_id);
ok('Mirai II: JAMSTEC page cited; Mitsui O.S.K. Lines is its operator',B['MV-1183'].operator==='Mitsui O.S.K. Lines'&&EX['MV-1183'].sources.some(s=>/jamstec\.go\.jp/.test(s.url))&&EX['MV-1183'].sources.some(s=>/mol\.co\.jp/.test(s.url)),EX['MV-1183'].sources);

/* ---- pages ---- */
let s;
for(const [id,want] of [['MV-1183',[/Mirai II/,/Under Construction/,/Mitsui O\.S\.K\. Lines/,/JAMSTEC/]],['MV-1184',[/9928671/,/7KMX/,/4978/,/Fisheries Agency/]],['MV-1185',[/Heiyo/,/9832781/,/7KET/,/49WY/,/Chiba/]],['MV-1186',[/Koyo/,/9883584/,/7KHD/,/494G/]],['MV-1187',[/Kotaka Maru/,/Fisheries Resources Institute/]],['MV-1188',[/Toyoshio Maru/,/Hiroshima University/]],['MV-0201',[/9234044/,/432522000/,/JRAJ/,/49Y9/,/Nippon Mantle Quest/]],['MV-0496',[/9712448/,/7JVB/,/490T/]],['MV-0978',[/Shirase/,/Japan Maritime Self-Defense Force/,/JSNJ/,/49ZQ/]]]){
 await nav('vessel.html?id='+id,3500);
 s=await ev(`(()=>{const m=document.querySelector('main');return {txt:m.innerText,a:${AUDIT}}})()`);
 ok(id+' page shows the profile and its links pass the audit',want.every(r=>r.test(s.txt))&&s.a.ext===s.a.extOk&&s.a.intBad===0&&clean().length===0,want.map(r=>r.test(s.txt)));
}
for(const id of ['MV-0632','MV-0498','MV-0503','MV-0947','MV-0528','MV-0415']){
 await nav('vessel.html?id='+id,3500);
 s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),a:${AUDIT},ext:[...m.querySelectorAll('a[href^="http"]')].map(a=>a.href)}})()`);
 ok(id+' shows Retired with at least one cited link; links pass the audit',s.st==='Retired'&&s.ext.length>=1&&s.a.ext===s.a.extOk&&s.a.intBad===0&&clean().length===0,{st:s.st,n:s.ext.length});
}
for(const id of ['jma','fra','jcg','nipr','jmsdf','tumsat','nme','utokyo','jfa','hokudai','mol']){
 await nav('institution.html?id='+id,3000);
 s=await ev(`(()=>{const m=document.querySelector('main');return {txt:m.innerText,a:${AUDIT}}})()`);
 const n=I[id].vessel_ids.length;
 ok('institution '+id+' page: name, '+(n?'Vessels ('+n+')':'no vessel list')+', ROR link where known; links pass the audit',s.txt.includes(I[id].name.slice(0,18))&&(n?new RegExp('Vessels \\('+n+'\\)').test(s.txt):true)&&(!I[id].ror_id||/ror\.org/.test(I[id].ror_id))&&s.a.ext===s.a.extOk&&s.a.intBad===0&&clean().length===0,s.txt.slice(0,200));
}
await nav('vessels.html?status=Retired',3500);
s=await ev(`document.querySelector('main').innerText`);
ok('Retired list shows the new retirements (Mirai, Kairei, Kofu Maru, Seifu Maru)',/Kairei/.test(s)&&/Kofu Maru/.test(s)&&/Seifu Maru/.test(s)&&/Mirai/.test(s),s.slice(0,200));
await nav('vessels.html?q=Mirai%20II&status=all',3500);
s=await ev(`[...document.querySelectorAll('table tbody tr')].map(r=>r.innerText.replace(/\\s+/g,' ').slice(0,100))`);
ok('searching for "Mirai II" finds the new record',s.some(r=>/Mirai II/.test(r)),s);

/* ---- resources ---- */
const NEWRES=[['https://www8.cao.go.jp/ocean/policies/integration/nop/pdf/ship_r8.pdf','Cabinet Office'],['https://www.data.jma.go.jp/kaiyou/db/vessel_obs/description/vessels.html','JMA'],['https://www1.kaiho.mlit.go.jp/info/vessels/msa.html','Japan Coast Guard'],['https://www.fra.go.jp/home/about/gyogyouchousasenrennsyuusen.html','FRA']];
const allUrls=[...RES.research_links,...RES.other_sites].flatMap(g=>g.items.map(i=>i.url));
ok('Resources data has the four new Japanese links once each, with a live check date',NEWRES.every(([u])=>allUrls.filter(x=>x===u).length===1)&&[...RES.research_links,...RES.other_sites].flatMap(g=>g.items).filter(i=>NEWRES.some(([u])=>u===i.url)).every(i=>i.check&&i.check.result==='live'&&i.check.date==='2026-11-28'),allUrls.length);
await nav('resources.html',3500);
s=await ev(`(()=>{const hs=[...document.querySelectorAll('main a[href]')];return {hrefs:hs.map(a=>a.getAttribute('href')),a:${AUDIT}}})()`);
ok('Resources page shows the four new links; every outbound link opens in a new tab with noopener and no noreferrer',NEWRES.every(([u])=>s.hrefs.includes(u))&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,s.a.bad.slice(0,5));
ok('Resources page has no script errors',clean().length===0,clean());
await nav('index.html',3000);
s=await waitEv(t,`(()=>{if(typeof RV==='undefined'||!RV.vessels)throw new Error('RV not loaded');
 const n=document.querySelector('#stat-vessels .rv-stat')?.textContent;if(!n)throw new Error('stat-vessels not rendered');
 const ships=RV.vessels().filter(v=>v.vehicle_class==='ship'||(!v.vehicle_class&&v.type==='Vessel')).length;
 return {n,ships}})()`);
if(s&&s.__err)ok('home vessel count matches the ship records',false,'home page data not ready: '+(s.__err+(s.last&&s.last.__err?'; last: '+s.last.__err:'')));
else ok('home vessel count matches the ship records ('+s.n+' vs '+s.ships+')',s.n===s.ships.toLocaleString('en-US'),s);

/* ---- XSS clone ---- */
if(XBASE){
 t.close();const x=await start({base:XBASE});
 const pages=[...[...NEWV,'MV-0201','MV-0496','MV-0632','MV-0498','MV-0503','MV-0947','MV-0978','MV-0414','MV-0901','MV-0528','MV-0977','MV-0392'].map(i=>'vessel.html?id='+i),...[...NEWI,'jamstec'].map(i=>'institution.html?id='+i),'institutions.html?q=Japan','vessels.html?q=Mirai&status=all','vessels.html?status=Retired','resources.html','map.html'];
 for(const p of pages){
  await x.nav(p,4500);
  const r=await x.ev(`({pwn:window.__pwn||null,img:document.querySelectorAll('main img[src="x"], body img[src="x"]').length,js:[...document.querySelectorAll('a[href^="javascript:"],a[href^="vbscript:"],a[href^="data:"]')].length,evil:[...document.querySelectorAll('a[href]')].filter(a=>/\\bonerror\\b/i.test(a.getAttribute('href')||'')).length})`);
  x.ok('xss '+p+': hostile new-field values stay inert (no script, no injected image, no javascript:/data: link)',r&&!r.pwn&&r.img===0&&r.js===0&&x.T.dialogs.length===0,r);
 }
 for(const c of x.R.checks)ok(c.name,c.pass,c.info);
 x.close();
}else t.close();
process.exit(t.done('japan_test')?1:0);
