/* Sourced Tier 1 and Tier 2 spec fields on the interactive vessel page.
   Data: window.RV_VESSEL_SPECS and window.RV_VESSEL_SPEC_FIELDS.
   Strings become text nodes through RV.h. URLs go through RV.safeUrl.
   A field with no value is omitted. Empty groups are omitted. */
(function(){
 'use strict';
 function h(...a){return window.RV.h(...a)}
 function own(o,k){return o!=null&&typeof o==='object'&&Object.prototype.hasOwnProperty.call(o,k)}
 function str(x){return x==null?'':String(x)}
 function fold(s){return str(s).replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g,'-')}
 function catalog(){return window.RV_VESSEL_SPEC_FIELDS||{fields:{},groups:[],enums:{}}}
 function specsFor(id){
  const D=window.RV_VESSEL_SPECS;
  if(!D||!D.vessels||!own(D.vessels,id))return null;
  const rec=D.vessels[id];
  return rec&&rec.fields&&typeof rec.fields==='object'?rec.fields:null;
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
 function fieldHasValue(field){
  if(!field||typeof field!=='object'||Array.isArray(field))return false;
  const value=field.value;
  if(typeof value==='boolean')return true;
  if(typeof value==='number'&&isFinite(value))return true;
  if(typeof value==='string'&&value.trim())return true;
  if(Array.isArray(value)&&value.length)return true;
  const pub=field.published||{};
  return !!(pub.text&&String(pub.text).trim());
 }
 function liftingRow(row,cat){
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
   const pub=field.published||{};
   text=str(pub.text||'').trim();
  }
  const pub=field.published||{};
  const published=str(pub.text||'').trim();
  if(published&&published!==str(value)&&text.indexOf(published)<0)text=text+' (published '+published+')';
  if(field.note)text=text+' ('+str(field.note)+')';
  return fold(text);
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
 function renderPublic(id,host){
  const target=host||document.getElementById('vx-sourced-specs');
  if(!target||!id)return;
  target.replaceChildren();
  const fields=specsFor(id);
  if(!fields)return;
  const groups=groupFilled(fields);
  if(!groups.length)return;
  const kids=[h('h2',{class:'h4 mt-5 mb-3',id:'sourced-foreign-h'},'Classification and science support')];
  groups.forEach(group=>{
   const dl=h('dl',{class:'row mb-0'});
   group.rows.forEach(row=>{
    const text=formatValue(row.key,row.field);
    if(!text)return;
    const dd=h('dd',{class:'col-7 col-sm-8 mb-1 text-break'},text,asOf(row.field),sourceLink(row.field));
    dl.append(h('dt',{class:'col-5 col-sm-4 fw-normal text-body-secondary'},row.label),dd);
   });
   if(dl.childNodes.length){
    kids.push(h('h3',{class:'h5 mt-3'},group.label),dl);
   }
  });
  if(kids.length>1)target.append(...kids);
 }
 window.RV_SPECS={renderPublic,fieldHasValue,formatValue,groupFilled,specsFor};
})();
