/* Ship map dataset chooser and fleet facet reader. Loaded only after Datasets is opened.
   Archive and Data type only. No Activity taxonomy, request, or control. */
const RELEASE='e62b51c0ea58dbb8';
const AS_OF='2026-12-17';
const FACET_VERSION=1;
const EXPECTED_N=8480;
const MAX_DECODED=512*1024;
const MAX_GZIP=102400;
const ARCHIVES=[
  {id:'r2r',bit:0,label:'R2R'},
  {id:'bco-dmo',bit:1,label:'BCO-DMO'},
  {id:'cchdo',bit:2,label:'CCHDO'},
  {id:'mgds',bit:3,label:'MGDS'},
  {id:'usap-dc',bit:4,label:'USAP-DC'},
  {id:'ncei',bit:5,label:'NOAA NCEI'},
  {id:'jasadcp',label:'JASADCP'},
  {id:'other',bit:6,label:'Other verified archive'}
];
const JASADCP_NOTE='JASADCP tracks match ADCP and the JASADCP archive. Other archive or data type choices keep a JASADCP track only when an explicit ties.js link names an R2R cruise that matches. A tied cruise is counted once.';
const DEVICES=[
  {id:'multibeam',bit:7,label:'Multibeam sonar'},
  {id:'ctd',bit:8,label:'CTD'},
  {id:'adcp',bit:9,label:'ADCP'},
  {id:'thermosalinograph',bit:10,label:'Thermosalinograph'},
  {id:'fluorometer',bit:11,label:'Fluorometer'},
  {id:'gravity',bit:12,label:'Gravity'},
  {id:'magnetics',bit:13,label:'Magnetics'},
  {id:'met-nav',bit:14,label:'Weather and navigation'},
  {id:'subbottom',bit:15,label:'Subbottom profiler'},
  {id:'xbt',bit:16,label:'XBT'},
  {id:'expendable-probe',bit:17,label:'Expendable probes'},
  {id:'singlebeam',bit:18,label:'Singlebeam sonar'},
  {id:'splitbeam',bit:19,label:'Splitbeam sonar'},
  {id:'oxygen',bit:20,label:'Oxygen sensor'},
  {id:'carbonate',bit:21,label:'pH or pCO2 sensors'},
  {id:'optics',bit:22,label:'Radiometer or transmissometer'},
  {id:'water-temperature',bit:23,label:'Water temperature probe'},
  {id:'sound-speed',bit:24,label:'Sound speed (SSV)'},
  {id:'nitrate',bit:25,label:'Nitrate sensor'},
  {id:'hdss',bit:26,label:'HDSS'},
  {id:'flow',bit:27,label:'Flowmeter'},
  {id:'wave-radar',bit:28,label:'Wave radar'},
  {id:'support-device',bit:29,label:'Winch or time server'},
  {id:'unmapped',bit:30,label:'Unclassified R2R device'}
];
const PRIMARY=['multibeam','ctd','adcp','thermosalinograph','met-nav','subbottom'];
const ARCHIVE_BY_ID=Object.create(null);
const DEVICE_BY_ID=Object.create(null);
ARCHIVES.forEach(item=>{ARCHIVE_BY_ID[item.id]=item});
DEVICES.forEach(item=>{DEVICE_BY_ID[item.id]=item});
const ROOT_KEYS=['schema','facet_version','release','as_of','n','v'];
const VID=/^MV-\d{4}$/;

