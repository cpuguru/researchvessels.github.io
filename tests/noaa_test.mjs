import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// NOAA fleet cleanup 2026-11-28: Under Construction status, Pisces merge, Brown tracks/profile, OMAO fields, institutions, XSS.
import fs from 'node:fs';
import { start, sleep, AUDIT, waitEv, vesselRecords } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8851/',XBASE=process.env.XBASE||'';
const SHOTS=process.env.SHOTS||__OUT+'shots/noaa/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const SEVEN=['Active','Listed','Probable','Dormant','Unconfirmed','Under Construction','Retired'];
const FLEET={'MV-0138':'R227','MV-0310':'S220','MV-0316':'S250','MV-0369':'R336','MV-0403':'R225','MV-0673':'R352','MV-0751':'R337','MV-0760':'R332','MV-0763':'R224','MV-0764':'R335','MV-0803':'R226','MV-0876':'S221','MV-0882':'R228','MV-0894':'R104','MV-1064':'S222'};
await viewport(1280,900,false);

/* status vocabulary */
await nav('vessels.html',3000);
let s=await ev(`(()=>{const V=RV.vessels(),B=RV.byId();return {lv:RV.STATUS_LEVELS.slice(),norm:RV.normStatus('under construction'),
 oc:B['MV-0740']&&B['MV-0740'].status,di:B['MV-0262']&&B['MV-0262'].status,svc:[RV.isInService(B['MV-0740']),RV.isInService(B['MV-0262']),RV.isInService(B['MV-0894']),RV.isInService(B['MV-1180'])],
 opts:[...document.getElementById('status').options].map(o=>o.value),sel:document.getElementById('status').value,legend:document.getElementById('st-legend').innerText,
 cls:RV.STATUS_CLASS['Under Construction'],help:RV.STATUS_HELP['Under Construction']}})()`);
ok('status levels are the seven, Under Construction before Retired',JSON.stringify(s.lv)===JSON.stringify(SEVEN),s.lv);
ok('Oceanographer and Discoverer are Under Construction and not in service; Brown is in service',s.norm==='Under Construction'&&s.oc==='Under Construction'&&s.di==='Under Construction'&&s.svc.join()==='false,false,true,false',s);
ok('vessels.html filter and legend include Under Construction; default is the in-service view',s.sel==='current'&&SEVEN.every(x=>s.opts.includes(x))&&s.legend.includes('Under Construction')&&s.cls&&s.help,s);
s=await ev(`(()=>{const ids=[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0]);return {n:ids.length,uc:ids.filter(i=>i==='MV-0740'||i==='MV-0262')}})()`);
ok('default in-service list leaves out the ships under construction',s.n>0&&s.uc.length===0,s);
await nav('vessels.html?status=Under%20Construction',3000);
s=await ev(`({sel:document.getElementById('status').value,b:[...document.querySelectorAll('#rows [data-status]')].map(b=>b.getAttribute('data-status')+'|'+b.className),ids:[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0])})`);
ok('?status=Under Construction lists exactly MV-0262, MV-0740, Taani (MV-1043), Thuwal II (MV-1067) and Mirai II (MV-1183) with the secondary badge',s.sel==='Under Construction'&&[...new Set(s.ids)].sort().join()==='MV-0262,MV-0740,MV-1043,MV-1067,MV-1183'&&s.b.every(x=>/^Under Construction\|.*text-bg-secondary/.test(x)),s);
await nav('platforms.html',3000);
ok('platforms status filter offers Under Construction',await ev(`[...document.getElementById('status').options].some(o=>o.value==='Under Construction')`));
await nav('about.html',2000);
ok('About status definitions include Under Construction',await ev(`[...document.querySelectorAll('#gov-statuses dt')].some(d=>d.textContent.trim()==='Under Construction')`));
const RD=fs.readFileSync(__ROOT+'README.md','utf8');ok('README vocabulary includes Under Construction',/\*\*Under Construction\*\*/.test(RD));

