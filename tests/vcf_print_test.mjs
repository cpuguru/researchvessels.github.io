import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
import fs from 'node:fs';
import { start, sleep, waitEv } from './lib.mjs';
const SITE=__ROOT;
const BASE=process.env.BASE||'http://127.0.0.1:8821/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const DASH=/\u2013|\u2014/;
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,ok,send}=t;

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
  ship&&/Hugh R\. Sharp/.test(ship)&&before&&before.h1&&/Operator portal/.test(before.title)&&before.main&&before.printing===false,{ship,before});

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
