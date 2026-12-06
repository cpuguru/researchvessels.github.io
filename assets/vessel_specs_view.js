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
  if(!(field.needs_operator_confirmation&&!valueOccupied(field))&&published&&published!==str(value)&&text.indexOf(published)<0)text=text+' (published '+published+')';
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
  const a=h('a',{href,target:'_blank',rel:'noopener'},'source');
  return h('span',{class:'small'},' ',a);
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
 function foreignKeys(){
  const keys={};
  (catalog().groups||[]).forEach(group=>{(group.keys||[]).forEach(key=>{keys[key]=true})});
  return keys;
 }
 function overlayCoreRows(id,fields){
  const C=window.RV_SPECS_CURATED;
  const ov=C&&C.vessels&&own(C.vessels,id)?C.vessels[id].fields:null;
  if(!ov)return [];
  const skip=foreignKeys();
  const rows=[];
  Object.keys(ov).forEach(key=>{
   if(skip[key])return;
   const field=fields&&own(fields,key)?fields[key]:null;
   if(!fieldHasValue(field))return;
   const label=CORE_LABEL[key]||((catalog().fields||{})[key]||{}).label||key.replace(/_/g,' ');
   rows.push({key,label,field});
  });
  return rows;
 }
 function renderPublic(id,host){
  const target=host||document.getElementById('vx-sourced-specs');
  if(!target||!id)return;
  target.replaceChildren();
  const fields=specsFor(id);
  if(!fields)return;
  const groups=groupFilled(fields);
  const core=overlayCoreRows(id,fields);
  if(!groups.length&&!core.length)return;
  const kids=[];
  if(core.length){
   kids.push(h('h2',{class:'h4 mt-5 mb-3',id:'sourced-specs-h'},'Sourced specifications'));
   const dl=h('dl',{class:'row mb-0'});
   core.forEach(row=>{
    const text=formatValue(row.key,row.field);
    if(!text&&!(row.field&&row.field.needs_operator_confirmation))return;
    const dd=h('dd',{class:'col-7 col-sm-8 mb-1 text-break'},text,asOf(row.field),sourceLink(row.field),...confirmNote(row.field));
    dl.append(h('dt',{class:'col-5 col-sm-4 fw-normal text-body-secondary'},row.label),dd);
   });
   if(dl.childNodes.length)kids.push(dl);
  }
  if(groups.length){
   kids.push(h('h2',{class:'h4 mt-5 mb-3',id:'sourced-foreign-h'},'Classification and science support'));
   groups.forEach(group=>{
    const dl=h('dl',{class:'row mb-0'});
    group.rows.forEach(row=>{
     const text=formatValue(row.key,row.field);
     if(!text&&!(row.field&&row.field.needs_operator_confirmation))return;
     const dd=h('dd',{class:'col-7 col-sm-8 mb-1 text-break'},text,asOf(row.field),sourceLink(row.field),...confirmNote(row.field));
     dl.append(h('dt',{class:'col-5 col-sm-4 fw-normal text-body-secondary'},row.label),dd);
    });
    if(dl.childNodes.length){
     kids.push(h('h3',{class:'h5 mt-3'},group.label),dl);
    }
   });
  }
  if(kids.length)target.append(...kids);
 }
 window.RV_SPECS={renderPublic,fieldHasValue,formatValue,groupFilled,specsFor,mergeFields};
})();
