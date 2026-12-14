import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Operators portal stage 2: spec-sheet preselect, correction links, unticked Include.
import { start, sleep } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8864/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;

function specState(){
  return ev(`(()=>{
    const note=document.getElementById('core-vessel-missing');
    const pick=document.getElementById('pick');
    const pdf=document.getElementById('rv-specform-vessel');
    const btn=document.getElementById('rv-specform-prefill-download');
    const form=document.getElementById('rv-submit-vessel');
    return {
      note:note&&!note.hidden?note.textContent:'',
      pick:pick?pick.value:'',
      name:(document.getElementById('f-name')||{}).value||'',
      len:(document.getElementById('f-len')||{}).value||'',
      pdf:pdf?pdf.value:'',
      pdfOn:!!(btn&&!btn.disabled),
      form:form?form.value:'',
      hash:location.hash,
      open:!!(window.RV_SUBMIT&&RV_SUBMIT.CONFIG&&RV_SUBMIT.CONFIG.SUBMISSIONS_OPEN===true),
      href:location.pathname+location.search+location.hash
    };
  })()`);
}

await viewport(1280,900,false);
await ev(`localStorage.removeItem('rv-core-draft:v1:MV-0112');localStorage.removeItem('rv-core-draft:v1:MV-0423')`);

await nav('operators.html?vessel=NOT-A-VESSEL',3500);
const unknown=await specState();
ok('an unknown ?vessel= leaves the spec-sheet picker empty and keeps the not-found state',
  unknown&&unknown.note==='That vessel was not found. Choose a vessel from the list.'
  &&unknown.pick===''&&unknown.name===''&&unknown.pdf===''&&unknown.pdfOn===false&&unknown.form===''&&unknown.open===false,unknown);

await nav('operators.html?id=MV-0423&vessel=MV-0112',3500);
const conflict=await specState();
ok('conflicting ?id= and ?vessel= do not preselect the spec-sheet picker',
  conflict&&conflict.note==='That vessel was not found. Choose a vessel from the list.'
  &&conflict.pick===''&&conflict.pdf===''&&conflict.pdfOn===false&&conflict.form===''&&conflict.name==='',conflict);

await nav('vessels/MV-0112.html',3000);
const fromPage=await ev(`(()=>{
  const a=document.getElementById('rv-submit-correct');
  if(a)a.click();
  return {href:a&&a.getAttribute('href'),text:a&&a.textContent};
})()`);
await sleep(4000);
const landed=await specState();
ok('Suggest a correction opens the Atlantis editor and preselects the spec-sheet picker',
  fromPage&&fromPage.text==='Suggest a correction'
  &&fromPage.href==='/operators.html?vessel=MV-0112#update-h'
  &&landed&&landed.hash==='#update-h'&&landed.pick==='MV-0112'&&landed.name==='Atlantis'&&landed.len==='83.5'
  &&/MV-0112/.test(landed.pdf)&&/Atlantis/.test(landed.pdf)&&landed.pdfOn
  &&/MV-0112/.test(landed.form)&&landed.open===false,landed);

const untouched=await ev(`(()=>{
  document.getElementById('preview').click();
  const diff=document.getElementById('diff');
  return {text:diff?diff.textContent:'',pending:!!document.getElementById('core-pending-include'),mail:!!document.getElementById('eq-mailto')};
})()`);
ok('preview with no edits still says there are no changes yet',
  untouched&&/No changes yet/.test(untouched.text||'')&&untouched.pending===false&&untouched.mail===false,untouched);

const pending=await ev(`(()=>{
  const len=document.getElementById('f-len');
  const inc=document.getElementById('inc-core-specs');
  len.value='83.6';
  len.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('preview').click();
  const node=document.getElementById('core-pending-include');
  const diff=document.getElementById('diff');
  return {
    text:node?node.textContent:'',
    diff:diff?diff.textContent:'',
    kids:node?node.children.length:0,
    included:!!(inc&&inc.checked),
    mail:!!document.getElementById('eq-mailto'),
    json:!!document.getElementById('change-json'),
    len:len.value
  };
})()`);
ok('an edit in an unticked section names that section and does not say there are no changes',
  pending&&pending.len==='83.6'&&pending.included===false&&pending.kids===0
  &&pending.text==='You edited Dimensions, but Include is not ticked for that section. Tick Include this section to put the edit in the suggestion.'
  &&!/No changes yet/.test(pending.diff||'')&&pending.mail===false&&pending.json===false,pending);

