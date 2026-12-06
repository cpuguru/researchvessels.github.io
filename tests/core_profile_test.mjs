import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Core profile on the operator portal and the vessel page, 2026-11-30.
import { start, sleep } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8861/';
const XBASE=process.env.XBASE||'';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;

await viewport(1280,900,false);
await nav('operators.html?id=MV-0423',4000);
const ready=await ev(`(()=>{
  const name=document.getElementById('f-name');
  const acc=document.getElementById('core-acc');
  if(!name||!acc)return {missing:true,errors:(window.__coreErr||'')};
  return {
    name:name.value,
    imo:document.getElementById('f-imo').value,
    speed:(document.getElementById('f-speed_max_kn')||{}).value,
    draft:(document.getElementById('f-draft')||{}).value,
    status:(document.getElementById('f-status')||{}).value,
    url:(document.getElementById('f-url')||{}).value,
    urlAlso:(document.getElementById('url-also')||{}).textContent||'',
    sections:[...acc.querySelectorAll('.accordion-item')].map(n=>n.id),
    oldHeading:[...document.querySelectorAll('h2')].map(h=>h.textContent),
    scf:(document.getElementById('scf-link')||{}).getAttribute('href'),
    scfTarget:(document.getElementById('scf-link')||{}).getAttribute('target'),
    dash:(document.getElementById('core-root').innerText||'').includes('\\u2014')||(document.getElementById('core-root').innerText||'').includes('\\u2013'),
    optOut:/Do not publish|Kept private/i.test(document.getElementById('core-root').innerText||''),
    holdName:!!document.getElementById('hold-name'),
    holdDate:!!document.getElementById('hold-inspection_date'),
    dateField:!!document.getElementById('f-inspection_date')&&!!document.getElementById('f-last_overhaul')&&!!document.getElementById('f-last_drydock'),
    progress:(document.getElementById('core-progress-text')||{}).textContent,
    mmsi:!!document.getElementById('f-mmsi'),
    cruise:!!document.getElementById('c-start')||!!document.getElementById('core-cruise')||/Upcoming cruise|Departure port|Funding agency/.test(document.getElementById('core-root').innerText||''),
    contacts:!!document.getElementById('eq-add-contact'),
    eq:!!document.getElementById('eq-editor'),
    specs:!!document.getElementById('core-specs'),
    foreign:['class_society','class_notation','ice_class_system','dp_imo_class','dp_notation','noise_standard','has_moon_pool','supports_rov','supports_auv','supports_hov','persons_on_board_max','fuel_capacity_m3','fresh_water_capacity_m3','installed_power_kw','has_helideck','capability_tags','official_registry_number'].every(id=>document.getElementById('f-'+id))
  };
})()`);
ok('portal prefills Hugh R. Sharp from the registry, including compiled max speed and draft',
  ready&&ready.name==='Hugh R. Sharp'&&ready.imo==='9388443'&&ready.speed==='12.1'&&ready.draft==='2.7'&&ready.status==='active'&&/udel\.edu/.test(ready.url||'')&&!/vesselconnect/i.test(ready.urlAlso||''),ready);
ok('one Update a vessel form holds specs and equipment; the old equipment heading is gone',
  ready&&ready.sections.includes('eq-editor')&&ready.sections.includes('core-specs')&&ready.sections.includes('core-contacts')&&!ready.sections.includes('core-cruise')
  &&!ready.oldHeading.some(h=>/On-board equipment and specs/.test(h))&&ready.mmsi&&ready.cruise===false&&ready.contacts&&ready.eq&&ready.specs&&ready.foreign,ready);
ok('SCF survey is linked, there is no do-not-publish opt-out, and the form copy has no em dash',
  ready&&ready.scf==='https://scf.researchvessels.org'&&!ready.scfTarget&&ready.optOut===false&&ready.holdName===false&&ready.holdDate===false&&ready.dateField&&/of 16 sections included/.test(ready.progress||'')&&ready.dash===false,ready);

