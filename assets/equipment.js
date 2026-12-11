/* On-board equipment and operator-maintained specs (prototype).
   - RV_EQ.renderPublic(id, vessel, anchor): "On-board equipment" + provenance on vessel.html, for any vessel id.
   - RV_EQ.initEditor(hostId, pickId): operator editor on operators.html; produces a change submission (JSON download + mailto summary).
   Data: data/equipment.js (window.RV_EQUIP), assets/equipment_vocab.js (window.RV_EQ_VOCAB), assets/i18n/strings.*.js (window.RV_STRINGS).
   Security: external/user strings only ever become text nodes or attributes via RV.h (href/src through RV.safeUrl);
   form values are set through .value; no innerHTML with data. mailto: hrefs are built from a constant address plus encodeURIComponent. */
(function(){
 'use strict';
 const own=(o,k)=>o!=null&&typeof o==='object'&&Object.prototype.hasOwnProperty.call(o,k);
 const str=x=>x==null?'':String(x),arr=x=>Array.isArray(x)?x:[];
 const VOC=window.RV_EQ_VOCAB||{categories:[],quantities:{},profile_fields:[],measure_params:[],statuses:[],roles:[],contact_roles:[],languages:[],l22:{},limits:{}};
 const LIM=Object.assign({name:120,make:80,model:80,specs:300,notes:1000,category_other:60,source:300,homeport:120,contact_url:300,email:254,items:400,contacts:12,quantity_max:999},VOC.limits||{});
 const S=(k,vars)=>{const T=window.RV_STRINGS||{};let s=own(T,k)?String(T[k]):k;if(vars)for(const [a,b] of Object.entries(vars))s=s.split('{'+a+'}').join(str(b));return s};
 const CAT={};arr(VOC.categories).forEach(c=>{if(c&&c.key)CAT[c.key]=c});
 const CAT_KEYS=arr(VOC.categories).map(c=>c.key);
 const QTY=VOC.quantities||{},PF=arr(VOC.profile_fields),MP={};arr(VOC.measure_params).forEach(m=>{if(Array.isArray(m))MP[m[0]]={label:m[1],q:m[2]}});
 const STATUSES=['installed','planned','removed'];
 const DATE=/^\d{4}-\d{2}-\d{2}$/,EMAIL=/^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,24}$/,L22RE=/^TOOL\d{4}$/,LANGRE=/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/,CTRL=/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
 const PERSONAL=/^[a-z]+[._-][a-z]+$|^[a-z]\.?[a-z]{2,}$/i,ROLEW=/ops|operation|marine|ship|vessel|science|tech|info|office|schedul|enquir|contact|admin|support|research|fleet|desk|team|group/i;
 const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
 const okDate=d=>typeof d==='string'&&DATE.test(d)?d:'';
 const num=x=>typeof x==='number'&&isFinite(x);
 const h=(...a)=>window.RV.h(...a);
 const data=()=>{const D=window.RV_EQUIP;return D&&typeof D==='object'&&D.vessels&&typeof D.vessels==='object'?D:{vessels:{}}};
 const recordFor=id=>{const D=data();return own(D.vessels,id)&&D.vessels[id]&&typeof D.vessels[id]==='object'?D.vessels[id]:null};
 const catLabel=it=>it&&it.category==='other'&&it.category_other?str(it.category_other).slice(0,LIM.category_other):(CAT[it&&it.category]?CAT[it.category].label:'Other');
 const unitFactor=(q,u)=>{const Q=QTY[q];return Q&&Q.units&&own(Q.units,u)&&num(Q.units[u])?Q.units[u]:null};
 const unitLabel=u=>u==='m2'?'m²':u==='m3'?'m³':u==='ft2'?'ft²':str(u);
 /* SI value -> "12.3 kn" in the display unit (falls back to SI). */
 const fmtQ=(v,q,disp)=>{if(q==='text')return str(v);if(!num(v))return '';const Q=QTY[q]||{};let u=disp&&unitFactor(q,disp)?disp:(Q.si||'');const f=unitFactor(q,u)||1;const x=v/f;const r=Math.abs(x)>=100?Math.round(x):Math.round(x*100)/100;return r.toLocaleString('en')+(u?' '+unitLabel(u):'')};
 const fmtMeasure=m=>{if(!m||!own(MP,m.param)||!num(m.value_si))return '';return MP[m.param].label+' '+fmtQ(m.value_si,MP[m.param].q,m.display_unit)};
 const badge=ver=>ver==='operator-verified'
  ?h('span',{class:'badge text-bg-success fw-normal',title:S('eq.badge.verifiedTitle')},S('eq.badge.verified'))
  :h('span',{class:'badge bg-body-secondary text-body border fw-normal',title:S('eq.badge.compiledTitle')},S('eq.badge.compiled'));
 const statusBadge=s=>{const k=STATUSES.includes(s)?s:'installed';return h('span',{class:'badge fw-normal '+(k==='installed'?'bg-success-subtle text-success-emphasis':k==='planned'?'bg-info-subtle text-info-emphasis':'text-bg-secondary')},S('eq.status.'+k))};
 const link=(u,t)=>{const s=window.RV.safeUrl(u);return s&&/^https?:/i.test(s)?h('a',{href:s,rel:'noopener'},t):null};
 const mailtoEl=(email,text)=>{if(typeof email!=='string'||!EMAIL.test(email))return null;const a=document.createElement('a');a.setAttribute('href','mailto:'+email);a.textContent=text||email;return a};
 const l22Link=c=>typeof c==='string'&&L22RE.test(c)?h('a',{href:'https://vocab.nerc.ac.uk/collection/L22/current/'+c+'/',rel:'noopener',title:str(own(VOC.l22,c)?VOC.l22[c]:'')},c):null;
 const daysSince=d=>{if(!okDate(d))return Infinity;return (Date.now()-new Date(d+'T00:00:00').getTime())/864e5};
 /* Core fields from vessels.json, presented as compiled values with the registry's source string. */
 const coreProfile=v=>{const out={},n=x=>{const f=parseFloat(String(x==null?'':x).replace(/,/g,''));return isFinite(f)?f:null};
  PF.forEach(f=>{if(!f.core||!v||v[f.core]==null||v[f.core]==='')return;const val=f.quantity==='text'?str(v[f.core]):n(v[f.core]);if(val==null)return;
   out[f.key]={value:val,display_unit:f.display||null,prov:{verification:'compiled',source:str(v.src),by_role:'ResearchVessels.org compiler'}}});return out};
 const mergedProfile=(v,rec)=>{const core=coreProfile(v),p=rec&&rec.profile&&typeof rec.profile==='object'?rec.profile:{},out={};
  PF.forEach(f=>{const x=own(p,f.key)&&p[f.key]&&typeof p[f.key]==='object'?p[f.key]:(own(core,f.key)?core[f.key]:null);if(x)out[f.key]=x});return out};
 const notesNodes=it=>{const N=it&&it.notes&&typeof it.notes==='object'?it.notes:{},orig=LANGRE.test(str(it&&it.notes_original_lang))?it.notes_original_lang:(own(N,'en')?'en':Object.keys(N).find(k=>LANGRE.test(k)));
  if(!orig||!own(N,orig)||!str(N[orig]))return null;const o=h('div',{lang:orig},str(N[orig]).slice(0,LIM.notes));
  if(orig!=='en'){o.append(' ',h('span',{class:'text-body-secondary small'},'(',S('eq.lang.original',{lang:orig}),')'));if(own(N,'en')&&str(N.en))return [o,h('div',{lang:'en',class:'text-body-secondary'},'EN: ',str(N.en).slice(0,LIM.notes))]}
  return o};

 /* ---------------- Public vessel page ---------------- */
 /* One equipment table (2026-11-27): operator / compiled items plus any R2R instrument rows not already in them.
    opts.r2r: [{type,make,model,serial,location}] from data/r2r.js; opts.r2rLabel(type) -> readable device type;
    opts.r2rUrl: the ship's R2R page. Each row's Source cell says where it came from; R2R is credited (with its link)
    on every row compiled from R2R, and NERC L22 TOOL codes link to the vocabulary. */
 const isR2R=it=>/R2R|Rolling Deck/i.test(str(it&&it.prov&&it.prov.source))||/-r2r-/.test(str(it&&it.id));
 const mkey=x=>str(x).toLowerCase().replace(/[^a-z0-9]/g,'');
 const DEV_RE=/^[A-Za-z0-9:_-]{1,40}$/;
 /* Copy a published R2R item. serial is never copied, even if a file still has it. */
 function takeR2RItem(it){
  if(!it||typeof it!=='object'||!str(it.name))return null;
  const id=str(it.id);
  if(!/^[A-Za-z0-9._-]{1,64}$/.test(id))return null;
  const out={id,category:str(it.category||'other'),name:str(it.name).slice(0,LIM.name),make:it.make==null?null:str(it.make).slice(0,LIM.make),model:it.model==null?null:str(it.model).slice(0,LIM.model),l22:it.l22||null,l05:it.l05||null,quantity:it.quantity,specs:str(it.specs).slice(0,LIM.specs),measure:it.measure||null,status:it.status||'installed',notes:it.notes&&typeof it.notes==='object'?it.notes:{},notes_original_lang:it.notes_original_lang||null,updated_at:okDate(str(it.updated_at)),updated_by_role:str(it.updated_by_role).slice(0,80),prov:it.prov&&typeof it.prov==='object'?it.prov:{source:'R2R'}};
  if(DEV_RE.test(str(it.device_type)))out.device_type=str(it.device_type);
  if(it.location)out.location=str(it.location).slice(0,200);
  if(Number.isInteger(it.last_seen)&&it.last_seen>=1900&&it.last_seen<=2100)out.last_seen=it.last_seen;
  if(it.recency==='recent'||it.recency==='legacy'||it.recency==='unverified')out.recency=it.recency;
  if(it.category_other)out.category_other=str(it.category_other).slice(0,LIM.category_other);
  return out;
 }
 /* Data archive links from data/equipment/archive_links.js. Shown beside an R2R device-type
    group when a reviewed rule names that vessel and that type. Names and titles are text.
    href goes through RV.safeUrl. Ships and types with no confirmed entry are left blank.
    ADCP is not in that file: the hull ADCP block already lists its portals. */
 function archiveSpan(vesselId, deviceType){
  const D=window.RV_EQ_ARCHIVES;
  if(!D||typeof D!=='object'||!Array.isArray(D.rules)||!window.RV)return null;
  if(!DEV_RE.test(deviceType))return null;
  const clip=x=>str(x).replace(CTRL,'').trim();
  const scopes=D.scopes&&typeof D.scopes==='object'?D.scopes:{};
  const vrec=D.vessels&&typeof D.vessels==='object'&&own(D.vessels,vesselId)?D.vessels[vesselId]:null;
  const links=[];
  const seen=new Set();
  arr(D.rules).forEach(rule=>{
   if(!rule||typeof rule!=='object')return;
   const types=arr(rule.device_types).map(str);
   if(types.indexOf(deviceType)<0)return;
   const scope=scopes[str(rule.scope)];
   const vessels=arr(scope&&scope.vessels).map(str);
   if(vessels.indexOf(vesselId)<0)return;
   arr(rule.links).forEach(L=>{
    if(!L||typeof L!=='object')return;
    const name=clip(L.name).slice(0,80);
    if(!name)return;
    const raw=str(L.url_from)==='r2r_vessel'?(vrec&&vrec.r2r_url):L.url;
    const href=window.RV.safeUrl(raw);
    if(!href||!/^https:\/\//i.test(href))return;
    const key=name+'\n'+href;
    if(seen.has(key))return;
    seen.add(key);
    const by=L.what_by_type&&typeof L.what_by_type==='object'&&own(L.what_by_type,deviceType)?L.what_by_type[deviceType]:L.what;
    links.push({name,href,what:clip(by).slice(0,300)});
   });
  });
  if(!links.length)return null;
  const span=h('span',{class:'fw-normal','data-archive':deviceType});
  span.append('Data archive: ');
  links.forEach((L,i)=>{
   if(i)span.append(', ');
   const a=h('a',{href:L.href,target:'_blank',rel:'noopener',title:L.what||null},L.name);
   span.append(a);
  });
  return span;
 }
 function sourceNote(doc,items){
  const sample=items.find(isR2R)||{};
  const date=okDate(str(doc&&doc.fetched).slice(0,10))||okDate(str(sample.updated_at))||okDate(str(sample.prov&&sample.prov.at));
  const url=window.RV.safeUrl((doc&&doc.r2r_url)||(sample.prov&&sample.prov.source_url)||'');
  const p=h('p',{class:'small mb-2','data-r2r-source':''},'Source: R2R, fetched ',date||'unknown','. ');
  const a=link(url,'R2R vessel page');
  if(a)p.append(a);
  return p;
 }
 function recencyBits(it){
  const r=str(it&&it.recency);
  const badge=r==='legacy'?h('span',{class:'badge text-bg-warning fw-normal','data-recency':'legacy'},'Legacy')
   :r==='unverified'?h('span',{class:'badge text-bg-secondary fw-normal','data-recency':'unverified'},'Unverified')
   :r==='recent'?h('span',{class:'badge bg-success-subtle text-success-emphasis fw-normal','data-recency':'recent'},'Recent'):null;
  const year=Number.isInteger(it&&it.last_seen)?it.last_seen:null;
  const seen=year?h('span',{class:'text-body-secondary'},(badge?' ':'')+'Last seen '+year):null;
  if(!badge&&!seen)return null;
  return h('div',{class:'small mt-1'},badge,seen);
 }
 function groupMeta(it){
  if(DEV_RE.test(str(it.device_type))){const label=str(it.name).slice(0,LIM.name)||str(it.device_type);return {key:'t:'+str(it.device_type),label,sort:'0'+label.toLowerCase()}}
  const k=CAT_KEYS.includes(it.category)?(it.category==='other'?'other:'+str(it.category_other).slice(0,LIM.category_other):it.category):'other:';
  const i=CAT_KEYS.indexOf(k.split(':')[0]);
  return {key:'c:'+k,label:catLabel(it),sort:'1'+String(i<0?99:i).padStart(2,'0')+k};
 }
 function assembleItems(id,opts,imported){
  const rec=recordFor(id);
  let items=arr(rec&&rec.items).filter(it=>it&&typeof it==='object'&&str(it.name)).slice();
  const docItems=arr(imported&&imported.items).map(takeR2RItem).filter(Boolean);
  if(docItems.length){
   items=items.filter(it=>!isR2R(it)).concat(docItems);
   return items;
  }
  /* A refreshed R2R import already on the record is the list. Do not add older data/r2r.js rows beside it. */
  if(items.some(it=>it.recency||it.device_type))return items;
  const r2rUrl=window.RV.safeUrl(opts.r2rUrl);
  const have=new Set(items.filter(isR2R).map(it=>mkey(it.model)).filter(Boolean));
  let r2rOnly=0;
  arr(opts.r2r).forEach(x=>{if(!x||typeof x!=='object')return;const k=mkey(x.model);if(k&&have.has(k))return;if(k)have.add(k);
   const lab=typeof opts.r2rLabel==='function'?str(opts.r2rLabel(x.type)):str(x.type);r2rOnly++;
   const loc=str(x.location).slice(0,200);
   items.push({id:'r2r-row-'+r2rOnly,category:'other',category_other:'R2R instruments',name:lab||'Instrument',make:str(x.make).slice(0,LIM.make),model:str(x.model).slice(0,LIM.model),l22:null,quantity:null,specs:'',location:loc||null,measure:null,status:'installed',notes:{},
    updated_at:okDate(str(opts.r2rFetched).slice(0,10)),updated_by_role:'R2R',prov:{verification:'compiled',source:'Rolling Deck to Repository (R2R) vessel instrument list, CC0',source_url:r2rUrl||'https://www.rvdata.us/',by_role:'R2R'}})});
  return items;
 }
 /* Hull ADCP from data/adcp.js. Shown only for a vessel id in that file.
    Model strings, processing text, portal names, and notes become text nodes.
    A parenthetical UH code is stored as {model, secondary:true} and drawn in parentheses.
    Marine Facilities Planning and R2R disagreements stay in the notes paragraph.
    uhdas yes means this ship is on the public UHDAS list. adcp_acquisition is separate:
    UHDAS ships missing from the static table keep Acquisition: UHDAS and a short note.
    "Not on the public UHDAS list" is only for ships that are off that table and are not UHDAS.
    Ships with no entry are omitted. An empty model list does not draw "Hull ADCP: Unknown"
    except the NOAA ships whose acquisition is unknown. */
 const UH_ADCP_LIST='https://currents.soest.hawaii.edu/uhdas_fromships_static.html';
 function hullAdcpBlock(id){
  const D=window.RV_ADCP;
  if(!D||typeof D!=='object'||!D.vessels||typeof D.vessels!=='object'||!own(D.vessels,id))return null;
  const rec=D.vessels[id];
  if(!rec||typeof rec!=='object')return null;
  const uh=str(rec.uhdas);
  if(uh!=='yes'&&uh!=='no')return null;
  const clip=x=>str(x).replace(CTRL,'').trim();
  const models=[];
  arr(rec.adcp_models).forEach(m=>{
   let code='',secondary=false;
   if(typeof m==='string'){
    const raw=m.replace(CTRL,'').trim();
    const paren=/^\(([^)]{1,40})\)$/.exec(raw);
    code=(paren?paren[1]:raw).trim().slice(0,40);
    secondary=!!paren;
   }else if(m&&typeof m==='object'){
    code=str(m.model!=null?m.model:m.code).replace(CTRL,'').trim().slice(0,40);
    secondary=m.secondary===true;
   }else return;
   if(!code)return;
   models.push(secondary?'('+code+')':code);
  });
  const asOf=/^\d{4}-\d{2}-\d{2}$/.test(str(rec.as_of))?str(rec.as_of):'';
  const acq=clip(rec.adcp_acquisition).slice(0,40);
  const proc=clip(rec.adcp_processing).slice(0,40);
  const by=clip(rec.adcp_processing_by).slice(0,160);
  const listed=str(rec.uhdas_on_uh_list)==='yes'||str(rec.uhdas_on_uh_list)==='no'?str(rec.uhdas_on_uh_list):(uh==='yes'?'yes':'no');
  const historical=rec.historical===true;
  const histText=clip(rec.historical_text).slice(0,300);
  const showUnknown=!models.length&&uh==='no'&&acq==='unknown'&&!historical&&str(rec.fleet)==='NOAA';
  const url=window.RV.safeUrl(rec.source_url);
  const srcLabel=url===UH_ADCP_LIST?'University of Hawaii UHDAS ship list':(clip(rec.source_name).slice(0,160)||'source');
  const a=url&&/^https?:/i.test(url)?h('a',{href:url,target:'_blank',rel:'noopener'},srcLabel):null;
  const notes=clip(rec.notes).slice(0,1000);
  const box=h('div',{id:'eq-adcp',class:'border border-subtle rounded p-2 mb-3 bg-body-tertiary','data-section':'hull-adcp'});
  box.append(h('h3',{class:'h6 mb-1',id:'eq-adcp-h'},'Hull ADCP'));
  if(historical&&histText)box.append(h('p',{class:'small mb-1','data-adcp':'historical'},'Historical: ',histText));
  if(models.length||showUnknown)box.append(h('p',{class:'small mb-1','data-adcp':'models'},'Hull ADCP: ',models.length?models.join(', '):'Unknown'));
  if(acq==='UHDAS'||(!acq&&uh==='yes')){
   const p=h('p',{class:'small mb-1','data-adcp':'acquisition'},'Acquisition: UHDAS');
   if(listed==='no')p.append(' ',h('span',{class:'text-body-secondary','data-adcp':'uh-table'},'not on the UH static installation table'));
   box.append(p);
  }else if(acq){
   box.append(h('p',{class:'small mb-1','data-adcp':'acquisition'},'Acquisition: ',acq));
   if(listed==='no')box.append(h('p',{class:'small mb-1','data-adcp':'uh-list'},'Not on the public UHDAS list'));
  }else if(uh==='no'){
   box.append(h('p',{class:'small mb-1','data-adcp':'acquisition'},'Not on the public UHDAS list'));
  }else box.append(h('p',{class:'small mb-1','data-adcp':'acquisition'},'Acquisition: UHDAS'));
  if(proc){
   const p=h('p',{class:'small mb-1','data-adcp':'processing'},'Processing: ',proc);
   if(by)p.append(', by ',by);
   box.append(p);
  }
  if(Array.isArray(rec.adcp_data_portals)){
   const p=h('p',{class:'small mb-1','data-adcp':'data'},'Data: ');
   let n=0;
   arr(rec.adcp_data_portals).forEach(portal=>{
    if(!portal||typeof portal!=='object')return;
    const name=clip(portal.name).slice(0,80);
    if(!name)return;
    if(n)p.append(', ');
    n++;
    const href=window.RV.safeUrl(portal.url);
    if(href&&/^https?:/i.test(href))p.append(h('a',{href:href,target:'_blank',rel:'noopener'},name));
    else p.append(name);
   });
   if(!n)p.append('not confirmed');
   box.append(p);
  }
  box.append(h('p',{class:'small mb-0','data-adcp':'source'},'Source: ',a||srcLabel,asOf?[', as of ',asOf,'.']:'.'));
  if(notes)box.append(h('p',{class:'small text-body-secondary mt-1 mb-0','data-adcp':'notes'},notes));
  return box;
 }
 function appendHullAdcp(id,body){
  const box=hullAdcpBlock(id);if(!box||!body)return;
  const title=body.querySelector('#eq-public-h');
  if(title)title.after(box);else body.append(box);
 }
 const UW_ORDER=['hull_adcp','meteorological_package','underway_seawater','echosounder','gravimeter','magnetometer','gnss_attitude','data_acquisition'];
 function underwayRec(id){
  const D=window.RV_UNDERWAY;
  if(!D||typeof D!=='object'||!D.vessels||typeof D.vessels!=='object'||!own(D.vessels,id))return null;
  const rec=D.vessels[id];
  return rec&&typeof rec==='object'?rec:null;
 }
 function clipUw(x){return str(x).replace(CTRL,'').trim()}
 function uwLabel(cat){
  const D=window.RV_UNDERWAY;
  const labels=D&&D.labels&&typeof D.labels==='object'?D.labels:{};
  return clipUw(labels[cat]||cat).slice(0,80)||cat;
 }
 function uwMakeModel(it){
  const make=clipUw(it&&it.make).slice(0,80);
  const model=clipUw(it&&it.model).slice(0,80);
  const bits=[];
  if(make&&make!=='unknown')bits.push(make);
  if(model&&model!=='unknown')bits.push(model);
  return bits.length?bits.join(' '):'Unknown';
 }
 function uwSource(it){
  if(!it||!window.RV)return null;
  const href=window.RV.safeUrl(it.source_url);
  const name=clipUw(it.source_name).slice(0,160)||'source';
  const asOf=/^\d{4}-\d{2}-\d{2}$/.test(str(it.as_of))?str(it.as_of):'';
  const span=h('span',{class:'text-body-secondary'});
  if(href&&/^https?:/i.test(href))span.append(h('a',{href:href,target:'_blank',rel:'noopener'},name));
  else span.append(name);
  if(asOf)span.append(', as of ',asOf);
  return span;
 }
 function uwItem(it){
  const li=h('li',{class:'mb-2','data-uw-item':'','data-uw-item-cat':clipUw(it.system_category).slice(0,40),'data-uw-status':clipUw(it.status).slice(0,20),'data-uw-id':clipUw(it.id).slice(0,20)});
  const line=h('div',{});
  line.append(h('span',{class:'fw-semibold'},uwMakeModel(it)));
  const comp=clipUw(it.component).slice(0,80);
  if(comp&&comp!==clipUw(it.system_category))line.append(' ',h('span',{class:'text-body-secondary'},'('+comp+')'));
  if(str(it.confidence)==='low')line.append(' ',h('span',{class:'badge bg-warning-subtle text-warning-emphasis fw-normal ms-1'},'low confidence'));
  li.append(line);
  const notes=clipUw(it.notes).slice(0,1000);
  if(notes)li.append(h('div',{class:'text-body-secondary'},notes));
  const src=uwSource(it);
  if(src)li.append(h('div',{class:'small'},src));
  return li;
 }
 function uwHistorical(items){
  const vis=arr(items).filter(it=>it&&it.display!==false);
  if(!vis.length)return null;
  const det=h('details',{class:'small mt-2','data-uw':'historical'});
  det.append(h('summary',{},'Historical / other listings'));
  const ul=h('ul',{class:'mb-0'});
  vis.forEach(it=>ul.append(uwItem(it)));
  det.append(ul);
  return det;
 }
 function underwayBlock(id){
  const rec=underwayRec(id);
  if(!rec)return null;
  const items=arr(rec.items).filter(it=>it&&typeof it==='object');
  const by={};
  items.forEach(it=>{
   const cat=clipUw(it.system_category);
   if(UW_ORDER.indexOf(cat)<0)return;
   (by[cat]=by[cat]||{current:[],historical:[]});
   if(it.display===false)return;
   if(it.status==='current')by[cat].current.push(it);
   else if(it.status==='historical')by[cat].historical.push(it);
  });
  const notes=rec.category_notes&&typeof rec.category_notes==='object'?rec.category_notes:{};
  const wrap=h('div',{id:'eq-underway',class:'mb-4','data-section':'underway'});
  wrap.append(
   h('h3',{class:'h6',id:'eq-underway-h'},'Underway systems'),
   h('p',{class:'small text-body-secondary mb-2'},'Public operator, UNOLS, NOAA, R2R, and University of Hawaii listings. Categories with no public source are omitted.')
  );
  const adcpHost=h('div',{'data-underway-adcp':''});
  wrap.append(adcpHost);
  UW_ORDER.forEach(cat=>{
   const G=by[cat]||{current:[],historical:[]};
   const note=clipUw(notes[cat]).slice(0,500);
   if(cat==='hull_adcp'){
    if(note)adcpHost.append(h('p',{class:'small mb-1','data-uw-note':cat},note));
    const hist=uwHistorical(G.historical);
    if(hist)adcpHost.append(hist);
    return;
   }
   if(!G.current.length&&!G.historical.length&&!note)return;
   const box=h('div',{class:'border border-subtle rounded p-2 mb-3 bg-body-tertiary','data-uw-cat':cat});
   box.append(h('h4',{class:'h6 mb-1'},uwLabel(cat)));
   if(note)box.append(h('p',{class:'small mb-1','data-uw-note':cat},note));
   if(G.current.length){
    const ul=h('ul',{class:'small mb-0'});
    G.current.forEach(it=>ul.append(uwItem(it)));
    box.append(ul);
   }
   const hist=uwHistorical(G.historical);
   if(hist)box.append(hist);
   wrap.append(box);
  });
  return wrap;
 }
 function appendUnderwayOrAdcp(id,body){
  if(!body)return;
  const uw=underwayBlock(id);
  const adcp=hullAdcpBlock(id);
  const title=body.querySelector('#eq-public-h');
  if(uw){
   const host=uw.querySelector('[data-underway-adcp]');
   if(adcp&&host)host.prepend(adcp);
   else if(adcp)uw.prepend(adcp);
   if(title)title.after(uw);else body.append(uw);
   return;
  }
  if(adcp){if(title)title.after(adcp);else body.append(adcp)}
 }
 function renderPublic(id,v,anchor,opts){
  if(!window.RV||!v)return;
  opts=opts&&typeof opts==='object'?opts:{};
  const paint=imported=>{
  const prev=document.getElementById('eq-public');if(prev)prev.remove();
  const prevVerified=document.getElementById('eq-verified');if(prevVerified)prevVerified.remove();
  const rec=recordFor(id),items=assembleItems(id,opts,imported);
  const srcCell=pv=>{const r=/R2R|Rolling Deck/i.test(str(pv.source));
   return [badge(pv.verification),' ',r?h('span',{class:'badge bg-info-subtle text-info-emphasis fw-normal','data-src':'r2r'},'R2R'):h('span',{class:'badge bg-body-secondary text-body border fw-normal','data-src':pv.verification==='operator-verified'?'operator':'compiled'},pv.verification==='operator-verified'?'Operator':'Compiled'),' ',
    link(pv.source_url,r?'R2R record':'source')||(pv.source?h('span',{class:'text-body-secondary'},str(pv.source).slice(0,120)):null)]};
  const lv=okDate(rec&&rec.last_operator_verified);
  /* Last verified by operator: under the vessel name. */
  const head=document.getElementById('vx-head');
  if(head){const p=h('p',{class:'small mb-2',id:'eq-verified'});
   if(lv){p.append(badge('operator-verified'),' ',S('eq.verified.on',{date:lv}));if(daysSince(lv)>365)p.append(' ',h('span',{class:'text-warning-emphasis'},S('eq.verified.stale')))}
   else p.append(badge('compiled'),' ',S('eq.verified.never'),' ',h('a',{href:window.RV.operatorsHref(id)+'#eq-editor'},S('eq.public.invite')));
   head.append(p)}
  const sec=h('section',{class:'card mt-4 rv-anchor',id:'eq-public','aria-labelledby':'eq-public-h','data-rv-menu':'equipment','data-items':String(items.length)});
  const body=h('div',{class:'card-body'},h('h2',{class:'h5 card-title',id:'eq-public-h'},S('eq.public.title'),' ',items.length?h('span',{class:'badge bg-primary-subtle text-primary-emphasis align-middle'},String(items.filter(i=>i.status!=='removed').length)):null));
  sec.append(body);
  appendUnderwayOrAdcp(id,body);
  if(!items.length){body.append(h('p',{class:'small mb-2'},S('eq.public.none'),' ',h('a',{href:window.RV.operatorsHref(id)+'#eq-editor'},S('eq.public.invite'))))}
  else{
   body.append(h('p',{class:'small text-body-secondary'},S('eq.public.intro'),' ',S('eq.public.merged')));
   if(items.some(isR2R))body.append(sourceNote(imported,items));
   const groups={};
   items.forEach(it=>{const g=groupMeta(it);(groups[g.key]=groups[g.key]||{meta:g,items:[]}).items.push(it)});
   const tb=h('tbody');
   Object.keys(groups).sort((a,b)=>groups[a].meta.sort.localeCompare(groups[b].meta.sort)).forEach(k=>{
    const G=groups[k].items,upd=G.map(i=>okDate(i.updated_at)).filter(Boolean).sort().pop()||'',allV=G.every(i=>i.prov&&i.prov.verification==='operator-verified');
    const dtype=str(groups[k].meta.key).indexOf('t:')===0?str(groups[k].meta.key).slice(2):'';
    const arch=dtype?archiveSpan(id,dtype):null;
    tb.append(h('tr',{class:'table-light'},h('th',{colspan:'6',scope:'rowgroup',class:'small'},groups[k].meta.label,' ',h('span',{class:'fw-normal text-body-secondary'},'(',String(G.length),')'),upd?[' · ',h('span',{class:'fw-normal'},S('eq.public.lastUpdated',{date:upd}))]:null,' ',badge(allV?'operator-verified':'compiled'),arch?[' \u00b7 ',arch]:null)));
    G.forEach(it=>{const mm=[str(it.make),str(it.model)].filter(Boolean).join(' ');const pv=it.prov&&typeof it.prov==='object'?it.prov:{};
     const qty=Number.isInteger(it.quantity)&&it.quantity>1?String(it.quantity)+' × ':'';const ms=fmtMeasure(it.measure);
     const loc=str(it.location).trim();
     tb.append(h('tr',{'data-recency':it.recency||null,class:it.status==='removed'?'text-body-secondary':null},
      h('td',{},h('span',{class:'fw-semibold'},str(it.name).slice(0,LIM.name)),mm?h('div',{class:'small'},mm.slice(0,170)):null,it.l22?h('div',{class:'small'},l22Link(it.l22)):null,recencyBits(it)),
      h('td',{class:'small'},qty,str(it.specs).slice(0,LIM.specs),loc?h('div',{},'Location: ',loc.slice(0,200)):null,ms?h('div',{},ms):null),
      h('td',{},statusBadge(it.status)),
      h('td',{class:'small'},notesNodes(it)),
      h('td',{class:'small text-nowrap'},okDate(it.updated_at),it.updated_by_role?h('div',{class:'text-body-secondary'},str(it.updated_by_role).slice(0,80)):null),
      h('td',{class:'small'},srcCell(pv))))})});
   body.append(h('div',{class:'table-responsive rv-scroll border border-subtle rounded bg-body',style:'max-height:60vh'},h('table',{class:'table table-sm align-top mb-0'},
    h('thead',{class:'table-light'},h('tr',{},['eq.col.item','eq.col.qty','eq.col.status','eq.col.notes','eq.col.updated','eq.col.source'].map(k=>h('th',{scope:'col'},S(k))))),tb)));
   body.append(h('p',{class:'small text-body-secondary mt-2 mb-0'},S('eq.public.vocab'),items.some(i=>i.status==='removed')?' '+S('eq.public.removedNote'):''));
   if(items.some(isR2R)){const R=window.RV_R2R||{};const sample=items.find(isR2R)||{};const rowUrl=window.RV.safeUrl((imported&&imported.r2r_url)||(sample.prov&&sample.prov.source_url)||'');
    body.append(h('p',{class:'small text-body-secondary mt-1 mb-0','data-r2r-credit':''},'Rows marked R2R come from the ',link(R.home||'https://www.rvdata.us/','Rolling Deck to Repository (R2R)'),' instrument list for this ship (CC0)',rowUrl?[': ',link(rowUrl,'R2R record')]:null,'. R2R covers underway science instruments; labs, winches and safety gear are mostly not in it. Recent means this device type was in a cruise fileset in 2023 or later. Legacy means the last fileset of that type was before 2023. Unverified means no cruise fileset names that type.'))}
  }
  /* Specs + contacts with per-field provenance. */
  const MPF=mergedProfile(v,rec),dl=h('dl',{class:'row small mb-0'});
  PF.forEach(f=>{if(!own(MPF,f.key))return;const x=MPF[f.key],pv=x.prov||{};const val=fmtQ(x.value,f.quantity,x.display_unit||f.display);if(!val)return;
   dl.append(h('dt',{class:'col-5 col-md-3 fw-normal text-body-secondary'},f.label),h('dd',{class:'col-7 col-md-9 mb-1'},val,' ',badge(pv.verification),pv.at&&okDate(pv.at)?h('span',{class:'text-body-secondary'},' ',okDate(pv.at)):null,' ',link(pv.source_url,'source')||(pv.source?h('span',{class:'text-body-secondary'},'· ',str(pv.source).slice(0,160)):null)))});
  const sp=h('div',{class:'mt-4'},h('h3',{class:'h6'},S('eq.public.specsTitle')),dl);
  if(rec&&typeof rec.ices_code==='string'&&/^[0-9A-Z]{4}$/.test(rec.ices_code)){
   const code=rec.ices_code;
   /* Same 13 C17 ids as tools/build_vessel_pages.py. Concept URL 404 and no Wayback snapshot on 2026-12-11. */
   const noPage=new Set(['299C','2MXC','39JD','57AV','61KK','90YQ','90YR','BHFM','CIRF','MLUR','PBXD','PBYQ','STAT']);
   const href='https://vocab.nerc.ac.uk/collection/C17/current/'+code+'/';
   const shown=noPage.has(code)?code:h('a',{href:href,rel:'noopener'},code);
   dl.append(h('dt',{class:'col-5 col-md-3 fw-normal text-body-secondary'},'ICES ship code (C17)'),h('dd',{class:'col-7 col-md-9 mb-1'},shown));
  }
  const C=arr(rec&&rec.contacts).filter(c=>c&&typeof c==='object');
  if(C.length){const ul=h('ul',{class:'small mb-0'});const RL={};arr(VOC.contact_roles).forEach(r=>RL[r.key]=r.label);
   C.slice(0,LIM.contacts).forEach(c=>{const m=mailtoEl(c.email),u=link(c.url,str(c.url).replace(/^https?:\/\//,'').slice(0,60));if(!m&&!u)return;ul.append(h('li',{},h('span',{class:'text-body-secondary'},str(RL[c.role]||'Contact'),': '),m,m&&u?' · ':null,u,' ',badge(c.prov&&c.prov.verification)))});
   sp.append(h('h3',{class:'h6 mt-3'},S('eq.public.contacts')),ul)}
  arr(rec&&rec.transfers).forEach(t=>{if(!t||typeof t!=='object')return;sp.append(h('div',{class:'alert alert-secondary small mt-3 mb-0',role:'note'},h('strong',{},S('eq.public.transfer'),' (',str(t.date).slice(0,10),'): '),str(t.from_operator).slice(0,300),' → ',str(t.to_operator).slice(0,300),'. ',str(t.note).slice(0,300),' ',link(t.source_url,'source')))});
  body.append(sp);
  if(anchor&&anchor.parentNode)anchor.parentNode.insertBefore(sec,anchor);else{const host=document.getElementById('v');if(host)host.append(sec)}
  try{renderCategories(id)}catch(err){}
  if(imported)document.dispatchEvent(new CustomEvent('rv-equipment-ready'));
  };
  paint(null);
  const meta=window.RV_EQ_R2R&&window.RV_EQ_R2R.vessels&&own(window.RV_EQ_R2R.vessels,id)?window.RV_EQ_R2R.vessels[id]:null;
  if(meta&&/^MV-[0-9]{4}$/.test(id)&&window.fetch){
   fetch('data/equipment/r2r/'+id+'.json',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(doc=>{
    if(!doc||doc.vessel_id!==id||!arr(doc.items).length)return;
    paint(doc);
   }).catch(()=>{})
  }
 }
 /* Read-only R2R inventory for the operator equipment cards. Text nodes only. */
 function fillR2RInventory(host,doc){
  if(!host)return;
  host.replaceChildren();
  const items=arr(doc&&doc.items).map(takeR2RItem).filter(Boolean);
  if(!items.length)return;
  const groups={};
  items.forEach(it=>{const g=groupMeta(it);(groups[g.key]=groups[g.key]||{meta:g,items:[]}).items.push(it)});
  host.append(h('h3',{class:'h6 mt-4'},'R2R inventory'),sourceNote(doc,items),
   h('p',{class:'small text-body-secondary'},'Grouped by device type. Recent means a cruise fileset of that type in 2023 or later. Legacy means the last fileset of that type was before 2023. Unverified means no cruise fileset names that type. Serial numbers are not shown. These rows stay beside the operator cards and are not part of the suggestion unless you add a card yourself.'));
  Object.keys(groups).sort((a,b)=>groups[a].meta.sort.localeCompare(groups[b].meta.sort)).forEach(k=>{
   host.append(h('h4',{class:'h6 mt-3 mb-1'},groups[k].meta.label,' ',h('span',{class:'fw-normal text-body-secondary'},'(',String(groups[k].items.length),')')));
   const ul=h('ul',{class:'small mb-0'});
   groups[k].items.forEach(it=>{
    const mm=[str(it.make),str(it.model)].filter(Boolean).join(' ');
    const loc=str(it.location).trim();
    ul.append(h('li',{class:'mb-1','data-recency':it.recency||null},mm||str(it.name),loc?h('div',{},'Location: ',loc.slice(0,200)):null,recencyBits(it)));
   });
   host.append(ul);
  });
 }
 /* Category rows from data/equipment_capabilities.js, inside the existing equipment section
    so the in-page menu stays one Equipment entry. Text nodes only.
    r2r_device_type, when present, is a small secondary link. The crosswalk has no
    per-term URI, so the name links to the device-type vocabulary page unless
    r2r_device_type_uri is set. */
 const R2R_DEVICE_VOCAB='https://www.rvdata.us/about/technical-details/vocabularies/device-type';
 function r2rTypeMark(cat){
  if(!window.RV)return null;
  const name=str(cat&&cat.r2r_device_type).replace(CTRL,'').trim().slice(0,120);
  if(!name)return null;
  const uri=window.RV.safeUrl(cat&&cat.r2r_device_type_uri);
  const href=uri&&/^https:\/\//i.test(uri)?uri:R2R_DEVICE_VOCAB;
  return h('span',{class:'fw-normal text-body-secondary'},' ',
   h('a',{href:href,target:'_blank',rel:'noopener',class:'link-secondary'},'R2R: '+name));
 }
 function renderCategories(id){
  if(!window.RV)return;
  const stale=document.getElementById('eq-categories');if(stale)stale.remove();
  const D=window.RV_EQ_CAPS,C=window.RV_EQ_CATS;
  const rec=D&&D.vessels&&own(D.vessels,id)?D.vessels[id]:null;
  const items=arr(rec&&rec.items).filter(it=>it&&typeof it==='object'&&str(it.category));
  if(!items.length)return;
  const sec=document.getElementById('eq-public');if(!sec)return;
  const body=sec.querySelector('.card-body')||sec;
  [...body.querySelectorAll('p')].forEach(p=>{if(str(p.textContent).indexOf('No equipment list yet')===0)p.remove()});
  const label={},group={},meta={};
  arr(C&&C.groups).forEach(g=>arr(g&&g.categories).forEach(c=>{if(c&&c.key){label[c.key]=str(c.label||c.key);group[c.key]=str(g.label||'Other');meta[c.key]=c}}));
  const link=(u,t)=>{const s=window.RV.safeUrl(u);return s&&/^https?:/i.test(s)?h('a',{href:s,rel:'noopener'},t):null};
  const by={};
  items.forEach(it=>{const g=group[it.category]||'Other';(by[g]=by[g]||[]).push(it)});
  const order=['Acoustics','Overboard handling','Sampling and science','Vehicles','Ship capabilities'];
  const wrap=h('div',{id:'eq-categories',class:'mt-3'});
  wrap.append(h('h3',{class:'h6',id:'eq-categories-h'},'Equipment categories'),
   h('p',{class:'small text-body-secondary mb-2'},'These are the categories used by the equipment search. Each line cites the page it came from. Unverified means the source did not name the model or the mount, or a pooled-inventory flag made the row uncertain.'));
  Object.keys(by).sort((a,b)=>{const ia=order.indexOf(a),ib=order.indexOf(b);return (ia<0?99:ia)-(ib<0?99:ib)}).forEach(g=>{
   wrap.append(h('h4',{class:'h6 mt-3 mb-1'},g));
   const ul=h('ul',{class:'small mb-0'});
   by[g].forEach(it=>{
    const src=link(it.source_url,'source');
    const badge=it.verification==='unverified'
     ?h('span',{class:'badge text-bg-warning fw-normal ms-1'},'unverified')
     :h('span',{class:'badge bg-body-secondary text-body border fw-normal ms-1'},'compiled');
    ul.append(h('li',{class:'mb-1'},
     h('span',{class:'fw-semibold'},label[it.category]||str(it.category)),r2rTypeMark(meta[it.category]),badge,
     it.detail?h('div',{},str(it.detail).slice(0,500)):null,
     src?h('div',{},src,it.accessed?h('span',{class:'text-body-secondary'},' (accessed ',str(it.accessed).slice(0,10),')'):null):null));
   });
   wrap.append(ul);
  });
  if(rec.note)wrap.append(h('p',{class:'small text-body-secondary mt-2 mb-0'},str(rec.note).slice(0,500)));
  body.append(wrap);
  if((sec.getAttribute('data-items')||'0')==='0')sec.setAttribute('data-items',String(items.length));
 }

 /* ---------------- Operator editor ---------------- */
 const clone=o=>JSON.parse(JSON.stringify(o==null?null:o));
 const rid=()=>{const a=new Uint8Array(6);(window.crypto&&crypto.getRandomValues?crypto.getRandomValues(a):a.forEach((_,i)=>a[i]=Math.floor(Math.random()*256)));return Array.from(a,b=>b.toString(16).padStart(2,'0')).join('')};
 function vText(val,lim,req){const s=str(val).trim();if(!s)return req?S('eq.err.required'):'';if(s.length>lim)return S('eq.err.tooLong',{n:lim});if(CTRL.test(s))return S('eq.err.required');return ''}
 function vNum(val){const s=str(val).trim();if(!s)return '';const f=Number(s.replace(/,/g,''));return isFinite(f)&&f>=0&&f<1e12?'':S('eq.err.number')}
 function vUrl(val){const s=str(val).trim();if(!s)return '';return /^https?:\/\/[^\s/]+/i.test(s)&&window.RV.safeUrl(s)&&s.length<=LIM.contact_url?'':S('eq.err.url')}
 function vEmail(val,req){const s=str(val).trim();if(!s)return req?S('eq.err.required'):'';return s.length<=LIM.email&&EMAIL.test(s)?'':S('eq.err.email')}
 const personalHint=e=>{const l=str(e).split('@')[0];return PERSONAL.test(l)&&!ROLEW.test(l)};
 let fid=0;
 /* Labelled control with an error slot. kind: input|select|textarea. */
 function field(label,kind,attrs,opts){const id=attrs&&attrs.id?String(attrs.id):'eqf'+(++fid);const ctl=h(kind,Object.assign({class:kind==='select'?'form-select form-select-sm':'form-control form-control-sm',id,'aria-describedby':id+'-err'},attrs||{}));
  if(kind==='select')arr(opts).forEach(([v,t])=>ctl.append(h('option',{value:v},t)));
  const err=h('div',{class:'small text-danger',id:id+'-err'});
  const wrap=h('div',{},h('label',{class:'form-label small fw-semibold mb-1',for:id},label),ctl,err);
  const set=m=>{err.textContent=m||'';ctl.classList.toggle('is-invalid',!!m);return !m};
  return {wrap,ctl,set}}
 function unitOpts(q){const Q=QTY[q];return Q&&Q.units?Object.keys(Q.units).map(u=>[u,unitLabel(u)||'—']):[]}

 function initEditor(hostId,pickId){
  /* Specs and equipment now live in the Core profile (assets/core_profile.js). Old #eq-editor calls only open that section. */
  if(window.RV_CORE&&document.getElementById('core-acc')){RV_CORE.openSection('eq-editor');return}
  const host=document.getElementById(hostId),pick=document.getElementById(pickId);if(!host||!pick||!window.RV)return;
  const B=window.RV.byId();
  const roleOpts=arr(VOC.roles).map(r=>[r.key,r.label]),langOpts=arr(VOC.languages).filter(l=>Array.isArray(l)&&LANGRE.test(l[0])).map(l=>[l[0],l[1]+' ('+l[0]+')']);
  /* Submitter block (kept across vessel switches). */
  const fRole=field(S('eq.ed.role'),'select',{},roleOpts),fEmail=field(S('eq.ed.email'),'input',{type:'email',maxlength:String(LIM.email),autocomplete:'email',inputmode:'email'}),fLang=field(S('eq.ed.lang'),'select',{},langOpts);
  fEmail.wrap.append(h('div',{class:'form-text'},S('eq.ed.emailHelp')));
  const fReview=field(S('eq.ed.reviewNotes'),'textarea',{rows:'2',maxlength:String(LIM.source)});
  const confirm=h('input',{type:'checkbox',class:'form-check-input',id:'eq-confirm'});
  const specsHost=h('div'),contactsHost=h('div'),itemsHost=h('div'),formHost=h('div'),out=h('div',{id:'eq-out','aria-live':'polite'});
  const btnBuild=h('button',{type:'button',class:'btn btn-primary',id:'eq-build'},S('eq.ed.build'));
  host.replaceChildren(
   h('h2',{class:'h4 mt-5 mb-2',id:'eq-editor-h'},S('eq.ed.title')),
   h('p',{class:'text-body-secondary'},S('eq.ed.intro')),
   h('div',{class:'card'},h('div',{class:'card-body'},
    h('h3',{class:'h6'},S('eq.ed.who')),
    h('div',{class:'row g-3'},h('div',{class:'col-12 col-md-4'},fRole.wrap),h('div',{class:'col-12 col-md-5'},fEmail.wrap),h('div',{class:'col-12 col-md-3'},fLang.wrap)),
    h('h3',{class:'h6 mt-4'},S('eq.ed.specs')),h('p',{class:'small text-body-secondary mb-2'},S('eq.ed.specsHelp')),specsHost,
    h('h3',{class:'h6 mt-4'},S('eq.ed.contacts')),h('p',{class:'small text-body-secondary mb-2'},S('eq.ed.contactsHelp')),contactsHost,
    h('h3',{class:'h6 mt-4'},S('eq.ed.equipment')),itemsHost,formHost,
    h('div',{class:'mt-4'},fReview.wrap),
    h('div',{class:'form-check mt-3'},confirm,h('label',{class:'form-check-label small',for:'eq-confirm'},S('eq.ed.confirmAll'))),
    h('p',{class:'mt-3 d-flex flex-wrap gap-2 mb-2'},btnBuild),
    h('p',{class:'small text-body-secondary mb-2'},S('eq.ed.queue')),out)));
  let st=null;
  function load(){
   const id=pick.value,v=B[id];if(!v)return;const rec=recordFor(id);
   const base={profile:mergedProfile(v,rec),contacts:clone(arr(rec&&rec.contacts)).filter(c=>c&&typeof c==='object'),items:clone(arr(rec&&rec.items)).filter(i=>i&&typeof i==='object'&&typeof i.id==='string')};
   st={id,v,rec,base,items:clone(base.items),removed:new Set(),contacts:clone(base.contacts),spec:{},editing:null};
   renderSpecs();renderContacts();renderItems();formHost.replaceChildren();out.replaceChildren();confirm.checked=false}
  /* Specs: value + unit for each profile field, prefilled in the display unit. */
  function renderSpecs(){
   const row=h('div',{class:'row g-3'});st.spec={};
   PF.forEach(f=>{const cur=own(st.base.profile,f.key)?st.base.profile[f.key]:null;
    if(f.quantity==='text'){const F=field(f.label,'input',{maxlength:String(LIM.homeport)});F.ctl.value=cur?str(cur.value):'';st.spec[f.key]={F};row.append(h('div',{class:'col-12 col-md-6 col-lg-4'},F.wrap,cur?h('div',{class:'small mt-1'},badge(cur.prov&&cur.prov.verification)):null));return}
    const units=unitOpts(f.quantity),disp=(cur&&cur.display_unit&&unitFactor(f.quantity,cur.display_unit))?cur.display_unit:(f.display||(QTY[f.quantity]||{}).si||'');
    const F=field(f.label,'input',{inputmode:'decimal',maxlength:'14'});
    let U=null;if(units.length>1){U=h('select',{class:'form-select form-select-sm',style:'max-width:7rem','aria-label':f.label+' · '+S('eq.ed.unit')});units.forEach(([a,b])=>U.append(h('option',{value:a},b)));U.value=disp}
    if(cur&&num(cur.value)){const fac=unitFactor(f.quantity,disp)||1;const x=cur.value/fac;F.ctl.value=String(Math.round(x*1000)/1000)}
    if(U){const g=h('div',{class:'input-group input-group-sm'});F.ctl.replaceWith(g);g.append(F.ctl,U)}
    st.spec[f.key]={F,U,disp};
    row.append(h('div',{class:'col-6 col-md-4 col-lg-3'},F.wrap,cur?h('div',{class:'small mt-1'},badge(cur.prov&&cur.prov.verification)):null))});
   specsHost.replaceChildren(row,(()=>{const F=field(S('eq.ed.source'),'input',{maxlength:String(LIM.source),placeholder:'https://… or document'});st.specSource=F;return h('div',{class:'mt-2'},F.wrap)})())}
  function renderContacts(){
   const list=h('div',{class:'d-flex flex-column gap-2'});const RL=arr(VOC.contact_roles).map(r=>[r.key,r.label]);
   st.contactRows=[];
   st.contacts.forEach((c,i)=>{const fr=field(S('eq.ed.contactRole'),'select',{},RL),fe=field(S('eq.ed.contactEmail'),'input',{type:'email',maxlength:String(LIM.email)}),fu=field(S('eq.ed.contactUrl'),'input',{type:'url',maxlength:String(LIM.contact_url)});
    fr.ctl.value=str(c.role);fe.ctl.value=str(c.email);fu.ctl.value=str(c.url);
    const rm=h('button',{type:'button',class:'btn btn-sm btn-outline-danger','aria-label':S('eq.ed.remove')+' '+(i+1)},S('eq.ed.remove'));
    rm.addEventListener('click',()=>{sync();st.contacts.splice(i,1);renderContacts()});
    st.contactRows.push({fr,fe,fu});
    list.append(h('div',{class:'row g-2 align-items-end'},h('div',{class:'col-12 col-md-3'},fr.wrap),h('div',{class:'col-12 col-md-4'},fe.wrap),h('div',{class:'col-12 col-md-4'},fu.wrap),h('div',{class:'col-12 col-md-1'},rm)))});
   const add=h('button',{type:'button',class:'btn btn-sm btn-outline-primary mt-2',id:'eq-add-contact'},S('eq.ed.addContact'));
   add.disabled=st.contacts.length>=LIM.contacts;
   add.addEventListener('click',()=>{sync();st.contacts.push({role:'marine_operations',email:'',url:''});renderContacts()});
   contactsHost.replaceChildren(st.contacts.length?list:h('p',{class:'small text-body-secondary mb-0'},S('eq.ed.none')),add)}
  function sync(){(st.contactRows||[]).forEach((r,i)=>{if(st.contacts[i])Object.assign(st.contacts[i],{role:r.fr.ctl.value,email:r.fe.ctl.value.trim(),url:r.fu.ctl.value.trim()})})}
  function renderItems(){
   const tb=h('tbody');const all=st.items;
   const sorted=all.slice().sort((a,b)=>(CAT_KEYS.indexOf(a.category)-CAT_KEYS.indexOf(b.category))||str(a.name).localeCompare(str(b.name)));
   let last=null;
   sorted.forEach(it=>{const k=it.category+':'+str(it.category_other);if(k!==last){last=k;tb.append(h('tr',{class:'table-light'},h('th',{colspan:'4',scope:'rowgroup',class:'small'},catLabel(it))))}
    const gone=st.removed.has(it.id),isNew=/^new-/.test(it.id);
    const ed=h('button',{type:'button',class:'btn btn-sm btn-outline-secondary','data-eq-edit':it.id},S('eq.ed.edit'));ed.disabled=gone;ed.addEventListener('click',()=>openForm(it.id));
    const rm=h('button',{type:'button',class:'btn btn-sm '+(gone?'btn-outline-primary':'btn-outline-danger'),'data-eq-remove':it.id},gone?S('eq.ed.undo'):S('eq.ed.remove'));
    rm.addEventListener('click',()=>{if(isNew){st.items=st.items.filter(x=>x.id!==it.id)}else if(gone)st.removed.delete(it.id);else st.removed.add(it.id);renderItems()});
    tb.append(h('tr',{class:gone?'text-decoration-line-through text-body-secondary':null},h('td',{},str(it.name).slice(0,LIM.name),h('div',{class:'small text-body-secondary'},[str(it.make),str(it.model)].filter(Boolean).join(' ').slice(0,170))),h('td',{},statusBadge(it.status)),h('td',{class:'small'},badge(it.prov&&it.prov.verification)),h('td',{class:'text-nowrap text-end'},ed,' ',rm)))});
   const add=h('button',{type:'button',class:'btn btn-sm btn-outline-primary mt-2',id:'eq-add-item'},S('eq.ed.addItem'));add.disabled=st.items.length>=LIM.items;add.addEventListener('click',()=>openForm(null));
   itemsHost.replaceChildren(all.length?h('div',{class:'table-responsive rv-scroll border border-subtle rounded bg-body',style:'max-height:45vh'},h('table',{class:'table table-sm align-middle mb-0'},tb)):h('p',{class:'small text-body-secondary mb-0'},S('eq.ed.empty')),add)}
  /* Add / edit one item. */
  function openForm(itemId){
   const it=itemId?st.items.find(x=>x.id===itemId):null;const src=it||{category:'acoustics',status:'installed',notes:{},notes_original_lang:fLang.ctl.value||'en'};
   const fCat=field(S('eq.ed.category'),'select',{id:'eq-i-cat'},arr(VOC.categories).map(c=>[c.key,c.label])),fOther=field(S('eq.ed.categoryOther'),'input',{id:'eq-i-catother',maxlength:String(LIM.category_other)});
   const fName=field(S('eq.ed.name'),'input',{id:'eq-i-name',maxlength:String(LIM.name)}),fMake=field(S('eq.ed.make'),'input',{id:'eq-i-make',maxlength:String(LIM.make)}),fModel=field(S('eq.ed.model'),'input',{id:'eq-i-model',maxlength:String(LIM.model)});
   const dlId='eq-l22-list';const fL22=field(S('eq.ed.l22'),'input',{id:'eq-i-l22',maxlength:'8',list:dlId,placeholder:'TOOL1234'});
   const dl=h('datalist',{id:dlId});Object.entries(VOC.l22||{}).forEach(([c,l])=>{if(L22RE.test(c))dl.append(h('option',{value:c,label:str(l)},str(l)))});
   const fL05=field(S('eq.ed.l05'),'select',{id:'eq-i-l05'},[]);
   const fQty=field(S('eq.ed.quantity'),'input',{id:'eq-i-qty',inputmode:'numeric',maxlength:'3'}),fStatus=field(S('eq.ed.status'),'select',{id:'eq-i-status'},STATUSES.map(s=>[s,S('eq.status.'+s)]));
   const fSpecs=field(S('eq.ed.specsText'),'input',{id:'eq-i-specs',maxlength:String(LIM.specs)});
   const fMp=field(S('eq.ed.measure'),'select',{id:'eq-i-mparam'},[['','—']].concat(Object.entries(MP).map(([k,m])=>[k,m.label]))),fMv=field(S('eq.ed.measureValue'),'input',{id:'eq-i-mval',inputmode:'decimal',maxlength:'14'}),fMu=field(S('eq.ed.unit'),'select',{id:'eq-i-munit'},[]);
   const fNl=field(S('eq.ed.lang'),'select',{id:'eq-i-nlang'},langOpts),fNotes=field(S('eq.ed.notes'),'textarea',{id:'eq-i-notes',rows:'2',maxlength:String(LIM.notes)}),fNen=field(S('eq.ed.notesEn'),'textarea',{id:'eq-i-notesen',rows:'2',maxlength:String(LIM.notes),lang:'en'});
   const fSrc=field(S('eq.ed.source'),'input',{id:'eq-i-src',maxlength:String(LIM.source)});
   const l05fill=()=>{const c=CAT[fCat.ctl.value];fL05.ctl.replaceChildren(h('option',{value:''},'—'),...arr(c&&c.l05).map(x=>h('option',{value:x.code},x.code+' · '+x.label)));(fOther.wrap.parentNode||fOther.wrap).hidden=fCat.ctl.value!=='other'};
   const mufill=()=>{const p=MP[fMp.ctl.value];fMu.ctl.replaceChildren(...(p?unitOpts(p.q).map(([a,b])=>h('option',{value:a},b)):[h('option',{value:''},'—')]))};
   const nfill=()=>{(fNen.wrap.parentNode||fNen.wrap).hidden=fNl.ctl.value==='en'};
   fCat.ctl.value=CAT_KEYS.includes(src.category)?src.category:'other';l05fill();fL05.ctl.value=str(src.l05);fOther.ctl.value=str(src.category_other);
   fName.ctl.value=str(src.name);fMake.ctl.value=str(src.make);fModel.ctl.value=str(src.model);fL22.ctl.value=str(src.l22);
   fQty.ctl.value=Number.isInteger(src.quantity)?String(src.quantity):'';fStatus.ctl.value=STATUSES.includes(src.status)?src.status:'installed';fSpecs.ctl.value=str(src.specs);
   const m=src.measure&&own(MP,src.measure.param)?src.measure:null;fMp.ctl.value=m?m.param:'';mufill();
   if(m&&num(m.value_si)){const u=m.display_unit&&unitFactor(MP[m.param].q,m.display_unit)?m.display_unit:(QTY[MP[m.param].q]||{}).si;fMu.ctl.value=u;fMv.ctl.value=String(Math.round(m.value_si/(unitFactor(MP[m.param].q,u)||1)*1000)/1000)}
   const N=src.notes&&typeof src.notes==='object'?src.notes:{},ol=LANGRE.test(str(src.notes_original_lang))?src.notes_original_lang:(fLang.ctl.value||'en');
   if(![...fNl.ctl.options].some(o=>o.value===ol))fNl.ctl.append(h('option',{value:ol},ol));fNl.ctl.value=ol;fNotes.ctl.value=str(N[ol]);fNen.ctl.value=ol!=='en'?str(N.en):'';nfill();
   fCat.ctl.addEventListener('input',l05fill);fMp.ctl.addEventListener('input',mufill);fNl.ctl.addEventListener('input',nfill);
   const save=h('button',{type:'button',class:'btn btn-sm btn-primary',id:'eq-i-save'},S('eq.ed.save')),cancel=h('button',{type:'button',class:'btn btn-sm btn-outline-secondary'},S('eq.ed.cancel'));
   cancel.addEventListener('click',()=>formHost.replaceChildren());
   save.addEventListener('click',()=>{
    let ok=true;const chk=(F,msg)=>{ok=F.set(msg)&&ok};
    chk(fName,vText(fName.ctl.value,LIM.name,true));chk(fMake,vText(fMake.ctl.value,LIM.make));chk(fModel,vText(fModel.ctl.value,LIM.model));chk(fSpecs,vText(fSpecs.ctl.value,LIM.specs));
    chk(fOther,fCat.ctl.value==='other'?vText(fOther.ctl.value,LIM.category_other,true):vText(fOther.ctl.value,LIM.category_other));
    chk(fL22,fL22.ctl.value.trim()&&!L22RE.test(fL22.ctl.value.trim())?S('eq.err.l22'):'');
    const q=fQty.ctl.value.trim();chk(fQty,q&&!(/^\d{1,3}$/.test(q)&&+q>=1&&+q<=LIM.quantity_max)?S('eq.err.quantity',{n:LIM.quantity_max}):'');
    chk(fMv,fMp.ctl.value?(vNum(fMv.ctl.value)||(fMv.ctl.value.trim()?'':S('eq.err.required'))):'');
    chk(fNotes,vText(fNotes.ctl.value,LIM.notes));chk(fNen,vText(fNen.ctl.value,LIM.notes));chk(fNl,LANGRE.test(fNl.ctl.value)?'':S('eq.err.lang'));chk(fSrc,vText(fSrc.ctl.value,LIM.source));
    if(!CAT_KEYS.includes(fCat.ctl.value))ok=false;if(!STATUSES.includes(fStatus.ctl.value))ok=false;
    if(!ok){const bad=formHost.querySelector('.is-invalid');if(bad&&bad.focus)bad.focus();return}
    const nl=fNl.ctl.value,notes={};if(fNotes.ctl.value.trim())notes[nl]=fNotes.ctl.value.trim();if(nl!=='en'&&fNen.ctl.value.trim())notes.en=fNen.ctl.value.trim();
    const mp=fMp.ctl.value,mq=mp?MP[mp].q:null,mu=mp?fMu.ctl.value:null;
    const srcText=fSrc.ctl.value.trim();
    const nu={id:it?it.id:'new-'+rid(),category:fCat.ctl.value,category_other:fCat.ctl.value==='other'?fOther.ctl.value.trim():'',name:fName.ctl.value.trim(),make:fMake.ctl.value.trim(),model:fModel.ctl.value.trim(),
     l22:fL22.ctl.value.trim()||null,l05:fL05.ctl.value||null,quantity:q?+q:null,specs:fSpecs.ctl.value.trim(),
     measure:mp?{param:mp,value_si:Math.round(Number(fMv.ctl.value.replace(/,/g,''))*(unitFactor(mq,mu)||1)*1e6)/1e6,unit_si:(QTY[mq]||{}).si||'',display_unit:mu||null}:null,
     status:fStatus.ctl.value,notes,notes_original_lang:Object.keys(notes).length?nl:null,updated_at:today(),updated_by_role:(arr(VOC.roles).find(r=>r.key===fRole.ctl.value)||{}).label||'',
     prov:{verification:'operator-verified',source:srcText&&!/^https?:/i.test(srcText)?srcText:'Operator submission',source_url:/^https?:\/\//i.test(srcText)&&window.RV.safeUrl(srcText)?srcText:null,by_role:(arr(VOC.roles).find(r=>r.key===fRole.ctl.value)||{}).label||'',at:today()}};
    if(it){const i=st.items.findIndex(x=>x.id===it.id);st.items[i]=nu}else st.items.push(nu);
    formHost.replaceChildren();renderItems()});
   const g=(w,c)=>h('div',{class:c||'col-12 col-md-6 col-lg-4'},w);
   formHost.replaceChildren(h('div',{class:'card border-primary mt-3',id:'eq-item-form'},h('div',{class:'card-body'},h('h4',{class:'h6'},it?S('eq.ed.edit')+': '+str(it.name).slice(0,80):S('eq.ed.addItem')),
    h('div',{class:'row g-2'},g(fCat.wrap),g(fOther.wrap),g(fL05.wrap),g(fName.wrap),g(fMake.wrap),g(fModel.wrap),g([fL22.wrap,dl]),g(fQty.wrap,'col-6 col-md-3 col-lg-2'),g(fStatus.wrap,'col-6 col-md-3 col-lg-2'),g(fSpecs.wrap,'col-12 col-lg-8'),
     g(fMp.wrap),g(fMv.wrap,'col-6 col-md-3 col-lg-2'),g(fMu.wrap,'col-6 col-md-3 col-lg-2'),g(fNl.wrap),g(fNotes.wrap,'col-12 col-lg-8'),g(fNen.wrap,'col-12'),g(fSrc.wrap,'col-12')),
    h('p',{class:'d-flex gap-2 mt-3 mb-0'},save,cancel))));
   l05fill();fL05.ctl.value=str(src.l05);nfill();
   fName.ctl.focus&&fName.ctl.focus()}
  /* Build the change submission. */
  const CORE_MAP={name:'name',imo:'imo',mmsi:'mmsi',cs:'cs',owner:'owner',operator:'operator',flag:'country',status:'status',built:'built',url:'url',rebuilt_year:'rebuilt_year',rebuilt_note:'rebuilt_note',rebuilt_source:'rebuilt_source'};
  const stripItem=it=>{const o={};['id','category','category_other','name','make','model','l22','l05','quantity','specs','measure','status','notes','notes_original_lang','updated_at','updated_by_role','prov'].forEach(k=>{if(it[k]!==undefined)o[k]=it[k]});return o};
  const sameItem=(a,b)=>{const k=['category','category_other','name','make','model','l22','l05','quantity','specs','measure','status','notes','notes_original_lang'];const n=x=>x==null||x===''?null:x;return k.every(f=>JSON.stringify(n(a[f]))===JSON.stringify(n(b[f])))};
  function build(){
   sync();let ok=true;const chk=(F,m)=>{ok=F.set(m)&&ok};
   chk(fEmail,vEmail(fEmail.ctl.value,true));chk(fReview,vText(fReview.ctl.value,LIM.source));chk(st.specSource,vText(st.specSource.ctl.value,LIM.source));
   const prof=[];const srcT=st.specSource.ctl.value.trim();
   PF.forEach(f=>{const s=st.spec[f.key];if(!s)return;const cur=own(st.base.profile,f.key)?st.base.profile[f.key]:null;const raw=s.F.ctl.value.trim();
    if(f.quantity==='text'){const m=vText(raw,LIM.homeport);chk(s.F,m);if(m)return;const old=cur?str(cur.value):'';if(raw!==old)prof.push({field:f.key,old:cur?{value:cur.value}:null,new:raw?{value:raw}:null});return}
    const m=vNum(raw);chk(s.F,m);if(m)return;const u=s.U?s.U.value:(QTY[f.quantity]||{}).si||'';const fac=unitFactor(f.quantity,u)||1;
    const nv=raw?Math.round(Number(raw.replace(/,/g,''))*fac*1e6)/1e6:null,ov=cur&&num(cur.value)?cur.value:null;
    const changed=(nv==null)!==(ov==null)||(nv!=null&&Math.abs(nv-ov)>Math.max(1e-6,Math.abs(ov)*1e-4))||(nv!=null&&s.U&&u!==(cur&&cur.display_unit||s.disp));
    if(changed)prof.push({field:f.key,old:cur?{value:cur.value,display_unit:cur.display_unit||null}:null,new:nv==null?null:{value:nv,display_unit:s.U?u:null}})});
   (st.contactRows||[]).forEach(r=>{chk(r.fe,vEmail(r.fe.ctl.value,false));chk(r.fu,vUrl(r.fu.ctl.value));if(!r.fe.ctl.value.trim()&&!r.fu.ctl.value.trim())chk(r.fe,S('eq.err.required'));if(!r.fe.ctl.value.trim()||r.fe.ctl.value&&!personalHint(r.fe.ctl.value))return;r.fe.set(S('eq.warn.personal'));r.fe.ctl.classList.remove('is-invalid')});
   if(!ok){out.replaceChildren(h('div',{class:'alert alert-danger small mb-0'},S('eq.ed.fix')));const bad=host.querySelector('.is-invalid');if(bad&&bad.focus)bad.focus();return null}
   const cleanC=st.contacts.map(c=>({role:c.role,email:c.email||null,url:c.url||null}));const baseC=st.base.contacts.map(c=>({role:c.role,email:c.email||null,url:c.url||null}));
   const contactsChanged=JSON.stringify(cleanC)!==JSON.stringify(baseC);
   const byBase=new Map(st.base.items.map(i=>[i.id,i]));
   const added=st.items.filter(i=>!byBase.has(i.id)).map(stripItem);
   const changed=st.items.filter(i=>byBase.has(i.id)&&!st.removed.has(i.id)&&!sameItem(i,byBase.get(i.id))).map(i=>({id:i.id,before:stripItem(byBase.get(i.id)),after:stripItem(i)}));
   const removed=[...st.removed].filter(id=>byBase.has(id)).map(id=>({id,name:str(byBase.get(id).name)}));
   const core=[];if(document.getElementById('name')){Object.entries(CORE_MAP).forEach(([f,k])=>{const el=document.getElementById(f);if(!el)return;const nv=str(el.value).trim(),ov=st.v[k]==null?'':String(st.v[k]);if(nv!==ov&&!(f==='status'&&!ov&&nv==='active'))core.push({field:k,old:ov||null,new:nv.slice(0,300)||null})})}
   const email=fEmail.ctl.value.trim();
   const sub={schema:'rv-equipment-change/1',submission_id:'sub-'+today().replace(/-/g,'')+'-'+rid(),created_at:new Date().toISOString(),status:'pending_review',
    vessel_id:st.id,vessel_name:str(st.v.name),base_data_updated:str(data().updated)||null,
    submitter:{role:fRole.ctl.value,email,email_domain:email.split('@')[1]||'',notes_language:fLang.ctl.value,private:true},
    review_notes:fReview.ctl.value.trim()||null,spec_source:srcT||null,verify_all:!!confirm.checked,
    core_changes:core,profile_changes:prof,contacts:contactsChanged?{old:baseC,new:cleanC}:null,items:{added,changed,removed}};
   const n=core.length+prof.length+(contactsChanged?1:0)+added.length+changed.length+removed.length;
   return {sub,n}}
  function summaryLines(sub){const L=[];sub.core_changes.forEach(c=>L.push(S('eq.diff.core')+': '+c.field+': '+str(c.old||'—')+' → '+str(c.new||'—')));
   sub.profile_changes.forEach(c=>{const f=PF.find(x=>x.key===c.field)||{label:c.field,quantity:'text'};const fv=x=>x?fmtQ(x.value,f.quantity,x.display_unit):'—';L.push(S('eq.diff.spec')+': '+f.label+': '+fv(c.old)+' → '+fv(c.new))});
   if(sub.contacts)L.push(S('eq.diff.contact')+': '+sub.contacts.old.length+' → '+sub.contacts.new.length);
   sub.items.added.forEach(i=>L.push(S('eq.diff.added')+': '+catLabel(i)+': '+i.name));
   sub.items.changed.forEach(c=>L.push(S('eq.diff.changed')+': '+c.after.name));
   sub.items.removed.forEach(r=>L.push(S('eq.diff.removed')+': '+r.name));
   if(sub.verify_all)L.push(S('eq.diff.verify'));return L}
  btnBuild.addEventListener('click',()=>{
   const r=build();if(!r)return;const {sub,n}=r;
   if(!n&&!sub.verify_all){out.replaceChildren(h('p',{class:'text-body-secondary mb-0'},S('eq.ed.noChanges')));return}
   const lines=summaryLines(sub);const json=JSON.stringify(sub,null,2);
   const ul=h('ul',{class:'small'},lines.map(l=>h('li',{},l)));
   const fname=('rv-change-'+sub.vessel_id+'-'+sub.submission_id).replace(/[^A-Za-z0-9-]/g,'')+'.json';
   const dlBtn=h('a',{class:'btn btn-outline-primary btn-sm',id:'eq-download',download:fname,role:'button'},S('eq.ed.download'));
   try{if(window.URL&&URL.createObjectURL){const u=URL.createObjectURL(new Blob([json],{type:'application/json'}));dlBtn.setAttribute('href',u)}}catch(err){}
   const subj='Vessel update for review: '+str(sub.vessel_name).slice(0,60)+' ('+sub.vessel_id+')';
   let bodyT=['Submission '+sub.submission_id,'Vessel: '+sub.vessel_name+' ('+sub.vessel_id+')','Role: '+sub.submitter.role,'',...lines.slice(0,25),lines.length>25?'… and '+(lines.length-25)+' more':'','','The full submission JSON is attached ('+fname+').'].join('\n');
   if(bodyT.length>1800)bodyT=bodyT.slice(0,1790)+'\n…';
   const mail=document.createElement('a');mail.className='btn btn-outline-secondary btn-sm';mail.id='eq-mailto';
   mail.setAttribute('href','mailto:ships@oceandata.org?subject='+encodeURIComponent(subj)+'&body='+encodeURIComponent(bodyT));mail.textContent=S('eq.ed.mail');
   const pre=h('pre',{class:'rv-code small',style:'max-height:40vh;overflow:auto'});pre.textContent=json;
   out.replaceChildren(h('h3',{class:'h6 mt-2'},'Change submission (not sent): ',String(n),' change',n===1?'':'s'),ul,h('p',{class:'d-flex flex-wrap gap-2 mb-1'},dlBtn,mail),h('p',{class:'small text-body-secondary'},S('eq.ed.mailHelp')),pre);
   window.__rvLastSubmission=sub});
  pick.addEventListener('input',load);pick.addEventListener('change',load);load();
 }
 window.RV_EQ={renderPublic,renderCategories,fillR2RInventory,initEditor,recordFor,mergedProfile,fmtQ,S,underwayBlock};
})();
