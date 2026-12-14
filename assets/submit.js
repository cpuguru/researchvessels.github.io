/* Public vessel-spec intake. Posts JSON to POST /api/submit.
   One CONFIG object holds the Worker origin (move it to api.researchvessels.org
   later), the Turnstile site key, entity_kind ship, and
   SUBMISSIONS_OPEN (flip to true in stage 4). Rendering uses createElement and
   textContent only. Turnstile loads only when this form is on the page. */
(function(){
'use strict';
const CONFIG={
 API_BASE:'https://researchvessels-api.dougwhite.workers.dev',
 TURNSTILE_SITE_KEY:'0x4AAAAAAGe4gPQv-SuH6BY-',
 TURNSTILE_ACTION:'submit',
 ENTITY_KIND:'ship',
 SUBMISSIONS_OPEN:false
};
const TURNSTILE_SRC='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const MIN_FILL_MS=3000;
const MAX_FORM_AGE_MS=24*60*60*1000;
const MAX_CLOCK_SKEW_MS=60*1000;
const CLOSED_MSG='Online submissions are not open yet';
const RATE_MSG='Too many submissions from this network. Please wait and try again, or use the email and fillable PDF route';
const VALIDATION_MSG='Please check the form. The server could not accept this submission';
const UNAVAIL_MSG='The submission service is not available right now. Please use the email and fillable PDF route';
const NETWORK_MSG='The submission could not be sent. Check your connection, or use the email and fillable PDF route';
const PDF_HREF='#specform-op-body';
const PDF_LINK='email and fillable PDF route';
const EMAIL_RE=/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const TOKEN_RE=/^\S{1,2048}$/;
const VESSEL_ID_RE=/^MV-[0-9]{4}$/;
const SHIP_DISALLOWED=['target_slug','pool','type','length','tare_weight_lb','weight_basis','access_model','availability','calendar'];

let openedAt=0;
let turnstileToken='';
let turnstileId=null;
let byLabel={};
let listedVessels=[];

function $(id){return document.getElementById(id)}
function val(id){const el=$(id);return el?String(el.value||''):''}
function checked(id){const el=$(id);return !!(el&&el.checked)}
function kindValue(){
 const el=document.querySelector('input[name="rv-submit-kind"]:checked');
 return el?String(el.value||''):'update';
}
function trimField(s){return String(s==null?'':s).replace(/\s+/g,' ').trim()}
function nowMs(){return Date.now()}

function setLive(el,cls,parts){
 if(!el)return;
 el.className=cls;
 el.replaceChildren();
 (parts||[]).forEach(p=>{
  if(p==null||p==='')return;
  if(p instanceof Node)el.append(p);
  else el.append(document.createTextNode(String(p)));
 });
}
function pdfLink(){
 const a=document.createElement('a');
 a.href=PDF_HREF;
 a.className='alert-link';
 a.textContent=PDF_LINK;
 return a;
}
function submissionsOpen(){return CONFIG.SUBMISSIONS_OPEN===true}
function closedParts(prefix){
 return [prefix||CLOSED_MSG,', so Submit is turned off. Please use the ',pdfLink(),' for now.'];
}
function showClosedNotice(){
 const box=$('rv-submit-closed');
 if(!box)return;
 setLive(box,'alert alert-info mb-3',closedParts(CLOSED_MSG));
 box.hidden=false;
}
function hideClosedNotice(){
 const box=$('rv-submit-closed');
 if(box)box.hidden=true;
}
function syncClosedUi(){
 if(submissionsOpen())hideClosedNotice();
 else showClosedNotice();
 setBusy(false);
}
function markServerClosed(){
 CONFIG.SUBMISSIONS_OPEN=false;
 syncClosedUi();
}
function showStatus(kind,parts){
 const el=$('rv-submit-status');
 if(!el)return;
 const cls=kind==='ok'?'alert alert-success mt-3 mb-0':kind==='info'?'alert alert-info mt-3 mb-0':'alert alert-warning mt-3 mb-0';
 setLive(el,cls,parts);
 el.hidden=false;
}
function fieldError(id,msg){
 const err=$('rv-submit-err-'+id);
 if(err){
  err.textContent=msg||'';
  err.hidden=!msg;
 }
 const input=$(id==='kind'?'rv-submit-kind-listed':(id.indexOf('rv-')===0?id:'rv-submit-'+id));
 if(input){
  if(msg)input.setAttribute('aria-invalid','true');
  else input.removeAttribute('aria-invalid');
 }
}
function clearErrors(){
 ['kind','vessel','name','operator','type-local','contact-name','contact-email','contact-role','organization','claim','notes','source','authority','license','turnstile'].forEach(id=>fieldError(id,''));
}

function populateList(){
 const dl=$('rv-submit-vessel-list');
 if(!dl||!window.RV||!RV.vessels)return;
 listedVessels=RV.vessels().slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||'')));
 const B=RV.byId?RV.byId():{};
 byLabel={};
 dl.replaceChildren();
 listedVessels.forEach(v=>{
  if(!v||!v.id)return;
  const name=String(v.name||v.id);
  const extra=v.operator?String(v.operator):(v.imo?('IMO '+v.imo):(v.cs?String(v.cs):''));
  const label=extra?name+' · '+extra+' · '+v.id:name+' · '+v.id;
  const opt=document.createElement('option');
  opt.value=label;
  dl.append(opt);
  byLabel[label]=String(v.id);
 });
 return B;
}
function resolveVessel(raw){
 const s=trimField(raw);
 if(!s)return '';
 if(byLabel[s])return byLabel[s];
 const B=window.RV&&RV.byId?RV.byId():{};
 if(B[s])return s;
 const imo=s.replace(/^IMO/i,'').trim();
 if(/^[0-9]{7}$/.test(imo)){
  const hits=listedVessels.filter(v=>String(v.imo||'')===imo);
  if(hits.length===1)return String(hits[0].id);
 }
 const csHits=listedVessels.filter(v=>String(v.cs||'')===s);
 if(csHits.length===1)return String(csHits[0].id);
 const nameHits=listedVessels.filter(v=>String(v.name||'')===s);
 if(nameHits.length===1)return String(nameHits[0].id);
 return '';
}
function vesselRecord(id){
 if(!id||!window.RV||!RV.byId)return null;
 return RV.byId()[id]||null;
}
function labelForId(id){
 const rec=vesselRecord(id);
 if(!rec)return '';
 for(const [label,vid] of Object.entries(byLabel)){
  if(vid===id)return label;
 }
 return rec.name?String(rec.name)+' · '+id:id;
}

