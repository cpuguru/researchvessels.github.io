import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Portal-only Big Kahuna example and the Core profile PDF download.
import { start } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8861/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,ok}=t;

await ev(`localStorage.removeItem('rv-core-draft:v1:DEMO-KAHUNA')`);
await nav('operators.html',2500);
const demo=await ev(`(()=>{
  const ids=['name','operator','owner','homeport','imo','cs','builder','built','mmsi','flag','status','url','len','beam','draft','displacement','gt','speed_cruise_kn','speed_max_kn','range_nm','endurance_days','endurance_limited_by','berths','crew_berths','crew','technicians','hull_type','ice_class','propulsion_type','shaft_hp','bow_thruster_type','bow_thruster_hp','stern_thruster_type','stern_thruster_hp','dp_class','rebuilt_year','rebuilt_note','rebuilt_source','inspection_date','last_overhaul','last_drydock','primary_voltage','underway_data_system','internet','van_positions','van_power','van_sea_water'];
  const values={};
  const blank=[];
  ids.forEach(id=>{
    const n=document.getElementById('f-'+id);
    values[id]=n?n.value:'';
    if(!n||!n.value)blank.push(id);
  });
  const gear={};
  ['labs','work_decks','winches','handling','cargo_cranes','instruments','science_power','comms'].forEach(type=>{
    gear[type]=[...document.querySelectorAll('#cards-'+type+' input, #cards-'+type+' select')].map(n=>n.value).join(' | ');
  });
  const note=document.getElementById('core-demo-note');
  const hint=document.querySelector('[data-core-field="name"] .rv-prefill-hint');
  const root=document.getElementById('core-root');
  return {
    pick:(document.getElementById('pick')||{}).value,
    label:(document.querySelector('#pick option[value="DEMO-KAHUNA"]')||{}).textContent,
    blank,
    values,
    gear,
    note:note?note.textContent:'',
    noteHidden:!!(note&&note.hidden),
    hint:hint?hint.textContent:'',
    hintHidden:!!(hint&&hint.hidden),
    compiled:/Prefilled from ResearchVessels.org/.test((hint||{}).textContent||''),
    sections:[...document.querySelectorAll('#core-acc .accordion-item')].map(n=>n.id),
    imoErr:(document.getElementById('imo-err')||{}).textContent||'',
    mmsiErr:(document.getElementById('mmsi-err')||{}).textContent||'',
    imoInvalid:document.getElementById('f-imo')&&document.getElementById('f-imo').classList.contains('is-invalid'),
    mmsiInvalid:document.getElementById('f-mmsi')&&document.getElementById('f-mmsi').classList.contains('is-invalid'),
    dash:/\u2014|\u2013/.test((root&&root.innerText)||''),
    liftingType:!!document.getElementById('handling-0-type')&&!!document.getElementById('cargo_cranes-0-type'),
    harper:/Harper|Seacock/i.test((root&&root.innerText)||''),
    mail:(document.getElementById('ct-email-0')||{}).value,
    person:(document.getElementById('ct-name-0')||{}).value,
    phone:(document.getElementById('ct-phone-0')||{}).value,
    mailboxes:[...document.querySelectorAll('[id^="ct-email-"]')].map(n=>n.value),
    scf:(document.getElementById('scf-link')||{}).getAttribute('href')
  };
})()`);
ok('operators.html with no id opens the fictitious Big Kahuna example',
  demo&&demo.pick==='DEMO-KAHUNA'&&demo.label==='Big Kahuna (fictitious example)'
  &&demo.values&&demo.values.name==='Big Kahuna (fictitious)'&&demo.values.len==='45.11'&&demo.values.gt==='498'
  &&demo.values.speed_cruise_kn==='10.5'&&demo.values.berths==='14'&&demo.values.shaft_hp==='1700'
  &&demo.values.inspection_date==='2026-03-18'&&demo.values.imo==='0000000'&&demo.values.mmsi==='000000000'
  &&demo.values.url==='https://example.org/big-kahuna'&&demo.values.ice_class==='None'&&demo.values.dp_class==='IMO DP Equipment Class 1'
  &&demo.values.stern_thruster_type==='none'&&demo.values.stern_thruster_hp===''
  &&demo.blank.length===1&&demo.blank[0]==='stern_thruster_hp'
  &&/example\.org\/big-kahuna\/refit/.test(demo.values.rebuilt_source||'')
  &&demo.noteHidden===false&&/fictitious ship/.test(demo.note||'')
  &&demo.hint==='Example value from the fictitious ship Big Kahuna.'&&demo.hintHidden===false&&demo.compiled===false
  &&demo.sections&&demo.sections.length===10
  &&demo.imoErr===''&&demo.mmsiErr===''&&demo.imoInvalid===false&&demo.mmsiInvalid===false
  &&demo.dash===false&&demo.harper===false&&demo.scf==='https://scf.researchvessels.org',demo);