const mixed=await ev(`(()=>{
  const len=document.getElementById('f-len');
  const dim=document.getElementById('inc-core-specs');
  const speed=document.getElementById('f-speed_cruise_kn');
  const inc=document.getElementById('inc-core-speed');
  const email=document.getElementById('eq-email');
  const base=speed.value;
  const next=base==='12'?'11':'12';
  speed.value=next;
  speed.dispatchEvent(new Event('input',{bubbles:true}));
  inc.checked=true;
  inc.dispatchEvent(new Event('change',{bubbles:true}));
  email.value='marineops@example.edu';
  email.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('preview').click();
  const node=document.getElementById('core-pending-include');
  const raw=(document.getElementById('change-json')||{}).textContent||'';
  let cs=null;
  try{cs=JSON.parse(raw)}catch(err){cs=null}
  const mail=document.getElementById('eq-mailto');
  const href=mail?mail.getAttribute('href')||'':'';
  let body='';
  try{body=decodeURIComponent((href.split('body=')[1]||''))}catch(err){body=''}
  const profile=cs&&cs.equipment_submission&&cs.equipment_submission.profile_changes||[];
  const changes=cs&&cs.changes||[];
  const dl=!!document.getElementById('rv-suggestion-download');
  speed.value=base;
  speed.dispatchEvent(new Event('input',{bubbles:true}));
  inc.checked=false;
  inc.dispatchEvent(new Event('change',{bubbles:true}));
  return {
    text:node?node.textContent:'',
    dim:!!(dim&&dim.checked),
    len:len.value,
    speedIncluded:profile.some(c=>c&&c.field==='speed_cruise'),
    lenInChanges:changes.some(c=>c&&c.field==='len'),
    jsonHas836:raw.indexOf('83.6')>=0,
    mailHas836:body.indexOf('83.6')>=0,
    mailHasSpeed:body.indexOf('Spec: speed_cruise')>=0,
    dl:dl
  };
})()`);
ok('a ticked section still shows the notice for an unticked edit, and the email omits that edit',
  mixed&&mixed.len==='83.6'&&mixed.dim===false
  &&mixed.text==='You edited Dimensions, but Include is not ticked for that section. Tick Include this section to put the edit in the suggestion.'
  &&mixed.speedIncluded&&mixed.lenInChanges===false&&mixed.jsonHas836===false
  &&mixed.mailHas836===false&&mixed.mailHasSpeed&&mixed.dl,mixed);

const ready=await ev(`new Promise(resolve=>{
  const start=Date.now();
  const tick=()=>{
    const api=window.jspdf&&window.jspdf.jsPDF;
    if(typeof api==='function'&&api.API&&typeof api.API.autoTable==='function'&&window.RV_CORE_REPORT)resolve(true);
    else if(Date.now()-start>8000)resolve(false);
    else setTimeout(tick,50);
  };
  tick();
})`);
ok('the PDF library is available for the correction download',ready===true,ready);

const proposed=await ev(`(()=>{
  const len=document.getElementById('f-len');
  const inc=document.getElementById('inc-core-specs');
  const email=document.getElementById('eq-email');
  inc.checked=true;
  inc.dispatchEvent(new Event('change',{bubbles:true}));
  email.value='marineops@example.edu';
  email.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('preview').click();
  document.getElementById('core-download-pdf').click();
  const mail=document.getElementById('eq-mailto');
  const href=mail?mail.getAttribute('href')||'':'';
  const report=window.__rvLastReport;
  const JsPDF=window.jspdf&&window.jspdf.jsPDF;
  let pdf={err:'missing'};
  if(report&&typeof JsPDF==='function'&&window.RV_CORE_REPORT){
    const doc=new JsPDF({unit:'pt',format:'letter',compress:false});
    RV_CORE_REPORT.renderVesselPdf(doc,report);
    const u8=new Uint8Array(doc.output('arraybuffer'));
    let s='';
    for(let i=0;i<u8.length;i++)s+=String.fromCharCode(u8[i]);
    const sec=(report.sections||[]).find(x=>x.heading==='Dimensions');
    const row=sec&&(sec.rows||[]).find(r=>r.label==='Length overall (m)');
    pdf={len:row?String(row.value):'',has836:s.indexOf('83.6')>=0,bytes:u8.length};
  }
  const body=(()=>{try{return decodeURIComponent(href.split('body=')[1]||'')}catch(err){return ''}})();
  return {
    len:len.value,
    mail:body,
    href:href.slice(0,80),
    json:(document.getElementById('change-json')||{}).textContent||'',
    last:window.__rvLastChangeSet,
    pdf
  };
})()`);
const mailOk=proposed&&proposed.mail&&proposed.mail.indexOf('len: 83.5 -> 83.6')>=0;
ok('preview of Atlantis length 83.6 builds an email and a PDF for 83.6',
  proposed&&proposed.len==='83.6'&&mailOk
  &&proposed.last&&proposed.last.changes&&proposed.last.changes.some(c=>c.field==='len'&&String(c.new)==='83.6'&&String(c.old)==='83.5')
  &&proposed.pdf&&proposed.pdf.len==='83.6'&&proposed.pdf.has836===true&&proposed.pdf.bytes>1000
  &&/83\.6/.test(proposed.json||''),{mail:mailOk,pdf:proposed&&proposed.pdf,len:proposed&&proposed.len});

