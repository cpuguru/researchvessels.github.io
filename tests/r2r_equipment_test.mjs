import {fileURLToPath as __f2p} from 'node:url';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// R2R underway equipment import, 2026-12-01.
import { start } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8835/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;

const py=spawnSync('python3',['tools/import_r2r_equipment.py','--self-test'],{cwd:__ROOT,encoding:'utf8'});
ok('import script self-test passes',py.status===0&&/self-test ok/.test(py.stdout||''), (py.stdout||'')+(py.stderr||''));

const index=JSON.parse(fs.readFileSync(__ROOT+'data/equipment/r2r/index.json','utf8'));
const equip=JSON.parse(fs.readFileSync(__ROOT+'data/equipment.json','utf8'));
const sharp=index.vessels['MV-0423'];
const atlantis=index.vessels['MV-0112'];
const skipped=(index.skipped||[]).map(s=>s.r2r_id);
const sikuliaq=index.vessels['MV-0988'];
const flip=index.vessels['MV-0324'];
const kaimikai=index.vessels['MV-0497'];
ok('index matches 37 vessels, including Sikuliaq, FLIP and Ka`imikai, and still skips Taani and Seward Johnson',
  index.schema==='rv-equipment-r2r/1'&&Object.keys(index.vessels).length===37
  &&sharp&&sharp.items===38&&sharp.previous_r2r_items===38&&sharp.recent+sharp.legacy+sharp.unverified===38
  &&atlantis&&atlantis.items===52&&atlantis.previous_r2r_items===52
  &&sikuliaq&&sikuliaq.items===54&&sikuliaq.recent===40&&sikuliaq.legacy===8&&sikuliaq.unverified===6&&sikuliaq.match==='imo+ices'
  &&flip&&flip.items===1&&flip.legacy===1&&flip.match==='ices'
  &&kaimikai&&kaimikai.items===3&&kaimikai.unverified===3&&kaimikai.match==='imo+ices'
  &&['MV-1189','MV-1190','MV-1191','MV-1192','MV-1193'].every(id=>!index.vessels[id])
  &&skipped.includes('Taani')&&skipped.includes('Seward Johnson')
  &&!skipped.includes('Sikuliaq')&&!skipped.includes('FLIP'),
  {n:Object.keys(index.vessels).length,sharp,atlantis,sikuliaq,flip,kaimikai,skipped});

let serials=0, badRecency=0, badSource=0, files=0;
for(const id of Object.keys(index.vessels)){
  const doc=JSON.parse(fs.readFileSync(__ROOT+'data/equipment/r2r/'+id+'.json','utf8'));
  files++;
  const blob=JSON.stringify(doc);
  if(/"serial"\s*:/.test(blob))serials++;
  for(const it of doc.items){
    if(!['recent','legacy','unverified'].includes(it.recency))badRecency++;
    if(!it.prov||it.prov.source!=='R2R'||!String(it.prov.source_url||'').startsWith('https://www.rvdata.us/'))badSource++;
    if(it.recency==='recent'&&!(it.last_seen>=2023))badRecency++;
    if(it.recency==='legacy'&&!(it.last_seen<2023))badRecency++;
    if(it.recency==='unverified'&&it.last_seen!=null)badRecency++;
  }
}
const search=JSON.parse(fs.readFileSync(__ROOT+'data/equipment/r2r/search.json','utf8'));
const searchBlob=JSON.stringify(search);
let searchRows=0, searchMismatch=0;
for(const id of Object.keys(search.vessels||{})){
  const rows=(search.vessels[id]&&search.vessels[id].rows)||[];
  searchRows+=rows.length;
  if(!index.vessels[id]||rows.length!==index.vessels[id].items)searchMismatch++;
}
const blue=(search.vessels['MV-0152']&&search.vessels['MV-0152'].rows)||[];
ok('slim search index covers every matched vessel and stores no serials',
  search.schema==='rv-equipment-r2r-search/1'&&search.fetched==='2026-12-01'
  &&search.columns.join()==='device_type,make,model,recency'
  &&Object.keys(search.vessels).length===37&&searchRows===1104&&searchMismatch===0
  &&blue.some(row=>row[0]==='adcp'&&row[1]==='RDI'&&row[2]==='OS-150'&&row[3]==='recent')
  &&search.vessels['MV-0988']&&search.vessels['MV-0988'].rows.length===54
  &&!/"serial"\s*:/.test(searchBlob)&&!search.vessels['MV-1043']&&!search.vessels['MV-0960']
  &&['MV-1189','MV-1190','MV-1191','MV-1192','MV-1193'].every(id=>!search.vessels[id]),
  {vessels:Object.keys(search.vessels).length,searchRows,searchMismatch,types:(search.types||[]).length});

const crean=equip.vessels['MV-1077'];
const moses=equip.vessels['MV-0191'];
ok('per-vessel files have no serials, R2R provenance, and a recency flag that matches last_seen',
  files===37&&serials===0&&badRecency===0&&badSource===0
  &&equip.vessels['MV-0423'].items.length===38&&equip.vessels['MV-0112'].items.length===52
  &&crean.items.length===19&&/Fish lab/.test(crean.items[0].name)&&crean.items.every(it=>!it.recency)
  &&moses.items.length===22&&moses.items.every(it=>!it.recency),
  {files,serials,badRecency,badSource,crean:crean.items.length,moses:moses.items.length});

