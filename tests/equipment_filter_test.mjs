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
  &&structure.nBox===29&&structure.allLabelled&&structure.unique&&structure.live==='polite'&&/ships with equipment/.test(structure.countText||'')&&structure.dash===false,
  structure);

const added=await ev(`(()=>{
  const labelOf=id=>{const el=document.querySelector('label[for="'+id+'"]');return el?el.textContent:'';};
  const xbtLabel=labelOf('eq-c-xbt');
  const waveLabel=labelOf('eq-c-wave_radar');
  document.getElementById('eq-c-xbt').click();
  const r=RV_EQ_SEARCH.search();
  const rows=[...document.querySelectorAll('#eq-results [data-vessel-id]')].map(li=>({
    id:li.getAttribute('data-vessel-id'),
    href:(li.querySelector('a')||{}).getAttribute('href'),
    text:li.textContent,
    r2r:(()=>{const a=[...li.querySelectorAll('a')].find(x=>/Expendable Probe/.test(x.textContent||''));return a?{href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel')}:null})()
  }));
  document.getElementById('eq-clear').click();
  document.getElementById('eq-c-wave_radar').click();
  const wave=RV_EQ_SEARCH.search();
  document.getElementById('eq-clear').click();
  return {xbtLabel,waveLabel,ids:r.rows.map(x=>x.id),rows,waveN:wave.rows.length,checked:document.querySelectorAll('#eq-filters input:checked').length};
})()`);
ok('XBT and Wave Radar are labelled filters; XBT lists only the three cited records and Wave Radar lists none',
  added&&/XBT \(3\)/.test(added.xbtLabel)
  &&added.ids.slice().sort().join()==='MV-0112,MV-0437,MV-0751'&&added.waveN===0&&added.checked===0
  &&added.rows.every(r=>r.href==='/vessels/'+encodeURIComponent(r.id)+'.html'&&/XBT/.test(r.text)&&/R2R: Expendable Probe/.test(r.text)&&r.r2r&&r.r2r.target==='_blank'&&/noopener/.test(r.r2r.rel||'')&&/vocabularies\/device-type/.test(r.r2r.href||''))
  &&added.rows.some(r=>r.id==='MV-0112'&&/expendableprobe Sippican MK12/.test(r.text))
  &&added.rows.some(r=>r.id==='MV-0437'&&/XBT launcher \(Deep Blue\)/.test(r.text))
  &&added.rows.some(r=>r.id==='MV-0751'&&/Sippican Deep Blue XBTs/.test(r.text)),
  added);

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
  &&and.rows.every(r=>r.href==='/vessels/'+encodeURIComponent(r.id)+'.html'&&/Multibeam/.test(r.text)&&/R2R: Multibeam Sonar/.test(r.text)&&/HOV/.test(r.text)&&!/R2R: CTD/.test(r.text)&&!/R2R: winch/.test(r.text))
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

const siteIdEarly=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  document.getElementById('eq-q').value='MV-0423';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const r=RV_EQ_SEARCH.search();
  return {ids:r.rows.map(x=>x.id),q:r.f.q,vessel:r.f.vessel,conflict:!!r.conflict,url:location.search,n:r.rows.length};
})()`);
ok('a vessel ID typed before the R2R index finishes still finds Hugh R. Sharp',
  siteIdEarly&&siteIdEarly.ids.join()==='MV-0423'&&siteIdEarly.vessel==='MV-0423'&&siteIdEarly.q===''&&siteIdEarly.conflict===false
  &&siteIdEarly.url.includes('q=MV-0423')&&!siteIdEarly.url.includes('vessel='),
  siteIdEarly);

const cleared=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  const r=RV_EQ_SEARCH.search();
  const checked=document.querySelectorAll('#eq-filters input:checked').length;
  return {q:r.f.q,cats:r.f.cats,checked,n:r.rows.length,url:location.search};
})()`);
ok('Clear filters removes the text, the checkboxes, and the URL query',
  cleared&&cleared.q===''&&cleared.cats.length===0&&cleared.checked===0&&cleared.n>4&&cleared.url==='',
  cleared);

