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
const GZIP_BUDGET=160*1024;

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
ok('served gzip stays near the link-only budget',index.served_gzip_bytes<=GZIP_BUDGET&&index.served_gzip_bytes>100000&&Math.abs(gzip-index.served_gzip_bytes)<5000,'recorded '+index.served_gzip_bytes+' node '+gzip);
ok('chief cells are name and institution on linked cruises only',chiefRows===index.counts.chiefs&&chiefRows>0&&chiefRows<index.counts.named_chiefs,'stored '+chiefRows+' named '+index.counts.named_chiefs);
const cruiseDoc={schema:'rv-r2r-cruises/1',id:'MV-0893',as_of:'2026-12-04',cruises:[
 ['RR2602','Title','op_science','2026-03-10','2026-05-01','10.7284/911452','https://www.rvdata.us/search/cruise/RR2602','2026-12-04'],
 ['RR2603','Keep','op_science','2026-05-09','2026-06-10','10.7284/911436','https://www.rvdata.us/search/cruise/RR2603','2026-12-04'],
 ['bad id','x','op_science','2026-01-01','2026-01-02','not-a-doi','javascript:alert(1)','2026-12-04']
]};
const extras=api.catalogExtras(new Set(['RR2603']),cruiseDoc);
ok('catalog extras list cruises missing from the link snapshot',
 extras.length===1&&extras[0].id==='RR2602'&&extras[0].doi==='10.7284/911452'&&extras[0].dep==='2026-03-10'&&extras[0].fromCatalog===true
 &&api.catalogNote(1,cruiseDoc)==='1 cruise from the R2R cruise list (as of 2026-12-04) appears in this table with the R2R page and DOI from that list.'
 &&api.catalogExtras(['RR2602'],{schema:'nope'}).length===0);

ok('review has no unmatched or ambiguous ships and keeps the five outside-catalog matches',
 review.unmatched.length===0&&review.ambiguous.length===0
 &&review.matched_outside_catalog.map(r=>r.r2r_id).sort().join()==='Atlantis II,Kaimalino,Kila,Na\'Ina,Townsend Cromwell'
 &&review.matched_outside_catalog.every(r=>known.has(r.vessel_id)));
const cape=JSON.parse(read('data/r2r/links/MV-0177.json'));
ok('Cape Hatteras link file is MV-0177 with the 44 cruises',
 cape.id==='MV-0177'&&cape.r2r_id==='Cape Hatteras'&&cape.counts.cruises===44&&!read('data/r2r/links/index.json').includes('MV-0178'));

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
  return {https:ext.length,rel:ext.every(a=>a.target==='_blank'&&(a.getAttribute('rel')||'').includes('noopener')),table:!!document.querySelector('#r2r-cr table')};
 })()`,{timeout:20000});
 ok('sikuliaq standalone table uses allowlisted links',sik&&!sik.__err&&sik.https>0&&sik.rel&&sik.table&&ui.T.net.length===0,JSON.stringify({sik,net:ui.T.net}));
 const sikNew=await ui.ev(`(()=>{
  const plain=el=>{if(!el)return '';const c=el.cloneNode(true);c.querySelectorAll('.rv-newtab-sr').forEach(n=>n.remove());return c.textContent.trim()};
  const a=[...document.querySelectorAll('#r2r-cr a.fw-semibold')].find(x=>(x.getAttribute('href')||'').endsWith('/SKQ2603T'));
  if(!a)return {found:false};
  const tr=a.closest('tr');
  const doi=[...tr.querySelectorAll('a')].find(x=>plain(x)==='DOI');
  const stored=[...document.querySelectorAll('#r2r-cr a.fw-semibold')].find(x=>(x.getAttribute('href')||'').endsWith('/SKQ202521S'));
  const note=document.querySelector('#r2r-cr [data-catalog-note]');
  const intro=[...document.querySelectorAll('#r2r-cr p')].map(p=>p.textContent).find(t=>t.indexOf('stored link')>=0)||'';
  return {href:a.getAttribute('href'),catalog:tr.getAttribute('data-catalog'),doi:doi&&doi.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel'),storedCatalog:stored?stored.closest('tr').getAttribute('data-catalog'):'missing',note:note?note.textContent:'',intro:intro.indexOf('The table lists cruises that have a stored link.')>=0};
 })()`);
 ok('SKQ2603T appears on the Sikuliaq cruise table from the cruise list',
  sikNew&&sikNew.href==='https://www.rvdata.us/search/cruise/SKQ2603T'&&sikNew.catalog==='1'&&sikNew.doi==='https://doi.org/10.7284/911335'&&sikNew.target==='_blank'&&(sikNew.rel||'').includes('noopener')&&sikNew.storedCatalog==null&&sikNew.intro&&String(sikNew.note).includes('as of 2026-12-04'),JSON.stringify(sikNew));

 await ui.nav('/vessel.html?id=MV-0324',400);
 const flip=await ui.waitEv(`(()=>{
  const host=document.getElementById('r2r-cr');
  if(!host||!host.textContent.trim())return null;
  const rows=[...host.querySelectorAll('tr[data-catalog]')];
  const doi=rows.filter(tr=>[...tr.querySelectorAll('a')].some(a=>(a.getAttribute('href')||'').indexOf('https://doi.org/10.7284/')===0)).length;
  const page=rows.filter(tr=>[...tr.querySelectorAll('a.fw-semibold')].some(a=>(a.getAttribute('href')||'').indexOf('https://www.rvdata.us/search/cruise/')===0)).length;
  return {table:!!host.querySelector('table'),catalog:rows.length,doi,page,stored:host.textContent.indexOf('have a stored link')>=0,text:host.textContent.slice(0,500)};
 })()`,{timeout:15000});
 ok('flip lists the six catalog cruises with the R2R page and DOI',flip&&!flip.__err&&flip.table===true&&flip.catalog===6&&flip.doi===6&&flip.page===6&&flip.stored===false&&flip.text.includes('6 cruises')&&flip.text.includes('as of 2026-12-04'),JSON.stringify(flip));

 await ui.nav('/vessel.html?id=MV-0013',300);
 await ui.sleep(600);
 const asked=[...ui.T.reqUrls.values()].some(u=>u.includes('r2r/links/MV-0013'));
 const askedCruise=[...ui.T.reqUrls.values()].some(u=>u.includes('r2r/cruises/MV-0013'));
 const empty=await ui.ev(`(document.getElementById('r2r-cr')||{}).textContent||''`);
 ok('ship with no link file does not request one',empty.trim()===''&&!asked&&!askedCruise&&!ui.T.net.some(n=>String(n).includes('r2r/links')||String(n).includes('r2r/cruises')),JSON.stringify({empty,asked,askedCruise,net:ui.T.net}));
 ui.close();
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('hosts '+JSON.stringify(hosts));
console.log('urls '+urlCount+' gzip '+gzip);
console.log('r2r_links_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
