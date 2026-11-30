import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Equipment search: grouped category filters use AND, 2026-11-30.
import { start, sleep, waitEv } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8833/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;

const READY=`(()=>{
  if(typeof RV_EQ_CATS==='undefined'||!RV_EQ_CATS.groups)throw new Error('categories not loaded');
  if(typeof RV_EQ_CAPS==='undefined'||!RV_EQ_CAPS.vessels)throw new Error('capabilities not loaded');
  const n=document.querySelectorAll('#eq-filters fieldset').length;
  if(n<5)throw new Error('fieldsets not ready: '+n);
  return n;
})()`;

await viewport(1280,900,false);
const ready=await (async()=>{await nav('equipment-search.html',1500);return waitEv(t,READY);})();
ok('equipment search renders one fieldset per category group',ready===5,ready);

const structure=await ev(`(()=>{
  const sets=[...document.querySelectorAll('#eq-filters fieldset')].map(fs=>({
    legend:(fs.querySelector('legend')||{}).textContent,
    boxes:[...fs.querySelectorAll('input[type=checkbox]')].map(i=>({id:i.id,value:i.value,labelled:!!(i.id&&fs.querySelector('label[for="'+i.id+'"]'))}))
  }));
  const live=document.getElementById('eq-count');
  const keys=sets.flatMap(s=>s.boxes.map(b=>b.value));
  const main=document.getElementById('content').innerText||'';
  const dash=main.includes('\\u2014')||main.includes('\\u2013');
  return {
    legends:sets.map(s=>s.legend),
    nBox:keys.length,
    allLabelled:sets.every(s=>s.boxes.every(b=>b.labelled)),
    unique:new Set(keys).size===keys.length,
    live:live&&live.getAttribute('aria-live'),
    countText:live&&live.textContent,
    dash
  };
})()`);
ok('each group has a legend and every checkbox has a label, with a live result count',
  structure&&structure.legends.join('|')==='Acoustics|Overboard handling|Sampling and science|Vehicles|Ship capabilities'
  &&structure.nBox===27&&structure.allLabelled&&structure.unique&&structure.live==='polite'&&/ships with equipment/.test(structure.countText||'')&&structure.dash===false,
  structure);

const and=await ev(`(()=>{
  document.getElementById('eq-c-multibeam').click();
  document.getElementById('eq-c-hov').click();
  const r=RV_EQ_SEARCH.search();
  const rows=[...document.querySelectorAll('#eq-results [data-vessel-id]')].map(li=>({
    id:li.getAttribute('data-vessel-id'),
    href:(li.querySelector('a')||{}).getAttribute('href'),
    text:li.textContent
  }));
  return {n:r.rows.length,ids:r.rows.map(x=>x.id),cats:r.f.cats,rows,url:location.search};
})()`);
ok('multibeam AND HOV support lists only ships that have both, each linked to its vessel page',
  and&&and.cats.join()==='multibeam,hov'&&and.n>=1&&and.n===and.rows.length
  &&and.ids.includes('MV-0112')
  &&and.rows.every(r=>r.href==='vessel.html?id='+encodeURIComponent(r.id)&&/Multibeam/.test(r.text)&&/HOV/.test(r.text))
  &&and.url.includes('cat=multibeam')&&and.url.includes('cat=hov'),
  and);

const text=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  document.getElementById('eq-q').value='EM124';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const r=RV_EQ_SEARCH.search();
  return {ids:r.rows.map(x=>x.id),q:r.f.q,n:r.rows.length};
})()`);
ok('free text EM124 still finds Atlantis',text&&text.q==='em124'&&text.ids.includes('MV-0112')&&text.n>=1,text);

const cleared=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  const r=RV_EQ_SEARCH.search();
  const checked=document.querySelectorAll('#eq-filters input:checked').length;
  return {q:r.f.q,cats:r.f.cats,checked,n:r.rows.length,url:location.search};
})()`);
ok('Clear filters removes the text, the checkboxes, and the URL query',
  cleared&&cleared.q===''&&cleared.cats.length===0&&cleared.checked===0&&cleared.n>4&&cleared.url==='',
  cleared);

await viewport(375,800,true);
await shot('equipment-search-mobile.png');
await viewport(1280,900,false);
await shot('equipment-search-desktop.png');

await nav('vessel.html?id=MV-0112',2500);
const ship=await waitEv(t,`(()=>{
  const sec=document.getElementById('eq-public');
  const cat=document.getElementById('eq-categories');
  if(!sec||!cat)throw new Error('equipment section not ready');
  const links=[...cat.querySelectorAll('a')].map(a=>({href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel')}));
  return {
    tables:sec.querySelectorAll('table').length,
    text:cat.textContent.slice(0,4000),
    links:links.slice(0,8),
    nLinks:links.length,
    menu:[...document.querySelectorAll('#rv-pagemenu a')].map(a=>a.textContent.trim())
  };
})()`);
ok('Atlantis keeps one equipment table and adds category rows with external source links',
  ship&&ship.tables===1&&/EM124/.test(ship.text)&&/EK80/.test(ship.text)
  &&ship.nLinks>=1&&ship.links.every(a=>/^https:/.test(a.href||'')&&a.target==='_blank'&&/noopener/.test(a.rel||''))
  &&ship.menu.includes('Equipment')&&ship.menu.includes('Specs')&&ship.menu.includes('Map')&&ship.menu.includes('Update'),
  ship&&{tables:ship.tables,nLinks:ship.nLinks,menu:ship.menu,sample:ship.links[0]});
await shot('vessel-atlantis-equipment.png');

await nav('vessel.html?id=MV-0423',2000);
const sharp=await waitEv(t,`(()=>{
  const cat=document.getElementById('eq-categories');
  if(!cat)throw new Error('no categories');
  return {text:cat.textContent,tables:document.querySelectorAll('#eq-public table').length};
})()`);
ok('Hugh R. Sharp still has an equipment table and the migrated categories',
  sharp&&sharp.tables===1&&/Multibeam/.test(sharp.text)&&/EM2040/.test(sharp.text)&&!/ECO-FLNTU/.test(sharp.text),
  sharp&&{tables:sharp.tables,hasEM2040:/EM2040/.test(sharp&&sharp.text||'')});

t.close();
process.exit(t.done('equipment_filter_test')?1:0);