/* new builds */
for(const [id,re] of [['MV-0740',/May 2027/],['MV-0262',/June 2028/]]){
 await nav('vessel.html?id='+id,3500);
 s=await ev(`({pill:document.querySelector('h1 + div + p [data-status], main [data-status]')?.getAttribute('data-status'),txt:document.querySelector('main').innerText,
   rel:[...document.querySelectorAll('main a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href'))})`);
 ok(id+' shows Under Construction with expected delivery and its source; links the earlier namesake',s.pill==='Under Construction'&&re.test(s.txt)&&/Thoma-Sea/.test(s.txt)&&/unols\.org|RVOC|OEAB/.test(s.txt)&&s.rel.some(h=>/MV-118[01]/.test(h))&&clean().length===0,{pill:s.pill,rel:s.rel,e:clean()});
}
ok('Discoverer shows hull R230 and links Okeanos',/R230/.test(s.txt)&&s.rel.includes('/vessels/MV-0751.html'),s.rel);
{const L=fs.readFileSync(__ROOT+'data/legacy_shipids.js','utf8');const m=JSON.parse(L.slice(L.indexOf('RV_LEGACY_SHIPIDS=')+18).trim().replace(/;$/,''));s=[m['155'],m['226'],m['999']]}
ok('legacy shipIDs 155/226 point at the retired 1960s ships, 999 at Pisces MV-0803',s.join()==='MV-1180,MV-1181,MV-0803',s);
for(const [sid,want] of [['155','MV-1180'],['226','MV-1181'],['999','MV-0803']]){await nav('ship_details.html?shipID='+sid,3500);const u=await ev('location.pathname+location.search');ok('legacy URL shipID='+sid+' ends on '+want,u.includes('/vessels/'+want+'.html'),u)}
await nav('vessel.html?id=MV-1180',2500);
s=await ev(`({st:document.querySelector('main [data-status]')?.getAttribute('data-status'),txt:document.querySelector('main').innerText})`);
ok('MV-1180 is the retired Oceanographer (R101), sourced to the 1989 fleet book',s.st==='Retired'&&/R101/.test(s.txt)&&/1989/.test(s.txt),s.st);

/* Pisces merge */
await nav('vessel.html?id=MV-0802',3000);
s=await ev(`({u:location.search,h1:document.querySelector('h1')?.textContent,body:document.querySelector('main').innerText.slice(0,1500)})`);
ok('MV-0802 opens Pisces MV-0803 and says it was merged',/MV-0803/.test(s.u+s.body)&&/Pisces/.test(s.h1)&&/MV-0802 was merged into MV-0803/.test(s.body),s);
ok('merged Pisces has IMO 9349071 and hull R226',/9349071/.test(s.body)&&/R226/.test(s.body));
s=await ev(`(()=>{const V=RV.vessels(),B=RV.byId();return {left:!!V.find(v=>v.id==='MV-0802'),n:V.length, fleet:Object.entries(${JSON.stringify(FLEET)}).filter(([id,h])=>!B[id]||B[id].hull!==h||!/OMAO/.test(B[id].operator)||!B[id].status_url).map(([id])=>id),
 sette:B['MV-0764'].owner,orr:[B['MV-0760'].status,B['MV-0876'].status,B['MV-0876'].berths],r2r:[B['MV-0894'].r2r_url,B['MV-0751'].r2r_url]}})()`);
if(s&&s.__err)ok('vessel data readable',false,s.__err);
const INS=JSON.parse(fs.readFileSync(__ROOT+'data/institutions.json','utf8')).institutions;
s.inst=INS.filter(i=>(i.vessel_ids||[]).includes('MV-0802')).map(i=>i.institution_id);s.omao=INS.find(i=>i.institution_id==='noaa-omao').vessel_ids;s.oer=INS.find(i=>i.institution_id==='noaa-oer').vessel_ids;
ok('MV-0802 is gone from the vessel list and from every institution ('+s.n+' vessels)',!s.left&&s.inst.length===0&&s.n===vesselRecords(__ROOT).listed,s);
ok('all 15 current NOAA ships have their OMAO hull number, OMAO operator and a status source link',s.fleet.length===0,s.fleet);
ok('noaa-omao lists the whole current fleet; noaa-oer lists Okeanos',Object.keys(FLEET).every(i=>s.omao.includes(i))&&s.oer.includes('MV-0751'),s);
ok('Sette owner typo fixed; Oregon II and Rainier Listed; Rainier berths 8',s.sette==='National Oceanic and Atmospheric Administration'&&s.orr.join()==='Listed,Listed,8',s);
ok('R2R links use the short vessel names',s.r2r.join()==='https://www.rvdata.us/search/vessel/Ron%20Brown,https://www.rvdata.us/search/vessel/Okeanos',s.r2r);

