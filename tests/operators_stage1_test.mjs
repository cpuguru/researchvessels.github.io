import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Operators portal stage 1: unknown vessel links, science power field ids, stale previews.
import { start, sleep } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8861/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;

function missingState(){
  return ev(`(()=>{
    const note=document.getElementById('core-vessel-missing');
    const pick=document.getElementById('pick');
    const name=document.getElementById('f-name');
    const root=document.getElementById('core-root');
    const opt=pick&&pick.selectedOptions?pick.selectedOptions[0]:null;
    const pdf=document.getElementById('core-download-pdf');
    const preview=document.getElementById('preview');
    return {
      msg:note?note.textContent:'',
      visible:!!(note&&!note.hidden),
      kids:note?note.children.length:0,
      html:note?note.innerHTML:'',
      pick:pick?pick.value:null,
      opt:opt?opt.textContent:'',
      name:name?name.value:null,
      rootHidden:!!(root&&root.hidden),
    pdfOff:!!(pdf&&pdf.disabled),
    previewHidden:!!(preview&&preview.parentElement&&preview.parentElement.classList.contains('d-none')&&preview.getClientRects().length===0),
      badImg:document.querySelectorAll('img[src="x"]').length
    };
  })()`);
}

await viewport(1280,900,false);
await ev(`localStorage.removeItem('rv-core-draft:v1:DEMO-KAHUNA');localStorage.removeItem('rv-core-draft:v1:MV-0112');localStorage.removeItem('rv-core-draft:v1:MV-0423')`);
await nav('operators.html?id=NOT-A-VESSEL',4000);
const unknownId=await missingState();
ok('an unknown ?id= shows a not-found message and does not load a vessel',
  unknownId&&unknownId.msg==='That vessel was not found. Choose a vessel from the list.'
  &&unknownId.visible&&unknownId.kids===0&&unknownId.pick===''&&unknownId.opt==='Choose a vessel'
  &&unknownId.name===''&&unknownId.rootHidden&&unknownId.pdfOff&&unknownId.previewHidden
  &&unknownId.badImg===0&&!/Hugh R\\. Sharp/.test(unknownId.html||''),unknownId);
await ev(`document.getElementById('pick').scrollIntoView({block:'center'})`);
await sleep(300);
await shot('operators_not_found_1280.png',false);

await viewport(375,812,true);
await nav('operators.html?id=NOT-A-VESSEL',4000);
const unknownPhone=await missingState();
ok('the not-found state is the same on a phone width',
  unknownPhone&&unknownPhone.msg==='That vessel was not found. Choose a vessel from the list.'
  &&unknownPhone.visible&&unknownPhone.pick===''&&unknownPhone.name===''&&unknownPhone.rootHidden,unknownPhone);
const phoneFit=await ev(`(()=>{
  const note=document.getElementById('core-vessel-missing');
  const pick=document.getElementById('pick');
  if(note)note.scrollIntoView({block:'center'});
  const overflow=document.documentElement.scrollWidth-document.documentElement.clientWidth;
  return {overflow,pick:!!pick,note:!!note};
})()`);
ok('the not-found state does not overflow a 375 px screen',
  phoneFit&&phoneFit.pick&&phoneFit.note&&phoneFit.overflow<=1,phoneFit);
await sleep(300);
await shot('operators_not_found_375.png',false);

await viewport(1280,900,false);
await nav('operators.html?id=NOT-A-VESSEL',3000);
const picked=await ev(`(()=>{
  const pick=document.getElementById('pick');
  pick.value='MV-0423';
  pick.dispatchEvent(new Event('change',{bubbles:true}));
  const note=document.getElementById('core-vessel-missing');
  const root=document.getElementById('core-root');
  return {
    name:(document.getElementById('f-name')||{}).value,
    pick:pick.value,
    noteHidden:!(note&&!note.hidden),
    rootHidden:!!(root&&root.hidden),
    pdfOff:!!(document.getElementById('core-download-pdf')&&document.getElementById('core-download-pdf').disabled)
  };
})()`);
ok('the vessel list still loads the vessel the operator picks',
  picked&&picked.name==='Hugh R. Sharp'&&picked.pick==='MV-0423'&&picked.noteHidden&&picked.rootHidden===false&&picked.pdfOff===false,picked);