await viewport(1280,900,false);
await nav('vessel.html?id=MV-0112',2500);
const ship=await t.waitEv(`(()=>{
  const sec=document.getElementById('eq-public');
  const note=sec&&sec.querySelector('[data-r2r-source]');
  if(!sec||!note||!/Source: R2R, fetched/.test(note.textContent||''))throw new Error('source note not ready');
  const link=note.querySelector('a');
  const legacy=sec.querySelectorAll('tr[data-recency="legacy"]').length;
  const recent=sec.querySelectorAll('tr[data-recency="recent"]').length;
  const heads=[...sec.querySelectorAll('tbody th')].map(th=>th.textContent);
  const text=sec.textContent||'';
  return {
    tables:sec.querySelectorAll('table').length,
    note:note.textContent,
    href:link&&link.getAttribute('href'),
    target:link&&link.getAttribute('target'),
    rel:link&&link.getAttribute('rel'),
    legacy,recent,
    heads:heads.filter(h=>/Multibeam|ADCP/.test(h)),
    nHeads:heads.length,
    serial:/\\b1101\\b/.test(text),
    dash:text.includes('\\u2014')||text.includes('\\u2013'),
    html:sec.innerHTML.includes('<img')
  };
})()`);
ok('Atlantis equipment is one table, grouped by type, with a new-tab R2R source note and no serial',
  ship&&ship.tables===1&&/Source: R2R, fetched 2026-12-01/.test(ship.note||'')
  &&/^https:\/\/www\.rvdata\.us\/search\/vessel\/Atlantis/.test(ship.href||'')
  &&ship.target==='_blank'&&/noopener/.test(ship.rel||'')&&!/noreferrer/.test(ship.rel||'')
  &&ship.recent>=40&&ship.legacy>=1&&ship.nHeads>=10
  &&ship.heads.some(h=>/ADCP/.test(h))&&ship.heads.some(h=>/Multibeam/.test(h))
  &&ship.serial===false&&ship.dash===false&&ship.html===false,
  ship);

await nav('vessel.html?id=MV-0178',2500);
const cape=await t.waitEv(`(()=>{
  const sec=document.getElementById('eq-public');
  const note=sec&&sec.querySelector('[data-r2r-source]');
  if(!note)throw new Error('cape source note missing');
  const text=sec.textContent||'';
  return {
    legacy:sec.querySelectorAll('[data-recency="legacy"]').length,
    recent:sec.querySelectorAll('[data-recency="recent"]').length,
    legacyWord:/Legacy/.test(text),
    note:note.textContent.slice(0,80)
  };
})()`);
ok('Cape Hatteras marks pre-2023 device types as legacy',
  cape&&cape.legacy>=14&&cape.recent===0&&cape.legacyWord&&/Source: R2R, fetched/.test(cape.note||''),
  cape);
await shot('r2r-cape-hatteras-equipment.png');

await nav('operators.html?id=MV-0423',3000);
const portal=await t.waitEv(`(()=>{
  const host=document.getElementById('r2r-inventory');
  if(!host||!/Source: R2R, fetched/.test(host.textContent||''))throw new Error('inventory not ready');
  const link=host.querySelector('a');
  const cards=document.querySelectorAll('#cards-instruments input').length;
  const text=host.textContent||'';
  return {
    groups:host.querySelectorAll('h4').length,
    items:host.querySelectorAll('li').length,
    href:link&&link.getAttribute('href'),
    target:link&&link.getAttribute('target'),
    rel:link&&link.getAttribute('rel'),
    cards,
    fish:text.includes('Fish lab'),
    dash:text.includes('\\u2014')||text.includes('\\u2013'),
    legacy:/Legacy|Unverified|Recent/.test(text)
  };
})()`);
ok('operator equipment cards show the Sharp R2R inventory grouped by type and do not turn it into editable cards',
  portal&&portal.groups>=8&&portal.items===38&&portal.cards===0&&portal.fish===false&&portal.legacy
  &&/^https:\/\/www\.rvdata\.us\//.test(portal.href||'')&&portal.target==='_blank'&&/noopener/.test(portal.rel||'')
  &&portal.dash===false,
  portal);

const xss=await ev(`(()=>{
  const host=document.getElementById('r2r-inventory');
  window.__pwn=0;
  RV_EQ.fillR2RInventory(host,{
    fetched:'2026-12-01',
    r2r_url:'https://www.rvdata.us/search/vessel/Atlantis',
    items:[{id:'MV-0423-r2r-aabbccdd',category:'acoustics',name:'ADCP',make:'<img src=x onerror="window.__pwn=1">',model:'<b>m</b>',device_type:'adcp',location:'<script>no</script>',recency:'legacy',last_seen:2011,status:'installed',updated_at:'2026-12-01',prov:{source:'R2R',source_url:'https://www.rvdata.us/search/vessel/Atlantis'}}]
  });
  return {
    pwn:window.__pwn,
    imgs:host.querySelectorAll('img,script').length,
    text:host.textContent.includes('<img')&&host.textContent.includes('<script>'),
    html:host.innerHTML.includes('<img')
  };
})()`);
ok('a hostile R2R make, model and location render as text',
  xss&&xss.pwn===0&&xss.imgs===0&&xss.text===true&&xss.html===false,xss);

await nav('operators.html?id=MV-1077',2500);
const kept=await ev(`(()=>{
  const labs=[...document.querySelectorAll('#cards-labs input')].map(i=>i.value);
  const inv=(document.getElementById('r2r-inventory')||{}).textContent||'';
  return {fish:labs.some(v=>/Fish lab/.test(v)),inv:inv.trim().slice(0,40)};
})()`);
ok('Tom Crean still prefills the operator lab card and has no R2R inventory',
  kept&&kept.fish&&kept.inv==='',kept);

t.close();
process.exit(t.done('r2r_equipment_test')?1:0);