const pdfSharp=await ev(`(()=>{
  const btn=document.getElementById('core-download-pdf');
  const printBtn=document.getElementById('core-print');
  const printSrc=String((window.RV_CORE&&RV_CORE.printVesselReport)||'');
  function Fake(){}
  Fake.prototype.autoTable=function(opts){this.calls=this.calls||[];this.calls.push(opts);this.lastAutoTable={finalY:220}};
  Fake.prototype.setFont=function(){};
  Fake.prototype.setFontSize=function(){};
  Fake.prototype.setTextColor=function(){};
  Fake.prototype.splitTextToSize=function(t){return [String(t)]};
  Fake.prototype.text=function(){};
  Fake.prototype.getTextWidth=function(t){return String(t).length*6};
  Fake.prototype.addPage=function(){};
  Fake.prototype.getNumberOfPages=function(){return 1};
  Fake.prototype.setPage=function(){};
  Fake.prototype.save=function(name){window.__savedPdf=name};
  Fake.prototype.internal={pageSize:{getWidth:function(){return 612},getHeight:function(){return 792}}};
  window.jspdf={jsPDF:Fake};
  window.__savedPdf=null;
  btn.click();
  const rep=window.__rvLastReport||{};
  const blob=JSON.stringify(rep);
  return {
    type:btn&&btn.getAttribute('type'),
    cls:btn&&btn.className,
    aria:btn&&btn.getAttribute('aria-label'),
    printType:printBtn&&printBtn.getAttribute('type'),
    printCls:printBtn&&printBtn.className,
    printAria:printBtn&&printBtn.getAttribute('aria-label'),
    saved:window.__savedPdf,
    filename:rep.filename,
    isDemo:rep.isDemo,
    title:rep.title,
    footer:rep.footer,
    name:(document.getElementById('f-name')||{}).value,
    ice:(document.getElementById('f-ice_class')||{}).value,
    bannerHidden:!!(document.getElementById('core-demo-note')||{}).hidden,
    kahuna:/Big Kahuna|45\\.11|DEMO-KAHUNA/.test(blob),
    guru:/CPU Guru|cpu-guru\\.com/i.test(blob),
    dash:/\\u2014|\\u2013/.test(blob),
    printHtml:printSrc.includes('innerHTML'),
    printGuru:/CPU Guru|cpu-guru\\.com/i.test(printSrc)
  };
})()`);
ok('Download PDF on Hugh R. Sharp uses Sharp data and the ResearchVessels.org footer',
  pdfSharp&&pdfSharp.type==='button'&&/\bbtn-primary\b/.test(pdfSharp.cls||'')&&!/\bbtn-outline-secondary\b/.test(pdfSharp.cls||'')&&!/\bbtn-sm\b/.test(pdfSharp.cls||'')
  &&pdfSharp.printType==='button'&&/\bbtn-primary\b/.test(pdfSharp.printCls||'')&&!/\bbtn-outline-secondary\b/.test(pdfSharp.printCls||'')&&!/\bbtn-sm\b/.test(pdfSharp.printCls||'')
  &&pdfSharp.aria==='Download PDF'&&pdfSharp.printAria==='Print'
  &&pdfSharp.saved==='hugh-r-sharp-core-profile.pdf'&&pdfSharp.filename===pdfSharp.saved
  &&pdfSharp.isDemo===false&&pdfSharp.title==='Core profile: Hugh R. Sharp'&&pdfSharp.footer==='A feature of ResearchVessels.org'
  &&pdfSharp.name==='Hugh R. Sharp'&&pdfSharp.ice===''&&pdfSharp.bannerHidden===true&&pdfSharp.kahuna===false
  &&pdfSharp.guru===false&&pdfSharp.dash===false&&pdfSharp.printHtml===false&&pdfSharp.printGuru===false,pdfSharp);