await nav('operators.html?vessel=NOT-A-VESSEL',3000);
const unknownVessel=await missingState();
ok('an unknown ?vessel= shows the same not-found state',
  unknownVessel&&unknownVessel.msg==='That vessel was not found. Choose a vessel from the list.'
  &&unknownVessel.pick===''&&unknownVessel.name===''&&unknownVessel.rootHidden,unknownVessel);

await nav('operators.html?id=MV-0423&vessel=MV-0112',3000);
const conflict=await missingState();
ok('conflicting ?id= and ?vessel= values do not load either vessel',
  conflict&&conflict.visible&&conflict.pick===''&&conflict.name===''&&conflict.rootHidden
  &&conflict.msg==='That vessel was not found. Choose a vessel from the list.',conflict);

await nav('operators.html?id=NOT-A-VESSEL&vessel=MV-0112',3000);
const half=await missingState();
ok('a valid ?vessel= does not override an unknown ?id=',
  half&&half.pick===''&&half.name===''&&half.rootHidden,half);

const dupInfo=await ev(`(()=>{
  const m={};
  RV.vessels().forEach(v=>{const imo=String(v.imo||'');if(!/^[0-9]{7}$/.test(imo))return;(m[imo]=m[imo]||[]).push(v.id)});
  const imo=Object.keys(m).find(k=>m[k].length>1)||'';
  return {imo,n:imo?m[imo].length:0};
})()`);
if(dupInfo&&dupInfo.imo){
  await nav('operators.html?id='+encodeURIComponent(dupInfo.imo),3000);
  const dup=await missingState();
  ok('an IMO shared by more than one vessel is not given to the first match',
    dup&&dup.pick===''&&dup.name===''&&dup.rootHidden&&dup.visible,dup);
}else ok('an IMO shared by more than one vessel is not given to the first match',false,dupInfo);

await nav('operators.html?id=MV-0112&vessel=9105798',4000);
const agreed=await ev(`(()=>({
  pick:(document.getElementById('pick')||{}).value,
  name:(document.getElementById('f-name')||{}).value,
  len:(document.getElementById('f-len')||{}).value,
  note:!!(document.getElementById('core-vessel-missing')&&!document.getElementById('core-vessel-missing').hidden)
}))()`);
ok('?id= and ?vessel= that name the same ship load that ship',
  agreed&&agreed.pick==='MV-0112'&&agreed.name==='Atlantis'&&agreed.len==='83.5'&&agreed.note===false,agreed);

await nav('operators.html?vessel=IMO9105798',3000);
const imoVessel=await ev(`(()=>({pick:(document.getElementById('pick')||{}).value,name:(document.getElementById('f-name')||{}).value}))()`);
ok('?vessel= accepts the same IMO form as ?id=',
  imoVessel&&imoVessel.pick==='MV-0112'&&imoVessel.name==='Atlantis',imoVessel);

await nav('operators.html?id=DEMO-KAHUNA',3000);
const demoLink=await ev(`(()=>({pick:(document.getElementById('pick')||{}).value,name:(document.getElementById('f-name')||{}).value}))()`);
ok('?id=DEMO-KAHUNA opens the fictitious example and not Hugh R. Sharp',
  demoLink&&demoLink.pick==='DEMO-KAHUNA'&&/Big Kahuna/.test(demoLink.name||'')&&demoLink.name!=='Hugh R. Sharp',demoLink);

const xssRaw='<img src=x onerror=alert(1)>';
await nav('operators.html?id='+encodeURIComponent(xssRaw),3000);
const xss=await missingState();
ok('a hostile ?id= is not written into the page',
  xss&&xss.msg==='That vessel was not found. Choose a vessel from the list.'
  &&xss.kids===0&&xss.badImg===0&&xss.html.indexOf('<img')<0&&(t.T.dialogs||[]).length===0,xss);