const r2rReady=await waitEv(t,`(()=>{
  const s=window.RV_EQ_SEARCH;
  if(!s||!s.ready||typeof s.ready.then!=='function')throw new Error('search ready missing');
  return s.ready.then(idx=>fetch('data/equipment/r2r/index.json',{credentials:'same-origin'}).then(r=>r.json()).then(index=>{
    const host=document.getElementById('eq-devices');
    const boxes=host?host.querySelectorAll('input[type=checkbox]').length:0;
    if(!idx||!idx.types||idx.types.length<10||boxes<10)throw new Error('device types not ready');
    const legend=(host.querySelector('legend')||{}).textContent||'';
    const ids=Object.keys(index.vessels||{});
    return {types:idx.types.length,vessels:idx.vesselCount,indexVessels:ids.length,boxes,legend,fetched:idx.fetched,
      hasSikuliaq:ids.includes('MV-0988'),skipped:(index.skipped||[]).map(row=>row.r2r_id)};
  }));
})()`);
ok('R2R device types load from the slim index, with a legend and a label per checkbox',
  r2rReady&&r2rReady.types>=30&&r2rReady.vessels===37&&r2rReady.vessels===r2rReady.indexVessels
  &&r2rReady.boxes===r2rReady.types&&r2rReady.hasSikuliaq
  &&r2rReady.legend==='R2R device types'&&r2rReady.fetched==='2026-12-01'
  &&r2rReady.skipped.includes('Taani')&&r2rReady.skipped.includes('Seward Johnson'),
  r2rReady);

const zeroCounts=await ev(`(()=>{
  const labelOf=id=>{const el=document.querySelector('label[for="'+id+'"]');return el?el.textContent:'';};
  const wave=labelOf('eq-c-wave_radar');
  const traction=labelOf('eq-c-traction_winch');
  const moon=labelOf('eq-c-moon_pool');
  const r2rZero=[...document.querySelectorAll('#eq-devices label')].filter(el=>/\\(none recorded yet\\)/.test(el.textContent||'')).map(el=>el.textContent);
  const r2rNumericZero=[...document.querySelectorAll('#eq-devices .rv-eq-count')].filter(el=>el.textContent==='(0)').length;
  const capNumericZero=[...document.querySelectorAll('#eq-filters .rv-eq-count')].filter(el=>el.textContent==='(0)').length;
  return {wave,traction,moon,r2rZero,r2rNumericZero,capNumericZero};
})()`);
ok('zero capability and device counts use plain wording, and Wave Radar points at R2R device types',
  zeroCounts&&/Wave Radar \(see R2R device types\)/.test(zeroCounts.wave)
  &&/Traction winch \(none recorded yet\)/.test(zeroCounts.traction)
  &&/Moon pool \(none recorded yet\)/.test(zeroCounts.moon)
  &&zeroCounts.r2rNumericZero===0&&zeroCounts.capNumericZero===0,
  zeroCounts);

