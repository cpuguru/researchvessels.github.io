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
ok('Wikidata values are Q-ids',vessels.every(v=>!v.wikidata||QID.test(v.wikidata))&&vessels.filter(v=>v.wikidata).length===407);
ok('WOD codes are numeric and only stored when present',vessels.every(v=>!Object.prototype.hasOwnProperty.call(v,'wod')||WOD.test(String(v.wod)))&&vessels.filter(v=>v.wod).length===283);
ok('ICES codes stay 4 characters',vessels.every(v=>!v.ices||/^[0-9A-Z]{4}$/.test(v.ices))&&vessels.filter(v=>v.ices).length===361);
ok('S.A. Agulhas keeps its Wikipedia URL and gains a Q-id, ICES 91AA and WOD 6654',
  by['MV-0013'].wikipedia==='https://en.wikipedia.org/wiki/S._A._Agulhas'&&by['MV-0013'].wikidata==='Q2204545'&&by['MV-0013'].ices==='91AA'&&by['MV-0013'].wod==='6654');
ok('Aegaeo Q-id is not labelled as a Wikipedia URL',by['MV-0010'].wikidata==='Q52329894'&&!by['MV-0010'].wikipedia);
ok('sources file is dated 2026-12-04 and names each field source',
  sources.as_of==='2026-12-04'&&['wikipedia','wikidata','ices','imo','mmsi','cs','wod'].every(k=>sources.fields[k]&&sources.fields[k].as_of==='2026-12-04'&&sources.fields[k].source));
ok('fill counts moved off the old wiki field',
  sources.counts.before.wiki===229&&sources.counts.before.ices===101&&sources.counts.after.wiki===0&&sources.counts.after.wikipedia===112&&sources.counts.after.wikidata===407&&sources.counts.after.ices===361&&sources.counts.after.wod===283&&sources.counts.after.imo===460&&sources.counts.after.mmsi===552&&sources.counts.after.cs===653);
ok('review file lists both candidates when they disagree',
  review.as_of==='2026-12-04'&&review.count===review.conflicts.length&&review.count===157
  &&review.conflicts.some(c=>c.id==='MV-0006'&&c.field==='ices'&&c.candidates.length===2&&c.candidates[0].value==='90LA'&&c.candidates[1].value==='RUAV'));
ok('a source that disagrees with a stored call sign is not applied',
  by['MV-0011'].cs==='ZAUB'&&review.conflicts.some(c=>c.id==='MV-0011'&&c.field==='cs'&&c.existing==='ZAUB'&&c.candidates.some(x=>x.value==='ZUAB')));
ok('page labels Wikipedia and Wikidata separately and still builds the NCEI search link',
  page.includes("rowHtml('Wikipedia'")&&page.includes("rowHtml('Wikidata'")&&page.includes("rowHtml('WOD platform code'")&&page.includes('RV.nceiHref(v.name')&&!/[^a-zA-Z]v\.wiki[^a-zA-Z]/.test(page)&&page.includes('RV.safeUrl(v.wikipedia)')&&page.includes('extAttrs(wdHref)'));
ok('completeness fields are unchanged',/const TIER2=\['imo','mmsi','cs','owner','operator','homeport','len','built','gt','berths','url'\]/.test(app));
ok('new text has no em or en dash',!DASH.test(tool)&&!DASH.test(readFileSync(root+'data/id_sources.json','utf8'))&&!DASH.test(readFileSync(root+'data/review/id_crosswalk_conflicts.json','utf8')));

const t=await start({base:BASE});
const {ev,nav,ok:okb,close}=t;
const specs=async()=>ev(`(()=>{const dts=[...document.querySelectorAll('#specs-dl dt')];const row=l=>{const i=dts.findIndex(d=>d.textContent===l);if(i<0)return null;const dd=dts[i].nextElementSibling;const a=dd.querySelector('a');return {text:dd.textContent,href:a?a.getAttribute('href'):'',target:a?a.getAttribute('target'):'',rel:a?a.getAttribute('rel'):''}};return {labels:dts.map(d=>d.textContent),wikipedia:row('Wikipedia'),wikidata:row('Wikidata'),ices:row('ICES platform code'),wod:row('WOD platform code'),ncei:[...document.querySelectorAll('#crows a')].filter(a=>/ncei\\.noaa\\.gov/.test(a.getAttribute('href')||'')).map(a=>({target:a.target,rel:a.rel}))}})()`);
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
for(let i=0;i<20;i++){sharp=await specs();if(sharp&&sharp.ncei&&sharp.ncei.length)break;await new Promise(r=>setTimeout(r,250))}
okb('Hugh R. Sharp cruise table still links an NCEI search in a new tab',
  sharp&&sharp.ncei.length>0&&sharp.ncei.every(a=>a.target==='_blank'&&/noopener/.test(a.rel||'')),sharp&&sharp.ncei.slice(0,2));
checks.push(...t.R.checks);
close();

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('id_crosswalk_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
