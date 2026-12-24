/* R2R link snapshot: schema, allowlist, no new MV ids, credit, chief fields, size, static block. */
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')+'/';
const checks=[];
const ok=(name,pass,info)=>{checks.push({name,pass:!!pass,info:info??null});if(!pass)console.error('FAIL',name,info??'')};
const read=p=>fs.readFileSync(root+p,'utf8');
const DASH=/\u2013|\u2014/;
const GZIP_BUDGET=256*1024;

execFileSync('python3',['tools/import_r2r_links.py','--self-test'],{cwd:root,stdio:'pipe'});
execFileSync('python3',['tools/import_r2r_links.py','--check'],{cwd:root,stdio:'pipe'});
ok('importer self-test and check',true);

const ctx={window:{},document:{getElementById(){return null}},URL};
ctx.window=ctx;
vm.createContext(ctx);
vm.runInContext(read('assets/r2r_links.js'),ctx);
const api=ctx.window.RV_R2R_LINKS;
const allowCases=[
 ['https://service.rvdata.us/data/cruise/AT11-07/doc/AT11-07_science.pdf',true],
 ['https://www.rvdata.us/search/vessel/Atlantis',true],
 ['https://www.nsf.gov/awardsearch/showAward?AWD_ID=0117117',true],
 ['https://www.bco-dmo.org/dataset/example',true],
 ['https://www.marine-geo.org/tools/search/entry.php?id=1',true],
 ['http://service.rvdata.us/data/cruise/x',false],
 ['http://www.bco-dmo.org/dataset/example',false],
 ['https://www.nsf.gov/about',false],
 ['https://www.youtube.com/watch?v=abc',false],
 ['https://rvdata.us.evil.com/data',false],
 ['https://www.bco-dmo.org/vesselconnect',false],
 ['javascript:alert(1)',false],
 ['https://user:pass@www.rvdata.us/search',false]
];
ok('allowlist accepts r2r nsf and named repositories and rejects the rest',
 allowCases.every(([url,keep])=>!!api.allowUrl(url)===keep),
 allowCases.filter(([url,keep])=>!!api.allowUrl(url)!==keep).map(c=>c[0]).join(' '));

const index=JSON.parse(read('data/r2r/links/index.json'));
const review=JSON.parse(read('data/r2r/review/unmatched_vessels.json'));
const vessels=JSON.parse(read('data/vessels.json'));
const known=new Set(vessels.filter(v=>v&&v.id).map(v=>v.id));
const files=fs.readdirSync(root+'data/r2r/links').filter(n=>/^MV-\d{4}\.json$/.test(n));
const ids=files.map(n=>n.slice(0,-5)).sort();
const indexIds=Object.keys(index.vessels).sort();
const jsIds=JSON.parse(read('data/r2r/links/index.js').split('window.RV_R2R_LINKS_INDEX=')[1].replace(/;\s*$/,'')).ids.slice().sort();
ok('link files match both indexes and add no MV ids',
 files.length===50&&ids.join()===indexIds.join()&&ids.join()===jsIds.join()&&ids.every(id=>known.has(id))
 &&ids.includes('MV-0177')&&!ids.includes('MV-0178'));

