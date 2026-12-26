/* Fillable vessel specification PDF. Runs in the browser.
   pdf-lib is loaded from a pinned CDN URL with SRI on first click.
   Fields are the union of published spec keys (data/vessel_specs.json and
   the curated overlay, including new_field entries) plus the 24 catalog
   keys in data/schema/vessel_spec_fields.json. Labels match the vessel
   page. Values go through text nodes and AcroForm APIs, not HTML injection.
   If a sourced field or overlay entry sets needs_operator_confirmation,
   the PDF highlights that field, prints alternate values, and adds a
   <key>__confirmed checkbox. Absent flags are a no-op. */
(function(){
'use strict';
const FORM_VERSION='rv-spec-2';
const CONTACT='ships@oceandata.org';
const PDF_LIB_URL='https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
const PDF_LIB_SRI='sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI';
const PAGE_W=612,PAGE_H=792,MARGIN=48;
const LABEL='Download fillable spec form (PDF)';
const DASH=/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g;
/* Labels copied from assets/vessel_specs_view.js CORE_LABEL and
   tools/build_vessel_pages.py SPEC_LABELS. Do not invent new wording. */
const CORE_LABEL={
 loa_m:'Length overall',lwl_m:'Length on the waterline',length_m:'Length',beam_m:'Beam',
 draft_amidships_m:'Draft amidships',draft_max_m:'Maximum draft',draft_m:'Draft',
 hull_depth_m:'Hull depth',depth_to_main_deck_m:'Depth to main deck',freeboard_m:'Freeboard',
 side_rail_m:'Side rail',lab_main_m2:'Main lab',lab_wet_m2:'Wet lab',lab_additional_m2:'Additional labs',
 lab_library_m2:'Library, conference, and lounge',lab_temperature_controlled_m2:'Temperature controlled lab',
 lab_space_m2:'Lab space',science_storage_m2:'Science storage',hazmat_storage_m2:'Science hazmat area',
 hazmat_storage_m3:'Science hazmat volume',aft_deck_m2:'Aft deck',work_deck_m2:'Work deck',
 ctd_staging_hangar_m2:'CTD staging and hangar',gross_tonnage_itc:'Gross tonnage (ITC)',
 displacement_t:'Full-load displacement',displacement_tons:'Displacement',
 max_science_load_t:'Maximum scientific load',speed_cruise_kn:'Cruise speed',
 speed_max_kn:'Maximum speed',speed_emergency_kn:'Emergency speed',speed_kn:'Speed',
 range_km:'Range',endurance_days:'Endurance',endurance_limited_by:'Endurance limited by',
 fuel_capacity_l:'Fuel capacity',fuel_consumption_l_per_day:'Fuel consumption',
 bow_thruster_type:'Bow thruster',bow_thruster_hp:'Bow thruster horsepower',
 propulsion_type:'Propulsion',propulsion_hp:'Propulsion horsepower',
 urn_below_ices_209:'Underwater noise below ICES 209',ice_class:'Ice class',
 dp_class:'Dynamic positioning',science_berths:'Science berths',
 science_marine_tech_berths:'Science and marine technician berths',crew_berths:'Crew berths',
 crew_count:'Crew',mobility_impaired:'Mobility-impaired berthing',berthing_van:'Berthing van',
 total_berths:'Total berths',scientists_max:'Scientists (maximum complement)',
 officers_commissioned:'Commissioned officers',officers_licensed_deck:'Licensed deck officers',
 engineers_licensed:'Licensed engineers',engineers_unlicensed:'Unlicensed engineers',
 complement_deck:'Deck department',complement_survey:'Survey complement',
 complement_stewards:'Stewards',complement_electronic_technicians:'Electronic technicians',
 complement_medical_officer:'Medical officer',staterooms_single:'Single staterooms',
 staterooms_double:'Double staterooms',staterooms_other:'Other staterooms',
 van_locations_20ft:'20 ft van locations',stern_ramp:'Stern ramp',
 removable_bulwarks:'Removable bulwarks',hull_number:'Hull number',call_sign:'Call sign',
 builder:'Builder',designer:'Designer',launched:'Launched',delivered:'Delivered',
 commissioned:'Commissioned',hull_description:'Hull description',ship_type:'Ship type',
 area_of_operations:'Area of operations',home_port:'Home port'
};
/* Types and units from data/schema/Vessel_Specs_2026-12.md. Help is the
   schema definition, shortened for the form. */
const CORE_SPEC={
 loa_m:{type:'number',unit:'m',help:'Length overall.'},
 lwl_m:{type:'number',unit:'m',help:'Length on the waterline.'},
 length_m:{type:'number',unit:'m',help:'Length when the source does not say overall or waterline.'},
 beam_m:{type:'number',unit:'m',help:'Beam. Some sheets call this breadth (moulded).'},
 draft_amidships_m:{type:'number',unit:'m',help:'Draft at amidships.'},
 draft_max_m:{type:'number',unit:'m',help:'Maximum draft.'},
 draft_m:{type:'number',unit:'m',help:'Draft with no amidships or maximum label.'},
 hull_depth_m:{type:'number',unit:'m',help:'Hull depth at amidships.'},
 depth_to_main_deck_m:{type:'number',unit:'m',help:'Depth to the main deck. Not hull depth.'},
 freeboard_m:{type:'number',unit:'m',help:'Freeboard.'},
 side_rail_m:{type:'number',unit:'m',help:'Side rail length.'},
 lab_main_m2:{type:'number',unit:'m2',help:'Main lab.'},
 lab_wet_m2:{type:'number',unit:'m2',help:'Wet lab.'},
 lab_additional_m2:{type:'number',unit:'m2',help:'Additional labs, one figure.'},
 lab_library_m2:{type:'number',unit:'m2',help:'Library, conference room, and lounge.'},
 lab_temperature_controlled_m2:{type:'number',unit:'m2',help:'Temperature controlled lab. Keep fridge and freezer parts separate when the sheet splits them.'},
 lab_space_m2:{type:'number',unit:'m2',help:'Single lab-space figure. Not a sum of the later lab rows.'},
 science_storage_m2:{type:'number',unit:'m2',help:'Science storage.'},
 hazmat_storage_m2:{type:'number',unit:'m2',help:'Science hazmat area when the cell gives an area.'},
 hazmat_storage_m3:{type:'number',unit:'m3',help:'Science hazmat volume when the cell gives a volume.'},
 aft_deck_m2:{type:'number',unit:'m2',help:'Aft deck area.'},
 work_deck_m2:{type:'number',unit:'m2',help:'Work deck area. Not the same label as aft deck.'},
 ctd_staging_hangar_m2:{type:'number',unit:'m2',help:'CTD staging and hangar, one row.'},
 gross_tonnage_itc:{type:'number',unit:null,help:'ITC gross tonnage. Not a weight.'},
 displacement_t:{type:'number',unit:'t',help:'Full-load displacement.'},
 displacement_tons:{type:'number',unit:'tons',help:'Displacement whose ton convention is not stated. Not converted.'},
 max_science_load_t:{type:'number',unit:'t',help:'Maximum scientific load.'},
 speed_cruise_kn:{type:'number',unit:'kn',help:'Cruise or cruising speed.'},
 speed_max_kn:{type:'number',unit:'kn',help:'Maximum speed.'},
 speed_emergency_kn:{type:'number',unit:'kn',help:'Emergency speed.'},
 speed_kn:{type:'number',unit:'kn',help:'Speed with no cruise, max, or emergency label.'},
 range_km:{type:'number',unit:'km',help:'Range. Note the speed if the figure was quoted at a named speed.'},
 endurance_days:{type:'number',unit:'day',help:'Endurance.'},
 endurance_limited_by:{type:'text',unit:null,help:'What the source says limits endurance, such as food or fuel.'},
 fuel_capacity_l:{type:'number',unit:'L',help:'Fuel capacity in litres. Distinct from fuel capacity in cubic metres.'},
 fuel_consumption_l_per_day:{type:'number',unit:'L/day',help:'Average estimated fuel consumption.'},
 bow_thruster_type:{type:'text',unit:null,help:'Bow thruster type.'},
 bow_thruster_hp:{type:'number',unit:'hp',help:'Bow thruster horsepower, only when one figure is printed.'},
 propulsion_type:{type:'text',unit:null,help:'Main propulsion type.'},
 propulsion_hp:{type:'number',unit:'hp',help:'Main propulsion horsepower. A 2 x figure stays as text and is not multiplied.'},
 urn_below_ices_209:{type:'text',unit:null,help:'Whether underwater radiated noise is below ICES 209. yes, no, or TBD as printed.'},
 ice_class:{type:'text',unit:null,help:'Ice class as printed.'},
 dp_class:{type:'text',unit:null,help:'Dynamic positioning certification as printed, such as DP-0.'},
 science_berths:{type:'number',unit:'berth',help:'Science berths, only when the source uses that label.'},
 science_marine_tech_berths:{type:'number',unit:'berth',help:'Science plus marine technicians, one count.'},
 crew_berths:{type:'number',unit:'berth',help:'Crew figure printed under Berths.'},
 crew_count:{type:'number',unit:'person',help:'Total crew headcount.'},
 mobility_impaired:{type:'text',unit:null,help:'Mobility-impaired accessible berthing, as printed.'},
 berthing_van:{type:'text',unit:null,help:'Berthing van option, as printed.'},
 total_berths:{type:'number',unit:'berth',help:'Total berths.'},
 scientists_max:{type:'number',unit:'person',help:'Scientists on the maximum complement. Not science berths.'},
 officers_commissioned:{type:'number',unit:'person',help:'Commissioned officers, or officers and mates when that is the label.'},
 officers_licensed_deck:{type:'number',unit:'person',help:'Licensed deck officers.'},
 engineers_licensed:{type:'number',unit:'person',help:'Licensed engineers.'},
 engineers_unlicensed:{type:'number',unit:'person',help:'Unlicensed engineers.'},
 complement_deck:{type:'number',unit:'person',help:'Deck department on the maximum complement.'},
 complement_survey:{type:'number',unit:'person',help:'Survey billet on that complement.'},
 complement_stewards:{type:'number',unit:'person',help:'Stewards on that complement.'},
 complement_electronic_technicians:{type:'number',unit:'person',help:'Electronic technicians on that complement.'},
 complement_medical_officer:{type:'number',unit:'person',help:'Medical officer count.'},
 staterooms_single:{type:'number',unit:'room',help:'Single staterooms.'},
 staterooms_double:{type:'number',unit:'room',help:'Double staterooms.'},
 staterooms_other:{type:'text',unit:null,help:'Other staterooms as printed.'},
 van_locations_20ft:{type:'number',unit:'location',help:'20 ft van locations.'},
 stern_ramp:{type:'text',unit:null,help:'Stern ramp as printed (yes or no). Not a yes/no catalog field.'},
 removable_bulwarks:{type:'text',unit:null,help:'Removable bulwarks as printed, such as 100% or partial.'},
 hull_number:{type:'text',unit:null,help:'Hull number.'},
 call_sign:{type:'text',unit:null,help:'Call sign or call letters.'},
 builder:{type:'text',unit:null,help:'Builder.'},
 designer:{type:'text',unit:null,help:'Designer.'},
 launched:{type:'text',unit:null,help:'Launch date as printed.'},
 delivered:{type:'text',unit:null,help:'Delivery date as printed.'},
 commissioned:{type:'text',unit:null,help:'Commission date as printed.'},
 hull_description:{type:'text',unit:null,help:'Hull description, such as welded steel.'},
 ship_type:{type:'text',unit:null,help:'Classification or type of ship.'},
 area_of_operations:{type:'text',unit:null,help:'Regular area of operations. Distinct from normal operating area.'},
 home_port:{type:'text',unit:null,help:'Home port as printed on the spec sheet.'}
};
const FORM_GROUPS=[
 {id:'identity',label:'Identity and construction',keys:['hull_number','call_sign','builder','designer','launched','delivered','commissioned','hull_description','ship_type','home_port']},
 {id:'dimensions',label:'Dimensions',keys:['loa_m','lwl_m','length_m','beam_m','draft_amidships_m','draft_max_m','draft_m','hull_depth_m','depth_to_main_deck_m','freeboard_m','side_rail_m']},
 {id:'tonnage',label:'Tonnage and displacement',keys:['gross_tonnage_itc','displacement_t','displacement_tons','max_science_load_t']},
 {id:'laboratories',label:'Laboratories and decks',keys:['lab_main_m2','lab_wet_m2','lab_additional_m2','lab_library_m2','lab_temperature_controlled_m2','lab_space_m2','science_storage_m2','hazmat_storage_m2','hazmat_storage_m3','aft_deck_m2','work_deck_m2','ctd_staging_hangar_m2']},
 {id:'speed',label:'Speed, range, and endurance',keys:['speed_cruise_kn','speed_max_kn','speed_emergency_kn','speed_kn','range_km','endurance_days','endurance_limited_by']},
 {id:'tanks_and_power',label:'Tanks, propulsion, and power',keys:['fuel_capacity_l','fuel_capacity_m3','fuel_consumption_l_per_day','fresh_water_capacity_m3','bow_thruster_type','bow_thruster_hp','propulsion_type','propulsion_hp','installed_power_kw']},
 {id:'classification',label:'Classification and ice',keys:['class_society','class_notation','official_registry_number','ice_class','ice_class_system']},
 {id:'dynamic_positioning',label:'Dynamic positioning',keys:['dp_class','dp_imo_class','dp_notation']},
 {id:'acoustics',label:'Acoustics',keys:['urn_below_ices_209','noise_standard']},
 {id:'science_support',label:'Science support',keys:['has_moon_pool','moon_pool_length_m','moon_pool_width_m','supports_rov','supports_auv','supports_hov','capability_tags','van_locations_20ft','stern_ramp','removable_bulwarks']},
 {id:'berthing',label:'Berthing',keys:['science_berths','science_marine_tech_berths','crew_berths','crew_count','total_berths','scientists_max','persons_on_board_max','mobility_impaired','berthing_van']},
 {id:'complement',label:'Complement and staterooms',keys:['officers_commissioned','officers_licensed_deck','engineers_licensed','engineers_unlicensed','complement_deck','complement_survey','complement_stewards','complement_electronic_technicians','complement_medical_officer','staterooms_single','staterooms_double','staterooms_other']},
 {id:'lifting_gear',label:'Lifting gear',keys:['lifting_gear']},
 {id:'winches',label:'Winches',keys:['winches']},
 {id:'helideck',label:'Helideck',keys:['has_helideck','helideck_d_value_m','helicopter_hangar_capacity']},
 {id:'operating_area',label:'Operating area',keys:['area_of_operations','normal_operating_area']}
];

function siteRoot(){
 const app=[...document.querySelectorAll('script[src]')].find(s=>/assets\/app\.js$/.test(s.getAttribute('src')||''));
 if(app){
  const src=app.getAttribute('src')||'';
  return src.slice(0,src.length-'assets/app.js'.length);
 }
 return /\/vessels\//.test(location.pathname||'')?'/':'';
}
function loadScript(src,integrity){
 return new Promise((res,rej)=>{
  const abs=(()=>{try{return new URL(src,location.href).href}catch(err){return src}})();
  const found=[...document.scripts].some(s=>(s.src||'')===abs);
  if(found){
   if(/pdf-lib/.test(src)&&window.PDFLib)return res();
   if(/vessel_spec_fields\.js$/.test(src)&&window.RV_VESSEL_SPEC_FIELDS)return res();
   if(/specform\.js$/.test(src)&&window.RV_SPECFORM)return res();
  }
  const s=document.createElement('script');
  s.src=src;
  if(integrity){s.integrity=integrity;s.crossOrigin='anonymous'}
  s.addEventListener('load',()=>res());
  s.addEventListener('error',()=>rej(new Error('Failed to load '+src)));
  document.head.appendChild(s);
 });
}
function setStatus(msg){
 let el=document.getElementById('rv-specform-status');
 if(!el){
  const btn=document.getElementById('rv-specform-download')||document.getElementById('rv-specform-blank');
  if(!btn||!btn.parentNode)return;
  el=document.createElement('p');
  el.id='rv-specform-status';
  el.className='small text-body-secondary mt-2 mb-0';
  el.setAttribute('role','status');
  btn.after(el);
 }
 el.textContent=msg==null?'':String(msg);
}
function catalog(){return window.RV_VESSEL_SPEC_FIELDS||{fields:{},groups:[],enums:{}}}
function formCatalog(extras){
 const cat=catalog();
 const fields={};
 Object.keys(CORE_SPEC).forEach(key=>{
  const spec=CORE_SPEC[key]||{};
  fields[key]={
   label:CORE_LABEL[key]||key.replace(/_/g,' '),
   type:spec.type||'text',
   unit:spec.unit==null?null:spec.unit,
   help:spec.help||''
  };
 });
 Object.keys(cat.fields||{}).forEach(key=>{fields[key]=cat.fields[key]});
 const groups=FORM_GROUPS.map(g=>({id:g.id,label:g.label,keys:(g.keys||[]).slice()}));
 const grouped=new Set();
 groups.forEach(g=>(g.keys||[]).forEach(key=>grouped.add(key)));
 function addKey(key,src){
  if(!key||grouped.has(key))return;
  const unit=src&&typeof src==='object'&&!Array.isArray(src)&&(src.unit!=null)?src.unit:null;
  if(!own(fields,key)){
   fields[key]={label:CORE_LABEL[key]||key.replace(/_/g,' '),type:'text',unit:unit,help:''};
  }
  grouped.add(key);
  let other=groups.find(g=>g.id==='other');
  if(!other){other={id:'other',label:'Other specifications',keys:[]};groups.push(other)}
  other.keys.push(key);
 }
 (Array.isArray(extras)?extras:[extras]).forEach(src=>{
  if(!src||typeof src!=='object'||Array.isArray(src))return;
  Object.keys(src).forEach(key=>addKey(key,src[key]));
 });
 return {fields,groups,enums:cat.enums||{}};
}
function own(o,k){return o!=null&&typeof o==='object'&&Object.prototype.hasOwnProperty.call(o,k)}
function isSourced(field){return field!=null&&typeof field==='object'&&!Array.isArray(field)&&own(field,'value')}
function fieldValue(field){return isSourced(field)?field.value:field}
function hasValue(field){
 if(window.RV_SPECS&&typeof RV_SPECS.fieldHasValue==='function'&&isSourced(field))return RV_SPECS.fieldHasValue(field);
 if(field==null)return false;
 const v=fieldValue(field);
 if(typeof v==='boolean')return true;
 if(typeof v==='number'&&isFinite(v))return true;
 if(typeof v==='string'&&v.trim())return true;
 if(Array.isArray(v)&&v.length)return true;
 if(isSourced(field)){
  const pub=field.published||{};
  return !!(pub.text&&String(pub.text).trim())||!!(field.published_text&&String(field.published_text).trim());
 }
 return false;
}
function pdfText(v,n){
 let s=String(v==null?'':v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,' ');
 s=s.replace(DASH,'-').replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"');
 s=s.replace(/[^\x09\x0a\x0d\x20-\x7e]/g,'?');
 if(n)s=s.slice(0,n);
 return s;
}
function numText(v){
 if(typeof v==='boolean'||v==null)return '';
 if(typeof v==='number'&&isFinite(v))return Math.floor(v)===v?String(v):String(v);
 return String(v);
}
function tagFieldName(key,value){return key+'.'+value}
function notesFieldName(id){return 'notes.'+id}
function schemaKeys(cat){
 const form=cat&&cat.fields&&cat.groups?cat:formCatalog();
 const keys=[],seen=new Set();
 (form.groups||[]).forEach(group=>{(group.keys||[]).forEach(key=>{
  if(seen.has(key))return;
  seen.add(key);
  keys.push(key);
 })});
 Object.keys(form.fields||{}).forEach(key=>{if(!seen.has(key))keys.push(key)});
 return keys;
}
function enumItems(cat,name){return ((cat||catalog()).enums||{})[name]||[]}
function slug(s){
 const t=pdfText(s,60).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
 return t||'vessel';
}
function normalizeFields(raw,cat){
 const out={};
 const specs=(cat||catalog()).fields||{};
 Object.keys(specs).forEach(key=>{
  if(!raw||!own(raw,key))return;
  const field=raw[key],spec=specs[key]||{};
  if(!hasValue(field))return;
  let v=fieldValue(field);
  if((v==null||v==='')&&isSourced(field)){
   const pub=String((field.published||{}).text||field.published_text||'').trim();
   if(spec.type!=='boolean'&&spec.type!=='tags'&&spec.type!=='array')v=pub;
  }
  if(spec.type==='tags'){
   v=Array.isArray(v)?v.map(x=>String(x)).filter(Boolean):[];
   if(!v.length)return;
  }else if(spec.type==='array'){
   if(!Array.isArray(v)||!v.length)return;
  }else if(spec.type==='boolean'){
   if(v!==true&&v!==false)return;
  }else if(v!=null&&typeof v==='object'){
   try{v=JSON.stringify(v)}catch(err){return}
   if(!v||v==='{}'||v==='[]')return;
  }else if(v==null||v==='')return;
  out[key]=v;
 });
 return out;
}
function confirmFieldName(key){return key+'__confirmed'}
function flagTrue(v){return v===true||v==='true'||v===1}
function altSource(item){
 if(!item||typeof item!=='object')return '';
 const s=item.source||item.source_url||item.source_name;
 if(s==null)return '';
 const t=String(s).trim();
 if(!t||/^\s*(javascript|data|vbscript):/i.test(t))return '';
 if(/^https?:\/\//i.test(t))return pdfText(t);
 return pdfText(t,80);
}
function normalizeAlternates(raw){
 const list=Array.isArray(raw)?raw:(raw&&typeof raw==='object'&&(own(raw,'value')||own(raw,'unit')||own(raw,'source')||own(raw,'source_url'))?[raw]:[]);
 const out=[];
 list.forEach(item=>{
  if(item==null)return;
  if(typeof item!=='object'){
   const t=pdfText(item,40);
   if(t)out.push({value:t,unit:'',source:''});
   return;
  }
  let value='';
  if(typeof item.value==='boolean')value=item.value?'yes':'no';
  else if(typeof item.value==='number'&&isFinite(item.value))value=numText(item.value);
  else if(item.value!=null)value=pdfText(item.value,40);
  const unit=item.unit==null?'':pdfText(item.unit,12);
  const source=altSource(item);
  const published=item.published_text==null?(item.published==null?'':pdfText(item.published,80)):pdfText(item.published_text,80);
  if(value===''&&unit===''&&source===''&&published==='')return;
  out.push({value,unit,source,published});
 });
 return out;
}
function confirmationFor(field){
 if(field==null||typeof field!=='object'||Array.isArray(field))return null;
 if(!flagTrue(field.needs_operator_confirmation))return null;
 return {needs:true,alternates:normalizeAlternates(field.alternates)};
}
function overlayFieldsFor(id){
 const C=window.RV_SPECS_CURATED;
 if(!id||!C||!C.vessels||!own(C.vessels,id))return {};
 const f=C.vessels[id].fields;
 return f&&typeof f==='object'&&!Array.isArray(f)?f:{};
}
function confirmationMap(fields,overlay,extra){
 const out={};
 function take(src){
  Object.keys(src||{}).forEach(key=>{
   const info=confirmationFor(src[key]);
   if(info)out[key]=info;
  });
 }
 take(fields);
 take(overlay);
 Object.keys(extra||{}).forEach(key=>{
  const info=extra[key];
  if(!info)return;
  if(info===true||flagTrue(info.needs)||flagTrue(info.needs_operator_confirmation)){
   out[key]={needs:true,alternates:normalizeAlternates(info.alternates)};
  }else{
   const fromField=confirmationFor(info);
   if(fromField)out[key]=fromField;
  }
 });
 return out;
}
function blankContext(){
 return {vessel_id:'',vessel_name:'',fields:{},confirm:{},blank:true,nameEditable:true};
}
function contextFromParsed(parsed){
 const src=parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:{};
 const id=pdfText(src.vessel_id||'',40);
 const fields=src.fields&&typeof src.fields==='object'&&!Array.isArray(src.fields)?src.fields:{};
 const confirm=src.confirm&&typeof src.confirm==='object'&&!Array.isArray(src.confirm)?src.confirm:{};
 return {
  vessel_id:id,
  vessel_name:pdfText(src.vessel_name||'',120),
  fields:fields,
  confirm:confirm,
  blank:false,
  nameEditable:false
 };
}
function contextFromSpecs(id){
 const rec=(window.RV&&RV.byId)?RV.byId()[id]:null;
 const fields=(window.RV_SPECS&&typeof RV_SPECS.specsFor==='function')?(RV_SPECS.specsFor(id)||{}):{};
 return {
  vessel_id:pdfText(id,40),
  vessel_name:pdfText(rec&&rec.name||'',120),
  fields:fields,
  confirm:confirmationMap(fields,overlayFieldsFor(id),{}),
  blank:false,
  nameEditable:false
 };
}
function parsePrefillFromHtml(html){
 const s=String(html||'');
 let i=s.indexOf('id="rv-specform-prefill"');
 if(i<0)i=s.indexOf("id='rv-specform-prefill'");
 if(i<0)throw new Error('That vessel page has no prefill data.');
 const gt=s.indexOf('>',i);
 if(gt<0)throw new Error('That vessel page has no prefill data.');
 const end=s.indexOf('</script>',gt);
 if(end<0)throw new Error('That vessel page has no prefill data.');
 let parsed={};
 try{parsed=JSON.parse(s.slice(gt+1,end).trim()||'{}')}catch(err){throw new Error('Prefill JSON could not be read.')}
 return parsed;
}
function vesselPageHref(id){
 const raw=id==null?'':String(id);
 if((window.RV&&typeof RV.vesselHref==='function'))return RV.vesselHref(raw);
 return '/vessels/'+encodeURIComponent(raw)+'.html';
}
async function contextFromVesselPage(id){
 const want=pdfText(id||'',40);
 if(!want)throw new Error('Pick a vessel first.');
 const href=vesselPageHref(want);
 const url=(()=>{try{return new URL(href,location.href).href}catch(err){return href}})();
 const res=await fetch(url,{credentials:'same-origin'});
 if(!res.ok)throw new Error('That vessel page could not be loaded.');
 const parsed=parsePrefillFromHtml(await res.text());
 const ctx=contextFromParsed(parsed);
 if(ctx.vessel_id!==want)throw new Error('Prefill vessel id does not match the selected vessel.');
 return ctx;
}
function pageContext(){
 const jsonEl=document.getElementById('rv-specform-prefill');
 if(jsonEl){
  let parsed={};
  try{parsed=JSON.parse(jsonEl.textContent||'{}')}catch(err){parsed={}}
  return contextFromParsed(parsed);
 }
 const blank=!!document.getElementById('rv-specform-blank')&&!document.getElementById('rv-specform-download');
 if(blank)return blankContext();
 const id=(window.RV&&RV.qs)?(RV.qs('id')||''):'';
 return contextFromSpecs(id);
}
function hexHash(buf){
 return [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
function fnv1a(str){
 let h=2166136261;
 for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)}
 return ('00000000'+(h>>>0).toString(16)).slice(-8);
}
async function prefillHash(map){
 const keys=Object.keys(map).sort();
 const stable={};
 keys.forEach(k=>{
  const v=map[k];
  stable[k]=Array.isArray(v)&&v.every(x=>typeof x==='string')?v.slice().sort():v;
 });
 const text=JSON.stringify(stable);
 if(window.crypto&&crypto.subtle){
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return hexHash(buf);
 }
 return fnv1a(text);
}
function wrap(text,font,size,maxW){
 const words=String(text||'').split(/\s+/).filter(Boolean);
 const lines=[];
 let line='';
 words.forEach(w=>{
  const trial=line?line+' '+w:w;
  if(font.widthOfTextAtSize(trial,size)<=maxW)line=trial;
  else{
   if(line)lines.push(line);
   if(font.widthOfTextAtSize(w,size)<=maxW)line=w;
   else{
    let chunk='';
    for(const ch of w){
     const t=chunk+ch;
     if(font.widthOfTextAtSize(t,size)<=maxW)chunk=t;
     else{if(chunk)lines.push(chunk);chunk=ch}
    }
    line=chunk;
   }
  }
 });
 if(line)lines.push(line);
 return lines.length?lines:[''];
}

async function loadDeps(){
 const jobs=[];
 if(!window.PDFLib)jobs.push(loadScript(PDF_LIB_URL,PDF_LIB_SRI));
 if(!window.RV_VESSEL_SPEC_FIELDS)jobs.push(loadScript(siteRoot()+'data/vessel_spec_fields.js'));
 await Promise.all(jobs);
 if(!window.PDFLib)throw new Error('pdf-lib did not load');
 if(!window.RV_VESSEL_SPEC_FIELDS)throw new Error('spec field catalog did not load');
}

function filename(ctx){
 if(ctx.blank||!ctx.vessel_id)return 'rv-spec-blank.pdf';
 return 'rv-spec-'+slug(ctx.vessel_id)+'-'+slug(ctx.vessel_name||ctx.vessel_id)+'.pdf';
}

async function buildPdf(ctx){
 await loadDeps();
 const cat=formCatalog([ctx.fields,ctx.confirm,overlayFieldsFor(ctx.vessel_id)]);
 const fields=normalizeFields(ctx.fields||{},cat);
 const confirm=confirmationMap(ctx.fields||{},overlayFieldsFor(ctx.vessel_id),ctx.confirm);
 const count=Object.keys(fields).length;
 const hash=await prefillHash(fields);
 const generated=new Date().toISOString();
 const P=window.PDFLib;
 const doc=await P.PDFDocument.create();
 doc.setTitle(pdfText((ctx.vessel_name?ctx.vessel_name+' - ':'')+'Vessel specification form',120));
 doc.setAuthor('ResearchVessels.org');
 doc.setSubject('Fillable vessel specification form. Email the saved PDF to '+CONTACT+'.');
 doc.setCreator('ResearchVessels.org '+FORM_VERSION);
 doc.setProducer('ResearchVessels.org');
 doc.setCreationDate(new Date());
 const font=await doc.embedFont(P.StandardFonts.Helvetica);
 const fontB=await doc.embedFont(P.StandardFonts.HelveticaBold);
 const form=doc.getForm();
 const black=P.rgb(0,0,0);
 const gray=P.rgb(0.25,0.25,0.25);
 const pages=[];
 function addPage(){
  const page=doc.addPage([PAGE_W,PAGE_H]);
  pages.push(page);
  return page;
 }
 function footer(page){
  const t=pdfText('Form '+FORM_VERSION+'. Email the saved PDF to '+CONTACT+'. Nothing is published until reviewed.');
  page.drawText(t,{x:MARGIN,y:28,size:8,font,color:gray});
 }
 function drawLines(page,y,lines,opts){
  const size=opts.size||10,leading=opts.leading||12,use=opts.bold?fontB:font,col=opts.color||black;
  lines.forEach(line=>{
   page.drawText(line,{x:opts.x||MARGIN,y,size,font:use,color:col});
   y-=leading;
  });
  return y;
 }
 const widget={borderWidth:1,borderColor:black,backgroundColor:P.rgb(1,1,1),textColor:black};
 function frame(page,box){
  page.drawRectangle({x:box.x,y:box.y,width:box.w,height:box.h,borderColor:black,borderWidth:0.8,color:P.rgb(1,1,1)});
 }
 function textField(name,page,box,value,opt){
  const f=form.createTextField(name);
  if(opt&&opt.multiline)f.enableMultiline();
  frame(page,box);
  f.addToPage(page,{x:box.x,y:box.y,width:box.w,height:box.h,...widget});
  try{f.setFontSize(opt&&opt.size?opt.size:9)}catch(err){}
  if(value!=null&&value!==''){
   const shown=pdfText(value,opt&&opt.max?opt.max:4000);
   f.setText(shown);
   const size=opt&&opt.size?opt.size:9;
   if(!opt||!opt.multiline){
    page.drawText(shown.slice(0,80),{x:box.x+3,y:box.y+4,size,font,color:black,maxWidth:box.w-6});
   }else{
    wrap(shown,font,size,box.w-8).slice(0,Math.max(1,Math.floor(box.h/11))).forEach((line,i)=>{
     page.drawText(line,{x:box.x+3,y:box.y+box.h-12-i*11,size,font,color:black});
    });
   }
  }
  if(opt&&opt.readOnly)f.enableReadOnly();
  return f;
 }
 function dropdown(name,page,box,options,selected,readOnly){
  const f=form.createDropdown(name);
  const opts=options.map(o=>{
   if(o&&typeof o==='object')return {value:pdfText(o.value,80),display:pdfText(o.display!=null?o.display:o.value,80)};
   const v=pdfText(o,80);
   return {value:v,display:v};
  }).filter(o=>o.value!=='');
  if(opts.length)f.addOptions(opts);
  frame(page,box);
  f.addToPage(page,{x:box.x,y:box.y,width:box.w,height:box.h,...widget});
  try{f.setFontSize(9)}catch(err){}
  const want=selected==null||selected===''?'':pdfText(selected,80);
  if(want&&opts.some(o=>o.value===want)){
   f.select(want);
   const shown=(opts.find(o=>o.value===want)||{}).display||want;
   page.drawText(shown,{x:box.x+3,y:box.y+4,size:9,font,color:black,maxWidth:box.w-6});
  }
  if(readOnly)f.enableReadOnly();
  return f;
 }
 function checkbox(name,page,box,checked){
  const f=form.createCheckBox(name);
  frame(page,box);
  f.addToPage(page,{x:box.x,y:box.y,width:box.w,height:box.h,...widget});
  if(checked){
   f.check();
   page.drawText('X',{x:box.x+2,y:box.y+2,size:9,font:fontB,color:black});
  }
  return f;
 }

 /* ----- Cover ----- */
 let page=addPage();
 let y=PAGE_H-MARGIN;
 y=drawLines(page,y,['Vessel specification form'],{size:18,leading:22,bold:true});
 y=drawLines(page,y,['ResearchVessels.org'],{size:11,leading:16,color:gray});
 y-=8;
 const coverName=ctx.blank?'(not listed yet)':(ctx.vessel_name||'(name not on file)');
 y=drawLines(page,y,[pdfText(coverName,80)],{size:14,leading:18,bold:true});
 y-=6;
 const metaX=MARGIN+150,fieldW=318,fieldH=16;
 page.drawText('Vessel ID',{x:MARGIN,y:y+3,size:9,font:fontB,color:black});
 textField('vessel_id',page,{x:metaX,y:y,w:fieldW,h:fieldH},ctx.vessel_id||'',{readOnly:true,max:40});
 y-=22;
 page.drawText('Vessel name',{x:MARGIN,y:y+3,size:9,font:fontB,color:black});
 textField('vessel_name',page,{x:metaX,y:y,w:fieldW,h:fieldH},ctx.vessel_name||'',{readOnly:!ctx.nameEditable,max:120});
 y-=22;
 page.drawText('Form version',{x:MARGIN,y:y+3,size:9,font:fontB,color:black});
 textField('form_version',page,{x:metaX,y:y,w:fieldW,h:fieldH},FORM_VERSION,{readOnly:true,max:40});
 y-=22;
 page.drawText('Generated at',{x:MARGIN,y:y+3,size:9,font:fontB,color:black});
 textField('generated_at',page,{x:metaX,y:y,w:fieldW,h:fieldH},generated,{readOnly:true,max:40});
 y-=22;
 page.drawText('Prefilled field count',{x:MARGIN,y:y+3,size:9,font:fontB,color:black});
 textField('prefill_count',page,{x:metaX,y:y,w:fieldW,h:fieldH},String(count),{readOnly:true,max:12});
 y-=22;
 page.drawText('Prefill hash',{x:MARGIN,y:y+3,size:9,font:fontB,color:black});
 textField('prefill_hash',page,{x:metaX,y:y,w:fieldW,h:fieldH},hash,{readOnly:true,max:80});
 y-=28;
 y=drawLines(page,y,['How to complete this form'],{size:12,leading:16,bold:true});
 const instructions=[
  'Fill in the fields you know. Leave unknowns blank.',
  'Correct anything that is already filled in and is wrong.',
  'Add notes in the notes field on each section page.',
  'Save the PDF and email it to '+CONTACT+'.',
  'Use free Adobe Acrobat Reader to fill this form. Some viewers (Apple Preview, some phone apps) can flatten or drop form fields.',
  'If a field says Sources differ, confirm or correct it and check its confirm box.',
  'Nothing is published until it is reviewed.'
 ];
 instructions.forEach(item=>{
  const lines=wrap(item,font,10,PAGE_W-MARGIN*2-14);
  page.drawText('•',{x:MARGIN,y,size:10,font,color:black});
  y=drawLines(page,y,lines,{x:MARGIN+14,size:10,leading:13});
  y-=4;
 });
 y-=10;
 y=drawLines(page,y,['Your contact details (kept private)'],{size:12,leading:16,bold:true});
 y=drawLines(page,y,wrap('Used only to follow up with you about this form. These fields are not published.',font,9,PAGE_W-MARGIN*2),{size:9,leading:12,color:gray});
 y-=6;
 const contact=[
  ['contact_name','Name'],
  ['contact_role','Role'],
  ['contact_organization','Organization'],
  ['contact_email','Email'],
  ['contact_date','Date (YYYY-MM-DD)']
 ];
 contact.forEach(([name,label])=>{
  page.drawText(label,{x:MARGIN,y:y+3,size:9,font:fontB,color:black});
  textField(name,page,{x:metaX,y:y,w:fieldW,h:fieldH},'',{max:200});
  y-=22;
 });
 footer(page);

 /* ----- Sections ----- */
 const groups=cat.groups||[];
 const specs=cat.fields||{};
 groups.forEach(group=>{
  page=addPage();
  y=PAGE_H-MARGIN;
  const title=pdfText(group.label||group.id,80);
  y=drawLines(page,y,[title],{size:14,leading:18,bold:true});
  const who=ctx.vessel_name?pdfText(ctx.vessel_name+(ctx.vessel_id?' ('+ctx.vessel_id+')':''),90):'Blank form';
  y=drawLines(page,y,[who],{size:9,leading:12,color:gray});
  const keys=group.keys||[];
  const filled=keys.filter(k=>own(fields,k)).length;
  const note=filled
   ?'Source on file: '+filled+' of '+keys.length+' fields in this section already have a value on ResearchVessels.org. Correct anything wrong. Leave unknowns blank.'
   :'Source on file: none of these fields currently have a value on ResearchVessels.org. Fill in what you know and leave the rest blank.';
  wrap(note,font,9,PAGE_W-MARGIN*2).forEach(line=>{
   page.drawText(line,{x:MARGIN,y,size:9,font,color:gray});
   y-=12;
  });
  y-=8;
  const contentW=PAGE_W-MARGIN*2;
  const inputX=MARGIN+210,inputW=contentW-210;
  const CONFIRM_MSG='Sources differ, please confirm or correct';
  function formatAlternates(alts){
   if(!alts||!alts.length)return 'No other value is listed. Please confirm or correct the value above.';
   const bits=alts.map(a=>{
    const v=a&&a.value!=null?String(a.value):'';
    const u=a&&a.unit?(' '+a.unit):'';
    const pub=a&&a.published&&String(a.published)!==v?(' published '+a.published):'';
    const src=a&&a.source?(' from '+a.source):'';
    return (v+u+pub+src).trim();
   }).filter(Boolean);
   return bits.length?('Also listed: '+bits.join('; ')):'No other value is listed. Please confirm or correct the value above.';
  }
  function confirmLines(info){
   if(!info)return [];
   return [CONFIRM_MSG].concat(wrap(formatAlternates(info.alternates),font,8,contentW-24));
  }
  function confirmNeed(info){
   if(!info)return 0;
   return 16+confirmLines(info).length*11+22+14;
  }
  function drawConfirm(key,info){
   if(!info)return;
   const lines=confirmLines(info);
   const boxH=16+lines.length*11+22;
   ensureSpace(boxH+12);
   const bottom=y-boxH;
   page.drawRectangle({
    x:MARGIN-2,y:bottom,width:contentW+4,height:boxH,
    color:P.rgb(0.92,0.92,0.92),borderColor:black,borderWidth:0.7
   });
   let yy=y-10;
   lines.forEach((line,i)=>{
    page.drawText(line,{x:MARGIN+6,y:yy,size:8,font:i===0?fontB:font,color:black});
    yy-=11;
   });
   const cbY=bottom+8;
   checkbox(confirmFieldName(key),page,{x:MARGIN+6,y:cbY,w:11,h:11},false);
   page.drawText('Confirm this field',{x:MARGIN+22,y:cbY+2,size:9,font,color:black});
   y=bottom-14;
  }
  function ensureSpace(need){
   if(y-need>56)return;
   footer(page);
   page=addPage();
   y=PAGE_H-MARGIN;
   y=drawLines(page,y,[title+' (continued)'],{size:12,leading:16,bold:true});
   y-=6;
  }
  keys.forEach(key=>{
   const spec=specs[key]||{};
   const label=pdfText(spec.label||key,80);
   const unit=spec.unit?pdfText(String(spec.unit),20):'';
   const help=pdfText(spec.help||'',240);
   const kind=spec.type;
   const current=own(fields,key)?fields[key]:null;
   const info=own(confirm,key)?confirm[key]:null;
   if(kind==='tags'){
    const items=enumItems(cat,spec.enum);
    const selected=new Set(Array.isArray(current)?current.map(String):[]);
    const rows=Math.ceil(items.length/2)||1;
    const extra=confirmNeed(info);
    ensureSpace(36+rows*18+24+extra);
    if(info)page.drawRectangle({x:MARGIN-8,y:y-(36+rows*18+extra)+8,width:4,height:36+rows*18+extra,color:black});
    page.drawText(label,{x:MARGIN,y,size:10,font:fontB,color:black});
    y-=14;
    if(help){
     wrap(help,font,8,contentW).forEach(line=>{page.drawText(line,{x:MARGIN,y,size:8,font,color:gray});y-=10});
     y-=8;
    }
    const colW=contentW/2;
    items.forEach((item,i)=>{
     const col=i%2,row=Math.floor(i/2);
     const x=MARGIN+col*colW;
     const yy=y-row*18;
     const val=item&&own(item,'value')?item.value:item;
     const disp=pdfText((item&&item.label)!=null?item.label:val,40);
     checkbox(tagFieldName(key,val),page,{x:x,y:yy-1,w:11,h:11},selected.has(String(val)));
     page.drawText(disp,{x:x+16,y:yy,size:9,font,color:black});
    });
    y-=rows*18+10;
    drawConfirm(key,info);
    return;
   }
   if(kind==='array'){
    ensureSpace(120+confirmNeed(info));
    page.drawText(label+(unit?' ('+unit+')':''),{x:MARGIN,y,size:10,font:fontB,color:black});
    y-=14;
    const arrayHelp=help+' Use a JSON array of objects, one object per item. Leave blank if unknown.';
    wrap(arrayHelp,font,8,contentW).forEach(line=>{page.drawText(line,{x:MARGIN,y,size:8,font,color:gray});y-=10});
    const h=90;
    ensureSpace(h+8);
    const json=current==null?'':(typeof current==='string'?current:JSON.stringify(current,null,2));
    textField(key,page,{x:MARGIN,y:y-h,w:contentW,h:h},json,{multiline:true,max:8000,size:8});
    y-=h+12;
    drawConfirm(key,info);
    return;
   }
   const helpLines=help?wrap(help,font,8,200).slice(0,3):[];
   const rowH=Math.max(26,18+helpLines.length*10);
   const extra=confirmNeed(info);
   ensureSpace(rowH+8+extra);
   if(info)page.drawRectangle({x:MARGIN-8,y:y-rowH-extra+12,width:4,height:rowH+extra-4,color:black});
   page.drawText(label,{x:MARGIN,y:y,size:9,font:fontB,color:black});
   helpLines.forEach((line,i)=>{page.drawText(line,{x:MARGIN,y:y-12-i*10,size:8,font,color:gray})});
   const boxW=unit?Math.max(120,inputW-28):inputW;
   if(unit)page.drawText(unit,{x:inputX+boxW+4,y:y-10,size:8,font,color:gray});
   const box={x:inputX,y:y-12,w:boxW,h:16};
   if(kind==='enum'){
    const items=enumItems(cat,spec.enum).map(item=>({
     value:item&&own(item,'value')?String(item.value):String(item),
     display:item&&item.label!=null?String(item.label):String(item&&own(item,'value')?item.value:item)
    }));
    const sel=current==null||current===''?'':String(current);
    dropdown(key,page,box,items,sel,false);
   }else if(kind==='boolean'){
    const sel=current===true?'yes':current===false?'no':'';
    dropdown(key,page,box,[{value:'yes',display:'yes'},{value:'no',display:'no'}],sel,false);
   }else{
    const text=current==null||current===''?'':(typeof current==='number'?numText(current):String(current));
    textField(key,page,box,text,{max:500});
   }
   y-=rowH;
   drawConfirm(key,info);
  });
  ensureSpace(70);
  page.drawText('Notes for this section',{x:MARGIN,y,size:9,font:fontB,color:black});
  y-=12;
  page.drawText('Anything else about these fields, including corrections we should review.',{x:MARGIN,y,size:8,font,color:gray});
  y-=10;
  const notesH=48;
  textField(notesFieldName(group.id),page,{x:MARGIN,y:y-notesH,w:contentW,h:notesH},'',{multiline:true,max:4000});
  y-=notesH+8;
  footer(page);
 });

 try{
  form.updateFieldAppearances(font);
 }catch(err){
  try{form.acroForm.dict.set(P.PDFName.of('NeedAppearances'),P.PDFBool.True)}catch(err2){}
 }
 const bytes=await doc.save();
 return {bytes,filename:filename(ctx),count,hash,generated,fields,version:FORM_VERSION};
}

function triggerDownload(bytes,name){
 const blob=new Blob([bytes],{type:'application/pdf'});
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');
 a.href=url;
 a.download=name;
 a.rel='noopener';
 document.body.append(a);
 a.click();
 a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),2000);
}

async function downloadContext(ctx){
 setStatus('Building the fillable PDF…');
 const out=await buildPdf(ctx);
 triggerDownload(out.bytes,out.filename);
 setStatus('Saved '+out.filename+'. Email it to '+CONTACT+'. Nothing is published until it is reviewed.');
 return out;
}
async function downloadFromPage(){
 return downloadContext(pageContext());
}
async function downloadBlank(){
 return downloadContext(blankContext());
}
async function downloadForVessel(id){
 try{
  const ctx=await contextFromVesselPage(id);
  return await downloadContext(ctx);
 }catch(err){
  setStatus(err&&err.message?String(err.message):'The form could not be built.');
  throw err;
 }
}

window.RV_SPECFORM={
 FORM_VERSION,CONTACT,PDF_LIB_URL,PDF_LIB_SRI,LABEL,CORE_LABEL,CORE_SPEC,FORM_GROUPS,
 catalog,formCatalog,schemaKeys,tagFieldName,notesFieldName,confirmFieldName,normalizeFields,hasValue,
 confirmationFor,confirmationMap,pageContext,blankContext,contextFromParsed,contextFromSpecs,
 parsePrefillFromHtml,contextFromVesselPage,buildPdf,downloadContext,downloadFromPage,downloadBlank,
 downloadForVessel,loadDeps,filename,pdfText
};
})();
