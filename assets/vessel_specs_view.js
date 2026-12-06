/* Sourced Tier 1 and Tier 2 spec fields on the interactive vessel page.
   Data: window.RV_VESSEL_SPECS, window.RV_SPECS_CURATED, window.RV_VESSEL_SPEC_FIELDS.
   Overlay values merge over the base spec file at load. Strings become text
   nodes through RV.h. URLs go through RV.safeUrl. A field with no value is
   omitted. Empty groups are omitted. */
(function(){
 'use strict';
 function h(...a){return window.RV.h(...a)}
 function own(o,k){return o!=null&&typeof o==='object'&&Object.prototype.hasOwnProperty.call(o,k)}
 function str(x){return x==null?'':String(x)}
 function fold(s){return str(s).replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g,'-')}
 function catalog(){return window.RV_VESSEL_SPEC_FIELDS||{fields:{},groups:[],enums:{}}}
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
 function valueOccupied(field){
  if(!field||typeof field!=='object'||Array.isArray(field))return false;
  const value=field.value;
  if(typeof value==='boolean')return true;
  if(typeof value==='number'&&isFinite(value))return true;
  if(typeof value==='string'&&value.trim())return true;
  if(Array.isArray(value)&&value.length)return true;
  return false;
 }
 function fieldHasValue(field){
  if(!field||typeof field!=='object'||Array.isArray(field))return false;
  if(field.needs_operator_confirmation)return true;
  if(valueOccupied(field))return true;
  const pub=field.published||{};
  return !!(pub.text&&String(pub.text).trim())||!!(field.published_text&&String(field.published_text).trim());
 }
 function tagList(field){
  if(!field||typeof field!=='object')return [];
  const value=field.value;
  if(Array.isArray(value))return value.map(str).filter(Boolean);
  if(typeof value==='string'&&value.trim())return [value.trim()];
  return [];
 }
 function valuesEqual(key,left,right){
  if(key==='capability_tags'){
   const a=tagList({value:left}),b=tagList({value:right});
   if(a.length!==b.length)return false;
   const set=new Set(a);
   return b.every(x=>set.has(x));
  }
  if(typeof left==='boolean'||typeof right==='boolean')return left===right;
  if(typeof left==='number'&&typeof right==='number')return Math.abs(left-right)<1e-6;
  if(left==null||right==null)return left===right;
  return fold(str(left)).trim()===fold(str(right)).trim();
 }
 function copyConfirmation(out,overlayField){
  if(!overlayField||typeof overlayField!=='object')return out;
  const flagged=!!overlayField.needs_operator_confirmation;
  const alts=overlayField.alternates;
  const note=overlayField.note;
  if(!flagged&&!alts&&!note)return out;
  const result=Object.assign({},out||{});
  if(flagged)result.needs_operator_confirmation=true;
  if(alts)result.alternates=alts;
  if(note&&!result.note)result.note=note;
  return result;
 }
 function mergeField(key,baseField,overlayField){
  if(!overlayField)return baseField;
  const kind=overlayField.kind;
  if(key==='capability_tags'){
   const merged=[];
   tagList(baseField).concat(tagList(overlayField)).forEach(tag=>{if(merged.indexOf(tag)<0)merged.push(tag)});
   if(!merged.length)return fieldHasValue(baseField)?baseField:overlayField;
   if(fieldHasValue(baseField)){
    const out=Object.assign({},baseField,{value:merged});
    if(!out.source_url&&overlayField.source_url)out.source_url=overlayField.source_url;
    return copyConfirmation(out,overlayField);
   }
   return Object.assign({},overlayField,{value:merged});
  }
  if(kind==='replace')return overlayField;
  if(fieldHasValue(baseField)){
   if(kind==='confirms'||valuesEqual(key,baseField.value,overlayField.value)){
    let out=baseField;
    if(baseField&&typeof baseField==='object'&&!baseField.source_url&&overlayField.source_url){
     out=Object.assign({},baseField,{source_url:overlayField.source_url});
     if(!out.as_of)out.as_of=overlayField.as_of;
    }
    return copyConfirmation(out,overlayField);
   }
   return baseField;
  }
  return overlayField;
 }
 function mergeFields(baseFields,overlayFields){
  const out=Object.assign({},baseFields||{});
  Object.keys(overlayFields||{}).forEach(key=>{out[key]=mergeField(key,out[key],overlayFields[key])});
  return out;
 }
 function specsFor(id){
  const D=window.RV_VESSEL_SPECS;
  const C=window.RV_SPECS_CURATED;
  const base=D&&D.vessels&&own(D.vessels,id)?D.vessels[id].fields:null;
  const overlay=C&&C.vessels&&own(C.vessels,id)?C.vessels[id].fields:null;
  if((!base||typeof base!=='object')&&(!overlay||typeof overlay!=='object'))return null;
  return mergeFields(base&&typeof base==='object'?base:{},overlay&&typeof overlay==='object'?overlay:{});
 }
 function enumLabel(enumName,value){
  const items=(catalog().enums||{})[enumName]||[];
  for(let i=0;i<items.length;i++){
   if(items[i]&&(items[i].value===value||String(items[i].value)===String(value)))return str(items[i].label||value);
  }
  return value==null?'':str(value);
 }
 function numText(value){
  if(typeof value==='boolean'||value==null)return '';
  if(typeof value==='number'&&isFinite(value)){
   if(Math.floor(value)===value)return String(value);
   return String(value);
  }
  return str(value);
 }
 function liftingRow(row){
  if(!row||typeof row!=='object')return '';
  const kind=enumLabel('lifting_gear_type',row.type)||str(row.type||'');
  const bits=[];
  if(kind)bits.push(kind);
  if(row.location)bits.push(str(row.location));
  if(row.swl_t!=null)bits.push(numText(row.swl_t)+' t SWL');
  if(row.outreach_m!=null)bits.push('outreach '+numText(row.outreach_m)+' m');
  if(row.radius_m!=null)bits.push('at '+numText(row.radius_m)+' m radius');
  if(row.note)bits.push(str(row.note));
  return bits.join(', ');
 }
 function winchRow(row){
  if(!row||typeof row!=='object')return '';
  const bits=[];
  if(row.purpose)bits.push(str(row.purpose));
  if(row.cable_type)bits.push(str(row.cable_type));
  if(row.diameter_mm!=null)bits.push(numText(row.diameter_mm)+' mm');
  if(row.length_m!=null)bits.push(numText(row.length_m)+' m');
  if(row.swl_t!=null)bits.push(numText(row.swl_t)+' t SWL');
  if(row.breaking_load_t!=null)bits.push(numText(row.breaking_load_t)+' t breaking');
  if(row.heave_compensated===true)bits.push('heave compensated');
  else if(row.heave_compensated===false)bits.push('not heave compensated');
  if(row.note)bits.push(str(row.note));
  return bits.join(', ');
 }
 const UNIT={m:' m',m2:' m2',m3:' m3',t:' t',km:' km',kn:' kn',day:' days',L:' L','L/day':' L/day',hp:' hp',kW:' kW',tons:' tons',mm:' mm'};
 const LABELISH=/^(launched|delivered|commissioned|built|builder|designer|designed|call sign|imo number|homeport|home port|length|beam|draft|speed|range|endurance|fuel capacity)\b[\s:|]*/i;
 function looksTruncated(text){
  const compact=fold(text).replace(/\s+/g,' ').trim();
  if(compact.length<8)return false;
  if(/[.!?"]$/.test(compact))return false;
  const bits=compact.split(/[\s/]+/);
  let last=(bits[bits.length-1]||'').replace(/[.,;:()[\]"']/g,'');
  const low=last.toLowerCase();
  const stop={the:1,a:1,an:1,and:1,of:1,to:1,for:1,by:1,at:1,with:1,from:1,as:1,its:1,their:1,this:1,that:1,which:1,in:1};
  const keep={us:1,un:1,uk:1,rv:1,ii:1,iii:1,llc:1,inc:1,co:1,ltd:1,st:1,mt:1,ft:1,nm:1,hp:1,kw:1,gt:1,dp:1,noaa:1,whoi:1,unols:1,abs:1,dnv:1,imo:1,itc:1,loa:1,lwl:1,auv:1,rov:1,hov:1,scs:1,pdf:1};
  if(keep[low])return false;
  if(stop[low])return true;
  if(/^[A-Z]$/.test(last)&&compact.length>20)return true;
  if(/^[A-Z][a-z]{1,3}$/.test(last)&&compact.length>24)return true;
  if(/^[a-z]{2,3}$/.test(last)&&compact.length>50&&!keep[low])return true;
  return false;
 }
 function publishedAdds(key,value,formatted,published){
  const pub=fold(published).replace(/\s+/g,' ').trim();
  const text=fold(formatted).replace(/\s+/g,' ').trim();
  if(!pub)return false;
  if(looksTruncated(pub))return false;
  const val=value==null?'':fold(String(value)).replace(/\s+/g,' ').trim();
  if(pub===val)return false;
  if(text.indexOf(pub)>=0)return false;
  if(typeof value==='number'&&isFinite(value)){
   const number=Math.floor(value)===value?String(value):String(value);
   if(new RegExp('^(launched|delivered|commissioned)\\s+in\\s+'+number.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$','i').test(pub))return false;
   let stripped=pub.replace(LABELISH,'');
   stripped=stripped.replace(/^(in|on|by|:|\|)\s+/i,'').replace(/^[ .|]+|[ .|]+$/g,'');
   if(stripped===number||stripped===val)return false;
   return true;
  }
  if(val&&pub.indexOf(val)>=0){
   let remainder=pub.replace(val,'');
   remainder=remainder.replace(LABELISH,'');
   remainder=remainder.replace(/\b(built by|designed by|designed|built|in|on|by|:|\|)\b/ig,' ');
   remainder=remainder.replace(/\b(and|the|a|an|of|to|for)\b/ig,' ');
   remainder=remainder.replace(/\s+/g,' ').replace(/^[ .,|]+|[ .,|]+$/g,'');
   if(!remainder)return false;
  }
  return true;
 }
 function formatValue(key,field){
  const spec=(catalog().fields||{})[key]||{};
  const value=field.value;
  const unit=field.unit!=null?field.unit:spec.unit;
  const kind=spec.type;
  let text='';
  if(kind==='boolean'){
   if(value===true)text='yes';
   else if(value===false)text='no';
  }else if(kind==='enum'){
   text=enumLabel(spec.enum,value)||(value==null?'':str(value));
  }else if(kind==='tags'){
   const tags=Array.isArray(value)?value:[];
   text=tags.map(item=>enumLabel(spec.enum,item)||str(item)).filter(Boolean).join('; ');
  }else if(kind==='array'&&spec.row==='lifting_gear'){
   text=(Array.isArray(value)?value:[]).map(row=>liftingRow(row)).filter(Boolean).join('; ');
  }else if(kind==='array'&&spec.row==='winches'){
   text=(Array.isArray(value)?value:[]).map(row=>winchRow(row)).filter(Boolean).join('; ');
  }else if(typeof value==='string'&&value.trim()){
   text=value.trim();
  }else if(typeof value==='number'&&isFinite(value)){
   text=numText(value)+(UNIT[unit||'']||'');
  }
  if(!text){
   if(field.needs_operator_confirmation&&!valueOccupied(field)){
    text='';
   }else{
    const pub=field.published||{};
    text=str(pub.text||field.published_text||'').trim();
   }
  }
  const pub=field.published||{};
  const published=str(pub.text||field.published_text||'').trim();
  const flaggedBlank=!!(field.needs_operator_confirmation&&!valueOccupied(field));
  if(!flaggedBlank&&published&&publishedAdds(key,value,text,published))text=text+' (published '+published+')';
  if(field.note)text=text+' ('+str(field.note)+')';
  return fold(text);
 }
 function confirmNote(field){
  if(!field||!field.needs_operator_confirmation)return [];
  const badge=h('span',{class:'rv-spec-confirm badge rounded-pill'},'Sources differ; operator confirmation requested');
  const alts=field.alternates||[];
  if(!alts.length)return [' ',badge];
  const details=h('details',{class:'rv-spec-alternates'});
  details.append(h('summary',{},'Other published figures'));
  const ul=h('ul');
  alts.forEach(alt=>{
   const li=h('li');
   const bits=[];
   if(alt&&alt.value!=null&&alt.value!=='')bits.push(str(alt.value)+(alt.unit?' '+str(alt.unit):''));
   if(alt&&alt.published_text)bits.push(str(alt.published_text));
   li.append(document.createTextNode(fold(bits.join(' | ')||'other published figure')));
   if(alt&&alt.as_of)li.append(h('span',{class:'text-body-secondary'},' as of ',str(alt.as_of)));
   const href=window.RV.safeUrl(alt&&alt.source_url);
   if(href){
    li.append(' ');
    li.append(h('a',{href,target:'_blank',rel:'noopener'},'source'));
   }
   ul.append(li);
  });
  details.append(ul);
  return [' ',badge,details];
 }
 function sourceLink(field){
  const href=window.RV.safeUrl(field&&field.source_url);
  if(!href)return null;
  const a=h('a',{class:'small rv-spec-src',href,target:'_blank',rel:'noopener'},'source');
  return [' ',a];
 }
 function asOf(field){
  const d=str(field&&field.as_of||'');
  if(!/^\d{4}(-\d{2}){0,2}$/.test(d))return null;
  return h('span',{class:'text-body-secondary'},' as of ',d);
 }
 function groupFilled(fields){
  const cat=catalog();
  const out=[];
  (cat.groups||[]).forEach(group=>{
   const rows=[];
   (group.keys||[]).forEach(key=>{
    const field=fields&&own(fields,key)?fields[key]:null;
    if(fieldHasValue(field))rows.push({key,label:((cat.fields||{})[key]||{}).label||key,field});
   });
   if(rows.length)out.push({id:group.id,label:group.label,rows});
  });
  return out;
 }
 const DISPLAY_GROUPS=[
  {id:'identity',label:'Identity and registry',keys:['hull_number','call_sign','builder','designer','launched','delivered','commissioned','hull_description','ship_type','class_society','class_notation','official_registry_number']},
  {id:'dimensions',label:'Dimensions',keys:['loa_m','lwl_m','length_m','beam_m','draft_amidships_m','draft_max_m','draft_m','hull_depth_m','depth_to_main_deck_m','freeboard_m','side_rail_m']},
  {id:'tonnage',label:'Tonnage',keys:['gross_tonnage_itc','displacement_t','displacement_tons','max_science_load_t']},
  {id:'speed',label:'Speed and endurance',keys:['speed_cruise_kn','speed_max_kn','speed_emergency_kn','speed_kn','range_km','endurance_days','endurance_limited_by','fuel_capacity_l','fuel_consumption_l_per_day']},
  {id:'propulsion',label:'Hull, propulsion and dynamic positioning',keys:['bow_thruster_type','bow_thruster_hp','propulsion_type','propulsion_hp','urn_below_ices_209','ice_class','ice_class_system','dp_class','dp_imo_class','dp_notation']},
  {id:'acoustics',label:'Acoustics',keys:['noise_standard']},
  {id:'accommodation',label:'Berths and crew counts',keys:['science_berths','science_marine_tech_berths','crew_berths','crew_count','mobility_impaired','berthing_van','total_berths','scientists_max','officers_commissioned','officers_licensed_deck','engineers_licensed','engineers_unlicensed','complement_deck','complement_survey','complement_stewards','complement_electronic_technicians','complement_medical_officer','staterooms_single','staterooms_double','staterooms_other','persons_on_board_max']},
  {id:'labs',label:'Laboratories',keys:['lab_main_m2','lab_wet_m2','lab_additional_m2','lab_library_m2','lab_temperature_controlled_m2','lab_space_m2','science_storage_m2','hazmat_storage_m2','hazmat_storage_m3']},
  {id:'decks',label:'Working decks',keys:['aft_deck_m2','work_deck_m2','ctd_staging_hangar_m2','van_locations_20ft','stern_ramp','removable_bulwarks']},
  {id:'science_support',label:'Science support',keys:['has_moon_pool','moon_pool_length_m','moon_pool_width_m','supports_rov','supports_auv','supports_hov','capability_tags']},
  {id:'lifting_gear',label:'Lifting gear',keys:['lifting_gear']},
  {id:'winches',label:'Winches',keys:['winches']},
  {id:'tanks',label:'Tanks and power',keys:['fuel_capacity_m3','fresh_water_capacity_m3','installed_power_kw']},
  {id:'helideck',label:'Helideck',keys:['has_helideck','helideck_d_value_m','helicopter_hangar_capacity']},
  {id:'operating_area',label:'Operating area',keys:['area_of_operations','home_port','normal_operating_area']}
 ];
 const MORE_GROUP={id:'more',label:'More specifications'};
 const EXTRA_GROUP_RULES=[
  [/laborator/i,'labs'],
  [/accommodation|complement|science berth|science party|\bberths\b|scientists \(maximum/i,'accommodation'],
  [/propulsion|main engine|\bengine\b|thruster|ice class|icebreak|dynamic positioning|hull type|\bnoise\b/i,'propulsion'],
  [/speed|range|endurance|sea days|voyage|fuel|cruis/i,'speed'],
  [/gross tonnage|displacement|uscg tonnage|maximum load/i,'tonnage'],
  [/length|beam|draft|draught|hull length/i,'dimensions'],
  [/homeport|operating area|port of registry/i,'operating_area'],
  [/built|builder|launch|deliver|commission|keel|completed|design|pennant|type of ship|hull designation|unols class|\bclass\b|place of build|acquisition|donation|original owner|\bowner\b|\boperator\b|manager|managed|service window|mnf service|stri use|\bservice\b|name in the directory|\bhull\b/i,'identity']
 ];
 function extraGroupId(label){
  const text=str(label).trim();
  if(!text)return MORE_GROUP.id;
  const folded=text.toLowerCase();
  const cat=catalog();
  for(let g=0;g<DISPLAY_GROUPS.length;g++){
   const group=DISPLAY_GROUPS[g];
   for(let i=0;i<group.keys.length;i++){
    const key=group.keys[i];
    const flabel=CORE_LABEL[key]||((cat.fields||{})[key]||{}).label||'';
    if(flabel&&flabel.toLowerCase()===folded)return group.id;
   }
  }
  for(let i=0;i<EXTRA_GROUP_RULES.length;i++){
   if(EXTRA_GROUP_RULES[i][0].test(text))return EXTRA_GROUP_RULES[i][1];
  }
  return MORE_GROUP.id;
 }
 function groupDisplay(fields){
  const cat=catalog();
  const used={};
  const out=[];
  DISPLAY_GROUPS.forEach(group=>{
   const rows=[];
   group.keys.forEach(key=>{
    const field=fields&&own(fields,key)?fields[key]:null;
    if(!fieldHasValue(field))return;
    const label=CORE_LABEL[key]||((cat.fields||{})[key]||{}).label||key.replace(/_/g,' ');
    rows.push({key,label,field});
    used[key]=true;
   });
   if(rows.length)out.push({id:group.id,label:group.label,rows});
  });
  if(fields&&typeof fields==='object'){
   const leftover=[];
   Object.keys(fields).forEach(key=>{
    if(used[key]||!fieldHasValue(fields[key]))return;
    leftover.push({key,label:CORE_LABEL[key]||((cat.fields||{})[key]||{}).label||key.replace(/_/g,' '),field:fields[key]});
   });
   if(leftover.length)out.push({id:MORE_GROUP.id,label:MORE_GROUP.label,rows:leftover});
  }
  return out;
 }
 function appendValue(dl,row){
  const text=formatValue(row.key,row.field);
  if(!text&&!(row.field&&row.field.needs_operator_confirmation))return;
  const dd=h('dd',{class:'col-7 col-sm-8 mb-1 text-break'},text,asOf(row.field),sourceLink(row.field),...confirmNote(row.field));
  dl.append(h('dt',{class:'col-5 col-sm-4 fw-normal text-body-secondary'},row.label),dd);
 }
 function sourceList(fields,groups){
  const urls=[];
  const seen={};
  const add=raw=>{
   const href=window.RV.safeUrl(raw);
   if(!href||seen[href])return;
   seen[href]=true;
   urls.push(href);
  };
  groups.forEach(group=>{
   group.rows.forEach(row=>{
    add(row.field&&row.field.source_url);
    (row.field&&row.field.alternates||[]).forEach(alt=>{if(alt)add(alt.source_url)});
   });
  });
  return urls;
 }
 function shortHost(url){
  try{
   const u=new URL(url);
   let host=(u.hostname||'').replace(/^www\./,'');
   const path=u.pathname==='/'?'':u.pathname;
   return (host+path).slice(0,60)||'source';
  }catch(e){return 'source'}
 }
 function specCard(group,col){
  const dl=h('dl',{class:'row mb-0'});
  group.rows.forEach(row=>appendValue(dl,row));
  if(!dl.childNodes.length)return null;
  const hid='spec-g-'+group.id;
  return h('div',{class:col||'col-12 col-lg-6'},
   h('section',{class:'card h-100','data-spec-group':group.id,'aria-labelledby':hid},
    h('div',{class:'card-header py-2 bg-body-tertiary'},h('h3',{class:'h6 mb-0',id:hid},group.label)),
    h('div',{class:'card-body py-2'},dl)
   )
  );
 }
 function renderPublic(id,host){
  const target=host||document.getElementById('vx-sourced-specs');
  if(!target||!id)return;
  target.replaceChildren();
  const fields=specsFor(id);
  if(!fields)return;
  const groups=groupDisplay(fields);
  if(!groups.length)return;
  const row=h('div',{class:'row g-3 rv-sourced-specs'});
  const col=groups.length===1?'col-12':'col-12 col-lg-6';
  groups.forEach(group=>{
   const card=specCard(group,col);
   if(card)row.append(card);
  });
  const urls=sourceList(fields,groups);
  if(urls.length){
   const ol=h('ol',{class:'small text-body-secondary mb-0 rv-spec-sources'});
   urls.forEach((href,i)=>{
    const li=h('li',{id:'spec-src-'+(i+1)});
    li.append(h('a',{href,target:'_blank',rel:'noopener'},shortHost(href)));
    ol.append(li);
   });
   row.append(h('div',{class:'col-12'},h('h3',{class:'h6 mt-1 mb-2',id:'sourced-specs-sources'},'Sources'),ol));
  }
  if(!row.childNodes.length)return;
  target.append(
   h('h2',{class:'h4 mt-5 mb-3',id:'sourced-specs-h'},'Sourced specifications'),
   row
  );
 }
 window.RV_SPECS={renderPublic,fieldHasValue,formatValue,groupFilled,groupDisplay,extraGroupId,DISPLAY_GROUPS,specsFor,mergeFields};
})();