function syncKind(){
 const listed=kindValue()!=='new';
 const listedBox=$('rv-submit-listed-fields');
 const newBox=$('rv-submit-new-fields');
 if(listedBox)listedBox.hidden=!listed;
 if(newBox)newBox.hidden=listed;
 const name=$('rv-submit-name');
 const operator=$('rv-submit-operator');
 const typeLocal=$('rv-submit-type-local');
 const vessel=$('rv-submit-vessel');
 if(name)name.required=!listed;
 if(operator)operator.required=!listed;
 if(typeLocal)typeLocal.required=!listed;
 if(vessel)vessel.required=listed;
}

function readUrl(raw){
 const text=trimField(raw);
 if(!text)return {ok:true,value:null};
 if(text.length>300)return {ok:false,code:'length'};
 let url;
 try{url=new URL(text)}catch(err){return {ok:false,code:'url'}}
 if(url.protocol!=='https:')return {ok:false,code:'url'};
 if(url.username||url.password)return {ok:false,code:'url'};
 const host=url.hostname.toLowerCase();
 if(host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||host==='0.0.0.0')return {ok:false,code:'url'};
 if(host.indexOf(':')>=0||/^\d{1,3}(\.\d{1,3}){3}$/.test(host))return {ok:false,code:'url'};
 return {ok:true,value:text};
}

