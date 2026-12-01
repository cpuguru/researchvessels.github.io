/* Plain Core profile report for the operator portal. No DOM and no PDF library.
   Strings stay plain text. The footer does not name or link to any company. */
(function(root){
 'use strict';
 const FOOTER='A feature of ResearchVessels.org';
 const DEMO_NOTICE='Example only. Big Kahuna is a fictitious ship. These values are a sample you can overwrite. Nothing is published from this page.';
 const HIDDEN=/serial|rating_code|deficien|condition|contact|problem|comment/i;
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
  {id:'hull_type',sec:'core-propulsion',label:'Hull type'},
  {id:'ice_class',sec:'core-propulsion',label:'Ice class'},
  {id:'propulsion_type',sec:'core-propulsion',label:'Propulsion type'},
  {id:'shaft_hp',sec:'core-propulsion',label:'Shaft horsepower'},
  {id:'bow_thruster_type',sec:'core-propulsion',label:'Bow thruster type'},
  {id:'bow_thruster_hp',sec:'core-propulsion',label:'Bow thruster horsepower'},
  {id:'stern_thruster_type',sec:'core-propulsion',label:'Stern thruster type'},
  {id:'stern_thruster_hp',sec:'core-propulsion',label:'Stern thruster horsepower'},
  {id:'dp_class',sec:'core-propulsion',label:'Dynamic positioning class'},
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
  {id:'van_sea_water',sec:'core-service',label:'Van seawater'}
 ];
 const CARDS=[
  ['labs','Laboratories',[['description','Description'],['use','Use'],['area_m2','Area (m2)'],['air_conditioned','Air conditioned']]],
  ['work_decks','Working decks',[['description','Description'],['area_m2','Area (m2)'],['deck_load_kg_m2','Deck load (kg/m2)'],['tie_down_spacing','Tie-down spacing']]],
  ['winches','Winches',[['description','Description'],['manufacturer','Make'],['model','Model'],['wire_type','Wire type'],['wire_length_m','Wire length (m)'],['max_line_pull_kn','Max line pull (kN)'],['slip_ring','Slip ring']]],
  ['handling','A-frames and handling',[['description','Description'],['kind','Kind'],['location','Location'],['swl_kg','Safe working load (kg)'],['max_clearance_m','Clearance (m)']]],
  ['cargo_cranes','Cargo cranes',[['description','Description'],['manufacturer','Make'],['max_reach_m','Max reach (m)'],['swl_max_reach_kg','SWL at max reach (kg)']]],
  ['instruments','Science instruments and sensors',[['description','Description'],['manufacturer','Make'],['model','Model'],['kind','Kind or parameter'],['rating','Frequency, range, or depth rating']]],
  ['science_power','Science power',[['description','Description'],['source','Source'],['ac_voltage','AC voltage'],['ac_kw','AC power (kW)']]],
  ['comms','Primary communications',[['description','Description'],['manufacturer','Make'],['model','Model']]]
 ];
 const ROLE_LABEL={
  marine_operations:'Marine operations',
  scheduling:'Ship scheduling',
  science_support:'Science / technical support',
  general:'General enquiries'
 };
 function plain(v){
  if(v==null||typeof v==='object')return '';
  return String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim();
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
 function fieldValue(fields,id){
  if(!fields||typeof fields!=='object')return '';
  const row=fields[id];
  if(row&&typeof row==='object'&&!Array.isArray(row)&&Object.prototype.hasOwnProperty.call(row,'value'))return plain(row.value);
  return plain(row);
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
  const bag=src.cards&&typeof src.cards==='object'?src.cards:{};
  CARDS.forEach(([type,group,defs])=>{
   const list=Array.isArray(bag[type])?bag[type]:[];
   list.forEach(card=>{
    if(!card||typeof card!=='object')return;
    const values=card.values&&typeof card.values==='object'?card.values:card;
    const rows=[];
    defs.forEach(([key,label])=>{
     if(HIDDEN.test(key))return;
     const value=plain(values[key]);
     if(!value)return;
     rows.push({label:label,value:value});
    });
    if(!rows.length)return;
    const description=plain(values.description);
    cards.push({group:group,title:description?group+': '+description:group,rows:rows});
   });
  });
  const contacts=[];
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
   });
  }
  const header=[name];
  if(isDemo)header.push('Fictitious example. Big Kahuna is not a real vessel.');
  else if(/^MV-[0-9]{4}$/.test(id))header.push('Registry id: '+id);
  header.push('Date: '+date);
  return {
   title:'Core profile: '+name,
   filename:pdfFilename(name),
   isDemo:isDemo,
   notice:isDemo?DEMO_NOTICE:'',
   header:header,
   date:date,
   footer:FOOTER,
   sections:sections,
   cards:cards,
   contacts:contacts
  };
 }
 const api={buildVesselReport:buildVesselReport,pdfFilename:pdfFilename,FOOTER:FOOTER,DEMO_NOTICE:DEMO_NOTICE};
 if(root){
  root.RV_CORE_REPORT=api;
  if(root.RV_CORE){
   root.RV_CORE.buildVesselReport=buildVesselReport;
   root.RV_CORE.pdfFilename=pdfFilename;
  }
 }
})(typeof window!=='undefined'?window:this);
