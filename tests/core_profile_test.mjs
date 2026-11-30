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
    privLabel:(document.querySelector('[data-core-field="inspection_date"]')||{}).innerText||'',
    holdPriv:!!document.getElementById('hold-inspection_date'),
    holdDisabled:document.getElementById('hold-inspection_date')&&document.getElementById('hold-inspection_date').disabled,
    progress:(document.getElementById('core-progress-text')||{}).textContent,
    mmsi:!!document.getElementById('f-mmsi'),
    cruise:!!document.getElementById('c-start')||!!document.getElementById('core-cruise')||/Upcoming cruise|Departure port|Funding agency/.test(document.getElementById('core-root').innerText||''),
    contacts:!!document.getElementById('eq-add-contact'),
    eq:!!document.getElementById('eq-editor'),
    specs:!!document.getElementById('core-specs')
  };
})()`);
ok('portal prefills Hugh R. Sharp from the registry, including compiled max speed and draft',
  ready&&ready.name==='Hugh R. Sharp'&&ready.imo==='9388443'&&ready.speed==='12.1'&&ready.draft==='2.7'&&ready.status==='active'&&/udel\.edu/.test(ready.url||'')&&/vesselconnect/i.test(ready.urlAlso||''),ready);
ok('one Update a vessel form holds specs and equipment; the old equipment heading is gone',
  ready&&ready.sections.includes('eq-editor')&&ready.sections.includes('core-specs')&&ready.sections.includes('core-contacts')&&!ready.sections.includes('core-cruise')
  &&!ready.oldHeading.some(h=>/On-board equipment and specs/.test(h))&&ready.mmsi&&ready.cruise===false&&ready.contacts&&ready.eq&&ready.specs,ready);
ok('SCF survey is linked, private dates say kept private, and the form copy has no em dash',
  ready&&ready.scf==='https://scf.researchvessels.org'&&!ready.scfTarget&&/Kept private/.test(ready.privLabel)&&ready.holdPriv&&ready.holdDisabled&&/of 16 sections included/.test(ready.progress||'')&&ready.dash===false,ready);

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
  document.getElementById('hold-name').checked=true;
  document.getElementById('hold-name').dispatchEvent(new Event('change',{bubbles:true}));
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
    priv:cs.private||null,
    withheld:(cs.withheld||[]).map(w=>w.field||w.reason),
    leaked:pub.includes('2024-05-08')||pub.includes('inspection_date'),
    status:cs.status,
    noCruise:!Object.prototype.hasOwnProperty.call(cs,'new_cruise')&&!JSON.stringify(cs).includes('funding_agency')
  };
})()`);
ok('a changed name is marked, withheld from the public profile, and the inspection date stays private',
  changed&&changed.changed&&changed.nameChange&&changed.nameChange.publish===false&&changed.nameChange.new==='Hugh R. Sharp II'
  &&changed.priv&&changed.priv.inspection_date==='2024-05-08'&&!changed.leaked
  &&!(changed.coreKeys||[]).includes('inspection_date')&&changed.status==='pending_review'
  &&(changed.withheld||[]).includes('name')&&changed.noCruise,changed);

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

await shot('core_operators_1280.png',false);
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
ok('both visible CPU Guru LLC mentions link to cpu-guru.com in a new tab',
  guru&&guru.n===2&&guru.hrefs.every(h=>h==='https://cpu-guru.com')&&guru.target.every(t=>t==='_blank')&&guru.rel.every(r=>/noopener/.test(r||'')&&!/noreferrer/.test(r||''))&&guru.title===false,guru);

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
      secret:text.includes('SECRETBEAM-1')||text.includes('PRIVDATE-998877')||text.includes('PRIVDOCK-1')||text.includes('PRIVDRY-1')||text.includes('SN-SHOULD-NOT-SHOW')||text.includes('hidden-person@example.com')||text.includes('condition'),
      escaped:html.includes('&lt;img')&&!html.includes('<img'),
      literal:text.includes('<img')
    };
  })()`);
  x.ok('hostile core values render as text, and private or opted-out fields stay off the page',
    xss&&xss.host&&!xss.pwn&&xss.inj===0&&xss.dp&&xss.secret===false&&xss.escaped&&xss.literal,xss);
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