ok('demo equipment cards include the added science systems and every card group',
  demo&&/Main lab/.test(demo.gear.labs)&&/39/.test(demo.gear.labs)
  &&/Micro-g LaCoste/.test(demo.gear.instruments)&&/Air-Sea II/.test(demo.gear.instruments)
  &&/Marine Magnetics/.test(demo.gear.instruments)&&/SeaSPY2/.test(demo.gear.instruments)
  &&/Sonardyne/.test(demo.gear.instruments)&&/Mini-Ranger 2/.test(demo.gear.instruments)
  &&/Applied Acoustics/.test(demo.gear.instruments)&&/Dura-Spark 400/.test(demo.gear.instruments)
  &&/Geometrics/.test(demo.gear.instruments)&&/GeoEel/.test(demo.gear.instruments)
  &&/Kongsberg/.test(demo.gear.instruments)&&/K-Pos DP-11/.test(demo.gear.instruments)
  &&/IMO DP Equipment Class 1/.test(demo.gear.instruments)
  &&!/Kahuna Demo Instruments/.test(demo.gear.instruments)
  &&demo.gear.work_decks&&demo.gear.winches&&demo.gear.handling&&demo.gear.cargo_cranes
  &&demo.gear.science_power&&demo.gear.comms&&demo.liftingType
  &&demo.mail==='marine-ops@example.org'&&demo.person==='Casey Example'&&demo.phone==='555-0101'
  &&demo.mailboxes.includes('scheduling@example.org')&&demo.mailboxes.includes('science-support@example.org')&&demo.mailboxes.includes('info@example.org'),demo);

const pdf=await ev(`(()=>{
  function Fake(){}
  Fake.prototype.autoTable=function(){this.lastAutoTable={finalY:220}};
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
  document.getElementById('core-download-pdf').click();
  const rep=window.__rvLastReport||{};
  const blob=JSON.stringify(rep);
  return {
    saved:window.__savedPdf,
    isDemo:rep.isDemo,
    footer:rep.footer,
    notice:rep.notice||'',
    len:(rep.sections||[]).some(s=>(s.rows||[]).some(r=>r.value==='45.11')),
    grav:/Gravimeter/.test(blob),
    mail:/marine-ops@example.org/.test(blob),
    guru:/CPU Guru|cpu-guru\\.com/i.test(blob),
    dash:/\\u2014|\\u2013/.test(blob),
    lift:(rep.equipment||[]).some(g=>g.heading==='Lifting gear')
  };
})()`);
ok('demo PDF download includes the fictitious notice, Kahuna specs, and the site footer',
  pdf&&pdf.saved==='big-kahuna-fictitious-core-profile.pdf'&&pdf.isDemo===true&&pdf.len&&pdf.grav&&pdf.mail
  &&/fictitious/.test(pdf.notice||'')&&pdf.footer==='A feature of ResearchVessels.org'&&pdf.guru===false&&pdf.dash===false&&pdf.lift,pdf);