const accState=await ev(`(()=>{
  const btn=document.getElementById('core-expand-all');
  const panels=[...document.querySelectorAll('#core-acc .accordion-collapse')];
  return {
    label:btn&&btn.textContent,
    type:btn&&btn.getAttribute('type'),
    controls:btn&&btn.getAttribute('aria-controls'),
    aria:btn&&btn.getAttribute('aria-expanded'),
    cls:btn&&btn.className,
    parents:panels.filter(p=>p.hasAttribute('data-bs-parent')).length,
    n:panels.length,
    open:panels.filter(p=>p.classList.contains('show')).map(p=>p.id),
    expanded:[...document.querySelectorAll('#core-acc .accordion-button')].filter(b=>b.getAttribute('aria-expanded')==='true'&&!b.classList.contains('collapsed')).length,
    name:(document.getElementById('f-name')||{}).value,
    progress:(document.getElementById('core-progress-text')||{}).textContent
  };
})()`);
ok('accordion starts collapsed with an Expand all button',
  accState&&accState.label==='Expand all'&&accState.type==='button'&&accState.n===10&&accState.parents===0
  &&accState.open.length===0&&accState.expanded===0
  &&accState.aria==='false'
  &&accState.controls==='core-identity-panel core-specs-panel core-speed-panel core-capacity-panel core-propulsion-panel core-refit-panel core-service-panel eq-editor-panel core-contacts-panel core-review-panel'
  &&/\bbtn\b/.test(accState.cls||'')&&/\bbtn-sm\b/.test(accState.cls||'')&&/\bbtn-outline-secondary\b/.test(accState.cls||'')
  &&accState.name==='Hugh R. Sharp'&&/of 16 sections included/.test(accState.progress||''),accState);

const toggled=await ev(`(async()=>{
  const btn=document.getElementById('core-expand-all');
  const panels=()=>[...document.querySelectorAll('#core-acc .accordion-collapse')];
  const headers=()=>[...document.querySelectorAll('#core-acc .accordion-button')];
  const waitFor=(pred)=>{
    const t0=Date.now();
    return new Promise(resolve=>{
      const tick=()=>{if(pred()||Date.now()-t0>4000)resolve();else setTimeout(tick,40)};
      tick();
    });
  };
  const afterStart={
    label:btn.textContent,
    aria:btn.getAttribute('aria-expanded'),
    open:panels().filter(p=>p.classList.contains('show')).length,
    headers:headers().filter(b=>b.getAttribute('aria-expanded')==='true'&&!b.classList.contains('collapsed')).length
  };
  const specsBtn=document.querySelector('#core-specs .accordion-button');
  specsBtn.click();
  await waitFor(()=>document.getElementById('core-specs-panel').classList.contains('show')&&btn.textContent==='Expand all');
  const afterManual={
    label:btn.textContent,
    aria:btn.getAttribute('aria-expanded'),
    open:panels().filter(p=>p.classList.contains('show')).length,
    specs:document.getElementById('core-specs-panel').classList.contains('show'),
    specsAria:specsBtn.getAttribute('aria-expanded'),
    collapsed:specsBtn.classList.contains('collapsed')
  };
  btn.click();
  await waitFor(()=>panels().every(p=>p.classList.contains('show'))&&btn.textContent==='Collapse all');
  const afterExpand={
    label:btn.textContent,
    aria:btn.getAttribute('aria-expanded'),
    open:panels().filter(p=>p.classList.contains('show')).length
  };
  btn.click();
  await waitFor(()=>panels().every(p=>!p.classList.contains('show'))&&btn.textContent==='Expand all');
  return {
    afterStart,afterManual,afterExpand,
    label:btn.textContent,
    aria:btn.getAttribute('aria-expanded'),
    open:panels().filter(p=>p.classList.contains('show')).length,
    closed:headers().filter(b=>b.getAttribute('aria-expanded')==='false'&&b.classList.contains('collapsed')).length,
    name:document.getElementById('f-name').value,
    progress:document.getElementById('core-progress-text').textContent
  };
})()`);
ok('a manual open updates the label, Expand all opens every section, and Collapse all closes them',
  toggled&&toggled.afterStart.label==='Expand all'&&toggled.afterStart.aria==='false'&&toggled.afterStart.open===0&&toggled.afterStart.headers===0
  &&toggled.afterManual.label==='Expand all'&&toggled.afterManual.aria==='false'&&toggled.afterManual.open===1&&toggled.afterManual.specs===true&&toggled.afterManual.specsAria==='true'&&toggled.afterManual.collapsed===false
  &&toggled.afterExpand.label==='Collapse all'&&toggled.afterExpand.aria==='true'&&toggled.afterExpand.open===10
  &&toggled.label==='Expand all'&&toggled.aria==='false'&&toggled.open===0&&toggled.closed===10
  &&toggled.name==='Hugh R. Sharp'&&/of 16 sections included/.test(toggled.progress||''),toggled);