let gzip=0,urlCount=0,chiefRows=0,bad=[];
const hosts={};
for(const id of ids){
 const doc=JSON.parse(read('data/r2r/links/'+id+'.json'));
 gzip+=zlib.gzipSync(fs.readFileSync(root+'data/r2r/links/'+id+'.json'),{level:6}).length;
 const fine=doc.schema==='rv-r2r-links/1'&&doc.id===id&&doc.as_of==='2026-12-08'
  &&doc.license==='CC0'&&/Rolling Deck to Repository \(R2R\)/.test(doc.attribution||'')
  &&doc.compilation_license==='CC BY 4.0'&&doc.source==='R2R'
  &&Array.isArray(doc.links)&&doc.columns.join()==='id,dep,reports,awards,data,chief'
  &&!DASH.test(JSON.stringify(doc))&&!/orcid\.org|person_id|vesselconnect/i.test(JSON.stringify(doc));
 if(!fine)bad.push(id+' schema');
 for(const row of doc.links){
  if(!Array.isArray(row)||row.length!==6){bad.push(id+' row');continue}
  for(const bucket of [row[2],row[3],row[4]]){
   if(bucket==null)continue;
   if(!Array.isArray(bucket)){bad.push(id+' bucket');continue}
   for(const pair of bucket){
    urlCount++;
    let host='';
    try{host=new URL(pair[1]).host}catch{host='bad'}
    hosts[host]=(hosts[host]||0)+1;
    if(!api.allowUrl(pair[1]))bad.push(id+' '+pair[1]);
   }
  }
  if(row[5]!=null){
   chiefRows++;
   if(!Array.isArray(row[5])||row[5].length!==2||typeof row[5][0]!=='string'||(row[5][1]!=null&&typeof row[5][1]!=='string'))bad.push(id+' chief');
   const blob=(row[5][0]||'')+' '+(row[5][1]||'');
   if(/orcid|http|@|<|>|vesselconnect/i.test(blob))bad.push(id+' chief text');
  }
 }
}
ok('every link file keeps schema credit as_of and allowlisted https links',bad.length===0,bad.slice(0,8).join(' | '));
ok('served gzip stays within the cruise list budget',index.served_gzip_bytes<=GZIP_BUDGET&&index.served_gzip_bytes>100000&&Math.abs(gzip-index.served_gzip_bytes)<5000,'recorded '+index.served_gzip_bytes+' node '+gzip);
let chiefNoLink=0,chiefOnLink=0,badChiefCount=[];
for(const id of ids){
 const doc=JSON.parse(read('data/r2r/links/'+id+'.json'));
 let stored=0;
 for(const row of doc.links){
  if(row[5]==null)continue;
  stored++;
  if(row[2]||row[3]||row[4])chiefOnLink++;else chiefNoLink++;
 }
 if(stored!==doc.counts.chiefs)badChiefCount.push(id);
}
ok('chief cells are name and institution for every cruise R2R names a chief for',
 chiefRows===index.counts.chiefs&&chiefRows===index.counts.named_chiefs&&badChiefCount.length===0,'stored '+chiefRows+' named '+index.counts.named_chiefs+' '+badChiefCount.slice(0,5).join(' '));
ok('chiefs are stored on cruises with no report, award, or repository link',
 chiefNoLink>0&&chiefOnLink>0,'no link '+chiefNoLink+' with link '+chiefOnLink);
const naina=JSON.parse(read('data/r2r/links/MV-1193.json'));
const hot48=naina.links.find(r=>r[0]==='HOT-048');
ok("HOT-048 is listed for Na'Ina with its DOI and chief",
 hot48&&hot48[1]==='1993-07-24'&&JSON.stringify(hot48[4])===JSON.stringify([['DOI','https://doi.org/10.7284/907017']])&&JSON.stringify(hot48[5])===JSON.stringify(['Tupas, Luis','Hawaii'])&&naina.links.length===2);

ok('review has no unmatched or ambiguous ships and keeps the five outside-catalog matches',
 review.unmatched.length===0&&review.ambiguous.length===0
 &&review.matched_outside_catalog.map(r=>r.r2r_id).sort().join()==='Atlantis II,Kaimalino,Kila,Na\'Ina,Townsend Cromwell'
 &&review.matched_outside_catalog.every(r=>known.has(r.vessel_id)));
const cape=JSON.parse(read('data/r2r/links/MV-0177.json'));
ok('Cape Hatteras link file is MV-0177 with the 44 cruises',
 cape.id==='MV-0177'&&cape.r2r_id==='Cape Hatteras'&&cape.counts.cruises===44&&!read('data/r2r/links/index.json').includes('MV-0178'));