function clientErrors(payload,now){
 const errs=[];
 const push=(field,code)=>errs.push({field,code});
 if(payload.entity_kind!==CONFIG.ENTITY_KIND)push('entity_kind','enum');
 if(payload.kind!=='new'&&payload.kind!=='update')push('kind','enum');
 SHIP_DISALLOWED.forEach(k=>{if(Object.prototype.hasOwnProperty.call(payload,k))push(k,'not_allowed')});
 if(payload.company_website!=='')push('company_website','honeypot');
 if(typeof payload.form_opened_at!=='number'||!isFinite(payload.form_opened_at))push('form_opened_at','type');
 else{
  const age=now-payload.form_opened_at;
  if(age<MIN_FILL_MS)push('form_opened_at','too_fast');
  else if(age>MAX_FORM_AGE_MS)push('form_opened_at','stale_form');
  if(payload.form_opened_at>now+MAX_CLOCK_SKEW_MS)push('form_opened_at','form_time');
 }
 if(typeof payload.turnstile_token!=='string'||!TOKEN_RE.test(payload.turnstile_token))push('turnstile_token','required');
 if(payload.authority_confirmed!==true)push('authority_confirmed','required');
 if(payload.license_consent!==true)push('license_consent','required');
 const claim=payload.claim_text;
 if(typeof claim!=='string'||claim.length<1||claim.length>200)push('claim_text','length');
 const contact=payload.contact||{};
 if(typeof contact.contact_name!=='string'||contact.contact_name.length<1||contact.contact_name.length>120)push('contact.contact_name','required');
 if(typeof contact.contact_email!=='string'||!EMAIL_RE.test(contact.contact_email)||contact.contact_email.length>120)push('contact.contact_email','email');
 if(payload.kind==='new'){
  if(payload.unit_id)push('unit_id','not_allowed');
  if(!payload.name||payload.name.length<2||payload.name.length>80)push('name','required');
  if(!payload.operator||payload.operator.length<2||payload.operator.length>120)push('operator','required');
  if(!payload.type_local)push('type_local','required');
 }
 if(payload.kind==='update'){
  const uid=typeof payload.unit_id==='string'?payload.unit_id.toUpperCase():'';
  if(!VESSEL_ID_RE.test(uid))push('unit_id','vessel_id');
 }
 return errs;
}

function humanError(err){
 const field=err&&err.field||'';
 const code=err&&err.code||'';
 if(field==='form_opened_at'&&code==='too_fast')return {id:'claim',msg:'Please take a moment to review the form, then submit again.'};
 if(field==='form_opened_at')return {id:'claim',msg:'Please reload the page and fill the form again.'};
 if(field==='turnstile_token')return {id:'turnstile',msg:'Please complete the verification check.'};
 if(field==='authority_confirmed')return {id:'authority',msg:'Please confirm you are authorized to submit this information.'};
 if(field==='license_consent')return {id:'license',msg:'Please agree that this information may be published under CC BY 4.0.'};
 if(field==='claim_text')return {id:'claim',msg:'Please say, in a short sentence, why you can submit this (1 to 200 characters).'};
 if(field==='contact.contact_name')return {id:'contact-name',msg:'Please enter a contact name (1 to 120 characters).'};
 if(field==='contact.contact_email')return {id:'contact-email',msg:'Please enter a valid work email address.'};
 if(field==='name')return {id:'name',msg:'Please enter the vessel name (2 to 80 characters).'};
 if(field==='operator')return {id:'operator',msg:'Please enter the operating institution (2 to 120 characters).'};
 if(field==='type_local')return {id:'type-local',msg:'Please enter a short type label (for example research vessel).'};
 if(field==='notes_public')return {id:'notes',msg:'Please keep the correction under 300 characters.'};
 if(field==='source_url')return {id:'source',msg:'Please use an https URL, or leave this blank.'};
 if(field==='target_slug'||field==='unit_id')return {id:'vessel',msg:'Please pick a listed vessel, or choose Vessel not yet listed.'};
 if(field==='kind')return {id:'kind',msg:'Please choose a submission type.'};
 return {id:'claim',msg:VALIDATION_MSG+'.'};
}