ok('accordion toggles do not log console errors',(t.T.errors||[]).length===0,t.T.errors);

const pdfClosed=await ev(`(()=>{
  document.getElementById('core-download-pdf').click();
  const rep=window.__rvLastReport||{};
  const headings=(rep.sections||[]).map(s=>s.heading);
  window.__printed=false;
  const realPrint=window.print;
  window.print=function(){window.__printed=true};
  document.getElementById('core-print').click();
  window.print=realPrint;
  const host=document.getElementById('core-print-root');
  const printed=[...((host&&host.querySelectorAll('h2'))||[])].map(n=>n.textContent);
  return {
    open:[...document.querySelectorAll('#core-acc .accordion-collapse.show')].length,
    n:headings.length,
    headings,
    printed,
    printedOk:window.__printed===true,
    name:rep.vesselName
  };
})()`);
ok('Download PDF and Print still include every filled section when the accordion is collapsed',
  pdfClosed&&pdfClosed.open===0&&pdfClosed.n>=4&&pdfClosed.name==='Hugh R. Sharp'&&pdfClosed.printedOk
  &&(pdfClosed.headings||[]).includes('Identity and registry')&&(pdfClosed.headings||[]).includes('Dimensions')
  &&(pdfClosed.printed||[]).includes('Identity and registry')&&(pdfClosed.printed||[]).includes('Dimensions'),pdfClosed);

await nav('about.html',600);
await nav('operators.html?id=MV-0423#core-cruise',2000);
const oldHash=await ev(`(()=>{
  const top=document.getElementById('update-h');
  const r=top?top.getBoundingClientRect():{top:9999};
  return {gone:!document.getElementById('core-cruise')&&!document.getElementById('c-start'),top:r.top};
})()`);
ok('an old upcoming-cruise anchor lands on the form heading',oldHash&&oldHash.gone&&oldHash.top>-20&&oldHash.top<160,oldHash);

const changed=await ev(`(()=>{
  const name=document.getElementById('f-name');
  name.value='Hugh R. Sharp II';
  name.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('inc-core-identity').checked=true;
  document.getElementById('inc-core-identity').dispatchEvent(new Event('change',{bubbles:true}));
  const date=document.getElementById('f-inspection_date');
  date.value='2024-05-08';
  date.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('inc-core-refit').checked=true;
  document.getElementById('inc-core-refit').dispatchEvent(new Event('change',{bubbles:true}));
  document.getElementById('preview').click();
  const raw=(document.getElementById('change-json')||{}).textContent||'';
  let cs=null;try{cs=JSON.parse(raw)}catch(e){return {err:String(e),raw:raw.slice(0,200)}}
  const pub=JSON.stringify(cs.core_profile||{});
  return {
    changed:document.getElementById('chg-name')&&document.getElementById('chg-name').hidden===false,
    nameChange:(cs.changes||[]).find(c=>c.field==='name')||null,
    coreKeys:Object.keys(cs.core_profile||{}),
    date:(cs.core_profile||{}).inspection_date||null,
    hasPrivate:Object.prototype.hasOwnProperty.call(cs,'private'),
    hasWithheld:Object.prototype.hasOwnProperty.call(cs,'withheld'),
    status:cs.status,
    noCruise:!Object.prototype.hasOwnProperty.call(cs,'new_cruise')&&!JSON.stringify(cs).includes('funding_agency')
  };
})()`);
ok('a changed name is in the suggestion, and the inspection date is a public core field',
  changed&&changed.changed&&changed.nameChange&&changed.nameChange.publish!==false&&changed.nameChange.new==='Hugh R. Sharp II'
  &&changed.date==='2024-05-08'&&(changed.coreKeys||[]).includes('inspection_date')
  &&changed.hasPrivate===false&&changed.hasWithheld===false&&changed.status==='pending_review'&&changed.noCruise,changed);

