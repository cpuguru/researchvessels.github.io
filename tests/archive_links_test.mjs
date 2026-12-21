import {fileURLToPath as __f2p} from 'node:url';
import fs from 'node:fs';
import vm from 'node:vm';
import { start } from './lib.mjs';
const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Reviewed R2R device-type archive links, 2026-12-04.
const BASE=process.env.BASE||'http://127.0.0.1:8848/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;

const doc=JSON.parse(fs.readFileSync(__ROOT+'data/equipment/archive_links.json','utf8'));
const jsRaw=fs.readFileSync(__ROOT+'data/equipment/archive_links.js','utf8');
const ctx={window:{}};
vm.runInNewContext(jsRaw,ctx);
const fromJs=ctx.window.RV_EQ_ARCHIVES;
const index=JSON.parse(fs.readFileSync(__ROOT+'data/equipment/r2r/index.json','utf8'));
const fleets=JSON.parse(fs.readFileSync(__ROOT+'data/fleet_memberships.json','utf8'));
const html=fs.readFileSync(__ROOT+'vessel.html','utf8');
const ops=fs.readFileSync(__ROOT+'operators.html','utf8');
const blob=JSON.stringify(doc);
const DEV=/^[A-Za-z0-9:_-]{1,40}$/;
const sourceUrls=new Set(Object.values(doc.sources||{}).map(s=>s&&s.url));
const unols=Object.keys(fleets.vessels||{}).filter(id=>(fleets.vessels[id]||[]).includes('unols')).sort();
const ARF=['MV-0110','MV-0112','MV-0152','MV-0309','MV-0398','MV-0423','MV-0524','MV-0600','MV-0690','MV-0789','MV-0812','MV-0890','MV-0893','MV-0913','MV-0923','MV-0988','MV-1063'];
// The archive scope is the 2026-12-04 R2R snapshot. Healy and Point Sur left the current UNOLS membership after that snapshot.
const FLEET=ARF.filter(id=>id!=='MV-0398'&&id!=='MV-0812');
const SAMOS=['MV-0110','MV-0112','MV-0312','MV-0398','MV-0524','MV-0677','MV-0690','MV-0890','MV-0893','MV-0913','MV-0988','MV-1063'];
const inventoryTypes=new Set();
for(const id of Object.keys(index.vessels)){
  const ship=JSON.parse(fs.readFileSync(__ROOT+'data/equipment/r2r/'+id+'.json','utf8'));
  for(const it of ship.items||[])if(it&&it.device_type)inventoryTypes.add(it.device_type);
}
const ruled=new Set();
let bad=0;
const problems=[];
const rules=Array.isArray(doc.rules)?doc.rules:[];
for(const rule of rules){
  if(!rule||!doc.scopes||!doc.scopes[rule.scope]||!Array.isArray(doc.scopes[rule.scope].vessels)){bad++;problems.push('scope '+rule.id);continue}
  if(!sourceUrls.has(doc.scopes[rule.scope].source_url)){bad++;problems.push('scope src '+rule.id)}
  for(const dt of rule.device_types||[]){
    if(!DEV.test(dt)){bad++;problems.push('type '+dt)}
    ruled.add(dt);
  }
  for(const L of rule.links||[]){
    if(!L||typeof L.name!=='string'||!L.name){bad++;problems.push('name '+rule.id);continue}
    if(L.url_from&&L.url_from!=='r2r_vessel'){bad++;problems.push('from '+rule.id)}
    if(!L.url_from&&!/^https:\/\//.test(L.url||'')){bad++;problems.push('url '+rule.id)}
    if(L.url&&!/^https:\/\//.test(L.url)){bad++;problems.push('url '+rule.id)}
    const covered=new Set(Object.keys(L.what_by_type||{}));
    if(L.what_by_type){
      for(const dt of rule.device_types)if(!covered.has(dt)||typeof L.what_by_type[dt]!=='string'||!L.what_by_type[dt]){bad++;problems.push('what '+rule.id+' '+dt)}
    }else if(typeof L.what!=='string'||!L.what){bad++;problems.push('what '+rule.id)}
    if(!Array.isArray(L.source_urls)||!L.source_urls.length){bad++;problems.push('src '+rule.id)}
    for(const u of L.source_urls||[])if(!sourceUrls.has(u)||!/^https:\/\//.test(u)){bad++;problems.push('src url '+u)}
  }
}
for(const [id,rec] of Object.entries(doc.vessels||{})){
  if(rec.vessel_id!==id||!index.vessels[id]||index.vessels[id].url!==rec.r2r_url){bad++;problems.push('vessel '+id)}
  if(!/^https:\/\/www\.rvdata\.us\/search\/vessel\//.test(rec.r2r_url||'')){bad++;problems.push('r2r '+id)}
}
const omittedTypes=(doc.omitted||[]).map(x=>x.device_type).sort();
const expectedOmitted=[...inventoryTypes].filter(dt=>!ruled.has(dt)).sort();
const byId=Object.fromEntries(rules.map(r=>[r.id,r]));
ok('archive_links.json matches the generated script and cites only https sources',
  doc.schema==='rv-equipment-archive-links/1'&&doc.as_of==='2026-12-04'
  &&JSON.stringify(fromJs)===JSON.stringify(doc)
  &&!blob.includes('\u2014')&&!blob.includes('\u2013')
  &&jsRaw.startsWith('/* Generated from data/equipment/archive_links.json.')
  &&bad===0
  &&unols.join()===FLEET.join()&&doc.scopes.arf.vessels.join()===ARF.join()
  &&doc.scopes.samos_2025.vessels.join()===SAMOS.join()
  &&omittedTypes.join()===expectedOmitted.join()
  &&omittedTypes.join()==='USBL,acqsys,adcp,camera,nitrate,sensor:temperature,subbottom,tempprobe_air,waveradar'
  &&(doc.omitted||[]).every(x=>x.reason&&!/[\u2014\u2013]/.test(x.reason))
  &&byId['r2r-breakout'].device_types.includes('tsg')&&byId['r2r-breakout'].device_types.includes('multibeam')
  &&!byId['r2r-breakout'].device_types.includes('adcp')
  &&byId['ncei-multibeam'].device_types.join()==='multibeam'
  &&byId['ncei-trackline'].device_types.slice().sort().join()==='gravimeter,magnetometer,singlebeam'
  &&byId['samos-met-tsg'].device_types.slice().sort().join()==='metstation,tsg'
  &&!doc.scopes.samos_2025.vessels.includes('MV-0789')
  &&!doc.scopes.arf.vessels.includes('MV-0312')&&!doc.scopes.arf.vessels.includes('MV-0677')
  &&doc.scopes.samos_2025.vessels.includes('MV-0312')&&doc.scopes.samos_2025.vessels.includes('MV-0677')
  &&byId['r2r-breakout'].device_types.includes('ptu')
  &&html.includes('<script src="data/equipment/archive_links.js"></script>')
  &&!ops.includes('archive_links.js'),
  {bad,problems,omitted:omittedTypes,unols:unols.length});

const read=`()=>{
  const clean=s=>String(s||'').replace(/ \\(opens in a new tab\\)/g,'').trim();
  const rows=[...document.querySelectorAll('#eq-public [data-archive]')].map(el=>{
    const links=[...el.querySelectorAll('a')].map(a=>({
      href:a.getAttribute('href'),
      target:a.getAttribute('target'),
      rel:a.getAttribute('rel'),
      text:clean(a.textContent),
      title:a.getAttribute('title')||''
    }));
    return {type:el.getAttribute('data-archive'),text:clean(el.textContent),links};
  });
  const hull=document.getElementById('eq-adcp');
  return {
    rows,
    types:rows.map(r=>r.type),
    dash:rows.some(r=>r.text.includes('\\u2014')||r.text.includes('\\u2013')),
    hull:hull?clean(hull.textContent):''
  };
}`;

await viewport(1280,900,false);
await nav('vessel.html?id=MV-0112',2500);
let s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.types.includes('multibeam')||!x.types.includes('tsg'))throw new Error('atlantis archives not ready');return x})()`);
const byType=rows=>Object.fromEntries((rows||[]).map(r=>[r.type,r]));
let A=byType(s.rows);
const linkOk=r=>r&&r.links.length&&r.links.every(L=>L.target==='_blank'&&/noopener/.test(L.rel||'')&&!/noreferrer/.test(L.rel||'')&&/^https:\/\//.test(L.href||'')&&L.title);
ok('Atlantis multibeam links R2R, NCEI multibeam, and IHO DCDB, and TSG also links SAMOS',
  s&&linkOk(A.multibeam)&&A.multibeam.links.map(L=>L.text).join()==='R2R,NCEI multibeam,IHO DCDB'
  &&A.multibeam.links[0].href==='https://www.rvdata.us/search/vessel/Atlantis'
  &&A.multibeam.links[1].href==='https://www.ngdc.noaa.gov/mgg/bathymetry/multibeam/'
  &&A.multibeam.links[2].href==='https://www.ncei.noaa.gov/iho-data-centre-digital-bathymetry'
  &&linkOk(A.tsg)&&A.tsg.links.map(L=>L.text).join()==='R2R,SAMOS'
  &&A.tsg.links[1].href==='https://samos.coaps.fsu.edu/html/data_availability.php'
  &&!A.usbl&&!A.USBL&&!s.types.includes('adcp')&&!s.types.includes('USBL')
  &&/JASADCP/.test(s.hull)&&s.dash===false
  &&A.singlebeam.links.map(L=>L.text).join()==='R2R,NCEI geophysics'
  &&A.gravimeter.links.map(L=>L.text).join()==='R2R,NCEI geophysics',
  s&&{types:s.types,mb:A.multibeam&&A.multibeam.links,tsg:A.tsg&&A.tsg.links});
await shot('archive-atlantis-equipment.png');

await nav('vessel.html?id=MV-0423',2500);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.types.includes('metstation'))throw new Error('sharp archives not ready');return x})()`);
A=byType(s.rows);
ok('Hugh R. Sharp met station links R2R and not SAMOS',
  A.metstation&&A.metstation.links.map(L=>L.text).join()==='R2R'&&!s.types.includes('adcp')
  &&A.metstation.links[0].href==='https://www.rvdata.us/search/vessel/Hugh%20R.%20Sharp',
  A.metstation&&A.metstation.links);

