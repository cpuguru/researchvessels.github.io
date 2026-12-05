/* Vessel equipment report for the operator portal.
   Builds a plain-text model and draws it on a caller-supplied jsPDF document
   (jsPDF 2.5.2 and jspdf-autotable 3.8.4, loaded from the CDN by the page).
   This file does not load a PDF library and does not touch the DOM.
   Printed text uses Helvetica. En dashes and em dashes are rewritten as hyphens. */
(function(root){
 'use strict';
 const FOOTER='A feature of ResearchVessels.org';
 const REPORT_TITLE='Vessel Equipment Report';
 const DEMO_NOTICE='Example only. Big Kahuna is a fictitious ship. These values are a sample you can overwrite. Nothing is published from this page.';
 const DEMO_BANNER='Fictitious demonstration vessel, all values are demo data';
 const MISSING='Not listed';
 const HIDDEN=/serial|rating_code|deficien|contact|problem|comment|(^|_)condition($|_)/i;
 const NAVY=[8,63,110];
 const OCEAN=[11,95,165];
 const ACCENT=[15,157,138];
 const INK=[15,30,46];
 const MUTED=[74,89,104];
 const RULE=[214,224,232];
 const PANEL=[241,247,251];
 const ZEBRA=[236,243,248];
 const HEAD=[217,231,242];
 const BANNER_BG=[232,246,243];
 const WHITE=[255,255,255];
 const SECTIONS=[
  ['core-identity','Identity and registry'],
  ['core-specs','Dimensions'],
  ['core-speed','Speed and endurance'],
  ['core-capacity','Berths and crew counts'],
  ['core-propulsion','Hull, propulsion and dynamic positioning'],
  ['core-refit','Last conversion and dates'],
  ['core-service','Ship service, data and vans']
 ];
 const FIELDS=[
  {id:'name',sec:'core-identity',label:'Vessel name'},
  {id:'operator',sec:'core-identity',label:'Operating institution'},
  {id:'owner',sec:'core-identity',label:'Owner'},
  {id:'homeport',sec:'core-identity',label:'Home port'},
  {id:'imo',sec:'core-identity',label:'IMO number'},
  {id:'cs',sec:'core-identity',label:'Call sign'},
  {id:'builder',sec:'core-identity',label:'Builder'},
  {id:'built',sec:'core-identity',label:'Year built'},
  {id:'mmsi',sec:'core-identity',label:'MMSI'},
  {id:'flag',sec:'core-identity',label:'Flag state'},
  {id:'status',sec:'core-identity',label:'Status'},
  {id:'url',sec:'core-identity',label:'Ship web page'},
  {id:'class_society',sec:'core-identity',label:'Classification society'},
  {id:'class_notation',sec:'core-identity',label:'Class notation'},
  {id:'official_registry_number',sec:'core-identity',label:'Official registry number'},
  {id:'len',sec:'core-specs',label:'Length overall (m)'},
  {id:'beam',sec:'core-specs',label:'Beam (m)'},
  {id:'draft',sec:'core-specs',label:'Navigational draft (m)'},
  {id:'displacement',sec:'core-specs',label:'Full-load displacement (t)'},
  {id:'gt',sec:'core-specs',label:'Gross tonnage (ITC)'},
  {id:'speed_cruise_kn',sec:'core-speed',label:'Cruise speed (kn)'},
  {id:'speed_max_kn',sec:'core-speed',label:'Maximum speed (kn)'},
  {id:'range_nm',sec:'core-speed',label:'Range at cruise (nm)'},
  {id:'endurance_days',sec:'core-speed',label:'Endurance (days)'},
  {id:'endurance_limited_by',sec:'core-speed',label:'Endurance limited by'},
  {id:'berths',sec:'core-capacity',label:'Science berths'},
  {id:'crew_berths',sec:'core-capacity',label:'Crew berths'},
  {id:'crew',sec:'core-capacity',label:'Normal crew'},
  {id:'technicians',sec:'core-capacity',label:'Technicians'},
  {id:'persons_on_board_max',sec:'core-capacity',label:'Persons on board (max)'},
  {id:'hull_type',sec:'core-propulsion',label:'Hull type'},
  {id:'ice_class',sec:'core-propulsion',label:'Ice class'},
  {id:'ice_class_system',sec:'core-propulsion',label:'Ice class system'},
  {id:'propulsion_type',sec:'core-propulsion',label:'Propulsion type'},
  {id:'shaft_hp',sec:'core-propulsion',label:'Shaft horsepower'},
  {id:'bow_thruster_type',sec:'core-propulsion',label:'Bow thruster type'},
  {id:'bow_thruster_hp',sec:'core-propulsion',label:'Bow thruster horsepower'},
  {id:'stern_thruster_type',sec:'core-propulsion',label:'Stern thruster type'},
  {id:'stern_thruster_hp',sec:'core-propulsion',label:'Stern thruster horsepower'},
  {id:'dp_class',sec:'core-propulsion',label:'Dynamic positioning class'},
  {id:'dp_imo_class',sec:'core-propulsion',label:'IMO DP class'},
  {id:'dp_notation',sec:'core-propulsion',label:'DP notation'},
  {id:'rebuilt_year',sec:'core-refit',label:'Last conversion (year)'},
  {id:'rebuilt_note',sec:'core-refit',label:'Rebuild note'},
  {id:'rebuilt_source',sec:'core-refit',label:'Rebuild source'},
  {id:'inspection_date',sec:'core-refit',label:'Inspection date'},
  {id:'last_overhaul',sec:'core-refit',label:'Last overhaul'},
  {id:'last_drydock',sec:'core-refit',label:'Last drydock'},
  {id:'primary_voltage',sec:'core-service',label:'Ship-service voltage'},
  {id:'underway_data_system',sec:'core-service',label:'Underway data system'},
  {id:'internet',sec:'core-service',label:'Internet'},
  {id:'van_positions',sec:'core-service',label:'Van positions'},
  {id:'van_power',sec:'core-service',label:'Van power'},
  {id:'van_sea_water',sec:'core-service',label:'Van seawater'},
  {id:'noise_standard',sec:'core-service',label:'Noise standard'},
  {id:'has_moon_pool',sec:'core-service',label:'Moon pool'},
  {id:'moon_pool_length_m',sec:'core-service',label:'Moon pool length (m)'},
  {id:'moon_pool_width_m',sec:'core-service',label:'Moon pool width (m)'},
  {id:'supports_rov',sec:'core-service',label:'ROV support'},
  {id:'supports_auv',sec:'core-service',label:'AUV support'},
  {id:'supports_hov',sec:'core-service',label:'HOV support'},
  {id:'fuel_capacity_m3',sec:'core-service',label:'Fuel capacity (m3)'},
  {id:'fresh_water_capacity_m3',sec:'core-service',label:'Fresh water capacity (m3)'},
  {id:'installed_power_kw',sec:'core-service',label:'Installed power (kW)'},
  {id:'has_helideck',sec:'core-service',label:'Helideck'},
  {id:'helideck_d_value_m',sec:'core-service',label:'Helideck D-value (m)'},
  {id:'helicopter_hangar_capacity',sec:'core-service',label:'Helicopter hangar capacity'},
  {id:'normal_operating_area',sec:'core-service',label:'Normal operating area'},
  {id:'capability_tags',sec:'core-service',label:'Capability tags'}
 ];
 const SUMMARY=[
  ['len','Length','m'],
  ['beam','Beam','m'],
  ['draft','Draft','m'],
  ['gt','Gross tonnage',''],
  ['berths','Science berths',''],
  ['crew_berths','Crew berths',''],
  ['endurance_days','Endurance','days'],
  ['speed_cruise_kn','Cruise speed','kn'],
  ['built','Built',''],
  ['rebuilt_year','Last refit',''],
  ['flag','Flag',''],
  ['homeport','Home port','']
 ];
 const CARDS=[
  ['labs','Laboratories',[['description','Description'],['use','Use'],['area_m2','Area (m2)'],['air_conditioned','Air conditioned']]],
  ['work_decks','Working decks',[['description','Description'],['area_m2','Area (m2)'],['deck_load_kg_m2','Deck load (kg/m2)'],['tie_down_spacing','Tie-down spacing']]],
  ['winches','Winches',[['description','Description'],['manufacturer','Make'],['model','Model'],['purpose','Purpose'],['wire_type','Wire type'],['diameter_mm','Diameter (mm)'],['wire_length_m','Wire length (m)'],['swl_t','SWL (t)'],['breaking_load_t','Breaking load (t)'],['max_line_pull_kn','Max line pull (kN)'],['slip_ring','Slip ring'],['heave_compensated','Heave compensated']]],
  ['handling','A-frames and handling',[['description','Description'],['type','Type'],['kind','Kind'],['location','Location'],['swl_kg','Safe working load (kg)'],['swl_t','SWL (t)'],['outreach_m','Outreach (m)'],['radius_m','Radius (m)'],['max_clearance_m','Clearance (m)'],['note','Note'],['source_url','Source URL'],['as_of','As of']]],
  ['cargo_cranes','Cargo cranes',[['description','Description'],['type','Type'],['manufacturer','Make'],['location','Location'],['max_reach_m','Max reach (m)'],['outreach_m','Outreach (m)'],['swl_max_reach_kg','SWL at max reach (kg)'],['swl_t','SWL (t)'],['radius_m','Radius (m)'],['note','Note'],['source_url','Source URL'],['as_of','As of']]],
  ['lifting_gear','Lifting gear',[['type','Type'],['location','Location'],['swl_t','SWL (t)'],['outreach_m','Outreach (m)'],['radius_m','Radius (m)'],['note','Note'],['source_url','Source URL'],['as_of','As of']]],
  ['instruments','Science instruments and sensors',[['description','Description'],['manufacturer','Make'],['model','Model'],['kind','Kind or parameter'],['rating','Frequency, range, or depth rating']]],
  ['science_power','Science power',[['description','Description'],['source','Source'],['ac_voltage','AC voltage'],['ac_kw','AC power (kW)']]],
  ['comms','Primary communications',[['description','Description'],['manufacturer','Make'],['model','Model']]]
 ];
 const LIFTING_GEAR_TYPE=[
  ['a_frame','A-frame'],
  ['j_frame','J-frame'],
  ['crane','Crane'],
  ['gantry','Gantry'],
  ['sliding_beam','Sliding beam'],
  ['boom','Boom']
 ];
 const ROLE_LABEL={
  marine_operations:'Marine operations',
  scheduling:'Ship scheduling',
  science_support:'Science / technical support',
  general:'General enquiries'
 };
 const PERSON_FIELDS=[['role','Role'],['name','Name'],['phone','Phone'],['email','Email'],['url','Web page']];
 const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 function plain(v){
  if(v==null||typeof v==='object')return '';
  let s=String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim();
  if(!s)return '';
  s=s.replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g,'-');
  s=s.replace(/[\u2018\u2019\u201a\u201b]/g,"'");
  s=s.replace(/[\u201c\u201d\u201e\u201f]/g,'"');
  let out='';
  for(const ch of s){
   const c=ch.codePointAt(0);
   if((c>=32&&c<=126)||(c>=160&&c<=255))out+=ch;
   else{
    const folded=ch.normalize('NFKD').replace(/[\u0300-\u036f]/g,'');
    if(folded&&/^[\u0020-\u007e]+$/.test(folded))out+=folded;
   }
  }
  return out.trim();
 }
 function pdfFilename(name){
  let slug=plain(name).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  if(slug.length>60)slug=slug.slice(0,60).replace(/-+$/g,'');
  return (slug||'vessel')+'-core-profile.pdf';
 }
 function todayIso(){
  const d=new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 }
 function displayDate(iso){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(iso||'');
  if(!m)return plain(iso);
  const mi=Number(m[2]);
  if(mi<1||mi>12)return plain(iso);
  return String(Number(m[3]))+' '+MONTHS[mi-1]+' '+m[1];
 }
 function fieldValue(fields,id){
  if(!fields||typeof fields!=='object')return '';
  const row=fields[id];
  if(Array.isArray(row))return plain(row.map(x=>x==null?'':String(x)).filter(Boolean).join('; '));
  if(row&&typeof row==='object'&&Object.prototype.hasOwnProperty.call(row,'value'))return fieldValue({v:row.value},'v');
  return plain(row);
 }
 function withUnit(value,unit){
  if(!value)return '';
  return unit?value+' '+unit:value;
 }
 function summaryItems(fields){
  const out=[];
  SUMMARY.forEach(([id,label,unit])=>{
   const value=fieldValue(fields,id);
   if(!value)return;
   out.push({id:id,label:label,value:withUnit(value,unit)});
  });
  return out;
 }
 function softWrap(value){
  const s=String(value==null?'':value);
  if(!s)return s;
  if(s.indexOf(' ')<0&&s.indexOf('@')>0&&s.indexOf('/')<0&&s.length>26)return s.replace('@','\n@');
  if(s.length<30)return s;
  return s.split(/(\s+)/).map(part=>{
   if(/\s/.test(part)||part.length<=34||part.indexOf('/')<0)return part;
   let out='',run=0;
   for(let i=0;i<part.length;i++){
    out+=part[i];
    run++;
    const pathSlash=part[i]==='/'&&part[i+1]&&part[i+1]!=='/'&&part[i-1]!=='/';
    if(pathSlash&&run>=32&&part.length-i-1>6){out+='\n';run=0;}
   }
   return out;
  }).join('');
 }
 function unknownText(v){
  if(v==null||typeof v==='object')return null;
  const s=String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim();
  if(!s)return null;
  const fold=s.replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g,'-');
  if(/^-+$/.test(fold))return null;
  if(/^(n\/a|n\.a\.|na|tbd)$/i.test(fold))return null;
  return s;
 }
 function unknownNum(v){
  const s=unknownText(v);
  if(s==null)return null;
  if(!/^\d+(\.\d+)?$/.test(s))return null;
  const n=Number(s);
  return isFinite(n)?n:null;
 }
 function unknownUrl(v){
  const s=unknownText(v);
  if(!s||!/^https?:\/\//i.test(s))return null;
  return s;
 }
 function unknownDate(v){
  const s=unknownText(v);
  if(!s||!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(s))return null;
  return s;
 }
 function matchLiftingType(raw){
  const s=unknownText(raw);
  if(!s)return null;
  const fold=s.toLowerCase().replace(/[\s-]+/g,'_');
  for(let i=0;i<LIFTING_GEAR_TYPE.length;i++){
   const val=LIFTING_GEAR_TYPE[i][0],lab=LIFTING_GEAR_TYPE[i][1];
   if(s===val||s===lab)return val;
   if(fold===val||fold===lab.toLowerCase().replace(/[\s-]+/g,'_'))return val;
  }
  return null;
 }
 function liftingTypeLabel(v){
  const s=plain(v);
  if(!s)return '';
  const hit=LIFTING_GEAR_TYPE.find(p=>p[0]===s);
  return hit?hit[1]:s;
 }
 function cardValues(card){
  if(!card||typeof card!=='object')return null;
  return card.values&&typeof card.values==='object'?card.values:card;
 }
 function cardHasValues(values){
  if(!values)return false;
  return Object.keys(values).some(k=>values[k]!=null&&String(values[k]).trim()!=='');
 }
 function liftingGearFromCard(cardType,card){
  const values=cardValues(card);
  if(!cardHasValues(values))return null;
  const type=matchLiftingType(values.type)||(cardType==='cargo_cranes'?'crane':matchLiftingType(values.kind));
  let swl=unknownNum(values.swl_t);
  if(swl==null){
   const kg=unknownNum(values.swl_kg);
   if(kg!=null)swl=Math.round(kg)/1000;
  }
  const outreach=unknownNum(values.outreach_m);
  return {
   type:type,
   location:unknownText(values.location),
   swl_t:swl,
   outreach_m:outreach!=null?outreach:unknownNum(values.max_reach_m),
   radius_m:unknownNum(values.radius_m),
   note:unknownText(values.note),
   source_url:unknownUrl(values.source_url),
   as_of:unknownDate(values.as_of)
  };
 }
 function mapLiftingGear(bag){
  const out=[];
  const src=bag&&typeof bag==='object'?bag:{};
  ['handling','cargo_cranes'].forEach(type=>{
   const list=Array.isArray(src[type])?src[type]:[];
   list.forEach(card=>{
    const row=liftingGearFromCard(type,card);
    if(row)out.push(row);
   });
  });
  return out;
 }
 function columnWeight(label){
  const c=String(label||'').toLowerCase();
  if(c==='web page')return 2.15;
  if(c==='description'||c==='value'||c==='tie-down spacing')return 1.7;
  if(c==='email'||c==='wire type'||c==='kind or parameter'||c==='frequency, range, or depth rating'||c==='location')return 1.3;
  if(c==='field')return 1.2;
  if(c==='slip ring'||c==='phone'||c==='use'||c==='air conditioned')return 0.8;
  if(c==='area (m2)'||c==='wire length (m)'||c==='clearance (m)'||c==='max reach (m)'||c==='ac power (kw)')return 0.85;
  return 1;
 }
 function buildEquipment(bag){
  const groups=[];
  CARDS.forEach(([type,group,defs])=>{
   const list=Array.isArray(bag[type])?bag[type]:[];
   const matrix=[];
   list.forEach(card=>{
    if(!card||typeof card!=='object')return;
    const values=card.values&&typeof card.values==='object'?card.values:card;
    const cells={};
    let any=false;
    defs.forEach(([key])=>{
     if(HIDDEN.test(key))return;
     const raw=values[key];
     const value=key==='type'?liftingTypeLabel(raw==null?'':raw):plain(raw==null?'':raw);
     cells[key]=value;
     if(value)any=true;
    });
    if(any)matrix.push(cells);
   });
   if(!matrix.length)return;
   const columns=defs.filter(([key])=>!HIDDEN.test(key)&&matrix.some(cells=>cells[key]));
   if(!columns.length)return;
   groups.push({
    heading:group,
    columns:columns.map(([,label])=>label),
    rows:matrix.map(cells=>columns.map(([key])=>cells[key]||MISSING))
   });
  });
  return groups;
 }
 function buildPersonnel(people){
  if(!people.length)return null;
  const columns=PERSON_FIELDS.filter(([key])=>people.some(p=>p[key]));
  if(!columns.length)return null;
  return {
   heading:'Personnel',
   note:'Role mailboxes for this fictitious example. Not a crew list.',
   columns:columns.map(([,label])=>label),
   rows:people.map(p=>columns.map(([key])=>p[key]||MISSING))
  };
 }
 function buildVesselReport(state,opts){
  const src=state&&typeof state==='object'?state:{};
  const fields=src.fields&&typeof src.fields==='object'?src.fields:{};
  const id=plain(src.id);
  const isDemo=!!src.isDemo||id==='DEMO-KAHUNA';
  const name=fieldValue(fields,'name')||plain(src.name)||'Vessel';
  const date=plain(opts&&opts.date)||todayIso();
  const sections=[];
  SECTIONS.forEach(([sec,heading])=>{
   const rows=[];
   FIELDS.forEach(f=>{
    if(f.sec!==sec)return;
    const value=fieldValue(fields,f.id);
    if(!value)return;
    rows.push({label:f.label,value:value});
   });
   if(rows.length)sections.push({heading:heading,rows:rows});
  });
  const cards=[];
  const bag=src.cards&&typeof src.cards==='object'?Object.assign({},src.cards):{};
  if(!Array.isArray(bag.lifting_gear)||!bag.lifting_gear.length){
   const mapped=mapLiftingGear(bag);
   if(mapped.length)bag.lifting_gear=mapped;
  }
  CARDS.forEach(([type,group,defs])=>{
   const list=Array.isArray(bag[type])?bag[type]:[];
   list.forEach(card=>{
    if(!card||typeof card!=='object')return;
    const values=card.values&&typeof card.values==='object'?card.values:card;
    const rows=[];
    defs.forEach(([key,label])=>{
     if(HIDDEN.test(key))return;
     const raw=values[key];
     const value=key==='type'?liftingTypeLabel(raw==null?'':raw):plain(raw==null?'':raw);
     if(!value)return;
     rows.push({label:label,value:value});
    });
    if(!rows.length)return;
    const description=plain(values.description);
    cards.push({group:group,title:description?group+': '+description:group,rows:rows});
   });
  });
  const contacts=[];
  const people=[];
  if(isDemo&&Array.isArray(src.contacts)){
   src.contacts.forEach(c=>{
    if(!c||typeof c!=='object')return;
    const rows=[];
    const role=ROLE_LABEL[plain(c.role)]||plain(c.role);
    const nameBit=plain(c.name);
    const phone=plain(c.phone);
    const email=plain(c.email);
    const url=plain(c.url);
    if(role)rows.push({label:'Role',value:role});
    if(nameBit)rows.push({label:'Name',value:nameBit});
    if(phone)rows.push({label:'Phone',value:phone});
    if(email)rows.push({label:'Role mailbox',value:email});
    if(url)rows.push({label:'Web page',value:url});
    if(rows.length)contacts.push({title:role||'Role mailbox',rows:rows});
    if(role||nameBit||phone||email||url)people.push({role:role,name:nameBit,phone:phone,email:email,url:url});
   });
  }
  const header=[name];
  if(isDemo)header.push('Fictitious example. Big Kahuna is not a real vessel.');
  else if(/^MV-[0-9]{4}$/.test(id))header.push('Registry id: '+id);
  header.push('Date: '+date);
  const operator=fieldValue(fields,'operator');
  const owner=fieldValue(fields,'owner');
  const summary=summaryItems(fields);
  const equipment=buildEquipment(bag);
  const personnel=buildPersonnel(people);
  const outline=[];
  sections.forEach(sec=>outline.push({title:sec.heading}));
  equipment.forEach(group=>outline.push({title:group.heading}));
  if(personnel)outline.push({title:personnel.heading});
  return {
   title:'Core profile: '+name,
   filename:pdfFilename(name),
   reportTitle:REPORT_TITLE,
   isDemo:isDemo,
   notice:isDemo?DEMO_NOTICE:'',
   banner:isDemo?DEMO_BANNER:'',
   header:header,
   date:date,
   displayDate:displayDate(date),
   footer:FOOTER,
   vesselName:name,
   vesselId:id,
   operator:operator,
   owner:owner,
   imo:fieldValue(fields,'imo'),
   callSign:fieldValue(fields,'cs'),
   summary:summary,
   sections:sections,
   cards:cards,
   equipment:equipment,
   contacts:contacts,
   personnel:personnel,
   outline:outline
  };
 }
 function renderVesselPdf(doc,report){
  if(!doc||!report)return;
  const pageBox=()=>{
   const ps=doc.internal&&doc.internal.pageSize;
   const w=ps&&(typeof ps.getWidth==='function'?ps.getWidth():ps.width);
   const h=ps&&(typeof ps.getHeight==='function'?ps.getHeight():ps.height);
   return {w:w||612,h:h||792};
  };
  const box=pageBox();
  const W=box.w,H=box.h;
  const marginX=48;
  const contentTop=48;
  const contentBottom=H-44;
  const contentW=W-marginX*2;
  const tableTop=contentTop+16;
  const TOC_HEAD=22;
  const TOC_LINE=15;
  let page=1;
  let y=contentTop+8;
  let stopped=false;
  const can=name=>typeof doc[name]==='function';
  const fill=rgb=>{if(can('setFillColor'))doc.setFillColor(rgb[0],rgb[1],rgb[2]);};
  const ink=rgb=>{if(can('setTextColor'))doc.setTextColor(rgb[0],rgb[1],rgb[2]);};
  const font=(style,size)=>{if(can('setFont'))doc.setFont('helvetica',style);if(size&&can('setFontSize'))doc.setFontSize(size);};
  function sync(){
   if(!can('getNumberOfPages'))return;
   const n=doc.getNumberOfPages();
   if(typeof n==='number'&&n>page)page=n;
  }
  function newPage(){
   if(stopped||page>=40){stopped=true;return;}
   if(can('addPage'))doc.addPage();
   page+=1;
   sync();
   y=contentTop;
  }
  function need(h){
   if(stopped)return;
   if(y+h<=contentBottom)return;
   newPage();
  }
  function linesOf(text,width){
   const s=String(text==null?'':text);
   if(!s)return [];
   let out=can('splitTextToSize')?doc.splitTextToSize(s,Math.max(8,width)):[s];
   if(typeof out==='string')out=[out];
   if(!Array.isArray(out))return [s];
   return out.map(part=>String(part)).filter(part=>part.length);
  }
  function textWidth(text){
   if(!can('getTextWidth'))return String(text||'').length*5;
   return doc.getTextWidth(String(text||''));
  }
  function fit(text,maxW){
   const s=String(text||'');
   if(textWidth(s)<=maxW)return s;
   let t=s;
   while(t.length>1&&textWidth(t+'...')>maxW)t=t.slice(0,-1);
   return t+'...';
  }
  function drawWrapped(text,x,yy,width,leading){
   const ls=linesOf(text,width);
   ls.forEach(part=>{
    if(yy>contentBottom){newPage();yy=contentTop;}
    doc.text(part,x,yy);
    yy+=leading;
   });
   return yy;
  }
  function rule(x,yy,w,h,rgb){
   if(!can('rect')||!can('setFillColor'))return;
   fill(rgb);
   doc.rect(x,yy,w,h,'F');
  }
  function drawBand(title){
   const h=18;
   if(can('rect')&&can('setFillColor')){
    fill(NAVY);
    doc.rect(marginX,y,contentW,h,'F');
    fill(ACCENT);
    doc.rect(marginX,y,3.5,h,'F');
    font('bold',10);
    ink(WHITE);
    doc.text(fit(title,contentW-20),marginX+10,y+12.4);
   }else{
    font('bold',12);
    ink(INK);
    doc.text(fit(title,contentW),marginX,y+12);
   }
   y+=h+5;
  }
  function weightsFor(columns){
   return columns.map(columnWeight);
  }
  function columnStyles(columns){
   const weights=weightsFor(columns);
   const sum=weights.reduce((a,b)=>a+b,0)||1;
   const styles={};
   let used=0;
   weights.forEach((w,i)=>{
    const last=i===weights.length-1;
    const width=last?Math.max(16,contentW-used):Math.floor(contentW*w/sum);
    used+=width;
    styles[i]={cellWidth:width,overflow:'linebreak'};
   });
   return styles;
  }
  function drawTable(columns,rows,continued){
   if(!rows||!rows.length||!can('autoTable')||stopped)return;
   const size=columns.length>=7?7.5:columns.length>=5?8:8.5;
   const beforePage=page;
   const beforeY=y;
   doc.autoTable({
    startY:y,
    margin:{top:tableTop,bottom:H-contentBottom,left:marginX,right:marginX},
    tableWidth:contentW,
    head:[columns],
    body:rows.map(row=>row.map(cell=>softWrap(cell))),
    theme:'plain',
    rowPageBreak:'avoid',
    showHead:'everyPage',
    pageBreak:'auto',
    styles:{
     font:'helvetica',
     fontSize:size,
     textColor:INK,
     fillColor:WHITE,
     cellPadding:{top:3.4,right:4,bottom:3.4,left:4},
     overflow:'linebreak',
     valign:'top',
     lineWidth:0
    },
    headStyles:{
     fillColor:HEAD,
     textColor:NAVY,
     fontStyle:'bold',
     fontSize:Math.max(7,size-0.5),
     valign:'middle',
     overflow:'linebreak',
     cellPadding:{top:4,right:4,bottom:4,left:4}
    },
    alternateRowStyles:{fillColor:ZEBRA},
    columnStyles:columnStyles(columns),
    didParseCell:function(data){
     if(!data||!data.cell||data.section!=='body')return;
     if(data.cell.raw===MISSING){
      data.cell.styles.textColor=MUTED;
      data.cell.styles.fontStyle='italic';
     }
    },
    willDrawPage:function(data){
     if(!data||data.pageNumber<2||!continued)return;
     const d=data.doc||doc;
     if(typeof d.setFont!=='function'||typeof d.text!=='function')return;
     d.setFont('helvetica','italic');
     if(typeof d.setFontSize==='function')d.setFontSize(8);
     if(typeof d.setTextColor==='function')d.setTextColor(MUTED[0],MUTED[1],MUTED[2]);
     d.text(fit(continued+' (continued)',contentW),marginX,contentTop+9);
    }
   });
   sync();
   const fy=doc.lastAutoTable&&typeof doc.lastAutoTable.finalY==='number'?doc.lastAutoTable.finalY:null;
   if(page>beforePage)y=(fy==null?contentTop:fy)+14;
   else if(fy!=null&&fy>=beforeY-1)y=fy+14;
   else y=beforeY+32;
   if(y>contentBottom)need(8);
  }
  function begin(title){
   need(100);
   drawBand(title);
   return page;
  }
  function drawBanner(){
   if(!report.banner)return;
   const inner=contentW-22;
   font('bold',9.5);
   const titleLines=linesOf(report.banner,inner);
   font('normal',8);
   const noteLines=report.notice?linesOf(report.notice,inner):[];
   const h=10+titleLines.length*12+(noteLines.length?3+noteLines.length*10.5:0)+8;
   need(h+6);
   if(can('rect')&&can('setFillColor')){
    fill(BANNER_BG);
    doc.rect(marginX,y,contentW,h,'F');
    fill(ACCENT);
    doc.rect(marginX,y,4,h,'F');
   }
   if(can('setDrawColor')&&can('setLineWidth')&&can('rect')){
    doc.setDrawColor(ACCENT[0],ACCENT[1],ACCENT[2]);
    doc.setLineWidth(0.7);
    doc.rect(marginX,y,contentW,h,'S');
   }
   let ty=y+16;
   font('bold',9.5);
   ink(NAVY);
   titleLines.forEach(part=>{doc.text(part,marginX+14,ty);ty+=12;});
   if(noteLines.length){
    ty+=1;
    font('normal',8);
    ink(INK);
    noteLines.forEach(part=>{doc.text(part,marginX+14,ty);ty+=10.5;});
   }
   y+=h+12;
  }
  function drawSummary(){
   const items=Array.isArray(report.summary)?report.summary:[];
   if(!items.length)return;
   const cols=items.length>=4?(items.length%4===1?3:4):items.length>=2?2:1;
   const gap=8;
   const padX=10;
   const padY=8;
   const innerW=contentW-padX*2;
   const colW=(innerW-gap*(cols-1))/cols;
   font('bold',10);
   const valueLines=items.map(item=>{
    font('bold',10);
    return linesOf(item.value,colW);
   });
   const rowCount=Math.ceil(items.length/cols);
   const rowH=[];
   for(let r=0;r<rowCount;r++){
    let h=30;
    for(let c=0;c<cols;c++){
     const i=r*cols+c;
     if(i>=items.length)break;
     h=Math.max(h,14+valueLines[i].length*12);
    }
    rowH.push(h);
   }
   const panelH=padY*2+rowH.reduce((a,b)=>a+b,0);
   const blockH=20+panelH;
   need(blockH+4);
   font('bold',11);
   ink(NAVY);
   doc.text('Key specifications',marginX,y+11);
   rule(marginX,y+15,46,2,ACCENT);
   y+=20;
   const top=y;
   if(can('rect')&&can('setFillColor')){
    fill(PANEL);
    doc.rect(marginX,top,contentW,panelH,'F');
   }
   if(can('setDrawColor')&&can('setLineWidth')&&can('rect')){
    doc.setDrawColor(RULE[0],RULE[1],RULE[2]);
    doc.setLineWidth(0.7);
    doc.rect(marginX,top,contentW,panelH,'S');
   }
   let ry=top+padY;
   for(let r=0;r<rowCount;r++){
    for(let c=0;c<cols;c++){
     const i=r*cols+c;
     if(i>=items.length)break;
     const x=marginX+padX+c*(colW+gap);
     font('bold',7);
     ink(MUTED);
     doc.text(fit(String(items[i].label||'').toUpperCase(),colW),x,ry+9);
     font('bold',10);
     ink(NAVY);
     let vy=ry+22;
     valueLines[i].forEach(part=>{doc.text(part,x,vy);vy+=12;});
    }
    ry+=rowH[r];
   }
   y=top+panelH+14;
  }
  function idLine(){
   const id=report.vesselId||'';
   if(!id)return '';
   if(report.isDemo)return 'Vessel id '+id;
   if(/^MV-[0-9]{4}$/.test(id))return 'Registry id '+id;
   return 'Vessel id '+id;
  }
  function drawCover(){
   font('bold',22);
   ink(NAVY);
   const nameLines=linesOf(report.vesselName||'Vessel',contentW);
   nameLines.forEach(part=>{doc.text(part,marginX,y);y+=26;});
   rule(marginX,y-4,42,2.5,ACCENT);
   y+=10;
   if(report.operator){
    font('normal',11);
    ink(OCEAN);
    y=drawWrapped(report.operator,marginX,y,contentW,14);
    y+=2;
   }
   if(report.owner&&report.owner!==report.operator){
    font('normal',9);
    ink(MUTED);
    y=drawWrapped('Owner: '+report.owner,marginX,y,contentW,12);
    y+=2;
   }
   const meta=[];
   const ident=idLine();
   if(ident)meta.push(ident);
   if(report.imo)meta.push('IMO '+report.imo);
   if(report.callSign)meta.push('Call sign '+report.callSign);
   if(report.displayDate)meta.push('Generated '+report.displayDate);
   if(meta.length){
    font('normal',8.5);
    ink(MUTED);
    y=drawWrapped(meta.join('   |   '),marginX,y,contentW,11);
   }
   y+=8;
   if(can('setDrawColor')&&can('setLineWidth')&&can('line')){
    doc.setDrawColor(RULE[0],RULE[1],RULE[2]);
    doc.setLineWidth(0.6);
    doc.line(marginX,y,marginX+contentW,y);
   }
   y+=12;
   drawBanner();
   drawSummary();
  }
  if(can('setProperties')){
   doc.setProperties({
    title:report.title||REPORT_TITLE,
    subject:REPORT_TITLE,
    author:'ResearchVessels.org',
    creator:'ResearchVessels.org'
   });
  }
  drawCover();
  const entries=(Array.isArray(report.outline)?report.outline:[]).map(item=>({title:item.title,page:1}));
  const tocH=entries.length?TOC_HEAD+entries.length*TOC_LINE+8:0;
  let tocPage=page;
  let tocY=y;
  if(entries.length){
   if(y+Math.min(tocH,contentBottom-contentTop)>contentBottom&&y>contentTop+4)newPage();
   tocPage=page;
   tocY=y;
   let left=tocH;
   while(left>0&&!stopped){
    const space=contentBottom-y;
    if(space<=0){
     const before=page;
     newPage();
     if(stopped||page===before)break;
     continue;
    }
    if(left<=space){y+=left;left=0;}
    else{left-=space;newPage();}
   }
   if(page===tocPage)newPage();
   else if(contentBottom-y<100)newPage();
  }
  const placed=[];
  function section(title){
   const at=begin(title);
   placed.push({title:title,page:stopped?at:page});
  }
  (report.sections||[]).forEach(sec=>{
   if(!sec||!sec.rows||!sec.rows.length)return;
   section(sec.heading||'');
   drawTable(['Field','Value'],sec.rows.map(r=>[String(r.label||''),String(r.value||'')]),sec.heading||'');
  });
  (report.equipment||[]).forEach(group=>{
   if(!group||!group.rows||!group.rows.length)return;
   section(group.heading||'Equipment');
   drawTable(group.columns||[],group.rows,group.heading||'Equipment');
  });
  if(report.personnel&&report.personnel.rows&&report.personnel.rows.length){
   section(report.personnel.heading||'Personnel');
   if(report.personnel.note){
    font('italic',8);
    ink(MUTED);
    const noteLines=linesOf(report.personnel.note,contentW);
    noteLines.forEach(part=>{
     if(y+12>contentBottom)newPage();
     doc.text(part,marginX,y+8);
     y+=11;
    });
    y+=3;
   }
   drawTable(report.personnel.columns||[],report.personnel.rows,report.personnel.heading||'Personnel');
  }
  if(placed.length)report.outline=placed;
  if(entries.length){
   const goto=pg=>{if(can('setPage'))doc.setPage(pg);};
   let p=tocPage;
   let yy=tocY;
   goto(p);
   font('bold',11);
   ink(NAVY);
   doc.text('Contents',marginX,yy+11);
   rule(marginX,yy+15,36,2,ACCENT);
   yy+=TOC_HEAD;
   const drawn=placed.length?placed:entries;
   drawn.forEach(ent=>{
    if(yy+TOC_LINE>contentBottom){
     p+=1;
     goto(p);
     yy=contentTop;
    }
    const label=String(ent.page||'');
    font('normal',9);
    ink(INK);
    const titleText=fit(ent.title,contentW-40);
    const titleW=textWidth(titleText);
    doc.text(titleText,marginX,yy+11);
    font('bold',9);
    const pw=textWidth(label);
    ink(NAVY);
    doc.text(label,marginX+contentW,yy+11,{align:'right'});
    const x1=marginX+titleW+8;
    const x2=marginX+contentW-pw-8;
    if(x2>x1+6&&can('line')&&can('setDrawColor')&&can('setLineWidth')){
     doc.setDrawColor(180,196,208);
     doc.setLineWidth(0.6);
     if(can('setLineDashPattern'))doc.setLineDashPattern([0.4,2.2],0);
     doc.line(x1,yy+8,x2,yy+8);
     if(can('setLineDashPattern'))doc.setLineDashPattern([],0);
    }
    yy+=TOC_LINE;
   });
  }
  const total=(()=>{
   sync();
   return page;
  })();
  const vessel=report.vesselName||'Vessel';
  const when=report.displayDate||report.date||'';
  const credit=report.footer||FOOTER;
  const chrome=can('rect')&&can('setFillColor');
  for(let i=1;i<=total;i++){
   if(can('setPage'))doc.setPage(i);
   if(chrome){
    fill(NAVY);
    doc.rect(0,0,W,26,'F');
    fill(ACCENT);
    doc.rect(0,26,W,3,'F');
    fill(NAVY);
    doc.rect(0,H-30,W,30,'F');
    fill(ACCENT);
    doc.rect(0,H-30,W,2.5,'F');
   }
   font('bold',8);
   ink(chrome?WHITE:INK);
   const rightLabel=REPORT_TITLE;
   const nameMax=Math.max(80,contentW-textWidth(rightLabel)-16);
   doc.text(fit(vessel,nameMax),marginX,17);
   font('normal',8);
   doc.text(rightLabel,W-marginX,17,{align:'right'});
   font('normal',8);
   doc.text(when,marginX,H-12);
   doc.text(credit,W/2,H-12,{align:'center'});
   doc.text('Page '+i+' of '+total,W-marginX,H-12,{align:'right'});
  }
 }
 const api={
  buildVesselReport:buildVesselReport,
  renderVesselPdf:renderVesselPdf,
  pdfFilename:pdfFilename,
  mapLiftingGear:mapLiftingGear,
  FOOTER:FOOTER,
  DEMO_NOTICE:DEMO_NOTICE,
  DEMO_BANNER:DEMO_BANNER,
  MISSING:MISSING,
  REPORT_TITLE:REPORT_TITLE
 };
 if(root){
  root.RV_CORE_REPORT=api;
  if(root.RV_CORE){
   root.RV_CORE.buildVesselReport=buildVesselReport;
   root.RV_CORE.pdfFilename=pdfFilename;
   root.RV_CORE.renderVesselPdf=renderVesselPdf;
  }
 }
})(typeof window!=='undefined'?window:this);