const crean=await ev(`(()=>{
  const pick=document.getElementById('pick');
  pick.value='MV-1077';
  pick.dispatchEvent(new Event('change',{bubbles:true}));
  const labs=[...document.querySelectorAll('#cards-labs input')].map(i=>i.value);
  return {
    beam:(document.getElementById('f-beam')||{}).value,
    days:(document.getElementById('f-endurance_days')||{}).value,
    range:(document.getElementById('f-range_nm')||{}).value,
    speed:(document.getElementById('f-speed_cruise_kn')||{}).value,
    fish:labs.some(v=>/Fish lab/.test(v))
  };
})()`);
ok('Tom Crean prefills beam, endurance, range, cruise speed and a lab card from the compiled record',
  crean&&crean.beam==='14'&&crean.days==='21'&&crean.range==='8000'&&/^13(\\.0+)?$/.test(crean.speed||'')&&crean.fish,crean);

const equip=await ev(`(()=>{
  const before=document.querySelectorAll('#cards-labs .border').length;
  document.getElementById('add-labs').click();
  document.getElementById('inc-labs').checked=true;
  document.getElementById('inc-labs').dispatchEvent(new Event('change',{bubbles:true}));
  const inputs=[...document.querySelectorAll('#cards-labs input')];
  const desc=inputs.filter(i=>i.id.endsWith('-description')).pop();
  desc.value='New wet lab';
  desc.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('eq-email').value='marineops@example.edu';
  document.getElementById('eq-email').dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('preview').click();
  const raw=(document.getElementById('change-json')||{}).textContent||'';
  let cs=null;try{cs=JSON.parse(raw)}catch(e){return {err:String(e)}}
  const sub=cs.equipment_submission;
  return {
    grew:document.querySelectorAll('#cards-labs .border').length>before,
    schema:sub&&sub.schema,
    added:sub&&sub.items&&sub.items.added&&sub.items.added.map(i=>i.name),
    mail:(document.getElementById('eq-mailto')||{}).getAttribute('href')||'',
    dl:!!document.getElementById('eq-download')
  };
})()`);
ok('adding a lab still produces the equipment submission download and the ships@oceandata.org email',
  equip&&equip.grew&&equip.schema==='rv-equipment-change/1'&&(equip.added||[]).includes('New wet lab')&&equip.dl&&equip.mail.startsWith('mailto:ships@oceandata.org'),equip);