const menu=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  const sel=document.getElementById('eq-vessel');
  const label=document.querySelector('label[for="eq-vessel"]');
  const opts=[...sel.options].map(o=>({value:o.value,text:o.textContent}));
  const values=opts.map(o=>o.value).filter(Boolean);
  const listed=[...document.querySelectorAll('#eq-results [data-vessel-id]')].map(li=>li.getAttribute('data-vessel-id'));
  const r2rIds=Object.keys((RV_EQ_SEARCH.index()||{}).vessels||{});
  const expect=new Set([...listed,...r2rIds]);
  const names=opts.slice(1).map(o=>o.text);
  const sorted=names.slice().sort((a,b)=>a.localeCompare(b)||0);
  return {
    label:label&&label.textContent,
    cls:sel.className,
    first:opts[0],
    n:values.length,
    listed:listed.length,
    r2r:r2rIds.length,
    same:values.length===expect.size&&[...expect].every(id=>values.includes(id))&&listed.every(id=>values.includes(id)),
    alpha:names.join('\\n')===sorted.join('\\n'),
    dup:new Set(values).size===values.length,
    tags:sel.querySelectorAll('img,script').length,
    html:sel.innerHTML.slice(0,180)
  };
})()`);
ok('vessel menu lists every ship on the page plus the R2R index, sorted, with All vessels first',
  menu&&menu.label==='Vessel'&&menu.cls.split(/\s+/).includes('form-select')
  &&menu.first&&menu.first.value===''&&menu.first.text==='All vessels'
  &&menu.same&&menu.alpha&&menu.dup&&menu.n===menu.listed+21&&menu.r2r===37
  &&menu.tags===0&&!/<script/i.test(menu.html),
  menu);

const vesselOnly=await ev(`(()=>{
  const sel=document.getElementById('eq-vessel');
  sel.value='MV-0988';
  sel.dispatchEvent(new Event('change'));
  const r=RV_EQ_SEARCH.search();
  const li=document.querySelector('#eq-results [data-vessel-id]');
  const dev=[...((li&&li.querySelectorAll('[data-device]'))||[])].map(el=>el.textContent);
  return {ids:r.rows.map(x=>x.id),vessel:r.f.vessel,url:location.search,dev:dev.slice(0,4),nDev:dev.length,shown:document.querySelectorAll('#eq-results [data-vessel-id]').length};
})()`);
ok('choosing Sikuliaq filters the list to that ship and includes its R2R equipment',
  vesselOnly&&vesselOnly.ids.join()==='MV-0988'&&vesselOnly.vessel==='MV-0988'&&vesselOnly.shown===1
  &&vesselOnly.url.includes('vessel=MV-0988')&&!vesselOnly.url.includes('q=')
  &&vesselOnly.nDev>=1&&vesselOnly.dev.some(t=>/ADCP|Multibeam|EM30/.test(t)),
  vesselOnly);

const vesselText=await ev(`(()=>{
  document.getElementById('eq-q').value='EM304';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const r=RV_EQ_SEARCH.search();
  const li=document.querySelector('#eq-results [data-vessel-id="MV-0988"]');
  return {ids:r.rows.map(x=>x.id),q:r.f.q,vessel:r.f.vessel,url:location.search,text:li?li.textContent:''};
})()`);
ok('vessel and free text use AND, so EM304 on Sikuliaq still matches',
  vesselText&&vesselText.ids.join()==='MV-0988'&&vesselText.q==='em304'&&vesselText.vessel==='MV-0988'
  &&vesselText.url.includes('vessel=MV-0988')&&vesselText.url.includes('q=EM304')
  &&/EM304/.test(vesselText.text||''),
  vesselText);

const vesselMiss=await ev(`(()=>{
  document.getElementById('eq-q').value='ECO-FLNTU';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const r=RV_EQ_SEARCH.search();
  const urlNone=location.search;
  document.getElementById('eq-vessel').value='';
  document.getElementById('eq-vessel').dispatchEvent(new Event('change'));
  const all=RV_EQ_SEARCH.search();
  return {none:r.rows.length,urlNone,all:all.rows.map(x=>x.id),urlAll:location.search,vessel:all.f.vessel};
})()`);
ok('All vessels clears the vessel filter and leaves the free-text filter in place',
  vesselMiss&&vesselMiss.none===0&&vesselMiss.urlNone.includes('vessel=MV-0988')&&vesselMiss.urlNone.includes('q=ECO-FLNTU')
  &&vesselMiss.vessel===''&&!vesselMiss.urlAll.includes('vessel=')&&vesselMiss.urlAll.includes('q=ECO-FLNTU')
  &&vesselMiss.all.includes('MV-0423')&&vesselMiss.all.length>1,
  vesselMiss);

const model=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  document.getElementById('eq-q').value='OS-150';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const r=RV_EQ_SEARCH.search();
  const li=document.querySelector('#eq-results [data-vessel-id="MV-0152"]');
  const note=li&&li.querySelector('[data-r2r-source]');
  const link=note&&note.querySelector('a');
  const dev=[...((li&&li.querySelectorAll('[data-device]'))||[])].map(el=>el.textContent);
  return {
    ids:r.rows.map(x=>x.id),
    q:r.f.q,
    text:li?li.textContent:'',
    dev,
    href:link&&link.getAttribute('href'),
    target:link&&link.getAttribute('target'),
    rel:link&&link.getAttribute('rel'),
    note:note&&note.textContent,
    img:!!(li&&li.querySelector('img,script'))
  };
})()`);
ok('free text OS-150 finds Blue Heron from the R2R index, with a new-tab source link',
  model&&model.q==='os-150'&&model.ids.includes('MV-0152')&&model.ids.length>=1
  &&model.dev.some(t=>/ADCP/.test(t)&&/RDI/.test(t)&&/OS-150/.test(t))
  &&/Source: R2R, fetched 2026-12-01/.test(model.note||'')
  &&/^https:\/\/www\.rvdata\.us\/search\/vessel\/Blue%20Heron/.test(model.href||'')
  &&model.target==='_blank'&&/noopener/.test(model.rel||'')&&model.img===false,
  model);

const legacy=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  document.getElementById('eq-q').value='05103';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const li=document.querySelector('#eq-results [data-vessel-id="MV-0178"]');
  const row=li&&li.querySelector('[data-recency="legacy"]');
  return {id:li&&li.getAttribute('data-vessel-id'),badge:row&&row.textContent,n:document.querySelectorAll('#eq-results [data-vessel-id]').length};
})()`);
ok('Cape Hatteras legacy anemometer is marked Legacy in search results',
  legacy&&legacy.id==='MV-0178'&&/Legacy/.test(legacy.badge||'')&&/05103/.test(legacy.badge||''),
  legacy);

const compiled=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  document.getElementById('eq-q').value='WETStar';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const r=RV_EQ_SEARCH.search();
  const li=document.querySelector('#eq-results [data-vessel-id="MV-0191"]');
  return {ids:r.rows.map(x=>x.id),text:li?li.textContent:'',equip:li?li.querySelectorAll('[data-equip]').length:0};
})()`);
ok('free text still matches compiled equipment.json rows that are not in the R2R index',
  compiled&&compiled.ids.includes('MV-0191')&&/WETStar/.test(compiled.text)&&compiled.equip>=1,
  compiled);

