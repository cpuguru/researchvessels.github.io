/* Voluntary Core profile inside the operator portal (operators.html) and the public
   vessel page (vessel.html). No network writes: preview builds a suggestion, a
   section can be stored in this browser only, and the equipment change file is
   the same rv-equipment-change/1 download plus mailto the equipment editor used.
   Strings from the registry become text nodes or input values only. */
(function(){
 'use strict';
 const h=(...a)=>window.RV.h(...a);
 const own=(o,k)=>o!=null&&typeof o==='object'&&Object.prototype.hasOwnProperty.call(o,k);
 const str=x=>x==null?'':String(x);
 const clean=s=>str(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'');
 const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
 const EMAIL=/^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(\.[A-Za-z0-9-]{1,63})*\.[A-Za-z]{2,24}$/;
 const L22=/^TOOL\d{4}$/;
 const PERSONAL=/^[a-z]+[._-][a-z]+$|^[a-z]\.?[a-z]{2,}$/i;
 const ROLEW=/ops|operation|marine|ship|vessel|science|tech|info|office|schedul|enquir|contact|admin|support|research|fleet|desk|team|group/i;
 const KN=0.514444, DAY=86400, NM=1852;
 const CLASS_SOCIETY=[['LR',"Lloyd's Register (LR)"],['DNV','DNV'],['BV','Bureau Veritas (BV)'],['ABS','American Bureau of Shipping (ABS)'],['GL','Germanischer Lloyd (GL)'],['RINA','RINA'],['NK','Nippon Kaiji Kyokai (ClassNK)'],['CCS','China Classification Society (CCS)'],['other','Other (name the society in class notation)']];
 const ICE_CLASS_SYSTEM=[['polar_class','IACS Polar Class'],['finnish_swedish','Finnish-Swedish ice class'],['class_society','Class society ice notation'],['canadian_arctic','Canadian Arctic Class'],['other','Other ice rule system']];
 const DP_IMO=[['0','None (IMO equipment class 0)'],['1','IMO equipment class 1'],['2','IMO equipment class 2'],['3','IMO equipment class 3']];
 const CAPABILITY_TAGS=[['seismic_2d','2D seismic'],['seismic_3d','3D seismic'],['trawl','Trawl'],['fisheries_acoustics','Fisheries acoustics'],['coring_piston','Piston coring'],['multibeam_deep','Deep multibeam'],['rov_support','ROV support'],['auv_support','AUV support'],['hov_support','HOV support'],['mooring_ops','Mooring operations'],['ice_operations','Ice operations'],['drilling','Drilling'],['clean_chemistry','Clean chemistry']];
 const LIFTING_GEAR_TYPE=[['a_frame','A-frame'],['j_frame','J-frame'],['crane','Crane'],['gantry','Gantry'],['sliding_beam','Sliding beam'],['boom','Boom']];
 const CARD_TYPES=['labs','work_decks','winches','handling','cargo_cranes','instruments','science_power','comms'];
 const CARD_TITLE={labs:'Laboratories',work_decks:'Working decks',winches:'Winches',handling:'A-frames and handling',cargo_cranes:'Cargo cranes',instruments:'Science instruments and sensors',science_power:'Science power',comms:'Primary communications'};
 const DEFAULT_CAT={labs:'labs',work_decks:'other',winches:'winches',handling:'handling',cargo_cranes:'handling',instruments:'acoustics',science_power:'other',comms:'comms'};
 const DEFAULT_OTHER={work_decks:'Work deck',science_power:'Science power'};
 const PREFER=/multibeam|adcp|sub-bottom|subbottom|usbl|echosounder|echo sounder|split-beam|single-beam|\bctd\b|thermosalinograph|met station|data acquisition|\brov\b|\bauv\b/i;

 const SECTIONS=[
  {id:'core-identity',title:'Identity and registry',blurb:'Name, operating institution, owner, home port, IMO, call sign, builder and year built. MMSI, flag, status and the ship web page are the same fields the update form already collected.'},
  {id:'core-specs',title:'Dimensions',blurb:'Length overall, beam, navigational draft, full-load displacement and gross tonnage. Prefer ITC tonnage and label it as such.'},
  {id:'core-speed',title:'Speed and endurance',blurb:'Cruise and maximum speed, range, endurance and what usually limits endurance (fuel, water or stores). Speeds are in knots.'},
  {id:'core-capacity',title:'Berths and crew counts',blurb:'Counts only. Do not enter names of crew, technicians or shore staff.'},
  {id:'core-propulsion',title:'Hull, propulsion and dynamic positioning',blurb:'Hull type, propulsion, shaft horsepower, bow and stern thrusters, and DP class when the ship has dynamic positioning.'},
  {id:'core-refit',title:'Last conversion and dates',blurb:'Last conversion, inspection date, last overhaul and last drydock. These dates are part of the public profile.'},
  {id:'core-service',title:'Ship service, data and vans',blurb:'Ship-service voltage, the underway data system, internet, and van positions, power and seawater.'},
  {id:'eq-editor',title:'Equipment cards',blurb:'Short cards for the gear this ship actually carries. Not a full inventory of every sensor. Do not enter serial numbers, deficiencies or condition ratings. Dimensions and other specs are in the sections above. Old equipment and specs links open this section.'},
  {id:'core-contacts',title:'Role mailboxes',blurb:'Carried over from the equipment editor. A role mailbox only (for example marineops@institution.edu), plus an optional web page. Do not enter a person\'s name. The address is for the editor and is not a field on the public vessel page.'},
  {id:'core-review',title:'Send for review',blurb:'Include only the sections you want to send. Preview shows your suggested changes. Nothing is published from this page. Questions: ships@oceandata.org.'}
 ];
 const PARTS=['core-identity','core-specs','core-speed','core-capacity','core-propulsion','core-refit','core-service'].concat(CARD_TYPES,['core-contacts']);

 /* id, section, label, kind, max, help, vessel key, profile key + SI factor, core key, extra label test, numeric extra */
 const FIELDS=[
  {id:'name',sec:'core-identity',label:'Vessel name',max:160,vessel:'name'},
  {id:'operator',sec:'core-identity',label:'Operating institution',max:200,vessel:'operator'},
  {id:'owner',sec:'core-identity',label:'Owner',max:200,vessel:'owner'},
  {id:'homeport',sec:'core-identity',label:'Home port',max:160,vessel:'homeport',profile:['homeport',1,'text']},
  {id:'imo',sec:'core-identity',label:'IMO number',max:16,vessel:'imo',help:'7 digits. Leave blank if the ship has no IMO.',inputmode:'numeric'},
  {id:'cs',sec:'core-identity',label:'Call sign',max:16,vessel:'cs'},
  {id:'builder',sec:'core-identity',label:'Builder',max:160,core:'builder',extra:/^builder\b/i},
  {id:'built',sec:'core-identity',label:'Year built',max:4,vessel:'built',core:'year_built',kind:'year',inputmode:'numeric'},
  {id:'mmsi',sec:'core-identity',label:'MMSI',max:9,vessel:'mmsi',help:'9 digits, when the ship has one.',inputmode:'numeric',carry:true},
  {id:'flag',sec:'core-identity',label:'Flag state',max:80,vessel:'country',help:'For example: US.',carry:true},
  {id:'status',sec:'core-identity',label:'Status',kind:'status',carry:true,help:'Active, out of service, or under construction. After review, the public page uses the registry status vocabulary.'},
  {id:'url',sec:'core-identity',label:'Ship web page',max:300,kind:'url',carry:true,help:'The operating institution page when we have one. A second public link is noted underneath.'},
  {id:'class_society',sec:'core-identity',label:'Classification society',kind:'enum',options:CLASS_SOCIETY,core:'class_society',help:'Short society code as published. Use other when the society is not in the list, and put the name in class notation.'},
  {id:'class_notation',sec:'core-identity',label:'Class notation',max:240,core:'class_notation',help:'The full class string as published. Do not normalize.'},
  {id:'official_registry_number',sec:'core-identity',label:'Official registry number',max:40,core:'official_registry_number'},
  {id:'len',sec:'core-specs',label:'Length overall (m)',max:12,vessel:'len',core:'loa_m',kind:'decimal',profile:['length',1],inputmode:'decimal'},
  {id:'beam',sec:'core-specs',label:'Beam (m)',max:12,core:'beam_m',kind:'decimal',profile:['beam',1],extra:/^beam\b/i,numeric:true,inputmode:'decimal'},
  {id:'draft',sec:'core-specs',label:'Navigational draft (m)',max:12,core:'draft_m',kind:'decimal',profile:['draft',1],extra:/draft/i,numeric:true,inputmode:'decimal'},
  {id:'displacement',sec:'core-specs',label:'Full-load displacement (t)',max:12,core:'displacement_t',kind:'decimal',extra:/displacement/i,numeric:true,inputmode:'decimal'},
  {id:'gt',sec:'core-specs',label:'Gross tonnage (ITC)',max:12,vessel:'gt',core:'gross_tonnage_itc',kind:'decimal',profile:['gross_tonnage',1],inputmode:'decimal',help:'Prefer the ITC figure when you have it.'},
  {id:'speed_cruise_kn',sec:'core-speed',label:'Cruise speed (kn)',max:12,core:'speed_cruise_kn',kind:'decimal',profile:['speed_cruise',KN],extra:/^cruising speed$/i,numeric:true,inputmode:'decimal'},
  {id:'speed_max_kn',sec:'core-speed',label:'Maximum speed (kn)',max:12,core:'speed_max_kn',kind:'decimal',extra:/max(?:imum)? speed/i,numeric:true,inputmode:'decimal'},
  {id:'range_nm',sec:'core-speed',label:'Range at cruise (nm)',max:12,core:'range_nm',kind:'decimal',profile:['range',NM],inputmode:'decimal'},
  {id:'endurance_days',sec:'core-speed',label:'Endurance (days)',max:8,core:'endurance_days',kind:'decimal',profile:['endurance',DAY],inputmode:'decimal'},
  {id:'endurance_limited_by',sec:'core-speed',label:'Endurance limited by',max:80,core:'endurance_limited_by',help:'For example: fuel, water, or stores.'},
  {id:'berths',sec:'core-capacity',label:'Science berths',max:6,vessel:'berths',core:'science_berths',kind:'int',profile:['berths_science',1],inputmode:'numeric',help:'Overnight science berths.'},
  {id:'crew_berths',sec:'core-capacity',label:'Crew berths',max:6,core:'crew_berths',kind:'int',inputmode:'numeric'},
  {id:'crew',sec:'core-capacity',label:'Normal crew',max:6,core:'crew',kind:'int',profile:['crew',1],inputmode:'numeric',help:'Typical number of crew. Not a list of names.'},
  {id:'technicians',sec:'core-capacity',label:'Technicians',max:6,core:'technicians',kind:'int',inputmode:'numeric',help:'Typical number of marine technicians. Not a list of names.'},
  {id:'persons_on_board_max',sec:'core-capacity',label:'Persons on board (max)',max:6,core:'persons_on_board_max',kind:'int',inputmode:'numeric',help:'Certified total complement. Do not add berth counts to get this number.'},
  {id:'hull_type',sec:'core-propulsion',label:'Hull type',max:80,core:'hull_type',extra:/hull type|type of ship/i},
  {id:'ice_class',sec:'core-propulsion',label:'Ice class',max:40,core:'ice_class',help:'For example: none, or a class notation such as ICE-1C. Leave blank when unknown. Do not invent none.'},
  {id:'ice_class_system',sec:'core-propulsion',label:'Ice class system',kind:'enum',options:ICE_CLASS_SYSTEM,core:'ice_class_system',help:'Which rule system the ice class uses. A second rating stays in class notation.'},
  {id:'propulsion_type',sec:'core-propulsion',label:'Propulsion type',max:80,core:'propulsion_type',extra:/^propulsion\b/i},
  {id:'shaft_hp',sec:'core-propulsion',label:'Shaft horsepower',max:12,core:'shaft_hp',kind:'decimal',inputmode:'decimal'},
  {id:'bow_thruster_type',sec:'core-propulsion',label:'Bow thruster type',max:80,core:'bow_thruster_type',help:'For example: tunnel, or none.'},
  {id:'bow_thruster_hp',sec:'core-propulsion',label:'Bow thruster horsepower',max:12,core:'bow_thruster_hp',kind:'decimal',inputmode:'decimal'},
  {id:'stern_thruster_type',sec:'core-propulsion',label:'Stern thruster type',max:80,core:'stern_thruster_type',help:'Use none when the ship has no stern thruster.'},
  {id:'stern_thruster_hp',sec:'core-propulsion',label:'Stern thruster horsepower',max:12,core:'stern_thruster_hp',kind:'decimal',inputmode:'decimal'},
  {id:'dp_class',sec:'core-propulsion',label:'Dynamic positioning class',max:40,core:'dp_class',extra:/dynamic positioning|^dp class$/i,help:'Verbatim notation as published, for example DP-1 or none. The IMO integer class is a separate field.'},
  {id:'dp_imo_class',sec:'core-propulsion',label:'IMO DP class',kind:'enum',options:DP_IMO,core:'dp_imo_class',help:'IMO MSC.1/Circ.645 equipment class. Choose none when the source says the ship has no DP. Leave blank when unknown. Do not infer a class from the words dynamic positioning alone.'},
  {id:'dp_notation',sec:'core-propulsion',label:'DP notation',max:80,core:'dp_notation',help:'Verbatim class society DP notation, for example DYNAPOS AM/AT R or DP(AM).'},
  {id:'rebuilt_year',sec:'core-refit',label:'Last conversion (year)',max:4,vessel:'rebuilt_year',kind:'year',inputmode:'numeric',help:'Last hull stretch, midlife refit, or major conversion. Leave blank if none.'},
  {id:'rebuilt_note',sec:'core-refit',label:'Rebuild note',max:120,vessel:'rebuilt_note',carry:true,help:'For example: lengthened 12 m; new propulsion.'},
  {id:'rebuilt_source',sec:'core-refit',label:'Rebuild source',max:300,vessel:'rebuilt_source',carry:true,help:'URL or document citation for the conversion.'},
  {id:'inspection_date',sec:'core-refit',label:'Inspection date',kind:'date',core:'inspection_date'},
  {id:'last_overhaul',sec:'core-refit',label:'Last overhaul',kind:'date',core:'last_overhaul'},
  {id:'last_drydock',sec:'core-refit',label:'Last drydock',kind:'date',core:'last_drydock'},
  {id:'primary_voltage',sec:'core-service',label:'Ship-service voltage',max:80,core:'primary_voltage',help:'For example: 480 V, 60 Hz.'},
  {id:'underway_data_system',sec:'core-service',label:'Underway data system',max:120,core:'underway_data_system'},
  {id:'internet',sec:'core-service',label:'Internet',max:160,core:'internet',help:'For example: Starlink and FleetBroadband.'},
  {id:'van_positions',sec:'core-service',label:'Van positions',max:6,core:'van_positions',kind:'int',inputmode:'numeric'},
  {id:'van_power',sec:'core-service',label:'Van power',max:80,core:'van_power'},
  {id:'van_sea_water',sec:'core-service',label:'Van seawater',max:40,core:'van_sea_water',kind:'yesno'},
  {id:'noise_standard',sec:'core-service',label:'Noise standard',max:80,core:'noise_standard',help:'The named standard, for example ICES CRR 209 or DNV Silent-R. Not a yes/no. Fill only when an operator or class statement names it.'},
  {id:'has_moon_pool',sec:'core-service',label:'Moon pool',core:'has_moon_pool',kind:'yesno',help:'A shaft through the hull for deploying gear. Drop keels, gondolas and gates are not moon pools.'},
  {id:'moon_pool_length_m',sec:'core-service',label:'Moon pool length (m)',max:12,core:'moon_pool_length_m',kind:'decimal',inputmode:'decimal'},
  {id:'moon_pool_width_m',sec:'core-service',label:'Moon pool width (m)',max:12,core:'moon_pool_width_m',kind:'decimal',inputmode:'decimal'},
  {id:'supports_rov',sec:'core-service',label:'ROV support',core:'supports_rov',kind:'yesno',help:'Published launch and recovery support. Name vehicles in a note on the equipment cards.'},
  {id:'supports_auv',sec:'core-service',label:'AUV support',core:'supports_auv',kind:'yesno'},
  {id:'supports_hov',sec:'core-service',label:'HOV support',core:'supports_hov',kind:'yesno'},
  {id:'fuel_capacity_m3',sec:'core-service',label:'Fuel capacity (m3)',max:12,core:'fuel_capacity_m3',kind:'decimal',inputmode:'decimal'},
  {id:'fresh_water_capacity_m3',sec:'core-service',label:'Fresh water capacity (m3)',max:12,core:'fresh_water_capacity_m3',kind:'decimal',inputmode:'decimal'},
  {id:'installed_power_kw',sec:'core-service',label:'Installed power (kW)',max:12,core:'installed_power_kw',kind:'decimal',inputmode:'decimal',help:'Total installed power. Say in source notes what the number covers.'},
  {id:'has_helideck',sec:'core-service',label:'Helideck',core:'has_helideck',kind:'yesno'},
  {id:'helideck_d_value_m',sec:'core-service',label:'Helideck D-value (m)',max:12,core:'helideck_d_value_m',kind:'decimal',inputmode:'decimal'},
  {id:'helicopter_hangar_capacity',sec:'core-service',label:'Helicopter hangar capacity',max:6,core:'helicopter_hangar_capacity',kind:'int',inputmode:'numeric',help:'How many helicopters the hangar is published as holding.'},
  {id:'normal_operating_area',sec:'core-service',label:'Normal operating area',max:160,core:'normal_operating_area',help:'Where the ship normally works, as the operator states it.'},
  {id:'capability_tags',sec:'core-service',label:'Capability tags',kind:'tags',options:CAPABILITY_TAGS,core:'capability_tags',max:300,help:'What the ship is published as suitable for. Assign only from an operator or class statement.'}
 ];
 const CARD_FIELDS={
  labs:[['description','Description',160],['use','Use',120],['area_m2','Area (m2)',12,'decimal'],['air_conditioned','Air conditioned',0,'yesno']],
  work_decks:[['description','Description',160],['area_m2','Area (m2)',12,'decimal'],['deck_load_kg_m2','Deck load (kg/m2)',12,'decimal'],['tie_down_spacing','Tie-down spacing',80]],
  winches:[['description','Description',160],['manufacturer','Make',80],['model','Model',80],['purpose','Purpose',80],['wire_type','Wire type',80],['diameter_mm','Diameter (mm)',12,'decimal'],['wire_length_m','Wire length (m)',12,'decimal'],['swl_t','SWL (t)',12,'decimal'],['breaking_load_t','Breaking load (t)',12,'decimal'],['max_line_pull_kn','Max line pull (kN)',12,'decimal'],['slip_ring','Slip ring',0,'yesno'],['heave_compensated','Heave compensated',0,'yesno']],
  handling:[['description','Description',160],['type','Type',40,'enum'],['kind','Kind',80],['location','Location',80],['swl_kg','Safe working load (kg)',12,'decimal'],['swl_t','SWL (t)',12,'decimal'],['outreach_m','Outreach (m)',12,'decimal'],['radius_m','Radius (m)',12,'decimal'],['max_clearance_m','Clearance (m)',12,'decimal'],['note','Note',160],['source_url','Source URL',300],['as_of','As of',10,'date']],
  cargo_cranes:[['description','Description',160],['type','Type',40,'enum'],['manufacturer','Make',80],['location','Location',80],['max_reach_m','Max reach (m)',12,'decimal'],['outreach_m','Outreach (m)',12,'decimal'],['swl_max_reach_kg','SWL at max reach (kg)',12,'decimal'],['swl_t','SWL (t)',12,'decimal'],['radius_m','Radius (m)',12,'decimal'],['note','Note',160],['source_url','Source URL',300],['as_of','As of',10,'date']],
  instruments:[['description','Description',160],['manufacturer','Make',80],['model','Model',80],['kind','Kind or parameter',80],['rating','Frequency, range, or depth rating',80]],
  science_power:[['description','Description',160],['source','Power source',80],['ac_voltage','AC voltage',40],['ac_kw','AC power (kW)',12,'decimal']],
  comms:[['description','Description',160],['manufacturer','Make',80],['model','Model',80]]
 };
 const CORE_FROM={
  builder:'builder',year_built:'built',loa_m:'len',beam_m:'beam',draft_m:'draft',displacement_t:'displacement',gross_tonnage_itc:'gt',
  speed_cruise_kn:'speed_cruise_kn',speed_max_kn:'speed_max_kn',range_nm:'range_nm',endurance_days:'endurance_days',endurance_limited_by:'endurance_limited_by',
  science_berths:'berths',crew_berths:'crew_berths',crew:'crew',technicians:'technicians',persons_on_board_max:'persons_on_board_max',hull_type:'hull_type',ice_class:'ice_class',ice_class_system:'ice_class_system',class_society:'class_society',class_notation:'class_notation',official_registry_number:'official_registry_number',propulsion_type:'propulsion_type',shaft_hp:'shaft_hp',
  bow_thruster_type:'bow_thruster_type',bow_thruster_hp:'bow_thruster_hp',stern_thruster_type:'stern_thruster_type',stern_thruster_hp:'stern_thruster_hp',dp_class:'dp_class',dp_imo_class:'dp_imo_class',dp_notation:'dp_notation',
  primary_voltage:'primary_voltage',underway_data_system:'underway_data_system',internet:'internet',van_positions:'van_positions',van_power:'van_power',van_sea_water:'van_sea_water',
  noise_standard:'noise_standard',has_moon_pool:'has_moon_pool',moon_pool_length_m:'moon_pool_length_m',moon_pool_width_m:'moon_pool_width_m',supports_rov:'supports_rov',supports_auv:'supports_auv',supports_hov:'supports_hov',
  fuel_capacity_m3:'fuel_capacity_m3',fresh_water_capacity_m3:'fresh_water_capacity_m3',installed_power_kw:'installed_power_kw',has_helideck:'has_helideck',helideck_d_value_m:'helideck_d_value_m',helicopter_hangar_capacity:'helicopter_hangar_capacity',normal_operating_area:'normal_operating_area',capability_tags:'capability_tags',
  inspection_date:'inspection_date',last_overhaul:'last_overhaul',last_drydock:'last_drydock'
 };
 const FIELD_CORE={};
 FIELDS.forEach(f=>{if(f.core)FIELD_CORE[f.id]=f.core});
 const REGISTRY_CHANGE={name:'name',operator:'operator',owner:'owner',homeport:'homeport',imo:'imo',cs:'cs',built:'built',mmsi:'mmsi',flag:'country',status:'status',url:'url',len:'len',gt:'gt',berths:'berths',rebuilt_year:'rebuilt_year',rebuilt_note:'rebuilt_note',rebuilt_source:'rebuilt_source'};

 const PUBLIC_SCALARS=[
  ['builder','Builder'],['year_built','Year built'],['loa_m','Length overall','m'],['beam_m','Beam','m'],['draft_m','Navigational draft','m'],
  ['displacement_t','Full-load displacement','t'],['gross_tonnage_itc','Gross tonnage (ITC)'],['speed_cruise_kn','Cruise speed','kn'],['speed_max_kn','Maximum speed','kn'],
  ['range_nm','Range at cruise','nm'],['endurance_days','Endurance','days'],['endurance_limited_by','Endurance limited by'],
  ['science_berths','Science berths'],['crew_berths','Crew berths'],['crew','Normal crew'],['technicians','Technicians'],
  ['hull_type','Hull type'],['ice_class','Ice class'],['propulsion_type','Propulsion'],['shaft_hp','Shaft horsepower','hp'],
  ['bow_thruster_type','Bow thruster'],['bow_thruster_hp','Bow thruster horsepower','hp'],['stern_thruster_type','Stern thruster'],['stern_thruster_hp','Stern thruster horsepower','hp'],
  ['dp_class','Dynamic positioning'],['last_conversion','Last conversion'],
  ['inspection_date','Inspection date'],['last_overhaul','Last overhaul'],['last_drydock','Last drydock'],
  ['primary_voltage','Ship-service voltage'],['underway_data_system','Underway data system'],
  ['internet','Internet'],['van_positions','Van positions'],['van_power','Van power'],['van_sea_water','Van seawater']
 ];
 const PUBLIC_GROUPS=[
  ['Classification',[['class_society','Classification society'],['class_notation','Class notation'],['official_registry_number','Official registry number']]],
  ['Ice',[['ice_class_system','Ice class system']]],
  ['Dynamic positioning',[['dp_imo_class','IMO DP class'],['dp_notation','DP notation']]],
  ['Acoustics',[['noise_standard','Noise standard']]],
  ['Science support',[['has_moon_pool','Moon pool'],['moon_pool_length_m','Moon pool length','m'],['moon_pool_width_m','Moon pool width','m'],['supports_rov','ROV support'],['supports_auv','AUV support'],['supports_hov','HOV support'],['capability_tags','Capability tags']]],
  ['Accommodation',[['persons_on_board_max','Persons on board (max)']]],
  ['Tanks and power',[['fuel_capacity_m3','Fuel capacity','m3'],['fresh_water_capacity_m3','Fresh water capacity','m3'],['installed_power_kw','Installed power','kW']]],
  ['Helideck',[['has_helideck','Helideck'],['helideck_d_value_m','Helideck D-value','m'],['helicopter_hangar_capacity','Helicopter hangar capacity']]],
  ['Operating area',[['normal_operating_area','Normal operating area']]]
 ];
 const PUBLIC_CARDS=[
  ['labs','Laboratories',[['description','Description'],['use','Use'],['area_m2','Area (m2)'],['air_conditioned','Air conditioned']]],
  ['work_decks','Working decks',[['description','Description'],['area_m2','Area (m2)'],['deck_load_kg_m2','Deck load (kg/m2)'],['tie_down_spacing','Tie-down spacing']]],
  ['winches','Winches',[['description','Description'],['manufacturer','Make'],['model','Model'],['purpose','Purpose'],['wire_type','Wire type'],['diameter_mm','Diameter (mm)'],['wire_length_m','Wire length (m)'],['swl_t','SWL (t)'],['breaking_load_t','Breaking load (t)'],['max_line_pull_kn','Max line pull (kN)'],['slip_ring','Slip ring'],['heave_compensated','Heave compensated']]],
  ['handling','A-frames and handling',[['description','Description'],['type','Type'],['kind','Kind'],['location','Location'],['swl_kg','Safe working load (kg)'],['swl_t','SWL (t)'],['outreach_m','Outreach (m)'],['radius_m','Radius (m)'],['max_clearance_m','Clearance (m)'],['note','Note'],['source_url','Source URL'],['as_of','As of']]],
  ['cargo_cranes','Cargo cranes',[['description','Description'],['type','Type'],['manufacturer','Make'],['location','Location'],['max_reach_m','Max reach (m)'],['outreach_m','Outreach (m)'],['swl_max_reach_kg','SWL at max reach (kg)'],['swl_t','SWL (t)'],['radius_m','Radius (m)'],['note','Note'],['source_url','Source URL'],['as_of','As of']]],
  ['lifting_gear','Lifting gear',[['type','Type'],['location','Location'],['swl_t','SWL (t)'],['outreach_m','Outreach (m)'],['radius_m','Radius (m)'],['note','Note'],['source_url','Source URL'],['as_of','As of']]],
  ['instruments','Science instruments and sensors',[['description','Description'],['manufacturer','Make'],['model','Model'],['kind','Kind'],['rating','Frequency, range, or depth rating']]],
  ['science_power','Science power',[['description','Description'],['source','Source'],['ac_voltage','AC voltage'],['ac_kw','AC power (kW)']]],
  ['comms','Primary communications',[['description','Description'],['manufacturer','Make'],['model','Model']]]
 ];

 let st=null, pickEl=null, builtShell=false, previewBlobs=[];
 const els={fields:{}};

 function vocab(){return window.RV_EQ_VOCAB||{categories:[],roles:[],contact_roles:[],languages:[]}}
 function equipRec(id){
  const D=window.RV_EQUIP;
  if(!D||!D.vessels||!own(D.vessels,id))return null;
  const r=D.vessels[id];
  return r&&typeof r==='object'?r:null;
 }
 function isR2RItem(it){
  const src=str(it&&it.prov&&it.prov.source);
  return /R2R|Rolling Deck/i.test(src)||/-r2r-/.test(str(it&&it.id));
 }
 function rid(){const a=new Uint8Array(6);if(window.crypto&&crypto.getRandomValues)crypto.getRandomValues(a);else for(let i=0;i<a.length;i++)a[i]=Math.floor(Math.random()*256);return Array.from(a,b=>b.toString(16).padStart(2,'0')).join('')}
 function blankValues(type){const o={};(CARD_FIELDS[type]||[]).forEach(f=>{o[f[0]]=''});return o}
 function blankMore(type){return {status:'installed',quantity:'',notes:'',source:'',l22:'',category:DEFAULT_CAT[type]||'other',category_other:DEFAULT_OTHER[type]||''}}
 function blankCard(type){return {uid:'new-'+rid(),eqId:null,values:blankValues(type),base:blankValues(type),more:blankMore(type),baseMore:blankMore(type),measure:null,l05:null,orig:null}}
 function included(part){return !!(st&&st.include[part])}
 const COMPILED_HINT='Prefilled from ResearchVessels.org, compiled.';
 function demoPack(){return window.RV_CORE_DEMO&&window.RV_CORE_DEMO.vessel?window.RV_CORE_DEMO:null}
 function isDemoId(id){const d=demoPack();return !!(d&&id&&d.vessel.id===id)}
 function isDemoVessel(){return !!(st&&(isDemoId(st.id)||(st.v&&st.v.is_demo)))}
 function exampleHint(){const d=demoPack();return d&&d.hint?d.hint:'Example value from the fictitious ship Big Kahuna.'}
 function demoBanner(){const d=demoPack();return d&&d.banner?d.banner:'Example only. Big Kahuna is a fictitious ship. These values are a sample you can overwrite. Nothing is published from this page.'}
 function vesselRecord(id){
  const m=window.RV.byId?window.RV.byId():null;
  if(m&&own(m,id))return m[id];
  const d=demoPack();
  if(d&&d.vessel.id===id)return d.vessel;
  return null;
 }

 function emptyState(id,v){
  const fields={};
  FIELDS.forEach(f=>{fields[f.id]={value:'',base:''}});
  const cards={};const removed={};const loaded={};
  CARD_TYPES.forEach(t=>{cards[t]=[];removed[t]=[];loaded[t]=[]});
  st={id,v,fields,cards,removed,loaded,include:{},contacts:[],contactBase:[],
   review:{effective:'',source:'',role:'marine_superintendent',email:'',lang:'en',confirm:false,specSource:''},skipped:0,urlAlso:''};
  PARTS.forEach(p=>{st.include[p]=false});
 }

 function setBase(id,val){
  const f=st.fields[id];if(!f)return;
  const s=clean(val).trim();
  f.value=s;f.base=s;
 }
 function scalar(raw){
  if(raw==null||raw==='')return '';
  if(typeof raw==='boolean')return raw?'yes':'no';
  if(typeof raw==='object'){
   if(Array.isArray(raw))return raw.map(item=>str(item).trim()).filter(Boolean).join(',');
   if(own(raw,'value'))return scalar(raw.value);
   return '';
  }
  if(raw===true||raw==='true')return 'yes';
  if(raw===false||raw==='false')return 'no';
  return raw;
 }
 function firstNum(s){const m=str(s).replace(/,/g,'').match(/(\d+(?:\.\d+)?)/);return m?m[1]:''}
 function specHit(list,re,numeric){
  const hit=(list||[]).find(s=>s&&re.test(str(s.label)));
  if(!hit)return '';
  const raw=str(hit.value).trim();
  if(!numeric)return raw.slice(0,200);
  if(/\//.test(str(hit.label)))return '';
  return firstNum(raw);
 }
 function fromProfile(entry,fac,text){
  if(!entry||typeof entry!=='object')return '';
  if(text)return str(entry.value).trim();
  if(typeof entry.value!=='number'||!isFinite(entry.value))return '';
  const x=entry.value/(fac||1);
  return String(Math.round(x*1000)/1000);
 }
 function statusValue(v){
  const leg=str(v.legacy_status||v.status||'').toLowerCase();
  const pub=str(v.status||'');
  if(pub==='Retired'||leg==='out of service'||leg==='retired')return 'out of service';
  if(pub==='Under Construction'||leg==='under construction')return 'under construction';
  return 'active';
 }
 function isVcUrl(u){return /^https?:\/\/vesselconnect\.org\//i.test(str(u))}
 function primaryUrl(v){
  if(v&&v.institution_url&&str(v.institution_url).trim())return str(v.institution_url);
  const web=v&&v.url!=null?str(v.url):'';
  return isVcUrl(web)?'':web;
 }

 function prefill(v){
  const X=window.RV.extraFor?window.RV.extraFor(st.id):null;
  const specs=X&&Array.isArray(X.specs)?X.specs:[];
  FIELDS.forEach(f=>{
   if(!f.extra)return;
   const hit=specHit(specs,f.extra,!!f.numeric||f.kind==='decimal'||f.kind==='int');
   if(hit)setBase(f.id,hit,false);
  });
  const rec=equipRec(st.id);
  const prof=rec&&rec.profile&&typeof rec.profile==='object'?rec.profile:{};
  FIELDS.forEach(f=>{
   if(!f.profile||!own(prof,f.profile[0]))return;
   const val=fromProfile(prof[f.profile[0]],f.profile[1],f.profile[2]==='text');
   if(val)setBase(f.id,val,false);
  });
  /* Cruise speed: a bare "Speed" spec fills cruise only when profile did not. */
  if(!st.fields.speed_cruise_kn.base){
   const hit=specHit(specs,/^speed$/i,true);
   if(hit)setBase('speed_cruise_kn',hit,false);
  }
  FIELDS.forEach(f=>{
   if(f.id==='status'){setBase('status',statusValue(v),false);return}
   if(f.id==='url'){setBase('url',primaryUrl(v),false);return}
   if(!f.vessel)return;
   if(f.id==='rebuilt_year'&&v.rebuilt_year!=null){setBase('rebuilt_year',v.rebuilt_year,false);return}
   const raw=v[f.vessel];
   if(raw!=null&&str(raw).trim()!=='')setBase(f.id,raw,false);
  });
  const core=v.core&&typeof v.core==='object'?v.core:null;
  if(core){
   Object.entries(CORE_FROM).forEach(([ck,fid])=>{
    if(!own(core,ck))return;
    const u=scalar(core[ck]);
    if(str(u).trim()!=='')setBase(fid,u);
   });
   if(own(core,'last_conversion')){
    const t=str(scalar(core.last_conversion)).trim();
    const y=/^(\d{4})\b/.exec(t);
    if(y&&!st.fields.rebuilt_year.base)setBase('rebuilt_year',y[1]);
    const note=t.replace(/^\d{4}\s*/,'').replace(/^\(|\)$/g,'').trim();
    if(note&&!st.fields.rebuilt_note.base)setBase('rebuilt_note',note);
   }
   CARD_TYPES.forEach(t=>{if(Array.isArray(core[t])&&core[t].length)st.cards[t]=core[t].filter(x=>x&&typeof x==='object').map(x=>cardFromCore(t,x))});
  }
  const filled=new Set(CARD_TYPES.filter(t=>st.cards[t].length));
  if(filled.size===0)prefillEquipment(rec,X);
  else{
   const keep={};CARD_TYPES.forEach(t=>{keep[t]=st.cards[t]});
   CARD_TYPES.forEach(t=>{st.cards[t]=[]});
   prefillEquipment(rec,X);
   filled.forEach(t=>{st.cards[t]=keep[t];st.loaded[t]=keep[t].map(c=>c.eqId).filter(Boolean)});
  }
  const urlsEq=(a,b)=>{try{const n=u=>{const x=new URL(u);const p=(x.pathname||'/').replace(/\/+$/,'')||'/';return (x.protocol+'//'+x.hostname.toLowerCase()+p+(x.search||'')).toLowerCase()};return n(a)===n(b)}catch(err){return str(a)===str(b)}};
  st.urlAlso=v.url&&!isVcUrl(v.url)&&v.institution_url&&!urlsEq(v.url,v.institution_url)?str(v.url):'';
  const contacts=rec&&Array.isArray(rec.contacts)?rec.contacts:[];
  st.contactBase=contacts.filter(c=>c&&typeof c==='object').slice(0,12).map(c=>({role:str(c.role||'marine_operations'),email:str(c.email||''),url:str(c.url||'')}));
  st.contacts=st.contactBase.map(c=>Object.assign({},c));
 }
 /* Example values for the portal-only fictitious ship. Real vessels never take this path. */
 function prefillDemo(){
  const demo=demoPack();if(!demo)return;
  const vals=demo.fields||{};
  FIELDS.forEach(f=>{
   if(!own(vals,f.id))return;
   const raw=vals[f.id];
   if(raw==null||str(raw).trim()==='')return;
   setBase(f.id,raw);
  });
  const src=demo.cards||{};
  CARD_TYPES.forEach(t=>{
   const list=src[t];
   if(!Array.isArray(list)||!list.length)return;
   st.cards[t]=list.filter(x=>x&&typeof x==='object').map(x=>cardFromCore(t,x));
   st.loaded[t]=st.cards[t].map(c=>c.eqId).filter(Boolean);
  });
  const rows=Array.isArray(demo.contacts)?demo.contacts:[];
  st.contactBase=rows.slice(0,12).map(contactRow);
  st.contacts=st.contactBase.map(c=>Object.assign({},c));
 }
 function contactRow(raw){
  return {
   role:str(raw&&raw.role||'marine_operations'),
   email:clean(raw&&raw.email).trim(),
   url:clean(raw&&raw.url).trim(),
   name:clean(raw&&raw.name).trim(),
   phone:clean(raw&&raw.phone).trim()
  };
 }

 function cardFromCore(type,raw){
  const values=blankValues(type);
  Object.keys(values).forEach(k=>{const u=scalar(raw[k]);if(str(u).trim())values[k]=clean(u).trim().slice(0,(CARD_FIELDS[type].find(f=>f[0]===k)||[,,160])[2]||160)});
  const more=blankMore(type);
  if(raw.status)more.status=str(raw.status);
  const c={uid:str(raw.id||('core-'+rid())),eqId:/^[A-Za-z0-9._-]{1,64}$/.test(str(raw.id||''))?str(raw.id):null,values,base:Object.assign({},values),more,baseMore:Object.assign({},more),measure:null,l05:null,orig:null};
  return c;
 }
 function cardFromItem(type,it){
  const values=blankValues(type);
  values.description=clean(it.name).trim().slice(0,160);
  if(own(values,'manufacturer'))values.manufacturer=clean(it.make).trim().slice(0,80);
  if(own(values,'model'))values.model=clean(it.model).trim().slice(0,80);
  if(own(values,'use'))values.use=clean(it.specs).trim().slice(0,120);
  if(own(values,'kind'))values.kind=clean(it.name).trim().slice(0,80);
  const area=str(it.name).match(/(\d+(?:\.\d+)?)\s*m/i);
  if(area&&own(values,'area_m2'))values.area_m2=area[1];
  const notes=it.notes&&typeof it.notes==='object'?(it.notes.en||''):'';
  const more=blankMore(type);
  more.status=['installed','planned','removed'].includes(it.status)?it.status:'installed';
  more.quantity=Number.isInteger(it.quantity)?String(it.quantity):'';
  more.notes=clean(notes).trim().slice(0,500);
  more.source=clean(it.prov&&(it.prov.source_url||it.prov.source)).trim().slice(0,300);
  more.l22=L22.test(str(it.l22||''))?it.l22:'';
  more.category=str(it.category||DEFAULT_CAT[type]);
  more.category_other=str(it.category_other||DEFAULT_OTHER[type]||'');
  return {uid:str(it.id),eqId:str(it.id),values,base:Object.assign({},values),more,baseMore:Object.assign({},more),measure:it.measure||null,l05:it.l05||null,orig:it};
 }
 function prefillEquipment(rec,X){
  const items=(rec&&Array.isArray(rec.items)?rec.items:[]).filter(it=>it&&typeof it==='object'&&str(it.name)&&!isR2RItem(it));
  const buckets={};CARD_TYPES.forEach(t=>buckets[t]=[]);
  items.forEach(it=>{
   const type=routeItem(it);if(!type)return;
   buckets[type].push(it);
  });
  let inst=buckets.instruments;
  const pref=inst.filter(it=>PREFER.test(str(it.name)));
  const rest=inst.filter(it=>!PREFER.test(str(it.name)));
  inst=pref.concat(rest);
  st.skipped=Math.max(0,inst.length-12);
  buckets.instruments=inst.slice(0,12);
  CARD_TYPES.forEach(t=>{st.cards[t]=buckets[t].map(it=>cardFromItem(t,it))});
  if(X&&Array.isArray(X.equipment)){
   X.equipment.forEach(g=>{
    if(!g)return;
    const group=str(g.group);
    let type=null;
    if(/lab/i.test(group))type='labs';
    else if(/deck/i.test(group))type='work_decks';
    else if(/winch/i.test(group))type='winches';
    else if(/crane/i.test(group))type='cargo_cranes';
    else if(/acoust|sonar|instrument/i.test(group))type='instruments';
    if(!type||st.cards[type].length)return;
    (Array.isArray(g.items)?g.items:[]).forEach(text=>{
     if(type==='instruments'&&st.cards[type].length>=12)return;
     const c=blankCard(type);
     c.values.description=clean(text).trim().slice(0,160);
     c.base=Object.assign({},c.values);
     st.cards[type].push(c);
    });
   });
  }
  CARD_TYPES.forEach(t=>{st.loaded[t]=st.cards[t].map(c=>c.eqId).filter(Boolean)});
 }
 function routeItem(it){
  const c=str(it.category),n=str(it.name),o=str(it.category_other);
  if(c==='labs')return 'labs';
  if(c==='winches')return 'winches';
  if(c==='handling')return /crane|derrick/i.test(n)&&!/a-frame|aframe|t-frame/i.test(n)?'cargo_cranes':'handling';
  if(c==='comms')return /time server/i.test(n)?null:'comms';
  if(c==='acoustics'||c==='underway'||c==='ctd'||c==='vehicles')return 'instruments';
  if(c==='other'){
   if(/deck/i.test(o))return 'work_decks';
   if(/power/i.test(o))return 'science_power';
   if(/crane/i.test(o))return 'cargo_cranes';
  }
  return null;
 }

 function draftKey(){return 'rv-core-draft:v1:'+st.id}
 function readDraft(){try{const t=localStorage.getItem(draftKey());if(!t)return null;const o=JSON.parse(t);return o&&typeof o==='object'?o:null}catch(err){return null}}
 function applyDraft(d){
  if(!d)return false;
  let used=false;
  PARTS.forEach(p=>{if(!d[p])return;used=true;st.include[p]=!!d[p].include});
  FIELDS.forEach(f=>{
   const bag=d[f.sec];if(!bag||!bag.fields||!own(bag.fields,f.id))return;
   const row=bag.fields[f.id];
   if(row.value!=null)st.fields[f.id].value=clean(row.value).trim().slice(0,f.max||200);
  });
  CARD_TYPES.forEach(t=>{
   const bag=d['eq-editor']&&d['eq-editor'].cards&&d['eq-editor'].cards[t];
   if(!bag)return;
   const byId=new Map(st.cards[t].filter(c=>c.eqId).map(c=>[c.eqId,c]));
   st.cards[t]=(Array.isArray(bag.items)?bag.items:[]).map(row=>{
    const prev=row.eqId&&byId.get(row.eqId);
    const c=prev||blankCard(t);
    if(row.values)Object.keys(c.values).forEach(k=>{if(own(row.values,k))c.values[k]=clean(row.values[k]).trim()});
    if(row.more)Object.keys(c.more).forEach(k=>{if(own(row.more,k))c.more[k]=clean(row.more[k]).trim()});
    return c;
   });
   st.removed[t]=Array.isArray(bag.removed)?bag.removed.map(str).filter(id=>st.loaded[t].includes(id)):[];
   st.include[t]=!!bag.include;
  });
  if(d['core-contacts']&&Array.isArray(d['core-contacts'].rows)){
   st.contacts=d['core-contacts'].rows.slice(0,12).map(contactRow);
  }
  if(d['core-review']&&d['core-review'].review){
   const r=d['core-review'].review;
   ['effective','source','role','email','lang','specSource'].forEach(k=>{if(r[k]!=null)st.review[k]=clean(r[k]).trim()});
   st.review.confirm=!!r.confirm;
  }
  return used;
 }
 function snapshotAll(){
  const o={};
  SECTIONS.forEach(s=>{
   if(s.id==='eq-editor'){
    const cards={};
    CARD_TYPES.forEach(t=>{cards[t]={include:!!st.include[t],removed:st.removed[t].slice(),items:st.cards[t].map(c=>({eqId:c.eqId,values:Object.assign({},c.values),more:Object.assign({},c.more)}))}});
    o[s.id]={cards};
    return;
   }
   const fields={};
   FIELDS.filter(f=>f.sec===s.id).forEach(f=>{fields[f.id]={value:st.fields[f.id].value}});
   o[s.id]={include:!!st.include[s.id],fields};
  });
  o['core-contacts'].rows=st.contacts.map(c=>Object.assign({},c));
  o['core-review'].review=Object.assign({},st.review);
  return o;
 }
 function saveDraft(msg){
  sync();
  try{localStorage.setItem(draftKey(),JSON.stringify(snapshotAll()));setStatus(msg||'Saved in this browser only. Nothing was sent.');}
  catch(err){setStatus('Could not save in this browser.');}
 }
 function setStatus(t){const n=document.getElementById('core-status');if(n)n.textContent=t}

 function paint(){
  FIELDS.forEach(f=>{
   const el=els.fields[f.id];if(!el)return;
   const row=st.fields[f.id];
   if(el.input.value!==row.value)el.input.value=row.value;
   if(f.kind==='tags'){
    const on=new Set(String(row.value||'').split(',').map(s=>s.trim()).filter(Boolean));
    document.querySelectorAll('#f-'+f.id+'-boxes input[type=checkbox]').forEach(cb=>{cb.checked=on.has(cb.value)});
   }
   mark(f.id);
   if(el.hint){el.hint.textContent=isDemoVessel()?exampleHint():COMPILED_HINT;el.hint.hidden=!row.base}
  });
  const inc=id=>{const n=document.getElementById('inc-'+id);if(n)n.checked=!!st.include[id]};
  PARTS.forEach(inc);
  paintUrlAlso();
  CARD_TYPES.forEach(renderCards);
  renderContacts();
  const R=st.review;
  const re=document.getElementById('effective');if(re)re.value=R.effective||'';
  const rs=document.getElementById('source');if(rs)rs.value=R.source||'';
  const rr=document.getElementById('rev-role');if(rr)rr.value=R.role||'marine_superintendent';
  const rm=document.getElementById('eq-email');if(rm)rm.value=R.email||'';
  const rl=document.getElementById('rev-lang');if(rl)rl.value=R.lang||'en';
  const rc=document.getElementById('rev-confirm');if(rc)rc.checked=!!R.confirm;
  const rp=document.getElementById('spec-source');if(rp)rp.value=R.specSource||'';
  const note=document.getElementById('inst-note');
  if(note)note.textContent=st.skipped?String(st.skipped)+' other sensors are on file and were left off this short list. Add a card if one of them should be in the profile.':'';
  const demoNote=document.getElementById('core-demo-note');
  if(demoNote)demoNote.hidden=!isDemoVessel();
  progress();
 }
 function paintUrlAlso(){
  const host=document.getElementById('url-also');if(!host)return;
  host.replaceChildren();
  const web=st.urlAlso, href=web&&!isVcUrl(web)&&window.RV.safeUrl(web);
  if(!href)return;
  const a=h('a',{href},web.replace(/^https?:\/\//,'').slice(0,50));
  host.append('Also listed at ',a);
 }
 function mark(id){
  const el=els.fields[id];if(!el)return;
  const row=st.fields[id];
  const changed=row.value!==row.base;
  el.input.classList.toggle('rv-changed',changed);
  if(el.flag)el.flag.hidden=!changed;
 }
 function progress(){
  const inc=PARTS.filter(p=>st.include[p]).length;
  const filled=FIELDS.filter(f=>st.fields[f.id].value!=='').length+CARD_TYPES.reduce((n,t)=>n+st.cards[t].filter(cardFilled).length,0);
  const changed=FIELDS.filter(f=>st.fields[f.id].value!==st.fields[f.id].base).length;
  const pct=Math.round(100*inc/PARTS.length);
  const bar=document.getElementById('core-progress-bar');
  const wrap=document.getElementById('core-progress');
  const text=document.getElementById('core-progress-text');
  if(bar)bar.style.width=pct+'%';
  if(wrap){wrap.setAttribute('aria-valuenow',String(pct));wrap.setAttribute('aria-valuetext',inc+' of '+PARTS.length+' sections included')}
  if(text)text.textContent=inc+' of '+PARTS.length+' sections included. '+changed+' field'+(changed===1?'':'s')+' changed. '+filled+' field'+(filled===1?'':'s')+' filled. Every field is optional.';
 }

 function includeBox(id,label){
  const cid='inc-'+id;
  const box=h('input',{type:'checkbox',class:'form-check-input',id:cid});
  box.addEventListener('change',()=>{st.include[id]=box.checked;progress()});
  return h('div',{class:'form-check mb-3'},box,h('label',{class:'form-check-label',for:cid},label));
 }
 function saveBtn(label){
  const b=h('button',{type:'button',class:'btn btn-sm btn-outline-secondary'},label||'Save this section on this computer');
  b.addEventListener('click',()=>saveDraft('Saved in this browser only. Nothing was sent and nothing is published.'));
  return b;
 }
 function makeControl(f){
  const id='f-'+f.id;
  let input;
  if(f.kind==='status'){
   input=h('select',{class:'form-select',id},h('option',{value:'active'},'Active'),h('option',{value:'out of service'},'Out of service'),h('option',{value:'under construction'},'Under construction'));
  }else if(f.kind==='yesno'){
   input=h('select',{class:'form-select',id},h('option',{value:''},''),h('option',{value:'yes'},'Yes'),h('option',{value:'no'},'No'));
  }else if(f.kind==='enum'){
   input=h('select',{class:'form-select',id},h('option',{value:''},''));
   (f.options||[]).forEach(([val,lab])=>input.append(h('option',{value:String(val)},lab)));
  }else if(f.kind==='tags'){
   input=h('input',{class:'form-control',id,type:'hidden'});
  }else if(f.kind==='date'){
   input=h('input',{class:'form-control',id,type:'date'});
  }else{
   const attrs={class:'form-control',id,maxlength:String(f.max||200)};
   if(f.inputmode)attrs.inputmode=f.inputmode;
   if(f.kind==='url')attrs.type='url';
   input=h('input',attrs);
  }
  const err=h('div',{class:'small text-danger',id:f.id==='imo'?'imo-err':f.id==='mmsi'?'mmsi-err':f.id==='rebuilt_year'?'rebuilt-err':f.id==='built'?'built-err':f.id==='url'?'url-err':id+'-err'});
  input.setAttribute('aria-describedby',[f.help?id+'-help':'',err.id].filter(Boolean).join(' '));
  const flag=h('div',{class:'small rv-changed-flag',id:'chg-'+f.id},'Changed');flag.hidden=true;
  const hint=h('div',{class:'form-text rv-prefill-hint'},COMPILED_HINT);hint.hidden=true;
  if(f.kind!=='tags')input.addEventListener('input',()=>{st.fields[f.id].value=input.value;mark(f.id);progress()});
  if(f.kind==='enum')input.addEventListener('change',()=>{st.fields[f.id].value=input.value;mark(f.id);progress()});
  const kids=[h('label',{class:'form-label fw-semibold small mb-1',for:id},f.label)];
  if(f.kind==='tags'){
   const box=h('div',{class:'d-flex flex-wrap gap-2',id:id+'-boxes'});
   (f.options||[]).forEach(([val,lab])=>{
    const cid=id+'-'+val;
    const cb=h('input',{type:'checkbox',class:'form-check-input',id:cid,value:val});
    cb.addEventListener('change',()=>{
     const on=[...box.querySelectorAll('input:checked')].map(n=>n.value);
     st.fields[f.id].value=on.join(',');
     input.value=st.fields[f.id].value;
     mark(f.id);progress();
    });
    box.append(h('div',{class:'form-check'},cb,h('label',{class:'form-check-label small',for:cid},lab)));
   });
   kids.push(input,box);
  }else{
   kids.push(input);
  }
  if(f.help)kids.push(h('div',{class:'form-text',id:id+'-help'},f.help));
  kids.push(hint,flag,err);
  if(f.id==='url')kids.push(h('div',{class:'form-text',id:'url-also'}));
  const wrap=h('div',{class:f.kind==='tags'?'col-12 rv-core-field':'col-12 col-md-6 col-lg-4 rv-core-field','data-core-field':f.id},...kids);
  els.fields[f.id]={input,flag,hint,err};
  return wrap;
 }

 function accPanels(){
  return [...document.querySelectorAll('#core-acc .accordion-collapse')];
 }
 function panelsAllOpen(){
  const list=accPanels();
  return list.length>0&&list.every(p=>p.classList.contains('show'));
 }
 function syncExpandBtn(){
  const btn=document.getElementById('core-expand-all');
  if(!btn)return;
  const all=panelsAllOpen();
  btn.textContent=all?'Collapse all':'Expand all';
  btn.setAttribute('aria-expanded',all?'true':'false');
 }
 function collapseApi(){
  return window.bootstrap&&window.bootstrap.Collapse?window.bootstrap.Collapse:null;
 }
 function setPanelOpen(panel,open){
  const C=collapseApi();
  if(C){C.getOrCreateInstance(panel,{toggle:false})[open?'show':'hide']();return}
  panel.classList.toggle('show',!!open);
  const headerBtn=panel.parentElement?panel.parentElement.querySelector('.accordion-button'):null;
  if(headerBtn){
   headerBtn.classList.toggle('collapsed',!open);
   headerBtn.setAttribute('aria-expanded',open?'true':'false');
  }
 }
 function setAllOpen(open){
  accPanels().forEach(p=>setPanelOpen(p,open));
  syncExpandBtn();
 }
 function queryParam(name){
  try{return String(new URLSearchParams(location.search).get(name)||'').toLowerCase()}catch(err){return ''}
 }
 function expandAllRequested(){
  if(location.hash.replace(/^#/,'')==='all')return true;
  return queryParam('expand')==='all';
 }
 function collapseAllRequested(){
  const e=queryParam('expand');
  const c=queryParam('collapse');
  return e==='none'||e==='0'||e==='closed'||c==='all'||c==='1'||c==='true';
 }
 function ensureShell(root){
  if(builtShell)return;
  builtShell=true;
  const bar=h('div',{class:'progress-bar',id:'core-progress-bar',style:'width:0%'});
  const prog=h('div',{class:'progress mb-1',id:'core-progress',role:'progressbar','aria-valuemin':'0','aria-valuemax':'100','aria-valuenow':'0','aria-labelledby':'core-progress-text'},bar);
  const acc=h('div',{class:'accordion',id:'core-acc'});
  const hash=location.hash.replace(/^#/,'');
  const openAll=expandAllRequested()&&!collapseAllRequested();
  const openId=!openAll&&SECTIONS.some(s=>s.id===hash)?hash:'';
  const panelIds=[];
  SECTIONS.forEach(s=>{
   const panelId=s.id+'-panel';
   const open=openAll||s.id===openId;
   const btn=h('button',{class:'accordion-button'+(open?'':' collapsed'),type:'button','data-bs-toggle':'collapse','data-bs-target':'#'+panelId,'aria-expanded':open?'true':'false','aria-controls':panelId},s.title);
   const body=h('div',{class:'accordion-body',id:'body-'+s.id});
   const panel=h('div',{id:panelId,class:'accordion-collapse collapse'+(open?' show':'')},body);
   const item=h('div',{class:'accordion-item',id:s.id},h('h3',{class:'accordion-header',id:s.id==='eq-editor'?'eq-editor-h':s.id+'-h'},btn),panel);
   acc.append(item);
   panelIds.push(panelId);
   s._body=body;
  });
  const expandBtn=h('button',{type:'button',class:'btn btn-sm btn-outline-secondary mt-2',id:'core-expand-all','aria-controls':panelIds.join(' '),'aria-expanded':openAll?'true':'false'},openAll?'Collapse all':'Expand all');
  expandBtn.addEventListener('click',()=>setAllOpen(!panelsAllOpen()));
  acc.addEventListener('shown.bs.collapse',syncExpandBtn);
  acc.addEventListener('hidden.bs.collapse',syncExpandBtn);
  const demoNote=h('div',{id:'core-demo-note',class:'alert alert-info',role:'note',hidden:true},demoBanner());
  root.replaceChildren(
   demoNote,
   h('div',{class:'mb-3'},prog,h('p',{class:'small mb-0',id:'core-progress-text','aria-live':'polite'},'0 of '+PARTS.length+' sections included.'),expandBtn),
   acc,
   h('p',{class:'small text-body-secondary mt-3 mb-0',id:'core-status','aria-live':'polite'},'')
  );
  SECTIONS.forEach(fillSection);
 }
 function fillSection(s){
  const body=s._body;
  if(s.id!=='eq-editor'&&s.id!=='core-review')body.append(includeBox(s.id,'Include this section in the suggestion'));
  body.append(h('p',{class:'small text-body-secondary'},s.blurb));
  if(s.id==='eq-editor'){
   body.append(h('p',{class:'small mb-3'},'Each group has its own Include box, so you can send labs without sending winches. '),h('a',{href:'#core-specs'},'Dimensions and other specs'));
   CARD_TYPES.forEach(t=>body.append(cardFieldset(t)));
   body.append(saveBtn('Save equipment cards on this computer'));
   body.append(h('div',{id:'r2r-inventory'}));
   return;
  }
  if(s.id==='core-contacts'){body.append(h('div',{id:'contact-list'}));const add=h('button',{type:'button',class:'btn btn-sm btn-outline-primary',id:'eq-add-contact'},'Add a role mailbox');add.addEventListener('click',()=>{sync();if(st.contacts.length>=12)return;st.contacts.push({role:'marine_operations',email:'',url:''});renderContacts();invalidatePreview()});body.append(add,saveBtn());return}
  if(s.id==='core-review'){
   const row=h('div',{class:'row g-3'});
   const eff=h('input',{class:'form-control',id:'effective',type:'date'});
   const src=h('textarea',{class:'form-control',id:'source',rows:'2',maxlength:'600'});
   src.setAttribute('placeholder','For example: updated after the 2026 yard period');
   const roles=vocab().roles||[];
   const role=h('select',{class:'form-select',id:'rev-role'});
   (roles.length?roles:[{key:'marine_superintendent',label:'Marine superintendent'}]).forEach(r=>role.append(h('option',{value:r.key},r.label)));
   const email=h('input',{class:'form-control',id:'eq-email',type:'email',maxlength:'254',autocomplete:'email',inputmode:'email','aria-describedby':'eq-email-help eq-email-err'});
   const lang=h('select',{class:'form-select',id:'rev-lang'});
   (vocab().languages||[['en','English']]).forEach(l=>{if(Array.isArray(l))lang.append(h('option',{value:l[0]},l[1]+' ('+l[0]+')'))});
   const spec=h('input',{class:'form-control',id:'spec-source',maxlength:'300'});
   const confirm=h('input',{type:'checkbox',class:'form-check-input',id:'rev-confirm'});
   eff.addEventListener('input',()=>{st.review.effective=eff.value});
   src.addEventListener('input',()=>{st.review.source=src.value});
   role.addEventListener('change',()=>{st.review.role=role.value});
   email.addEventListener('input',()=>{st.review.email=email.value;personalWarn()});
   lang.addEventListener('change',()=>{st.review.lang=lang.value});
   spec.addEventListener('input',()=>{st.review.specSource=spec.value});
   confirm.addEventListener('change',()=>{st.review.confirm=confirm.checked});
   row.append(
    h('div',{class:'col-12 col-md-4'},h('label',{class:'form-label fw-semibold small mb-1',for:'effective'},'Change effective from'),eff),
    h('div',{class:'col-12'},h('label',{class:'form-label fw-semibold small mb-1',for:'source'},'Source / notes for reviewers'),src),
    h('div',{class:'col-12 col-md-4'},h('label',{class:'form-label fw-semibold small mb-1',for:'rev-role'},'Your role'),role),
    h('div',{class:'col-12 col-md-5'},h('label',{class:'form-label fw-semibold small mb-1',for:'eq-email'},'Your work email (for claim verification only; never published)'),email,h('div',{class:'form-text',id:'eq-email-help'},'Use your operator or institution address. It is used to check that you work for the operator and is not shown on the site.'),h('div',{class:'small text-danger',id:'eq-email-err'}),h('div',{class:'small text-warning-emphasis',id:'eq-email-warn'})),
    h('div',{class:'col-12 col-md-3'},h('label',{class:'form-label fw-semibold small mb-1',for:'rev-lang'},'Language of your notes'),lang),
    h('div',{class:'col-12'},h('label',{class:'form-label fw-semibold small mb-1',for:'spec-source'},'Source for spec changes (URL or document)'),spec,h('div',{class:'form-text'},'Values are stored in SI units in the equipment record (metres, knots shown here as knots). The public page shows the units labelled on each field.'))
   );
   const clear=h('button',{type:'button',class:'btn btn-sm btn-outline-secondary',id:'core-clear-draft'},'Clear the copy saved in this browser');
   clear.addEventListener('click',()=>{try{localStorage.removeItem(draftKey())}catch(err){}setStatus('Cleared the browser copy for this vessel.');load(st.id,true)});
   body.append(row,h('div',{class:'form-check mt-3'},confirm,h('label',{class:'form-check-label small',for:'rev-confirm'},'I confirm the included sections are current as of today (marks the record operator-verified when approved).')),h('p',{class:'small text-body-secondary mt-2'},'Every submission stays in the review queue. Nothing is published until the ResearchVessels.org editor approves it. Download the JSON or email the summary yourself. Nothing is sent automatically.'),h('div',{class:'d-flex flex-wrap gap-2'},saveBtn('Save draft in this browser'),clear));
   return;
  }
  const row=h('div',{class:'row g-3'});
  FIELDS.filter(f=>f.sec===s.id).forEach(f=>row.append(makeControl(f)));
  body.append(row,h('div',{class:'mt-3'},saveBtn()));
 }
 function personalWarn(){
  const n=document.getElementById('eq-email-warn');if(!n)return;
  const email=st.review.email.trim();
  const local=email.split('@')[0]||'';
  n.textContent=email&&PERSONAL.test(local)&&!ROLEW.test(local)?'This looks like a personal address. Please use a role mailbox.':'';
 }
 function cardFieldset(type){
  const fs=h('fieldset',{class:'border rounded p-3 mb-3',id:'group-'+type});
  fs.append(h('legend',{class:'float-none w-auto px-2 h6 mb-2'},CARD_TITLE[type]));
  fs.append(h('p',{class:'small text-body-secondary'},cardHelp(type)));
  fs.append(includeBox(type,'Include '+CARD_TITLE[type].toLowerCase()+' in the suggestion'));
  fs.append(h('div',{id:'cards-'+type}));
  const add=h('button',{type:'button',class:'btn btn-sm btn-outline-primary mt-2',id:'add-'+type},'Add a card');
  add.addEventListener('click',()=>{sync();if(st.cards[type].length>=40)return;st.cards[type].push(blankCard(type));renderCards(type);progress();invalidatePreview()});
  fs.append(add);
  if(type==='instruments')fs.append(h('p',{class:'small text-body-secondary mt-2 mb-0',id:'inst-note'}));
  const undo=h('div',{id:'undo-'+type,class:'small mt-2'});
  fs.append(undo);
  return fs;
 }
 function cardHelp(type){
  if(type==='instruments')return 'Main systems only (on the order of 8 to 12): multibeam, ADCP, sub-bottom, CTD, thermosalinograph, and similar. Put frequency, range or depth rating in the last field.';
  if(type==='comms')return 'The main satcom or underway system, not the full radio list. Time servers already on file are left off.';
  if(type==='labs')return 'For example: wet lab, chemistry, 35 m2, air conditioned.';
  if(type==='winches')return 'For example: Markey winch, 10,000 m of 0.322 hydro wire, slip ring.';
  if(type==='handling')return 'A-frames, J-frames, gantries, sliding beams and booms. Choose Type from the lifting gear list when you know it. Included rows also fill the lifting_gear spec table.';
  if(type==='cargo_cranes')return 'Cargo and deck cranes. Type is crane when this group is included unless you pick another Type. Add outreach, SWL in tonnes, location and radius when you have them.';
  return 'All of these fields are optional.';
 }
 function cardFilled(c){return Object.values(c.values).some(v=>str(v).trim()!=='')}
 function renderCards(type){
  const host=document.getElementById('cards-'+type);if(!host)return;
  host.replaceChildren();
  st.cards[type].forEach((c,i)=>{
   const box=h('div',{class:'border border-subtle rounded p-2 mb-2 bg-body-tertiary'});
   const rm=h('button',{type:'button',class:'btn btn-sm btn-outline-danger','aria-label':'Remove '+CARD_TITLE[type]+' card '+(i+1)},'Remove');
   rm.addEventListener('click',()=>{sync();const gone=st.cards[type].splice(i,1)[0];if(gone&&gone.eqId)st.removed[type].push(gone.eqId);renderCards(type);progress();invalidatePreview()});
   box.append(h('div',{class:'d-flex justify-content-end mb-2'},rm));
   const row=h('div',{class:'row g-2'});
   CARD_FIELDS[type].forEach(def=>{
    const [key,label,max,kind]=def;
    const fid=type+'-'+i+'-'+key;
    let input;
    if(kind==='yesno')input=h('select',{class:'form-select form-select-sm',id:fid},h('option',{value:''},''),h('option',{value:'yes'},'Yes'),h('option',{value:'no'},'No'));
    else if(kind==='enum'){
     input=h('select',{class:'form-select form-select-sm',id:fid},h('option',{value:''},''));
     (key==='type'?LIFTING_GEAR_TYPE:[]).forEach(([val,lab])=>input.append(h('option',{value:val},lab)));
    }else if(kind==='date'){
     input=h('input',{class:'form-control form-control-sm',id:fid,type:'date'});
    }else input=h('input',{class:'form-control form-control-sm',id:fid,maxlength:String(max||80),inputmode:kind==='decimal'?'decimal':'text'});
    input.value=c.values[key]||'';
    const changed=(c.values[key]||'')!==(c.base[key]||'');
    input.classList.toggle('rv-changed',changed);
    const onVal=()=>{c.values[key]=input.value;input.classList.toggle('rv-changed',input.value!==(c.base[key]||''));const fl=input.parentNode.querySelector('.rv-changed-flag');if(fl)fl.hidden=input.value===(c.base[key]||'');progress()};
    input.addEventListener('input',onVal);
    if(kind==='enum'||kind==='yesno'||kind==='date')input.addEventListener('change',onVal);
    const flag=h('div',{class:'small rv-changed-flag'},'Changed');flag.hidden=!changed;
    row.append(h('div',{class:'col-12 col-md-6 col-lg-4'},h('label',{class:'form-label small fw-semibold mb-1',for:fid},label),input,flag));
   });
   box.append(row);
   box.append(moreDetail(type,c,i));
   host.append(box);
  });
  const add=document.getElementById('add-'+type);if(add)add.disabled=st.cards[type].length>=40;
  const undo=document.getElementById('undo-'+type);
  if(undo){
   undo.replaceChildren();
   if(st.removed[type].length){
    const b=h('button',{type:'button',class:'btn btn-link btn-sm p-0'},'Undo remove ('+st.removed[type].length+')');
    b.addEventListener('click',()=>{
     const id=st.removed[type].pop();
     const rec=equipRec(st.id);
     const it=rec&&Array.isArray(rec.items)?rec.items.find(x=>x&&x.id===id):null;
     if(it)st.cards[type].push(cardFromItem(type,it));
     renderCards(type);progress();invalidatePreview();
    });
    undo.append(b);
   }
  }
 }
 function moreDetail(type,c,i){
  const det=h('details',{class:'mt-2'});
  det.append(h('summary',{class:'small'},'More detail (optional)'));
  const row=h('div',{class:'row g-2 mt-1'});
  const sid=type+'-'+i+'-status';
  const status=h('select',{class:'form-select form-select-sm',id:sid},h('option',{value:'installed'},'Installed'),h('option',{value:'planned'},'Planned'),h('option',{value:'removed'},'Removed'));
  status.value=c.more.status||'installed';
  status.addEventListener('change',()=>{c.more.status=status.value});
  const qid=type+'-'+i+'-qty';
  const qty=h('input',{class:'form-control form-control-sm',id:qid,inputmode:'numeric',maxlength:'3'});
  qty.value=c.more.quantity||'';
  qty.addEventListener('input',()=>{c.more.quantity=qty.value});
  const nid=type+'-'+i+'-notes';
  const notes=h('textarea',{class:'form-control form-control-sm',id:nid,rows:'2',maxlength:'500'});
  notes.value=c.more.notes||'';
  notes.addEventListener('input',()=>{c.more.notes=notes.value});
  /* source_doc, not source: science power already uses source for Power source. */
  const so=type+'-'+i+'-source_doc';
  const source=h('input',{class:'form-control form-control-sm',id:so,maxlength:'300'});
  source.value=c.more.source||'';
  source.addEventListener('input',()=>{c.more.source=source.value});
  const lid=type+'-'+i+'-l22';
  const l22=h('input',{class:'form-control form-control-sm',id:lid,maxlength:'8',placeholder:'TOOL1234'});
  l22.value=c.more.l22||'';
  l22.addEventListener('input',()=>{c.more.l22=l22.value.trim()});
  const cid=type+'-'+i+'-cat';
  const cat=h('select',{class:'form-select form-select-sm',id:cid});
  (vocab().categories||[]).forEach(ct=>cat.append(h('option',{value:ct.key},ct.label)));
  if(![...cat.options].some(o=>o.value===c.more.category))cat.append(h('option',{value:c.more.category},c.more.category));
  cat.value=c.more.category||DEFAULT_CAT[type];
  cat.addEventListener('change',()=>{c.more.category=cat.value});
  row.append(
   h('div',{class:'col-6 col-md-3'},h('label',{class:'form-label small mb-1',for:sid},'Status'),status),
   h('div',{class:'col-6 col-md-2'},h('label',{class:'form-label small mb-1',for:qid},'Quantity'),qty),
   h('div',{class:'col-12 col-md-7'},h('label',{class:'form-label small mb-1',for:cid},'Equipment category'),cat),
   h('div',{class:'col-12 col-md-6'},h('label',{class:'form-label small mb-1',for:lid},'NERC L22 code (optional)'),l22),
   h('div',{class:'col-12 col-md-6'},h('label',{class:'form-label small mb-1',for:so},'Source document or URL'),source),
   h('div',{class:'col-12'},h('label',{class:'form-label small mb-1',for:nid},'Notes'),notes)
  );
  det.append(row,h('p',{class:'form-text mb-0'},'Carried over from the equipment editor: status, quantity, category, NERC code, source and notes. Do not enter serial numbers, deficiencies or condition ratings. Notes use the language picked under Send for review.'));
  return det;
 }
 function renderContacts(){
  const host=document.getElementById('contact-list');if(!host)return;
  host.replaceChildren();
  const roles=vocab().contact_roles||[{key:'marine_operations',label:'Marine operations'}];
  if(!st.contacts.length)host.append(h('p',{class:'small text-body-secondary'},'No role mailboxes yet.'));
  st.contacts.forEach((c,i)=>{
   const rid='ct-role-'+i,eid='ct-email-'+i,uid='ct-url-'+i;
   const role=h('select',{class:'form-select form-select-sm',id:rid});
   roles.forEach(r=>role.append(h('option',{value:r.key},r.label)));
   if(![...role.options].some(o=>o.value===c.role))role.append(h('option',{value:c.role},c.role));
   role.value=c.role;role.addEventListener('change',()=>{c.role=role.value});
   const email=h('input',{class:'form-control form-control-sm',id:eid,type:'email',maxlength:'254'});
   email.value=c.email;email.addEventListener('input',()=>{c.email=email.value});
   const url=h('input',{class:'form-control form-control-sm',id:uid,type:'url',maxlength:'300'});
   url.value=c.url;url.addEventListener('input',()=>{c.url=url.value});
   const rm=h('button',{type:'button',class:'btn btn-sm btn-outline-danger','aria-label':'Remove role mailbox '+(i+1)},'Remove');
   rm.addEventListener('click',()=>{sync();st.contacts.splice(i,1);renderContacts();invalidatePreview()});
   const row=h('div',{class:'row g-2 align-items-end mb-2'},
    h('div',{class:'col-12 col-md-3'},h('label',{class:'form-label small mb-1',for:rid},'Role'),role),
    h('div',{class:'col-12 col-md-4'},h('label',{class:'form-label small mb-1',for:eid},'Role mailbox'),email),
    h('div',{class:'col-12 col-md-3'},h('label',{class:'form-label small mb-1',for:uid},'Web page'),url),
    h('div',{class:'col-12 col-md-2'},rm));
   if(isDemoVessel()){
    const nid='ct-name-'+i,pid='ct-phone-'+i;
    const name=h('input',{class:'form-control form-control-sm',id:nid,maxlength:'80'});
    name.value=c.name||'';name.addEventListener('input',()=>{c.name=name.value});
    const phone=h('input',{class:'form-control form-control-sm',id:pid,type:'tel',maxlength:'20'});
    phone.value=c.phone||'';phone.addEventListener('input',()=>{c.phone=phone.value});
    row.append(
     h('div',{class:'col-12 col-md-4'},h('label',{class:'form-label small mb-1',for:nid},'Name (fictitious example)'),name),
     h('div',{class:'col-12 col-md-3'},h('label',{class:'form-label small mb-1',for:pid},'Phone (fictitious example)'),phone)
    );
   }
   host.append(row);
  });
  const add=document.getElementById('eq-add-contact');if(add)add.disabled=st.contacts.length>=12;
 }

 function sync(){
  if(!st)return;
  FIELDS.forEach(f=>{const el=els.fields[f.id];if(!el)return;st.fields[f.id].value=el.input.value});
  PARTS.forEach(p=>{const n=document.getElementById('inc-'+p);if(n)st.include[p]=n.checked});
  /* Card and contact values are written on input. Re-read visible card inputs in case a browser filled them. */
  CARD_TYPES.forEach(t=>{
   st.cards[t].forEach((c,i)=>{
    CARD_FIELDS[t].forEach(def=>{const n=document.getElementById(t+'-'+i+'-'+def[0]);if(n)c.values[def[0]]=n.value});
    [['status','status'],['qty','quantity'],['notes','notes'],['source_doc','source'],['l22','l22'],['cat','category']].forEach(([suf,key])=>{
     const n=document.getElementById(t+'-'+i+'-'+suf);if(n)c.more[key]=n.value;
    });
   });
  });
  st.contacts.forEach((c,i)=>{
   const role=document.getElementById('ct-role-'+i),email=document.getElementById('ct-email-'+i),url=document.getElementById('ct-url-'+i);
   const name=document.getElementById('ct-name-'+i),phone=document.getElementById('ct-phone-'+i);
   if(role)c.role=role.value;if(email)c.email=email.value.trim();if(url)c.url=url.value.trim();
   if(name)c.name=name.value.trim();if(phone)c.phone=phone.value.trim();
  });
  const g=(id,fn)=>{const n=document.getElementById(id);if(n)fn(n)};
  g('effective',n=>{st.review.effective=n.value});g('source',n=>{st.review.source=n.value});g('rev-role',n=>{st.review.role=n.value});g('eq-email',n=>{st.review.email=n.value.trim()});g('rev-lang',n=>{st.review.lang=n.value});g('spec-source',n=>{st.review.specSource=n.value.trim()});g('rev-confirm',n=>{st.review.confirm=n.checked});
 }

 function setErr(id,msg){
  const map={imo:'imo-err',mmsi:'mmsi-err',rebuilt_year:'rebuilt-err',built:'built-err',url:'url-err',email:'eq-email-err'};
  const n=document.getElementById(map[id]||('f-'+id+'-err'));
  const input=id==='email'?document.getElementById('eq-email'):els.fields[id]&&els.fields[id].input;
  if(n)n.textContent=msg||'';
  if(input)input.classList.toggle('is-invalid',!!msg);
  return !msg;
 }
 function imoOk(s){if(!s)return true;s=s.replace(/^IMO/i,'').trim();if(!/^\d{7}$/.test(s))return false;let t=0;for(let i=0;i<6;i++)t+=(+s[i])*(7-i);return t%10===+s[6]}
 function numOk(s){if(!s)return true;return /^\d+(\.\d+)?$/.test(s)&&Number(s)<1e7}
 function validate(){
  let ok=true;
  FIELDS.forEach(f=>{
   const v=st.fields[f.id].value.trim();
   let msg='';
   if(f.id==='imo'&&!imoOk(v))msg='IMO must be 7 digits with a valid check digit';
   else if(f.id==='mmsi'&&v&&!/^\d{9}$/.test(v))msg='MMSI must be exactly 9 digits';
   else if(f.id==='rebuilt_year'&&v){
    const b=st.fields.built.value.trim();
    if(!/^\d{4}$/.test(v))msg='Rebuilt year must be a 4-digit year';
    else if(+v>new Date().getFullYear()+1)msg='Rebuilt year cannot be in the future';
    else if(/^\d{4}$/.test(b)&&+v<+b)msg='Rebuilt year cannot be before the year built ('+b+')';
   }else if(f.kind==='year'&&v&&!/^\d{4}$/.test(v))msg='Enter a 4-digit year';
   else if(f.id==='built'&&v&&(/^\d{4}$/.test(v)?(+v<1850||+v>2035):true))msg=/^\d{4}$/.test(v)?'Year built looks out of range':'Enter a 4-digit year';
   else if((f.kind==='decimal'||f.kind==='int')&&v&&!numOk(v))msg='Enter a non-negative number';
   else if(f.kind==='int'&&v&&!/^\d+$/.test(v))msg='Enter a whole number';
   else if(f.kind==='url'&&v&&!(/^https?:\/\//i.test(v)&&window.RV.safeUrl(v)))msg='Web page must start with http:// or https://';
   if(!setErr(f.id,msg))ok=false;
  });
  st.contacts.forEach((c)=>{
   if(c.email&&!EMAIL.test(c.email))ok=false;
   if(c.url&&!(/^https?:\/\//i.test(c.url)&&window.RV.safeUrl(c.url)))ok=false;
  });
  CARD_TYPES.forEach(t=>st.cards[t].forEach(c=>{
   if(c.more.l22&&!L22.test(c.more.l22))ok=false;
   if(c.more.quantity&&!(/^\d{1,3}$/.test(c.more.quantity)&&+c.more.quantity>=1&&+c.more.quantity<=999))ok=false;
  }));
  return ok;
 }
 function needsEmail(plan){
  return !!(plan.profile.length||plan.added.length||plan.changed.length||plan.removed.length||plan.contacts||st.review.confirm);
 }
 function numOrNull(s){if(!str(s).trim())return null;const n=Number(s);return isFinite(n)?n:null}
 function storedUnit(id){
  if(id==='speed_cruise_kn')return 'kn';
  if(id==='endurance_days')return 'd';
  if(id==='range_nm')return 'nmi';
  if(id==='len'||id==='beam'||id==='draft')return 'm';
  return null;
 }
 function displayFactor(unit){
  if(unit==='kn')return KN;
  if(unit==='nmi')return NM;
  if(unit==='d')return DAY;
  if(unit==='m')return 1;
  return null;
 }
 /* Same rounding as equipment.js fmtQ: SI value divided by the display-unit factor. */
 function profileText(cell){
  if(!cell||cell.value==null||cell.value==='')return '(blank)';
  if(typeof cell.value!=='number'||!isFinite(cell.value))return str(cell.value);
  const fac=displayFactor(cell.display_unit);
  const x=cell.value/(fac==null?1:fac);
  const r=Math.abs(x)>=100?Math.round(x):Math.round(x*100)/100;
  const u=cell.display_unit==='m2'?'m²':cell.display_unit==='m3'?'m³':cell.display_unit==='ft2'?'ft²':(cell.display_unit||'');
  return r.toLocaleString('en')+(u?' '+u:'');
 }

 function buildPlan(){
  const changes=[];const core={};const confirmed=[];
  FIELDS.forEach(f=>{
   const row=st.fields[f.id];
   if(!included(f.sec))return;
   const nv=row.value.trim();
   const ov=row.base;
   const key=REGISTRY_CHANGE[f.id];
   if(key&&nv!==ov)changes.push({field:key,old:ov||null,new:nv||null});
   if(f.core&&nv){
    let out;
    if(f.kind==='decimal'||f.kind==='int'||f.kind==='year')out=numOrNull(nv);
    else if(f.kind==='tags')out=nv.split(',').map(s=>s.trim()).filter(Boolean);
    else if(f.id==='dp_imo_class')out=numOrNull(nv);
    else out=nv;
    if(out!=null&&out!==''&&!(Array.isArray(out)&&!out.length))core[f.core]=out;
   }
  });
  if(included('core-refit')){
   const y=st.fields.rebuilt_year,n=st.fields.rebuilt_note;
   const parts=[];
   if(y.value.trim())parts.push(y.value.trim());
   if(n.value.trim())parts.push(n.value.trim());
   if(parts.length)core.last_conversion=parts.join(' ');
  }
  PARTS.forEach(p=>{if(included(p))confirmed.push(p)});
  CARD_TYPES.forEach(t=>{
   if(!included(t))return;
   const list=[];
   st.cards[t].forEach(c=>{
    if(!cardFilled(c))return;
    const item={};
    Object.keys(c.values).forEach(k=>{if(str(c.values[k]).trim()!=='')item[k]=c.values[k].trim()});
    list.push(item);
   });
   if(list.length)core[t]=list;
  });
  if(included('handling')||included('cargo_cranes')){
   const bag={};
   if(included('handling'))bag.handling=st.cards.handling.map(c=>c.values);
   if(included('cargo_cranes'))bag.cargo_cranes=st.cards.cargo_cranes.map(c=>c.values);
   const rows=(window.RV_CORE_REPORT&&typeof RV_CORE_REPORT.mapLiftingGear==='function')?RV_CORE_REPORT.mapLiftingGear(bag):[];
   if(rows&&rows.length)core.lifting_gear=rows;
  }
  const profile=[];
  FIELDS.forEach(f=>{
   if(!f.profile||!included(f.sec))return;
   const nv=st.fields[f.id].value.trim(),ov=st.fields[f.id].base;
   if(nv===ov)return;
   const [pkey,fac,text]=f.profile;
   if(text){profile.push({field:pkey,old:ov?{value:ov}:null,new:nv?{value:nv}:null});return}
   const si=nv===''?null:Math.round(Number(nv)*(fac||1)*1e6)/1e6;
   const oldSi=ov===''?null:Math.round(Number(ov)*(fac||1)*1e6)/1e6;
   /* value is SI (m/s, m, s). display_unit is the unit a person reads, matching data/equipment.json: kn, nmi, d, or m. */
   const unit=storedUnit(f.id);
   const pack=v=>v==null?null:{value:v,display_unit:unit};
   profile.push({field:pkey,old:pack(oldSi),new:pack(si)});
  });
  const added=[],changed=[],removed=[];
  CARD_TYPES.forEach(t=>{
   if(!included(t))return;
   st.removed[t].forEach(id=>{const orig=findItem(id);removed.push({id,name:orig?str(orig.name):id})});
   st.cards[t].forEach(c=>{
    if(!cardFilled(c))return;
    const item=toEquipItem(t,c);
    if(!c.eqId)added.push(item);
    else if(!sameCard(c))changed.push({id:c.eqId,before:c.orig?stripItem(c.orig):{id:c.eqId},after:item});
   });
  });
  let contacts=null;
  if(included('core-contacts')){
   const pub=st.contacts.filter(c=>c.email||c.url).map(c=>({role:c.role,email:c.email||null,url:c.url||null}));
   const old=st.contactBase.map(c=>({role:c.role,email:c.email||null,url:c.url||null}));
   if(JSON.stringify(pub)!==JSON.stringify(old))contacts={old,new:pub};
  }
  return {changes,core,confirmed,profile,added,changed,removed,contacts};
 }
 function findItem(id){const rec=equipRec(st.id);return rec&&Array.isArray(rec.items)?rec.items.find(x=>x&&x.id===id)||null:null}
 function stripItem(it){const o={};['id','category','category_other','name','make','model','l22','l05','quantity','specs','measure','status','notes','notes_original_lang','updated_at','updated_by_role','prov'].forEach(k=>{if(it[k]!==undefined)o[k]=it[k]});return o}
 function specsText(type,values){
  const bits=[];
  Object.entries(values).forEach(([k,v])=>{if(!str(v).trim()||k==='description'||k==='manufacturer'||k==='model')return;bits.push(k.replace(/_/g,' ')+': '+str(v).trim())});
  return bits.join('; ').slice(0,300);
 }
 function toEquipItem(type,c){
  const cat=c.more.category||DEFAULT_CAT[type];
  const lang=/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(st.review.lang)?st.review.lang:'en';
  const notes={};if(c.more.notes.trim())notes[lang]=c.more.notes.trim().slice(0,500);
  const src=c.more.source.trim();
  const q=c.more.quantity&&/^\d+$/.test(c.more.quantity)?+c.more.quantity:null;
  return {id:c.eqId||('new-'+c.uid.replace(/^new-/,'')),category:cat,category_other:cat==='other'?(c.more.category_other||DEFAULT_OTHER[type]||'Other').slice(0,60):'',
   name:(c.values.description||c.values.kind||'Item').slice(0,120),make:(c.values.manufacturer||'').slice(0,80),model:(c.values.model||'').slice(0,80),
   l22:L22.test(c.more.l22)?c.more.l22:null,l05:c.l05||null,quantity:q,specs:specsText(type,c.values),measure:c.measure||null,
   status:['installed','planned','removed'].includes(c.more.status)?c.more.status:'installed',notes,notes_original_lang:Object.keys(notes).length?lang:null,
   updated_at:today(),updated_by_role:(vocab().roles||[]).find(r=>r.key===st.review.role)?.label||'',
   prov:{verification:'operator-verified',source:src&&!/^https?:/i.test(src)?src.slice(0,300):'Operator submission',source_url:/^https?:\/\//i.test(src)&&window.RV.safeUrl(src)?src:null,by_role:(vocab().roles||[]).find(r=>r.key===st.review.role)?.label||'',at:today()}};
 }
 function sameCard(c){
  const keys=Object.keys(c.values);
  if(keys.some(k=>(c.values[k]||'')!==(c.base[k]||'')))return false;
  return ['status','quantity','notes','source','l22','category'].every(k=>(c.more[k]||'')===(c.baseMore[k]||''));
 }

 function equipmentSubmission(plan){
  const email=st.review.email.trim();
  return {schema:'rv-equipment-change/1',submission_id:'sub-'+today().replace(/-/g,'')+'-'+rid(),created_at:new Date().toISOString(),status:'pending_review',
   vessel_id:st.id,vessel_name:str(st.v.name),base_data_updated:str((window.RV_EQUIP||{}).updated)||null,
   submitter:{role:st.review.role,email,email_domain:email.split('@')[1]||'',notes_language:st.review.lang,private:true},
   review_notes:st.review.source.trim()||null,spec_source:st.review.specSource||null,verify_all:!!st.review.confirm,
   core_changes:plan.changes,profile_changes:plan.profile,contacts:plan.contacts,items:{added:plan.added,changed:plan.changed,removed:plan.removed}};
 }
 function changeSet(plan,equip){
  return {vessel_id:st.id,effective_from:st.review.effective||today(),source:st.review.source.trim()||null,changes:plan.changes,status:'pending_review',
   core_profile:plan.core,confirmed_sections:plan.confirmed,equipment_submission:equip};
 }

 function invalidatePreview(){
  previewBlobs.forEach(u=>{try{URL.revokeObjectURL(u)}catch(err){}});
  previewBlobs=[];
  const diff=document.getElementById('diff');
  if(diff)diff.replaceChildren();
  window.__rvLastChangeSet=null;
  window.__rvLastSubmission=null;
 }
 function bindPreviewInvalidation(){
  const form=document.getElementById('f');
  if(!form||form.dataset.coreInvalidate)return;
  form.dataset.coreInvalidate='1';
  const drop=()=>invalidatePreview();
  form.addEventListener('input',drop);
  form.addEventListener('change',drop);
 }
 function partTitle(id){
  const sec=SECTIONS.find(s=>s.id===id);
  if(sec)return sec.title;
  return CARD_TITLE[id]||id;
 }
 function joinTitles(names){
  if(names.length<=1)return names[0]||'';
  if(names.length===2)return names[0]+' and '+names[1];
  return names.slice(0,-1).join(', ')+', and '+names[names.length-1];
 }
 function editedUnticked(){
  const dirty={};
  FIELDS.forEach(f=>{
   const row=st.fields[f.id];
   if(row&&row.value.trim()!==(row.base||''))dirty[f.sec]=true;
  });
  CARD_TYPES.forEach(t=>{
   if(st.removed[t].length||st.cards[t].some(c=>!sameCard(c)))dirty[t]=true;
  });
  const pub=st.contacts.filter(c=>c.email||c.url).map(c=>({role:c.role,email:c.email||null,url:c.url||null}));
  const old=st.contactBase.map(c=>({role:c.role,email:c.email||null,url:c.url||null}));
  if(JSON.stringify(pub)!==JSON.stringify(old))dirty['core-contacts']=true;
  return PARTS.filter(id=>dirty[id]&&!included(id)).map(partTitle);
 }
 function pendingIncludeSentence(names){
  const list=joinTitles(names);
  if(names.length===1)return 'You edited '+list+', but Include is not ticked for that section. Tick Include this section to put the edit in the suggestion.';
  return 'You edited '+list+', but Include is not ticked for those sections. Tick Include this section for each one to put the edits in the suggestion.';
 }
 function preview(){
  if(!st)return;
  sync();
  clearErrors();
  invalidatePreview();
  if(!validate()){showDiffError('Fix the highlighted fields first.');focusInvalid();return}
  const plan=buildPlan();
  const email=st.review.email.trim();
  const wantMail=needsEmail(plan);
  if(wantMail&&!EMAIL.test(email)){setErr('email','Enter a valid work email to include the equipment submission.');showDiffError('Add your work email under Send for review. It is required for an equipment or spec change, and it is not published.');focusInvalid();return}
  if(email&&!EMAIL.test(email)){setErr('email','Enter a valid work email, or leave it blank.');showDiffError('Fix the highlighted fields first.');return}
  personalWarn();
  const equip=wantMail?equipmentSubmission(plan):null;
  const cs=changeSet(plan,equip);
  const n=plan.changes.length+plan.confirmed.length+plan.profile.length+plan.added.length+plan.changed.length+plan.removed.length+(plan.contacts?1:0);
  const diff=document.getElementById('diff');if(!diff)return;
  if(!n&&!st.review.confirm){
   const pending=editedUnticked();
   if(pending.length){
    diff.replaceChildren(h('p',{class:'text-body-secondary mb-0',id:'core-pending-include'},pendingIncludeSentence(pending)));
    return;
   }
   diff.replaceChildren(h('p',{class:'text-body-secondary mb-0'},'No changes yet. Edit a field, or tick Include this section, to see the suggestion.'));
   return;
  }
  const cmp=comparisonList();
  const h3=h('h3',{class:'h5'},'Change set (not submitted)');
  const pre=h('pre',{class:'rv-code',id:'change-json'});pre.textContent=JSON.stringify(cs,null,2);
  const note=h('p',{class:'small text-body-secondary'},'Nothing has been sent. Download this file and email it to ships@oceandata.org. An editor will review it. Included Core fields, including inspection, overhaul and drydock dates, are in core_profile.');
  const fname=('rv-suggestion-'+st.id+'-'+today()).replace(/[^A-Za-z0-9-]/g,'')+'.json';
  const dl=h('a',{class:'btn btn-outline-primary btn-sm',id:'rv-suggestion-download',download:fname,role:'button'},'Download suggestion (JSON)');
  try{const blobUrl=URL.createObjectURL(new Blob([JSON.stringify(cs,null,2)],{type:'application/json'}));previewBlobs.push(blobUrl);dl.setAttribute('href',blobUrl)}catch(err){}
  const kids=[h3,pre,note,h('p',{class:'d-flex flex-wrap gap-2'},dl)];
  if(cmp)kids.unshift(cmp);
  if(equip){
   const ej=JSON.stringify(equip,null,2);
   const ename=('rv-change-'+st.id+'-'+equip.submission_id).replace(/[^A-Za-z0-9-]/g,'')+'.json';
   const ed=h('a',{class:'btn btn-outline-primary btn-sm',id:'eq-download',download:ename,role:'button'},'Download equipment submission (JSON)');
   try{const equipUrl=URL.createObjectURL(new Blob([ej],{type:'application/json'}));previewBlobs.push(equipUrl);ed.setAttribute('href',equipUrl)}catch(err){}
   const lines=[];
   plan.changes.forEach(c=>lines.push('Registry: '+c.field+': '+str(c.old||'(blank)')+' -> '+str(c.new||'(blank)')));
   plan.profile.forEach(c=>lines.push('Spec: '+c.field+': '+profileText(c.old)+' -> '+profileText(c.new)));
   plan.added.forEach(i=>lines.push('Added: '+i.name));
   plan.changed.forEach(c=>lines.push('Changed: '+(c.after&&c.after.name||c.id)));
   plan.removed.forEach(r=>lines.push('Removed: '+r.name));
   if(plan.contacts)lines.push('Role mailboxes updated');
   if(st.review.confirm)lines.push('Operator confirms the included sections are current');
   let body=['Submission '+equip.submission_id,'Vessel: '+str(st.v.name)+' ('+st.id+')','Role: '+st.review.role,'',lines.slice(0,25).join('\n'),lines.length>25?'and '+(lines.length-25)+' more':'','','Download '+ename+' and attach it yourself. It is not attached to this email.'].join('\n');
   if(body.length>1800)body=body.slice(0,1790)+'\n';
   const mail=document.createElement('a');
   mail.className='btn btn-outline-secondary btn-sm';mail.id='eq-mailto';
   mail.setAttribute('href','mailto:ships@oceandata.org?subject='+encodeURIComponent('Vessel update for review: '+str(st.v.name).slice(0,60)+' ('+st.id+')')+'&body='+encodeURIComponent(body));
   mail.textContent='Email summary to ships@oceandata.org';
   kids.push(h('p',{class:'small text-body-secondary'},'Download the JSON first. The email button opens your mail app with a short summary only. Attach the downloaded JSON yourself. Nothing is sent automatically.'),h('p',{class:'d-flex flex-wrap gap-2'},ed,mail));
   window.__rvLastSubmission=equip;
  }else kids.push(h('p',{class:'small text-body-secondary mb-0'},'No equipment submission file. Add your work email and include a spec or equipment section when you want that file. The suggestion above is still only a preview.'));
  const pending=editedUnticked();
  if(pending.length)kids.unshift(h('p',{class:'text-body-secondary',id:'core-pending-include'},pendingIncludeSentence(pending)));
  diff.replaceChildren(...kids);
  window.__rvLastChangeSet=cs;
 }
 function clearErrors(){
  document.querySelectorAll('#f .is-invalid').forEach(n=>n.classList.remove('is-invalid'));
  document.querySelectorAll('#f .text-danger').forEach(n=>{if(n.id&&n.id.endsWith('-err')||n.id==='imo-err'||n.id==='mmsi-err'||n.id==='rebuilt-err')n.textContent=''});
 }
 function showDiffError(msg){const diff=document.getElementById('diff');if(!diff)return;diff.replaceChildren(h('div',{class:'alert alert-danger small mb-0'},msg))}
 function focusInvalid(){const b=document.querySelector('#f .is-invalid');if(b&&b.focus)b.focus()}

 function refreshR2R(id){
  const host=document.getElementById('r2r-inventory');
  if(!host||!window.RV_EQ||typeof RV_EQ.fillR2RInventory!=='function')return;
  host.replaceChildren();
  const rec=equipRec(id);
  const local=(rec&&Array.isArray(rec.items)?rec.items:[]).filter(isR2RItem);
  if(local.length){
   const sample=local[0];
   RV_EQ.fillR2RInventory(host,{fetched:str(sample.updated_at),r2r_url:sample.prov&&sample.prov.source_url,items:local});
  }
  const meta=window.RV_EQ_R2R&&RV_EQ_R2R.vessels&&own(RV_EQ_R2R.vessels,id)?RV_EQ_R2R.vessels[id]:null;
  if(!meta||!/^MV-[0-9]{4}$/.test(id)||!window.fetch)return;
  const token=id;
  fetch('data/equipment/r2r/'+id+'.json',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(doc=>{
   if(!st||st.id!==token||!doc||doc.vessel_id!==id)return;
   RV_EQ.fillR2RInventory(host,doc);
  }).catch(()=>{});
 }
 function lookupToken(raw,vessels,byId,demoId){
  const s=String(raw||'').trim();
  if(!s)return '';
  if(byId&&own(byId,s))return s;
  if(demoId&&s===demoId)return demoId;
  const imo=s.replace(/^IMO/i,'').trim();
  if(/^[0-9]{7}$/.test(imo)){
   const hits=(vessels||[]).filter(v=>String(v&&v.imo||'')===imo);
   if(hits.length===1&&hits[0]&&hits[0].id)return String(hits[0].id);
  }
  return '';
 }
 function portalChoice(){
  const vessels=window.RV&&typeof RV.vessels==='function'?RV.vessels():[];
  const byId=window.RV&&typeof RV.byId==='function'?RV.byId():{};
  const demo=demoPack();
  const demoId=demo&&demo.vessel&&demo.vessel.id?String(demo.vessel.id):'';
  let idRaw=null,vesselRaw=null;
  try{
   const q=new URLSearchParams(location.search);
   if(q.has('id'))idRaw=q.get('id');
   if(q.has('vessel'))vesselRaw=q.get('vessel');
  }catch(err){idRaw=null;vesselRaw=null}
  const hasId=idRaw!=null&&String(idRaw).trim()!=='';
  const hasVessel=vesselRaw!=null&&String(vesselRaw).trim()!=='';
  const hasOption=id=>!!(pickEl&&[...pickEl.options].some(o=>o.value===id));
  if(!hasId&&!hasVessel){
   if(demoId&&hasOption(demoId))return {missing:false,id:demoId};
   if(hasOption('MV-0423'))return {missing:false,id:'MV-0423'};
   return {missing:false,id:pickEl?pickEl.value:''};
  }
  const ids=[];
  if(hasId)ids.push(lookupToken(idRaw,vessels,byId,demoId));
  if(hasVessel)ids.push(lookupToken(vesselRaw,vessels,byId,demoId));
  if(ids.some(id=>!id))return {missing:true,id:''};
  if(ids.length===2&&ids[0]!==ids[1])return {missing:true,id:''};
  return {missing:false,id:ids[0]};
 }
 function setEditorVisible(on){
  const root=document.getElementById('core-root');
  if(root){root.hidden=!on;root.classList.toggle('d-none',!on)}
  const panel=document.getElementById('rv-core-preview');
  /* d-none wins over display utilities, including a flex row. */
  if(panel){panel.hidden=!on;panel.classList.toggle('d-none',!on)}
  const previewBtn=document.getElementById('preview');
  if(previewBtn&&previewBtn.parentElement)previewBtn.parentElement.classList.toggle('d-none',!on);
  const ident=document.getElementById('core-vessel-identity');
  if(ident)ident.hidden=!on;
  ['core-download-pdf','core-print','core-save-draft'].forEach(id=>{
   const n=document.getElementById(id);
   if(n)n.disabled=!on;
  });
 }
 function paintIdentity(){
  const name=document.getElementById('core-vessel-name');
  const op=document.getElementById('core-vessel-operator');
  const idEl=document.getElementById('core-vessel-id');
  if(!name||!op||!idEl)return;
  const root=document.getElementById('core-root');
  const hidden=root&&(root.hidden||root.classList.contains('d-none'));
  if(!st||hidden){name.textContent='';op.textContent='';idEl.textContent='';return}
  name.textContent=str(st.v&&st.v.name);
  op.textContent=str(st.v&&st.v.operator);
  idEl.textContent=st.id||'';
 }
 function bindVesselFilter(){
  const box=document.getElementById('core-vessel-filter');
  if(!box||!pickEl||box.dataset.coreBound)return;
  box.dataset.coreBound='1';
  box.addEventListener('input',()=>{
   const q=box.value.trim().toLowerCase();
   [...pickEl.options].forEach(o=>{
    if(o.hasAttribute('data-rv-missing'))return;
    const show=!q||o.textContent.toLowerCase().indexOf(q)>=0||String(o.value).toLowerCase().indexOf(q)>=0;
    o.hidden=!show;
   });
  });
 }
 /* Wide screens keep the preview beside the editor. Narrow screens place it just before contact details. */
 function placePreview(){
  const slot=document.getElementById('rv-core-preview');
  const review=document.getElementById('core-review');
  const side=document.getElementById('rv-core-side');
  if(!slot||!review||!side)return;
  const wide=window.matchMedia('(min-width:992px)').matches;
  if(wide){if(slot.parentElement!==side)side.append(slot)}
  else if(slot.nextElementSibling!==review)review.parentElement.insertBefore(slot,review);
 }
 function comparisonList(){
  const items=[];
  FIELDS.forEach(f=>{
   if(!included(f.sec))return;
   const row=st.fields[f.id];
   if(!row||row.value.trim()===(row.base||''))return;
   items.push(f.label+': '+(row.base||'(blank)')+' -> '+(row.value.trim()||'(blank)'));
  });
  if(!items.length)return null;
  const ul=h('ul',{class:'mb-3',id:'core-comparison'});
  items.forEach(text=>ul.append(h('li',{},text)));
  return h('div',{},h('h3',{class:'h6',id:'core-comparison-h'},'Old and proposed'),ul);
 }
 function ensurePlaceholder(){
  if(!pickEl)return;
  let blank=pickEl.querySelector('option[data-rv-missing]');
  if(!blank){
   blank=h('option',{value:'','data-rv-missing':'1'},'Choose a vessel');
   pickEl.prepend(blank);
  }
  pickEl.value='';
 }
 function showNotFound(){
  invalidatePreview();
  ensurePlaceholder();
  let note=document.getElementById('core-vessel-missing');
  if(!note){
   note=h('div',{id:'core-vessel-missing',class:'alert alert-warning',role:'status'});
   note.textContent='That vessel was not found. Choose a vessel from the list.';
   const row=pickEl&&pickEl.closest?pickEl.closest('.row'):null;
   if(row&&row.parentNode)row.after(note);
   else{
    const root=document.getElementById('core-root');
    if(root&&root.parentNode)root.parentNode.insertBefore(note,root);
   }
  }
  note.hidden=false;
  setEditorVisible(false);
  paintIdentity();
 }
 function hideNotFound(){
  const note=document.getElementById('core-vessel-missing');
  if(note)note.hidden=true;
  if(pickEl){
   const blank=pickEl.querySelector('option[data-rv-missing]');
   if(blank)blank.remove();
  }
  setEditorVisible(true);
 }
 function load(id,skipDraft){
  invalidatePreview();
  const v=vesselRecord(id);
  if(!v){showNotFound();return}
  hideNotFound();
  emptyState(id,v);
  if(isDemoId(id)||v.is_demo)prefillDemo();
  else prefill(v);
  const had=!skipDraft&&applyDraft(readDraft());
  paint();
  paintIdentity();
  placePreview();
  if(!(isDemoId(id)||v.is_demo))refreshR2R(id);
  const diff=document.getElementById('diff');if(diff)diff.replaceChildren();
  if(had)setStatus('Restored a copy saved in this browser. It has not been submitted.');
  else setStatus('');
 }

 function init(opts){
  if(!window.RV||!opts||!opts.pick)return;
  pickEl=opts.pick;
  const root=document.getElementById('core-root');if(!root)return;
  ensureShell(root);
  const prev=document.getElementById('preview');
  if(prev&&!prev.dataset.coreBound){prev.dataset.coreBound='1';prev.addEventListener('click',preview)}
  const pdfBtn=document.getElementById('core-download-pdf');
  if(pdfBtn&&!pdfBtn.dataset.coreBound){pdfBtn.dataset.coreBound='1';pdfBtn.addEventListener('click',downloadVesselPdf)}
  const printBtn=document.getElementById('core-print');
  if(printBtn&&!printBtn.dataset.coreBound){printBtn.dataset.coreBound='1';printBtn.addEventListener('click',()=>{if(!st)return;sync();const report=makeVesselReport();if(report)printVesselReport(report)})}
  const saveAll=document.getElementById('core-save-draft');
  if(saveAll&&!saveAll.dataset.coreBound){saveAll.dataset.coreBound='1';saveAll.addEventListener('click',()=>{if(!st)return;saveDraft('Saved in this browser only. Nothing was sent and nothing is published.')})}
  bindVesselFilter();
  placePreview();
  if(!window.__rvCorePlace){
   window.__rvCorePlace=1;
   const mq=window.matchMedia('(min-width:992px)');
   const onPlace=()=>placePreview();
   if(mq.addEventListener)mq.addEventListener('change',onPlace);
   else if(mq.addListener)mq.addListener(onPlace);
   window.addEventListener('resize',onPlace);
   if(window.ResizeObserver){const ro=new ResizeObserver(onPlace);ro.observe(document.documentElement)}
  }
  bindPreviewInvalidation();
  if(!pickEl.dataset.coreBound){pickEl.dataset.coreBound='1';pickEl.addEventListener('change',()=>load(pickEl.value))}
  const choice=portalChoice();
  if(choice.missing)showNotFound();
  else{
   if(choice.id&&[...pickEl.options].some(o=>o.value===choice.id))pickEl.value=choice.id;
   load(choice.id||pickEl.value);
  }
  if(!window.__rvCoreHash){
   window.__rvCoreHash=1;
   window.addEventListener('hashchange',()=>openSection(location.hash.replace(/^#/,'')));
  }
  const hash=location.hash.replace(/^#/,'');
  if(hash)openSection(hash);
 }
 function openSection(id){
  if(id==='all'){
   setAllOpen(true);
   const top=document.getElementById('update-h')||document.getElementById('core-acc');
   if(top&&top.scrollIntoView)top.scrollIntoView({block:'start'});
   return;
  }
  if(/^(core-cruise|new-cruise|cruise|c-start|c-end|c-from|c-to|c-proj|c-fund)$/.test(id)){
   const top=document.getElementById('update-h')||document.getElementById('f');
   if(top&&top.scrollIntoView)top.scrollIntoView({block:'start'});
   return;
  }
  const alias=id==='eq-specs'||id==='core-specs'?'core-specs':id==='eq-editor'||id==='core-equipment'?'eq-editor':id;
  const panel=document.getElementById(alias+'-panel');
  const item=document.getElementById(alias);
  if(panel)setPanelOpen(panel,true);
  else{
   const el=document.getElementById(id);
   const inside=el&&el.closest?el.closest('#core-acc .accordion-collapse'):null;
   if(inside)setPanelOpen(inside,true);
  }
  syncExpandBtn();
  const target=item||document.getElementById(id);
  if(target&&target.scrollIntoView)target.scrollIntoView({block:'start'});
 }

 function publicText(raw){
  if(raw==null||raw==='')return '';
  if(typeof raw==='boolean')return raw?'Yes':'No';
  if(typeof raw==='object'){
   if(Array.isArray(raw)){
    const tags=CAPABILITY_TAGS.reduce((m,pair)=>{m[pair[0]]=pair[1];return m},{});
    return raw.map(item=>{
     const s=str(item).trim();
     return tags[s]||s;
    }).filter(Boolean).join('; ');
   }
   if(own(raw,'value'))return publicText(raw.value);
   return '';
  }
  const s=str(raw).trim();
  if(!s||s==='null')return '';
  if(s==='yes'||s==='true')return 'Yes';
  if(s==='no'||s==='false')return 'No';
  const tags=CAPABILITY_TAGS.reduce((m,pair)=>{m[pair[0]]=pair[1];return m},{});
  if(own(tags,s))return tags[s];
  const ice=ICE_CLASS_SYSTEM.find(p=>p[0]===s);
  if(ice)return ice[1];
  const soc=CLASS_SOCIETY.find(p=>p[0]===s);
  if(soc)return soc[1];
  const dp=DP_IMO.find(p=>p[0]===s||p[0]===String(raw));
  if(dp)return dp[1];
  const lift=LIFTING_GEAR_TYPE.find(p=>p[0]===s);
  if(lift)return lift[1];
  return s;
 }
 function renderPublic(v){
  const host=document.getElementById('specs');
  if(!host||!v||!v.core||typeof v.core!=='object'||Array.isArray(v.core))return;
  const core=v.core;
  const dl=h('dl',{class:'row small mb-0'});
  let n=0;
  PUBLIC_SCALARS.forEach(([key,label,unit])=>{
   const text=publicText(core[key]);
   if(!text)return;
   n++;
   dl.append(h('dt',{class:'col-5 col-sm-4 fw-normal text-body-secondary'},label),h('dd',{class:'col-7 col-sm-8 mb-1'},unit?text+' '+unit:text));
  });
  const blocks=[];
  PUBLIC_GROUPS.forEach(([title,rows])=>{
   const g=h('dl',{class:'row small mb-0'});
   let gn=0;
   rows.forEach(([key,label,unit])=>{
    const text=publicText(core[key]);
    if(!text)return;
    gn++;n++;
    g.append(h('dt',{class:'col-5 col-sm-4 fw-normal text-body-secondary'},label),h('dd',{class:'col-7 col-sm-8 mb-1'},unit?text+' '+unit:text));
   });
   if(gn)blocks.push(h('div',{class:'mt-3'},h('h3',{class:'h6'},title),g));
  });
  PUBLIC_CARDS.forEach(([key,title,fields])=>{
   const arr=Array.isArray(core[key])?core[key]:[];
   const vis=arr.filter(it=>it&&typeof it==='object');
   if(!vis.length)return;
   const wrap=h('div',{class:'mt-3'},h('h3',{class:'h6'},title));
   vis.forEach(it=>{
    const d=h('dl',{class:'row small mb-0'});
    fields.forEach(([k,lab])=>{
     if(/serial|rating_code|deficien|condition|contact|problem|comment/i.test(k))return;
     const text=publicText(it[k]);
     if(!text)return;
     d.append(h('dt',{class:'col-5 fw-normal text-body-secondary'},lab),h('dd',{class:'col-7 mb-1'},text));
    });
    if(d.childNodes.length){n++;wrap.append(h('div',{class:'border rounded p-2 mb-2'},d))}
   });
   if(wrap.childNodes.length>1)blocks.push(wrap);
  });
  if(!n)return;
  const col=h('div',{class:'col-12',id:'core-public'});
  const bodyKids=[h('h2',{class:'h5 card-title',id:'core-public-h'},'Core profile'),h('p',{class:'small text-body-secondary'},'Voluntary profile supplied for review.')];
  if(dl.childNodes.length)bodyKids.push(dl);
  blocks.forEach(b=>bodyKids.push(b));
  col.append(h('section',{class:'card','aria-labelledby':'core-public-h'},h('div',{class:'card-body'},...bodyKids)));
  host.append(col);
 }

 function reportState(){
  const fields={};
  FIELDS.forEach(f=>{fields[f.id]=st.fields[f.id].value});
  const cards={};
  CARD_TYPES.forEach(t=>{cards[t]=st.cards[t].map(c=>Object.assign({},c.values))});
  return {
   id:st.id,
   name:st.fields.name.value||(st.v&&st.v.name)||'',
   isDemo:isDemoVessel(),
   fields:fields,
   cards:cards,
   contacts:st.contacts.map(c=>({role:c.role,email:c.email,url:c.url,name:c.name||'',phone:c.phone||''}))
  };
 }
 function makeVesselReport(){
  const api=window.RV_CORE_REPORT;
  if(!api||typeof api.buildVesselReport!=='function')return null;
  return api.buildVesselReport(reportState());
 }
 /* Read-only report for one vessel. Same prefill as the operator portal, with no editor and no browser draft. */
 function prepareReport(id){
  const v=vesselRecord(id);
  if(!v)return null;
  emptyState(id,v);
  if(isDemoId(id)||v.is_demo)prefillDemo();
  else prefill(v);
  return makeVesselReport();
 }
 function downloadVesselPdf(){
  if(!st)return;
  sync();
  const report=makeVesselReport();
  window.__rvLastReport=report;
  if(!report)return;
  const JsPDF=window.jspdf&&window.jspdf.jsPDF;
  if(typeof JsPDF!=='function'){printVesselReport(report);return}
  try{
   const doc=new JsPDF({unit:'pt',format:'letter',compress:true});
   if(typeof doc.autoTable!=='function'){printVesselReport(report);return}
   renderVesselPdf(doc,report);
   doc.save(report.filename);
  }catch(err){
   printVesselReport(report);
  }
 }
 function renderVesselPdf(doc,report){
  const api=window.RV_CORE_REPORT;
  if(!api||typeof api.renderVesselPdf!=='function')throw new Error('PDF report renderer is not loaded');
  api.renderVesselPdf(doc,report);
 }
 function rowsTable(rows){
  const body=h('tbody');
  (rows||[]).forEach(r=>{
   if(!r)return;
   body.append(h('tr',{},h('th',{scope:'row'},r.label||''),h('td',{},r.value||'')));
  });
  return h('table',{},body);
 }
 function printVesselReport(report){
  if(!report)return;
  let host=document.getElementById('core-print-root');
  if(!host){
   host=h('div',{id:'core-print-root'});
   document.body.append(host);
  }
  const bits=[h('h1',{},report.title||'Core profile')];
  if(report.notice)bits.push(h('p',{},report.notice));
  (report.header||[]).forEach(line=>{if(line)bits.push(h('p',{},line))});
  (report.sections||[]).forEach(sec=>{
   bits.push(h('h2',{},sec.heading||''));
   bits.push(rowsTable(sec.rows));
  });
  let lastGroup='';
  (report.cards||[]).forEach(card=>{
   if(card.group&&card.group!==lastGroup){lastGroup=card.group;bits.push(h('h2',{},card.group))}
   bits.push(h('h3',{},card.title||''));
   bits.push(rowsTable(card.rows));
  });
  if(report.contacts&&report.contacts.length){
   bits.push(h('h2',{},'Role mailboxes (fictitious example)'));
   report.contacts.forEach(c=>{
    bits.push(h('h3',{},c.title||''));
    bits.push(rowsTable(c.rows));
   });
  }
  bits.push(h('p',{class:'rv-print-footer'},report.footer||'A feature of ResearchVessels.org'));
  host.replaceChildren(...bits);
  const root=document.body;
  if(!root)return;
  root.classList.add('core-printing');
  const endPrint=()=>{
   root.classList.remove('core-printing');
   const printed=document.getElementById('core-print-root');
   if(printed)printed.replaceChildren();
  };
  window.addEventListener('afterprint',endPrint,{once:true});
  if(typeof window.print==='function'){
   try{window.print()}catch(err){
    window.removeEventListener('afterprint',endPrint);
    endPrint();
   }
  }else{
   window.removeEventListener('afterprint',endPrint);
   endPrint();
  }
 }

 window.RV_CORE={init,renderPublic,openSection,downloadVesselPdf,printVesselReport,reportState,prepareReport};
 if(window.RV_CORE_REPORT){
  window.RV_CORE.buildVesselReport=window.RV_CORE_REPORT.buildVesselReport;
  window.RV_CORE.pdfFilename=window.RV_CORE_REPORT.pdfFilename;
 }
})();