function buildPayload(token){
 const kind=kindValue()==='new'?'new':'update';
 const contactName=trimField(val('rv-submit-contact-name')).slice(0,120);
 const contactEmail=trimField(val('rv-submit-contact-email')).toLowerCase().slice(0,120);
 const contactRole=trimField(val('rv-submit-contact-role')).slice(0,120);
 const organization=trimField(val('rv-submit-organization')).slice(0,120);
 const claim=trimField(val('rv-submit-claim')).slice(0,200);
 const notes=trimField(val('rv-submit-notes')).slice(0,300);
 const source=readUrl(val('rv-submit-source'));
 const payload={
  entity_kind:CONFIG.ENTITY_KIND,
  kind:kind,
  claim_text:claim,
  authority_confirmed:checked('rv-submit-authority'),
  license_consent:checked('rv-submit-license'),
  company_website:val('rv-submit-company-website'),
  form_opened_at:openedAt,
  turnstile_token:token||turnstileToken||'',
  contact:{
   contact_name:contactName,
   contact_email:contactEmail
  }
 };
 if(contactRole)payload.contact.contact_role=contactRole;
 if(organization)payload.contact.organization=organization;
 if(notes)payload.notes_public=notes;
 if(source.ok&&source.value)payload.source_url=source.value;
 if(kind==='new'){
  const name=trimField(val('rv-submit-name')).slice(0,80);
  const operator=trimField(val('rv-submit-operator')).slice(0,120);
  const typeLocal=trimField(val('rv-submit-type-local')).slice(0,80);
  if(name)payload.name=name;
  if(operator)payload.operator=operator;
  if(typeLocal)payload.type_local=typeLocal;
 }else{
  const id=resolveVessel(val('rv-submit-vessel'));
  const rec=vesselRecord(id);
  const unit=String(id||'').toUpperCase();
  if(VESSEL_ID_RE.test(unit))payload.unit_id=unit;
  if(rec&&rec.name)payload.name=trimField(rec.name).slice(0,80);
  if(rec&&rec.operator)payload.operator=trimField(rec.operator).slice(0,120);
 }
 return {payload,urlError:source.ok?null:source.code};
}

function applyClientErrors(errs){
 clearErrors();
 if(!errs.length)return;
 const first=humanError(errs[0]);
 fieldError(first.id,first.msg);
 showStatus('err',[first.msg,' Use the ',pdfLink(),' if you need to send a full spec.']);
 const focus=$(first.id.indexOf('rv-')===0?first.id:'rv-submit-'+first.id);
 if(focus&&focus.focus)focus.focus();
}

function parseBody(text){
 if(!text)return {};
 try{
  const v=JSON.parse(text);
  return v&&typeof v==='object'?v:{};
 }catch(err){
  return {};
 }
}
function allowedError(code){
 return code==='submissions_closed'||code==='try_later'||code==='invalid_submission'||code==='unavailable'||code==='forbidden'||code==='payload_too_large'||code==='not_found'||code==='method_not_allowed';
}
function messageFor(status,body){
 const err=body&&typeof body.error==='string'&&allowedError(body.error)?body.error:'';
 if(status===403&&err==='submissions_closed')return {kind:'info',parts:closedParts()};
 if(status===403)return {kind:'err',parts:['This page could not send the form from here. Please use the ',pdfLink(),'.']};
 if(status===429||err==='try_later')return {kind:'err',parts:[RATE_MSG,'.']};
 if(status===400||status===415||err==='invalid_submission')return {kind:'err',parts:[VALIDATION_MSG,'.']};
 if(status===413)return {kind:'err',parts:['This submission is too large. Please shorten the notes, or use the ',pdfLink(),'.']};
 if(status===503||err==='unavailable')return {kind:'err',parts:[UNAVAIL_MSG,'.']};
 if(status>=200&&status<300&&body&&body.accepted){
  const ref=typeof body.reference==='string'?body.reference.slice(0,8):'';
  const parts=['Thank you. The submission was accepted for review.'];
  if(ref)parts.push(' Reference ',ref,'.');
  return {kind:'ok',parts};
 }
 return {kind:'err',parts:[NETWORK_MSG,'.']};
}