const devices=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  const adcp=[...document.querySelectorAll('#eq-devices input')].find(el=>el.value==='adcp');
  const grav=[...document.querySelectorAll('#eq-devices input')].find(el=>el.value==='gravimeter');
  adcp.click();
  const only=RV_EQ_SEARCH.search();
  const blue=only.rows.find(x=>x.id==='MV-0152');
  grav.click();
  const both=RV_EQ_SEARCH.search();
  return {
    url:location.search,
    adcp:only.rows.length,
    blue:!!blue,
    blueTypes:blue?blue.devices.map(row=>row[0]):[],
    both:both.rows.length,
    bothIds:both.rows.map(x=>x.id),
    cats:both.f.cats,
    devices:both.f.devices,
    fieldsets:document.querySelectorAll('#eq-filters fieldset').length
  };
})()`);
ok('device type filters use AND and do not drop the capability checkboxes',
  devices&&devices.devices.join()==='adcp,gravimeter'&&devices.adcp>devices.both&&devices.both>=1
  &&devices.blue&&devices.blueTypes.every(t=>t==='adcp')&&!devices.bothIds.includes('MV-0152')
  &&devices.url.includes('device=adcp')&&devices.url.includes('device=gravimeter')
  &&devices.fieldsets===5,
  devices);

const mixed=await ev(`(()=>{
  document.getElementById('eq-c-multibeam').click();
  const r=RV_EQ_SEARCH.search();
  return {n:r.rows.length,cats:r.f.cats,devices:r.f.devices,ids:r.rows.map(x=>x.id)};
})()`);
ok('a capability filter still ANDs with the selected R2R device types',
  mixed&&mixed.cats.join()==='multibeam'&&mixed.devices.join()==='adcp,gravimeter'
  &&mixed.n>=1&&mixed.n<devices.both&&mixed.ids.includes('MV-0112'),
  mixed);

const moreOpen=await ev(`(()=>{
  const ids=['eq-vessel','eq-q','eq-more','eq-count','eq-results'];
  const order=ids.every((id,i)=>{
    const a=document.getElementById(id), b=document.getElementById(ids[i+1]);
    if(!b)return !!a;
    return !!(a&&(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING));
  });
  const panel=document.getElementById('eq-more-panel');
  const btn=document.getElementById('eq-more');
  const filtersFollow=btn.compareDocumentPosition(document.getElementById('eq-filters'))&Node.DOCUMENT_POSITION_FOLLOWING;
  const filtersBeforeCount=document.getElementById('eq-filters').compareDocumentPosition(document.getElementById('eq-count'))&Node.DOCUMENT_POSITION_FOLLOWING;
  return {
    order, filtersFollow:!!filtersFollow, filtersBeforeCount:!!filtersBeforeCount,
    open:panel.classList.contains('show'),
    expanded:btn.getAttribute('aria-expanded'),
    controls:btn.getAttribute('aria-controls'),
    label:btn.textContent,
    clear:document.getElementById('eq-clear')&&document.getElementById('eq-clear').textContent
  };
})()`);
ok('More filters sits between free text and the results, expanded on a wide screen with no vessel',
  moreOpen&&moreOpen.order&&moreOpen.filtersFollow&&moreOpen.filtersBeforeCount
  &&moreOpen.open&&moreOpen.expanded==='true'&&moreOpen.controls==='eq-more-panel'
  &&moreOpen.label==='More filters (3 active)'&&moreOpen.clear==='Clear filters',
  moreOpen);

await viewport(1280,800,false);
await ev(`(()=>{
  document.getElementById('eq-clear').click();
  const sel=document.getElementById('eq-vessel');
  sel.value='MV-0423';
  sel.dispatchEvent(new Event('change'));
  return true;
})()`);
const sharpFold=await waitEv(t,`(()=>{
  const panel=document.getElementById('eq-more-panel');
  const btn=document.getElementById('eq-more');
  const li=document.querySelector('#eq-results [data-vessel-id="MV-0423"]');
  if(!li)throw new Error('Sharp result missing');
  if(panel.classList.contains('show')||panel.classList.contains('collapsing'))throw new Error('panel still open');
  const ship=li.getBoundingClientRect();
  const res=document.getElementById('eq-results').getBoundingClientRect();
  const q=document.getElementById('eq-q').getBoundingClientRect();
  if(ship.top>=window.innerHeight)throw new Error('result below the fold');
  return {
    name:(li.querySelector('a')||{}).textContent,
    n:document.querySelectorAll('#eq-results [data-vessel-id]').length,
    expanded:btn.getAttribute('aria-expanded'),
    controls:btn.getAttribute('aria-controls'),
    panelH:Math.round(panel.getBoundingClientRect().height),
    qBottom:Math.round(q.bottom),
    resultTop:Math.round(res.top),
    shipTop:Math.round(ship.top),
    vh:window.innerHeight,
    url:location.search
  };
})()`);
ok('Hugh R. Sharp results sit under the search without scrolling past the checkboxes',
  sharpFold&&sharpFold.name==='Hugh R. Sharp'&&sharpFold.n===1&&sharpFold.expanded==='false'
  &&sharpFold.controls==='eq-more-panel'&&sharpFold.panelH<=2
  &&sharpFold.resultTop>sharpFold.qBottom&&sharpFold.shipTop<sharpFold.vh&&sharpFold.vh===800
  &&sharpFold.url==='?vessel=MV-0423',
  sharpFold);
await shot('equipment-search-sharp-1280x800.png');

const still=await ev(`(()=>{
  document.getElementById('eq-c-multibeam').click();
  const r=RV_EQ_SEARCH.search();
  const panel=document.getElementById('eq-more-panel');
  const btn=document.getElementById('eq-more');
  return {
    ids:r.rows.map(x=>x.id),
    cats:r.f.cats,
    vessel:r.f.vessel,
    open:panel.classList.contains('show'),
    label:btn.textContent,
    url:location.search
  };
})()`);
ok('a collapsed capability checkbox still filters, and the toggle counts it',
  still&&still.ids.join()==='MV-0423'&&still.cats.join()==='multibeam'&&still.vessel==='MV-0423'
  &&still.open===false&&still.label==='More filters (1 active)'
  &&still.url.includes('vessel=MV-0423')&&still.url.includes('cat=multibeam'),
  still);

await ev(`(()=>{document.getElementById('eq-clear').click();document.getElementById('eq-q').value='OS-150';document.getElementById('eq-q').dispatchEvent(new Event('input'));return true})()`);
await viewport(375,800,true);
const mobileClosed=await waitEv(t,`(()=>{
  const panel=document.getElementById('eq-more-panel');
  const btn=document.getElementById('eq-more');
  if(panel.classList.contains('show')||panel.classList.contains('collapsing'))throw new Error('open on mobile');
  if(panel.getBoundingClientRect().height>2)throw new Error('panel has height');
  return {expanded:btn.getAttribute('aria-expanded'),w:window.innerWidth};
})()`);
ok('the filter panel is collapsed on a phone-width screen',
  mobileClosed&&mobileClosed.expanded==='false'&&mobileClosed.w===375,
  mobileClosed);
await shot('equipment-search-mobile.png');
await viewport(1280,900,false);
await waitEv(t,`(()=>{
  const panel=document.getElementById('eq-more-panel');
  if(!panel.classList.contains('show'))throw new Error('desktop panel closed');
  return true;
})()`);
await shot('equipment-search-desktop.png');

const hostile=await ev(`(()=>{
  RV_EQ_SEARCH.applyIndex({
    fetched:'2026-12-01',
    types:[{id:'adcp',label:'<img src=x onerror=alert(1)>'}],
    vessels:{'MV-0152':{url:'javascript:alert(1)',rows:[['adcp','<script>alert(1)</script>','OS-XSS','legacy']]}}
  });
  document.getElementById('eq-q').value='OS-XSS';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const li=document.querySelector('#eq-results [data-vessel-id="MV-0152"]');
  const label=document.querySelector('#eq-devices label');
  return {
    text:li?li.textContent:'',
    html:li?li.innerHTML:'',
    label:label?label.textContent:'',
    labelHtml:label?label.innerHTML:'',
    tags:li?li.querySelectorAll('img,script').length:0,
    href:(li&&li.querySelector('a[href^="javascript:"]'))?true:false
  };
})()`);
ok('hostile R2R make, model, and device label stay text',
  hostile&&/OS-XSS/.test(hostile.text)&&/<script>alert\(1\)<\/script>/.test(hostile.text)
  &&hostile.tags===0&&!/<script>/i.test(hostile.html)&&/&lt;script&gt;/.test(hostile.html)
  &&/</.test(hostile.label)&&!/<img/i.test(hostile.labelHtml)&&hostile.href===false,
  hostile);

const nameXss=await ev(`(()=>{
  const v=RV.byId()['MV-0152'];
  const old=v.name;
  v.name='<img src=x onerror=alert(1)>';
  RV_EQ_SEARCH.fillVessels();
  const sel=document.getElementById('eq-vessel');
  const opt=[...sel.options].find(o=>o.value==='MV-0152');
  const out={text:opt?opt.textContent:'',html:opt?opt.innerHTML:'',tags:sel.querySelectorAll('img,script').length};
  v.name=old;
  RV_EQ_SEARCH.fillVessels();
  return out;
})()`);
ok('a hostile vessel name stays text in the dropdown',
  nameXss&&nameXss.text==='<img src=x onerror=alert(1)>'&&nameXss.tags===0&&!/<img/i.test(nameXss.html)&&/&lt;img/.test(nameXss.html),
  nameXss);

await nav('equipment-search.html?vessel=MV-0988&q=EM304',1600);
const linked=await waitEv(t,`(()=>{
  const sel=document.getElementById('eq-vessel');
  const q=document.getElementById('eq-q');
  if(!sel||sel.value!=='MV-0988'||!q||q.value!=='EM304')throw new Error('query not applied');
  const s=window.RV_EQ_SEARCH;
  if(!s||!s.index()||!s.index().vessels['MV-0988'])throw new Error('r2r not ready');
  const r=s.search();
  const li=document.querySelector('#eq-results [data-vessel-id="MV-0988"]');
  const panel=document.getElementById('eq-more-panel');
  const btn=document.getElementById('eq-more');
  return {ids:r.rows.map(x=>x.id),text:li?li.textContent:'',url:location.search,open:panel.classList.contains('show'),expanded:btn.getAttribute('aria-expanded')};
})()`);
ok('?vessel=MV-0988&q=EM304 opens Sikuliaq already filtered, with the R2R row and the checkboxes closed',
  linked&&linked.ids.join()==='MV-0988'&&/EM304/.test(linked.text||'')&&linked.url.includes('vessel=MV-0988')&&linked.url.includes('q=EM304')
  &&linked.open===false&&linked.expanded==='false',
  linked);

await nav('equipment-search.html?vessel=not-a-ship&q=EM124',1600);
const badVessel=await waitEv(t,`(()=>{
  const sel=document.getElementById('eq-vessel');
  const q=document.getElementById('eq-q');
  if(!sel||!q||q.value!=='EM124')throw new Error('text not applied');
  const r=RV_EQ_SEARCH.search();
  return {value:sel.value,ids:r.rows.map(x=>x.id),vessel:r.f.vessel};
})()`);
ok('a vessel query that is not an MV id is ignored and free text still runs',
  badVessel&&badVessel.value===''&&badVessel.vessel===''&&badVessel.ids.includes('MV-0112'),
  badVessel);

await nav('equipment-search.html',1600);
await waitEv(t,READY);
await waitEv(t,`(()=>{const s=window.RV_EQ_SEARCH;if(!s||!s.index()||!s.index().types||s.index().types.length<10)throw new Error('r2r not ready');return true})()`);

const qVsVessel=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  document.getElementById('eq-q').value='MV-0423';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const byQ=RV_EQ_SEARCH.search();
  const qUrl=location.search;
  const qIds=byQ.rows.map(x=>x.id);
  const qShown=[...document.querySelectorAll('#eq-results [data-vessel-id]')].map(li=>li.getAttribute('data-vessel-id'));
  document.getElementById('eq-clear').click();
  const sel=document.getElementById('eq-vessel');
  sel.value='MV-0423';
  sel.dispatchEvent(new Event('change'));
  const byVessel=RV_EQ_SEARCH.search();
  return {
    qIds,qShown,q:byQ.f.q,qVessel:byQ.f.vessel,qConflict:!!byQ.conflict,qUrl,
    vIds:byVessel.rows.map(x=>x.id),v:byVessel.f.vessel,vUrl:location.search,
    label:(document.querySelector('label[for="eq-q"]')||{}).textContent,
    placeholder:document.getElementById('eq-q').getAttribute('placeholder'),
    inputId:document.getElementById('eq-q').id,
    inputType:document.getElementById('eq-q').type,
    autocomplete:document.getElementById('eq-q').getAttribute('autocomplete')
  };
})()`);
ok('q=MV-0423 matches the same Sharp results as vessel=MV-0423',
  qVsVessel&&qVsVessel.qIds.join()==='MV-0423'&&qVsVessel.vIds.join()==='MV-0423'
  &&qVsVessel.qShown.join()==='MV-0423'&&qVsVessel.qVessel==='MV-0423'&&qVsVessel.q===''
  &&qVsVessel.qConflict===false&&qVsVessel.v==='MV-0423'
  &&qVsVessel.qUrl.includes('q=MV-0423')&&!qVsVessel.qUrl.includes('vessel=')
  &&qVsVessel.vUrl.includes('vessel=MV-0423')&&!qVsVessel.vUrl.includes('q=')
  &&qVsVessel.label==='Make, model, keyword or vessel ID'
  &&qVsVessel.placeholder==='e.g. EM124 or MV-0423'
  &&qVsVessel.inputId==='eq-q'&&qVsVessel.inputType==='search'&&qVsVessel.autocomplete==='off',
  qVsVessel);