function own(o,k){return o!=null&&Object.prototype.hasOwnProperty.call(o,k)}
function maskHas(mask,bit){return ((mask>>>bit)&1)===1}
function groupHits(mask,codes,table){
  if(!codes||!codes.length)return true;
  for(let i=0;i<codes.length;i++){
    const item=own(table,codes[i])?table[codes[i]]:null;
    if(item&&Number.isInteger(item.bit)&&maskHas(mask,item.bit))return true;
  }
  return false;
}
function offeredDevices(){
  return DEVICES.filter(item=>item.id!=='xbt');
}
function asciiLess(a,b){
  const aa=String(a),bb=String(b);
  const n=Math.min(aa.length,bb.length);
  for(let i=0;i<n;i++){
    const d=aa.charCodeAt(i)-bb.charCodeAt(i);
    if(d)return d<0;
  }
  return aa.length<bb.length;
}
function exactKeys(obj,keys){
  if(!obj||typeof obj!=='object'||Array.isArray(obj))return false;
  const got=Object.keys(obj);
  if(got.length!==keys.length)return false;
  for(let i=0;i<keys.length;i++)if(got[i]!==keys[i])return false;
  return true;
}
function validateFleet(doc){
  if(!exactKeys(doc,ROOT_KEYS))return null;
  if(doc.schema!=='rv-fleet-facets/1')return null;
  if(doc.facet_version!==FACET_VERSION)return null;
  if(doc.release!==RELEASE||doc.as_of!==AS_OF)return null;
  if(doc.n!==EXPECTED_N||!Array.isArray(doc.v)||doc.v.length!==49)return null;
  const byShip=Object.create(null);
  let total=0,prevShip='';
  for(let i=0;i<doc.v.length;i++){
    const row=doc.v[i];
    if(!Array.isArray(row)||row.length!==2)return null;
    const vid=row[0],cruises=row[1];
    if(typeof vid!=='string'||!VID.test(vid))return null;
    if(prevShip&&!asciiLess(prevShip,vid))return null;
    prevShip=vid;
    if(!Array.isArray(cruises)||!cruises.length)return null;
    const map=Object.create(null);
    let prevCruise='';
    for(let j=0;j<cruises.length;j++){
      const pair=cruises[j];
      if(!Array.isArray(pair)||pair.length!==2)return null;
      const cid=pair[0],mask=pair[1];
      if(typeof cid!=='string'||!cid||cid.length>40)return null;
      if(prevCruise&&!asciiLess(prevCruise,cid))return null;
      prevCruise=cid;
      if(!Number.isInteger(mask)||mask<0||mask>2147483647)return null;
      if((mask&~127)!==0&&(mask&1)===0)return null;
      if((mask&(1<<16))!==0&&(mask&(1<<17))===0)return null;
      if(own(map,cid))return null;
      map[cid]=mask;
      total++;
    }
    byShip[vid]=map;
  }
  if(total!==EXPECTED_N)return null;
  return {doc:doc,byShip:byShip,n:total};
}
function lookupMask(index,vid,cid,hatteras){
  if(!index||!index.byShip)return null;
  const id=String(cid||'');
  const ship=String(vid||'');
  if(ship==='MV-0178'&&hatteras&&hatteras.has(id)){
    const alias=index.byShip['MV-0177'];
    return alias&&own(alias,id)?alias[id]:null;
  }
  const map=index.byShip[ship];
  if(!map||!own(map,id))return null;
  return map[id];
}
function cruiseMatchesMask(mask,archive,device){
  if(!Number.isInteger(mask))return false;
  if(!(archive&&archive.length)&&!(device&&device.length))return true;
  if(mask===0)return false;
  return groupHits(mask,archive||[],ARCHIVE_BY_ID)&&groupHits(mask,device||[],DEVICE_BY_ID);
}
function labelsForMask(mask){
  const out=[];
  if(!Number.isInteger(mask)||mask===0)return out;
  ARCHIVES.forEach(item=>{if(Number.isInteger(item.bit)&&maskHas(mask,item.bit))out.push(item.label)});
  offeredDevices().forEach(item=>{if(maskHas(mask,item.bit))out.push(item.label)});
  return out;
}
async function readFleetResponse(res){
  if(!res||!res.ok)throw new Error('status');
  const type=String(res.headers&&res.headers.get?res.headers.get('content-type')||'':'');
  if(type&&!/json|javascript|text\/plain|octet-stream/i.test(type))throw new Error('type');
  const buf=await res.arrayBuffer();
  if(buf.byteLength>MAX_DECODED)throw new Error('size');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(buf);
  if(/^\s*</.test(text))throw new Error('html');
  let doc;
  try{doc=JSON.parse(text)}catch(err){throw new Error('json')}
  const parsed=validateFleet(doc);
  if(!parsed)throw new Error('schema');
  return parsed;
}
function el(tag,attrs,...kids){
  const node=document.createElement(tag);
  if(attrs)Object.keys(attrs).forEach(k=>{
    if(k==='class')node.className=attrs[k];
    else if(k.slice(0,2)==='on')return;
    else if(attrs[k]==null||attrs[k]===false)return;
    else node.setAttribute(k,attrs[k]===true?'':String(attrs[k]));
  });
  kids.forEach(kid=>{
    if(kid==null||kid===false)return;
    node.append(kid.nodeType?kid:document.createTextNode(String(kid)));
  });
  return node;
}
function countLabel(n){
  if(n==null)return '';
  return n.toLocaleString('en-US')+(n===1?' cruise':' cruises');
}
function renderChooser(host,state,api){
  host.replaceChildren();
  const draft=state.draft||{archive:[],device:[]};
  const body=el('div',{class:'mp-dataset-body'});
  body.append(el('h3',{class:'h6 mb-1'},'Find cruises with public data'));
  body.append(el('p',{class:'small mb-2'},'Choose any archive and any data type. A cruise must match both groups you use. The data can be in different archives on the same cruise.'));
  const arch=el('fieldset',{class:'mp-ds-group mb-2'});
  arch.append(el('legend',{class:'form-label fw-semibold small mb-1'},'Archive'));
  ARCHIVES.forEach(item=>{
    const id='mp-ds-a-'+item.id;
    const box=el('input',{class:'form-check-input',type:'checkbox',id:id,'data-ds-archive':item.id});
    box.checked=draft.archive.indexOf(item.id)>=0;
    box.addEventListener('change',()=>api.onChange());
    const count=state.counts&&state.counts.archive?state.counts.archive[item.id]:null;
    const lab=el('label',{class:'form-check-label',for:id},item.label+(count==null?'':' ('+countLabel(count)+')'));
    arch.append(el('div',{class:'form-check'},box,lab));
  });
  body.append(arch);
  const dev=el('fieldset',{class:'mp-ds-group mb-2'});
  dev.append(el('legend',{class:'form-label fw-semibold small mb-1'},'Data type'));
  dev.append(el('p',{class:'small text-body-secondary mb-1'},'Based on R2R fileset records. JASADCP tracks count as ADCP.'));
  const addDev=(item,parent)=>{
    const id='mp-ds-d-'+item.id;
    const box=el('input',{class:'form-check-input',type:'checkbox',id:id,'data-ds-device':item.id});
    box.checked=draft.device.indexOf(item.id)>=0;
    box.addEventListener('change',()=>api.onChange());
    const count=state.counts&&state.counts.device?state.counts.device[item.id]:null;
    const lab=el('label',{class:'form-check-label',for:id},item.label+(count==null?'':' ('+countLabel(count)+')'));
    parent.append(el('div',{class:'form-check'},box,lab));
  };
  PRIMARY.forEach(id=>addDev(DEVICE_BY_ID[id],dev));
  const more=el('details',{class:'mt-1 mb-1'});
  more.append(el('summary',null,'More data types'));
  offeredDevices().forEach(item=>{if(PRIMARY.indexOf(item.id)<0)addDev(item,more)});
  dev.append(more);
  body.append(dev);
  body.append(el('p',{class:'small mb-2','data-jasadcp-note':'chooser'},JASADCP_NOTE));
  const preview=state.previewText||'';
  body.append(el('p',{class:'small mb-0','data-ds-preview':'1'},preview));
  host.append(body);
  const row=el('div',{class:'mp-dataset-foot d-flex flex-wrap gap-1'});
  if(state.clearable){
    const clear=el('button',{type:'button',class:'btn btn-outline-secondary btn-sm',id:'mp-ds-clear'},'Clear datasets');
    clear.addEventListener('click',()=>api.onClear());
    row.append(clear);
  }
  const close=el('button',{type:'button',class:'btn btn-outline-secondary btn-sm',id:'mp-ds-close'},'Close');
  close.addEventListener('click',()=>api.onClose());
  row.append(close);
  host.append(row);
}
function readDraft(host){
  const archive=[],device=[];
  host.querySelectorAll('[data-ds-archive]').forEach(box=>{if(box.checked)archive.push(box.getAttribute('data-ds-archive'))});
  host.querySelectorAll('[data-ds-device]').forEach(box=>{if(box.checked)device.push(box.getAttribute('data-ds-device'))});
  archive.sort((a,b)=>ARCHIVES.findIndex(x=>x.id===a)-ARCHIVES.findIndex(x=>x.id===b));
  device.sort((a,b)=>DEVICES.findIndex(x=>x.id===a)-DEVICES.findIndex(x=>x.id===b));
  return {archive:archive,device:device};
}

export {
  RELEASE,AS_OF,FACET_VERSION,EXPECTED_N,MAX_DECODED,MAX_GZIP,
  ARCHIVES,DEVICES,PRIMARY,ARCHIVE_BY_ID,DEVICE_BY_ID,JASADCP_NOTE,
  maskHas,groupHits,validateFleet,lookupMask,cruiseMatchesMask,labelsForMask,
  readFleetResponse,renderChooser,readDraft,offeredDevices
};
