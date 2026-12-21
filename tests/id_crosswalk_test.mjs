// Identifier crosswalk: wiki split, ICES / Wikidata / WOD fills, conflict file, page labels.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8841/';
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const QID=/^Q[1-9][0-9]*$/;
const WOD=/^[1-9][0-9]{0,5}$/;

let self='';
try{self=execFileSync('python3',[root+'tools/id_crosswalk.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
ok('crosswalk self-test passes',/SELF-TEST OK/.test(self)&&/ok name alone does not match/.test(self)&&/ok no overwrite mmsi/.test(self)&&/ok ncei clash not filled/.test(self));

const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8'));
const jsRaw=readFileSync(root+'data/vessels.js','utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'vessels.js'});
const fromJs=sandbox.window.RV_VESSELS;
const by=Object.fromEntries(vessels.map(v=>[v.id,v]));
const sources=JSON.parse(readFileSync(root+'data/id_sources.json','utf8'));
const review=JSON.parse(readFileSync(root+'data/review/id_crosswalk_conflicts.json','utf8'));
const page=readFileSync(root+'vessel.html','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const tool=readFileSync(root+'tools/id_crosswalk.py','utf8');

ok('vessels.js matches vessels.json',JSON.stringify(fromJs)===JSON.stringify(vessels));
ok('no vessel still has a wiki field',vessels.every(v=>!Object.prototype.hasOwnProperty.call(v,'wiki')));
ok('112 Wikipedia URLs kept and every one is a Wikipedia host',vessels.filter(v=>v.wikipedia).length===112&&vessels.every(v=>{
  if(!v.wikipedia)return true;
  try{const h=new URL(v.wikipedia).hostname;return v.wikipedia.startsWith('http')&&(h==='wikipedia.org'||h.endsWith('.wikipedia.org'))}
  catch{return false}
}));
ok('Wikidata values are Q-ids',vessels.every(v=>!v.wikidata||QID.test(v.wikidata))&&vessels.filter(v=>v.wikidata).length===414);
ok('WOD codes are numeric and only stored when present',vessels.every(v=>!Object.prototype.hasOwnProperty.call(v,'wod')||WOD.test(String(v.wod)))&&vessels.filter(v=>v.wod).length===340);
ok('ICES codes stay 4 characters',vessels.every(v=>!v.ices||/^[0-9A-Z]{4}$/.test(v.ices))&&vessels.filter(v=>v.ices).length===962);
ok('ices_former is a list of 4-character codes and wod_former was not added',vessels.every(v=>!Object.prototype.hasOwnProperty.call(v,'wod_former')&&(!Object.prototype.hasOwnProperty.call(v,'ices_former')||(Array.isArray(v.ices_former)&&v.ices_former.length>0&&v.ices_former.every(c=>/^[0-9A-Z]{4}$/.test(c)))))&&vessels.filter(v=>v.ices_former).length===70);
ok('S.A. Agulhas keeps its Wikipedia URL and gains a Q-id, ICES 91AA and WOD 6654',
  by['MV-0013'].wikipedia==='https://en.wikipedia.org/wiki/S._A._Agulhas'&&by['MV-0013'].wikidata==='Q2204545'&&by['MV-0013'].ices==='91AA'&&by['MV-0013'].wod==='6654');
ok('Aegaeo Q-id is not labelled as a Wikipedia URL',by['MV-0010'].wikidata==='Q52329894'&&!by['MV-0010'].wikipedia);
ok('sources file is dated 2026-12-04 and names each field source',
  sources.as_of==='2026-12-04'&&['wikipedia','wikidata','ices','imo','mmsi','cs','wod'].every(k=>sources.fields[k]&&sources.fields[k].as_of==='2026-12-04'&&sources.fields[k].source));
ok('fill counts moved off the old wiki field',
  sources.counts.before.wiki===229&&sources.counts.before.ices===101&&sources.counts.after.wiki===0&&sources.counts.after.wikipedia===112&&sources.counts.after.wikidata===410&&sources.counts.after.ices===393&&sources.counts.after.wod===285&&sources.counts.after.imo===460&&sources.counts.after.mmsi===550&&sources.counts.after.cs===654);
ok('review file keeps the rows that were not applied, including both candidates',
  review.as_of==='2026-12-04'&&review.count===review.conflicts.length&&review.count===51
  &&review.conflicts.some(c=>c.id==='MV-0247'&&c.field==='ices'&&c.candidates.length===2&&c.candidates.some(x=>x.value==='32I1')&&c.candidates.some(x=>x.value==='31JD')&&/Ocean Starr/.test(c.verification||''))
  &&review.conflicts.some(c=>c.id==='MV-0666'&&c.field==='imo'&&c.existing==='1093092'));
ok('Africana call sign transposition is corrected and the typo is not stored as a former call sign',
  by['MV-0011'].cs==='ZUAB'&&!by['MV-0011'].cs_former&&!review.conflicts.some(c=>c.id==='MV-0011'&&c.field==='cs'));
ok('JOIDES Resolution uses 5BMM3 and keeps D5BC as former, conflict closed',
  by['MV-0480'].cs==='5BMM3'&&by['MV-0480'].cs_former==='D5BC'&&!review.conflicts.some(c=>c.id==='MV-0480'&&c.field==='cs'));
const applied=JSON.parse(readFileSync(root+'data/review/id_crosswalk_applied.json','utf8'));
const dupes=JSON.parse(readFileSync(root+'data/review/id_crosswalk_duplicates.json','utf8'));
ok('applied log records the Lavrentiev fill and the era code',
  applied.count===106&&applied.rows.some(r=>r.conflict_no===1&&r.id==='MV-0006'&&r.field==='ices'&&r.after==='RUAV')&&by['MV-0006'].ices==='RUAV'&&by['MV-0006'].ices_former.join()==='90LA');
ok('same-hull identifiers stay on the matching record',
  by['MV-0121'].ices==='082G'&&by['MV-0121'].cs==='LOCY'&&by['MV-0121'].mmsi==='701833000'&&by['MV-0121'].ices!=='06BE'
  &&by['MV-1003'].ices==='06BE'&&by['MV-1003'].cs==='DFCG'&&by['MV-1003'].mmsi===undefined
  &&by['MV-0559'].cs==='IBDS'&&by['MV-0559'].ices==='487A'&&by['MV-0559'].mmsi==='247405400'&&by['MV-0559'].cs_former===undefined
  &&by['MV-0302'].cs==='ZDLS1'&&by['MV-0302'].ices==='74EE'&&by['MV-0302'].mmsi===undefined
  &&by['MV-0345'].ices==='48YB'&&by['MV-0345'].cs==='ICDA'&&by['MV-0345'].mmsi==='247442600'
  &&by['MV-0311'].ices==='CIFR'&&by['MV-0311'].cs==='ZCYL5'&&by['MV-0311'].mmsi==='319005600'
  &&by['MV-0772'].cs==='CWBH'&&by['MV-0772'].mmsi==='770576006'&&by['MV-0772'].ices===undefined
  &&by['MV-0651'].ices==='33MI'&&by['MV-0651'].cs==='WDA9674'
  &&by['MV-0552'].cs==='WDD6962'&&by['MV-0552'].ices===undefined
  &&by['MV-0899'].ices==='31RU'&&by['MV-0899'].cs==='WTET'
  &&by['MV-0666'].imo==='1093092');
const extra=JSON.parse(readFileSync(root+'data/vessel_extra.json','utf8')).vessels;
const linked=(id,rel,other)=>Array.isArray(extra[id]&&extra[id].relations)&&extra[id].relations.some(r=>r.rel===rel&&r.id===other);
ok('rename pairs link both ways',
  linked('MV-0121','predecessor','MV-1003')&&linked('MV-1003','successor','MV-0121')
  &&linked('MV-0559','predecessor','MV-0302')&&linked('MV-0302','successor','MV-0559')
  &&linked('MV-0345','predecessor','MV-0311')&&linked('MV-0311','successor','MV-0345')
  &&linked('MV-0772','predecessor','MV-0651')&&linked('MV-0651','successor','MV-0772')
  &&linked('MV-0552','predecessor','MV-0899')&&linked('MV-0899','successor','MV-0552'));
ok('plain duplicates are listed and were not merged',
  dupes.pairs.length===2&&dupes.pairs.some(p=>p.records.map(r=>r.id).join()==='MV-0099,MV-0100')&&dupes.pairs.some(p=>p.records.map(r=>r.id).join()==='MV-0657,MV-0658')
  &&by['MV-0099']&&by['MV-0100']&&by['MV-0657'].cs==='OHMM'&&by['MV-0658'].cs==='OHMM'&&by['MV-0657'].id!==by['MV-0658'].id);
ok('known call sign errors are fixed without keeping the bad string',
  by['MV-0709'].cs==='OZIP2'&&!by['MV-0709'].cs_former&&by['MV-0657'].cs==='OHMM'&&!String(by['MV-0657'].cs).includes('230298000'));
ok('page labels Wikipedia and Wikidata separately and no longer builds the retired NCEI search link',
  page.includes("add('Wikipedia'")&&page.includes("add('Wikidata'")&&page.includes("add('WOD platform code'")&&!page.includes('RV.nceiHref')&&!page.includes('data-search/all')&&!app.includes('nceiHref')&&!app.includes('data-search/all')&&page.includes('RV.r2rCruiseHref')&&!/[^a-zA-Z]v\.wiki[^a-zA-Z]/.test(page)&&page.includes('RV.safeUrl(v.wikipedia)')&&page.includes("h('a',{href:wdHref},qid)"));
ok('completeness fields are unchanged',/const TIER2=\['imo','mmsi','cs','owner','operator','homeport','len','built','gt','berths','url'\]/.test(app));
ok('new text has no em or en dash',!DASH.test(tool)&&!DASH.test(readFileSync(root+'data/id_sources.json','utf8'))&&!DASH.test(readFileSync(root+'data/review/id_crosswalk_conflicts.json','utf8'))&&!DASH.test(readFileSync(root+'data/review/id_crosswalk_applied.json','utf8'))&&!DASH.test(readFileSync(root+'data/review/id_crosswalk_duplicates.json','utf8')));

const t=await start({base:BASE});
const {ev,nav,ok:okb,close}=t;
const specs=async()=>ev(`(()=>{const dts=[...document.querySelectorAll('#specs-dl dt')];const row=l=>{const i=dts.findIndex(d=>d.textContent===l);if(i<0)return null;const dd=dts[i].nextElementSibling;const a=dd.querySelector('a');return {text:dd.textContent,href:a?a.getAttribute('href'):'',target:a?a.getAttribute('target'):'',rel:a?a.getAttribute('rel'):''}};const cruise=[...document.querySelectorAll('#crows a')];return {labels:dts.map(d=>d.textContent),wikipedia:row('Wikipedia'),wikidata:row('Wikidata'),ices:row('ICES platform code'),wod:row('WOD platform code'),ncei:cruise.filter(a=>/ncei\\.noaa\\.gov|data-search\\/all/.test(a.getAttribute('href')||'')).map(a=>({href:a.getAttribute('href'),target:a.target,rel:a.rel})),r2r:cruise.filter(a=>/rvdata\\.us\\/search\\/cruise\\//.test(a.getAttribute('href')||'')).map(a=>({href:a.getAttribute('href'),text:a.textContent,target:a.target,rel:a.rel})),rows:document.querySelectorAll('#crows tr').length}})()`);
await nav('vessel.html?id=MV-0013',2000);
let ag=null;
for(let i=0;i<20;i++){ag=await specs();if(ag&&ag.wikipedia&&ag.wikidata)break;await new Promise(r=>setTimeout(r,250))}
const agPass=!!(ag&&ag.wikipedia&&ag.wikipedia.href==='https://en.wikipedia.org/wiki/S._A._Agulhas'&&String(ag.wikipedia.text).includes('article')&&ag.wikipedia.target==='_blank'&&/noopener/.test(ag.wikipedia.rel||'')
  &&ag.wikidata&&ag.wikidata.href==='https://www.wikidata.org/wiki/Q2204545'&&String(ag.wikidata.text).includes('Q2204545')&&ag.wikidata.target==='_blank'&&/noopener/.test(ag.wikidata.rel||'')
  &&ag.ices&&ag.ices.href==='https://vocab.nerc.ac.uk/collection/C17/current/91AA/'&&String(ag.ices.text).includes('91AA')&&ag.ices.target==='_blank'
  &&ag.wod&&String(ag.wod.text).includes('6654')&&/platformlist\.txt/.test(ag.wod.href)&&ag.wod.target==='_blank'&&/noopener/.test(ag.wod.rel||''));
okb('Agulhas page labels Wikipedia and Wikidata, and links ICES and WOD in a new tab', agPass, ag);
await nav('vessel.html?id=MV-0010',1800);
let ae=null;
for(let i=0;i<20;i++){ae=await specs();if(ae&&ae.wikidata)break;await new Promise(r=>setTimeout(r,250))}
okb('Aegaeo shows the Q-id as Wikidata and does not call it Wikipedia',
  ae&&!ae.wikipedia&&ae.wikidata&&ae.wikidata.href==='https://www.wikidata.org/wiki/Q52329894'&&ae.wikidata.text.includes('Q52329894')&&ae.labels.filter(l=>l==='Wikipedia').length===0,ae);
await nav('vessel.html?id=MV-0423',2000);
let sharp=null;
for(let i=0;i<20;i++){sharp=await specs();if(sharp&&sharp.rows)break;await new Promise(r=>setTimeout(r,250))}
okb('Hugh R. Sharp cruise table keeps R2R links and omits the retired NCEI search',
  sharp&&sharp.rows>0&&sharp.ncei.length===0&&sharp.r2r.length>0&&sharp.r2r.every(a=>a.target==='_blank'&&/noopener/.test(a.rel||'')&&/^R2R/.test(a.text||'')),sharp&&{ncei:sharp.ncei.slice(0,2),r2r:sharp.r2r.slice(0,2),rows:sharp.rows});
await nav('vessel.html?id=MV-0006',1800);
let lav=null;
for(let i=0;i<20;i++){
  lav=await ev(`(()=>{const dts=[...document.querySelectorAll('#specs-dl dt')];const row=l=>{const i=dts.findIndex(d=>d.textContent===l);if(i<0)return null;const dd=dts[i].nextElementSibling;const a=dd.querySelector('a');return {text:dd.textContent,href:a?a.getAttribute('href'):'',target:a?a.getAttribute('target'):'',rel:a?a.getAttribute('rel'):''}};return {ices:row('ICES platform code'),former:row('Former ICES platform code')}})()`);
  if(lav&&lav.former)break;
  await new Promise(r=>setTimeout(r,250));
}
okb('Lavrentiev shows current ICES RUAV and former 90LA in a new tab',
  lav&&lav.ices&&lav.ices.href.endsWith('/RUAV/')&&String(lav.ices.text).includes('RUAV')&&lav.former&&lav.former.href.endsWith('/90LA/')&&String(lav.former.text).includes('90LA')&&lav.former.target==='_blank'&&/noopener/.test(lav.former.rel||''),lav);
await nav('vessel.html?id=MV-0559',1800);
let lb=null;
for(let i=0;i<20;i++){
  lb=await ev(`(()=>{const head=document.querySelector('#vx-head')?.innerText||'';const hrefs=[...document.querySelectorAll('#vx-head a')].map(a=>a.getAttribute('href')||'');const dts=[...document.querySelectorAll('#specs-dl dt')];const val=l=>{const i=dts.findIndex(d=>d.textContent===l);return i<0?'':dts[i].nextElementSibling.textContent};return {head,hrefs,cs:val('Call sign'),ices:val('ICES platform code'),mmsi:val('MMSI')}})()`);
  if(lb&&lb.cs)break;
  await new Promise(r=>setTimeout(r,250));
}
okb('Laura Bassi page names Ernest Shackleton and shows the Italian identifiers',
  lb&&/Formerly Ernest Shackleton/.test(lb.head)&&/Predecessor/.test(lb.head)&&lb.hrefs.includes('/vessels/MV-0302.html')&&String(lb.cs).includes('IBDS')&&String(lb.ices).includes('487A')&&String(lb.mmsi).includes('247405400'),lb);
await nav('vessel.html?id=MV-1003',1800);
let so=null;
for(let i=0;i<20;i++){
  so=await ev(`(()=>{const head=document.querySelector('#vx-head')?.innerText||'';const hrefs=[...document.querySelectorAll('#vx-head a')].map(a=>a.getAttribute('href')||'');const dts=[...document.querySelectorAll('dt')];const val=l=>{const i=dts.findIndex(d=>d.textContent===l);return i<0?'':dts[i].nextElementSibling.textContent};return {head,hrefs,status:val('Status'),cs:val('Call sign'),mmsi:val('MMSI')}})()`);
  if(so&&so.cs)break;
  await new Promise(r=>setTimeout(r,250));
}
okb('Sonne page keeps the German identity and points at Austral',
  so&&/Retired/.test(so.status||'')&&/Austral/.test(so.head)&&so.hrefs.includes('/vessels/MV-0121.html')&&String(so.cs).includes('DFCG')&&!/701833000/.test(String(so.mmsi||'')),so);
const listed=async q=>{
 await nav('vessels.html?q='+encodeURIComponent(q)+'&status=all',2000);
 let rows=null;
 for(let i=0;i<20;i++){
  rows=await ev(`(()=>{const q=document.getElementById('q');if(!q||!q.value)return null;return [...document.querySelectorAll('#rows tr[data-id]')].map(tr=>tr.getAttribute('data-id'))})()`);
  if(rows)break;
  await new Promise(r=>setTimeout(r,250));
 }
 return rows||[];
};
const byFormer=await listed('90LA');
okb('directory search finds a former ICES code', byFormer.includes('MV-0006')&&!byFormer.includes('MV-0011'), byFormer.slice(0,8));
const byTypo=await listed('ZAUB');
const byFixed=await listed('ZUAB');
okb('directory search uses the corrected Africana call sign', byFixed.includes('MV-0011')&&!byTypo.includes('MV-0011'), {fixed:byFixed.slice(0,6), typo:byTypo.slice(0,6)});
checks.push(...t.R.checks);
close();

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('id_crosswalk_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