const revelle=JSON.parse(read('data/r2r/links/MV-0893.json'));
const rr=revelle.links.find(r=>r[0]==='RR2602');
const kept=revelle.links.find(r=>r[0]==='DELV01RR');
ok('RR2602 is listed from the cruise file with its departure, DOI, and chief',
 rr&&rr[1]==='2026-03-10'&&rr[2]==null&&rr[3]==null&&JSON.stringify(rr[4])===JSON.stringify([['DOI','https://doi.org/10.7284/911452']])&&JSON.stringify(rr[5])===JSON.stringify(['Barbero Munoz, Leticia','Miami']));
ok('an existing Revelle link row is unchanged',
 kept&&kept[1]==='1996-07-08'&&JSON.stringify(kept[4])===JSON.stringify([['UCSD GDC','https://doi.org/10.6075/J0DR2SX4'],['UCSD GDC','https://doi.org/10.6075/J0FT8J9F']])&&JSON.stringify(kept[5])===JSON.stringify(['Knox, Robert','SIO']));
const sikDoc=JSON.parse(read('data/r2r/links/MV-0988.json'));
const skq=sikDoc.links.find(r=>r[0]==='SKQ2603T');
ok('SKQ2603T is listed from the cruise file with its departure and DOI and no chief',
 skq&&skq[1]==='2026-03-28'&&skq[2]==null&&skq[3]==null&&JSON.stringify(skq[4])===JSON.stringify([['DOI','https://doi.org/10.7284/911335']])&&skq[5]==null);
ok('added cruises name the cruise file date and a plain snapshot does not',
 api.addedCruiseNote(sikDoc)==='Recent cruises added from R2R cruise records (as of 2026-12-04).'&&api.addedCruiseNote({note:'Link snapshot only.'})==='');

const renderer=read('assets/r2r_links.js');
const page=read('vessel.html');
const renderFn=page.split('function renderR2R')[1].split('function addTracks')[0];
const callSite=page.split('/* R2R link cells')[1].split('/* end R2R link cells */')[0];
ok('new cruise link code has no innerHTML and no dash',
 !/innerHTML/.test(renderer+renderFn+callSite)&&!DASH.test(renderer+callSite)
 &&page.includes('assets/r2r_links.js')&&page.includes('data/r2r/links/index.js'));
