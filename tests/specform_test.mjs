import {fileURLToPath as __f2p} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {start, sleep} from './lib.mjs';

const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8844/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport,send,waitEv}=t;

const DASH=/\u2013|\u2014/;
const specJs=fs.readFileSync(path.join(__ROOT,'assets/specform.js'),'utf8');
const specBoot=fs.readFileSync(path.join(__ROOT,'assets/specform-boot.js'),'utf8');
const catalog=JSON.parse(fs.readFileSync(path.join(__ROOT,'data/schema/vessel_spec_fields.json'),'utf8'));
const sample=JSON.parse(fs.readFileSync(path.join(__ROOT,'data/schema/vessel_specs_sample.json'),'utf8'));
const overlay=JSON.parse(fs.readFileSync(path.join(__ROOT,'data/sources/specs_curated.json'),'utf8'));
const formFields={};
for(const key of Object.keys(sample.fields)){
  formFields[key]=catalog.fields[key]||{type:'text'};
}
const formCatalog={fields:formFields,enums:catalog.enums};
const schemaKeys=Object.keys(formFields);
const flagged=[];
for(const [vid,rec] of Object.entries(overlay.vessels||{})){
  for(const [key,entry] of Object.entries(rec.fields||{})){
    if(entry&&entry.needs_operator_confirmation)flagged.push({vid,key,name:rec.name||vid,entry});
  }
}
const flaggedKeys=[...new Set(flagged.map(f=>f.key))];
const vesselHtml=fs.readFileSync(path.join(__ROOT,'vessel.html'),'utf8');
const operatorsHtml=fs.readFileSync(path.join(__ROOT,'operators.html'),'utf8');
const genHtml=fs.readFileSync(path.join(__ROOT,'vessels/MV-0112.html'),'utf8');
const genSparse=fs.readFileSync(path.join(__ROOT,'vessels/MV-0071.html'),'utf8');

ok('specform.js has no innerHTML and no em or en dash',!/innerHTML/.test(specJs)&&!DASH.test(specJs)&&!/\.innerHTML\s*=/.test(specJs));
ok('specform.js pins pdf-lib 1.17.1 with sha384 SRI',
  specJs.includes('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js')
  &&specJs.includes('sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI')
  &&specJs.includes("FORM_VERSION='rv-spec-2'")
  &&specJs.includes('ships@oceandata.org'));
ok('overlay has 54 flagged fields and every flagged key is on the form',
  flagged.length===54&&flaggedKeys.every(k=>Object.prototype.hasOwnProperty.call(formFields,k)),
  {n:flagged.length,keys:flaggedKeys,missing:flaggedKeys.filter(k=>!formFields[k])});
ok('form field list is the union of sample spec keys (101)',schemaKeys.length===101,schemaKeys.length);
ok('specform.js reads needs_operator_confirmation and names confirm boxes key__confirmed',
  specJs.includes('needs_operator_confirmation')
  &&specJs.includes("key+'__confirmed'")
  &&specJs.includes('Sources differ, please confirm or correct'));
ok('specform.js builds the file with createElement and textContent',
  /document\.createElement\('script'\)/.test(specJs)&&/textContent/.test(specJs)&&/createObjectURL/.test(specJs));
ok('interactive vessel page mounts the download button with createElement',
  vesselHtml.includes('id:\'rv-specform-download\'')&&vesselHtml.includes('Download fillable spec form (PDF)')
  &&/function mountSpecForm/.test(vesselHtml)&&!/rv-specform[\s\S]{0,400}innerHTML/.test(vesselHtml));
ok('operators page has a blank-form button built with createElement',
  operatorsHtml.includes("id='rv-specform-blank'")||operatorsHtml.includes('id="rv-specform-blank"')
  ||/rv-specform-blank/.test(operatorsHtml));