const lifting=await ev(`(()=>{
  function lastId(type,key){
    const nodes=[...document.querySelectorAll('[id^="'+type+'-"][id$="-'+key+'"]')];
    return nodes.length?nodes[nodes.length-1]:null;
  }
  document.getElementById('add-handling').click();
  const hType=lastId('handling','type');
  const hKind=lastId('handling','kind');
  const hLoc=lastId('handling','location');
  const hSwl=lastId('handling','swl_t');
  const hOut=lastId('handling','outreach_m');
  const hNote=lastId('handling','note');
  hType.value='a_frame';hType.dispatchEvent(new Event('change',{bubbles:true}));
  hKind.value='Stern A-frame';hKind.dispatchEvent(new Event('input',{bubbles:true}));
  hLoc.value='Stern';hLoc.dispatchEvent(new Event('input',{bubbles:true}));
  hSwl.value='22';hSwl.dispatchEvent(new Event('input',{bubbles:true}));
  hOut.value='n/a';hOut.dispatchEvent(new Event('input',{bubbles:true}));
  hNote.value='-';hNote.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('add-handling').click();
  const kKind=lastId('handling','kind');
  const kLoc=lastId('handling','location');
  kKind.value='overboard davit';kKind.dispatchEvent(new Event('input',{bubbles:true}));
  kLoc.value='Port';kLoc.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('add-cargo_cranes').click();
  const cDesc=lastId('cargo_cranes','description');
  const cReach=lastId('cargo_cranes','max_reach_m');
  const cSwl=lastId('cargo_cranes','swl_t');
  const cLoc=lastId('cargo_cranes','location');
  cDesc.value='Main deck crane';cDesc.dispatchEvent(new Event('input',{bubbles:true}));
  cReach.value='13';cReach.dispatchEvent(new Event('input',{bubbles:true}));
  cSwl.value='11';cSwl.dispatchEvent(new Event('input',{bubbles:true}));
  cLoc.value='starboard';cLoc.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('inc-handling').checked=true;
  document.getElementById('inc-handling').dispatchEvent(new Event('change',{bubbles:true}));
  document.getElementById('inc-cargo_cranes').checked=true;
  document.getElementById('inc-cargo_cranes').dispatchEvent(new Event('change',{bubbles:true}));
  document.getElementById('preview').click();
  const raw=(document.getElementById('change-json')||{}).textContent||'';
  let cs=null;try{cs=JSON.parse(raw)}catch(e){return {err:String(e),raw:raw.slice(0,200)}}
  const core=cs.core_profile||{};
  const rows=core.lifting_gear||[];
  const aFrame=rows.find(r=>r&&r.type==='a_frame');
  const davit=rows.find(r=>r&&r.location==='Port');
  const crane=rows.find(r=>r&&r.type==='crane');
  const handling=core.handling||[];
  const cranes=core.cargo_cranes||[];
  const blob=JSON.stringify(core);
  return {
    n:rows.length,
    aFrame,
    davit,
    crane,
    handlingKind:handling.some(r=>r.kind==='Stern A-frame')&&handling.some(r=>r.kind==='overboard davit'),
    craneKept:cranes.some(r=>r.description==='Main deck crane'&&r.max_reach_m==='13'),
    blank:/""|"-"|n\\/a/i.test(JSON.stringify(rows)),
    typeSelect:!!document.getElementById('handling-0-type'),
    dash:/\u2014|\u2013/.test(blob)
  };
})()`);
ok('handling and cargo crane cards map into lifting_gear without dropping the card inventories',
  lifting&&lifting.n>=3&&lifting.aFrame&&lifting.aFrame.location==='Stern'&&lifting.aFrame.swl_t===22&&lifting.aFrame.outreach_m===null&&lifting.aFrame.note===null
  &&lifting.davit&&lifting.davit.type===null
  &&lifting.crane&&lifting.crane.swl_t===11&&lifting.crane.outreach_m===13&&lifting.crane.location==='starboard'
  &&lifting.handlingKind&&lifting.craneKept&&lifting.blank===false&&lifting.typeSelect&&lifting.dash===false,lifting);

await shot('core_operators_1280.png',false);
const hashChange=await ev(`(async()=>{
  location.hash='#all';
  const panels=()=>[...document.querySelectorAll('#core-acc .accordion-collapse')];
  const btn=document.getElementById('core-expand-all');
  const t0=Date.now();
  while(Date.now()-t0<4000){
    if(panels().every(p=>p.classList.contains('show'))&&btn.textContent==='Collapse all')break;
    await new Promise(r=>setTimeout(r,40));
  }
  return {label:btn.textContent,open:panels().filter(p=>p.classList.contains('show')).length,n:panels().length};
})()`);
ok('changing the hash to #all opens every section',hashChange&&hashChange.label==='Collapse all'&&hashChange.open===10&&hashChange.n===10,hashChange);

