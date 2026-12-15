/* Uncrewed Vehicle Condition Form. Runs entirely in the browser.
   Nothing typed here is stored, fetched or sent anywhere. The three outputs are all user actions:
   print / save as PDF, download a JSON file, or open a pre-addressed e-mail draft in the user's own mail program.
   Every value is placed in the page with textContent / .value / setAttribute, never as HTML. */
(function(){
'use strict';
const h=RV.h,$=id=>document.getElementById(id);
const CONTACT='ships@oceandata.org',VERSION='0.1-draft';
const STATUS=[['ok','OK'],['def','Deficient'],['na','N/A']];
const BATT=['Lithium-ion','Lithium iron phosphate (LiFePO4)','Lithium polymer','Lithium primary (non-rechargeable)','Alkaline primary','Lead-acid','Nickel-metal hydride','Other / none (fuel or diesel only)'];
const COMMS=['Iridium','Other satellite (Inmarsat, Globalstar, Starlink etc.)','Cellular','Radio / RF (VHF, UHF, spread-spectrum)','Wi-Fi','Acoustic modem','Tether / umbilical'];
/* Items are yes/deficient/N-A checks; fields are free text or dates. Section order follows the roadmap brief. */
const SECTIONS=[
 {id:'hull',title:'Hull and pressure housing',items:[
  ['hull_structure','Hull, fairings and frame free of cracks, delamination, deformation or corrosion'],
  ['housings','Pressure housings, end caps and penetrators inspected; O-rings and seals replaced to schedule'],
  ['leak','Leak detectors present, tested and reporting'],
  ['buoyancy','Buoyancy material, ballast and trim checked and recorded'],
  ['anodes','Anodes / corrosion protection checked']],
  fields:[['ph_service','Pressure housings last serviced','date'],['hours_since_service','Hours since last service (h)','number'],['ph_cert','Pressure test or certification (body, reference, date)','text'],['ph_depth','Rated depth for this configuration (m)','text']]},
 {id:'power',title:'Battery chemistry and certification',items:[
  ['bat_condition','Battery pack and connectors free of swelling, damage, corrosion or heat marks'],
  ['bat_bms','Battery management / protection (over-current, over-temperature, cut-off) tested'],
  ['bat_cert','Battery pack certification current (for example UN 38.3 transport test summary)'],
  ['bat_dg','Shipping and storage follow dangerous-goods and fire-safety rules for this chemistry']],
  fields:[['bat_chem','Battery chemistry','select',BATT],['bat_wh','Battery capacity (Wh)','number'],['bat_cert_ref','Certification reference and date','text'],['bat_cycles','Cycle count or age of the pack','text']]},
 {id:'comms',title:'Communications',items:[
  ['comm_primary','Primary communications link tested end to end'],
  ['comm_backup','Backup link tested (a different path from the primary)'],
  ['comm_ids','Account, SIM, IMEI or radio licence details recorded and current'],
  ['comm_antenna','Antennas and cables inspected']],
  fields:[['comm_types','Links fitted','checks',COMMS],['comm_tested','Last end-to-end test','date']]},
 {id:'control',title:'Remote control links and emergency abort',items:[
  ['rc_link','Remote control or supervision link tested at the planned operating range'],
  ['rc_abort','Emergency abort / stop command tested and confirmed'],
  ['rc_failsafe','Fail-safe behaviour (loss of link, low battery, leak, depth or geofence limit) tested or checked in the configuration'],
  ['rc_drop','Drop weight, emergency release or surfacing mechanism tested'],
  ['rc_operator','Operators are trained for this vehicle and a named person is on watch']],
  fields:[['rc_tested','Last abort test','date'],['rc_notes_fs','Failsafe settings in use (summary)','text']]},
 {id:'recovery',title:'Tracking and recovery aids',items:[
  ['rec_beacon','Location beacon fitted and working (satellite, Argos, AIS, VHF or acoustic pinger)'],
  ['rec_visual','Strobe, flag, radar reflector or high-visibility markings fitted'],
  ['rec_label','Return-and-reward label with a contact is on the vehicle'],
  ['rec_plan','Recovery plan written, including who to call if the vehicle is lost']],
  fields:[['rec_ids','Beacon IDs or call signs','text']]},
 {id:'lars',title:'Launch and recovery gear',items:[
  ['lars_points','Lifting points, bridle and shackles inspected; load rating marked'],
  ['lars_cradle','Cradle, frame or launch gear matches this vehicle'],
  ['lars_lines','Recovery lines, tag lines and hooks inspected'],
  ['lars_ship','Host ship\u2019s deck space, crane or A-frame working load and power checked against the vehicle (see the ship\u2019s page)'],
  ['lars_weather','Sea-state and weather limits for launch and recovery agreed']],
  fields:[['lars_swl','Vehicle mass in air (kg) and lifting-gear working load (kg)','text'],['lars_proof','Last proof test of lifting gear','date'],['lars_ship_id','Host ship, if any (name or ID)','text']]},
 {id:'software',title:'Software and firmware',items:[
  ['sw_versions','Vehicle software, firmware and mission-planning versions recorded'],
  ['sw_backup','Configuration and mission files backed up before sailing'],
  ['sw_clock','Clocks and time sync checked'],
  ['sw_test','A test mission or dock-side check passed on this configuration']],
  fields:[['sw_ver','Vehicle software / firmware version','text'],['sw_plan','Mission-planning software version','text'],['sw_date','Version recorded on','date']]},
 {id:'permits',title:'Insurance and permits',items:[
  ['ins_cover','Insurance covers this vehicle, this operation and this area'],
  ['perm_flag','Registration, flag or operating authority in place where the vehicle is treated as a vessel or aircraft'],
  ['perm_colreg','Navigation lights, signals and collision-avoidance arrangements meet the rules for the area (surface vehicles)'],
  ['perm_foreign','Consent obtained for any foreign waters (coastal-state marine scientific research consent or notification), or the vehicle will stay out of them'],
  ['perm_env','Environmental, protected-area and marine-mammal permits in place where needed'],
  ['perm_radio','Radio, satellite and acoustic licences in place; notices to mariners or airspace notices issued where required']],
  fields:[['ins_policy','Insurer, policy number and expiry','text'],['perm_foreign_list','Countries or zones where consent is held or needed','text'],['perm_refs','Permit references','text']]}
];
const HEADER=[
 ['vname','Vehicle name or ID',true],['vclass','Vehicle class',true,'select'],['autonomy','Autonomy level','select'],
 ['operator','Operating institution'],['owner','Owner'],['base','Home base'],
 ['maker','Manufacturer'],['model','Model'],['serial','Serial number'],['year','Year built or commissioned'],
 ['contact','Responsible contact (role mailbox preferred)'],['insp_date','Inspection date','date'],['cruise_id','Cruise ID'],['prev_date','Previous inspection date','date'],
 ['inspector','Inspected by (name or role)'],['location','Inspection location']];
const SENSOR_COLS=[['kind','Kind'],['maker','Maker'],['model','Model'],['serial','Serial no.'],['cal','Last calibration','date'],['due','Next due','date']];
const MAXSENS=30,MAXLEN=2000;
const clean=(v,n)=>String(v==null?'':v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,' ').slice(0,n||MAXLEN);
const slug=s=>clean(s,60).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'vehicle';

function withReq(lab,required){
 if(!required)return lab;
 lab.append(h('span',{class:'vcf-req','aria-hidden':'true'},'*'),h('span',{class:'visually-hidden'},' required'));
 return lab;
}
function markReq(ctl){ctl.required=true;ctl.setAttribute('aria-required','true')}
function field(id,label,type,opts,required){
 const fid='f-'+id;let ctl;
 if(type==='checks'){
  ctl=h('div',{id:fid,class:'vcf-checks','data-checks':'1',role:'group','aria-labelledby':fid+'-l'});
  (opts||[]).forEach((o,i)=>{
   const v=Array.isArray(o)?o[0]:o,t=Array.isArray(o)?o[1]:o,cid=fid+'-'+i;
   const cb=h('input',{type:'checkbox',class:'form-check-input',id:cid,name:id,value:v,autocomplete:'off'});
   ctl.append(h('div',{class:'form-check'},cb,h('label',{class:'form-check-label',for:cid},t)));
  });
  if(required)ctl.setAttribute('aria-required','true');
  const lab=withReq(h('div',{class:'form-label small mb-1',id:fid+'-l'},label),required);
  return h('div',{class:'col-12'},lab,ctl);
 }
 if(type==='select'){ctl=h('select',{class:'form-select form-select-sm',id:fid,name:id});ctl.append(h('option',{value:''},'Choose one'));(opts||[]).forEach(o=>{const v=Array.isArray(o)?o[0]:o,t=Array.isArray(o)?o[1]:o;ctl.append(h('option',{value:v},t))})}
 else if(type==='number')ctl=h('input',{class:'form-control form-control-sm',id:fid,name:id,type:'number',inputmode:'decimal',min:'0',step:'any',autocomplete:'off'});
 else ctl=h('input',{class:'form-control form-control-sm',id:fid,name:id,type:type==='date'?'date':'text',maxlength:type==='date'?'10':'300',autocomplete:id==='inspector'||id==='so_name'?'name':'off'});
 if(required)markReq(ctl);
 return h('div',{class:'col-12 col-md-6 col-lg-4'},withReq(h('label',{class:'form-label small mb-1',for:fid},label),required),ctl);
}
function itemRow(sec,it){
 const [id,label]=it,name='i-'+id;
 const grp=h('div',{class:'btn-group btn-group-sm flex-shrink-0',role:'group','aria-label':'Status: '+label});
 STATUS.forEach(([v,t])=>{const rid=name+'-'+v;grp.append(h('input',{type:'radio',class:'btn-check',name,id:rid,value:v,autocomplete:'off'}),h('label',{class:'btn btn-outline-secondary vcf-st-'+v,for:rid},t))});
 return h('li',{class:'list-group-item vcf-item','data-item':id},h('div',{class:'d-flex flex-wrap gap-2 align-items-start justify-content-between'},h('div',{class:'flex-grow-1',style:'min-width:15rem'},h('span',{id:name+'-l'},label)),grp),
  h('input',{type:'text',class:'form-control form-control-sm mt-1',name:'n-'+id,id:'n-'+id,placeholder:'Note (optional)','aria-label':'Note for: '+label,maxlength:'300',autocomplete:'off'}));
}
function sectionEl(s,i){
 const hid='vs-'+s.id;
 const card=h('section',{class:'card mb-3 vcf-section','data-section':s.id,'aria-labelledby':hid},h('div',{class:'card-body'},h('h2',{class:'h5 card-title',id:hid},(i+2)+'. '+s.title)));
 const body=card.firstChild;
 const ul=h('ul',{class:'list-group list-group-flush mb-2'});s.items.forEach(it=>ul.append(itemRow(s,it)));body.append(ul);
 const row=h('div',{class:'row g-2'});s.fields.forEach(f=>row.append(field(f[0],f[1],f[2],f[3])));body.append(row);
 return card;
}
function sensorRow(vals){
 vals=vals||{};
 const tr=h('tr',{class:'vcf-sensor'});
 SENSOR_COLS.forEach(([k,l,t])=>{
  const inp=h('input',{class:'form-control form-control-sm',type:t==='date'?'date':'text','data-k':k,maxlength:t==='date'?'10':'120',autocomplete:'off'});
  if(vals[k]!=null)inp.value=clean(vals[k],120);
  tr.append(h('td',null,h('label',{class:'vcf-sensor-label'},h('span',{class:'vcf-sensor-labtext'},l),inp)));
 });
 const rm=h('button',{type:'button',class:'btn btn-sm btn-outline-danger vcf-noprint','aria-label':'Remove this sensor row'},'\u00d7');
 rm.addEventListener('click',()=>{tr.remove();markDirty();changed()});
 tr.append(h('td',null,rm));return tr;
}
function sensorsEl(){
 const tb=h('tbody',{id:'vcf-sensors'});
 const add=h('button',{type:'button',class:'btn btn-sm btn-outline-primary vcf-noprint',id:'vcf-add-sensor'},'Add a sensor');
 add.addEventListener('click',()=>{if(tb.children.length<MAXSENS){const r=sensorRow();tb.append(r);r.querySelector('input').focus();markDirty();changed()}});
 const tbl=h('table',{class:'table table-sm align-middle mb-2 vcf-sensors'},h('thead',null,h('tr',null,SENSOR_COLS.map(([,l])=>h('th',{scope:'col',class:'small fw-normal'},l)),h('th',{scope:'col'},h('span',{class:'visually-hidden'},'Remove')))),tb);
 const sensNotes=h('div',{class:'row g-2'},field('sens_notes','Calibration notes, or sensors not listed above','text'));
 return h('section',{class:'card mb-3 vcf-section','data-section':'sensors','aria-labelledby':'vs-sensors'},h('div',{class:'card-body'},h('h2',{class:'h5 card-title',id:'vs-sensors'},(SECTIONS.length+2)+'. Sensor calibration dates'),h('p',{class:'small text-body-secondary'},'One row per sensor. Calibration dates are the date on the calibration certificate.'),h('div',{class:'table-responsive vcf-sensors-wrap'},tbl),add,sensNotes));
}
/* ---- collect / outputs ---- */
function val(id){const e=$('f-'+id);return e&&e.value!=null?clean(e.value,300):''}
function readChecks(id){
 const e=$('f-'+id);if(!e)return [];
 return [...e.querySelectorAll('input[type="checkbox"]:checked')].map(cb=>clean(cb.value,300));
}
function fieldValue(id,type){return type==='checks'?readChecks(id):val(id)}
function collect(){
 const hd={};HEADER.forEach(([id])=>{hd[id]=val(id)});
 const sections=SECTIONS.map(s=>({id:s.id,title:s.title,
  items:s.items.map(([id,label])=>{const r=document.querySelector('input[name="i-'+id+'"]:checked');const n=$('n-'+id);return {id,label,status:r?r.value:'not_checked',note:n?clean(n.value,300):''}}),
  fields:s.fields.map(([id,label,type])=>({id,label,value:fieldValue(id,type)}))}));
 const sensors=[...document.querySelectorAll('#vcf-sensors .vcf-sensor')].map(tr=>{const o={};tr.querySelectorAll('input').forEach(i=>{o[i.getAttribute('data-k')]=clean(i.value,120)});return o});
 return {form:'Vehicle Condition Form',version:VERSION,note:'Draft form from ResearchVessels.org. Not an official inspection record.',
  created:new Date().toISOString(),platform_id:$('vcf-form').getAttribute('data-platform')||null,header:hd,sections,sensors,sensor_notes:val('sens_notes'),
  signoff:{name:val('so_name'),date:val('so_date'),comments:clean($('f-so_comments').value,MAXLEN)}};
}
function tally(d){let ok=0,def=0,na=0,nc=0;const defs=[];d.sections.forEach(s=>s.items.forEach(i=>{if(i.status==='ok')ok++;else if(i.status==='def'){def++;defs.push(s.title+': '+i.label+(i.note?' ('+i.note+')':''))}else if(i.status==='na')na++;else nc++}));return {ok,def,na,nc,defs}}
function fieldById(d,id){
 const secs=d&&Array.isArray(d.sections)?d.sections:[];
 for(const s of secs){const f=(s&&s.fields||[]).find(x=>x&&x.id===id);if(f)return f.value}
 return '';
}
function listValue(v){
 if(Array.isArray(v))return v.map(x=>clean(x,300)).filter(Boolean);
 if(v==null||v==='')return [];
 return [clean(v,300)].filter(Boolean);
}
function summaryText(d){
 const t=tally(d),H=d.header||{},L=[];
 L.push('Uncrewed Vehicle Condition Form');
 L.push('Vehicle: '+(H.vname||'(not given)')+(H.vclass?' ['+H.vclass+']':''));
 if(H.operator)L.push('Operator: '+H.operator);
 if(H.cruise_id)L.push('Cruise ID: '+H.cruise_id);
 if(H.insp_date)L.push('Inspected: '+H.insp_date+(H.inspector?' by '+H.inspector:''));
 const links=listValue(fieldById(d,'comm_types'));
 if(links.length)L.push('Links fitted: '+links.join(', '));
 const hrs=fieldById(d,'hours_since_service');
 if(hrs)L.push('Hours since last service: '+hrs+' h');
 const wh=fieldById(d,'bat_wh');
 if(wh)L.push('Battery capacity: '+wh+' Wh');
 L.push('Checks: '+t.ok+' OK, '+t.def+' deficient, '+t.na+' N/A, '+t.nc+' not checked');
 if(t.defs.length){L.push('Deficiencies:');t.defs.forEach(x=>L.push('- '+x))}
 L.push('','(The full form is a JSON file; attach it if you download it.)');
 return L.join('\n');
}
const MAIL_URL_MAX=1900;
const MAIL_CUT='(list cut short; see the JSON file)';
function mailEncodedLength(s){return encodeURIComponent(s).length}
/* Keep the last line (the attach or review sentence). If the rest does not fit, drop whole lines and say the list was cut. */
function fitMailBody(body,budget){
 body=String(body==null?'':body);
 if(budget<1)return '';
 if(mailEncodedLength(body)<=budget)return body;
 const lines=body.split('\n');
 const closing=lines.pop();
 let kept=[];
 for(const line of lines){
  const candidate=kept.concat([line]).join('\n')+'\n'+MAIL_CUT+'\n'+closing;
  if(mailEncodedLength(candidate)>budget)break;
  kept.push(line);
 }
 const withNote=(kept.length?kept.join('\n')+'\n':'')+MAIL_CUT+'\n'+closing;
 if(mailEncodedLength(withNote)<=budget)return withNote;
 const noteAndClose=MAIL_CUT+'\n'+closing;
 if(mailEncodedLength(noteAndClose)<=budget)return noteAndClose;
 if(mailEncodedLength(closing)<=budget)return closing;
 const words=String(closing).split(' ');
 let acc='';
 for(const w of words){
  const next=acc?acc+' '+w:w;
  if(mailEncodedLength(next)>budget)break;
  acc=next;
 }
 return acc;
}
function mailtoUrl(subject,body){
 const sub=encodeURIComponent(subject).slice(0,300);
 const prefix='mailto:'+CONTACT+'?subject='+sub+'&body=';
 return prefix+encodeURIComponent(fitMailBody(body,MAIL_URL_MAX-prefix.length));
}
function mailtoHref(d){
 return mailtoUrl('Uncrewed Vehicle Condition Form: '+(d.header.vname||'vehicle'),summaryText(d));
}
/* Absolute http(s) only. Relative, javascript:, data: and protocol-relative values are dropped. */
function httpUrl(u){
 const s=String(u==null?'':u).trim().replace(/[\0\r\n\t]/g,'');
 if(!s||s.startsWith('//')||s.startsWith('\\'))return '';
 try{const p=new URL(s);if(p.protocol!=='http:'&&p.protocol!=='https:')return '';return RV.safeUrl(s)}catch(err){return ''}
}
function capMailto(subject,body){
 return mailtoUrl(subject,body);
}
function syncPrintLines(d){
 const box=$('vcf-print-lines');if(!box)return;
 const H=d.header||{},lines=[];
 const links=listValue(fieldById(d,'comm_types'));
 if(links.length)lines.push('Links fitted: '+links.join(', '));
 const hrs=fieldById(d,'hours_since_service');
 if(hrs)lines.push('Hours since last service: '+hrs+' h');
 const wh=fieldById(d,'bat_wh');
 if(wh)lines.push('Battery capacity: '+wh+' Wh');
 if(H.cruise_id)lines.push('Cruise ID: '+H.cruise_id);
 box.replaceChildren(...lines.map(t=>h('p',{class:'mb-1'},t)));
}
function preview(d){
 const t=tally(d),box=$('vcf-preview');
 const rows=[];
 rows.push(h('p',{class:'mb-2'},h('strong',null,d.header.vname||'(vehicle not named)'),d.header.vclass?' \u00b7 '+d.header.vclass:'',d.header.operator?' \u00b7 '+d.header.operator:''));
 rows.push(h('p',{class:'mb-2',id:'vcf-tally'},t.ok+' OK \u00b7 '+t.def+' deficient \u00b7 '+t.na+' N/A \u00b7 '+t.nc+' not yet checked'));
 if(t.defs.length){const ul=h('ul',{class:'small mb-2',id:'vcf-defs'});t.defs.forEach(x=>ul.append(h('li',null,x)));rows.push(ul)}
 box.replaceChildren(...rows);
 $('vcf-mail').setAttribute('href',mailtoHref(d));
 syncPrintLines(d);
}
let timer=0;function changed(){clearTimeout(timer);timer=setTimeout(()=>preview(collect()),150)}
function download(){
 const d=collect(),blob=new Blob([JSON.stringify(d,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='vehicle-condition-'+slug(d.header.vname)+'-'+(d.header.insp_date||new Date().toISOString().slice(0,10))+'.json';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
 clearLeave();
}
/* ---- prefill from the registry (?platform=<id> or the type-ahead) ---- */
function setChecks(id,value){
 const e=$('f-'+id);if(!e)return;
 const list=Array.isArray(value)?value:(value==null||value===''?[]:[value]);
 const want=new Set(list.map(x=>clean(x,300)).filter(Boolean));
 e.querySelectorAll('input[type="checkbox"]').forEach(cb=>{cb.checked=want.has(cb.value)});
}
function setv(id,v){
 const e=$('f-'+id);if(!e||v==null||v==='')return;
 if(e.getAttribute('data-checks')==='1'){setChecks(id,v);return}
 v=clean(v,300);
 if(e.tagName==='SELECT'){const o=[...e.options].find(x=>x.value===v);if(o)e.value=v}else e.value=v;
}
function setField(id,v){
 const e=$('f-'+id);if(!e)return;
 if(e.getAttribute('data-checks')==='1'){setChecks(id,v);return}
 v=clean(v,e.tagName==='TEXTAREA'?MAXLEN:300);
 if(e.tagName==='SELECT'){const o=[...e.options].find(x=>x.value===v);e.value=o?v:''}else e.value=v;
}
let filling=false,dirty=false;
function markDirty(){if(!filling)dirty=true}
function isDirty(){return dirty}
function clearLeave(){dirty=false}
function withFill(fn){filling=true;try{fn()}finally{filling=false;dirty=false}}
function crewedVehicle(p){
 if(!p)return false;
 if(p.platform_class==='HOV')return true;
 return !!(window.RV&&RV.autonomyGroup(p)==='crewed');
}
function vehicleClasses(){return window.RVP.CLASSES.filter(c=>c[0]!=='mooring'&&c[0]!=='HOV')}
function makerExtra(p){
 const rec=window.RVP&&RVP.manufacturerOf?RVP.manufacturerOf(p):null;
 const n=String((rec&&rec.name)||(p&&p.manufacturer)||'').toLowerCase();
 const mf=(((window.RV_MANUFACTURERS||{}).manufacturers)||[]);
 const hit=mf.filter(m=>{
  const a=String(m.name||'').toLowerCase(),b=String(m.ug2_display_name||'').toLowerCase(),id=String(m.manufacturer_id||'').toLowerCase();
  if(p&&p.manufacturer_id&&m.manufacturer_id===p.manufacturer_id)return true;
  if(!n)return false;
  return n.includes(a)||a.includes(n)||(b&&(n.includes(b)||b.includes(n)))||(id&&n.includes(id));
 });
 return hit.flatMap(m=>[m.name,m.ug2_display_name,m.manufacturer_id]);
}
function hay(p){
 const P=window.RVP;
 return [P.displayName(p),p.platform_id,...(p.legacy_ids||[]),p.name,p.display_name,p.model,p.manufacturer,p.serial_number,p.platform_class,...(p.aliases||[]),...Object.values(p.external_ids||{}),
  ...P.affs(p).flatMap(a=>P.instChain(a.institution_id).flatMap(i=>[i.name,i.short_name,...(i.aliases||[])])),
  ...makerExtra(p)].filter(x=>x!=null).map(x=>String(x).toLowerCase());
}
/* Same uncrewed set as platforms.html?autonomy=uncrewed, minus moorings (those pages have no Condition form link). */
function uncrewedForVcf(){
 const P=window.RVP;if(!P)return [];
 return (P.data().platforms||[]).filter(p=>p&&P.validId(p.platform_id)&&p.platform_class!=='mooring'&&!crewedVehicle(p)&&RV.matchesAutonomyToggle(p,'uncrewed'));
}
function searchVehicles(q,limit){
 const n=limit==null?12:Math.max(0,limit|0);
 const list=uncrewedForVcf().slice().sort((a,b)=>window.RVP.displayName(a).localeCompare(window.RVP.displayName(b),'en',{numeric:true,sensitivity:'base'}));
 const s=String(q==null?'':q).trim().toLowerCase();
 if(!s)return list.slice(0,n);
 return list.filter(p=>hay(p).some(x=>x.includes(s))).slice(0,n);
}
function resolvePlatform(raw,note){
 const P=window.RVP;
 if(!P||!P.validId(raw)){if(note)note('The platform ID in the link is not valid, so the form is blank.');return null}
 const p=P.find(raw);
 if(!p){if(note)note('No platform with that ID is in the registry, so the form is blank.');return null}
 if(p.platform_class==='mooring'){if(note)note('This record is a mooring, so the form is blank. The condition form is for uncrewed vehicles.');return null}
 if(crewedVehicle(p)){if(note)note('This record is a crewed vehicle, so the form is blank. The condition form is for uncrewed vehicles.');return null}
 return p;
}
/* The field label already says (m). Store the number only, in the same grouping depthOf uses. */
function ratedDepthText(p){
 if(!p)return '';
 let v=null,unit='m';
 const d=p.depth_rating_m;
 if(d&&d.value!=null){v=d.value;if(d.unit)unit=d.unit}
 else{
  const s=(p.specs||[]).find(x=>(x.canon==='depth_rating'||x.label==='Depth rating')&&x.value!=null);
  if(!s)return '';
  v=s.value;unit=s.unit||'';
 }
 const u=String(unit||'').trim().toLowerCase();
 if(u&&u!=='m'&&u!=='meter'&&u!=='meters'&&u!=='metre'&&u!=='metres')return '';
 const fmt=n=>typeof n==='number'?n.toLocaleString(undefined,{maximumFractionDigits:4}):clean(n,60);
 if(Array.isArray(v)){
  const parts=v.map(fmt).filter(s=>s!=='');
  return parts.length===2?parts[0]+' to '+parts[1]:parts.join(', ');
 }
 const one=fmt(v);
 return one===''?'':one;
}
/* Single mapping used by ?platform= and by the type-ahead. Callers pass a blank sensor table. */
function applyPlatform(p,note){
 const P=window.RVP;
 $('vcf-form').setAttribute('data-platform',p.platform_id);
 setv('vname',p.display_name||p.name);
 const cls=(P.CLASSES.find(c=>c[0]===p.platform_class)||[])[0];setv('vclass',cls);
 setv('autonomy',p.autonomy);
 setv('operator',P.operatorLabel(p));setv('owner',P.ownerLabel(p));setv('base',p.home_site);
 setv('maker',(P.manufacturerOf(p)||{}).name||p.manufacturer);setv('model',p.model);setv('serial',p.serial_number);setv('year',p.commissioned);
 const depth=ratedDepthText(p);if(depth)setv('ph_depth',depth);
 const tb=$('vcf-sensors');
 tb.replaceChildren();
 (Array.isArray(p.sensors)?p.sensors:[]).slice(0,MAXSENS).forEach(s=>{if(s&&typeof s==='object')tb.append(sensorRow({kind:s.kind,maker:s.maker,model:s.model||s.name,serial:s.serial_number,cal:/^\d{4}-\d{2}-\d{2}$/.test(String(s.calibration_date))?s.calibration_date:''}))});
 const link=h('a',{href:P.detailHref(p.platform_id)},clean(p.display_name||p.name,120));
 if(note)note(['Pre-filled from the registry entry for ',link,'. Check every value against the vehicle; the registry can be out of date.']);
}
function resetFormFields(){
 const form=$('vcf-form');
 if(form){form.reset();form.removeAttribute('data-platform')}
 const tb=$('vcf-sensors');if(tb)tb.replaceChildren();
 ['sug_name','sug_type','sug_maker','sug_model','sug_operator','sug_url'].forEach(id=>setField(id,''));
 const n=$('f-sug_notes');if(n)n.value='';
 dirty=false;
}
function setPlatformQuery(id){
 const u=new URL(location.href);
 if(id)u.searchParams.set('platform',id);else u.searchParams.delete('platform');
 history.replaceState(null,'',u.pathname+u.search+u.hash);
}
function fillFromId(id,note,opts){
 const p=resolvePlatform(id,note);
 if(!p)return false;
 withFill(()=>{if(!opts||opts.reset!==false)resetFormFields();applyPlatform(p,note)});
 setPlatformQuery(p.platform_id);
 return true;
}
function prefill(note){
 const raw=RV.qs('platform');
 if(raw==null||raw==='')return;
 fillFromId(raw,note,{reset:false});
}
/* Older JSON stored Links fitted as one string. A list checks every matching box. */
function applyImported(d){
 if(!d||typeof d!=='object')return false;
 withFill(()=>{
  const hd=d.header||{};
  HEADER.forEach(([id])=>{if(Object.prototype.hasOwnProperty.call(hd,id))setv(id,hd[id])});
  (Array.isArray(d.sections)?d.sections:[]).forEach(sec=>{
   (sec.fields||[]).forEach(f=>{if(f&&f.id!=null)setv(f.id,f.value)});
   (sec.items||[]).forEach(it=>{
    if(!it||!it.id||!/^[a-z0-9_]+$/i.test(it.id))return;
    const r=[...document.querySelectorAll('input[name="i-'+it.id+'"]')].find(x=>x.value===it.status);
    if(r)r.checked=true;
    if(it.note!=null){const n=$('n-'+it.id);if(n)n.value=clean(it.note,300)}
   });
  });
  if(d.sensor_notes!=null)setv('sens_notes',d.sensor_notes);
  if(Array.isArray(d.sensors)){
   const tb=$('vcf-sensors');
   if(tb){tb.replaceChildren();d.sensors.slice(0,MAXSENS).forEach(s=>{if(s&&typeof s==='object')tb.append(sensorRow(s))})}
  }
  const so=d.signoff||{};
  if(so.name!=null)setv('so_name',so.name);
  if(so.date!=null)setv('so_date',so.date);
  if(so.comments!=null){const c=$('f-so_comments');if(c)c.value=clean(so.comments,MAXLEN)}
 });
 preview(collect());
 return true;
}
const COPY_MSG='Press Ctrl+C or long-press to copy.';
function showCopyFallback(text){
 const box=$('vcf-copy-fallback'),ta=$('vcf-copy-text'),msg=$('vcf-copy-msg');
 if(!box||!ta||!msg)return;
 box.hidden=false;
 ta.value=text;
 ta.focus();
 ta.select();
 try{ta.setSelectionRange(0,ta.value.length)}catch(err){}
 msg.textContent=COPY_MSG;
}
function copySummary(){
 const text=summaryText(collect());
 const clip=navigator.clipboard;
 if(!clip||typeof clip.writeText!=='function'){showCopyFallback(text);return}
 clip.writeText(text).then(()=>{
  const box=$('vcf-copy-fallback');if(box)box.hidden=true;
  const msg=$('vcf-copy-msg');if(msg)msg.textContent='';
 }).catch(()=>showCopyFallback(text));
}
function confirmIfDirty(msg){if(!dirty)return true;return window.confirm(msg)}
function suggestionFields(){
 return {name:val('sug_name'),type:val('sug_type'),manufacturer:val('sug_maker'),model:val('sug_model'),operator:val('sug_operator'),source_url:httpUrl(val('sug_url')),notes:clean(($('f-sug_notes')||{}).value,MAXLEN)};
}
function suggestionSummary(s){
 s=s||suggestionFields();
 const L=[];
 L.push('New vehicle suggestion (not added to the site until reviewed).');
 L.push('Name: '+(s.name||'(not given)'));
 L.push('Vehicle type: '+(s.type||'(not given)'));
 L.push('Manufacturer: '+(s.manufacturer||'(not given)'));
 L.push('Model: '+(s.model||'(not given)'));
 L.push('Operator / institution: '+(s.operator||'(not given)'));
 L.push('Source URL: '+(s.source_url||'(none, or not an http/https URL)'));
 if(s.notes)L.push('Notes: '+s.notes);
 L.push('','Nothing is sent unless you send this e-mail yourself. The vehicle is not added to the site until it is reviewed.');
 return L.join('\n');
}
function suggestionMailto(s){
 s=s||suggestionFields();
 const name=clean(s.name,80)||'vehicle';
 return capMailto('New vehicle suggestion: '+name,suggestionSummary(s));
}
function suggestionPayload(){
 return {form:'New vehicle suggestion',version:VERSION,note:'Draft suggestion from ResearchVessels.org. Not added to the site until reviewed. Nothing is sent unless you send the e-mail yourself.',
  created:new Date().toISOString(),vehicle:suggestionFields(),condition:collect()};
}
function downloadSuggestion(){
 const d=suggestionPayload(),blob=new Blob([JSON.stringify(d,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='vehicle-suggestion-'+slug(d.vehicle.name)+'-'+(new Date().toISOString().slice(0,10))+'.json';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
 clearLeave();
}
function syncSuggestToHeader(){
 const s=suggestionFields();
 setField('vname',s.name);setField('vclass',s.type);setField('operator',s.operator);setField('maker',s.manufacturer);setField('model',s.model);
}
function pickerEl(setNote){
 const P=window.RVP;
 const list=h('ul',{id:'vcf-find-list',class:'list-group vcf-find-list',role:'listbox','aria-label':'Matching vehicles',hidden:''});
 const inp=h('input',{class:'form-control',id:'vcf-find',type:'search',role:'combobox',name:'vcf-find',maxlength:'80',autocomplete:'off','aria-autocomplete':'list','aria-controls':'vcf-find-list','aria-expanded':'false','aria-haspopup':'listbox'});
 const status=h('div',{id:'vcf-find-status',class:'form-text',role:'status','aria-live':'polite'});
 const selected=h('div',{id:'vcf-selected',class:'small mt-2',hidden:''});
 const suggest=h('div',{id:'vcf-suggest',hidden:''});
 let active=-1,matches=[];
 function closeList(){list.hidden=true;inp.setAttribute('aria-expanded','false');inp.removeAttribute('aria-activedescendant');active=-1}
 function highlight(){
  [...list.children].forEach((li,i)=>{const on=i===active;li.setAttribute('aria-selected',on?'true':'false');if(on){inp.setAttribute('aria-activedescendant',li.id);li.scrollIntoView({block:'nearest'})}});
 }
 function hideSuggest(){sugCard.hidden=true;suggest.hidden=true}
 function showSuggest(){sugCard.hidden=false;suggest.hidden=false;refreshSuggest()}
 function selectPlat(p){
  if(!p)return;
  if(!confirmIfDirty('Switch to a different vehicle? Fields you have already filled will be replaced.'))return;
  closeList();
  status.textContent='';
  hideSuggest();
  fillFromId(p.platform_id,setNote,{reset:true});
  showSelected(p);
  preview(collect());
 }
 function showSelected(p){
  const name=clean(P.displayName(p),120);
  inp.value=name;
  const clr=h('button',{type:'button',class:'btn btn-sm btn-outline-secondary ms-2',id:'vcf-clear-vehicle'},'Clear vehicle');
  clr.addEventListener('click',()=>{
   if(!confirmIfDirty('Clear the selected vehicle? Fields you have already filled will be replaced.'))return;
   hideSuggest();
   withFill(()=>resetFormFields());setPlatformQuery(null);selected.hidden=true;selected.replaceChildren();inp.value='';setNote('');preview(collect());
  });
  const link=h('a',{href:P.detailHref(p.platform_id)},name);
  selected.replaceChildren('Selected: ',link,' ('+clean(p.platform_class,40)+')',clr);
  selected.hidden=false;
 }
 function renderList(q){
  matches=searchVehicles(q,12);active=matches.length?0:-1;
  list.replaceChildren();
  matches.forEach((p,i)=>{
   const id='vcf-opt-'+p.platform_id;
   const li=h('li',{id,class:'list-group-item list-group-item-action',role:'option','aria-selected':i===0?'true':'false','data-id':p.platform_id});
   li.append(h('span',{class:'fw-semibold d-block'},P.displayName(p)));
   const sub=[p.platform_class,p.manufacturer||p.model,P.operatorLabel(p)].filter(Boolean).map(x=>clean(x,80)).join(' · ');
   if(sub)li.append(h('span',{class:'small text-body-secondary d-block'},sub));
   li.addEventListener('mousedown',e=>{e.preventDefault();selectPlat(p)});
   list.append(li);
  });
  const n=matches.length;
  status.textContent=q.trim()?(n?n+' match'+(n===1?'':'es'):'No matching uncrewed vehicles'):'Type a name, class, manufacturer, operator or ID.';
  list.hidden=!q.trim()||n===0;
  inp.setAttribute('aria-expanded',list.hidden?'false':'true');
  if(list.hidden)inp.removeAttribute('aria-activedescendant');else highlight();
 }
 inp.addEventListener('input',()=>renderList(inp.value));
 inp.addEventListener('keydown',e=>{
  if(e.key==='Escape'){closeList();return}
  if(e.key==='ArrowDown'){e.preventDefault();if(list.hidden){renderList(inp.value);return}if(matches.length){active=Math.min(matches.length-1,active+1);highlight()}return}
  if(e.key==='ArrowUp'){e.preventDefault();if(matches.length){active=Math.max(0,active-1);highlight()}return}
  if(e.key==='Enter'){if(!list.hidden&&active>=0&&matches[active]){e.preventDefault();selectPlat(matches[active])}}
 });
 inp.addEventListener('blur',()=>setTimeout(closeList,120));
 const addBtn=h('button',{type:'button',class:'btn btn-outline-primary',id:'vcf-add-new'},'Add a vehicle not listed');
 addBtn.addEventListener('click',()=>{
  if(!confirmIfDirty('Start a blank suggestion? Fields you have already filled will be replaced.'))return;
  withFill(()=>resetFormFields());setPlatformQuery(null);closeList();inp.value='';selected.hidden=true;selected.replaceChildren();
  setNote('');showSuggest();preview(collect());$('f-sug_name').focus();
 });
 const browse=h('p',{class:'small mb-0 mt-2'},h('a',{href:'platforms.html?autonomy=uncrewed'},'Find a vehicle to pre-fill from'),' (open a platform and use its "Condition form" link).');
 const head=h('section',{class:'card mb-3 vcf-noprint',id:'vcf-start','aria-labelledby':'vcf-start-h'},h('div',{class:'card-body'},
  h('h2',{class:'h5 card-title',id:'vcf-start-h'},'Start from an existing vehicle'),
  h('p',{class:'small text-body-secondary'},'Search the uncrewed vehicles already on this site. Choosing one fills the form the same way as the Condition form link on that vehicle\'s page.'),
  h('div',{class:'row g-2 align-items-end'},
   h('div',{class:'col-12 col-md'},h('label',{class:'form-label small mb-1',for:'vcf-find'},'Find an uncrewed vehicle'),h('div',{class:'vcf-find-wrap position-relative'},inp,list),status),
   h('div',{class:'col-12 col-md-auto'},addBtn)),
  selected,browse));
 const sugHelp=h('p',{class:'small text-body-secondary'},'Nothing here is added to the site until it is reviewed. Nothing is sent unless you send the e-mail yourself. The condition checks below stay usable.');
 const sugRow=h('div',{class:'row g-2'});
 [['sug_name','Vehicle name',true],['sug_type','Vehicle type',false,'select'],['sug_maker','Manufacturer'],['sug_model','Model'],['sug_operator','Operator / institution'],['sug_url','Source URL for this information']].forEach(([id,label,,kind])=>{
  let opts;if(id==='sug_type')opts=vehicleClasses().concat([['other','Other']]);
  sugRow.append(field(id,label,kind||'text',opts));
 });
 sugRow.append(h('div',{class:'col-12'},h('label',{class:'form-label small mb-1',for:'f-sug_notes'},'Notes (optional)'),h('textarea',{class:'form-control form-control-sm',id:'f-sug_notes',name:'sug_notes',rows:'2',maxlength:String(MAXLEN)})));
 const srcPrev=h('p',{id:'vcf-sug-url-prev',class:'small mb-2',hidden:''});
 const mail=h('a',{class:'btn btn-outline-secondary',id:'vcf-suggest-mail',href:'mailto:'+CONTACT,'data-mail':'1'},'Send suggestion');
 const dl=h('button',{type:'button',class:'btn btn-outline-primary',id:'vcf-suggest-json'},'Download as file');
 function refreshSuggest(){
  syncSuggestToHeader();
  const s=suggestionFields();
  mail.setAttribute('href',suggestionMailto(s));
  srcPrev.replaceChildren();
  const u=s.source_url;
  if(u){srcPrev.append('Link (opens in a new tab): ',h('a',{href:u},u));srcPrev.hidden=false}else srcPrev.hidden=true;
 }
 dl.addEventListener('click',downloadSuggestion);
 mail.addEventListener('click',clearLeave);
 suggest.append(h('h2',{class:'h5 card-title',id:'vcf-sug-h'},'Add a vehicle not listed'),sugHelp,sugRow,srcPrev,
  h('div',{class:'d-flex flex-wrap gap-2 mt-2'},mail,dl),
  h('p',{class:'small text-body-secondary mt-2 mb-0'},'Send suggestion opens a draft in your own mail program addressed to '+CONTACT+'. Download as file saves a JSON file on your computer, the same way as Download as JSON on the condition form.'));
 const sugCard=h('section',{class:'card mb-3 vcf-noprint',id:'vcf-suggest-card','aria-labelledby':'vcf-sug-h',hidden:''},h('div',{class:'card-body'},suggest));
 suggest.addEventListener('input',()=>{markDirty();refreshSuggest()});
 suggest.addEventListener('change',()=>{markDirty();refreshSuggest()});
 return {head,sugCard,showSelected,refreshSuggest,hideSuggest,showSuggest};
}
function build(){
 const root=$('vcf-root');
 const note=h('div',{class:'alert alert-info small vcf-noprint',id:'vcf-note',role:'status',hidden:''});
 const setNote=m=>{if(m==null||m===''){note.replaceChildren();note.hidden=true;return}note.replaceChildren(...(Array.isArray(m)?m:[m]));note.hidden=false};
 const form=h('form',{id:'vcf-form',novalidate:'',autocomplete:'off'});
 form.addEventListener('submit',e=>e.preventDefault());
 const pick=pickerEl(setNote);
 const head=h('section',{class:'card mb-3 vcf-section','data-section':'header','aria-labelledby':'vs-header'},h('div',{class:'card-body'},h('h2',{class:'h5 card-title',id:'vs-header'},'1. Vehicle and inspection'),h('div',{class:'row g-2',id:'vcf-header-row'})));
 const hr=head.querySelector('#vcf-header-row');
 HEADER.forEach(([id,label,a,b])=>{const required=a===true;const type=b||(typeof a==='string'?a:'text');let opts;if(id==='vclass')opts=vehicleClasses().concat([['other','Other']]);if(id==='autonomy')opts=window.RV.AUTONOMY_LEVELS.map(x=>[x,x]);hr.append(field(id,label,type,opts,required))});
 form.append(h('p',{class:'small text-body-secondary mb-3',id:'vcf-req-note'},'* required'));
 form.append(head);
 SECTIONS.forEach((s,i)=>form.append(sectionEl(s,i)));
 form.append(sensorsEl());
 const so=h('section',{class:'card mb-3 vcf-section','data-section':'signoff','aria-labelledby':'vs-so'},h('div',{class:'card-body'},h('h2',{class:'h5 card-title',id:'vs-so'},(SECTIONS.length+3)+'. Sign-off'),
  h('div',{class:'row g-2'},field('so_name','Name and role of the person completing this form','text'),field('so_date','Date','date'),
   h('div',{class:'col-12'},h('label',{class:'form-label small mb-1',for:'f-so_comments'},'Comments and open items'),h('textarea',{class:'form-control form-control-sm',id:'f-so_comments',name:'so_comments',rows:'3',maxlength:String(MAXLEN)})))));
 form.append(so);
 const copyFallback=h('div',{id:'vcf-copy-fallback',hidden:''},
  h('textarea',{id:'vcf-copy-text',class:'form-control form-control-sm mt-2',readonly:true,rows:'8','aria-label':'Summary to copy'}),
  h('p',{id:'vcf-copy-msg',class:'small mb-0 mt-1'}));
 const prev=h('section',{class:'card mb-3 vcf-noprint','aria-labelledby':'vs-out'},h('div',{class:'card-body'},h('h2',{class:'h5 card-title',id:'vs-out'},'Summary and outputs'),h('div',{id:'vcf-preview',class:'mb-3',role:'status'}),
  h('p',{class:'small text-body-secondary'},'Nothing on this page is saved or sent automatically. These buttons only work on your own computer.'),
  h('div',{class:'d-flex flex-wrap gap-2'},
   h('button',{type:'button',class:'btn btn-primary',id:'vcf-print'},'Print or save as PDF'),
   h('button',{type:'button',class:'btn btn-outline-primary',id:'vcf-json'},'Download as JSON'),
   h('button',{type:'button',class:'btn btn-outline-secondary',id:'vcf-copy'},'Copy summary'),
   h('a',{class:'btn btn-outline-secondary',id:'vcf-mail',href:'mailto:'+CONTACT,'data-mail':'1'},'Open an e-mail draft to '+CONTACT),
   h('button',{type:'button',class:'btn btn-outline-danger',id:'vcf-reset'},'Clear the form')),
  copyFallback,
  h('p',{class:'small text-body-secondary mt-2 mb-0'},'The e-mail draft opens in your own mail program with a short summary. Attach the JSON file yourself if you want to send the full form. Sending is up to you.')));
 const printLines=h('div',{id:'vcf-print-lines',class:'vcf-print-only'});
 const printSign=h('section',{class:'vcf-print-sign','aria-hidden':'true'},
  h('h2',{class:'h5'},'Signature'),
  h('p',{class:'vcf-sign-label mb-0'},'Name'),h('div',{class:'vcf-sign-line'}),
  h('p',{class:'vcf-sign-label mb-0'},'Signature'),h('div',{class:'vcf-sign-line'}),
  h('p',{class:'vcf-sign-label mb-0'},'Date'),h('div',{class:'vcf-sign-line'}));
 form.append(prev,printLines,printSign);
 root.replaceChildren(pick.head,note,pick.sugCard,form);
 $('vcf-print').addEventListener('click',()=>window.print());
 $('vcf-json').addEventListener('click',download);
 $('vcf-copy').addEventListener('click',copySummary);
 $('vcf-mail').addEventListener('click',clearLeave);
 $('vcf-reset').addEventListener('click',()=>{if(confirm('Clear everything on this form?')){withFill(()=>resetFormFields());setPlatformQuery(null);const sel=$('vcf-selected');if(sel){sel.hidden=true;sel.replaceChildren()}const fb=$('vcf-copy-fallback');if(fb)fb.hidden=true;const cm=$('vcf-copy-msg');if(cm)cm.textContent='';setNote('');preview(collect())}});
 form.addEventListener('input',()=>{markDirty();changed()});form.addEventListener('change',()=>{markDirty();changed()});
 window.addEventListener('beforeunload',e=>{if(!isDirty())return;e.preventDefault();e.returnValue=''});
 prefill(setNote);preview(collect());
 const pid=$('vcf-form').getAttribute('data-platform');
 if(pid){const p=window.RVP.find(pid);if(p)pick.showSelected(p)}
}
window.RV_VCF={SECTIONS,HEADER,collect,summaryText,mailtoHref,build,searchVehicles,uncrewedForVcf,fillFromId,applyPlatform,applyImported,crewedVehicle,httpUrl,suggestionMailto,suggestionSummary,suggestionPayload,suggestionFields,isDirty};
document.addEventListener('DOMContentLoaded',build);
})();