async function postPayload(payload){
 const res=await fetch(CONFIG.API_BASE+'/api/submit',{
  method:'POST',
  headers:{'content-type':'application/json'},
  body:JSON.stringify(payload)
 });
 const text=await res.text();
 const body=parseBody(text);
 return {status:res.status,body};
}

function resetTurnstile(){
 turnstileToken='';
 if(turnstileId!=null&&window.turnstile&&turnstile.reset){
  try{turnstile.reset(turnstileId)}catch(err){}
 }
}
function themeMode(){
 if(window.RVTheme&&typeof RVTheme.resolved==='function'){
  const m=RVTheme.resolved();
  return m==='dark'?'dark':'light';
 }
 return document.documentElement.getAttribute('data-bs-theme')==='dark'?'dark':'light';
}
function renderTurnstile(){
 const host=$('rv-submit-turnstile');
 if(!host||!window.turnstile||typeof turnstile.render!=='function')return;
 if(turnstileId!=null&&turnstile.remove){
  try{turnstile.remove(turnstileId)}catch(err){}
  turnstileId=null;
 }
 host.replaceChildren();
 turnstileToken='';
 turnstileId=turnstile.render(host,{
  sitekey:CONFIG.TURNSTILE_SITE_KEY,
  action:CONFIG.TURNSTILE_ACTION,
  theme:themeMode(),
  callback:function(token){turnstileToken=typeof token==='string'?token:'';fieldError('turnstile','')},
  'error-callback':function(){turnstileToken='';fieldError('turnstile','The verification check could not load. You can still use the email and fillable PDF route.')},
  'expired-callback':function(){turnstileToken=''}
 });
}
function loadTurnstile(){
 if($('rv-turnstile-script')){
  if(window.turnstile)renderTurnstile();
  return;
 }
 const s=document.createElement('script');
 s.id='rv-turnstile-script';
 s.src=TURNSTILE_SRC;
 s.async=true;
 s.defer=true;
 s.addEventListener('load',renderTurnstile);
 s.addEventListener('error',function(){
  fieldError('turnstile','The verification check could not load. You can still use the email and fillable PDF route.');
 });
 document.head.appendChild(s);
}

function queryChoice(){
 let idRaw=null,vesselRaw=null;
 try{
  const q=new URLSearchParams(location.search);
  if(q.has('id'))idRaw=q.get('id');
  if(q.has('vessel'))vesselRaw=q.get('vessel');
 }catch(err){idRaw=null;vesselRaw=null}
 const hasId=idRaw!=null&&trimField(idRaw)!=='';
 const hasVessel=vesselRaw!=null&&trimField(vesselRaw)!=='';
 if(!hasId&&!hasVessel)return {missing:false,id:''};
 const ids=[];
 if(hasId)ids.push(resolveVessel(idRaw));
 if(hasVessel)ids.push(resolveVessel(vesselRaw));
 if(ids.some(id=>!id))return {missing:true,id:''};
 if(ids.length===2&&ids[0]!==ids[1])return {missing:true,id:''};
 return {missing:false,id:ids[0]};
}
/* The spec-sheet input is built after this script runs. Retry once it exists. */
function applySpecVessel(id){
 const pdfInp=$('rv-specform-vessel');
 if(!pdfInp)return false;
 if(!id||pdfInp.value)return true;
 const label=labelForId(id);
 if(!label)return true;
 pdfInp.value=label;
 pdfInp.dispatchEvent(new Event('input',{bubbles:true}));
 pdfInp.dispatchEvent(new Event('change',{bubbles:true}));
 return true;
}
function prefillFromQuery(){
 const choice=queryChoice();
 if(choice.missing||!choice.id)return '';
 const id=choice.id;
 const listed=$('rv-submit-kind-listed');
 if(listed){
  listed.checked=true;
  syncKind();
 }
 const inp=$('rv-submit-vessel');
 if(inp){
  inp.value=labelForId(id);
  inp.dispatchEvent(new Event('input',{bubbles:true}));
 }
 if(!applySpecVessel(id))setTimeout(function(){applySpecVessel(id)},0);
 return id;
}