ok('renderer builds anchors with text nodes and noopener',
 /window\.RV\.h/.test(renderer)&&/noopener/.test(renderer)&&!/innerHTML/.test(renderer)&&!/fetch\(["']https?:/.test(renderer));

function catalog(id){
 const html=read('vessels/'+id+'.html');
 const at=html.indexOf('id="r2r-catalog"');
 const bit=at<0?'':html.slice(at,html.indexOf('</section>',at));
 return {html,bit};
}
for(const id of ['MV-0112','MV-0423','MV-0988']){
 const {bit}=catalog(id);
 ok(id+' static catalog is counts and links',
  bit.includes('R2R cruise catalog')&&bit.includes('CC0')&&bit.includes('Snapshot as of 2026-12-08')
  &&bit.includes('target="_blank"')&&bit.includes('rel="noopener"')&&!bit.includes('<table')&&!/Chief|Cruise history/.test(bit)&&!DASH.test(bit));
}
ok('ship without a link file has no catalog block',!catalog('MV-0013').html.includes('id="r2r-catalog"'));
ok('license note names the link snapshot',/data\/r2r\/links\//.test(read('DATA_LICENSE.md')));

if(process.env.BASE){
 const {start}=await import('./lib.mjs');
 const ui=await start({base:process.env.BASE});
 await ui.nav('/vessel.html?id=MV-0112',400);
 const atl=await ui.waitEv(`(()=>{
  const th=[...document.querySelectorAll('#r2r-cr th')].map(t=>t.textContent);
  if(!th.includes('Report')||!th.includes('Data repository'))return null;
  const links=[...document.querySelectorAll('#r2r-cr td.rv-r2r-link a')];
  const hrefs=links.map(a=>a.href);
  const ext=links.filter(a=>a.target==='_blank');
  return {
   report:hrefs.filter(h=>h.includes('service.rvdata.us/')).length,
   award:hrefs.filter(h=>h.includes('www.nsf.gov/awardsearch/showAward')).length,
   http:hrefs.filter(h=>h.startsWith('http:')).length,
   odd:hrefs.filter(h=>/youtube|vesselconnect/i.test(h)).length,
   rel:ext.length>0&&ext.every(a=>(a.getAttribute('rel')||'').includes('noopener'))
  };
 })()`,{timeout:20000});
 ok('atlantis table shows report and award cells',atl&&!atl.__err&&atl.report>0&&atl.award>0&&atl.http===0&&atl.odd===0&&atl.rel&&ui.T.net.length===0,JSON.stringify({atl,net:ui.T.net,err:ui.T.errors.slice(0,3)}));

 await ui.nav('/vessel.html?id=MV-0988',400);
 const sik=await ui.waitEv(`(()=>{
  const h=document.getElementById('r2rcr-h');
  if(!h||h.textContent.indexOf('Cruise links (R2R)')<0)return null;
  const links=[...document.querySelectorAll('#r2r-cr a')];
  const ext=links.filter(a=>a.href.startsWith('https://'));
  const plain=a=>{const c=a.cloneNode(true);c.querySelectorAll('.rv-newtab-sr').forEach(n=>n.remove());return c.textContent.trim()};
  const idLink=[...document.querySelectorAll('#r2r-cr a.fw-semibold')].find(a=>plain(a)==='SKQ2603T');
  const row=idLink&&idLink.closest('tr');
  const doi=row?[...row.querySelectorAll('a')].find(a=>plain(a)==='DOI'):null;
  const fill=(document.querySelector('#r2r-cr [data-r2r-fill]')||{}).textContent||'';
  const snap=(document.querySelector('#r2r-cr')||{}).textContent||'';
  return {https:ext.length,rel:ext.every(a=>a.target==='_blank'&&(a.getAttribute('rel')||'').includes('noopener')),table:!!document.querySelector('#r2r-cr table'),skq:idLink?idLink.getAttribute('href'):'',doi:doi?doi.getAttribute('href'):'',doiRel:doi?(doi.getAttribute('rel')||''):'',fill,snap:snap.includes('Snapshot as of 2026-12-08')};
 })()`,{timeout:20000});
 ok('sikuliaq standalone table uses allowlisted links',sik&&!sik.__err&&sik.https>0&&sik.rel&&sik.table&&ui.T.net.length===0,JSON.stringify({sik,net:ui.T.net}));
 ok('SKQ2603T appears on the Sikuliaq cruise table',sik&&sik.skq==='https://www.rvdata.us/search/cruise/SKQ2603T'&&sik.doi==='https://doi.org/10.7284/911335'&&sik.doiRel.includes('noopener'),JSON.stringify(sik));
 ok('Sikuliaq names the cruises added from the cruise file and keeps the snapshot line',sik&&sik.fill==='Recent cruises added from R2R cruise records (as of 2026-12-04).'&&sik.snap,JSON.stringify(sik));

 await ui.nav('/vessel.html?id=MV-0324',400);
 const flip=await ui.waitEv(`(()=>{
  const host=document.getElementById('r2r-cr');
  if(!host||!host.textContent.trim())return null;
  const ids=host.querySelectorAll('a.fw-semibold').length;
  return {table:!!host.querySelector('table'),text:host.textContent.slice(0,400),ids};
 })()`,{timeout:15000});
 ok('flip lists its six cruises from the cruise file',flip&&!flip.__err&&flip.table===true&&flip.text.includes('6 cruises')&&flip.ids===6,JSON.stringify(flip));

 await ui.nav('/vessel.html?id=MV-0013',300);
 await ui.sleep(600);
 const asked=[...ui.T.reqUrls.values()].some(u=>u.includes('r2r/links/MV-0013'));
 const empty=await ui.ev(`(document.getElementById('r2r-cr')||{}).textContent||''`);
 ok('ship with no link file does not request one',empty.trim()===''&&!asked&&!ui.T.net.some(n=>String(n).includes('r2r/links')),JSON.stringify({empty,asked,net:ui.T.net}));
 ui.close();
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('hosts '+JSON.stringify(hosts));
console.log('urls '+urlCount+' gzip '+gzip);
console.log('r2r_links_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