await ev(`localStorage.removeItem('rv-core-draft:v1:DEMO-KAHUNA')`);
await nav('operators.html',3000);
const power=await ev(`(()=>{
  const src=document.getElementById('science_power-0-source');
  const doc=document.getElementById('science_power-0-source_doc');
  const srcLabel=document.querySelector('label[for="science_power-0-source"]');
  const docLabel=document.querySelector('label[for="science_power-0-source_doc"]');
  const ids=[...document.querySelectorAll('[id]')].map(n=>n.id);
  const dup=ids.filter((id,i)=>id&&ids.indexOf(id)!==i);
  src.value='Shore power bus';
  src.dispatchEvent(new Event('input',{bubbles:true}));
  doc.value='https://example.org/power-source-note';
  doc.dispatchEvent(new Event('input',{bubbles:true}));
  const inc=document.getElementById('inc-science_power');
  inc.checked=true;
  inc.dispatchEvent(new Event('change',{bubbles:true}));
  const save=[...document.querySelectorAll('button')].find(b=>b.textContent==='Save equipment cards on this computer');
  save.click();
  let draft=null;
  try{draft=JSON.parse(localStorage.getItem('rv-core-draft:v1:DEMO-KAHUNA')||'null')}catch(e){draft={err:String(e)}}
  const item=draft&&draft['eq-editor']&&draft['eq-editor'].cards&&draft['eq-editor'].cards.science_power&&draft['eq-editor'].cards.science_power.items[0];
  return {
    srcCount:document.querySelectorAll('#science_power-0-source').length,
    docCount:document.querySelectorAll('#science_power-0-source_doc').length,
    srcLabel:srcLabel?srcLabel.textContent:'',
    docLabel:docLabel?docLabel.textContent:'',
    dup:dup.filter(id=>id.indexOf('science_power-0-source')===0),
    saved:!!(/Saved in this browser/.test((document.getElementById('core-status')||{}).textContent||'')),
    value:item&&item.values?item.values.source:'',
    doc:item&&item.more?item.more.source:'',
    included:!!(draft&&draft['eq-editor']&&draft['eq-editor'].cards.science_power.include)
  };
})()`);
ok('Power source and Source document or URL have distinct ids and both are saved',
  power&&power.srcCount===1&&power.docCount===1&&power.srcLabel==='Power source'&&power.docLabel==='Source document or URL'
  &&power.dup.length===0&&power.saved&&power.value==='Shore power bus'&&power.doc==='https://example.org/power-source-note'&&power.included,power);

await nav('operators.html',3000);
const restored=await ev(`(()=>{
  const src=document.getElementById('science_power-0-source');
  const doc=document.getElementById('science_power-0-source_doc');
  document.getElementById('eq-email').value='marineops@example.edu';
  document.getElementById('eq-email').dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('preview').click();
  const raw=(document.getElementById('change-json')||{}).textContent||'';
  let cs=null;
  try{cs=JSON.parse(raw)}catch(e){return {err:String(e),raw:raw.slice(0,240),src:src&&src.value,doc:doc&&doc.value}}
  const cards=(cs.core_profile||{}).science_power||[];
  const row=cards.find(c=>c&&c.description==='Lab isolated power')||null;
  const sub=cs.equipment_submission;
  const changed=sub&&sub.items&&sub.items.changed||[];
  const wrap=changed.find(c=>c&&c.id==='demo-pwr-1')||null;
  const item=wrap&&wrap.after;
  return {
    src:src?src.value:'',
    doc:doc?doc.value:'',
    included:!!(document.getElementById('inc-science_power')&&document.getElementById('inc-science_power').checked),
    core:row?row.source:'',
    url:item&&item.prov?item.prov.source_url:'',
    prov:item&&item.prov?item.prov.source:'',
    same:!!(row&&item&&item.prov&&row.source===item.prov.source_url),
    hasUrl:raw.includes('https://example.org/power-source-note')
  };
})()`);
ok('both science power values survive restore and export',
  restored&&restored.src==='Shore power bus'&&restored.doc==='https://example.org/power-source-note'&&restored.included
  &&restored.core==='Shore power bus'&&restored.url==='https://example.org/power-source-note'
  &&restored.prov==='Operator submission'&&restored.same===false,restored);
await ev(`localStorage.removeItem('rv-core-draft:v1:DEMO-KAHUNA')`);