/* Shimada / Hassler */
await nav('vessel.html?id=MV-0316',3000);
s=await ev(`document.querySelector('main').innerText`);
ok('Hassler: name with period, New Castle NH, IMO, built 2012, berths 1, Wikipedia',/Ferdinand R\. Hassler/.test(s)&&/New Castle, New Hampshire/.test(s)&&/9478559/.test(s)&&/2012/.test(s)&&/S250/.test(s)&&!!(await ev(`!!document.querySelector('a[href="https://en.wikipedia.org/wiki/NOAAS_Ferdinand_R._Hassler"]')`)));
await nav('vessel.html?id=MV-0138',3000);
s=await ev(`document.querySelector('main').innerText`);
ok('Shimada: name with period, homeport Newport, Oregon',/Bell M\. Shimada/.test(s)&&/Newport, Oregon/.test(s));
for(const [q,id] of [['Bell M Shimada','MV-0138'],['Ferdinand R Hassler','MV-0316'],['R 337','MV-0751'],['S250','MV-0316'],['Ron Brown','MV-0894']]){
 await nav('vessels.html?q='+encodeURIComponent(q)+'&status=all',2500);
 const ids2=await ev(`[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0])`);
 ok('search "'+q+'" finds '+id,(ids2||[]).includes(id),ids2);
}

/* Brown */
await nav('vessel.html?id=MV-0894',6000);
s=await ev(`(()=>{const tr=(window.RV_TRACKS||{})['MV-0894'];const m=document.querySelector('main');return {f:tr&&tr.features?tr.features.length:0,yrs:tr?[...new Set(tr.features.map(f=>f.properties.year))].sort():[],
 photos:[...m.querySelectorAll('img[src*="mv0894-"]')].map(i=>i.getAttribute('src')),txt:m.innerText,a:${AUDIT}}})()`);
ok('Brown loads 25 R2R tracks (2008-2015)',s.f===25&&s.yrs[0]==2008&&s.yrs[s.yrs.length-1]==2015,{f:s.f,yrs:s.yrs});
ok('Brown has two public-domain NOAA photos with credit',s.photos.length>=2&&/Theberge/.test(s.txt)&&/Public domain/i.test(s.txt),s.photos);
ok('Brown profile: hull R104, ICES 33RO, equipment and dynamic positioning',/R104/.test(s.txt)&&/33RO/.test(s.txt)&&/Multibeam echo sounder/i.test(s.txt)&&/300 ft radius/.test(s.txt));
ok('Brown page: external links open in a new tab with noopener and no noreferrer; internal links same tab',s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,s.a.bad.slice(0,5));
ok('Brown page has no script errors',clean().length===0,clean());
await shot('brown_1280.png',false);

/* Okeanos */
await nav('vessel.html?id=MV-0751',4000);
s=await ev(`({rel:[...document.querySelectorAll('main a[href="/vessels/MV-0262.html"]')].length,txt:document.querySelector('main').innerText})`);
ok('Okeanos links Discoverer MV-0262 and no longer says "not in the registry yet"',s.rel>0&&!/not in the registry yet/.test(s.txt),s.rel);

/* counts */
await nav('fleet.html',3500);
ok('fleet KPIs say not retired, including unconfirmed and dormant',/not retired \(includes unconfirmed and dormant\)/.test(await ev(`document.getElementById('kpis')?.innerText||''`)));
await nav('index.html',3000);
s=await waitEv(t,`(()=>{if(typeof RV==='undefined'||!RV.vessels)throw new Error('RV not loaded');
 const n=document.querySelector('#stat-vessels .rv-stat')?.textContent;if(!n)throw new Error('stat-vessels not rendered');
 const dir=RV.directoryCount();
 return {n,dir,txt:document.querySelector('main').innerText}})()`);
if(s&&s.__err)ok('home vessel count matches the directory and the note says it includes retired and under-construction ships',false,'home page data not ready: '+(s.__err+(s.last&&s.last.__err?'; last: '+s.last.__err:'')));
else ok('home vessel count matches the directory and the note says it includes retired and under-construction ships',s.n===RV_fmt(s.dir)&&/under construction/.test(s.txt),s.n+' vs '+s.dir);
function RV_fmt(n){return (n==null||typeof n.toLocaleString!=='function')?String(n):n.toLocaleString('en-US')}

/* XSS clone */
if(XBASE){
 t.close();const x=await start({base:XBASE});
 for(const p of ['vessel.html?id=MV-0894','vessel.html?id=MV-0262','vessels.html?q=Ron&status=all','vessels.html?status=Under%20Construction','platforms.html?q=R104']){
  await x.nav(p,4000);
  const r=await x.ev(`({pwn:window.__pwn||null,img:document.querySelectorAll('main img[src="x"]').length,js:[...document.querySelectorAll('a[href^="javascript:"]')].length})`);
  x.ok('xss '+p+': hostile hull/name_variants/status notes stay inert',r&&!r.pwn&&r.img===0&&r.js===0&&x.T.dialogs.length===0,r);
 }
 for(const c of x.R.checks)ok(c.name,c.pass,c.info);
 x.close();
}else t.close();
process.exit(t.done('noaa_test')?1:0);