const deepErrs=[];
await nav('about.html',800);
await nav('operators.html?id=MV-0423#all',2500);
deepErrs.push(...(t.T.errors||[]));
const allHash=await ev(`(()=>{
  const panels=[...document.querySelectorAll('#core-acc .accordion-collapse')];
  const btn=document.getElementById('core-expand-all');
  return {label:btn&&btn.textContent,open:panels.filter(p=>p.classList.contains('show')).length,n:panels.length,name:(document.getElementById('f-name')||{}).value};
})()`);
ok('#all starts with every section open',allHash&&allHash.label==='Collapse all'&&allHash.open===10&&allHash.n===10&&allHash.name==='Hugh R. Sharp',allHash);

await nav('operators.html?id=MV-0423&expand=all',2500);
deepErrs.push(...(t.T.errors||[]));
const allQuery=await ev(`(()=>{
  const panels=[...document.querySelectorAll('#core-acc .accordion-collapse')];
  const btn=document.getElementById('core-expand-all');
  return {label:btn&&btn.textContent,open:panels.filter(p=>p.classList.contains('show')).length,n:panels.length};
})()`);
ok('?expand=all starts with every section open',allQuery&&allQuery.label==='Collapse all'&&allQuery.open===10&&allQuery.n===10,allQuery);

await nav('operators.html?id=MV-0423#core-specs',2000);
deepErrs.push(...(t.T.errors||[]));
const specsLink=await ev(`(()=>{
  const panels=[...document.querySelectorAll('#core-acc .accordion-collapse')];
  const btn=document.getElementById('core-expand-all');
  const open=panels.filter(p=>p.classList.contains('show')).map(p=>p.id);
  return {label:btn&&btn.textContent,open,specs:!!document.getElementById('f-beam')};
})()`);
ok('a section deep link opens only that section',specsLink&&specsLink.label==='Expand all'&&specsLink.open.length===1&&specsLink.open[0]==='core-specs-panel'&&specsLink.specs,specsLink);

await nav('operators.html?id=MV-0423&expand=none',2500);
deepErrs.push(...(t.T.errors||[]));
const noneQuery=await ev(`(()=>{
  const panels=[...document.querySelectorAll('#core-acc .accordion-collapse')];
  const btn=document.getElementById('core-expand-all');
  const headers=[...document.querySelectorAll('#core-acc .accordion-button')];
  return {label:btn&&btn.textContent,open:panels.filter(p=>p.classList.contains('show')).length,closed:headers.filter(b=>b.getAttribute('aria-expanded')==='false'&&b.classList.contains('collapsed')).length};
})()`);
ok('?expand=none starts with every section closed',noneQuery&&noneQuery.label==='Expand all'&&noneQuery.open===0&&noneQuery.closed===10,noneQuery);

await nav('operators.html?id=MV-0423&expand=none#core-specs',2000);
deepErrs.push(...(t.T.errors||[]));
const noneSpecs=await ev(`(()=>{
  const panels=[...document.querySelectorAll('#core-acc .accordion-collapse')];
  const btn=document.getElementById('core-expand-all');
  const open=panels.filter(p=>p.classList.contains('show')).map(p=>p.id);
  return {label:btn&&btn.textContent,open,specs:!!document.getElementById('f-beam')};
})()`);
ok('?expand=none with a section hash opens only that section',noneSpecs&&noneSpecs.label==='Expand all'&&noneSpecs.open.length===1&&noneSpecs.open[0]==='core-specs-panel'&&noneSpecs.specs,noneSpecs);
ok('expand-all deep links do not log console errors',deepErrs.length===0,deepErrs);

await viewport(375,800,true);
await nav('operators.html?id=MV-0423',2000);
const narrow=await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
ok('operator portal reflows at 375px',typeof narrow==='number'&&narrow<=1,narrow);
await shot('core_operators_375.png',false);

