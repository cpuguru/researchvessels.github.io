// R2R cruise join onto data/cruises.json, and the legacy cruise table on vessel.html.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8835/';
const SHOTS=process.env.SHOTS||fileURLToPath(new URL('out/shots/',import.meta.url));
const DASH=/\u2014|\u2013/;
const CRUISE=/^[A-Za-z0-9][A-Za-z0-9-]{0,40}$/;
const PAGE='https://www.rvdata.us/search/cruise/';

const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport,done,close,sleep}=t;
const poll=async expr=>{
  const t0=Date.now();
  let last=null;
  while(Date.now()-t0<20000){
    try{last=await ev(expr)}catch(err){last={__err:String(err)}}
    if(last&&!last.__err)return last;
    await sleep(250);
  }
  return last;
};

let self='';
try{self=execFileSync('python3',[root+'tools/join_r2r_cruises.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self)}
ok('join self-test passes',/self-test ok/.test(self)&&/SELF-TEST OK/.test(self)
  &&/ok unique dates link one cruise/.test(self)
  &&/ok two overlapping cruises are ambiguous/.test(self)
  &&/ok a shared arrival and departure day is not a cruise/.test(self)
  &&/ok cruise id without overlap is not linked/.test(self)
  &&/ok name equality without dates does not link/.test(self),self.slice(-400));

let check='';
try{check=execFileSync('python3',[root+'tools/join_r2r_cruises.py','--check'],{encoding:'utf8'})}
catch(e){check=(e.stdout||'')+(e.stderr||'');console.log(check)}
ok('fresh join matches cruises.json',/check ok/.test(check)&&/linked 3228 existing entries, new entries 0/.test(check),check);

const tool=readFileSync(root+'tools/join_r2r_cruises.py','utf8');
const html=readFileSync(root+'vessel.html','utf8');
const reviewRaw=readFileSync(root+'data/review/r2r_cruise_join.json','utf8');
const review=JSON.parse(reviewRaw);
const cruisesRaw=readFileSync(root+'data/cruises.json','utf8');
const cruises=JSON.parse(cruisesRaw);
const jsRaw=readFileSync(root+'data/cruises.js','utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'cruises.js'});
const unmatched=JSON.parse(readFileSync(root+'data/review/r2r_cruise_unmatched.json','utf8'));
const index=JSON.parse(readFileSync(root+'data/r2r/cruises/index.json','utf8'));

ok('cruises.js matches cruises.json',JSON.stringify(sandbox.window.RV_CRUISES)===JSON.stringify(cruises));
// AIS vendor-name screening happens in the private pre-merge review.
ok('tool, review, and source note have no em or en dash',
  !DASH.test(tool)&&!DASH.test(reviewRaw)&&!DASH.test(cruises.source));
ok('legacy rows are built with the DOM helper',
  /getElementById\('crows'\)\.replaceChildren/.test(html)&&!/getElementById\('crows'\)\.innerHTML/.test(html));
ok('source credits R2R and adds no cruise rows',
  cruises.fields.slice(-2).join()==='r2r_id,r2r_url'
  &&cruises.cruises&&Object.keys(cruises.cruises).length===189
  &&review.counts.legacy_rows===25219&&review.counts.new_entries===0
  &&review.counts.existing_entries_linked===3228&&review.counts.linked===3228
  &&review.counts.linked_by_cruise_id===0&&review.counts.linked_by_dates===3228
  &&review.counts.linked_exact_dates===2471&&review.counts.linked_partial_overlap===757
  &&review.counts.ambiguous_legacy_rows===2613&&review.counts.ambiguous_r2r_cruises===1237
  &&review.counts.cruise_id_text_not_linked===7&&review.counts.endpoint_only===9
  &&review.counts.kept_unmatched_ships===7&&review.counts.stage1_ships===45
  &&review.counts.ships_without_legacy_cruises===12
  &&review.counts.ships_with_legacy_cruises===33
  &&review.counts.r2r_cruises_on_ships_with_legacy===8730
  &&review.counts.r2r_cruises_with_no_candidate===4265
  &&/Rolling Deck to Repository \(R2R\)/.test(cruises.source)
  &&/rvdata\.us/.test(cruises.source)
  &&/No new cruise rows were added/.test(cruises.source));

const idAt=cruises.fields.indexOf('r2r_id'), urlAt=cruises.fields.indexOf('r2r_url');
let rows=0, linked=0, bad=0, dup=0;
const seen=new Map();
for(const [vid,list] of Object.entries(cruises.cruises)){
  const ids=new Set();
  for(const row of list){
    rows++;
    if(row.length!==cruises.fields.length){bad++;continue}
    const rid=row[idAt], url=row[urlAt];
    if(rid==null&&url==null)continue;
    linked++;
    if(typeof rid!=='string'||!CRUISE.test(rid)||url!==PAGE+encodeURIComponent(rid))bad++;
    if(ids.has(rid))dup++;
    ids.add(rid);
    const ship=seen.get(vid)||new Set();
    ship.add(rid);
    seen.set(vid,ship);
  }
}
ok('every link is one public R2R cruise page and ids are not repeated on a ship',
  rows===25219&&linked===3228&&bad===0&&dup===0);

let missing=0, offship=0;
for(const [vid,ids] of seen){
  const meta=index.vessels[vid];
  if(!meta){offship++;continue}
  const doc=JSON.parse(readFileSync(root+'data/r2r/cruises/'+meta.file,'utf8'));
  const known=new Set(doc.cruises.map(r=>r[0]));
  for(const rid of ids)if(!known.has(rid))missing++;
}
ok('linked ids exist on that ship in the stage 1 cruise file',missing===0&&offship===0&&seen.size>0,{ships:seen.size,missing,offship});

const atlantis=cruises.cruises['MV-0112'].find(r=>r[idAt]==='AT3-34');
ok('Atlantis AT3-34 keeps its legacy day and gains the R2R page',
  atlantis&&atlantis[0]==='1999-05-08'&&atlantis[1]==='1999-05-08'
  &&atlantis[urlAt]==='https://www.rvdata.us/search/cruise/AT3-34');

const keptIds=new Set(review.kept_unmatched.flatMap(item=>item.vessel_ids||[]));
const keptNames=review.kept_unmatched.map(item=>item.r2r_id).sort();
let keptLinked=0;
for(const vid of keptIds){
  for(const row of cruises.cruises[vid]||[])if(row[idAt]||row[urlAt])keptLinked++;
}
ok('the seven unmatched ships stay unmatched',
  keptNames.join('|')==="Atlantis II|Kaimalino|Kila|Na'Ina|Seward Johnson|Taani|Townsend Cromwell"
  &&keptIds.size===5&&keptLinked===0
  &&unmatched.unmatched.map(item=>item.r2r_id).sort().join('|')===keptNames.join('|'));

const ambiguousIds=new Set(review.ambiguous_r2r.map(item=>item.vessel_id+'\t'+item.r2r_id));
let ambiguousLinked=0;
for(const item of review.ambiguous_r2r){
  const list=cruises.cruises[item.vessel_id]||[];
  if(list.some(row=>row[idAt]===item.r2r_id))ambiguousLinked++;
}
const textOnMention=review.cruise_id_text.filter(item=>{
  const list=cruises.cruises[item.vessel_id]||[];
  return item.rows.some(i=>list[i]&&list[i][idAt]===item.r2r_id);
}).length;
ok('ambiguous cruises are not linked, and cruise-id mentions do not select their row',
  review.ambiguous_r2r.length===1237&&review.ambiguous_legacy.length===2613
  &&review.cruise_id_text.length===7&&ambiguousIds.size===1237
  &&ambiguousLinked===0&&textOnMention===0
  &&review.ships_without_legacy_cruises.every(item=>!cruises.cruises[item.vessel_id]),
  {ambiguousLinked,textOnMention});

const linkProbe=`(()=>{
  if(!document.querySelector('#crows tr'))return null;
  const note=[...document.querySelectorAll('[role="note"]')].map(n=>n.textContent).find(t=>/legacy researchvessels/.test(t))||'';
  const links=[...document.querySelectorAll('#crows a')].filter(a=>/rvdata\\.us\\/search\\/cruise\\//.test(a.getAttribute('href')||''));
  const ncei=[...document.querySelectorAll('#crows a')].filter(a=>/ncei\\.noaa\\.gov|data-search\\/all/.test(a.getAttribute('href')||''));
  const a=links[0];
  const hrefs=links.map(x=>x.getAttribute('href'));
  return {
    rows:document.querySelectorAll('#crows tr').length,
    r2r:links.length,
    ncei:ncei.length,
    text:a?a.textContent:'',
    at346:hrefs.includes('https://www.rvdata.us/search/cruise/AT3-46'),
    at334:hrefs.includes('https://www.rvdata.us/search/cruise/AT3-34'),
    target:a?a.getAttribute('target'):'',
    rel:a?a.getAttribute('rel'):'',
    note:/Rolling Deck to Repository \\(R2R\\)/.test(note)&&/rvdata\\.us/.test(note)&&!/not merged/.test(note),
    merged:/not merged/i.test(document.body.textContent),
    empty:document.body.textContent.includes('No cruises on record yet')
  };
})()`;

await nav('vessel.html?id=MV-0112',4000);
let atl=await poll(linkProbe);
ok('Atlantis legacy table links R2R in a new tab',
  atl&&atl.r2r>0&&/^R2R/.test(atl.text)&&/opens in a new tab/.test(atl.text)&&atl.at346&&atl.at334
  &&atl.target==='_blank'&&atl.rel==='noopener'&&atl.ncei===0&&atl.note&&!atl.merged,atl);
await shot('r2r-join-atlantis-desktop.png');
await viewport(375,812,true);
await shot('r2r-join-atlantis-mobile.png');
const narrow=await ev(linkProbe);
ok('Atlantis R2R link is still in the table at 375px',narrow&&narrow.r2r>0&&narrow.target==='_blank'&&narrow.rel==='noopener',narrow);
await viewport(1280,800,false);
const year=await ev(`(()=>{
  const sel=document.getElementById('yr');
  sel.value='1999';
  sel.dispatchEvent(new Event('input',{bubbles:true}));
  const hrefs=[...document.querySelectorAll('#crows a')].map(a=>a.getAttribute('href')).filter(h=>/AT3-34/.test(h||''));
  const year=sel.value;
  sel.value='2000';
  sel.dispatchEvent(new Event('input',{bubbles:true}));
  const gone=[...document.querySelectorAll('#crows a')].some(a=>/AT3-34/.test(a.getAttribute('href')||''));
  const still=[...document.querySelectorAll('#crows a')].filter(a=>/rvdata\\.us\\/search\\/cruise\\//.test(a.getAttribute('href')||''));
  return {year,found:hrefs.length,gone,still:still.length,target:still[0]?still[0].getAttribute('target'):''};
})()`);
ok('year filter keeps the R2R link on the matching cruises',
  year&&year.found===1&&year.gone===false&&year.still>0&&year.target==='_blank',year);

await nav('vessel.html?id=MV-0113',4000);
const a2=await poll(`(()=>{const rows=document.querySelectorAll('#crows tr').length;if(!rows)return null;const r2r=[...document.querySelectorAll('#crows a')].filter(a=>/rvdata\\.us/.test(a.getAttribute('href')||'')).length;const ncei=[...document.querySelectorAll('#crows a')].filter(a=>/ncei\\.noaa\\.gov|data-search\\/all/.test(a.getAttribute('href')||'')).length;return {rows,r2r,ncei}})()`);
ok('Atlantis II stays unmatched',a2&&a2.rows>0&&a2.r2r===0&&a2.ncei===0,a2);

await nav('vessel.html?id=MV-0311',4000);
const falkor=await poll(`(()=>{
  if(!/Falkor/.test(document.title||''))return null;
  return {title:document.title,empty:document.body.textContent.includes('No cruises on record yet'),r2r:document.querySelectorAll('#crows a').length};
})()`);
ok('Falkor has no legacy rows to link',falkor&&falkor.empty&&falkor.r2r===0,falkor);

const fails=done('r2r_cruise_join_test');
await close();
process.exit(fails?1:0);
