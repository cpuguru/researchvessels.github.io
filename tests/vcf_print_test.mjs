import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
import fs from 'node:fs';
import { start, sleep, waitEv } from './lib.mjs';
const SITE=__ROOT;
const BASE=process.env.BASE||'http://127.0.0.1:8821/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const DASH=/\u2013|\u2014/;
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,ok,send,shot,viewport}=t;

const vcfSrc=fs.readFileSync(SITE+'assets/vcf.js','utf8');
const css=fs.readFileSync(SITE+'assets/style.css','utf8');
const core=fs.readFileSync(SITE+'assets/core_profile.js','utf8');
const printFn=core.slice(core.indexOf('function printVesselReport'),core.indexOf('window.RV_CORE='));
ok('vcf.js has no em or en dash and no innerHTML',!DASH.test(vcfSrc)&&!/innerHTML|insertAdjacentHTML/.test(vcfSrc)&&/Choose one/.test(vcfSrc));
ok('portal print hide and the report apply only with body.core-printing',
  /body\.core-printing > \*:not\(#core-print-root\)/.test(css)
  &&/body\.core-printing #core-print-root\{display:block !important/.test(css)
  &&!/body > \*:not\(#core-print-root\)/.test(css));
ok('portal print sets core-printing before window.print and clears it on afterprint',
  /classList\.add\('core-printing'\)/.test(printFn)&&/addEventListener\('afterprint'/.test(printFn)&&/classList\.remove\('core-printing'\)/.test(printFn)&&!/innerHTML|insertAdjacentHTML/.test(printFn));

const SHOWN=`function shown(el){
  if(!el)return false;
  for(let n=el;n&&n.nodeType===1;n=n.parentElement){
    const s=getComputedStyle(n);
    if(s.display==='none'||s.visibility==='hidden')return false;
  }
  return true;
}`;

await nav('vehicle_condition_form.html',1800);
const formReady=await waitEv(t,`document.getElementById('f-vclass')?document.getElementById('f-vclass').options.length:null`);
const blanks=await ev(`([...document.querySelectorAll('select option[value=""]')].map(o=>o.textContent))`);
ok('dropdown placeholders say Choose one',formReady>1&&Array.isArray(blanks)&&blanks.length>=4&&blanks.every(x=>x==='Choose one'),blanks);

await nav('vehicle_condition_form.html?platform=whoi-sentry',1800);
const depth=await waitEv(t,`(()=>{
  const el=document.getElementById('f-ph_depth');
  const p=window.RVP&&RVP.find('whoi-sentry');
  if(!el||!p||!el.value)return null;
  const want=(6000).toLocaleString(undefined,{maximumFractionDigits:4});
  const label=document.querySelector('label[for="f-ph_depth"]');
  return {v:el.value,want,raw:RVP.depthOf(p),label:label?label.textContent:''};
})()`);
ok('Sentry rated depth is the number only under the (m) label',
  depth&&depth.v===depth.want&&depth.raw===depth.want+' m'&&!/[A-Za-z]/.test(depth.v)&&/\(m\)/.test(depth.label||''),depth);

await nav('vehicle_condition_form.html?platform=whoi-remus-6000',1800);
const range=await waitEv(t,`(()=>{
  const el=document.getElementById('f-ph_depth');
  if(!el||!el.value)return null;
  const a=(25).toLocaleString(undefined,{maximumFractionDigits:4});
  const b=(6000).toLocaleString(undefined,{maximumFractionDigits:4});
  return {v:el.value,want:a+' to '+b,pid:document.getElementById('vcf-form').getAttribute('data-platform')};
})()`);
ok('a depth range is filled as numbers only, without the unit',
  range&&range.pid==='whoi-remus-6000'&&range.v===range.want&&!DASH.test(range.v)&&!/\bm\b/.test(range.v),range);

await nav('vehicle_condition_form.html?platform=imos-sots-sofs',1800);
const moor=await waitEv(t,`(()=>{
  const form=document.getElementById('vcf-form');
  const note=document.getElementById('vcf-note');
  if(!form||!note)return null;
  return {name:(document.getElementById('f-vname')||{}).value||'',pid:form.getAttribute('data-platform'),note:note.textContent||'',hidden:note.hidden,picked:RV_VCF.searchVehicles('sofs').some(p=>p.platform_id==='imos-sots-sofs')};
})()`);
ok('?platform= for a mooring leaves the form blank, the same exclusion as the picker',
  moor&&moor.name===''&&!moor.pid&&moor.hidden===false&&/mooring/.test(moor.note)&&/blank/.test(moor.note)&&moor.picked===false&&t.T.errors.length===0,moor);

await nav('vehicle_condition_form.html?platform=whoi-alvin',1800);
const crew=await waitEv(t,`(()=>{
  const form=document.getElementById('vcf-form');
  const note=document.getElementById('vcf-note');
  if(!form||!note)return null;
  const opts=[...document.querySelectorAll('#f-vclass option')].map(o=>o.value);
  return {name:(document.getElementById('f-vname')||{}).value||'',pid:form.getAttribute('data-platform'),note:note.textContent||'',hidden:note.hidden,opts,hov:RV_VCF.crewedVehicle(RVP.find('whoi-alvin')),picked:RV_VCF.searchVehicles('alvin').some(p=>p.platform_id==='whoi-alvin')};
})()`);
ok('?platform= for a crewed HOV leaves the form blank, the same way a mooring does, and HOV is not a class option',
  crew&&crew.name===''&&!crew.pid&&crew.hidden===false&&/crewed/.test(crew.note)&&/blank/.test(crew.note)&&crew.hov===true&&crew.picked===false&&!crew.opts.includes('HOV')&&crew.opts.includes('glider')&&t.T.errors.length===0,crew);

const mail=await ev(`(()=>{
  const items=[];
  for(let i=0;i<80;i++)items.push({id:'x'+i,label:'Pressure housing seal '+i+' remains intact after inspection',status:'def',note:'note-'+i+'-end'});
  const d={header:{vname:'Probe',vclass:'AUV',operator:'Lab',insp_date:'2026-01-02',inspector:'Ada'},sections:[{id:'hull',title:'Hull and pressure housing',items}],sensors:[],sensor_notes:''};
  const href=RV_VCF.mailtoHref(d);
  const body=decodeURIComponent((href.split('&body=')[1]||''));
  const close='(The full form is a JSON file; attach it if you download it.)';
  const cut='(list cut short; see the JSON file)';
  const defLines=body.split('\\n').filter(l=>l.startsWith('- '));
  const shortHref=RV_VCF.mailtoHref({header:{vname:'Short'},sections:[{id:'hull',title:'Hull',items:[{id:'a',label:'Hull ok',status:'ok',note:''}]}],sensors:[]});
  const shortBody=decodeURIComponent((shortHref.split('&body=')[1]||''));
  const sug=RV_VCF.suggestionMailto({name:'Boat',type:'AUV',manufacturer:'Maker',model:'M1',operator:'Lab',source_url:'',notes:('alpha ').repeat(400)});
  const sugBody=decodeURIComponent((sug.split('&body=')[1]||''));
  const sugClose='Nothing is sent unless you send this e-mail yourself. The vehicle is not added to the site until it is reviewed.';
  const fullNotes='Notes: '+('alpha ').repeat(400);
  const sugNotes=(sugBody.split('\\n').find(l=>l.startsWith('Notes:'))||'');
  return {
    len:href.length,ends:body.endsWith(close),cut:body.includes(cut),
    cutBefore:body.indexOf(cut)>=0&&body.indexOf(cut)<body.lastIndexOf(close),
    whole:defLines.length>0&&defLines.every(l=>/-end\\)$/.test(l)),
    shortLen:shortHref.length,shortCut:shortBody.includes(cut),shortEnds:shortBody.endsWith(close),
    sugLen:sug.length,sugEnds:sugBody.endsWith(sugClose),sugCut:sugBody.includes(cut),
    sugWhole:sugNotes===''||sugNotes===fullNotes
  };
})()`);
ok('a long condition mailto stays within 1900 characters, cuts on a whole line, and keeps the JSON closing line',
  mail&&mail.len<=1900&&mail.len>200&&mail.ends&&mail.cut&&mail.cutBefore&&mail.whole,mail);
ok('a short condition mailto keeps the JSON closing line and is not marked as cut',
  mail&&mail.shortLen<=1900&&mail.shortEnds&&mail.shortCut===false,mail);
ok('a long suggestion mailto stays within 1900 characters and keeps its closing line',
  mail&&mail.sugLen<=1900&&mail.sugEnds&&mail.sugCut&&mail.sugWhole,mail);

await nav('vehicle_condition_form.html',1600);
await viewport(1280,900,false);
const ready=await waitEv(t,`document.getElementById('vcf-add-sensor')?1:null`);
ok('the form is ready for the layout checks',ready===1);
const cleanLeave=await ev(`(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented})()`);
ok('a fresh form does not ask before leaving',cleanLeave===false);
const filled=await ev(`(()=>{
  const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};
  set('f-cruise_id','AT50-12');
  set('f-hours_since_service','40');
  set('f-bat_wh','2500');
  const boxes=[...document.querySelectorAll('#f-comm_types input[type="checkbox"]')];
  boxes.forEach(b=>{if(b.checked)b.click()});
  boxes.filter(b=>b.value==='Iridium'||b.value==='Wi-Fi').forEach(b=>b.click());
  document.getElementById('vcf-add-sensor').click();
  const kind=document.querySelector('#vcf-sensors input[data-k="kind"]');
  kind.value='CTD';kind.dispatchEvent(new Event('input',{bubbles:true}));
  const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);
  const dup=ids.filter((id,i)=>ids.indexOf(id)!==i);
  const req=id=>{const el=document.getElementById(id);const lab=document.querySelector('label[for="'+id+'"]');return {req:!!el.required,aria:el.getAttribute('aria-required'),star:lab&&lab.querySelector('[aria-hidden="true"]')&&lab.querySelector('[aria-hidden="true"]').textContent,hid:lab&&lab.querySelector('.visually-hidden')&&lab.querySelector('.visually-hidden').textContent}};
  const d=RV_VCF.collect();
  const comm=d.sections.find(s=>s.id==='comms').fields.find(f=>f.id==='comm_types');
  const hrs=d.sections.find(s=>s.id==='hull').fields.find(f=>f.id==='hours_since_service');
  const wh=d.sections.find(s=>s.id==='power').fields.find(f=>f.id==='bat_wh');
  const sum=RV_VCF.summaryText(d);
  const mail=RV_VCF.mailtoHref(d);
  const body=decodeURIComponent((mail.split('&body=')[1]||''));
  const checks=document.getElementById('f-comm_types');
  return {
    dup,note:document.getElementById('vcf-req-note').textContent,
    vname:req('f-vname'),vclass:req('f-vclass'),cruiseReq:document.getElementById('f-cruise_id').required,
    hoursType:document.getElementById('f-hours_since_service').type,batType:document.getElementById('f-bat_wh').type,
    role:checks.getAttribute('role'),nChecks:boxes.length,select:!!document.querySelector('select#f-comm_types'),
    comm,hrs,wh,cruise:d.header.cruise_id,sum,body,
    sens:document.querySelectorAll('#vcf-sensors input').length,
    title:document.title,h1:document.querySelector('h1').textContent
  };
})()`);
ok('required labels show an asterisk and a hidden required word, with required set on the control',
  filled&&filled.note==='* required'&&filled.vname.req&&filled.vname.aria==='true'&&filled.vname.star==='*'&&filled.vname.hid===' required'
  &&filled.vclass.req&&filled.vclass.aria==='true'&&filled.cruiseReq===false,filled&&{note:filled.note,vname:filled.vname,vclass:filled.vclass});
ok('Links fitted is a checkbox group, and summary, mailto and JSON list every selected link',
  filled&&filled.role==='group'&&filled.nChecks>=2&&filled.select===false&&Array.isArray(filled.comm.value)
  &&filled.comm.value.includes('Iridium')&&filled.comm.value.includes('Wi-Fi')&&filled.comm.value.length===2
  &&filled.sum.includes('Links fitted: Iridium, Wi-Fi')&&filled.body.includes('Links fitted: Iridium, Wi-Fi'),filled&&{comm:filled.comm,sum:filled.sum});
ok('hours since last service, battery capacity and cruise ID are in the summary, mailto and JSON',
  filled&&filled.hoursType==='number'&&filled.batType==='number'&&filled.hrs.value==='40'&&filled.wh.value==='2500'&&filled.cruise==='AT50-12'
  &&filled.sum.includes('Hours since last service: 40 h')&&filled.sum.includes('Battery capacity: 2500 Wh')&&filled.sum.includes('Cruise ID: AT50-12')
  &&filled.body.includes('Hours since last service: 40 h')&&filled.body.includes('Battery capacity: 2500 Wh')&&filled.body.includes('Cruise ID: AT50-12'),filled&&{hrs:filled.hrs,wh:filled.wh,cruise:filled.cruise});
ok('the form name has no (draft) in the title or h1',filled&&!filled.title.includes('(draft)')&&!/draft/i.test(filled.h1)&&!filled.sum.includes('(draft'),filled&&{title:filled.title,h1:filled.h1});
ok('sensor inputs are not duplicated',filled&&filled.sens===6&&filled.dup.length===0,filled&&{sens:filled.sens,dup:filled.dup});

const desk=await ev(`(()=>{
  const tr=document.querySelector('#vcf-sensors tr.vcf-sensor');
  const thead=document.querySelector('.vcf-sensors thead');
  const lab=document.querySelector('.vcf-sensor-labtext');
  const inp=tr.querySelector('input');
  const ls=getComputedStyle(lab),ts=getComputedStyle(tr),hs=getComputedStyle(thead);
  return {tr:ts.display,thead:hs.display,labPos:ls.position,labW:ls.width,inpW:inp.getBoundingClientRect().width,text:lab.textContent};
})()`);
ok('desktop keeps the sensor table and hides the stacked labels',
  desk&&desk.tr==='table-row'&&desk.thead!=='none'&&desk.labPos==='absolute'&&parseFloat(desk.labW)<=2&&desk.text==='Kind',desk);
await shot('vcf_desktop_form.png',true);

await viewport(390,844,true);
await sleep(200);
const phone=await ev(`(()=>{
  const tr=document.querySelector('#vcf-sensors tr.vcf-sensor');
  const thead=document.querySelector('.vcf-sensors thead');
  const lab=document.querySelector('.vcf-sensor-labtext');
  const inp=tr.querySelector('input');
  const row=tr.getBoundingClientRect();
  const box=inp.getBoundingClientRect();
  document.documentElement.setAttribute('data-bs-theme','dark');
  const dark=getComputedStyle(tr).backgroundColor;
  document.documentElement.setAttribute('data-bs-theme','light');
  const light=getComputedStyle(tr).backgroundColor;
  const labels=[...document.querySelectorAll('#vcf-sensors .vcf-sensor-labtext')].map(e=>e.textContent);
  return {tr:getComputedStyle(tr).display,thead:getComputedStyle(thead).display,lab:getComputedStyle(lab).display,text:lab.textContent,labels,rowW:row.width,inpW:box.width,dark,light};
})()`);
ok('below the small breakpoint each sensor row is a full-width card with its labels',
  phone&&phone.tr==='block'&&phone.thead==='none'&&phone.lab==='block'&&phone.labels[0]==='Kind'&&phone.labels.includes('Maker')&&phone.labels.includes('Model')
  &&phone.inpW>phone.rowW*0.85&&phone.dark!==phone.light&&phone.dark!=='rgb(255, 255, 255)',phone);
await shot('vcf_phone_390.png',true);
await viewport(1280,900,false);

const imported=await ev(`(()=>{
  RV_VCF.applyImported({sections:[{id:'comms',fields:[{id:'comm_types',value:'Iridium'}]}]});
  const one=[...document.querySelectorAll('#f-comm_types input:checked')].map(i=>i.value);
  RV_VCF.applyImported({sections:[{id:'comms',fields:[{id:'comm_types',value:['Cellular','Acoustic modem']}]}]});
  const many=[...document.querySelectorAll('#f-comm_types input:checked')].map(i=>i.value);
  return {one,many};
})()`);
ok('older JSON with a single Links fitted value still checks that one box, and a list checks each value',
  imported&&imported.one.length===1&&imported.one[0]==='Iridium'&&imported.many.includes('Cellular')&&imported.many.includes('Acoustic modem')&&imported.many.length===2,imported);

await ev(`(()=>{
  const boxes=[...document.querySelectorAll('#f-comm_types input')];
  boxes.forEach(b=>{if(b.checked!==(b.value==='Iridium'||b.value==='Wi-Fi'))b.click()});
  return 1;
})()`);
await sleep(200);
const lines=await ev(`document.getElementById('vcf-print-lines').textContent`);
ok('the print block lists every selected link and the optional fields',
  /Links fitted: Iridium, Wi-Fi/.test(lines)&&/Hours since last service: 40 h/.test(lines)&&/Battery capacity: 2500 Wh/.test(lines)&&/Cruise ID: AT50-12/.test(lines),lines);

const leave=await ev(`(async()=>{
  const ask=()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented};
  const set=v=>{const e=document.getElementById('f-inspector');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};
  const dirty=ask();
  window.__blob=null;const o=URL.createObjectURL;URL.createObjectURL=b=>{window.__blob=b;return o.call(URL,b)};
  document.getElementById('vcf-json').click();
  const afterExport=ask();
  set('Ada');
  document.getElementById('vcf-mail').addEventListener('click',e=>e.preventDefault(),true);
  document.getElementById('vcf-mail').click();
  const afterSend=ask();
  set('Ada');
  document.getElementById('vcf-reset').click();
  const afterReset=ask();
  const jj=window.__blob?JSON.parse(await window.__blob.text()):null;
  const comm=jj&&jj.sections.find(s=>s.id==='comms').fields.find(f=>f.id==='comm_types').value;
  return {dirty,afterExport,afterSend,afterReset,comm,hrs:jj&&jj.sections.find(s=>s.id==='hull').fields.find(f=>f.id==='hours_since_service').value,wh:jj&&jj.sections.find(s=>s.id==='power').fields.find(f=>f.id==='bat_wh').value,cruise:jj&&jj.header.cruise_id};
})()`);
ok('a leave-page prompt starts only after an edit and clears after export, send or reset',
  leave&&leave.dirty===true&&leave.afterExport===false&&leave.afterSend===false&&leave.afterReset===false
  &&leave.comm&&leave.comm.includes('Iridium')&&leave.comm.includes('Wi-Fi')&&leave.hrs==='40'&&leave.wh==='2500'&&leave.cruise==='AT50-12',leave);

const copied=await ev(`(async()=>{
  const btn=document.getElementById('vcf-copy');
  const msg=()=>document.getElementById('vcf-copy-msg').textContent;
  const ta=()=>document.getElementById('vcf-copy-text');
  const box=()=>document.getElementById('vcf-copy-fallback');
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});
  btn.click();
  const missing={hidden:box().hidden,msg:msg(),start:ta().selectionStart,end:ta().selectionEnd,len:ta().value.length,ro:ta().readOnly,has:ta().value.includes('Uncrewed Vehicle Condition Form')};
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText(){return Promise.reject(new Error('denied'))}}});
  btn.click();
  await Promise.resolve();await Promise.resolve();await Promise.resolve();
  const rejected={hidden:box().hidden,msg:msg(),start:ta().selectionStart,end:ta().selectionEnd};
  let wrote='';
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText(s){wrote=s;return Promise.resolve()}}});
  btn.click();
  await Promise.resolve();await Promise.resolve();await Promise.resolve();
  return {missing,rejected,wrote:wrote.includes('Uncrewed Vehicle Condition Form'),hidden:box().hidden,msg:msg()};
})()`);
ok('copy falls back to a selected read-only summary when the clipboard is missing or rejects',
  copied&&copied.missing.hidden===false&&copied.missing.msg==='Press Ctrl+C or long-press to copy.'&&copied.missing.ro===true
  &&copied.missing.start===0&&copied.missing.end===copied.missing.len&&copied.missing.has
  &&copied.rejected.hidden===false&&copied.rejected.msg==='Press Ctrl+C or long-press to copy.'
  &&copied.rejected.start===0&&copied.rejected.end>0&&copied.wrote===true&&copied.hidden===true,copied);

await send('Emulation.setEmulatedMedia',{media:'print'});
await sleep(100);
const sign=await ev(`(()=>{
  const el=document.querySelector('.vcf-print-sign');
  const lines=document.getElementById('vcf-print-lines');
  return {sign:getComputedStyle(el).display,text:el.textContent,lines:getComputedStyle(lines).display,screen:false};
})()`);
await send('Emulation.setEmulatedMedia',{media:''});
await sleep(50);
const signScreen=await ev(`getComputedStyle(document.querySelector('.vcf-print-sign')).display`);
ok('the signature block is print-only and names Name, Signature and Date',
  sign&&sign.sign==='block'&&sign.lines==='block'&&/Name/.test(sign.text)&&/Signature/.test(sign.text)&&/Date/.test(sign.text)&&signScreen==='none',{sign,signScreen});

const pages=fs.readFileSync(SITE+'guide.html','utf8')+fs.readFileSync(SITE+'platform.html','utf8')+fs.readFileSync(SITE+'assets/app.js','utf8');
ok('guide, platform and nav text do not name the form with (draft)',!/Uncrewed Vehicle Condition Form \(draft\)/.test(pages)&&!/A draft, printable/.test(pages)&&!/\(draft\)\. A printable checklist/.test(pages));

await nav('vehicle_condition_form.html',1500);
await viewport(1280,900,false);

await send('Emulation.setEmulatedMedia',{media:'print'});
await sleep(150);
const vcfPrint=await ev(`(()=>{
  ${SHOWN}
  const h1=document.querySelector('main h1');
  const form=document.getElementById('vcf-form');
  const nav=document.querySelector('.navbar');
  window.__printed=0;
  window.print=function(){window.__printed=1;window.__printing=document.body.classList.contains('core-printing')};
  document.getElementById('vcf-print').click();
  return {
    h1:shown(h1),
    title:h1?h1.textContent:'',
    form:shown(form),
    name:shown(document.getElementById('f-vname')),
    section:shown(document.querySelector('.vcf-section')),
    navHidden:!!nav&&getComputedStyle(nav).display==='none',
    printing:document.body.classList.contains('core-printing'),
    printed:window.__printed,
    during:window.__printing
  };
})()`);
ok('print media shows the Vehicle Condition Form, including after its Print button',
  vcfPrint&&vcfPrint.h1&&/Uncrewed Vehicle Condition Form/.test(vcfPrint.title)&&vcfPrint.form&&vcfPrint.name&&vcfPrint.section&&vcfPrint.navHidden&&vcfPrint.printing===false&&vcfPrint.printed===1&&vcfPrint.during===false,vcfPrint);

await nav('operators.html?id=MV-0423',2000);
const ship=await waitEv(t,`(()=>{const n=document.getElementById('f-name');const b=document.getElementById('core-print');if(!n||!n.value||!b)return null;return n.value})()`);
const before=await ev(`(()=>{
  ${SHOWN}
  const h1=document.querySelector('main h1');
  return {h1:shown(h1),title:h1?h1.textContent:'',main:shown(document.querySelector('main')),printing:document.body.classList.contains('core-printing')};
})()`);
ok('the Operators portal page stays visible in print media before its own print',
  ship&&/Hugh R\. Sharp/.test(ship)&&before&&before.h1&&/Correct or update a ship's record/.test(before.title)&&before.main&&before.printing===false,{ship,before});

const portal=await ev(`(()=>{
  ${SHOWN}
  window.print=function(){
    const host=document.getElementById('core-print-root');
    window.__snap={
      cls:document.body.classList.contains('core-printing'),
      main:shown(document.querySelector('main')),
      root:shown(host),
      text:host?host.textContent:''
    };
  };
  document.getElementById('core-print').click();
  const during=window.__snap;
  const held=document.body.classList.contains('core-printing');
  window.dispatchEvent(new Event('afterprint'));
  const host=document.getElementById('core-print-root');
  return {
    during,held,
    after:document.body.classList.contains('core-printing'),
    mainAfter:shown(document.querySelector('main')),
    rootShownAfter:shown(host),
    rootAfter:host?host.textContent:''
  };
})()`);
ok('Operators portal print shows the report and hides the page only while core-printing is set',
  portal&&portal.during&&portal.during.cls&&portal.during.root&&portal.during.main===false
  &&/Hugh R\. Sharp/.test(portal.during.text)&&/Identity and registry/.test(portal.during.text)
  &&portal.held===true&&portal.after===false&&portal.mainAfter===true&&portal.rootShownAfter===false
  &&portal.rootAfter==='',portal);
ok('no console errors on the print pages',t.T.errors.length===0,t.T.errors);

await send('Emulation.setEmulatedMedia',{media:''});
const code=t.done('VCF-PRINT');
fs.mkdirSync(__OUT,{recursive:true});
fs.writeFileSync(__OUT+'vcf_print_out.json',JSON.stringify(t.R,null,1));
t.close();process.exit(code?1:0);