const idCat=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  document.getElementById('eq-q').value='MV-0423';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  document.getElementById('eq-c-multibeam').click();
  const hit=RV_EQ_SEARCH.search();
  document.getElementById('eq-c-multibeam').click();
  document.getElementById('eq-c-hov').click();
  const miss=RV_EQ_SEARCH.search();
  return {hit:hit.rows.map(x=>x.id),miss:miss.rows.length,cats:miss.f.cats,vessel:hit.f.vessel,url:location.search};
})()`);
ok('a vessel ID still ANDs with capability categories',
  idCat&&idCat.hit.join()==='MV-0423'&&idCat.miss===0&&idCat.cats.join()==='hov'&&idCat.vessel==='MV-0423'
  &&idCat.url.includes('q=MV-0423')&&idCat.url.includes('cat=hov'),
  idCat);

const conflict=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  const sel=document.getElementById('eq-vessel');
  sel.value='MV-0524';
  sel.dispatchEvent(new Event('change'));
  document.getElementById('eq-q').value='mv-0423';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const r=RV_EQ_SEARCH.search();
  const count=document.getElementById('eq-count');
  const msg=document.querySelector('#eq-results p');
  return {
    n:r.rows.length,conflict:!!r.conflict,vesselSel:sel.value,q:document.getElementById('eq-q').value,
    url:location.search,count:count&&count.textContent,msg:msg&&msg.textContent,
    shown:document.querySelectorAll('#eq-results [data-vessel-id]').length
  };
})()`);
ok('Kilo Moana plus mv-0423 is a conflict with zero matches and both controls kept',
  conflict&&conflict.n===0&&conflict.conflict===true&&conflict.shown===0
  &&conflict.vesselSel==='MV-0524'&&conflict.q==='mv-0423'
  &&conflict.url.includes('vessel=MV-0524')&&conflict.url.includes('q=mv-0423')
  &&conflict.count==='The vessel ID and selected vessel differ. Clear one to see matches.'
  &&conflict.msg==='The vessel ID and selected vessel differ. Clear one to see matches.',
  conflict);

