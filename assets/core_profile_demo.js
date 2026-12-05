/* Portal-only fictitious example for the operator form. Not part of the public fleet
   (data/vessels.js stays real ships). Seed values are static literals. Gaps the seed
   left blank are filled with obviously fake demo data (example.org, 555-01xx).
   Nothing here is fetched, and nothing is published from this page. */
(function(){
 'use strict';
 const vessel={
  id:'DEMO-KAHUNA',
  name:'Big Kahuna (fictitious)',
  operator:'Big Kahuna Oceanographic Institute (demo data)',
  owner:'Big Kahuna Oceanographic Institute (demo data)',
  homeport:'Cape May, New Jersey',
  imo:'0000000',
  cs:'DEMO1',
  mmsi:'000000000',
  country:'US',
  built:'2001',
  status:'Active',
  url:'https://example.org/big-kahuna',
  is_demo:true
 };
 const fields={
  name:'Big Kahuna (fictitious)',
  operator:'Big Kahuna Oceanographic Institute (demo data)',
  owner:'Big Kahuna Oceanographic Institute (demo data)',
  homeport:'Cape May, New Jersey',
  imo:'0000000',
  cs:'DEMO1',
  builder:'Kahuna Bay Shipbuilding, Inc. (fictional)',
  built:'2001',
  mmsi:'000000000',
  flag:'US',
  status:'active',
  url:'https://example.org/big-kahuna',
  len:'45.11',
  beam:'10.06',
  draft:'3.2',
  displacement:'652',
  gt:'498',
  speed_cruise_kn:'10.5',
  speed_max_kn:'12.4',
  range_nm:'4500',
  endurance_days:'18',
  endurance_limited_by:'Food',
  berths:'14',
  crew_berths:'9',
  crew:'9',
  technicians:'2',
  persons_on_board_max:'24',
  hull_type:'Monohull',
  ice_class:'None',
  ice_class_system:'',
  class_society:'ABS',
  class_notation:'+100A1 Research Vessel',
  official_registry_number:'1234567',
  propulsion_type:'Diesel, geared',
  shaft_hp:'1700',
  bow_thruster_type:'Tunnel, fixed pitch, electric drive',
  bow_thruster_hp:'300',
  stern_thruster_type:'none',
  dp_class:'IMO DP Equipment Class 1',
  dp_imo_class:'1',
  dp_notation:'DP(AM)',
  rebuilt_year:'2019',
  rebuilt_note:'Midlife refit (science power, lab HVAC, bridge electronics)',
  rebuilt_source:'Fictitious yard report, Kahuna Bay Shipbuilding, 2019 (https://example.org/big-kahuna/refit)',
  inspection_date:'2026-03-18',
  last_overhaul:'2019-06-01',
  last_drydock:'2024-02-01',
  primary_voltage:'480 V AC, 60 Hz',
  underway_data_system:'OpenRVDAS logging navigation, met, TSG, ADCP and winch data at 1 Hz; cruise package to R2R',
  internet:'VSAT (Ku band, 4 Mbps) plus LEO satellite service; science and crew networks separated',
  van_positions:'2',
  van_power:'480 V 3 phase, 100 A, and 208/120 V 3 phase, 60 A, at each van position',
  van_sea_water:'yes',
  noise_standard:'',
  has_moon_pool:'no',
  moon_pool_length_m:'',
  moon_pool_width_m:'',
  supports_rov:'yes',
  supports_auv:'yes',
  supports_hov:'no',
  fuel_capacity_m3:'85',
  fresh_water_capacity_m3:'12',
  installed_power_kw:'1268',
  has_helideck:'no',
  helideck_d_value_m:'',
  helicopter_hangar_capacity:'',
  normal_operating_area:'Mid-Atlantic Bight',
  capability_tags:'multibeam_deep,mooring_ops'
 };
 const cards={
  labs:[
   {id:'demo-lab-1',description:'Main lab',use:'Wet and dry',area_m2:'39',air_conditioned:'yes'},
   {id:'demo-lab-2',description:'Wet lab',use:'Wet',area_m2:'14.9',air_conditioned:'yes'},
   {id:'demo-lab-3',description:'Dry lab',use:'Computer',area_m2:'19.5',air_conditioned:'yes'},
   {id:'demo-lab-4',description:'Electronics shop',use:'Electronics',area_m2:'8.4',air_conditioned:'yes'}
  ],
  work_decks:[
   {id:'demo-deck-1',description:'Fantail',area_m2:'97.5',deck_load_kg_m2:'2441',tie_down_spacing:'1 in bolt sockets on 2 ft centers'},
   {id:'demo-deck-2',description:'Starboard working deck',area_m2:'24.2',deck_load_kg_m2:'1953',tie_down_spacing:'1 in bolt sockets on 2 ft centers'},
   {id:'demo-deck-3',description:'01 deck',area_m2:'20.4',deck_load_kg_m2:'1221',tie_down_spacing:'Flush sockets on 2 ft centers'}
  ],
  winches:[
   {id:'demo-winch-1',description:'CTD winch',manufacturer:'Markey',model:'DUSH-5',wire_type:'Electromechanical (EM) cable',wire_length_m:'3200',max_line_pull_kn:'24.9',slip_ring:'yes'},
   {id:'demo-winch-2',description:'Trawl and general purpose winch',manufacturer:'Markey',model:'DESH-5',wire_type:'3x19 wire rope',wire_length_m:'2500',max_line_pull_kn:'44.5',slip_ring:'no'},
   {id:'demo-winch-3',description:'Hydrographic winch',manufacturer:'InterOcean Systems',model:'Hydro winch',wire_type:'3x19 wire rope',wire_length_m:'2000',max_line_pull_kn:'13.3',slip_ring:'no'},
   {id:'demo-winch-4',description:'Portable winch',manufacturer:'Hawboldt',model:'Portable hydro',wire_type:'Synthetic rope',wire_length_m:'1000',max_line_pull_kn:'8.9',slip_ring:'no'}
  ],
  handling:[
   {id:'demo-hand-1',description:'Stern A-frame',kind:'A-frame',location:'Stern',swl_kg:'4536',max_clearance_m:'5.49'},
   {id:'demo-hand-2',description:'Starboard J-frame',kind:'J-frame',location:'Starboard side, amidships',swl_kg:'2268',max_clearance_m:'4.27'},
   {id:'demo-hand-3',description:'Hydro boom',kind:'Hydro boom',location:'Starboard side, forward of the J-frame',swl_kg:'680',max_clearance_m:'3.05'}
  ],
  cargo_cranes:[
   {id:'demo-crane-1',description:'Main deck knuckle boom crane',manufacturer:'Palfinger Marine',max_reach_m:'15.85',swl_max_reach_kg:'590'},
   {id:'demo-crane-2',description:'Provision crane',manufacturer:'Effer',max_reach_m:'5.49',swl_max_reach_kg:'227'}
  ],
  instruments:[
   {id:'demo-inst-1',description:'Multibeam echosounder',manufacturer:'Kongsberg',model:'EM 2040C',kind:'Multibeam echo sounder',rating:'200 to 400 kHz'},
   {id:'demo-inst-2',description:'Sub-bottom profiler and single beam',manufacturer:'Knudsen Engineering',model:'3260 Chirp',kind:'Sub-bottom profiler',rating:'3.5 and 12 kHz'},
   {id:'demo-inst-3',description:'Fisheries sounder',manufacturer:'Simrad',model:'EK80 38 and 120 kHz',kind:'Split-beam fisheries sounder',rating:'38 and 120 kHz'},
   {id:'demo-inst-4',description:'Hull mounted ADCP',manufacturer:'Teledyne RD Instruments',model:'Workhorse Mariner 300 kHz',kind:'ADCP',rating:'300 kHz'},
   {id:'demo-inst-5',description:'Hull mounted ADCP, long range',manufacturer:'Teledyne RD Instruments',model:'Ocean Surveyor 150 kHz',kind:'ADCP',rating:'150 kHz'},
   {id:'demo-inst-6',description:'CTD system',manufacturer:'Sea-Bird Scientific',model:'SBE 911plus with SBE 11plus deck unit',kind:'CTD',rating:'6800 m'},
   {id:'demo-inst-7',description:'Observation class ROV',manufacturer:'VideoRay',model:'Defender',kind:'ROV',rating:'1000 m'},
   {id:'demo-inst-8',description:'Navigation echosounder',manufacturer:'Furuno',model:'FE-800',kind:'Navigation echosounder',rating:'50 and 200 kHz'},
   {id:'demo-inst-9',description:'Gravimeter (demo)',manufacturer:'Micro-g LaCoste',model:'Air-Sea II',kind:'Gravimeter'},
   {id:'demo-inst-10',description:'Magnetometer (demo)',manufacturer:'Marine Magnetics',model:'SeaSPY2',kind:'Magnetometer'},
   {id:'demo-inst-11',description:'USBL positioning (demo)',manufacturer:'Sonardyne',model:'Mini-Ranger 2',kind:'USBL positioning'},
   {id:'demo-inst-12',description:'Seismic source (demo)',manufacturer:'Applied Acoustics',model:'Dura-Spark 400',kind:'Seismic source'},
   {id:'demo-inst-13',description:'Seismic streamer (demo)',manufacturer:'Geometrics',model:'GeoEel',kind:'Seismic streamer',rating:'24-channel'},
   {id:'demo-inst-14',description:'Dynamic positioning system (demo)',manufacturer:'Kongsberg',model:'K-Pos DP-11',kind:'Dynamic positioning',rating:'IMO DP Equipment Class 1'}
  ],
  science_power:[
   {id:'demo-pwr-1',description:'Lab isolated power',source:'Isolation transformer',ac_voltage:'208/120 V, 3 phase',ac_kw:'75'},
   {id:'demo-pwr-2',description:'Lab UPS',source:'UPS',ac_voltage:'208/120 V, 3 phase',ac_kw:'20'},
   {id:'demo-pwr-3',description:'Van power',source:'Ship service bus',ac_voltage:'480 V, 3 phase',ac_kw:'60'}
  ],
  comms:[
   {id:'demo-comm-1',description:'VSAT',manufacturer:'Intellian',model:'v100NX'},
   {id:'demo-comm-2',description:'LEO satellite internet',manufacturer:'Starlink',model:'Flat High Performance'},
   {id:'demo-comm-3',description:'Iridium phone',manufacturer:'Iridium',model:'9555'}
  ]
 };
 /* Role mailboxes only. Names and phones are obviously fake placeholders. */
 const contacts=[
  {role:'marine_operations',name:'Casey Example',phone:'555-0101',email:'marine-ops@example.org',url:'https://example.org/big-kahuna/marine-ops'},
  {role:'scheduling',name:'Jordan Example',phone:'555-0102',email:'scheduling@example.org',url:'https://example.org/big-kahuna/scheduling'},
  {role:'science_support',name:'Riley Example',phone:'555-0103',email:'science-support@example.org',url:'https://example.org/big-kahuna/science'},
  {role:'general',name:'Avery Example',phone:'555-0104',email:'info@example.org',url:'https://example.org/big-kahuna/info'}
 ];
 window.RV_CORE_DEMO={
  id:'DEMO-KAHUNA',
  pickerLabel:'Big Kahuna (fictitious example)',
  hint:'Example value from the fictitious ship Big Kahuna.',
  banner:'Example only. Big Kahuna is a fictitious ship. These values are a sample you can overwrite. Nothing is published from this page.',
  vessel:vessel,
  fields:fields,
  cards:cards,
  contacts:contacts
 };
})();