async function showMail(){
  return ev(`(()=>{
    const n=document.getElementById('eq-mailto');
    if(!n)return {missing:true};
    n.scrollIntoView({block:'center',behavior:'instant'});
    const r=n.getBoundingClientRect();
    return {top:Math.round(r.top),bottom:Math.round(r.bottom),h:window.innerHeight,y:Math.round(window.scrollY),text:n.textContent||''};
  })()`);
}
const deskMail=await showMail();
ok('the email draft is on screen for the desktop screenshot',
  deskMail&&deskMail.missing!==true&&deskMail.top>=0&&deskMail.bottom<=deskMail.h&&/ships@oceandata.org/.test(deskMail.text||''),deskMail);
await sleep(200);
await shot('operators_correct_1280.png',false);

await viewport(375,812,true);
const phoneMail=await showMail();
await sleep(200);
const phone=await ev(`(()=>{
  const overflow=document.documentElement.scrollWidth-document.documentElement.clientWidth;
  const mail=document.getElementById('eq-mailto');
  const r=mail?mail.getBoundingClientRect():null;
  return {overflow,mail:!!mail,len:(document.getElementById('f-len')||{}).value||'',top:r?Math.round(r.top):-1,bottom:r?Math.round(r.bottom):-1,h:window.innerHeight};
})()`);
ok('the correction preview fits a 375 px screen and the email draft is on screen',
  phone&&phone.mail&&phone.len==='83.6'&&typeof phone.overflow==='number'&&phone.overflow<=1
  &&phoneMail&&phone.top>=0&&phone.bottom<=phone.h,phone);
await shot('operators_correct_375.png',false);

await viewport(1280,900,false);
const undone=await ev(`(()=>{
  const len=document.getElementById('f-len');
  len.value='83.5';
  len.dispatchEvent(new Event('input',{bubbles:true}));
  const diff=document.getElementById('diff');
  const mail=document.getElementById('eq-mailto');
  return {
    len:len.value,
    diff:diff?diff.textContent:'',
    mail:mail?mail.getAttribute('href')||'':'',
    json:!!document.getElementById('change-json'),
    last:window.__rvLastChangeSet,
    sub:window.__rvLastSubmission
  };
})()`);
ok('undoing Atlantis length back to 83.5 clears the preview and the email',
  undone&&undone.len==='83.5'&&undone.diff===''&&undone.mail===''&&undone.json===false
  &&undone.last==null&&undone.sub==null,undone);

const restoredPdf=await ev(`(()=>{
  document.getElementById('core-download-pdf').click();
  const report=window.__rvLastReport;
  const JsPDF=window.jspdf&&window.jspdf.jsPDF;
  if(!report||typeof JsPDF!=='function'||!window.RV_CORE_REPORT)return {err:'missing'};
  const doc=new JsPDF({unit:'pt',format:'letter',compress:false});
  RV_CORE_REPORT.renderVesselPdf(doc,report);
  const u8=new Uint8Array(doc.output('arraybuffer'));
  let s='';
  for(let i=0;i<u8.length;i++)s+=String.fromCharCode(u8[i]);
  const sec=(report.sections||[]).find(x=>x.heading==='Dimensions');
  const row=sec&&(sec.rows||[]).find(r=>r.label==='Length overall (m)');
  return {len:row?String(row.value):'',has836:s.indexOf('83.6')>=0,has835:s.indexOf('83.5')>=0};
})()`);
ok('the PDF after undo shows the restored length 83.5',
  restoredPdf&&restoredPdf.len==='83.5'&&restoredPdf.has835===true&&restoredPdf.has836===false,restoredPdf);