await nav('equipment-search.html?vessel=MV-0524&q=mv-0423',1600);
const conflictReload=await waitEv(t,`(()=>{
  const sel=document.getElementById('eq-vessel');
  const q=document.getElementById('eq-q');
  if(!sel||sel.value!=='MV-0524'||!q||q.value!=='mv-0423')throw new Error('conflict query not applied');
  const r=RV_EQ_SEARCH.search();
  const count=document.getElementById('eq-count');
  return {n:r.rows.length,conflict:!!r.conflict,url:location.search,count:count&&count.textContent,sel:sel.value,q:q.value};
})()`);
ok('reloading the conflict URL keeps both parameters and the guidance',
  conflictReload&&conflictReload.n===0&&conflictReload.conflict===true
  &&conflictReload.sel==='MV-0524'&&conflictReload.q==='mv-0423'
  &&conflictReload.url.includes('vessel=MV-0524')&&conflictReload.url.includes('q=mv-0423')
  &&conflictReload.count==='The vessel ID and selected vessel differ. Clear one to see matches.',
  conflictReload);

const conflictClear=await ev(`(()=>{
  document.getElementById('eq-clear').click();
  const r=RV_EQ_SEARCH.search();
  return {n:r.rows.length,conflict:!!r.conflict,q:r.f.q,vessel:r.f.vessel,url:location.search,
    sel:document.getElementById('eq-vessel').value,text:document.getElementById('eq-q').value};
})()`);
ok('Clear filters removes the conflicting vessel ID and vessel selection',
  conflictClear&&conflictClear.conflict===false&&conflictClear.q===''&&conflictClear.vessel===''
  &&conflictClear.sel===''&&conflictClear.text===''&&conflictClear.url===''&&conflictClear.n>4,
  conflictClear);