const drafted=await ev(`(()=>{
  const name=document.getElementById('f-name');
  name.value='Draft Name Kept';
  name.dispatchEvent(new Event('input',{bubbles:true}));
  const save=[...document.querySelectorAll('button')].find(b=>b.textContent==='Save this section on this computer');
  save.click();
  return {len:(document.getElementById('f-len')||{}).value,status:(document.getElementById('core-status')||{}).textContent};
})()`);
await nav('operators.html',2000);
const restored=await ev(`(()=>({
  name:(document.getElementById('f-name')||{}).value,
  len:(document.getElementById('f-len')||{}).value,
  pick:(document.getElementById('pick')||{}).value
}))()`);
ok('a saved Big Kahuna draft is restored and is not replaced by the example',
  drafted&&/Saved in this browser/.test(drafted.status||'')&&restored&&restored.pick==='DEMO-KAHUNA'
  &&restored.name==='Draft Name Kept'&&restored.len==='45.11',{drafted,restored});
const cleared=await ev(`(()=>{
  document.getElementById('core-clear-draft').click();
  return {
    name:(document.getElementById('f-name')||{}).value,
    len:(document.getElementById('f-len')||{}).value,
    dp:(document.getElementById('f-dp_class')||{}).value
  };
})()`);
ok('clearing the browser copy brings the example values back',
  cleared&&cleared.name==='Big Kahuna (fictitious)'&&cleared.len==='45.11'&&cleared.dp==='IMO DP Equipment Class 1',cleared);

await nav('operators.html?expand=all',2000);
const expanded=await ev(`(()=>{
  const panels=[...document.querySelectorAll('#core-acc .accordion-collapse')];
  return {label:(document.getElementById('core-expand-all')||{}).textContent,open:panels.filter(p=>p.classList.contains('show')).length,name:(document.getElementById('f-name')||{}).value};
})()`);
ok('expand=all still opens every section on the demo vessel',
  expanded&&expanded.label==='Collapse all'&&expanded.open===10&&expanded.name==='Big Kahuna (fictitious)',expanded);

const sharp=await ev(`(()=>{
  const pick=document.getElementById('pick');
  pick.value='MV-0423';
  pick.dispatchEvent(new Event('change',{bubbles:true}));
  const note=document.getElementById('core-demo-note');
  const hint=document.querySelector('[data-core-field="name"] .rv-prefill-hint');
  return {
    name:(document.getElementById('f-name')||{}).value,
    imo:(document.getElementById('f-imo')||{}).value,
    speed:(document.getElementById('f-speed_max_kn')||{}).value,
    draft:(document.getElementById('f-draft')||{}).value,
    len:(document.getElementById('f-len')||{}).value,
    ice:(document.getElementById('f-ice_class')||{}).value,
    noteHidden:!!(note&&note.hidden),
    hint:hint?hint.textContent:'',
    kahuna:/Big Kahuna|45\\.11|example\\.org\\/big-kahuna/.test(document.getElementById('core-root').innerText||'')
  };
})()`);
ok('Hugh R. Sharp is unchanged and does not show the demo banner or demo values',
  sharp&&sharp.name==='Hugh R. Sharp'&&sharp.imo==='9388443'&&sharp.speed==='12.1'&&sharp.draft==='2.7'
  &&sharp.len!=='45.11'&&sharp.ice===''&&sharp.noteHidden===true
  &&sharp.hint==='Prefilled from ResearchVessels.org, compiled.'&&sharp.kahuna===false,sharp);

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
    fish:labs.some(v=>/Fish lab/.test(v)),
    noteHidden:!!(document.getElementById('core-demo-note')||{}).hidden
  };
})()`);
ok('Tom Crean still prefills beam, endurance, range, cruise speed, and a lab card',
  crean&&crean.beam==='14'&&crean.days==='21'&&crean.range==='8000'&&/^13(\\.0+)?$/.test(crean.speed||'')&&crean.fish&&crean.noteHidden===true,crean);
ok('demo page does not log console errors',(t.T.errors||[]).length===0,t.T.errors);

const fails=t.done('core profile demo');
t.close();
process.exit(fails?1:0);
