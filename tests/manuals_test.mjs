// Manuals and calibration data: schema, category keys, and https URLs.
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const jsonPath=root+'data/manuals.json';
const jsPath=root+'data/manuals.js';
const raw=readFileSync(jsonPath,'utf8');
const data=JSON.parse(raw);
const jsRaw=readFileSync(jsPath,'utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'manuals.js'});
const fromJs=sandbox.window.RV_MANUALS;

const cats=JSON.parse(readFileSync(root+'data/equipment_categories.json','utf8'));
const catKeys=new Set();
(cats.groups||[]).forEach(g=>(g.categories||[]).forEach(c=>{if(c&&c.key)catKeys.add(c.key)}));

const html=readFileSync(root+'manuals.html','utf8');
const ui=readFileSync(root+'assets/manuals.js','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const sm=readFileSync(root+'sitemap.xml','utf8');
const DASH=/\u2014|\u2013/;
const ISO=/^\d{4}-\d{2}-\d{2}$/;
const KINDS=new Set(['manual','calibration','r2r']);

const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

ok('schema is rv-manuals/1',data.schema==='rv-manuals/1');
ok('checked date is ISO',ISO.test(data.checked),data.checked);
ok('note says manuals are on the manufacturer site and are not hosted here',typeof data.note==='string'&&/manufacturers' own sites/.test(data.note)&&/may require a login/.test(data.note)&&/does not host manuals/.test(data.note));
ok('contact is ships@oceandata.org',data.contact==='ships@oceandata.org');
ok('generated js matches manuals.json',JSON.stringify(fromJs)===JSON.stringify(data));
ok('manuals json, js, page, and renderer have no em or en dash',!DASH.test(raw)&&!DASH.test(jsRaw)&&!DASH.test(html)&&!DASH.test(ui));
ok('renderer does not write data with innerHTML',!/innerHTML/.test(ui));
ok('page loads the data script and the renderer',html.includes('data/manuals.js')&&html.includes('assets/manuals.js')&&html.includes('data/equipment_categories.js'));
ok('page sets the note with textContent',/man-note'\)\.textContent/.test(html));
ok('sitemap lists manuals.html',sm.includes('https://researchvessels.org/manuals.html'));
ok('explore menu links manuals.html',/manuals\.html','Manuals'/.test(app));

function checkLink(where,i){
  ok(where+' has a kind',i&&KINDS.has(i.kind),i&&i.kind);
  ok(where+' has a title',!!i&&typeof i.title==='string'&&i.title.trim().length>0);
  ok(where+' has a publisher',!!i&&typeof i.publisher==='string'&&i.publisher.trim().length>0);
  ok(where+' url is https',!!i&&typeof i.url==='string'&&i.url.startsWith('https://')&&!/\s/.test(i.url),i&&i.url);
  ok(where+' checked date is ISO',!!i&&ISO.test(i.checked),i&&i.checked);
  if(i&&typeof i.note==='string')ok(where+' note has no em or en dash',!DASH.test(i.note));
}

ok('shared links are a non-empty array',Array.isArray(data.shared)&&data.shared.length>0);
(data.shared||[]).forEach((i,n)=>checkLink('shared['+n+']',i));

ok('categories are a non-empty array',Array.isArray(data.categories)&&data.categories.length>0);
const EQ_GROUPS=new Set((cats.groups||[]).map(g=>g&&g.key).filter(Boolean));
const pageGroups=Array.isArray(data.page_groups)?data.page_groups:[];
ok('page_groups is a non-empty array',pageGroups.length>0);
const pageKeys=new Set();
pageGroups.forEach(g=>{
  ok((g&&g.key)+' page group has a label',!!g&&typeof g.label==='string'&&g.label.trim().length>0&&!DASH.test(g.label),g&&g.label);
  ok((g&&g.key)+' page group key is not an equipment group',!!g&&!EQ_GROUPS.has(g.key),g&&g.key);
  ok((g&&g.key)+' page group lists categories',!!g&&Array.isArray(g.categories)&&g.categories.length>0);
  (g&&g.categories||[]).forEach(k=>{
    ok(k+' is listed in one page group',typeof k==='string'&&k&&!pageKeys.has(k));
    if(typeof k==='string'&&k)pageKeys.add(k);
  });
});
ok('renderer reads page_groups',/page_groups/.test(ui));
ok('renderer still builds cards and the text filter',/rv-man-card/.test(ui)&&/wireFilter/.test(ui)&&!/innerHTML/.test(ui));

const seen=new Set();
(data.categories||[]).forEach(c=>{
  const pageOnly=!!c&&pageKeys.has(c.key);
  if(pageOnly){
    ok(c.key+' is a manuals page category, not an equipment category',!catKeys.has(c.key));
    ok(c.key+' has a label',typeof c.label==='string'&&c.label.trim().length>0&&!DASH.test(c.label));
    ok(c.key+' has a description',typeof c.description==='string'&&c.description.trim().length>0&&!DASH.test(c.description));
  }else{
    ok((c&&c.key)+' is an equipment category',!!c&&catKeys.has(c.key),c&&c.key);
  }
  ok((c&&c.key)+' is listed once',!!c&&!seen.has(c.key));
  if(c&&c.key)seen.add(c.key);
  ok((c&&c.key)+' has links',!!c&&Array.isArray(c.links)&&c.links.length>0);
  (c&&c.links||[]).forEach((i,n)=>checkLink((c.key||'?')+'['+n+']',i));
});
ok('taxonomy manuals categories are a subset of the equipment categories',[...seen].filter(k=>!pageKeys.has(k)).every(k=>catKeys.has(k)));
ok('page group keys all exist as manuals categories',[...pageKeys].every(k=>seen.has(k)));
ok('page-only categories are absent from equipment_categories.json',[...pageKeys].every(k=>!catKeys.has(k)));

const all=[];
(data.categories||[]).forEach(c=>(c.links||[]).forEach(i=>all.push(i)));
const urls=all.map(i=>i&&i.url);
const titles=all.map(i=>i&&i.title);
const countUrl=u=>urls.filter(x=>x===u).length;
const CSTAR='https://www.seabird.com/hubfs/Product%20Assets/UBAT/C-Star/Manuals/TransmissometersRevG.pdf?hsLang=en';
const DATAGRAM='https://www.kongsberg.com/contentassets/47d7f3d5d4fa4c1b980d9861d1c70c12/160692_em_datagram_formats.pdf';
const KNUDSEN='https://knudseneng.com/files/manuals/3260/D101-04965-Rev3.pdf';
ok('C-Star entry is the revision G transmissometer manual',countUrl(CSTAR)===1&&all.some(i=>i.url===CSTAR&&/C-Star/.test(i.title)&&/revision G/.test(i.note)&&/not an operating manual|BAM/.test(i.note)));
ok('EM 120 and EM 122 share one datagram reference',countUrl(DATAGRAM)===1&&all.some(i=>i.url===DATAGRAM&&/EM 120/.test(i.title)&&/EM 122/.test(i.title)&&/datagram formats reference/.test(i.note)&&/not an operating manual/.test(i.note)));
ok('Knudsen 3260 manual is on the single-beam and sub-bottom cards',countUrl(KNUDSEN)===2);
ok('R.M. Young 05103 and 05106 are distinct entries',titles.some(t=>/05103/.test(t))&&titles.some(t=>/05106/.test(t))&&!titles.some(t=>/05103/.test(t)&&/05106/.test(t)));
ok('WETStar note says service is no longer available',all.some(i=>/WETStar/.test(i.title)&&/service is no longer available/.test(i.note)&&/not a downloadable manual/.test(i.note)));
ok('SBE 48 note says service is no longer available',all.some(i=>/SBE 48/.test(i.title)&&/service is no longer available/.test(i.note)&&/not a downloadable manual/.test(i.note)));
ok('SeaSPY entry is a technical application guide',all.some(i=>/SeaSPY/.test(i.title)&&/technical application guide/i.test(i.note)&&/not an operating manual/.test(i.note)));
ok('GP-90D entry is the GP-90 dual manual',all.some(i=>/GP-90D/.test(i.title)&&/dual manual/.test(i.note)&&/not a separate GP-90D-only manual/.test(i.note)));
ok('C-Nav 3050 entry names the legacy products page',all.some(i=>/C-Nav 3050/.test(i.title)&&/C-Nav3050/.test(i.note)&&/not a downloadable manual/.test(i.note)));
ok('41382 entry is the general temperature and humidity page',all.some(i=>/41382/.test(i.title)&&/names the 41382/.test(i.note)&&/not a model-specific manual/.test(i.note)));
const ek=all.find(i=>i&&i.url==='https://www.kongsberg.com/what-we-do/ocean-space/ocean-science/ek-scientific-echo-sounder/');
ok('EK family note does not claim EK60 coverage',!!ek&&!/EK60/.test(ek.note)&&/EK80/.test(ek.note)&&ek.checked==='2026-12-03',ek&&ek.note);
const added=all.filter(i=>i&&i.checked==='2026-12-14');
ok('new document links are kind manual and checked 2026-12-14',added.length===31&&added.every(i=>i.kind==='manual'));

const DOCS={manual:'Manual',instruction:'Instruction sheet',reference:'Reference',specifications:'Specifications',eol:'End-of-life notice'};
const PUB={Sperry:'Sperry Marine',Garmin:'Garmin',Gill:'Gill Instruments',Kongsberg:'Kongsberg',LDEO:'Lamont-Doherty Earth Observatory',RMYoung:'R.M. Young',Vaisala:'Vaisala',WETLabs:'Sea-Bird Scientific',AML:'AML Oceanographic',EE:'E+E Elektronik',Endrun:'EndRun Technologies',Furuno:'Furuno',SeaBird:'Sea-Bird Scientific',Seametrics:'Seametrics',Sonardyne:'Sonardyne',Trimble:'Trimble',WHOI:'Woods Hole Oceanographic Institution',Ashtech:'Ashtech / Trimble',Biospherical:'Biospherical Instruments',CCTech:'C-Nav / Oceaneering',CodaOctopus:'Coda Octopus',Microsemi:'Microchip Technology',Tekron:'Microchip Technology',iXSea:'iXSea (now Exail)',Northstar:'Northstar (Navico)',RMRCo:'RMR Co',SGB:'SG Brown/TSS (now Teledyne)',Benthos:'Benthos (now Teledyne Benthos)'};
const ADDED=[
 {make:'Sperry',model:'MK-37',doc:'eol',cat:'navigation',title:'Sperry MK-37 obsolete products overview',url:'https://www.sperrymarine.com/media/ah1kskpe/sperrymarine-obsolete-products-list-v27-032426.pdf',vessels:['MV-0110','MV-0112','MV-0178','MV-0295','MV-0527','MV-0620','MV-0695','MV-0741','MV-0812','MV-0890','MV-0893','MV-1063','MV-1134']},
 {make:'Garmin',model:'GPS-17HVS',doc:'specifications',cat:'navigation',title:'Garmin GPS 16/17 Series technical specifications',url:'https://static.garmin.com/pumac/GPS16HVS_TechnicalSpecifications.pdf',vessels:['MV-0560','MV-0695','MV-0890','MV-1134']},
 {make:'Furuno',model:'DS-80',doc:'manual',cat:'navigation',title:"Furuno DS-80 Doppler speed log operator's manual",url:'https://www.furunousa.com/-/media/sites/furuno/document_library/documents/manuals/public_manuals/ds80_operators_manual.pdf',vessels:['MV-0152','MV-0178','MV-0600']},
 {make:'Gill',model:'Windsonic',doc:'specifications',cat:'met_package',title:'Gill WindSonic technical specifications',url:'https://gillinstruments.com/products/wind-sensors/windsonic/',vessels:['MV-0110','MV-0295','MV-0312','MV-0893']},
 {make:'RMYoung',model:'41342',doc:'instruction',cat:'met_package',title:'R.M. Young 41342 platinum temperature probe instruction sheet',url:'https://www.youngusa.com/wp-content/uploads/2008/01/41342-9028c29.pdf',vessels:['MV-0524','MV-0890','MV-0893','MV-0913']},
 {make:'RMYoung',model:'86106',doc:'manual',cat:'met_package',title:'R.M. Young 86106 ultrasonic anemometer instructions',url:'https://www.youngusa.com/wp-content/uploads/2021/10/86106-90G.pdf',vessels:['MV-0890','MV-0893','MV-0913','MV-1063']},
 {make:'Vaisala',model:'WXT520',doc:'manual',cat:'met_package',title:"Vaisala Weather Transmitter WXT520 User's Guide",url:'https://www.vaisala.com/sites/default/files/documents/M210906EN-C.pdf',vessels:['MV-0112','MV-0527','MV-0600','MV-0690']},
 {make:'Vaisala',model:'WXT536',doc:'manual',cat:'met_package',title:'Vaisala WXT530 Series User Guide',url:'https://docs.vaisala.com/r/M211840EN-G/en-US',vessels:['MV-0112','MV-0524','MV-0812','MV-0893']},
 {make:'EE',model:'HTP201',doc:'manual',cat:'met_package',title:'E+E HTP201 humidity and temperature probe with analogue outputs user manual',url:'https://www.epluse.com/fileadmin/data/product/htp201/BA_HTP201.pdf',vessels:['MV-0890','MV-0893','MV-0913']},
 {make:'Kongsberg',model:'EM302',doc:'eol',cat:'multibeam',title:'Kongsberg EM 302 enters limited maintenance period',url:'https://www.kongsberg.com/contentassets/7f008d26cb084b718a8378ff293366f4/454606ab_em302_limited_maintenance.pdf',vessels:['MV-0311','MV-0680','MV-0988','MV-1063']},
 {make:'Kongsberg',model:'EM710',doc:'eol',cat:'multibeam',title:'Kongsberg EM 710 enters limited maintenance period',url:'https://www.kongsberg.com/contentassets/df4faa59d44f4a82b9f04ec54b4edf1a/430415ab_em710_limited-maintanance.pdf',vessels:['MV-0311','MV-0524','MV-0690','MV-0988']},
 {make:'WETLabs',model:'ECO-FL',doc:'reference',cat:'optics',title:'WET Labs ECO-FL calibration coefficients (Application Note 62)',url:'https://www.seabird.com/hubfs/Resources/Application%20Notes/AN62-ECOCalCoefs.pdf?hsLang=en',vessels:['MV-0312','MV-0560','MV-0677','MV-0789']},
 {make:'WETLabs',model:'ECO-FLRTD',doc:'reference',cat:'optics',title:'WET Labs ECO-FLRTD calibration coefficients (Application Note 62)',url:'https://www.seabird.com/hubfs/Resources/Application%20Notes/AN62-ECOCalCoefs.pdf?hsLang=en',vessels:['MV-0423','MV-0812','MV-0874','MV-1063']},
 {make:'Endrun',model:'Sonoma N12',doc:'manual',cat:'time_server',title:'Sonoma N12 Network Time Server, CDMA Synchronized User Manual',url:'https://endruntechnologies.com/pdf/USM3028-0000-000.pdf',vessels:['MV-0893','MV-0913','MV-1063']},
 {make:'Endrun',model:'Sonoma N12',doc:'manual',cat:'time_server',title:'Sonoma N12 Network Time Server, GPS Synchronized User Manual',url:'https://endruntechnologies.com/pdf/USM3029-0000-000.pdf',vessels:['MV-0893','MV-0913','MV-1063']},
 {make:'AML',model:'SV Xchange',doc:'eol',cat:'ssv',title:'AML SV Xchange end-of-life notice',url:'https://www.amloceanographic.com/blogs/end-of-life-notice',vessels:['MV-0680','MV-0690','MV-0988']},
 {make:'LDEO',model:'pCO2',doc:'reference',cat:'pco2',title:'The LDEO Underway System for Surface Water pCO2 Measurements',url:'https://www.ldeo.columbia.edu/res/pi/CO2/carbondioxide/text/LMG18_2_data_report.pdf',vessels:['MV-0398','MV-0560','MV-0600','MV-0677']}
];
const MORE=[
 {make:'Gill',model:'WindObserver II',doc:'specifications',cat:'met_package',title:'WindObserver II Datasheet, Issue 10',url:'https://cdn.gillinstruments.com/wp-content/uploads/2026/10/1390-0030-windobserver-ii-datasheet-iss10.pdf',vessels:['MV-0560','MV-0677','MV-0741']},
 {make:'Kongsberg',model:'EK60',doc:'manual',cat:'fisheries_ek',title:'Simrad EK60 Reference Manual',url:'https://www.simrad.online/ek60/ek60_ref_en_a4.pdf',vessels:['MV-0311','MV-0677','MV-0988']},
 {make:'RMYoung',model:'92000',doc:'manual',cat:'met_package',title:'ResponseONE Model 92000 Weather Transmitter Instructions',url:'https://www.youngusa.com/wp-content/uploads/2016/12/92000-90H.pdf',vessels:['MV-0789','MV-0812','MV-0874']},
 {make:'SeaBird',model:'SBE-43',doc:'reference',cat:'oxygen',title:'SBE 43 Background Information, Deployment and Maintenance (Application Note 64)',url:'https://www.seabird.com/hubfs/Resources/Application%20Notes/AN64-SBE43BackgroundInfoDeploymentMaintenance.pdf?hsLang=en',vessels:['MV-0398','MV-0423','MV-0893']},
 {make:'Seametrics',model:'SPX-038-01',doc:'specifications',cat:'flowmeter',title:'S-Series SPT and SPX Specifications',url:'https://www.seametrics.com/wp-content/uploads/LT-65650049r2.3-20241016-S-Series-Specs.pdf',vessels:['MV-0112','MV-0893','MV-0913']},
 {make:'Sonardyne',model:'Ranger 2',doc:'reference',cat:'usbl',title:'Calibration Tips for Ranger 2 USBL Systems',url:'https://www.sonardyne.com/products-knowledge-base/calibration-tips-for-ranger-2/',vessels:['MV-0112','MV-0690']},
 {make:'Trimble',model:'SPS351',doc:'manual',cat:'navigation',title:'Trimble SPS351 GPS Modular Receiver Help',url:'https://help.fieldsystems.trimble.com/sps/ch-intro-sps351.htm',vessels:['MV-0789','MV-0812','MV-0893']},
 {make:'WHOI',model:'Calliope',doc:'reference',cat:'data_acquisition',title:'WHOI KAUST 2009 Cruise Report, Appendix B (Calliope Data Files)',url:'https://uop.whoi.edu/projects/kaust/docs/KAUST2009Cruise.pdf',vessels:['MV-0112','MV-0527','MV-0741']},
 {make:'AML',model:'SV2000',doc:'eol',cat:'ssv',title:'AML End of Life Notices',url:'https://amloceanographic.com/blogs/end-of-life-notices',vessels:['MV-0398','MV-0677']},
 {make:'Ashtech',model:'ADU800',doc:'eol',cat:'navigation',title:'Ashtech ADU800 End of Life Product',url:'https://oemgnss.trimble.com/en/products/end-of-life-products/ashtech-adu800',vessels:['MV-0110','MV-0789']},
 {make:'Biospherical',model:'GUV-2511',doc:'reference',cat:'optics',title:'Understanding GUV Calibrations (AN-2015-0001, Rev 1)',url:'https://www.biospherical.com/wp-content/uploads/2024/03/guv_calibrations_006464ka_an2015-0001_rev1.pdf',vessels:['MV-0560','MV-0677']},
 {make:'Biospherical',model:'QSP-2150',doc:'manual',cat:'optics',title:"QSP-2150 and QCP-2150 Submersible PAR Sensors User's Manual",url:'https://www.biospherical.com/wp-content/uploads/2024/02/QSP_QCP2150_Man.pdf',vessels:['MV-0215','MV-0874']},
 {make:'CCTech',model:'C-Nav X3',doc:'specifications',cat:'navigation',title:'C-NavX3 GNSS Receiver',url:'https://www.oceaneering.com/positioning-solutions/c-navx3-gnss-receiver/',vessels:['MV-0600','MV-1063']},
 {make:'CCTech',model:'C-NavX1 GNSS',doc:'reference',cat:'navigation',title:'C-NavX1 RINEX Procedure, Revision 1',url:'https://www.oceaneering.com/C-Nav/Software/Utilities/PDFDownloads/CNAV-MAN-063.1%20%28C-NavX1%20RINEX%20Procedure%29.pdf',vessels:['MV-0690','MV-0988']},
 {make:'CodaOctopus',model:'F-185',doc:'specifications',cat:'ins',title:'Coda Octopus F180 Series (F185)',url:'https://www.codaoctopus.com/other-products/motion/f180',vessels:['MV-0324','MV-0620']},
 {make:'EE',model:'EE08',doc:'manual',cat:'met_package',title:'EE08 High-Precision Miniature Humidity and Temperature Probe User Manual',url:'https://www.epluse.com/fileadmin/data/product/ee08/BA_EE08.pdf',vessels:['MV-0398','MV-0893']}
];
const TIME=[
 {make:'Microsemi',model:'SyncServer S600',doc:'manual',cat:'time_server',title:'SyncServer S600/S650 Release 5.4 User Guide',url:'https://www.microchip.com/content/dam/mchp/documents/FTD/ProductDocuments/UserGuides/SyncServer-S6x0-Release-5.4-User-Guide-DS00003865.pdf',vessels:['MV-0110','MV-0560','MV-0600']},
 {make:'Microsemi',model:'SyncServer S650',doc:'manual',cat:'time_server',title:'SyncServer S600/S650 Release 5.4 User Guide',url:'https://www.microchip.com/content/dam/mchp/documents/FTD/ProductDocuments/UserGuides/SyncServer-S6x0-Release-5.4-User-Guide-DS00003865.pdf',vessels:['MV-0311','MV-0312','MV-1063']},
 {make:'Tekron',model:'Tekron NTS-03-G+',doc:'specifications',cat:'time_server',title:'NTS 03-G+ Network Time Server Sell Sheet',url:'https://www.microchip.com/content/dam/mchp/documents/FTD/ProductDocuments/Brochures/NTS-03-G%2B-Sell-Sheet-DS00006281.pdf',vessels:['MV-0112','MV-0690','MV-0988']}
];
const ARCHIVE=[
 {make:'iXSea',model:'MAGIS',doc:'specifications',cat:'magnetometer',archive:true,title:'iXSea MAGIS High Resolution Marine Magnetometer Brochure',url:'https://web.archive.org/web/20060319141239id_/http://www.ixsea.com/downloads/sales_documentation/uk_Magis_v0403.pdf',vessels:['MV-0112','MV-0527','MV-0741']},
 {make:'Northstar',model:'941X',doc:'manual',cat:'navigation',archive:true,title:'Northstar 941X Reference Manual (GM1100 Rev D)',url:'https://web.archive.org/web/20060321042603id_/http://www.northstarnav.com/assets/pdfs/941/GM1100_REV_D.pdf',vessels:['MV-0152','MV-0789','MV-0894']},
 {make:'Northstar',model:'941X',doc:'eol',cat:'navigation',archive:true,title:'Northstar 941X Discontinued Product',url:'https://web.archive.org/web/20101228000629id_/http://www.northstarnav.com/Products/Legacy-Products/Northstar-941X/',vessels:['MV-0152','MV-0789','MV-0894']},
 {make:'Northstar',model:'951X',doc:'manual',cat:'navigation',archive:true,title:"Northstar 951/952 Operator's Manual (Rev B)",url:'https://web.archive.org/web/20060321042147id_/http://www.northstarnav.com/assets/pdfs/951_952/GM1500C_REV_B.pdf',vessels:['MV-0110','MV-0215','MV-1134']},
 {make:'Northstar',model:'951X',doc:'manual',cat:'navigation',archive:true,title:'Northstar 951X/XD and 952X/XD Installation Manual (GM1505C Rev C)',url:'https://web.archive.org/web/20060321041649id_/http://www.northstarnav.com/assets/pdfs/951_952/GM1505C_Rev_C.pdf',vessels:['MV-0110','MV-0215','MV-1134']},
 {make:'Northstar',model:'951X',doc:'eol',cat:'navigation',archive:true,title:'Northstar 951X/XD Discontinued Product',url:'https://web.archive.org/web/20101227235930id_/http://www.northstarnav.com/Products/Legacy-Products/Northstar-951X-XD/',vessels:['MV-0110','MV-0215','MV-1134']},
 {make:'RMRCo',model:'PRP',doc:'manual',cat:'optics',archive:true,title:'Portable Radiation Package (PRP) Operations Manual (15 March 2002)',url:'https://web.archive.org/web/20061025234226/http://www.rmrco.com/prod/prp/manual/index.html',vessels:['MV-0741','MV-0812','MV-0988']},
 {make:'RMRCo',model:'PRP',doc:'specifications',cat:'optics',archive:true,title:'RMR Co PRP Product Page',url:'https://web.archive.org/web/20150218152934id_/http://www.rmrco.com/prod/prp/index.html',vessels:['MV-0741','MV-0812','MV-0988']},
 {make:'RMYoung',model:'41372',doc:'specifications',cat:'met_package',archive:true,title:'R.M. Young 41372 RH/T Probe (printed 9/01)',url:'https://web.archive.org/web/20041014055648id_/http://www.youngusa.com:80/41372.pdf',vessels:['MV-0309','MV-0423','MV-0677']},
 {make:'SGB',model:'Meridian',doc:'manual',cat:'navigation',archive:true,title:'Meridian Gyrocompass User Manual (Issue 3.11, 2008)',url:'https://web.archive.org/web/20100401064530id_/http://www.teledyne-tss.com:80/manuals/060070-Meridian-Gyrocompass.pdf',vessels:['MV-0309','MV-0560','MV-0620']},
 {make:'AML',model:'SmartX P1S2',doc:'manual',cat:'ssv',archive:true,title:'AML Smart X User Manual (Version 1.73)',url:'https://web.archive.org/web/20190916010450id_/https://amloceanographic.com/wp-admin/admin-ajax.php?juwpfisadmin=false&action=wpfd&task=file.download&wpfd_file_id=17hPh5N2usHxyxAm78ffEqXIm09J794i0&wpfd_category_id=1132',vessels:['MV-0112','MV-0690']},
 {make:'AML',model:'SmartX P1S2',doc:'specifications',cat:'ssv',archive:true,title:'AML Smart X Product Page',url:'https://web.archive.org/web/20191015100340id_/https://amloceanographic.com/product/smart-x/',vessels:['MV-0112','MV-0690']},
 {make:'AML',model:'TXchange',doc:'specifications',cat:'water_thermometer',archive:true,title:'AML T Xchange Temperature Sensor',url:'https://web.archive.org/web/20191015100340id_/https://amloceanographic.com/product/t-xchange/',vessels:['MV-0680','MV-0690']},
 {make:'Benthos',model:'2216',doc:'specifications',cat:'pinger',archive:true,title:'Benthos Model 2216 Deep Sea Pinger (6/98)',url:'https://web.archive.org/web/20030520153605id_/http://www.benthos.com:80/pdf/acoustic/pinger.pdf',vessels:['MV-0295','MV-1134']},
 {make:'Benthos',model:'BFP-312',doc:'specifications',cat:'pinger',archive:true,title:'Teledyne Benthos Pingers and Locators (BFP-312)',url:'https://web.archive.org/web/20110928014239id_/http://www.benthos.com:80/undersea-pingers-locators-product-overview.asp',vessels:['MV-0178','MV-0295']},
 {make:'Biospherical',model:'QSR-240',doc:'specifications',cat:'optics',archive:true,title:'Biospherical QSR-240 Quantum Scalar Reference Sensor',url:'https://web.archive.org/web/20000928201612id_/http://www.biospherical.com:80/products/QSR240.pdf',vessels:['MV-0560','MV-0677']}
];
const fresh=all.filter(i=>i&&i.checked==='2026-12-15');
ok('52 links checked 2026-12-15',fresh.length===52&&ADDED.length===17&&MORE.length===16&&TIME.length===3&&ARCHIVE.length===16);
const older=all.filter(i=>i&&i.checked!=='2026-12-15');
ok('older links have no doc, make, model, or archive flag',older.every(i=>i.doc==null&&i.make==null&&i.model==null&&i.archive==null));
ok('renderer badge text is Manual, Instruction sheet, Reference, Specifications, and End-of-life notice',Object.values(DOCS).every(t=>ui.includes(t))&&/badge bg-body-secondary text-body border/.test(ui)&&/hasOwnProperty\.call\(DOC/.test(ui));
const byCat={};
(data.categories||[]).forEach(c=>{(c.links||[]).forEach(i=>{if(i&&i.checked==='2026-12-15'){if(!byCat[c.key])byCat[c.key]=[];byCat[c.key].push(i)}})});
const equip=new Map();
readdirSync(root+'data/equipment/r2r').filter(f=>f.endsWith('.json')).forEach(f=>{
  const vid=f.replace(/\.json$/,'');
  const rows=JSON.parse(readFileSync(root+'data/equipment/r2r/'+f,'utf8'));
  const items=Array.isArray(rows)?rows:Array.isArray(rows&&rows.items)?rows.items:[];
  items.forEach(it=>{
    if(!it||!it.make||!it.model)return;
    const k=it.make+'\t'+it.model;
    if(!equip.has(k))equip.set(k,new Set());
    equip.get(k).add(vid);
  });
});
[...ADDED,...MORE,...TIME,...ARCHIVE].forEach(exp=>{
  const hit=(byCat[exp.cat]||[]).find(i=>i.url===exp.url&&i.title===exp.title&&i.model===exp.model&&i.doc===exp.doc);
  const ids=equip.get(exp.make+'\t'+exp.model)||new Set();
  const same=[...ids].sort().join(',')===exp.vessels.slice().sort().join(',');
  const flagged=exp.archive===true?!!hit&&hit.archive===true:!!hit&&hit.archive==null;
  ok(exp.model+' '+exp.doc+' '+exp.title+' matches the equipment label',!!hit&&hit.kind==='manual'&&hit.doc===exp.doc&&hit.make===exp.make&&hit.model===exp.model&&hit.publisher===PUB[exp.make]&&flagged&&same&&!DASH.test(hit.title+(hit.note||'')),{title:hit&&hit.title,n:ids.size});
});
const wxt=fresh.find(i=>i.model==='WXT536');
ok('WXT536 row is titled as the WXT530 series guide',!!wxt&&wxt.title==='Vaisala WXT530 Series User Guide'&&!/WXT536 manual/i.test(wxt.title)&&/WXT536/.test(wxt.note));
const sheet=fresh.find(i=>i.model==='41342');
ok('41342 row is an instruction sheet',!!sheet&&sheet.doc==='instruction'&&/instruction sheet/i.test(sheet.title));
const batch1=new Set(ADDED.map(e=>e.url));
const b1=fresh.filter(i=>batch1.has(i.url));
const eol=b1.filter(i=>i.doc==='eol');
ok('four end-of-life notices are not labeled as manuals',eol.length===4&&eol.every(i=>i.doc==='eol'&&/end-of-life notice, not a manual/.test(i.note)));
const refs=b1.filter(i=>i.doc==='reference'||i.doc==='specifications');
ok('reference and specification rows are not doc manual',refs.length===5&&refs.every(i=>i.doc!=='manual'));
const manuals=b1.filter(i=>i.doc==='manual');
ok('seven rows are manuals',manuals.length===7);
const added2=MORE.map(exp=>fresh.find(i=>i.url===exp.url&&i.model===exp.model));
ok('16 new rows are present once',added2.length===16&&added2.every(Boolean)&&new Set(MORE.map(e=>e.url)).size===16);
const badges={manual:0,instruction:0,reference:0,specifications:0,eol:0};
fresh.forEach(i=>{if(Object.prototype.hasOwnProperty.call(badges,i.doc))badges[i.doc]++});
ok('badge counts are 20 manuals, 1 instruction sheet, 8 references, 15 specifications, 8 end-of-life notices',badges.manual===20&&badges.instruction===1&&badges.reference===8&&badges.specifications===15&&badges.eol===8,badges);
ok('new end-of-life notices are not labeled as manuals',added2.filter(i=>i.doc==='eol').length===2&&added2.filter(i=>i.doc==='eol').every(i=>/end-of-life notice, not a manual/.test(i.note)));
ok('SV2000 notice is a different page from the SV Xchange notice',!!fresh.find(i=>i.model==='SV2000'&&i.url==='https://amloceanographic.com/blogs/end-of-life-notices')&&!!fresh.find(i=>i.model==='SV Xchange'&&i.url==='https://www.amloceanographic.com/blogs/end-of-life-notice'));
const labels=Object.fromEntries((data.categories||[]).filter(c=>c&&c.label).map(c=>[c.key,c.label]));
ok('Oxygen sensor, Flowmeter, and INS cards use the approved names',labels.oxygen==='Oxygen sensor'&&labels.flowmeter==='Flowmeter'&&labels.ins==='INS');
ok('Pinger card uses the approved name',labels.pinger==='Pinger');
ok('the manuals-only group keeps Oxygen sensor, Flowmeter, INS, and Pinger',(data.page_groups||[]).some(g=>g&&Array.isArray(g.categories)&&g.categories.includes('oxygen')&&g.categories.includes('flowmeter')&&g.categories.includes('ins')&&g.categories.includes('pinger')&&g.categories[g.categories.length-1]==='pinger'));
const compiled=JSON.parse(readFileSync(root+'data/equipment.json','utf8'));
const tom=((compiled.vessels&&compiled.vessels['MV-1077']&&compiled.vessels['MV-1077'].items)||[]).find(it=>it&&/Ranger 2/.test(String(it.name||'')));
ok('Tom Crean lists Ranger 2 only inside a combined name with blank make and model',!!tom&&tom.make===''&&tom.model===''&&!(equip.get('Sonardyne\tRanger 2')||new Set()).has('MV-1077'));
const ts=(data.categories||[]).find(c=>c&&c.key==='time_server');
const tsLinks=ts&&Array.isArray(ts.links)?ts.links:[];
ok('Sonoma CDMA and GPS manuals sit side by side',tsLinks.length>=2&&/CDMA Synchronized/.test(tsLinks[0].title)&&/GPS Synchronized/.test(tsLinks[1].title)&&/unconfirmed/.test(tsLinks[0].note)&&/unconfirmed/.test(tsLinks[1].note)&&tsLinks[0].model==='Sonoma N12'&&tsLinks[1].model==='Sonoma N12');
ok('SyncServer S600 then S650 follow the Sonoma rows',tsLinks.length>=4&&tsLinks[2].model==='SyncServer S600'&&tsLinks[3].model==='SyncServer S650'&&tsLinks[2].url===tsLinks[3].url&&tsLinks[2].doc==='manual'&&tsLinks[3].doc==='manual');
const tek=fresh.find(i=>i.make==='Tekron');
const tekIds=[...(equip.get('Tekron\tTekron NTS-03-G+')||new Set())].sort();
ok('rank 58 uses model Tekron NTS-03-G+ and matches its 3 vessels',!!tek&&tek.model==='Tekron NTS-03-G+'&&tek.doc==='specifications'&&tsLinks[tsLinks.length-1]&&tsLinks[tsLinks.length-1].model==='Tekron NTS-03-G+'&&tekIds.join(',')==='MV-0112,MV-0690,MV-0988'&&!(equip.get('Tekron\tNTS-03-G+')||new Set()).size);
const n941=equip.get('Northstar\t941X')||new Set();
const n941d=equip.get('Northstar\t941XD')||new Set();
ok('941X matches 941X only and not the 941XD vessels',n941.has('MV-0152')&&n941.has('MV-0789')&&n941.has('MV-0894')&&!n941.has('MV-0112')&&!n941.has('MV-0527')&&n941d.has('MV-0112')&&n941d.has('MV-0527'));
const ping=(data.categories||[]).find(c=>c&&c.key==='pinger');
const pingLinks=ping&&Array.isArray(ping.links)?ping.links:[];
ok('Pinger card holds the 2216 and BFP-312 rows',!!ping&&ping.label==='Pinger'&&pingLinks.length===2&&pingLinks[0].model==='2216'&&pingLinks[1].model==='BFP-312'&&pingLinks.every(i=>i.make==='Benthos'&&i.archive===true&&i.doc==='specifications'));
const single=(data.categories||[]).find(c=>c&&c.key==='singlebeam');
ok('pinger rows are not filed on the singlebeam card',!!single&&!(single.links||[]).some(i=>i&&(i.model==='2216'||i.model==='BFP-312')));
const wayback=all.filter(i=>i&&typeof i.url==='string'&&i.url.includes('web.archive.org'));
ok('every web.archive.org link carries the archive flag',wayback.length===16&&wayback.every(i=>i.archive===true)&&ARCHIVE.every(exp=>wayback.some(i=>i.url===exp.url&&i.archive===true)));
ok('archive flag is only on web.archive.org links',all.every(i=>!i||i.archive!==true||String(i.url).includes('web.archive.org')));
ok('archive rows do not append (archive) to the title or note',wayback.every(i=>!/\(archive\)/.test(i.title)&&!/\(archive\)/.test(i.note||'')));
ok('renderer draws an archive label beside the doc badge',/const archiveLabel=/.test(ui)&&/i\.archive===true/.test(ui)&&/'archive'/.test(ui)&&/docBadge\(i\),\n\s*archiveLabel\(i\)/.test(ui)&&!/\(archive\)/.test(ui));
ok('DESH-5 and Sea-Bird Application Note 87 were not added',!/DESH-5/.test(raw)&&!/Application Note 87/.test(raw)&&!/ECO-Triplet/.test(raw));
ok('catalog checked date is 2026-12-15',data.checked==='2026-12-15');

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('manuals_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