const failedR2r=await ev(`(()=>{
  RV_EQ_SEARCH.applyIndex(null);
  document.getElementById('eq-q').value='MV-0423';
  document.getElementById('eq-q').dispatchEvent(new Event('input'));
  const r=RV_EQ_SEARCH.search();
  return {ids:r.rows.map(x=>x.id),ready:r.r2rReady,conflict:!!r.conflict,url:location.search};
})()`);
ok('a failed R2R index still lets a vessel ID find the capability record',
  failedR2r&&failedR2r.ids.join()==='MV-0423'&&failedR2r.conflict===false&&failedR2r.url.includes('q=MV-0423'),
  failedR2r);

await nav('equipment-search.html?q=EM124',1600);
const em124Reload=await waitEv(t,`(()=>{
  const q=document.getElementById('eq-q');
  if(!q||q.value!=='EM124')throw new Error('EM124 not applied');
  const s=window.RV_EQ_SEARCH;
  if(!s||!s.index())throw new Error('r2r not ready');
  const r=s.search();
  return {ids:r.rows.map(x=>x.id),q:r.f.q,conflict:!!r.conflict,url:location.search};
})()`);
ok('regular EM124 search still finds Atlantis after the vessel ID cases',
  em124Reload&&em124Reload.q==='em124'&&em124Reload.conflict===false&&em124Reload.ids.includes('MV-0112')
  &&em124Reload.url.includes('q=EM124'),
  em124Reload);