await nav('operators.html?id=MV-0112',4000);
const stale=await ev(`(()=>{
  const len=document.getElementById('f-len');
  const inc=document.getElementById('inc-core-specs');
  const email=document.getElementById('eq-email');
  const progress=()=>(document.getElementById('core-progress-text')||{}).textContent||'';
  const proposal=()=>{
    const diff=document.getElementById('diff');
    const mail=document.getElementById('eq-mailto');
    return {
      progress:progress(),
      len:len.value,
      diff:diff?diff.textContent:'',
      mail:mail?mail.getAttribute('href')||'':'',
      dl:!!document.getElementById('rv-suggestion-download'),
      equip:!!document.getElementById('eq-download'),
      json:!!document.getElementById('change-json'),
      last:window.__rvLastChangeSet,
      sub:window.__rvLastSubmission
    };
  };
  const before=progress();
  len.value='83.6';
  len.dispatchEvent(new Event('input',{bubbles:true}));
  inc.checked=true;
  inc.dispatchEvent(new Event('change',{bubbles:true}));
  email.value='marineops@example.edu';
  email.dispatchEvent(new Event('input',{bubbles:true}));
  document.getElementById('preview').click();
  const proposed=proposal();
  len.value='83.5';
  len.dispatchEvent(new Event('input',{bubbles:true}));
  const undone=proposal();
  len.value='83.6';
  len.dispatchEvent(new Event('input',{bubbles:true}));
  const edited=proposal();
  document.getElementById('preview').click();
  const again=proposal();
  inc.checked=false;
  inc.dispatchEvent(new Event('change',{bubbles:true}));
  const excluded=proposal();
  inc.checked=true;
  inc.dispatchEvent(new Event('change',{bubbles:true}));
  document.getElementById('preview').click();
  const pick=document.getElementById('pick');
  pick.value='MV-0423';
  pick.dispatchEvent(new Event('change',{bubbles:true}));
  const switched=proposal();
  switched.name=(document.getElementById('f-name')||{}).value;
  switched.pick=pick.value;
  return {before,proposed,undone,edited,again,excluded,switched};
})()`);
const proposedMail=stale&&stale.proposed?decodeURIComponent(stale.proposed.mail||''):'';
ok('Atlantis 83.6 preview proposes the new length in the download and the email',
  stale&&/0 fields changed/.test(stale.before||'')
  &&stale.proposed&&stale.proposed.len==='83.6'&&/1 field changed/.test(stale.proposed.progress||'')
  &&stale.proposed.dl&&stale.proposed.equip&&stale.proposed.json
  &&/83\.6/.test(stale.proposed.diff||'')&&/83\.6/.test(proposedMail)
  &&stale.proposed.last&&stale.proposed.last.changes&&stale.proposed.last.changes.some(c=>c.field==='len'&&c.new==='83.6'),{before:stale&&stale.before,len:stale&&stale.proposed&&stale.proposed.len,mail:!!/83\.6/.test(proposedMail)});
ok('restoring Atlantis length to 83.5 clears the counter and drops the stale preview, download, and email',
  stale&&stale.undone&&stale.undone.len==='83.5'&&/0 fields changed/.test(stale.undone.progress||'')
  &&stale.undone.diff===''&&stale.undone.mail===''&&stale.undone.dl===false&&stale.undone.equip===false
  &&stale.undone.json===false&&stale.undone.last==null&&stale.undone.sub==null,stale&&stale.undone);
ok('an edit does not bring the old proposal back until Preview is clicked again',
  stale&&stale.edited&&stale.edited.len==='83.6'&&stale.edited.diff===''&&stale.edited.mail===''&&stale.edited.dl===false
  &&stale.again&&/83\.6/.test(stale.again.diff||'')&&stale.again.dl,stale&&{edited:stale.edited,again:{len:stale.again&&stale.again.len,dl:stale.again&&stale.again.dl,has:!!(stale.again&&/83\.6/.test(stale.again.diff||''))}});
ok('clearing Include this section drops the preview even while the edited length remains',
  stale&&stale.excluded&&stale.excluded.len==='83.6'&&/1 field changed/.test(stale.excluded.progress||'')
  &&stale.excluded.diff===''&&stale.excluded.mail===''&&stale.excluded.dl===false&&stale.excluded.last==null,stale&&stale.excluded);
ok('switching vessels drops the previous preview and email',
  stale&&stale.switched&&stale.switched.pick==='MV-0423'&&stale.switched.name==='Hugh R. Sharp'
  &&stale.switched.diff===''&&stale.switched.mail===''&&stale.switched.dl===false&&!/83\.6/.test(stale.switched.diff||'')
  &&stale.switched.len!=='83.6'&&stale.switched.last==null,stale&&stale.switched);

const flags=await ev(`(()=>({
  open:!!(window.RV_SUBMIT&&RV_SUBMIT.CONFIG&&RV_SUBMIT.CONFIG.SUBMISSIONS_OPEN===true)
}))()`);
ok('online submission stays closed',flags&&flags.open===false,flags);

const errors=(t.T.errors||[]).filter(e=>!/source map|sourcemap/i.test(String(e)));
ok('operators stage 1 checks do not log console errors',errors.length===0,errors.slice(0,5));

const code=t.done('OPERATORS STAGE 1');
t.close();
process.exit(code?1:0);