function setBusy(busy){
 const btn=$('rv-submit-send');
 if(!btn)return;
 const closed=!submissionsOpen();
 btn.disabled=closed||!!busy;
 if(closed)btn.setAttribute('aria-disabled','true');
 else btn.removeAttribute('aria-disabled');
 btn.setAttribute('aria-busy',busy?'true':'false');
}

async function onSubmit(ev){
 if(ev)ev.preventDefault();
 if(!submissionsOpen()){
  showClosedNotice();
  showStatus('info',closedParts());
  setBusy(false);
  return {ok:false,reason:'closed'};
 }
 clearErrors();
 const built=buildPayload(turnstileToken);
 if(built.urlError){
  fieldError('source','Please use an https URL, or leave this blank.');
  showStatus('err',['Please use an https URL, or leave this blank.']);
  return {ok:false,reason:'url'};
 }
 const now=nowMs();
 const errs=clientErrors(built.payload,now);
 if(errs.length){
  applyClientErrors(errs);
  return {ok:false,reason:'client',errors:errs};
 }
 setBusy(true);
 showStatus('info',['Sending the submission.']);
 try{
  const result=await postPayload(built.payload);
  const msg=messageFor(result.status,result.body);
  showStatus(msg.kind,msg.parts);
  if(result.status===403&&result.body&&result.body.error==='submissions_closed')markServerClosed();
  if(result.status>=200&&result.status<300)resetTurnstile();
  else resetTurnstile();
  return {ok:result.status>=200&&result.status<300,status:result.status,body:result.body};
 }catch(err){
  showStatus('err',[NETWORK_MSG,'.']);
  resetTurnstile();
  return {ok:false,reason:'network'};
 }finally{
  setBusy(false);
 }
}

function bind(){
 const form=$('rv-submit-form');
 if(!form||form.dataset.rvBound)return;
 form.dataset.rvBound='1';
 openedAt=nowMs();
 populateList();
 syncKind();
 document.querySelectorAll('input[name="rv-submit-kind"]').forEach(r=>{
  r.addEventListener('change',syncKind);
 });
 const vessel=$('rv-submit-vessel');
 if(vessel){
  vessel.addEventListener('input',function(){
   fieldError('vessel','');
  });
 }
 form.addEventListener('submit',onSubmit);
 document.addEventListener('rv-theme',function(){
  if(window.turnstile)renderTurnstile();
 });
 syncClosedUi();
 prefillFromQuery();
 form.addEventListener('focusin',function onFocus(){
  form.removeEventListener('focusin',onFocus);
  loadTurnstile();
 });
}

function init(){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);
 else bind();
}

window.RV_SUBMIT={
 CONFIG:CONFIG,
 CLOSED_MSG:CLOSED_MSG,
 init:init,
 buildPayload:buildPayload,
 clientErrors:clientErrors,
 messageFor:messageFor,
 submit:onSubmit,
 loadTurnstile:loadTurnstile,
 setToken:function(t){turnstileToken=typeof t==='string'?t:''},
 setOpenedAt:function(t){openedAt=typeof t==='number'?t:nowMs()},
 setOpen:function(v){CONFIG.SUBMISSIONS_OPEN=!!v;syncClosedUi()},
 prefillFromQuery:prefillFromQuery,
 populateList:populateList
};
init();
})();