ok('equipment search reported no console errors',t.T.errors.length===0,t.T.errors.slice(0,6));

await nav('vessel.html?id=MV-0112',2500);
const ship=await waitEv(t,`(()=>{
  const sec=document.getElementById('eq-public');
  const cat=document.getElementById('eq-categories');
  if(!sec||!cat)throw new Error('equipment section not ready');
  const links=[...cat.querySelectorAll('a')].map(a=>({href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel')}));
  const text=cat.textContent||'';
  return {
    tables:sec.querySelectorAll('table').length,
    hasEM124:/EM124/.test(text),
    hasEK80:/EK80/.test(text),
    hasR2rMb:/R2R: Multibeam Sonar/.test(text),
    hasR2rCtd:/R2R: CTD/.test(text),
    hasR2rWinch:/R2R: winch/.test(text),
    r2rLinks:links.filter(a=>(a.href||'').indexOf('/vocabularies/device-type')>=0).length,
    links:links.slice(0,8),
    nLinks:links.length,
    allExt:links.every(a=>/^https:/.test(a.href||'')&&a.target==='_blank'&&/noopener/.test(a.rel||'')),
    menu:[...document.querySelectorAll('#rv-pagemenu a')].map(a=>a.textContent.trim())
  };
})()`);
ok('Atlantis keeps one equipment table and adds category rows with external source links',
  ship&&ship.tables===1&&ship.hasEM124&&ship.hasEK80
  &&ship.nLinks>=1&&ship.allExt
  &&ship.menu.includes('Equipment')&&ship.menu.includes('Specs')&&ship.menu.includes('Map')&&ship.menu.includes('Update'),
  ship&&{tables:ship.tables,nLinks:ship.nLinks,menu:ship.menu,sample:ship.links[0]});
ok('Atlantis shows R2R types for mapped categories and none for rosette or winch',
  ship&&ship.hasR2rMb&&ship.r2rLinks>=1&&ship.hasR2rCtd===false&&ship.hasR2rWinch===false,
  ship&&{hasR2rMb:ship.hasR2rMb,r2rLinks:ship.r2rLinks,hasR2rCtd:ship.hasR2rCtd,hasR2rWinch:ship.hasR2rWinch});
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

await nav('vessel.html?id=MV-0751',2200);
const okeanos=await waitEv(t,`(()=>{
  const cat=document.getElementById('eq-categories');
  if(!cat)throw new Error('no categories');
  const item=[...cat.querySelectorAll('li')].find(li=>/XBT/.test(li.textContent||''));
  const a=item?item.querySelector('a[href*="device-type"]'):null;
  return {text:item?item.textContent:'',href:a&&a.getAttribute('href'),target:a&&a.getAttribute('target'),rel:a&&a.getAttribute('rel'),wave:/Wave Radar/.test(cat.textContent||'')};
})()`);
ok('Okeanos Explorer shows the cited XBT row and the Expendable Probe link',
  okeanos&&/Sippican Deep Blue XBTs/.test(okeanos.text)&&/R2R: Expendable Probe/.test(okeanos.text)&&okeanos.wave===false
  &&/vocabularies\/device-type/.test(okeanos.href||'')&&okeanos.target==='_blank'&&/noopener/.test(okeanos.rel||''),
  okeanos);

await nav('vessel.html?id=MV-0437',2200);
const investigator=await waitEv(t,`(()=>{
  const cat=document.getElementById('eq-categories');
  if(!cat)throw new Error('no categories');
  const item=[...cat.querySelectorAll('li')].find(li=>/\\bXBT\\b/.test(li.textContent||''));
  const a=item?item.querySelector('a[href*="device-type"]'):null;
  return {text:item?item.textContent:'',href:a&&a.getAttribute('href'),target:a&&a.getAttribute('target'),rel:a&&a.getAttribute('rel'),wave:/Wave Radar/.test(cat.textContent||'')};
})()`);
ok('Investigator shows the cited XBT launcher and no Wave Radar category',
  investigator&&/XBT launcher \(Deep Blue\)/.test(investigator.text)&&/R2R: Expendable Probe/.test(investigator.text)&&investigator.wave===false
  &&/vocabularies\/device-type/.test(investigator.href||'')&&investigator.target==='_blank'&&/noopener/.test(investigator.rel||''),
  investigator);

t.close();
process.exit(t.done('equipment_filter_test')?1:0);