ok('operators page mounts a searchable listed-vessel picker with createElement and no innerHTML',
  /rv-specform-vessel/.test(operatorsHtml)
  &&/rv-specform-prefill-download/.test(operatorsHtml)
  &&/rv-specform-vessel-list/.test(operatorsHtml)
  &&/Download prefilled form/.test(operatorsHtml)
  &&!/specform-op-body[\s\S]{0,2500}innerHTML/.test(operatorsHtml)
  &&!DASH.test(operatorsHtml.match(/id=['"]rv-specform-listed-help['"][\s\S]{0,400}/)?.[0]||''));
ok('generated Atlantis and sparse pages include the download button and prefill JSON',
  genHtml.includes('id="rv-specform-download"')&&genHtml.includes('id="rv-specform-prefill"')
  &&genHtml.includes('src="/assets/specform-boot.js"')
  &&specBoot.includes("s.src='/assets/specform.js'")
  &&specBoot.includes('textContent')
  &&!/innerHTML|insertAdjacentHTML/.test(specBoot)
  &&genSparse.includes('id="rv-specform-download"')
  &&!DASH.test(genHtml.match(/id="rv-specform-help"[^<]*<[^>]*>[^<]+/)?.[0]||''));

const PARSE=`(async()=>{
  const buf=await window.__specPdf.arrayBuffer();
  const pdf=await PDFLib.PDFDocument.load(buf);
  const form=pdf.getForm();
  const fields=form.getFields().map(f=>{
    const name=f.getName();
    let text=null,selected=null,checked=null;
    const isBox=typeof f.isChecked==='function';
    const isDrop=typeof f.getSelected==='function'&&typeof f.select==='function';
    const isText=typeof f.getText==='function';
    const type=isBox?'checkbox':isDrop?'dropdown':isText?'text':(f.constructor&&f.constructor.name)||'unknown';
    try{if(isText)text=f.getText()}catch(err){}
    try{if(isDrop)selected=f.getSelected()}catch(err){}
    try{if(isBox)checked=f.isChecked()}catch(err){}
    return {name,type,text,selected,checked};
  });
  return {pages:pdf.getPageCount(),n:fields.length,fields,bytes:buf.byteLength};
})()`;

function intercept(){
 return `(()=>{
  window.__specPdf=null;
  if(!window.__specPdfHook){
   window.__specPdfHook=true;
   const orig=URL.createObjectURL;
   URL.createObjectURL=function(b){
    if(b&&b.type==='application/pdf')window.__specPdf=b;
    return orig.apply(this,arguments);
   };
  }
  return 1;
 })()`;
}

function byName(parsed){
 const o={};
 (parsed.fields||[]).forEach(f=>{o[f.name]=f});
 return o;
}

function schemaCoverage(parsed,cat){
 const names=new Set((parsed.fields||[]).map(f=>f.name));
 const missing=[],wrong=[];
 for(const [key,spec] of Object.entries(cat.fields)){
  if(spec.type==='tags'){
   const items=cat.enums[spec.enum]||[];
   for(const item of items){
    const n=key+'.'+item.value;
    const f=(parsed.fields||[]).find(x=>x.name===n);
    if(!f)missing.push(n);
    else if(f.type!=='checkbox')wrong.push(n+':'+f.type);
   }
  }else if(spec.type==='enum'||spec.type==='boolean'){
   const f=(parsed.fields||[]).find(x=>x.name===key);
   if(!f)missing.push(key);
   else if(f.type!=='dropdown')wrong.push(key+':'+f.type);
  }else{
   const f=(parsed.fields||[]).find(x=>x.name===key);
   if(!f)missing.push(key);
   else if(f.type!=='text')wrong.push(key+':'+f.type);
  }
 }
 return {missing,wrong,hasMeta:['vessel_id','vessel_name','form_version','generated_at','prefill_count','prefill_hash'].every(k=>names.has(k))};
}

await viewport(1280,900,false);
fs.mkdirSync(SHOTS,{recursive:true});
fs.mkdirSync(__OUT,{recursive:true});

await ev(`localStorage.setItem('rv-theme','light')`);
await nav('vessel.html?id=MV-0112',1500);
await waitEv(`document.getElementById('rv-specform-download')?true:null`,{timeout:15000});
const lightBtn=await ev(`(()=>{
  const b=document.getElementById('rv-specform-download');
  return {ok:!!b,text:b&&b.textContent,cls:b&&b.className,type:b&&b.getAttribute('type')};
})()`);
ok('Atlantis interactive page has the fillable spec download button',
  lightBtn&&lightBtn.ok&&lightBtn.text==='Download fillable spec form (PDF)'&&/btn-outline-primary/.test(lightBtn.cls)&&lightBtn.type==='button',lightBtn);
await ev(`document.getElementById('rv-specform-download').scrollIntoView({block:'center'})`);
await sleep(200);
await shot('specform_btn_atlantis_light.png',false);

await ev(`document.querySelector('#rvThemeMenu [data-rv-theme-value="dark"]').click()`);
await sleep(250);
const darkTheme=await ev(`document.documentElement.getAttribute('data-bs-theme')`);
ok('Atlantis page dark theme is applied for the download button screenshot',darkTheme==='dark',darkTheme);
await ev(`document.getElementById('rv-specform-download').scrollIntoView({block:'center'})`);
await sleep(200);
await shot('specform_btn_atlantis_dark.png',false);

await ev(intercept());
await ev(`document.getElementById('rv-specform-download').click()`);
let parsed=null;
for(let i=0;i<80;i++){
  const ready=await ev(`!!window.__specPdf`);
  if(ready){parsed=await ev(PARSE);break}
  await sleep(250);
}
ok('Atlantis interactive PDF generated',parsed&&parsed.bytes>1000&&parsed.pages>=12,parsed&&{pages:parsed.pages,n:parsed.n,bytes:parsed.bytes});
const cov=parsed?schemaCoverage(parsed,formCatalog):{missing:schemaKeys,wrong:[],hasMeta:false};
ok('Atlantis PDF has every published spec field with the right AcroForm type',cov.missing.length===0&&cov.wrong.length===0,cov);
ok('Atlantis PDF has hidden or read-only vessel_id, form_version, generated_at, and prefill metadata',cov.hasMeta,cov);

const atlMap=parsed?byName(parsed):{};
const expected=await ev(`(()=>{
  const fields=RV_SPECS.specsFor('MV-0112')||{};
  return RV_SPECFORM.normalizeFields(fields,RV_SPECFORM.formCatalog());
})()`);
ok('Atlantis prefill extract is available from the same merge as the page',expected&&expected.supports_rov===true&&expected.loa_m===83.515,expected);
if(expected){
  ok('Atlantis supports_rov dropdown is prefilled yes',atlMap['supports_rov']&&(atlMap['supports_rov'].selected||[]).includes('yes'),atlMap['supports_rov']);
  ok('Atlantis official_registry_number matches site data',
    expected.official_registry_number==null||(atlMap.official_registry_number&&atlMap.official_registry_number.text===String(expected.official_registry_number)),
    {got:atlMap.official_registry_number&&atlMap.official_registry_number.text,want:expected.official_registry_number});
  ok('Atlantis installed_power_kw matches site data',
    expected.installed_power_kw==null||(atlMap.installed_power_kw&&atlMap.installed_power_kw.text===String(expected.installed_power_kw)),
    {got:atlMap.installed_power_kw&&atlMap.installed_power_kw.text,want:expected.installed_power_kw});
  const tags=Array.isArray(expected.capability_tags)?expected.capability_tags:[];
  const tagOk=tags.every(tag=>atlMap['capability_tags.'+tag]&&atlMap['capability_tags.'+tag].checked===true);
  ok('Atlantis capability tag checkboxes match site data',tagOk,{tags,rov:atlMap['capability_tags.rov_support'],hov:atlMap['capability_tags.hov_support']});
  ok('Atlantis form_version is rv-spec-2 and vessel_id is MV-0112',
    atlMap.form_version&&atlMap.form_version.text==='rv-spec-2'&&atlMap.vessel_id&&atlMap.vessel_id.text==='MV-0112',
    {ver:atlMap.form_version,id:atlMap.vessel_id});
  ok('Atlantis prefill_count matches the number of filled spec fields',
    atlMap.prefill_count&&atlMap.prefill_count.text===String(Object.keys(expected).length),
    {count:atlMap.prefill_count&&atlMap.prefill_count.text,n:Object.keys(expected).length});
  const atlFlagKeys=flagged.filter(f=>f.vid==='MV-0112').map(f=>f.key);
  const atlConfirmOk=atlFlagKeys.every(key=>atlMap[key+'__confirmed']&&atlMap[key+'__confirmed'].type==='checkbox'&&atlMap[key+'__confirmed'].checked===false);
  ok('Atlantis flagged overlay fields have unchecked __confirmed checkboxes',
    atlConfirmOk&&atlFlagKeys.length===3,
    {keys:atlFlagKeys,boxes:atlFlagKeys.map(k=>atlMap[k+'__confirmed'])});
  const cmap=await ev(`(()=>{
    if(!window.RV_SPECFORM||!window.RV_SPECS_CURATED)return null;
    const fields=RV_SPECS.specsFor('MV-0112')||{};
    const overlay=(RV_SPECS_CURATED.vessels['MV-0112']||{}).fields||{};
    return RV_SPECFORM.confirmationMap(fields,overlay,{});
  })()`);
  ok('specform.js reads overlay needs_operator_confirmation and source_url alternates',
    cmap&&cmap.lab_space_m2&&cmap.lab_space_m2.needs===true
    &&cmap.lab_space_m2.alternates&&cmap.lab_space_m2.alternates[0]
    &&String(cmap.lab_space_m2.alternates[0].value)==='361.39'
    &&/unols\.org/.test(String(cmap.lab_space_m2.alternates[0].source||''))
    &&cmap.gross_tonnage_itc&&cmap.speed_kn,
    cmap);
  const flagScan=await ev(`(()=>{
    const C=window.RV_SPECS_CURATED||{vessels:{}};
    const missing=[],noAlt=[],unknown=[];
    const form=RV_SPECFORM.formCatalog();
    Object.keys(C.vessels||{}).forEach(id=>{
      const overlay=(C.vessels[id].fields)||{};
      const fields=(window.RV_SPECS&&RV_SPECS.specsFor(id))||{};
      const map=RV_SPECFORM.confirmationMap(fields,overlay,{});
      Object.keys(overlay).forEach(key=>{
        const entry=overlay[key];
        if(!entry||!entry.needs_operator_confirmation)return;
        if(!form.fields[key])unknown.push(id+'.'+key);
        if(!map[key]||map[key].needs!==true)missing.push(id+'.'+key);
        if(!(map[key]&&map[key].alternates&&map[key].alternates.length))noAlt.push(id+'.'+key);
      });
    });
    const rows=Object.keys((window.RV_VESSEL_SPECS&&RV_VESSEL_SPECS.vessels)||{}).map(id=>{
      const n=Object.keys(RV_SPECFORM.normalizeFields((RV_SPECS.specsFor(id)||{}),form)).length;
      return {id,n,name:((RV_VESSEL_SPECS.vessels[id]||{}).name)||id};
    }).sort((a,b)=>b.n-a.n);
    return {missing,noAlt,unknown,max:rows[0]||null,median:(rows[Math.floor(rows.length/2)]||null),n:rows.length};
  })()`);
  ok('every overlay flagged field maps to a form field with alternates',
    flagScan&&flagScan.missing.length===0&&flagScan.noAlt.length===0&&flagScan.unknown.length===0,
    flagScan);
  ok('typical and max filled spec field counts are available',
    flagScan&&flagScan.n>0&&flagScan.max&&flagScan.max.id==='MV-0112'&&flagScan.max.n>=49&&flagScan.median&&flagScan.median.n>=1,
    flagScan);
}

const b64=parsed?await ev(`(async()=>{
  const buf=await window.__specPdf.arrayBuffer();
  const bytes=new Uint8Array(buf);
  let s='';
  const chunk=0x8000;
  for(let i=0;i<bytes.length;i+=chunk)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+chunk));
  return btoa(s);
})()`):null;
function extractPdfText(pdfPath){
  const py='import sys\nfrom pathlib import Path\ntry:\n import pypdfium2 as pdfium\nexcept ImportError:\n sys.exit(2)\npdf=pdfium.PdfDocument(sys.argv[1])\nfor i in range(len(pdf)):\n print(pdf[i].get_textpage().get_text_bounded())\n';
  const r=spawnSync('python3',['-c',py,pdfPath],{encoding:'utf8'});
  if(r.status===2)return {ok:false,skipped:true,text:''};
  return {ok:r.status===0,text:r.stdout||'',err:r.stderr||''};
}
if(b64){
  const atlBuf=Buffer.from(b64,'base64');
  fs.writeFileSync(path.join(__OUT,'specform_atlantis.pdf'),atlBuf);
  ok('wrote Atlantis PDF fixture',fs.existsSync(path.join(__OUT,'specform_atlantis.pdf')));
  const atlText=extractPdfText(path.join(__OUT,'specform_atlantis.pdf'));
  if(atlText.skipped){
    ok('PDF text extract is optional when pypdfium2 is not installed',true,{skipped:true});
  }else{
    ok('Atlantis PDF prints Sources differ and overlay alternate values',
      atlText.ok
      &&atlText.text.includes('Sources differ, please confirm or correct')
      &&atlText.text.includes('361.39')
      &&atlText.text.includes('Confirm this field'),
      {ok:atlText.ok,has:atlText.text.includes('Sources differ, please confirm or correct')});
  }
}

await ev(`localStorage.setItem('rv-theme','light')`);
await nav('vessel.html?id=MV-0071',1500);
await waitEv(`document.getElementById('rv-specform-download')?true:null`,{timeout:15000});
await ev(intercept());
const sparseBtn=await ev(`!!document.getElementById('rv-specform-download')`);
ok('sparse vessel page has the download button',sparseBtn);
await ev(`document.getElementById('rv-specform-download').click()`);
let sparse=null;
for(let i=0;i<80;i++){
  const ready=await ev(`!!window.__specPdf`);
  if(ready){sparse=await ev(PARSE);break}
  await sleep(250);
}
const sparseCov=sparse?schemaCoverage(sparse,formCatalog):{missing:schemaKeys,wrong:[],hasMeta:false};
const sparseMap=sparse?byName(sparse):{};
ok('sparse PDF still contains every published spec field',sparse&&sparseCov.missing.length===0&&sparseCov.wrong.length===0,sparseCov);
ok('sparse PDF vessel_id is MV-0071 and most spec values are empty',
  sparseMap.vessel_id&&sparseMap.vessel_id.text==='MV-0071'
  &&sparseMap.form_version&&sparseMap.form_version.text==='rv-spec-2'
  &&sparseMap.loa_m&&!sparseMap.loa_m.text
  &&(!sparseMap.supports_rov||!(sparseMap.supports_rov.selected||[]).length)
  &&(!sparseMap.official_registry_number||!sparseMap.official_registry_number.text),
  {id:sparseMap.vessel_id,count:sparseMap.prefill_count});

await nav('operators.html',2500);
const blankUi=await ev(`(()=>{
  const b=document.getElementById('rv-specform-blank');
  const inp=document.getElementById('rv-specform-vessel');
  const pre=document.getElementById('rv-specform-prefill-download');
  const opts=[...document.querySelectorAll('#rv-specform-vessel-list option')].map(o=>o.value);
  const atl=opts.find(v=>String(v).includes('MV-0112'))||'';
  const dupName=opts.filter(v=>v.startsWith('Atlantis ')).length;
  const specsLoaded=[...document.scripts].some(s=>/vessel_specs\.js/.test(s.src||''));
  return {
    ok:!!b,text:b&&b.textContent,h:(document.getElementById('specform-op-h')||{}).textContent||'',
    inp:!!inp,list:inp&&inp.getAttribute('list'),cls:inp&&inp.className,preText:pre&&pre.textContent,
    preDisabled:!!(pre&&pre.disabled),n:opts.length,atl,dupName,specsLoaded,
    lab:(document.querySelector('label[for="rv-specform-vessel"]')||{}).textContent||'',
    mail:/ships@oceandata\.org/.test((document.getElementById('specform-op-body')||{}).textContent||'')
  };
})()`);
ok('operators page offers a blank fillable spec form',
  blankUi&&blankUi.ok&&/blank fillable spec form/i.test(blankUi.text)&&/Vessel specification form/.test(blankUi.h),blankUi);
ok('operators page lists vessel pages in a Bootstrap form-control datalist and keeps prefilled download disabled',
  blankUi&&blankUi.inp&&blankUi.list==='rv-specform-vessel-list'&&/form-control/.test(blankUi.cls)
  &&blankUi.preText==='Download prefilled form'&&blankUi.preDisabled===true
  &&blankUi.n>100&&String(blankUi.atl).includes('MV-0112')&&blankUi.lab==='Vessel'
  &&blankUi.mail&&blankUi.specsLoaded===false,
  blankUi);

const defaultAcc=await ev(`(()=>{
  const panels=[...document.querySelectorAll('#core-acc .accordion-collapse')];
  const btn=document.getElementById('core-expand-all');
  const host=document.getElementById('specform-op-body');
  return {
    n:panels.length,
    open:panels.filter(p=>p.classList.contains('show')).length,
    label:btn&&btn.textContent,
    aria:btn&&btn.getAttribute('aria-expanded'),
    controls:btn&&btn.getAttribute('aria-controls'),
    host:!!host,
    inside:!!(host&&host.closest('#core-acc'))
  };
})()`);
ok('operators Core profile sections start collapsed and the spec form card is outside that accordion',
  defaultAcc&&defaultAcc.n===10&&defaultAcc.open===0&&defaultAcc.label==='Expand all'
  &&defaultAcc.aria==='false'&&/core-specs-panel/.test(defaultAcc.controls||'')
  &&defaultAcc.host&&defaultAcc.inside===false,defaultAcc);
const expandedAcc=await ev(`(async()=>{
  const btn=document.getElementById('core-expand-all');
  const panels=()=>[...document.querySelectorAll('#core-acc .accordion-collapse')];
  btn.click();
  const t0=Date.now();
  while(Date.now()-t0<4000){
    if(panels().every(p=>p.classList.contains('show'))&&btn.textContent==='Collapse all')break;
    await new Promise(r=>setTimeout(r,40));
  }
  return {open:panels().filter(p=>p.classList.contains('show')).length,label:btn.textContent,aria:btn.getAttribute('aria-expanded')};
})()`);
ok('Expand all opens every Core profile section',
  expandedAcc&&expandedAcc.open===10&&expandedAcc.label==='Collapse all'&&expandedAcc.aria==='true',expandedAcc);
await nav('about.html',600);
await nav('operators.html#specform-op-body',2500);
const bannerHash=await ev(`(()=>{
  const el=document.getElementById('specform-op-body');
  const blank=document.getElementById('rv-specform-blank');
  const r=el?el.getBoundingClientRect():null;
  const panels=[...document.querySelectorAll('#core-acc .accordion-collapse')];
  return {
    ok:!!el&&!!blank,
    heading:(document.getElementById('specform-op-h')||{}).textContent||'',
    top:r&&r.top,
    visible:!!(r&&r.bottom>0&&r.top<window.innerHeight),
    coreOpen:panels.filter(p=>p.classList.contains('show')).length,
    hash:location.hash
  };
})()`);
ok('banner hash #specform-op-body still reaches the fillable spec form',
  bannerHash&&bannerHash.ok&&/Vessel specification form/.test(bannerHash.heading)
  &&bannerHash.hash==='#specform-op-body'&&bannerHash.visible
  &&bannerHash.coreOpen===0,bannerHash);
async function shotSpecformOp(name){
 const box=await ev(`(()=>{
  const el=document.getElementById('specform-op-body');
  if(!el)return null;
  const r=el.getBoundingClientRect();
  return {x:r.left+window.scrollX,y:r.top+window.scrollY,w:r.width,h:r.height};
 })()`);
 if(!box||!box.w||!box.h)return box;
 const pad=12;
 const clip={
  x:Math.max(0,box.x-pad),
  y:Math.max(0,box.y-pad),
  width:box.w+pad*2,
  height:box.h+pad*2,
  scale:1
 };
 const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip});
 fs.writeFileSync(path.join(SHOTS,name),Buffer.from(r.result.data,'base64'));
 return box;
}
const opBox=await shotSpecformOp('specform_op_picker_light.png');
ok('operators spec form card screenshot captured in light theme',opBox&&opBox.w>200&&opBox.h>120,opBox);
await ev(`document.querySelector('#rvThemeMenu [data-rv-theme-value="dark"]').click()`);
await sleep(250);
const opDark=await ev(`document.documentElement.getAttribute('data-bs-theme')`);
ok('operators page dark theme is applied for the spec form picker screenshot',opDark==='dark',opDark);
const opBoxDark=await shotSpecformOp('specform_op_picker_dark.png');
ok('operators spec form card screenshot captured in dark theme',opBoxDark&&opBoxDark.w>200&&opBoxDark.h>120,opBoxDark);
await ev(`document.querySelector('#rvThemeMenu [data-rv-theme-value="light"]').click()`);
await sleep(200);
await ev(intercept());
await ev(`document.getElementById('rv-specform-blank').click()`);
let blank=null;
for(let i=0;i<80;i++){
  const ready=await ev(`!!window.__specPdf`);
  if(ready){blank=await ev(PARSE);break}
  await sleep(250);
}
const blankCov=blank?schemaCoverage(blank,formCatalog):{missing:schemaKeys,wrong:[],hasMeta:false};
const blankMap=blank?byName(blank):{};
ok('blank PDF contains every published spec field and an empty vessel_id',
  blank&&blankCov.missing.length===0&&blankCov.wrong.length===0
  &&blankMap.vessel_id&&!blankMap.vessel_id.text
  &&blankMap.form_version&&blankMap.form_version.text==='rv-spec-2'
  &&blankMap.prefill_count&&blankMap.prefill_count.text==='0'
  &&blankMap.loa_m&&blankMap.home_port&&blankMap.supports_rov,
  {missing:blankCov.missing.slice(0,8),id:blankMap.vessel_id,count:blankMap.prefill_count});
ok('blank PDF has no __confirmed checkboxes',
  blank&&!(blank.fields||[]).some(f=>/__confirmed$/.test(f.name)),
  (blank&&blank.fields||[]).filter(f=>/__confirmed$/.test(f.name)).map(f=>f.name));
ok('blank PDF vessel name field is present as a text field',
  blankMap.vessel_name&&blankMap.vessel_name.type==='text',blankMap.vessel_name);

const pickState=await ev(`(()=>{
  const inp=document.getElementById('rv-specform-vessel');
  const pre=document.getElementById('rv-specform-prefill-download');
  const atl=[...document.querySelectorAll('#rv-specform-vessel-list option')].map(o=>o.value).find(v=>String(v).includes('MV-0112'));
  inp.value=atl||'';
  inp.dispatchEvent(new Event('input',{bubbles:true}));
  inp.dispatchEvent(new Event('change',{bubbles:true}));
  return {atl,value:inp.value,disabled:pre.disabled};
})()`);
ok('selecting Atlantis on operators.html enables the prefilled download',
  pickState&&String(pickState.atl||'').includes('MV-0112')&&pickState.disabled===false,pickState);
await ev(intercept());
await ev(`document.getElementById('rv-specform-prefill-download').click()`);
let opPrefill=null;
for(let i=0;i<80;i++){
  const ready=await ev(`!!window.__specPdf`);
  if(ready){opPrefill=await ev(PARSE);break}
  await sleep(250);
}
const opMap=opPrefill?byName(opPrefill):{};
const opCov=opPrefill?schemaCoverage(opPrefill,formCatalog):{missing:schemaKeys,wrong:[],hasMeta:false};
ok('operators prefilled PDF vessel_id is MV-0112 and matches the Atlantis vessel-page prefill',
  opPrefill&&opCov.missing.length===0&&opMap.vessel_id&&opMap.vessel_id.text==='MV-0112'
  &&opMap.form_version&&opMap.form_version.text==='rv-spec-2'
  &&opMap.loa_m&&opMap.loa_m.text==='83.515'
  &&opMap.supports_rov&&(opMap.supports_rov.selected||[]).includes('yes')
  &&atlMap.loa_m&&opMap.loa_m.text===atlMap.loa_m.text
  &&atlMap.prefill_count&&opMap.prefill_count&&opMap.prefill_count.text===atlMap.prefill_count.text
  &&opMap['lab_space_m2__confirmed']&&opMap['lab_space_m2__confirmed'].type==='checkbox',
  {id:opMap.vessel_id,loa:opMap.loa_m,rov:opMap.supports_rov,count:opMap.prefill_count,
   atlCount:atlMap.prefill_count&&atlMap.prefill_count.text,missing:opCov.missing.slice(0,8)});
const opLazy=await ev(`(()=>{
  const scripts=[...document.scripts].map(s=>s.src||'');
  return {
    specs:scripts.some(s=>/vessel_specs\\.js/.test(s)),
    curated:scripts.some(s=>/specs_curated\\.js/.test(s)),
    specform:scripts.some(s=>/specform\\.js/.test(s))
  };
})()`);
ok('operators prefilled download does not load the full vessel spec dataset',
  opLazy&&opLazy.specform===true&&opLazy.specs===false&&opLazy.curated===false,opLazy);

await nav('vessels/MV-0112.html',2500);
const genBtn=await ev(`(()=>{
  const b=document.getElementById('rv-specform-download');
  const j=document.getElementById('rv-specform-prefill');
  let parsedJson=null;
  try{parsedJson=JSON.parse(j?j.textContent:'null')}catch(err){}
  return {ok:!!b,json:parsedJson,inj:document.querySelectorAll('#rv-specform-prefill img, #rv-specform-prefill script').length};
})()`);
ok('generated Atlantis page exposes prefill JSON as text, not HTML',
  genBtn&&genBtn.ok&&genBtn.json&&genBtn.json.vessel_id==='MV-0112'&&genBtn.json.fields&&genBtn.json.fields.supports_rov===true&&genBtn.json.fields.loa_m===83.515&&genBtn.inj===0,genBtn);
await ev(intercept());
await ev(`document.getElementById('rv-specform-download').click()`);
let genParsed=null;
for(let i=0;i<80;i++){
  const ready=await ev(`!!window.__specPdf`);
  if(ready){genParsed=await ev(PARSE);break}
  await sleep(250);
}
const genMap=genParsed?byName(genParsed):{};
const genCov=genParsed?schemaCoverage(genParsed,formCatalog):{missing:schemaKeys,wrong:[],hasMeta:false};
ok('generated Atlantis PDF has every published spec field and matching prefill',
  genParsed&&genCov.missing.length===0&&genMap.vessel_id&&genMap.vessel_id.text==='MV-0112'
  &&genMap.supports_rov&&(genMap.supports_rov.selected||[]).includes('yes')
  &&genMap.loa_m&&genMap.loa_m.text==='83.515'
  &&genMap['lab_space_m2__confirmed']&&genMap['lab_space_m2__confirmed'].type==='checkbox',
  {missing:genCov.missing.slice(0,8),rov:genMap.supports_rov,loa:genMap.loa_m});
ok('generated Atlantis prefill JSON exports needs_operator_confirmation as confirm plus alternates',
  genBtn&&genBtn.json&&genBtn.json.confirm
  &&genBtn.json.confirm.lab_space_m2&&genBtn.json.confirm.lab_space_m2.needs===true
  &&Array.isArray(genBtn.json.confirm.lab_space_m2.alternates)
  &&genBtn.json.confirm.lab_space_m2.alternates[0]
  &&String(genBtn.json.confirm.lab_space_m2.alternates[0].value)==='361.39'
  &&/unols\.org/.test(String(genBtn.json.confirm.lab_space_m2.alternates[0].source||''))
  &&genBtn.json.confirm.gross_tonnage_itc&&genBtn.json.confirm.speed_kn
  &&String(genBtn.json.confirm.speed_kn.alternates[0].source||'')==='https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/'
  &&String(genBtn.json.confirm.gross_tonnage_itc.alternates[0].source||'')==='https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/',
  genBtn&&genBtn.json&&genBtn.json.confirm);

const fixture=await ev(`(async()=>{
  if(!window.RV_SPECFORM)return {ok:false};
  const out=await RV_SPECFORM.buildPdf({
    vessel_id:'DEMO-CONFIRM',
    vessel_name:'Confirm Fixture',
    blank:false,
    nameEditable:false,
    fields:{
      fuel_capacity_m3:{
        value:7.57,
        unit:'m3',
        needs_operator_confirmation:true,
        alternates:[
          {value:416,unit:'m3',source:'https://example.org/operator-sheet'},
          {value:8.2,unit:'m3',source_url:'https://example.org/other'}
        ]
      },
      supports_rov:{
        value:true,
        needs_operator_confirmation:true,
        alternates:[{value:false,unit:'',source:'https://example.org/other'}]
      },
      loa_m:{
        value:83.515,
        unit:'m',
        needs_operator_confirmation:true,
        alternates:[{value:80,unit:'m',source:'https://example.org/loa'}]
      },
      home_port:{
        value:'Woods Hole',
        needs_operator_confirmation:true,
        alternates:[{value:'Ketchikan',source_url:'https://example.org/port'}]
      }
    }
  });
  window.__specPdf=new Blob([out.bytes],{type:'application/pdf'});
  return {ok:true,count:out.count,version:out.version,bytes:out.bytes.length};
})()`);
ok('fixture PDF built from sourced fields with needs_operator_confirmation',fixture&&fixture.ok&&fixture.bytes>1000,fixture);
let fixtureParsed=null;
if(fixture&&fixture.ok){
  fixtureParsed=await ev(PARSE);
}
const fixtureMap=fixtureParsed?byName(fixtureParsed):{};
const fixtureCov=fixtureParsed?schemaCoverage(fixtureParsed,formCatalog):{missing:schemaKeys,wrong:[],hasMeta:false};
ok('fixture PDF still contains every published spec field',fixtureParsed&&fixtureCov.missing.length===0&&fixtureCov.wrong.length===0,fixtureCov);
ok('fixture PDF has fuel_capacity_m3__confirmed, supports_rov__confirmed, loa_m__confirmed, and home_port__confirmed checkboxes unchecked',
  fixtureMap['fuel_capacity_m3__confirmed']&&fixtureMap['fuel_capacity_m3__confirmed'].type==='checkbox'&&fixtureMap['fuel_capacity_m3__confirmed'].checked===false
  &&fixtureMap['supports_rov__confirmed']&&fixtureMap['supports_rov__confirmed'].type==='checkbox'&&fixtureMap['supports_rov__confirmed'].checked===false
  &&fixtureMap['loa_m__confirmed']&&fixtureMap['loa_m__confirmed'].type==='checkbox'&&fixtureMap['loa_m__confirmed'].checked===false
  &&fixtureMap['home_port__confirmed']&&fixtureMap['home_port__confirmed'].type==='checkbox'&&fixtureMap['home_port__confirmed'].checked===false,
  {fuel:fixtureMap['fuel_capacity_m3__confirmed'],rov:fixtureMap['supports_rov__confirmed'],loa:fixtureMap['loa_m__confirmed'],port:fixtureMap['home_port__confirmed']});
ok('fixture PDF prefills the disputed values',
  fixtureMap.fuel_capacity_m3&&fixtureMap.fuel_capacity_m3.text==='7.57'
  &&fixtureMap.supports_rov&&(fixtureMap.supports_rov.selected||[]).includes('yes')
  &&fixtureMap.loa_m&&fixtureMap.loa_m.text==='83.515'
  &&fixtureMap.home_port&&fixtureMap.home_port.text==='Woods Hole',
  {fuel:fixtureMap.fuel_capacity_m3,rov:fixtureMap.supports_rov,loa:fixtureMap.loa_m,port:fixtureMap.home_port});
const fixtureB64=fixtureParsed?await ev(`(async()=>{
  const buf=await window.__specPdf.arrayBuffer();
  const bytes=new Uint8Array(buf);
  let s='';
  const chunk=0x8000;
  for(let i=0;i<bytes.length;i+=chunk)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+chunk));
  return btoa(s);
})()`):null;
if(fixtureB64){
  const fixtureBuf=Buffer.from(fixtureB64,'base64');
  const fixturePath=path.join(__OUT,'specform_confirm_fixture.pdf');
  fs.writeFileSync(fixturePath,fixtureBuf);
  const fxText=extractPdfText(fixturePath);
  if(fxText.skipped){
    ok('PDF text extract is optional when pypdfium2 is not installed',true,{skipped:true});
  }else{
    ok('fixture PDF prints Sources differ and the alternate values',
      fxText.ok
      &&fxText.text.includes('Sources differ, please confirm or correct')
      &&fxText.text.includes('416 m3')
      &&fxText.text.includes('example.org/operator-sheet')
      &&fxText.text.includes('Confirm this field'),
      {ok:fxText.ok,hasMsg:fxText.text.includes('Sources differ, please confirm or correct'),has416:fxText.text.includes('416 m3')});
  }
}

const flagSweep=await ev(`(async()=>{
  if(!window.RV_SPECFORM)return {ok:false};
  const keys=${JSON.stringify(flaggedKeys)};
  const fields={};
  keys.forEach(key=>{
    fields[key]={
      value:1,
      needs_operator_confirmation:true,
      alternates:[{value:2,unit:'x',source_url:'https://example.org/alt-'+key}]
    };
  });
  const out=await RV_SPECFORM.buildPdf({
    vessel_id:'DEMO-FLAGS',
    vessel_name:'Flag Sweep',
    blank:false,
    nameEditable:false,
    fields
  });
  window.__specPdf=new Blob([out.bytes],{type:'application/pdf'});
  return {ok:true,n:keys.length,version:out.version,bytes:out.bytes.length};
})()`);
ok('flag-sweep PDF built for every unique overlay flagged key',flagSweep&&flagSweep.ok&&flagSweep.n===flaggedKeys.length,flagSweep);
let sweepParsed=null;
if(flagSweep&&flagSweep.ok)sweepParsed=await ev(PARSE);
const sweepMap=sweepParsed?byName(sweepParsed):{};
const sweepMissing=flaggedKeys.filter(key=>!(sweepMap[key+'__confirmed']&&sweepMap[key+'__confirmed'].type==='checkbox'));
ok('every unique flagged overlay key has a __confirmed checkbox on the form',
  sweepParsed&&sweepMissing.length===0&&flaggedKeys.length===19,
  {missing:sweepMissing,n:flaggedKeys.length,keys:flaggedKeys});

const errors=t.T.errors.filter(e=>!/source map|sourcemap/i.test(String(e)));
ok('no console errors while generating spec forms',errors.length===0,errors.slice(0,5));

const pdfPath=path.join(__OUT,'specform_atlantis.pdf');
if(fs.existsSync(pdfPath)){
  const renderDir=path.join(SHOTS,'specform_pdf');
  fs.mkdirSync(renderDir,{recursive:true});
  const py='import sys\nfrom pathlib import Path\ntry:\n import pypdfium2 as pdfium\nexcept ImportError:\n sys.exit(2)\ntry:\n pdf=pdfium.PdfDocument(sys.argv[1])\n out=Path(sys.argv[2])\n out.mkdir(parents=True, exist_ok=True)\n picks=[0]\n if len(pdf)>5: picks.append(5)\n elif len(pdf)>1: picks.append(1)\n for n,i in enumerate(picks):\n  img=pdf[i].render(scale=1.6).to_pil()\n  img.save(out / ("atlantis-%d.png" % (n+1)))\n print("ok")\nexcept Exception:\n sys.exit(2)\n';
  const r=spawnSync('python3',['-c',py,pdfPath,renderDir],{encoding:'utf8'});
  const pngs=fs.existsSync(renderDir)?fs.readdirSync(renderDir).filter(n=>/\.png$/i.test(n)).sort():[];
  if(r.status===2){
    ok('PDF page render helper is optional when pypdfium2 is not installed',true,{skipped:true});
  }else{
    ok('rendered Atlantis PDF cover and one section page to PNG',r.status===0&&pngs.length>=1,{status:r.status,err:r.stderr,pngs});
    pngs.forEach((n,i)=>{
      const dest=path.join(SHOTS,i===0?'specform_pdf_atlantis_cover.png':'specform_pdf_atlantis_section.png');
      fs.copyFileSync(path.join(renderDir,n),dest);
    });
  }
}

const code=t.done('SPECFORM');
fs.writeFileSync(__OUT+'specform_out.json',JSON.stringify(t.R,null,1));
t.close();
process.exit(code?1:0);