const units=await ev(`(()=>{
  function set(id,val){
    const n=document.getElementById(id);
    n.value=val;
    n.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function tick(id){
    const n=document.getElementById(id);
    n.checked=true;
    n.dispatchEvent(new Event('change',{bubbles:true}));
  }
  set('f-speed_cruise_kn','12');
  set('f-range_nm','100');
  set('f-endurance_days','21');
  set('f-len','84');
  set('f-gt','3517');
  set('f-installed_power_kw','3000');
  tick('inc-core-speed');
  tick('inc-core-specs');
  tick('inc-core-service');
  const email=document.getElementById('eq-email');
  email.value='marineops@example.edu';
  email.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('preview').click();
  document.getElementById('core-download-pdf').click();
  const sugEl=document.getElementById('rv-suggestion-download');
  const eqEl=document.getElementById('eq-download');
  const previewEl=document.getElementById('change-json');
  const previewText=previewEl?previewEl.textContent:'';
  let sug=null;
  try{sug=JSON.parse(previewText)}catch(err){sug=null}
  const eq=window.__rvLastSubmission;
  const downloads=!!(sugEl&&sugEl.getAttribute('href')&&eqEl&&eqEl.getAttribute('href'));
  const pick=(list,field)=>((list||[]).find(c=>c&&c.field===field)||{}).new||null;
  const speed=pick(eq&&eq.profile_changes,'speed_cruise');
  const range=pick(eq&&eq.profile_changes,'range');
  const endurance=pick(eq&&eq.profile_changes,'endurance');
  const length=pick(eq&&eq.profile_changes,'length');
  const tonnage=pick(eq&&eq.profile_changes,'gross_tonnage');
  const sugSpeed=pick(sug&&sug.equipment_submission&&sug.equipment_submission.profile_changes,'speed_cruise');
  const mail=document.getElementById('eq-mailto');
  let body='';
  try{body=decodeURIComponent(((mail&&mail.getAttribute('href'))||'').split('body=')[1]||'')}catch(err){body=''}
  const report=window.__rvLastReport;
  const JsPDF=window.jspdf&&window.jspdf.jsPDF;
  let pdf='';
  if(report&&typeof JsPDF==='function'&&window.RV_CORE_REPORT){
    const doc=new JsPDF({unit:'pt',format:'letter',compress:false});
    RV_CORE_REPORT.renderVesselPdf(doc,report);
    const u8=new Uint8Array(doc.output('arraybuffer'));
    for(let i=0;i<u8.length;i++)pdf+=String.fromCharCode(u8[i]);
  }
  const speedRow=((report&&report.sections||[]).find(s=>s.heading==='Speed and endurance')||{}).rows||[];
  const cruise=speedRow.find(r=>r.label==='Cruise speed (kn)');
  const summary=(report&&report.summary||[]).find(s=>s.id==='speed_cruise_kn');
  return {
    speed:speed,
    sugSpeed:sugSpeed,
    range:range,
    endurance:endurance,
    length:length,
    tonnage:tonnage,
    power:(sug&&sug.core_profile&&sug.core_profile.installed_power_kw),
    powerProfile:(eq&&eq.profile_changes||[]).some(c=>c&&/power|shaft/.test(c.field)),
    previewSpeed:previewText.indexOf('"value": 6.173328')>=0&&previewText.indexOf('"display_unit": "kn"')>=0&&previewText.indexOf('"display_unit": "m/s"')<0,
    previewRange:previewText.indexOf('"value": 185200')>=0&&previewText.indexOf('"display_unit": "nmi"')>=0,
    previewEndurance:previewText.indexOf('"value": 1814400')>=0&&previewText.indexOf('"display_unit": "d"')>=0,
    mail:body,
    cruise:cruise?cruise.value:'',
    summary:summary?summary.value:'',
    pdfHas12:pdf.indexOf('12')>=0&&pdf.indexOf('kn')>=0,
    pdfBad:pdf.indexOf('6.173328')>=0,
    downloads:downloads
  };
})()`);
ok('profile JSON keeps SI values with kn, d and nmi, and the email shows 12 kn',
  units&&units.speed&&units.speed.value===6.173328&&units.speed.display_unit==='kn'
  &&units.sugSpeed&&units.sugSpeed.value===6.173328&&units.sugSpeed.display_unit==='kn'
  &&units.range&&units.range.value===185200&&units.range.display_unit==='nmi'
  &&units.endurance&&units.endurance.value===1814400&&units.endurance.display_unit==='d'
  &&units.length&&units.length.value===84&&units.length.display_unit==='m'
  &&units.tonnage&&units.tonnage.value===3517&&units.tonnage.display_unit==null
  &&units.power===3000&&units.powerProfile===false
  &&units.previewSpeed&&units.previewRange&&units.previewEndurance
  &&units.mail.indexOf('speed_cruise: (blank) -> 12 kn')>=0
  &&units.mail.indexOf('range: (blank) -> 100 nmi')>=0
  &&units.mail.indexOf('endurance: (blank) -> 21 d')>=0
  &&units.mail.indexOf('6.173328')<0
  &&units.cruise==='12'&&units.summary==='12 kn'
  &&units.pdfHas12===true&&units.pdfBad===false&&units.downloads===true,units);

const flags=await ev(`(()=>({
  open:!!(window.RV_SUBMIT&&RV_SUBMIT.CONFIG&&RV_SUBMIT.CONFIG.SUBMISSIONS_OPEN===true)
}))()`);
ok('online submission stays closed',flags&&flags.open===false,flags);

const errors=(t.T.errors||[]).filter(e=>!/source map|sourcemap/i.test(String(e)));
ok('operators stage 2 checks do not log console errors',errors.length===0,errors.slice(0,5));

const code=t.done('OPERATORS STAGE 2');
t.close();
process.exit(code?1:0);