await viewport(1280,900,false);
await nav('about.html',1200);
const guru=await ev(`(()=>{
  const links=[...document.querySelectorAll('a')].filter(a=>a.textContent.includes('CPU Guru LLC'));
  const title=(document.querySelector('title')||{}).textContent||'';
  return {n:links.length,hrefs:links.map(a=>a.getAttribute('href')),target:links.map(a=>a.getAttribute('target')),rel:links.map(a=>a.getAttribute('rel')),title:title.includes('CPU Guru')};
})()`);
ok('the visible CPU Guru LLC mention links to cpu-guru.com in a new tab',
  guru&&guru.n===1&&guru.hrefs.every(h=>h==='https://cpu-guru.com')&&guru.target.every(t=>t==='_blank')&&guru.rel.every(r=>/noopener/.test(r||'')&&!/noreferrer/.test(r||''))&&guru.title===false,guru);

await nav('vessel.html?id=MV-0423',2500);
const absent=await ev(`({core:!!document.getElementById('core-public'),h1:document.querySelector('h1')&&document.querySelector('h1').textContent})`);
ok('a vessel with no core object does not show a Core profile section',absent&&absent.core===false&&/Hugh R\. Sharp/.test(absent.h1||''),absent);
await shot('core_vessel_nocore_1280.png',false);

if(XBASE){
  t.close();
  const x=await start({base:XBASE,shots:SHOTS});
  await x.viewport(1280,900,false);
  await x.nav('vessel.html?id=MV-0423',2500);
  const xss=await x.ev(`(()=>{
    const host=document.getElementById('core-public');
    const text=host?host.textContent:'';
    const html=host?host.innerHTML:'';
    return {
      host:!!host,
      pwn:window.__pwn||null,
      inj:document.querySelectorAll('main img[src="x"], main script, #core-public img, #core-public [onerror]').length,
      dp:/DP-1/.test(text),
      dates:/PRIVDATE-998877/.test(text)&&/PRIVDOCK-1/.test(text)&&/PRIVDRY-1/.test(text),
      beam:/SECRETBEAM-1/.test(text),
      hidden:text.includes('SN-SHOULD-NOT-SHOW')||text.includes('hidden-person@example.com')||text.includes('condition'),
      escaped:html.includes('&lt;img')&&!html.includes('<img'),
      literal:text.includes('<img'),
      sourced:!!document.getElementById('vx-sourced-specs'),
      sourcedText:(document.getElementById('vx-sourced-specs')||{}).textContent||'',
      sourcedHtml:(document.getElementById('vx-sourced-specs')||{}).innerHTML||'',
      sourcedInj:document.querySelectorAll('#vx-sourced-specs img[src="x"], #vx-sourced-specs script, #vx-sourced-specs [onerror]').length
    };
  })()`);
  x.ok('hostile core values render as text, dates and opted-out values are shown, and serials stay off the page',
    xss&&xss.host&&!xss.pwn&&xss.inj===0&&xss.dp&&xss.dates&&xss.beam&&xss.hidden===false&&xss.escaped&&xss.literal,xss);
  x.ok('hostile sourced spec values render as text and boolean no is shown',
    xss&&xss.sourced&&xss.sourcedInj===0&&!xss.pwn
    &&xss.sourcedText.includes('<img')
    &&/no/.test(xss.sourcedText)
    &&xss.sourcedHtml.includes('&lt;img')&&!xss.sourcedHtml.includes('<img src=x'),xss);
  await x.shot('core_vessel_xss_1280.png',false);
  const fails=t.R.checks.concat(x.R.checks);
  const bad=fails.filter(c=>!c.pass);
  console.log(JSON.stringify(bad,null,1));
  console.log('CORE PROFILE SUMMARY: '+(fails.length-bad.length)+'/'+fails.length+' passed'+(bad.length?'; FAILED: '+bad.map(f=>f.name).join(' | '):''));
  x.close();
  process.exit(bad.length?1:0);
}
const fails=t.done('core profile');
t.close();
process.exit(fails?1:0);