await nav('vessel.html?id=MV-0312',2500);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.types.includes('metstation'))throw new Error('falkor archives not ready');return x})()`);
A=byType(s.rows);
ok('Falkor (too) links SAMOS on met and TSG only, with no Academic Research Fleet routing',
  A.metstation&&A.metstation.links.map(L=>L.text).join()==='SAMOS'
  &&A.tsg&&A.tsg.links.map(L=>L.text).join()==='SAMOS'
  &&!s.types.includes('multibeam')&&!s.types.includes('adcp')
  &&s.rows.every(r=>r.links.every(L=>L.text==='SAMOS')),
  s&&{types:s.types,met:A.metstation&&A.metstation.links});

await nav('vessel.html?id=MV-0178',2500);
const cape=await t.waitEv(`(()=>{
  const note=document.querySelector('#eq-public [data-r2r-source]');
  if(!note)throw new Error('cape note missing');
  const sec=document.getElementById('eq-public');
  return {n:sec.querySelectorAll('[data-archive]').length,text:/Data archive/.test(sec.textContent||''),heads:sec.querySelectorAll('tbody th').length};
})()`);
ok('Cape Hatteras, a former UNOLS ship, shows the inventory and no archive link',
  cape&&cape.n===0&&cape.text===false&&cape.heads>=8,cape);

const xss=await ev(`(()=>{
  window.__pwn=0;
  RV_EQ_ARCHIVES.rules=[{
    id:'xss',scope:'arf',device_types:['gnss'],
    links:[
      {name:'<img src=x onerror="window.__pwn=1">',url:'https://example.com/hostile',what:'<script>no</script>',source_urls:['https://www.rvdata.us/community/roles-responsibilities']},
      {name:'gone',url:'javascript:alert(1)',what:'nope',source_urls:['https://www.rvdata.us/community/roles-responsibilities']}
    ]
  }];
  RV_EQ_ARCHIVES.scopes.arf.vessels=['MV-0112'];
  RV_EQ.renderPublic('MV-0112', RV.byId()['MV-0112'], document.getElementById('r2r-eq'), {});
  const el=document.querySelector('#eq-public [data-archive="gnss"]');
  const a=el&&el.querySelector('a');
  return {
    pwn:window.__pwn,
    imgs:el?el.querySelectorAll('img,script').length:-1,
    text:!!el&&el.textContent.includes('<img')&&!el.textContent.includes('gone'),
    title:a?a.getAttribute('title'):'',
    html:!!el&&(el.innerHTML.includes('<img')||el.innerHTML.includes('<script')),
    hrefs:el?[...el.querySelectorAll('a')].map(x=>x.getAttribute('href')):[]
  };
})()`);
ok('a hostile archive name stays text, and a javascript URL makes no link',
  xss&&xss.pwn===0&&xss.imgs===0&&xss.text===true&&xss.title==='<script>no</script>'&&xss.html===false
  &&xss.hrefs.join()==='https://example.com/hostile',xss);

t.close();
process.exit(t.done('archive_links_test')?1:0);
